import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, act, view } from '../astra/game.js';
import { paintAstra, rememberRoom, mapCells, squareDescription, vision } from '../astra/map.js';
import { affect } from '../astra/resources-body.js';
import { newItem } from '../astra/resources-catalog.js';
import { book } from '../astra/resources-magic.js';
import { enter, roomOf } from '../astra/travel.js';
import { itemMask } from '../esoteric/symbols.js';

function setup(depth, room, x, y) {
  const game = newGame({ seed: 17, opening: false });
  enter(game, { depth, room, x, y });
  rememberRoom(game);
  return game;
}
const options = (g) => view(g).event?.options.map((o) => o.label) ?? [];
function choose(g, label) {
  const index = options(g).indexOf(label);
  assert.notEqual(index, -1, label + ' offered');
  act(g, { type: 'choose', index });
}

test('a dead lord is named as remains and its belongings can be searched', () => {
  const g = setup(11, 6, 3, 2);
  const room = roomOf(g);
  const x = 2, y = 2;
  const item = newItem('rag');
  room.features.push({ kind: 'lordRemains', name: 'THE IMPERSONAL GUIDE', x, y, color: 'white', items: [item] });
  rememberRoom(g);
  const mark = mapCells(g)[y * 7 + x].astraMark;
  assert.equal(mark.name, 'remains of the impersonal guide');
  assert.equal(mark.glyph, 'T');
  act(g, { type: 'observe', x, y });
  assert.equal(g.log.at(-1).text, mark.name);
  act(g, { type: 'travel', x, y });
  assert.ok(!options(g).includes('eat'));
  choose(g, 'rag');
  assert.ok(g.items.includes(item));
});

test('keyboard walks over a plant, a tap can inspect it, and bumping a stair descends', () => {
  const g = setup(5, 1, 2, 3);
  // The root grows at 1,3 on the only westward route around the thorn wall.
  act(g, { type: 'move', dir: 'w' });
  assert.deepEqual([g.x, g.y, g.page], [1, 3, null]);
  act(g, { type: 'move', dir: 'e' });
  act(g, { type: 'travel', x: 1, y: 3 });
  assert.equal(g.page.id, 'feature');
  const e = setup(3, 2, 5, 3);
  act(e, { type: 'move', dir: 'e' });
  assert.deepEqual([e.depth, e.room, e.x, e.y, e.page], [4, 0, 1, 3, null]);
});

test('loose gear in older saves can be taken off a table without stepping onto it', () => {
  for (const input of [{ type: 'move', dir: 'n' }, { type: 'travel', x: 4, y: 1 }]) {
    const g = setup(1, 3, 4, 2);
    const room = roomOf(g);
    const key = newItem('golden key');
    room.features.push({ kind: 'item', x: 4, y: 1, item: key });
    rememberRoom(g);
    assert.equal(room.memory[11].obstacle, true);
    assert.equal(mapCells(g)[11].label, 'table · golden key');
    act(g, input);
    assert.deepEqual([g.x, g.y, g.page?.id], [4, 2, 'feature']);
    assert.ok(!options(g).includes('step here'));
    choose(g, 'take golden key');
    assert.ok(g.items.includes(key));
    assert.deepEqual([g.x, g.y], [4, 2]);
    assert.equal(mapCells(g)[11].label, 'table');
  }
});

test('a loose item on furniture shares the page with its contents or sleep action', () => {
  for (const kind of ['chest', 'bed']) {
    const g = newGame({ opening: false, seed: 17 });
    const room = roomOf(g);
    const f = room.features.find((p) => p.kind === kind);
    const item = newItem('torch');
    room.features.unshift({ kind: 'item', x: f.x, y: f.y, item });
    g.awake = 310;
    const stand = { x: f.x, y: f.y === 1 ? 2 : f.y + 1 };
    enter(g, { depth: 0, room: 0, ...stand });
    act(g, { type: 'travel', x: f.x, y: f.y });
    assert.ok(options(g).includes(kind === 'bed' ? 'sleep' : 'wooden spear'));
    assert.ok(!options(g).includes('step here'));
    choose(g, 'take torch');
    assert.ok(g.items.includes(item));
    assert.deepEqual([g.x, g.y], [stand.x, stand.y]);
    assert.ok(room.features.includes(f));
  }
});

