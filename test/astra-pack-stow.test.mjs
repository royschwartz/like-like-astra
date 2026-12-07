import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { takeItem } from '../astra/resources-carry.js';
import { newItem } from '../astra/resources-catalog.js';
import { journalInput, replayInput } from '../astra/save.js';
import { journeyTokens, journeyAction } from './fixtures/astra-journeys.js';

function press(g, token) {
  act(g, journeyAction(token, token.startsWith('[') ? view(g).event : null));
}

function close(g) {
  while (g.page) act(g, { type: 'back' });
}

// The original bedroom rope, a backpack from the House of Health, and the torch
// from that same chest. Put the belt back so the torch cannot go into a holster.
function houseOfHealth() {
  const g = newGame({ seed: 27 });
  for (const token of journeyTokens(27)) {
    press(g, token);
    if (g.items.some(it => it.name === 'backpack')) break;
  }
  close(g);
  for (const token of ['inventory', '[backpack]', '[put a thing in]', '[rope]']) press(g, token);
  close(g);
  for (const token of ['41', '[put items back]', '[belt + holster]']) press(g, token);
  close(g);
  for (const token of ['41', '[torch]']) press(g, token);
  close(g);
  return g;
}

for (const itemPage of [true, false]) {
  test('putting the House of Health torch inside the pack takes a turn from the ' +
    (itemPage ? 'torch' : 'backpack') + ' page', () => {
    const g = houseOfHealth();
    const torch = g.items.find(it => it.name === 'torch');
    assert.deepEqual([g.turn, g.depth, g.room, torch.gainKey, torch.slot], [89, 3, 3, 'item-25', 'hand']);
    for (const token of itemPage ? ['inventory', '[torch]', '[unequip]']
      : ['inventory', '[backpack]', '[put a thing in]', '[torch]']) press(g, token);
    assert.deepEqual([g.turn, torch.slot, torch.gainKey], [90, 'pack', 'item-25']);
    close(g);
    for (const token of ['inventory', '[torch]', '[equip]']) press(g, token);
    assert.deepEqual([g.turn, torch.slot, torch.gainKey], [91, 'hand', 'item-25']);
  });
}

test('the old torch input replays for free, and live controls charge the next stow', () => {
  const g = houseOfHealth();
  press(g, 'inventory');
  press(g, '[torch]');
  const event = view(g).event;
  const index = event.options.findIndex(o => o.label === 'unequip');
  assert.ok(index >= 0);
  const input = journalInput(g, { type: 'choose', index }, event);
  assert.equal(replayInput(g, input, 13), true);
  assert.deepEqual([g.turn, g.page.item.gainKey, g.page.item.slot], [89, 'item-25', 'pack']);
  press(g, '[equip]');
  press(g, '[unequip]');
  assert.deepEqual([g.turn, g.page.item.gainKey, g.page.item.slot], [91, 'item-25', 'pack']);
});

function withGear(names) {
  const g = newGame({ seed: 27, opening: false });
  for (const name of names) assert.ok(takeItem(g, newItem(name)), name);
  return g;
}

test('a swap charges each crossing of the pack opening and leaves refusals free', () => {
  const g = withGear(['backpack', 'torch', 'dagger']);
  const start = g.turn;
  for (const token of ['inventory', '[dagger]', '[equip]']) press(g, token);
  assert.equal(g.turn - start, 2);
  assert.equal(g.items.find(it => it.name === 'torch').slot, 'pack');
  assert.equal(g.items.find(it => it.name === 'dagger').slot, 'hand');

  const full = withGear(['belt + holster', 'wooden spear', 'dagger']);
  const before = full.turn;
  for (const token of ['inventory', '[dagger]', '[equip]']) press(full, token);
  assert.deepEqual([full.turn, full.page.item.slot], [before, 'holster']);
  assert.equal(full.items.find(it => it.slot === 'hand').name, 'wooden spear');
});

test('stowing onto a strap is paid from either page, and drawing the strapped weapon stays immediate', () => {
  for (const itemPage of [false, true]) {
    const g = withGear(['backpack', 'wooden spear']);
    const start = g.turn;
    const spear = g.items.find(it => it.name === 'wooden spear');
    const key = spear.gainKey;
    const steps = itemPage ? ['inventory', '[wooden spear]', '[unequip]']
      : ['inventory', '[backpack]', '[put a thing in]', '[wooden spear]'];
    for (const token of steps) press(g, token);
    assert.deepEqual([g.turn - start, spear.slot], [1, 'strap']);
    close(g);
    for (const token of ['inventory', '[wooden spear]', '[equip]']) press(g, token);
    assert.deepEqual([g.turn - start, spear.slot, spear.gainKey], [1, 'hand', key]);
  }
});

