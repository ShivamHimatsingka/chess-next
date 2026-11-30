// Service worker: makes the app work offline.
// Strategy: network-first for the app's own files (always fresh when online), falling back to the cache when offline.
// The whole app (listed in precache.json) is cached on install, so even the first offline visit works.
const CACHE = 'chess-next-v1';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      const list = await (await fetch('precache.json', { cache: 'no-store' })).json();
      await cache.addAll(list.files.map(file => new Request(file, { cache: 'reload' })));
    } catch { /* precache list unavailable: runtime caching below still works */ }
    self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response.ok && response.status === 200) cache.put(request, response.clone());
      return response;
    } catch {
      const cached = await cache.match(request, { ignoreSearch: true }) || (request.mode === 'navigate' ? await cache.match('index.html') || await cache.match('./') : undefined);
      return cached || new Response('Offline', { status: 503, statusText: 'Offline' });
    }
  })());
});
