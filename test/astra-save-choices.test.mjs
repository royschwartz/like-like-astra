import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { journalInput, replayInput } from '../astra/save.js';
import { enter, roomOf } from '../astra/travel.js';
import { TEXT } from '../src/text.js';

function kit(name, props = {}, supplies = []) {
  const g = newGame({ seed: 21, opening: false });
  const held = newItem(name, { slot: 'hand', ...props });
  g.items = [held, ...supplies];
  replayInput(g, { type: 'menu', id: 'inv' });
  replayInput(g, { type: 'choose', index: 0 });
  return { g, held };
}

test('a queued loose pickup keeps its exact jar when the other jar or its label changes', () => {
  for (const surface of ['star', 'HUD']) {
    for (const replace of [false, true]) {
      const g = newGame({ seed: 382, opening: false });
      enter(g, { depth: 2, room: 5, x: 3, y: 1 }, false);
      const room = roomOf(g);
      const far = { kind: 'item', x: 4, y: 2, item: newItem('jar', { vented: true }) };
      const near = { kind: 'item', x: 3, y: 2, item: newItem('jar') };
      room.features.push(far, near);
      if (surface === 'star') act(g, { type: 'menu', id: 'act' });
      const showing = view(g);
      const input = surface === 'star'
        ? { type: 'choose', index: showing.event.options.findIndex(o => o.ground?.x === near.x) }
        : { type: 'ability', id: showing.abilities.find(o => o.ground?.x === near.x).id };
      const recorded = journalInput(g, input, showing.event, showing.abilities);
      assert.equal((recorded.choice ?? recorded).ground.label, 'take jar');
      room.features.splice(room.features.indexOf(far), 1);
      const original = near.item;
      if (replace) near.item = newItem('jar');
      const before = g.turn;
      assert.equal(replayInput(g, recorded, 6), !replace);
      assert.equal(g.items.includes(original), !replace);
      assert.equal(room.features.includes(near), replace);
      assert.equal(g.turn, before + (replace ? 0 : 1));
    }
  }
});

test('a queued pool choice requires its source square and original receiving jar', () => {
  for (const change of ['other jar removed', 'receiving jar replaced', 'source moved']) {
    const g = newGame({ seed: 7, opening: false });
    enter(g, { depth: 2, room: 5, x: 4, y: 2 }, false);
    const first = newItem('jar', { slot: 'pocket' });
    const second = newItem('jar', { slot: 'hand' });
    g.items = [first, second];
    const dose = { source: 'fortune herb', color: 'deep yellow', weight: 3 };
    const pool = { kind: 'pool', x: 5, y: 2, dose, doses: [dose, { ...dose }], expires: 100 };
    roomOf(g).features.push(pool);
    act(g, { type: 'travel', x: 5, y: 2 });
    const event = view(g).event;
    const index = event.options.findIndex(o => o.pool?.key === second.actionKey);
    assert.ok(second.actionKey && index >= 0);
    const input = journalInput(g, { type: 'choose', index }, event);
    if (change === 'other jar removed') g.items.shift();
    if (change === 'receiving jar replaced') g.items[1] = newItem('jar', { slot: second.slot });
    if (change === 'source moved') pool.y = 3;
    const expected = change === 'other jar removed';
    const turn = g.turn;
    assert.equal(replayInput(g, input, 6), expected);
    assert.equal(g.turn, turn + (expected ? 1 : 0));
    assert.equal(pool.doses.length, expected ? 1 : 2);
    assert.deepEqual(second.doses.map(d => d.color), expected ? ['deep yellow'] : []);
    assert.equal(first.doses.length, 0);
  }
});

