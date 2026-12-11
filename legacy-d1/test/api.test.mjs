/* Сквозные тесты API: регистрация, роли, приглашения, конфликты версий.
   Node.js читает тот же src/api.js, что и Cloudflare Worker; база — node:sqlite. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { D1Shim } from './d1-shim.mjs';
import { handleApi } from '../src/api.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const schema = fs.readFileSync(path.join(root, 'migrations/0001_init.sql'), 'utf8');

const db = new D1Shim(':memory:');
db.exec(schema);

const env = { DB: db, PBKDF2_ITERATIONS: '1200' };
const ORIGIN = 'https://drevo.test';

let failed = 0;
let passed = 0;
const check = (name, cond, extra) => {
  if (cond) {
    passed++;
    console.log('  ok   ' + name);
  } else {
    failed++;
    console.log('  FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : ''));
  }
};

class Client {
  constructor(origin = ORIGIN) {
    this.origin = origin;
    this.cookie = '';
  }

  async call(method, url, body, extraHeaders = {}) {
    const headers = new Headers(extraHeaders);
    if (this.cookie) headers.set('cookie', this.cookie);
    let payload;
    if (body !== undefined) {
      headers.set('content-type', 'application/json');
      payload = JSON.stringify(body);
    }
    const response = await handleApi(
      new Request(this.origin + url, { method, headers, body: payload }),
      env
    );
    const setCookie = response.headers.get('set-cookie');
    this.lastSetCookie = setCookie || '';
    if (setCookie) {
      const match = setCookie.match(/drevo_session=([^;]*)/);
      this.cookie = match && match[1] ? 'drevo_session=' + match[1] : '';
    }
    const raw = await response.text();
    let data = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch (e) {
      data = raw;
    }
    return { status: response.status, data };
  }

  get(url) { return this.call('GET', url); }
  post(url, body) { return this.call('POST', url, body === undefined ? {} : body); }
  put(url, body) { return this.call('PUT', url, body); }
  patch(url, body) { return this.call('PATCH', url, body); }
  del(url) { return this.call('DELETE', url); }
}

const person = (id, extra = {}) =>
  Object.assign(
    { id, first: 'Имя' + id, last: 'Фамилия', sex: 'm', birth: '', parents: [], spouses: [] },
    extra
  );

/* ── 1. Регистрация и владелец ─────────────────────────────────── */

const owner = new Client();
const reg = await owner.post('/api/auth/register', {
  email: 'Owner@Example.com',
  password: 'parol12345',
  name: 'Владелец'
});
check('регистрация: 200', reg.status === 200, reg);
check('регистрация: cookie сессии выдана', owner.cookie.startsWith('drevo_session='), owner.cookie);
check('регистрация: почта приведена к нижнему регистру', reg.data.user.email === 'owner@example.com', reg.data.user);
check('регистрация: создано своё древо с ролью owner', reg.data.trees.length === 1 && reg.data.trees[0].role === 'owner', reg.data.trees);

const treeId = reg.data.trees[0].id;

const weak = new Client();
const shortPass = await weak.post('/api/auth/register', { email: 'a@b.ru', password: '123' });
check('короткий пароль отклонён', shortPass.status === 400, shortPass);

const dup = new Client();
const duplicate = await dup.post('/api/auth/register', { email: 'owner@example.com', password: 'parol12345' });
check('повторная регистрация той же почты — 409', duplicate.status === 409, duplicate);

const badEmail = new Client();
const emailCheck = await badEmail.post('/api/auth/register', { email: 'не-почта', password: 'parol12345' });
check('некорректная почта отклонена', emailCheck.status === 400, emailCheck);

const me = await owner.get('/api/me');
check('/api/me: пользователь и список деревьев', me.status === 200 && me.data.trees.length === 1, me.data);

const anonymous = new Client();
const noAuth = await anonymous.get('/api/me');
check('/api/me без cookie — 401', noAuth.status === 401, noAuth);

const noAuthTree = await anonymous.get('/api/trees/' + treeId);
check('чужое древо без входа — 401', noAuthTree.status === 401, noAuthTree);

/* ── 2. Содержимое дерева ─────────────────────────────────────── */

