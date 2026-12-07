import { test, expect } from '@playwright/test';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { choose, event, level, openJourneySetup, openTile, tile, wake } from './controls.js';
import { lightCandle, reachFalls, swimTo, waterGear } from '../fixtures/astra-swimming-gear.js';
import * as campaign from '../../astra/game.js';
import { workshopBatteryRoute } from '../fixtures/astra-machine-batteries.js';
import { reachBlackWater } from '../fixtures/astra-water-pots.js';

const git = promisify(execFile);
const root = fileURLToPath(new URL('../../', import.meta.url));
const firstRelease = 'd87cb2583bc9f6283bf599ef40e042b69120f1e3';
const v8 = 'f44e6ee5be46e1b583eea7c8f1e498fe758727a9';
const v10 = '942d8c8e7e66fff0e3c0ae431bbb6d4387c46823';
const v11 = '2626d157290530597fa1bfb2e2e1a1ff6eba0bca';
const v12 = '5ecf5c6786fb29d351ec9e79ada0e33dea3354bf';
const v13 = '378adb000a54d58db64f2a6edcf3afe0f65117c5';
const v14 = 'efbf77b8cfa2d7a4d6c13ae71c0cc3810e3993be';
const v15 = '32eb21a1c0b05f90a8c2b7baaf7391f2cd20abe6';
const v16 = 'a3ca857055ae8cf2551b9a2d266cd4cbae28517f';
const v17 = 'fca35c52a8f66d6a6ef437db9d68957b669396b0';
const v18 = '2d4acf7cd99e6021109ffae39ce1d11f898c2132';
const v19 = '40cf106203946d6d4c49cee8b7256c83dd22bd11';
const v20 = 'f36c7153e1c24c9e4daf2e2b1da39db6d3e8c6c1';
const v21 = 'b3bec19a5a4b55e7d0268787294c3ce41e364cb5';
const v44 = '739f2f4790e28cf2b580b453c37922dfc3a77d7a';
const v45 = '71760410390fad9901e0181dc587b45714f1ae3d';
const v46 = 'e0e18a809c61005f0374513623f5a335ddc9db67';
const v49 = '9454ae7107de511f495380b9e519bbae350d93c6';
const v50 = '50892c92f14b02efa6f60a7ebdb0159fd55b41be';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' };

async function oldFile(file, revision) {
  const directory = {
    [firstRelease]: process.env.ASTRA_FIRST_RELEASE_DIR,
    [v8]: process.env.ASTRA_V8_DIR,
    [v10]: process.env.ASTRA_V10_DIR,
    [v11]: process.env.ASTRA_V11_DIR,
    [v12]: process.env.ASTRA_V12_DIR,
    [v13]: process.env.ASTRA_V13_DIR,
    [v14]: process.env.ASTRA_V14_DIR,
    [v15]: process.env.ASTRA_V15_DIR,
    [v16]: process.env.ASTRA_V16_DIR,
    [v17]: process.env.ASTRA_V17_DIR,
    [v18]: process.env.ASTRA_V18_DIR,
    [v19]: process.env.ASTRA_V19_DIR,
    [v20]: process.env.ASTRA_V20_DIR,
    [v21]: process.env.ASTRA_V21_DIR,
    [v44]: process.env.ASTRA_V44_DIR,
    [v45]: process.env.ASTRA_V45_DIR,
    [v46]: process.env.ASTRA_V46_DIR,
    [v49]: process.env.ASTRA_V49_DIR,
    [v50]: process.env.ASTRA_V50_DIR,
  }[revision];
  if (directory) return readFile(resolve(directory, file));
  const result = await git('git', ['show', revision + ':' + file], { cwd: root, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
  return result.stdout;
}

async function oldSwimmingLoad(page, revision, name) {
  await oldClient(page, revision);
  const journey = await openJourneySetup(page);
  const start = 'next*4 [rise from your bed] [rise!] e 31 [pants] [belt + holster] [rope] back wait*3 s 34 [climb down] 43 e*2 24 35 s*2 43';
  const trip = name === 'rope'
    ? '[climb down] 32 n*2 44 n 32 n*2 44 n'
    : '[secure the rope and let it down] [climb down] 32 22 [candle] back 22 [plastic bag] back inventory [plastic bag] [put a thing in] [candle] back*2 n*2 44 n 32 n*2 wait*9 44 n';
  await page.evaluate(async ({ journey, start, trip }) => {
    const { act, newGame, view } = await import('./astra/game.js');
    const { openSave } = await import('./astra/save.js');
    const { expandJourney, journeyAction } = await import(journey);
    const g = newGame({ seed: 27 });
    for (const token of expandJourney([start, trip])) act(g, journeyAction(token, g.page && view(g).event));
    await (await openSave(indexedDB, sessionStorage)).start(g);
  }, { journey, start, trip });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__likelike);
  await swimTo(page, 4, 2);
}

function swimmingLoad(page, name) {
  return page.evaluate(name => {
    const g = window.__likelike.game, room = g.dungeon.levels[g.depth].rooms[g.room];
    const hand = g.items.find(it => it.slot === 'hand');
    const loose = room.features.find(f => f.item?.name === name);
    const shaft = (depth, room) => g.dungeon.levels[depth].rooms[room].features.find(f => f.gear?.kind === 'rope');
    const upper = shaft(1, 8), lower = shaft(2, 8);
    return { turn: g.turn, area: [g.depth, g.room, g.x, g.y], hand: hand ?? null,
      loose: loose ? { x: loose.x, y: loose.y, item: loose.item } : null,
      rig: upper && lower ? [upper.gear.gainKey, lower.gear.gainKey, upper.gear === lower.gear] : null };
  }, name);
}

for (const [edition, revision, format, name] of [
  ['V40', v19, 10, 'rope'], ['V41', v20, 11, 'rope'], ['V41', v20, 11, 'plastic bag'],
]) {
  test(edition + ' keeps the ' + name + ' in hand for its pending stroke, then new strokes release it', async ({ page, context }) => {
    await oldSwimmingLoad(page, revision, name);
    const bank = await swimmingLoad(page, name);
    const bag = name === 'plastic bag';
    expect(bank).toMatchObject({ area: [2, 2, 4, 2], loose: null,
      hand: { name, gainKey: bag ? 'item-11' : 'item-4', slot: 'hand' } });
    if (bag) {
      expect(bank.hand.contents[0].item).toMatchObject({ name: 'candle', gainKey: 'item-10' });
      expect(bank.rig).toEqual(['item-4', 'item-4', true]);
    } else expect(bank.hand.uses).toBe(6);
    await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
    const holder = await context.newPage();
    await holdDatabase(holder);
    await swimTo(page, 3, 2);
    const accepted = await swimmingLoad(page, name);
    expect(accepted).toMatchObject({ area: [2, 2, 3, 2], loose: null,
      hand: { gainKey: bank.hand.gainKey, slot: 'hand', wear: bank.hand.wear }, rig: bank.rig });
    const pending = await pendingJournal(page);
    expect(pending.choiceFormat).toBe(format);
    expect(pending.actions).toContainEqual(expect.objectContaining({ type: 'travel', x: 3, y: 2 }));
    await page.close();
    expect(await holder.evaluate(() => window.lastCommittedTurn)).toBe(bank.turn);
    await holder.evaluate(() => window.releaseGameStore());

    const current = await context.newPage();
    await current.goto('/');
    await current.waitForFunction(() => !!window.__likelike);
    expect(await swimmingLoad(current, name)).toEqual(accepted);
    await swimTo(current, 4, 2);
    await swimTo(current, 3, 2);
    const released = await swimmingLoad(current, name);
    expect(released).toMatchObject({ area: [2, 2, 3, 2], hand: null, rig: bank.rig,
      loose: { x: 3, y: 2, item: { gainKey: bank.hand.gainKey, wear: bank.hand.wear } } });
    if (!bag) await swimTo(current, 4, 2); // Reaching from the bank works for a floating rope.
    await current.locator('#btn-act').tap();
    await choose(current, bag ? 'dive for plastic bag' : 'take rope');
    const recovered = await swimmingLoad(current, name);
    expect(recovered).toMatchObject({ hand: { gainKey: bank.hand.gainKey, wear: bank.hand.wear, slot: 'hand' },
      loose: null, rig: bank.rig });
    if (bag) expect(recovered.hand.contents[0].item).toEqual(accepted.hand.contents[0].item);
    else expect(recovered.hand.uses).toBe(6);
  });
}

for (const readOnShore of [false, true]) {
  const decision = readOnShore ? 'reading the pamphlet after swimming' : 'swimming with the exposed pamphlet';
  test('closing V40 after ' + decision + ' keeps its accepted choices', async ({ page, context }) => {
    await oldClient(page, v19);
    await reachFalls(page, await openJourneySetup(page), lightCandle);
    await swimTo(page, 4, 2);
    const before = await waterGear(page);
    expect(before).toMatchObject({ area: [2, 2, 4, 2], lit: true, matches: 9 });
    await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
    const holder = await context.newPage();
    await holdDatabase(holder);
    await swimTo(page, 3, 2);
    const submerged = await waterGear(page);
    expect(submerged).toEqual({
      ...before, area: [2, 2, 3, 2], turn: before.turn + 2, breadAge: before.breadAge + 2,
      lit: false, dampUntil: before.turn + 62,
    });

    if (readOnShore) {
      await swimTo(page, 4, 3);
      await openTile(page, 'you', 'inventory');
      await choose(page, 'pamphlet');
      await choose(page, 'equip');
      await choose(page, 'read act 1 · 100');
      await page.waitForFunction(() => window.__likelike.game.magic.learned['inner fire']);
    }
    const accepted = await waterGear(page);
    const journal = await pendingJournal(page);
    expect(journal.choiceFormat).toBe(10);
    expect(journal.actions[0]).toMatchObject({ type: 'travel', x: 3, y: 2 });
    await page.close();
    expect(await holder.evaluate(() => window.lastCommittedTurn)).toBe(before.turn);
    await holder.evaluate(() => window.releaseGameStore());

    const current = await context.newPage();
    await current.goto('./');
    await current.waitForFunction(() => !!window.__likelike);
    expect(await waterGear(current)).toEqual(accepted);
    if (readOnShore) {
      expect(await current.evaluate(() => window.__likelike.game.magic.learned['inner fire'])).toBe('dim');
      await swimTo(current, 3, 2);
    } else {
      await current.locator('#btn-wait').tap();
    }
    const soaked = await waterGear(current);
    expect(soaked).toMatchObject({ keys: before.keys, paperWear: 3, matchWear: 3, matches: 9 });
    expect(soaked.breadAge).toBe(accepted.breadAge + (soaked.turn - accepted.turn) + soaked.keeps);
    if (readOnShore)
      expect(await current.evaluate(() => window.__likelike.game.magic.learned['inner fire'])).toBe('dim');
  });
}

async function oldPotKit(page, routeName, revision = v16) {
  await oldClient(page, revision);
  // V38 recorded these journeys with the original small pots. Execute each
  // against the historical client's rules even when today's slots differ.
  await page.route('**/test/fixtures/astra-*.js', async route => {
    const file = new URL(route.request().url()).pathname.slice(1);
    await route.fulfill({ body: await oldFile(file, v17), contentType: 'text/javascript' });
  });
  await page.goto('/?seed=27');
  await page.waitForFunction(() => !!window.__likelike);
  await page.evaluate(async name => {
    const game = await import('./astra/game.js');
    const recordings = await import('./test/fixtures/astra-water-pots.js');
    const { openSave } = await import('./astra/save.js');
    const { g } = recordings[name](game);
    await (await openSave(indexedDB, sessionStorage)).start(g);
  }, routeName);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__likelike);
}

