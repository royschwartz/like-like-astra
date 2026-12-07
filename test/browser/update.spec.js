import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { choose, event, openTile, wake } from './controls.js';

test('an interrupted update leaves the last playable edition available offline', async ({
  page,
  context,
}) => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const types = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.png': 'image/png',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
  };
  let edition = 'first';
  let interrupted = false;
  let missingFont = true;
  let unavailable = 0;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (missingFont && url.pathname.endsWith('/crooked-hand.woff2')) {
      res.writeHead(503, { 'Cache-Control': 'no-store' }).end();
      return;
    }
    const file = resolve(root, '.' + url.pathname, url.pathname.endsWith('/') ? 'index.html' : '.');
    if (!file.startsWith(resolve(root) + sep)) {
      res.writeHead(404).end();
      return;
    }
    if (interrupted && url.pathname === '/astra/game.js' && url.searchParams.get('edition') === 'next') {
      unavailable++;
      res.writeHead(503, { 'Cache-Control': 'no-store' }).end();
      return;
    }
    try {
      let body = await readFile(file);
      if (file.endsWith('/index.html'))
        body = body
          .toString()
          .replace('<html ', '<html data-release="' + edition + '" ')
          .replace(/("\.\/astra\/game\.js\?v=\d+)"/, '$1&edition=' + edition + '"');
      res
        .writeHead(200, {
          'Content-Type': types[extname(file)] ?? 'application/octet-stream',
          'Cache-Control': 'no-cache',
        })
        .end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const waitForPlayableCache = () =>
    page.waitForFunction(async () => {
      const response = await caches.match(location.origin + '/');
      const urls = Object.values(
        JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports,
      );
      return (
        response &&
        (await response.text()).includes('data-release="' + document.documentElement.dataset.release + '"') &&
        (await Promise.all(urls.map((url) => caches.match(new URL(url, document.baseURI).href)))).every(
          Boolean,
        )
      );
    });
  try {
    await wake(page, base);
    await openTile(page, 'closet', 'closet');
    await choose(page, 'rope');
    await choose(page, 'back');
    await openTile(page, 'you', 'inventory');
    await choose(page, 'rope');
    const saved = await page.evaluate(() => [window.__likelike.game.seed, window.__likelike.game.turn]);
    await waitForPlayableCache();

    await context.setOffline(true);
    await page.reload();
    await expect(event(page)).toContainText('6 yards');
    missingFont = false;
    await context.setOffline(false);
    await page.reload();
    await expect(event(page)).toContainText('6 yards');
    await page.waitForFunction(async () => !!(await caches.match(document.querySelector('link[as="font"]').href)));

    edition = 'next';
    interrupted = true;
    await page.reload();
    await expect(event(page)).toContainText('6 yards');
    expect(unavailable).toBeGreaterThan(0);
    expect(await page.locator('html').getAttribute('data-release')).toBe('first');
    await context.setOffline(true);
    await page.reload();
    await expect(event(page)).toContainText('6 yards', { timeout: 12_000 });
    expect(await page.locator('html').getAttribute('data-release')).toBe('first');
    expect(await page.evaluate(() => [window.__likelike.game.seed, window.__likelike.game.turn])).toEqual(
      saved,
    );

    interrupted = false;
    await context.setOffline(false);
    await page.reload();
    await expect(event(page)).toContainText('6 yards');
    await waitForPlayableCache();
    await context.setOffline(true);
    await page.reload();
    await expect(event(page)).toContainText('6 yards');
    expect(await page.locator('html').getAttribute('data-release')).toBe('next');
  } finally {
    await context.setOffline(false);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
