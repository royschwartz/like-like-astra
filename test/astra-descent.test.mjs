import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { chamberLedge, furnitureActions, restoreChamberLedge } from '../astra/chamber.js';
import { mapCells, obstacles, paintAstra, rememberRoom } from '../astra/map.js';
import { featureAt, restoreStairLanding, roomOf, travelActions } from '../astra/travel.js';
import { newItem } from '../astra/resources-catalog.js';
import { storeCarried } from '../astra/resources-carry.js';
import { TEXT } from '../src/text.js';
import {
  holeMask,
  ropeHoleMask,
  solidHoleMask,
  stairsDownMask,
  stairsUpMask,
  symbolMask,
} from '../esoteric/symbols.js';

const start = () => newGame({ seed: 382, opening: false });
const entry = { x: 3, y: 4 };
const holeIndex = entry.y * 7 + entry.x;

function paintedHole(g) {
  const cells = mapCells(g);
  return paintAstra(cells[holeIndex], entry.x, entry.y, { cells, size: 7, style: roomOf(g).style });
}

function tap(g, p) {
  act(g, { type: 'travel', ...p });
  for (let i = 0; g.going && i < 20; i++) act(g, { type: 'continue' });
}
function choose(g, name) {
  const index = view(g).event?.options.findIndex((option) => option.label === name) ?? -1;
  assert.ok(index >= 0, 'expected ' + name);
  act(g, { type: 'choose', index });
}
function getRope(g) {
  tap(g, { x: 3, y: 1 });
  choose(g, 'rope');
  if (g.page) act(g, { type: 'back' });
}

test('tap the waking-room ring from bed and jump to the square below', () => {
  const g = start();
  const cell = mapCells(g)[holeIndex];
  assert.equal(cell.state, 'visible');
  assert.equal(paintedHole(g).mask, holeMask());
  assert.equal(paintedHole(g).fg, 'var(--rope)');
  tap(g, entry);
  assert.equal(g.depth, 0);
  assert.notDeepEqual([g.x, g.y], [3, 4]);
  choose(g, 'jump down');
  assert.deepEqual([g.depth, g.room, g.x, g.y], [1, 4, 3, 4]);
  const ceiling = featureAt(roomOf(g), entry);
  assert.equal(ceiling.kind, 'ceiling');
  assert.equal(ceiling.gear, undefined);
  assert.ok(!travelActions(g).some((a) => a.label === 'climb up'));
  assert.equal(paintedHole(g).mask, symbolMask('player'));
  tap(g, { x: 2, y: 4 });
  assert.equal(paintedHole(g).mask, solidHoleMask());
});

test('carrying the rope down leaves it in hand, securing it permits the return climb', () => {
  const carried = start();
  getRope(carried);
  tap(carried, entry);
  const labels = view(carried).event.options.map((o) => o.label);
  assert.ok(labels.indexOf('secure the rope and let it down') < labels.indexOf('climb down'));
  choose(carried, 'climb down');
  assert.equal(carried.depth, 1);
  assert.equal(carried.hp, 10);
  assert.equal(carried.items.find((i) => i.kind === 'rope').uses, 7);
  assert.ok(!carried.log.some(line => line.text === TEXT.log.tiedAtHole));
  assert.ok(!travelActions(carried).some((a) => a.label === 'climb up'));

  const g = start();
  getRope(g);
  const rope = g.items.find(item => item.kind === 'rope');
  tap(g, entry);
  choose(g, 'secure the rope and let it down');
  assert.equal(g.page?.id, 'feature');
  assert.equal(g.log.at(-1).text, TEXT.log.tiedAtHole);
  assert.ok(!g.log.at(-1).item);
  const tied = view(g).event.options;
  assert.equal(tied[0].label, 'rope');
  assert.equal(tied[0].kind, 'item');
  assert.equal(tied[1].label, 'climb down');
  assert.equal(paintedHole(g).mask, holeMask());
  choose(g, 'climb down');
  assert.deepEqual([g.depth, g.x, g.y], [1, 3, 4]);
  assert.equal(paintedHole(g).mask, symbolMask('player'));
  assert.equal(mapCells(g)[holeIndex].t, 'rope');
  assert.ok(view(g).abilities.some((a) => a.label === 'climb up'));
  tap(g, entry);
  assert.equal(g.page.id, 'inventory');
  act(g, { type: 'back' });
  act(g, { type: 'ability', id: 'climb up' });
  assert.deepEqual([g.depth, g.room, g.x, g.y], [0, 0, 2, 4]);
  assert.equal(paintedHole(g).mask, holeMask());
  tap(g, entry);
  choose(g, 'rope');
  assert.equal(g.page?.id, 'feature');
  assert.equal(g.items.find((i) => i.kind === 'rope').uses, 6);
  assert.ok(view(g).event.options.some((o) => o.label === 'secure the rope and let it down'));
  const recovered = view(g).log.at(-1);
  assert.equal(recovered.text, TEXT.log.pullUp);
  assert.deepEqual(recovered.link, { key: rope.gainKey, name: 'rope', held: true });
  act(g, { type: 'back' });
  act(g, { type: 'gained', key: recovered.link.key });
  assert.equal(g.page.item, rope);
});