const empty = await owner.get('/api/trees/' + treeId);
check('новое древо пустое, версия 1', empty.status === 200 && empty.data.persons.length === 0 && empty.data.tree.version === 1, empty.data);
check('владелец видит свою роль', empty.data.tree.role === 'owner', empty.data.tree);

const firstSave = await owner.put('/api/trees/' + treeId + '/content', {
  version: 1,
  persons: [
    person('p1', { first: 'Пётр', last: 'Смирнов', sex: 'm' }),
    person('p2', { first: 'Анна', last: 'Смирнова', sex: 'f', spouses: ['p1'] }),
    person('p3', { first: 'Иван', last: 'Смирнов', parents: ['p1', 'p2'] })
  ]
});
check('сохранение содержимого: 200 и версия 2', firstSave.status === 200 && firstSave.data.version === 2, firstSave);

const loaded = await owner.get('/api/trees/' + treeId);
const byId = Object.fromEntries(loaded.data.persons.map((p) => [p.id, p]));
check('загружено 3 человека', loaded.data.persons.length === 3, loaded.data.persons.length);
check('связь «родители» сохранена', byId.p3.parents.sort().join(',') === 'p1,p2', byId.p3.parents);
check('связь «супруги» двусторонняя', byId.p1.spouses.includes('p2') && byId.p2.spouses.includes('p1'), [byId.p1.spouses, byId.p2.spouses]);
check('поля человека не потерялись', byId.p1.first === 'Пётр' && byId.p2.sex === 'f', byId.p1);

const stale = await owner.put('/api/trees/' + treeId + '/content', { version: 1, persons: [] });
check('устаревшая версия — 409 (защита от потери правок)', stale.status === 409 && stale.data.version === 2, stale);

const conflictNoData = await owner.put('/api/trees/' + treeId + '/content', { version: 2, persons: 'нет' });
check('persons не массив — 400', conflictNoData.status === 400, conflictNoData);

/* нормализация опасных/битых связей */
const messy = await owner.put('/api/trees/' + treeId + '/content', {
  version: 2,
  persons: [
    { id: 'a', first: 'A', parents: ['a', 'нет-такого', 'b'], spouses: ['a'] },
    { id: 'b', first: 'B', spouses: ['a', 'b'] },
    { id: 'a', first: 'дубль id' },
    { id: '../злой', first: 'x' },
    { id: 'c', first: 'C'.repeat(500) }
  ]
});
check('мусор в связях принят и почищен', messy.status === 200, messy);

const cleaned = await owner.get('/api/trees/' + treeId);
const ids = cleaned.data.persons.map((p) => p.id).sort();
check('лишние id отброшены, дубли склеены', ids.join(',') === 'a,b,c', ids);
const nodeA = cleaned.data.persons.find((p) => p.id === 'a');
check('самосвязи удалены, чужие ссылки тоже', nodeA.parents.join(',') === 'b' && nodeA.spouses.join(',') === 'b', nodeA);
const nodeC = cleaned.data.persons.find((p) => p.id === 'c');
check('длинный текст обрезан', nodeC.first.length === 120, nodeC.first.length);

/* ── 3. Приглашения и роли ────────────────────────────────────── */

/* одинаковые id людей в разных древах не должны конфликтовать */
const secondTree = (await owner.post('/api/trees', { title: 'Вторая семья' })).data.tree;
const secondSave = await owner.put('/api/trees/' + secondTree.id + '/content', {
  version: 1,
  persons: [person('p1', { first: 'Другой' }), person('p2', { parents: ['p1'] })]
});
check('одинаковые id людей в разных древах допустимы', secondSave.status === 200, secondSave);

const firstAfterSecond = await owner.get('/api/trees/' + treeId);
const secondAfter = await owner.get('/api/trees/' + secondTree.id);
check(
  'древа не смешиваются',
  firstAfterSecond.data.persons.length === 3 && secondAfter.data.persons.length === 2,
  [firstAfterSecond.data.persons.length, secondAfter.data.persons.length]
);

