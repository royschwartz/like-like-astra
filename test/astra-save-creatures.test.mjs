import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { journalInput, replayInput } from '../astra/save.js';
import { enter } from '../astra/travel.js';
import { journeyAction } from './fixtures/astra-journeys.js';
import { returnGestures } from './fixtures/astra-return.js';

function besideTheToads() {
  const g = newGame({ seed: 382, opening: false });
  for (const token of returnGestures('34 [jump down] 36 22')) {
    act(g, journeyAction(token, g.page && view(g).event));
    while (g.going) act(g, { type: 'continue' });
  }
  return g;
}

test('a saved wake follows the selected toad and refuses a moved, replaced or already awake target', () => {
  for (const surface of ['abilities', 'HUD', 'entity']) {
    for (const change of ['other toad gone', 'moved', 'replaced', 'already awake']) {
      const g = besideTheToads();
      if (surface === 'abilities') act(g, { type: 'menu', id: 'act' });
      if (surface === 'entity') act(g, { type: 'travel', x: 3, y: 3 });
      const before = view(g);
      const choices = before.event?.options ?? before.abilities;
      const row = choices.findLast(o => o.creature?.label === 'wake');
      assert.ok(row, surface);
      const action = before.event ? { type: 'choose', index: choices.indexOf(row) } : { type: 'ability', id: row.id };
      const input = journalInput(g, action, before.event, before.abilities);
      const { x, y, key } = (input.choice ?? input).creature;
      const level = g.dungeon.levels[1];
      const target = level.animals.find(a => a.room === g.room && a.x === x && a.y === y);
      const other = level.animals.find(a => a !== target && a.room === g.room);
      assert.equal(key, 'animal-1-' + target.id);
      if (change === 'other toad gone') other.hp = 0;
      if (change === 'moved') target.x = 1;
      if (change === 'replaced') level.animals.splice(level.animals.indexOf(target), 1, { ...target, id: 100 });
      if (change === 'already awake') target.state = 'awake';
      const turn = g.turn;
      const survives = change === 'other toad gone';
      assert.equal(replayInput(g, input, 7), survives, surface + ': ' + change);
      assert.equal(g.turn, turn + (survives ? 1 : 0));
      if (survives) assert.equal(target.awakeAt, 0);
      else assert.equal(other.state, 'sleeping');
    }
  }
});

test('the original golden toad encounter cannot replay a listen against an absent animal', () => {
  for (const absent of [false, true]) {
    const g = newGame({ seed: 382, opening: false });
    const level = g.dungeon.levels[1];
    const toad = level.animals.find(a => a.species === 1);
    enter(g, { depth: 1, room: toad.room, x: toad.x, y: toad.y + 1 }, false);
    act(g, { type: 'travel', x: toad.x, y: toad.y });
    const event = view(g).event;
    const index = event.options.findIndex(o => o.label === 'listen more');
    const input = journalInput(g, { type: 'choose', index }, event);
    assert.equal(input.choice.creature.key, 'animal-1-' + toad.id);
    if (absent) level.animals.splice(level.animals.indexOf(toad), 1, { ...toad, id: 100 });
    assert.equal(replayInput(g, input, 7), !absent);
    assert.equal(g.page.heard ?? 0, absent ? 0 : 1);
  }
});
