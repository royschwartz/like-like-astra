import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { canPutBack, fromContainer, intoContainer, takeItem } from '../astra/resources-carry.js';
import { resourceActions } from '../astra/resources.js';
import { journalInput, replayInput } from '../astra/save.js';
import { withLegacyRules } from '../astra/save-legacy.js';

const options = g => view(g).event.options;
function choose(g, label) {
  const index = options(g).findIndex(o => o.label === label);
  assert.ok(index >= 0, label + ' in ' + options(g).map(o => o.label));
  act(g, { type: 'choose', index });
}
function kitchen() {
  const g = newGame({ seed: 382, opening: false });
  const chamber = g.dungeon.levels[0].rooms[0];
  const chest = chamber.features.find(f => f.kind === 'chest');
  const spear = chest.items.find(i => i.name === 'wooden spear');
  fromContainer(g, chest, spear);
  const fridge = g.dungeon.levels[1].rooms[3].features.find(f => f.kind === 'refrigerator');
  // A V45 refrigerator held this loaf and two sandwiches, including in saved runs.
  fridge.items = ['bread', 'sandwich', 'sandwich'].map(name => newItem(name));
  Object.assign(g, { depth: 1, room: 3, x: fridge.x, y: fridge.y + 1 });
  act(g, { type: 'travel', x: fridge.x, y: fridge.y });
  return { g, fridge, chest, spear };
}

test('the refrigerator refuses a large hand exchange in place and still lets food go into the pack', () => {
  const { g, fridge, spear } = kitchen();
  const before = [...fridge.items], turn = g.turn;
  const bread = before.find(it => it.size === 'medium');
  assert.ok(!options(g).some(o => o.label === 'put items back'));
  assert.ok(!resourceActions(g, fridge).some(o => o.label === 'put in wooden spear'));
  choose(g, bread.name);
  assert.equal(g.turn, turn);
  assert.ok(view(g).event.lines.some(l => l.text === 'the wooden spear is too large for the refrigerator'));
  assert.deepEqual(g.items, [spear]);
  assert.equal(spear.slot, 'hand');
  assert.deepEqual(fridge.items, before);
  intoContainer(g, fridge, spear);
  assert.deepEqual(fridge.items, before);

  const satchel = newItem('satchel');
  assert.ok(takeItem(g, satchel));
  choose(g, bread.name);
  assert.equal(bread.slot, 'pack');
  assert.ok(g.items.includes(bread));
  assert.equal(spear.slot, 'hand');
  choose(g, 'put items back');
  assert.deepEqual(options(g).map(o => o.label), [bread.name, 'back']);
  choose(g, bread.name);
  assert.equal(fridge.items.at(-1), bread);
  assert.deepEqual(g.items, [spear, satchel]);
});

test('the eight fridge places enforce item size including filled bags, and ordinary bedroom furniture still takes large gear', () => {
  const { g, fridge, chest, spear } = kitchen();
  const contents = [{ item: newItem('matches', { uses: 2 }) }];
  const folded = newItem('plastic bag');
  const filled = newItem('plastic bag', { contents });
  assert.equal(canPutBack(g, fridge, folded), true);
  assert.equal(canPutBack(g, fridge, filled), false);
  assert.equal(canPutBack(g, fridge, { name: 'wooden spear' }), false);
  for (const size of ['tiny', 'small', 'medium', 'large', 'extra large']) {
    assert.equal(canPutBack(g, fridge, newItem('supply', { size })), ['tiny', 'small', 'medium'].includes(size));
  }
  const small = newItem('box', { contents });
  while (fridge.items.length < 7) fridge.items.push(newItem('jar'));
  g.items.push(small);
  intoContainer(g, fridge, small);
  assert.equal(fridge.items.length, 8);
  assert.equal(small.contents[0].item.uses, 2);
  assert.equal(canPutBack(g, fridge, folded), false);
  // An exchange can use the place just vacated even when all eight were occupied.
  g.items = [newItem('bread', { slot: 'hand' })];
  const held = g.items[0];
  fromContainer(g, fridge, small);
  assert.equal(small.slot, 'hand');
  assert.equal(fridge.items.length, 8);
  assert.ok(fridge.items.includes(held));
  assert.deepEqual(small.contents, contents);

  const closet = g.dungeon.levels[0].rooms[0].features.find(f => f.kind === 'closet');
  for (const fixture of [chest, closet]) {
    g.items = [spear];
    spear.slot = 'hand';
    intoContainer(g, fixture, spear);
    assert.ok(fixture.items.includes(spear));
    fromContainer(g, fixture, spear);
    assert.equal(spear.slot, 'hand');
    assert.ok(g.items.includes(spear));
  }
});

for (const source of ['return page', 'taking bread']) {
  test('a pending V45 refrigerator exchange through ' + source + ' preserves both old objects', () => {
    const { g, fridge, spear } = kitchen();
    const bread = fridge.items.find(it => it.size === 'medium');
    const key = spear.gainKey;
    if (source === 'return page') withLegacyRules(g, 14, () => choose(g, 'put items back'));
    const shown = withLegacyRules(g, 14, () => view(g).event);
    const index = shown.options.findIndex(o => o.label === (source === 'return page' ? spear.name : bread.name));
    const pending = journalInput(g, { type: 'choose', index }, shown);
    assert.ok(replayInput(g, pending, 14));
    assert.ok(fridge.items.includes(spear));
    assert.equal(spear.gainKey, key);
    if (source === 'return page') choose(g, 'back');
    else {
      assert.equal(bread.slot, 'hand');
      choose(g, 'put items back');
      choose(g, bread.name);
      choose(g, 'back');
    }
    choose(g, spear.name);
    assert.equal(spear.slot, 'hand');
    assert.ok(g.items.includes(spear));
    assert.equal(spear.gainKey, key);
    assert.ok(fridge.items.includes(bread));
    choose(g, bread.name);
    assert.equal(spear.slot, 'hand');
    assert.ok(fridge.items.includes(bread));
  });
}
