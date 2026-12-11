/* Проверка SQL-схемы на настоящем Postgres (WASM, локально, без сети).
   Подменяет supabase-специфику: схему auth, auth.uid() из настройки сессии,
   роли anon/authenticated. RLS и функции выполняются по-настоящему.

   Запуск: node test/sql-local.test.mjs   (нужен пакет @electric-sql/pglite) */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const migration = fs.readFileSync(path.join(root, 'supabase/migrations/0001_init.sql'), 'utf8');

let PGlite;
try {
  ({ PGlite } = await import('@electric-sql/pglite'));
} catch (e) {
  console.log('@electric-sql/pglite не установлен — тест пропущен.');
  console.log('Установить: npm install --no-save @electric-sql/pglite');
  process.exit(0);
}

let failed = 0;
let passed = 0;
const check = (name, cond, extra) => {
  if (cond) {
    passed++;
    console.log('  ok   ' + name);
  } else {
    failed++;
    const shown = typeof extra === 'object' ? JSON.stringify(extra) : extra;
    console.log('  FAIL ' + name + (shown !== undefined ? ' -> ' + shown : ''));
  }
};

const db = await PGlite.create();

/* ── Эмуляция окружения Supabase ─────────────────────────────── */

await db.exec(`
  create schema if not exists auth;

  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text unique not null,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );

  create or replace function auth.uid()
  returns uuid
  language sql
  stable
  as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  end $$;

  grant usage on schema auth to anon, authenticated;
`);

/* ── Миграция ────────────────────────────────────────────────── */

let migrated = true;
try {
  await db.exec(migration);
} catch (error) {
  migrated = false;
  console.log('  FAIL миграция не выполнилась: ' + error.message);
  failed++;
}
check('миграция выполняется без ошибок', migrated);

const functionsCount = await db.query(
  `select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'`
);
check('создано 12 функций', functionsCount.rows[0].n === 12, functionsCount.rows[0].n);

const policies = await db.query('select count(*)::int as n from pg_policies where schemaname = $1', ['public']);
check('создано 4 политики RLS', policies.rows[0].n === 4, policies.rows[0].n);

/* ── Пользователи ────────────────────────────────────────────── */

const owner = (await db.query("insert into auth.users (email, raw_user_meta_data) values ('owner@test.ru', '{\"name\":\"Владелец\"}') returning id")).rows[0].id;
const viewer = (await db.query("insert into auth.users (email, raw_user_meta_data) values ('viewer@test.ru', '{\"name\":\"Зритель\"}') returning id")).rows[0].id;
const stranger = (await db.query("insert into auth.users (email, raw_user_meta_data) values ('stranger@test.ru', '{}') returning id")).rows[0].id;

async function as(userId) {
  await db.exec('reset role');
  await db.exec("select set_config('request.jwt.claim.sub', '" + (userId || '') + "', false)");
  await db.exec('set role authenticated');
}

async function asAnon() {
  await db.exec('reset role');
  await db.exec("select set_config('request.jwt.claim.sub', '', false)");
  await db.exec('set role anon');
}

async function asPostgres() {
  await db.exec('reset role');
  await db.exec("select set_config('request.jwt.claim.sub', '', false)");
}

/** Возвращает { rows } или { error } с кодом SQLSTATE. */
async function tryQuery(sql, params) {
  try {
    const result = await db.query(sql, params);
    return { rows: result.rows };
  } catch (error) {
    return { error: String(error.code || ''), message: error.message };
  }
}

const rpc = (name, params) => tryQuery('select public.' + name + '(' + params.map((_, i) => '$' + (i + 1)).join(', ') + ') as result', params);
const count = (result) => (result.rows ? result.rows.length : -1);

/* ── Создание древа ──────────────────────────────────────────── */

await as(owner);
const tree = await rpc('create_tree', ['Моё семейное древо']);
const treeId = tree.rows && tree.rows[0].result;
check('create_tree возвращает id', typeof treeId === 'string', tree);

