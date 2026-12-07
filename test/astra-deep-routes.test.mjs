import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { mapCells, obstacles, paintAstra, rememberRoom, squareDescription } from '../astra/map.js';
import { stairsDownMask, stairsUpMask } from '../esoteric/symbols.js';
import { newItem } from '../astra/resources-catalog.js';
import { observeSquare } from '../astra/perception.js';
import { enter, narrowLoad, roomOf, travelActions } from '../astra/travel.js';
import {
  makeDungeon,
  passageDestination,
  restoreFirstFloor,
  roomAt,
  sides,
  stepEnvironment,
  environmentActions,
} from '../astra/world.js';

function besideWay(g, depth, room, way) {
  const place = { depth, room };
  const f = roomAt(g.dungeon, place).features.find((f) => f.way === way);
  enter(g, { ...place, x: f.x, y: f.y - 1 }, false);
  return f;
}
function chosen(g, label) {
  const options = view(g).event.options;
  const index = options.findIndex((o) => o.label === label);
  assert.notEqual(index, -1, label + ' among ' + options.map((o) => o.label));
  act(g, { type: 'choose', index });
}
function runFixture(g, f, label) {
  const action = travelActions(g, f).find((a) => a.label === label);
  assert.ok(action, label);
  const outcome = action.run();
  outcome?.complete?.();
  return outcome;
}

test('ordinary tower stairs occupy opposite outside walls, and all four bedrooms can be closed from inside', () => {
  const g = newGame({ seed: 27, opening: false });
  for (const level of g.dungeon.levels.slice(1)) {
    for (const room of Object.values(level.rooms)) {
      for (const [dir] of Object.entries(room.exits)) {
        const side = sides[dir];
        const x = side.x - side.dx,
          y = side.y - side.dy;
        assert.ok(
          !room.features.some((f) => f.kind === 'hole' && f.x === x && f.y === y),
          'open hole in a passage landing on ' + level.depth + '/' + room.id + '/' + dir,
        );
      }
      for (const f of room.features.filter((f) => f.kind === 'stairsDown')) {
        const back = roomAt(g.dungeon, f.to).features.find(
          (p) => p.kind === 'stairsUp' && p.x === f.to.x && p.y === f.to.y,
        );
        const [dir, side] = Object.entries(sides).find(([, s]) => s.x === f.x && s.y === f.y);
        assert.equal(room.exits[dir], undefined);
        for (const [r, stair, sideKey, depth, mask] of [
          [room, f, dir, level.depth, stairsDownMask],
          [roomAt(g.dungeon, f.to), back, side.opposite, f.to.depth, stairsUpMask],
        ]) {
          const s = sides[sideKey];
          enter(g, { depth, room: r.id, x: s.x - s.dx, y: s.y - s.dy }, false);
          rememberRoom(g);
          const cells = mapCells(g),
            cell = cells[s.y * 7 + s.x];
          assert.equal(cell.astraMark.name, stair.kind === 'stairsUp' ? 'stairs up' : 'stairs down');
          assert.equal(paintAstra(cell, s.x, s.y, { cells, size: 7, style: r.style }).mask, mask(sideKey));
        }
        assert.deepEqual([f.to.x, f.to.y], [sides[side.opposite].x, sides[side.opposite].y]);
        assert.equal(
          dir === 'e' || dir === 'w'
            ? Math.floor(room.id / 3) === Math.floor(f.to.room / 3)
            : room.id % 3 === f.to.room % 3,
          true,
        );
        assert.deepEqual(back.to, { depth: level.depth, room: room.id, x: f.x, y: f.y });
      }
      if (!room.features.some((f) => f.kind === 'bed')) continue;
      const dirs = Object.entries(room.passages);
      assert.equal(dirs.length, 1);
      const [dir, gate] = dirs[0],
        { x, y, dx, dy } = sides[dir];
      enter(g, { depth: level.depth, room: room.id, x: x - dx, y: y - dy }, false);
      for (const verb of [
        gate.kind === 'bars' ? 'raise bars' : 'open door',
        gate.kind === 'bars' ? 'lower bars' : 'shut door',
      ]) {
        const action = environmentActions(g, { x, y }).find((a) => a.label === verb);
        assert.ok(action, verb);
        action.run();
      }
      assert.equal(passageDestination(g.dungeon, g, dir), null);
    }
  }
});

