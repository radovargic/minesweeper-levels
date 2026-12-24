// Service worker: hra funguje offline po prvom otvorení.
// Stratégia stale-while-revalidate: okamžite sa vráti verzia z cache a na pozadí
// sa stiahne nová, ktorá sa použije pri ďalšom spustení.
// Pri vydaní zvýš VERSION spolu s ?v= v index.html a APP_VERSION v app.js.
const PREFIX = 'mlb-';
const VERSION = PREFIX + 'v6';
const ASSETS = [
  './',
  'index.html',
  'style.css?v=6',
  'solver.js?v=6',
  'app.js?v=6',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

// Doména github.io je spoločná pre viac aplikácií, preto sa mažú iba vlastné staré pamäte.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    const fresh = fetch(req).then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    if (cached) { e.waitUntil(fresh); return cached; }
    return (await fresh) || (req.mode === 'navigate' ? cache.match('index.html') : Response.error());
  })());
});
