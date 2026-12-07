import assert from 'node:assert/strict';
import test from 'node:test';
import { newGame, act, view } from '../astra/game.js';
import { lighting, mapCells, obstacles, rememberRoom } from '../astra/map.js';
import { newItem } from '../astra/resources-catalog.js';
import { occupies } from '../astra/life-space.js';
import { abyssRim, enter, roomOf, shaftObservation, shaftSound, travelActions } from '../astra/travel.js';
import { restoreFirstFloor } from '../astra/world.js';
import { makeRng, float } from '../src/rng.js';

const abyss = { depth: 10, room: 2 };
const temple = { depth: 11, room: 2 };
const openings = (g) => g.dungeon.levels[10].rooms[2].features.filter((f) => f.abyss);
const choose = (g, label) => {
  const i = view(g).event?.options.findIndex((o) => o.label === label);
  assert.ok(i >= 0, label);
  act(g, { type: 'choose', index: i });
};
const at = (p, q) => p.x === q.x && p.y === q.y;
function option(g, p, name) {
  const result = travelActions(g, p).find((a) => a.label === name);
  assert.ok(result, name);
  return result;
}

test('nine openings face nine matching ceilings, all have an accessible ledge and the central square can be touched', () => {
  const g = newGame({ seed: 19, opening: false });
  enter(g, { ...abyss, x: 1, y: 3 }, false);
  rememberRoom(g);
  const upper = roomOf(g),
    holes = openings(g),
    lower = g.dungeon.levels[11].rooms[2],
    bars = obstacles(upper);
  assert.equal(holes.length, 9);
  assert.equal(lower.features.filter((f) => f.abyss && f.kind === 'ceiling').length, 9);
  assert.equal(bars.filter((t) => t === 'hole').length, 9);
  assert.equal(mapCells(g)[22].astraMark.name, 'you');
  for (const f of holes) {
    assert.deepEqual(f.to, { ...temple, x: f.x, y: f.y });
    assert.equal(f.yards, 6);
    assert.match(shaftObservation(f), /six-yard/);
    assert.ok(abyssRim(g, f).length);
    for (const p of abyssRim(g, f)) assert.notEqual(bars[p.y * 7 + p.x], 'hole');
  }
  const center = holes.find((f) => f.x === 3 && f.y === 3);
  assert.equal(mapCells(g)[24].astraMark.name, 'abyss');
  act(g, { type: 'travel', x: 3, y: 3 });
  assert.equal(g.page.id, 'feature');
  choose(g, 'look down');
  assert.ok(view(g).event.lines.some((line) => line.text.startsWith('below ·')));
  assert.ok(view(g).event.lines.some((line) => line.text.startsWith('southeast ·')));
  choose(g, 'back');
  // The great body's two squares include the exact square under the middle.
  const lord = g.lords[0],
    prior = [lord.x, lord.y];
  assert.ok(occupies(lord, center.x, center.y));
  const action = option(g, center, 'jump down').run();
  action.complete();
  assert.equal(g.depth, 11);
  assert.equal(g.room, 2);
  assert.ok(!occupies(lord, g.x, g.y));
  assert.deepEqual([lord.x, lord.y], prior);
  assert.equal(Math.max(Math.abs(g.x - center.x), Math.abs(g.y - center.y)), 1);
});

test('short rope cannot serve the abyss. A full rope stays at one square and returns to its ledge', () => {
  const g = newGame({ seed: 27, opening: false });
  enter(g, { ...abyss, x: 5, y: 3 }, false);
  const target = openings(g).find((f) => f.x === 4 && f.y === 3);
  g.items = [newItem('rope', { slot: 'hand', yards: 3 })];
  assert.deepEqual(
    travelActions(g, target).map((a) => a.label),
    ['jump down', 'look down'],
  );
  const full = newItem('rope', { slot: 'hand', yards: 6 });
  g.items = [full];
  option(g, target, 'secure the rope and let it down').run().complete();
  assert.equal(openings(g).filter((f) => f.gear).length, 1);
  option(g, target, 'climb down').run().complete();
  assert.deepEqual([g.depth, g.room, g.x, g.y], [11, 2, 4, 3]);
  const foot = roomOf(g).features.find((f) => f.kind === 'ceiling' && at(f, target));
  assert.strictEqual(foot.gear, full);
  assert.equal(full.uses, 7);
  option(g, foot, 'climb up').run().complete();
  assert.equal(g.depth, 10);
  assert.ok(abyssRim(g, target).some((p) => at(g, p)));
  assert.equal(full.uses, 6);
});

