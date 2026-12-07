import assert from 'node:assert/strict';
import test from 'node:test';
import * as main from '../src/game.js';
import * as astra from '../astra/game.js';
import { normalizeItem } from '../astra/resources-catalog.js';
import { TEXT } from '../src/text.js';

// Drive both public simulations with the same independently generated actions. Only
// fixtures and starting equipment are shared. The original game's resulting slots,
// container order and actual rendered item choices are the oracle.
function run(api, game, op, index) {
  const room = api === astra ? game.dungeon.levels[0].rooms[0] : main.currentRoom(game);
  const feature = (kind) => (api === astra ? room.features.find((f) => f.kind === kind) : room[kind]);
  const event = () => api.view(game).event;
  const close = () => {
    for (let i = 0; event() && i < 5; i++) api.act(game, { type: 'back' });
  };
  function choose(n) {
    return api.act(game, { type: 'choose', index: n });
  }
  function openBox(kind) {
    const box = feature(kind);
    for (const [dx, dy, dir] of [
      [-1, 0, 'e'],
      [1, 0, 'w'],
      [0, 1, 'n'],
      [0, -1, 's'],
    ]) {
      const x = box.x + dx,
        y = box.y + dy;
      const tile = api === astra ? room.tiles[y * 7 + x] : room.t[y * 7 + x];
      if (tile !== 'floor' || (api === astra && room.features.some((f) => f.x === x && f.y === y))) continue;
      Object.assign(game, { x, y });
      api.act(game, { type: 'move', dir });
      return;
    }
    assert.fail('no approach');
  }
  close();
  if (op === 'equip' || op === 'dress') {
    api.act(game, { type: 'menu', id: 'inv' });
    if (!game.items.length) return;
    choose(index % game.items.length);
    const opts = event().options;
    const labels = opts
      .filter((o) => ['put on', 'take off', 'equip', 'unequip', 'throw', 'drop'].includes(o.label))
      .map((o) => o.label);
    const i = opts.findIndex((o) =>
      op === 'equip' ? ['equip', 'unequip'].includes(o.label) : ['put on', 'take off'].includes(o.label),
    );
    if (i >= 0) choose(i);
    return labels;
  }
  const returning = op.startsWith('return');
  const kind = op.endsWith('chest') ? 'chest' : 'closet';
  openBox(kind);
  if (returning) {
    const put = event().options.findIndex((o) => o.label === TEXT.menu.putBack);
    if (put < 0) return;
    choose(put);
  }
  const choices = event()
    .options.map((o, i) => (o.kind === 'item' ? i : -1))
    .filter((i) => i >= 0);
  if (choices.length) choose(choices[index % choices.length]);
}
const garment = (key, pockets = 0, ruin = 0) => ({ key, pockets, ruin });
function initial(api, seed) {
  const g = api.newGame({ edition: 'esoteric', opening: true, seed });
  for (let i = 0; i < 4; i++) api.act(g, { type: 'next' });
  for (let i = 0; i < 2; i++) api.act(g, { type: 'choose', index: 0 });
  return g;
}
function boxes(api, g) {
  const r = api === astra ? g.dungeon.levels[0].rooms[0] : main.currentRoom(g);
  return Object.fromEntries(
    ['chest', 'closet'].map((k) => [k, api === astra ? r.features.find((f) => f.kind === k) : r[k]]),
  );
}
const label = (it, api) =>
  api === astra
    ? it.name
    : ({ spear: 'wooden spear', belt: 'belt + holster', stainedShirt: 'stained shirt' }[it.key] ?? it.key);
