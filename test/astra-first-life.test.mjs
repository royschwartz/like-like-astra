import test from 'node:test';
import assert from 'node:assert/strict';
import { act, attachLog, newGame, view } from '../astra/game.js';
import { paintAstra } from '../astra/map.js';
import { replayInput } from '../astra/save.js';
import { symbolMask } from '../esoteric/symbols.js';
import { TEXT } from '../src/text.js';

const roomOf = (g) => g.dungeon.levels[g.depth].rooms[g.room];
const landing = () => {
  const g = newGame({ seed: 382, opening: false });
  tap(g, 3, 4);
  choose(g, 'jump down');
  assert.deepEqual([g.depth, g.room], [1, 4]);
  return g;
};
function tap(g, x, y) {
  act(g, { type: 'travel', x, y });
  for (let i = 0; g.going && i < 20; i++) act(g, { type: 'continue' });
}
const page = (g) => view(g).event;
function choose(g, label) {
  const options = page(g)?.options ?? [];
  const index = options.findIndex((o) => o.label === label);
  assert.notEqual(index, -1, 'missing ' + label + ' among ' + options.map((o) => o.label));
  act(g, { type: 'choose', index });
}
function star(g, label) {
  act(g, { type: 'menu', id: 'act' });
  choose(g, label);
}
function wormGround(g) {
  tap(g, 3, 0);
  assert.equal(roomOf(g).kind, 'worm ground');
  tap(g, 3, 4);
  assert.equal(roomOf(g).tiles[g.y * 7 + g.x], 'purplish grass');
}
test('from bed to the sleeping toad, holding observes, listening gives each verse, and a step after waking is combat', () => {
  const g = landing();
  wormGround(g);
  const toad = roomOf(g).animals.find((a) => a.species === 1);
  act(g, { type: 'observe', x: toad.x, y: toad.y });
  assert.ok(g.log.some((l) => l.text.includes('toad, sleeping, purplish grass')));
  tap(g, toad.x, toad.y);
  assert.equal(page(g).id, 'toad');
  assert.deepEqual(
    page(g).options.map((o) => o.label),
    ['listen more', 'attack the toad', 'back'],
  );
  assert.ok(page(g).lines.some((l) => l.text === TEXT.toadEsoteric.opening[0]));
  const turn = g.turn;
  for (const verse of TEXT.toadEsoteric.verses) {
    choose(g, 'listen more');
    assert.deepEqual(
      page(g)
        .lines.filter((l) => l.look === 'close')
        .map((l) => l.text),
      verse,
    );
    assert.equal(page(g).lines[0].text, 'golden toad');
  }
  choose(g, 'listen more');
  assert.equal(toad.hostile, true);
  assert.equal(g.turn, turn);
  assert.ok(page(g).out);
  assert.ok(page(g).lines.some((l) => l.text === TEXT.toad.wakes[1]));
  choose(g, 'back');
  tap(g, toad.x, toad.y);
  assert.equal(page(g), null);
  assert.ok(g.turn > turn);
});

