import { expect, test } from '@playwright/test';
import { choose, event, wake } from './controls.js';

const settled = page => page.waitForFunction(() => !window.__likelike.game.going && !window.__likelike.renderer.busy());

async function selectWithKeys(page, label) {
  const choices = event(page).getByRole('button');
  const selected = event(page).locator('.cursor');
  await expect(event(page).getByRole('button', { name: label, exact: true })).toBeVisible();
  const count = await choices.count();
  for (let i = 0; i < count && await selected.textContent() !== label; i++)
    await page.keyboard.press('ArrowDown');
  await expect(selected).toHaveText(label);
  await page.keyboard.press('Enter');
  await settled(page);
}

for (const input of ['touch', 'keyboard']) {
  test(input + ' wakes the intended one of two sleeping toads', async ({ page }) => {
    await wake(page, '/?seed=382');
    const mapTap = async (x, y) => {
      await page.locator('#map [data-cell="' + (y * 7 + x) + '"]').tap();
      await settled(page);
    };
    if (input === 'touch') {
      await mapTap(3, 4);
      await choose(page, 'jump down');
      await settled(page);
      await mapTap(3, 6);
      await mapTap(2, 2);
      await page.locator('#btn-act').tap();
      await choose(page, 'wake · southeast');
    } else {
      const move = async name => {
        await page.keyboard.press('Arrow' + name);
        await settled(page);
      };
      await move('Right');
      await move('Down');
      await page.keyboard.press('*');
      await selectWithKeys(page, 'jump down');
      for (const dir of ['Down', 'Down', 'Left', 'Down']) await move(dir);
      await page.keyboard.press('*');
      await selectWithKeys(page, 'wake · south');
    }
    await settled(page);
    const sleeping = await page.evaluate(() =>
      window.__likelike.game.dungeon.levels[1].animals
        .filter(e => e.species === 2 && e.room === 7 && e.state === 'sleeping')
        .map(e => e.id));
    expect(sleeping).toEqual(input === 'touch' ? [1] : [2]);
    await page.locator('#btn-act').tap();
    await expect(event(page).getByRole('button', { name: 'wake', exact: true })).toBeVisible();
  });
}
