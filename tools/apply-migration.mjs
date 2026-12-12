/* Применение миграции 0002 через Supabase Management API.
   Токен берётся из переменной окружения SUPABASE_ACCESS_TOKEN (в файл не пишется). */
import fs from 'node:fs';

const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
const REF = 'tuhktrsptoegjjxkvmrt';
const API = 'https://api.supabase.com/v1';

if (!TOKEN) {
  console.error('Нет SUPABASE_ACCESS_TOKEN');
  process.exit(1);
}

async function api(path, options = {}) {
  const response = await fetch(API + path, {
    method: options.method || 'GET',
    headers: {
      Authorization: 'Bearer ' + TOKEN,
      'Content-Type': 'application/json'
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (e) {
    data = text;
  }
  return { status: response.status, data };
}

const projects = await api('/projects');
console.log('проекты:', projects.status, Array.isArray(projects.data) ? projects.data.map((p) => p.id + ' ' + p.name + ' [' + p.status + ']') : projects.data);

const sql = fs.readFileSync('supabase/migrations/0002_stories_shares_types.sql', 'utf8');
console.log('размер миграции:', sql.length, 'символов');

const run = await api('/projects/' + REF + '/database/query', {
  method: 'POST',
  body: { query: sql }
});
console.log('миграция:', run.status, JSON.stringify(run.data).slice(0, 400));

const verify = await api('/projects/' + REF + '/database/query', {
  method: 'POST',
  body: {
    query: `select
      (select count(*) from information_schema.columns
        where table_schema='public' and table_name='relations' and column_name='relation_type') as relation_type_col,
      (select count(*) from pg_tables where schemaname='public' and tablename in ('stories','public_cards')) as new_tables,
      (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where n.nspname='public' and p.proname in ('save_story','delete_story','share_person','public_card','revoke_person_share')) as new_functions`
  }
});
console.log('проверка:', verify.status, JSON.stringify(verify.data));

const authConfig = await api('/projects/' + REF + '/config/auth');
console.log('auth сейчас:', authConfig.status, JSON.stringify({
  mailer_autoconfirm: authConfig.data && authConfig.data.mailer_autoconfirm,
  disable_signup: authConfig.data && authConfig.data.disable_signup,
  external_email_enabled: authConfig.data && authConfig.data.external_email_enabled
}));
