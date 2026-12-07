import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';

const travel = (x, y) => ({ type: 'travel', x, y });
const hinted = events => events.some(e => e.type === 'walkHurt');

function softGrass(seed) {
  const g = newGame({ seed, opening: false });
  act(g, travel(3, 4));
  act(g, { type: 'continue' });
  const jump = view(g).event.options.findIndex(o => o.label === 'jump down');
  act(g, { type: 'choose', index: jump });
  assert.deepEqual([g.depth, g.room, g.x, g.y], [1, 4, 3, 4]);
  return g;
}

test('a barefoot cut stops the walk and leaves the original status and same destination available', () => {
  const g = softGrass(1675983);
  const target = travel(6, 3);
  assert.ok(hinted(act(g, target)));
  assert.deepEqual([g.turn, g.hp, g.x, g.y, g.going, g.log.at(-1).text],
    [5, 10, 4, 4, null, 'your feet start to bleed']);
  assert.ok(!hinted(act(g, target)));
  act(g, { type: 'continue' });
  assert.deepEqual([g.turn, g.depth, g.room, g.x, g.y], [11, 1, 5, 1, 3]);
});

test('an injury on arrival or on an arrow step needs no instruction to resume', () => {
  for (const input of [travel(4, 4), { type: 'move', dir: 'e' }]) {
    const g = softGrass(1675983);
    assert.ok(!hinted(act(g, input)));
    assert.deepEqual([g.x, g.y, g.going, g.log.at(-1).text], [4, 4, null, 'your feet start to bleed']);
  }
});

test('a healing wound is quiet even when its status interrupts, and cannot mask a fresh cut', () => {
  for (const [seed, cut] of [[319, false], [1675983, true]]) {
    const g = softGrass(seed);
    const healing = { name: 'scratch', grade: 1, remaining: 1 };
    g.injuries.push(healing);
    assert.equal(hinted(act(g, travel(6, 3))), cut);
    assert.ok(!g.injuries.includes(healing));
    assert.equal(g.going, null);
  }
});

test('a thorn can interrupt an automatic continuation, while cancelling and picking up gear are quiet', () => {
  const g = softGrass(382);
  act(g, travel(3, 6));
  while (g.going) act(g, { type: 'continue' });
  assert.equal(g.room, 7);
  assert.ok(!hinted(act(g, travel(5, 5))));
  assert.ok(g.going);
  assert.ok(hinted(act(g, { type: 'continue' })));
  assert.deepEqual([g.x, g.y, g.hp, g.going, g.log.at(-1).text], [4, 3, 9, null, 'the thorns cut you']);

  const other = softGrass(319);
  act(other, travel(6, 3));
  assert.ok(other.going);
  assert.ok(!hinted(act(other, { type: 'stop' })));
  assert.equal(other.going, null);
  const torch = newItem('torch');
  other.dungeon.levels[1].rooms[4].features.push({ kind: 'item', x: 5, y: 3, item: torch });
  assert.ok(!hinted(act(other, travel(6, 3))));
  assert.equal(other.going, null);
  assert.ok(other.items.includes(torch));
});

test('reaching the rim of a wall or an interactive hatch cannot suggest another walking step', () => {
  for (const kind of ['wall', 'hatch']) {
    const g = softGrass(319);
    const room = g.dungeon.levels[g.depth].rooms[g.room];
    const target = kind === 'wall' ? travel(5, 6) : travel(5, 4);
    if (kind === 'hatch') room.features.push({ kind: 'hole', x: 5, y: 4, hatch: { shut: true } });
    const next = act(g, { ...target, type: 'look' })[0].path[0];
    room.tiles[next.y * 7 + next.x] = 'fire';
    assert.ok(!hinted(act(g, target)));
    assert.deepEqual([g.hp, g.going, g.log.at(-1).text], [9, null, 'the fire burns you']);
  }
});

test('waking after fatal damage and walking on later floors cannot produce the early-game hint', () => {
  for (const depth of [1, 3]) {
    const g = softGrass(319);
    g.depth = depth;
    if (depth === 1) g.hp = 1;
    const target = travel(5, 2);
    const next = act(g, { ...target, type: 'look' })[0].path[0];
    g.dungeon.levels[depth].rooms[g.room].tiles[next.y * 7 + next.x] = 'fire';
    const events = act(g, target);
    assert.ok(!hinted(events));
    assert.equal(g.depth, depth === 1 ? 0 : 3);
    assert.ok(events.some(e => e.type === (depth === 1 ? 'death' : 'attack')));
  }
});