test('an open hole, a ladder across it and a chest over it use different maps for movement and sight', () => {
  const g = start(),
    r = roomOf(g),
    upper = featureAt(r, entry),
    i = 31;
  Object.assign(g, { x: 2, y: 4 });
  assert.equal(obstacles(r)[i], 'hole');
  r.features.push({ ...entry, kind: 'item', item: { name: 'dagger', kind: 'weapon' } });
  assert.equal(featureAt(r, entry), upper);
  r.features.push({ ...entry, kind: 'bridge', gear: { kind: 'ladder' }, name: 'wooden ladder' });
  assert.equal(obstacles(r)[i], 'floor');
  assert.equal(featureAt(r, entry).kind, 'bridge');
  r.features.pop();
  const chest = r.features.find((f) => f.kind === 'chest');
  Object.assign(chest, entry);
  rememberRoom(g);
  assert.equal(obstacles(r)[i], 'chest');
  assert.equal(mapCells(g)[i].astraMark.base, 'chest');
  assert.ok(!travelActions(g, entry).length);
});

test('the last saved bedroom and a moved chest still have a safe return square', () => {
  const g = start(),
    r = roomOf(g),
    hole = featureAt(r, entry),
    chest = r.features.find((f) => f.kind === 'chest');
  delete hole.out;
  assert.deepEqual(chamberLedge(r, hole), { x: 2, y: 4 });
  Object.assign(chest, { x: 2, y: 4 });
  const next = chamberLedge(r, hole);
  assert.ok(next && Math.abs(next.x - hole.x) + Math.abs(next.y - hole.y) === 1);
  assert.notDeepEqual(next, { x: chest.x, y: chest.y });
  Object.assign(g, entry, { going: entry });
  restoreChamberLedge(g);
  assert.deepEqual({ x: g.x, y: g.y }, next);
  assert.equal(g.going, null);
  r.features.push({ ...entry, kind: 'bridge', name: 'wooden ladder' });
  Object.assign(g, entry);
  restoreChamberLedge(g);
  assert.deepEqual({ x: g.x, y: g.y }, entry);
});

test('pushing the chest off the hole uncovers it without stepping in; pulling cannot back into it', () => {
  const g = start(),
    r = roomOf(g),
    chest = r.features.find((f) => f.kind === 'chest');
  Object.assign(g, { x: 2, y: 4 });
  Object.assign(chest, entry);
  furnitureActions(g, r, chest)
    .find((a) => a.label === 'push chest')
    .run();
  assert.deepEqual([chest.x, chest.y], [4, 4]);
  assert.deepEqual([g.x, g.y], [2, 4]);
  assert.equal(featureAt(r, entry).kind, 'hole');
  Object.assign(chest, { x: 1, y: 4 });
  assert.ok(!furnitureActions(g, r, chest).some((a) => a.label === 'pull chest'));
});

