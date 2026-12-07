import { test, expect } from '@playwright/test';
import { choose, event, wake } from './controls.js';

test.use({ viewport: { width: 360, height: 640 } });

test('standing between the two pieces of bedroom furniture leaves each independently selectable', async ({
  page,
}) => {
  await wake(page, '/?seed=382');
  for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('*');
  await choose(page, 'pull chest');
  await expect(page.locator('#log')).toContainText('you pull the chest');
  await page.locator('#btn-act').tap();
  const options = event(page).getByRole('button');
  await expect(options.filter({ hasText: 'pull chest' })).toHaveCount(1);
  await expect(options.filter({ hasText: 'pull closet' })).toHaveCount(1);
  await choose(page, 'pull closet');
  await expect(page.locator('#log')).toContainText('you pull the closet');
  await expect(page.locator('#map [data-cell="17"]')).toHaveAttribute('aria-label', 'closet');
  await expect(page.locator('#map [data-cell="18"]')).toHaveAttribute('aria-label', 'chest');
  await expect(page.locator('#map [data-cell="24"]')).toHaveAttribute('aria-label', 'you');
});

test('keyboard selection follows a long supply cache on a short screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/?seed=7');
  await page.waitForFunction(() => !!window.__likelike);
  await page.evaluate(async () => {
    const { newGame, act } = await import('./astra/game.js');
    const { newItem } = await import('./astra/resources-catalog.js');
    const { openSave } = await import('./astra/save.js');
    const g = newGame({ seed: 7, opening: false });
    const box = g.dungeon.levels[0].rooms[0].features.find(f => f.kind === 'chest');
    box.items = [...Array.from({ length: 28 }, () => newItem('crackers')), newItem('torch')];
    Object.assign(g, { x: box.x - 1, y: box.y });
    act(g, { type: 'travel', x: box.x, y: box.y });
    const store = await openSave(indexedDB, sessionStorage);
    await store.start(g);
  });
  await page.goto('/');
  await expect(page.locator('#event')).toHaveAttribute('data-id', 'chest');
  await expect(page.getByRole('button', { name: 'crackers', exact: true }).first()).toBeVisible();
  await page.waitForFunction(() => !window.__likelike.renderer.busy());
  for (let n = 0; n < 28; n++) await page.keyboard.press('ArrowDown');
  const selected = page.locator('#event .link.cursor');
  await expect(selected).toHaveText('torch');
  const bounds = await selected.evaluate(button => {
    const rect = button.getBoundingClientRect();
    const parent = button.closest('#event');
    return [rect.top >= parent.getBoundingClientRect().top, rect.bottom <= parent.getBoundingClientRect().bottom + 1, parent.scrollTop];
  });
  expect(bounds.slice(0, 2)).toEqual([true, true]);
  expect(bounds[2]).toBeGreaterThan(0);
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__likelike.game.items.map(it => it.name))).toEqual(['torch']);
  await page.keyboard.press('Escape');
  await expect(page.locator('#event')).toBeHidden();
});