const copy = (it) => structuredClone(it);
test('generated chest, closet and inventory sequences agree with the shipped main simulation', () => {
  let steps = 0;
  for (let seed = 10; seed < 22; seed++) {
    const pair = [main, astra].map((api) => [api, initial(api, seed)]);
    const chest = [
      { key: 'dagger', ruin: 1 },
      { key: 'torch' },
      { key: 'spear' },
      { key: 'sword' },
      { key: 'rope' },
    ];
    const closet = [
      garment('shirt', 1),
      garment('stainedShirt'),
      garment('pants', 3),
      garment('sneakers'),
      garment('belt'),
      garment('shirt', 0, 3),
    ];
    for (const [api, g] of pair) {
      const b = boxes(api, g);
      for (const [name, contents] of [
        ['chest', chest],
        ['closet', closet],
      ])
        b[name].items = contents.map((it) => (api === astra ? normalizeItem(copy(it)) : copy(it)));
    }
    let random = seed;
    const next = () => {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
      return random >>> 8;
    };
    for (let n = 0; n < 100; n++) {
      let op = ['take chest', 'take closet', 'return chest', 'return closet', 'equip', 'dress'][next() % 6];
      const i = next();
      // The fork limits new deposits to eight (part 07, rule 16).
      // Compare the shared controls by taking something when that box is full.
      if (op.startsWith('return ')) {
        const kind = op.slice(7);
        if (boxes(...pair[0])[kind].items.length >= 8) op = 'take ' + kind;
      }
      const notes = [];
      for (const [api, g] of pair) {
        const labels = run(api, g, op, i);
        const { chest, closet } = boxes(api, g);
        const record = (it) => [label(it, api), it.wear ?? it.ruin ?? 0, it.pockets ?? 0];
        notes.push({
          labels,
          carried: g.items.map((it) => [...record(it), it.slot ?? it.at]),
          chest: chest.items.map(record),
          closet: closet.items.map(record),
        });
      }
      assert.deepEqual(notes[1], notes[0], `seed ${seed}, step ${n}: ${op} / ${i}`);
      steps++;
    }
  }
  assert.equal(steps, 1200);
});
test('thrown or dropped objects return through actual movement and the original linked pickup log', () => {
  let steps = 0;
  for (const seed of [1, 17, 83, 173]) {
    const games = [main, astra].map((api) => [api, initial(api, seed)]);
    const open = (api, g, x, y) => {
      if (x < 1 || x > 5 || y < 1 || y > 5) return false;
      if (api === main) return api.currentRoom(g).t[y * 7 + x] === 'floor';
      const room = g.dungeon.levels[0].rooms[0];
      return room.tiles[y * 7 + x] === 'floor' && !room.features.some((f) => f.x === x && f.y === y);
    };
    let x, y;
    for (y = 1; y <= 5; y++) {
      x = [1, 2, 3, 4].find((x) => games.every(([api, g]) => open(api, g, x, y) && open(api, g, x + 1, y)));
      if (x) break;
    }
    assert.ok(x && y <= 5);
    for (let n = 0; n < 12; n++) {
      const raw = {
        key: ['dagger', 'torch', 'spear', 'shirt', 'pants', 'sword'][n % 6],
        ruin: (n + seed) % 4,
      };
      const thrown = (n + seed) % 2 === 0;
      const got = [];
      for (const [api, g] of games) {
        Object.assign(g, { x, y, energy: 8 });
        g.items = [
          api === astra ? { ...normalizeItem(raw), slot: 'hand' } : { ...raw, inHand: true, at: 'hand' },
        ];
        const before = g.turn;
        const enter = (label) => {
          const event = api.view(g).event;
          const i = event.options.findIndex((o) => o.label === label);
          assert.ok(i >= 0, label);
          api.act(g, { type: 'choose', index: i });
        };
        api.act(g, { type: 'travel', x, y });
        enter(TEXT.thing[raw.key]);
        enter(thrown ? 'throw' : 'drop');
        if (thrown) api.act(g, { type: 'travel', x: x + 1, y });
        const floor =
          api === astra
            ? g.dungeon.levels[0].rooms[0].features.find(
                (f) => f.kind === 'item' && f.x === (thrown ? x + 1 : x) && f.y === y,
              )
            : main.currentRoom(g).loose.find((it) => it.x === (thrown ? x + 1 : x) && it.y === y);
        assert.ok(floor, raw.key);
        assert.equal(g.items.length, 0);
        api.act(g, { type: 'move', dir: 'e' });
        if (!thrown) api.act(g, { type: 'move', dir: 'w' });
        const held = g.items[0];
        const log = api.view(g).log;
        const line = log.findLast((l) => l.link?.held);
        got.push([label(held, api), held.slot ?? held.at, g.turn - before, line?.text, !!line]);
      }
      assert.deepEqual(got[1], got[0], `seed ${seed}, ${raw.key}, ${thrown ? 'throw' : 'drop'}`);
      steps++;
    }
  }
  assert.equal(steps, 48);
});
