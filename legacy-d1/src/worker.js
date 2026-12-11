/* Точка входа Cloudflare Worker:
   /api/*   — обработка API (D1, сессии, роли);
   остальное — статика из ./public (binding ASSETS). */

import { handleApi } from './api.js';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return handleApi(request, env);
    }

    if (!env.ASSETS) {
      return new Response('Статика не подключена (нет binding ASSETS)', { status: 500 });
    }

    return env.ASSETS.fetch(request);
  }
};
