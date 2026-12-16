/* Клиент Supabase без библиотек: Auth (GoTrue) + PostgREST + RPC.
   Чтение идёт напрямую из таблиц под RLS, любые изменения — через функции в базе,
   поэтому роль пользователя проверяет сервер, а не браузер. */
(function (global) {
  'use strict';

  const CONFIG = global.DREVO_CONFIG || {};
  const BASE = String(CONFIG.supabaseUrl || '').replace(/\/+$/, '');
  const ANON = String(CONFIG.supabaseAnonKey || '');
  const SESSION_KEY = 'drevo.session';

  class ApiError extends Error {
    constructor(status, message, data) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.data = data || null;
    }
  }

  const ready = () => Boolean(BASE && ANON);

  /* ── Сессия ─────────────────────────────────────────────────── */

  function readSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function writeSession(session) {
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) {
      /* приватный режим */
    }
  }

  function sessionFromToken(data) {
    if (!data || !data.access_token) return null;
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || null,
      expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      user: data.user || null
    };
    writeSession(session);
    return session;
  }

  function toUser(user) {
    if (!user) return null;
    const meta = user.user_metadata || {};
    return { id: user.id, email: user.email || '', name: meta.name || '' };
  }

  /* ── Ошибки ─────────────────────────────────────────────────── */

  const AUTH_MESSAGES = [
    [/invalid login credentials/i, 'Неверная почта или пароль'],
    [/email not confirmed/i, 'Почта не подтверждена — проверьте письмо и войдите'],
    [/user already registered|already been registered/i, 'Эта почта уже зарегистрирована — войдите в аккаунт'],
    [/password should be at least (\d+)/i, 'Пароль должен быть не короче 8 символов'],
    [/invalid email|unable to validate email/i, 'Укажите корректный e-mail'],
    [/for security purposes.*after (\d+)/i, 'Слишком много попыток — подождите немного'],
    [/signups not allowed|signup is disabled/i, 'Регистрация в проекте отключена'],
    [/email address.*invalid/i, 'Укажите корректный e-mail']
  ];

  function authError(status, data) {
    const raw =
      (data && (data.msg || data.message || data.error_description || data.error)) ||
      (status === 429 ? 'Слишком много попыток — подождите немного' : 'Не удалось войти');
    for (const pair of AUTH_MESSAGES) {
      const match = pair[0].exec(String(raw));
      if (match) {
        return new ApiError(/already registered/i.test(raw) ? 409 : status, pair[1], data);
      }
    }
    if (status === 401) return new ApiError(401, 'Неверная почта или пароль', data);
    return new ApiError(status, String(raw), data);
  }

  function restError(status, data) {
    const code = data && data.code;
    const message =
      (data && (data.message || data.details)) || 'Ошибка сервера (' + status + ')';
    // RLS-отказ PostgREST иногда отдаёт 401/400 с кодом 42501
    if (code === '42501' && status !== 403) return new ApiError(403, message, data);
    if (status === 409) return new ApiError(409, message, data);
    if (status === 401) return new ApiError(401, 'Нужно войти в аккаунт', data);
    return new ApiError(status, message, data);
  }

  /* ── Низкий уровень ─────────────────────────────────────────── */

  async function rawPost(path, body, token) {
    // с новыми ключами sb_publishable_... Authorization передаётся только для пользователя
    const headers = {
      apikey: ANON,
      'Content-Type': 'application/json'
    };
    if (token && token !== ANON) headers.Authorization = 'Bearer ' + token;

    let response;
    try {
      response = await fetch(BASE + path, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(body || {})
      });
    } catch (e) {
      throw new ApiError(0, 'Нет связи с сервером');
    }
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (e) {
      data = null;
    }
    return { response, data };
  }

  let refreshing = null;

  async function refresh() {
    const session = readSession();
    if (!session || !session.refresh_token) return null;
    if (!refreshing) {
      refreshing = rawPost('/auth/v1/token?grant_type=refresh_token', {
        refresh_token: session.refresh_token
      })
        .then(({ response, data }) => {
          if (!response.ok || !data || !data.access_token) {
            writeSession(null);
            return null;
          }
          return sessionFromToken(data) || null;
        })
        .catch(() => null)
        .finally(() => {
          refreshing = null;
        });
    }
    return refreshing;
  }

  /** Запрос к PostgREST/GoTrue с авторизацией и однократным обновлением токена. */
  async function request(path, options, retry) {
    options = options || {};
    let session = readSession();
    if (session && session.expires_at && session.expires_at - 30000 < Date.now()) {
      session = (await refresh()) || readSession();
    }

    let response;
    try {
      const headers = { apikey: ANON, 'Content-Type': 'application/json' };
      if (session && session.access_token) headers.Authorization = 'Bearer ' + session.access_token;
      response = await fetch(BASE + path, {
        method: options.method || 'GET',
        headers: headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body)
      });
    } catch (e) {
      throw new ApiError(0, 'Нет связи с сервером');
    }

    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (e) {
      data = null;
    }

    if (!response.ok) {
      if (response.status === 401 && retry !== false && session && session.refresh_token) {
        const next = await refresh();
        if (next) return request(path, options, false);
      }
      throw restError(response.status, data);
    }

    return data;
  }

  const rpc = (name, args) =>
    request('/rest/v1/rpc/' + name, { method: 'POST', body: args || {} });

  const rpcAll = (name, args) => rpc(name, args);

  /* ── Аккаунт ────────────────────────────────────────────────── */

  async function me() {
    const session = readSession();
    if (!session || !session.access_token) throw new ApiError(401, 'Нужно войти в аккаунт');
    let user = session.user;
    if (!user) {
      user = await request('/auth/v1/user');
      writeSession(Object.assign({}, session, { user: user }));
    }
    const trees = await rpc('my_trees');
    return { user: toUser(user), trees: trees || [] };
  }

  async function trees() {
    const list = await rpc('my_trees');
    return { trees: list || [] };
  }

  async function register(email, password, name) {
    const { response, data } = await rawPost('/auth/v1/signup', {
      email: email,
      password: password,
      data: name ? { name: name } : {}
    });
    if (!response.ok) throw authError(response.status, data);

    const token = data && data.access_token ? data : data && data.session;
    if (!token || !token.access_token) {
      // в проекте включено подтверждение почты
      return { needsConfirmation: true, user: { email: email, name: name }, trees: [] };
    }
    sessionFromToken(token);
    return me();
  }

  async function login(email, password) {
    const { response, data } = await rawPost('/auth/v1/token?grant_type=password', {
      email: email,
      password: password
    });
    if (!response.ok) throw authError(response.status, data);
    sessionFromToken(data);
    return me();
  }

  async function logout() {
    const session = readSession();
    writeSession(null);
    if (!session || !session.access_token) return;
    try {
      await fetch(BASE + '/auth/v1/logout', {
        method: 'POST',
        headers: { apikey: ANON, Authorization: 'Bearer ' + session.access_token }
      });
    } catch (e) {
      /* всё равно выходим локально */
    }
  }

  /* ── Древо ──────────────────────────────────────────────────── */

  function personsFromRows(rows, relations) {
    const map = new Map();
    for (const row of rows || []) {
      map.set(row.id, {
        id: row.id,
        first: row.first || '',
        middle: row.middle_name || '',
        last: row.last || '',
        maiden: row.maiden || '',
        sex: row.sex === 'f' ? 'f' : row.sex === 'u' ? 'u' : 'm',
        birth: row.birth || '',
        birthPlace: row.birth_place || '',
        residence: row.residence || '',
        death: row.death || '',
        deathPlace: row.death_place || '',
        burialPlace: row.burial_place || '',
        note: row.note || '',
      mentions: Array.isArray(row.mentions) ? row.mentions : [],
      tags: Array.isArray(row.tags) ? row.tags : [],
        lifeStatus: row.life_status || '',
        locked: !!row.locked,
        bio: row.bio || '',
        parents: [],
        spouses: [],
        parentTypes: {},
        spouseTypes: {}
      });
    }
    for (const rel of relations || []) {
      const person = map.get(rel.person_id);
      if (!person || !map.has(rel.relative_id)) continue;
      if (rel.kind === 'parent') {
        if (person.parents.indexOf(rel.relative_id) === -1) person.parents.push(rel.relative_id);
        if (rel.relation_type && rel.relation_type !== 'blood') {
          person.parentTypes[rel.relative_id] = rel.relation_type;
        }
      } else if (rel.kind === 'spouse') {
        if (person.spouses.indexOf(rel.relative_id) === -1) person.spouses.push(rel.relative_id);
        if (rel.relation_type && rel.relation_type !== 'married') {
          person.spouseTypes[rel.relative_id] = rel.relation_type;
        }
      }
    }
    return Array.from(map.values());
  }

  /** Связи уходят в базу объектами только когда тип отличается от обычного. */
  function linksForSave(person) {
    const parents = (person.parents || []).map((id) => {
      const type = person.parentTypes && person.parentTypes[id];
      return type && type !== 'blood' ? { id: id, type: type } : id;
    });
    const spouses = (person.spouses || []).map((id) => {
      const type = person.spouseTypes && person.spouseTypes[id];
      return type && type !== 'married' ? { id: id, type: type } : id;
    });
    return { parents: parents, spouses: spouses };
  }

  async function getTree(id) {
    const treeId = encodeURIComponent(id);
    const [rows, persons, relations, members] = await Promise.all([
      request('/rest/v1/trees?id=eq.' + treeId + '&select=id,title,version,owner_id'),
      request('/rest/v1/persons?tree_id=eq.' + treeId + '&select=*&order=position.asc'),
      request('/rest/v1/relations?tree_id=eq.' + treeId + '&select=person_id,relative_id,kind,relation_type'),
      rpc('tree_members_list', { p_tree: id })
    ]);

    const tree = (rows || [])[0];
    if (!tree) throw new ApiError(404, 'Древо не найдено или нет доступа');

    const mine = (await rpc('my_trees')) || [];
    const own = mine.filter((t) => t.id === tree.id)[0];
    const role = own ? own.role : 'viewer';

    return {
      tree: { id: tree.id, title: tree.title, version: tree.version, ownerId: tree.owner_id, role: role },
      members: members || [],
      persons: personsFromRows(persons, relations)
    };
  }

  async function saveTree(id, version, persons) {
    const payload = (persons || []).map((person) => {
      const links = linksForSave(person);
      return Object.assign({}, person, {
        parents: links.parents,
        spouses: links.spouses,
        middle: String(person.middle || ''),
        parentTypes: undefined,
        spouseTypes: undefined
      });
    });
    const next = await rpc('save_tree_content', {
      p_tree: id,
      p_version: version,
      p_persons: payload
    });
    return { ok: true, version: Number(next) };
  }

  async function createTree(title) {
    const id = await rpc('create_tree', { p_title: title || 'Семейное древо' });
    const trees = (await rpc('my_trees')) || [];
    return {
      tree: { id: id, title: title || 'Семейное древо', role: 'owner' },
      trees: trees
    };
  }

  async function renameTree(id, title) {
    const saved = await rpc('rename_tree', { p_tree: id, p_title: title });
    return { ok: true, title: saved };
  }

  async function deleteTree(id) {
    await rpc('delete_tree', { p_tree: id });
    return { ok: true };
  }

  /* ── Участники ──────────────────────────────────────────────── */

  async function members(id) {
    const list = await rpc('tree_members_list', { p_tree: id });
    return { members: list || [] };
  }

  async function setMemberRole(id, userId, role) {
    return rpc('member_set_role', { p_tree: id, p_user: userId, p_role: role });
  }

  async function removeMember(id, userId) {
    return rpc('member_remove', { p_tree: id, p_user: userId });
  }

  /* ── Приглашения ────────────────────────────────────────────── */

  async function createInvite(id, role) {
    const result = await rpc('create_invite', { p_tree: id, p_role: role });
    // ссылка не привязана к типу хостинга: /древо/?invite=<токен>
    const base = new URL('.', location.href).href;
    return Object.assign({}, result, {
      url: base + '?invite=' + encodeURIComponent(result.token)
    });
  }

  async function inviteInfo(token) {
    const info = await rpc('invite_info', { p_token: token });
    if (!info) throw new ApiError(404, 'Приглашение не найдено или отозвано');
    return info;
  }

  async function acceptInvite(token) {
    return rpc('accept_invite', { p_token: token });
  }

  /* ── Восстановление пароля ──────────────────────────────────── */

  async function resendConfirmation(email) {
    const { response, data } = await rawPost('/auth/v1/resend', { type: 'signup', email: email });
    if (!response.ok) throw new ApiError(response.status, (data && (data.msg || data.message)) || 'Не удалось отправить письмо');
    return { ok: true };
  }


  /** Подтверждение почты 6-значным кодом из письма. */
  /** Забирает сессию из ссылки подтверждения: #access_token=… */
  function acceptAuthHash() {
    let hash = '';
    try {
      hash = String(location.hash || '').replace(/^#/, '');
    } catch (e) {
      return false;
    }
    if (!hash || hash.indexOf('access_token=') === -1) return false;
    const params = new URLSearchParams(hash);
    const token = params.get('access_token');
    if (!token) return false;
    const type = params.get('type') || '';
    writeSession({
      access_token: token,
      refresh_token: params.get('refresh_token') || '',
      expires_at: Date.now() + (Number(params.get('expires_in')) || 3600) * 1000,
      user: null
    });
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch (e) {
      /* ignore */
    }
    return type || 'signup';
  }


  /* ── Аккаунт: пароль, почта, удаление ──────────────────────── */

  async function changePassword(currentPassword, newPassword) {
    const session = readSession();
    const email = session && session.user && session.user.email;
    if (!email) throw new ApiError(401, 'Нужно войти в аккаунт');
    // проверяем текущий пароль повторным входом
    const check = await rawPost('/auth/v1/token?grant_type=password', { email: email, password: currentPassword });
    if (!check.response.ok) throw new ApiError(400, 'Текущий пароль неверный', check.data);
    const { response, data } = await request('/auth/v1/user', {
      method: 'PUT',
      body: JSON.stringify({ password: newPassword })
    });
    if (!response.ok) throw authError(response.status, data);
    return { ok: true };
  }

  async function changeEmail(newEmail) {
    const session = readSession();
    const user = (session && session.user) || {};
    const name = (user.user_metadata && user.user_metadata.name) || '';
    const { response, data } = await request('/auth/v1/user', {
      method: 'PUT',
      body: JSON.stringify({ email: newEmail, data: { name: name } })
    });
    if (!response.ok) throw authError(response.status, data);
    return { ok: true, needsConfirmation: true };
  }

  async function deleteAccount() {
    return rpc('account_delete', {});
  }

  /* ── Двухфакторная защита (TOTP) ───────────────────────────── */

  async function mfaEnroll() {
    const { response, data } = await request('/auth/v1/factors', {
      method: 'POST',
      body: JSON.stringify({ factor_type: 'totp', friendly_name: 'Древо семьи' })
    });
    if (!response.ok) throw authError(response.status, data);
    return data;
  }

  async function mfaChallenge(factorId) {
    const { response, data } = await request('/auth/v1/factors/' + factorId + '/challenge', { method: 'POST', body: '{}' });
    if (!response.ok) throw authError(response.status, data);
    return data;
  }

  async function mfaVerify(factorId, challengeId, code) {
    const { response, data } = await request('/auth/v1/factors/' + factorId + '/verify', {
      method: 'POST',
      body: JSON.stringify({ challenge_id: challengeId, code: String(code).trim() })
    });
    if (!response.ok) throw authError(response.status, data);
    return data;
  }

  async function verifySignupCode(email, token) {
    const { response, data } = await rawPost('/auth/v1/verify', {
      type: 'signup',
      email: email,
      token: String(token || '').trim()
    });
    if (!response.ok) {
      const message = (data && (data.msg || data.message || data.error_description)) || 'Неверный или просроченный код';
      throw new ApiError(response.status, /expired|invalid/i.test(message) ? 'Код неверный или истёк — запросите новый' : message);
    }
    const session = sessionFromToken(data);
    if (session) {
      writeSession(session);
      const trees = await rpc('my_trees');
      return { user: toUser(session.user), trees: trees || [] };
    }
    if (data && data.access_token) {
      return { user: toUser(data.user), trees: (await rpc('my_trees')) || [] };
    }
    throw new ApiError(400, 'Не удалось подтвердить код');
  }

  async function recover(email) {
    const { response, data } = await rawPost('/auth/v1/recover', { email: email });
    if (!response.ok) throw authError(response.status, data);
    return { ok: true };
  }

  async function updatePassword(password) {
    const session = readSession();
    if (!session || !session.access_token) throw new ApiError(401, 'Ссылка восстановления устарела');
    let response;
    try {
      response = await fetch(BASE + '/auth/v1/user', {
        method: 'PUT',
        headers: {
          apikey: ANON,
          Authorization: 'Bearer ' + session.access_token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ password: password })
      });
    } catch (e) {
      throw new ApiError(0, 'Нет связи с сервером');
    }
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (e) {
      data = null;
    }
    if (!response.ok) throw authError(response.status, data);
    return { ok: true };
  }

  /** Разбирает ссылку из письма: #access_token=...&refresh_token=...&type=recovery */
  function acceptRecoveryLink() {
    const hash = String(location.hash || '').replace(/^#/, '');
    if (!hash) return false;
    const params = new URLSearchParams(hash);
    if (params.get('type') !== 'recovery') return false;
    const access = params.get('access_token');
    const refresh = params.get('refresh_token');
    if (!access) return false;
    writeSession({
      access_token: access,
      refresh_token: refresh || null,
      expires_at: Date.now() + (Number(params.get('expires_in')) || 3600) * 1000,
      user: null
    });
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch (e) {
      /* ignore */
    }
    return true;
  }

  /* ── Истории ────────────────────────────────────────────────── */

  async function stories(treeId) {
    const rows =
      (await request(
        '/rest/v1/stories?tree_id=eq.' + encodeURIComponent(treeId) +
          '&select=id,person_id,title,body,updated_at&order=updated_at.desc'
      )) || [];
    return rows.map((row) => ({
      id: row.id,
      personId: row.person_id || '',
      title: row.title || '',
      body: row.body || '',
      updatedAt: row.updated_at
    }));
  }

  async function saveStory(treeId, story) {
    return rpc('save_story', {
      p_tree: treeId,
      p_id: story.id || null,
      p_title: story.title || '',
      p_body: story.body || '',
      p_person: story.personId || ''
    });
  }

  async function deleteStory(treeId, storyId) {
    return rpc('delete_story', { p_tree: treeId, p_id: storyId });
  }

  /* ── Публичная карточка человека ────────────────────────────── */

  async function sharePerson(treeId, personId, days) {
    const result = await rpc('share_person', {
      p_tree: treeId,
      p_person: personId,
      p_days: days || 30
    });
    const base = new URL('.', location.href).href;
    return { token: result.token, expiresAt: result.expiresAt, url: base + '?card=' + result.token };
  }

  /* ── События ────────────────────────────────────────────────── */

  async function events(treeId) {
    const rows =
      (await request(
        '/rest/v1/events?tree_id=eq.' + encodeURIComponent(treeId) +
          '&select=id,person_id,kind,date_text,place,note,mentions,tags&order=created_at'
      )) || [];
    return rows.map((row) => ({
      id: row.id,
      personId: row.person_id,
      kind: row.kind || 'other',
      date: row.date_text || '',
      place: row.place || '',
      note: row.note || ''
    }));
  }

  async function saveEvent(treeId, event) {
    return rpc('save_event', {
      p_tree: treeId,
      p_id: event.id || null,
      p_person: event.personId || '',
      p_kind: event.kind || 'other',
      p_date: event.date || '',
      p_place: event.place || '',
      p_note: event.note || '',
      p_mentions: event.mentions || [],
      p_tags: event.tags || []
    });
  }

  async function deleteEvent(treeId, eventId) {
    return rpc('delete_event', { p_tree: treeId, p_id: eventId });
  }

  /* ── Комментарии ────────────────────────────────────────────── */

  async function comments(treeId) {
    const rows =
      (await request(
        '/rest/v1/comments?tree_id=eq.' + encodeURIComponent(treeId) +
          '&select=id,person_id,body,author_id,created_at&order=created_at'
      )) || [];
    return rows.map((row) => ({
      id: row.id,
      personId: row.person_id,
      body: row.body || '',
      authorId: row.author_id,
      createdAt: row.created_at
    }));
  }

  async function saveComment(treeId, personId, body) {
    return rpc('save_comment', { p_tree: treeId, p_person: personId, p_body: body });
  }

  async function deleteComment(treeId, commentId) {
    return rpc('delete_comment', { p_tree: treeId, p_id: commentId });
  }

  /* ── История версий ─────────────────────────────────────────── */

  async function history(treeId) {
    const rows =
      (await request(
        '/rest/v1/tree_history?tree_id=eq.' + encodeURIComponent(treeId) +
          '&select=id,version,persons,author_id,created_at&order=id.desc&limit=40'
      )) || [];
    return rows.map((row) => ({
      id: row.id,
      version: row.version,
      persons: row.persons,
      authorId: row.author_id || null,
      createdAt: row.created_at
    }));
  }

  async function restoreVersion(treeId, historyId) {
    return rpc('restore_version', { p_tree: treeId, p_history_id: historyId });
  }

  /** Последний снимок до текущей версии — из него строится «корзина». */
  async function historyLatest(treeId) {
    const rows =
      (await request(
        '/rest/v1/tree_history?tree_id=eq.' + encodeURIComponent(treeId) +
          '&select=payload&order=id.desc&limit=1'
      )) || [];
    return rows.length ? rows[0].payload : null;
  }

  /* ── Приватность и публичное древо ──────────────────────────── */

  async function setPrivacy(treeId, hideLiving) {
    return rpc('set_tree_privacy', { p_tree: treeId, p_hide_living: !!hideLiving });
  }

  async function shareTree(treeId, days) {
    const result = await rpc('share_tree', { p_tree: treeId, p_days: days || 30 });
    const base = new URL('.', location.href).href;
    return { token: result.token, expiresAt: result.expiresAt, url: base + '?card=' + result.token };
  }

  async function publicCard(token) {
    const card = await rpc('public_card', { p_token: token });
    if (!card) throw new ApiError(404, 'Ссылка не найдена или истекла');
    return card;
  }

  async function revokeShare(treeId, token) {
    return rpc('revoke_person_share', { p_tree: treeId, p_token: token });
  }

  /* ── Блокировка, модерация, источники, копии, поиск ─────────── */

  async function setPersonLocked(treeId, personId, locked) {
    return rpc('person_set_locked', { p_tree: treeId, p_person: personId, p_locked: !!locked });
  }

  async function setModerate(treeId, moderate) {
    return rpc('tree_set_moderate', { p_tree: treeId, p_moderate: !!moderate });
  }

  async function sources(treeId) {
    const list = await rpc('sources_list', { p_tree: treeId });
    return Array.isArray(list) ? list : [];
  }

  async function addSource(treeId, personId, title, url, note) {
    return rpc('source_add', { p_tree: treeId, p_person: personId, p_title: title, p_url: url, p_note: note });
  }

  async function deleteSource(id) {
    return rpc('source_delete', { p_id: id });
  }

  async function submitPending(treeId, personId, kind, payload) {
    return rpc('pending_submit', { p_tree: treeId, p_person: personId, p_kind: kind, p_payload: payload });
  }

  async function pendingList(treeId) {
    const list = await rpc('pending_list', { p_tree: treeId });
    return Array.isArray(list) ? list : [];
  }

  async function dropPending(id) {
    return rpc('pending_drop', { p_id: id });
  }

  async function createBackup(treeId, title) {
    return rpc('backup_create', { p_tree: treeId, p_title: title });
  }

  async function backups(treeId) {
    const list = await rpc('backup_list', { p_tree: treeId });
    return Array.isArray(list) ? list : [];
  }

  async function backupPersons(id) {
    return rpc('backup_get', { p_id: id });
  }

  async function treeFlags(treeId) {
    try {
      const flags = await rpc('tree_flags', { p_tree: treeId });
      return flags || { moderate: false, hideLiving: false };
    } catch (e) {
      return { moderate: false, hideLiving: false };
    }
  }

  async function searchAll(term) {
    const list = await rpc('search_persons', { p_term: term });
    return Array.isArray(list) ? list : [];
  }

  global.DrevoApi = {
    ApiError: ApiError,
    ready: ready,
    me: me,
    trees: trees,
    register: register,
    login: login,
    logout: logout,
    getTree: getTree,
    saveTree: saveTree,
    createTree: createTree,
    renameTree: renameTree,
    deleteTree: deleteTree,
    members: members,
    setMemberRole: setMemberRole,
    removeMember: removeMember,
    createInvite: createInvite,
    inviteInfo: inviteInfo,
    acceptInvite: acceptInvite,
    recover: recover,
    resendConfirmation: resendConfirmation,
    verifySignupCode: verifySignupCode,
    changePassword: changePassword,
    changeEmail: changeEmail,
    deleteAccount: deleteAccount,
    mfaEnroll: mfaEnroll,
    mfaChallenge: mfaChallenge,
    mfaVerify: mfaVerify,
    acceptAuthHash: acceptAuthHash,
    updatePassword: updatePassword,
    acceptRecoveryLink: acceptRecoveryLink,
    stories: stories,
    saveStory: saveStory,
    deleteStory: deleteStory,
    events: events,
    saveEvent: saveEvent,
    deleteEvent: deleteEvent,
    comments: comments,
    saveComment: saveComment,
    deleteComment: deleteComment,
    history: history,
    historyLatest: historyLatest,
    restoreVersion: restoreVersion,
    setPrivacy: setPrivacy,
    setPersonLocked: setPersonLocked,
    setModerate: setModerate,
    sources: sources,
    addSource: addSource,
    deleteSource: deleteSource,
    submitPending: submitPending,
    pendingList: pendingList,
    dropPending: dropPending,
    createBackup: createBackup,
    backups: backups,
    backupPersons: backupPersons,
    searchAll: searchAll,
    treeFlags: treeFlags,
    shareTree: shareTree,
    sharePerson: sharePerson,
    publicCard: publicCard,
    revokeShare: revokeShare
  };
})(window);
