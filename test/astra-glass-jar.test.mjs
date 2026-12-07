import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { roomOf } from '../astra/travel.js';

function tap(g, x, y) {
  const events = act(g, { type: 'travel', x, y });
  while (g.going) events.push(...act(g, { type: 'continue' }));
  return events;
}

function choices(g) {
  return view(g).event.options.map(option => option.label);
}

function choose(g, label) {
  const index = choices(g).indexOf(label);
  assert.notEqual(index, -1, label);
  return act(g, { type: 'choose', index });
}

function openItem(g, name) {
  tap(g, g.x, g.y);
  choose(g, name);
}

function reachChest({ dagger = false } = {}) {
  const g = newGame({ seed: 382, opening: false });
  if (dagger) {
    tap(g, 3, 1);
    choose(g, 'pants');
    choose(g, 'back');
    tap(g, 5, 2);
    choose(g, 'dagger');
    choose(g, 'back');
  }
  tap(g, 3, 4);
  choose(g, 'jump down');
  tap(g, 6, 3);
  tap(g, 4, 2);
  assert.deepEqual([g.depth, g.room, g.x, g.y], [1, 5, 3, 2]);
  return g;
}

function throwTo(g, name, x, y) {
  openItem(g, name);
  choose(g, 'throw');
  return tap(g, x, y);
}

const honey = 'jar of honey';

test('the first-floor honey jar breaks on impact and the same jar and remaining honey can be recovered', () => {
  const g = reachChest();
  choose(g, honey);
  choose(g, 'back');
  const jar = g.items.find(item => item.name === honey);
  const key = jar.gainKey;
  openItem(g, honey);
  choose(g, 'eat jar of honey');
  const left = jar.meals;
  assert.ok(left > 0 && left < 2);
  throwTo(g, honey, 2, 2);
  const lying = roomOf(g).features.find(f => f.item === jar);
  assert.deepEqual([lying.x, lying.y, jar.wear], [2, 2, 3]);
  assert.equal(jar.meals, left);
  assert.ok(!g.items.includes(jar));
  assert.ok(g.log.some(line => line.text.includes('jar of honey is broken')));

  tap(g, 2, 2);
  assert.equal(g.items.find(item => item.gainKey === key), jar);
  assert.equal(roomOf(g).features.some(f => f.item === jar), false);
  act(g, { type: 'gained', key });
  const page = view(g).event;
  assert.equal(g.page.item, jar);
  assert.ok(page.lines.some(line => line.text === 'broken'));
  assert.ok(page.lines.some(line => line.text === 'partly eaten'));
  assert.ok(!page.lines.some(line => line.text === 'empty' || line.text.includes('. full')));
});

test('a honey jar hits the first animal in its line and falls through an empty open shaft', () => {
  const g = reachChest();
  choose(g, honey);
  choose(g, 'back');
  const jar = g.items.find(item => item.name === honey);
  tap(g, 0, 3);
  tap(g, 3, 0);
  const animal = roomOf(g).animals.find(a => a.name === 'golden toad');
  const { x, y } = animal;
  const events = throwTo(g, honey, x, y);
  assert.ok(events.some(e => e.type === 'attack' && e.hit && e.dmg === 0 && e.x === x && e.y === y));
  assert.ok(roomOf(g).features.some(f => f.item === jar && f.x === x && f.y === y));
  assert.equal(jar.wear, 3);
  assert.equal(jar.meals, 2);

  const h = reachChest();
  choose(h, honey);
  choose(h, 'back');
  const falling = h.items.find(item => item.name === honey);
  const injuries = structuredClone(h.injuries);
  throwTo(h, honey, 3, 3);
  const below = h.dungeon.levels[2].rooms[5];
  assert.ok(below.features.some(f => f.item === falling && f.x === 3 && f.y === 3));
  assert.equal(falling.wear, 3);
  assert.equal(falling.meals, 2);
  assert.deepEqual(h.injuries, injuries);
  tap(h, 3, 3);
  choose(h, 'jump down');
  assert.equal(h.depth, 2);
  assert.equal(h.items.find(item => item.gainKey === falling.gainKey), falling);
  assert.equal(below.features.some(f => f.item === falling), false);
});

test('an intact jar can be put down and a wooden club can be thrown without breaking like glass', () => {
  const g = reachChest({ dagger: true });
  choose(g, honey);
  choose(g, 'back');
  const jar = g.items.find(item => item.name === honey);
  openItem(g, honey);
  choose(g, 'drop');
  assert.ok(roomOf(g).features.some(f => f.item === jar && f.x === g.x && f.y === g.y));
  assert.ok(!(jar.wear >= 3));

  const h = reachChest();
  choose(h, 'club');
  choose(h, 'back');
  const club = h.items.find(item => item.name === 'club');
  throwTo(h, 'club', 2, 2);
  assert.ok(roomOf(h).features.some(f => f.item === club && f.x === 2 && f.y === 2));
  assert.ok(club.wear < 3);
});

test('historical throws keep the intact jar and the next live throw breaks it', () => {
  const g = reachChest();
  choose(g, honey);
  choose(g, 'back');
  const jar = g.items.find(item => item.name === honey);
  openItem(g, honey);
  choose(g, 'throw');
  withLegacyRules(g, 7, () => tap(g, 2, 2));
  assert.ok(!(jar.wear >= 3));
  tap(g, 2, 2);
  throwTo(g, honey, 3, 2);
  assert.equal(jar.wear, 3);
});

test('a broken jar has no lid to pierce or glass to tape back into use', () => {
  const g = reachChest({ dagger: true });
  choose(g, 'jar');
  choose(g, 'back');
  const jar = g.items.find(item => item.name === 'jar');
  openItem(g, 'jar');
  assert.ok(choices(g).includes('pierce lid'));
  choose(g, 'throw');
  tap(g, 2, 2);
  tap(g, 2, 2);
  openItem(g, 'jar');
  assert.equal(jar.wear, 3);
  assert.ok(!choices(g).includes('pierce lid'));
  const turn = g.turn;
  withLegacyRules(g, 7, () => choose(g, 'pierce lid'));
  assert.equal(jar.vented, true);
  assert.equal(g.turn, turn + 1);

  const honeyJar = newItem(honey, { wear: 3, slot: 'pack' });
  const torch = newItem('torch', { wear: 2, slot: 'pack' });
  const pot = newItem('pot', { wear: 2, slot: 'pack' });
  const tape = newItem('tape', { slot: 'pocket' });
  g.items.push(newItem('backpack', { slot: 'worn' }), honeyJar, torch, pot, tape);
  openItem(g, 'tape');
  const options = choices(g);
  assert.ok(!options.includes('mend jar of honey') && !options.includes('mend jar'));
  assert.ok(options.includes('mend torch') && options.includes('mend pot'));
  assert.ok(withLegacyRules(g, 7, () => choices(g)).includes('mend jar'));
  choose(g, 'mend torch');
  while (g.activity) act(g, { type: 'work', paced: true });
  assert.equal(torch.wear, 1);
  assert.equal(jar.wear, 3);
  assert.equal(honeyJar.wear, 3);
});
