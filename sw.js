// Offline shell for the survey. Bump VERSION whenever index.html changes.
const VERSION = 'gwm-v128';
const SHELL = ['./', 'index.html', 'fx.js', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  // Only touch this app's own caches (gwm-v*); other surveys in this repo use their own prefixes.
  e.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter(k => k.startsWith('gwm-v') && k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
    // Reload open survey pages once so phones show this version now. The unsaved form is kept in sri_draft / gwm_draft.
    const wins = await self.clients.matchAll({ type: 'window' });
    wins.forEach(c => c.navigate(c.url).catch(() => {}));
  })());
});
// Network first for our own GETs (fresh form when online), cache when offline. POST (sync) is never cached.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // no-cache: GitHub Pages lets browsers reuse a file for 10 minutes, which delayed updates. This asks whether it changed.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(async r => {
    if (!r.ok) return (await caches.match(e.request)) || r; // a server error page must not replace the saved form
    const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r;
  })
    .catch(() => caches.match(e.request)));
});
