/*
 * Preview service worker.
 *
 * Serves the room's game under ./preview/ straight from the browser's Cache
 * Storage, which the editor fills with the vendored engine build and the
 * teacher's current content (src/lib/preview.js). Nothing is uploaded and
 * nothing leaves the browser: this only answers requests from the preview tab.
 *
 * Plain JavaScript in public/, not bundled: a service worker must be served
 * from a fixed URL at or above the scope it controls.
 */
const CACHE = 'endgame-preview';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const path = url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname;
    const hit = await cache.match(new URL(path, url.origin).href, { ignoreSearch: true });
    if (hit) return hit;
    // The game is a single-page app: any page address loads its index.html.
    if (event.request.mode === 'navigate') {
      const index = await cache.match(new URL('index.html', scope).href);
      if (index) return index;
    }
    return new Response('This file is not part of the preview.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  })());
});
