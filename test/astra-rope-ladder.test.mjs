import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { rememberRoom } from '../astra/map.js';
import { describeItem, inventoryActions } from '../astra/resources.js';
import { newItem } from '../astra/resources-catalog.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { enter, roomOf, travelActions } from '../astra/travel.js';
import { makeRng } from '../src/rng.js';
import { journeyAction } from './fixtures/astra-journeys.js';
import { outwardAndHome, returnGestures } from './fixtures/astra-return.js';

function play(g, sequence) {
  for (const token of returnGestures(sequence)) {
    const name = token === '*' ? 'abilities' : token === '.' ? 'wait' : token;
    act(g, journeyAction(name, g.page && view(g).event));
    while (g.going) act(g, { type: 'continue' });
  }
}

function shaft(name, depth, uses) {
  const g = newGame({ seed: 11, opening: false });
  const hole = g.dungeon.levels[1].rooms[5].features.find(f => f.kind === 'hole');
  const ceiling = g.dungeon.levels[2].rooms[5].features.find(f => f.kind === 'ceiling');
  const gear = newItem(name, uses == null ? {} : { uses });
  hole.gear = ceiling.gear = gear;
  enter(g, { depth, room: 5, x: 2, y: 3 });
  rememberRoom(g);
  return { g, hole, ceiling, gear };
}

const lines = g => view(g).event.lines.map(line => line.text);
const offered = (g, target) => travelActions(g, target).map(option => option.label);

test('the level-six chest supplies one rolled ladder for sixteen climbs and a recoverable last rung', () => {
  const g = newGame({ seed: 11, opening: false });
  for (const [, , sequence] of outwardAndHome.slice(0, 6)) play(g, sequence);
  assert.deepEqual([g.depth, g.room], [6, 2]);
  const box = roomOf(g).features.find(f => f.kind === 'chest');
  const gear = box.items.find(it => it.name === 'rope ladder');
  play(g, '24 [rope ladder] back 36 36 36 14 back * [rest] 14 [set up ladder]');
  assert.ok(!box.items.includes(gear) && !g.items.includes(gear));
  const hole = roomOf(g).features.find(f => f.gear === gear);
  const lower = g.dungeon.levels[7].rooms[8];
  const ceiling = lower.features.find(f => f.gear === gear);
  assert.ok(hole && ceiling);
  assert.equal(gear.uses, 16);
  for (let n = 1; n <= 16; n++) {
    if (g.depth === 7 && g.energy < 1) play(g, '* [rest]');
    const down = g.depth === 6;
    if (!g.page) play(g, down ? '14' : '*');
    const before = g.turn;
    play(g, down ? '[climb down]' : '[climb up]');
    assert.equal(g.depth, down ? 7 : 6);
    assert.equal(g.turn, before + 2);
    assert.equal(gear.uses, 16 - n);
    const condition = n <= 4 ? 'good condition' : n <= 10 ? 'fair condition' : n < 16 ? 'poor condition' : 'broken';
    assert.ok(describeItem(g, gear).includes(condition));
  }
  assert.equal(hole.gear, undefined);
  assert.equal(ceiling.gear, undefined);
  const fallen = roomOf(g).features.filter(f => f.item === gear);
  assert.equal(fallen.length, 1);
  assert.deepEqual([fallen[0].x, fallen[0].y], [g.x, g.y]);
  play(g, '* [take rope ladder]');
  assert.ok(g.items.includes(gear));
  assert.ok(!roomOf(g).features.some(f => f.item === gear));
  assert.ok(!offered(g, hole).includes('set up ladder'));
});

test('a parting rope or rope ladder falls to the player on either journey and can be recovered', () => {
  for (const name of ['rope', 'rope ladder']) for (const depth of [1, 2]) {
    const { g, hole, ceiling, gear } = shaft(name, depth, name === 'rope' ? 2 : 5);
    play(g, depth === 1 ? '33' : '*');
    g.rng = makeRng(7); // The next climb parts; the following roll is a broken leg.
    play(g, depth === 1 ? '[climb down]' : '[climb up]');
    assert.deepEqual([g.depth, g.room, g.x, g.y], [2, 5, ceiling.x, ceiling.y]);
    assert.ok(g.injuries.some(i => i.name === 'broken leg'));
    assert.equal(gear.uses, 0);
    assert.equal(gear.wear, 3);
    assert.equal(hole.gear, undefined);
    assert.equal(ceiling.gear, undefined);
    assert.ok(!g.items.includes(gear));
    assert.equal(roomOf(g).features.filter(f => f.item === gear && f.x === g.x && f.y === g.y).length, 1);
    assert.ok(!offered(g, ceiling).includes('climb up'));
    play(g, '* [take ' + name + ']');
    assert.ok(g.items.includes(gear));
    assert.ok(!roomOf(g).features.some(f => f.item === gear));
  }
});

