import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { legacyFixtureChoices, legacyFixtureMoveUnsafe, legacyGroundAction } from '../astra/save-fixtures.js';
import { roomOf } from '../astra/travel.js';

function setup(kind, name) {
  const g = newGame({ seed: 382, opening: false });
  if (kind === 'table') Object.assign(g, { depth: 1, room: 3 });
  const room = roomOf(g);
  const f = room.features.find(p => p.kind === kind);
  Object.assign(g, { x: f.x, y: f.y + 1 });
  const target = { x: f.x, y: f.y };
  const drop = name && { kind: 'item', item: newItem(name), ...target };
  if (drop) room.features.push(drop);
  return { g, room, f, target, drop };
}

test('old chest and closet Back choices leave their overlying loose items untouched', () => {
  for (const [kind, item, back] of [['chest', 'torch', 3], ['closet', 'golden key', 5]]) {
    const { g, room, target, drop } = setup(kind, item);
    const open = { type: 'travel', ...target };
    assert.equal(legacyFixtureMoveUnsafe(g, open), false);
    act(g, open);
    const options = view(g).event.options;
    assert.equal(options[back].label, 'take ' + item);
    const indices = legacyFixtureChoices(g, options);
    assert.equal(options[indices[back]].kind, 'back');
    act(g, { type: 'choose', index: indices[back] });
    assert.equal(g.page, null);
    assert.equal(g.turn, 0);
    assert.ok(room.features.includes(drop));
    assert.deepEqual(g.items, []);
  }
});

test('old V8 deposits in full cupboards and Guide remains keep their place in a pending menu', () => {
  for (const kind of ['chest', 'closet', 'lordRemains']) {
    const { g, room, f, target } = setup('chest');
    f.kind = kind;
    f.capacity = 2;
    f.items = [newItem('dagger')];
    if (kind !== 'lordRemains') f.items.push(newItem('torch'));
    g.items.push(newItem('golden key', { slot: 'hand' }));
    g.page = { id: 'feature', target };
    const items = f.items.length;
    let options = view(g).event.options;
    let legacy = legacyFixtureChoices(g, options);
    assert.equal(legacy[items], -1);
    assert.equal(options[legacy.at(-1)].kind, 'back');
    assert.deepEqual(legacy.slice(0, items), f.items.map((_, i) => i));
    g.page = { id: 'putBack', target };
    options = view(g).event.options;
    legacy = legacyFixtureChoices(g, options);
    assert.equal(legacy[0], -1);
    assert.equal(options[legacy[1]].kind, 'back');
    assert.ok(room.features.includes(f));
    assert.equal(g.items[0].name, 'golden key');
  }
});

test('unversioned moves stop before they can turn a pickup into sleep or a furniture menu', () => {
  for (const [kind, name] of [['bed', 'torch'], ['table', 'golden key']]) {
    const { g, target, room, drop } = setup(kind, name);
    g.awake = 301;
    for (const a of [{ type: 'move', dir: 'n' }, { type: 'travel', ...target }, { type: 'continue' }]) {
      g.going = target;
      assert.equal(legacyFixtureMoveUnsafe(g, a), true);
    }
    assert.ok(room.features.includes(drop));
    assert.equal(g.turn, 0);
    assert.equal(g.awake, 301);
    room.features.splice(room.features.indexOf(drop), 1);
    assert.equal(legacyFixtureMoveUnsafe(g, { type: 'travel', ...target }), false);
  }
});

test('a committed V8 player can walk out of a table with their recovered key', () => {
  const { g, target, room } = setup('table');
  Object.assign(g, target);
  const key = newItem('golden key', { slot: 'hand' });
  g.items.push(key);
  const step = { type: 'move', dir: 's' };
  assert.equal(legacyFixtureMoveUnsafe(g, step), false);
  act(g, step);
  assert.deepEqual([g.x, g.y, g.turn], [4, 2, 1]);
  assert.equal(g.items[0], key);
  assert.equal(room.features.some(f => f.item === key), false);
});

test('legacy pickup actions distinguish furniture, a closed hatch, and ordinary ground', () => {
  const { g, target, room, drop } = setup('table', 'torch');
  const action = { label: 'take torch', at: drop };
  assert.equal(legacyGroundAction(g, action), false);
  const lid = { ...target, kind: 'hole', hatch: { shut: true } };
  room.features.push(lid);
  assert.equal(legacyGroundAction(g, action), true);
  lid.hatch.shut = false;
  assert.equal(legacyGroundAction(g, action), false);
  drop.x--;
  assert.equal(legacyGroundAction(g, action), true);
});
