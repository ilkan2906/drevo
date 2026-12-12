/* Миграция 0003 на настоящем Postgres (pglite): события, комментарии,
   история версий, смещения, приватность, публичная ссылка на древо.
   node test/sql-local-0003.test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

let PGlite;
try {
  ({ PGlite } = await import('@electric-sql/pglite'));
} catch (e) {
  console.log('@electric-sql/pglite не установлен — тест пропущен.');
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

await db.exec(`
  create schema if not exists auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text unique not null,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );
  create or replace function auth.uid()
  returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  end $$;
  grant usage on schema auth to anon, authenticated;
`);

let migrated = true;
try {
  await db.exec(read('supabase/migrations/0001_init.sql'));
  await db.exec(read('supabase/migrations/0002_stories_shares_types.sql'));
  await db.exec(read('supabase/migrations/0003_events_history_privacy.sql'));
} catch (error) {
  migrated = false;
  console.log('  FAIL миграции не выполнились: ' + error.message);
  failed++;
}
check('все три миграции выполняются', migrated);
if (!migrated) process.exit(1);

const owner = (await db.query("insert into auth.users (email) values ('o3@test.ru') returning id")).rows[0].id;
const viewer = (await db.query("insert into auth.users (email) values ('v3@test.ru') returning id")).rows[0].id;
const stranger = (await db.query("insert into auth.users (email) values ('s3@test.ru') returning id")).rows[0].id;

async function as(userId, role) {
  await db.exec('reset role');
  await db.exec("select set_config('request.jwt.claim.sub', '" + (userId || '') + "', false)");
  await db.exec('set role ' + (role || 'authenticated'));
}

async function q(sql, params) {
  try {
    return { rows: (await db.query(sql, params)).rows };
  } catch (error) {
    return { error: String(error.code || ''), message: error.message };
  }
}

const rpc = (name, params) =>
  q('select public.' + name + '(' + params.map((_, i) => '$' + (i + 1)).join(', ') + ') as r', params);

/* ── Основа ──────────────────────────────────────────────────── */

await as(owner);
const treeId = (await rpc('create_tree', ['События'])).rows[0].r;

const persons = [
  { id: 'a', first: 'Дед', last: 'Тестов', sex: 'm', parents: [], spouses: ['b'], offsetX: 12, offsetY: -8 },
  { id: 'b', first: 'Бабушка', last: 'Тестова', sex: 'f', parents: [], spouses: ['a'] },
  { id: 'c', first: 'Внук', last: 'Тестов', sex: 'm', parents: ['a', 'b'], spouses: [] }
];

const saved = await rpc('save_tree_content', [treeId, 1, JSON.stringify(persons)]);
check('сохранение людей', Number(saved.rows && saved.rows[0].r) === 2, saved);

const offsets = await q('select id, offset_x, offset_y from public.persons where tree_id = $1 order by id', [treeId]);
check('смещения карточек сохранены', offsets.rows[0].offset_x === 12 && offsets.rows[0].offset_y === -8, offsets.rows);

/* ── История ─────────────────────────────────────────────────── */

const hist = await q('select id, version, persons from public.tree_history where tree_id = $1 order by id', [treeId]);
check('история записала версию', hist.rows.length === 1 && hist.rows[0].version === 1, hist.rows);

const second = await rpc('save_tree_content', [treeId, 2, JSON.stringify([{ id: 'a', first: 'Дед', last: 'Тестов', spouses: [] }])]);
check('вторая версия сохранена', Number(second.rows && second.rows[0].r) === 3, second);

const hist2 = await q('select id, version, persons from public.tree_history where tree_id = $1 order by id', [treeId]);
check('история растёт', hist2.rows.length === 2, hist2.rows.length);
check('в истории полный снимок (3 человека)', hist2.rows[1].persons === 3, hist2.rows[1].persons);

const restored = await rpc('restore_version', [treeId, hist2.rows[1].id]);
check('откат к версии работает', Number(restored.rows && restored.rows[0].r) === 4, restored);

const afterRestore = await q('select count(*)::int as n from public.persons where tree_id = $1', [treeId]);
check('после отката люди вернулись', afterRestore.rows[0].n === 3, afterRestore.rows[0].n);

const restoredOffsets = await q('select offset_x, offset_y from public.persons where tree_id = $1 and id = $2', [treeId, 'a']);
check('откат сохранил смещения', restoredOffsets.rows[0].offset_x === 12, restoredOffsets.rows[0]);

