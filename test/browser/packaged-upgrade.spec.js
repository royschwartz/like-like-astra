import { expect, test } from '@playwright/test';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { choose, wake } from './controls.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const run = promisify(execFile);
const revision = '9052631cf419934c22d152ed8526eaf28230c9c7';
const oldEntry = './src/main.js?v=30';
const scope = '/like-like-astra/';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' };

async function releases(info) {
  const old = process.env.ASTRA_V9_DIR || info.outputPath('v9');
  if (!process.env.ASTRA_V9_DIR) {
    await mkdir(old, { recursive: true });
    const archive = info.outputPath('v9.tar');
    await run('git', ['archive', '--format=tar', '-o', archive, revision], { cwd: root });
    await run('tar', ['-xf', archive, '-C', old]);
  }
  const packaged = process.env.ASTRA_PAGES_DIR || info.outputPath('pages');
  if (!process.env.ASTRA_PAGES_DIR) {
    await mkdir(packaged, { recursive: true });
    await run(process.execPath, [join(root, 'tools/package-pages.mjs'), packaged], { cwd: root });
  }
  return { old, packaged };
}

async function originFor(old, packaged) {
  const state = { stage: 'old', offline: false, interrupted: 0, rootReads: 0 };
  const server = createServer(async (req, res) => {
    if (state.offline) return req.socket.destroy();
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path === scope) state.rootReads++;
    if (req.url === scope && state.pauseCanonical) await state.pauseCanonical();
    if (path === '/checkpoint') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>checkpoint</title>');
    if (!path.startsWith(scope)) return res.writeHead(404).end();
    const leaf = path.slice(scope.length) || 'index.html';
    if (state.stage === 'interrupted' && /^releases\/[a-f0-9]{64}\/astra\/resources-body\.js$/.test(leaf)) {
      state.interrupted++;
      return res.writeHead(503, { 'Cache-Control': 'no-store' }).end();
    }
    // Delay the worker update as well. The first failed navigation is handled
    // by the exact worker installed by V9, even if the browser rechecks sw.js.
    const prior = (state.stage === 'interrupted' && leaf === 'sw.js') ||
      (state.stage === 'handoff' && (leaf === 'sw.js' || path === scope + 'index.html'));
    const dir = state.stage === 'old' || prior ? old : packaged;
    const file = resolve(dir, leaf);
    if (!file.startsWith(resolve(dir) + sep)) return res.writeHead(404).end();
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const origin = 'http://127.0.0.1:' + server.address().port;
  return { state, server, origin, url: origin + scope };
}

const square = (p, x, y) => p.locator('#map [data-cell="' + (7 * y + x) + '"]');
const loaded = p => p.waitForFunction(() => !!window.__likelike);
async function entered(page) {
  const { imports } = JSON.parse(await page.locator('script[type="importmap"]').textContent());
  return imports['./src/main.js'] ?? page.locator('script[src*="src/main.js"]').getAttribute('src');
}
const idle = p => p.waitForFunction(() => !__likelike.game.going && !__likelike.renderer.busy());
const saved = p => p.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
async function snapshot(p) {
  return p.evaluate(() => {
    const { game: g, view } = __likelike;
    return {
      seed: g.seed, turn: g.turn, depth: g.depth, room: g.room, xy: [g.x, g.y],
      energy: g.energy, hp: g.hp, love: g.love, page: g.page?.id ?? null,
      optionLabels: view(g).event?.options.map(o => o.label) ?? [],
      items: g.items.map(i => [i.name, i.slot, i.wear]), wounds: g.injuries.map(w => w.name),
      log: g.log.slice(-3).map(l => l.text),
    };
  });
}
async function goToShaft(p) {
  await square(p, 2, 2).tap();
  await square(p, 3, 1).tap();
  for (const label of ['pants', 'belt + holster', 'rope', 'back']) await choose(p, label);
  for (let i = 0; i < 3; i++) await p.locator('#btn-wait').tap();
  await square(p, 2, 3).tap();
  await square(p, 3, 4).tap();
  await choose(p, 'climb down');
  for (const [x, y] of [[4,3], [5,3], [6,3], [2,4], [3,5], [3,6], [3,2]]) {
    await idle(p);
    await square(p, x, y).tap();
  }
  expect(await snapshot(p)).toMatchObject({ turn: 15, depth: 1, room: 8, xy: [3,2], energy: 6 });
}
async function observeLip(p, cdp) {
  const before = await snapshot(p);
  const box = await square(p, 4, 3).boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  else {
    // WebKit exposes touch taps only. Dispatch its two pointer phases for
    // the hold; the game's normal timers must perform the observation.
    await square(p, 4, 3).dispatchEvent('pointerdown', {
      pointerType: 'touch', pointerId: 19, isPrimary: true, button: 0, clientX: x, clientY: y,
    });
  }
  await p.waitForFunction(turn => __likelike.game.turn > turn, before.turn, { timeout: 5000 });
  if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  else await p.locator('#screen').dispatchEvent('pointerup', { pointerType: 'touch', pointerId: 19 });
}
async function cachedShell(p, needle, url) {
  await expect.poll(() => p.evaluate(async ({ needle, url }) => {
    const shell = await caches.match(url);
    return !!navigator.serviceWorker.controller && !!shell && (await shell.text()).includes(needle);
  }, { needle, url }), { timeout: 30_000 }).toBe(true);
}
async function expectOldModules(p, old) {
  for (const file of ['astra/save.js', 'astra/resources-body.js', 'astra/resources-conditions.js']) {
    const url = './' + file + '?v=9';
    const expected = createHash('sha256').update(await readFile(join(old, file))).digest('hex');
    const hashes = await p.evaluate(async url => {
      const address = new URL(url, document.baseURI).href;
      const responses = [await fetch(address), await caches.match(address)];
      return Promise.all(responses.map(async response => {
        const digest = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
        return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
      }));
    }, url);
    expect(hashes, file + ' in the running edition and its offline cache').toEqual([expected, expected]);
  }
}

async function holdCheckpoint(p) {
  return p.evaluate(() => new Promise(ok => {
    const req = indexedDB.open('likelike.astra.run', 1);
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction('game', 'readwrite'), store = tx.objectStore('game');
      let hold = true;
      window.releaseCheckpoint = () => { hold = false; };
      window.released = new Promise(done => { tx.oncomplete = () => { db.close(); done(); }; });
      function read() {
        const get = store.get('current');
        get.onsuccess = () => {
          ok([get.result.revision, get.result.world.turn, get.result.world.energy]);
          if (hold) read();
        };
      }
      read();
    };
  }));
}

