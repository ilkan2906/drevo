/* Аутентификация: пароли (PBKDF2-SHA256), сессии в D1, cookie.
   Без внешних зависимостей — только WebCrypto, который есть и в Workers, и в Node. */

export const SESSION_COOKIE = 'drevo_session';
export const SESSION_DAYS = 30;
export const SESSION_MAX_AGE = SESSION_DAYS * 24 * 60 * 60;

/* Итераций PBKDF2. На бесплатном тарифе Workers лимит CPU ~10 мс на запрос,
   поэтому по умолчанию 25 000 (примерно 20–30 мс на слабом железе — проходит).
   На платном тарифе можно поднять переменной окружения PBKDF2_ITERATIONS. */
export const DEFAULT_ITERATIONS = 25000;

const enc = new TextEncoder();

export function toHex(buffer) {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

export function fromHex(hex) {
  const clean = String(hex || '');
  const bytes = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function randomHex(bytes = 32) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return toHex(buf);
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(String(text)));
  return toHex(digest);
}

async function pbkdf2(password, saltHex, iterations, lengthBits = 256) {
  const key = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, [
    'deriveBits'
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromHex(saltHex), iterations: iterations, hash: 'SHA-256' },
    key,
    lengthBits
  );
  return toHex(bits);
}

export async function hashPassword(password, iterations = DEFAULT_ITERATIONS) {
  const salt = randomHex(16);
  const hash = await pbkdf2(password, salt, iterations);
  return 'pbkdf2$' + iterations + '$' + salt + '$' + hash;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = parseInt(parts[1], 10);
  if (!Number.isFinite(iterations) || iterations < 1000) return false;
  const computed = await pbkdf2(password, parts[2], iterations);
  return safeEqual(computed, parts[3]);
}

/** Сравнение без утечки длины по времени. */
export function safeEqual(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

/* ── Сессии ─────────────────────────────────────────────────────── */

export async function createSession(env, userId) {
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', ?))"
  )
    .bind(tokenHash, userId, '+' + SESSION_DAYS + ' days')
    .run();
  return token;
}

export async function destroySession(env, token) {
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}

function cookieAttributes(url) {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return '; Path=/; HttpOnly; SameSite=Lax' + secure;
}

export function sessionCookie(token, url) {
  return (
    SESSION_COOKIE + '=' + token + '; Max-Age=' + SESSION_MAX_AGE + cookieAttributes(url)
  );
}

export function clearedCookie(url) {
  return SESSION_COOKIE + '=; Max-Age=0' + cookieAttributes(url);
}

export function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  const match = header.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : null;
}

export function readSessionToken(request) {
  return readCookie(request, SESSION_COOKIE);
}

/** Возвращает { id, email, name } или null. */
export async function currentUser(request, env) {
  const token = readSessionToken(request);
  if (!token) return null;
  const row = await env.DB.prepare(
    'SELECT u.id AS id, u.email AS email, u.name AS name ' +
      'FROM sessions s JOIN users u ON u.id = s.user_id ' +
      "WHERE s.token_hash = ? AND s.expires_at > datetime('now')"
  )
    .bind(await sha256Hex(token))
    .first();
  return row || null;
}

export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

export function isValidEmail(value) {
  const email = normalizeEmail(value);
  return email.length >= 5 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}
