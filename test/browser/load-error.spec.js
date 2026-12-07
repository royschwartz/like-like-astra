import { expect, test } from '@playwright/test';
import { choose, openTile, wake } from './controls.js';

test.use({ serviceWorkers: 'block' });

test('retrying a failed save-module download reopens the same rope and floor', async ({ page, context }) => {
  await wake(page);
  await openTile(page, 'closet', 'closet');
  await choose(page, 'rope');
  await choose(page, 'back');
  await openTile(page, 'hole', 'hole');
  await choose(page, 'climb down');
  await openTile(page, 'you', 'inventory');
  await choose(page, 'rope');
  await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
  const position = () => page.evaluate(() => {
    const g = window.__likelike.game;
    return [g.seed, g.depth, g.room, g.x, g.y, g.turn, g.energy, g.page.item.gainKey];
  });
  const before = await position();
  expect(before[1]).toBe(1);
  const module = /\/astra\/save\.js(?:\?.*)?$/;
  const interrupt = route => route.fulfill({ status: 503, body: '' });
  await context.route(module, interrupt);
  await page.reload();
  const retry = page.getByRole('button', { name: 'try again' });
  await expect(retry).toBeVisible();
  await expect(page.locator('#event')).toContainText('your game could not be loaded');
  expect(await page.evaluate(() => !!window.__likelike)).toBe(false);
  await context.unroute(module, interrupt);
  await retry.tap();
  await expect(page.getByRole('button', { name: 'drop', exact: true })).toBeVisible();
  await expect(page.locator('#event')).toContainText('6 yards');
  expect(await position()).toEqual(before);
  await choose(page, 'back');
  await expect(page.locator('#event')).toHaveAttribute('data-id', 'inventory');
});
