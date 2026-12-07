import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newGame, view } from '../astra/game.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { journeyAction, journeyTokens } from './fixtures/astra-journeys.js';

function win(g, seed, garment, finalTurn, format) {
  const depths = new Set([g.depth]);
  let original;
  for (const token of journeyTokens(seed, format)) {
    const event = token.startsWith('[') ? view(g).event : null;
    const events = act(g, journeyAction(token, event));
    assert.ok(!events.some(e => e.type === 'death'), 'Died on turn ' + g.turn + ' after ' + token);
    if (g.depth === 0 && token === '[' + garment + ']')
      original = g.items.find(it => it.name === garment && it.slot === 'worn');
    depths.add(g.depth);
  }
  assert.deepEqual([...depths], Array.from({ length: 13 }, (_, i) => i));
  assert.deepEqual(g.crowns, [true, true, true]);
  assert.deepEqual(g.lords.map(l => l.state), ['dead', 'dead', 'dead']);
  assert.deepEqual([g.depth, g.room, g.ended, g.turn], [12, 4, 'won', finalTurn]);
  assert.ok(g.hp > 0);
  assert.ok(original && g.items.includes(original), 'Still wearing the garment from the bedroom closet');
  assert.deepEqual([original.slot, original.wear], ['worn', format === 18 ? 0 : 1]);
}

for (const [seed, garment, oldTurn, currentTurn] of [[27, 'pants', 749, 750], [137, 'belt + holster', 582, 588]]) {
  test('Astra can be won from bed using player actions alone, seed ' + seed, () => {
    win(newGame({ seed }), seed, garment, currentTurn, 20);
  });

  for (const format of [18, 19]) {
    test('format ' + format + ' preserves the original ' + garment + ' and winning turn, seed ' + seed, () => {
      const rules = {};
      const g = withLegacyRules(rules, format, () => newGame({ seed }, rules));
      withLegacyRules(g, format, () => win(g, seed, garment, oldTurn, format));
    });
  }
}
