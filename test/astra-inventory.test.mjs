import test from 'node:test';
import assert from 'node:assert/strict';
import { withLegacyRules } from '../astra/save-legacy.js';
import { TEXT } from '../src/text.js';
import { act, newGame, view } from '../astra/game.js';
import { aimActions, release } from '../astra/missiles.js';
import {
  intoContainer,
  fromContainer,
  dropAction,
  collectGround,
  takeItem,
  loose,
  readyActions,
} from '../astra/resources-carry.js';
import { newItem } from '../astra/resources-catalog.js';
import { materials } from '../astra/resources-matter.js';
import { makeRng } from '../src/rng.js';

function start() {
  return newGame({ seed: 14, opening: false });
}
const event = (g) => view(g).event;
function choose(g, label) {
  const options = event(g).options;
  const i = options.findIndex((o) => o.label === label);
  assert.ok(i >= 0, label + ' missing from ' + options.map((o) => o.label));
  act(g, { type: 'choose', index: i });
}
function operate(options, label) {
  const a = options.find((o) => o.label === label);
  assert.ok(a, label);
  return a.run();
}
const room = (g) => g.dungeon.levels[g.depth].rooms[g.room];
const walking = (g, x, y) => {
  act(g, { type: 'travel', x, y });
  for (let i = 0; g.going && i < 15; i++) act(g, { type: 'continue' });
};
test('only the held dry light offers ignition, and lighting identifies it in the inventory', () => {
  const g = start();
  const held = newItem('torch', { slot: 'hand' });
  const spare = newItem('torch', { slot: 'holster' });
  g.items = [held, spare, newItem('belt + holster', { slot: 'worn' })];
  const options = () => event(g).options.map((option) => option.label);
  act(g, { type: 'menu', id: 'inv' });
  act(g, { type: 'choose', index: 1 });
  assert.ok(!options().includes('light it'));
  choose(g, 'back');
  choose(g, 'torch');
  held.dampUntil = g.turn + 5;
  assert.ok(!options().includes('light it'));
  delete held.dampUntil;
  const turn = g.turn;
  const sparks = act(g, { type: 'choose', index: options().indexOf('light it') });
  assert.ok(sparks.some((e) => e.type === 'light'));
  assert.equal(g.turn, turn + 1);
  assert.equal(event(g), null);
  act(g, { type: 'menu', id: 'inv' });
  assert.deepEqual(event(g).options.slice(0, 2).map((o) => o.place), ['in hand, lit', 'in holster']);
});
test('filling a lamp from its own page uses the last oil on that lamp alone', () => {
  const g = start();
  const first = newItem('safety lamp', { slot: 'hand', fuel: 1 });
  const second = newItem('safety lamp', { slot: 'holster', fuel: 2 });
  const oil = newItem('lamp oil', { slot: 'pocket', uses: 1 });
  g.items = [first, second, oil, newItem('belt + holster', { slot: 'worn' })];
  act(g, { type: 'menu', id: 'inv' });
  act(g, { type: 'choose', index: 1 });
  choose(g, 'fill it');
  assert.equal(g.page.item, second);
  assert.equal(second.fuel, 400);
  assert.equal(first.fuel, 1);
  assert.equal(g.turn, 2);
  assert.ok(!g.items.includes(oil));
  assert.ok(!event(g).options.some((o) => o.label === 'fill it'));
});

test('dry glass scatters distinct contents onto recoverable ground beside a crowded kitchen table', () => {
  const g = start();
  Object.assign(g, { depth: 1, room: 3, x: 3, y: 2 });
  const kitchen = room(g);
  const key = newItem('golden key');
  const rag = newItem('rag');
  const stone = { ...materials['moon stone'] };
  const jar = newItem('jar', { stone, contents: [{ item: key }, { item: rag }] });
  for (const it of [newItem('pants'), newItem('backpack'), jar]) assert.ok(takeItem(g, it));
  const occupied = [[5, 2], [4, 3], [3, 2]].map(([x, y]) => {
    const item = newItem('pills', { uses: 1 });
    kitchen.features.push({ kind: 'item', name: item.name, item, x, y });
    return item;
  });
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'jar');
  choose(g, 'throw');
  walking(g, 4, 2);
  assert.equal(jar.wear, 3);
  const locate = (it) => kitchen.features.find((f) => f.item === it);
  const objects = [jar, key, rag, stone, ...occupied];
  const squares = objects.map(locate);
  assert.ok(squares.every(Boolean));
  assert.equal(new Set(squares.map((f) => f.y * 7 + f.x)).size, objects.length);
  const table = kitchen.features.find((f) => f.kind === 'table');
  assert.ok(squares.every((f) => f.x !== table.x || f.y !== table.y));
  for (const it of objects) {
    const f = locate(it);
    if (f) {
      // Re-enter if the last untouched item is underfoot.
      if (g.x === f.x && g.y === f.y) walking(g, 4, 2);
      // A different pickup on the way can stop automatic travel.
      for (let n = 0; locate(it) && n < 5; n++) walking(g, f.x, f.y);
    }
    assert.ok(g.items.includes(it), it.name);
    assert.ok(!locate(it));
  }
});

