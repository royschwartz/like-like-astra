import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { creatureTarget } from '../astra/life-space.js';
import { enter } from '../astra/travel.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { journeyAction } from './fixtures/astra-journeys.js';
import { returnGestures } from './fixtures/astra-return.js';

function play(g, inputs) {
  for (const token of returnGestures(inputs)) {
    act(g, journeyAction(token, g.page && view(g).event));
    while (g.going) act(g, { type: 'continue' });
  }
}

function toads(g) {
  return g.dungeon.levels[1].animals.filter(e => e.species === 2 && e.room === 7);
}

test('the original toad, both roommates and all other residents have distinct action identities', () => {
  const g = newGame({ seed: 382, opening: false });
  const animals = g.dungeon.levels.flatMap(l => l?.animals ?? []);
  const keys = [...animals, ...g.lords].map(e => creatureTarget(e, 'wake').key);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(keys.slice(0, 3), ['animal-1-0', 'animal-1-1', 'animal-1-2']);
  assert.deepEqual(keys.slice(-3), ['lord-0', 'lord-1', 'lord-2']);
});

test('the painful-path shortcut and star wake the selected neighbor', () => {
  for (const star of [true, false]) {
    const g = newGame({ seed: 382, opening: false });
    play(g, '34 [jump down] 36 22');
    const [south, southeast] = toads(g);
    const map = view(g).abilities.filter(o => o.creature?.label === 'wake');
    assert.equal(map.length, 1);
    assert.equal(map[0].id, 'wake · south');
    assert.deepEqual(map[0].creature, creatureTarget(south, 'wake'));
    play(g, 'abilities');
    const rows = view(g).event.options.filter(o => o.creature?.label === 'wake');
    assert.deepEqual(rows.map(o => [o.label, o.creature, o.color]), [
      ['wake · south', creatureTarget(south, 'wake'), map[0].color],
      ['wake · southeast', creatureTarget(southeast, 'wake'), map[0].color],
    ]);
    if (star) play(g, '[wake · southeast]');
    else {
      play(g, 'back');
      act(g, { type: 'ability', id: map[0].id });
    }
    assert.equal(star ? south.state : southeast.state, 'sleeping');
    assert.notEqual(star ? southeast.state : south.state, 'sleeping');
    play(g, 'abilities');
    assert.deepEqual(view(g).event.options.filter(o => o.creature?.label === 'wake').map(o => o.label), ['wake']);
  }
});

test('feeding one animal from the star spends the pantry sandwich on that animal', () => {
  const g = newGame({ seed: 382, opening: false });
  play(g, '34 [jump down] 03 11 [sandwich] back 63 36 22 abilities');
  const [south, southeast] = toads(g);
  const before = [south.ate, southeast.ate];
  assert.deepEqual(view(g).event.options.filter(o => o.creature?.label === 'feed sandwich').map(o => o.label),
    ['feed sandwich · south', 'feed sandwich · southeast']);
  play(g, '[feed sandwich · southeast]');
  assert.deepEqual([south.ate, southeast.ate], [before[0], before[1] + 1]);
  assert.ok(!g.items.some(it => it.name === 'sandwich'));
});

test('the direct creature page and the older star keep their original words and targets', () => {
  const g = newGame({ seed: 382, opening: false });
  play(g, '34 [jump down] 36 22 33');
  const [south, southeast] = toads(g);
  const direct = view(g).event.options;
  for (const label of ['wake', 'strike'])
    assert.deepEqual(direct.find(o => o.label === label).creature, creatureTarget(southeast, label));
  play(g, 'back');
  withLegacyRules(g, 6, () => {
    play(g, 'abilities');
    const rows = view(g).event.options.filter(o => o.label === 'wake');
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].creature, creatureTarget(south, 'wake'));
    play(g, '[wake]');
  });
  assert.notEqual(south.state, 'sleeping');
  assert.equal(southeast.state, 'sleeping');
});

test('a two-square lord is pointed out by the part of its body beside the player', () => {
  const g = newGame({ seed: 382, opening: false });
  const lantern = g.lords[0];
  enter(g, { depth: lantern.depth, room: lantern.room, x: 2, y: 3 }, false);
  const level = g.dungeon.levels[g.depth];
  const bat = level.animals[0];
  level.rooms[bat.room].animals = level.rooms[bat.room].animals.filter(e => e !== bat);
  Object.assign(bat, { room: g.room, x: 2, y: 4 });
  level.rooms[g.room].animals.push(bat);
  play(g, 'abilities');
  const options = view(g).event.options.filter(o => o.creature?.label === 'wake');
  assert.deepEqual(options.find(o => o.creature.key === 'lord-0').creature, creatureTarget(lantern, 'wake'));
  assert.equal(options.find(o => o.creature.key === 'lord-0').label, 'wake · east');
  assert.equal(options.find(o => o.creature.key === creatureTarget(bat, 'wake').key).label, 'wake · south');
});

test('the golden toad must still occupy the observed square to listen or attack it', () => {
  const g = newGame({ seed: 382, opening: false });
  play(g, '34 [jump down] 30 21');
  const e = g.page.entity;
  for (const label of ['listen more', 'attack the toad'])
    assert.deepEqual(view(g).event.options.find(o => o.label === label).creature, creatureTarget(e, label));
  e.x += 1;
  assert.deepEqual(view(g).event.options.map(o => o.label), ['back']);
  assert.ok(withLegacyRules(g, 6, () => view(g).event.options.some(o => o.label === 'listen more')));
});
