import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { journalInput, replayInput } from '../astra/save.js';
import { journeyAction, journeyTokens } from './fixtures/astra-journeys.js';

const lip = { x: 4, y: 3 };
const observe = { type: 'observe', ...lip };
const openShaft = { type: 'travel', ...lip };

function beforeLastObservation() {
  // This is the checkpoint made by V9 on the walk from the bed to the first
  // southeast shaft, before the final look at its lip used the last stamina.
  const g = newGame({ seed: 27 });
  for (const token of journeyTokens(27)) {
    act(g, journeyAction(token, token.startsWith('[') ? view(g).event : null));
    if (g.depth === 1 && g.room === 8 && g.x === 3 && g.y === 2) break;
  }
  for (let i = 0; i < 5; i++) assert.ok(replayInput(g, observe, 1));
  assert.deepEqual([g.turn, g.energy, g.page], [20, 1, null]);
  return g;
}

for (const [name, format] of [['V8', undefined], ['V9', 1]]) {
  for (const [label, index] of [['jump down', 1], ['climb down', 2]]) {
    test(name + ' restores an exhausted ' + label + ' at the southeast shaft', () => {
      const g = beforeLastObservation();
      assert.ok(replayInput(g, observe, format));
      assert.ok(replayInput(g, openShaft, format));
      assert.equal(g.energy, 0);
      const input = { type: 'choose', index, paced: true };
      const event = view(g).event;
      assert.equal(event.options[index].label, label);
      assert.ok(replayInput(g, format === 1 ? journalInput(g, input, event) : input, format));
      if (label === 'jump down') {
        assert.deepEqual([g.turn, g.depth, g.room, g.x, g.y], [22, 2, 8, 4, 3]);
        assert.deepEqual(g.injuries.map(w => w.name), ['sprained ankle']);
      } else {
        assert.deepEqual([g.turn, g.depth, g.room, g.x, g.y], [21, 1, 8, 3, 2]);
        assert.equal(g.page.notice, 'spent');
        act(g, { type: 'back' });
        for (let i = 0; i < 3; i++) act(g, observe);
        assert.equal(g.energy, 1, 'looking after the restore recovers stamina');
      }
      assert.equal(g.items.find(it => it.name === 'rope').wear, 0);
    });
  }
}

test('new pending looks recover stamina and preserve the chosen rope descent', () => {
  const g = beforeLastObservation();
  for (let i = 0; i < 3; i++) assert.ok(replayInput(g, observe, 2));
  assert.equal(g.energy, 2);
  assert.ok(replayInput(g, openShaft, 2));
  const event = view(g).event;
  assert.ok(!event.options.some(o => o.label === 'jump down'));
  const index = event.options.findIndex(o => o.label === 'climb down');
  assert.ok(replayInput(g, journalInput(g, { type: 'choose', index }, event), 2));
  assert.deepEqual([g.turn, g.depth, g.energy, g.injuries.length], [26, 2, 1, 0]);
});

test('a pending step stopped by stillness spends the same stamina as its originating version', () => {
  for (const format of [undefined, 1, 2]) {
    const g = beforeLastObservation();
    g.effects.still = { left: 8, power: 1 };
    assert.ok(replayInput(g, { type: 'move', dir: 's' }, format));
    assert.deepEqual([g.turn, g.x, g.y, g.energy], [21, 3, 2, format === 2 ? 1 : 0]);
  }
});
