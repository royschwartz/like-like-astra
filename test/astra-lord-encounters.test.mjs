import assert from 'node:assert/strict';
import test from 'node:test';
import { baseStat, bodyStats, effectiveWill, incomingHitChance, outgoingDamage, stepTime } from '../astra/resources-body.js';
import { recognizeNearby } from '../astra/life-watch.js';
import { act, newGame, view } from '../astra/game.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { journeyAction, journeyTokens } from './fixtures/astra-journeys.js';

function play(g, token) {
  const event = token.startsWith('[') ? view(g).event : null;
  const events = act(g, journeyAction(token, event));
  assert.ok(!events.some((e) => e.type === 'death'), 'death after ' + token);
}

function steps(g, sequence) {
  for (const [, token, repetitions] of sequence.matchAll(/(\[[^\]]+\]|[^\s*]+)(?:\*(\d+))?/g))
    for (let i = 0; i < Number(repetitions ?? 1); i++) play(g, token);
}

function reachDomain(depth = 11, format = 20) {
  const g = newGame({ seed: 27 });
  return withLegacyRules(g, format, () => {
    for (const token of journeyTokens(27, format)) {
      play(g, token);
      if (g.depth === depth) return g;
    }
    throw Error('the journey never reached level ' + depth);
  });
}

const lines = (g) => view(g).event.lines.map((l) => l.text);

test('The Guide buys a carried rope, sells true directions and names, and remembers a second touch', () => {
  const g = reachDomain(),
    guide = g.lords[1];
  steps(g, '41 wait*12 42');
  assert.ok(lines(g).includes('the goods are laid out'));
  assert.ok(lines(g).includes('answers cost love'));
  const purse = g.love;
  steps(g, '[ask what it wants]');
  assert.ok(lines(g).includes('payment'));
  assert.equal(g.love, purse - 1);
  steps(g, 'back 42 [sell rope · 3 love]');
  assert.equal(g.love, purse + 2);
  assert.equal(guide.bought[0].name, 'rope');
  assert.equal(
    g.items.some((it) => it.name === 'rope'),
    false,
  );
  steps(g, '42 [ask the ways down · 1 love]');
  assert.deepEqual(guide.answer, ['northwest · hole', 'east · tower', 'southeast · hole']);
  steps(g, '42 [ask who rules here · 2 love]');
  assert.deepEqual(
    guide.answer,
    g.lords.map((l) => l.name),
  );
  assert.ok(g.lords.every((l) => l.known));
  steps(g, '42 [accept its touch · 3 love]');
  assert.ok(g.effects.unnoticed.left > 0);
  steps(g, '42 [accept its touch · 3 love]');
  assert.ok(g.effects.poisoned.left > 0);
  assert.equal(g.love, purse - 7);
});

test('The waking Lantern sells a map that can be read again and a real cold flame', () => {
  const g = reachDomain();
  steps(g, '41 wait*12 w n 44 53 e*6 22 31 n*2 33 [wake] 33');
  const purse = g.love;
  assert.ok(lines(g).includes('the light falls on what you carry'));
  steps(g, '[ask for a map · 4 love]');
  const afterMap = g.love;
  assert.ok(afterMap === purse - 4 || afterMap === purse - 5);
  assert.ok(g.log.some((line) => line.text === 'love −4'));
  const mapped = [...g.lordMaps[11]];
  assert.equal(mapped.length, 9);
  assert.ok(mapped.every((r) => lines(g).includes(r)));
  steps(g, 'back 33 [read the map]');
  assert.equal(g.love, afterMap);
  assert.ok(mapped.every((r) => lines(g).includes(r)));
  steps(g, 'back 33 [take cold flame · 3 love]');
  assert.equal(g.items.find((it) => it.name === 'cold flame')?.fuel, 500);
  assert.ok(g.love === afterMap - 3 || g.love === afterMap - 4);
  assert.ok(g.log.some((line) => line.text === 'love −3'));
});

