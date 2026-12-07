import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, act, view } from '../astra/game.js';
import { paintAstra, rememberRoom, mapCells, squareDescription, vision } from '../astra/map.js';
import { affect } from '../astra/resources-body.js';
import { enter, roomOf } from '../astra/travel.js';

function setup(depth, room, x, y) {
  const game = newGame({ seed: 17, opening: false });
  enter(game, { depth, room, x, y });
  rememberRoom(game);
  return game;
}
const options = (g) => view(g).event?.options.map((o) => o.label) ?? [];
function choose(g, label) {
  const index = options(g).indexOf(label);
  assert.notEqual(index, -1, label + ' offered');
  act(g, { type: 'choose', index });
}

test('keyboard walks over a plant, a tap can inspect it, and bumping a stair descends', () => {
  const g = setup(5, 1, 2, 3);
  // The root grows at 1,3 on the only westward route around the thorn wall.
  act(g, { type: 'move', dir: 'w' });
  assert.deepEqual([g.x, g.y, g.page], [1, 3, null]);
  act(g, { type: 'move', dir: 'e' });
  act(g, { type: 'travel', x: 1, y: 3 });
  assert.equal(g.page.id, 'feature');
  const e = setup(3, 2, 5, 3);
  act(e, { type: 'move', dir: 'e' });
  assert.deepEqual([e.depth, e.room, e.x, e.y, e.page], [4, 0, 1, 3, null]);
});

test('dark taps explore toward the finger, dark gaze opens sight and smoke cuts it short', () => {
  const g = setup(3, 0, 5, 5),
    r = roomOf(g);
  // The two open passages light the southeast. The northwest corner is dark.
  g.dungeon.levels[3].animals.length = 0;
  const to = { x: 1, y: 1 };
  assert.equal(vision(g)[8], false);
  const initial = act(g, { type: 'look', ...to })[0].path;
  assert.ok(initial.length && initial.length < 4);
  const p = { x: g.x, y: g.y };
  act(g, { type: 'travel', ...to });
  assert.notDeepEqual({ x: g.x, y: g.y }, p);
  for (let i = 0; i < 8 && g.going; i++) act(g, { type: 'continue' });
  assert.deepEqual([g.x, g.y], [1, 1]);
  affect(g, 'dark gaze', 100);
  assert.ok(vision(g)[40]);
  r.gas.smoke = 5;
  assert.equal(vision(g)[40], false);
  affect(g, 'blind', 4);
  assert.equal(vision(g).filter(Boolean).length, 1);
});

test('unseen and remembered cells never disclose a moving animal', () => {
  const g = setup(3, 0, 5, 5),
    r = roomOf(g),
    level = g.dungeon.levels[3];
  const animal = level.animals[0];
  Object.assign(animal, { room: r.id, x: 1, y: 1 });
  assert.equal(mapCells(g)[8].state, 'unknown');
  assert.equal(mapCells(g)[8].thing, null);
  affect(g, 'dark gaze', 100);
  rememberRoom(g);
  // Dark gaze reveals this distant animal's figure. Its species is still unknown.
  assert.equal(mapCells(g)[8].astraMark.name, 'animal');
  assert.equal(mapCells(g)[8].thing.kind, 'animal');
  delete g.effects['dark gaze'];
  const memory = mapCells(g)[8];
  assert.equal(memory.state, 'remembered');
  assert.notEqual(memory.astraMark.name, 'animal');
  assert.equal(memory.thing, null);
});

test('ground observations distinguish bag and bucket signs, item condition, light and terrain', () => {
  const g = setup(1, 4, 3, 3);
  const feature = { kind: 'item', x: 3, y: 2 };
  roomOf(g).features.push(feature);
  for (const [item, glyph, observation] of [
    [{ name: 'sack', kind: 'bag', wear: 3 }, '(', 'ruined sack, dirt'],
    [{ name: 'bucket', kind: 'bag' }, '!', 'bucket, dirt'],
    [{ name: 'candle', kind: 'light', lit: true, fuel: 20 }, '!', 'candle, lit, dirt'],
    [{ name: 'dagger', kind: 'weapon', damage: 2, wear: 3 }, '↑', 'broken dagger, dirt'],
  ]) {
    feature.item = item;
    assert.equal(mapCells(g)[17].astraMark.glyph, glyph);
    assert.equal(squareDescription(g, feature.x, feature.y), observation);
  }
});

test('the wall can be targeted to cut thorns or extinguish an actual lantern', () => {
  const g = setup(5, 1, 1, 2),
    r = roomOf(g);
  g.items.push({ name: 'dagger', kind: 'weapon', wear: 0, slot: 'hand' });
  act(g, { type: 'travel', x: 0, y: 2 });
  assert.equal(g.page.id, 'feature');
  choose(g, 'cut thorns');
  assert.ok(r.cutWall.includes(14));
  assert.equal(r.tiles[14], 'wall');
  const h = setup(0, 0, 1, 3),
    lamp = roomOf(h).lights.find((l) => l.x === 0);
  act(h, { type: 'travel', x: lamp.x, y: lamp.y });
  choose(h, 'put out lantern');
  assert.equal(lamp.radius, 0);
  assert.equal(mapCells(h)[lamp.y * 7 + lamp.x].astraMark.name, 'lantern, cold');
});

test('closed ordinary and great gates have discernible signs; the great gate shows its three slots', () => {
  const g = setup(2, 3, 3, 5);
  assert.equal(mapCells(g)[45].astraMark.name, 'door, shut');
  act(g, { type: 'move', dir: 's' });
  choose(g, 'open door');
  assert.equal(mapCells(g)[45].astraMark.base, 'door');
  const t = setup(12, 7, 3, 1);
  act(t, { type: 'travel', x: 3, y: 0 });
  assert.equal(t.page.id, 'feature');
  assert.equal(view(t).event.lines.filter((l) => l.text.includes('empty')).length, 3);
  assert.equal(t.room, 7);
  t.crowns = [true, true, true];
  act(t, { type: 'back' });
  assert.equal(mapCells(t)[3].astraMark.base, 'door');
  act(t, { type: 'travel', x: 3, y: 0 });
  assert.equal(t.room, 4);
});

test('a flat ladder spans a burning tile and leaves the air above it active', () => {
  const g = setup(4, 2, 3, 1),
    r = roomOf(g);
  r.features.push({ kind: 'bridge', name: 'wooden ladder', x: 3, y: 1, gear: { name: 'wooden ladder' } });
  const hp = g.hp;
  g.dungeon.levels[4].animals.length = 0;
  act(g, { type: 'wait' });
  assert.equal(g.hp, hp);
  Object.assign(g, { x: 2, y: 1 });
  rememberRoom(g);
  assert.equal(mapCells(g)[10].astraMark.glyph, 'H');
  Object.assign(g, { x: 3, y: 1, energy: 0, stillTurns: 0 });
  r.gas['dead air'] = 6;
  act(g, { type: 'wait' });
  assert.ok(g.hp < hp || g.energy < 1);
});

test('an open passage shows a trail of cave stones across the gap on either axis', () => {
  const g = setup(1, 4, 3, 4), cells = mapCells(g);
  const env = { size: 7, cells, roomKey: 1 };
  const east = paintAstra(cells[27], 6, 3, env);
  assert.equal(east.passage, 'east');
  assert.ok(east.mask);
  const north = paintAstra({ ...cells[27], t: 'door', state: 'visible' }, 3, 0, env);
  assert.equal(north.passage, 'north');
  assert.notEqual(east.mask, north.mask);
  assert.equal(paintAstra({ ...cells[27], state: 'unknown' }, 6, 3, env).mask, undefined);
});
