/* HTTP API семейного древа на Cloudflare Workers + D1.
   Любая операция начинается с проверки членства в древе и роли:
   viewer — только чтение, editor — правки, owner — ещё и доступ/приглашения. */

import {
  currentUser,
  createSession,
  destroySession,
  readSessionToken,
  sessionCookie,
  clearedCookie,
  hashPassword,
  verifyPassword,
  randomHex,
  normalizeEmail,
  isValidEmail,
  DEFAULT_ITERATIONS
} from './auth.js';

const MAX_PERSONS = 5000;
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const INVITE_DAYS = 7;
const WRITE_ROLES = ['owner', 'editor'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: Object.assign(
      {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store'
      },
      headers
    )
  });

const fail = (status, message, extra) =>
  json(Object.assign({ error: message }, extra || {}), status);

const text = (value, max) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

const nowSql = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

async function readJson(request) {
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_BODY_BYTES) throw new HttpError(413, 'Слишком большой запрос');
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) throw new HttpError(413, 'Слишком большой запрос');
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object');
    return parsed;
  } catch (e) {
    throw new HttpError(400, 'Некорректный JSON в запросе');
  }
}

async function runBatched(env, statements, chunk = 80) {
  for (let i = 0; i < statements.length; i += chunk) {
    await env.DB.batch(statements.slice(i, i + chunk));
  }
}

/* ── Роли ───────────────────────────────────────────────────────── */

async function membership(env, treeId, userId) {
  if (!userId) return null;
  return env.DB.prepare(
    'SELECT role FROM tree_members WHERE tree_id = ? AND user_id = ?'
  )
    .bind(treeId, userId)
    .first();
}

async function requireRole(env, treeId, user, roles) {
  if (!user) throw new HttpError(401, 'Нужно войти в аккаунт');
  const member = await membership(env, treeId, user.id);
  // 404, а не 403: не раскрываем существование чужих деревьев
  if (!member) throw new HttpError(404, 'Древо не найдено или нет доступа');
  if (roles && roles.indexOf(member.role) === -1) {
    throw new HttpError(
      403,
      member.role === 'viewer'
        ? 'У вас режим «Только просмотр» — изменения недоступны'
        : 'Недостаточно прав для этого действия'
    );
  }
  return member.role;
}

function canWrite(role) {
  return WRITE_ROLES.indexOf(role) !== -1;
}

/* ── Сериализация Content ───────────────────────────────────────── */

function personsPayload(personRows, relationRows) {
  const map = new Map();
  for (const row of personRows) {
    map.set(row.id, {
      id: row.id,
      first: row.first,
      last: row.last,
      maiden: row.maiden,
      sex: row.sex,
      birth: row.birth,
      birthPlace: row.birth_place,
      death: row.death,
      deathPlace: row.death_place,
      bio: row.bio,
      parents: [],
      spouses: []
    });
  }
  for (const rel of relationRows) {
    const person = map.get(rel.person_id);
    if (!person || !map.has(rel.relative_id)) continue;
    if (rel.kind === 'parent') {
      if (person.parents.indexOf(rel.relative_id) === -1) person.parents.push(rel.relative_id);
    } else if (rel.kind === 'spouse') {
      if (person.spouses.indexOf(rel.relative_id) === -1) person.spouses.push(rel.relative_id);
    }
  }
  return Array.from(map.values());
}