test('a new pending ladder setup follows its original shaft when the displayed words change', () => {
  for (const source of ['star', 'shortcut', 'keyboard shortcut']) {
    for (const available of [true, false]) {
      const g = newGame({ seed: 27, opening: false });
      enter(g, { depth: 2, room: 5, x: 2, y: 3 }, false);
      const room = roomOf(g);
      const ceiling = room.features.find(f => f.kind === 'ceiling');
      const hatch = room.features.find(f => f.kind === 'hole');
      hatch.hatch.shut = false;
      const ladder = newItem('wooden ladder', { slot: 'hand', gainKey: 'test ladder' });
      g.items.push(ladder);
      if (source === 'star') act(g, { type: 'menu', id: 'act' });
      const showing = view(g);
      const label = 'set up ladder · above';
      const input = source === 'star'
        ? { type: 'choose', index: showing.event.options.findIndex(o => o.label === label) }
        : source === 'shortcut' ? { type: 'ability', id: label } : { type: 'context' };
      const record = journalInput(g, input, showing.event, showing.abilities);
      assert.equal((record.choice ?? record).shaft.kind, 'ceiling', source);
      // Only one shaft is now in reach, so its setup no longer has a suffix.
      Object.assign(g, available ? { x: 4, y: 2 } : { x: 1, y: 4 });
      assert.equal(replayInput(g, record, 5), available, source);
      assert.equal(ceiling.gear ?? null, available ? ladder : null);
      assert.equal(hatch.gear ?? null, null);
      assert.equal(g.items.includes(ladder), !available);
    }
  }
});
const oil = () => newItem('lamp oil', { slot: 'pocket', uses: 1 });

test('a queued rope tie preserves the keys of later pickups in the original client', () => {
  const feature = (x, y) => ['feature', 0, 0, x, y, null, null, null, null, null, null];
  const inv = ['inventory', 0, 0, null, null, null, null, null, null, null, null];
  const choose = (index, page, label, kind, details = {}) => ({
    type: 'choose', index, paced: true, choice: { page, label, kind, ordinal: 0, count: 1, ...details },
  });
  // Recorded from V9: tie the rope, walk to the chest, take its dagger, then select that exact item.
  const journal = [
    choose(0, feature(3, 4), 'secure the rope and let it down', 'action', { color: 'deep-blue' }),
    choose(3, feature(3, 4), 'back', 'back'),
    { type: 'travel', x: 5, y: 2 }, { type: 'continue' },
    choose(0, feature(5, 2), 'dagger', 'item'),
    choose(3, feature(5, 2), 'back', 'back'),
    { type: 'travel', x: 4, y: 2 },
    choose(0, inv, 'dagger', 'item', { place: 'in hand', key: 'item-2' }),
  ];
  for (const format of [undefined, 1, 2]) {
    const g = newGame({ seed: 382, opening: false });
    act(g, { type: 'travel', x: 3, y: 1 });
    while (g.going) act(g, { type: 'continue' });
    const rope = view(g).event.options.findIndex(row => row.label === 'rope');
    act(g, { type: 'choose', index: rope });
    act(g, { type: 'back' });
    act(g, { type: 'travel', x: 3, y: 4 });
    while (g.going) act(g, { type: 'continue' });
    for (const { choice, ...input } of journal) {
      const event = g.page && view(g).event;
      const recorded = format === undefined || !choice ? input :
        format === 1 ? { ...input, choice } : journalInput(g, input, event);
      assert.ok(replayInput(g, recorded, format));
    }
    const dagger = g.items.find(item => item.name === 'dagger');
    assert.equal(g.page.item, dagger);
    assert.equal(dagger.gainKey, format === 2 ? 'item-3' : 'item-2');
    assert.equal(g.log.some(line => line.text === TEXT.log.tiedAtHole), format === 2);
  }
});

test('V8 throw, drop and Back keep their meaning across the four possible new light menus', () => {
  for (const [name, props, supplies, old] of [
    ['torch', {}, [], ['throw', 'drop', 'back']],
    ['torch', { lit: true }, [], ['put out torch', 'throw', 'drop', 'back']],
    ['safety lamp', { fuel: 2 }, [oil()], ['throw', 'drop', 'back']],
    ['safety lamp', { fuel: 2, lit: true }, [oil()], ['put out safety lamp', 'throw', 'drop', 'back']],
    ['lantern', { fuel: 2, lit: true }, [oil()], ['put out lantern', 'throw', 'drop', 'back']],
  ]) {
    for (const label of old) {
      const { g, held } = kit(name, props, structuredClone(supplies));
      assert.ok(replayInput(g, { type: 'choose', index: old.indexOf(label), paced: true }));
      if (label === 'throw') {
        assert.equal(g.aiming.missile, held);
        assert.ok(replayInput(g, { type: 'travel', x: 2, y: 3, paced: true }));
        assert.ok(!g.items.includes(held));
      } else if (label === 'drop') assert.ok(!g.items.includes(held));
      else if (label === 'back') assert.equal(g.page.id, 'inventory');
      else assert.equal(held.lit, false);
    }
  }
});

