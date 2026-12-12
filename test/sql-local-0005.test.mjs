/* Миграция 0005: отчество — проверка на Postgres (pglite). */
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
  for (const file of [
    '0001_init.sql',
    '0002_stories_shares_types.sql',
    '0003_events_history_privacy.sql',
    '0004_unknown_sex.sql',
    '0005_middle_name.sql'
  ]) {
    await db.exec(read('supabase/migrations/' + file));
  }
} catch (error) {
  migrated = false;
  console.log('  FAIL миграции не выполнились: ' + error.message);
  failed++;
}
check('пять миграций выполняются', migrated);
if (!migrated) process.exit(1);

const owner = (await db.query("insert into auth.users (email) values ('o5@test.ru') returning id")).rows[0].id;
await db.exec('reset role');
await db.exec("select set_config('request.jwt.claim.sub', '" + owner + "', false)");
await db.exec('set role authenticated');

const q = async (sql, params) => {
  try {
    return { rows: (await db.query(sql, params)).rows };
  } catch (error) {
    return { error: String(error.code || ''), message: error.message };
  }
};
const rpc = (name, params) =>
  q('select public.' + name + '(' + params.map((_, i) => '$' + (i + 1)).join(', ') + ') as r', params);

const treeId = (await rpc('create_tree', ['Отчество'])).rows[0].r;
const persons = [
  { id: 'a', first: 'Алсу', middle: 'Мансуровна', last: 'Насырова', sex: 'f', parents: [], spouses: [] },
  { id: 'b', first: 'Ринат', middle: 'Ильдарович', last: 'Насыров', sex: 'm', parents: [], spouses: ['a'] }
];

const saved = await rpc('save_tree_content', [treeId, 1, JSON.stringify(persons)]);
check('сохранение с отчеством', Number(saved.rows && saved.rows[0].r) === 2, saved);

const rows = await q('select id, middle_name from public.persons where tree_id = $1 order by id', [treeId]);
check('отчество записано', rows.rows[0].middle_name === 'Мансуровна', rows.rows);

await db.exec('reset role');
const snap = await rpc('tree_snapshot', [treeId]);
await db.exec('set role authenticated');
const byId = new Map(snap.rows[0].r.map((p) => [p.id, p]));
check('отчество возвращается в снимке', byId.get('a').middle === 'Мансуровна', byId.get('a'));
check('связи в снимке целы', byId.get('b').spouses.length === 1, byId.get('b').spouses);

const cleared = await rpc('save_tree_content', [
  treeId,
  2,
  JSON.stringify([{ id: 'a', first: 'Алсу', last: 'Насырова', sex: 'f', parents: [], spouses: [] }])
]);
check('сохранение без отчества не ломается', Number(cleared.rows && cleared.rows[0].r) === 3, cleared);
const afterClear = await q("select middle_name from public.persons where tree_id = $1 and id = 'a'", [treeId]);
check('пустое отчество — пустая строка', afterClear.rows[0].middle_name === '', afterClear.rows);

console.log('\nПроверок пройдено: ' + passed + (failed ? ', провалено: ' + failed : ''));
process.exit(failed ? 1 : 0);
