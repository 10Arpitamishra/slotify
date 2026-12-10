// Slotify service worker: keeps the app files so it opens without internet.
// Always tries the network first, so updates pushed to GitHub show up straight away.
const CACHE = 'slotify-v6';
const FILES = ['./', 'index.html', 'config.js', 'css/app.css', 'js/engine.js', 'js/generator.js', 'js/core.js', 'js/api.js', 'js/admin.js', 'js/importer.js', 'js/roles.js', 'js/main.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/favicon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