test('a filled vial cast down the bedroom hole leaves its fitting and broken glass below a crowded landing', () => {
  const g = start();
  const hole = room(g).features.find((f) => f.kind === 'hole');
  const lower = g.dungeon.levels[hole.to.depth].rooms[hole.to.room];
  const stone = { ...materials['moon stone'] };
  const vial = newItem('vial', { stone, doses: [{ color: 'white', weight: 3, source: 'white petals' }] });
  const waiting = newItem('golden key');
  lower.features.push({ kind: 'item', name: waiting.name, item: waiting, x: hole.to.x, y: hole.to.y });
  for (const it of [newItem('pants'), newItem('backpack'), newItem('rope'), vial]) assert.ok(takeItem(g, it));
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'vial');
  choose(g, 'throw');
  walking(g, hole.x, hole.y);
  assert.ok(lower.features.some((f) => f.kind === 'pool' && f.x === hole.to.x && f.y === hole.to.y));
  const pieces = [stone, vial, waiting];
  const landed = pieces.map((it) => lower.features.filter((f) => f.item === it));
  assert.ok(landed.every((features) => features.length === 1));
  assert.equal(new Set(landed.map(([f]) => f.y * 7 + f.x)).size, pieces.length);
  assert.equal(vial.wear, 3);
  assert.equal(vial.stone, undefined);
  walking(g, hole.x, hole.y);
  choose(g, 'climb down');
  assert.equal(g.depth, hole.to.depth);
  for (const [i, it] of pieces.entries()) {
    if (!g.items.includes(it)) walking(g, landed[i][0].x, landed[i][0].y);
    assert.ok(g.items.includes(it), it.name);
  }
});
test('the gain link follows a magic stone inside a vial, box, pouch and sack', () => {
  const g = start();
  const stone = { ...materials['moon stone'] };
  const vial = newItem('vial');
  for (const it of [
    newItem('pants'),
    newItem('backpack'),
    newItem('sack'),
    newItem('pouch'),
    newItem('box'),
    vial,
    stone,
  ])
    assert.ok(takeItem(g, it));
  const gainKey = stone.gainKey;
  function open(name) {
    for (let n = 0; n < 10 && event(g); n++) act(g, { type: 'back' });
    act(g, { type: 'menu', id: 'inv' });
    choose(g, name);
  }
  function gained() {
    while (event(g)) act(g, { type: 'back' });
    const message = view(g).log.find((l) => l.link?.key === gainKey);
    assert.ok(message.link.held);
    act(g, { type: 'gained', key: gainKey });
    return g.page.item;
  }
  open('vial');
  choose(g, 'steep moon stone');
  assert.equal(gained(), vial);
  for (const [holder, name] of [
    ['box', 'vial'],
    ['pouch', 'box'],
    ['sack', 'pouch'],
  ]) {
    open(holder);
    choose(g, 'put a thing in');
    choose(g, name);
    assert.equal(gained().name, holder);
  }
  Object.assign(g, { depth: 1, room: 2, x: 4, y: 3 });
  choose(g, 'drop');
  const link = () => view(g).log.find(line => line.link?.key === gainKey).link;
  assert.equal(link().held, false);
  walking(g, 5, 3);
  walking(g, 6, 3);
  assert.equal(g.depth, 2);
  assert.equal(link().held, false);
  walking(g, 0, 3);
  walking(g, 4, 3);
  assert.equal(link().held, true);
  g.hp = 1;
  g.poisonTurns = 11;
  g.effects.poisoned = { left: 30, power: 1 };
  act(g, { type: 'wait' });
  assert.equal(g.depth, 0);
  assert.equal(gained().name, 'sack');
  for (const [holder, name] of [
    ['sack', 'pouch'],
    ['pouch', 'box'],
    ['box', 'vial'],
  ]) {
    open(holder);
    choose(g, name);
    assert.equal(gained().name, name);
  }
  choose(g, 'take moon stone');
  assert.equal(gained(), stone);
  assert.equal(vial.stone, undefined);
});
test('a stone stays in a held vial and explains the refusal until there is a pocket', () => {
  const g = start(),
    stone = { ...materials['wine stone'] },
    vial = newItem('vial', { stone });
  takeItem(g, vial);
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'vial');
  choose(g, 'take wine stone');
  assert.equal(event(g).lines.at(-1).text, TEXT.log.handsFull);
  assert.equal(vial.stone, stone);
  takeItem(g, newItem('pants'));
  choose(g, 'take wine stone');
  assert.equal(stone.slot, 'pocket');
  assert.equal(vial.stone, undefined);
});
test('a staff that breaks on a lord during a throw reports its condition at impact', () => {
  const g = start(),
    lord = g.lords[0],
    weapon = newItem('deep green staff', { wear: 2 });
  Object.assign(g, { depth: lord.depth, room: lord.room, x: lord.x - 1, y: lord.y });
  g.lordRng = makeRng(7);
  g.rng = makeRng(1); // no extra wear from landing
  takeItem(g, weapon);
  operate(aimActions(g, weapon), 'throw');
  release(g, lord);
  assert.equal(weapon.wear, 3);
  assert.ok(g.log.some((l) => l.text === TEXT.log.breaks(weapon.name, 'broken')));
  assert.ok(room(g).features.some((f) => f.item === weapon));
});
test('a tower stair and a passage stop an aimed spear on the last interior square', () => {
  for (const [depth, id, fromX, endX, thresholdX] of [
    [1, 2, 4, 5, 6],
    [2, 0, 2, 1, 0],
    [1, 4, 4, 5, 6],
  ]) {
    const g = start();
    Object.assign(g, { depth, room: id, x: fromX, y: 3 });
    const spear = newItem('wooden spear');
    assert.ok(takeItem(g, spear));
    act(g, { type: 'menu', id: 'inv' });
    choose(g, 'wooden spear');
    choose(g, 'throw');
    const events = act(g, { type: 'travel', x: thresholdX, y: 3 });
    assert.ok(events.some((e) => e.type === 'throw' && e.x === endX && e.y === 3));
    const ground = room(g).features.find((f) => f.item === spear);
    assert.deepEqual([ground.x, ground.y], [endX, 3]);
    walking(g, endX, 3);
    assert.equal(spear.slot, 'hand');
    walking(g, thresholdX, 3);
    assert.ok(g.depth !== depth || g.room !== id);
  }
});

