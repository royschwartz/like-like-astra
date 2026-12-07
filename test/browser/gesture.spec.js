import { expect, test } from '@playwright/test';
import { choose, openTile, tile, wake } from './controls.js';

test('the remaining walk shrinks after release and clears on interruption or entering a room', async ({ page, browserName }) => {
  await wake(page, '/?seed=382');
  const map = page.locator('#map');
  const position = async cell => {
    const box = await cell.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  // Chromium exposes drag phases on its touchscreen. WebKit's touchscreen
  // exposes a tap, which starts the same automatic walk.
  const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  if (cdp) {
    const chest = tile(page, 'chest');
    const point = await position(chest);
    const initial = await page.evaluate(() => __likelike.game.turn);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await page.waitForFunction(turn => !!document.querySelector('.fx-observe') && __likelike.game.turn === turn, initial);
    await page.waitForFunction(turn => __likelike.game.turn === turn + 1, initial);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(await page.evaluate(() => {
      const g = __likelike.game;
      return [g.turn, g.page, g.log.at(-1)?.text, g.x, g.y];
    })).toEqual([initial + 1, null, 'chest', 1, 2]);
  }
  const startRoute = async i => {
    const to = await position(map.locator('[data-cell="' + i + '"]'));
    if (!cdp) return page.touchscreen.tap(to.x, to.y);
    const from = await position(tile(page, 'you'));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
    await expect(map.locator('.aim')).toHaveAttribute('data-cell', String(i));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await page.evaluate(() => {
    const map = document.querySelector('#map');
    window.walkingTrail = [];
    new MutationObserver(() => {
      if (map.classList.contains('trail-hot')) return;
      const next = map.querySelectorAll('.trail').length;
      if (window.walkingTrail.at(-1) !== next) window.walkingTrail.push(next);
    }).observe(map, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });

  await startRoute(40);
  await expect(map.locator('[data-cell="40"]')).toHaveAttribute('aria-label', 'you');
  const steps = await page.evaluate(() => window.walkingTrail.filter(n => n > 0));
  expect(steps.length).toBeGreaterThan(1);
  expect(steps).toEqual([...steps].sort((a, b) => b - a));
  await expect(map.locator('.trail')).toHaveCount(0);

  const interruptAt = await position(map.locator('[data-cell="40"]'));
  await startRoute(15);
  // A press during the automatic walk stops it at its current square.
  await page.touchscreen.tap(interruptAt.x, interruptAt.y);
  await expect(map.locator('.trail, .aim')).toHaveCount(0);
  await expect(map.locator('[data-cell="15"]')).not.toHaveAttribute('aria-label', 'you');
  const interrupted = await page.evaluate(() => __likelike.game.turn);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => __likelike.game.turn)).toBe(interrupted);

  await openTile(page, 'hole', 'hole');
  await choose(page, 'jump down');
  await page.waitForFunction(() => __likelike.game.depth === 1 && !__likelike.renderer.busy());
  await startRoute(27);
  await expect.poll(() => page.evaluate(() => __likelike.game.room)).toBe(5);
  await expect(map.locator('.trail, .aim')).toHaveCount(0);
});
