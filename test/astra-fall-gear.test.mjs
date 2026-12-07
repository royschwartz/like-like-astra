import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame, view } from '../astra/game.js';
import { newItem } from '../astra/resources-catalog.js';
import { inventoryActions } from '../astra/resources.js';
import { journalInput, replayInput } from '../astra/save.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { roomOf } from '../astra/travel.js';
import { makeRng } from '../src/rng.js';

function tap(g, x, y) {
  act(g, { type: 'travel', x, y });
  while (g.going) act(g, { type: 'continue' });
}

function close(g) {
  while (g.page) act(g, { type: 'back' });
}

function option(g, label) {
  const event = view(g).event;
  const index = event?.options.findIndex(row => row.label === label) ?? -1;
  assert.notEqual(index, -1, label + ' missing on ' + event?.id);
  return { type: 'choose', index };
}

const choose = (g, label) => act(g, option(g, label));
const location = (g, it) => roomOf(g).features.find(f => f.item === it);
const top = (g, name) => g.items.find(it => it.name === name);

function atHole(seed = 27) {
  const g = newGame({ seed, opening: false });
  tap(g, 3, 4);
  return g;
}

function workshopKit() {
  const g = newGame({ seed: 27, opening: false });
  withLegacyRules(g, 19, () => {
    tap(g, 3, 1);
    choose(g, 'pants');
    close(g);
    tap(g, 3, 4);
    choose(g, 'jump down');
    tap(g, 6, 3);
    tap(g, 4, 2);
    choose(g, 'jar');
    choose(g, 'jar of honey');
    close(g);
    tap(g, 3, 3);
    choose(g, 'jump down');
    tap(g, 4, 1);
    choose(g, 'vial');
    close(g);
    tap(g, 5, 2);
    choose(g, 'take battery · 3/8');
    close(g);
    tap(g, 2, 4);
    choose(g, 'open hatch');
  });
  assert.deepEqual([g.depth, g.room], [2, 5]);
  return g;
}

test('the workshop hatch breaks the actual jar and discharges the battery; a jump already accepted by V51 does neither', () => {
  for (const format of [18, 19, 20]) {
    const g = workshopKit();
    const [jar, honey, vial, cell] = ['jar', 'jar of honey', 'vial', 'battery'].map(name => top(g, name));
    const ids = [jar, honey, vial, cell].map(it => it.gainKey);
    assert.equal(new Set(ids).size, 4);
    const turn = g.turn;
    const step = journalInput(g, option(g, 'jump down'), view(g).event);
    assert.ok(replayInput(g, step, format));
    assert.deepEqual([g.depth, g.room, g.x, g.y, g.turn], [3, 5, 2, 4, turn + 1]);
    assert.deepEqual([jar, honey, vial, cell].map(it => it.gainKey), ids);
    assert.deepEqual([honey.wear ?? 0, vial.wear ?? 0, honey.meals], [0, 0, 2]);
    assert.equal(top(g, 'battery'), cell);
    assert.equal(cell.slot, 'hand');
    assert.equal(!!g.impactRng, format === 20);
    if (format < 20) {
      assert.equal(top(g, 'jar'), jar);
      assert.deepEqual([jar.wear ?? 0, cell.charges], [0, 3]);
      continue;
    }
    assert.deepEqual([jar.wear, cell.charges], [3, 2]);
    assert.ok(!g.items.includes(jar));
    const fallen = location(g, jar);
    assert.deepEqual([fallen.x, fallen.y], [g.x, g.y]);
    act(g, { type: 'menu', id: 'act' });
    choose(g, 'take jar');
    assert.equal(top(g, 'jar'), jar);
    const link = g.log.findLast(l => l.item === ids[0]);
    act(g, { type: 'gained', key: link.item });
    assert.equal(g.page.item, jar);
  }
});

test('only objects which fell are struck, including closed and nested holders, and a depth change never duplicates their fittings', () => {
  const g = atHole();
  const child = newItem('golden key', { gainKey: 'unique-key' });
  const insect = newItem('poor moths', { gainKey: 'living-moths' });
  const jar = newItem('jar', { gainKey: 'carried-jar', contents: [{ item: child }], specimen: insect });
  const spare = newItem('bottle', { gainKey: 'plastic-bottle' });
  const emptyCell = newItem('battery', { charges: 0 });
  const sack = newItem('sack', { slot: 'hand', contents: [{ item: jar }, { item: spare }, { item: emptyCell }] });
  g.items.push(sack);
  const downstairs = g.dungeon.levels[1].rooms[4];
  const below = downstairs.features.find(f => f.kind === 'ceiling' && f.to.depth === 0);
  const untouched = newItem('vial', { gainKey: 'waiting-vial' });
  downstairs.features.push({ kind: 'item', x: below.x, y: below.y, item: untouched, name: 'vial' });
  choose(g, 'jump down');
  assert.equal(top(g, 'sack'), sack);
  assert.ok(sack.contents.some(e => e.item === spare));
  assert.ok(!sack.contents.some(e => e.item === jar));
  assert.equal(jar.wear, 3);
  assert.equal(jar.contents, undefined);
  assert.equal(jar.specimen, undefined);
  assert.equal(emptyCell.charges, 0);
  assert.equal(untouched.wear ?? 0, 0);
  for (const thing of [jar, child, insect])
    assert.equal(downstairs.features.filter(f => f.item === thing).length, 1);
  assert.equal(g.dungeon.levels[0].rooms[0].features.some(f => f.item === child), false);
});

