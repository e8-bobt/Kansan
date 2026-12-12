const VERSION = 'kansan-pwa-v2.5.6';
const SHELL = `${VERSION}-shell`;
const FONTS = `${VERSION}-fonts`;
const CORE_ASSETS = [
  './', './index.html', './styles.css', './app.js', './rates.js', './konbini.js', './receipt-ocr.js', './trip.js', './guide.html',
  './manifest.json', './favicon.ico', './favicon.png', './apple-touch-icon.png',
  './icons/icon-96.png', './icons/icon-192.png', './icons/icon-512.png',
  './icons/maskable-192.png', './icons/maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(CORE_ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Web fonts: cache so the brand typography still works offline.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONTS).then(async (cache) => {
        const hit = await cache.match(request);
        const net = fetch(request).then((r) => { if (r && (r.ok || r.type === 'opaque')) cache.put(request, r.clone()); return r; }).catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  // OCR engine (tải khi dùng lần đầu): cache-first để quét hóa đơn được cả khi ngoại tuyến.
  if (url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'tessdata.projectnaptha.com') {
    event.respondWith(
      caches.open(FONTS).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const r = await fetch(request);
        if (r && (r.ok || r.type === 'opaque')) cache.put(request, r.clone());
        return r;
      })
    );
    return;
  }

  // Rate APIs / bank pages / proxies: never cached by the SW (the app keeps its own dated copy).
  if (url.origin !== self.location.origin) return;

  // Page navigations: network first so updates arrive, fall back to the cached shell offline.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('./index.html')));
    return;
  }

  // Local assets: stale-while-revalidate.
  event.respondWith(
    caches.match(request).then((cached) => {
      const net = fetch(request).then((r) => {
        if (r && r.ok) { const copy = r.clone(); caches.open(SHELL).then((c) => c.put(request, copy)); }
        return r;
      }).catch(() => cached);
      return cached || net;
    })
  );
});