function normalizePersons(input) {
  if (!Array.isArray(input)) throw new HttpError(400, 'Поле persons должно быть массивом');
  if (input.length > MAX_PERSONS) {
    throw new HttpError(413, 'В древе может быть не больше ' + MAX_PERSONS + ' человек');
  }

  const byId = new Map();
  input.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') return;
    const id = raw.id == null ? '' : String(raw.id);
    if (!/^[\w.-]{1,64}$/.test(id) || byId.has(id)) return;
    byId.set(id, {
      id,
      first: text(raw.first, 120),
      last: text(raw.last, 120),
      maiden: text(raw.maiden, 120),
      sex: raw.sex === 'f' ? 'f' : 'm',
      birth: text(raw.birth, 60),
      birthPlace: text(raw.birthPlace, 200),
      death: text(raw.death, 60),
      deathPlace: text(raw.deathPlace, 200),
      bio: text(raw.bio, 5000),
      position: index,
      parents: [],
      spouses: [],
      source: raw
    });
  });

  const linkIds = (value, selfId) => {
    const list = Array.isArray(value) ? value : [];
    const out = [];
    for (const item of list) {
      const id = item && typeof item === 'object' ? String(item.id || '') : String(item || '');
      if (!id || id === selfId || !byId.has(id) || out.indexOf(id) !== -1) continue;
      out.push(id);
    }
    return out.slice(0, 64);
  };

  for (const person of byId.values()) {
    person.parents = linkIds(person.source.parents, person.id);
    person.spouses = linkIds(person.source.spouses, person.id);
    delete person.source;
  }

  return byId;
}

/* ── Роутер ─────────────────────────────────────────────────────── */

export async function handleApi(request, env) {
  try {
    return await route(request, env);
  } catch (error) {
    if (error instanceof HttpError) return fail(error.status, error.message);
    console.error('api error:', error && error.stack ? error.stack : error);
    return fail(500, 'Внутренняя ошибка сервера');
  }
}

async function route(request, env) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean);

  // мутации принимаем только со своего origin (cookie SameSite + эта проверка)
  if (method !== 'GET' && method !== 'HEAD') {
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) {
      throw new HttpError(403, 'Запрос с другого домена запрещён');
    }
  }

  if (parts[0] !== 'api') throw new HttpError(404, 'Неизвестный метод API');

  const user = await currentUser(request, env);
  const requireUser = () => {
    if (!user) throw new HttpError(401, 'Нужно войти в аккаунт');
    return user;
  };

  const p = parts.slice(1); // без 'api'

  /* ── Авторизация ── */
  if (p[0] === 'auth' && p[1] === 'register' && method === 'POST') {
    return register(request, env, url);
  }
  if (p[0] === 'auth' && p[1] === 'login' && method === 'POST') {
    return login(request, env, url);
  }
  if (p[0] === 'auth' && p[1] === 'logout' && method === 'POST') {
    await destroySession(env, readSessionToken(request));
    return json({ ok: true }, 200, { 'set-cookie': clearedCookie(url) });
  }
  if (p[0] === 'me' && method === 'GET') {
    requireUser();
    return json({ user, trees: await listTrees(env, user.id) });
  }

  /* ── Приглашения ── */
  if (p[0] === 'invites' && p.length === 2 && method === 'GET') {
    return inviteInfo(env, p[1]);
  }
  if (p[0] === 'invites' && p[2] === 'accept' && method === 'POST') {
    return acceptInvite(env, requireUser(), p[1]);
  }

  /* ── Деревья ── */
  if (p[0] === 'trees' && p.length === 1 && method === 'GET') {
    requireUser();
    return json({ trees: await listTrees(env, user.id) });
  }
  if (p[0] === 'trees' && p.length === 1 && method === 'POST') {
    return createTree(request, env, requireUser());
  }

  if (p[0] === 'trees' && p.length >= 2) {
    const treeId = p[1];

    if (p.length === 2 && method === 'GET') {
      return getTree(env, treeId, requireUser());
    }
    if (p.length === 2 && method === 'PATCH') {
      await requireRole(env, treeId, requireUser(), ['owner']);
      const body = await readJson(request);
      const title = text(body.title, 120);
      if (!title) throw new HttpError(400, 'Название не может быть пустым');
      await env.DB.prepare("UPDATE trees SET title = ?, updated_at = datetime('now') WHERE id = ?")
        .bind(title, treeId)
        .run();
      return json({ ok: true, title });
    }
    if (p.length === 2 && method === 'DELETE') {
      await requireRole(env, treeId, requireUser(), ['owner']);
      await runBatched(env, [
        env.DB.prepare('DELETE FROM invites WHERE tree_id = ?').bind(treeId),
        env.DB.prepare('DELETE FROM relations WHERE tree_id = ?').bind(treeId),
        env.DB.prepare('DELETE FROM persons WHERE tree_id = ?').bind(treeId),
        env.DB.prepare('DELETE FROM tree_members WHERE tree_id = ?').bind(treeId),
        env.DB.prepare('DELETE FROM trees WHERE id = ?').bind(treeId)
      ]);
      return json({ ok: true });
    }
    if (p.length === 3 && p[2] === 'content' && method === 'PUT') {
      const role = await requireRole(env, treeId, requireUser());
      if (!canWrite(role)) throw new HttpError(403, 'У вас режим «Только просмотр» — изменения недоступны');
      return putContent(request, env, treeId);
    }

    /* участники */
    if (p.length === 3 && p[2] === 'members' && method === 'GET') {
      await requireRole(env, treeId, requireUser());
      return json({ members: await listMembers(env, treeId) });
    }
    if (p.length === 4 && p[2] === 'members') {
      const actorRole = await requireRole(env, treeId, requireUser());
      if (actorRole !== 'owner') throw new HttpError(403, 'Менять доступ может только владелец древа');
      return memberAction(request, env, treeId, p[3], method);
    }

    /* приглашения */
    if (p.length === 3 && p[2] === 'invites' && method === 'POST') {
      const actorRole = await requireRole(env, treeId, requireUser());
      if (actorRole !== 'owner') throw new HttpError(403, 'Приглашать может только владелец древа');
      return createInvite(request, env, url, treeId, user);
    }
  }

  throw new HttpError(404, 'Неизвестный метод API');
}

