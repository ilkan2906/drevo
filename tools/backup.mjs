/* Резервная копия базы через Supabase Management API.
   Запуск: SUPABASE_ACCESS_TOKEN=sbp_... node tools/backup.mjs [папка]

   Складывает в папку (по умолчанию ./backups/<дата>):
     trees.json, persons.json, tree_members.json, relations.json,
     invites.json, stories.json, public_cards.json, auth_users.json (без хешей)
*/
import fs from 'node:fs';
import path from 'node:path';

const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
const REF = process.env.SUPABASE_PROJECT_REF || 'tuhktrsptoegjjxkvmrt';

if (!TOKEN) {
  console.error('Нужен SUPABASE_ACCESS_TOKEN (Supabase → Account → Access Tokens)');
  process.exit(1);
}

const tables = [
  ['trees', 'select * from public.trees'],
  ['persons', 'select * from public.persons'],
  ['tree_members', 'select * from public.tree_members'],
  ['relations', 'select * from public.relations'],
  ['invites', 'select * from public.invites'],
  ['stories', 'select * from public.stories'],
  ['public_cards', 'select token, tree_id, person_id, created_by, created_at, expires_at from public.public_cards'],
  ['auth_users', 'select id, email, created_at, raw_user_meta_data from auth.users']
];

const query = async (sql) => {
  const response = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql })
  });
  const text = await response.text();
  if (!response.ok) throw new Error(response.status + ': ' + text.slice(0, 200));
  return JSON.parse(text);
};

const folder = process.argv[2] || path.join('backups', new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'));
fs.mkdirSync(folder, { recursive: true });

const summary = {};
for (const [name, sql] of tables) {
  try {
    const rows = await query(sql);
    fs.writeFileSync(path.join(folder, name + '.json'), JSON.stringify(rows, null, 2), 'utf8');
    summary[name] = rows.length;
  } catch (error) {
    summary[name] = 'ошибка: ' + error.message;
  }
}

fs.writeFileSync(
  path.join(folder, 'README.txt'),
  'Резервная копия древа от ' + new Date().toISOString() + '\n' +
    'Восстановление: psql или SQL Editor, вставляя строки из persons.json/trees.json.\n' +
    'Полные пользователи (auth) восстанавливаются только через Supabase Auth.\n',
  'utf8'
);

console.log('Готово:', folder);
console.log(summary);
