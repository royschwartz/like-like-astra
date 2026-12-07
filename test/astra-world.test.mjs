import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeDungeon,
  sides,
  roomAt,
  restoreFirstFloor,
  passageDestination,
  environmentActions,
  environmentAt,
  lightGround,
  stepEnvironment,
  openBlastHole,
} from '../astra/world.js';

const at = (f, p) => f.x === p.x && f.y === p.y;
function player(dungeon, depth, room, x, y) {
  return { dungeon, depth, room, x, y, crowns: [false, false, false], items: [], love: 10, logLine() {} };
}

test('the first east passage has a matching wall lantern; restoring a visited room preserves extinguished lamps', () => {
  const dungeon = makeDungeon(7);
  const room = dungeon.levels[1].rooms[4];
  const east = (light) => light.kind === 'lantern' && light.x === 6 && light.y === 2;
  const west = room.lights.find((l) => l.kind === 'lantern' && l.x === 0 && l.y === 2);
  const original = room.lights.find(east);
  assert.ok(original.radius > 0);
  assert.equal(room.tiles[20], 'wall');
  assert.equal(room.tiles[27], 'passage');
  room.seen = Array(49).fill(true);
  room.lights = room.lights.filter((l) => l !== original);
  west.radius = 0;
  restoreFirstFloor({ dungeon });
  const added = room.lights.find(east);
  assert.ok(added.radius > 0);
  assert.equal(west.radius, 0);
  added.radius = 0;
  restoreFirstFloor({ dungeon });
  assert.deepEqual(room.lights.filter(east), [added]);
  assert.equal(added.radius, 0);
});

// Walk from the landing one square at a time, opening passages when reached.
// A sealed approach must never hide a boss, a checkpoint, or another way down.
function flood(dungeon, depth, start, crowns) {
  const queue = [start],
    seen = new Set();
  const level = dungeon.levels[depth];
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i],
      room = level.rooms[p.room],
      key = [p.room, p.x, p.y].join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    for (const [dir, side] of Object.entries(sides)) {
      const x = p.x + side.dx,
        y = p.y + side.dy,
        terrain = room.tiles[y * 7 + x];
      if (x < 0 || y < 0 || x > 6 || y > 6 || terrain === 'wall') continue;
      if (terrain === 'passage') {
        const walker = player(dungeon, depth, p.room, p.x, p.y);
        walker.items.push({ name: 'golden key' });
        for (const a of environmentActions(walker, { x, y }))
          if (/^(open|unlock|raise|clear) /.test(a.label)) a.run();
        const dst = passageDestination(dungeon, { depth, ...p }, dir, crowns);
        if (dst) queue.push(dst);
      } else queue.push({ room: p.room, x, y });
    }
  }
  return seen;
}