test('The Tree can be declined at its roots; fruit feeds, taints and opens the west passage', () => {
  const g = reachDomain();
  steps(g, 's wait*12 e 22 e*2 53 e n [climb down] e 33 [ask what it wants]');
  assert.ok(lines(g).includes('to feed'));
  steps(g, 'back 13 wait*12 inventory [can of fish] [eat can of fish] w');
  assert.equal(g.page.id, 'roots');
  assert.ok(lines(g).includes('roots stretch across the passage'));
  const purse = g.love,
    turn = g.turn,
    before = g.residue[1];
  steps(g, 'back');
  assert.deepEqual([g.depth, g.room, g.x, g.y, g.turn, g.love], [12, 8, 1, 3, turn, purse]);
  steps(g, 'w [eat its fruit]');
  assert.equal(g.love, purse);
  assert.ok(g.effects.fed.left > 0);
  assert.ok(g.residue[1] >= before + 5);
  assert.ok(g.lords[2].passUntil > g.turn);
  steps(g, 'w');
  assert.deepEqual([g.depth, g.room, g.x, g.y], [12, 7, 5, 3]);
  assert.equal(g.lords[2].hostile, false);
  steps(g, 'wait*50');
  assert.equal(g.love, purse - 1);
  steps(g, 'e e 33 [eat its fruit]');
  assert.ok(g.effects.swallowed.left > 0);
  const square = [g.x, g.y];
  steps(g, 'w');
  assert.deepEqual([g.x, g.y], square);
  assert.equal(g.love, purse - 2);
  for (let turn = 0; turn < 100 && !g.ended; turn++) act(g, { type: 'wait' });
  assert.equal(g.ended, 'lost');
  assert.equal(g.love, 0);
  assert.deepEqual(g.crowns, [false, false, false]);
  assert.ok(lines(g).includes('game over'));
  steps(g, '[restart]');
  assert.equal(g.page.id, 'waking');
});

test('The Guide pays for pocket goods and keeps a loaded pack intact until its remains are searched', () => {
  const g = reachDomain(), guide = g.lords[1];
  const carried = (name) => g.items.find((it) => it.name === name);
  const options = () => view(g).event.options.map((it) => it.label);
  const contents = (it) => it.contents.map((entry) => entry.item);
  const fish = carried('can of fish'), pack = carried('backpack'), staff = carried('deep green staff');
  const purse = g.love;
  steps(g, '41 wait*12 42 [sell a thing]');
  assert.ok(!options().some((label) => label.includes('pants') || label.includes('steel shield')));
  assert.equal(view(g).event.options.find((it) => it.label.includes('can of fish')).place, 'in pocket');
  steps(g, '[sell can of fish · 2 love]');
  assert.equal(g.love, purse + 2);
  assert.ok(!g.items.includes(fish));
  assert.ok(guide.bought.includes(fish));
  steps(g, '42 [sell rope · 3 love] 42 [take large backpack · 10 love] inventory [large backpack] [put on] back*2');
  steps(g, '42 [take rag · 2 love]');
  const rag = carried('rag'), key = rag.gainKey;
  const ragLink = () => view(g).log.find((line) => line.link?.key === key)?.link;
  steps(g, 'inventory [backpack] [jaw trap] [light yellow sword] [put a thing in] [rag] back*2');
  assert.deepEqual(contents(pack), [staff, rag]);
  assert.equal(ragLink()?.held, true);
  act(g, { type: 'gained', key });
  assert.equal(g.page.item, pack);
  steps(g, 'back 42 [sell a thing] [offer backpack with contents]');
  assert.ok(lines(g).includes('the contents go with it'));
  assert.ok(lines(g).includes('rag'));
  assert.ok(lines(g).includes('deep green staff'));
  const offer = 'sell backpack with contents · 3 love';
  assert.ok(options().includes(offer));
  const quoted = [g.turn, g.love];
  steps(g, 'back');
  assert.deepEqual([g.turn, g.love], quoted);
  steps(g, '[offer backpack with contents] [' + offer + ']');
  assert.equal(g.love, quoted[1] + 3);
  assert.equal(ragLink()?.held, false);
  act(g, { type: 'gained', key });
  assert.equal(g.page, null);
  assert.ok(!g.items.includes(pack));
  assert.ok(guide.bought.includes(pack));
  assert.deepEqual(contents(pack), [staff, rag]);

  steps(g, '31 n');
  assert.equal(g.room, 3);
  steps(g, 's 42');
  assert.equal(g.room, 6);
  assert.ok(!options().some((o) => o.startsWith('take rag') || o.startsWith('take large backpack')));
  steps(g, 'back inventory [flesh mace] [equip] back*2 wait*24 42 [set jaw trap] 42*3');
  assert.equal(guide.hp, 0);
  const remains = g.dungeon.levels[11].rooms[6].features.find((f) => f.kind === 'lordRemains');
  assert.deepEqual(guide.bought, []);
  assert.equal(remains.items.filter((it) => it === pack).length, 1);
  steps(g, 'abilities [search the remains]');
  assert.ok(lines(g).includes('remains of the impersonal guide'));
  steps(g, 'back*2 42 [backpack] back');
  assert.ok(g.items.includes(pack));
  assert.ok(!remains.items.includes(pack));
  assert.deepEqual(contents(pack), [staff, rag]);
  assert.equal(ragLink()?.held, true);
  act(g, { type: 'gained', key });
  assert.equal(g.page.item, pack);
});

