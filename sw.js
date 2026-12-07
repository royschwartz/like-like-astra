// Revalidate on every online launch. Keep a copy of the files this game has
// used so that reloading a phone without a connection can resume its run.
const scope = self.registration.scope;
const root = new URL(scope);
const cacheName = 'like-like-astra:' + root.pathname;
const inScope = (url) => url.origin === root.origin && url.pathname.startsWith(root.pathname);
const shell = (url) => url.pathname === root.pathname || url.pathname === root.pathname + 'index.html';
const keyFor = (url) => (shell(url) ? scope : url.href);

self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.headers.has('range') || !inScope(url)) return;
  const key = keyFor(url);
  const network = fetch(new Request(request, { cache: 'no-cache' }));
  // Clone before returning the response to the page. Storage failure must
  // never prevent online play.
  event.waitUntil(
    network
      .then((response) => {
        if (!response.ok) return;
        const copy = response.clone();
        return caches.open(cacheName).then((cache) => cache.put(key, copy));
      })
      .catch(() => {}),
  );
  event.respondWith(
    network.catch(async (error) => {
      const stored = await caches.match(key, { cacheName });
      if (stored) return stored;
      throw error;
    }),
  );
});

// On a first visit the screen may have loaded before the worker took control.
// Record those same resources, including the entry page, using the browser's
// HTTP copies where available. Later requests are captured normally.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'remember-game' || !Array.isArray(event.data.urls)) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      const pageUrls = [...new Set([scope, ...event.data.urls])].filter((value) => {
        try {
          return inScope(new URL(value));
        } catch {
          return false;
        }
      });
      await Promise.allSettled(
        pageUrls.map(async (value) => {
          const key = keyFor(new URL(value));
          if (await cache.match(key)) return;
          const response = await fetch(value, { cache: 'force-cache' });
          if (response.ok) await cache.put(key, response);
        }),
      );
      event.ports[0]?.postMessage('ready');
    })(),
  );
});
