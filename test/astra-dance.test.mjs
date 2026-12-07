import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { conditionsTurn } from '../astra/resources-conditions.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { makeRng } from '../src/rng.js';
import { journeyAction, journeyTokens } from './fixtures/astra-journeys.js';

test('A spider bite in the field of ashes turns wait into a step', () => {
  const g = newGame({ seed: 7 });
  for (const token of journeyTokens(27)) {
    act(g, journeyAction(token, token.startsWith('[') ? view(g).event : null));
    if (g.illnesses.dance) break;
  }
  assert.deepEqual([g.depth, g.room, g.x, g.y], [4, 0, 3, 2]);
  assert.equal(g.illnesses.dance.age, 0);
  const energy = g.energy,
    turn = g.turn,
    groundSteps = g.groundSteps;
  act(g, { type: 'wait' });
  assert.notDeepEqual([g.x, g.y], [3, 2]);
  assert.equal(g.turn, turn + 1);
  assert.ok(g.energy <= energy);
  assert.equal(g.groundSteps, groundSteps + 1);
  assert.equal(g.illnesses.dance.age, 1);
  assert.ok(g.log.some((line) => line.text === 'your feet dance a step'));
  act(g, { type: 'menu', id: 'act' });
  assert.ok(!view(g).event.options.some((o) => o.label === 'rest'));
});

test('Trying to dig while dancing costs one footfall and leaves the worms in the ground', () => {
  const g = newGame({ seed: 382, opening: false });
  Object.assign(g, { depth: 1, room: 1, x: 3, y: 4, knowsWorms: true });
  const worms = g.dungeon.levels[1].rooms[1].stocks.find((s) => s.name === 'worms');
  g.illnesses.dance = { age: 20, stage: 0, washed: 0 };
  act(g, { type: 'menu', id: 'act' });
  const index = view(g).event.options.findIndex((o) => o.label === 'dig for worms');
  assert.notEqual(index, -1);
  const count = worms.count;
  act(g, { type: 'choose', index });
  assert.notDeepEqual([g.x, g.y], [3, 4]);
  assert.equal(g.illnesses.dance.age, 21);
  assert.equal(worms.count, count);
  assert.ok(!g.items.some((it) => it.name === 'worms'));
});

test('Boxed-in dancing cannot enter a hole, fixture, wall or room exit; one opening is one footfall', () => {
  const g = newGame({ seed: 9, opening: false });
  Object.assign(g, { depth: 1, room: 4, x: 1, y: 3 });
  g.illnesses.dance = { age: 298, stage: 0, washed: 0 };
  const room = g.dungeon.levels[1].rooms[4];
  for (const [x, y] of [
    [1, 2],
    [2, 2],
    [2, 4],
    [1, 4],
  ])
    room.tiles[y * 7 + x] = 'wall';
  room.features.push({ kind: 'hole', x: 2, y: 3, to: { depth: 2, room: 4, x: 2, y: 3 } });
  const before = g.turn;
  act(g, { type: 'wait' });
  assert.deepEqual([g.depth, g.room, g.x, g.y, g.turn, g.illnesses.dance.age], [1, 4, 1, 3, before + 1, 298]);
  assert.ok(g.log.some((line) => line.text === 'there is no room to dance'));
  room.tiles[2 * 7 + 1] = 'rock';
  const fixture = { kind: 'closet', x: 1, y: 2 };
  room.features.push(fixture);
  act(g, { type: 'wait' });
  assert.equal(g.illnesses.dance.age, 298);
  room.features.splice(room.features.indexOf(fixture), 1);
  g.energy = 0;
  const slow = g.turn;
  act(g, { type: 'wait' });
  assert.deepEqual([g.x, g.y, g.turn, g.illnesses.dance.age], [1, 2, slow + 2, 299]);
  act(g, { type: 'wait' });
  assert.equal(g.illnesses.dance, undefined);
  assert.ok(g.log.some((line) => line.text === 'your feet grow still'));
});

test('Deep water costs two turns; dry footing, a bridge, solid water and a worn life vest cost one', () => {
  for (const support of ['dry', 'none', 'bridge', 'solid water', 'life vest']) {
    const g = newGame({ seed: 9, opening: false });
    Object.assign(g, { depth: 1, room: 4, x: 3, y: 3 });
    const room = g.dungeon.levels[1].rooms[4];
    room.tiles[3 * 7 + 4] = support === 'dry' ? 'rock' : 'deep water';
    if (support === 'bridge') room.features.push({ kind: 'bridge', x: 4, y: 3 });
    if (support === 'solid water') g.effects['solid water'] = { left: 50, power: 1 };
    if (support === 'life vest') g.items.push(newItem('life vest', { slot: 'worn' }));
    act(g, { type: 'move', dir: 'e' });
    assert.deepEqual([g.x, g.y], [4, 3], support);
    assert.equal(g.turn, support === 'none' ? 2 : 1, support);
  }
});

test('after a vest, coat or shoes are ruined their physical item stays worn but its protection ends', () => {
  for (const [name, terrain, danger] of [
    ['life vest', 'deep water', 'swim'],
    ['coat', 'ice', 'cold'],
    ['sneakers', 'salt', 'dance'],
  ]) {
    for (const [wear, format, protectedHere] of [[2, 19, true], [3, 18, true], [3, 19, false]]) {
      const g = newGame({ seed: 9, opening: false });
      const item = newItem(name, { slot: 'worn', wear });
      g.items.push(item);
      Object.assign(g, { depth: 1, room: 4, x: 3, y: 3 });
      const room = g.dungeon.levels[1].rooms[4];
      room.tiles[3 * 7 + (danger === 'swim' ? 4 : 3)] = terrain;
      if (danger === 'swim') {
        withLegacyRules(g, format, () => act(g, { type: 'move', dir: 'e' }));
        assert.equal(g.x, 4);
        assert.equal(g.turn, protectedHere ? 1 : 2);
      } else {
        if (danger === 'dance') {
          room.stocks.push({ name: 'dance spiders', x: 3, y: 3, count: 1 });
          g.bodyRng = makeRng(7);
        }
        withLegacyRules(g, format, () => conditionsTurn(g, 'move'));
        assert.equal(!!(danger === 'cold' ? g.effects.cold : g.illnesses.dance), !protectedHere, name);
      }
      assert.ok(g.items.includes(item));
      assert.equal(item.slot, 'worn');
    }
  }
});

test('A singing cicada halves a fright on the player’s turn and lets an existing mood settle normally', () => {
  const mood = (vented, fire) => {
    const g = newGame({ seed: 23, opening: false });
    Object.assign(g, { depth: 1, room: 4, x: 3, y: 3, mood: fire ? 0.1 : 0.8 });
    const room = g.dungeon.levels[1].rooms[4];
    room.lights.push({ kind: 'lantern', x: 3, y: 3, radius: 4 });
    g.items.push(newItem('jar', { slot: 'hand', vented, specimen: { name: 'cicadas' } }));
    if (fire) {
      room.tiles[24] = 'fire';
      room.fire[24] = 10;
    }
    act(g, { type: 'wait' });
    return g.mood;
  };
  const fright = mood(false, true);
  assert.ok(fright > 0.1);
  assert.ok(Math.abs(mood(true, true) - (0.1 + (fright - 0.1) / 2)) < 1e-9);
  assert.equal(mood(true, false), mood(false, false));
});
