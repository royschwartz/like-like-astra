import { test, expect } from '@playwright/test';
import { choose, event, level, openTile, wake } from './controls.js';

const position = (page) =>
  page.evaluate(() => {
    const g = window.__likelike.game;
    return [g.depth, g.room, g.x, g.y, g.turn, g.page?.id ?? null];
  });

test('fast touches during the room slide leave the next map alone', async ({ page }) => {
  await page.clock.install();
  await wake(page);
  await openTile(page, 'hole', 'hole');
  await choose(page, 'jump down');
  await level(page, 1, 'soft grass');
  const map = page.locator('#map');
  const approach = map.locator('[data-cell="26"]');
  await expect
    .poll(
      async () => {
        const [, , x, y] = await position(page);
        if (x === 5 && y === 3) return true;
        await approach.tap();
        await page.waitForFunction(() => !window.__likelike.game.going);
        return false;
      },
      { intervals: [100], timeout: 8000 },
    )
    .toBe(true);
  const points = [];
  for (const i of [27, 24, 26]) {
    const box = await map.locator('[data-cell="' + i + '"]').boundingBox();
    points.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
  const [edge, middle, right] = points;
  // Hold this transition open so slow automation still presses the moving
  // room. Both CSS animationend and the game's fallback timer end a slide.
  const paused = await page.addStyleTag({ content: '.map.ghost, #map.in-e { animation-play-state: paused; }' });
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.touchscreen.tap(edge.x, edge.y);
  await expect(page.locator('.map.ghost')).toHaveCount(1);
  const arrival = await position(page);
  expect(arrival.slice(0, 4)).toEqual([1, 5, 1, 3]);
  // Raw touches bypass Playwright's automatic wait for an element to stop
  // moving. These genuinely reach the screen during the CSS animation.
  await page.touchscreen.tap(middle.x, middle.y);
  await page.touchscreen.tap(right.x, right.y);
  expect(await position(page)).toEqual(arrival);
  await paused.evaluate(style => style.remove());
  await page.clock.resume();
  await expect(page.locator('.map.ghost')).toHaveCount(0);
  await openTile(page, 'hole', 'hole');
  await expect(event(page).getByRole('button', { name: 'jump down' })).toBeVisible();
});