test('both cold bedroom lamps and a cold cave lamp need a dry match to light the held torch', () => {
  for (const [depth, id] of [
    [0, 0],
    [1, 2],
  ]) {
    const g = start();
    Object.assign(g, { depth, room: id, x: 1, y: depth ? 2 : 3 });
    const torch = newItem('torch', { slot: 'hand' });
    g.items = [torch];
    const lanterns = room(g).lights;
    for (const sconce of lanterns) {
      g.x = sconce.x === 0 ? 1 : 5;
      act(g, { type: 'menu', id: 'act' });
      choose(g, 'put out lantern');
      assert.equal(sconce.radius, 0);
    }
    function canLight() {
      act(g, { type: 'menu', id: 'act' });
      return event(g).options.some((o) => o.label === 'light torch');
    }
    assert.equal(canLight(), false);
    act(g, { type: 'back' });
    const matches = newItem('matches', { uses: 2, slot: 'pocket' });
    g.items.push(matches);
    assert.equal(canLight(), true);
    choose(g, 'light torch');
    assert.equal(torch.lit, true);
    assert.equal(matches.uses, 1);
    act(g, { type: 'menu', id: 'act' });
    choose(g, 'light lantern');
    act(g, { type: 'menu', id: 'inv' });
    choose(g, 'torch');
    choose(g, 'put out torch');
    assert.equal(torch.lit, false);
    assert.equal(canLight(), true);
    choose(g, 'light torch');
    assert.equal(matches.uses, 1);
  }
});
test('chest rows transfer the very item, exchange a full hand and remember the parent after put back', () => {
  const g = start();
  walking(g, 5, 2);
  const chest = room(g).features.find((f) => f.kind === 'chest');
  const dagger = chest.items.find((i) => i.name === 'dagger'),
    spear = chest.items.find((i) => i.name === 'wooden spear');
  assert.equal(view(g).event.id, 'chest');
  const turn = g.turn;
  choose(g, 'dagger');
  const gain = g.log.at(-1);
  assert.equal(gain.text, TEXT.log.take('dagger'));
  assert.equal(view(g).log.find((l) => l.id === gain.id).link.held, true);
  assert.equal(g.items[0], dagger);
  choose(g, 'wooden spear');
  assert.equal(g.items[0], spear);
  assert.equal(chest.items[0], dagger);
  assert.equal(view(g).log.find((l) => l.id === gain.id).link.held, false);
  choose(g, TEXT.menu.putBack);
  assert.equal(event(g).lines[1].text, TEXT.menu.putWhich);
  assert.equal(event(g).options[0].place, 'in hand');
  choose(g, 'wooden spear');
  assert.equal(event(g).id, 'putBack');
  assert.equal(chest.items.at(-1), spear);
  choose(g, 'back');
  choose(g, 'dagger');
  choose(g, 'back');
  act(g, { type: 'gained', key: gain.item });
  assert.equal(event(g).id, 'item');
  assert.deepEqual(
    event(g).lines.map((l) => l.text),
    ['dagger', 'in hand', TEXT.slot.dagger, 'fair condition'],
  );
  assert.equal(event(g).lines[1].bracket, true);
  assert.equal(g.turn, turn);
});
test('an oversized chest keeps every old item and permits a full-hand exchange, then accepts deposits up to eight', () => {
  const rules = {};
  const g = withLegacyRules(rules, 14, () => newGame({ seed: 14, opening: false }, rules));
  Object.assign(g, { depth: 2, room: 6, x: 3, y: 2 });
  const chest = room(g).features.find((f) => f.kind === 'chest');
  const original = chest.items.slice();
  assert.equal(original.length, 10);
  const spare = newItem('wooden spear');
  assert.ok(takeItem(g, spare));
  walking(g, chest.x, chest.y);
  const has = (label) => event(g).options.some((option) => option.label === label);
  assert.ok(!has(TEXT.menu.putBack));
  assert.ok(event(g).lines.some((line) => line.text === 'the chest is full'));
  choose(g, 'rope');
  assert.equal(chest.items.length, 10);
  assert.equal(chest.items[0], spare);
  assert.ok(original.every((item) => chest.items.includes(item) || g.items.includes(item)));
  assert.ok(takeItem(g, newItem('pants')));
  for (const label of ['chocolate', 'chocolate', 'bandage']) choose(g, label);
  assert.equal(chest.items.length, 7);
  choose(g, TEXT.menu.putBack);
  choose(g, 'chocolate');
  assert.equal(chest.items.length, 8);
  assert.deepEqual(event(g).options.map((o) => o.label), ['back']);
  assert.ok(event(g).lines.some((line) => line.text === 'the chest is full'));
  choose(g, 'back');
  assert.ok(!has(TEXT.menu.putBack));
  assert.ok(original.every((item) => chest.items.includes(item) || g.items.includes(item)));
});
test('inventory shows broken or ruined in brackets and equip trades the hand for the vacated holster', () => {
  const g = start();
  const belt = newItem('belt + holster'),
    torch = newItem('torch'),
    dagger = newItem('dagger', { wear: 3 });
  for (const it of [belt, torch, dagger]) assert.ok(takeItem(g, it));
  torch.lit = true;
  assert.deepEqual([belt.slot, torch.slot, dagger.slot], ['worn', 'hand', 'holster']);
  act(g, { type: 'menu', id: 'inv' });
  assert.equal(event(g).options.find((o) => o.label === 'dagger').place, 'in holster, broken');
  choose(g, 'dagger');
  choose(g, 'equip');
  assert.deepEqual([torch.slot, torch.lit, dagger.slot], ['holster', false, 'hand']);
  assert.equal(event(g).id, 'item');
  assert.ok(event(g).lines.some((l) => l.text === 'broken'));
  choose(g, 'back');
  choose(g, 'belt + holster');
  assert.ok(!event(g).options.some((o) => o.label === 'take off' || o.label === 'throw'));
  const turn = g.turn;
  choose(g, 'drop');
  assert.equal(g.turn, turn + 1);
  assert.equal(event(g), null);
  assert.ok(room(g).features.some((f) => f.item === torch));
  assert.ok(room(g).features.some((f) => f.item === belt));
});
test('a three-tiny pocket cannot hold a small thing and removing clothes spills overflow without discarding anything', () => {
  const g = start();
  const shirt = newItem('shirt', { pockets: 1, pocketSize: 'small' });
  const pants = newItem('pants', { pockets: 1 }),
    hand = newItem('rope');
  const stone = () => ({ kind: 'stone', name: 'black stone', size: 'tiny' });
  for (const it of [shirt, pants, hand]) takeItem(g, it);
  const small = newItem('whetstone'),
    tiny = [stone(), stone(), stone()];
  for (const it of [small, ...tiny]) {
    assert.ok(takeItem(g, it));
    assert.equal(it.slot, 'pocket');
  }
  assert.equal(takeItem(g, stone()), false);
  dropAction(g, pants).run();
  assert.equal(room(g).features.find((f) => f.item === small)?.item, small);
  assert.deepEqual(
    tiny.map((it) => it.slot),
    ['pocket', 'pocket', 'pocket'],
  );
  const squares = room(g)
    .features.filter((f) => f.kind === 'item')
    .map((f) => [f.x, f.y].join(','));
  assert.equal(new Set(squares).size, 2);
  assert.ok(g.items.includes(hand));
});
test('swapping garments and rewearing a loaded pack preserve their occupants', () => {
  const g = start(),
    shirt = newItem('shirt'),
    other = newItem('stained shirt'),
    pack = newItem('backpack'),
    food = newItem('sandwich');
  for (const it of [pack, shirt, other, food]) takeItem(g, it);
  const torch = newItem('torch');
  takeItem(g, torch);
  assert.deepEqual([shirt.slot, other.slot, food.slot, torch.slot], ['worn', 'hand', 'pocket', 'pack']);
  operate(readyActions(g, other), 'put on');
  assert.equal(shirt.slot, 'hand');
  assert.equal(other.slot, 'worn');
  assert.equal(food.slot, 'pocket');
  dropAction(g, pack).run();
  assert.deepEqual(new Set(pack.contents.map((e) => e.item)), new Set([torch]));
  assert.ok(g.items.includes(food));
  collectGround(g);
  assert.equal(pack.slot, 'worn');
  assert.ok(g.items.includes(food) && g.items.includes(torch));
  assert.equal(pack.contents, undefined);
});
test('throw targets through the map from a pocket, cancels freely, and keeps the same object below a hole', () => {
  const g = start(),
    pants = newItem('pants'),
    food = newItem('sandwich', { age: 17 }),
    rope = newItem('rope');
  for (const it of [pants, rope, food]) takeItem(g, it);
  const hole = room(g).features.find((f) => f.kind === 'hole');
  Object.assign(g, { x: hole.x - 1, y: hole.y });
  const turn = g.turn;
  act(g, { type: 'menu', id: 'act' });
  choose(g, 'throw');
  assert.ok(!event(g).options.some((o) => o.label === 'pants'));
  choose(g, 'sandwich');
  act(g, { type: 'back' });
  assert.equal(g.turn, turn);
  assert.equal(food.slot, 'pocket');
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'sandwich');
  choose(g, 'throw');
  const events = act(g, { type: 'travel', x: hole.x, y: hole.y });
  assert.deepEqual(
    events.find((e) => e.type === 'throw'),
    { type: 'throw', x: hole.x, y: hole.y },
  );
  assert.equal(g.turn, turn + 1);
  const landing = g.dungeon.levels[hole.to.depth].rooms[hole.to.room];
  assert.ok(landing.features.some((f) => f.item === food));
  assert.equal(food.slot, undefined);
  assert.equal(food.wear, undefined);
});
test('the floor accepts a pile of clothing and leaves an item on the ground if hands are full', () => {
  const g = start(),
    cloth = newItem('pants'),
    shirt = newItem('shirt', { pockets: 0 }),
    spear = newItem('wooden spear'),
    dagger = newItem('dagger');
  for (const it of [spear]) takeItem(g, it);
  loose(g, cloth);
  loose(g, shirt);
  collectGround(g);
  assert.equal(cloth.slot, 'worn');
  assert.equal(shirt.slot, 'worn');
  loose(g, dagger);
  collectGround(g);
  assert.equal(g.log.at(-1).text, TEXT.log.handsFull);
  assert.ok(room(g).features.some((f) => f.item === dagger && f.x === g.x && f.y === g.y));
  assert.equal(
    g.items.find((i) => i.slot === 'hand'),
    spear,
  );
});
test('shooting consumes one arrow, throwing transfers the bundle, and a glass vessel lands broken', () => {
  const g = start(),
    bow = newItem('bow'),
    arrows = newItem('arrows', { count: 3 }),
    pants = newItem('pants');
  for (const it of [bow, pants, arrows]) takeItem(g, it);
  operate(aimActions(g, bow), 'shoot');
  release(g, { x: 1, y: 4 });
  assert.equal(arrows.count, 2);
  assert.equal(bow.slot, 'hand');
  assert.ok(room(g).features.some((f) => f.name === 'arrow'));
  operate(aimActions(g, arrows), 'throw');
  release(g, { x: 2, y: 4 });
  assert.ok(room(g).features.some((f) => f.item === arrows));
  assert.equal(arrows.count, 2);
  const vial = newItem('vial');
  takeItem(g, vial);
  operate(aimActions(g, vial), 'throw');
  release(g, { x: 3, y: 5 });
  assert.ok(room(g).features.some((f) => f.item === vial));
  assert.ok(!g.items.includes(vial));
  assert.equal(vial.wear, 3);
});
test('the pack lists its contents and puts an item away through a nested page', () => {
  const g = start(),
    pack = newItem('backpack'),
    dagger = newItem('dagger'),
    spear = newItem('wooden spear');
  for (const it of [pack, dagger, spear]) takeItem(g, it);
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'backpack');
  assert.ok(event(g).options.some((o) => o.label === 'wooden spear' && o.place === 'on a strap'));
  choose(g, 'put a thing in');
  assert.equal(event(g).id, 'putIn');
  assert.equal(event(g).lines[1].text, 'put which in');
  const turn = g.turn;
  choose(g, 'dagger');
  assert.equal(g.turn, turn + 1);
  assert.equal(event(g).lines[0].text, 'backpack');
  choose(g, 'dagger');
  choose(g, 'equip');
  assert.equal(g.turn, turn + 2);
  assert.equal(dagger.slot, 'hand');
  choose(g, 'back');
  assert.equal(event(g).lines[0].text, 'backpack');
});
test('a hand bag picks up its contents with it and takes them out when a pocket has room', () => {
  const g = start(),
    bag = newItem('sack'),
    rag = newItem('rag');
  takeItem(g, bag);
  takeItem(g, rag);
  assert.equal(g.items.length, 1);
  assert.equal(bag.contents[0].item, rag);
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'sack');
  choose(g, 'rag');
  assert.equal(bag.contents.length, 1);
  assert.equal(g.log.at(-1).text, TEXT.log.handsFull);
  assert.equal(event(g).lines.at(-1).text, TEXT.log.handsFull);
  loose(g, newItem('pants'));
  collectGround(g);
  const turn = g.turn;
  choose(g, 'rag');
  assert.equal(g.turn, turn + 1);
  assert.equal(rag.slot, 'pocket');
  assert.equal(event(g).lines[0].text, 'sack');
  assert.ok(!event(g).lines.some((line) => line.text === TEXT.log.handsFull));
});
test('the box and pouch accept fitting items, and no bag or pack contains itself', () => {
  const g = start(),
    pants = newItem('pants'),
    box = newItem('box'),
    pouch = newItem('pouch'),
    rag = newItem('rag'),
    dagger = newItem('dagger');
  for (const it of [pants, box, pouch, dagger]) takeItem(g, it);
  dropAction(g, pouch).run();
  takeItem(g, rag);
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'box');
  choose(g, 'put a thing in');
  assert.deepEqual(
    event(g).options.map((o) => o.label),
    ['rag', 'back'],
  );
  const turn = g.turn;
  choose(g, 'rag');
  assert.equal(g.turn, turn);
  assert.equal(box.contents[0].item, rag);
  choose(g, 'rag');
  assert.equal(g.turn, turn);
  assert.equal(rag.slot, 'pocket');
});
test('a full hand explains a failed equip on the item page and taking off a loaded belt can spill the holster', () => {
  const g = start(),
    belt = newItem('belt + holster'),
    spear = newItem('wooden spear'),
    dagger = newItem('dagger');
  for (const it of [belt, spear, dagger]) takeItem(g, it);
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'dagger');
  choose(g, 'equip');
  assert.equal(dagger.slot, 'holster');
  assert.equal(spear.slot, 'hand');
  assert.equal(event(g).lines.at(-1).text, TEXT.log.handsFull);
});
test('original clothes are reachable, torches light from the ability row, and linked gain text survives a replacement of the same kind', () => {
  const g = start();
  const stock = g.dungeon.levels
    .flatMap((l) => Object.values(l.rooms))
    .flatMap((r) => r.features)
    .flatMap((f) => f.items ?? []);
  assert.ok(stock.some((i) => i.name === 'sneakers'));
  assert.ok(stock.some((i) => i.name === 'shirt' && i.pockets));
  const first = newItem('dagger'),
    second = newItem('dagger', { wear: 2 }),
    torch = newItem('torch');
  takeItem(g, first);
  const key = g.log.at(-1).item;
  dropAction(g, first).run();
  takeItem(g, second);
  act(g, { type: 'gained', key });
  assert.equal(event(g).lines.at(-1).text, 'poor condition');
  choose(g, 'drop');
  takeItem(g, torch);
  const lamp = room(g).lanterns[0];
  Object.assign(g, { x: Math.max(1, Math.min(5, lamp.x)), y: Math.max(1, Math.min(5, lamp.y)) });
  act(g, { type: 'menu', id: 'act' });
  choose(g, 'light torch');
  assert.ok(torch.lit);
});
test('upgrading an existing run adds the new supplies once and preserves an opened container and a worn item', async () => {
  const { restoreCarrying } = await import('../astra/resources-deal.js');
  const g = start(),
    boxes = g.dungeon.levels
      .flatMap((l) => Object.values(l.rooms))
      .flatMap((r) => r.features)
      .filter((f) => f.kind === 'chest');
  const box = boxes.find((f) => f.items.some((it) => it.name === 'sneakers'));
  box.open = true;
  box.items = box.items.filter((it) => it.name !== 'sneakers');
  const hat = newItem('hard hat', { kind: 'clothing', wear: 2, slot: 'worn' });
  g.items.push(hat);
  delete g.carryRevision;
  restoreCarrying(g);
  const shoes = box.items.find((it) => it.name === 'sneakers');
  assert.ok(shoes && box.open);
  assert.equal(hat.kind, 'armour');
  assert.equal(hat.wear, 2);
  assert.equal(hat.slot, 'worn');
  box.items.splice(box.items.indexOf(shoes), 1);
  restoreCarrying(g);
  assert.ok(!box.items.some((it) => it.name === 'sneakers'));
});

