/* Service worker: makes the dashboard installable and usable offline, and shows reminder
   notifications on devices (tablets, phones) that only allow them from a service worker. */
'use strict';
const CACHE = 'secondbrain-v74';
const SHELL = [
  './', './index.html', './styles.css', './app.js', './tags.js', './music.js', './projects.js', './plan.js', './mindmap.js', './hub.js', './journal.js', './files.js', './motion.js', './itlab.js', './insights.js', './ac6.js', './chat.js', './school.js', './family.js', './flow.js', './homeschool.js', './ent.js', './gcal.js', './library.js', './mobile.js', './manifest.webmanifest',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
  './fonts/manrope-latin-wght.woff2', './fonts/outfit-latin-wght.woff2', './fonts/geist-mono-latin-wght.woff2', './img/liquid-bg.jpg', './img/nebula.svg',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' skips the browser's HTTP cache, so a new version never stores old copies of files
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Own files: serve from cache right away and refresh the cache in the background
// (stale-while-revalidate), so the app opens instantly and offline, and picks up updates on the next visit.
// Everything else (Wikipedia, YouTube, Spotify) goes straight to the network.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const fresh = fetch(req)
        .then((res) => { if (res.ok) cache.put(req, res.clone()); return res; })
        .catch(() => cached);
      return cached || fresh;
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = all.find((c) => c.url.startsWith(self.registration.scope));
    if (client) { await client.focus(); return; }
    await self.clients.openWindow('./#today');
  })());
});