test('V8 keyboard navigation wraps in its original menu and Escape backs out without a turn', () => {
  const { g, held } = kit('torch');
  const options = () => view(g).event.options.map(o => o.label);
  assert.equal(options()[g.page.cursor], 'throw');
  replayInput(g, { type: 'move', dir: 'n' });
  assert.equal(options()[g.page.cursor], 'back');
  replayInput(g, { type: 'context' });
  assert.equal(g.page.id, 'inventory');
  replayInput(g, { type: 'choose', index: 0 });
  replayInput(g, { type: 'back' });
  assert.equal(g.page.id, 'inventory');
  replayInput(g, { type: 'choose', index: 0 });
  replayInput(g, { type: 'move', dir: 's' });
  replayInput(g, { type: 'context' });
  assert.ok(!g.items.includes(held));
  assert.equal(g.turn, 1);
});

test('new pending selections follow the exact duplicate row and guard the open item', () => {
  const { g, held } = kit('vial', { slot: 'pocket', gainKey: 'first' });
  const other = newItem('vial', { slot: 'pocket', gainKey: 'second' });
  g.items.push(other);
  act(g, { type: 'back' });
  g.page.cursor = 1;
  const select = journalInput(g, { type: 'context', paced: true }, view(g).event);
  g.items.reverse();
  assert.ok(replayInput(g, select, 1));
  assert.equal(g.page.item, other);
  const event = view(g).event;
  const drop = journalInput(g, { type: 'choose', index: event.options.findIndex(o => o.label === 'drop') }, event);
  g.page.item = held;
  assert.equal(replayInput(g, drop, 1), false);
  assert.deepEqual(g.items, [other, held]);
});

test('a missing choice or ambiguous duplicate cannot dispatch its old index or target', () => {
  const { g, held } = kit('safety lamp', { fuel: 3 }, [oil()]);
  const event = view(g).event;
  const fill = journalInput(g, { type: 'choose', index: event.options.findIndex(o => o.label === 'fill it') }, event);
  g.items.pop();
  assert.equal(replayInput(g, fill, 1), false);
  assert.equal(held.fuel, 3);
  assert.equal(replayInput(g, { type: 'travel', x: 2, y: 3, aimed: true }, 1), false);
  assert.equal(replayInput(g, { type: 'travel', x: 2, y: 3, paced: true }), false);
  act(g, { type: 'back' });
  const duplicate = newItem('safety lamp', { slot: 'hand' });
  g.items.push(duplicate);
  const second = journalInput(g, { type: 'choose', index: 1 }, view(g).event);
  g.items.pop();
  assert.equal(replayInput(g, second, 1), false);
  assert.equal(g.page.id, 'inventory');
});

test('a pending item row inside a chest or pouch follows the original gained vial after reordering', () => {
  for (const source of ['chest', 'pouch']) {
    const g = newGame({ seed: 5, opening: false });
    const first = newItem('vial', { gainKey: 'first' });
    const second = newItem('vial', { gainKey: 'second' });
    let contents;
    if (source === 'chest') {
      const chest = g.dungeon.levels[0].rooms[0].features.find(f => f.kind === 'chest');
      chest.items = contents = [first, second];
      Object.assign(g, { x: chest.x - 1, y: chest.y });
      act(g, { type: 'move', dir: 'e' });
    } else {
      const pouch = newItem('pouch', { slot: 'hand', contents: [{ item: first }, { item: second }] });
      g.items = [pouch, newItem('pants', { slot: 'worn' })];
      contents = pouch.contents;
      act(g, { type: 'menu', id: 'inv' });
      act(g, { type: 'choose', index: 0 });
    }
    const event = view(g).event;
    const index = event.options.findIndex(o => o.itemKey === 'second');
    assert.ok(index >= 0, source);
    const choice = journalInput(g, { type: 'choose', index }, event);
    contents.reverse();
    assert.ok(replayInput(g, choice, 1));
    assert.ok(g.items.includes(second));
    assert.ok(!g.items.includes(first));
  }
});

