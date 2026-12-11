/* Локальный сервер без wrangler и без интернета:
   тот же src/worker.js + src/api.js, D1 заменён на node:sqlite.

   node tools/dev-server.mjs            → http://localhost:8787
   PORT=3000 node tools/dev-server.mjs  → другой порт
   База лежит в .dev/drevo.db (удалите файл, чтобы начать с чистого листа). */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { D1Shim } from '../test/d1-shim.mjs';
import worker from '../src/worker.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const publicDir = path.join(root, 'public');
const dataDir = path.join(root, '.dev');
const dbFile = path.join(dataDir, 'drevo.db');
const port = Number(process.env.PORT) || 8787;

fs.mkdirSync(dataDir, { recursive: true });
const db = new D1Shim(dbFile);

const tables = await db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
  .all();
if (!tables.results.length) {
  db.exec(fs.readFileSync(path.join(root, 'migrations/0001_init.sql'), 'utf8'));
  console.log('База создана заново: ' + dbFile);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

/* аналог binding ASSETS из Cloudflare */
const assets = {
  async fetch(request) {
    const url = new URL(request.url);
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/' || pathname.endsWith('/')) pathname += 'index.html';

    let filePath = path.join(publicDir, pathname);
    if (!filePath.startsWith(publicDir)) return new Response('forbidden', { status: 403 });

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      // SPA-фолбэк как в wrangler.jsonc
      filePath = path.join(publicDir, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const data = fs.readFileSync(filePath);
    return new Response(data, {
      headers: {
        'content-type': MIME[ext] || 'application/octet-stream',
        'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=60'
      }
    });
  }
};

const env = { DB: db, ASSETS: assets, PBKDF2_ITERATIONS: '25000' };

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost:' + port));
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
    }

    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const body = hasBody ? await readBody(req) : undefined;
    const request = new Request(url, { method: req.method, headers, body });

    const response = await worker.fetch(request, env);

    res.statusCode = response.status;
    for (const [key, value] of response.headers) {
      if (key.toLowerCase() === 'set-cookie') continue;
      res.setHeader(key, value);
    }
    const cookies =
      typeof response.headers.getSetCookie === 'function'
        ? response.headers.getSetCookie()
        : (response.headers.get('set-cookie') ? [response.headers.get('set-cookie')] : []);
    if (cookies.length) res.setHeader('set-cookie', cookies);

    const buffer = Buffer.from(await response.arrayBuffer());
    res.end(buffer);
  } catch (error) {
    console.error(error);
    res.statusCode = 500;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end('Ошибка локального сервера: ' + (error && error.message));
  }
});

server.listen(port, () => {
  console.log('Древо (локальный режим с базой): http://localhost:' + port);
});