test('a shirt comes off into the sack in your full hand, bringing its loose pocket items along', () => {
  const g = start(),
    sack = newItem('sack'),
    shirt = newItem('shirt', { pockets: 1 }),
    key = newItem('golden key');
  for (const i of [shirt, sack, key]) assert.ok(takeItem(g, i));
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'shirt');
  choose(g, 'take off');
  assert.equal(event(g).id, 'inventory');
  assert.equal(sack.slot, 'hand');
  assert.deepEqual(
    sack.contents.map((e) => e.item),
    [shirt, key],
  );
  assert.equal(g.items.length, 1);
  choose(g, 'sack');
  choose(g, 'shirt');
  assert.ok(g.items.includes(shirt));
  assert.equal(shirt.slot, 'worn');
  choose(g, 'golden key');
  assert.equal(key.slot, 'pocket');
});

test('a worn pack releases its exact strapped object into an empty hand and accepts it back', () => {
  for (const name of ['rope', 'tank', 'wooden spear']) {
    const g = start();
    const pack = newItem('backpack');
    const gear = newItem(name);
    for (const item of [pack, gear]) assert.ok(takeItem(g, item));
    const key = gear.gainKey;
    act(g, { type: 'menu', id: 'inv' });
    choose(g, 'backpack');
    choose(g, 'put a thing in');
    choose(g, name);
    assert.equal(gear.slot, 'strap');
    choose(g, name);
    const labels = () => event(g).options.map(o => o.label);
    const held = newItem('rope');
    assert.ok(takeItem(g, held));
    assert.equal(held.slot, 'hand');
    assert.ok(!labels().includes('take out'), 'the occupied hand stays occupied');
    assert.equal(gear.slot, 'strap');
    operate([dropAction(g, held)], 'drop');
    const draw = name === 'wooden spear' ? 'equip' : 'take out';
    assert.deepEqual(labels().filter(s => ['equip', 'take out'].includes(s)), [draw]);
    const turn = g.turn;
    choose(g, draw);
    assert.equal(g.turn - turn, name === 'wooden spear' ? 0 : 1);
    assert.deepEqual(g.items.filter(i => i.slot === 'hand'), [gear]);
    assert.equal(gear.gainKey, key);
    assert.equal(pack.slot, 'worn');
    assert.equal(g.page.item, gear);
    act(g, { type: 'back' });
    choose(g, 'put a thing in');
    choose(g, name);
    assert.equal(gear.slot, 'strap');
    assert.equal(gear.gainKey, key);
    assert.equal(g.turn - turn, name === 'wooden spear' ? 1 : 2);
  }
});

