const CACHE = 'monastery-editor-mobile-print-0.1.28-v1';
const ASSETS = ['./','./index.html','./manifest.webmanifest','./pwa.js','./icon-192.png','./icon-512.png'];
const scope = self.registration.scope;
const urls = new Set(ASSETS.map(path => new URL(path, scope).href));
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS))));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith('monastery-editor-mobile-print-') && key !== CACHE).map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(scope)) return;
  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try { const response = await fetch(event.request); if (response.ok && urls.has(event.request.url)) await cache.put(event.request, response.clone()); return response; }
      catch (_) { return (await cache.match(event.request)) || (await cache.match(new URL('index.html',scope).href)) || Response.error(); }
    })());
  } else if (urls.has(event.request.url)) {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(event.request)) || fetch(event.request)));
  }
});
