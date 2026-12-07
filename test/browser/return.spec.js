import { test, expect } from '@playwright/test';
import { foragingOutwardAndHome, returnGestures } from '../fixtures/astra-return.js';
import { choose, event, wake } from './controls.js';

function provisions() {
  const g = window.__likelike.game;
  const chest = g.dungeon.levels[1].rooms[5].features.find((f) => f.kind === 'chest');
  const belt = (it) => it.key === 'belt' || it.name === 'belt + holster';
  const rigs = [
    [0, 0, 3, 4],
    [1, 5, 3, 3],
    [2, 5, 2, 4],
    [10, 2, 2, 2],
  ].map(([depth, room, x, y]) => {
    const opening = g.dungeon.levels[depth].rooms[room].features.find(
      (f) => f.kind === 'hole' && f.x === x && f.y === y,
    );
    const below = g.dungeon.levels[opening.to.depth].rooms[opening.to.room];
    const foot = below.features.find(
      (f) => f.kind === 'ceiling' && f.x === opening.to.x && f.y === opening.to.y,
    );
    return [opening.gear?.name, opening.gear?.uses ?? null, foot.gear === opening.gear];
  });
  return {
    rigs,
    cachedBelt: chest.items.find(belt)?.gainKey ?? null,
    carriedBelt: g.items.find(belt)?.gainKey ?? null,
  };
}

const settle = (page) =>
  page.waitForFunction(() => {
    const { game, renderer } = window.__likelike;
    return !game.going && !game.activity && !renderer.busy();
  });

async function gesture(page, token) {
  if (token === '*') await page.locator('#btn-act').tap();
  else if (token === '.') await page.locator('#btn-wait').tap();
  else if (/^\d\d$/.test(token)) {
    const [x, y] = [...token].map(Number);
    await page.locator('#map [data-cell="' + (y * 7 + x) + '"]').tap();
  } else if (token === 'back' && !(await event(page).getByRole('button', { name: 'back', exact: true }).isVisible()))
    await event(page).tap({ position: { x: 12, y: 30 } });
  else await choose(page, token === 'back' ? token : token.slice(1, -1));
  await settle(page);
}

test('a traveller returns from the twelfth floor to the bedroom with the belt they cached on the way down', async ({
  page,
}) => {
  test.setTimeout(240_000);
  // An ordinary (unseeded URL) run saves to IndexedDB. Set its starting
  // clock to generate the recorded seed while keeping that actual save path.
  await page.clock.setFixedTime(new Date(805 * 2147483647 + 11));
  await wake(page);
  const provisionsOf = () => page.evaluate(provisions);
  let originalBelt;
  for (const [depth, room, touches] of foragingOutwardAndHome) {
    for (const token of returnGestures(touches)) {
      await gesture(page, token);
      if (!originalBelt && token === '[belt + holster]') {
        originalBelt = (await provisionsOf()).carriedBelt;
        expect(originalBelt).toMatch(/^item-\d+$/);
      }
    }
    const place = await page.evaluate(() => {
      const { game } = window.__likelike;
      return [game.depth, game.room, game.hp > 0, game.page?.id ?? null];
    });
    expect(place).toEqual([depth, room, true, null]);
    if (depth !== 12) continue;
    const before = await provisionsOf();
    expect(before).toEqual({
      rigs: [
        ['rope', 7, true],
        ['wooden ladder', null, true],
        ['rope', 7, true],
        ['rope', 7, true],
      ],
      cachedBelt: originalBelt,
      carriedBelt: null,
    });
    await page.reload();
    await page.waitForFunction(() => window.__likelike?.game.depth === 12);
    expect(await provisionsOf()).toEqual(before);
  }
  expect(await provisionsOf()).toEqual({
    rigs: [
      ['rope', 6, true],
      ['wooden ladder', null, true],
      ['rope', 6, true],
      ['rope', 6, true],
    ],
    cachedBelt: null,
    carriedBelt: originalBelt,
  });
  await expect(page.locator('#map [data-cell="30"]')).toHaveAttribute('aria-label', 'you');
});
