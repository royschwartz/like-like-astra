import { expect, test } from '@playwright/test';
import { openJourneySetup } from './controls.js';

// Save a naturally bitten player in the same IndexedDB the phone loads, then
// use real input and reload between two forced footsteps.
test('reloading the dance preserves the next square and its cure counter', async ({ page }) => {
  const recording = await openJourneySetup(page);
  const route = await page.evaluate(async (recording) => {
    const { act, newGame, view } = await import('./astra/game.js');
    const { openSave } = await import('./astra/save.js');
    const { journeyAction, journeyTokens } = await import(recording);
    const game = newGame({ seed: 7 });
    for (const t of journeyTokens(27)) {
      act(game, journeyAction(t, t.startsWith('[') ? view(game).event : null));
      if (game.illnesses.dance) break;
    }
    if (!game.illnesses.dance) throw Error('the spider never bit');
    act(game, { type: 'wait' });
    const store = await openSave(indexedDB, sessionStorage);
    await store.load(false);
    await store.start(game);
    const record = () => [game.turn, game.x, game.y, game.illnesses.dance.age];
    const expected = [record()];
    for (let i = 0; i < 2; i++) {
      act(game, { type: 'wait' });
      expected.push(record());
    }
    return expected;
  }, recording);
  await page.goto('/');
  const state = () =>
    page.evaluate(() => {
      const g = window.__likelike?.game;
      return g && [g.turn, g.x, g.y, g.illnesses.dance?.age];
    });
  await expect.poll(state).toEqual(route[0]);
  await page.keyboard.press('.');
  await expect.poll(state).toEqual(route[1]);
  await page.reload();
  await expect.poll(state).toEqual(route[1]);
  await page.keyboard.press('.');
  await expect.poll(state).toEqual(route[2]);
  await expect(page.locator('#log')).toContainText('your feet dance a step');
});