function potState(page) {
  return page.evaluate(() => {
    const g = window.__likelike.game;
    return {
      turn: g.turn, at: [g.depth, g.room, g.x, g.y], hp: g.hp,
      pots: g.items.filter(it => it.name === 'pot').map(it => ({
        key: it.gainKey, slot: it.slot, water: !!it.water, foul: !!it.foul, doses: it.doses.map(d => d.color),
      })),
    };
  });
}

for (const surface of ['HUD', 'second row', 'saved second cursor']) {
  test('V16 keeps the original water pot selected by the ' + surface, async ({ page, context }) => {
    await oldPotKit(page, 'reachBlackWater');
    if (surface !== 'HUD') {
      // Step onto dry rock and back. Shout and rest stay on the HUD; the old
      // star now lists both pots as "fill pot", in inventory order.
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('ArrowDown');
      await page.locator('#btn-act').tap();
    }
    const old = page.getByRole('button', { name: 'fill pot', exact: true });
    await expect(old).toHaveCount(surface === 'HUD' ? 1 : 2);
    const before = await potState(page);
    expect(before.at).toEqual([8, 1, 4, 2]);
    expect(before.pots.map(p => [p.slot, p.water])).toEqual([['pocket', false], ['pack', false]]);
    const selected = surface === 'HUD' ? 0 : 1;
    const expected = { ...before, turn: before.turn + 1,
      pots: before.pots.map((p, i) => i === selected ? { ...p, water: true, foul: true } : p) };
    if (surface === 'saved second cursor') {
      const labels = await page.evaluate(() => window.__likelike.view(window.__likelike.game).event.options.map(o => o.label));
      for (let i = 0; i < labels.lastIndexOf('fill pot'); i++) await page.keyboard.press('ArrowDown');
      await expect(old.nth(1)).toHaveClass(/cursor/);
      await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
      await page.close();
    } else {
      await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
      const holder = await context.newPage();
      await holdDatabase(holder);
      await old.nth(selected).tap();
      expect(await potState(page)).toEqual(expected);
      const journal = await pendingJournal(page);
      expect(journal.choiceFormat).toBe(7);
      const input = journal.actions.at(-1);
      if (surface === 'HUD') expect(input.id).toBe('fill pot');
      else expect(input.choice).toMatchObject({ label: 'fill pot', count: 2, ordinal: 1 });
      await page.close();
      expect(await holder.evaluate(() => window.lastCommittedTurn)).toBe(before.turn);
      await holder.evaluate(() => window.releaseGameStore());
    }
    const current = await context.newPage();
    await current.goto('/');
    await current.waitForFunction(() => !!window.__likelike);
    if (surface === 'saved second cursor') {
      const row = event(current).locator('button.cursor');
      await expect(row).toHaveAccessibleName('fill pot · in pack');
      await row.tap();
    }
    expect(await potState(current)).toEqual(expected);
  });
}

for (const fire of [false, true]) {
  test('a V16 pending ' + (fire ? 'boil' : 'water and essence choice') + ' keeps the exact old liquid and pot', async ({ page, context }) => {
    await oldPotKit(page, fire ? 'reachCookingFire' : 'reachPoolOnWater');
    if (!fire) await page.locator('#btn-act').tap();
    const label = fire ? 'boil desert herb' : 'fill pot';
    const old = event(page).getByRole('button', { name: label, exact: true });
    await expect(old).toHaveCount(1);
    const before = await potState(page);
    await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
    const holder = await context.newPage();
    await holdDatabase(holder);
    await old.tap();
    const accepted = await potState(page);
    expect(accepted.turn).toBe(before.turn + (fire ? 20 : 1));
    expect(accepted.pots[0]).toMatchObject({ key: before.pots[0].key, slot: 'pocket', doses: ['light yellow'] });
    if (fire) expect(accepted.pots[1]).toEqual(before.pots[1]);
    else expect(accepted.pots[0].water).toBe(false);
    const journal = await pendingJournal(page);
    expect(journal.choiceFormat).toBe(7);
    expect(journal.actions.at(-1).choice.label).toBe(label);
    await page.close();
    expect(await holder.evaluate(() => window.lastCommittedTurn)).toBe(before.turn);
    await holder.evaluate(() => window.releaseGameStore());
    const resumed = await context.newPage();
    await resumed.goto('/');
    await resumed.waitForFunction(() => !!window.__likelike);
    expect(await potState(resumed)).toEqual(accepted);
  });
}

test('a V16 herb cursor stays on the pocket pot, while the packed pot is independently usable', async ({ page, context }) => {
  await oldPotKit(page, 'reachCookingFire');
  await expect(event(page).locator('button.cursor')).toHaveAccessibleName('chew desert herb');
  await page.waitForFunction(() => !window.__likelike.renderer.busy());
  await page.keyboard.press('ArrowDown');
  await expect(event(page).locator('button.cursor')).toHaveAccessibleName('burn desert herb');
  await page.keyboard.press('ArrowDown');
  await expect(event(page).locator('button.cursor')).toHaveAccessibleName('boil desert herb');
  await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
  await page.close();
  const current = await context.newPage();
  await current.goto('/');
  await expect(event(current).locator('button.cursor')).toHaveAccessibleName('boil desert herb · in pocket');
  await event(current).getByRole('button', { name: 'boil desert herb · in pack', exact: true }).tap();
  const result = await potState(current);
  expect(result.turn).toBe(319);
  expect(result.pots.map(p => [p.slot, p.doses])).toEqual([['pocket', []], ['pack', ['light yellow']]]);
});

test('a closed V39 tab replays one hundred loaded bag turns with its original condition', async ({ page, context }) => {
  await oldClient(page, v18);
  await page.goto('/?seed=27');
  await page.waitForFunction(() => !!window.__likelike);
  await page.evaluate(async () => {
    const { act, newGame, view } = await import('./astra/game.js');
    const { openSave } = await import('./astra/save.js');
    const { expandJourney, journeyAction } = await import('./test/fixtures/astra-journeys.js');
    const g = newGame({ seed: 27 });
    const route = [
      'next*4 [rise from your bed] [rise!] e 31 [pants] [belt + holster] [rope] back wait*3 s 34 [climb down]',
      '43 e*2 24 35 s*2 43 [secure the rope and let it down] [climb down] 32 22 [sewing kit] back',
      '22 [candle] back 22 [plastic bag] back inventory [plastic bag] [put a thing in] [candle] back*2',
    ];
    for (const t of expandJourney(route)) act(g, journeyAction(t, t.startsWith('[') ? view(g).event : null));
    await (await openSave(indexedDB, sessionStorage)).start(g);
  });
  await page.goto('/');
  async function bagState(tab) {
    return tab.evaluate(() => {
      const g = window.__likelike.game;
      const bag = g.items.find(it => it.name === 'plastic bag');
      return { turn: g.turn, key: bag.gainKey, slot: bag.slot, wear: bag.wear, loaded: bag.loadedTurns ?? 0,
        contents: bag.contents.map(entry => entry.item.gainKey) };
    });
  }
  await page.waitForFunction(() => !!window.__likelike);
  const before = { turn: 22, key: 'item-12', slot: 'hand', wear: 0, loaded: 0, contents: ['item-11'] };
  expect(await bagState(page)).toEqual(before);
  const blocker = await context.newPage();
  await holdDatabase(blocker);
  for (let i = 0; i < 100; i++) await page.locator('#btn-wait').tap();
  const accepted = { ...before, turn: 122 };
  expect(await bagState(page)).toEqual(accepted);
  const journal = await pendingJournal(page);
  expect(journal.choiceFormat).toBe(9);
  expect(journal.actions.filter(a => a.type === 'wait')).toHaveLength(100);
  await page.close();
  expect(await blocker.evaluate(() => window.lastCommittedTurn)).toBe(22);
  await blocker.evaluate(() => window.releaseGameStore());
  const current = await context.newPage();
  await current.goto('/');
  await current.waitForFunction(() => !!window.__likelike);
  expect(await bagState(current)).toEqual(accepted);
  for (let i = 0; i < 99; i++) await current.locator('#btn-wait').tap();
  expect(await bagState(current)).toEqual({ ...accepted, turn: 221, loaded: 99 });
  await current.locator('#btn-wait').tap();
  expect(await bagState(current)).toEqual({ ...accepted, turn: 222, wear: 1 });
});