test('inspect, dig, leave worms on the grass when hands fill, and feed the toad with what was left', () => {
  const g = landing();
  const first = roomOf(g);
  const glow = first.tiles.findIndex(
    (t, i) => t === 'glowing grass' && !first.features.some((f) => f.x + f.y * 7 === i),
  );
  tap(g, glow % 7, Math.floor(glow / 7));
  star(g, 'inspect');
  assert.ok(g.log.some((l) => l.text === TEXT.inspect.glowing));
  act(g, { type: 'menu', id: 'act' });
  assert.ok(!page(g).options.some((o) => o.label === 'inspect'));
  choose(g, 'back');
  wormGround(g);
  const room = roomOf(g),
    stock = room.stocks.find((s) => s.name === 'worms');
  assert.equal(stock.count, 4);
  star(g, 'inspect');
  assert.ok(g.log.some((l) => l.text === TEXT.inspect.purple.struggles));
  assert.ok(g.log.some((l) => l.text === TEXT.inspect.purple.gained));
  for (let i = 0; i < 4; i++) star(g, 'dig for worms');
  assert.equal(stock.count, 0);
  const worm = g.items.find((it) => it.name === 'worms');
  assert.ok(worm);
  assert.equal(room.features.filter((f) => f.item?.name === 'worms').length, 3);
  assert.ok(g.log.some((l) => l.text === TEXT.log.handsFull));
  star(g, 'inspect');
  assert.ok(g.log.some((l) => l.text === TEXT.inspect.purple.still));
  act(g, { type: 'menu', id: 'act' });
  assert.ok(!page(g).options.some((o) => o.label === 'dig for worms' || o.label === 'inspect'));
  choose(g, 'back');
  // Drop the fourth helping, enough for a gorge, and let the toad reach it.
  tap(g, 4, 4);
  tap(g, g.x, g.y);
  choose(g, 'worms');
  choose(g, 'drop');
  while (g.page) act(g, { type: 'back' });
  tap(g, 4, 3);
  const toad = room.animals.find((a) => a.species === 1);
  for (let i = 0; i < 130 && toad.vigour === 0; i++) act(g, { type: 'wait' });
  assert.equal(
    toad.vigour,
    1,
    JSON.stringify({
      state: toad.state,
      xy: [toad.x, toad.y],
      ate: toad.ate,
      next: toad.nextMeal,
      worms: room.features.filter((f) => f.item?.name === 'worms').map((f) => [f.x, f.y]),
      kept: toad.kept,
      player: [g.room, g.x, g.y, g.turn, g.hp],
      log: g.log.slice(-3).map((l) => l.text),
    }),
  );
  assert.equal(toad.hostile, false);
  assert.equal(room.features.filter((f) => f.item?.name === 'worms').length, 0);
  assert.ok(stock.count > 0, 'the ground grows back its own worms');
  act(g, { type: 'observe', x: toad.x, y: toad.y });
  assert.ok(g.log.some((l) => l.text.includes('grown toad, awake')));
  tap(g, toad.x, toad.y);
  assert.equal(page(g).id, 'astra-entity');
  choose(g, 'back');
  const current = roomOf(g);
  const spot = current.tiles.findIndex(
    (tile, i) =>
      tile === 'purplish grass' &&
      !current.features.some((f) => f.x + f.y * 7 === i) &&
      i !== toad.x + 7 * toad.y &&
      i !== g.x + 7 * g.y,
  );
  tap(g, spot % 7, Math.floor(spot / 7));
  assert.equal(g.x + 7 * g.y, spot, 'walk around the calm animal');
  assert.equal(toad.hostile, false);
});

test('the spear wins the key, the body supplies food, and the key is still available after eating', () => {
  const g = newGame({ seed: 382, opening: false });
  tap(g, 3, 1);
  choose(g, 'pants');
  if (g.page) act(g, { type: 'back' });
  tap(g, 5, 2);
  choose(g, 'wooden spear');
  if (g.page) act(g, { type: 'back' });
  tap(g, 3, 4);
  choose(g, 'jump down');
  wormGround(g);
  const room = roomOf(g),
    toad = room.animals.find((e) => e.species === 1);
  tap(g, toad.x, toad.y);
  choose(g, 'attack the toad');
  for (let i = 0; i < 8 && toad.hp > 0; i++) tap(g, toad.x, toad.y);
  assert.equal(toad.hp, 0);
  assert.ok(g.log.some((l) => /you strike the toad for/.test(l.text)));
  assert.ok(g.log.some((l) => /the toad (strikes|misses) you/.test(l.text)));
  const body = room.features.find((f) => f.kind === 'carcass' && f.species === 1);
  const cells = view(g).cells;
  const cell = cells[body.y * 7 + body.x];
  const sign = paintAstra(cell, body.x, body.y, { cells, size: 7 });
  assert.equal(body.goldenKey, true);
  assert.equal(sign.label, 'corpse');
  assert.equal(sign.mask, symbolMask('corpse'));
  assert.equal(sign.fg, 'var(--blood-ink)');
  act(g, { type: 'observe', x: body.x, y: body.y });
  assert.equal(g.log.at(-1).text, 'corpse, purplish grass');
  tap(g, body.x, body.y);
  assert.ok(page(g).options.some((o) => o.label === 'eat'));
  const food = body.meat,
    belly = g.belly,
    turn = g.turn;
  choose(g, 'eat');
  assert.ok(body.meat < food && g.belly > belly);
  assert.equal(g.turn, turn + 10);
  tap(g, body.x, body.y);
  choose(g, 'take golden key');
  assert.ok(g.items.some((it) => it.name === 'golden key'));
  tap(g, 6, 3);
  assert.equal(room.passages.e.closed, false);
});