/* ── События ─────────────────────────────────────────────────── */

const event = await rpc('save_event', [treeId, null, 'a', 'marriage', '12.06.1950', 'Москва', 'Венчание']);
check('событие создаётся', event.rows && event.rows[0].r && !!event.rows[0].r.id, event);

const events = await q('select kind, date_text, place from public.events where tree_id = $1', [treeId]);
check('участник читает события', events.rows.length === 1 && events.rows[0].kind === 'marriage', events.rows);

const badEvent = await rpc('save_event', [treeId, null, 'нет-такого', 'other', '', '', '']);
check('событие к несуществующему человеку отклонено', badEvent.error === 'PT404', badEvent);

const removed = await rpc('delete_event', [treeId, event.rows[0].r.id]);
check('событие удаляется', removed.rows && removed.rows[0].r.ok === true, removed);

/* ── Комментарии ─────────────────────────────────────────────── */

const comment = await rpc('save_comment', [treeId, 'a', 'Это точно дед']);
check('комментарий создаётся', comment.rows && !!comment.rows[0].r.id, comment);
const commentId = comment.rows[0].r.id;

const emptyComment = await rpc('save_comment', [treeId, 'a', '   ']);
check('пустой комментарий отклонён', emptyComment.error === 'PT400', emptyComment);

const comments = await q('select body from public.comments where tree_id = $1', [treeId]);
check('комментарий читается', comments.rows.length === 1 && comments.rows[0].body === 'Это точно дед', comments.rows);

await as(stranger);
const strangerComment = await rpc('save_comment', [treeId, 'a', 'чужой']);
check('чужой не может комментировать', strangerComment.error === 'PT403', strangerComment);

/* приглашаем зрителя */
await as(owner);
const invite = await rpc('create_invite', [treeId, 'viewer']);
await as(viewer);
const accepted = await rpc('accept_invite', [invite.rows[0].r.token]);
check('зритель принял приглашение', accepted.rows && accepted.rows[0].r.role === 'viewer', accepted.rows);

const viewerComment = await rpc('save_comment', [treeId, 'a', 'Зритель тоже может написать']);
check('зритель может комментировать', viewerComment.rows && !!viewerComment.rows[0].r.id, viewerComment);

const viewerRestore = await rpc('restore_version', [treeId, hist2.rows[0].id]);
check('зритель не может откатывать', viewerRestore.error === 'PT403', viewerRestore);

const viewerPrivacy = await rpc('set_tree_privacy', [treeId, false]);
check('зритель не меняет приватность', viewerPrivacy.error === 'PT403', viewerPrivacy);

const viewerShare = await rpc('share_tree', [treeId, 7]);
check('зритель не может делиться древом', viewerShare.error === 'PT403', viewerShare);

const viewerEvent = await rpc('save_event', [treeId, null, 'a', 'move', '1960', 'Казань', '']);
check('зритель не может добавлять события', viewerEvent.error === 'PT403', viewerEvent);

/* ── Владелец ────────────────────────────────────────────────── */

await as(owner);
const privacy = await rpc('set_tree_privacy', [treeId, true]);
check('владелец включает приватность', privacy.rows && privacy.rows[0].r.hide_living === true, privacy);

const ownerDeletes = await rpc('delete_comment', [treeId, commentId]);
check('владелец удаляет чужой комментарий', ownerDeletes.rows && ownerDeletes.rows[0].r.ok === true, ownerDeletes);

/* ── Публичная ссылка на древо ───────────────────────────────── */

const shared = await rpc('share_tree', [treeId, 7]);
check('древо расшарено', shared.rows && !!shared.rows[0].r.token, shared);
const token = shared.rows[0].r.token;

await as(null, 'anon');
const card = await rpc('public_card', [token]);
check('аноним видит древо по ссылке', card.rows && card.rows[0].r && card.rows[0].r.kind === 'tree', card.rows && card.rows[0].r.kind);
check('в публичном древе все люди', card.rows[0].r.persons.length === 3, card.rows[0].r.persons.length);
const first = card.rows[0].r.persons.find((p) => p.id === 'c');
check('в публичном снимке есть родители', first && first.parents.length === 2, first && first.parents);

console.log('\nПроверок пройдено: ' + passed + (failed ? ', провалено: ' + failed : ''));
process.exit(failed ? 1 : 0);
