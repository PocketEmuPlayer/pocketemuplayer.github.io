/* Offline copy of the site. Pages: network first (so updates arrive), the saved copy when offline.
 * Scripts, styles, pictures and the card reader's files: served from the saved copy at once and
 * refreshed in the background. Save files never pass through here: they are read inside the page. */
const CACHE = 'pssl-site-v4';   // v4: drops the old copies kept by v3
const CDN = ['cdn.jsdelivr.net', 'raw.githubusercontent.com', 'unpkg.com', 'tessdata.projectnaptha.com', 'play.pokemonshowdown.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', './index.html']).catch(() => {}))); });
self.addEventListener('activate', e => {
 e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('pssl-site-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
 const req = e.request;
 if (req.method !== 'GET') return;
 const url = new URL(req.url);
 const same = url.origin === self.location.origin;
 if (!same && !CDN.includes(url.hostname)) return;
 if (req.mode === 'navigate' || (same && url.pathname.includes('/pkhex/'))) { // PKHeX build: always the current files (its manifest names hashed files)
  e.respondWith(fetch(req).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return res; })
   .catch(() => caches.match(req).then(r => r || caches.match('./index.html'))));
  return;
 }
 e.respondWith(caches.open(CACHE).then(async c => {
  const hit = await c.match(req);
  const net = fetch(req).then(res => {
   if (res && (res.ok || res.type === 'opaque')) {
    c.put(req, res.clone());
    // a new version of a file (?v=…) replaces the older ones, so old versions don't pile up in the cache
    if (same && url.searchParams.has('v')) c.keys().then(ks => ks.forEach(k => { const u = new URL(k.url); if (u.pathname === url.pathname && u.search !== url.search) c.delete(k); }));
   }
   return res; }).catch(() => hit);
  return hit || net;
 }));
});