test('a carried rope that parts on descent follows the player around an obstructed landing', () => {
  const { g, hole, ceiling, gear } = shaft('rope', 1, 2);
  delete hole.gear;
  delete ceiling.gear;
  gear.slot = 'hand';
  g.items.push(gear);
  const lower = g.dungeon.levels[2].rooms[5];
  lower.features.push({ kind: 'chest', x: ceiling.x, y: ceiling.y, items: [] });
  play(g, '33');
  g.rng = makeRng(7);
  play(g, '[climb down]');
  assert.equal(g.depth, 2);
  assert.notDeepEqual([g.x, g.y], [ceiling.x, ceiling.y]);
  assert.ok(g.injuries.some(i => i.name === 'broken leg'));
  assert.equal(gear.wear, 3);
  assert.ok(!g.items.includes(gear));
  const dropped = lower.features.filter(f => f.item === gear);
  assert.deepEqual(dropped.map(f => [f.x, f.y]), [[g.x, g.y]]);
  play(g, '* [take rope]');
  assert.ok(g.items.includes(gear));
});

test('an occupied floor below preserves the rig, and a constant knot protects its next climb', () => {
  const { g, hole, ceiling, gear } = shaft('rope ladder', 1, 1);
  const lower = g.dungeon.levels[2].rooms[5];
  const tiles = [...lower.tiles];
  lower.tiles.fill('wall');
  play(g, '33 [climb down]');
  assert.equal(g.depth, 1);
  assert.equal(gear.uses, 1);
  assert.equal(hole.gear, gear);
  assert.equal(ceiling.gear, gear);
  lower.tiles = tiles;
  gear.protectedClimbs = 1;
  gear.protectedUntil = g.turn + 20;
  play(g, '33 [climb down]');
  assert.equal(g.depth, 2);
  assert.equal(gear.uses, 1);
  assert.equal(gear.protectedClimbs, 0);
  assert.equal(ceiling.gear, gear);
});

test('the ceiling and held item share a condition; only a rigid ladder can be raised from below', () => {
  for (const [name, uses, state] of [
    ['rope', 5, 'fair condition'], ['rope ladder', 11, 'fair condition'],
    ['rope ladder', 1, 'poor condition'], ['wooden ladder', null, 'good condition'],
    ['aluminium ladder', null, 'good condition'],
  ]) {
    const { g, hole, ceiling, gear } = shaft(name, 2, uses);
    play(g, '33');
    assert.ok(lines(g).includes(name + ' · ' + state));
    assert.ok(describeItem(g, gear).includes(state));
    assert.ok(lines(g).every(text => !/ · (\d+|∞)$/.test(text)));
    if (gear.kind !== 'ladder') continue;
    play(g, '[' + name + '] back');
    assert.equal(hole.gear, undefined);
    assert.equal(ceiling.gear, undefined);
    assert.ok(g.items.includes(gear));
    const canRaise = name !== 'rope ladder';
    assert.equal(offered(g, ceiling).includes('set up ladder'), canRaise);
    if (canRaise) {
      play(g, '33 [set up ladder] [climb up] 33 [climb down]');
      assert.equal(gear.uses, null);
      assert.ok(describeItem(g, gear).includes('good condition'));
    }
  }
});

test('tape mends a rigid ladder and cannot be consumed mending broken rope rails', () => {
  const g = newGame({ seed: 11, opening: false });
  const tape = newItem('tape', { slot: 'pocket' });
  const rails = newItem('rope ladder', { wear: 3, uses: 0, slot: 'hand' });
  const wood = newItem('wooden ladder', { wear: 3 });
  g.items = [rails, wood, tape];
  const offered = inventoryActions(g, tape);
  assert.ok(!offered.some(o => o.label === 'mend rope ladder'));
  const mend = offered.find(o => o.label === 'mend wooden ladder');
  assert.ok(mend);
  mend.run().complete();
  assert.equal(wood.wear, 2);
  assert.equal(rails.wear, 3);
  assert.equal(rails.uses, 0);
});

test('queued V10 climbs retain their previous setup, raw readout and wear rules', () => {
  const { g, hole, ceiling, gear } = shaft('rope ladder', 2, 5);
  withLegacyRules(g, 2, () => {
    play(g, '33');
    assert.ok(lines(g).includes('rope ladder · 5'));
    play(g, '[rope ladder] back');
    assert.ok(offered(g, ceiling).includes('set up ladder'));
    play(g, '33 [set up ladder] [climb up] 33 [climb down]');
    assert.equal(gear.uses, 5);
    assert.equal(hole.gear, gear);
    assert.equal(ceiling.gear, gear);
    assert.ok(describeItem(g, gear).includes('good condition'));
  });
  assert.ok(describeItem(g, gear).includes('poor condition'));
});
