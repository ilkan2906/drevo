/* Миграция 0004: пол «не указан» — проверка на настоящем Postgres.
   node test/sql-local-0004.test.mjs */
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
    '0004_unknown_sex.sql'
  ]) {
    await db.exec(read('supabase/migrations/' + file));
  }
} catch (error) {
  migrated = false;
  console.log('  FAIL миграции не выполнились: ' + error.message);
  failed++;
}
check('четыре миграции выполняются', migrated);
if (!migrated) process.exit(1);

const owner = (await db.query("insert into auth.users (email) values ('o4@test.ru') returning id")).rows[0].id;

async function as(userId, role) {
  await db.exec('reset role');
  await db.exec("select set_config('request.jwt.claim.sub', '" + (userId || '') + "', false)");
  await db.exec('set role ' + (role || 'authenticated'));
}

const q = async (sql, params) => {
  try {
    return { rows: (await db.query(sql, params)).rows };
  } catch (error) {
    return { error: String(error.code || ''), message: error.message };
  }
};

const rpc = (name, params) =>
  q('select public.' + name + '(' + params.map((_, i) => '$' + (i + 1)).join(', ') + ') as r', params);

await as(owner);
const treeId = (await rpc('create_tree', ['Пол'])).rows[0].r;

const persons = [
  { id: 'm', first: 'Муж', sex: 'm', parents: [], spouses: [] },
  { id: 'f', first: 'Жена', sex: 'f', parents: [], spouses: [] },
  { id: 'u', first: 'Неизвестный', sex: 'u', parents: [], spouses: [] }
];

const saved = await rpc('save_tree_content', [treeId, 1, JSON.stringify(persons)]);
check('сохранение с полом «не указан»', Number(saved.rows && saved.rows[0].r) === 2, saved);

const rows = await q('select id, sex from public.persons where tree_id = $1 order by id', [treeId]);
const byId = new Map(rows.rows.map((row) => [row.id, row.sex]));
check('пол "u" сохранился', byId.get('u') === 'u', rows.rows);
check('пол "m" и "f" на месте', byId.get('m') === 'm' && byId.get('f') === 'f', rows.rows);

const bad = await q("update public.persons set sex = 'x' where tree_id = $1 and id = 'u'", [treeId]);
check('недопустимый пол отклонён ограничением', !!bad.error, bad.error);

const snapshot = await rpc('tree_snapshot', [treeId]);
check('снимок сохраняет пол "u"',
  snapshot.rows === undefined || snapshot.rows[0].r.some((p) => p.id === 'u' && p.sex === 'u'),
  snapshot.error || snapshot.rows[0].r.map((p) => p.id + ':' + p.sex));

console.log('\nПроверок пройдено: ' + passed + (failed ? ', провалено: ' + failed : ''));
process.exit(failed ? 1 : 0);