/* ── Регистрация и вход ─────────────────────────────────────────── */

async function listTrees(env, userId) {
  const rows = await env.DB.prepare(
    'SELECT t.id AS id, t.title AS title, m.role AS role ' +
      'FROM trees t JOIN tree_members m ON m.tree_id = t.id ' +
      'WHERE m.user_id = ? ORDER BY t.created_at'
  )
    .bind(userId)
    .all();
  return rows.results || [];
}

async function register(request, env, url) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';
  const name = text(body.name, 80) || email.split('@')[0] || 'Родственник';

  if (!isValidEmail(email)) throw new HttpError(400, 'Укажите корректный e-mail');
  if (password.length < 8) throw new HttpError(400, 'Пароль должен быть не короче 8 символов');
  if (password.length > 200) throw new HttpError(400, 'Слишком длинный пароль');

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) throw new HttpError(409, 'Эта почта уже зарегистрирована — войдите в аккаунт');

  const userId = 'u_' + randomHex(8);
  const iterations = Number(env.PBKDF2_ITERATIONS) || DEFAULT_ITERATIONS;
  const passwordRecord = await hashPassword(password, iterations);

  const treeId = 't_' + randomHex(8);
  const treeTitle = 'Моё семейное древо';

  await env.DB.batch([
    env.DB.prepare('INSERT INTO users (id, email, name, password) VALUES (?, ?, ?, ?)').bind(
      userId,
      email,
      name,
      passwordRecord
    ),
    env.DB.prepare('INSERT INTO trees (id, title, owner_id) VALUES (?, ?, ?)').bind(
      treeId,
      treeTitle,
      userId
    ),
    env.DB.prepare('INSERT INTO tree_members (tree_id, user_id, role) VALUES (?, ?, ?)').bind(
      treeId,
      userId,
      'owner'
    )
  ]);

  const token = await createSession(env, userId);
  return json(
    {
      user: { id: userId, email, name },
      trees: [{ id: treeId, title: treeTitle, role: 'owner' }]
    },
    200,
    { 'set-cookie': sessionCookie(token, url) }
  );
}

