// Offline shell for the Household Diary Survey survey only. Its caches use the prefix gwm-household- so no other survey touches them.
const VERSION = 'gwm-household-v1';
const SHELL = ['./', 'index.html', 'manifest.json', 'icon.svg'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('gwm-household-') && k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Network first for this folder's own GETs; cache when offline. POST (sync) is never cached.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request)));
});