test('dragging to a chest or shaft marks the walk only as far as its rim', () => {
  for (const kind of ['chest', 'hole']) {
    const g = newGame({ seed: 382, opening: false });
    const f = roomOf(g).features.find((p) => p.kind === kind);
    const aim = { x: f.x, y: f.y };
    const look = act(g, { type: 'look', ...aim })[0];
    assert.deepEqual([look.x, look.y], [f.x, f.y]);
    const rim = look.path.at(-1);
    assert.equal(Math.max(Math.abs(rim.x - f.x), Math.abs(rim.y - f.y)), 1);
    act(g, { type: 'travel', ...aim });
    while (g.going) act(g, { type: 'continue' });
    assert.equal(g.page?.id, 'feature');
    assert.deepEqual({ x: g.x, y: g.y }, rim);
  }
});

test('releasing a route draws the steps still ahead until walking stops', () => {
  const g = newGame({ seed: 382, opening: false });
  const target = { x: 5, y: 5 };
  const seeRoute = () => act(g, { type: 'look', ...target })[0].path;
  const before = g.turn;
  assert.ok(seeRoute().length >= 3);
  assert.equal(g.turn, before);
  let events = act(g, { type: 'travel', ...target });
  while (g.going) {
    const route = events.find((e) => e.type === 'travel');
    assert.deepEqual(route.path, seeRoute());
    assert.ok(route.path.length);
    assert.ok(route.path.every((p) => p.x !== g.x || p.y !== g.y));
    events = act(g, { type: 'continue' });
  }
  assert.deepEqual([g.x, g.y], [5, 5]);
  assert.ok(!events.some((e) => e.type === 'travel' && e.path.length));
});

test('stationary first-floor observations cost no breath while time, creatures and a held flame advance', () => {
  const g = newGame({ seed: 1390635840, opening: false });
  const walk = (x, y) => {
    act(g, { type: 'travel', x, y });
    while (g.going) act(g, { type: 'continue' });
  };
  walk(5, 2);
  choose(g, 'torch');
  act(g, { type: 'back' });
  walk(5, 3);
  act(g, { type: 'menu', id: 'act' });
  choose(g, 'light torch');
  const torch = g.items.find(item => item.name === 'torch');
  assert.ok(torch.lit);
  walk(3, 4);
  choose(g, 'jump down');
  assert.deepEqual([g.depth, g.room], [1, 4]);

  const level = g.dungeon.levels[1];
  const before = { turn: g.turn, awake: g.awake, energy: g.energy, life: level.lifeTurn, elapsed: level.elapsed, fuel: torch.fuel };
  for (let i = 0; i < 9; i++) {
    act(g, { type: 'observe', x: 6, y: 3 });
    assert.equal(g.log.at(-1).text, 'east passage');
    assert.ok(g.energy >= before.energy);
  }
  assert.deepEqual([g.x, g.y], [3, 4]);
  assert.equal(g.turn, before.turn + 9);
  assert.equal(g.awake, before.awake + 9);
  assert.equal(level.lifeTurn, before.life + 9);
  assert.equal(level.elapsed, before.elapsed + 9);
  assert.equal(torch.fuel, before.fuel - 9);

  walk(6, 3);
  walk(3, 3);
  choose(g, 'jump down');
  assert.deepEqual([g.depth, g.room], [2, 5]);
});

test('dark taps explore toward the finger, dark gaze opens sight and smoke cuts it short', () => {
  const g = setup(3, 0, 5, 5),
    r = roomOf(g);
  // The two open passages light the southeast. The northwest corner is dark.
  g.dungeon.levels[3].animals.length = 0;
  const to = { x: 1, y: 1 };
  assert.equal(vision(g)[8], false);
  const initial = act(g, { type: 'look', ...to })[0].path;
  assert.ok(initial.length && initial.length < 4);
  const p = { x: g.x, y: g.y };
  act(g, { type: 'travel', ...to });
  assert.notDeepEqual({ x: g.x, y: g.y }, p);
  for (let i = 0; i < 8 && g.going; i++) act(g, { type: 'continue' });
  assert.deepEqual([g.x, g.y], [1, 1]);
  affect(g, 'dark gaze', 100);
  assert.ok(vision(g)[40]);
  r.gas.smoke = 5;
  assert.equal(vision(g)[40], false);
  affect(g, 'blind', 4);
  assert.equal(vision(g).filter(Boolean).length, 1);
});

