/* SwoleSammy — offline cache */
const CACHE = 'swolesammy-v67';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './fonts/fonts.css',
  './fonts/anton-latin-400-normal.woff2',
  './fonts/caveat-latin-wght-normal.woff2',
  './fonts/fraunces-latin-full-normal.woff2',
  './fonts/fraunces-latin-full-italic.woff2',
  './fonts/plus-jakarta-sans-latin-wght-normal.woff2',
  './fonts/plus-jakarta-sans-latin-wght-italic.woff2',
  './quotes.js',
  './program.js',
  './app.js',
  './manifest.webmanifest',
  './icon.svg',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // fonts are self-hosted, so the app never goes cross-origin; leave anything else alone
  if (url.origin !== location.origin) return;

  // app shell: network-first (updates show immediately), cache fallback offline
  e.respondWith(
    fetch(request).then(res => {
      if (res && res.status === 200 && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(request, copy));
      }
      return res;
    }).catch(() => caches.match(request).then(hit => hit || caches.match('./index.html')))
  );
});
