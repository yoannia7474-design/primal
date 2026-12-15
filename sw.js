/* PRIMAL — mode hors réseau (service worker).
   - garde l'appli et la bibliothèque de carte (Leaflet) pour qu'elles s'ouvrent sans réseau ;
   - sert les morceaux de carte (« tuiles ») téléchargés avec le bouton « 📥 Hors réseau » d'une rando.
   Les données de l'appli (chronowod.v1, primal.rando.v1…) ne passent pas par ici. */
const APP = 'primal-app-v1', TILES = 'primal-tuiles';
const LEAF = ['https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css',
              'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js'];
const SHELL = ['./', './manifest.webmanifest', './icon-192.png', './icon-512.png', ...LEAF];
const TILE_HOSTS = /^(?:[abc]\.tile\.opentopomap\.org|data\.geopf\.fr|wmts\.geo\.admin\.ch|server\.arcgisonline\.com|tile\.openstreetmap\.org)$/;
// OpenTopoMap répartit les tuiles sur a., b. et c. : une seule clé pour les trois
const tileKey = u => u.replace(/^https:\/\/[abc]\.tile\.opentopomap\.org\//, 'https://a.tile.opentopomap.org/');

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(K => Promise.all(K.filter(k => k.startsWith('primal-app-') && k !== APP).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // la page : réseau d'abord (pour avoir la dernière version), sinon la copie gardée
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(APP);
      try {
        const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 6000);
        const r = await fetch(req, { signal: ctl.signal }); clearTimeout(tm);
        // seule la page de l'appli est gardée (pas suivi.html, la page de suivi des proches)
        if (r.ok && /\/(index\.html)?$/.test(url.pathname)) c.put('./', r.clone());
        return r;
      } catch (x) { return (await c.match('./')) || (await c.match(req)) || Response.error(); }
    })());
    return;
  }
  // tuiles de carte : la copie téléchargée d'abord, sinon Internet
  if (TILE_HOSTS.test(url.hostname)) {
    e.respondWith(caches.open(TILES).then(c => c.match(tileKey(req.url))).then(r => r || fetch(req)));
    return;
  }
  // Leaflet et fichiers de l'appli : la copie gardée d'abord
  if (LEAF.includes(req.url) || (url.origin === location.origin)) {
    e.respondWith(caches.open(APP).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok && (LEAF.includes(req.url) || /\.(png|webmanifest|js)$/.test(url.pathname))) c.put(req, r.clone());
      return r;
    }));
  }
});