test('a V38 pocket transfer survives closing, then the same pot moves by the current carrying rules', async ({ page, context }) => {
  await oldPotKit(page, 'reachBlackWater', v17);
  await openTile(page, 'you', 'inventory');
  await event(page).getByRole('button', { name: 'pot [in pack]', exact: true }).tap();
  const before = await potState(page);
  expect(before.at).toEqual([8, 1, 4, 2]);
  expect(before.pots.map(it => [it.key, it.slot])).toEqual([['item-36', 'pocket'], ['item-47', 'pack']]);
  await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
  const holder = await context.newPage();
  await holdDatabase(holder);
  await choose(page, 'take out');
  const accepted = await potState(page);
  expect(accepted).toEqual({ ...before, turn: before.turn + 1,
    pots: before.pots.map(pot => ({ ...pot, slot: 'pocket' })) });
  const journal = await pendingJournal(page);
  expect(journal.choiceFormat).toBe(8);
  expect(journal.actions.at(-1).choice.label).toBe('take out');
  await page.close();
  expect(await holder.evaluate(() => window.lastCommittedTurn)).toBe(before.turn);
  await holder.evaluate(() => window.releaseGameStore());

  const current = await context.newPage();
  await current.goto('/');
  await expect(event(current)).toHaveAttribute('data-id', 'item');
  expect(await potState(current)).toEqual(accepted);
  expect(await current.evaluate(() => window.__likelike.game.page.item.gainKey)).toBe('item-47');
  await choose(current, 'drop');
  await current.locator('#btn-act').tap();
  await choose(current, 'take pot');
  expect((await potState(current)).pots.map(it => [it.key, it.slot])).toEqual([
    ['item-36', 'pocket'], ['item-47', 'pack'],
  ]);
  await openTile(current, 'you', 'inventory');
  await event(current).getByRole('button', { name: 'pot [in pack]', exact: true }).tap();
  await expect(event(current).getByRole('button', { name: 'take out', exact: true })).toHaveCount(0);
  await choose(current, 'back');
  await openTile(current, 'you', 'inventory');
  await choose(current, 'rope');
  await choose(current, 'drop');
  await openTile(current, 'you', 'inventory');
  await event(current).getByRole('button', { name: 'pot [in pack]', exact: true }).tap();
  await choose(current, 'take out');
  const carried = await potState(current);
  expect(carried.pots.map(it => [it.key, it.slot])).toEqual([['item-36', 'pocket'], ['item-47', 'hand']]);
  await current.reload();
  await expect(event(current)).toHaveAttribute('data-id', 'item');
  expect(await potState(current)).toEqual(carried);
});

test('a clean V38 packed pot cursor falls back to Back when its hand is occupied', async ({ page, context }) => {
  await oldPotKit(page, 'reachBlackWater', v17);
  await openTile(page, 'you', 'inventory');
  await event(page).getByRole('button', { name: 'pot [in pack]', exact: true }).tap();
  await expect(event(page).locator('button.cursor')).toHaveAccessibleName('take out');
  const before = await potState(page);
  const carriedRope = tab => tab.evaluate(() => {
    const { items, page } = window.__likelike.game;
    return [items.find(it => it.slot === 'hand')?.gainKey, page.item?.gainKey];
  });
  expect(await carriedRope(page)).toEqual(['item-4', 'item-47']);
  await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
  await page.close();

  const current = await context.newPage();
  await current.goto('/');
  await expect(event(current).locator('button.cursor')).toHaveAccessibleName('back');
  expect(await carriedRope(current)).toEqual(['item-4', 'item-47']);
  expect(await potState(current)).toEqual(before);
  await current.keyboard.press('Enter');
  await expect(event(current)).toHaveAttribute('data-id', 'inventory');
  expect(await potState(current)).toEqual(before);
});

test('the D5 and D7 workshop pots both fit the worn backpack while the rope occupies the hand', async ({ page }) => {
  const { g: expedition, inputs } = reachBlackWater(campaign);
  const [firstPot, secondPot] = expedition.items.filter(it => it.name === 'pot').map(it => it.gainKey);
  expect(firstPot).toBeTruthy();
  expect(secondPot).toBeTruthy();
  expect(secondPot).not.toBe(firstPot);
  await page.goto('/?seed=27');
  await page.waitForFunction(() => !!window.__likelike);
  await page.evaluate(async inputs => {
    const { act, newGame, view } = await import('./astra/game.js');
    const { openSave } = await import('./astra/save.js');
    const g = newGame({ seed: 27 });
    for (const input of inputs) {
      if (g.depth === 7 && g.page && input.type === 'choose' &&
          view(g).event.options[input.index]?.label === 'pot') break;
      act(g, input);
    }
    await (await openSave(indexedDB, sessionStorage)).start(g);
  }, inputs);
  await page.goto('/');
  await expect(event(page)).toHaveAttribute('data-id', 'chest');
  const before = await potState(page);
  expect(before.at).toEqual([7, 2, 4, 5]);
  expect(before.pots.map(it => [it.key, it.slot])).toEqual([[firstPot, 'pack']]);
  await choose(page, 'pot');
  expect((await potState(page)).pots.map(it => [it.key, it.slot])).toEqual([
    [firstPot, 'pack'], [secondPot, 'pack'],
  ]);
  await choose(page, 'back');
  await openTile(page, 'you', 'inventory');
  await choose(page, 'rope');
  await choose(page, 'drop');
  if (await event(page).isVisible()) await page.keyboard.press('Escape');
  await openTile(page, 'you', 'inventory');
  const packed = event(page).getByRole('button', { name: 'pot [in pack]', exact: true });
  await expect(packed).toHaveCount(2);
  await packed.last().tap();
  await choose(page, 'take out');
  expect((await potState(page)).pots.map(it => [it.key, it.slot])).toEqual([
    [firstPot, 'pack'], [secondPot, 'hand'],
  ]);
});

function toadState(page) {
  return page.evaluate(() => {
    const g = window.__likelike.game;
    return {
      turn: g.turn, at: [g.depth, g.room, g.x, g.y], energy: g.energy, hp: g.hp,
      toads: g.dungeon.levels[1].animals.filter(a => a.id === 1 || a.id === 2)
        .map(a => ({ id: a.id, x: a.x, y: a.y, state: a.state, awakeAt: a.awakeAt, hp: a.hp })),
    };
  });
}

// These are the naturally placed animals. Walk to them from the bedroom on the
// old release, which named only the first animal on the HUD and abilities page.
for (const surface of ['HUD', 'abilities', 'second toad', 'saved cursor']) {
  test('V15 keeps the original toad selected by the ' + surface, async ({ page, context }) => {
    await oldClient(page, v15);
    // An ordinary launch uses Date.now() for its seed and writes to IndexedDB.
    await page.clock.setFixedTime(830 * 2147483647 + 382);
    await wake(page);
    const square = (x, y) => page.locator('#map [data-cell="' + (7 * y + x) + '"]');
    await openTile(page, 'hole', 'hole');
    await choose(page, 'jump down');
    await page.waitForFunction(() => window.__likelike.game.depth === 1 && !window.__likelike.renderer.busy());
    await square(3, 6).tap();
    await page.waitForFunction(() => window.__likelike.game.room === 7 && !window.__likelike.renderer.busy());
    await square(2, 2).tap();
    await expect(page.getByRole('button', { name: 'wake', exact: true })).toBeVisible();
    if (surface === 'second toad') await square(3, 3).tap();
    else if (surface !== 'HUD') await page.getByRole('button', { name: 'abilities', exact: true }).tap();
    const oldWake = page.getByRole('button', { name: 'wake', exact: true });
    await expect(oldWake).toHaveCount(1);
    const before = await toadState(page);
    expect(before.at).toEqual([1, 7, 2, 2]);
    expect(before.toads.map(a => [a.id, a.x, a.y, a.state])).toEqual([[1, 2, 3, 'sleeping'], [2, 3, 3, 'sleeping']]);
    let accepted;
    if (surface === 'saved cursor') {
      await page.keyboard.press('ArrowDown');
      await expect(event(page).locator('button.cursor')).toHaveAccessibleName('wake');
      await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
      await page.close();
    } else {
      await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
      const holder = await context.newPage();
      await holdDatabase(holder);
      await oldWake.tap();
      accepted = await toadState(page);
      expect(accepted.turn).toBe(before.turn + 1);
      const selected = surface === 'second toad' ? 1 : 0;
      expect(accepted.toads[selected].awakeAt).toBe(0);
      expect(accepted.toads[1 - selected]).toEqual(before.toads[1 - selected]);
      const journal = await pendingJournal(page);
      expect(journal.choiceFormat).toBe(6);
      const input = journal.actions.at(-1);
      expect(input.choice?.label ?? input.id ?? input.shortcut).toBe('wake');
      await page.close();
      expect(await holder.evaluate(() => window.lastCommittedTurn)).toBe(before.turn);
      await holder.evaluate(() => window.releaseGameStore());
    }
    const current = await context.newPage();
    await current.goto('/');
    await current.waitForFunction(() => !!window.__likelike);
    if (accepted) expect(await toadState(current)).toEqual(accepted);
    else {
      const selected = event(current).locator('button.cursor');
      await expect(selected).toHaveAccessibleName('wake · south');
      await expect(event(current).getByRole('button', { name: 'wake · southeast', exact: true })).toBeVisible();
      await selected.tap();
      const after = await toadState(current);
      expect(after.turn).toBe(before.turn + 1);
      expect(after.toads[0].awakeAt).toBe(0);
      expect(after.toads[1]).toEqual(before.toads[1]);
    }
  });
}

