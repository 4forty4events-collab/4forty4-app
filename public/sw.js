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
const VERSION = 'purday-v3'; // v3: drops any page that v2 stored under a bundle's name
const IMG_CACHE = 'purday-offline-img-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== IMG_CACHE && k !== 'purday-alert').map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Alerts while Purday is closed (lib/notifications/webPush.web.js). The delivery function already chose the words.
self.addEventListener('push', (event) => {
  let m; try { m = event.data.json(); } catch (e) { return; }
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((open) => {
    // Looking at Purday already: the screen says it. Safari wants something shown every time.
    const safari = /AppleWebKit/.test(self.navigator.userAgent) && !/Chrome|Chromium/.test(self.navigator.userAgent);
    if (!safari && open.some((c) => c.focused)) return undefined;
    return self.registration.showNotification(m.title || 'Purday', { body: m.body || '', tag: m.tag, lang: m.lang, dir: m.lang === 'ar' ? 'rtl' : 'ltr', icon: '/icons/icon-192.png', data: m.data });
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close(); const data = event.notification.data || {};
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then(async (open) => {
    // An open Purday is asked to go there, never reloaded: a call may be going on in it.
    if (open[0]) { open[0].postMessage({ purday: 'alert', data }); return open[0].focus(); }
    const c = await caches.open('purday-alert'); await c.put('/__alert', new Response(JSON.stringify({ at: Date.now(), data })));
    return self.clients.openWindow('/');
  }));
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
        if (res.ok && !isPage) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
  }
});
