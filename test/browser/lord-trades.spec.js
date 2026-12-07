import { expect, test } from '@playwright/test';
import { choose, event, openJourneySetup } from './controls.js';

// Each visit starts at a checkpoint reached from the waking screen by public
// game inputs. The bargains and the reload below go through the phone UI.
async function arrive(page, approach) {
  const recording = await openJourneySetup(page);
  await page.evaluate(async ({ route, recording }) => {
    const { act, newGame, view } = await import('./astra/game.js');
    const { openSave } = await import('./astra/save.js');
    const { expandJourney, journeyAction, journeyTokens } = await import(recording);
    const g = newGame({ seed: 27 });
    const play = (token) => act(g, journeyAction(token, token.startsWith('[') ? view(g).event : null));
    for (const token of journeyTokens(27)) {
      play(token);
      if (g.depth === 11) break;
    }
    for (const token of expandJourney(route)) play(token);
    const save = await openSave(indexedDB, sessionStorage);
    await save.load(false);
    await save.start(g);
  }, { route: approach, recording });
  await page.goto('/');
  await expect(event(page)).toBeVisible();
}

const square = (page, x, y) => page.locator('#map [data-cell="' + (7 * y + x) + '"]');
const purse = (page) => page.evaluate(() => window.__likelike.game.love);

test('the Guide names the items inside the pack, and remembers the sale after reload', async ({ page }) => {
  await arrive(page, [
    '41 wait*12 42 [sell a thing] [sell can of fish · 2 love] 42 [sell rope · 3 love]',
    '42 [take large backpack · 10 love] inventory [large backpack] [put on] back*2',
    '42 [take rag · 2 love] inventory [backpack] [jaw trap] [light yellow sword] [put a thing in] [rag] back*2 42',
  ]);
  await choose(page, 'sell a thing');
  await choose(page, 'offer backpack with contents');
  await expect(event(page)).toContainText('the contents go with it');
  await expect(event(page)).toContainText('deep green staff');
  await expect(event(page)).toContainText('rag');
  const before = await purse(page);
  await choose(page, 'back');
  expect(await purse(page)).toBe(before);
  await choose(page, 'offer backpack with contents');
  await page.reload();
  await choose(page, 'sell backpack with contents · 3 love');
  expect(await purse(page)).toBe(before + 3);
  await expect(page.locator('#log-lines button.gained').filter({ hasText: /^rag$/ }).first()).toBeDisabled();
  await page.reload();
  await expect(page.locator('#log')).toContainText('you sell the backpack');
  expect(await purse(page)).toBe(before + 3);
  await square(page, 4, 2).tap();
  await choose(page, 'sell a thing');
  await expect(event(page)).not.toContainText('offer backpack with contents');
});

test('the Lantern sells a map which can be read again for free', async ({ page }) => {
  await arrive(page, ['41 wait*12 w n 44 53 e*6 22 31 n*2 33 [wake] 33']);
  await choose(page, 'ask for a map · 4 love');
  await expect(event(page)).toContainText('room of light');
  const after = await purse(page);
  await choose(page, 'back');
  await square(page, 3, 3).tap();
  await choose(page, 'read the map');
  await expect(event(page)).toContainText('room of light');
  expect(await purse(page)).toBe(after);
});

test('the Tree can be declined at the west passage and accepts fruit on a return visit', async ({ page }) => {
  await arrive(page, [
    's wait*12 e 22 e*2 53 e n [climb down] e 33 [ask what it wants] back 13',
    'wait*12 inventory [can of fish] [eat can of fish] w',
  ]);
  await expect(event(page)).toContainText('roots stretch across the passage');
  const before = await purse(page);
  await choose(page, 'back');
  expect(await purse(page)).toBe(before);
  await square(page, 0, 3).tap();
  await choose(page, 'eat its fruit');
  expect(await purse(page)).toBe(before);
  await square(page, 0, 3).tap();
  await expect.poll(() => page.evaluate(() => window.__likelike.game.room)).toBe(7);
});

test('selling a point changes only the chosen stat and saves the payment once', async ({ page }) => {
  await arrive(page, ['41 wait*12 42']);
  const before = await purse(page);
  const stats = () => page.evaluate(() => {
    const g = window.__likelike.game;
    return ['strength', 'speed', 'perception', 'will'].map((s) => g[s] ?? 10);
  });
  await choose(page, 'sell a point');
  await choose(page, 'will');
  await expect(event(page)).toContainText('one point of will is lost for good');
  await choose(page, 'back');
  expect(await purse(page)).toBe(before);
  await choose(page, 'will');
  await page.reload();
  await choose(page, 'sell one point of will · 8 love');
  await expect(page.locator('#log')).toContainText('will −1, for good');
  await page.reload();
  await expect(page.locator('#log')).toContainText('love +8');
  expect(await purse(page)).toBe(before + 8);
  expect(await stats()).toEqual([10, 10, 10, 9]);
  await page.locator('#btn-options').tap();
  await choose(page, 'restart');
  await expect.poll(() => page.evaluate(() => window.__likelike.game.page?.id)).toBe('waking');
  expect(await stats()).toEqual([10, 10, 10, 10]);
  expect(await purse(page)).toBe(10);
});
