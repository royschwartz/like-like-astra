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
