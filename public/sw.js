/* Service worker: keeps the app working offline once it has been opened.
 * Network first (so updates arrive as soon as you're online), cache as the fallback.
 * Bump VERSION to drop old caches. */
const VERSION = 'v2';
const CACHE = `languagelearn-${VERSION}`;
const FILES = [
  './',
  'index.html',
  'style.css',
  'app.js',
  'shared.js',
  'audio/manifest.json',
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'content/lithuanian.js',
  'content/portuguese.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(FILES.map((f) => cache.add(f).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('languagelearn-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // only this app's own files; progress API and external links go straight to the network
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('/api/progress')) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        // only whole responses can be cached (audio may arrive as 206 partial content)
        if (res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true })
        .then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))),
  );
});
