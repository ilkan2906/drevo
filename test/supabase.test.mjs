/* Контракт между клиентом, SQL-схемой Supabase и настройками.
   Проверяет то, что нельзя проверить без живого проекта:
   имена RPC, включённый RLS, политики чтения и запрет записи напрямую. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const migrationsDir = path.join(root, 'supabase/migrations');
const migrationFiles = fs
  .readdirSync(migrationsDir)
  .filter((name) => name.endsWith('.sql'))
  .sort();
const sql = migrationFiles.map((name) => fs.readFileSync(path.join(migrationsDir, name), 'utf8')).join('\n');
const api = read('public/js/api.js');
const config = read('public/js/config.js');
const html = read('public/index.html');

let failed = 0;
const check = (name, cond, extra) => {
  if (cond) console.log('  ok   ' + name);
  else {
    failed++;
    const shown = Array.isArray(extra) ? extra.join(', ') : extra;
    console.log('  FAIL ' + name + (shown !== undefined ? ' -> ' + shown : ''));
  }
};

/* ── 1. Функции базы ↔ вызовы клиента ────────────────────────── */

const sqlFunctions = new Set([...sql.matchAll(/function public\.(\w+)\s*\(/gi)].map((m) => m[1]));
const clientRpcs = new Set([...api.matchAll(/\brpc\('(\w+)'/g)].map((m) => m[1]));

console.log('SQL-функции:', sqlFunctions.size, '| RPC из клиента:', clientRpcs.size);

const missingInSql = [...clientRpcs].filter((name) => !sqlFunctions.has(name));
check('все RPC клиента существуют в SQL', missingInSql.length === 0, missingInSql);

const allowedUnused = new Set(['tree_role', 'tree_snapshot', 'apply_persons']); // внутренние помощники
const unusedInClient = [...sqlFunctions].filter(
  (name) => !clientRpcs.has(name) && !allowedUnused.has(name)
);
check('нет лишних функций без использования', unusedInClient.length === 0, unusedInClient);

/* ── 2. RLS и права ─────────────────────────────────────────── */

const tables = ['trees', 'tree_members', 'persons', 'relations', 'invites', 'stories'];
const noRls = tables.filter(
  (t) => !new RegExp('alter table public\\.' + t + '\\s+enable row level security', 'i').test(sql)
);
check('RLS включён на всех таблицах', noRls.length === 0, noRls);

const writable = tables.filter(
  (t) =>
    !new RegExp(
      'revoke insert, update, delete on public\\.' + t + '\\s+from anon, authenticated',
      'i'
    ).test(sql)
);
check('прямая запись в таблицы отозвана у клиентов', writable.length === 0, writable);

const readTables = ['trees', 'tree_members', 'persons', 'relations'];
const noRead = readTables.filter(
  (t) =>
    !new RegExp('create policy \\w+ on public\\.' + t + '\\s+for select\\s+to authenticated', 'i').test(sql)
);
check('чтение разрешено политикой только участникам', noRead.length === 0, noRead);

const anonRead = readTables.filter((t) =>
  new RegExp('create policy \\w+ on public\\.' + t + '[\\s\\S]{0,120}to anon', 'i').test(sql)
);
check('анонимного чтения таблиц нет', anonRead.length === 0, anonRead);

check(
  'приглашение читается только функцией (не таблицей)',
  /grant execute on function public\.invite_info\(uuid\) to anon, authenticated/i.test(sql)
);

check(
  'публичные карточки закрыты таблицей и открыты только функцией',
  /alter table public\.public_cards enable row level security/i.test(sql) &&
    /revoke all on public\.public_cards from anon, authenticated/i.test(sql) &&
    /grant execute on function public\.public_card\(uuid\) to anon, authenticated/i.test(sql)
);

check('типы связей есть в схеме', /relation_type text not null default 'blood'/i.test(sql));

/* ── 3. Функции, меняющие данные, — security definer ────────── */

const mutating = [
  'create_tree',
  'rename_tree',
  'delete_tree',
  'save_tree_content',
  'member_set_role',
  'member_remove',
  'create_invite',
  'accept_invite'
];
const notDefiner = mutating.filter((name) => {
  const match = new RegExp('function public\\.' + name + '\\s*\\([\\s\\S]*?\\$\\$', 'i').exec(sql);
  if (!match) return true;
  const header = match[0];
  return !/security definer/i.test(header) || !/set search_path = public, pg_temp/i.test(header);
});
check('мутации — security definer с фиксированным search_path', notDefiner.length === 0, notDefiner);

check('версия содержимого проверяется в save_tree_content', /p_version is distinct from v_current/i.test(sql));
check('конфликт версий отдаётся как HTTP 409 (PT409)', /pt409/i.test(sql));
check('зрителю запись запрещена в функции', /v_role = 'viewer'[\s\S]{0,160}PT403/i.test(sql));
check(
  'владельца нельзя понизить или удалить',
  (sql.match(/Нельзя (изменить|удалить) владельца/gi) || []).length >= 2
);

/* ── 4. Конфигурация ────────────────────────────────────────── */

check('config.js объявляет DREVO_CONFIG', /window\.DREVO_CONFIG\s*=/.test(config));
check(
  'в конфиге нет секретных ключей',
  !/eyJ[A-Za-z0-9_-]{20,}/.test(config) && !/service_role\s*[:=]/.test(config) && !/service_role/i.test(api)
);
check('api.js читает только anon key', /supabaseAnonKey/.test(config) && /apikey: ANON/.test(api));
check('config.js подключён до api.js', html.indexOf('js/config.js') < html.indexOf('js/api.js'));

/* ── 5. Простая синтаксическая проверка SQL ─────────────────── */

const dollarQuotes = (sql.match(/\$\$/g) || []).length;
check('блоки $$ сбалансированы', dollarQuotes % 2 === 0, dollarQuotes);

const creates = (sql.match(/create (or replace )?function/gi) || []).length;
const ends = (sql.match(/^\$\$;/gm) || []).length;
check('у каждой функции есть закрывающий $$;', creates === ends, [creates, ends]);

const begins = (sql.match(/\bbegin\b/gi) || []).length;
const endCount = (sql.match(/\bend;/gi) || []).length;
check('begin/end сбалансированы', begins === endCount, [begins, endCount]);

const parens = (sql.match(/\(/g) || []).length - (sql.match(/\)/g) || []).length;
check('скобки сбалансированы', parens === 0, parens);

console.log(failed ? `\nПровалено: ${failed}` : '\nВсе проверки пройдены');
process.exit(failed ? 1 : 0);