test('a workshop hatch can be opened and shut from either side and cuts off the air while shut', () => {
  const g = newGame({ seed: 9, opening: false });
  const workshops = g.dungeon.levels.slice(1).flatMap((l) =>
    Object.values(l.rooms)
      .filter((r) => r.kind === 'workshop')
      .map((r) => [l, r]),
  );
  assert.equal(workshops.length, 4);
  for (const [level, r] of workshops) {
    const f = r.features.find((f) => f.hatch),
      below = roomAt(g.dungeon, f.to);
    const foot = below.features.find((q) => q.x === f.to.x && q.y === f.to.y && q.kind === 'ceiling');
    assert.strictEqual(foot.hatch, f.hatch);
    enter(g, { depth: level.depth, room: r.id, x: f.x, y: f.y - 1 }, false);
    assert.deepEqual(
      travelActions(g, f).map((a) => a.label),
      ['open hatch'],
    );
    assert.equal(squareDescription(g, f.x, f.y).includes('shut'), true);
    r.gas.fume = 3;
    for (let i = 0; i < 5; i++) stepEnvironment(level, g.dungeon);
    assert.ok(!below.gas.fume);
    runFixture(g, f, 'open hatch');
    for (let i = 0; i < 5; i++) stepEnvironment(level, g.dungeon);
    assert.ok(below.gas.fume);
    assert.ok(travelActions(g, f).some((a) => a.label === 'jump down'));
    enter(g, f.to, false);
    runFixture(g, foot, 'shut hatch');
    assert.equal(f.hatch.shut, true);
  }
});

test('a shut hatch supports a walker and loose gear; lifting it reveals the opening and drops the gear', () => {
  const g = newGame({ seed: 18, opening: false });
  enter(g, { depth: 2, room: 5, x: 2, y: 3 }, false);
  const room = roomOf(g);
  const lid = room.features.find((f) => f.kind === 'hole' && f.hatch);
  const square = lid.y * 7 + lid.x;
  const dagger = newItem('dagger');
  room.features.push({ kind: 'item', item: dagger, x: lid.x, y: lid.y });
  rememberRoom(g);
  assert.equal(obstacles(room)[square], 'tile');
  assert.match(mapCells(g)[square].label, /dagger · hatch, shut/);
  assert.match(observeSquare(g, lid.x, lid.y, lid), /dagger · hatch, shut/);
  act(g, { type: 'travel', x: lid.x, y: lid.y });
  chosen(g, 'take dagger');
  assert.ok(g.items.includes(dagger));
  act(g, { type: 'move', dir: 's' });
  assert.deepEqual([g.x, g.y], [lid.x, lid.y]);
  const companion = {
    kind: 'animal',
    name: 'dog',
    hp: 5,
    friend: true,
    depth: g.depth,
    room: g.room,
    x: lid.x,
    y: lid.y - 1,
  };
  g.dungeon.levels[g.depth].animals.push(companion);
  const vial = { kind: 'item', item: newItem('vial'), x: lid.x, y: lid.y };
  room.features.push(vial);
  runFixture(g, lid, 'open hatch');
  assert.equal(Math.max(Math.abs(g.x - lid.x), Math.abs(g.y - lid.y)), 1);
  assert.notDeepEqual([g.x, g.y], [companion.x, companion.y]);
  assert.deepEqual([companion.x, companion.y], [lid.x, lid.y - 1]);
  assert.equal(obstacles(room)[square], 'hole');
  assert.ok(!room.features.includes(vial));
  assert.ok(roomAt(g.dungeon, lid.to).features.includes(vial));
  assert.deepEqual([vial.x, vial.y], [lid.to.x, lid.to.y]);

  runFixture(g, lid, 'shut hatch');
  Object.assign(companion, { x: lid.x, y: lid.y });
  runFixture(g, lid, 'open hatch');
  assert.ok(lid.hatch.shut);
  enter(g, lid.to, false);
  const ceiling = roomOf(g).features.find((f) => f.kind === 'ceiling' && f.hatch);
  runFixture(g, ceiling, 'open hatch');
  assert.ok(lid.hatch.shut);
  assert.deepEqual([companion.depth, companion.x, companion.y], [2, lid.x, lid.y]);
});