test('twelve authored levels preserve every landing, fixed temple and checkpoint', () => {
  const d = makeDungeon(7),
    other = makeDungeon(961);
  const beds = [],
    temples = [],
    machines = {};
  for (let depth = 1; depth <= 12; depth++) {
    const level = d.levels[depth],
      rooms = Object.values(level.rooms);
    assert.ok(rooms.length >= 6 && rooms.length <= 9);
    assert.deepEqual(level.rooms, other.levels[depth].rooms);
    const start =
      depth === 1
        ? d.entry
        : (() => {
            const r = rooms.find((r) => r.features.some((f) => f.to?.depth === depth - 1)),
              p = r.features.find((f) => f.to?.depth === depth - 1);
            return { room: r.id, x: p.x, y: p.y };
          })();
    const reachable = flood(d, depth, start, 0);
    for (const r of rooms) {
      assert.equal(r.tiles.length, 49);
      if (r.lordSlot !== undefined) temples[r.lordSlot] = [depth, r.id];
      for (const f of r.features) {
        if (f.kind === 'bed') beds.push(depth);
        if (['squeezer', 'refrigerator', 'healingMachine'].includes(f.kind))
          (machines[f.kind] ??= []).push(depth);
        if (f.kind === 'throneDoor' || f.kind === 'goldenDoor') continue;
        const k = [r.id, f.x, f.y].join(',');
        assert.equal(
          reachable.has(k),
          !(depth === 12 && r.id === 4),
          'access ' + depth + ' ' + k + ' ' + f.kind,
        );
        if (f.to?.depth) {
          const back = roomAt(d, f.to).features.find(
            (g) => at(g, f.to) && g.to?.depth === depth && g.to.room === r.id,
          );
          assert.ok(back, 'missing inverse of ' + depth + ' ' + r.id + ' ' + f.kind);
          assert.deepEqual([back.to.x, back.to.y], [f.x, f.y]);
          if (f.gear) assert.equal(back.gear, f.gear);
        }
      }
      assert.equal(
        reachable.has([r.id, 3, 3].join(',')),
        !(depth === 12 && r.id === 4),
        'room ' + depth + ' ' + r.id,
      );
    }
  }
  assert.deepEqual(beds, [2, 4, 7, 9]);
  assert.deepEqual(temples, [
    [11, 2],
    [11, 6],
    [12, 8],
  ]);
  assert.deepEqual(machines, {
    refrigerator: [1, 3, 5, 6, 9],
    squeezer: [2, 5, 7, 9],
    healingMachine: [3, 6, 9],
  });
  const approach = d.levels[12].throneApproach,
    room = roomAt(d, approach);
  assert.equal(Object.keys(d.levels[12].rooms[4].passages).length, 1);
  assert.equal(passageDestination(d, approach, 'n', 2), null);
  const unlocked = passageDestination(d, approach, 'n', 3);
  assert.equal(unlocked.room, 4);
  assert.ok(room.features.find((f) => f.kind === 'throneDoor'));
  assert.ok(flood(d, 12, approach, 3).has('4,3,1'));
});

test('fires consume straw, crystals pay once and distant floors freeze', () => {
  const d = makeDungeon(2),
    g = player(d, 4, 2, 4, 3),
    lower = structuredClone(d.levels[5]);
  const crystal = roomAt(d, g).features.find((f) => f.kind === 'crystal');
  const action = environmentActions(g, crystal).find((a) => a.label === 'break crystal');
  action.run();
  action.run();
  assert.equal(g.love, 13);
  const straw = d.levels[4].rooms[4];
  assert.ok(lightGround(straw, 1, 1));
  assert.ok(environmentAt(straw, 1, 1).fire);
  for (let i = 0; i < 30; i++) stepEnvironment(d.levels[4]);
  assert.equal(straw.tiles[8], 'ash');
  assert.deepEqual(d.levels[5], lower);
});

test('dry blasts open a reciprocal hole without sending water into the next floor or the throne', () => {
  const d = makeDungeon(17),
    p = { depth: 2, room: 4, x: 5, y: 2 },
    t = { depth: 11, room: 4, x: 3, y: 3 };
  assert.equal(openBlastHole(d, p), true);
  assert.deepEqual(roomAt(d, p).features.find((f) => at(f, p)).to, { ...p, depth: 3 });
  assert.equal(d.levels[3].elapsed, 0);
  const wet = { depth: 2, room: 4, x: 3, y: 3 };
  assert.equal(openBlastHole(d, wet), false);
  assert.equal(openBlastHole(d, t), false);
  assert.ok(!d.levels[12].rooms[4].features.some((f) => f.kind === 'ceiling'));
});

