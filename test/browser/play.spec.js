import { test, expect } from '@playwright/test';

import { choose, event, level, openTile, tile, wake } from './controls.js';

// All game input in these tests goes through the visible touch controls.
// The simulation is read solely to wait for a walk and to check a saved turn.
test('empty-handed descent through the lantern room and resumption on the second floor', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await wake(page);
  await openTile(page, 'hole', 'hole');
  await choose(page, 'jump down');
  await level(page, 1, 'soft grass');
  await tile(page, 'east passage').tap();
  await level(page, 1, 'lantern room');
  await openTile(page, 'hole', 'hole');
  await choose(page, 'jump down');
  await level(page, 2, 'workshop');
  const position = () => page.evaluate(() => {
    const { depth, room, x, y, turn } = window.__likelike.game;
    return [depth, room, x, y, turn];
  });
  const saved = await position();
  await page.reload();
  await expect(tile(page, 'you')).toBeVisible();
  await expect.poll(position).toEqual(saved);
  await level(page, 2, 'workshop');
  expect(errors).toEqual([]);
});

test('wear, take, put back, secure the rope and return to the bedroom', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await wake(page);
  await openTile(page, 'closet', 'closet');
  for (const name of ['pants', 'belt + holster', 'rope']) await choose(page, name);
  await choose(page, 'put items back');
  await choose(page, 'rope');
  await choose(page, 'back');
  await choose(page, 'rope');
  await choose(page, 'back');
  await openTile(page, 'you', 'inventory');
  await choose(page, 'rope');
  await expect(event(page)).toContainText('6 yards');
  await choose(page, 'back');
  await choose(page, 'back');
  await openTile(page, 'hole', 'hole');
  await choose(page, 'secure the rope and let it down');
  await expect(event(page).getByRole('button', { name: 'rope', exact: true })).toBeVisible();
  await choose(page, 'climb down');
  await level(page, 1, 'soft grass');
  await page.locator('#btn-act').tap();
  await choose(page, 'climb up');
  await level(page, 0, 'chamber');
  await openTile(page, 'hole', 'hole');
  await choose(page, 'rope');
  await expect(event(page).getByRole('button', { name: 'secure the rope and let it down', exact: true })).toBeVisible();
});
