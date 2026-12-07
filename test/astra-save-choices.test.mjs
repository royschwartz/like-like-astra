import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { journalInput, replayInput } from '../astra/save.js';

function kit(name, props = {}, supplies = []) {
  const g = newGame({ seed: 21, opening: false });
  const held = newItem(name, { slot: 'hand', ...props });
  g.items = [held, ...supplies];
  replayInput(g, { type: 'menu', id: 'inv' });
  replayInput(g, { type: 'choose', index: 0 });
  return { g, held };
}
const oil = () => newItem('lamp oil', { slot: 'pocket', uses: 1 });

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
