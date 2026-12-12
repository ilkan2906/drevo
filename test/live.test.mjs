/* Живой тест на настоящем проекте Supabase: роли, приглашения, RLS, версии.
   Запуск:
     DREVO_SUPABASE_URL=https://xxxx.supabase.co \
     DREVO_SUPABASE_ANON_KEY=eyJ... node test/live.test.mjs

   Если переменные не заданы, берутся значения из public/js/config.js.
   Тест создаёт своих пользователей (случайные адреса) и своё древо,
   в конце удаляет древо. Требует выключенного «Confirm email» в Auth,
   иначе регистрация вернёт «нужно подтвердить почту». */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const configText = fs.readFileSync(path.join(root, 'public/js/config.js'), 'utf8');

const fromConfig = (key) => {
  const match = new RegExp(key + ":\\s*'([^']*)'").exec(configText);
  return match ? match[1] : '';
};

const BASE = String(process.env.DREVO_SUPABASE_URL || fromConfig('supabaseUrl')).replace(/\/+$/, '');
const ANON = process.env.DREVO_SUPABASE_ANON_KEY || fromConfig('supabaseAnonKey');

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

if (!BASE || !ANON) {
  console.log('Supabase не настроен: заполните public/js/config.js или передайте переменные окружения.');
  console.log('Пропущено (это не ошибка).');
  process.exit(0);
}

console.log('Проект:', BASE);

