/* Локальный статический сервер для разработки (без API).
   Нужен, чтобы открывать сайт по http://localhost, а не file://.

   node tools/dev-server.mjs            → http://localhost:8888
   PORT=3000 node tools/dev-server.mjs  → другой порт

   Без заполненного public/js/config.js сайт работает в локальном режиме
   (данные в localStorage). С Supabase — сразу подключается к настоящей базе. */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const publicDir = path.join(root, 'public');
const port = Number(process.env.PORT) || 8888;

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

const server = http.createServer((req, res) => {
  try {
    let pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (pathname === '/' || pathname.endsWith('/')) pathname += 'index.html';

    let filePath = path.join(publicDir, pathname);
    if (!filePath.startsWith(publicDir)) {
      res.writeHead(403);
      res.end('forbidden');
      return;
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      // SPA: любой неизвестный путь (например /join/<token>) отдаёт index.html
      filePath = path.join(publicDir, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const data = fs.readFileSync(filePath);
    res.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=60'
    });
    res.end(data);
  } catch (error) {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Ошибка: ' + (error && error.message));
  }
});

server.listen(port, () => {
  console.log('Древо: http://localhost:' + port);
  const configPath = path.join(publicDir, 'js/config.js');
  const config = fs.readFileSync(configPath, 'utf8');
  if (/supabaseUrl:\s*''/.test(config)) {
    console.log('Supabase не настроен → локальный режим (localStorage).');
  } else {
    console.log('Supabase настроен → работа с общей базой.');
  }
});
