// Step 1 security lockdown: bumped from gcore-offline-v3 so the activate
// handler purges every old cache — earlier versions stored authenticated
// page/document responses (and, in v2, /api/admin/ responses) on-device,
// which is stale-data and shared-device privacy risk.
// Step 5: v5 adds the public terms/privacy pages and PWA icons to the
// precache. The landing page at / is deliberately NOT cached: signed
// in, / is the scanner home, and an authenticated document must never
// be stored on-device.
const CACHE_NAME = 'gcore-offline-v5';
// Only public pages, the manifest, and icons are precached.
// Authenticated app pages (/, /cart, /history, /admin, ...) are NEVER
// stored in or served from the on-device cache.
const APP_SHELL = [
  '/login',
  '/terms',
  '/privacy',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/apple-touch-icon.png',
];
// Documents that are identical for signed-out and signed-in visitors,
// so caching them cannot leak a signed-in page.
const CACHEABLE_DOCUMENTS = new Set(['/login', '/terms', '/privacy']);
const API_PREFIX = '/api/';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only handle GET requests; everything else goes straight to network.
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // API calls are network-only and are NEVER cached — not admin data, not
  // orders, not scan results. Offline gets a 503 JSON error, not stale data.
  if (url.pathname.startsWith(API_PREFIX)) {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            JSON.stringify({ error: 'You are offline. This data requires a network connection.' }),
            {
              status: 503,
              headers: { 'Content-Type': 'application/json' },
            }
          )
      )
    );
    return;
  }

  // Navigation/document requests: network-first. Only public page
  // responses (login/terms/privacy) may be cached; every
  // authenticated app page (/, /cart, /history, /admin, ...) is
  // network-only and never stored. Offline falls back to the cached
  // login page, never to a stored app page.
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(networkFirst(request, url.pathname));
    return;
  }

  // Static assets: stale-while-revalidate
  if (['style', 'script', 'image', 'font'].includes(request.destination)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('controllerchange', () => {
  self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    clients.forEach((client) => client.postMessage({ type: 'GCORE_SW_UPDATE' }));
  });
});

async function networkFirst(request, pathname) {
  try {
    const networkResponse = await fetch(request);
    // Cache ONLY public page documents. Authenticated app pages are
    // returned straight from the network and never written to cache.
    if (CACHEABLE_DOCUMENTS.has(pathname)) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    if (CACHEABLE_DOCUMENTS.has(pathname)) {
      const cached = await caches.match(request);
      if (cached) return cached;
    }
    const loginShell = await caches.match('/login');
    return (
      loginShell ||
      new Response('You are offline. Reconnect and try again.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain' },
      })
    );
  }
}

async function staleWhileRevalidate(request) {
  const cached = await caches.match(request);
  const networkPromise = fetch(request).then((networkResponse) => {
    const copy = networkResponse.clone();
    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
    return networkResponse;
  }).catch(() => cached);

  return cached || networkPromise;
}