test('two loose vials without item keys can be distinguished by their visible dose color', () => {
  const { g } = kit('vial');
  act(g, { type: 'back' });
  const red = newItem('vial', { slot: 'pocket', doses: [{ color: 'red', weight: 3 }] });
  const white = newItem('vial', { slot: 'pocket', doses: [{ color: 'white', weight: 3 }] });
  g.items = [red, white];
  const selection = journalInput(g, { type: 'choose', index: 1 }, view(g).event);
  g.items.reverse();
  assert.ok(replayInput(g, selection, 1));
  assert.equal(g.page.item, white);
});

function twoJarKit() {
  const light = { color: 'light green', weight: 1, source: 'glowing grass' };
  const pocket = newItem('jar', { slot: 'pocket', gainKey: 'first-jar', doses: [{ ...light }] });
  const pack = newItem('jar', { slot: 'pack', gainKey: 'second-jar', doses: [] });
  const { g, held } = kit('bottle', { gainKey: 'bottle', doses: [{ ...light }] }, [pocket, pack]);
  return { g, held, pocket, pack };
}
const pourRows = g => view(g).event.options.filter(row => row.label === 'pour into jar');

test('pour choices identify the destination by place and contents, and follow that jar after reordering', () => {
  const { g, held, pocket, pack } = twoJarKit();
  assert.deepEqual(pourRows(g).map(row => row.place), ['in pocket, light green', 'in pack']);
  const event = view(g).event;
  const index = event.options.findIndex(row => row.itemKey === pack.gainKey);
  const choice = journalInput(g, { type: 'choose', index }, event);
  assert.equal(choice.choice.key, pack.gainKey);
  g.items.reverse();
  assert.ok(replayInput(g, choice, 2));
  assert.equal(held.doses.length, 0);
  assert.equal(pack.doses.length, 1);
  assert.equal(pocket.doses.length, 1);
});

test('a single eligible pour destination keeps the original words and still guards its identity', () => {
  const { g, held, pocket, pack } = twoJarKit();
  pocket.doses.push({ ...pocket.doses[0] });
  assert.equal(pourRows(g).length, 1);
  assert.equal(pourRows(g)[0].place, undefined);
  const event = view(g).event;
  const index = event.options.findIndex(row => row.itemKey === pack.gainKey);
  const choice = journalInput(g, { type: 'choose', index }, event);
  g.items.splice(g.items.indexOf(pack), 1, newItem('jar', { slot: 'pack', gainKey: 'replacement' }));
  assert.equal(replayInput(g, choice, 2), false);
  assert.equal(held.doses.length, 1);
});

for (const [version, format] of [['V9', 1], ['V10', 2]]) {
  test(version + ' unnamed pour targets replay only with the same original rows and ordinal', () => {
    for (const action of ['context', 'choose']) {
      for (const change of ['none', 'one jar filled', 'row moved']) {
        const { g, held, pocket, pack } = twoJarKit();
        const event = view(g).event;
        const index = event.options.findIndex(row => row.itemKey === pack.gainKey);
        // These versions rendered both jar choices as plain actions, without an item key or brackets.
        for (const row of event.options.filter(row => row.label === 'pour into jar')) {
          delete row.place;
          delete row.itemKey;
        }
        g.page.cursor = index;
        const input = action === 'context' ? { type: 'context' } : { type: 'choose', index };
        const pending = journalInput(g, input, event);
        assert.equal(pending.choice.count, 2);
        assert.equal(pending.choice.ordinal, 1);
        if (change === 'one jar filled') pocket.doses.push({ ...pocket.doses[0] });
        if (change === 'row moved') {
          g.items.splice(g.items.indexOf(pack), 0, newItem('flask', { slot: 'pack' }));
        }
        const accepted = change === 'none';
        assert.equal(replayInput(g, pending, format), accepted, action + ' ' + change);
        assert.equal(pack.doses.length, Number(accepted));
        assert.equal(held.doses.length, Number(!accepted));
      }
    }
  });
}
