import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { canStore, here, intoContainer, fromContainer, storeCarried, takeItem } from '../astra/resources-carry.js';
import { journalInput, replayInput } from '../astra/save.js';
import { withLegacyRules } from '../astra/save-legacy.js';

const fresh = (seed = 27) => newGame({ seed, opening: false });
const roomItems = g => here(g).features.filter(f => f.kind === 'item');
function choose(g, label) {
  const index = view(g).event.options.findIndex(o => o.label === label);
  assert.notEqual(index, -1, label);
  act(g, { type: 'choose', index });
}
function inspect(g, it) {
  while (g.page) act(g, { type: 'back' });
  act(g, { type: 'gained', key: it.gainKey });
  assert.equal(g.page.item, it);
}
function wait(g, n) {
  for (let i = 0; i < n; i++) act(g, { type: 'wait' });
}
function load(g, holder, children) {
  assert.ok(takeItem(g, holder));
  for (const it of children) {
    assert.ok(takeItem(g, it));
    if (g.items.includes(it)) storeCarried(g, holder, it);
  }
  assert.deepEqual(holder.contents.map(entry => entry.item), children);
}

test('a particular loaded plastic bag wears every hundred carried turns, pauses in storage and spills each original item on ruin', () => {
  const g = fresh();
  const first = newItem('candle'), second = newItem('candle'), bag = newItem('plastic bag');
  takeItem(g, newItem('pants'));
  load(g, bag, [first, second]);
  assert.equal(bag.slot, 'hand');
  const keys = [bag, first, second].map(it => it.gainKey);
  assert.equal(new Set(keys).size, 3);
  wait(g, 37);
  const chest = here(g).features.find(f => f.kind === 'chest');
  intoContainer(g, chest, bag);
  wait(g, 103);
  assert.equal(bag.loadedTurns, 37);
  fromContainer(g, chest, bag);
  wait(g, 62);
  assert.equal(bag.wear, 0);
  wait(g, 1);
  assert.equal(bag.wear, 1);
  assert.equal(g.log.at(-1).text, '[the plastic bag is in fair condition]');
  wait(g, 100);
  assert.equal(bag.wear, 2);
  wait(g, 100);
  assert.equal(bag.wear, 3);
  assert.deepEqual([bag.slot, bag.size, bag.contents.length], ['hand', 'tiny', 0]);
  assert.ok(g.items.includes(bag));
  assert.deepEqual(roomItems(g).map(f => f.item), [first, second]);
  assert.deepEqual([bag, first, second].map(it => it.gainKey), keys);
  assert.ok(!g.items.includes(first) && !g.items.includes(second));
  assert.equal(canStore(g, bag, g.items[0]), false);
  const seen = roomItems(g);
  wait(g, 100);
  assert.deepEqual(roomItems(g), seen);
});

test('a loaded sack rolls wear on a chosen drop, preserving its contents on earlier drops and scattering on the last', () => {
  const g = fresh();
  const sack = newItem('sack');
  const box = newItem('box');
  const key = newItem('golden key', { gainKey: 'the key' });
  box.contents = [{ item: key }];
  load(g, sack, [box]);
  const firstState = g.rng.s;
  const home = here(g);
  const chest = home.features.find(f => f.kind === 'chest');
  intoContainer(g, chest, sack);
  fromContainer(g, chest, sack);
  assert.equal(g.bagWearRng, undefined);
  const grades = [];
  for (let i = 0; i < 400 && sack.wear < 3; i++) {
    const before = sack.wear;
    inspect(g, sack);
    choose(g, 'drop');
    const onFloor = roomItems(g).find(f => f.item === sack);
    assert.ok(onFloor);
    if (sack.wear > before) grades.push(sack.wear);
    if (sack.wear < 3) {
      assert.deepEqual(sack.contents.map(entry => entry.item), [box]);
      assert.ok(!roomItems(g).some(f => f.item === box));
      act(g, { type: 'menu', id: 'act' });
      choose(g, 'take sack');
    }
  }
  assert.deepEqual(grades, [1, 2, 3]);
  assert.deepEqual(sack.contents, []);
  assert.ok(roomItems(g).some(f => f.item === box));
  assert.equal(box.contents[0].item, key);
  assert.equal(key.gainKey, 'the key');
  assert.equal(g.rng.s, firstState);
});

