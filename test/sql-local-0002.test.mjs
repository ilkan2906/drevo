/* Миграция 0002 на настоящем Postgres (pglite): типы связей, истории, публичные карточки.
   node test/sql-local-0002.test.mjs */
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
} catch (error) {
  migrated = false;
  console.log('  FAIL миграции не выполнились: ' + error.message);
  failed++;
}
check('обе миграции выполняются', migrated);

if (!migrated) process.exit(1);

const owner = (await db.query("insert into auth.users (email) values ('o@test.ru') returning id")).rows[0].id;
const viewer = (await db.query("insert into auth.users (email) values ('v@test.ru') returning id")).rows[0].id;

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
  q(
    'select public.' + name + '(' + params.map((_, i) => '$' + (i + 1)).join(', ') + ') as r',
    params
  );

/* ── Древо с типами связей ───────────────────────────────────── */

await as(owner);
const treeId = (await rpc('create_tree', ['Типы'])).rows[0].r;

const persons = [
  { id: 'a', first: 'Отец', sex: 'm', parents: [], spouses: [{ id: 'b', type: 'divorced' }] },
  { id: 'b', first: 'Мать', sex: 'f', parents: [], spouses: [{ id: 'a', type: 'divorced' }] },
  { id: 'c', first: 'Сын', sex: 'm', parents: [{ id: 'a', type: 'blood' }, { id: 'b', type: 'blood' }], spouses: [] },
  { id: 'd', first: 'Приёмный', sex: 'm', parents: [{ id: 'a', type: 'adoptive' }], spouses: [] }
];

const saved = await rpc('save_tree_content', [treeId, 1, JSON.stringify(persons)]);
check('сохранение с типами связей', Number(saved.rows && saved.rows[0].r) === 2, saved);

const rels = await q(
  'select person_id, relative_id, kind, relation_type from public.relations where tree_id = $1 order by person_id',
  [treeId]
);
check('связи записаны', rels.rows.length === 5, rels.rows.length);

const adoptive = rels.rows.filter((r) => r.relation_type === 'adoptive');
check('усыновление сохранено', adoptive.length === 1 && adoptive[0].person_id === 'd', adoptive);

const divorced = rels.rows.filter((r) => r.relation_type === 'divorced');
check('развод сохранён в обе стороны', divorced.length === 2, divorced);

const blood = rels.rows.filter((r) => r.kind === 'parent' && r.relation_type === 'blood');
check('кровные связи по умолчанию', blood.length === 2, blood.length);

/* старый формат (строки) тоже должен работать */
const savedOld = await rpc('save_tree_content', [
  treeId,
  2,
  JSON.stringify([
    { id: 'x', first: 'X', spouses: ['y'] },
    { id: 'y', first: 'Y', spouses: ['x'] },
    { id: 'z', first: 'Z', parents: ['x', 'y'] }
  ])
]);
check('старый формат связей (строки) принят', Number(savedOld.rows && savedOld.rows[0].r) === 3, savedOld);
const defaultTypes = await q(
  'select distinct relation_type from public.relations where tree_id = $1',
  [treeId]
);
check('без типа подставляется blood/married',
  defaultTypes.rows.every((r) => r.relation_type === 'blood' || r.relation_type === 'married'),
  defaultTypes.rows);

/* ── Истории ─────────────────────────────────────────────────── */

const story = await rpc('save_story', [treeId, null, 'Как познакомились', 'Длинный текст истории', 'x']);
check('история создаётся', story.rows && story.rows[0].r && !!story.rows[0].r.id, story);
const storyId = story.rows[0].r.id;

const stories = await q('select id, title, body from public.stories where tree_id = $1', [treeId]);
check('участник читает истории', stories.rows.length === 1 && stories.rows[0].title === 'Как познакомились', stories.rows);

const emptyStory = await rpc('save_story', [treeId, null, '  ', '', '']);
check('пустая история отклонена', emptyStory.error === 'PT400', emptyStory);

const updated = await rpc('save_story', [treeId, storyId, 'Новый заголовок', 'Новый текст', 'x']);
check('история обновляется', updated.rows && updated.rows[0].r.id === storyId, updated);

const removed = await rpc('delete_story', [treeId, storyId]);
check('история удаляется', removed.rows && removed.rows[0].r.ok === true, removed);

/* ── Публичные карточки ──────────────────────────────────────── */

const share = await rpc('share_person', [treeId, 'z', 7]);
check('карточка расшарена', share.rows && !!share.rows[0].r.token, share);
const token = share.rows[0].r.token;

await as(null, 'anon');
const card = await rpc('public_card', [token]);
check('аноним открывает карточку по ссылке', card.rows && card.rows[0].r && card.rows[0].r.person.first === 'Z', card.rows);
check('в карточке есть родители', card.rows[0].r.parents.length === 2, card.rows[0].r.parents);
check('в карточке есть название древа', typeof card.rows[0].r.treeTitle === 'string', card.rows[0].r.treeTitle);
check('аноним не читает таблицу public_cards', (await q('select * from public.public_cards')).rows === undefined);

const unknown = await rpc('public_card', ['00000000-0000-0000-0000-000000000000']);
check('неизвестный токен → null', unknown.rows && unknown.rows[0].r === null, unknown.rows);

/* отзыв ссылки */
await as(owner);
const revoked = await rpc('revoke_person_share', [treeId, token]);
check('ссылка отзывается', revoked.rows && revoked.rows[0].r.ok === true, revoked);

await as(null, 'anon');
const afterRevoke = await rpc('public_card', [token]);
check('отозванная ссылка не работает', afterRevoke.rows && afterRevoke.rows[0].r === null, afterRevoke.rows);

/* ── Права зрителя ───────────────────────────────────────────── */

await as(owner);
const invite = await rpc('create_invite', [treeId, 'viewer']);
await as(null, 'anon');
await rpc('invite_info', [invite.rows[0].r.token]);
await as(viewer);
await rpc('accept_invite', [invite.rows[0].r.token]);

const viewerStory = await rpc('save_story', [treeId, null, 'Взлом', 'текст', 'x']);
check('зритель не может писать историю', viewerStory.error === 'PT403', viewerStory);

const viewerShare = await rpc('share_person', [treeId, 'z']);
check('зритель не может делиться карточкой', viewerShare.error === 'PT403', viewerShare);

const viewerRead = await q('select count(*)::int as n from public.stories where tree_id = $1', [treeId]);
check('зритель читает истории', viewerRead.rows && viewerRead.rows[0].n === 0, viewerRead.rows);

console.log('\nПроверок пройдено: ' + passed + (failed ? ', провалено: ' + failed : ''));
process.exit(failed ? 1 : 0);
