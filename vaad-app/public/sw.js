/* Bildi service worker.
 *
 * Caches only the app's own shell files - never API responses (they hold personal data and must
 * always be fresh) and never other origins (API server, Google Fonts).
 *   - Page navigations: network first, falling back to the cached index.html when offline.
 *   - /static/* (hashed build files, never change): cache first.
 *   - Other own files (icons, manifest, images): served from cache, refreshed in the background.
 *
 * Bump VERSION to drop every cache from an older version.
 */
const VERSION = 'bildi-v4';
const SHELL_CACHE = `${VERSION}-shell`;
const STATIC_CACHE = `${VERSION}-static`;
const SHELL_FILES = ['/', '/index.html', '/manifest.json', '/logo192.png', '/logo512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      // One missing file must not block installation.
      caches.open(SHELL_CACHE).then((cache) => Promise.allSettled(SHELL_FILES.map((url) => cache.add(url)))),
      precacheEntrypoints(),
    ]).then(() => self.skipWaiting())
  );
});

// The first visit loads the JS/CSS before this worker controls the page, so they would not be
// cached yet. Cache the build's entry files (listed by CRA in asset-manifest.json) up front.
async function precacheEntrypoints() {
  try {
    const response = await fetch('/asset-manifest.json', { cache: 'no-store' });
    if (!response.ok) return;
    const { entrypoints = [] } = await response.json();
    const cache = await caches.open(STATIC_CACHE);
    await Promise.allSettled(entrypoints.map((file) => cache.add(`/${file.replace(/^\//, '')}`)));
  } catch (error) {
    // Offline support is best effort; the app itself works without it.
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Also removes caches of the previous worker (vaad-app-v1, vaad-api-v1).
      .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // API server, fonts, etc.
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/sw.js') return;
  // Video is asked for in parts (206), which the cache can't store: leave it to the browser.
  if (url.pathname.startsWith('/videos/')) return;
  // The admin system (vaad-admin) is a separate app under /admin/: never cache it or serve the client shell for it.
  if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request));
  } else if (url.pathname.startsWith('/static/')) {
    event.respondWith(cacheFirst(request));
  } else {
    event.respondWith(staleWhileRevalidate(request, event));
  }
});

async function networkFirstPage(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put('/index.html', response.clone());
    return response;
  } catch (error) {
    const cached = (await cache.match('/index.html')) || (await cache.match('/'));
    return cached || offlinePage();
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(STATIC_CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  return network;
}

function offlinePage() {
  const html = `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>וועד AI - אין חיבור</title>
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
         font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; background: #F6F8FA; color: #0F172A; }
  main { max-width: 360px; margin: 24px; padding: 32px; text-align: center; background: #fff;
         border: 1px solid #E2E8F0; border-radius: 12px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  p { margin: 0 0 20px; color: #475569; }
  button { min-height: 44px; padding: 0 24px; border: 0; border-radius: 8px; background: #059669;
           color: #fff; font-size: 16px; cursor: pointer; }
</style>
</head>
<body>
<main>
  <h1>אין חיבור לאינטרנט</h1>
  <p>בדקו את החיבור ונסו שוב.</p>
  <button type="button" onclick="location.reload()">נסו שוב</button>
</main>
</body>
</html>`;
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

// Lets the page activate a waiting update immediately.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
