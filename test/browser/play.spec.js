import { test, expect } from '@playwright/test';

import { choose, event, level, openTile, tile, wake } from './controls.js';

// All game input in these tests goes through the visible touch controls.
// The simulation is read solely to wait for a walk and to check a saved turn.
for (const [route, seed] of [['uninterrupted', 319], ['after a barefoot injury', 1675983]]) {
  test('empty-handed descent ' + route + ' and resumption in the workshop', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // Set the start time on an ordinary saved game. The second walk stops on dirt.
    await page.clock.setFixedTime(812 * 2147483647 + seed);
    await wake(page);
    await openTile(page, 'hole', 'hole');
    await choose(page, 'jump down');
    await level(page, 1, 'soft grass');
    await tile(page, 'east passage').tap();
    if (route === 'after a barefoot injury') {
      await expect(page.locator('#log .now')).toContainText('your feet start to bleed');
      await page.waitForFunction(() => !window.__likelike.game.going && !window.__likelike.renderer.busy());
      await expect(tile(page, 'east passage')).toBeVisible();
      await tile(page, 'east passage').tap();
    }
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
}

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

for (const direction of ['above', 'below']) {
  test('the workshop star sets up the ladder ' + direction + ' and climbs that shaft', async ({ page }) => {
    // A normal saved game, with the same bedroom and fall for both choices.
    await page.clock.setFixedTime(829 * 2147483647 + 382);
    await wake(page);
    await openTile(page, 'hole', 'hole');
    await choose(page, 'jump down');
    await level(page, 1, 'soft grass');
    await tile(page, 'east passage').tap();
    await level(page, 1, 'lantern room');
    await openTile(page, 'chest', 'chest');
    await choose(page, 'wooden ladder');
    await choose(page, 'back');
    const ladder = await page.evaluate(() => window.__likelike.game.items.find(i => i.name === 'wooden ladder').gainKey);
    await openTile(page, 'hole', 'hole');
    await choose(page, 'jump down');
    await level(page, 2, 'workshop');

    const openStar = async () => {
      if (await event(page).isHidden()) {
        await page.waitForFunction(() => !window.__likelike.renderer.busy());
        await page.locator('#btn-act').tap();
      }
    };
    await openStar();
    await choose(page, 'open hatch');
    await openStar();
    for (const where of ['above', 'below'])
      await expect(event(page).getByRole('button', { name: 'set up ladder · ' + where, exact: true })).toBeVisible();
    await choose(page, 'set up ladder · ' + direction);
    const installed = () => page.evaluate(() => {
      const g = window.__likelike.game;
      const workshop = g.dungeon.levels[2].rooms[5];
      return ['ceiling', 'hole'].map(kind => {
        const f = workshop.features.find(f => f.kind === kind && f.to);
        const other = g.dungeon.levels[f.to.depth].rooms[f.to.room].features.find(
          p => p.x === f.to.x && p.y === f.to.y && p.to?.depth === 2 && p.to.room === 5);
        return f.gear && f.gear === other?.gear ? f.gear.gainKey : null;
      });
    });
    const expected = direction === 'above' ? [ladder, null] : [null, ladder];
    expect(await installed()).toEqual(expected);
    await page.reload();
    await expect(event(page)).toHaveAttribute('data-id', 'abilities');
    expect(await installed()).toEqual(expected);
    await choose(page, direction === 'above' ? 'climb up' : 'climb down');
    if (direction === 'above') await level(page, 1, 'lantern room');
    else await level(page, 3, 'dark mirror');
  });
}
