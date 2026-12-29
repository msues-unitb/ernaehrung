// Liefert alles aus dem Cache (offline im Supermarkt). Beim Veröffentlichen wird
// der Cache-Name mit dem Commit gestempelt: Dadurch lädt der Browser alle Dateien
// gemeinsam neu, und sie erscheinen beim nächsten Start.
const CACHE = 'einkauf-dev';
const DATEIEN = [
  './', 'index.html', 'style.css', 'js/app.js', 'js/logic.js', 'data/rezepte.json', 'data/uebertragung.json',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  const frisch = DATEIEN.map((datei) => new Request(datei, { cache: 'reload' }));
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(frisch)));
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
  e.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(e.request)) ?? fetch(e.request)));
});
