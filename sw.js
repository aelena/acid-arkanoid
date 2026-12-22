// Offline support. Network first, so a deploy is picked up on the next visit;
// the cached copy only answers when there is no connection.
const CACHE = 'brickmas-v1';
const FILES = [
  './', 'style.css', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['main', 'core', 'physics', 'assets', 'render', 'font', 'audio', 'about'].map((f) => `js/${f}.js`),
].map((f) => new URL(f, self.registration.scope).href);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // The origin is shared with other pages, so only ever clean up our own caches.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('brickmas-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = e.request.url.split(/[?#]/)[0];
  if (e.request.method !== 'GET' || !FILES.includes(url)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request, { cache: 'no-cache' });
      if (res.ok) e.waitUntil(cache.put(url, res.clone()));
      return res;
    } catch (err) {
      const hit = await cache.match(url);
      if (hit) return hit;
      throw err;
    }
  })());
});