async function login(request, env, url) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!isValidEmail(email) || !password) throw new HttpError(400, 'Укажите почту и пароль');

  const row = await env.DB.prepare('SELECT id, email, name, password FROM users WHERE email = ?')
    .bind(email)
    .first();

  // одинаковый ответ на «нет пользователя» и «неверный пароль»
  const ok = row ? await verifyPassword(password, row.password) : false;
  if (!ok) throw new HttpError(401, 'Неверная почта или пароль');

  const token = await createSession(env, row.id);
  return json(
    { user: { id: row.id, email: row.email, name: row.name }, trees: await listTrees(env, row.id) },
    200,
    { 'set-cookie': sessionCookie(token, url) }
  );
}

/* ── Деревья ────────────────────────────────────────────────────── */

async function createTree(request, env, user) {
  const body = await readJson(request);
  const title = text(body.title, 120) || 'Семейное древо';
  const treeId = 't_' + randomHex(8);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO trees (id, title, owner_id) VALUES (?, ?, ?)').bind(treeId, title, user.id),
    env.DB.prepare('INSERT INTO tree_members (tree_id, user_id, role) VALUES (?, ?, ?)').bind(
      treeId,
      user.id,
      'owner'
    )
  ]);
  return json({ tree: { id: treeId, title, role: 'owner' }, trees: await listTrees(env, user.id) });
}

async function listMembers(env, treeId) {
  const rows = await env.DB.prepare(
    'SELECT m.user_id AS id, u.name AS name, u.email AS email, m.role AS role, m.created_at AS since ' +
      'FROM tree_members m JOIN users u ON u.id = m.user_id WHERE m.tree_id = ? ' +
      "ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END, u.name"
  )
    .bind(treeId)
    .all();
  return rows.results || [];
}

async function getTree(env, treeId, user) {
  const role = await requireRole(env, treeId, user);
  const tree = await env.DB.prepare(
    'SELECT id, title, version, owner_id FROM trees WHERE id = ?'
  )
    .bind(treeId)
    .first();
  if (!tree) throw new HttpError(404, 'Древо не найдено');

  const [personRows, relationRows, members] = await Promise.all([
    env.DB.prepare('SELECT * FROM persons WHERE tree_id = ? ORDER BY position, id').bind(treeId).all(),
    env.DB.prepare('SELECT person_id, relative_id, kind FROM relations WHERE tree_id = ?')
      .bind(treeId)
      .all(),
    listMembers(env, treeId)
  ]);

  return json({
    tree: { id: tree.id, title: tree.title, version: tree.version, ownerId: tree.owner_id, role },
    members,
    persons: personsPayload(personRows.results || [], relationRows.results || [])
  });
}

async function putContent(request, env, treeId) {
  const body = await readJson(request);
  const current = await env.DB.prepare('SELECT version FROM trees WHERE id = ?').bind(treeId).first();
  if (!current) throw new HttpError(404, 'Древо не найдено');

  const version = Number(body.version);
  if (!Number.isFinite(version)) throw new HttpError(400, 'Не передана версия древа');
  if (version !== current.version) {
    return json(
      { error: 'Древо изменилось в другом окне — загрузите свежую версию', version: current.version },
      409
    );
  }

  const persons = normalizePersons(body.persons);
  const statements = [
    env.DB.prepare('DELETE FROM relations WHERE tree_id = ?').bind(treeId),
    env.DB.prepare('DELETE FROM persons WHERE tree_id = ?').bind(treeId)
  ];

  const insertPerson = env.DB.prepare(
    'INSERT INTO persons (id, tree_id, first, last, maiden, sex, birth, birth_place, death, death_place, bio, position) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const person of persons.values()) {
    statements.push(
      insertPerson.bind(
        person.id,
        treeId,
        person.first,
        person.last,
        person.maiden,
        person.sex,
        person.birth,
        person.birthPlace,
        person.death,
        person.deathPlace,
        person.bio,
        person.position
      )
    );
  }

  const insertRelation = env.DB.prepare(
    'INSERT OR IGNORE INTO relations (tree_id, person_id, relative_id, kind) VALUES (?, ?, ?, ?)'
  );
  for (const person of persons.values()) {
    for (const parentId of person.parents) {
      statements.push(insertRelation.bind(treeId, person.id, parentId, 'parent'));
    }
    for (const spouseId of person.spouses) {
      statements.push(insertRelation.bind(treeId, person.id, spouseId, 'spouse'));
      statements.push(insertRelation.bind(treeId, spouseId, person.id, 'spouse'));
    }
  }

  await runBatched(env, statements);

  const updated = await env.DB.prepare(
    "UPDATE trees SET version = version + 1, updated_at = datetime('now') WHERE id = ? AND version = ?"
  )
    .bind(treeId, version)
    .run();

  if (!updated.meta || updated.meta.changes === 0) {
    return json({ error: 'Древо изменилось в другом окне — загрузите свежую версию' }, 409);
  }

  return json({ ok: true, version: version + 1, persons: persons.size });
}

