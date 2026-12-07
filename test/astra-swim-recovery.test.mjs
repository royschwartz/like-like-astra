import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { roomOf } from '../astra/travel.js';
import { withLegacyRules } from '../astra/save-legacy.js';

function atFalls(...items) {
  const g = newGame({ seed: 27, opening: false });
  Object.assign(g, { depth: 2, room: 2, x: 4, y: 2, items });
  return g;
}
const held = (name, extra = {}) => newItem(name, { gainKey: 'held', slot: 'hand', ...extra });
const walk = (g, dir) => act(g, { type: 'move', dir });
const choose = (g, label) => {
  act(g, { type: 'menu', id: 'act' });
  const rows = view(g).event.options;
  const index = rows.findIndex(row => row.label === label);
  assert.notEqual(index, -1, 'available: ' + rows.map(r => r.label).join(', '));
  act(g, { type: 'choose', index });
};
const find = (g, it) => roomOf(g).features.find(f => f.item === it);

test('a wooden weapon or rope floats, can be reached from the bank, and keeps its identity', () => {
  for (const name of ['rope', 'wooden spear', 'deep green staff', 'wooden ladder']) {
    const it = held(name, { wear: 1 }), g = atFalls(it);
    walk(g, 'w');
    assert.ok(!g.items.includes(it));
    assert.deepEqual([find(g, it).x, find(g, it).y], [3, 2]);
    assert.ok(g.log.some(l => l.text.includes('it floats')));
    walk(g, 'e');
    choose(g, 'take ' + name);
    assert.equal(g.items.find(i => i.gainKey === 'held'), it);
    assert.equal(it.slot, 'hand');
    assert.equal(it.wear, 1);
    assert.ok(!find(g, it));
    act(g, { type: 'wait' });
    assert.equal(g.items[0], it);
  }
});

test('a dive costs a breath and recovers the complete holder; openness affects wetting alone', () => {
  for (const name of ['plastic bag', 'sack', 'cooler']) {
    const matches = newItem('matches', { gainKey: 'child', uses: 3 });
    const it = held(name, { size: 'large', contents: [{ item: matches }] }), g = atFalls(it);
    walk(g, 'w');
    assert.equal(find(g, it).item.contents[0].item, matches);
    assert.equal(matches.wear === 3, name === 'sack');
    assert.ok(g.log.some(l => l.text.includes('it sinks')));
    walk(g, 'e');
    act(g, { type: 'menu', id: 'act' });
    assert.ok(!view(g).event.options.some(o => o.label.includes(name)));
    act(g, { type: 'back' });
    walk(g, 'w');
    assert.ok(find(g, it));
    const { turn, energy } = g;
    choose(g, 'dive for ' + name);
    assert.equal(g.turn, turn + 1);
    assert.equal(g.energy, energy - 1);
    assert.equal(g.items.find(i => i.gainKey === 'held'), it);
    assert.equal(it.contents[0].item, matches);
    walk(g, 'e');
    assert.equal(it.slot, 'hand');
  }
});

test('a full hand leaves the submerged item alone and preserves the choice', () => {
  const sword = held('long sword'), g = atFalls(sword);
  walk(g, 'w');
  const occupied = held('dagger', { gainKey: 'another' });
  g.items.push(occupied);
  const before = g.turn;
  choose(g, 'dive for long sword');
  assert.equal(g.turn, before);
  assert.equal(find(g, sword).item, sword);
  assert.ok(g.items.includes(occupied));
});

test('a bridge and solid water allow crossing with the hand occupied; a worn vest and a strap leave hands independent', () => {
  const wood = held('rope');
  for (const across of ['bridge', 'solid water']) {
    const g = atFalls(wood);
    if (across === 'bridge') roomOf(g).features.push({ kind: 'bridge', x: 3, y: 2, gear: newItem('wooden ladder') });
    else g.effects['solid water'] = { left: 30 };
    walk(g, 'w');
    assert.equal(g.items[0], wood);
  }
  const rope = newItem('rope', { slot: 'strap' }), pack = newItem('backpack', { slot: 'worn' });
  const vest = newItem('life vest', { slot: 'worn' }), g = atFalls(rope, pack, vest, wood);
  walk(g, 'w');
  assert.deepEqual(g.items, [rope, pack, vest]);
  assert.equal(find(g, wood).item, wood);
});

test('both older editions replay accepted swimming with the player’s original rope still in hand', () => {
  for (const format of [10, 11]) {
    const it = held('rope', { uses: 6 }), g = atFalls(it);
    withLegacyRules(g, format, () => walk(g, 'w'));
    assert.deepEqual([g.x, g.y, it.slot, it.uses], [3, 2, 'hand', 6]);
    act(g, { type: 'wait' });
    assert.equal(g.items[0], it);
    walk(g, 'n');
    assert.ok(find(g, it));
  }
});

test('a flooded passage keeps the released item at its accessible far mouth, even on a dry landing', () => {
  const sword = held('long sword'), g = atFalls(sword);
  Object.assign(g, { room: 5, x: 1, y: 3 });
  walk(g, 'w');
  assert.deepEqual([g.room, g.x, g.y], [4, 5, 3]);
  assert.equal(find(g, sword).passage, 'e');
  assert.ok(!g.items.includes(sword));
  choose(g, 'dive for long sword');
  assert.equal(g.items[0], sword);
  assert.ok(!find(g, sword));
  walk(g, 'w');
  assert.equal(g.items[0], sword);
});

test('another large object on the same bottom square can be chosen individually', () => {
  const first = held('sack', { wear: 0 });
  const second = held('sack', { gainKey: 'other', wear: 2 });
  const g = atFalls(second);
  roomOf(g).features.push({ kind: 'item', name: first.name, x: 3, y: 2, item: first });
  delete first.slot;
  walk(g, 'w');
  act(g, { type: 'menu', id: 'act' });
  const options = view(g).event.options;
  const rows = options.filter(o => o.label.startsWith('dive for sack'));
  assert.equal(rows.length, 2);
  assert.notEqual(rows[0].label, rows[1].label);
  act(g, { type: 'choose', index: options.indexOf(rows.find(o => o.ground.key === second.gainKey)) });
  assert.equal(g.items[0], second);
  assert.equal(find(g, first).item, first);
});

test('draining the Falls uncovers the released object on its original square', () => {
  const rope = held('rope'), g = atFalls(rope);
  walk(g, 'w');
  walk(g, 'e');
  choose(g, 'open sluice');
  const room = roomOf(g);
  for (let i = 0; i < 160 && room.tiles[17] === 'deep water'; i++) act(g, { type: 'wait' });
  assert.equal(room.tiles[17], 'rock');
  assert.equal(find(g, rope).item, rope);
  walk(g, 'w');
  assert.equal(g.items[0], rope);
});