test('taking out one arrow stack from a worn pack uses the free pocket while the rope stays in hand', () => {
  const g = start(),
    pack = newItem('backpack'),
    pants = newItem('pants', { pockets: 2 }),
    first = newItem('arrows', { count: 2 }),
    second = newItem('arrows', { count: 5 }),
    rope = newItem('rope');
  for (const i of [pants, pack, rope, first, second]) assert.ok(takeItem(g, i));
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'backpack');
  for (let n = 0; n < 2; n++) {
    choose(g, 'put a thing in');
    choose(g, 'arrows');
  }
  const rows = event(g)
    .options.map((o, i) => (o.label === 'arrows' ? i : -1))
    .filter((i) => i >= 0);
  assert.equal(rows.length, 2);
  act(g, { type: 'choose', index: rows[1] });
  assert.ok(event(g).lines.some((l) => l.text.includes('5 shafts')));
  const turn = g.turn;
  choose(g, 'take out');
  assert.equal(g.turn, turn + 1);
  assert.equal(first.slot, 'pack');
  assert.equal(second.slot, 'pocket');
  assert.equal(second.count, 5);
  assert.equal(rope.slot, 'hand');
  assert.ok(g.items.includes(first) && g.items.includes(second));
});

test('an aimed killing blow emits the native impact, kill and landing at the struck square', () => {
  const g = start(),
    animal = g.dungeon.levels[1].animals.find((e) => e.name === 'hare'),
    dagger = newItem('dagger');
  Object.assign(g, { depth: 1, room: animal.room, x: animal.x - 1, y: animal.y });
  animal.hp = 1;
  takeItem(g, dagger);
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'dagger');
  choose(g, 'throw');
  const at = { x: animal.x, y: animal.y };
  const events = act(g, { type: 'travel', ...at });
  assert.ok(events.some((e) => e.type === 'attack' && e.by === 'player' && e.hit && e.dmg > 0));
  assert.ok(events.some((e) => e.type === 'kill' && e.x === at.x && e.y === at.y));
  assert.ok(events.some((e) => e.type === 'throw' && e.x === at.x && e.y === at.y));
  assert.ok(room(g).features.some((f) => f.item === dagger));
});

