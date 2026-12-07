import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { book, readingRefusal } from '../astra/resources-magic.js';
import { describeItem, inventoryActions, resourceActions } from '../astra/resources.js';
import { affect } from '../astra/resources-body.js';
import { blastAction } from '../astra/travel.js';
import { withLegacyRules } from '../astra/save-legacy.js';

function atFalls() {
  const g = newGame({ seed: 27, opening: false });
  Object.assign(g, { depth: 2, room: 2, x: 3, y: 2 });
  return g;
}
function enclosed(holderName, it, extra) {
  return newItem(holderName, { contents: [{ item: it }], ...extra });
}
const wait = g => act(g, { type: 'wait' });

test('deep water reaches exposed gear, including an open pouch inside a fabric pack', () => {
  const g = atFalls();
  const pamphlet = book('vital magic', 0);
  const matches = newItem('matches', { uses: 3 });
  const torch = newItem('torch', { slot: 'strap', lit: true, fuel: 80 });
  const loaf = newItem('bread', { slot: 'pack', age: 3 });
  const vest = newItem('life vest', { slot: 'worn' });
  const backpack = newItem('backpack', { slot: 'worn' });
  g.items = [vest, backpack, enclosed('pouch', pamphlet, { slot: 'pack' }),
    enclosed('jar', matches, { vented: true, slot: 'pocket' }), loaf, torch];
  g.magic.learned[pamphlet.acts[0]] = 'clear';
  g.magic.known.push(pamphlet.acts[0]);

  wait(g);
  assert.equal(pamphlet.wear, 3);
  assert.equal(matches.wear, 3);
  assert.equal(matches.uses, 3);
  assert.ok(describeItem(g, matches).includes('ruined'));
  assert.equal(torch.lit, false);
  assert.equal(torch.fuel, 80);
  assert.equal(torch.dampUntil, g.turn + 60);
  assert.ok(loaf.age >= loaf.keeps && loaf.age < loaf.keeps * 2);
  assert.equal(g.magic.learned[pamphlet.acts[0]], 'clear');
  assert.deepEqual(g.magic.known, [pamphlet.acts[0]]);

  const firstAge = loaf.age;
  for (let i = 0; i < 10; i++) wait(g);
  assert.equal(loaf.age, firstAge + 10);
  assert.equal(torch.dampUntil, g.turn + 60);
  assert.equal(g.log.filter(l => l.text.includes('bread is stale')).length, 1);
});

test('watertight items protect their own contents at any depth of nesting, and the cooler still slows aging', () => {
  const g = atFalls();
  const pack = newItem('backpack', { slot: 'worn' });
  const protectedBooks = ['box', 'plastic bag', 'bottle', 'jar'].map(name => {
    const paper = book('vital magic', 0);
    g.items.push(enclosed(name, paper, { slot: 'pack' }));
    return paper;
  });
  const wetBook = book('vital magic', 0);
  const sandwich = newItem('sandwich', { age: 100 });
  const cooler = enclosed('cooler', sandwich, { slot: 'hand' });
  const storedPaper = book('vital magic', 0);
  cooler.contents.push({ item: enclosed('pouch', storedPaper) });
  g.items.push(pack, cooler, enclosed('pouch', wetBook, { slot: 'pocket' }));
  wait(g);
  wait(g);
  assert.ok(protectedBooks.every(paper => paper.wear === 0));
  assert.equal(storedPaper.wear, 0);
  assert.equal(wetBook.wear, 3);
  assert.equal(sandwich.age, 101);

  // A helping removed from its cooler meets the water on the next turn.
  cooler.contents.shift();
  g.items.push(sandwich);
  wait(g);
  assert.equal(sandwich.age, 101 + sandwich.keeps + 1);
  wait(g);
  assert.equal(sandwich.age, 101 + sandwich.keeps + 2);
});

test('a wade and walking on a bridge or solid water keep gear dry, and a second swim spoils food one more stage', () => {
  const g = atFalls(), r = g.dungeon.levels[2].rooms[2];
  const food = newItem('sandwich'), matches = newItem('matches');
  g.items = [food, matches];
  g.x = 4;
  wait(g); // Shallow water at 4,2.
  g.x = 3;
  const bridge = { kind: 'bridge', x: 3, y: 2 };
  r.features.push(bridge);
  wait(g);
  r.features.splice(r.features.indexOf(bridge), 1);
  affect(g, 'solid water', 3);
  wait(g);
  assert.ok(food.age < food.keeps);
  assert.ok(!(matches.wear >= 3));
  delete g.effects['solid water'];
  wait(g);
  assert.ok(food.age >= food.keeps && food.age < food.keeps * 2);
  for (let i = 0; i < 3; i++) wait(g);
  // The same food and the same split-open matchbook survive both entries.
  act(g, { type: 'move', dir: 'e' });
  assert.equal(g.x, 4);
  act(g, { type: 'move', dir: 'w' });
  assert.equal(g.x, 3);
  assert.ok(food.age >= 2 * food.keeps);
  assert.deepEqual(g.items, [food, matches]);
});