test('the historical wait and drop turn do not add wear or roll for the sack', () => {
  for (const label of ['sack', 'plastic bag']) {
    const g = fresh();
    const holder = newItem(label, { wear: 2, loadedTurns: 99 });
    const it = newItem('candle');
    load(g, holder, [it]);
    assert.equal(replayInput(g, { type: 'wait' }, 9), true);
    assert.equal(holder.loadedTurns, 99);
    inspect(g, holder);
    const event = view(g).event;
    const action = journalInput(g, { type: 'choose', index: event.options.findIndex(o => o.label === 'drop') }, event);
    assert.equal(replayInput(g, action, 9), true);
    assert.equal(g.bagWearRng, undefined);
    assert.deepEqual(holder.contents.map(entry => entry.item), [it]);
    assert.equal(holder.wear, 2);
  }
});

test('soft bags and worn packs can be sewn and taped back one step with the correct price and physical target', () => {
  for (const [tool, turns] of [['sewing kit', 20], ['tape', 5]]) {
    for (const name of ['sack', 'plastic bag', 'pouch', 'backpack']) {
      const g = fresh();
      const kit = newItem(tool), bag = newItem(name, { wear: 3 });
      for (const it of [newItem('pants'), kit, bag]) assert.ok(takeItem(g, it));
      inspect(g, kit);
      const before = g.turn;
      const event = view(g).event;
      const index = event.options.findIndex(o => o.label === 'mend ' + name);
      assert.equal(event.options[index].itemKey, bag.gainKey);
      if (tool === 'sewing kit' && bag.kind === 'bag') {
        assert.ok(withLegacyRules(g, 9, () => !view(g).event.options.some(o => o.label === 'mend ' + name)));
      }
      choose(g, 'mend ' + name);
      assert.deepEqual([g.turn - before, kit.uses, bag.wear], [turns, 3, 2]);
      assert.equal(g.log.at(-1).text, '[the ' + name + ' is in poor condition]');
      assert.ok(canStore(g, bag, kit));
    }
  }
});

test('empty sacks, folded bags and rigid holders do not get loaded wear', () => {
  for (const name of ['sack', 'plastic bag', 'box', 'bucket', 'cooler']) {
    const g = fresh();
    const holder = newItem(name);
    takeItem(g, newItem('pants'));
    takeItem(g, holder);
    if (['box', 'bucket', 'cooler'].includes(name)) {
      const it = newItem('rag');
      takeItem(g, it);
      if (g.items.includes(it)) storeCarried(g, holder, it);
      assert.equal(holder.contents[0].item, it);
    }
    wait(g, 101);
    inspect(g, holder);
    choose(g, 'drop');
    assert.equal(holder.wear, 0);
    assert.equal(holder.loadedTurns, undefined);
    assert.equal(g.bagWearRng, undefined);
  }
});

test('a pouch falls out of ruined pants with its contents intact and can be retrieved after sewing', () => {
  const g = fresh();
  const pants = newItem('pants'), blade = newItem('dagger'), pouch = newItem('pouch');
  const kit = newItem('sewing kit'), key = newItem('golden key');
  for (const it of [pants, blade, pouch, kit, key]) assert.ok(takeItem(g, it));
  storeCarried(g, pouch, key);
  const keyId = key.gainKey;
  inspect(g, pants);
  choose(g, 'cut into rags');
  assert.equal(pants.wear, 3);
  assert.equal(blade.slot, 'hand');
  assert.equal(pouch.slot, undefined);
  assert.equal(roomItems(g).find(f => f.item === pouch).item.contents[0].item, key);
  inspect(g, blade);
  choose(g, 'drop');
  // Both landed by the player when there were no pockets. Collect the kit
  // from its square, sew the pants, and then the pouch fits them once again.
  function pickUp(item) {
    const f = roomItems(g).find(f => f.item === item);
    if (f.x === g.x && f.y === g.y) {
      act(g, { type: 'menu', id: 'act' });
      choose(g, 'take ' + item.name);
    } else {
      act(g, { type: 'travel', x: f.x, y: f.y });
      while (g.going) act(g, { type: 'continue' });
      if (g.page) choose(g, 'take ' + item.name);
    }
    assert.ok(g.items.includes(item));
  }
  pickUp(kit);
  inspect(g, kit);
  choose(g, 'mend pants');
  assert.equal(pants.wear, 2);
  pickUp(pouch);
  assert.equal(pouch.slot, 'pocket');
  assert.equal(pouch.contents[0].item, key);
  assert.equal(key.gainKey, keyId);
});

