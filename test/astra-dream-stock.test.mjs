import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { journalInput, replayInput } from '../astra/save.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { TEXT } from '../src/text.js';
import { journeyAction, journeyTokens } from './fixtures/astra-journeys.js';

const room = g => g.dungeon.levels[2].rooms[6];
const primary = g => room(g).features.find(f => f.kind === 'chest' && f.x === 4 && f.y === 2);
const locker = g => room(g).features.find(f => f.name === 'footlocker');
const labels = g => view(g).event.options.map(o => o.label);
const press = (g, token) => act(g, journeyAction(token, token.startsWith('[') ? view(g).event : null));

function openDreamChest(g) {
  for (const token of journeyTokens(27)) {
    press(g, token);
    if (g.depth === 2 && g.room === 6 && g.page?.target?.x === 4 && g.page.target.y === 2) return;
  }
  assert.fail('did not reach the House of Dream chest');
}

test('both bedside stores can return their own stock and name a full-handed exchange', () => {
  const g = newGame({ seed: 27 });
  openDreamChest(g);
  assert.deepEqual([g.x, g.y], [3, 1]);
  const chest = primary(g);
  const box = locker(g);
  assert.deepEqual(chest.items.map(it => it.name),
    ['rope', 'satchel', 'can of beans', 'coat', 'bandage', 'can of fish', 'crackers', 'chocolate']);
  const [chocolate, line] = box.items;
  assert.deepEqual([chocolate.name, line.name], ['chocolate', 'fishing line']);

  const chestChocolate = chest.items.at(-1);
  press(g, '[chocolate]');
  press(g, '[put items back]');
  press(g, '[chocolate]');
  assert.strictEqual(chest.items.at(-1), chestChocolate);
  assert.equal(g.log.at(-1).text, TEXT.log.putIn('chocolate', 'chest'));
  press(g, 'back');
  for (const name of ['crackers', 'can of fish', 'can of beans']) press(g, '[' + name + ']');
  press(g, 'back');

  const rope = g.items.find(it => it.slot === 'hand');
  assert.equal(rope.name, 'rope');
  assert.equal(g.items.filter(it => it.slot === 'pocket').length, 3);
  press(g, 'e');
  assert.deepEqual([g.x, g.y], [4, 1]);
  const turn = g.turn;
  press(g, '51');
  assert.equal(view(g).event.lines.find(line => line.title).text, 'footlocker');
  press(g, '[chocolate]');
  assert.strictEqual(box.items[0], rope);
  assert.strictEqual(g.items.find(it => it.slot === 'hand'), chocolate);
  assert.ok(g.log.some(l => l.text === TEXT.log.putIn('rope', 'footlocker')));
  assert.ok(chocolate.gainKey && chocolate.gainKey !== chestChocolate.gainKey);
  press(g, '[put items back]');
  const heldRow = view(g).event.options.findIndex(o => o.itemKey === chocolate.gainKey);
  assert.ok(heldRow >= 0);
  act(g, { type: 'choose', index: heldRow });
  assert.ok(box.items.includes(chocolate));
  assert.equal(g.log.at(-1).text, TEXT.log.putIn('chocolate', 'footlocker'));
  press(g, 'back');
  press(g, '[fishing line]');
  assert.ok(g.items.includes(line));
  assert.equal(g.turn, turn);
});

test('a pending V45 restart deals its old chest and a new restart deals the footlocker', () => {
  const g = newGame({ seed: 27, opening: false });
  function queuedRestart(format) {
    act(g, { type: 'menu', id: 'options' });
    const event = view(g).event;
    const action = journalInput(g, { type: 'choose', index: labels(g).indexOf('restart') }, event);
    assert.ok(replayInput(g, action, format));
  }
  queuedRestart(14);
  assert.equal(g.page.id, 'waking');
  assert.equal(primary(g).items.length, 10);
  assert.equal(locker(g), undefined);
  for (const token of ['next', 'next', 'next', 'next', '[rise from your bed]', '[rise!]']) press(g, token);
  queuedRestart(15);
  assert.equal(primary(g).items.length, 8);
  assert.equal(locker(g).items.length, 2);
});

test('a V45 choice for the second identical chocolate still claims the physical second object', () => {
  const rules = {};
  const g = withLegacyRules(rules, 14, () => newGame({ seed: 27 }, rules));
  openDreamChest(g);
  const chest = primary(g);
  const [first, second, line] = chest.items.slice(-3);
  assert.deepEqual(labels(g).slice(7, 10), ['chocolate', 'chocolate', 'fishing line']);
  const event = view(g).event;
  const chosen = journalInput(g, { type: 'choose', index: 8 }, event);
  assert.equal(chosen.choice.ordinal, 1);
  assert.ok(replayInput(g, chosen, 14));
  assert.ok(g.items.includes(second) && second.gainKey);
  assert.ok(chest.items.includes(first) && chest.items.includes(line));
  assert.equal(chest.items.length, 9);
  assert.equal(locker(g), undefined);
});
