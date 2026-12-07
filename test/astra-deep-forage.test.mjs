import assert from 'node:assert/strict';
import test from 'node:test';
import { DEEP_FORAGE_SITES } from '../astra/forage-deep.js';
import { newGame } from '../astra/game.js';
import { obstacles } from '../astra/map.js';
import { inventoryActions, resourceActions } from '../astra/resources.js';
import { materials, squeezeable } from '../astra/resources-matter.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { sides } from '../astra/world-environment.js';
import { blocksCorner, stepsFrom } from '../src/path.js';

const ground = {
  "fool's seed": ['dirt'], ditimo: ['grass'], 'solar drop': ['mud'],
  mosquitoes: ['shallow water', 'black water'], leeches: ['shallow water'], fish: ['shallow water'],
  'moon milk': ['rock'], 'dance spiders': ['salt'], 'hanged spiders': ['rock', 'bones'],
  'perpetual stone': ['ash'], beetles: ['bones'], lunaria: ['rock'], lupana: ['rock'],
  'cold worms': ['ash'], lovers: ['shards'],
};

test('late forage fits its habitat and is reachable without covering an original landmark', () => {
  const rules = {};
  const original = withLegacyRules(rules, 16, () => newGame({ seed: 27 }, rules));
  const sites = new Set();
  const meals = Array(8).fill(0);
  for (const [depth, roomId, x, y, name, count] of DEEP_FORAGE_SITES) {
    const level = original.dungeon.levels[depth];
    const room = level.rooms[roomId];
    const address = [depth, roomId, x, y].join(',');
    const cell = y * 7 + x;
    const atSite = item => item.x === x && item.y === y;
    assert.ok(!sites.has(address), 'overlapping forage at ' + address);
    sites.add(address);
    assert.ok(ground[name].includes(room.tiles[cell]), 'wrong ground at ' + address);
    assert.equal(room.lordSlot, undefined, 'temple at ' + address);
    assert.equal(room.features.some(atSite), false, 'fixture at ' + address);
    assert.equal(room.stocks.some(atSite), false, 'stock at ' + address);
    assert.equal(level.animals.some(a => a.room === roomId && atSite(a)), false, 'animal at ' + address);

    const entries = Object.keys(room.exits).map(dir => {
      const side = sides[dir];
      return (side.y - side.dy) * 7 + side.x - side.dx;
    });
    assert.ok(!entries.includes(cell), 'passage arrival at ' + address);
    const board = obstacles(room);
    const pass = i => !blocksCorner(board[i]) && board[i] !== 'hole' && board[i] !== 'passage';
    const distance = stepsFrom(board, entries.filter(pass), pass);
    assert.ok(distance[cell] > 0, 'unreachable site at ' + address);
    assert.ok(Number.isInteger(count) && count > 0);
    meals[depth - 5] += materials[name].meals * count;
  }
  assert.equal(sites.size, 20);
  assert.deepEqual(meals, [0, 0.5, 0, 0.25, 0, 0, 0, 0]);
});

test('deep-domain growth can still be gathered and squeezed when there is no food left', () => {
  const g = newGame({ seed: 27, opening: false });
  for (const depth of [11, 12]) {
    const stocks = Object.values(g.dungeon.levels[depth].rooms).flatMap(r => r?.stocks ?? []);
    assert.ok(stocks.length > 0);
    assert.ok(stocks.every(s => s.edible === false && s.meals === 0));
  }
  Object.assign(g, { depth: 11, room: 7, x: 4, y: 3, belly: 0 });
  const site = g.dungeon.levels[11].rooms[7].stocks.find(s => s.name === 'dead flower');
  const pick = resourceActions(g).find(a => a.label === 'take dead flower');
  assert.ok(pick);
  pick.run();
  const flower = g.items.find(i => i.name === 'dead flower');
  assert.equal(site.count, 1);
  assert.equal(flower.meals, 0);
  assert.equal(flower.edible, false);
  assert.ok(squeezeable(flower));
  assert.ok(!inventoryActions(g, flower).some(a => a.label === 'eat dead flower'));
  const temple = g.dungeon.levels[12].rooms[8];
  assert.equal(temple.stocks.find(s => s.x === 2 && s.y === 2).name, 'lovers');
});
