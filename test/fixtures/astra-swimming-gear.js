// Seed 27, from the bedroom through the D1 kitchen and lantern room to
// the D2 home, workshop and falls. The landing is a dry square at (4,3).
const journeyToFalls = [
  'next*4 [rise from your bed] [rise!] e 31 [pants] [belt + holster] [rope] back wait*3 s 34 [climb down]',
  '23 w*2 42 w 21 [satchel] back 21 [matches] back 21 [candle] back w 11*2 [bread] back',
  '23 e*9 22 e 42 [pouch] back 23 34 s*3 43 [secure the rope and let it down] back 43 [climb down]',
  '32 wait*12 22 [plastic bag] back 22 [box] back n*2 44 n*2 41 [pamphlet] back 31 n*2 44 n',
];

export const lightCandle = 'inventory [box] [drop] inventory [candle] [equip] back*2 inventory [candle] [light it]';

// Use the edition running in the tab to construct the checkpoint, including
// its own inventory defaults, action order, clock and saved-choice format.
export async function reachFalls(page, journeyModule, prepare = '') {
  await page.evaluate(async ({ module, route }) => {
    const { newGame, act, view } = await import('./astra/game.js');
    const { openSave } = await import('./astra/save.js');
    const { expandJourney, journeyAction } = await import(module);
    const g = newGame({ seed: 27 });
    for (const token of expandJourney(route)) act(g, journeyAction(token, g.page && view(g).event));
    await (await openSave(indexedDB, sessionStorage)).start(g);
  }, { module: journeyModule, route: [...journeyToFalls, prepare] });
  await page.goto('./');
  await page.waitForFunction(() => !!window.__likelike && !window.__likelike.renderer.busy());
}

export function waterGear(page) {
  return page.evaluate(() => {
    const g = window.__likelike.game;
    function seek(items, name) {
      for (const item of items) {
        if (item.name === name) return item;
        const child = seek((item.contents ?? []).map(entry => entry.item), name);
        if (child) return child;
      }
    }
    const paper = seek(g.items, 'pamphlet'), matches = seek(g.items, 'matches');
    const bread = seek(g.items, 'bread'), candle = seek(g.items, 'candle');
    return {
      area: [g.depth, g.room, g.x, g.y], turn: g.turn,
      keys: [paper.gainKey, matches.gainKey, bread.gainKey, candle.gainKey],
      paperWear: paper.wear, matchWear: matches.wear ?? 0, matches: matches.uses,
      breadAge: bread.age, keeps: bread.keeps, lit: !!candle.lit, dampUntil: candle.dampUntil ?? 0,
    };
  });
}

export async function swimTo(page, x, y) {
  await page.waitForFunction(() => !window.__likelike.renderer.busy());
  await page.locator('#map [data-cell="' + (y * 7 + x) + '"]').tap();
}
