import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { journalInput, replayInput } from '../astra/save.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { TEXT } from '../src/text.js';

const event = g => view(g).event;
const rows = g => event(g).options.map(o => o.label);
const close = g => { while (g.page) act(g, { type: 'back' }); };
const tap = (g, x, y) => act(g, { type: 'travel', x, y });
function choose(g, label) {
  const i = rows(g).indexOf(label);
  assert.ok(i >= 0, label + ' missing from ' + rows(g));
  act(g, { type: 'choose', index: i });
}
function tile(g, x, y) {
  close(g);
  for (let i = 0; i < 12 && !g.page; i++) tap(g, x, y);
  assert.deepEqual(g.page?.target, { x, y });
}
function readyDagger(g, label) {
  close(g);
  act(g, { type: 'menu', id: 'inv' });
  choose(g, 'dagger');
  choose(g, label);
  close(g);
}
function rigged(bedroom = false) {
  const g = newGame({ seed: 27, opening: false });
  tile(g, 3, 1);
  choose(g, 'belt + holster');
  choose(g, 'rope');
  tile(g, 5, 2);
  choose(g, 'dagger');
  tile(g, 3, 4);
  if (!bedroom) {
    choose(g, 'climb down');
    while (g.room === 4) tap(g, 6, 3);
    tile(g, 3, 3);
  }
  const rope = g.items.find(i => i.kind === 'rope');
  choose(g, 'secure the rope and let it down');
  readyDagger(g, 'equip');
  tile(g, 3, bedroom ? 4 : 3);
  assert.equal(g.items.find(i => i.slot === 'hand').name, 'dagger');
  return { g, rope };
}

test('a full hand keeps climbing selected and can be freed before climbing either way', () => {
  const { g, rope } = rigged();
  const clock = () => [g.turn, g.energy, rope.uses, g.depth, g.x, g.y];
  const before = clock();
  assert.deepEqual(rows(g).slice(0, 2), ['climb down', 'jump down']);
  act(g, { type: 'context' });
  assert.deepEqual(clock(), before);
  assert.ok(event(g).lines.some(l => l.text === TEXT.log.handsFull));

  readyDagger(g, 'unequip');
  tile(g, 3, 3);
  assert.ok(!rows(g).includes('jump down'));
  choose(g, 'climb down');
  assert.deepEqual([g.depth, g.turn, rope.uses], [2, before[0] + 3, before[2] - 1]);
  readyDagger(g, 'equip');
  act(g, { type: 'menu', id: 'act' });
  const below = clock();
  assert.ok(!rows(g).includes('jump down'));
  choose(g, 'climb up');
  assert.deepEqual(clock(), below);
  assert.equal(g.log.at(-1).text, TEXT.log.handsFull);
  readyDagger(g, 'unequip');
  act(g, { type: 'menu', id: 'act' });
  choose(g, 'climb up');
  assert.deepEqual([g.depth, g.turn, rope.uses], [1, below[0] + 4, below[2] - 1]);
});

test('the separate jump clears the shaft without using the rope or putting the held item away', () => {
  const { g, rope } = rigged();
  const [t, uses] = [g.turn, rope.uses];
  const held = g.items.find(it => it.slot === 'hand');
  choose(g, 'jump down');
  assert.deepEqual([g.depth, g.turn, rope.uses], [2, t + 1, uses]);
  assert.strictEqual(g.items.find(it => it.slot === 'hand'), held);
});

test('the bedroom rope, a spare coil, and tiny or small things in the fist still permit the climb', () => {
  const { g, rope } = rigged(true);
  assert.ok(!rows(g).includes('jump down'));
  const t = g.turn;
  choose(g, 'climb down');
  assert.deepEqual([g.depth, g.turn, rope.uses], [1, t + 3, 7]);
  act(g, { type: 'menu', id: 'act' });
  choose(g, 'climb up');
  assert.deepEqual([g.depth, g.turn, rope.uses], [0, t + 7, 6]);

  for (const name of ['fishing line', 'flute', 'rope']) {
    const { g, rope } = rigged();
    readyDagger(g, 'unequip');
    const item = newItem(name, { slot: 'hand' });
    g.items.push(item);
    tile(g, 3, 3);
    assert.ok(!rows(g).includes('jump down'));
    choose(g, 'climb down');
    assert.equal(g.depth, 2);
    act(g, { type: 'menu', id: 'act' });
    choose(g, 'climb up');
    assert.equal(g.depth, 1);
    assert.equal(rope.uses, 5);
    assert.equal(item.slot, 'hand');
  }
});

test('an already selected V46 climb and a previously accepted exhausted jump keep their own costs', () => {
  for (const label of ['climb down', 'jump down']) {
    const { g, rope } = rigged();
    if (label === 'jump down') g.energy = 0;
    const [t, uses] = [g.turn, rope.uses];
    const recorded = withLegacyRules(g, 15, () => {
      const e = event(g);
      const index = e.options.findIndex(o => o.label === label);
      assert.ok(index >= 0);
      return journalInput(g, { type: 'choose', index }, e);
    });
    assert.ok(replayInput(g, recorded, 15));
    assert.equal(g.depth, 2);
    assert.equal(g.turn, t + (label === 'jump down' ? 1 : 3));
    assert.equal(rope.uses, uses - Number(label === 'climb down'));
    assert.equal(g.items.find(it => it.slot === 'hand').name, 'dagger');
  }
});