test('the sluice above the workshop empties the falls basin into it; the drain empties the workshop', () => {
  const d = makeDungeon(11),
    level = d.levels[2],
    falls = level.rooms[2],
    workshop = level.rooms[5];
  const count = (r) => r.tiles.filter((t) => t.includes('water')).length;
  const holding = count(falls),
    below = count(workshop),
    sluice = falls.sluice,
    drain = workshop.drain;
  environmentActions(player(d, 2, 2, sluice.x, sluice.y), sluice)
    .find((a) => a.label === 'open sluice')
    .run();
  for (let i = 0; i < 20; i++) stepEnvironment(level);
  assert.equal(count(falls), holding - 2);
  assert.equal(count(workshop), below + 2);
  environmentActions(player(d, 2, 2, sluice.x, sluice.y), sluice)
    .find((a) => a.label === 'shut sluice')
    .run();
  environmentActions(player(d, 2, 5, drain.x, drain.y), drain)
    .find((a) => a.label === 'open drain')
    .run();
  for (let i = 0; i < 20; i++) stepEnvironment(level);
  assert.equal(count(workshop), below);
  assert.equal(workshop.passages.w.kind, 'open');
  assert.equal(level.rooms[4].passages.e.flood, 0);
  environmentActions(player(d, 2, 5, drain.x, drain.y), drain)
    .find((a) => a.label === 'shut drain')
    .run();
  environmentActions(player(d, 2, 2, sluice.x, sluice.y), sluice)
    .find((a) => a.label === 'open sluice')
    .run();
  for (let i = 0; i < 10; i++) stepEnvironment(level);
  assert.equal(workshop.passages.w.kind, 'flooded');
  assert.equal(d.levels[3].elapsed, 0);
});

test('the golden door opens the tower with the toad key, and both holes bypass it', () => {
  const d = makeDungeon(5),
    p = player(d, 1, 1, 5, 3),
    target = { x: 6, y: 3 };
  assert.equal(passageDestination(d, p, 'e'), null);
  assert.equal(environmentActions(p, target).length, 0);
  p.items.push({ name: 'golden key', kind: 'golden key', slot: 'pocket' });
  environmentActions(p, target)
    .find((a) => a.label === 'unlock golden door')
    .run();
  assert.equal(passageDestination(d, p, 'e').room, 2);
  assert.equal(d.levels[1].rooms[2].features.find((f) => f.kind === 'stairsDown').locked, undefined);
  assert.equal(
    Object.values(d.levels[1].rooms)
      .flatMap((r) => r.features)
      .filter((f) => f.kind === 'hole').length,
    2,
  );
});

test('heavy air settles down an open shaft while the room below stays frozen', () => {
  const d = makeDungeon(5),
    upper = d.levels[4],
    source = upper.rooms[1],
    lower = d.levels[5].rooms[1];
  source.gas.fume = 4;
  for (let i = 0; i < 5; i++) stepEnvironment(upper, d);
  assert.equal(lower.gas.fume, 1);
  assert.equal(d.levels[5].elapsed, 0);
});

test('older saves gain the closer hole while preserving an established northwest shaft', () => {
  for (const prior of ['unseen', 'seen', 'rigged']) {
    const dungeon = makeDungeon(2);
    delete dungeon.firstFloorRevision;
    // Recreate the earlier authored shaft, which was in the northwest room.
    const oldEnds = [];
    for (const [depth, kind, below] of [
      [1, 'hole', 2],
      [2, 'ceiling', 1],
    ]) {
      const newRoom = dungeon.levels[depth].rooms[5];
      const f = newRoom.features.findIndex((p) => p.x === 3 && p.y === 3 && p.kind === kind);
      newRoom.features.splice(f, 1);
      const old = { kind, x: 2, y: 4, to: { depth: below, room: 0, x: 2, y: 4 } };
      dungeon.levels[depth].rooms[0].features.push(old);
      oldEnds.push(old);
    }
    if (prior === 'seen') {
      dungeon.levels[1].rooms[0].seen = Array(49).fill(false);
      dungeon.levels[1].rooms[0].seen[30] = true;
    }
    if (prior === 'rigged') oldEnds[0].gear = oldEnds[1].gear = { kind: 'rope', uses: 4 };
    restoreFirstFloor({ dungeon });
    restoreFirstFloor({ dungeon });
    assert.equal(
      dungeon.levels[1].rooms[5].features.some((f) => f.kind === 'hole'),
      true,
    );
    assert.equal(dungeon.levels[1].rooms[0].features.includes(oldEnds[0]), prior !== 'unseen');
    assert.equal(dungeon.levels[2].rooms[0].features.includes(oldEnds[1]), prior !== 'unseen');
    assert.equal(dungeon.levels[1].rooms[2].features.find((f) => f.kind === 'stairsDown').locked, undefined);
  }
});