const mine = await rpc('my_trees', []);
check('my_trees: своё древо с ролью owner', mine.rows[0].result[0].role === 'owner', mine.rows && mine.rows[0].result);

const emptyTree = await tryQuery('select * from public.trees where id = $1', [treeId]);
check('RLS: участник читает своё древо', emptyTree.rows.length === 1, emptyTree.rows.length);

const persons = [
  { id: 'p1', first: 'Пётр', last: 'Смирнов', sex: 'm', parents: [], spouses: ['p2'] },
  { id: 'p2', first: 'Анна', last: 'Смирнова', sex: 'f', parents: [], spouses: ['p1'] },
  { id: 'p3', first: 'Иван', last: 'Смирнов', sex: 'm', parents: ['p1', 'p2'], spouses: [] }
];

const saved = await rpc('save_tree_content', [treeId, 1, JSON.stringify(persons)]);
check('сохранение содержимого → версия 2', Number(saved.rows && saved.rows[0].result) === 2, saved);

const people = await tryQuery('select * from public.persons where tree_id = $1 order by position', [treeId]);
check('люди читаются под RLS', people.rows.length === 3, people.rows.length);

const rels = await tryQuery('select * from public.relations where tree_id = $1', [treeId]);
check('супруги записаны в обе стороны', rels.rows.filter((r) => r.kind === 'spouse').length === 2, rels.rows.length);
check('родители записаны', rels.rows.filter((r) => r.kind === 'parent').length === 2);

/* ── Конфликты и мусор ───────────────────────────────────────── */

const stale = await rpc('save_tree_content', [treeId, 1, JSON.stringify([])]);
check('устаревшая версия → PT409', stale.error === 'PT409', stale);

const messy = await rpc('save_tree_content', [treeId, 2, JSON.stringify([
  { id: 'a', first: 'A', parents: ['a', 'нет-такого', 'b'], spouses: ['a'] },
  { id: 'b', first: 'B' },
  { id: 'c', first: 'C'.repeat(500) }
])]);
check('мусор в связях принят (версия 3)', Number(messy.rows && messy.rows[0].result) === 3, messy);

const cleaned = await tryQuery('select person_id, relative_id, kind from public.relations where tree_id = $1', [treeId]);
check('самосвязи и несуществующие id отброшены', cleaned.rows.length === 1, cleaned.rows);

const longName = await tryQuery('select length(first) as n from public.persons where tree_id = $1 and id = $2', [treeId, 'c']);
check('длинный текст обрезан до 120', longName.rows[0].n === 120, longName.rows[0].n);

/* ── Чужой ───────────────────────────────────────────────────── */

await as(stranger);
const strangerTrees = await tryQuery('select * from public.trees where id = $1', [treeId]);
check('чужое древо не читается', strangerTrees.rows.length === 0, strangerTrees.rows.length);

const strangerPersons = await tryQuery('select * from public.persons where tree_id = $1', [treeId]);
check('чужие люди не читаются', strangerPersons.rows.length === 0);

const strangerMembers = await rpc('tree_members_list', [treeId]);
check('список участников закрыт (PT403)', strangerMembers.error === 'PT403', strangerMembers);

const strangerWrite = await rpc('save_tree_content', [treeId, 3, JSON.stringify([])]);
check('чужая запись запрещена', strangerWrite.error === 'PT403', strangerWrite);

/* ── Приглашение ─────────────────────────────────────────────── */

await as(owner);
const invite = await rpc('create_invite', [treeId, 'viewer']);
const inviteToken = invite.rows && invite.rows[0].result && invite.rows[0].result.token;
check('владелец создал приглашение', typeof inviteToken === 'string', invite.rows && invite.rows[0].result);

await asAnon();
const info = await rpc('invite_info', [inviteToken]);
check('приглашение читается без входа', info.rows && info.rows[0].result.valid === true && info.rows[0].result.role === 'viewer', info.rows);