test('both pieces of furniture can be selected from between them, and pulling lets you gather a loose item', () => {
  const g = start();
  const room = roomOf(g);
  const chest = room.features.find((f) => f.kind === 'chest');
  const closet = room.features.find((f) => f.kind === 'closet');
  Object.assign(g, { x: 3, y: 2 });
  Object.assign(chest, { x: 4, y: 2 });
  act(g, { type: 'menu', id: 'act' });
  const labels = view(g).event.options.map((a) => a.label);
  assert.ok(labels.includes('pull chest'));
  assert.ok(labels.includes('pull closet'));
  const dagger = newItem('dagger');
  room.features.push({ kind: 'item', item: dagger, x: 3, y: 3 });
  choose(g, 'pull closet');
  assert.deepEqual([g.x, g.y, closet.x, closet.y, chest.x, chest.y], [3, 3, 3, 2, 4, 2]);
  assert.ok(g.items.includes(dagger));
  assert.ok(g.log.some((entry) => entry.text.includes('you pull the closet')));
  const rope = newItem('rope');
  room.features.push({ kind: 'item', item: rope, x: g.x, y: g.y });
  assert.ok(!furnitureActions(g, room, closet).some((a) => a.label === 'pull closet'));
  assert.ok(furnitureActions(g, room, closet).some((a) => a.label === 'push closet'));
});

test('the bedroom rope works from both ends when spent', () => {
  const g = start();
  getRope(g);
  tap(g, entry);
  choose(g, 'secure the rope and let it down');
  g.energy = 0;
  choose(g, 'climb down');
  assert.deepEqual([g.depth, g.x, g.y], [1, 3, 4]);
  tap(g, { x: 2, y: 4 });
  assert.equal(paintedHole(g).mask, ropeHoleMask());
  assert.equal(paintedHole(g).fg, 'var(--rope)');
  g.energy = 0;
  act(g, { type: 'ability', id: 'climb up' });
  assert.deepEqual([g.depth, g.x, g.y], [0, 2, 4]);
});

test('with full hands a rope or ladder stays fixed, with a refusal before any time or energy is spent', () => {
  for (const setup of ['rope', 'wooden ladder', 'bridge']) {
    const g = start();
    Object.assign(g, { depth: 1, room: 5, x: 2, y: 3 });
    const upper = roomOf(g);
    const hole = upper.features.find((f) => f.kind === 'hole');
    const lower = g.dungeon.levels[hole.to.depth].rooms[hole.to.room];
    const ceiling = lower.features.find(
      (f) => f.kind === 'ceiling' && f.x === hole.to.x && f.y === hole.to.y,
    );
    const gear = newItem(setup === 'bridge' ? 'wooden ladder' : setup);
    if (setup === 'bridge') upper.features.push({ kind: 'bridge', name: gear.name, gear, x: 3, y: 3 });
    else hole.gear = ceiling.gear = gear;
    g.items.push(newItem('wooden spear', { slot: 'hand' }));
    tap(g, { x: 3, y: 3 });
    const before = [g.turn, g.energy];
    choose(g, setup === 'bridge' ? 'take up ladder' : gear.name);
    assert.deepEqual([g.turn, g.energy], before);
    assert.equal(g.log.at(-1).text, TEXT.log.handsFull);
    if (setup === 'bridge') assert.ok(upper.features.some((f) => f.kind === 'bridge' && f.gear === gear));
    else {
      assert.equal(hole.gear, gear);
      assert.equal(ceiling.gear, gear);
      assert.equal(g.page.id, 'feature');
      assert.ok(view(g).event.options.some((o) => o.label === 'climb down'));
    }
    act(g, { type: 'back' });
    act(g, { type: 'menu', id: 'inv' });
    choose(g, 'wooden spear');
    choose(g, 'drop');
    tap(g, { x: 3, y: 3 });
    choose(g, setup === 'bridge' ? 'take up ladder' : gear.name);
    assert.equal(g.log.at(-1).text, setup === 'rope' ? TEXT.log.pullUp : TEXT.log.take(gear.name));
    assert.ok(g.items.includes(gear));
  }
});

test('a tap past the ring goes around it and an arrow toward it opens its page', () => {
  const g = start();
  Object.assign(g, { x: 2, y: 4 });
  const across = { x: 4, y: 4 };
  const [{ path }] = act(g, { type: 'look', ...across });
  assert.deepEqual(path.at(-1), across);
  assert.ok(!path.some((p) => p.x === entry.x && p.y === entry.y));
  tap(g, across);
  assert.deepEqual([g.x, g.y], [4, 4]);
  act(g, { type: 'move', dir: 'w' });
  assert.deepEqual([g.x, g.y], [4, 4]);
  assert.ok(view(g).event.options.some((option) => option.label === 'jump down'));
});

