// Liefert sofort aus dem Cache (offline im Supermarkt) und holt im Hintergrund
// die neue Version, die beim nächsten Start erscheint.
const CACHE = 'einkauf-v1';
const DATEIEN = [
  './', 'index.html', 'style.css', 'js/app.js', 'js/logic.js', 'data/rezepte.json',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(DATEIEN)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((namen) => Promise.all(namen.filter((n) => n !== CACHE).map((n) => caches.delete(n)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const treffer = await cache.match(e.request);
    const netz = fetch(e.request).then((antwort) => {
      if (antwort.ok) cache.put(e.request, antwort.clone());
      return antwort;
    });
    if (!treffer) return netz;
    e.waitUntil(netz.catch(() => {}));
    return treffer;
  }));
});
