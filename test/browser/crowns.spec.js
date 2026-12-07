import { expect, test } from '@playwright/test';
import { newGame, act, view } from '../../astra/game.js';
import { journeyAction, journeyTokens } from '../fixtures/astra-journeys.js';
import { choose, event, wake } from './controls.js';

const directions = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };

async function tapCenter(page, selector) {
  const box = await page.locator(selector).boundingBox();
  expect(box, 'touch target ' + selector).not.toBeNull();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

async function tapSquare(page, x, y) {
  await tapCenter(page, '#map [data-cell="' + (y * 7 + x) + '"]');
}

function position(g) {
  return [g.depth, g.room, g.x, g.y, g.hp, g.turn, g.page?.id ?? null];
}

// Replay each recorded turn with physical touches. The independent simulation
// tells the test which single square the recorded walk reached on that turn.
// The browser itself receives only touches on the board, rows and visible pages.
test('take the three crowns and use the throne-room computer by touch', async ({ page }, info) => {
  test.setTimeout(300_000);
  const seed = info.project.name === 'webkit' ? 27 : 137;
  const model = newGame({ seed });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await wake(page, '/?seed=' + seed);
  const floors = new Set([0]);
  for (const token of journeyTokens(seed)) {
    const [depth, room, x, y, , , previous] = position(model);
    const aiming = !!model.aiming;
    const action = journeyAction(token, token.startsWith('[') ? view(model).event : null);
    act(model, action);
    if (previous === 'waking') continue;
    await page.waitForFunction(() => !window.__likelike.renderer.busy());
    if (token === 'wait') await tapCenter(page, '#btn-wait');
    else if (token === 'inventory') await tapSquare(page, x, y);
    else if (token === 'abilities') await tapCenter(page, '#btn-act');
    else if (token === 'back') {
      const back = event(page).getByRole('button', { name: 'back', exact: true });
      if (await back.isVisible()) await back.tap();
      else if (previous) await event(page).tap({ position: { x: 16, y: 36 } });
    } else if (token.startsWith('[')) await choose(page, token.slice(1, -1));
    else {
      const offset = directions[token];
      let target = offset ? [x + offset[0], y + offset[1]] : [action.x, action.y];
      if (!aiming && !offset && depth === model.depth && room === model.room && (model.x !== x || model.y !== y))
        target = [model.x, model.y];
      await tapSquare(page, ...target);
      if (!model.page && await event(page).isVisible()) await choose(page, 'step here');
    }
    const actual = await page.evaluate(() => {
      const g = window.__likelike.game;
      return [g.depth, g.room, g.x, g.y, g.hp, g.turn, g.page?.id ?? null];
    });
    expect(actual, 'input ' + token + ' on turn ' + model.turn).toEqual(position(model));
    floors.add(actual[0]);
  }
  expect([...floors]).toEqual(Array.from({ length: 13 }, (_, i) => i));
  await expect(event(page)).toContainText('three crowns');
  await expect(event(page).locator('.crown-sign[data-filled]')).toHaveCount(3);
  await expect(event(page).getByRole('button', { name: 'restart' })).toBeVisible();
  expect(errors).toEqual([]);
});
