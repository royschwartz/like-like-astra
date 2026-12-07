import { expect, test } from '@playwright/test';
import { choose, event, openTile, tile, wake } from './controls.js';

async function position(page) {
  return page.evaluate(() => {
    const { seed, turn, depth, room, x, y, page: open, items } = window.__likelike.game;
    return { seed, turn, depth, room, x, y, page: open?.id ?? null, items: items.map(i => [i.name, i.slot]) };
  });
}

test('rapid input and an immediate reload retain the last turn and the open item', async ({ page }) => {
  await wake(page);
  for (let i = 0; i < 3; i++) {
    const before = await position(page);
    for (let j = 0; j < 20; j++) await page.keyboard.press('.');
    await page.reload();
    await expect(tile(page, 'you')).toBeVisible();
    expect(await position(page)).toEqual({ ...before, turn: before.turn + 20 });
  }

  await openTile(page, 'closet', 'closet');
  await choose(page, 'pants');
  await choose(page, 'rope');
  await choose(page, 'back');
  await openTile(page, 'you', 'inventory');
  await choose(page, 'rope');
  const beforeReload = await position(page);
  await page.reload();
  await expect(event(page)).toContainText('6 yards');
  expect(await position(page)).toEqual(beforeReload);
  await choose(page, 'back');
  await expect(event(page)).toHaveAttribute('data-id', 'inventory');
  await choose(page, 'back');
  await expect(tile(page, 'you')).toBeVisible();
});

test('a stale second tab resumes the current run without overwriting its inventory', async ({ page, context }) => {
  await wake(page);
  const waitForSave = p => p.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
  await waitForSave(page);
  const other = await context.newPage();
  await other.goto('/');
  await expect(tile(other, 'you')).toBeVisible();

  await openTile(page, 'closet', 'closet');
  await choose(page, 'pants');
  await choose(page, 'rope');
  await choose(page, 'back');
  await waitForSave(page);
  const newer = await position(page);

  const navigation = other.waitForEvent('framenavigated', { predicate: f => f === other.mainFrame() });
  await other.keyboard.press('.');
  await navigation;
  await expect(tile(other, 'you')).toBeVisible();
  expect(await position(other)).toEqual(newer);

  await other.keyboard.press('.');
  await waitForSave(other);
  await page.reload();
  await expect(tile(page, 'you')).toBeVisible();
  expect(await position(page)).toEqual({ ...newer, turn: newer.turn + 1 });
});

test('the first visit can reload offline with the player and both ends of the tied rope intact', async ({ page, context }) => {
  const failed = [];
  page.on('requestfailed', request => failed.push(request.url()));
  page.on('pageerror', error => failed.push(error.message));
  await wake(page);
  await openTile(page, 'closet', 'closet');
  await choose(page, 'rope');
  await choose(page, 'back');
  await openTile(page, 'hole', 'hole');
  await choose(page, 'secure the rope and let it down');
  await choose(page, 'climb down');
  await expect(page.locator('#log')).toContainText('level 1 · soft grass');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.waitForFunction(async () => {
    const core = performance.getEntriesByType('resource').map(entry => entry.name)
      .filter(url => url.startsWith(location.origin) && /\.js(?:\?|$)/.test(url));
    return (await Promise.all([location.href, ...core].map(url => caches.match(url)))).every(Boolean);
  });
  const before = await position(page);
  try {
    await context.setOffline(true);
    await page.reload();
    await expect.poll(async () => ({ ready: await tile(page, 'you').isVisible(), failed }), { timeout: 12_000 })
      .toEqual({ ready: true, failed: [] });
    expect(await position(page)).toEqual(before);
    const missingArt = await page.evaluate(async () => {
      const { dungeonArtUrls } = await import('./astra/map.js');
      return (await Promise.all(dungeonArtUrls().map(async url => {
        const image = new Image();
        image.src = url;
        try { await image.decode(); } catch { return url; }
        return null;
      }))).filter(Boolean);
    });
    expect(missingArt).toEqual([]);
    await page.locator('#btn-act').tap();
    await choose(page, 'climb up');
    await expect(page.locator('#log')).toContainText('level 0 · chamber');
    await openTile(page, 'hole', 'hole');
    await choose(page, 'rope');
    await choose(page, 'back');
    await openTile(page, 'you', 'inventory');
    await choose(page, 'rope');
    await expect(event(page)).toContainText('6 yards');
  } finally {
    await context.setOffline(false);
  }
  const after = await position(page);
  await page.reload();
  await expect(event(page)).toContainText('6 yards');
  expect(await position(page)).toEqual(after);
});

test('closing the tab while disk writes are queued preserves its last inputs in a fresh tab', async ({ page, context }) => {
  await wake(page);
  const original = await position(page);
  const holder = await context.newPage();
  await holder.goto('/?seed=1');
  // Keep the store busy just as a slow disk would. The separate tab stays
  // alive when the player closes their game, then releases its transaction.
  await holder.evaluate(() => new Promise(resolve => {
    const req = indexedDB.open('likelike.astra.run', 1);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('game', 'readwrite');
      const store = tx.objectStore('game');
      let held = true;
      window.releaseGameStore = () => { held = false; };
      tx.oncomplete = () => db.close();
      function next() {
        const read = store.get('test:disk');
        read.onsuccess = () => { resolve(); if (held) next(); };
      }
      next();
    };
  }));
  for (let n = 0; n < 8; n++) await page.keyboard.press('.');
  const expected = await position(page);
  expect(expected.turn).toBe(original.turn + 8);
  await page.close();
  await holder.evaluate(() => window.releaseGameStore());
  const reopened = await context.newPage();
  await reopened.goto('/');
  await expect(tile(reopened, 'you')).toBeVisible();
  expect(await position(reopened)).toEqual(expected);
  await reopened.keyboard.press('.');
  await reopened.reload();
  await expect(tile(reopened, 'you')).toBeVisible();
  expect(await position(reopened)).toEqual({ ...expected, turn: expected.turn + 1 });
});
