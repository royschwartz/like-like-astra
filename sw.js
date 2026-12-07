// Fetch fresh files online. Keep the last complete game for an offline reload.
const scope = self.registration.scope;
const root = new URL(scope);
const cacheName = 'like-like-astra:' + root.pathname;
const inScope = (url) => url.origin === root.origin && url.pathname.startsWith(root.pathname);
const shell = (url) => url.pathname === root.pathname || url.pathname === root.pathname + 'index.html';
let latestPage;

self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// The import map, entry modules, styles and font preloads are the files this
// document names. A newly published entry must be downloadable before the
// browser switches away from a working edition.
function requiredFiles(html) {
  const map = html.match(/<script\b[^>]*type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!map) return [];
  const paths = Object.values(JSON.parse(map[1]).imports);
  for (const tag of html.match(/<(?:script|link)\b[^>]*>/gi) ?? []) {
    if (!/\btype=["']module["']|\brel=["'](?:stylesheet|preload)["']/i.test(tag)) continue;
    const file = tag.match(/\b(?:src|href)=["']([^"']+)["']/i);
    if (file) paths.push(file[1]);
  }
  return paths
    .map((path) => new URL(path, scope))
    .filter(inScope)
    .map((url) => url.href);
}

async function rememberFiles(cache, urls, online = false) {
  const checks = await Promise.allSettled(
    [...new Set(urls)].map(async (url) => {
      if (await cache.match(url).catch(() => null)) return true;
      const response = await fetch(url, { cache: 'force-cache' });
      if (!response.ok) return false;
      // A full device may still open the online copy. Publishing a new
      // offline entry requires every write to have succeeded.
      return cache.put(url, response).then(() => true, () => online);
    }),
  );
  return checks.every((result) => result.status === 'fulfilled' && result.value);
}

async function servePage(network) {
  const store = caches.open(cacheName).catch(() => null);
  const previous = store.then(cache => cache?.match(scope)).catch(() => null);
  let next;
  try {
    next = await network;
  } catch (error) {
    const saved = await previous;
    if (saved) return saved;
    throw error;
  }
  const saved = await previous;
  if (!next.ok) return (next.status >= 500 && saved) || next;
  if (saved) {
    const html = await next.clone().text();
    if (html !== (await saved.clone().text())) {
      const assets = requiredFiles(html);
      if (assets.length && !(await rememberFiles(await store, assets, true))) return saved;
    }
  }
  latestPage = next.clone();
  return next;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.headers.has('range') || !inScope(url)) return;
  const key = url.href;
  const network = fetch(new Request(request, { cache: 'no-cache' }));
  if (shell(url)) {
    event.respondWith(servePage(network));
    return;
  }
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
    network
      .then(async (response) => {
        if (response.status >= 500) return (await caches.match(key, { cacheName })) ?? response;
        return response;
      })
      .catch(async (error) => {
        const stored = await caches.match(key, { cacheName });
        if (stored) return stored;
        throw error;
      }),
  );
});

// The first navigation may precede installation of the worker. The playable
// page reports its actual imports, including those the browser loaded earlier.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'remember-game' || !Array.isArray(event.data.urls)) return;
  event.waitUntil(
    (async () => {
      const urls = new Set();
      for (const value of event.data.urls) {
        try {
          const url = new URL(value);
          if (inScope(url) && !shell(url)) urls.add(url.href);
        } catch {}
      }
      const candidate = latestPage;
      const page = candidate?.clone() ?? (await fetch(scope, { cache: 'no-cache' }));
      if (!page.ok) return;
      // A slow tab may report its imports after another tab loaded a new edition.
      const expected = requiredFiles(await page.clone().text());
      if (!expected.length || !expected.every((url) => urls.has(url))) return;
      const cache = await caches.open(cacheName);
      // On the very first visit the browser can already play with its fallback
      // font. A cancelled font preload must not strand the whole game offline.
      // For an upgrade, keep the previous edition until every asset is ready.
      const firstVisit = !(await cache.match(scope));
      const fonts = firstVisit ? [...urls].filter(url => /\.woff2?$/.test(new URL(url).pathname)) : [];
      for (const font of fonts) urls.delete(font);
      const typefaces = rememberFiles(cache, fonts);
      const ready = await rememberFiles(cache, [...urls]);
      if (ready && candidate === latestPage) {
        await cache.put(scope, page);
        event.ports[0]?.postMessage('ready');
      }
      await typefaces;
    })().catch(() => {}),
  );
});
