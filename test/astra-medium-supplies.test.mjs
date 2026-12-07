import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { pickupSlot, resettle, storeCarried, takeItem } from '../astra/resources-carry.js';
import { restoreCarrying } from '../astra/resources-deal.js';
import { journalInput, replayInput } from '../astra/save.js';
import { withLegacyRules } from '../astra/save-legacy.js';

const game = () => newGame({ seed: 27, opening: false });
const supplies = ['pot', 'canister', 'bread'];

for (const name of supplies) {
  test(name + ' needs a hand or a suitable holder, even with spare pockets and holsters', () => {
    const g = game();
    const item = newItem(name);
    const spare = newItem(name);
    const pack = newItem('backpack');
    const pouch = newItem('pouch');
    for (const it of [newItem('pants'), newItem('belt + holster'), pouch, item]) assert.ok(takeItem(g, it));
    assert.equal(item.size, 'medium');
    assert.equal(item.slot, 'hand');
    assert.equal(pickupSlot(g, spare), undefined);
    assert.equal(storeCarried(g, pouch, item), 0);
    assert.equal(item.slot, 'hand');
    assert.ok(takeItem(g, pack));
    assert.ok(takeItem(g, spare));
    assert.equal(spare.slot, 'pack');
    assert.equal(storeCarried(g, pack, item), 1);
    assert.equal(item.slot, 'pack');
    assert.notEqual(item.gainKey, spare.gainKey);
    act(g, { type: 'gained', key: item.gainKey });
    const takeOut = view(g).event.options.findIndex(o => o.label === 'take out');
    assert.notEqual(takeOut, -1);
    act(g, { type: 'choose', index: takeOut });
    assert.equal(item.slot, 'hand');
    assert.equal(spare.slot, 'pack');
  });
}

test('a V38 supply in a pocket or small container keeps its exact owner and contents until transferred', () => {
  const g = game();
  const pot = newItem('pot', { gainKey: 'cooking pot', size: 'small', slot: 'pocket', water: true, foul: true });
  const tin = newItem('canister', { actionKey: 'separate canister', size: 'small', doses: [{ color: 'white' }] });
  const bread = newItem('bread', { size: 'small', age: 718, meals: 1 });
  const bag = newItem('plastic bag', { size: 'large' });
  const filled = newItem('plastic bag', { contents: [{ item: bread }] });
  const pouch = newItem('pouch', { contents: [{ item: tin }] });
  g.items = [newItem('pants', { slot: 'worn' }), pot, newItem('rope', { slot: 'hand' })];
  const room = g.dungeon.levels[0].rooms[0];
  const chest = room.features.find(f => f.kind === 'chest');
  chest.items = [pouch, bag];
  const floor = { kind: 'item', name: filled.name, x: 3, y: 4, item: filled };
  room.features.push(floor);
  const traded = newItem('pot', { size: 'small' });
  g.lords[1].bought = [traded];
  const stolen = newItem('bread', { size: 'small' });
  g.dungeon.levels[1].animals[0].carried = stolen;
  g.aiming = { missile: pot, weapon: pot, shot: false };
  g.carryRevision = 3;
  restoreCarrying(g);
  restoreCarrying(g);
  assert.equal(g.carryRevision, 4);
  assert.equal(g.aiming.missile, pot);
  assert.equal(g.items[1], pot);
  assert.equal(pot.slot, 'pocket');
  assert.equal(pot.water && pot.foul, true);
  assert.equal(g.lords[1].bought[0], traded);
  assert.equal(g.dungeon.levels[1].animals[0].carried, stolen);
  assert.ok([pot, bread, tin, traded, stolen].every(it => it.size === 'medium'));
  assert.equal(chest.items[0].contents[0].item, tin);
  assert.equal(tin.actionKey, 'separate canister');
  assert.equal(tin.doses[0].color, 'white');
  assert.equal(chest.items[1].size, 'tiny');
  assert.equal(floor.item.size, 'large');
  assert.equal(floor.item.contents[0].item, bread);
  assert.deepEqual([bread.age, bread.meals], [718, 1]);

  resettle(g);
  assert.equal(pot.slot, 'pocket');
  act(g, { type: 'travel', x: 4, y: 2 });
  const landed = room.features.find(f => f.item === pot);
  assert.ok(landed);
  assert.ok(!g.items.includes(pot));
  assert.equal(pot.gainKey, 'cooking pot');
  assert.equal(takeItem(g, pot), false);
  assert.ok(takeItem(g, newItem('backpack')));
  assert.equal(pickupSlot(g, pot), 'pack');
});

test('accepted V38 narrow-holder transfers use V38 fitting and keep the physical choice identity', () => {
  const g = game();
  const pouch = newItem('pouch', { slot: 'pocket' });
  const pot = newItem('pot', { slot: 'hand', gainKey: 'held pot' });
  const nearTwin = newItem('pot', { slot: 'pack', gainKey: 'other pot' });
  g.items = [newItem('pants', { slot: 'worn' }), newItem('backpack', { slot: 'worn' }), pouch, nearTwin, pot];
  const page = { id: 'putIn', holder: pouch, cursor: 1 };
  g.page = page;
  const record = withLegacyRules(g, 8, () => {
    const event = view(g).event;
    assert.deepEqual(event.options.map(o => o.itemKey), ['other pot', 'held pot', undefined]);
    return journalInput(g, { type: 'context' }, event);
  });
  assert.deepEqual(view(g).event.options.map(o => o.label), ['back']);
  assert.equal(replayInput(g, record, 9), false);
  assert.equal(replayInput(g, record, 8), true);
  assert.equal(pouch.contents[0].item, pot);
  assert.equal(nearTwin.slot, 'pack');
  assert.equal(g.items.includes(pot), false);
  assert.equal(pot.gainKey, 'held pot');
});
