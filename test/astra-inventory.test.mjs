import test from 'node:test';
import assert from 'node:assert/strict';
import { TEXT } from '../src/text.js';
import { act, newGame, view } from '../astra/game.js';
import { aimActions, release } from '../astra/missiles.js';
import { dropAction, collectGround, takeItem, loose, readyActions } from '../astra/resources-carry.js';
import { newItem } from '../astra/resources-catalog.js';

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
    food = newItem('bread');
  for (const it of [pack, shirt, other, food]) takeItem(g, it);
  const torch = newItem('torch');
  takeItem(g, torch);
  assert.deepEqual([shirt.slot, other.slot, food.slot, torch.slot], ['worn', 'hand', 'pocket', 'pack']);
  operate(readyActions(g, other), 'put on');
  assert.equal(shirt.slot, 'hand');
  assert.equal(other.slot, 'worn');
  assert.equal(food.slot, 'pack');
  dropAction(g, pack).run();
  assert.deepEqual(new Set(pack.contents.map((e) => e.item)), new Set([food, torch]));
  assert.ok(!g.items.includes(food));
  collectGround(g);
  assert.equal(pack.slot, 'worn');
  assert.ok(g.items.includes(food) && g.items.includes(torch));
  assert.equal(pack.contents, undefined);
});
test('throw targets through the map from a pocket, cancels freely, and keeps the same object below a hole', () => {
  const g = start(),
    pants = newItem('pants'),
    food = newItem('bread', { age: 17 }),
    rope = newItem('rope');
  for (const it of [pants, rope, food]) takeItem(g, it);
  const hole = room(g).features.find((f) => f.kind === 'hole');
  Object.assign(g, { x: hole.x - 1, y: hole.y });
  const turn = g.turn;
  act(g, { type: 'menu', id: 'act' });
  choose(g, 'throw');
  assert.ok(!event(g).options.some((o) => o.label === 'pants'));
  choose(g, 'bread');
  act(g, { type: 'back' });
  assert.equal(g.turn, turn);
  assert.equal(food.slot, 'pocket');
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'bread');
  choose(g, 'throw');
  act(g, { type: 'travel', x: hole.x, y: hole.y });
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
test('shooting consumes one arrow, throwing transfers the bundle, and an empty vessel survives an ordinary throw', () => {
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
});