async function oldJars(page, revision, surface) {
  await oldClient(page, revision);
  await page.goto('/?seed=382');
  await page.waitForFunction(() => !!window.__likelike);
  await page.evaluate(async surface => {
    const { newGame, act, view } = await import('./astra/game.js');
    const { takeItem, storeCarried } = await import('./astra/resources-carry.js');
    const { openSave } = await import('./astra/save.js');
    const { enter } = await import('./astra/travel.js');
    const g = newGame({ seed: 382, opening: false });
    function take(depth, room, kind, name) {
      const box = g.dungeon.levels[depth].rooms[room].features.find(f =>
        f.kind === kind && f.items.some(it => it.name === name));
      const i = box.items.findIndex(it => it.name === name);
      const item = box.items[i];
      if (!takeItem(g, item)) throw Error('Cannot take ' + name);
      box.items.splice(i, 1);
      return item;
    }
    function use(item, label) {
      act(g, { type: 'gained', key: item.gainKey });
      const i = view(g).event.options.findIndex(o => o.label === label);
      if (i === -1) throw Error('Missing ' + label);
      act(g, { type: 'choose', index: i });
      while (g.page) act(g, { type: 'back' });
    }
    take(0, 0, 'closet', 'pants');
    take(0, 0, 'chest', 'dagger');
    enter(g, { depth: 2, room: 5, x: 4, y: 2 }, false);
    const first = take(1, 5, 'chest', 'jar');
    const second = take(2, 5, 'chest', 'jar');
    if (surface === 'pool') {
      const bag = take(1, 3, 'chest', 'satchel');
      storeCarried(g, bag, second);
      if (first.slot !== 'pocket' || second.slot !== 'pack') throw Error('Vessels in the wrong slots');
      const dose = { source: 'fortune herb', color: 'deep yellow', weight: 3 };
      g.dungeon.levels[2].rooms[5].features.push({
        kind: 'pool', name: 'deep yellow essence', x: 5, y: 2, dose, doses: [dose, { ...dose }], expires: 100,
      });
      act(g, { type: 'travel', x: 5, y: 2 });
      const options = view(g).event.options;
      if (options.filter(o => o.label === 'fill jar').length !== 2) throw Error('Expected two unqualified fills');
      g.page.cursor = options.findLastIndex(o => o.label === 'fill jar');
    } else {
      use(first, 'pierce lid');
      use(first, 'drop');
      act(g, { type: 'move', dir: 'w' });
      use(second, 'drop');
      act(g, { type: 'move', dir: 'n' });
      if (surface !== 'HUD') {
        act(g, { type: 'menu', id: 'act' });
        const options = view(g).event.options;
        if (options.filter(o => o.label === 'take jar').length !== 1) throw Error('Expected one old pickup');
        g.page.cursor = options.findIndex(o => o.label === 'take jar');
      }
    }
    await (await openSave(indexedDB, sessionStorage)).start(g);
  }, surface);
  await page.goto('/');
  const label = surface === 'pool' ? 'fill jar' : 'take jar';
  await expect(page.getByRole('button', { name: label, exact: true }).last()).toBeVisible();
}

function jarState(page) {
  return page.evaluate(() => {
    const g = window.__likelike.game;
    const jars = g.dungeon.levels[2].rooms[5].features.filter(f => f.item?.name === 'jar');
    return {
      turn: g.turn, at: [g.depth, g.room, g.x, g.y],
      held: g.items.filter(it => it.name === 'jar').map(it => [it.gainKey, !!it.vented, it.slot]),
      floor: jars.map(f => [f.item.gainKey, !!f.item.vented, f.x, f.y]),
    };
  });
}

for (const [version, revision, surface] of [['V13', v13, 'star'], ['V14', v14, 'HUD'], ['V14', v14, 'cursor']]) {
  test(version + ' preserves the original loose jar selected by the ' + surface, async ({ page, context }) => {
    await oldJars(page, revision, surface);
    const before = await jarState(page);
    const [first, second] = before.floor;
    expect(first.slice(1)).toEqual([true, 4, 2]);
    expect(second.slice(1)).toEqual([false, 3, 2]);
    let accepted;
    if (surface !== 'cursor') {
      const holder = await context.newPage();
      await holdDatabase(holder);
      await page.getByRole('button', { name: 'take jar', exact: true }).tap();
      accepted = await jarState(page);
      expect(accepted.held).toEqual([[first[0], true, 'pocket']]);
      expect(accepted.floor).toEqual([second]);
      const journal = await pendingJournal(page);
      const input = journal.actions.at(-1);
      expect(journal.choiceFormat).toBe(version === 'V13' ? 4 : 5);
      expect(input.choice?.label ?? input.id ?? input.shortcut).toBe('take jar');
      await page.close();
      await holder.evaluate(() => window.releaseGameStore());
    } else await page.close();
    const resumed = await context.newPage();
    await resumed.goto('/');
    await resumed.waitForFunction(() => !!window.__likelike);
    if (accepted) {
      expect(await jarState(resumed)).toEqual(accepted);
    } else {
      const selected = await resumed.evaluate(() => {
        const { game, view } = window.__likelike;
        return view(game).event.options[game.page.cursor].ground;
      });
      expect(selected).toMatchObject({ x: 4, y: 2, key: first[0], label: 'take jar' });
      const highlighted = event(resumed).locator('button.cursor');
      await expect(highlighted).toHaveAccessibleName('take jar · southeast');
      await highlighted.tap();
      const after = await jarState(resumed);
      expect(after.held).toEqual([[first[0], true, 'pocket']]);
      expect(after.floor).toEqual([second]);
      expect(after.turn).toBe(before.turn + 1);
    }
  });
}

function poolState(page) {
  return page.evaluate(() => {
    const g = window.__likelike.game;
    const pool = g.dungeon.levels[2].rooms[5].features.find(f => f.kind === 'pool');
    return {
      turn: g.turn, doses: pool?.doses?.length ?? 0,
      jars: g.items.filter(i => i.name === 'jar').map(i => [i.gainKey, i.slot, i.doses.map(d => d.color)]),
    };
  });
}

for (const pending of [true, false]) {
  test('V14 keeps the receiving jar for a ' + (pending ? 'queued pool fill' : 'saved pool cursor'), async ({ page, context }) => {
    await oldJars(page, v14, 'pool');
    const before = await poolState(page);
    const expected = {
      turn: before.turn + 1, doses: 1,
      jars: [before.jars[0], [before.jars[1][0], 'pack', ['deep yellow']]],
    };
    if (pending) {
      const holder = await context.newPage();
      await holdDatabase(holder);
      await event(page).getByRole('button', { name: 'fill jar', exact: true }).nth(1).tap();
      expect(await poolState(page)).toEqual(expected);
      const journal = await pendingJournal(page);
      expect(journal.choiceFormat).toBe(5);
      expect(journal.actions.at(-1).choice).toMatchObject({ label: 'fill jar', ordinal: 1, count: 2 });
      await page.close();
      await holder.evaluate(() => window.releaseGameStore());
    } else await page.close();
    const resumed = await context.newPage();
    await resumed.goto('/');
    await resumed.waitForFunction(() => !!window.__likelike);
    if (!pending) {
      const selected = event(resumed).locator('button.cursor');
      await expect(selected).toHaveAccessibleName('fill jar · in pack');
      await selected.tap();
    }
    expect(await poolState(resumed)).toEqual(expected);
  });
}

// Two original shafts meet in reach of the D2 workshop. V12 and V13 both
// showed a single setup in the star and on the HUD, aimed at the ceiling.
// On the open hatch's own page the same words aimed at the lower shaft.
async function oldWorkshop(page, revision, surface) {
  await oldClient(page, revision);
  await page.goto('/?seed=27');
  await page.waitForFunction(() => !!window.__likelike);
  await page.evaluate(async surface => {
    const { newGame, act, view } = await import('./astra/game.js');
    const { enter } = await import('./astra/travel.js');
    const { takeItem, loose } = await import('./astra/resources-carry.js');
    const { openSave } = await import('./astra/save.js');
    const g = newGame({ seed: 27, opening: false });
    const chest = g.dungeon.levels[1].rooms[5].features.find(f => f.kind === 'chest');
    const index = chest.items.findIndex(it => it.name === 'wooden ladder');
    if (index < 0) throw Error('Missing the authored ladder');
    const ladder = chest.items.splice(index, 1)[0];
    const duplicate = surface === 'second star';
    enter(g, { depth: 2, room: 5, x: duplicate ? 1 : 2, y: 3 }, false);
    if (duplicate) loose(g, ladder, 2, 3);
    else if (!takeItem(g, ladder)) throw Error('Could not take the ladder');
    const select = label => view(g).event.options.findIndex(o => o.label === label);
    act(g, { type: 'travel', x: 2, y: 4 });
    act(g, { type: 'choose', index: select('open hatch') });
    if (g.page) act(g, { type: 'back' });
    // Taking the ladder after "jump down" and "shut hatch" filled the HUD
    // leaves its two identically named setup choices unpinned in the old star.
    if (duplicate) act(g, { type: 'travel', x: 2, y: 3 });
    if (surface === 'star' || duplicate) act(g, { type: 'menu', id: 'act' });
    if (surface === 'hatch') act(g, { type: 'travel', x: 2, y: 4 });
    if (g.page) {
      g.page.cursor = select('set up ladder');
      if (g.page.cursor < 0) throw Error('The old page lacks a ladder setup');
    }
    await (await openSave(indexedDB, sessionStorage)).start(g);
  }, surface);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__likelike);
  await expect(page.getByRole('button', { name: 'set up ladder', exact: true }).first()).toBeVisible();
}

function workshopLadder(page) {
  return page.evaluate(() => {
    const g = window.__likelike.game;
    const fixtures = g.dungeon.levels[2].rooms[5].features;
    function shaft(kind) {
      const f = fixtures.find(f => f.kind === kind);
      if (!f.gear) return null;
      const other = g.dungeon.levels[f.to.depth].rooms[f.to.room].features.find(p =>
        p.x === f.to.x && p.y === f.to.y && p.to?.depth === 2 && p.to.room === 5);
      return [f.gear.gainKey, f.gear.name, other?.gear === f.gear];
    }
    return {
      at: [g.depth, g.room, g.x, g.y], turn: g.turn, energy: g.energy,
      hand: g.items.find(i => i.slot === 'hand')?.gainKey ?? null,
      above: shaft('ceiling'), below: shaft('hole'),
    };
  });
}

for (const [version, revision, surface] of [
  ['V12', v12, 'HUD'], ['V13', v13, 'star'], ['V13', v13, 'hatch'],
]) {
  test(version + ' pending workshop setup through the ' + surface + ' installs the same ladder on the same shaft', async ({ page, context }) => {
    await oldWorkshop(page, revision, surface);
    const before = await workshopLadder(page);
    const holder = await context.newPage();
    await holdDatabase(holder);
    await page.getByRole('button', { name: 'set up ladder', exact: true }).tap();
    const accepted = await workshopLadder(page);
    const target = surface === 'hatch' ? 'below' : 'above';
    expect(accepted[target]).toEqual([before.hand, 'wooden ladder', true]);
    expect(accepted[target === 'above' ? 'below' : 'above']).toBeNull();
    expect(accepted.hand).toBeNull();
    expect(accepted.turn).toBeGreaterThan(before.turn);
    const pending = await pendingJournal(page);
    expect(pending.choiceFormat).toBe(4);
    const input = pending.actions.at(-1);
    expect(input.choice?.label ?? input.id ?? input.shortcut).toBe('set up ladder');
    await page.close();
    await holder.evaluate(() => window.releaseGameStore());
    const resumed = await context.newPage();
    await resumed.goto('/');
    await resumed.waitForFunction(() => !!window.__likelike);
    expect(await workshopLadder(resumed)).toEqual(accepted);
  });
}

