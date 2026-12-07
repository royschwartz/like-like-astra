import { expect, test } from '@playwright/test';
import { choose, openTile, wake } from './controls.js';

test.use({ serviceWorkers: 'block' });

test('a first visit can retry the entry and continue the original waking sequence', async ({ page }) => {
  let failures = 0;
  await page.route(/\/src\/main\.js(?:\?.*)?$/, route => {
    failures++;
    return route.fulfill({ status: 503, body: '' });
  }, { times: 1 });
  await page.goto('/');
  const retry = page.getByRole('button', { name: 'try again' });
  await expect(retry).toBeVisible();
  expect(failures).toBe(1);
  expect(await page.evaluate(() => !!window.__likelike)).toBe(false);
  await retry.tap();
  await page.waitForFunction(() => !!window.__likelike);
  await expect(retry).toHaveCount(0);
  await expect(page.locator('#event')).toHaveAttribute('data-id', 'waking');
  await page.locator('#event').tap();
  await expect(page.locator('#event')).toContainText('awake! sleeper');
});

for (const module of ['astra/game.js', 'src/render.js', 'src/main.js', 'astra/save.js', 'esoteric/stairs.js']) {
  test('retrying a failed ' + module + ' download reopens the same rope and floor', async ({ page, context }) => {
    await wake(page);
    await openTile(page, 'closet', 'closet');
    await choose(page, 'rope');
    await choose(page, 'back');
    await openTile(page, 'hole', 'hole');
    await choose(page, 'climb down');
    await openTile(page, 'you', 'inventory');
    await choose(page, 'rope');
    await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
    const position = tab => tab.evaluate(() => {
      const g = window.__likelike.game;
      const rope = g.page.item;
      return [g.seed, g.depth, g.room, g.x, g.y, g.turn, g.energy, rope.gainKey, rope.uses,
        rope.wear, rope.slot, g.items.includes(rope)];
    });
    const before = await position(page);
    expect(before[1]).toBe(1);
    expect(before.at(-1)).toBe(true);
    await page.close();

    const resumed = await context.newPage();
    const pageErrors = [];
    resumed.on('pageerror', error => pageErrors.push(error.message));
    await resumed.route(url => url.pathname.endsWith('/' + module),
      route => route.fulfill({ status: 503, body: '' }), { times: 1 });
    // The save module can be requested after the rest of the graph on a cold phone.
    const failedModule = resumed.waitForResponse(response =>
      new URL(response.url()).pathname.endsWith('/' + module) && response.status() === 503);
    await resumed.goto('/');
    await failedModule;
    const retry = resumed.getByRole('button', { name: 'try again' });
    await expect(retry).toBeVisible();
    await expect(resumed.locator('#event')).toContainText('your game could not be loaded');
    expect(await resumed.evaluate(() => !!window.__likelike)).toBe(false);
    await retry.tap();
    await expect(resumed.getByRole('button', { name: 'drop', exact: true })).toBeVisible();
    await expect(resumed.locator('#event')).toContainText('6 yards');
    await expect(retry).toHaveCount(0);
    expect(await position(resumed)).toEqual(before);
    expect(pageErrors).toEqual([]);
    await choose(resumed, 'back');
    await expect(resumed.locator('#event')).toHaveAttribute('data-id', 'inventory');
  });
}