async function openDuringHandoff(page, context, state, url) {
  await context.addInitScript(() => {
    window.reportedTo = [];
    const send = ServiceWorker.prototype.postMessage;
    ServiceWorker.prototype.postMessage = function (...args) {
      if (args[0]?.type === 'remember-game') {
        window.reportedTo.push(this);
        window.lastManifest = args[0];
      }
      return send.apply(this, args);
    };
  });
  await wake(page, url);
  await saved(page);
  await cachedShell(page, oldEntry, url);
  await holdCheckpoint(page);
  const current = await context.newPage();
  state.stage = 'handoff';
  await current.goto(url, { waitUntil: 'commit' });
  const next = await entered(current);
  expect(next).toMatch(/releases\/[a-f0-9]{64}\/src\/main\.js/);
  // The new shell is open, still waiting for its save. Meanwhile another
  // tab gets the prior index from a partially updated static host. The V9
  // worker now correctly rejects the new game's manifest for that index.
  expect(await page.evaluate(async () => (await (await fetch('index.html')).text()).includes('./src/main.js?v=30'))).toBe(true);
  await page.evaluate(async () => { releaseCheckpoint(); await released; });
  await loaded(current);
  await expect.poll(() => current.evaluate(() => reportedTo.length)).toBe(1);
  expect(await current.evaluate(() => reportedTo[0] === navigator.serviceWorker.controller)).toBe(true);
  await cachedShell(current, oldEntry, url);
  return { current, next };
}