for (const direction of ['above', 'below']) {
  test('a V13 workshop star cursor restores its original shaft ' + direction, async ({ page, context }) => {
    await oldWorkshop(page, v13, direction === 'above' ? 'star' : 'second star');
    const before = await workshopLadder(page);
    if (direction === 'below') {
      await expect(event(page).getByRole('button', { name: 'set up ladder', exact: true })).toHaveCount(2);
      await page.keyboard.press('ArrowDown');
    }
    await page.close();
    const resumed = await context.newPage();
    await resumed.goto('/');
    await expect(event(resumed).getByRole('button', { name: 'set up ladder · below', exact: true })).toBeVisible();
    const selected = await resumed.evaluate(() => {
      const { game, view } = window.__likelike;
      return view(game).event.options[game.page.cursor].label;
    });
    expect(selected).toBe('set up ladder · ' + direction);
    await resumed.keyboard.press('Enter');
    const after = await workshopLadder(resumed);
    expect(after[direction]).toEqual([before.hand, 'wooden ladder', true]);
    expect(after[direction === 'above' ? 'below' : 'above']).toBeNull();
  });
}

async function oldClient(page, revision) {
  await page.route('**/*', async route => {
    const file = decodeURIComponent(new URL(route.request().url()).pathname.slice(1)) || 'index.html';
    try {
      await route.fulfill({ body: await oldFile(file, revision), contentType: types[extname(file)] ?? 'application/octet-stream' });
    } catch { await route.fulfill({ status: 404, body: '' }); }
  });
}
async function holdDatabase(holder) {
  await holder.goto('/?seed=1');
  await holder.evaluate(() => new Promise(resolve => {
    const req = indexedDB.open('likelike.astra.run', 1);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('game', 'readwrite');
      const store = tx.objectStore('game');
      let held = true;
      window.releaseGameStore = () => { held = false; };
      tx.oncomplete = () => db.close();
      function next() {
        const read = store.get('current');
        read.onsuccess = () => {
          window.lastCommittedTurn = read.result.world.turn;
          resolve();
          if (held) next();
        };
      }
      next();
    };
  }));
}

async function pendingJournal(writerPage) {
  // The writer's two storage copies are synchronous. Another renderer can still
  // see an older localStorage value when the writer closes immediately after a tap.
  const [session, durable] = await writerPage.evaluate(() => {
    const key = 'likelike.astra.uncommitted';
    const session = sessionStorage.getItem(key);
    const writer = JSON.parse(session)?.writer;
    return [session, localStorage.getItem(key + '.' + writer)];
  });
  expect(session).not.toBeNull();
  expect(durable).toBe(session);
  return JSON.parse(durable);
}

const state = page => page.evaluate(() => {
  const g = window.__likelike.game;
  const room = g.dungeon.levels[g.depth].rooms[g.room];
  return {
    seed: g.seed, turn: g.turn, x: g.x, y: g.y,
    torch: g.items.find(it => it.name === 'torch')?.fuel ?? null,
    floor: room.features.filter(f => f.item?.name === 'torch').map(f => [f.x, f.y, f.item.fuel]),
  };
});

test.use({ serviceWorkers: 'block' });

test('an older restart finishes with its original dungeon before a fresh restart plants the new banks', async ({ page, context }) => {
  const bank = tab => tab.evaluate(() => {
    const g = window.__likelike.game;
    const r = g.dungeon.levels[1].rooms[0];
    return { seed: g.seed, turn: g.turn, ground: r.tiles[23],
      snails: r.stocks.find(s => s.x === 2 && s.y === 3 && s.name === 'naked snails')?.count ?? 0 };
  });
  await oldClient(page, v49);
  await page.clock.setFixedTime(830 * 2147483647 + 27);
  await wake(page);
  await page.locator('#btn-options').tap();
  await expect(event(page).getByRole('button', { name: 'restart' })).toBeVisible();
  await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
  const holder = await context.newPage();
  await holdDatabase(holder);
  await choose(page, 'restart');
  await expect(event(page)).toHaveAttribute('data-id', 'waking');
  const accepted = await bank(page);
  expect(accepted).toMatchObject({ turn: 0, ground: 'dirt', snails: 0 });
  const journal = await pendingJournal(page);
  expect(journal.choiceFormat).toBe(17);
  expect(journal.actions.at(-1).choice.label).toBe('restart');
  await page.close();
  await holder.evaluate(() => window.releaseGameStore());
  const current = await context.newPage();
  await wake(current);
  expect(await bank(current)).toEqual(accepted);
  await current.locator('#btn-options').tap();
  await choose(current, 'restart');
  await expect(event(current)).toHaveAttribute('data-id', 'waking');
  const fresh = await bank(current);
  expect(fresh.seed).not.toBe(accepted.seed);
  expect(fresh).toMatchObject({ turn: 0, ground: 'roots', snails: 2 });
  await current.reload();
  await expect(event(current)).toHaveAttribute('data-id', 'waking');
  expect(await bank(current)).toEqual(fresh);
});

test('a pending V50 jump keeps the original pants good and the next jump wears that same pair', async ({ page, context }) => {
  const load = tab => tab.evaluate(() => {
    const g = window.__likelike.game;
    return {
      seed: g.seed, turn: g.turn, at: [g.depth, g.room, g.x, g.y], wearRng: g.wearRng ?? null,
      gear: g.items.map(it => [it.name, it.gainKey, it.slot, it.wear ?? null]),
      inspected: g.page?.item === g.items.find(it => it.name === 'pants'),
    };
  });
  const gear = wear => [
    ['pants', 'item-2', 'worn', wear],
    ['poor moths', 'item-4', 'pocket', null],
    ['dagger', 'item-5', 'hand', 1],
  ];
  await oldClient(page, v50);
  await page.clock.setFixedTime(830 * 2147483647 + 55);
  await wake(page);
  await openTile(page, 'closet', 'closet');
  await choose(page, 'pants');
  await choose(page, 'search closet');
  await openTile(page, 'closet', 'closet');
  await choose(page, 'gather poor moths');
  await openTile(page, 'chest', 'chest');
  await choose(page, 'dagger');
  await choose(page, 'back');
  await openTile(page, 'hole', 'hole');
  const before = await load(page);
  expect(before).toMatchObject({ seed: 55, turn: 6, gear: gear(0), wearRng: null });

  await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
  const holder = await context.newPage();
  await holdDatabase(holder);
  await choose(page, 'jump down');
  await level(page, 1, 'soft grass');
  const accepted = await load(page);
  expect(accepted).toMatchObject({ turn: 7, at: [1, 4, 3, 4], gear: gear(0), wearRng: null });
  const journal = await pendingJournal(page);
  expect(journal.choiceFormat).toBe(18);
  expect(journal.actions.at(-1).choice.label).toBe('jump down');
  await page.close();
  expect(await holder.evaluate(() => window.lastCommittedTurn)).toBe(before.turn);
  await holder.evaluate(() => window.releaseGameStore());

  const current = await context.newPage();
  await current.goto('/');
  await level(current, 1, 'soft grass');
  expect(await load(current)).toEqual(accepted);
  await tile(current, 'east passage').tap();
  await level(current, 1, 'lantern room');
  await openTile(current, 'hole', 'hole');
  await choose(current, 'jump down');
  await level(current, 2, 'workshop');
  await tile(current, 'you').tap();
  await choose(current, 'pants');
  await expect(event(current)).toContainText('fair condition');
  const carried = await load(current);
  expect(carried).toMatchObject({ turn: 12, at: [2, 5, 3, 3], gear: gear(1), inspected: true });
  expect(carried.wearRng).not.toBeNull();
  await current.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
  await current.reload();
  await expect(event(current)).toContainText('fair condition');
  expect(await load(current)).toEqual(carried);
});

test('a first-release player at the locked golden door can continue to the workshop with their dagger', async ({ page, context }) => {
  try { await oldFile('index.html', firstRelease); }
  catch { test.skip(true, 'Needs the first Astra revision or ASTRA_FIRST_RELEASE_DIR'); }
  const inventory = (tab, committed = false) => tab.evaluate(async fromDisk => {
    const g = fromDisk ? await new Promise((resolve, reject) => {
      const request = indexedDB.open('likelike.astra.run', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const read = db.transaction('game').objectStore('game').get('current');
        read.onerror = () => reject(read.error);
        read.onsuccess = () => resolve(read.result?.world);
        db.close();
      };
    }) : window.__likelike.game;
    if (!g) return null;
    return { seed: g.seed, turn: g.turn, depth: g.depth, room: g.room, x: g.x, y: g.y,
      page: g.page?.id ?? null, target: g.page?.target ?? null, items: g.items.map(it => [it.name, it.slot, it.wear]) };
  }, committed);
  const reach = async (tab, x, y, arrived) => {
    await expect.poll(async () => {
      await tab.waitForFunction(() => !!window.__likelike && !window.__likelike.game.going && !window.__likelike.renderer.busy());
      if (await arrived()) return true;
      await tab.locator('#map [data-cell="' + (y * 7 + x) + '"]').tap();
      return false;
    }, { timeout: 8000, intervals: [150] }).toBe(true);
  };
  const locked = tab => event(tab).getByText('locked · golden key', { exact: true });
  await oldClient(page, firstRelease);
  await page.clock.setFixedTime(830 * 2147483647 + 1346765963);
  await wake(page);
  await reach(page, 5, 2, () => page.getByRole('button', { name: 'take dagger', exact: true }).isVisible());
  await choose(page, 'take dagger');
  if (await event(page).isVisible()) await choose(page, 'back');
  await reach(page, 3, 4, () => page.getByRole('button', { name: 'jump down', exact: true }).isVisible());
  await choose(page, 'jump down');
  await reach(page, 3, 0, async () => (await inventory(page)).room === 1);
  await reach(page, 6, 3, () => locked(page).isVisible());
  const before = await inventory(page);
  expect(before.items.map(([name, slot]) => [name, slot])).toEqual([['dagger', 'hand']]);
  // The first release draws each move before its IndexedDB transaction commits.
  await expect.poll(() => inventory(page, true)).toEqual(before);
  await page.reload();
  await page.waitForFunction(() => !!window.__likelike);
  await expect(locked(page)).toBeVisible();
  expect(await inventory(page)).toEqual(before);
  await page.close();

  const current = await context.newPage();
  await current.goto('/');
  await expect(locked(current)).toBeVisible();
  expect(await inventory(current)).toEqual(before);
  // The door's only choice is Back, so the whole page dismisses it.
  await current.waitForFunction(() => !window.__likelike.renderer.busy());
  await event(current).tap({ position: { x: 16, y: 41 } });
  await expect(event(current)).toBeHidden();
  await reach(current, 3, 6, async () => (await inventory(current)).room === 4);
  await reach(current, 6, 3, async () => (await inventory(current)).room === 5);
  await openTile(current, 'hole', 'hole');
  await choose(current, 'jump down');
  await level(current, 2, 'workshop');
  const after = await inventory(current);
  expect(after.items).toEqual(before.items);
  await current.reload();
  await level(current, 2, 'workshop');
  expect(await inventory(current)).toEqual(after);
});

