import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { legacyGuideChoices, legacyMapAbility } from '../astra/save-guide.js';
import { replayInput } from '../astra/save.js';
import { expandJourney, journeyAction, journeyTokens } from './fixtures/astra-journeys.js';

function guideRoom() {
  const g = newGame({ seed: 27 });
  const play = (t) => act(g, journeyAction(t, t.startsWith('[') ? view(g).event : null));
  for (const t of journeyTokens(27)) {
    play(t);
    if (g.depth === 11) break;
  }
  for (const t of expandJourney(['41 wait*12 42'])) play(t);
  return g;
}

function projection(g) {
  const opts = view(g).event.options;
  const indices = legacyGuideChoices(g, opts);
  return { indices, labels: indices.map((i) => opts[i]?.label ?? null) };
}

// These offsets and prices are taken from the same seed played on V8.
test("the V8 Guide's held sale, strike and back still select their original actions", () => {
  const g = guideRoom();
  let { labels } = projection(g);
  assert.deepEqual(labels.slice(15), [
    'sell rope · 3 love', 'ask the ways down · 1 love', 'accept its touch · 3 love', 'strike', 'back',
  ]);
  const purse = g.love, turn = g.turn;
  assert.ok(replayInput(g, { type: 'choose', index: 19 }));
  assert.deepEqual([g.page, g.turn, g.love], [null, turn, purse]);
  act(g, { type: 'travel', x: 4, y: 2 });
  assert.ok(replayInput(g, { type: 'choose', index: 15 }));
  assert.equal(g.love, purse + 3);
  assert.equal(g.lords[1].bought.at(-1).name, 'rope');
  act(g, { type: 'travel', x: 4, y: 2 });
  ({ labels } = projection(g));
  assert.equal(labels[17], 'strike');
  assert.ok(replayInput(g, { type: 'choose', index: 17 }));
  assert.equal(g.lords[1].hostile, true);
  assert.equal(g.love, purse + 3);
});

test('the V8 star keeps throwing, waiting and back distinct from the new Guide bargains', () => {
  const g = guideRoom();
  act(g, { type: 'back' });
  act(g, { type: 'menu', id: 'act' });
  const { labels } = projection(g);
  assert.equal(labels[16], 'sell rope · 3 love');
  assert.deepEqual(labels.slice(19), ['throw', 'wait', 'back']);
  const purse = g.love, turn = g.turn;
  assert.ok(replayInput(g, { type: 'choose', index: 20 }));
  assert.deepEqual([g.turn, g.love], [turn + 1, purse]);
});

test('a removed held sale keeps its V8 position without buying an adjacent service', () => {
  const g = guideRoom(), held = g.items.find((i) => i.slot === 'hand');
  g.effects.repressed = { left: 50 };
  assert.equal(projection(g).indices[15], -1);
  assert.equal(replayInput(g, { type: 'choose', index: 15 }), false);
  assert.equal(g.page.id, 'entity');
  assert.ok(g.items.includes(held));
  assert.deepEqual(projection(g).labels.slice(16), [
    'ask the ways down · 1 love', 'accept its touch · 3 love', 'strike', 'back',
  ]);
  delete g.effects.repressed;
  // V8 excluded packed goods, but accepted liquids inside a held vessel.
  Object.assign(held, { name: 'flask', kind: 'vessel', doses: [{ color: 'flesh' }] });
  assert.equal(projection(g).indices[15], -1);
  held.contents = [{ item: { name: 'rag' } }];
  assert.equal(projection(g).labels[15], 'ask the ways down · 1 love');
});

test('map Enter keeps its V8 shortcut or stops if that sale is gone', () => {
  const g = guideRoom();
  act(g, { type: 'back' });
  g.row = ['sell rope · 3 love', 'set jaw trap'];
  assert.equal(legacyMapAbility(g), 'sell rope · 3 love');
  g.effects.repressed = { left: 5 };
  assert.equal(legacyMapAbility(g), null);
});
