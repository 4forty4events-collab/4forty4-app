// Purday service worker: makes the web app installable and keeps the shell usable
// offline. Deliberately small and conservative:
//   - Hashed build assets (/_expo/static/…, /assets/…) are immutable: cache-first.
//   - Page navigations: network-first, falling back to the cached app shell, so a
//     new deploy is picked up as soon as the network allows.
//   - Everything cross-origin (Supabase API, images, OpenStreetMap) is NOT touched:
//     live data must never be served stale by the worker. The app keeps its own
//     labelled caches where staleness is shown to the user (e.g. Radar).
const VERSION = 'purday-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Static pages (the privacy policy) are plain documents, not the app: never let them
  // be cached as the app shell below.
  if (url.pathname === '/privacy' || url.pathname.endsWith('.html')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('/', copy));
          return res;
        })
        .catch(() => caches.match('/').then((r) => r || Response.error())),
    );
    return;
  }

  if (url.pathname.startsWith('/_expo/static/') || url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
  }
});
