// Offline shell for the survey. Bump VERSION whenever index.html changes.
const VERSION = 'gwm-v63';
const SHELL = ['./', 'index.html', 'manifest.json', 'icon.svg'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  // Only touch this app's own caches (gwm-v*); other surveys in this repo use their own prefixes.
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('gwm-v') && k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Network first for our own GETs (fresh form when online), cache when offline. POST (sync) is never cached.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request)));
});