test('unseen and remembered cells never disclose a moving animal', () => {
  const g = setup(3, 0, 5, 5),
    r = roomOf(g),
    level = g.dungeon.levels[3];
  const animal = level.animals[0];
  Object.assign(animal, { room: r.id, x: 1, y: 1 });
  assert.equal(mapCells(g)[8].state, 'unknown');
  assert.equal(mapCells(g)[8].thing, null);
  affect(g, 'dark gaze', 100);
  rememberRoom(g);
  // Dark gaze reveals this distant animal's figure. Its species is still unknown.
  assert.equal(mapCells(g)[8].astraMark.name, 'animal');
  assert.equal(mapCells(g)[8].thing.kind, 'animal');
  delete g.effects['dark gaze'];
  const memory = mapCells(g)[8];
  assert.equal(memory.state, 'remembered');
  assert.notEqual(memory.astraMark.name, 'animal');
  assert.equal(memory.thing, null);
});

test('ground observations distinguish bag and bucket signs, item condition, light and terrain', () => {
  const g = setup(1, 4, 3, 3);
  const feature = { kind: 'item', x: 3, y: 2 };
  roomOf(g).features.push(feature);
  for (const [item, glyph, observation] of [
    [{ name: 'sack', kind: 'bag', wear: 3 }, '(', 'ruined sack, dirt'],
    [{ name: 'bucket', kind: 'bag' }, '!', 'bucket, dirt'],
    [{ name: 'candle', kind: 'light', lit: true, fuel: 20 }, '¤', 'candle, lit, dirt'],
    [{ name: 'dagger', kind: 'weapon', damage: 2, wear: 3 }, '↑', 'broken dagger, dirt'],
  ]) {
    feature.item = item;
    assert.equal(mapCells(g)[17].astraMark.glyph, glyph);
    assert.equal(squareDescription(g, feature.x, feature.y), observation);
  }
});

test('floor signs use the item’s material, cover or contents in sight and in memory', () => {
  const g = setup(1, 4, 3, 3);
  const room = roomOf(g);
  const feature = { kind: 'item', x: 3, y: 2 };
  room.features.push(feature);
  const chalk = 'var(--chalk)', wood = 'var(--rope)', steel = 'var(--steel)';
  for (const [item, sign, foreground] of [
    [newItem('torch'), '↑', wood],
    [newItem('wooden spear'), '↑', wood],
    [newItem('dagger', { wear: 3 }), '↑', steel],
    [newItem('arrows'), '↑', wood],
    [newItem('deep green staff'), '↑', '#2fb35c'],
    [newItem('steel shield'), '[', steel],
    [newItem('hard hat'), '[', chalk],
    [newItem('stained shirt'), 'c', chalk],
    [newItem('belt + holster'), 'c', chalk],
    [newItem('backpack'), '(', wood],
    [newItem('plastic bag'), '(', chalk],
    [newItem('box'), '(', steel],
    [newItem('shovel'), '/', steel],
    [newItem('flute'), '/', wood],
    [newItem('rag'), '/', chalk],
    [newItem('golden key'), '/', 'var(--sulphur)'],
    [newItem('wooden ladder'), 'H', wood],
    [newItem('aluminium ladder'), 'H', steel],
    [newItem('rope'), '', wood],
    [newItem('lamp oil'), '!', steel],
    [newItem('jar'), '!', chalk],
    [newItem('jar', { doses: [{ color: 'flesh' }] }), '!', '#f3b49c'],
    [newItem('pot', { doses: [{ color: 'flesh' }] }), '!', chalk],
    [newItem('jar of honey'), '%', chalk],
    [newItem('meat', { color: 'light yellow' }), '%', '#fff7a0'],
    [book('vital magic', 0), '?', '#ff5a48'],
    [book('prayer', 2), '?', '#8fd8ff'],
    [book('divination', 4), '?', '#fff7a0'],
    [newItem('lantern'), '¤', steel],
    [newItem('candle', { lit: true }), '¤', '#ff9a3c'],
    [newItem('battery', { charges: 0 }), '±', '#ff9a3c'],
    [newItem('dynamite'), '/', chalk],
  ]) {
    feature.item = item;
    rememberRoom(g);
    const visible = mapCells(g)[17];
    const lit = paintAstra(visible, 3, 2, { look: 'dark' });
    assert.equal(visible.state, 'visible', item.name);
    assert.deepEqual([lit.ch, lit.fg], [sign, foreground], item.name);
    if (item.name === 'rope') assert.equal(lit.mask, itemMask('rope'));
    if (item.name === 'candle') assert.equal(paintAstra(visible, 3, 2, { look: 'paper' }).fg, '#b3500f');

    // Replacing the item out of sight cannot change the remembered contents,
    // ink or drawing.
    affect(g, 'blind', 10);
    feature.item = newItem('rag');
    const memory = mapCells(g)[17];
    const dim = paintAstra(memory, 3, 2, { look: 'dark' });
    assert.equal(memory.state, 'remembered', item.name);
    assert.deepEqual([dim.ch, dim.mask, dim.label], [lit.ch, lit.mask, lit.label], item.name);
    assert.equal(dim.fg, 'color-mix(in srgb,' + foreground + ' 44%,var(--unknown))', item.name);
    delete g.effects.blind;
  }
});