test('a queued sewing choice keeps the selected physical pouch when identical entries change order', () => {
  const g = fresh();
  const first = newItem('pouch', { wear: 2 }), second = newItem('pouch', { wear: 2 });
  const kit = newItem('sewing kit');
  for (const it of [newItem('pants'), kit, first, second]) assert.ok(takeItem(g, it));
  inspect(g, kit);
  const page = view(g).event;
  const choices = page.options.filter(o => o.label === 'mend pouch');
  assert.deepEqual(choices.map(c => c.itemKey), [first.gainKey, second.gainKey]);
  assert.deepEqual(choices.map(c => c.place), ['in pocket, poor, 1 of 2', 'in pocket, poor, 2 of 2']);
  const recorded = journalInput(g, { type: 'choose', index: page.options.indexOf(choices[1]) }, page);
  g.items.reverse();
  assert.equal(replayInput(g, recorded, 10), true);
  assert.deepEqual([first.wear, second.wear, kit.uses, g.turn], [2, 1, 3, 20]);
});

test('an older tape choice mends its original bag and the new menu shows location and condition', () => {
  const g = fresh();
  const tape = newItem('tape');
  const poor = newItem('plastic bag', { wear: 2 });
  const torn = newItem('plastic bag', { wear: 3 });
  const pack = newItem('backpack');
  for (const item of [newItem('pants'), pack, tape, poor, torn]) assert.ok(takeItem(g, item));
  assert.equal(storeCarried(g, pack, torn), 1);
  inspect(g, tape);
  const pick = page => page.options.filter(o => o.label === 'mend plastic bag');
  assert.deepEqual(pick(view(g).event).map(o => o.place), ['in pocket, poor', 'in pack, ruined']);
  const original = withLegacyRules(g, 9, () => {
    const page = view(g).event;
    const choices = pick(page);
    assert.deepEqual(choices.map(o => o.place), [undefined, undefined]);
    const input = journalInput(g, { type: 'choose', index: page.options.indexOf(choices[1]) }, page);
    delete input.choice.key; // V39 tape stored the row ordinal, before item IDs were included.
    return input;
  });
  assert.equal(replayInput(g, original, 9), true);
  assert.deepEqual([poor.wear, torn.wear, tape.uses, g.turn], [2, 2, 3, 5]);
});

test('four repairs use up the kit, showing half-gone and almost used up on the way', () => {
  const g = fresh();
  const kit = newItem('sewing kit'), bag = newItem('plastic bag', { wear: 3 }), pouch = newItem('pouch', { wear: 2 });
  for (const it of [newItem('pants'), kit, bag, pouch]) assert.ok(takeItem(g, it));
  for (const [i, target] of [bag, bag, bag, pouch].entries()) {
    inspect(g, kit);
    const lines = view(g).event.lines.map(line => line.text);
    assert.equal(lines.includes('half-gone'), i === 2);
    assert.equal(lines.includes('almost used up'), i === 3);
    choose(g, 'mend ' + target.name);
  }
  assert.ok(!g.items.includes(kit));
  assert.deepEqual([bag.wear, pouch.wear, g.turn], [0, 1, 80]);
});
