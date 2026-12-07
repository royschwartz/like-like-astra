// Check the entry page online. Keep each edition's files and its last complete offline page.
const scope = self.registration.scope;
const root = new URL(scope);
const cacheName = 'like-like-astra:' + root.pathname;
const inScope = (url) => url.origin === root.origin && url.pathname.startsWith(root.pathname);
const shell = (url) => url.pathname === root.pathname || url.pathname === root.pathname + 'index.html';
const dungeonArt = (url) => /\/astra\/art\/[^/]+\.png$/.test(url.pathname);
let latestPage;

const shellBytes = async page => new Uint8Array(await page.clone().arrayBuffer());
const sameBytes = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);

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
      // A missing published picture can have a cacheable 404. Validate it
      // against the server until we have stored the actual image.
      const response = await fetch(url, { cache: dungeonArt(new URL(url)) ? 'no-cache' : 'force-cache' });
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
  const bytes = await shellBytes(next);
  if (saved && !sameBytes(bytes, await shellBytes(saved))) {
    const assets = requiredFiles(new TextDecoder().decode(bytes));
    if (assets.length && !(await rememberFiles(await store, assets, true))) return saved;
  }
  latestPage = { response: next.clone(), bytes };
  return next;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.headers.has('range') || !inScope(url)) return;
  const key = url.href;
  if (shell(url)) {
    event.respondWith(servePage(fetch(new Request(request, { cache: 'no-cache' }))));
    return;
  }
  // A static host ignores query parameters when selecting files. The original
  // paths serve the last legacy edition. New editions have their own directories.
  const relative = url.pathname.slice(root.pathname.length);
  if (url.searchParams.has('v') || /^releases\/[0-9a-f]{64}\//.test(relative)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName).catch(() => null);
      const found = await cache?.match(key).catch(() => null);
      if (found) return found;
      const response = await fetch(request, dungeonArt(url) ? { cache: 'no-cache' } : undefined);
      if (response.ok && cache) await cache.put(key, response.clone()).catch(() => {});
      return response;
    })());
    return;
  }
  const network = fetch(new Request(request, { cache: 'no-cache' }));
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
      const page = candidate?.response.clone() ?? (await fetch(scope, { cache: 'no-cache' }));
      if (!page.ok) return;
      // A slow tab may report its imports after another tab loaded a new edition.
      const bytes = candidate?.bytes ?? await shellBytes(page);
      const expected = requiredFiles(new TextDecoder().decode(bytes));
      if (!expected.length || !expected.every((url) => urls.has(url))) return;
      const cache = await caches.open(cacheName);
      // A first-time player can resume with the fallback font and without a
      // distant lord's picture. Still warm those files, and retry missing ones
      // on the next launch. An upgrade waits for every asset as before.
      const firstVisit = !(await cache.match(scope));
      const optional = firstVisit ? [...urls].filter(address => {
        const url = new URL(address);
        return /\.woff2?$/.test(url.pathname) || dungeonArt(url);
      }) : [];
      for (const url of optional) urls.delete(url);
      const artworkAndFonts = rememberFiles(cache, optional);
      const ready = await rememberFiles(cache, [...urls]);
      // A second tab may have opened the same edition and closed before it
      // could report. Its response is new, but the validated document still applies.
      if (ready && (candidate === latestPage || (latestPage && sameBytes(bytes, latestPage.bytes)))) {
        await cache.put(scope, page);
        event.ports[0]?.postMessage('ready');
      }
      await artworkAndFonts;
    })().catch(() => {}),
  );
});