test('a set trap and a running fuse show their own floor signs', () => {
  const g = setup(1, 4, 3, 3);
  const trap = { kind: 'trap', name: 'jaw trap', x: 3, y: 2 };
  roomOf(g).features.push(trap);
  const paint = () => paintAstra(mapCells(g)[17], 3, 2, { look: 'dark' });
  assert.deepEqual([paint().ch, paint().fg, paint().label], ['^', 'var(--steel)', 'jaw trap, set']);
  trap.kind = 'sprung trap';
  assert.equal(paint().label, 'jaw trap, sprung');
  g.fuse = { depth: g.depth, room: g.room, x: 3, y: 2, turns: 3 };
  assert.deepEqual([paint().ch, paint().fg, paint().label], ['/', '#ff9a3c', 'dynamite, lit']);
});

test('an older remembered sign uses only the item details the player had already seen', () => {
  const g = setup(1, 4, 3, 3);
  const room = roomOf(g);
  affect(g, 'blind', 10);
  for (const [saved, glyph, ink] of [
    [{ name: 'pile of clothing', glyph: 'c', color: 'light yellow' }, 'c', 'var(--chalk)'],
    [{ name: 'broken dagger', glyph: '↑', color: 'light yellow' }, '↑', 'var(--steel)'],
    [{ name: 'backpack · hatch, shut', glyph: '%', color: 'light yellow' }, '(', 'var(--rope)'],
    [{ name: 'meat', glyph: '!', color: 'flesh' }, '%', '#f3b49c'],
  ]) {
    room.memory[17] = saved;
    const mark = paintAstra(mapCells(g)[17], 3, 2, { look: 'dark' });
    assert.equal(mark.ch, glyph);
    assert.equal(mark.label, saved.name);
    assert.ok(mark.fg.includes(ink));
  }
});

test('the wall can be targeted to cut thorns or extinguish an actual lantern', () => {
  const g = setup(5, 1, 1, 2),
    r = roomOf(g);
  g.items.push({ name: 'dagger', kind: 'weapon', wear: 0, slot: 'hand' });
  act(g, { type: 'travel', x: 0, y: 2 });
  assert.equal(g.page.id, 'feature');
  choose(g, 'cut thorns');
  assert.ok(r.cutWall.includes(14));
  assert.equal(r.tiles[14], 'wall');
  const h = setup(0, 0, 1, 3),
    lamp = roomOf(h).lights.find((l) => l.x === 0);
  act(h, { type: 'travel', x: lamp.x, y: lamp.y });
  choose(h, 'put out lantern');
  assert.equal(lamp.radius, 0);
  assert.equal(mapCells(h)[lamp.y * 7 + lamp.x].astraMark.name, 'lantern, cold');
});