test('the golden key takes one still turn; a saved V8 or V9 approach keeps its original unlock and crossing', () => {
  const g = newGame({ seed: 382, opening: false });
  tap(g, 3, 1);
  choose(g, 'pants');
  choose(g, 'back');
  tap(g, 5, 2);
  choose(g, 'wooden spear');
  choose(g, 'back');
  tap(g, 3, 4);
  choose(g, 'jump down');
  tap(g, 3, 0);
  const toad = roomOf(g).animals.find(e => e.species === 1);
  tap(g, toad.x, toad.y);
  choose(g, 'attack the toad');
  for (let i = 0; i < 8 && toad.hp > 0; i++) tap(g, toad.x, toad.y);
  tap(g, toad.x, toad.y);
  choose(g, 'take golden key');
  tap(g, 6, 3);
  act(g, { type: 'travel', x: 6, y: 3 });
  assert.deepEqual([g.room, g.x, g.y, g.turn, g.energy, g.going], [1, 5, 3, 19, 2, { x: 6, y: 3 }]);
  assert.equal(roomOf(g).passages.e.closed, true);

  const { logLine, ...checkpoint } = g;
  for (const [format, opened, crossed, energy] of [[undefined, 22, 24, 0], [1, 22, 24, 0], [2, 20, 21, 2]]) {
    const loaded = attachLog(structuredClone(checkpoint));
    assert.ok(replayInput(loaded, { type: 'continue' }, format));
    assert.deepEqual([loaded.room, loaded.turn, loaded.energy], [1, opened, energy]);
    assert.equal(roomOf(loaded).passages.e.closed, false);
    assert.ok(replayInput(loaded, { type: 'move', dir: 'e' }, format));
    assert.deepEqual([loaded.room, loaded.x, loaded.y, loaded.turn], [2, 1, 3, crossed]);
    assert.equal(roomOf(loaded).passages.w.closed, false);
    assert.deepEqual(loaded.items.map(i => [i.name, i.slot]), [
      ['pants', 'worn'], ['wooden spear', 'hand'], ['golden key', 'pocket'],
    ]);
  }

  act(g, { type: 'wait' });
  act(g, { type: 'wait' });
  assert.deepEqual([g.turn, g.energy], [21, 2]);
  act(g, { type: 'move', dir: 'e' });
  assert.deepEqual([g.room, g.turn, g.energy], [1, 22, 3]);
  assert.equal(g.log.at(-1).text, TEXT.log.golddoorOpens);
});

test('from the chamber through the hole, a gathered herb changes a rabbit, its meat and the eater', () => {
  const g = newGame({ seed: 27, opening: false });
  const step = (dir, count = 1) => {
    for (let i = 0; i < count; i++) act(g, { type: 'move', dir });
  };
  step('e');
  tap(g, 3, 1);
  for (const name of ['pants', 'belt + holster', 'rope']) choose(g, name);
  choose(g, 'back');
  for (let i = 0; i < 3; i++) act(g, { type: 'wait' });
  step('s');
  tap(g, 3, 4);
  choose(g, 'climb down');
  tap(g, 4, 3);
  step('e', 2);
  tap(g, 2, 4);
  tap(g, 3, 5);
  step('s', 2);
  tap(g, 4, 3);
  choose(g, 'climb down');
  assert.deepEqual([g.depth, g.room], [2, 8]);
  const room = roomOf(g),
    rabbit = room.animals.find((a) => a.x === 3 && a.y === 4);
  star(g, 'take fortune herb');
  tap(g, rabbit.x, rabbit.y);
  choose(g, 'feed fortune herb');
  assert.ok(g.log.some((l) => l.text === 'rabbit eats fortune herb'));
  while (g.page) act(g, { type: 'back' });
  act(g, { type: 'observe', x: rabbit.x, y: rabbit.y });
  assert.ok(g.log.at(-1).text.startsWith('polluted rabbit, '));
  assert.equal(rabbit.color, 'deep yellow');
  tap(g, rabbit.x, rabbit.y);
  choose(g, 'strike');
  assert.equal(rabbit.state, 'knocked out');
  tap(g, rabbit.x, rabbit.y);
  choose(g, 'strike');
  const body = room.features.find((f) => f.kind === 'carcass' && f.name === 'rabbit');
  assert.equal(body.taint, 3);
  assert.equal(view(g).cells[body.y * 7 + body.x].label, 'rabbit corpse');
  act(g, { type: 'observe', x: body.x, y: body.y });
  assert.match(g.log.at(-1).text, /^rabbit corpse, /);
  tap(g, rabbit.x, rabbit.y);
  assert.ok(page(g).options.some((o) => o.label === 'take fortune herb'));
  choose(g, 'eat');
  assert.deepEqual(g.residue, [1.5, 1.5, 0]);
  assert.equal(g.log.at(-1).text, '[you eat the meat]');
});