test('a transparent vessel and a pool show the liquid colour; an empty or opaque vessel shows chalk', () => {
  const g = newGame({ seed: 18, opening: false });
  enter(g, { depth: 2, room: 5, x: 2, y: 3 }, false);
  const room = roomOf(g);
  const dose = { color: 'deep green' };
  for (const name of ['vial', 'flask', 'jar', 'wine bottle', 'bottle', 'pot']) {
    const item = newItem(name);
    const feature = { kind: 'item', item, x: 2, y: 4 };
    room.features.push(feature);
    const mark = () => mapCells(g)[30].astraMark;
    assert.equal(mark().color, null);
    item.doses.push(dose);
    assert.equal(mark().color, name === 'pot' ? null : dose.color);
    room.features.splice(room.features.indexOf(feature), 1);
  }
  room.features.push({ kind: 'pool', name: 'deep green essence', dose, x: 1, y: 4 });
  const pool = mapCells(g)[29].astraMark;
  assert.deepEqual([pool.name, pool.glyph, pool.color], ['deep green essence', '~', 'deep green']);
});

test('each special way has its own cost, restriction, and permanent damage', () => {
  const g = newGame({ seed: 5, opening: false });
  for (const [depth, r, way, down, up] of [
    [2, 7, 'root', [4, 0], [4, 2]],
    [4, 5, 'wheel', [10, 2], [10, 2]],
    [6, 3, 'chimney', [8, 1], [8, 4]],
    [8, 7, 'slope', [6, 0], [6, 1]],
  ]) {
    g.energy = 8;
    const f = besideWay(g, depth, r, way);
    const lower = runFixture(g, f, 'climb down · ' + way);
    assert.deepEqual([lower.turns, lower.effortTurns], down);
    const foot = roomOf(g).features.find((q) => q.way === way);
    const upper = runFixture(g, foot, 'climb up · ' + way);
    assert.deepEqual([upper.turns, upper.effortTurns], up);
  }
  const chimney = besideWay(g, 6, 3, 'chimney'),
    pack = newItem('backpack', { slot: 'worn' });
  g.items.push(pack);
  assert.equal(narrowLoad(g), true);
  assert.equal(runFixture(g, chimney, 'climb down · chimney'), 0);
  g.items = [newItem('satchel', { slot: 'worn' })];
  assert.equal(narrowLoad(g), false);
  const root = besideWay(g, 2, 7, 'root');
  g.items = [newItem('dagger', { slot: 'hand' })];
  runFixture(g, root, 'cut root');
  assert.ok(!root.way);
  assert.ok(!roomAt(g.dungeon, root.to).features.find((f) => f.way === 'root'));
  assert.ok(travelActions(g, root).some((a) => a.label === 'jump down'));
});

test('the hidden wall gives a close sign; digging opens it on both sides', () => {
  const g = newGame({ seed: 21, opening: false });
  enter(g, { depth: 8, room: 4, x: 3, y: 1 }, false);
  const wall = { x: 3, y: 0 };
  assert.match(squareDescription(g, 3, 0), /draught/);
  assert.deepEqual(environmentActions(g, wall), []);
  g.items = [newItem('pickaxe', { slot: 'hand' })];
  const digging = environmentActions(g, wall)
    .find((a) => a.label === 'dig through wall')
    .run();
  assert.equal(digging.turns, 10);
  for (let i = 0; i < 2; i++) digging.progress();
  g.energy = 1;
  const resumed = environmentActions(g, wall)
    .find((a) => a.label === 'dig through wall')
    .run();
  assert.equal(resumed.effortTurns, 1);
  assert.equal(resumed.turns, 5);
  for (let i = 0; i < resumed.turns; i++) resumed.progress();
  resumed.complete();
  assert.equal(passageDestination(g.dungeon, g, 'n'), null);
  g.energy = 1;
  const final = environmentActions(g, wall)
    .find((a) => a.label === 'dig through wall')
    .run();
  assert.equal(final.turns, 3);
  assert.equal(passageDestination(g.dungeon, g, 'n'), null);
  for (let i = 0; i < final.turns; i++) final.progress();
  final.complete();
  const there = passageDestination(g.dungeon, g, 'n');
  assert.deepEqual(there, { depth: 8, room: 1, x: 3, y: 5 });
  assert.deepEqual(passageDestination(g.dungeon, there, 's'), { depth: 8, room: 4, x: 3, y: 1 });
});