for (const operation of ['drop', 'throw']) {
  test('a closed V8 tab replays its pending torch ' + operation + ' on the current build', async ({ page, context }) => {
    // Use the exact public V8 client to produce its unversioned journal. Archives or shallow
    // checkouts can point ASTRA_V8_DIR at an exported V8 tree.
    try { await oldFile('index.html', v8); }
    catch { test.skip(true, 'The historic V8 client needs its Git revision or ASTRA_V8_DIR'); }
    await oldClient(page, v8);
    await wake(page);
    await openTile(page, 'chest', 'chest');
    await choose(page, 'torch');
    await choose(page, 'back');
    await page.locator('#map [data-cell="26"]').tap(); // beside the lit right-hand sconce
    await expect.poll(async () => (await state(page)).x).toBe(5);
    await openTile(page, 'you', 'inventory');
    await choose(page, 'torch');
    await expect(page.getByRole('button', { name: 'light it', exact: true })).toHaveCount(0);
    await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
    const before = await state(page);
    const holder = await context.newPage();
    await holdDatabase(holder);
    await choose(page, operation);
    if (operation === 'throw') await page.locator('#map [data-cell="25"]').tap();
    const after = await state(page);
    expect(after.torch).toBeNull();
    expect(after.floor).toHaveLength(1);
    expect(after.turn).toBe(before.turn + 1);
    const journal = await pendingJournal(page);
    expect(journal.choiceFormat).toBeUndefined();
    expect(journal.actions.map(a => a.type)).toEqual(operation === 'throw' ? ['choose', 'travel'] : ['choose']);
    await page.close();
    expect(await holder.evaluate(() => window.lastCommittedTurn)).toBe(before.turn);
    await holder.evaluate(() => window.releaseGameStore());
    const reopened = await context.newPage();
    await reopened.goto('/');
    await reopened.waitForFunction(() => !!window.__likelike);
    expect(await state(reopened)).toEqual(after);
  });
}

async function oldCeiling(page, selection = 'set up ladder', revision = v10) {
  await oldClient(page, revision);
  await page.goto('/?seed=27');
  await page.waitForFunction(() => !!window.__likelike);
  await page.evaluate(async ({ selection, useHook }) => {
    const { newGame, act, view } = await import('./astra/game.js');
    const { takeItem } = await import('./astra/resources-carry.js');
    const { openSave } = await import('./astra/save.js');
    const g = newGame({ seed: 27, opening: false });
    function takeFrom(source, name) {
      const i = source.items.findIndex(it => it.name === name);
      if (i < 0 || !takeItem(g, source.items[i])) throw Error('Could not take ' + name);
      source.items.splice(i, 1);
    }
    if (useHook) {
      const closet = g.dungeon.levels[0].rooms[0].features.find(f => f.kind === 'closet');
      takeFrom(closet, 'pants');
      takeFrom(closet, 'rope');
      takeFrom(g.dungeon.levels[4].rooms[6].features.find(f => f.kind === 'chest'), 'hook');
    } else {
      takeFrom(g.dungeon.levels[6].rooms[2].features.find(f => f.kind === 'chest'), 'rope ladder');
    }
    Object.assign(g, { depth: 1, room: 4, x: 3, y: 3 });
    act(g, { type: 'travel', x: 3, y: 4 });
    g.page.cursor = view(g).event.options.findIndex(o => o.label === selection);
    if (g.page.cursor < 0) throw Error('Old ceiling did not offer ' + selection);
    const store = await openSave(indexedDB, sessionStorage);
    await store.start(g);
  }, { selection, useHook: revision === v11 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: selection, exact: true })).toBeVisible();
}

test('a V10 ladder already installed from below survives closing the old tab mid-save', async ({ page, context }) => {
  await oldCeiling(page);
  const holder = await context.newPage();
  await holdDatabase(holder);
  await choose(page, 'set up ladder');
  const read = p => p.evaluate(() => {
    const g = window.__likelike.game;
    const top = g.dungeon.levels[0].rooms[0].features.find(f => f.kind === 'hole');
    const bottom = g.dungeon.levels[1].rooms[4].features.find(f => f.kind === 'ceiling');
    return [g.depth, g.room, g.turn, g.energy, g.items.length, top.gear?.name, top.gear?.uses, top.gear === bottom.gear];
  });
  const before = await read(page);
  expect(before.slice(4)).toEqual([0, 'rope ladder', 16, true]);
  const journal = await pendingJournal(page);
  expect(journal.choiceFormat).toBe(2);
  expect(journal.actions.at(-1).choice.label).toBe('set up ladder');
  await page.close();
  await holder.evaluate(() => window.releaseGameStore());
  const resumed = await context.newPage();
  await resumed.goto('/');
  await expect(resumed.getByRole('button', { name: 'climb up', exact: true })).toBeVisible();
  expect(await read(resumed)).toEqual(before);
  // A second cold read sees the same recovered checkpoint; the new climb
  // then uses today's wear and takes the player back to the bedroom.
  await resumed.reload();
  await choose(resumed, 'climb up');
  await expect.poll(() => read(resumed)).toEqual([0, 0, before[2] + 2, before[3] - 1, 0, 'rope ladder', 15, true]);
});

function hookShaftState(page) {
  return page.evaluate(() => {
    const g = window.__likelike.game;
    const upper = g.dungeon.levels[0].rooms[0].features.find(f => f.kind === 'hole').gear;
    const lower = g.dungeon.levels[1].rooms[4].features.find(f => f.kind === 'ceiling').gear;
    const gear = it => it ? {
      name: it.name, key: it.gainKey, slot: it.slot ?? null, wear: it.wear,
      uses: it.uses ?? null, hook: it.hook?.gainKey ?? null,
    } : null;
    return {
      at: [g.depth, g.room, g.x, g.y], turn: g.turn, energy: g.energy,
      carried: g.items.map(gear), upper: gear(upper), lower: gear(lower),
      sameRope: !!upper && upper === lower,
    };
  });
}

test('closing V11 after a hook throw and ascent preserves the hanging rope and pocketed hook', async ({ page, context }) => {
  await oldCeiling(page, 'hook the rope', v11);
  const start = await hookShaftState(page);
  expect(start.at).toEqual([1, 4, 3, 3]);
  const rope = start.carried.find(it => it.name === 'rope');
  const hook = start.carried.find(it => it.name === 'hook');
  expect(rope).toMatchObject({ slot: 'hand', uses: 8, wear: 0 });
  expect(hook).toMatchObject({ slot: 'pocket' });
  const holder = await context.newPage();
  await holdDatabase(holder);
  await choose(page, 'hook the rope');
  const thrown = await hookShaftState(page);
  const hanging = { ...rope, slot: null };
  expect(thrown).toEqual({
    ...start, turn: start.turn + 2, energy: start.energy - 1,
    carried: start.carried.filter(it => it.key !== rope.key),
    upper: hanging, lower: hanging, sameRope: true,
  });
  await choose(page, 'climb up');
  const accepted = await hookShaftState(page);
  const used = { ...hanging, uses: 7 };
  expect(accepted).toEqual({
    ...thrown, at: [0, 0, 2, 4], turn: thrown.turn + 4, energy: thrown.energy - 2,
    upper: used, lower: used,
  });
  const journal = await pendingJournal(page);
  expect(journal.choiceFormat).toBe(3);
  expect(journal.actions.map(a => [a.type, a.choice?.label])).toEqual([
    ['choose', 'hook the rope'], ['choose', 'climb up'],
  ]);
  await page.close();
  expect(await holder.evaluate(() => window.lastCommittedTurn)).toBe(start.turn);
  await holder.evaluate(() => window.releaseGameStore());
  const resumed = await context.newPage();
  await resumed.goto('/');
  await resumed.waitForFunction(() => !!window.__likelike);
  expect(await hookShaftState(resumed)).toEqual(accepted);

  // V11 saved no attachment marking how this rope was hung. Even after a new
  // round trip it stays in the shaft until the traveller takes it from above.
  await openTile(resumed, 'hole', 'hole');
  await choose(resumed, 'climb down');
  await resumed.locator('#btn-act').tap();
  await choose(resumed, 'climb up');
  const returned = await hookShaftState(resumed);
  const climbed = { ...used, uses: 5 };
  expect(returned).toMatchObject({
    at: accepted.at, carried: accepted.carried, upper: climbed, lower: climbed, sameRope: true,
  });
  await openTile(resumed, 'hole', 'hole');
  await choose(resumed, 'rope');
  const pulled = await hookShaftState(resumed);
  expect(pulled.upper).toBeNull();
  expect(pulled.lower).toBeNull();
  expect(pulled.carried).toEqual([...accepted.carried, { ...climbed, slot: 'hand' }]);
  await choose(resumed, 'back');
  await openTile(resumed, 'you', 'inventory');
  await choose(resumed, 'rope');
  await expect(resumed.locator('#event')).toContainText('fair condition');
});

