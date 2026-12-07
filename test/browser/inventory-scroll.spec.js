import { test, expect } from '@playwright/test';
import { choose, openTile, wake } from './controls.js';

const ready = page => page.waitForFunction(() => !window.__likelike.renderer.busy());

async function supplies(page, url = '/?seed=14') {
  await wake(page, url);
  await page.evaluate(async () => {
    const g = window.__likelike.game;
    const { newItem } = await import('/astra/resources-catalog.js');
    const pack = newItem('large backpack', { slot: 'worn' });
    g.items = [
      pack, newItem('rope', { slot: 'hand' }),
      ...Array.from({ length: 71 }, () => newItem('pills', { slot: 'pack' })),
      newItem('golden key', { slot: 'pack' }),
    ];
    const chest = g.dungeon.levels[0].rooms[0].features.find(f => f.kind === 'chest');
    chest.items = Array.from({ length: 7 }, () => newItem('dagger'));
    Object.assign(g, { x: chest.x - 1, y: chest.y });
  });
}

function position(page, label) {
  return page.evaluate(label => {
    const frame = document.querySelector('#event');
    const option = window.__likelike.view(window.__likelike.game).event.options.findIndex(o => o.label === label);
    const link = frame.querySelector('button[data-choose="' + option + '"]');
    const r = link.getBoundingClientRect();
    const x = r.x + r.width / 2;
    const y = r.y + r.height / 2;
    return { top: frame.scrollTop, visible: link.contains(document.elementFromPoint(x, y)), x, y };
  }, label);
}

async function selectWithKeyboard(page, label) {
  const index = await page.evaluate(label => window.__likelike.view(window.__likelike.game).event.options.findIndex(o => o.label === label), label);
  await ready(page);
  for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown');
  expect((await position(page, label)).visible).toBe(true);
}

test('inventory and worn pack return to their selected row after keyboard and touch inspection', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await supplies(page);
  await openTile(page, 'you', 'inventory');
  await selectWithKeyboard(page, 'golden key');
  const before = await position(page, 'golden key');
  expect(before.top).toBeGreaterThan(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('#event')).toHaveAttribute('data-id', 'item');
  await ready(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#event')).toHaveAttribute('data-id', 'inventory');
  await ready(page);
  const returned = await position(page, 'golden key');
  expect(returned.visible).toBe(true);
  expect(Math.abs(returned.top - before.top)).toBeLessThan(2);

  // A different page instance starts at the top. Its final item can be inspected by touch.
  await page.keyboard.press('Escape');
  await openTile(page, 'you', 'inventory');
  expect((await position(page, 'large backpack')).top).toBe(0);
  await choose(page, 'large backpack');
  await selectWithKeyboard(page, 'golden key');
  const key = await position(page, 'golden key');
  await page.touchscreen.tap(key.x, key.y);
  await expect(page.locator('#event-lines')).toContainText('golden key');
  await page.setViewportSize({ width: 412, height: 783 });
  await ready(page);
  await choose(page, 'back');
  await expect(page.locator('#event-lines')).toContainText('large backpack');
  await ready(page);
  expect((await position(page, 'golden key')).visible).toBe(true);
});

test('the bottom of a full put-back list returns to the chest and its arrow closes it', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 420 });
  await supplies(page);
  await openTile(page, 'chest', 'chest');
  await selectWithKeyboard(page, 'put items back');
  const before = await position(page, 'put items back');
  await page.touchscreen.tap(before.x, before.y);
  await expect(page.locator('#event')).toHaveAttribute('data-id', 'putBack');
  await selectWithKeyboard(page, 'back');
  const arrow = await position(page, 'back');
  expect(arrow.top).toBeGreaterThan(0);
  await page.touchscreen.tap(arrow.x, arrow.y);
  await expect(page.locator('#event')).toHaveAttribute('data-id', 'chest');
  await ready(page);
  const restored = await position(page, 'put items back');
  expect(restored.visible).toBe(true);
  expect(Math.abs(restored.top - before.top)).toBeLessThan(2);
  await ready(page);
  await page.keyboard.press('ArrowDown');
  const back = await position(page, 'back');
  expect(back.visible).toBe(true);
  await page.touchscreen.tap(back.x, back.y);
  await expect(page.locator('#event')).toBeHidden();
});

for (const from of ['inventory', 'item']) {
  test('a fresh tab reveals the last inventory selection saved on its ' + from + ' page', async ({ page, context }) => {
    const size = { width: 360, height: 640 };
    await page.setViewportSize(size);
    await supplies(page, '/');
    await openTile(page, 'you', 'inventory');
    await selectWithKeyboard(page, 'golden key');
    if (from === 'item') {
      const key = await position(page, 'golden key');
      await page.touchscreen.tap(key.x, key.y);
      await expect(page.locator('#event')).toHaveAttribute('data-id', 'item');
    }
    await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
    await page.close();
    const reopened = await context.newPage();
    await reopened.setViewportSize(size);
    await reopened.goto('/');
    await expect(reopened.locator('#event')).toHaveAttribute('data-id', from);
    await ready(reopened);
    if (from === 'item') {
      await choose(reopened, 'back');
      await expect(reopened.locator('#event')).toHaveAttribute('data-id', 'inventory');
      await ready(reopened);
    }
    await expect(reopened.locator('#event .link.cursor')).toContainText('golden key');
    const key = await position(reopened, 'golden key');
    expect(key.visible).toBe(true);
    await reopened.touchscreen.tap(key.x, key.y);
    await expect(reopened.locator('#event-lines')).toContainText('golden key');
  });
}