const anonTreeRead = await tryQuery('select * from public.trees where id = $1', [treeId]);
check(
  'аноним не читает таблицы (нет прав или 0 строк)',
  count(anonTreeRead) === 0 || Boolean(anonTreeRead.error),
  anonTreeRead.error || count(anonTreeRead)
);

await as(viewer);
const accepted = await rpc('accept_invite', [inviteToken]);
check('приглашение принято как viewer', accepted.rows && accepted.rows[0].result.role === 'viewer', accepted);

const viewerMine = await rpc('my_trees', []);
check('у зрителя появилось общее древо', viewerMine.rows[0].result.some((t) => t.id === treeId && t.role === 'viewer'), viewerMine.rows[0].result);

const viewerRead = await tryQuery('select * from public.persons where tree_id = $1', [treeId]);
check('зритель видит людей', viewerRead.rows.length === 3, viewerRead.rows.length);

const viewerWrite = await rpc('save_tree_content', [treeId, 3, JSON.stringify([])]);
check('зритель не может писать', viewerWrite.error === 'PT403', viewerWrite);

const viewerInvite = await rpc('create_invite', [treeId, 'editor']);
check('зритель не может приглашать', viewerInvite.error === 'PT403', viewerInvite);

const viewerList = await rpc('tree_members_list', [treeId]);
check('зритель видит участников с почтой', viewerList.rows && viewerList.rows[0].result.length === 2 && !!viewerList.rows[0].result[0].email, viewerList.rows && viewerList.rows[0].result);

/* ── Смена роли ──────────────────────────────────────────────── */

await as(owner);
const promoted = await rpc('member_set_role', [treeId, viewer, 'editor']);
check('владелец повысил до редактора', promoted.rows && promoted.rows[0].result.role === 'editor', promoted);

await as(viewer);
const editorSaved = await rpc('save_tree_content', [treeId, 3, JSON.stringify([{ id: 'z', first: 'Новый' }])]);
check('редактор может писать (версия 4)', Number(editorSaved.rows && editorSaved.rows[0].result) === 4, editorSaved);

const editorRename = await rpc('rename_tree', [treeId, 'Взлом']);
check('редактор не переименовывает древо', editorRename.error === 'PT403', editorRename);

const editorDrop = await rpc('member_remove', [treeId, owner]);
check('редактор не удаляет владельца', editorDrop.error === 'PT403', editorDrop);

const editorDropEditor = await rpc('member_set_role', [treeId, owner, 'viewer']);
check('редактор не меняет роли', editorDropEditor.error === 'PT403', editorDropEditor);

/* ── Отзыв и удаление ────────────────────────────────────────── */

await as(owner);
const kicked = await rpc('member_remove', [treeId, viewer]);
check('владелец отозвал доступ', kicked.rows && kicked.rows[0].result.ok === true, kicked);

await as(viewer);
const afterKick = await tryQuery('select * from public.trees where id = $1', [treeId]);
check('после отзыва древо не читается', count(afterKick) === 0, afterKick.error || count(afterKick));

await as(owner);
const renamed = await rpc('rename_tree', [treeId, 'Новое имя']);
check('владелец переименовал древо', renamed.rows && renamed.rows[0].result === 'Новое имя', renamed.rows);

const deleted = await rpc('delete_tree', [treeId]);
check('владелец удалил древо', deleted.rows && deleted.rows[0].result.ok === true, deleted);

await asPostgres();
const leftovers = await db.query('select (select count(*) from public.persons)::int as p, (select count(*) from public.relations)::int as r, (select count(*) from public.tree_members)::int as m');
check(
  'люди, связи и доступ удалены каскадом',
  leftovers.rows[0].p === 0 && leftovers.rows[0].r === 0 && leftovers.rows[0].m === 0,
  leftovers.rows[0]
);

const invitesLeft = await db.query('select count(*)::int as n from public.invites');
check('приглашения удалены вместе с древом', invitesLeft.rows[0].n === 0, invitesLeft.rows[0].n);

console.log('\nПроверок пройдено: ' + passed + (failed ? ', провалено: ' + failed : ''));
process.exit(failed ? 1 : 0);
