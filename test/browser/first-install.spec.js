import { expect, test } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packagePages } from '../../tools/package-pages.mjs';
import { choose, event, openTile, wake } from './controls.js';

const project = fileURLToPath(new URL('../../', import.meta.url));
const scope = '/like-like-astra/';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };

function inventory(page) {
  return page.evaluate(() => {
    const g = __likelike.game;
    return {
      seed: g.seed, turn: g.turn, depth: g.depth, room: g.room, x: g.x, y: g.y, hp: g.hp, energy: g.energy,
      page: g.page?.id, item: g.page?.item?.name, items: g.items.map(it => [it.name, it.slot, it.wear]),
    };
  });
}

test('a first visit can reopen worn pants offline when a distant lord picture failed, and recovers that picture online', async ({ page, context }, info) => {
  const dir = resolve(process.env.ASTRA_PAGES_DIR ?? info.outputPath('site'));
  if (!process.env.ASTRA_PAGES_DIR) await packagePages(project, dir);
  let missing = true;
  let offline = false;
  let failures = 0;
  const server = createServer(async (req, res) => {
    if (offline) return req.socket.destroy();
    const path = new URL(req.url, 'http://localhost').pathname;
    if (!path.startsWith(scope)) return res.writeHead(404).end();
    if (missing && path.endsWith('/astra/art/lord-11.png')) {
      failures++;
      // A briefly unavailable Pages asset can leave a negative HTTP cache
      // entry. Recovery must reach the origin even while that entry is fresh.
      return res.writeHead(404, { 'Cache-Control': 'public, max-age=600' }).end();
    }
    const file = resolve(dir, path.slice(scope.length) || 'index.html');
    if (!file.startsWith(dir + sep)) return res.writeHead(404).end();
    try {
      const bytes = await readFile(file);
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(bytes);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const url = 'http://127.0.0.1:' + server.address().port + scope;
  async function connect(online) {
    offline = !online;
    await context.setOffline(!online);
  }
  try {
    await page.setViewportSize({ width: 360, height: 640 });
    await wake(page, url);
    await openTile(page, 'closet', 'closet');
    for (const choice of ['pants', 'rope', 'back']) await choose(page, choice);
    await openTile(page, 'hole', 'hole');
    await choose(page, 'secure the rope and let it down');
    await choose(page, 'climb down');
    await openTile(page, 'you', 'inventory');
    await choose(page, 'pants');
    const before = await inventory(page);
    expect(before).toMatchObject({ depth: 1, room: 4, page: 'item', item: 'pants' });
    expect(before.items.map(([name, slot]) => [name, slot])).toContainEqual(['pants', 'worn']);

    const art = await page.evaluate(async () => (await import('./astra/map.js')).dungeonArtUrls());
    const absent = art.find(address => address.endsWith('/lord-11.png'));
    expect(absent).toBeTruthy();
    async function missingArt() {
      return page.evaluate(async (urls) => (await Promise.all(urls.map(async address =>
        await caches.match(address) ? null : address))).filter(Boolean), art);
    }
    await expect.poll(missingArt).toEqual([absent]);
    expect(failures).toBeGreaterThan(0);
    await expect.poll(() => page.evaluate(async () => !!navigator.serviceWorker.controller && !!(await caches.match(location.href)))).toBe(true);
    await connect(false);
    await page.reload();
    await expect(event(page)).toHaveAttribute('data-id', 'item');
    expect(await inventory(page)).toEqual(before);

    missing = false;
    await connect(true);
    await page.reload();
    await expect(event(page)).toHaveAttribute('data-id', 'item');
    await expect.poll(missingArt).toEqual([]);
    await connect(false);
    expect(await page.evaluate(async address => {
      const image = new Image();
      image.src = address;
      await image.decode();
      return image.naturalWidth > 0;
    }, absent)).toBe(true);
    await choose(page, 'back');
    await expect(event(page)).toHaveAttribute('data-id', 'inventory');
  } finally {
    await context.setOffline(false);
    server.closeAllConnections();
    await new Promise(ok => server.close(ok));
  }
});
