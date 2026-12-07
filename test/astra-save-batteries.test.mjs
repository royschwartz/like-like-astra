import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { journalInput, replayInput } from '../astra/save.js';
import { expandJourney, journeyAction } from './fixtures/astra-journeys.js';
import { workshopBatteryRoute } from './fixtures/astra-machine-batteries.js';

function reachEmptySqueezer() {
  const g = newGame({ seed: 27 });
  for (const token of expandJourney(workshopBatteryRoute)) {
    act(g, journeyAction(token, g.page && view(g).event));
    while (g.going) act(g, { type: 'continue' });
  }
  return g;
}

test('the solid fixture, star and shortcut point to the original battery when sorting or charge changes', () => {
  for (const surface of ['fixture', 'star', 'shortcut']) {
    for (const change of ['reordered', 'discharged', 'missing']) {
      const g = reachEmptySqueezer();
      if (surface === 'fixture') act(g, { type: 'travel', x: 5, y: 2 });
      if (surface === 'star') act(g, { type: 'menu', id: 'act' });
      if (surface === 'shortcut') g.row = ['insert battery · 3/8 · in hand', null];
      const { event, abilities } = view(g);
      const options = event?.options ?? abilities;
      const row = options.find(o => o.label === 'insert battery · 3/8 · in hand');
      assert.ok(row, surface);
      assert.equal(row.battery.key, 'item-8');
      const action = event ? { type: 'choose', index: options.indexOf(row) } : { type: 'ability', id: row.id };
      const input = journalInput(g, action, event, abilities);
      const target = g.items.find(it => it.gainKey === row.battery.key);
      if (change === 'reordered') g.items.reverse();
      if (change === 'discharged') target.charges--;
      if (change === 'missing') g.items.splice(g.items.indexOf(target), 1);
      const accepted = change === 'reordered';
      const turn = g.turn;
      assert.equal(replayInput(g, input, 16), accepted);
      const machine = g.dungeon.levels[2].rooms[5].features.find(f => f.kind === 'squeezer');
      assert.equal(machine.battery ?? null, accepted ? target : null);
      assert.equal(g.turn, turn + Number(accepted));
      assert.equal(g.items.find(it => it.gainKey === 'item-17').slot, 'pack');
    }
  }
});

test('different charges keep their original labels, while identical batteries sharing a pack have numbered places', () => {
  const g = reachEmptySqueezer();
  act(g, { type: 'travel', x: 5, y: 2 });
  const choices = () => view(g).event.options.filter(o => o.battery).map(o => [o.label, o.battery.key]);
  const hand = g.items.find(it => it.gainKey === 'item-8');
  hand.slot = 'pack';
  assert.deepEqual(choices(), [
    ['insert battery · 3/8 · in pack, 1 of 2', 'item-17'],
    ['insert battery · 3/8 · in pack, 2 of 2', 'item-8'],
  ]);
  hand.charges--;
  assert.deepEqual(choices(), [['insert battery · 3/8', 'item-17'], ['insert battery · 2/8', 'item-8']]);
});