for (const carrying of [false, true]) {
  test(
    'reach level two from bed through the lantern room ' + (carrying ? 'with the rope' : 'empty-handed'),
    () => {
      const g = start();
      if (carrying) getRope(g);
      const descend = carrying ? 'climb down' : 'jump down';
      tap(g, entry);
      choose(g, descend);
      const east = mapCells(g)[27];
      assert.equal(east.state, 'visible');
      assert.equal(east.label, 'east passage');
      tap(g, { x: 6, y: 3 });
      assert.deepEqual([g.depth, g.room], [1, 5]);
      const opening = mapCells(g)[24];
      assert.equal(opening.state, 'visible');
      assert.equal(opening.astraMark.base, 'hole');
      tap(g, { x: 3, y: 3 });
      choose(g, descend);
      assert.deepEqual([g.depth, g.room, g.x, g.y], [2, 5, 3, 3]);
      assert.equal(
        g.items.some((it) => it.kind === 'rope'),
        carrying,
      );
    },
  );
}

test('a spent explorer can jump with a rope, keeping it and all its remaining uses', () => {
  const g = start();
  getRope(g);
  tap(g, entry);
  choose(g, 'climb down');
  tap(g, { x: 6, y: 3 });
  tap(g, { x: 3, y: 3 });
  const rope = g.items.find((it) => it.kind === 'rope');
  const uses = rope.uses;
  g.energy = 0;
  choose(g, 'climb down');
  assert.equal(g.depth, 1);
  assert.ok(view(g).event.options.some((o) => o.label === 'jump down'));
  choose(g, 'jump down');
  assert.equal(g.depth, 2);
  assert.ok(g.items.includes(rope));
  assert.equal(rope.uses, uses);
});

test('items on a passage arrival and directly under a hole are picked up when the player lands', () => {
  for (const crossing of [true, false]) {
    const g = start();
    const room = g.dungeon.levels[1].rooms[crossing ? 5 : 4];
    const item = newItem('bandage');
    const drop = { kind: 'item', name: item.name, item, ...(crossing ? { x: 1, y: 3 } : entry) };
    room.features.push(drop);
    tap(g, entry);
    choose(g, 'jump down');
    if (crossing) tap(g, { x: 6, y: 3 });
    assert.ok(g.items.includes(item));
    assert.ok(!room.features.includes(drop));
  }
});

test('the one key opens the tower and both wall stairs take a single tap in the direction of travel', () => {
  const g = start();
  Object.assign(g, { depth: 1, room: 1, x: 5, y: 3 });
  const east = { x: 6, y: 3 },
    west = { x: 0, y: 3 };
  tap(g, east);
  assert.equal(g.room, 1);
  assert.ok(roomOf(g).passages.e.closed);
  g.items.push(newItem('golden key', { key: 'goldenKey', slot: 'hand' }));
  tap(g, east);
  assert.ok(!roomOf(g).passages.e.closed);
  tap(g, east);
  assert.equal(g.room, 2);
  let cells = mapCells(g);
  assert.equal(cells[27].state, 'visible');
  assert.equal(paintAstra(cells[27], 6, 3, { cells, size: 7 }).mask, stairsDownMask('e'));
  tap(g, east);
  assert.deepEqual([g.depth, g.room, g.x, g.y], [2, 0, 1, 3]);
  cells = mapCells(g);
  assert.equal(paintAstra(cells[21], 0, 3, { cells, size: 7 }).mask, stairsUpMask('w'));
  tap(g, west);
  assert.deepEqual([g.depth, g.room, g.x, g.y], [1, 2, 5, 3]);
});

test('occupied staircase landings work in both directions without moving the resident', () => {
  const g = start();
  for (const [depth, room, nearX, sideX, name] of [
    [3, 2, 5, 6, 'descend'],
    [4, 0, 1, 0, 'ascend'],
  ]) {
    Object.assign(g, { depth, room, x: nearX, y: 3, page: null, energy: 8 });
    const stair = roomOf(g).features.find((f) => f.x === sideX && f.y === 3);
    const d = stair.to,
      landingX = d.x === 0 ? 1 : 5;
    const occupied = {
      kind: 'animal',
      name: 'sleeper',
      depth: d.depth,
      room: d.room,
      x: landingX,
      y: 3,
      hp: 1,
    };
    g.dungeon.levels[d.depth].animals.push(occupied);
    const option = travelActions(g, stair).find((a) => a.label === name);
    assert.ok(option);
    option.run().complete();
    assert.deepEqual([g.depth, g.room], [d.depth, d.room]);
    assert.notDeepEqual([g.x, g.y], [landingX, 3]);
    assert.ok(Math.max(Math.abs(g.x - landingX), Math.abs(g.y - 3)) === 1);
    assert.deepEqual([occupied.x, occupied.y], [landingX, 3]);
  }
});