test('a running game hands its manifest to the replacement controller after V9 rejects it', async ({ page, context }, info) => {
  const { old, packaged } = await releases(info);
  const { state, server, url } = await originFor(old, packaged);
  try {
    const { current, next } = await openDuringHandoff(page, context, state, url);
    state.stage = 'complete';
    await current.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await current.waitForFunction(() => navigator.serviceWorker.controller !== reportedTo[0]);
    await expect.poll(() => current.evaluate(() => reportedTo.filter(w => w === navigator.serviceWorker.controller).length)).toBe(1);
    await cachedShell(current, next, url);
    // The still-open V9 tab delivers its original manifest after the handoff.
    // The new worker checks the canonical entry and keeps the current game.
    const checks = state.rootReads;
    await page.evaluate(() => navigator.serviceWorker.controller.postMessage(window.lastManifest));
    await expect.poll(() => state.rootReads).toBeGreaterThan(checks);
    const before = await snapshot(current);
    state.offline = true;
    await context.setOffline(true);
    await current.reload();
    await loaded(current);
    expect(await entered(current)).toBe(next);
    expect(await snapshot(current)).toEqual(before);
  } finally {
    state.offline = false;
    await context.setOffline(false);
    server.closeAllConnections();
    await new Promise(done => server.close(done));
  }
});

test('a second tab closing on the same edition still leaves the upgraded game playable offline', async ({ page, context }, info) => {
  const { old, packaged } = await releases(info);
  const { state, server, url } = await originFor(old, packaged);
  let release;
  try {
    const { current, next } = await openDuringHandoff(page, context, state, url);
    const before = await snapshot(current);
    // The replacement worker has not served a navigation. Its first manifest
    // fetches the canonical page, which is allowed to arrive after the second tab.
    const pending = new Promise(resolve => { release = resolve; });
    const requested = new Promise(resolve => {
      state.pauseCanonical = () => {
        delete state.pauseCanonical;
        resolve();
        return pending;
      };
    });
    state.stage = 'complete';
    await current.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await requested;
    await holdCheckpoint(page);
    const second = await context.newPage();
    await second.goto(url + 'index.html', { waitUntil: 'commit' });
    expect(await entered(second)).toBe(next);
    expect(await second.evaluate(() => !window.__likelike && !reportedTo.length)).toBe(true);
    await second.close();
    await page.evaluate(async () => { releaseCheckpoint(); await released; });
    release();
    await cachedShell(current, next, url);
    state.offline = true;
    await context.setOffline(true);
    await current.reload();
    await loaded(current);
    expect(await entered(current)).toBe(next);
    expect(await snapshot(current)).toEqual(before);
  } finally {
    release?.();
    state.offline = false;
    await context.setOffline(false);
    server.closeAllConnections();
    await new Promise(done => server.close(done));
  }
});