const guest = new Client();
await guest.post('/api/auth/register', { email: 'guest@example.com', password: 'parol12345', name: 'Гость' });
const guestMe = await guest.get('/api/me');
const guestTree = guestMe.data.trees[0].id;
check('второй пользователь получил своё древо', guestTree !== treeId, [guestTree, treeId]);

const stranger = await guest.get('/api/trees/' + treeId);
check('чужое древо недоступно (404, без раскрытия)', stranger.status === 404, stranger);

const notOwnerInvite = await guest.post('/api/trees/' + guestTree + '/invites', { role: 'viewer' });
check('приглашение в своё древо создаётся (владелец)', notOwnerInvite.status === 200 && notOwnerInvite.data.url.includes('/join/'), notOwnerInvite.data);

const invite = await owner.post('/api/trees/' + treeId + '/invites', { role: 'viewer' });
check('владелец создал инвайт viewer', invite.status === 200 && invite.data.role === 'viewer', invite);
const token = invite.data.token;

const publicInfo = await anonymous.get('/api/invites/' + token);
check('инвайт читается без входа (название древа)', publicInfo.status === 200 && publicInfo.data.valid === true && publicInfo.data.treeTitle.length > 0, publicInfo.data);

const accept = await guest.post('/api/invites/' + token + '/accept');
check('гость принял приглашение как viewer', accept.status === 200 && accept.data.role === 'viewer', accept);

const guestRead = await guest.get('/api/trees/' + treeId);
check('зритель видит древо', guestRead.status === 200 && guestRead.data.tree.role === 'viewer', guestRead.status);

const guestWrite = await guest.put('/api/trees/' + treeId + '/content', {
  version: guestRead.data.tree.version,
  persons: [person('hack')]
});
check('зритель НЕ может сохранять — 403', guestWrite.status === 403, guestWrite);

const guestRename = await guest.patch('/api/trees/' + treeId, { title: 'Взлом' });
check('зритель не может переименовать древо', guestRename.status === 403, guestRename);

const guestInvite = await guest.post('/api/trees/' + treeId + '/invites', { role: 'editor' });
check('зритель не может приглашать', guestInvite.status === 403, guestInvite);

const guestMembers = await guest.get('/api/trees/' + treeId + '/members');
check('участники видны всем участникам', guestMembers.status === 200 && guestMembers.data.members.length === 2, guestMembers.data);

const promote = await owner.patch('/api/trees/' + treeId + '/members/' + guestMe.data.user.id, { role: 'editor' });
check('владелец повысил зрителя до редактора', promote.status === 200 && promote.data.role === 'editor', promote);

const guestNow = await guest.get('/api/trees/' + treeId);
check('редактор видит роль editor', guestNow.data.tree.role === 'editor', guestNow.data.tree.role);

const guestSave = await guest.put('/api/trees/' + treeId + '/content', {
  version: guestNow.data.tree.version,
  persons: [person('p1', { first: 'Пётр', last: 'Смирнов' }), person('p2', { first: 'Анна', spouses: ['p1'] })]
});
check('редактор сохраняет изменения', guestSave.status === 200, guestSave);

const ownerSeesEdit = await owner.get('/api/trees/' + treeId);
check('владелец видит правку редактора', ownerSeesEdit.data.persons.length === 2, ownerSeesEdit.data.persons.length);

const demote = await guest.patch('/api/trees/' + treeId + '/members/' + guestMe.data.user.id, { role: 'viewer' });
check('редактор не может менять роли', demote.status === 403, demote);

const removeOwner = await guest.del('/api/trees/' + treeId + '/members/' + me.data.user.id);
check('участник не может удалить владельца', removeOwner.status === 403, removeOwner);

const kick = await owner.del('/api/trees/' + treeId + '/members/' + guestMe.data.user.id);
check('владелец удалил участника', kick.status === 200, kick);

const afterKick = await guest.get('/api/trees/' + treeId);
check('после удаления доступа нет', afterKick.status === 404, afterKick);

/* повторное принятие того же инвайта возвращает доступ */
const reaccept = await guest.post('/api/invites/' + token + '/accept');
check('повторный вход по той же ссылке снова даёт доступ', reaccept.status === 200 && reaccept.data.role === 'viewer', reaccept);

