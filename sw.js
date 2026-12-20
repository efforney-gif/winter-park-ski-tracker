// Winter Park Ski Tracker — Offline-Capable Service Worker (iOS & Android PWA)
const APP_CACHE = 'wp-ski-app-v14';
const TILE_CACHE = 'wp-ski-tiles-v1';

const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './data.js',
  './lifts.js',
  './livefeed.js',
  './sync.js',
  './group.js',
  './realmap.js',
  './map.js',
  './tracker.js',
  './pwa.js',
  './permissions.js',
  './app.js',
  './favicon-32.png',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== APP_CACHE && k !== TILE_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

function isMapTileOrCdn(url) {
  return (
    url.hostname.includes('opentopomap.org') ||
    url.hostname.includes('opensnowmap.org') ||
    url.hostname.includes('arcgisonline.com') ||
    url.hostname.includes('cartocdn.com') ||
    url.hostname.includes('unpkg.com')
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Runtime cache-first for map tiles & Leaflet CDN assets (keeps Winter Park tiles available offline)
  if (isMapTileOrCdn(url)) {
    event.respondWith(
      caches.open(TILE_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              cache.put(req, res.clone());
            }
            return res;
          }).catch(() => cached);
        })
      )
    );
    return;
  }

  // Same-origin app shell: network-first with instant offline cache fallback
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(APP_CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
    );
  }
});