test('two loaves retain their age difference through repeated swims, while a cooled loaf ages normally', () => {
  const g = atFalls();
  const makeLoaf = (age, slot) => newItem('bread', { age, slot });
  const young = makeLoaf(2, 'pocket');
  const older = makeLoaf(84, 'pocket');
  const cooled = makeLoaf(84);
  g.items = [newItem('pants', { slot: 'worn' }), young, older, enclosed('cooler', cooled, { slot: 'hand' })];
  wait(g);
  assert.deepEqual([young.age, older.age, cooled.age], [young.keeps + 3, older.keeps + 85, 84]);
  act(g, { type: 'move', dir: 'e' });
  act(g, { type: 'move', dir: 'w' });
  assert.equal(young.age, 2 + 2 * young.keeps + g.turn);
  assert.equal(older.age, 84 + 2 * older.keeps + g.turn);
  const beforeThird = young.age;
  const turn = g.turn;
  act(g, { type: 'move', dir: 'e' });
  act(g, { type: 'move', dir: 'w' });
  assert.equal(young.age, beforeThird + (g.turn - turn));
  assert.equal(older.age - young.age, 82);
  assert.equal(cooled.age, 84 + Math.floor(g.turn / 2));
});

test('crossing the authored flooded passage soaks a vest wearer even when the far shore is dry', () => {
  function nearPassage() {
    const g = atFalls();
    Object.assign(g, { room: 5, x: 1, y: 3 });
    g.items = [newItem('life vest', { slot: 'worn' }), newItem('matches', { uses: 2 })];
    return g;
  }
  const g = nearPassage(), other = g.dungeon.levels[2].rooms[4];
  assert.equal(g.dungeon.levels[2].rooms[5].passages.w.kind, 'flooded');
  other.tiles[3 * 7 + 5] = 'rock';
  act(g, { type: 'move', dir: 'w' });
  assert.equal(g.room, 4);
  assert.equal(g.items[1].wear, 3);
  assert.equal(g.items[1].uses, 2);

  const blocked = nearPassage();
  blocked.dungeon.levels[2].rooms[5].passages.w.closed = true;
  act(blocked, { type: 'move', dir: 'w' });
  assert.equal(blocked.room, 5);
  assert.ok(!(blocked.items[1].wear >= 3));

  const old = nearPassage();
  withLegacyRules(old, 10, () => act(old, { type: 'move', dir: 'w' }));
  assert.equal(old.room, 4);
  assert.ok(!(old.items[1].wear >= 3));
});

test('ruined matches cannot light a dry torch, and a remaining dry match can', () => {
  const g = atFalls();
  const torch = newItem('torch', { slot: 'hand' });
  const matches = newItem('matches', { slot: 'pocket', uses: 3 });
  const tape = newItem('tape');
  g.items = [torch, matches, tape];
  wait(g);
  g.depth = 0;
  g.room = 0;
  Object.assign(g, { x: 3, y: 3 });
  g.dungeon.levels[0].rooms[0].lights.forEach(l => l.radius = 0);
  for (let n = 0; n < 60; n++) wait(g);
  assert.ok(!resourceActions(g).some(o => o.label === 'light torch'));
  assert.ok(!inventoryActions(g, tape).some(o => o.label === 'mend matches'));
  const dry = newItem('matches', { slot: 'pocket', uses: 2 });
  g.items.push(dry);
  resourceActions(g).find(o => o.label === 'light torch').run();
  assert.equal(torch.lit, true);
  assert.equal(dry.uses, 1);
  assert.equal(matches.uses, 3);
});

test('a dry lamp from a closed holder cannot burn under water, and only usable matches offer ignition on shore', () => {
  const g = atFalls();
  const candle = newItem('candle', { slot: 'hand' });
  const matches = newItem('matches', { uses: 2, slot: 'pocket' });
  g.items = [candle, matches];
  assert.ok(!inventoryActions(g, candle).some(o => o.label === 'light it'));
  assert.ok(withLegacyRules(g, 10, () => inventoryActions(g, candle).some(o => o.label === 'light it')));
  wait(g);
  Object.assign(g, { x: 4, y: 3 });
  g.items.push(newItem('dynamite'));
  assert.equal(blastAction(g).length, 0);
  assert.equal(withLegacyRules(g, 10, () => blastAction(g).length), 1);
  g.items.push(newItem('matches', { uses: 1, slot: 'pocket' }));
  assert.equal(blastAction(g).length, 1);
  assert.equal(matches.uses, 2);
});

test('a book ruined during the last turn of reading cannot teach its unfinished act', () => {
  const g = atFalls(), paper = book('vital magic', 0);
  g.items = [paper];
  paper.slot = 'hand';
  const name = paper.acts[0];
  const readKey = name + ' read';
  g.dungeon.levels[2].rooms[2].lights.push({ x: g.x, y: g.y, radius: 2, kind: 'lantern' });
  assert.equal(readingRefusal(g, paper), null);
  paper.progress = { [readKey]: 99 };
  g.activity = { kind: 'read', it: paper, name, rate: 1, normalTime: 100, readKey };
  act(g, { type: 'read' });
  assert.equal(g.turn, 1);
  assert.equal(paper.wear, 3);
  assert.equal(g.activity, null);
  assert.equal(g.magic.learned[name], undefined);
  assert.ok(g.log.some(l => l.text === 'you stop reading'));
});