test('closed ordinary and great gates have discernible signs; the great gate shows its three slots', () => {
  const g = setup(2, 3, 3, 5);
  assert.equal(mapCells(g)[45].astraMark.name, 'door, shut');
  act(g, { type: 'move', dir: 's' });
  choose(g, 'open door');
  assert.equal(mapCells(g)[45].astraMark.base, 'door');
  const t = setup(12, 7, 3, 1);
  act(t, { type: 'travel', x: 3, y: 0 });
  assert.equal(t.page.id, 'feature');
  assert.equal(view(t).event.lines.filter((l) => l.text.includes('empty')).length, 3);
  assert.equal(t.room, 7);
  t.crowns = [true, true, true];
  act(t, { type: 'back' });
  assert.equal(mapCells(t)[3].astraMark.base, 'door');
  act(t, { type: 'travel', x: 3, y: 0 });
  assert.equal(t.room, 4);
});

test('a flat ladder spans a burning tile and leaves the air above it active', () => {
  const g = setup(4, 2, 3, 1),
    r = roomOf(g);
  r.features.push({ kind: 'bridge', name: 'wooden ladder', x: 3, y: 1, gear: { name: 'wooden ladder' } });
  const hp = g.hp;
  g.dungeon.levels[4].animals.length = 0;
  act(g, { type: 'wait' });
  assert.equal(g.hp, hp);
  Object.assign(g, { x: 2, y: 1 });
  rememberRoom(g);
  assert.equal(mapCells(g)[10].astraMark.glyph, 'H');
  Object.assign(g, { x: 3, y: 1, energy: 0, stillTurns: 0 });
  r.gas['dead air'] = 6;
  act(g, { type: 'wait' });
  assert.ok(g.hp < hp || g.energy < 1);
});

test('an open passage shows a trail of cave stones across the gap on either axis', () => {
  const g = setup(1, 4, 3, 4), cells = mapCells(g);
  const env = { size: 7, cells, roomKey: 1 };
  const east = paintAstra(cells[27], 6, 3, env);
  assert.equal(east.passage, 'east');
  assert.ok(east.mask);
  const north = paintAstra({ ...cells[27], t: 'door', state: 'visible' }, 3, 0, env);
  assert.equal(north.passage, 'north');
  assert.notEqual(east.mask, north.mask);
  assert.equal(paintAstra({ ...cells[27], state: 'unknown' }, 6, 3, env).mask, undefined);
});

test('holding on an active floor fixture names its current state and the ground underneath', () => {
  const g = setup(1, 4, 3, 3);
  const room = roomOf(g);
  const x = 3, y = 2;
  room.tiles[y * 7 + x] = 'tile';
  const observe = () => {
    act(g, { type: 'observe', x, y });
    return g.log.at(-1).text;
  };
  for (const [feature, expected] of [
    [{ kind: 'trap', name: 'jaw trap' }, 'jaw trap, set, plain tile'],
    [{ kind: 'sprung trap', name: 'jaw trap' }, 'jaw trap, sprung, plain tile'],
    [{ kind: 'bridge', gear: newItem('wooden ladder') }, 'wooden ladder, lying, plain tile'],
    [{ kind: 'refrigerator', battery: newItem('battery', { charges: 2 }) }, 'refrigerator, running, plain tile'],
    [{ kind: 'refrigerator', battery: newItem('battery', { charges: 0 }) }, 'refrigerator, plain tile'],
  ]) {
    const target = { ...feature, x, y };
    room.features.push(target);
    assert.equal(observe(), expected);
    room.features.splice(room.features.indexOf(target), 1);
  }
  const lid = { kind: 'hole', hatch: { shut: true }, x, y };
  const candle = { kind: 'item', item: newItem('candle', { lit: true }), x, y };
  room.features.push(lid, candle);
  assert.equal(observe(), 'candle, lit · hatch, shut');
  room.features.splice(room.features.indexOf(lid), 2);
  g.fuse = { depth: g.depth, room: g.room, x, y, turns: 4 };
  assert.equal(observe(), 'dynamite, lit, plain tile');
});
