/* Image to Text by Sheikh Ali — service worker (cache-first, same-origin only). */
const CACHE_NAME = 'image-to-text-v55';
/* Scanner engine + language packs + Nastaliq model (~34MB) ka alag
   cache: tool update honay par ye delete nahi hota, warna har update
   ke baad pehli scan phir slow (model dobara download). */
const TESS_CACHE = 'image-to-text-tesseract-v1';
const PRECACHE = [
  './',
  'index.html',
  '404.html',
  'header-dropdown.css',
  'header-dropdown.js',
  'styles.css',
  'app.js',
  'nastaliq/nastaliq.js',
  'protect.js',
  'manifest.json',
  'og-image.jpg',
  'favicon.svg',
  'favicon.ico',
  'favicon-16x16.png',
  'favicon-32x32.png',
  'favicon-48x48.png',
  'favicon-96x96.png',
  'apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-192-maskable.png',
  'icons/icon-512-maskable.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== TESS_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return; /* bahir ke fonts cache nahi */
  const cacheName = (url.pathname.includes('/tesseract/') || url.pathname.includes('/nastaliq/')) ? TESS_CACHE : CACHE_NAME;
  e.respondWith(
    caches.open(cacheName).then((cache) =>
      cache.match(e.request, { ignoreSearch: true }).then((hit) => {
        if (hit) return hit;
        return fetch(e.request).then((res) => {
          if (res && res.ok) cache.put(e.request, res.clone());
          return res;
        });
      })
    )
  );
});