test('the hand, pocket and holster still exchange at no cost', () => {
  for (const [name, garment, slot] of [['knife', 'pants', 'pocket'], ['torch', 'belt + holster', 'holster']]) {
    const g = withGear([name, garment]);
    const start = g.turn;
    for (const token of ['inventory', '[' + name + ']', '[unequip]']) press(g, token);
    assert.deepEqual([g.turn, g.page.item.slot], [start, slot]);
    press(g, '[equip]');
    assert.deepEqual([g.turn, g.page.item.slot], [start, 'hand']);
  }
});

function walkTo(g, tile, arrived) {
  for (let step = 0; step < 15 && !arrived(); step++) press(g, tile);
  assert.ok(arrived(), 'reached ' + tile);
}

function packedPants() {
  const g = newGame({ seed: 27 });
  for (const token of ['next', 'next', 'next', 'next', '[rise from your bed]', '[rise!]',
    'e', '31', '[pants]', '[rope]', 'back', 's', '34', '[climb down]']) press(g, token);
  walkTo(g, '03', () => g.room === 3);
  walkTo(g, '21', () => g.page);
  press(g, '[satchel]');
  close(g);
  walkTo(g, '63', () => g.room === 4);
  walkTo(g, '63', () => g.room === 5);
  walkTo(g, '42', () => g.page);
  press(g, '[pants]');
  close(g);
  for (const token of ['inventory', '[satchel]', '[pants]']) press(g, token);
  return g;
}

test('exchanging the two authored pairs of pants accounts for each physical transfer', () => {
  for (const legacy of [false, true]) {
    const g = packedPants();
    const first = g.items.find(it => it.gainKey === 'item-2');
    const second = g.page.item;
    assert.deepEqual([g.turn, first.slot, second.slot, second.gainKey], [20, 'worn', 'pack', 'item-9']);
    if (legacy) {
      const event = view(g).event;
      const index = event.options.findIndex(o => o.label === 'put on');
      assert.ok(replayInput(g, journalInput(g, { type: 'choose', index }, event), 13));
    } else press(g, '[put on]');
    assert.deepEqual([g.turn, first.slot, second.slot], [legacy ? 20 : 22, 'pack', 'worn']);
    const turn = g.turn;
    press(g, '[take off]');
    assert.deepEqual([g.turn, second.slot], [turn + 1, 'pack']);
    press(g, '[put on]');
    assert.deepEqual([g.turn, second.slot], [turn + 2, 'worn']);
    assert.equal(g.items.find(it => it.slot === 'hand').name, 'rope');
  }
});

test('putting clothes in the held cooler costs one turn and taking them back out costs one', () => {
  const g = withGear(['pants', 'cooler']);
  const pants = g.items.find(it => it.name === 'pants');
  const cooler = g.items.find(it => it.name === 'cooler');
  const start = g.turn;
  for (const token of ['inventory', '[pants]', '[take off]']) press(g, token);
  assert.equal(g.turn, start + 1);
  assert.equal(cooler.contents[0].item, pants);
  close(g);
  for (const token of ['inventory', '[cooler]', '[pants]']) press(g, token);
  assert.deepEqual([g.turn, pants.slot, cooler.slot, cooler.contents.length], [start + 2, 'worn', 'hand', 0]);
});

test('changes between hand and body keep the garment’s own dressing time', () => {
  for (const [name, dressTurns] of [['pants', 0], ['breastplate', 5]]) {
    const g = withGear([name]);
    press(g, 'inventory');
    press(g, '[' + name + ']');
    if (g.page.item.slot === 'hand') press(g, '[put on]');
    const before = g.turn;
    press(g, '[take off]');
    assert.deepEqual([g.turn, g.page.item.slot], [before + dressTurns, 'hand']);
    press(g, '[put on]');
    assert.deepEqual([g.turn, g.page.item.slot], [before + dressTurns * 2, 'worn']);
  }
});
