import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { infect } from '../astra/resources-conditions.js';
import { journalInput, replayInput } from '../astra/save.js';

const mirror = 'mirror of the self';

function replayCast(seed, clarity, format, previousEffect) {
  const g = newGame({ seed, opening: false });
  if (previousEffect) g.effects[mirror] = previousEffect;
  g.magic.known.push(mirror);
  g.magic.learned[mirror] = clarity;
  if (clarity === 'clear') infect(g, 'ague');
  act(g, { type: 'menu', id: 'act' });
  const event = view(g).event;
  const index = event.options.findIndex(o => o.label === 'the mirror of the self · 1 love');
  assert.notEqual(index, -1);
  const choice = journalInput(g, { type: 'choose', index, paced: true }, event);
  assert.ok(replayInput(g, choice, format));
  assert.equal(g.activity.left, 9);
  while (g.activity) assert.ok(replayInput(g, { type: 'work' }, format));
  assert.deepEqual([g.turn, g.love, g.energy], [10, 9, 7]);
  return g;
}

test('a pending V35 slipped mirror spends the cast and the format 6 slip gives false readings', () => {
  for (const format of [1, 5, 6]) {
    const g = replayCast(3, 'dim', format);
    assert.equal(g.log.at(-1).text, 'slip');
    assert.equal(g.mood, 0.1);
    assert.equal(g.bodyRng.s, 1833640037);
    assert.deepEqual(g.effects[mirror], format < 6 ? undefined : { left: 100, power: 1, clouded: true });
    act(g, { type: 'menu', id: 'psy' });
    assert.equal(view(g).event.options.some(o => o.label === 'more'), format === 6);
  }
});

test('a historically slipped recast leaves the original true mirror running', () => {
  const g = replayCast(3, 'dim', 5, { left: 40, power: 1 });
  assert.equal(g.log.at(-1).text, 'slip');
  assert.deepEqual(g.effects[mirror], { left: 30, power: 1 });
});

test('finding a latent illness raises mood by a plain step only on format 6 and fresh mirror casts', () => {
  for (const format of [1, 5, 6]) {
    const g = replayCast(17, 'clear', format);
    assert.deepEqual(g.effects[mirror], { left: 100, power: 1 });
    assert.equal(g.mood, format < 6 ? 0.1 : 0.2);
    assert.equal(g.bodyRng.s, 3665205836);
    // The historical rule ends with the journal, even on the same restored game.
    g.mood = 0;
    act(g, { type: 'menu', id: 'act' });
    const index = view(g).event.options.findIndex(o => o.label === 'the mirror of the self · 1 love');
    act(g, { type: 'choose', index });
    assert.equal(g.mood, 0.2);
  }
});