test('a closed holder extinguishes a light, while setting the same lantern down leaves it lit', () => {
  const g = start(),
    box = room(g).features.find((f) => f.kind === 'chest'),
    lamp = newItem('lantern', { fuel: 228, lit: true, slot: 'hand' });
  g.items.push(lamp);
  intoContainer(g, box, lamp);
  assert.equal(lamp.lit, false);
  fromContainer(g, box, lamp);
  lamp.lit = true;
  dropAction(g, lamp).run();
  assert.equal(lamp.lit, true);
  assert.ok(room(g).features.some((f) => f.item === lamp));
});

test('light supplies are added once to a run that already had the portable-storage upgrade', async () => {
  const { restoreCarrying } = await import('../astra/resources-deal.js');
  const g = start(),
    c = g.dungeon.levels[6].rooms[1].features.find((f) => f.kind === 'chest');
  c.items = c.items.filter((i) => !['safety lamp', 'lamp oil'].includes(i.name));
  g.carryRevision = 1;
  restoreCarrying(g);
  assert.equal(c.items.filter((i) => i.name === 'safety lamp').length, 1);
  const oil = c.items.find((i) => i.name === 'lamp oil');
  c.items.splice(c.items.indexOf(oil), 1);
  restoreCarrying(g);
  assert.ok(!c.items.some((i) => i.name === 'lamp oil'));
});