const ceilingChanges = [
  { version: 'V10', revision: v10, removed: 'set up ladder', carried: [['rope ladder', 'hand']] },
  { version: 'V11', revision: v11, removed: 'hook the rope', carried: [['pants', 'worn'], ['rope', 'hand'], ['hook', 'pocket']] },
];
for (const { version, revision, removed, carried } of ceilingChanges) {
  for (const [oldLabel, current, y] of [[removed, 'back', 3], ['step here', 'step here', 4]]) {
    test('a ' + version + ' ceiling cursor restores ' + oldLabel + ' as ' + current, async ({ page, context }) => {
      await oldCeiling(page, oldLabel, revision);
      const resumed = await context.newPage();
      await resumed.goto('/');
      await expect(resumed.getByRole('button', { name: 'back', exact: true })).toBeVisible();
      await expect(resumed.getByRole('button', { name: removed, exact: true })).toHaveCount(0);
      await expect.poll(() => resumed.evaluate(() => {
        const { game, view } = window.__likelike;
        return view(game).event.options[game.page.cursor].label;
      })).toBe(current);
      await resumed.keyboard.press('Enter');
      await expect(resumed.locator('#event')).toBeHidden();
      const after = await hookShaftState(resumed);
      expect(after.at).toEqual([1, 4, 3, y]);
      expect(after.carried.map(it => [it.name, it.slot])).toEqual(carried);
      expect(after.upper).toBeNull();
      expect(after.lower).toBeNull();
    });
  }
}

test('closing V37 after throwing the honey jar keeps that impact, then a new throw breaks the same jar', async ({ page, context }) => {
  const honey = 'jar of honey';
  const settle = tab => tab.waitForFunction(() => {
    const app = window.__likelike;
    return app && !app.game.going && !app.renderer.busy();
  });
  const tap = async (tab, x, y) => {
    await tab.locator('#map [data-cell="' + (y * 7 + x) + '"]').tap();
    await settle(tab);
  };
  const state = tab => tab.evaluate(() => {
    const g = window.__likelike.game;
    const room = g.dungeon.levels[g.depth].rooms[g.room];
    const jar = it => [it.gainKey, it.wear ?? 0, it.meals];
    return {
      turn: g.turn, energy: g.energy, hp: g.hp, injuries: g.injuries, at: [g.depth, g.room, g.x, g.y],
      hand: g.items.filter(it => it.name === 'jar of honey').map(it => [it.slot, ...jar(it)]),
      floor: room.features.filter(f => f.item?.name === 'jar of honey').map(f => [f.x, f.y, ...jar(f.item)]),
    };
  });

  await oldClient(page, v16);
  await page.clock.setFixedTime(830 * 2147483647 + 382);
  await wake(page);
  await openTile(page, 'hole', 'hole');
  await choose(page, 'jump down');
  await settle(page);
  await tap(page, 6, 3);
  await tap(page, 4, 2);
  await choose(page, honey);
  await choose(page, 'back');
  await openTile(page, 'you', 'inventory');
  await choose(page, honey);
  await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
  const before = await state(page);
  expect(before.at).toEqual([1, 5, 3, 2]);
  expect(before.hand).toEqual([['hand', expect.any(String), 0, 2]]);
  const key = before.hand[0][1];

  const holder = await context.newPage();
  await holdDatabase(holder);
  await choose(page, 'throw');
  await tap(page, 2, 2);
  const accepted = await state(page);
  expect(accepted.turn).toBe(before.turn + 1);
  expect(accepted.hand).toEqual([]);
  expect(accepted.floor).toEqual([[2, 2, key, 0, 2]]);
  const journal = await pendingJournal(page);
  expect(journal.choiceFormat).toBe(7);
  expect(journal.actions).toMatchObject([
    { type: 'choose', choice: { label: 'throw' } },
    { type: 'travel', x: 2, y: 2, aimed: true },
  ]);
  await page.close();
  expect(await holder.evaluate(() => window.lastCommittedTurn)).toBe(before.turn);
  await holder.evaluate(() => window.releaseGameStore());

  const current = await context.newPage();
  await current.goto('/');
  await settle(current);
  expect(await state(current)).toEqual(accepted);
  await tap(current, 2, 2);
  const recovered = await state(current);
  expect(recovered.hand).toEqual([['hand', key, 0, 2]]);
  expect(recovered.floor).toEqual([]);
  await openTile(current, 'you', 'inventory');
  await choose(current, honey);
  await choose(current, 'throw');
  await tap(current, 3, 2);
  const newImpact = await state(current);
  expect(newImpact.turn).toBe(recovered.turn + 1);
  expect(newImpact.hand).toEqual([]);
  expect(newImpact.floor).toEqual([[3, 2, key, 3, 2]]);
  await tap(current, 3, 2);
  await openTile(current, 'you', 'inventory');
  await expect(event(current).getByRole('button', { name: 'jar of honey [in hand, broken]', exact: true })).toBeVisible();
});

async function strappedRope(page) {
  return page.evaluate(() => {
    const { game: g, view } = window.__likelike;
    const rope = g.items.find(i => i.name === 'rope');
    const r = g.dungeon.levels[g.depth].rooms[g.room];
    return {
      turn: g.turn, area: [g.depth, g.room, g.x, g.y], pack: g.items.find(i => i.name === 'backpack')?.slot,
      rope: rope && [rope.gainKey, rope.uses, rope.slot], hand: g.items.find(i => i.slot === 'hand')?.name ?? null,
      floor: r.features.filter(f => f.item?.name === 'rope').map(f => [f.x, f.y, f.item.gainKey, f.item.uses]),
      selected: g.page && view(g).event.options[g.page.cursor]?.label,
    };
  });
}

async function reachFirstBackpack(page, revision) {
  await oldClient(page, revision);
  const journey = await openJourneySetup(page);
  await page.evaluate(async journey => {
    const { newGame, act, view } = await import('./astra/game.js');
    const { openSave } = await import('./astra/save.js');
    const { journeyTokens, journeyAction } = await import(journey);
    const g = newGame({ seed: 27 });
    for (const token of journeyTokens(27)) {
      act(g, journeyAction(token, token.startsWith('[') && view(g).event));
      if (g.items.some(it => it.name === 'backpack')) break;
    }
    while (g.page) act(g, { type: 'back' });
    await (await openSave(indexedDB, sessionStorage)).start(g);
  }, journey);
  await page.goto('/');
}

for (const pendingDrop of [false, true]) {
  test('a V42 strapped rope retains its ' + (pendingDrop ? 'accepted drop' : 'Back cursor and can be taken out'), async ({ page, context }) => {
    await reachFirstBackpack(page, v21);
    await openTile(page, 'you', 'inventory');
    await choose(page, 'backpack');
    await choose(page, 'put a thing in');
    await choose(page, 'rope');
    await choose(page, 'rope');
    await expect(event(page).getByRole('button', { name: 'take out' })).toHaveCount(0);
    await page.waitForFunction(() => !window.__likelike.renderer.busy());
    await page.keyboard.press('ArrowDown');
    await expect(event(page).locator('button.cursor')).toHaveAccessibleName('drop');
    await page.keyboard.press('ArrowDown');
    const start = await strappedRope(page);
    expect(start).toMatchObject({ area: [3, 3, 4, 2], turn: 89, rope: ['item-4', 5, 'strap'], hand: null, pack: 'worn', selected: 'back' });
    await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
    let accepted;
    if (pendingDrop) {
      const holder = await context.newPage();
      await holdDatabase(holder);
      await choose(page, 'drop');
      accepted = await strappedRope(page);
      expect(accepted.floor).toEqual([[4, 2, 'item-4', 5]]);
      const journal = await pendingJournal(page);
      expect(journal.choiceFormat).toBe(12);
      expect(journal.actions.at(-1).choice.label).toBe('drop');
      await page.close();
      await holder.evaluate(() => window.releaseGameStore());
    } else await page.close();

    const current = await context.newPage();
    await current.goto('/');
    await current.waitForFunction(() => !!window.__likelike);
    if (pendingDrop) {
      expect(await strappedRope(current)).toEqual(accepted);
      return;
    }
    expect(await strappedRope(current)).toEqual(start);
    await choose(current, 'take out');
    expect(await strappedRope(current)).toMatchObject({ rope: ['item-4', 5, 'hand'], turn: 90, pack: 'worn' });
    await choose(current, 'back');
    await choose(current, 'put a thing in');
    await choose(current, 'rope');
    expect(await strappedRope(current)).toMatchObject({ rope: ['item-4', 5, 'strap'], turn: 91, hand: null, floor: [] });
    for (let i = 0; i < 2; i++) await choose(current, 'back');
    await openTile(current, 'chest', 'chest');
    await choose(current, 'torch');
    await choose(current, 'back');
    await openTile(current, 'you', 'inventory');
    await choose(current, 'rope');
    expect(await strappedRope(current)).toMatchObject({ rope: ['item-4', 5, 'strap'], hand: 'torch' });
    await expect(event(current).getByRole('button', { name: 'take out' })).toHaveCount(0);
  });
}

test('a V44 torch keeps the turn of its accepted stow and charges a turn for its next one', async ({ page, context }) => {
  await reachFirstBackpack(page, v44);
  await openTile(page, 'you', 'inventory');
  for (const label of ['backpack', 'put a thing in', 'rope', 'back', 'back']) await choose(page, label);
  await openTile(page, 'chest', 'chest');
  for (const label of ['put items back', 'belt + holster', 'back', 'torch', 'back']) await choose(page, label);
  await openTile(page, 'you', 'inventory');
  await choose(page, 'torch');
  const state = tab => tab.evaluate(() => {
    const g = window.__likelike.game;
    const torch = g.items.find(it => it.name === 'torch');
    const pack = g.items.find(it => it.name === 'backpack');
    const rope = g.items.find(it => it.name === 'rope');
    return { turn: g.turn, torch: [torch.gainKey, torch.slot, torch.fuel],
      rope: [rope.gainKey, rope.slot, rope.uses], pack: [pack.gainKey, pack.slot], open: g.page?.item === torch };
  });
  const before = await state(page);
  expect(before).toMatchObject({ turn: 89, torch: ['item-25', 'hand', expect.any(Number)],
    pack: ['item-22', 'worn'], rope: ['item-4', 'strap', 5], open: true });
  await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
  const holder = await context.newPage();
  await holdDatabase(holder);
  await choose(page, 'unequip');
  const packed = { ...before, torch: [before.torch[0], 'pack', before.torch[2]] };
  expect(await state(page)).toEqual(packed);
  const journal = await pendingJournal(page);
  expect(journal.choiceFormat).toBe(13);
  expect(journal.actions.at(-1).choice.label).toBe('unequip');
  await page.close();
  await holder.evaluate(() => window.releaseGameStore());

  const current = await context.newPage();
  await current.goto('/');
  await current.waitForFunction(() => !!window.__likelike);
  expect(await state(current)).toEqual(packed);
  await choose(current, 'equip');
  expect(await state(current)).toEqual({ ...before, turn: 90 });
  await choose(current, 'unequip');
  expect(await state(current)).toEqual({ ...packed, turn: 91 });
});