test('a filled vial breaks on the actual body and square; its stone survives the splash once', () => {
  const g = atHole();
  const stone = newItem('fire stone', { kind: 'stone', color: 'red', gainKey: 'old-stone' });
  const vial = newItem('vial', { doses: [{ color: 'red', weight: 1 }], stone, slot: 'hand', gainKey: 'old-vial' });
  g.items.push(vial);
  const downstairs = g.dungeon.levels[1].rooms[4];
  const foot = downstairs.features.find(f => f.kind === 'ceiling');
  const cell = foot.y * 7 + foot.x;
  downstairs.tiles[cell] = 'grass';
  choose(g, 'jump down');
  assert.equal(g.depth, 1);
  assert.deepEqual(vial.doses, []);
  assert.equal(vial.stone, undefined);
  assert.equal(vial.wear, 3);
  assert.ok(g.effects.strong);
  assert.equal(downstairs.tiles[cell], 'fire');
  assert.equal(downstairs.features.filter(f => f.item === stone).length, 1);
  assert.equal(downstairs.features.filter(f => f.item === vial).length, 1);
});

test('only actual falls strike gear, even when a rope parts or when the landing water protects the body', () => {
  for (const parting of [false, true]) {
    const g = newGame({ seed: 27, opening: false });
    tap(g, 3, 1);
    choose(g, 'pants');
    choose(g, 'rope');
    close(g);
    const rope = top(g, 'rope');
    if (parting) {
      rope.uses = 2;
      g.rng = makeRng(7);
    }
    const jar = newItem('jar of honey', { slot: 'pocket', meals: 0.75 });
    g.items.push(jar);
    tap(g, 3, 4);
    choose(g, 'climb down');
    assert.equal(g.depth, 1);
    assert.equal(!!g.impactRng, parting);
    assert.equal(jar.wear ?? 0, parting ? 3 : 0);
    assert.equal(jar.meals, 0.75);
    if (parting) {
      assert.ok(location(g, rope));
      assert.ok(location(g, jar));
    } else assert.equal(top(g, 'jar of honey'), jar);
  }

  const g = atHole();
  const below = g.dungeon.levels[1].rooms[4];
  const foot = below.features.find(f => f.kind === 'ceiling');
  below.tiles[foot.y * 7 + foot.x] = 'deep water';
  const battery = newItem('battery', { charges: 1, slot: 'hand' });
  g.items.push(battery);
  choose(g, 'jump down');
  assert.equal(top(g, 'battery'), battery);
  assert.equal(battery.charges, 0);
  assert.ok(g.log.some(l => l.text === 'you land in deep water'));
  assert.ok(!g.injuries.length);
});

test('a dose released in deep water changes the landing square without undoing its protection from the fall', () => {
  const g = atHole();
  const room = g.dungeon.levels[1].rooms[4];
  const foot = room.features.find(f => f.kind === 'ceiling');
  const i = foot.y * 7 + foot.x;
  room.tiles[i] = 'deep water';
  const vial = newItem('vial', { slot: 'hand', doses: [{ color: 'light yellow', weight: 1 }] });
  g.items.push(vial);
  choose(g, 'jump down');
  assert.equal(vial.wear, 3);
  assert.equal(room.tiles[i], 'shallow water');
  assert.ok(g.log.some(line => line.text === 'you land in deep water'));
  assert.deepEqual(g.injuries, []);
});

test('a shattered lantern goes dark, an open flame lights the landing, and glass cannot be taped back together', () => {
  for (const name of ['lantern', 'safety lamp']) {
    const g = atHole();
    const lamp = newItem(name, { lit: true, slot: 'hand' });
    const tape = newItem('tape', { slot: 'pocket' });
    g.items.push(lamp, tape);
    const below = g.dungeon.levels[1].rooms[4];
    const foot = below.features.find(f => f.kind === 'ceiling');
    below.tiles[foot.y * 7 + foot.x] = 'grass';
    choose(g, 'jump down');
    assert.deepEqual([lamp.lit, lamp.fuel, lamp.wear], [false, 0, 3]);
    assert.ok(location(g, lamp));
    assert.equal(below.tiles[foot.y * 7 + foot.x] === 'fire', name === 'lantern');
    act(g, { type: 'menu', id: 'act' });
    choose(g, 'take ' + name);
    assert.equal(top(g, name), lamp);
    assert.ok(!inventoryActions(g, tape).some(a => a.label === 'mend ' + name));
    assert.ok(withLegacyRules(g, 19, () => inventoryActions(g, tape).some(a => a.label === 'mend ' + name)));
  }
});