test('a holstered tool swaps with the held torch and keeps its working edge', async () => {
  const { weaponInHand } = await import('../astra/resources-carry.js');
  for (const name of ['sickle', 'crowbar']) {
    const g = start(),
      tool = newItem(name);
    for (const it of [newItem('belt + holster'), newItem('torch'), tool]) takeItem(g, it);
    assert.equal(tool.slot, 'holster');
    act(g, { type: 'menu', id: 'inv' });
    choose(g, name);
    choose(g, 'equip');
    assert.equal(weaponInHand(g), tool);
    assert.equal(tool.damage, 2);
    assert.equal(g.items.find((i) => i.name === 'torch').slot, 'holster');
    assert.equal(tool.kind, 'tool');
  }
});

test('the pickup link opens the selected stack while both bundles are held', () => {
  const g = start(),
    one = newItem('arrows', { count: 2, wear: 2 }),
    two = newItem('arrows', { count: 5, wear: 1 });
  takeItem(g, newItem('pants'));
  takeItem(g, one);
  const firstLink = g.log.at(-1).item;
  g.logLine('you wait');
  takeItem(g, two);
  const secondLink = g.log.at(-1).item;
  for (const [key, count, condition] of [
    [secondLink, 5, 'fair condition'],
    [firstLink, 2, 'poor condition'],
  ]) {
    act(g, { type: 'gained', key });
    assert.ok(event(g).lines.some((line) => line.text.includes(count + ' shafts')));
    assert.ok(event(g).lines.some((line) => line.text === condition));
    choose(g, 'back');
  }
});

test('a pocketed arrow bundle readies from its item page and the same sound loose arrow can be shot again', () => {
  const g = start(),
    bow = newItem('bow'),
    bundle = newItem('arrows', { count: 1 });
  for (const it of [newItem('pants'), newItem('backpack'), bow, bundle]) takeItem(g, it);
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'arrows');
  assert.ok(event(g).lines.some((line) => line.text.includes('1 shaft,')));
  choose(g, 'equip');
  assert.equal(bundle.slot, 'hand');
  assert.equal(bow.slot, 'strap');
  choose(g, 'back');
  choose(g, 'bow');
  choose(g, 'equip');
  choose(g, 'shoot');
  act(g, { type: 'travel', x: 1, y: 4 });
  assert.ok(!g.items.includes(bundle));
  const arrow = room(g).features.find((f) => f.name === 'arrow').item;
  assert.equal(arrow.wear, 0);
  assert.equal(arrow.damage, 1);
  walking(g, 1, 4);
  assert.ok(g.items.includes(arrow));
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'bow');
  choose(g, 'shoot');
  act(g, { type: 'travel', x: 2, y: 4 });
  assert.ok(!g.items.includes(arrow));
  assert.ok(room(g).features.some((f) => f.item === arrow && f.x === 2 && f.y === 4));
});

test('an older save repairs stored tool and arrow properties without resetting their condition', async () => {
  const { restoreCarrying } = await import('../astra/resources-deal.js');
  const g = start(),
    cooler = newItem('cooler'),
    tool = { name: 'crowbar', kind: 'tool', wear: 2 },
    arrow = { name: 'arrow', kind: 'ammo', wear: 3 };
  cooler.contents = [{ item: tool }, { item: arrow }];
  g.items.push(cooler);
  g.carryRevision = 1;
  restoreCarrying(g);
  assert.equal(tool.damage, 2);
  assert.equal(tool.blunt, true);
  assert.equal(tool.wear, 2);
  assert.equal(arrow.damage, 1);
  assert.equal(arrow.wear, 3);
  assert.equal(arrow.description, 'a single shaft, fletched');
});

test('the same meal keeps twice as long in a functioning cooler, even after the cooler is put down', async () => {
  const { tickBody } = await import('../astra/resources.js');
  const g = start(),
    cooler = newItem('cooler'),
    boxed = newItem('sandwich'),
    looseMeal = newItem('sandwich');
  cooler.contents = [{ item: boxed }];
  for (const it of [newItem('pants'), cooler, looseMeal]) takeItem(g, it);
  for (let i = 0; i < 5; i++) tickBody(g, 'wait');
  dropAction(g, cooler).run();
  for (let i = 0; i < 5; i++) tickBody(g, 'wait');
  assert.equal(boxed.age, 5);
  assert.equal(looseMeal.age, 10);
});

test('the shut workshop hatch catches an ordinary item, a sealed bottle and a glass vial before it opens', () => {
  const g = start(),
    workshop = g.dungeon.levels[2].rooms[5],
    hatch = workshop.features.find((f) => f.hatch?.shut),
    below = g.dungeon.levels[hatch.to.depth].rooms[hatch.to.room];
  Object.assign(g, { depth: 2, room: 5, x: hatch.x - 1, y: hatch.y });
  const dagger = newItem('dagger'),
    dose = { color: 'light green', weight: 1 },
    bottle = newItem('bottle', { doses: [dose] }),
    vial = newItem('vial', { doses: [{ ...dose }] });
  for (const item of [newItem('pants'), dagger, bottle, vial]) takeItem(g, item);
  function throwAtLid(item) {
    act(g, { type: 'menu', id: 'inv' });
    choose(g, item.name);
    choose(g, 'throw');
    act(g, { type: 'travel', x: hatch.x, y: hatch.y });
  }
  for (const item of [dagger, bottle, vial]) {
    throwAtLid(item);
    assert.ok(workshop.features.some((f) => f.item === item && f.x === hatch.x && f.y === hatch.y));
    assert.ok(!below.features.some((f) => f.item === item));
    act(g, { type: 'menu', id: 'act' });
    choose(g, 'take ' + item.name);
    assert.ok(g.items.includes(item));
  }
  assert.deepEqual(bottle.doses, [dose]);
  assert.equal(vial.wear, 3);
  assert.deepEqual(vial.doses, []);
  act(g, { type: 'menu', id: 'act' });
  choose(g, 'open hatch');
  if (event(g)) choose(g, 'back');
  throwAtLid(dagger);
  assert.ok(below.features.some((f) => f.item === dagger && f.x === hatch.to.x && f.y === hatch.to.y));
});