test('a flesh dose steeped with a nightmare stone prevents the Guide from paying for goods or a stat', () => {
  for (const format of [19, 20]) {
    const g = reachDomain(3, format);
    withLegacyRules(g, format, () => visitGuideWithDose(g, format));
  }
});

function visitGuideWithDose(g, format) {
  steps(g, 'n*2 41 [backpack] back 33 s*3 e 52 43 e*2 abilities [take ditimo] 22 31 n [clear rubble] wait*13 n e 54 n*2 e 22 31 n e 54 63 abilities [descend]');
  steps(g, 'wait*6 22 e*2 53 e*2 34 45 [climb down]');
  steps(g, '34 43 [steel shield] back inventory [steel shield] [put on] back*2 s*2 e 52 s wait*12 e 22 31 [vial] back s wait*33 14 [put in hopper] [ditimo] [squeeze to liquid] [vial]');
  const vial = g.items.find((it) => it.name === 'vial');
  assert.equal(vial.doses[0].color, 'flesh');
  steps(g, '34 w 13 w*2 44 35 s e*2 [climb down] s*2 e s [climb down] wait*10 23 32 n*3 44 e 63 abilities [descend]');
  steps(g, '22 e abilities [take rope] e 53 e abilities [take rope] e abilities [take rope] 34 abilities [take rope]');
  steps(g, 's wait*12 s 22 [climb down · slope] 13 w 42 31 n*7 33 e*3 n 21');
  if (format >= 20) steps(g, 'wait*3');
  steps(g, 'e [climb down]');
  steps(g, 'e 52 wait*12 s e n 21 e abilities [take nightmare stone] inventory [vial] [steep nightmare stone] wait*6 inventory [can of fish] [eat can of fish] w 12 s 24');
  const rope = g.items.find((it) => it.kind === 'rope');
  assert.ok(rope);
  steps(g, '[climb down]');
  const landing = g.dungeon.levels[g.depth].rooms[g.room];
  if (format === 19) {
    assert.ok(landing.features.some((f) => f.x === g.x && f.y === g.y && f.item === rope));
    assert.equal(rope.wear, 3);
    steps(g, 'abilities [take rope]');
  } else {
    assert.deepEqual([rope.slot, rope.wear, rope.uses], ['hand', 0, 1]);
  }
  assert.ok(g.items.includes(rope));
  assert.ok(!landing.features.some((f) => f.item === rope));
  assert.ok(g.items.includes(vial));
  assert.equal(vial.stone.name, 'nightmare stone');
  steps(g, '35 s 22 13 w*2 wait*12 w*4 44 35 s inventory [vial] [drink flesh]');
  assert.ok(g.effects.repressed.left > 0);
  const purse = g.love;
  for (const bargain of ['sell a thing', 'sell a point']) {
    steps(g, '32 [' + bargain + ']');
    assert.ok(lines(g).includes('repressed · you cannot receive love'));
    assert.deepEqual(view(g).event.options.map((o) => o.label), ['back']);
    steps(g, 'back*2');
  }
  assert.ok(g.items.includes(rope));
  assert.deepEqual(g.lords[1].bought ?? [], []);
  assert.equal(g.love, purse);
  const price = format === 19 ? 1 : 3;
  steps(g, 'wait*99 32 [sell rope · ' + price + ' love]');
  assert.equal(g.lords[1].bought.length, 1);
  assert.equal(g.lords[1].bought[0], rope);
  assert.ok(!g.items.includes(rope));
  assert.equal(g.love, purse + price);
}

