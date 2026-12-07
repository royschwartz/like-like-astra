import { test, expect } from '@playwright/test';
import { choose, event, openTile, tile } from './controls.js';

test('a fourth heavy flesh dose hides the injury reading until the violet antidote', async ({ page }) => {
  await page.goto('/?seed=19');
  await page.waitForFunction(() => !!window.__likelike);
  await page.evaluate(async () => {
    const { newGame } = await import('./astra/game.js');
    const { wound } = await import('./astra/resources-body.js');
    const { newItem } = await import('./astra/resources-catalog.js');
    const { takeItem } = await import('./astra/resources-carry.js');
    const { applyDose } = await import('./astra/resources-matter.js');
    const { openSave } = await import('./astra/save.js');
    const g = newGame({ seed: 19, opening: false });
    g.hp = 1;
    wound(g, 'sprained ankle', 2);
    const dose = { color: 'flesh', weight: 5 };
    for (let n = 0; n < 3; n++) applyDose(g, dose);
    for (const item of [
      newItem('pants'),
      newItem('flask', { doses: [dose] }),
      newItem('vial', { doses: [{ color: 'violet', weight: 1 }] }),
    ])
      if (!takeItem(g, item)) throw Error('missing ' + item.name);
    const store = await openSave(indexedDB, sessionStorage);
    await store.start(g);
  });
  await page.goto('/');
  const stats = page.locator('#stats');
  const hp = stats.locator('.hp');
  await expect(hp).toHaveClass(/low/);
  await openTile(page, 'you', 'inventory');
  await choose(page, 'flask');
  await choose(page, 'drink flesh');
  await expect(tile(page, 'you')).toBeVisible();
  await expect(hp.locator('.v')).toHaveText('??');
  await expect(hp).not.toHaveClass(/hurt|low/);
  await expect(stats).toHaveAccessibleName(/hp \?\?/);
  await stats.tap();
  await expect(event(page)).toContainText('hp ??');
  await page.reload();
  await expect(event(page)).toContainText('hp ??');
  await choose(page, 'back');
  await openTile(page, 'you', 'inventory');
  await choose(page, 'vial');
  await choose(page, 'drink violet');
  await expect(tile(page, 'you')).toBeVisible();
  await expect(hp.locator('.v')).toHaveText('1/10');
  await expect(hp).toHaveClass(/low/);
  await expect(stats).toHaveAccessibleName(/hp 1\/10/);
});