test('a lamp shines through each uncovered opening only at the matching square below', () => {
  const g = newGame({ seed: 27, opening: false }),
    lower = g.dungeon.levels[11].rooms[2];
  const upper = g.dungeon.levels[10].rooms[2];
  lower.lights = [];
  upper.lights = [];
  for (const room of [upper, lower]) {
    room.tiles = room.tiles.map((t) => (t === 'passage' ? 'rock' : t));
  }
  enter(g, { ...temple, x: 1, y: 3 }, false);
  assert.equal(lighting(g, { player: false }).lit.filter(Boolean).length, 0);
  upper.lights = [{ kind: 'lantern', x: 3, y: 3, radius: 1 }];
  const lit = lighting(g, { player: false }).lit;
  assert.equal(lit.filter(Boolean).length, 5);
  assert.equal(lit[24], true);
  assert.equal(lit[16], false);
  // A study uses the observer's flame upstairs. It never lights its neighbours
  // below as if the observer were already standing in the temple.
  upper.lights = [];
  enter(g, { ...abyss, x: 1, y: 3 }, false);
  g.items = [newItem('torch', { slot: 'hand', lit: true, fuel: 25 })];
  const below = lighting({ ...g, ...temple, x: 2, y: 3 }, { player: false, observer: g }).lit;
  assert.ok(below[23]);
  assert.ok(!below[22]);
  const f = openings(g)[0];
  assert.match(shaftSound(g, f), /below/);
  f.hatch = { shut: true };
  assert.equal(shaftSound(g, f), null);
});

test('old saves keep explored floor tiles and possessions; an unexplored abyss expands around an existing rope', () => {
  for (const protection of ['none', 'memory', 'item']) {
    const g = newGame({ seed: 19, opening: false });
    delete g.dungeon.abyssRevision;
    const upper = g.dungeon.levels[10].rooms[2],
      lower = g.dungeon.levels[11].rooms[2];
    for (const r of [upper, lower])
      r.features = r.features.filter((f) => !f.abyss || (f.x === 2 && f.y === 4));
    const f = upper.features.find((f) => f.kind === 'hole'),
      foot = lower.features.find((f) => f.kind === 'ceiling');
    delete f.abyss;
    delete foot.abyss;
    const rope = newItem('rope', { uses: 3, yards: 6 });
    f.gear = foot.gear = rope;
    if (protection === 'memory') {
      upper.seen = Array(49).fill(false);
      upper.seen[24] = true;
    }
    if (protection === 'item') upper.features.push({ kind: 'item', x: 3, y: 3, item: newItem('dagger') });
    restoreFirstFloor(g);
    assert.equal(upper.features.filter((o) => o.kind === 'hole').length, protection === 'none' ? 9 : 1);
    assert.strictEqual(f.gear, rope);
    assert.strictEqual(foot.gear, rope);
    assert.equal(rope.uses, 3);
  }
});

test('the actual landing terrain changes fall severity, including soft ground, deep water and shards', () => {
  const g = newGame({ seed: 19, opening: false });
  // This fixed roll breaks a bone on rock and misses both injuries on soft ash.
  let seed = 1;
  for (; ; seed++) {
    const r = makeRng(seed);
    let a = float(r),
      b = float(r);
    if (a > 0.05 && a < 0.1 && b > 0.3) break;
  }
  for (const [terrain, broken, wet, cuts] of [
    ['rock', true, false, false],
    ['ash', false, false, false],
    ['deep water', false, true, false],
    ['shards', true, false, true],
  ]) {
    enter(g, { ...abyss, x: 5, y: 3 }, false);
    g.rng = makeRng(seed);
    g.injuries = [];
    g.effects = {};
    g.items = [];
    const f = openings(g).find((f) => f.x === 4 && f.y === 3);
    const r = g.dungeon.levels[11].rooms[2];
    r.tiles[f.y * 7 + f.x] = terrain;
    option(g, f, 'jump down').run().complete();
    assert.equal(
      g.injuries.some((w) => w.name === 'broken leg'),
      broken,
      terrain,
    );
    assert.equal(!!g.effects.wet, wet, terrain);
    assert.equal(
      g.injuries.some((w) => w.name === 'bleeding feet'),
      cuts,
      terrain,
    );
  }
  assert.equal(g.dungeon.levels[6].rooms[4].tiles[3 * 7 + 2], 'deep water');
  assert.equal(g.dungeon.levels[8].rooms[4].tiles[4 * 7 + 2], 'foul water');
});
