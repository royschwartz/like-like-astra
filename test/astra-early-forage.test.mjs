import assert from 'node:assert/strict';
import test from 'node:test';
import { DEEP_FORAGE_SITES } from '../astra/forage-deep.js';
import { EARLY_FORAGE_SITES } from '../astra/forage-sites.js';
import { act, newGame, view } from '../astra/game.js';
import { free } from '../astra/life-space.js';
import { danceStep } from '../astra/resources-conditions.js';
import { journalInput, replayInput } from '../astra/save.js';
import { materials } from '../astra/resources-matter.js';
import { withLegacyRules } from '../astra/save-legacy.js';

// Existing V47 ground, exact placement and number of helpings. Coordinates are (room, x, y).
const expected = [
  [
    [0, 2, 3, 'naked snails', 2, 'dirt', 'roots'],
    [4, 5, 5, 'glowing grass', 2, 'glowing grass'],
    [5, 1, 1, 'hanged spiders', 1, 'tile'],
    [8, 2, 4, 'naked snails', 2, 'dirt', 'roots'],
    [8, 5, 5, 'hanged spiders', 1, 'dirt'],
  ],
  [
    [1, 5, 5, 'naked snails', 1, 'tile'],
    [3, 5, 1, 'hanged spiders', 1, 'dirt'],
    [4, 1, 3, 'fish', 1, 'shallow water'],
    [5, 5, 5, 'naked snails', 2, 'tile'],
    [7, 2, 1, 'luminous cap', 1, 'roots'],
    [7, 4, 2, 'tree worms', 2, 'roots'],
    [7, 5, 5, 'breath moss', 1, 'roots'],
    [8, 4, 1, 'fortune herb', 1, 'grass'],
  ],
  [
    [1, 5, 4, 'beetles', 1, 'bones'],
    [2, 1, 5, 'worms', 2, 'ash'],
    [4, 5, 5, 'hanged spiders', 1, 'dirt'],
    [5, 5, 1, 'hanged spiders', 1, 'dirt'],
    [7, 1, 1, 'tree worms', 2, 'roots'],
    [7, 3, 2, 'luminous cap', 1, 'roots'],
    [7, 5, 5, 'breath moss', 1, 'roots'],
  ],
  [
    [0, 5, 2, 'fortune herb', 1, 'grass'],
    [1, 5, 2, "fool's seed", 1, 'dirt'],
    [4, 1, 5, 'worms', 1, 'ash'],
    [5, 5, 1, 'hanged spiders', 1, 'tile'],
    [8, 1, 1, 'worms', 2, 'ash'],
    [8, 4, 1, 'lunaria', 1, 'dirt'],
  ],
];

test('early forage occupies its authored habitat and leaves every original fixture and stock clear', () => {
  const rules = {};
  const original = withLegacyRules(rules, 16, () => newGame({ seed: 27 }, rules));
  const seen = new Set();
  const sites = EARLY_FORAGE_SITES.map(([depth, roomId, x, y, name, count, ...replacement]) => {
    const level = original.dungeon.levels[depth];
    const room = level.rooms[roomId];
    const address = [depth, roomId, x, y].join(',');
    const atSite = o => o.x === x && o.y === y;
    assert.ok(!seen.has(address), 'two authored sites at ' + address);
    seen.add(address);
    assert.equal(materials[name]?.name, name);
    assert.equal(room.features.some(atSite), false, 'original fixture at ' + address);
    assert.equal(room.stocks.some(atSite), false, 'original stock at ' + address);
    assert.equal(level.animals.some(a => a.room === roomId && atSite(a)), false, 'animal starts at ' + address);
    const tile = room.tiles[7 * y + x];
    if (replacement.length) {
      const shore = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
      assert.ok(shore.some(([px, py]) => room.tiles[7 * py + px] === 'shallow water'), 'dry snail bank at ' + address);
    }
    return [depth, roomId, x, y, name, count, tile, ...replacement];
  });
  assert.deepEqual(sites, expected.flatMap((rows, i) => rows.map(row => [i + 1, ...row])));
});

test('new runs get each fixed patch with the right stock and a sign only for visible growth', () => {
  for (const seed of [27, 137, 1675983]) {
    const g = newGame({ seed });
    for (const [d, r, x, y, name, count, ground] of [...EARLY_FORAGE_SITES, ...DEEP_FORAGE_SITES]) {
      const room = g.dungeon.levels[d].rooms[r];
      const sites = room.stocks.filter(s => s.x === x && s.y === y);
      assert.equal(sites.length, 1);
      const [stock] = sites;
      assert.deepEqual([stock.name, stock.count, stock.capacity], [name, count, count]);
      if (ground) assert.equal(room.tiles[7 * y + x], ground);
      const sign = room.features.find(f => f.x === x && f.y === y);
      if (stock.kind === 'small') {
        assert.equal(stock.found, false);
        assert.equal(sign, undefined);
      } else {
        assert.equal(stock.found, true);
        assert.strictEqual(sign.stock, stock);
      }
    }
  }
});

test('a restart accepted on the old deal keeps its terrain, and the next fresh start gets the snail bank', () => {
  const g = newGame({ seed: 27, opening: false });
  const bank = () => g.dungeon.levels[1].rooms[0];
  const restartButton = () => {
    act(g, { type: 'menu', id: 'options' });
    const event = view(g).event;
    const index = event.options.findIndex(o => o.label === 'restart');
    assert.ok(index >= 0);
    return journalInput(g, { type: 'choose', index }, event);
  };
  assert.ok(replayInput(g, restartButton(), 17));
  assert.equal(bank().tiles[23], 'dirt');
  assert.ok(!bank().stocks.some(s => s.name === 'naked snails'));
  while (g.page?.id === 'waking') {
    const event = view(g).event;
    const index = event.options.findIndex(o => ['rise from your bed', 'rise!'].includes(o.label));
    act(g, index >= 0 ? { type: 'choose', index } : { type: 'next' });
  }
  act(g, restartButton());
  assert.equal(bank().tiles[23], 'roots');
  assert.equal(bank().stocks.find(s => s.name === 'naked snails').count, 2);
});

test('grazers and dancing feet can enter a visible forage patch, while a fixture still blocks it', () => {
  const g = newGame({ seed: 27, opening: false });
  Object.assign(g, { depth: 1, room: 4, x: 4, y: 5 });
  const room = g.dungeon.levels[1].rooms[4];
  const plant = room.features.find(f => f.x === 5 && f.y === 5 && f.stock);
  assert.equal(plant.stock.name, 'glowing grass');
  g.illnesses.dance = { age: 0, stage: 0, washed: 0 };
  for (const [x, y] of [[3, 4], [4, 4], [5, 4], [3, 5]]) room.tiles[y * 7 + x] = 'wall';
  const grazer = { width: 1, height: 1 };
  const canGraze = () => free(g, grazer, 1, room, 5, 5);
  const step = () => danceStep(g, 'wait');
  assert.ok(canGraze());
  assert.deepEqual(step(), { x: 5, y: 5 });
  withLegacyRules(g, 17, () => {
    assert.equal(canGraze(), false);
    assert.equal(step(), null);
  });
  room.features.push({ kind: 'closet', x: 5, y: 5 });
  assert.equal(canGraze(), false);
  assert.equal(step(), null);
});
