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
  loose(g, newItem('pants'));
  collectGround(g);
  const turn = g.turn;
  choose(g, 'rag');
  assert.equal(g.turn, turn + 1);
  assert.equal(rag.slot, 'pocket');
  assert.equal(event(g).lines[0].text, 'sack');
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
