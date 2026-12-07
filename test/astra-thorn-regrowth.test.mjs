import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDungeon } from '../astra/world.js';
import { cuttableThorns, cutThorns, stepEnvironment } from '../astra/world-environment.js';

function advance(level, turns) {
  for (let i = 0; i < turns; i++) stepEnvironment(level);
}

test('the cutter and the visible target share exact ground, wall and passage classifications', () => {
  const { levels } = makeDungeon(27);
  const level = levels[1], path = level.rooms[7];
  for (const [x, y, kind] of [[1, 1, 'thorns'], [2, 1, null], [0, 2, 'thorny wall'], [6, 3, 'thorn passage']]) {
    assert.equal(cuttableThorns(path, x, y, level), kind);
    assert.equal(cutThorns(path, x, y, level), kind !== null);
    assert.equal(cuttableThorns(path, x, y, level), null);
  }
  const prison = levels[5].rooms[1];
  assert.equal(cuttableThorns(prison, 1, 1), 'brambles');
  assert.equal(cuttableThorns(prison, 3, 6), null);
  assert.equal(cuttableThorns(path, -1, 1, level), null);
});

test('cut thorns, brambles and wall lengths return to their own squares after 250 active turns', () => {
  const dungeon = makeDungeon(27);
  const first = dungeon.levels[1], fifth = dungeon.levels[5];
  const path = first.rooms[7], prison = fifth.rooms[1];
  assert.equal(path.tiles[8], 'thorns');
  assert.equal(prison.tiles[8], 'brambles');
  advance(first, 9);
  assert.ok(cutThorns(path, 1, 1, first));
  assert.ok(cutThorns(path, 0, 2, first));
  assert.ok(cutThorns(prison, 1, 1, fifth));
  assert.equal(cutThorns(path, 1, 1, first), false);
  assert.equal(cutThorns(path, 0, 2, first), false);
  advance(first, 249);
  assert.equal(path.tiles[8], 'dirt');
  assert.deepEqual(path.cutWall, [14]);
  assert.equal(prison.tiles[8], 'dirt');
  assert.equal(fifth.elapsed, 0);

  const reopened = structuredClone(first);
  advance(reopened, 1);
  assert.equal(reopened.rooms[7].tiles[8], 'thorns');
  assert.equal(reopened.rooms[7].beds[8], 'thorns');
  assert.deepEqual(reopened.rooms[7].cutWall, []);
  advance(fifth, 250);
  assert.equal(prison.tiles[8], 'brambles');
  assert.equal(prison.beds[8], 'brambles');
});

test('regrowth preserves floodwater, fire, a replacement ground and an opened wall', () => {
  const level = makeDungeon(27).levels[1], path = level.rooms[7];
  const changes = [[1, 1, 'deep water'], [4, 1, 'fire'], [1, 2, 'rubble']];
  for (const [x, y, change] of changes) {
    assert.ok(cutThorns(path, x, y, level));
    const i = y * 7 + x;
    path.tiles[i] = change;
    if (change === 'rubble') path.beds[i] = change;
    if (change === 'fire') path.fire[i] = -1;
  }
  assert.ok(cutThorns(path, 0, 2, level));
  path.tiles[14] = path.beds[14] = 'passage';
  advance(level, 250);
  for (const [x, y, change] of changes) assert.equal(path.tiles[y * 7 + x], change);
  assert.equal(path.beds[8], 'dirt');
  assert.equal(path.beds[15], 'rubble');
  assert.equal(path.tiles[14], 'passage');
});

test('the same thorn passage opens and regrows from either end, including independently stored old mouths', () => {
  for (const split of [false, true]) {
    let level = makeDungeon(27).levels[1];
    if (split) level = JSON.parse(JSON.stringify(level));
    const path = level.rooms[7], home = level.rooms[8];
    const east = path.passages.e, west = home.passages.w;
    assert.equal(east === west, !split);
    assert.equal(cutThorns(path, 6, 3), false);
    assert.ok(split ? cutThorns(home, 0, 3, level) : cutThorns(path, 6, 3, level));
    assert.deepEqual([east.kind, west.kind], ['open', 'open']);
    assert.equal(cutThorns(path, 6, 3, level), false);
    advance(level, 249);
    const reopened = structuredClone(level);
    const a = reopened.rooms[7].passages.e, b = reopened.rooms[8].passages.w;
    assert.equal(a.kind, 'open');
    advance(reopened, 1);
    assert.deepEqual([a, b], [{ kind: 'thorns', closed: false }, { kind: 'thorns', closed: false }]);
    assert.equal(reopened.rooms[7].passages.e, a);
    assert.equal(reopened.rooms[8].passages.w, b);
    assert.equal(a === b, !split);
    assert.ok(cutThorns(reopened.rooms[7], 6, 3, reopened));
  }
});

test('regrowth cannot reattach a removed mouth, replace a new passage, or undo a flooded crossing', () => {
  for (const change of ['deleted', 'replaced', 'flooded']) {
    const level = makeDungeon(27).levels[1], path = level.rooms[7], far = level.rooms[8];
    assert.ok(cutThorns(path, 6, 3, level));
    if (change === 'deleted') delete far.passages.w;
    if (change === 'replaced') far.passages.w = { kind: 'open', closed: false };
    if (change === 'flooded') Object.assign(path.passages.e, { kind: 'flooded', flood: 2 });
    advance(level, 250);
    assert.equal(path.passages.e.kind, change === 'flooded' ? 'flooded' : 'open');
    assert.equal(far.passages.w?.kind, { deleted: undefined, replaced: 'open', flooded: 'flooded' }[change]);
    assert.equal(path.passages.e.thornRegrowAt, undefined);
  }
});

test('historically accepted three-argument cuts on ground and walls remain permanent', () => {
  const level = makeDungeon(27).levels[1], room = level.rooms[7];
  assert.ok(cutThorns(room, 1, 1));
  assert.ok(cutThorns(room, 0, 2));
  advance(level, 251);
  assert.equal(room.tiles[8], 'dirt');
  assert.deepEqual(room.cutWall, [14]);
});