/* ── Участники ─────────────────────────────────────────────────── */

async function memberAction(request, env, treeId, userId, method) {
  const target = await env.DB.prepare(
    'SELECT role FROM tree_members WHERE tree_id = ? AND user_id = ?'
  )
    .bind(treeId, userId)
    .first();
  if (!target) throw new HttpError(404, 'Участник не найден');
  if (target.role === 'owner') throw new HttpError(400, 'Нельзя изменить или удалить владельца древа');

  if (method === 'PATCH') {
    const body = await readJson(request);
    const role = body.role === 'editor' ? 'editor' : body.role === 'viewer' ? 'viewer' : null;
    if (!role) throw new HttpError(400, 'Роль должна быть editor или viewer');
    await env.DB.prepare('UPDATE tree_members SET role = ? WHERE tree_id = ? AND user_id = ?')
      .bind(role, treeId, userId)
      .run();
    return json({ ok: true, role });
  }

  if (method === 'DELETE') {
    await env.DB.prepare('DELETE FROM tree_members WHERE tree_id = ? AND user_id = ?')
      .bind(treeId, userId)
      .run();
    return json({ ok: true });
  }

  throw new HttpError(405, 'Метод не поддерживается');
}

/* ── Приглашения ────────────────────────────────────────────────── */

async function createInvite(request, env, url, treeId, user) {
  const body = await readJson(request);
  const role = body.role === 'editor' || body.role === 'viewer' ? body.role : null;
  if (!role) throw new HttpError(400, 'Роль приглашения: editor или viewer');

  const token = randomHex(20);
  await env.DB.prepare(
    "INSERT INTO invites (token, tree_id, role, created_by, expires_at) VALUES (?, ?, ?, ?, datetime('now', ?))"
  )
    .bind(token, treeId, role, user.id, '+' + INVITE_DAYS + ' days')
    .run();

  return json({
    token,
    role,
    days: INVITE_DAYS,
    url: url.origin + '/join/' + token
  });
}

async function findInvite(env, token) {
  return env.DB.prepare(
    'SELECT i.token, i.role, i.tree_id, i.expires_at, t.title AS tree_title ' +
      'FROM invites i JOIN trees t ON t.id = i.tree_id WHERE i.token = ?'
  )
    .bind(String(token || ''))
    .first();
}

async function inviteInfo(env, token) {
  const invite = await findInvite(env, token);
  if (!invite) throw new HttpError(404, 'Приглашение не найдено или отозвано');
  const valid = invite.expires_at > nowSql();
  return json({
    valid,
    treeTitle: invite.tree_title,
    role: invite.role,
    expiresAt: invite.expires_at
  });
}

async function acceptInvite(env, user, token) {
  const invite = await findInvite(env, token);
  if (!invite) throw new HttpError(404, 'Приглашение не найдено или отозвано');
  if (invite.expires_at <= nowSql()) throw new HttpError(410, 'Срок действия приглашения истёк');

  const existing = await membership(env, invite.tree_id, user.id);
  if (!existing) {
    await env.DB.prepare('INSERT INTO tree_members (tree_id, user_id, role) VALUES (?, ?, ?)')
      .bind(invite.tree_id, user.id, invite.role)
      .run();
  }

  return json({
    treeId: invite.tree_id,
    treeTitle: invite.tree_title,
    role: existing ? existing.role : invite.role,
    alreadyMember: !!existing
  });
}
