// Purday service worker: makes the web app installable and keeps the shell usable
// offline. Deliberately small and conservative:
//   - Hashed build assets (/_expo/static/…, /assets/…) are immutable: cache-first.
//   - Page navigations: network-first, falling back to the cached app shell, so a
//     new deploy is picked up as soon as the network allows.
//   - Web fonts (/fonts/…): cache-first, so text keeps its faces offline.
//   - Everything cross-origin (Supabase API, OpenStreetMap) is NOT touched: live data
//     must never be served stale by the worker. The app keeps its own labelled copies
//     where staleness is shown to the user (Radar, Available offline).
//   - The one exception: photos the person chose to keep offline (Available offline
//     writes them to IMG_CACHE). Only those are answered from the cache; every other
//     image goes straight to the network as before.
const VERSION = 'purday-v4'; // v4: drops any script v3 stored that cannot be read (see readable)
const IMG_CACHE = 'purday-offline-img-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

// A script that arrives still packed, or cut short, is not text: it is used once at most, never kept.
const readable = (url, res) => (url.pathname.endsWith('.js') ? res.arrayBuffer().then((b) => { new TextDecoder('utf-8', { fatal: true }).decode(b); return b.byteLength > 0; }) : Promise.resolve(true));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== IMG_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    if (req.destination === 'image') {
      event.respondWith(caches.open(IMG_CACHE).then((c) => c.match(req.url)).then((hit) => hit || fetch(req)));
    }
    return;
  }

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

  if (url.pathname.startsWith('/_expo/static/') || url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/fonts/')) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        // A missing file comes back as the app's page (status 200): never keep that as a bundle.
        const isPage = /text\/html/.test(res.headers.get('content-type') || '');
        if (res.ok && !isPage) { const copy = res.clone(); readable(url, res.clone()).then((fine) => fine && caches.open(VERSION).then((c) => c.put(req, copy))).catch(() => {}); }
        return res;
      })),
    );
  }
});
