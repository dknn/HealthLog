// Hæv VERSION ved hver udgivelse. Ellers får installerede apps ikke ændringerne.
const VERSION = '3';
const CACHE_PREFIX = 'healthlog-';
const CACHE = CACHE_PREFIX + VERSION;

const FILES = [
  './',
  'styles.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/entries.js',
  'js/pwa.js',
  'js/storage.js',
  'vendor/chart.umd.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png'
];

self.addEventListener('install', event => {
  // cache: 'reload' går uden om browserens HTTP-cache, så versionerne ikke blandes.
  const requests = FILES.map(file => new Request(file, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(requests)));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE).map(key => caches.delete(key))
  )));
});

self.addEventListener('message', event => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(respond(request));
});

async function respond(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request.mode === 'navigate' ? './' : request);
  return cached ?? fetch(request);
}
