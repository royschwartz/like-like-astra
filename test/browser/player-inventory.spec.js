import { expect, test } from '@playwright/test';
import { choose, event, openTile, tile, wake } from './controls.js';

const player = page => page.getByRole('button', { name: 'you', exact: true });
const ready = page => page.waitForFunction(() => !__likelike.game.going && !__likelike.renderer.busy());
async function press(page, key) {
  await ready(page);
  await page.keyboard.press(key);
}

async function tabTo(page, target) {
  for (let key = 0; key < 20; key++) {
    if (await target.evaluate(el => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test('keyboard inventory follows the player from the bed through a closet pickup and item inspection', async ({ page }) => {
  await wake(page, '/?seed=382');
  await expect(page.locator('#log button')).toHaveCount(0);
  const me = player(page);
  const map = page.locator('#map');
  await expect(map.getByRole('button')).toHaveCount(1);
  await expect(map.locator('[data-cell]')).toHaveCount(49);
  await expect(me).toHaveAccessibleDescription('inventory');
  const square = await me.evaluate(button => {
    const rect = button.getBoundingClientRect();
    const cell = button.parentElement.getBoundingClientRect();
    return rect.x === cell.x && rect.y === cell.y && rect.width === cell.width && rect.height === cell.height;
  });
  expect(square).toBe(true);
  await tabTo(page, me);
  await press(page, 'Enter');
  await expect(event(page)).toHaveAttribute('data-id', 'inventory');
  await press(page, 'Escape');
  await expect(me).toBeFocused();

  await page.keyboard.press('ArrowRight');
  await expect(me).toHaveAttribute('data-cell', '16');
  await expect(me).toBeFocused();
  await expect(map.locator('[data-cell="15"]')).not.toHaveAccessibleName('you');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight');
  await expect(event(page)).toHaveAttribute('data-id', 'closet');
  await press(page, 'ArrowDown'); // rope
  await press(page, 'ArrowDown'); // pants
  await expect(event(page).getByRole('button', { name: 'pants', exact: true })).toBeFocused();
  await press(page, 'Space');
  await expect.poll(() => page.evaluate(() => __likelike.game.items.map(it => it.name))).toEqual(['pants']);
  await press(page, 'Escape');

  await expect(me).toBeFocused();
  await press(page, 'Space');
  await expect(event(page)).toHaveAttribute('data-id', 'inventory');
  const worn = event(page).getByRole('button', { name: /^pants/ });
  await expect(worn).toBeFocused();
  await press(page, 'Enter');
  await expect(event(page)).toHaveAttribute('data-id', 'item');
  await expect(event(page)).toContainText('pants');
  await press(page, 'Escape');
  await expect(worn).toBeFocused();
  await press(page, 'Escape');
  await expect(me).toBeFocused();
});

test('tap, hold, drag back and aiming at the player use the occupied square once', async ({ page, browserName }) => {
  await wake(page, '/?seed=382');
  const me = player(page);
  await me.tap();
  await expect(event(page)).toHaveAttribute('data-id', 'inventory');
  await press(page, 'Escape');
  // A screen reader may invoke native click without any preceding key or pointer event.
  await me.evaluate(button => button.click());
  await expect(event(page)).toHaveAttribute('data-id', 'inventory');
  await press(page, 'Escape');
  await expect(me).toBeFocused();

  const box = await me.boundingBox();
  const self = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const beside = { x: self.x + box.width, y: self.y };
  const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  // WebKit's mobile automation API exposes a native tap only. For its longer
  // gestures, send the same touch pointer phases to the map listener.
  const pointer = (type, point) => me.dispatchEvent(type, {
    pointerId: 9, isPrimary: true, pointerType: 'touch', button: 0,
    clientX: point.x, clientY: point.y,
  });
  const down = () => cdp
    ? cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [self] })
    : pointer('pointerdown', self);
  const move = point => cdp
    ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] })
    : pointer('pointermove', point);
  const up = () => cdp
    ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    : pointer('pointerup', self);
  const turn = () => page.evaluate(() => __likelike.game.turn);
  const initial = await turn();
  await down();
  await expect.poll(turn).toBe(initial + 1);
  await up();
  await expect(event(page)).toBeHidden();
  expect(await page.evaluate(() => __likelike.game.log.at(-1).text)).toBe('you');
  await down();
  await move(beside);
  await expect(page.locator('#map .aim')).toHaveCount(1);
  await move(self);
  await up();
  await expect(event(page)).toBeHidden();
  await expect(me).toHaveAttribute('data-cell', '15');
  expect(await turn()).toBe(initial + 1);
  await cdp?.detach();

  await openTile(page, 'chest', 'chest');
  await choose(page, 'dagger');
  await choose(page, 'back');
  const aim = async () => {
    await me.tap();
    await choose(page, 'dagger');
    await choose(page, 'throw');
    await expect.poll(() => page.evaluate(() => !!__likelike.game.aiming)).toBe(true);
  };
  for (const input of ['touch', 'keyboard']) {
    await aim();
    const before = await turn();
    if (input === 'touch') await me.tap();
    else {
      await tabTo(page, me);
      await press(page, 'Space');
    }
    await expect.poll(() => page.evaluate(() => !!__likelike.game.aiming)).toBe(false);
    await expect(event(page)).toBeHidden();
    expect(await turn()).toBe(before);
    expect(await page.evaluate(() => __likelike.game.items.map(it => it.name))).toEqual(['dagger']);
  }
});

test('the focused sign crosses a passage once and the sliding room contains no controls', async ({ page }) => {
  await page.clock.install();
  await wake(page, '/?seed=382');
  await openTile(page, 'hole', 'hole');
  await choose(page, 'jump down');
  await ready(page);
  const me = player(page);
  const approach = page.locator('#map [data-cell="26"]');
  await expect.poll(async () => {
    await approach.tap();
    await ready(page);
    return me.getAttribute('data-cell');
  }).toBe('26');
  await tabTo(page, me);
  // Keep the outgoing frame visible so focus and its Tab stops can be checked.
  const paused = await page.addStyleTag({ content: '.map.ghost, #map.in-e { animation-play-state: paused; }' });
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#map-wrap .ghost')).toHaveCount(1);
  await expect(page.locator('#map-wrap button')).toHaveCount(1);
  await expect(me).toBeFocused();
  await paused.evaluate(style => style.remove());
  await page.clock.resume();
  await expect.poll(() => page.evaluate(() => [__likelike.game.depth, __likelike.game.room])).toEqual([1, 5]);
  await ready(page);
  await press(page, 'Enter');
  await expect(event(page)).toHaveAttribute('data-id', 'inventory');
  await press(page, 'Escape');
  await expect(tile(page, 'you')).toBeFocused();
});
