import test from 'node:test';
import assert from 'node:assert/strict';
import { act, attachLog, newGame, view } from '../astra/game.js';
import { TEXT } from '../src/text.js';

const fresh = () => newGame({ seed: 23, opening: false });
function walk(g, x, y) {
  act(g, { type: 'travel', x, y });
  for (let i = 0; g.going && i < 20; i++) act(g, { type: 'continue' });
}
function choose(g, label) {
  const options = view(g).event?.options ?? [];
  const index = options.findIndex((o) => o.label === label);
  assert.ok(index >= 0, 'missing ' + label + ' among ' + options.map((o) => o.label));
  return act(g, { type: 'choose', index });
}
function look(g) {
  return view(g).event;
}

test('both waking paths end below the bed, with empty hands and the authored chamber', () => {
  for (const dream of [false, true]) {
    const g = newGame({ seed: 17 });
    for (const page of ['lines', 'title', 'stir', 'voice']) {
      assert.equal(look(g).page, page);
      act(g, { type: 'next' });
    }
    if (dream) {
      choose(g, 'sleep a little longer');
      choose(g, 'fight back');
      assert.ok(look(g).lines[0].text.includes('can’t escape'));
      act(g, { type: 'next' });
    } else choose(g, 'rise from your bed');
    choose(g, 'rise!');
    assert.deepEqual([g.depth, g.x, g.y, g.hp, g.love, g.items.length], [0, 1, 2, 10, 10, 0]);
    assert.equal(g.log.at(-1).text, 'you stumble out of bed');
  }
});

test('securing the chamber rope joins both levels, a saved game restores the same shared object', () => {
  const g = fresh();
  walk(g, 3, 1);
  choose(g, 'rope');
  choose(g, 'back');
  walk(g, 3, 4);
  choose(g, 'secure the rope and let it down');
  choose(g, 'climb down');
  assert.deepEqual([g.depth, g.room, g.x, g.y], [1, 4, 3, 4]);
  const { logLine, ...record } = g;
  const loaded = attachLog(structuredClone(record));
  const upper = loaded.dungeon.levels[0].rooms[0].features.find((f) => f.kind === 'hole');
  const lower = loaded.dungeon.levels[1].rooms[4].features.find((f) => f.kind === 'ceiling');
  assert.equal(upper.gear, lower.gear);
  assert.equal(upper.gear.uses, 7);
  act(loaded, { type: 'menu', id: 'act' });
  choose(loaded, 'climb up');
  assert.equal(loaded.depth, 0);
  assert.equal(upper.gear.uses, 6);
  assert.equal(g.depth, 1);
});

test('throwing from the item page transfers a single weapon to the map and the action can be cancelled', () => {
  const g = fresh();
  walk(g, 5, 2);
  choose(g, 'dagger');
  choose(g, 'back');
  walk(g, g.x, g.y);
  choose(g, 'dagger');
  choose(g, 'throw');
  assert.equal(view(g).aiming, true);
  act(g, { type: 'back' });
  assert.equal(g.items.length, 1);
  walk(g, g.x, g.y);
  choose(g, 'dagger');
  choose(g, 'throw');
  const target = { x: 1, y: 4 };
  act(g, { type: 'travel', ...target });
  assert.equal(g.items.length, 0);
  const thrown = g.dungeon.levels[0].rooms[0].features.find((f) => f.kind === 'item' && f.name === 'dagger');
  assert.ok(thrown);
  assert.deepEqual([thrown.x, thrown.y], [1, 4]);
});

test('revival consumes love once, leaves hunger and injury, and the next death at zero is final', () => {
  const g = fresh();
  g.hp = 1;
  g.love = 1;
  g.belly = 0.2;
  g.injuries.push({ name: 'broken leg', grade: 3, remaining: 1800 });
  g.turn = 29;
  g.bleeding = 1;
  act(g, { type: 'wait' });
  assert.deepEqual([g.hp, g.love, g.depth], [3, 0, 0]);
  assert.ok(g.belly < 0.2 && g.injuries[0].name === 'broken leg');
  assert.equal(g.bleeding, 0);
  g.hp = 1;
  g.turn = 59;
  g.bleeding = 1;
  act(g, { type: 'wait' });
  assert.equal(g.ended, 'lost');
  act(g, { type: 'back' });
  act(g, { type: 'wait' });
  assert.equal(g.page.id, 'ending');
  choose(g, 'restart');
  assert.equal(g.page.id, 'waking');
  assert.equal(g.love, 10);
});

test('bumping the bedroom bed uses the original rest interaction', () => {
  const g = fresh();
  walk(g, 1, 1);
  assert.equal(g.page, null);
  assert.equal(g.turn, 0);
  assert.equal(g.log.at(-1).text, TEXT.log.notTired);
  g.awake = 300;
  walk(g, 1, 1);
  assert.equal(g.page, null);
  assert.equal(g.awake, 0);
  assert.equal(g.turn, 100);
  assert.deepEqual(g.bed, { depth: 0, room: 0, x: 1, y: 2 });
});

test('waking avoids furniture pushed onto the last sleeping place', () => {
  const g = fresh();
  const room = g.dungeon.levels[0].rooms[0];
  const chest = room.features.find(f => f.kind === 'chest');
  Object.assign(chest, { x: g.bed.x, y: g.bed.y });
  Object.assign(g, { depth: 1, room: 4, x: 3, y: 4, hp: 1, turn: 29, bleeding: 1 });
  act(g, { type: 'wait' });
  assert.equal(g.depth, 0);
  assert.equal(g.hp, 3);
  assert.ok(!room.features.some(f => f.x === g.x && f.y === g.y));
  assert.equal(room.tiles[g.y * 7 + g.x], 'floor');
});