test('a freshly dealt shaft leaves passage mouths clear; saved rigged or seen holes are skirted', () => {
  for (const protectedBy of ['none', 'seen', 'rope', 'belongings']) {
    const dungeon = makeDungeon(13);
    delete dungeon.deepRoutesRevision;
    for (const [depth, kind] of [
      [3, 'hole'],
      [4, 'ceiling'],
    ]) {
      const room = dungeon.levels[depth].rooms[0];
      const f = room.features.find((f) => f.kind === kind && f.x === 2 && f.y === 4);
      f.x = f.to.x = 3;
      f.y = f.to.y = 5;
      if (protectedBy === 'rope') f.gear = { kind: 'rope' };
    }
    const sand = dungeon.levels[3].rooms[0];
    if (protectedBy === 'seen') {
      sand.seen = Array(49).fill(false);
      sand.seen[38] = true;
    }
    if (protectedBy === 'belongings')
      sand.features.push({ kind: 'item', x: 2, y: 4, item: { name: 'letter' } });
    restoreFirstFloor({ dungeon });
    const hole = sand.features.find((f) => f.kind === 'hole');
    const p = passageDestination(dungeon, { depth: 3, room: 3, x: 3, y: 1 }, 'n');
    assert.equal(p.room, 0);
    assert.deepEqual([hole.x, hole.y], protectedBy === 'none' ? [2, 4] : [3, 5]);
    assert.notDeepEqual([p.x, p.y], [hole.x, hole.y]);
    assert.equal(passageDestination(dungeon, { ...p, x: 3, y: 5 }, 's').room, 3);
  }
});

test('looking into a hole takes no turn and names only ground receiving light below', () => {
  const g = newGame({ seed: 27, opening: false });
  const h = roomOf(g).features.find((f) => f.kind === 'hole');
  enter(g, { depth: 0, room: 0, x: h.x - 1, y: h.y }, false);
  rememberRoom(g);
  act(g, { type: 'travel', x: h.x, y: h.y });
  const turn = g.turn;
  chosen(g, 'look down');
  assert.equal(g.page.id, 'report');
  assert.equal(g.turn, turn);
  assert.ok(view(g).event.lines.some((l) => l.text.includes('below · ')));
  const r = roomOf(g);
  act(g, { type: 'back' });
  g.effects.blind = { left: 10 };
  const out = runFixture(g, h, 'look down').report;
  assert.deepEqual(out.lines, ['dark']);
  assert.equal(roomOf(g), r);
});

test('unexplored workshops can receive new hatches without breaking a remembered adjoining wall', () => {
  for (const remembered of [false, true]) {
    const d = makeDungeon(13);
    delete d.deepRoutesRevision;
    // The older sixth-floor plan had solid rock where room 5 now lies.
    const level = d.levels[6];
    const added = level.rooms[5];
    for (const [dir, id] of Object.entries(added.exits)) {
      const side = sides[sides[dir].opposite],
        room = level.rooms[id];
      const index = side.y * 7 + side.x;
      delete room.exits[sides[dir].opposite];
      delete room.passages[sides[dir].opposite];
      room.tiles[index] = room.beds[index] = 'wall';
      if (remembered && id === 2) {
        room.seen = Array(49).fill(false);
        room.seen[index] = true;
      }
    }
    delete level.rooms[5];
    const workshop = d.levels[5].rooms[5];
    workshop.features = workshop.features.filter((f) => !f.hatch);
    restoreFirstFloor({ dungeon: d });
    const hatch = workshop.features.find((f) => f.hatch);
    if (remembered) {
      assert.ok(!hatch);
      assert.ok(!level.rooms[5]);
      assert.equal(level.rooms[2].tiles[45], 'wall');
    } else {
      assert.deepEqual(hatch.to, { depth: 6, room: 5, x: 3, y: 3 });
      const foot = level.rooms[5].features.find((f) => f.hatch);
      assert.strictEqual(foot.hatch, hatch.hatch);
      assert.equal(passageDestination(d, { depth: 6, room: 2, x: 3, y: 5 }, 's').room, 5);
    }
  }
});

test('the approach to the flooded throat and the narrow room carries the warning on the map', () => {
  const g = newGame({ seed: 382, opening: false });
  enter(g, { depth: 6, room: 1, x: 1, y: 3 }, false);
  rememberRoom(g);
  assert.match(mapCells(g)[21].astraMark.name, /under water/);
  enter(g, { depth: 6, room: 0, x: 3, y: 5 }, false);
  rememberRoom(g);
  assert.match(mapCells(g)[45].astraMark.name, /narrow, under water/);
});
