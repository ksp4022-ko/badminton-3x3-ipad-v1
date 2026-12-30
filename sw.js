const CACHE_NAME = 'badminton-3x3-ipad-v1-v2.14.1-cache-20261230';
const CACHE_PREFIX = 'badminton-3x3-ipad-v1-';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  // Remote court-down status must always come from the network.
  if (event.request.url.indexOf('/api/court-remote/') >= 0) return;
  // Version checks must bypass every cache and must not be stored.
  if (event.request.url.indexOf('update-check=') >= 0) return;
  const accept = event.request.headers.get('accept') || '';
  const isHtml = event.request.mode === 'navigate' || accept.indexOf('text/html') >= 0;
  if (isHtml) {
    event.respondWith(
      // GitHub Pages sends max-age=600; revalidate so a reopened app gets the new page.
      fetch(event.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      }).catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