test('each stat has a permanent price and a consequence, and the Guide leaves the final point alone', () => {
  const g = reachDomain(), purse = g.love;
  steps(g, '41 wait*12 42 [sell a point]');
  assert.deepEqual(view(g).event.options.map((it) => it.label), [...bodyStats, 'back']);
  const turn = g.turn;
  steps(g, '[strength] back');
  assert.deepEqual([g.turn, g.love, baseStat(g, 'strength')], [turn, purse, 10]);
  for (const stat of bodyStats) {
    if (stat !== 'strength') steps(g, '42 [sell a point]');
    play(g, '[' + stat + ']');
    assert.ok(lines(g).includes('one point of ' + stat + ' is lost for good'));
    play(g, '[sell one point of ' + stat + ' · 8 love]');
    assert.equal(baseStat(g, stat), 9);
  }
  assert.equal(g.love, purse + 32);
  assert.equal(effectiveWill(g), effectiveWill({ ...g, will: 10 }) - 1);
  assert.equal(incomingHitChance(g, 60), 0.65);
  assert.equal(outgoingDamage({ ...g, energy: 8 }, 8), 7);
  assert.equal(stepTime({ ...g, groundSteps: 9 }), stepTime({ ...g, groundSteps: 9, speed: 10 }) + 1);
  const animal = g.dungeon.levels[9].animals[0], observer = { ...g, x: animal.x + 2, y: animal.y, animalNames: {} };
  const light = Array(49).fill(true);
  recognizeNearby(observer, { animals: [animal] }, light, light);
  assert.equal(observer.animalNames[animal.name], undefined);
  observer.x--;
  recognizeNearby(observer, { animals: [animal] }, light, light);
  assert.equal(observer.animalNames[animal.name], true);

  for (let n = 9; n > 1; n--)
    steps(g, '42 [sell a point] [will] [sell one point of will · 8 love]');
  const paid = g.love;
  steps(g, '42 [sell a point] [will]');
  assert.ok(lines(g).includes('the guide will not take your last point'));
  assert.deepEqual(view(g).event.options.map((it) => it.label), ['back']);
  assert.deepEqual([g.love, g.will], [paid, 1]);
});

test('the price of a stat stays paid after the dark dog kills the player and the player returns', () => {
  const g = reachDomain(9);
  steps(g, '13 w 42 31 n 44 53 e [raise bars] wait*16 e wait*22 inventory [can of fish] [eat can of fish] abilities [sleep]');
  assert.equal(g.bed.depth, 9);
  steps(g, 'w 42 31 n*2 44 53 e n 21 e [climb down] e 52 s e 24 [climb down] 35 s 22 13 w*5 wait*12 w 44 35 s 32');
  const guide = g.page.entity;
  steps(g, '[sell a point] [will] [sell one point of will · 8 love]');
  assert.deepEqual([g.will, g.love], [9, 18]);
  steps(g, '42 53 e 24 e 44 [strike]');
  let died = false;
  for (let n = 0; n < 8; n++) died ||= act(g, { type: 'wait' }).some((e) => e.type === 'death');
  assert.ok(died);
  assert.deepEqual([g.depth, g.room, g.will, g.love], [9, 4, 9, 17]);
  steps(g, 'wait*60 w 42 31 n*2 44 53 e n 21 e [climb down] e 52 s e 24 [jump down] 35 s 22 13 wait*12 w*6 44 35 s 32');
  assert.equal(g.page.entity, guide);
  steps(g, '[sell a point] [will] [sell one point of will · 8 love]');
  assert.deepEqual([g.will, g.love], [8, 25]);
});
