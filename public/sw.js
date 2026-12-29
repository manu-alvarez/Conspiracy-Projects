/** GCP service worker: caches only this app and never clears sibling PWA caches. */
const CACHE_NAME = 'gcp-v4';
const SCOPE = new URL(self.registration.scope);
const APP_INDEX = new URL('index.html', SCOPE).href;
const PRECACHE = [
  '', 'index.html', 'favicon.svg', 'favicon-32x32.png', 'apple-touch-icon.png',
  'icon-192.png', 'icon-512.png', 'og-image.jpg', 'manifest.json',
  'project-bluebeam.svg', 'project-prism.svg', 'project-mockingbird.svg',
].map(path => new URL(path, SCOPE).href);
const inScope = url => url.origin === SCOPE.origin && url.pathname.startsWith(SCOPE.pathname);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(PRECACHE);
    // Precache this deployment's hashed entry points for the offline shell.
    const html = await (await cache.match(APP_INDEX)).text();
    const entryPoints = [...html.matchAll(/(?:src|href)=["']([^"']*\/assets\/[^"']+)["']/g)]
      .map(match => new URL(match[1], SCOPE))
      .filter(inScope)
      .map(url => url.href);
    await cache.addAll([...new Set(entryPoints)]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('gcp-') && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !inScope(new URL(request.url))) return;
  if (request.mode === 'navigate') {
    // Network-first: do not pin obsolete index.html or unrelated PWA shells.
    event.respondWith(fetch(request).catch(async () => (await caches.match(APP_INDEX, { cacheName: CACHE_NAME })) || Response.error()));
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && response.type !== 'opaque') await cache.put(request, response.clone());
    return response;
  })());
});
