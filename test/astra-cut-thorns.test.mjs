import assert from 'node:assert/strict';
import test from 'node:test';
import { act, localActions, newGame, view } from '../astra/game.js';
import { journalInput, replayInput } from '../astra/save.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { newItem } from '../astra/resources-catalog.js';

function choose(g, label) {
  const index = view(g).event?.options.findIndex(o => o.label === label) ?? -1;
  assert.notEqual(index, -1, label);
  act(g, { type: 'choose', index });
}
function tap(g, x, y) {
  act(g, { type: 'travel', x, y });
  for (let i = 0; g.going && i < 16; i++) act(g, { type: 'continue' });
}
function atThicket() {
  const g = newGame({ seed: 25, opening: false });
  tap(g, 5, 2);
  choose(g, 'dagger');
  act(g, { type: 'back' });
  tap(g, 3, 4);
  choose(g, 'jump down');
  for (let i = 0; g.room === 4 && i < 6; i++) tap(g, 3, 6);
  tap(g, 2, 2);
  assert.deepEqual([g.depth, g.room, g.x, g.y, g.hp], [1, 7, 2, 2, 10]);
  return g;
}
const ground = (g, x, y) => g.dungeon.levels[g.depth].rooms[g.room].tiles[y * 7 + x];

test('the first dagger can clear the selected adjacent thorn from the star on safe ground', () => {
  const g = atThicket(), turn = g.turn;
  assert.ok(!withLegacyRules(g, 20, () => localActions(g).some(a => a.label === 'cut thorns')));
  act(g, { type: 'menu', id: 'act' });
  choose(g, 'cut thorns');
  const options = view(g).event.options;
  assert.equal(g.page.id, 'cutThorns');
  assert.equal(g.turn, turn);
  const selected = options.find(o => o.ground?.x === 1 && o.ground?.y === 3);
  assert.equal(selected.label, 'thorns · southwest');
  assert.equal(ground(g, 1, 3), 'thorns');
  const other = options.find(o => o.ground && o !== selected).ground;
  choose(g, selected.label);
  assert.deepEqual([g.x, g.y, g.hp, g.turn], [2, 2, 10, turn + 6]);
  assert.equal(ground(g, 1, 3), 'dirt');
  assert.equal(ground(g, other.x, other.y), 'thorns');
  assert.ok(g.items.some(it => it.name === 'dagger' && it.slot === 'hand'));
  tap(g, 1, 3);
  assert.deepEqual([g.x, g.y], [1, 3]);
});

test('only a blade in hand offers cutting; a sickle takes two turns and Back spends none', () => {
  const g = atThicket(), start = g.turn, blade = g.items.find(it => it.name === 'dagger');
  blade.slot = 'holster';
  assert.ok(!localActions(g).some(a => a.label === 'cut thorns'));
  const sickle = newItem('sickle', { slot: 'hand', wear: 3 });
  g.items.push(sickle);
  assert.ok(!localActions(g).some(a => a.label === 'cut thorns'));
  sickle.wear = 0;
  act(g, { type: 'ability', id: 'cut thorns' });
  assert.equal(g.page.id, 'cutThorns');
  act(g, { type: 'back' });
  assert.deepEqual([g.turn, ground(g, 1, 3)], [start, 'thorns']);
  act(g, { type: 'ability', id: 'cut thorns' });
  const page = view(g).event;
  const index = page.options.findIndex(o => o.label === 'thorns · southwest');
  const recorded = journalInput(g, { type: 'choose', index }, page);
  assert.equal(recorded.choice.ground.x, 1);
  assert.equal(recorded.choice.ground.y, 3);
  assert.ok(replayInput(g, recorded, 21));
  assert.deepEqual([g.turn, g.x, g.y, ground(g, 1, 3)], [start + 2, 2, 2, 'dirt']);
});

test('a cut accepted while standing in the thorns on version 52 retains its original duration', () => {
  const g = atThicket();
  withLegacyRules(g, 20, () => tap(g, 1, 3));
  const start = g.turn;
  withLegacyRules(g, 20, () => act(g, { type: 'menu', id: 'act' }));
  const page = withLegacyRules(g, 20, () => view(g).event);
  const i = page.options.findIndex(o => o.label === 'cut thorns');
  assert.notEqual(i, -1);
  const recorded = journalInput(g, { type: 'choose', index: i }, page);
  assert.ok(replayInput(g, recorded, 20));
  assert.deepEqual([g.turn, ground(g, 1, 3)], [start + 2, 'dirt']);
});

test('a damaging interruption leaves the selected growth and the blade intact', () => {
  const g = atThicket(), room = g.dungeon.levels[g.depth].rooms[g.room];
  const cell = 7 * g.y + g.x;
  room.tiles[cell] = 'embers';
  room.fire[cell] = -1;
  act(g, { type: 'ability', id: 'cut thorns' });
  const start = g.turn;
  choose(g, 'thorns · southwest');
  assert.deepEqual([g.x, g.y, g.hp, g.turn, ground(g, 1, 3)], [2, 2, 9, start + 1, 'thorns']);
  assert.equal(g.cuttingRng, undefined);
});