test('a V44 jar keeps its accepted moths and the original row still takes those moths out', async ({ page, context }) => {
  await oldClient(page, v44);
  await page.clock.setFixedTime(new Date(812 * 2147483647 + 1357636743));
  await wake(page);
  await openTile(page, 'closet', 'closet');
  for (const label of ['pants', 'rope', 'search closet']) await choose(page, label);
  await openTile(page, 'closet', 'closet');
  await choose(page, 'gather poor moths');
  await openTile(page, 'hole', 'hole');
  await choose(page, 'climb down');
  await level(page, 1, 'soft grass');
  await page.locator('#map').getByLabel('east passage', { exact: true }).tap();
  await level(page, 1, 'lantern room');
  await openTile(page, 'chest', 'chest');
  await choose(page, 'jar');
  await choose(page, 'back');
  await openTile(page, 'you', 'inventory');
  await choose(page, 'jar');
  await choose(page, 'put a thing in');
  const state = tab => tab.evaluate(() => {
    const g = window.__likelike.game;
    const jar = g.items.find(it => it.name === 'jar');
    const moths = jar.specimen ?? jar.contents?.[0]?.item ?? g.items.find(it => it.name === 'poor moths');
    return { turn: g.turn, jar: jar.gainKey, moth: moths.gainKey, age: moths.age, dead: !!moths.dead,
      location: g.items.includes(moths) ? moths.slot : 'jar', open: g.page?.item === jar };
  });
  const before = await state(page);
  expect(before).toMatchObject({ turn: 12, age: 10, dead: false, location: 'pocket', open: false });
  await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
  const holder = await context.newPage();
  await holdDatabase(holder);
  await choose(page, 'poor moths');
  const accepted = await state(page);
  expect(accepted).toEqual({ ...before, location: 'jar', open: true });
  expect((await pendingJournal(page)).actions.at(-1).choice).toMatchObject({
    label: 'poor moths', key: before.moth,
  });
  await page.close();
  await holder.evaluate(() => window.releaseGameStore());

  const current = await context.newPage();
  await current.goto('/');
  await current.waitForFunction(() => !!window.__likelike);
  expect(await state(current)).toEqual(accepted);
  await expect(event(current)).toContainText('poor moths · living');
  await choose(current, 'poor moths');
  expect(await state(current)).toEqual({ ...before, turn: 13, age: 11, open: true });
  await choose(current, 'put a thing in');
  await choose(current, 'poor moths');
  expect(await state(current)).toEqual({ ...accepted, turn: 14, age: 12 });
  await expect(event(current).getByRole('button', { name: 'take poor moths' })).toBeVisible();
});

test('a V45 fishing line picked from the ten-item House of Dream chest is recovered from its pending row', async ({ page, context }) => {
  await oldClient(page, v45);
  const journey = await openJourneySetup(page);
  await page.evaluate(async journey => {
    const { act, newGame, view } = await import('./astra/game.js');
    const { openSave } = await import('./astra/save.js');
    const { expandJourney, journeyAction } = await import(journey);
    const g = newGame({ seed: 1360516139 });
    // From bed, descend through the lantern room into the workshop. Go south
    // around the floodgate and open the door into the House of Dream.
    const steps = [
      'next*4 [rise from your bed] [rise!] 31 [pants] [belt + holster] [rope] back 34 [climb down]',
      '63 33 [climb down] 36 03 30 03 36 36 [open door] 36 42',
    ];
    for (const token of expandJourney(steps)) {
      act(g, journeyAction(token, g.page && view(g).event));
      while (g.going) act(g, { type: 'continue' });
    }
    await (await openSave(indexedDB, sessionStorage)).start(g);
  }, journey);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__likelike);
  const stock = ['rope', 'satchel', 'can of beans', 'coat', 'bandage', 'can of fish', 'crackers', 'chocolate', 'chocolate', 'fishing line'];
  const chest = tab => tab.evaluate(() => {
    const { game: g, view } = window.__likelike;
    const chests = g.dungeon.levels[g.depth].rooms[g.room].features.filter(f => f.kind === 'chest');
    const rows = view(g).event?.options.map(option => option.label);
    return {
      turn: g.turn, position: [g.depth, g.room, g.x, g.y], target: g.page?.target,
      stock: chests.map(f => [f.x, f.y, f.items.map(it => it.name)]), rows,
      selected: rows?.[g.page.cursor],
      lines: g.items.filter(it => it.name === 'fishing line').map(it => [it.gainKey, it.slot]),
    };
  });
  expect(await chest(page)).toMatchObject({
    turn: 31, position: [2, 6, 3, 1], target: { x: 4, y: 2 },
    stock: [[4, 2, stock]], rows: [...stock, 'back'], lines: [],
  });
  for (let index = 1; index <= 8; index++) {
    await page.waitForFunction(() => !window.__likelike.renderer.busy());
    await page.keyboard.press('ArrowDown');
    await expect(event(page).locator('[data-choose="' + index + '"]')).toHaveClass(/cursor/);
  }
  expect(await chest(page)).toMatchObject({ selected: 'chocolate' });
  await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));

  const holder = await context.newPage();
  await holdDatabase(holder);
  await choose(page, 'fishing line');
  const accepted = await chest(page);
  expect(accepted).toMatchObject({
    turn: 31, selected: 'back', stock: [[4, 2, stock.slice(0, -1)]], lines: [['item-14', 'pocket']],
  });
  const journal = await pendingJournal(page);
  expect(journal.choiceFormat).toBe(14);
  const choice = journal.actions.at(-1).choice;
  expect(choice).toMatchObject({ label: 'fishing line', kind: 'item', ordinal: 0 });
  expect(choice.page.slice(0, 5)).toEqual(['feature', 2, 6, 4, 2]);
  await page.close();
  await holder.evaluate(() => window.releaseGameStore());

  const current = await context.newPage();
  await current.goto('/');
  await current.waitForFunction(() => !!window.__likelike);
  expect(await chest(current)).toEqual(accepted);
  await choose(current, 'back');
  await expect(event(current)).toBeHidden();
  await openTile(current, 'chest', 'chest');
  expect(await chest(current)).toEqual({ ...accepted, selected: 'rope' });
});

for (const pending of [false, true]) {
  test('a V46 equal-charge battery ' + (pending ? 'tap survives a closed writer' : 'cursor keeps the battery in hand'), async ({ page, context }) => {
    await oldClient(page, v46);
    const journey = await openJourneySetup(page);
    await page.evaluate(async ({ journey, route }) => {
      const { act, newGame, view } = await import('./astra/game.js');
      const { openSave } = await import('./astra/save.js');
      const { expandJourney, journeyAction } = await import(journey);
      const g = newGame({ seed: 27 });
      for (const token of expandJourney(route)) {
        act(g, journeyAction(token, g.page && view(g).event));
        while (g.going) act(g, { type: 'continue' });
      }
      await (await openSave(indexedDB, sessionStorage)).start(g);
    }, { journey, route: workshopBatteryRoute });
    await page.goto('/');
    await page.waitForFunction(() => !!window.__likelike);
    const stock = tab => tab.evaluate(() => {
      const { game: g } = window.__likelike;
      const machine = g.dungeon.levels[2].rooms[5].features.find(f => f.kind === 'squeezer');
      return {
        turn: g.turn, installed: machine.battery?.gainKey ?? null,
        carried: g.items.filter(it => it.kind === 'battery').map(it => [it.gainKey, it.slot, it.charges]),
      };
    });
    const pair = { turn: 49, installed: null, carried: [['item-17', 'pack', 3], ['item-8', 'hand', 3]] };
    const installed = { turn: 50, installed: 'item-8', carried: [['item-17', 'pack', 3]] };
    expect(await stock(page)).toEqual(pair);
    await page.locator('#map [data-cell="19"]').tap();
    const duplicates = event(page).getByRole('button', { name: 'insert battery · 3/8', exact: true });
    await expect(duplicates).toHaveCount(2);
    const index = Number(await duplicates.nth(1).getAttribute('data-choose'));
    for (let n = 0; n < index; n++) {
      await page.waitForFunction(() => !window.__likelike.renderer.busy());
      await page.keyboard.press('ArrowDown');
    }
    await expect(duplicates.nth(1)).toHaveClass(/cursor/);
    await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
    if (pending) {
      const holder = await context.newPage();
      await holdDatabase(holder);
      await duplicates.nth(1).tap();
      expect(await stock(page)).toEqual(installed);
      const journal = await pendingJournal(page);
      expect(journal.choiceFormat).toBe(15);
      expect(journal.actions.at(-1).choice).toMatchObject({ label: 'insert battery · 3/8', count: 2, ordinal: 1 });
      await page.close();
      await holder.evaluate(() => window.releaseGameStore());
    } else await page.close();

    const current = await context.newPage();
    await current.goto('/');
    await current.waitForFunction(() => !!window.__likelike);
    if (!pending) {
      expect(await stock(current)).toEqual(pair);
      const hand = event(current).getByRole('button', { name: 'insert battery · 3/8 · in hand', exact: true });
      await expect(hand).toHaveClass(/cursor/);
      await expect(event(current).getByRole('button', { name: 'insert battery · 3/8 · in pack', exact: true })).toBeVisible();
      await hand.tap();
    }
    expect(await stock(current)).toEqual(installed);
    await current.reload();
    await current.waitForFunction(() => !!window.__likelike);
    expect(await stock(current)).toEqual(installed);
    if (pending) {
      await current.locator('#map [data-cell="19"]').tap();
      await choose(current, 'take battery · 3/8');
      expect(await stock(current)).toEqual({ ...pair, turn: 51 });
      await current.locator('#btn-act').tap();
      await choose(current, 'insert battery · 3/8 · in pack');
      expect(await stock(current)).toEqual({ turn: 52, installed: 'item-17', carried: [['item-8', 'hand', 3]] });
    }
  });
}
