import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newGame, view } from '../astra/game.js';
import { journeyAction, journeyTokens } from './fixtures/astra-journeys.js';

for (const seed of [27, 137]) {
  test('Astra can be won from bed using player actions alone, seed ' + seed, () => {
    const g = newGame({ seed });
    const depths = new Set([g.depth]);
    for (const token of journeyTokens(seed)) {
      const event = token.startsWith('[') ? view(g).event : null;
      const events = act(g, journeyAction(token, event));
      assert.ok(!events.some(e => e.type === 'death'), 'Died on turn ' + g.turn + ' after ' + token);
      depths.add(g.depth);
    }
    assert.deepEqual([...depths], Array.from({ length: 13 }, (_, i) => i));
    assert.deepEqual(g.crowns, [true, true, true]);
    assert.deepEqual(g.lords.map(l => l.state), ['dead', 'dead', 'dead']);
    assert.deepEqual([g.depth, g.room, g.ended], [12, 4, 'won']);
    assert.ok(g.hp > 0);
  });
}
