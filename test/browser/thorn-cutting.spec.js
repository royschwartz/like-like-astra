import { expect, test } from '@playwright/test';
import { choose, event, level, openTile, tile, wake } from './controls.js';

test('choose a nearby thorn with the bedroom dagger, reopen the choice, then walk on the cleared square', async ({ page }) => {
  await page.clock.setFixedTime(830 * 2147483647 + 25);
  await wake(page);
  await openTile(page, 'chest', 'chest');
  await choose(page, 'dagger');
  await choose(page, 'back');
  await openTile(page, 'hole', 'hole');
  await choose(page, 'jump down');
  await level(page, 1, 'soft grass');
  await tile(page, 'south passage').tap();
  await level(page, 1, 'painful path');
  const ground = (x, y) => page.locator('#map [data-cell="' + (7 * y + x) + '"]');
  const settle = () => page.waitForFunction(() => !__likelike.game.going && !__likelike.renderer.busy());
  await settle();
  await ground(2, 2).tap();
  await settle();
  const state = () => page.evaluate(() => {
    const g = __likelike.game;
    return [g.x, g.y, g.turn, g.hp, g.dungeon.levels[1].rooms[7].tiles[22]];
  });
  const start = await state();
  expect([start[0], start[1], start[3], start[4]]).toEqual([2, 2, 10, 'thorns']);
  await page.locator('#btn-act').tap();
  await choose(page, 'cut thorns');
  const target = event(page).getByRole('button', { name: 'thorns · southwest', exact: true });
  await expect(target).toBeVisible();
  await page.reload();
  await expect(target).toBeVisible();
  expect(await state()).toEqual(start);
  await target.tap();
  await expect(page.locator('#log').getByText('you cut back the thorns', { exact: true })).toBeVisible();
  expect(await state()).toEqual([2, 2, start[2] + 6, 10, 'dirt']);
  await ground(1, 3).tap();
  await settle();
  expect((await state()).slice(0, 2)).toEqual([1, 3]);
});