test('revision-two saves with a known northwest rope gain a separate usable eastern route', () => {
  for (const obstacle of ['none', 'player', 'dropped gear', 'fixture below', 'both floors full']) {
    const dungeon = makeDungeon(19);
    dungeon.firstFloorRevision = 2;
    const g = player(dungeon, 1, obstacle === 'player' ? 5 : 4, 3, 3);
    const upper = dungeon.levels[1].rooms[5],
      lower = dungeon.levels[2].rooms[5];
    upper.features = upper.features.filter((f) => !(f.to?.depth === 2 && f.kind === 'hole'));
    lower.features = lower.features.filter(
      (f) => !(f.to?.depth === 1 && f.to.room === 5 && f.kind === 'ceiling'),
    );
    const rope = { kind: 'rope', name: 'rope', yards: 6, uses: 5 };
    const nw = { kind: 'hole', x: 2, y: 4, to: { depth: 2, room: 0, x: 2, y: 4 }, gear: rope };
    const back = { kind: 'ceiling', x: 2, y: 4, to: { depth: 1, room: 0, x: 2, y: 4 }, gear: rope };
    dungeon.levels[1].rooms[0].features.push(nw);
    dungeon.levels[2].rooms[0].features.push(back);
    upper.seen = Array(49).fill(true);
    upper.memory = Array.from({ length: 49 }, () => ({ name: 'tile', base: 'floor' }));
    const item = { kind: 'item', x: 3, y: 3, item: { kind: 'weapon', name: 'dagger' } };
    if (obstacle === 'dropped gear') upper.features.push(item);
    if (obstacle === 'fixture below') lower.features.push({ kind: 'chest', x: 3, y: 3, items: [] });
    if (obstacle === 'both floors full') {
      for (let y = 1; y <= 5; y++) for (let x = 1; x <= 5; x++) upper.features.push({ ...item, x, y });
      restoreFirstFloor(g);
      assert.equal(dungeon.firstFloorRevision, 2);
      assert.ok(!upper.features.some((f) => f.kind === 'hole'));
      upper.features = upper.features.filter((f) => !(f.kind === 'item' && f.x === 3 && f.y === 3));
    }
    restoreFirstFloor(g);
    restoreFirstFloor(g);
    assert.equal(dungeon.firstFloorRevision, 3);
    const openings = upper.features.filter((f) => f.kind === 'hole');
    assert.equal(openings.length, 1);
    const [f] = openings;
    assert.equal(f.to.depth, 2);
    assert.equal(f.to.room, 5);
    const foot = lower.features.find((q) => q.kind === 'ceiling' && q.x === f.x && q.y === f.y);
    assert.deepEqual(foot.to, { depth: 1, room: 5, x: f.x, y: f.y });
    assert.equal(upper.memory[f.y * 7 + f.x].base, 'hole');
    assert.ok(!lower.seen);
    assert.equal(dungeon.levels[1].rooms[0].features.find((q) => q === nw).gear, rope);
    assert.equal(dungeon.levels[2].rooms[0].features.find((q) => q === back).gear, rope);
    assert.equal(rope.uses, 5);
    if (obstacle === 'dropped gear') assert.ok(upper.features.includes(item));
    if (['player', 'dropped gear', 'fixture below'].includes(obstacle))
      assert.equal(Math.abs(f.x - 3) + Math.abs(f.y - 3), 1);
    else assert.deepEqual([f.x, f.y], [3, 3]);
    assert.deepEqual([g.x, g.y], [3, 3]);
  }
});
