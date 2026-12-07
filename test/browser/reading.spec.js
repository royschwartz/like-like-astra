import { expect, test } from '@playwright/test';
import { choose, event, openTile, tile } from './controls.js';

// This checkpoint begins with a partly read book. All further play, including
// interruptions, reloading and aiming, goes through the phone controls.
test('resume a book, interrupt a cast and aim a dim act at a square', async ({ page, browserName }) => {
  await page.goto('/?seed=12');
  await page.waitForFunction(() => !!window.__likelike);
  await page.evaluate(async () => {
    const { newGame } = await import('./astra/game.js');
    const { book } = await import('./astra/resources-magic.js');
    const { takeItem } = await import('./astra/resources.js');
    const { openSave } = await import('./astra/save.js');
    const g = newGame({ seed: 12, opening: false });
    const text = book('divination', 3);
    text.progress = { 'plan of the ground read': 60 };
    takeItem(g, text);
    g.magic.known = ['truth of the shadow'];
    g.magic.learned['truth of the shadow'] = 'dim';
    g.page = { id: 'item', item: text };
    g.stack = [{ id: 'inventory' }];
    const store = await openSave(indexedDB, sessionStorage);
    await store.start(g);
  });
  await page.goto('/');
  await expect(event(page)).toHaveAttribute('data-id', 'item');
  const progress = () =>
    page.evaluate(
      () => window.__likelike.game.items.find((i) => i.kind === 'book').progress['plan of the ground read'],
    );
  const love = () => page.evaluate(() => window.__likelike.game.love);
  const amount = await love();
  await choose(page, 'read act 2 · 40');
  const stop = page.getByRole('button', { name: 'stop reading', exact: true });
  await expect(stop).toBeVisible();
  await expect.poll(progress).toBeGreaterThanOrEqual(64);
  await page.reload();
  await expect(tile(page, 'you')).toBeVisible();
  const afterReload = await progress();
  expect(afterReload).toBeGreaterThanOrEqual(64);
  expect(afterReload).toBeLessThan(100);
  await openTile(page, 'you', 'inventory');
  await choose(page, 'book');
  await choose(page, 'read act 2 · ' + (100 - afterReload));
  await expect
    .poll(() => page.evaluate(() => window.__likelike.game.magic.known))
    .toContain('plan of the ground');
  const star = page.locator('#btn-act');
  await star.tap();
  await choose(page, 'the plan of the ground · 2 love');
  await page.getByRole('button', { name: 'break off', exact: true }).tap();
  expect(await love()).toBe(amount);
  await expect(page.locator('#log')).toContainText('the act breaks off');
  await star.tap();
  await choose(page, 'the plan of the ground · 2 love');
  await expect.poll(love, { timeout: 10_000 }).toBe(amount - 2);
  await star.tap();
  await choose(page, 'plan · the plan of the ground');
  await expect(event(page).getByRole('button', { name: /chamber/ })).toBeVisible();
  await choose(page, 'back');
  const spell = event(page).getByRole('button', { name: 'the truth of the shadow · 3 love', exact: true });
  await spell.scrollIntoViewIfNeeded();
  const rect = await spell.boundingBox();
  if (browserName === 'chromium') {
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }],
    });
    await expect(event(page)).toHaveAttribute('data-id', 'astra-spell');
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
  } else {
    // Playwright's WebKit touch API exposes tap only. Exercise the same
    // pointer lifecycle here; ordinary menu and map taps use its touch API.
    await spell.dispatchEvent('pointerdown', {
      pointerId: 9,
      pointerType: 'touch',
      isPrimary: true,
      button: 0,
    });
    await expect(event(page)).toHaveAttribute('data-id', 'astra-spell');
    await page.locator('#screen').dispatchEvent('pointerup', { pointerId: 9, pointerType: 'touch' });
  }
  await expect(event(page)).toContainText('dim');
  await expect(event(page).getByRole('button', { name: 'take care' })).toBeVisible();
  expect(await love()).toBe(amount - 2);
  await choose(page, 'back');
  await choose(page, 'the truth of the shadow · 3 love');
  await expect(page.locator('#log')).toContainText('tap a square');
  await tile(page, 'floor').tap();
  await expect(page.locator('#log')).toContainText('nothing answers the act', { timeout: 7000 });
  expect(await love()).toBe(amount - 2);
  await star.tap();
  await choose(page, 'acts by heart');
  await choose(page, 'the truth of the shadow');
  await expect(event(page)).toContainText('floor · no answer');
  await choose(page, 'let go');
  await expect(event(page)).toHaveAttribute('data-id', 'astra-byHeart');
  await expect(event(page).getByRole('button', { name: 'the truth of the shadow' })).toHaveCount(0);
});
