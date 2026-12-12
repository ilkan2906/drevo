/* Service worker: офлайн-оболочка приложения.
   Кэшируем только свой домен; запросы к Supabase и CDN (Leaflet, карты) идут в сеть как есть. */
const CACHE = 'drevo-v3';
const SHELL = [
  './',
  'index.html',
  'css/styles.css',
  'js/demo-data.js',
  'js/layout.js',
  'js/insights.js',
  'js/gedcom.js',
  'js/config.js',
  'js/api.js',
  'js/app.js',
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return;
  }
  if (url.origin !== self.location.origin) return;

  // навигация: сначала сеть, офлайн — из кэша
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match('index.html').then((cached) => cached || caches.match('./'))
      )
    );
    return;
  }

  // файлы приложения: сначала сеть (чтобы обновления доезжали сразу),
  // без сети — из кэша
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || Response.error()))
  );
});