test('the hopper, liquid or gas lever and spout preserve selected objects and cost nothing until the squeeze', async () => {
  const { storeCarried } = await import('../astra/resources-carry.js');
  const { materials } = await import('../astra/resources-matter.js');
  const g = start(),
    workshop = g.dungeon.levels[2].rooms[5],
    machine = workshop.features.find((f) => f.kind === 'squeezer');
  Object.assign(g, { depth: 2, room: 5, x: machine.x - 1, y: machine.y });
  const pack = newItem('satchel'),
    rope = newItem('rope'),
    first = { ...materials['glowing grass'], weight: 1 },
    second = { ...materials['glowing grass'], weight: 3 },
    full = newItem('vial', { doses: [{ color: 'red', weight: 1 }] }),
    empty = newItem('vial'),
    gas = newItem('canister');
  for (const item of [newItem('pants'), pack, rope, first, second, full, empty, gas]) takeItem(g, item);
  if (empty.slot !== 'pack') storeCarried(g, pack, empty);
  const turn = g.turn;
  act(g, { type: 'travel', x: machine.x, y: machine.y });
  choose(g, 'put in hopper');
  assert.equal(event(g).id, 'astra-hopper');
  const pickSecond = () => {
    const index = event(g).options.findLastIndex((o) => o.label === 'glowing grass');
    act(g, { type: 'choose', index });
  };
  pickSecond();
  choose(g, 'squeeze to gas');
  assert.ok(event(g).options.some((o) => o.label === 'canister'));
  assert.ok(!event(g).options.some((o) => o.label === 'vial'));
  choose(g, 'back');
  assert.equal(event(g).id, 'astra-squeeze');
  choose(g, 'back');
  assert.equal(event(g).id, 'astra-hopper');
  choose(g, 'back');
  assert.equal(event(g).id, 'astra-feature');
  assert.equal(g.turn, turn);
  assert.equal(machine.charges, 3);
  choose(g, 'put in hopper');
  pickSecond();
  choose(g, 'squeeze to liquid');
  assert.equal(event(g).options.filter((o) => o.label === 'vial').length, 1);
  choose(g, 'vial');
  assert.equal(machine.charges, 2);
  assert.equal(g.turn, turn + 5);
  assert.equal(rope.slot, 'hand');
  assert.equal(empty.slot, 'pack');
  assert.deepEqual(empty.doses, [{ color: 'light green', weight: 3, source: 'glowing grass' }]);
  assert.equal(full.doses[0].color, 'red');
  assert.ok(g.items.includes(first));
  assert.ok(!g.items.includes(second));
  act(g, { type: 'menu', id: 'act' });
  choose(g, 'put in hopper');
  choose(g, 'glowing grass');
  assert.equal(event(g).options.find((o) => o.label === 'squeeze to gas').disabled, true);
});

test('filling from a pool uses the jar chosen in the workshop menu', () => {
  for (const surface of ['abilities', 'fixture']) {
    for (const slot of ['pocket', 'pack']) {
      const g = start();
      Object.assign(g, { depth: 2, room: 5, x: 4, y: 2 });
      const machine = room(g).features.find(f => f.kind === 'squeezer');
      const dose = { source: 'glowing grass', color: 'light green', weight: 1 };
      const pool = { kind: 'pool', x: machine.x, y: machine.y, dose, doses: [dose], name: 'light green essence' };
      room(g).features.push(pool);
      const pocket = newItem('jar', { slot: 'pocket' });
      const pack = newItem('jar', { slot: 'pack' });
      g.items = [newItem('pants', { slot: 'worn' }), newItem('satchel', { slot: 'worn' }), pocket, pack];
      if (surface === 'abilities') act(g, { type: 'menu', id: 'act' });
      else walking(g, machine.x, machine.y);
      const options = event(g).options.filter(o => o.pool);
      assert.deepEqual(options.map(o => o.label), ['fill jar · in pocket', 'fill jar · in pack']);
      assert.notEqual(options[0].pool.key, options[1].pool.key);
      choose(g, 'fill jar · in ' + slot);
      for (const jar of [pocket, pack])
        assert.deepEqual(jar.doses, jar.slot === slot ? [dose] : []);
      assert.ok(!room(g).features.includes(pool));
    }
  }
});

test('matching pocket jars and nearby pools each have a distinct fill action', () => {
  const g = start();
  Object.assign(g, { depth: 2, room: 5, x: 3, y: 2 });
  const makePool = (x, color) => ({ kind: 'pool', x, y: 2, dose: { color }, name: color + ' essence' });
  const west = makePool(2, 'violet');
  const east = makePool(4, 'red');
  room(g).features.push(west, east);
  const jars = [newItem('jar', { slot: 'pocket' }), newItem('jar', { slot: 'pocket' })];
  g.items = [newItem('pants', { slot: 'worn' }), ...jars];
  act(g, { type: 'menu', id: 'act' });
  const choices = event(g).options.filter(o => o.pool);
  assert.equal(new Set(choices.map(o => o.label)).size, 4);
  choose(g, 'fill jar · in pocket, 2 of 2 · east');
  assert.deepEqual(jars.map(v => v.doses.map(d => d.color)), [[], ['red']]);
  assert.ok(room(g).features.includes(west));
  assert.ok(!room(g).features.includes(east));
});