/* истёкшее приглашение */
db.prepare(
  "INSERT INTO invites (token, tree_id, role, created_by, expires_at) VALUES ('expiredtoken', ?, 'editor', ?, datetime('now','-1 day'))"
)
  .bind(treeId, me.data.user.id)
  .run();
const expiredInfo = await anonymous.get('/api/invites/expiredtoken');
check('истёкший инвайт помечен недействительным', expiredInfo.status === 200 && expiredInfo.data.valid === false, expiredInfo.data);

const other = new Client();
await other.post('/api/auth/register', { email: 'late@example.com', password: 'parol12345' });
const expiredAccept = await other.post('/api/invites/expiredtoken/accept');
check('истёкший инвайт не принимается (410)', expiredAccept.status === 410, expiredAccept);

const unknownInvite = await anonymous.get('/api/invites/нет-такого');
check('неизвестный инвайт — 404', unknownInvite.status === 404, unknownInvite);

/* ── 4. Вход, выход, CSRF ─────────────────────────────────────── */

const fresh = new Client();
const wrong = await fresh.post('/api/auth/login', { email: 'owner@example.com', password: 'неверный' });
check('неверный пароль — 401', wrong.status === 401 && !fresh.cookie, wrong);

const login = await fresh.post('/api/auth/login', { email: 'OWNER@example.com', password: 'parol12345' });
check('вход с другой раскладкой регистра почты', login.status === 200 && fresh.cookie.startsWith('drevo_session='), login);

const logout = await fresh.post('/api/auth/logout');
check(
  'выход очищает cookie',
  logout.status === 200 && /drevo_session=;.*Max-Age=0/.test(fresh.lastSetCookie),
  fresh.lastSetCookie
);
const afterLogout = await fresh.get('/api/me');
check('после выхода /api/me — 401', afterLogout.status === 401, afterLogout);

const csrf = await owner.call('POST', '/api/trees', { title: 'x' }, { origin: 'https://evil.test' });
check('запрос с чужого origin отклонён', csrf.status === 403, csrf);

/* ── 5. Большое дерево и удаление ─────────────────────────────── */

const bigTree = (await owner.post('/api/trees', { title: 'Большое' })).data.tree;
const people = [];
for (let i = 0; i < 400; i++) {
  const id = 'q' + i;
  people.push(
    person(id, {
      first: 'Человек' + i,
      parents: i > 0 ? ['q' + Math.floor((i - 1) / 2)] : [],
      spouses: i % 10 === 0 ? ['q' + (i + 1)] : []
    })
  );
}
const bigSave = await owner.put('/api/trees/' + bigTree.id + '/content', { version: 1, persons: people });
check('400 человек сохраняются одним запросом', bigSave.status === 200 && bigSave.data.persons === 400, bigSave);

const bigLoad = await owner.get('/api/trees/' + bigTree.id);
check('400 человек читаются обратно', bigLoad.data.persons.length === 400, bigLoad.data.persons.length);
check('связи в большом дереве целы',
  bigLoad.data.persons.filter((p) => p.parents.length).length === 399,
  bigLoad.data.persons.filter((p) => p.parents.length).length);

const renamed = await owner.patch('/api/trees/' + bigTree.id, { title: 'Родословная' });
check('переименование древа владельцем', renamed.status === 200 && renamed.data.title === 'Родословная', renamed);

const deletedTree = await owner.del('/api/trees/' + bigTree.id);
check('владелец удалил древо', deletedTree.status === 200, deletedTree);
const goneTree = await owner.get('/api/trees/' + bigTree.id);
check('удалённое древо недоступно', goneTree.status === 404, goneTree);
const personsLeft = await env.DB.prepare('SELECT COUNT(*) AS n FROM persons WHERE tree_id = ?')
  .bind(bigTree.id)
  .first();
check('люди удалённого древа вычищены из базы', Number(personsLeft.n) === 0, personsLeft);

const unknownRoute = await owner.get('/api/что-то');
check('неизвестный маршрут — 404', unknownRoute.status === 404, unknownRoute);

console.log('\nПроверок пройдено: ' + passed + (failed ? ', провалено: ' + failed : ''));
process.exit(failed ? 1 : 0);