for (const choice of ['climb down', 'jump down']) {
  test('the packaged update preserves the V9 worker, shaft choice and offline rope page · ' + choice, async ({
    page, context, browserName,
  }, info) => {
    test.setTimeout(120_000);
    const { old, packaged } = await releases(info);
    const { state, server, origin, url } = await originFor(old, packaged);
    const errors = [];
    context.on('page', p => p.on('pageerror', e => errors.push(e.message)));
    page.on('pageerror', e => errors.push(e.message));
    // Both the emulated phone and the serving origin go offline. A worker
    // that bypasses browser emulation still cannot retrieve any game files.
    const online = async flag => { state.offline = !flag; await context.setOffline(!flag); };
    try {
      await page.clock.setFixedTime(830 * 2147483647 + 27);
      await wake(page, url);
      await goToShaft(page);
      const cdp = browserName === 'chromium' ? await context.newCDPSession(page) : null;
      for (let i = 0; i < 4; i++) await observeLip(page, cdp);
      await saved(page);
      const before = await snapshot(page);
      expect(before.energy).toBe(2);
      await cachedShell(page, oldEntry, url);
      state.stage = 'interrupted';
      await page.reload();
      await loaded(page);
      expect(state.interrupted).toBeGreaterThan(0);
      expect(await entered(page)).toBe(oldEntry);
      expect(await snapshot(page)).toEqual(before);
      await expectOldModules(page, old);
      await observeLip(page, cdp);
      await saved(page);
      const checkpoint = await snapshot(page);
      expect(checkpoint).toMatchObject({ turn: 20, energy: 1 });
      await online(false);
      await page.reload();
      await loaded(page);
      expect(await entered(page)).toBe(oldEntry);
      await expectOldModules(page, old);
      expect(await snapshot(page)).toEqual(checkpoint);

      await online(true);
      state.stage = 'complete';
      const updater = await context.newPage();
      await updater.goto(url + '?seed=1');
      await loaded(updater);
      const next = await entered(updater);
      expect(next).toMatch(/releases\/[a-f0-9]{64}\/src\/main\.js/);
      await cachedShell(updater, next, url);
      await updater.close();

      const holder = await context.newPage();
      await holder.goto(origin + '/checkpoint');
      const disk = await holdCheckpoint(holder);
      expect(disk.slice(1)).toEqual([20, 1]);
      await online(false);
      await page.bringToFront();
      await observeLip(page, cdp);
      await square(page, 4, 3).tap();
      await expect(page.getByRole('button', { name: 'jump down', exact: true })).toBeVisible();
      const lipImage = info.outputPath('v9-shaft.png');
      await page.locator('#event').screenshot({ path: lipImage });
      await info.attach('V9 shaft choices', { path: lipImage, contentType: 'image/png' });
      await choose(page, choice);
      const expected = await snapshot(page);
      expect(expected).toMatchObject(choice === 'jump down'
        ? { turn: 22, depth: 2, xy: [4,3], wounds: ['sprained ankle'] }
        : { turn: 21, depth: 1, xy: [3,2], page: 'feature' });
      const journal = await holder.evaluate(() => JSON.parse(localStorage.getItem(
        Object.keys(localStorage).find(k => k.startsWith('likelike.astra.uncommitted.')),
      )));
      expect(journal.choiceFormat).toBe(1);
      expect(journal.actions.map(a => a.type)).toEqual(['observe', 'travel', 'choose']);
      expect(journal.actions.at(-1).choice.label).toBe(choice);
      await page.close();
      await holder.evaluate(async () => { releaseCheckpoint(); await released; });
      const committed = await holder.evaluate(() => new Promise(ok => {
        const req = indexedDB.open('likelike.astra.run', 1);
        req.onsuccess = () => {
          const db = req.result, get = db.transaction('game').objectStore('game').get('current');
          get.onsuccess = () => {
            db.close();
            ok([get.result.revision, get.result.world.turn, get.result.world.energy]);
          };
        };
      }));
      expect(committed, 'V9 inputs must still be pending when V10 opens offline').toEqual(disk);
      const replay = await context.newPage();
      await replay.goto(url);
      await loaded(replay);
      expect(await entered(replay)).toBe(next);
      expect(await snapshot(replay)).toEqual(expected);
      if (expected.page) await choose(replay, 'back');
      await square(replay, ...expected.xy).tap();
      await choose(replay, 'rope');
      await saved(replay);
      const openItem = await snapshot(replay);
      await replay.close();
      const restored = await context.newPage();
      await restored.goto(url);
      await loaded(restored);
      expect(await snapshot(restored)).toEqual(openItem);
      expect(await restored.evaluate(() => {
        const g = __likelike.game;
        return [g.page.item.name, g.items.includes(g.page.item), g.stack.map(p => p.id)];
      })).toEqual(['rope', true, ['inventory']]);
      await expect(restored.getByRole('button', { name: 'drop', exact: true })).toBeVisible();
      const ropeImage = info.outputPath('offline-rope.png');
      await restored.locator('#event').screenshot({ path: ropeImage });
      await info.attach('Offline rope in hand', { path: ropeImage, contentType: 'image/png' });
      const history = info.outputPath('recovered-choices.json');
      await writeFile(history, JSON.stringify({ entry: next, checkpoint: disk, actions: journal.actions, expected, openItem }, null, 2));
      await info.attach('Recovered choices', { path: history, contentType: 'application/json' });
      await choose(restored, 'back');
      expect((await snapshot(restored)).page).toBe('inventory');
      await choose(restored, 'back');
      expect(await snapshot(restored)).toMatchObject({ page: null, xy: expected.xy, turn: expected.turn });
      expect(errors).toEqual([]);
    } finally {
      await online(true);
      server.closeAllConnections();
      await new Promise(done => server.close(done));
    }
  });
}
