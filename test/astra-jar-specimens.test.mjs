import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { materials } from '../astra/resources-matter.js';
import { cicadaSong } from '../astra/resources-conditions.js';
import { journalInput, replayInput } from '../astra/save.js';
import { withLegacyRules } from '../astra/save-legacy.js';

const event = g => view(g).event;
function choose(g, label, ordinal = 0) {
  const options = event(g).options;
  const index = options.flatMap((row, i) => row.label === label ? [i] : [])[ordinal];
  assert.notEqual(index, undefined, label + ' in ' + options.map(o => o.label));
  act(g, { type: 'choose', index });
}
function openJar(g) {
  while (event(g)) choose(g, 'back');
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'jar');
}
function holding(name, vented = false) {
  const g = newGame({ seed: 22, opening: false });
  const jar = newItem('jar', { slot: 'pocket', vented, gainKey: 'first jar' });
  const m = { ...materials[name], slot: 'hand', gainKey: 'first creature' };
  g.items = [newItem('pants', { slot: 'worn' }), jar, m];
  openJar(g);
  return { g, jar, m };
}

for (const via of ['put a thing in', 'shortcut']) {
  for (const vented of [false, true]) {
    test(via + ' keeps the same cicadas in a ' + (vented ? 'vented' : 'tight') + ' jar through the hopper', () => {
      const { g, jar, m } = holding('cicadas', vented);
      if (via === 'shortcut') choose(g, 'put cicadas in jar');
      else {
        choose(g, 'put a thing in');
        choose(g, 'cicadas');
      }
      assert.equal(g.turn, 1);
      assert.equal(jar.specimen, m);
      assert.equal(jar.closedTurns, 1);
      assert.ok(!g.items.includes(m));
      assert.equal(cicadaSong(g), vented ? 'singing' : null);
      openJar(g);
      assert.ok(event(g).lines.some(row => row.text === 'cicadas · living'));
      while (event(g)) choose(g, 'back');
      for (let i = 1; i < 99; i++) act(g, { type: 'wait' });
      assert.ok(!m.dead);
      act(g, { type: 'wait' });
      assert.equal(!!m.dead, !vented);
      openJar(g);
      assert.ok(event(g).lines.some(row => row.text === 'cicadas · ' + (vented ? 'living' : 'dead')));
      choose(g, 'take cicadas');
      assert.equal(g.turn, 101);
      assert.ok(g.items.includes(m));
      assert.ok(!jar.specimen);

      const machine = g.dungeon.levels[2].rooms[5].features.find(f => f.kind === 'squeezer');
      Object.assign(g, { depth: 2, room: 5, x: machine.x - 1, y: machine.y });
      act(g, { type: 'travel', x: machine.x, y: machine.y });
      choose(g, 'put in hopper');
      choose(g, 'cicadas');
      choose(g, 'squeeze to liquid');
      choose(g, 'jar');
      assert.equal(machine.charges, 2);
      assert.equal(jar.doses.length, vented ? 1 : 0);
      assert.equal(jar.doses[0]?.source, vented ? 'cicadas' : undefined);
      assert.equal(g.items.includes(m), !vented);
    });
  }
}

test('older general storage preserves the accepted transfer, cargo, and the first known turn under the lid', () => {
  const { g, jar, m } = holding('cicadas');
  choose(g, 'put a thing in');
  const shown = withLegacyRules(g, 13, () => event(g));
  const index = shown.options.findIndex(row => row.label === 'cicadas');
  const pending = journalInput(g, { type: 'choose', index }, shown);
  assert.ok(replayInput(g, pending, 13));
  assert.equal(g.turn, 0);
  assert.equal(jar.contents[0].item, m);
  assert.equal(jar.specimen, undefined);
  const spare = newItem('matches', { uses: 3, gainKey: 'original matches' });
  jar.contents.push({ item: spare, slot: 'pack' });
  while (event(g)) choose(g, 'back');
  for (let i = 0; i < 10; i++) withLegacyRules(g, 13, () => act(g, { type: 'wait' }));
  assert.equal(m.age, 10);
  assert.equal(jar.contents[0].closedTurns, undefined);
  assert.equal(withLegacyRules(g, 13, () => cicadaSong(g)), 'singing');
  assert.equal(cicadaSong(g), null);
  for (let i = 0; i < 99; i++) act(g, { type: 'wait' });
  assert.equal(m.age, 109);
  assert.ok(!m.dead);
  act(g, { type: 'wait' });
  assert.ok(m.dead);
  openJar(g);
  assert.ok(event(g).lines.some(row => row.text === 'cicadas · dead'));
  choose(g, 'cicadas');
  assert.equal(g.turn, 111);
  assert.ok(g.items.includes(m));
  assert.deepEqual(jar.contents, [{ item: spare, slot: 'pack' }]);
  assert.equal(spare.uses, 3);
});

