import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newGame, view } from '../astra/game.js';
import { TEXT } from '../src/text.js';
import { CONFIG } from '../src/config.js';
import { roomOf } from '../astra/travel.js';
import { sensedRoom, worthSensing } from '../astra/perception.js';

const start = () => newGame({ seed: 382, opening: false });
const sense = g => act(g, { type: 'ability', id: 'sense' });
function tap(g, x, y) {
  act(g, { type: 'travel', x, y });
  for (let i = 0; g.going && i < 14; i++) act(g, { type: 'continue' });
}
function choose(g, label) {
  const options = view(g).event?.options ?? [];
  const index = options.findIndex(o => o.label === label);
  assert.notEqual(index, -1, 'Expected ' + label);
  act(g, { type: 'choose', index });
}

test('the bedroom has the four original sense paragraphs, room tint and press-anywhere return', () => {
  const g = start();
  sense(g);
  const { event } = view(g);
  assert.equal(event.id, 'sense');
  assert.equal(event.color, 'flesh');
  assert.equal(event.out, true);
  assert.deepEqual(event.lines.map(l => l.text), Object.values(TEXT.sense.room.top));
  assert.deepEqual(event.lines.map(l => l.passage), [0, 1, 2, 3]);
  choose(g, 'back');
  assert.equal(g.turn, 1);
  assert.equal(view(g).sense, null);
  sense(g);
  assert.equal(g.page, null);
  assert.equal(g.turn, 1);
});

test('the first landing gives four impressions, with signs of the actual neighbouring shaft', () => {
  const g = start();
  tap(g, 3, 4);
  choose(g, 'jump down');
  sense(g);
  const lines = view(g).event.lines.map(l => l.text);
  assert.equal(lines.length, 4);
  assert.ok(lines[0].startsWith(TEXT.sense.rock('room')));
  assert.match(lines[1], /stone falls a long way to the east/);
  assert.ok(lines[2].startsWith(TEXT.sense.room.first.smell));
  assert.ok(lines[3].startsWith(TEXT.sense.room.first.feel));
  choose(g, 'back');
  assert.equal(worthSensing(g), false);
  const room = roomOf(g);
  room.gas.smoke = 5;
  assert.equal(worthSensing(g), true);
  assert.match(sensedRoom(g).lines[2], /smoke/);
  room.gas.smoke = 0;
  assert.equal(worthSensing(g), false);
});

test('holding on the tiled floor names it, and looking at yourself reveals love for the native duration', () => {
  const g = start();
  act(g, { type: 'observe', x: 2, y: 2 });
  assert.equal(g.log.at(-1).text, TEXT.readout.ground.plainTile);
  act(g, { type: 'observe', x: g.x, y: g.y });
  assert.equal(view(g).stats.love, g.love);
  assert.equal(g.selfUntil - g.turn, CONFIG.selfTurns);
  for (let i = 0; i < CONFIG.selfTurns; i++) act(g, { type: 'wait' });
  assert.equal(view(g).stats.love, null);
});

test('tapping a bare overhead hole walks underneath, and the next self tap opens the inventory', () => {
  const g = start();
  tap(g, 3, 4);
  choose(g, 'jump down');
  tap(g, 2, 4);
  tap(g, 3, 4);
  assert.deepEqual([g.x, g.y, g.page], [3, 4, null]);
  tap(g, 3, 4);
  assert.equal(view(g).event.id, 'inventory');
});

test('holding on a dropped lit candle names its flame, while a dropped torch has gone out', () => {
  const g = start();
  const pick = (x, y, labels) => {
    tap(g, x, y);
    for (const label of labels) choose(g, label);
    choose(g, 'back');
  };
  const item = name => {
    tap(g, g.x, g.y);
    choose(g, name);
  };
  pick(3, 1, ['pants', 'belt + holster']);
  pick(5, 2, ['torch']);
  tap(g, 3, 4);
  choose(g, 'jump down');
  tap(g, 0, 3);
  pick(2, 1, ['candle', 'matches']);
  item('candle');
  choose(g, 'equip');
  choose(g, 'light it');
  item('candle');
  choose(g, 'drop');
  const candle = roomOf(g).features.find(f => f.item?.name === 'candle');
  act(g, { type: 'move', dir: 's' });
  act(g, { type: 'observe', x: candle.x, y: candle.y });
  assert.equal(g.log.at(-1).text, 'candle, lit, plain tile');
  assert.ok(candle.item.lit);
  item('torch');
  choose(g, 'equip');
  choose(g, 'light it');
  item('torch');
  choose(g, 'drop');
  const torch = roomOf(g).features.find(f => f.item?.name === 'torch');
  act(g, { type: 'move', dir: 's' });
  act(g, { type: 'observe', x: torch.x, y: torch.y });
  assert.equal(g.log.at(-1).text, 'torch, plain tile');
  assert.equal(torch.item.lit, false);
});
