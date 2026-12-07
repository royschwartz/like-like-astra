import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import {
  canStore, carrySize, collectGround, fromContainer, holderContents, loose, pickupSlot,
  readyActions, retrieveCarried, storeCarried, takeItem,
} from '../astra/resources-carry.js';
import { narrowLoad } from '../astra/travel.js';
import { withLegacyRules } from '../astra/save-legacy.js';

const start = () => newGame({ seed: 382, opening: false });
function take(g, name) {
  const it = newItem(name);
  assert.ok(takeItem(g, it), name);
  return it;
}
function choose(g, label) {
  const options = view(g).event.options;
  const index = options.findIndex(o => o.label === label);
  assert.notEqual(index, -1, label + ' in ' + options.map(o => o.label).join(', '));
  act(g, { type: 'choose', index });
}

test('the home chest and loose floor allow an empty plastic bag into a pocket beside a held rope', () => {
  const g = start();
  take(g, 'pants');
  const rope = take(g, 'rope');
  const bag = newItem('plastic bag');
  const chest = { kind: 'chest', items: [bag] };
  const turn = g.turn;
  fromContainer(g, chest, bag);
  assert.deepEqual([bag.slot, bag.size, rope.slot, chest.items.length, g.turn], ['pocket', 'tiny', 'hand', 0, turn]);
  const other = newItem('plastic bag');
  loose(g, other);
  collectGround(g);
  assert.equal(other.slot, 'pocket');
  assert.notEqual(other.gainKey, bag.gainKey);
  assert.equal(rope.slot, 'hand');
});

test('putting the selected hand item into a folded bag takes it out, and trying to pack a third thing leaves the hand alone', () => {
  const g = start();
  take(g, 'pants');
  const pot = take(g, 'pot');
  const bag = take(g, 'plastic bag');
  const rag = take(g, 'rag');
  const turn = g.turn;
  act(g, { type: 'gained', key: bag.gainKey });
  choose(g, 'put a thing in');
  assert.deepEqual(view(g).event.options.map(o => o.label), ['pot', 'back']);
  choose(g, 'pot');
  assert.deepEqual([g.turn, bag.slot, bag.size, rag.slot], [turn + 1, 'hand', 'large', 'pocket']);
  assert.deepEqual(holderContents(g, bag), [pot]);
  assert.ok(!g.items.includes(pot));
  assert.ok(!readyActions(g, bag).some(o => o.label === 'unequip'));
  assert.equal(narrowLoad(g), true);
  choose(g, 'pot');
  assert.deepEqual([g.turn, pot.slot, bag.slot, bag.size], [turn + 2, 'hand', 'pocket', 'tiny']);
  assert.deepEqual(holderContents(g, bag), []);
  assert.equal(narrowLoad(g), false);
  assert.equal(g.items.filter(it => it.gainKey === pot.gainKey).length, 1);
});

test('a bag in a pack can open in a free hand and the last small item returns to the pocket', () => {
  const g = start();
  take(g, 'pants');
  const pack = take(g, 'backpack');
  const bag = take(g, 'plastic bag');
  const candle = take(g, 'candle');
  assert.equal(storeCarried(g, pack, bag), 1);
  assert.equal(bag.slot, 'pack');
  assert.equal(storeCarried(g, bag, candle), 1);
  assert.deepEqual([bag.slot, bag.size], ['hand', 'large']);
  assert.equal(retrieveCarried(g, bag, candle), 1);
  assert.deepEqual([bag.slot, bag.size, candle.slot], ['hand', 'tiny', 'pocket']);
  assert.equal(readyActions(g, bag).find(o => o.label === 'unequip').run(), 0);
  assert.equal(bag.slot, 'pocket');
});

test('a last medium item stays in its bag until the empty bag has somewhere to go', () => {
  const g = start();
  const bag = take(g, 'plastic bag');
  const pot = take(g, 'pot');
  assert.equal(bag.size, 'large');
  assert.deepEqual(holderContents(g, bag), [pot]);
  assert.equal(retrieveCarried(g, bag, pot), 0);
  assert.ok(!g.items.includes(pot));
  assert.deepEqual([bag.slot, bag.size, bag.contents[0].item], ['hand', 'large', pot]);
  take(g, 'pants');
  assert.equal(retrieveCarried(g, bag, pot), 1);
  assert.deepEqual([bag.slot, bag.size, pot.slot], ['pocket', 'tiny', 'hand']);
});

test('a folded bag takes one tiny place in a pouch, and a full bag cannot enter any holder', () => {
  const g = start();
  take(g, 'pants');
  const bag = take(g, 'plastic bag');
  const pouch = take(g, 'pouch');
  assert.ok(canStore(g, pouch, bag));
  storeCarried(g, pouch, bag);
  assert.deepEqual(holderContents(g, pouch), [bag]);
  retrieveCarried(g, pouch, bag);
  const candle = take(g, 'candle');
  storeCarried(g, bag, candle);
  assert.equal(canStore(g, pouch, bag), false);
  const pack = take(g, 'backpack');
  assert.equal(canStore(g, pack, bag), false);
  assert.equal(canStore(g, bag, bag), false);
});

test('older accepted chest swaps and last-item actions still obey the old carrying rules', () => {
  const g = start();
  take(g, 'pants');
  const rope = take(g, 'rope');
  const bag = newItem('plastic bag');
  const chest = { kind: 'chest', items: [bag] };
  withLegacyRules(g, 8, () => {
    assert.equal(pickupSlot(g, bag), undefined);
    fromContainer(g, chest, bag);
    assert.equal(bag.slot, 'hand');
    assert.deepEqual(chest.items, [rope]);
    assert.equal(narrowLoad(g), true);
    const candle = take(g, 'candle');
    assert.equal(storeCarried(g, bag, candle), 1);
    assert.equal(retrieveCarried(g, bag, candle), 1);
    assert.equal(carrySize(g, bag), 'large');
  });
  assert.deepEqual([bag.size, bag.slot, chest.items[0]], ['tiny', 'hand', rope]);
  assert.equal(narrowLoad(g), false);
});