test('two same-named specimens stay distinguishable and a saved shortcut follows the chosen animal', () => {
  const { g, jar, m: first } = holding('worms');
  const second = { ...materials.worms, age: 71, slot: 'hand', gainKey: 'other worms' };
  first.slot = 'pocket';
  g.items.push(second);
  let shown = event(g);
  let options = shown.options.filter(o => o.label === 'put worms in jar');
  assert.deepEqual(options.map(o => o.place), ['in pocket', 'in hand']);
  second.slot = 'pocket';
  shown = event(g);
  options = shown.options.filter(o => o.label === 'put worms in jar');
  assert.deepEqual(options.map(o => o.place), ['in pocket, 1 of 2', 'in pocket, 2 of 2']);
  const input = journalInput(g, { type: 'choose', index: shown.options.indexOf(options[1]) }, shown);
  g.items.splice(g.items.indexOf(first), 1);
  assert.ok(replayInput(g, input, 14));
  assert.equal(jar.specimen, second);
  assert.equal(second.age, 72);
});

test('a vented jar from an older save keeps each original occupant, floor label, and partial removal', () => {
  const { g, jar, m } = holding('cicadas', true);
  const worms = { ...materials.worms, age: 35, gainKey: 'saved worms' };
  const matches = newItem('matches', { gainKey: 'old matches', uses: 3 });
  const empty = newItem('jar', { vented: true, gainKey: 'empty jar' });
  g.items.splice(g.items.indexOf(m), 1);
  delete m.slot;
  jar.contents = [m, worms, matches].map(item => ({ item, slot: 'pack' }));
  while (event(g)) choose(g, 'back');
  for (let i = 0; i < 110; i++) act(g, { type: 'wait' });
  assert.equal(cicadaSong(g), 'singing');
  assert.ok(!m.dead && !worms.dead);
  assert.deepEqual([m.age, worms.age], [110, 145]);
  assert.equal(jar.contents[2].closedTurns, undefined);
  openJar(g);
  assert.deepEqual(event(g).options.filter(o => o.itemKey).map(o => o.itemKey),
    [m.gainKey, worms.gainKey, matches.gainKey]);
  choose(g, 'worms');
  assert.ok(g.items.includes(worms));
  openJar(g);
  assert.ok(!event(g).options.some(o => o.itemKey === worms.gainKey));
  choose(g, 'drop');
  const room = g.dungeon.levels[g.depth].rooms[g.room];
  room.features.push({ x: g.x, y: g.y, kind: 'item', name: 'jar', item: empty });
  act(g, { type: 'menu', id: 'act' });
  const picks = event(g).options.filter(o => o.ground?.label === 'take jar');
  assert.equal(picks.length, 2);
  assert.match(picks.find(o => o.ground.key === jar.gainKey).label, /cicadas, matches/);
  assert.match(picks.find(o => o.ground.key === empty.gainKey).label, /empty/);
  assert.equal(matches.uses, 3);
});

test('an accepted second shortcut and its cursor keep their meaning across the old identical jar rows', () => {
  for (const format of [13, 14]) {
    const { g, jar, m } = holding('worms');
    const other = { ...materials.worms, slot: 'pocket', age: 52, gainKey: 'older worms' };
    g.items.push(other);
    const shown = withLegacyRules(g, 13, () => event(g));
    const index = shown.options.findLastIndex(o => o.label === 'put worms in jar');
    const input = journalInput(g, { type: 'choose', index }, shown);
    assert.equal(input.choice.key, undefined);
    assert.equal(input.choice.count, 2);
    assert.ok(replayInput(g, input, format));
    assert.equal(jar.specimen, other);
    assert.equal(other.age, 53);
    assert.ok(g.items.includes(m));
  }
});