async function call(pathname, { method = 'GET', body, token, headers = {} } = {}) {
  const base = { apikey: ANON, 'Content-Type': 'application/json' };
  if (token) base.Authorization = 'Bearer ' + token;
  const response = await fetch(BASE + pathname, {
    method,
    headers: Object.assign(base, headers),
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (e) {
    data = null;
  }
  return { status: response.status, data };
}

const rpc = (name, args, token) =>
  call('/rest/v1/rpc/' + name, { method: 'POST', body: args || {}, token });

const stamp = Date.now().toString(36);

async function signUp(label) {
  // example.com Supabase отвергает как невалидный домен
  const email = 'drevo.test.' + stamp + '.' + label + '@gmail.com';
  const password = 'parol12345';
  const result = await call('/auth/v1/signup', {
    method: 'POST',
    body: { email, password, data: { name: 'Тест ' + label } }
  });
  if (!result.data || !result.data.access_token) {
    console.log('  !! регистрация без токена:', JSON.stringify(result.data).slice(0, 200));
    if (result.data && result.data.id) {
      console.log('  !! пользователь создан, но сессии нет → включено подтверждение почты');
    }
    return null;
  }
  return { email, password, token: result.data.access_token, id: result.data.user.id };
}

/* ── 1. Пользователи ─────────────────────────────────────────── */

const ownerUser = await signUp('owner');
check('регистрация владельца', !!ownerUser);
if (!ownerUser) {
  console.log('\nПохоже, в проекте включено подтверждение почты (Auth → Email → Confirm email).');
  console.log('Для теста выключите его или запустите тест вручную после подтверждения.');
  process.exit(1);
}

const viewerUser = await signUp('viewer');
check('регистрация второго пользователя', !!viewerUser);

const strangerUser = await signUp('stranger');
check('регистрация третьего пользователя', !!strangerUser);

/* ── 2. Древо и содержимое ──────────────────────────────────── */

const created = await rpc('create_tree', { p_title: 'Тестовое древо ' + stamp }, ownerUser.token);
const treeId = typeof created.data === 'string' ? created.data : created.data;
check('create_tree вернул id', typeof treeId === 'string' && treeId.length > 10, created);

const myTrees = await rpc('my_trees', {}, ownerUser.token);
check(
  'my_trees показывает своё древо с ролью owner',
  Array.isArray(myTrees.data) && myTrees.data.some((t) => t.id === treeId && t.role === 'owner'),
  myTrees.data
);

const persons = [
  { id: 'p1', first: 'Пётр', last: 'Смирнов', sex: 'm', parents: [], spouses: ['p2'] },
  { id: 'p2', first: 'Анна', last: 'Смирнова', sex: 'f', parents: [], spouses: ['p1'] },
  { id: 'p3', first: 'Иван', last: 'Смирнов', sex: 'm', parents: ['p1', 'p2'], spouses: [] }
];

const saved = await rpc('save_tree_content', { p_tree: treeId, p_version: 1, p_persons: persons }, ownerUser.token);
check('сохранение содержимого → версия 2', Number(saved.data) === 2, saved);

const personsRead = await call(
  '/rest/v1/persons?tree_id=eq.' + treeId + '&select=id,first,parents:position',
  { token: ownerUser.token }
);
check('люди читаются под RLS', Array.isArray(personsRead.data) && personsRead.data.length === 3, personsRead);

const relations = await call(
  '/rest/v1/relations?tree_id=eq.' + treeId + '&select=person_id,relative_id,kind',
  { token: ownerUser.token }
);
const spousePairs = (relations.data || []).filter((r) => r.kind === 'spouse');
check('супруги записаны в обе стороны', spousePairs.length === 2, spousePairs);

const parents = (relations.data || []).filter((r) => r.kind === 'parent');
check('родители записаны', parents.length === 2, parents.length);

/* ── 3. Конфликт версий ─────────────────────────────────────── */

const stale = await rpc('save_tree_content', { p_tree: treeId, p_version: 1, p_persons: [] }, ownerUser.token);
check('устаревшая версия отклонена (409)', stale.status === 409, stale);

const messy = await rpc(
  'save_tree_content',
  {
    p_tree: treeId,
    p_version: 2,
    p_persons: [
      { id: 'a', first: 'A', parents: ['a', 'нет-такого', 'b'], spouses: ['a'] },
      { id: 'b', first: 'B' },
      { id: 'c', first: 'C'.repeat(500) }
    ]
  },
  ownerUser.token
);
check('мусор в связях и длинный текст приняты', Number(messy.data) === 3, messy);

const cleaned = await call('/rest/v1/relations?tree_id=eq.' + treeId + '&select=*', { token: ownerUser.token });
check(
  'самосвязи и несуществующие id отброшены',
  (cleaned.data || []).length === 1 &&
    cleaned.data[0].person_id === 'a' &&
    cleaned.data[0].relative_id === 'b' &&
    cleaned.data[0].relation_type === 'blood',
  cleaned.data
);

/* ── 4. Чужой не видит ничего ───────────────────────────────── */

const strangerRead = await call('/rest/v1/trees?id=eq.' + treeId + '&select=id', { token: strangerUser.token });
check('чужое древо не читается (RLS)', Array.isArray(strangerRead.data) && strangerRead.data.length === 0, strangerRead);

const strangerPersons = await call('/rest/v1/persons?tree_id=eq.' + treeId + '&select=id', {
  token: strangerUser.token
});
check('чужие люди не читаются', (strangerPersons.data || []).length === 0, strangerPersons);

const strangerRpc = await rpc('tree_members_list', { p_tree: treeId }, strangerUser.token);
check('список участников чужого древа закрыт', strangerRpc.status >= 400, strangerRpc);

const strangerWrite = await rpc('save_tree_content', { p_tree: treeId, p_version: 3, p_persons: [] }, strangerUser.token);
check('чужая запись запрещена', strangerWrite.status === 403 || strangerWrite.status === 400, strangerWrite);

/* ── 5. Приглашение зрителем ────────────────────────────────── */

const invite = await rpc('create_invite', { p_tree: treeId, p_role: 'viewer' }, ownerUser.token);
check('владелец создал приглашение', !!invite.data && !!invite.data.token, invite.data);
const token = invite.data && invite.data.token;

const publicInfo = await rpc('invite_info', { p_token: token });
check(
  'приглашение читается без входа',
  publicInfo.status === 200 && publicInfo.data && publicInfo.data.valid === true && publicInfo.data.role === 'viewer',
  publicInfo
);

const accepted = await rpc('accept_invite', { p_token: token }, viewerUser.token);
check('приглашение принято как viewer', accepted.data && accepted.data.role === 'viewer', accepted.data);

const viewerTrees = await rpc('my_trees', {}, viewerUser.token);
check(
  'my_trees у зрителя содержит общее древо',
  Array.isArray(viewerTrees.data) && viewerTrees.data.some((t) => t.id === treeId && t.role === 'viewer'),
  viewerTrees.data
);

const viewerRead = await call('/rest/v1/persons?tree_id=eq.' + treeId + '&select=id', { token: viewerUser.token });
check('зритель видит людей', (viewerRead.data || []).length === 3, viewerRead.data);

const viewerWrite = await rpc('save_tree_content', { p_tree: treeId, p_version: 3, p_persons: [] }, viewerUser.token);
check('зритель НЕ может писать (403)', viewerWrite.status === 403, viewerWrite);

const viewerInvite = await rpc('create_invite', { p_tree: treeId, p_role: 'editor' }, viewerUser.token);
check('зритель не может приглашать', viewerInvite.status === 403, viewerInvite);

const doubleAccept = await rpc('accept_invite', { p_token: token }, viewerUser.token);
check('повторный вход по ссылке безопасен', doubleAccept.data && doubleAccept.data.alreadyMember === true, doubleAccept.data);

/* ── 6. Смена роли и отзыв ──────────────────────────────────── */

const members = await rpc('tree_members_list', { p_tree: treeId }, ownerUser.token);
check('участников двое', Array.isArray(members.data) && members.data.length === 2, members.data);

const promoted = await rpc(
  'member_set_role',
  { p_tree: treeId, p_user: viewerUser.id, p_role: 'editor' },
  ownerUser.token
);
check('владелец повысил зрителя до редактора', promoted.data && promoted.data.role === 'editor', promoted.data);

const viewerNow = await call('/rest/v1/trees?id=eq.' + treeId + '&select=version', { token: viewerUser.token });
const version = Number((viewerNow.data || [{}])[0].version);

const editorWrite = await rpc(
  'save_tree_content',
  { p_tree: treeId, p_version: version, p_persons: [{ id: 'z', first: 'Новый' }] },
  viewerUser.token
);
check('редактор может писать', Number(editorWrite.data) === version + 1, editorWrite);

const ownerOnly = await rpc('rename_tree', { p_tree: treeId, p_title: 'Взлом' }, viewerUser.token);
check('редактор не может переименовать древо', ownerOnly.status === 403, ownerOnly);

const cannotDropOwner = await rpc(
  'member_remove',
  { p_tree: treeId, p_user: ownerUser.id },
  viewerUser.token
);
check('редактор не может удалить владельца', cannotDropOwner.status === 403, cannotDropOwner);

const kicked = await rpc('member_remove', { p_tree: treeId, p_user: viewerUser.id }, ownerUser.token);
check('владелец отозвал доступ', kicked.data && kicked.data.ok === true, kicked.data);

const afterKick = await call('/rest/v1/trees?id=eq.' + treeId + '&select=id', { token: viewerUser.token });
check('после отзыва доступа древо не читается', (afterKick.data || []).length === 0, afterKick.data);

/* ── 7. Удаление ────────────────────────────────────────────── */

const deleted = await rpc('delete_tree', { p_tree: treeId }, ownerUser.token);
check('владелец удалил древо', deleted.data && deleted.data.ok === true, deleted.data);

const afterDelete = await call('/rest/v1/trees?id=eq.' + treeId + '&select=id', { token: ownerUser.token });
check('удалённое древо не читается', (afterDelete.data || []).length === 0, afterDelete.data);

console.log('\nПроверок пройдено: ' + passed + (failed ? ', провалено: ' + failed : ''));
console.log('Тестовые аккаунты остались в Auth: drevo.test.' + stamp + '.*@gmail.com (удалите в Supabase → Authentication)');
process.exit(failed ? 1 : 0);