test('the toad key opens the door from a nested pouch, and remains in its pouch', () => {
  const g = start();
  Object.assign(g, { depth: 1, room: 1, x: 5, y: 3 });
  const key = newItem('golden key', { key: 'goldenKey', slot: 'pocket' });
  const pouch = newItem('pouch', { slot: 'pocket' });
  const bag = newItem('backpack', { slot: 'hand' });
  g.items.push(key, pouch, bag);
  storeCarried(g, pouch, key);
  storeCarried(g, bag, pouch);
  assert.deepEqual(g.items, [bag]);
  g.items.splice(g.items.indexOf(bag), 1);
  const dropped = { kind: 'item', item: bag, x: 5, y: 2 };
  roomOf(g).features.push(dropped);
  tap(g, { x: 6, y: 3 });
  assert.ok(roomOf(g).passages.e.closed);
  roomOf(g).features.splice(roomOf(g).features.indexOf(dropped), 1);
  g.items.push(bag);
  act(g, { type: 'move', dir: 'e' });
  assert.ok(!roomOf(g).passages.e.closed);
  assert.deepEqual([g.room, g.x, g.y], [1, 5, 3]);
  tap(g, { x: 6, y: 3 });
  assert.equal(g.room, 2);
  assert.equal(bag.contents[0].item, pouch);
  assert.equal(pouch.contents[0].item, key);
});

test('a saved player on a staircase keeps their inventory page and can use the stair through loose gear', () => {
  const g = start();
  const inventory = { id: 'inventory', cursor: 1 };
  Object.assign(g, { depth: 1, room: 2, x: 6, y: 3, page: inventory, turn: 45 });
  const room = roomOf(g);
  const spear = newItem('wooden spear');
  const drop = { kind: 'item', item: spear, x: 6, y: 3 };
  room.features.push(drop);
  restoreStairLanding(g);
  assert.deepEqual([g.depth, g.room, g.x, g.y, g.turn], [1, 2, 5, 3, 45]);
  assert.equal(g.page, inventory);
  assert.ok(room.features.includes(drop));
  act(g, { type: 'back' });
  rememberRoom(g);
  const cells = mapCells(g);
  assert.match(cells[27].label, /stairs down · wooden spear/);
  assert.equal(paintAstra(cells[27], 6, 3, { cells, size: 7 }).mask, stairsDownMask('e'));
  tap(g, { x: 6, y: 3 });
  assert.deepEqual([g.depth, g.room], [2, 0]);
  assert.ok(g.items.includes(spear));
  assert.ok(!room.features.includes(drop));
});

test('a passage skirts an occupied entrance and explains a wholly blocked exit on repeated taps', () => {
  for (const blocked of [false, true]) {
    const g = start();
    Object.assign(g, { depth: 1, room: 4, x: 5, y: 3 });
    const level = g.dungeon.levels[1];
    const destination = level.rooms[5];
    const guard = level.animals.find((e) => e.kind === 'animal');
    Object.assign(guard, { room: 5, x: 1, y: 3, state: 'sleeping', awakeAt: 1000 });
    if (blocked) {
      for (const x of [1, 2]) {
        for (const y of [2, 3, 4]) {
          if (x !== guard.x || y !== guard.y) destination.features.push({ kind: 'chest', x, y, items: [] });
        }
      }
    }
    const exit = { x: 6, y: 3 };
    tap(g, exit);
    if (blocked) {
      assert.deepEqual([g.room, g.x, g.y], [4, 5, 3]);
      assert.equal(g.log.at(-1).text, 'the far end is blocked');
      tap(g, exit);
      assert.equal(g.log.at(-1).text, 'the far end is blocked');
      assert.deepEqual([g.room, g.x, g.y], [4, 5, 3]);
    } else {
      assert.equal(g.room, 5);
      assert.equal(Math.max(Math.abs(g.x - guard.x), Math.abs(g.y - guard.y)), 1);
      assert.deepEqual([guard.x, guard.y], [1, 3]);
    }
  }
});
