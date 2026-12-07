import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newGame, view } from '../astra/game.js';
import { makeRng } from '../src/rng.js';
import { TEXT } from '../src/text.js';
import {
  resourceActions,
  inventoryActions,
  tickBody,
  takeItem,
  attributes,
  wound,
  revivalCost,
  status,
  tread,
  stepTime,
  filtersAir,
  describeItem,
} from '../astra/resources.js';
import { book } from '../astra/resources-magic.js';
import { newItem } from '../astra/resources-catalog.js';
import { withLegacyRules } from '../astra/save-legacy.js';
import { applyDose } from '../astra/resources-matter.js';
import { environmentActions } from '../astra/world.js';
import { cicadaSong } from '../astra/resources-conditions.js';

const fresh = () => newGame({ seed: 11, opening: false });
const rooms = (g) => g.dungeon.levels.flatMap((l) => Object.values(l.rooms));
const takeAction = (options, label) => {
  const a = options.find((a) => a.label === label);
  assert.ok(a, 'action ' + label);
  return a.run();
};
function tick(g, n, effort = 'wait') {
  for (let i = 0; i < n; i++) {
    g.turn++;
    tickBody(g, effort);
  }
}
function go(g, depth, id, x, y) {
  Object.assign(g, { depth, room: id, x, y });
}
function finish(g, job) {
  tick(g, job.turns, job.effort);
  job.complete?.();
}

test('a net catches singing cicadas and their vented jar carries the cure into another room', () => {
  const g = fresh();
  go(g, 2, 8, 2, 3);
  takeAction(resourceActions(g, { x: 2, y: 2 }), 'take hand net');
  const net = g.items.find((i) => i.name === 'hand net');
  assert.equal(net.slot, 'hand');
  takeItem(g, newItem('pants'));
  go(g, 5, 0, 2, 2);
  assert.equal(cicadaSong(g), 'singing');
  const room = g.dungeon.levels[5].rooms[0];
  const colony = room.stocks.find((s) => s.name === 'cicadas');
  const hunter = { depth: 5, room: 0, x: 5, y: 5, hp: 2, diet: 'hunter', state: 'awake' };
  g.dungeon.levels[5].animals.push(hunter);
  assert.equal(cicadaSong(g), 'silent');
  hunter.state = 'sleeping';
  g.illnesses.dance = { age: 5 };
  g.belly = 0;
  tick(g, 1);
  assert.equal(g.illnesses.dance, undefined);
  assert.ok(!attributes(g).includes('starving'));
  for (let n = 0; n < 12 && colony.count === 2; n++) takeAction(resourceActions(g, colony), 'sweep the net');
  assert.equal(colony.count, 1);
  const specimen = g.items.find((it) => it.name === 'cicadas');
  assert.equal(specimen.slot, 'pocket');
  const jar = newItem('jar');
  assert.ok(takeItem(g, jar));
  takeAction(inventoryActions(g, jar), 'put cicadas in jar');
  assert.equal(jar.specimen, specimen);
  go(g, 0, 0, 2, 2);
  assert.equal(cicadaSong(g), null);
  assert.ok(takeItem(g, newItem('belt + holster')));
  assert.ok(takeItem(g, newItem('dagger')));
  takeAction(inventoryActions(g, jar), 'pierce lid');
  assert.equal(cicadaSong(g), 'singing');
  g.illnesses.dance = { age: 10 };
  tick(g, 1);
  assert.equal(g.illnesses.dance, undefined);
  jar.specimen.dead = true;
  tick(g, 1);
  assert.equal(cicadaSong(g), null);
  assert.ok(attributes(g).includes('starving'));
});

test('the fixed deal supports the three lords, and keeps 6 charges and two meals for the Guide', () => {
  const g = fresh(),
    floor = rooms(g).flatMap((r) => r.features);
  const magics = floor.filter((f) => f.item?.element);
  assert.equal(magics.length, 5);
  for (const l of g.lords) assert.ok(magics.some((f) => f.item.color === l.bane));
  const all = floor.flatMap((f) => f.items ?? []);
  assert.equal(all.filter((i) => i.kind === 'book').length, 15);
  assert.equal(all.filter((i) => i.kind === 'dynamite').length, 6);
  assert.equal(
    floor.reduce((n, f) => n + (f.battery?.charges ?? 0), 0) + all.reduce((n, i) => n + (i.charges ?? 0), 0),
    42,
  );
  assert.equal(
    all.reduce((n, i) => n + (i.meals ?? 0), 0),
    22,
  );
  for (const r of rooms(g)) {
    const positions = new Set();
    for (const f of r.features) {
      assert.notEqual(r.tiles[f.y * 7 + f.x], 'wall');
      const p = f.x + ',' + f.y;
      assert.ok(!positions.has(p), 'overlapping ' + r.kind + ' ' + f.kind + ' ' + p);
      positions.add(p);
    }
  }
});
test('a completed empty cast reports the ten spent turns and leaves the fish in the water', () => {
  const g = fresh();
  go(g, 2, 0, 3, 2);
  const level = g.dungeon.levels[2];
  level.animals = [];
  const fish = level.rooms[0].stocks.find((s) => s.name === 'fish');
  fish.found = true;
  const initial = fish.count;
  takeItem(g, newItem('pants'));
  takeItem(g, newItem('fishing line'));
  for (const seed of [1, 2]) {
    g.bodyRng = makeRng(seed);
    act(g, { type: 'menu', id: 'act' });
    const i = view(g).event.options.findIndex((o) => o.label === 'fish');
    assert.ok(i >= 0);
    act(g, { type: 'choose', index: i });
  }
  assert.equal(g.turn, 20);
  assert.equal(g.log.at(-1).text, 'nothing bites');
  assert.equal(g.log.at(-1).count, 2);
  assert.equal(fish.count, initial);
});
test('pockets, holsters and hands are supplied by the things actually worn', () => {
  const g = fresh();
  go(g, 0, 0, 3, 2);
  const closet = { x: 3, y: 1 };
  takeAction(resourceActions(g, closet), 'wear pants');
  takeAction(resourceActions(g, closet), 'wear belt + holster');
  takeAction(resourceActions(g, closet), 'take rope');
  assert.equal(g.items.find((i) => i.kind === 'rope').slot, 'hand');
  go(g, 0, 0, 4, 2);
  takeAction(resourceActions(g, { x: 5, y: 2 }), 'take dagger');
  assert.equal(g.items.find((i) => i.name === 'dagger').slot, 'holster');
  takeAction(resourceActions(g, { x: 5, y: 2 }), 'take wooden spear');
  const chest = rooms(g)[0].features.find((f) => f.kind === 'chest');
  assert.equal(g.items.find((i) => i.name === 'wooden spear').slot, 'hand');
  const rope = chest.items.find((i) => i.kind === 'rope');
  assert.ok(rope);
  takeAction(resourceActions(g, chest), 'take rope');
  assert.equal(rope.slot, 'hand');
  assert.ok(chest.items.some((i) => i.name === 'wooden spear'));
  takeAction(inventoryActions(g, rope), 'cut rope');
  assert.equal(rope.yards, 3);
  assert.equal(rooms(g)[0].features.find((f) => f.kind === 'item').item.yards, 3);
});
test('stock is invisible until searched and is finite on a damaged level', () => {
  const g = fresh();
  go(g, 1, 7, 4, 3);
  assert.ok(!resourceActions(g).some((a) => a.label === 'gather hanged spiders'));
  const inspect = resourceActions(g).find((a) => a.label.startsWith('inspect '));
  assert.ok(inspect);
  inspect.run();
  takeAction(resourceActions(g), 'gather hanged spiders');
  const l = g.dungeon.levels[1],
    s = l.rooms[7].stocks.find((s) => s.name === 'hanged spiders'),
    before = s.count;
  l.healthy = false;
  tick(g, 400);
  assert.equal(s.count, before);
  l.healthy = true;
  l.lifeRatio = 1;
  tick(g, 1);
  assert.equal(s.count, before + 1);
});
test('a full garden patch starts growing when it is picked, even on a long visit', () => {
  const g = fresh();
  go(g, 2, 6, 2, 3);
  const room = g.dungeon.levels[2].rooms[6];
  const plant = room.stocks.find(s => s.name === 'tedorixe');
  const pick = () => resourceActions(g, plant).find(a => a.label === 'take tedorixe');
  tick(g, 180);
  assert.equal(plant.count, 1);
  const pickedAt = room.localTurn;
  finish(g, pick().run());
  assert.equal(plant.count, 0);
  assert.equal(pick(), undefined);
  assert.equal(g.items.filter(i => i.name === 'tedorixe').length, 1);
  go(g, 1, 4, 3, 3);
  tick(g, plant.regrow + 1);
  assert.equal(room.localTurn, pickedAt + 1);
  go(g, 2, 6, 2, 3);
  tick(g, plant.regrow - 2);
  assert.equal(plant.count, 0);
  tick(g, 1);
  assert.equal(plant.count, 1);
  assert.ok(pick());
});

test('an accepted V47 harvest keeps its original yield when it is replayed', () => {
  const g = fresh();
  go(g, 2, 6, 2, 3);
  const room = g.dungeon.levels[2].rooms[6];
  const plant = room.stocks.find(s => s.name === 'tedorixe');
  tick(g, 180);
  withLegacyRules(g, 16, () => finish(g, takeAction(resourceActions(g, plant), 'take tedorixe')));
  assert.equal(plant.count, 1);
  assert.equal(plant.growAt, room.localTurn + plant.regrow);
  assert.equal(g.items.filter(i => i.name === 'tedorixe').length, 1);
});

test('real inventory substances go through a powered squeezer, meat wastes charge', () => {
  const g = fresh();
  go(g, 2, 5, 5, 3);
  g.items = [
    { ...newItem('vial'), slot: 'pocket' },
    { name: 'worms', kind: 'small', color: 'deep green', weight: 1, age: 0, keeps: 600, slot: 'hand' },
  ];
  const f = g.dungeon.levels[2].rooms[5].features.find((f) => f.kind === 'squeezer');
  finish(g, takeAction(resourceActions(g, f), 'squeeze worms · liquid · vial'));
  assert.equal(f.battery.charges, 2);
  assert.equal(g.items[0].doses[0].color, 'deep green');
  const meat = newItem('meat');
  takeItem(g, meat);
  finish(g, takeAction(resourceActions(g, f), 'squeeze meat · liquid · floor'));
  assert.equal(f.battery.charges, 1);
  assert.ok(g.items.includes(meat));
  takeAction(inventoryActions(g, g.items[0]), 'drink deep green');
  assert.ok(status(g, 'fed'));
});
test('cold storage and growth only advance on their own level', () => {
  const g = fresh(),
    fridge = g.dungeon.levels[1].rooms[3].features.find((f) => f.kind === 'refrigerator');
  const food = fridge.items[0];
  tick(g, 300);
  assert.equal(fridge.battery.charges, 5);
  assert.equal(food.age, 0);
  go(g, 1, 3, 2, 1);
  tick(g, 250);
  assert.equal(fridge.battery.charges, 4);
  assert.equal(food.age, 0);
  takeAction(resourceActions(g, fridge), 'take battery · 4/8');
  tick(g, 2);
  assert.equal(food.age, 2);
});
test('a pamphlet takes a night and an act consumes love; reading is blocked in the dark', () => {
  const g = fresh(),
    b = book('vital magic', 1);
  takeItem(g, b);
  go(g, 8, 4, 2, 1);
  assert.ok(!inventoryActions(g, b).some((a) => a.label.startsWith('read')));
  // The neighbouring square receives real light from the passage.
  go(g, 8, 4, 1, 1);
  assert.ok(inventoryActions(g, b).some((a) => a.label.startsWith('read')));
  go(g, 0, 0, 2, 2);
  const job = takeAction(inventoryActions(g, b), 'read act 1 · 100');
  assert.equal(g.magic.known.length, 0);
  finish(g, job);
  assert.deepEqual(g.magic.known, ['vital force']);
  const before = g.love;
  finish(g, takeAction(resourceActions(g), 'the vital force · 1 love'));
  assert.equal(g.love, before - 1);
  assert.equal(g.magic.learned['vital force'], 'clear');
});
test('food leaves lasting residue, and flesh heals over time', () => {
  const g = fresh();
  g.hp = 3;
  g.belly = 0;
  const food = newItem('meat', { color: 'red', weight: 5 });
  takeItem(g, food);
  takeAction(inventoryActions(g, food), 'eat meat');
  assert.equal(g.hp, 3);
  assert.equal(g.residue[0], 5);
  assert.equal(g.residueFloor[0], 1);
  assert.ok(attributes(g).includes('impure'));
  applyDose(g, { color: 'flesh', weight: 1 });
  assert.equal(g.hp, 3);
  tick(g, 12);
  assert.ok(g.hp > 3);
  wound(g, 'broken leg', 4);
  assert.equal(revivalCost(g), 2);
});

test('a wounded reader can finish the remaining pages and trade a remembered act for one in hand', () => {
  const g = fresh(),
    b = book('vital magic', 0);
  takeItem(g, b);
  g.magic.known = ['aware gaze', 'secret taste', 'animal step', 'long breath', 'stable bone'];
  g.magic.learned = Object.fromEntries(g.magic.known.map((n) => [n, 'dim']));
  const first = inventoryActions(g, b)
    .find((o) => o.label.startsWith('read act 1 · forget the aware gaze'))
    .run();
  for (let i = 0; i < 37; i++) first.progress();
  const next = inventoryActions(g, b)
    .find((o) => o.label.startsWith('read act 1 · forget the aware gaze'))
    .run();
  assert.equal(next.turns, 63);
  next.complete();
  assert.equal(g.magic.known.length, 5);
  assert.ok(g.magic.known.includes('inner fire'));
  assert.ok(!g.magic.known.includes('aware gaze'));
  const again = inventoryActions(g, b)
    .find((o) => o.label.startsWith('study the inner fire'))
    .run();
  again.complete();
  assert.equal(g.magic.learned['inner fire'], 'clear');
});

test('trauma forms from sustained anguish and persists after the crisis', async () => {
  const { balks } = await import('../astra/resources.js');
  const g = fresh();
  g.mood = 1;
  g.lastFright = 'water';
  tick(g, 12);
  assert.ok(status(g, 'crisis'));
  tick(g, 20);
  assert.equal(g.crises, 1);
  assert.equal(g.nightmares, 3);
  assert.ok(attributes(g).includes('dread [water]'));
  g.effects.swallowed = { left: 5 };
  assert.ok(balks(g, { x: 2, y: 2 }));
  tick(g, 5);
  assert.equal(balks(g, { x: 2, y: 2 }), false);
});

test('ague is hidden before the first bout; herbs cure the condition and residue remains', async () => {
  const { infect } = await import('../astra/resources-conditions.js');
  const { materials } = await import('../astra/resources-matter.js');
  const g = fresh();
  infect(g, 'ague');
  assert.ok(!attributes(g).includes('ague'));
  tick(g, 200);
  assert.ok(attributes(g).includes('shaking'));
  assert.equal(g.illnesses.ague.stage, 0);
  const herb = { ...materials.zinziana };
  takeItem(g, herb);
  takeAction(inventoryActions(g, herb), 'use zinziana');
  assert.equal(g.illnesses.ague, undefined);
  assert.ok(!g.items.includes(herb));
});

test('foul food has a delayed cost and time in clean water dislodges fleas', async () => {
  const { infect } = await import('../astra/resources-conditions.js');
  const g = fresh();
  g.belly = 1.5;
  infect(g, 'surfeit');
  infect(g, 'fleas');
  tick(g, 30);
  assert.ok(g.belly < 0.5);
  assert.ok(attributes(g).includes('queasy'));
  assert.ok(attributes(g).includes('lousy'));
  go(g, 2, 0, 3, 2);
  tick(g, 5);
  assert.equal(g.illnesses.fleas, undefined);
});

test('glass carries mixed essences once, cancellation and steeping keep material properties fixed', async () => {
  const { addDose } = await import('../astra/resources-matter.js'),
    { splashVessel } = await import('../astra/resources.js');
  const g = fresh(),
    it = newItem('flask');
  addDose(it, { color: 'red', weight: 1 });
  addDose(it, { color: 'light blue', weight: 3 });
  assert.equal(it.doses.length, 0);
  addDose(it, { color: 'red', weight: 1 });
  it.stone = { name: 'perpetual stone', color: 'red', kind: 'stone', size: 'tiny' };
  takeItem(g, it);
  assert.equal(splashVessel(g, it, g), true);
  assert.ok(status(g, 'strong'));
  assert.equal(g.effects.strong.power, 3);
  assert.equal(g.effects.strong.left, 300);
  assert.ok(!g.items.includes(it));
  assert.equal(splashVessel(g, it, g), false);
});

test('all thirty-three authored acts have executable targets, a cost and a readout', () => {
  const stages = [0, 1, 2, 3, 4],
    schools = ['vital magic', 'prayer', 'divination'];
  let count = 0;
  for (const school of schools)
    for (const stage of stages)
      for (const name of book(school, stage).acts) {
        const g = fresh();
        go(g, 0, 0, 1, 2);
        const room = g.dungeon.levels[0].rooms[0];
        room.tiles[2 * 7 + 2] = 'shallow water';
        room.stocks = [{ name: 'worms', kind: 'small', x: 1, y: 2, count: 1, capacity: 2 }];
        const animal = {
          kind: 'animal',
          name: 'small dog',
          x: 2,
          y: 2,
          depth: 0,
          room: 0,
          hp: 4,
          maxHp: 4,
          size: 'medium',
          friend: true,
          hostile: true,
          state: 'sleeping',
          color: 'red',
        };
        g.dungeon.levels[0].animals = [animal];
        room.animals = [animal];
        const lord = g.lords[0];
        Object.assign(lord, { depth: 0, room: 0, x: 2, y: 2 });
        g.magic.known = [name];
        g.magic.learned[name] = 'clear';
        g.energy = 8;
        g.love = 30;
        g.awake = 400;
        g.belly = 2;
        g.bleeding = 1;
        g.residue[2] = 5;
        wound(g, 'cut leg', 2);
        g.items = [
          {
            kind: 'small',
            name: 'worms',
            size: 'small',
            color: 'deep green',
            weight: 1,
            meals: 0.25,
            slot: 'hand',
          },
          newItem('vial', { doses: [{ color: 'red', weight: 1 }], slot: 'pack' }),
          newItem('flask', { doses: [{ color: 'flesh', weight: 3 }], slot: 'pack' }),
          newItem('rope', { slot: 'strap' }),
          newItem('rag', { slot: 'pocket' }),
        ];
        const a = resourceActions(g).find((o) => o.label.startsWith('the ' + name + ' · '));
        assert.ok(a, name);
        const job = a.run();
        assert.ok(job.turns >= 1, name);
        job.complete();
        assert.ok(g.love < 30, name);
        const report = takeAction(resourceActions(g), 'acts by heart');
        assert.ok(report.report.lines[0].includes(name));
        count++;
      }
  assert.equal(count, 33);
});

test('the chamber hides circle worms under its chest and poor moths in its closet', () => {
  const g = fresh(),
    r = g.dungeon.levels[0].rooms[0];
  const chest = r.features.find((f) => f.kind === 'chest'),
    closet = r.features.find((f) => f.kind === 'closet');
  go(g, 0, 0, chest.x, chest.y);
  assert.ok(!resourceActions(g, chest).some((a) => a.label.startsWith('inspect ')));
  chest.y++;
  takeAction(resourceActions(g), 'inspect floor');
  takeAction(resourceActions(g), 'gather circle worms');
  const worms = g.items.find((i) => i.name === 'circle worms');
  assert.equal(worms.meals, 0);
  assert.ok(!inventoryActions(g, worms).some((a) => a.label.startsWith('eat')));
  go(g, 0, 0, 3, 2);
  takeAction(resourceActions(g, closet), 'search closet');
  assert.ok(resourceActions(g, closet).some((a) => a.label === 'gather poor moths'));
  g.items = [newItem('torch', { slot: 'hand', lit: true })];
  tick(g, 10);
  assert.ok(!resourceActions(g, closet).some((a) => a.label.includes('moths')));
});
test('keeping still restores breath at the combat rate for a visible hostile lord', () => {
  const g = fresh(),
    lord = g.lords[0];
  go(g, 2, 6, 2, 2);
  const level = g.dungeon.levels[g.depth],
    room = level.rooms[g.room];
  level.animals = [];
  Object.assign(lord, { depth: g.depth, room: g.room, x: 3, y: 2, hp: 10, state: 'awake', hostile: true });
  room.lights.push({ kind: 'lantern', x: g.x, y: g.y, radius: 5 });
  Object.assign(g, { energy: 2, stillTurns: 0, belly: 1 });
  tick(g, 11);
  assert.equal(g.energy, 2);
  tick(g, 1);
  assert.equal(g.energy, 3);
  lord.room = 3;
  tick(g, 3);
  assert.equal(g.energy, 4);
});

test('cut feet come from a step onto bare dirt; waits, grass, bridges, tiles and sound sneakers protect', () => {
  const g = fresh();
  const sneaker = newItem('sneakers', { slot: 'worn' });
  g.feetRng = makeRng(35);
  assert.equal(tread(g), false);
  go(g, 1, 4, 2, 2);
  assert.equal(tread(g), false);
  go(g, 1, 4, 2, 3);
  const room = g.dungeon.levels[1].rooms[4];
  room.features.push({ kind: 'bridge', x: 2, y: 3 });
  assert.equal(tread(g), false);
  room.features.pop();
  g.items.push(sneaker);
  assert.equal(tread(g), false);
  for (let i = 0; i < 10; i++) act(g, { type: 'wait' });
  assert.equal(g.feetRng.s, 35);
  sneaker.wear = 3;
  act(g, { type: 'move', dir: 'e' });
  assert.ok(g.log.some((line) => line.text === TEXT.affliction.gotFeet));
  const foot = g.injuries.find((w) => w.name === TEXT.affliction.feet);
  assert.equal(foot?.grade, 1);
  assert.equal(g.bleeding, 0);
  const delays = [];
  for (let i = 0; i < 3; i++) {
    tread(g);
    delays.push(stepTime(g));
  }
  assert.deepEqual(delays.sort(), [1, 1, 2]);
  tick(g, 150);
  assert.ok(!g.injuries.includes(foot));
  assert.ok(g.log.some((line) => line.text === TEXT.affliction.healsFeet));
});

test('a continuous fume renews poison without resetting damage, and a worn filter wears out', () => {
  const g = fresh();
  go(g, 9, 5, 2, 2);
  const room = g.dungeon.levels[9].rooms[5];
  const mask = newItem('gas mask', { slot: 'worn', filter: 3 });
  g.items.push(mask);
  room.gas.fume = 8;
  act(g, { type: 'wait' });
  assert.equal(mask.filter, 2);
  assert.ok(!status(g, 'poisoned'));
  assert.equal(filtersAir(g), true);
  g.items = [];
  for (let i = 0; i < 27; i++) act(g, { type: 'wait' });
  assert.ok(g.hp <= 8);
  assert.ok(g.log.some((line) => line.text === '[poison, −1 hp]'));
  assert.ok(attributes(g).includes('poisoned'));
  assert.ok(mask.filter > 0);
  g.items.push(mask);
  mask.filter = 0;
  assert.ok(describeItem(g, mask).includes('spent filter'));
  const filtration = [filtersAir(g)];
  act(g, { type: 'wait' });
  filtration.push(filtersAir(g));
  assert.deepEqual(filtration.sort(), [false, true]);
});

test('a player sees blood loss, dresses it from the item page, and then recovers by resting', () => {
  const g = fresh();
  g.turn = 29;
  g.bleeding = 1;
  const bandage = newItem('bandage', { slot: 'hand' });
  g.items.push(bandage);
  act(g, { type: 'wait' });
  assert.equal(g.hp, 9);
  assert.equal(g.log.at(-1).text, '[blood loss, −1 hp]');
  act(g, { type: 'menu', id: 'inv' });
  for (const label of ['bandage', 'stop the bleeding']) {
    const index = view(g).event.options.findIndex((o) => o.label === label);
    assert.ok(index >= 0, label);
    act(g, { type: 'choose', index });
  }
  assert.equal(g.turn, 35);
  assert.equal(g.bleeding, 0);
  assert.ok(!g.items.includes(bandage));
  assert.equal(g.log.at(-1).text, '[the bleeding stops]');
  for (let i = 0; i < 10; i++) act(g, { type: 'wait' });
  assert.equal(g.hp, 10);
});

test('one hunger warning per crossing, a partly eaten meal, and an extinguished torch are visible', () => {
  const g = fresh();
  g.belly = 0.502;
  g.hp = 7;
  const torch = newItem('torch', { slot: 'hand', lit: true, fuel: 2 });
  const bread = newItem('bread', { slot: 'pocket' });
  g.items.push(torch, bread);
  for (let i = 0; i < 5; i++) act(g, { type: 'wait' });
  assert.equal(g.log.filter((l) => l.text === '[you are hungry]').length, 1);
  assert.ok(g.log.some((l) => l.text === TEXT.log.torchOut));
  assert.equal(torch.lit, false);
  takeAction(inventoryActions(g, bread), 'eat bread');
  assert.equal(g.hp, 7);
  assert.ok(g.belly > 1);
  assert.ok(describeItem(g, bread).includes('partly eaten'));
  assert.equal(g.log.at(-1).text, '[you eat the bread]');
  g.belly = 0.002;
  for (let i = 0; i < 251; i++) act(g, { type: 'wait' });
  assert.equal(g.vigourLost, 1);
  assert.ok(g.log.some((l) => l.text === '[you are starving]'));
  assert.ok(g.log.some((l) => l.text === '[you are weakened]'));
});

test('setting a limb uses the selected stick and preserves unrelated sticks', () => {
  const g = fresh();
  const tape = newItem('tape', { slot: 'pocket' }),
    staff = newItem('staff', { slot: 'hand' }),
    torch = newItem('torch', { slot: 'holster' });
  g.items.push(tape, staff, torch);
  wound(g, 'broken leg', 3);
  finish(g, takeAction(inventoryActions(g, tape), 'set broken leg · staff'));
  assert.ok(!g.items.includes(staff));
  assert.ok(g.items.includes(torch));
  assert.ok(attributes(g).includes('broken bone [set]'));
  assert.equal(tape.uses, 3);
});

test('the healing machine stops blood loss in time to complete its fifty-turn treatment', () => {
  const g = fresh();
  go(g, 9, 5, 2, 2);
  const machine = g.dungeon.levels[9].rooms[5].features.find((f) => f.kind === 'healingMachine');
  machine.battery = newItem('battery', { charges: 3 });
  g.hp = 3;
  g.bleeding = 1;
  g.blood = 2;
  wound(g, 'cut arm', 2);
  const arm = g.injuries[0];
  arm.festering = true;
  g.illnesses['wound-fever'] = { age: 0, stage: 0, washed: 0 };
  act(g, { type: 'travel', x: machine.x, y: machine.y });
  const index = view(g).event.options.findIndex((o) => o.label === 'treat cut arm · 3 charges');
  assert.ok(index >= 0);
  const result = act(g, { type: 'choose', index });
  assert.ok(!result.some((e) => e.type === 'death'));
  assert.equal(g.hp, g.maxHp);
  assert.equal(g.blood, 1);
  assert.equal(g.bleeding, 0);
  assert.equal(machine.battery.charges, 0);
  assert.ok(!g.illnesses['wound-fever']);
  assert.ok(!g.injuries.includes(arm));
});

test('a cold wall lantern cannot light a torch; swimming puts it out and a lamp can be refilled', () => {
  const g = fresh(),
    room = g.dungeon.levels[0].rooms[0],
    torch = newItem('torch', { slot: 'hand' });
  g.items = [torch];
  for (const lamp of room.lights) lamp.radius = 0;
  Object.assign(g, { x: 1, y: room.lanterns[0].y });
  assert.ok(!resourceActions(g).some((a) => a.label === 'light torch'));
  const matches = newItem('matches', { slot: 'pocket' });
  g.items.push(matches);
  takeAction(resourceActions(g), 'light torch');
  assert.equal(matches.uses, 9);
  assert.equal(torch.lit, true);
  go(g, 6, 6, 3, 3);
  const water = g.dungeon.levels[6].rooms[6];
  water.tiles[24] = 'deep water';
  const bridge = { kind: 'bridge', x: 3, y: 3 };
  water.features.push(bridge);
  tick(g, 1);
  assert.equal(torch.lit, true);
  water.features.splice(water.features.indexOf(bridge), 1);
  tick(g, 1);
  assert.equal(torch.lit, false);
  assert.ok(describeItem(g, torch).includes('wet'));
  assert.equal(matches.wear, 3);
  assert.equal(matches.uses, 9);
  go(g, 0, 0, 1, 2);
  g.items.push(newItem('matches', { slot: 'pocket' }));
  tick(g, 59);
  assert.ok(!resourceActions(g).some((a) => a.label === 'light torch'));
  tick(g, 1);
  takeAction(resourceActions(g), 'light torch');
  const oil = newItem('lamp oil', { slot: 'pocket' }),
    lamp = newItem('safety lamp', { slot: 'holster', fuel: 1 });
  g.items.push(oil, lamp);
  finish(g, takeAction(inventoryActions(g, oil), 'fill safety lamp'));
  assert.equal(oil.uses, 1);
  assert.equal(lamp.fuel, 400);
});

test('the starting dagger and a shirt provide two real dressings even when both hands and pockets are occupied', () => {
  const g = fresh(),
    shirt = newItem('shirt', { slot: 'worn', pockets: 1 }),
    dagger = newItem('dagger', { slot: 'hand' }),
    key = newItem('golden key', { slot: 'pocket' });
  g.items = [shirt, dagger, key];
  takeAction(inventoryActions(g, shirt), 'cut into rags');
  const loose = g.dungeon.levels[0].rooms[0].features.filter((f) => f.kind === 'item').map((f) => f.item);
  assert.equal(shirt.wear, 3);
  assert.ok(loose.includes(key));
  assert.deepEqual(
    loose.filter((i) => i.name === 'rag').map((i) => i.uses),
    [1, 1],
  );
  assert.ok(!inventoryActions(g, shirt).some((a) => a.label === 'cut into rags'));
});

test('attributes lead with what is ending the player, and order the injuries by severity', async () => {
  const { effectiveWill } = await import('../astra/resources.js');
  const g = fresh();
  assert.equal(effectiveWill(g), 11);
  g.belly = 0;
  g.love = 0;
  g.awake = 1300;
  g.blood = 2;
  g.bleeding = 1;
  g.breathless = true;
  g.effects.poisoned = { left: 50, power: 1 };
  g.residue[0] = 16;
  g.dungeon.levels[0].rooms[0].tiles[g.y * 7 + g.x] = 'fire';
  wound(g, 'scratched foot');
  wound(g, 'broken head', 3);
  g.illnesses.fleas = { age: 20, washed: 0, stage: 0 };
  g.vigourLost = 1;
  g.dreads.water = { grade: 1 };
  const values = attributes(g);
  assert.deepEqual(values.slice(2, 10), [
    'empty',
    'bleeding',
    'choking',
    'burning',
    'poisoned',
    'putrid',
    'starving',
    'weakened',
  ]);
  assert.ok(values.indexOf('broken head') < values.indexOf('scratched foot'));
  assert.ok(values.indexOf('lousy') > values.indexOf('scratched foot'));
  assert.ok(values.indexOf('pale') > values.indexOf('lousy'));
  assert.ok(values.indexOf('dread [water]') > values.indexOf('pale'));
  assert.equal(effectiveWill(g), 3);
  g.effects.resolute = { left: 25, power: 3 };
  assert.equal(effectiveWill(g), 6);
});

test('inspecting food or a dressing explains why the player cannot use it', () => {
  const g = fresh(),
    food = newItem('bread'),
    bandage = newItem('bandage');
  g.belly = 2;
  assert.ok(describeItem(g, food).includes('[you are full]'));
  const beast = g.dungeon.levels[1].animals.find((a) => a.name === 'hare');
  go(g, 1, beast.room, beast.x - 1, beast.y);
  Object.assign(beast, { hostile: true, state: 'hostile', awakeAt: 0 });
  g.belly = 1;
  g.bleeding = 1;
  assert.ok(describeItem(g, food).some((l) => l.includes('cannot eat')));
  assert.ok(describeItem(g, bandage).some((l) => l.includes('quiet moment')));
});

test('an empty or weak healing machine explains the missing three charges at its fixture page', () => {
  const g = fresh(),
    room = g.dungeon.levels[9].rooms[5],
    machine = room.features.find((f) => f.kind === 'healingMachine');
  go(g, 9, 5, machine.x, machine.y + 1);
  g.hp = 3;
  act(g, { type: 'travel', x: machine.x, y: machine.y });
  const page = () => view(g).event.lines.map((line) => line.text);
  assert.ok(page().includes('empty battery socket'));
  assert.ok(page().includes('a treatment takes 3 charges'));
  machine.battery = newItem('battery', { charges: 1 });
  assert.ok(!page().includes('empty battery socket'));
  assert.ok(page().includes('a treatment takes 3 charges'));
  machine.battery.charges = 3;
  assert.ok(view(g).event.options.some((o) => o.label.startsWith('treat')));
});

test('water poured from the pot douses the Lantern and a strong splash withers the Tree', async () => {
  const { splashVessel } = await import('../astra/resources.js');
  const g = fresh(),
    lantern = g.lords.find((l) => l.id === 7),
    tree = g.lords.find((l) => l.id === 9),
    pot = newItem('pot', { water: true }),
    flask = newItem('flask', { doses: [{ color: 'light yellow', weight: 8 }] });
  go(g, lantern.depth, lantern.room, lantern.x - 1, lantern.y);
  takeItem(g, pot);
  takeAction(inventoryActions(g, pot), 'pour water on ' + lantern.name);
  assert.equal(lantern.heldUntil, g.turn + 50);
  assert.equal(lantern.heldBy, 'doused');
  assert.ok(!pot.water);
  assert.ok(g.items.includes(pot));
  go(g, tree.depth, tree.room, tree.x - 1, tree.y);
  g.items = [];
  takeItem(g, flask);
  assert.ok(splashVessel(g, flask, tree));
  assert.equal(tree.heldBy, 'withered');
  assert.equal(tree.taint, 16);
});

test('pouring onto the floor empties the bottle and lets a smaller vessel draw each remaining dose', () => {
  const g = fresh(),
    bottle = newItem('bottle', {
      doses: [
        { color: 'light green', weight: 3 },
        { color: 'red', weight: 1 },
      ],
    }),
    vial = newItem('vial');
  for (const item of [newItem('pants'), newItem('rope'), bottle, vial]) takeItem(g, item);
  takeAction(inventoryActions(g, bottle), 'pour out');
  assert.deepEqual(bottle.doses, []);
  const room = g.dungeon.levels[g.depth].rooms[g.room];
  const pool = room.features.find((f) => f.kind === 'pool');
  assert.deepEqual([pool.x, pool.y], [g.x, g.y]);
  takeAction(inventoryActions(g, vial), 'fill here');
  assert.equal(vial.doses[0].color, 'light green');
  assert.equal(pool.name, 'red essence');
  assert.ok(!inventoryActions(g, vial).some((a) => a.label === 'fill here'));
  takeAction(inventoryActions(g, vial), 'drink light green');
  assert.ok(status(g, 'vigorous'));
  takeAction(resourceActions(g, pool), 'fill vial');
  assert.equal(vial.doses[0].color, 'red');
  assert.ok(!room.features.includes(pool));
});

test('glass that misses leaves a dose on the ground until the first step or the hundredth local turn', async () => {
  const { splashVessel } = await import('../astra/resources.js');
  const g = fresh(),
    room = g.dungeon.levels[0].rooms[0],
    ground = { x: 2, y: 3 };
  function miss() {
    const it = newItem('vial', { doses: [{ color: 'red', weight: 1 }] });
    takeItem(g, it);
    return splashVessel(g, it, ground);
  }
  assert.ok(miss());
  assert.ok(room.features.some((f) => f.kind === 'pool'));
  act(g, { type: 'travel', ...ground });
  while (g.going) act(g, { type: 'continue' });
  if (g.page) {
    const index = view(g).event.options.findIndex((option) => option.label === 'step here');
    assert.ok(index >= 0);
    act(g, { type: 'choose', index });
  }
  assert.ok(status(g, 'strong'));
  assert.ok(!room.features.some((f) => f.kind === 'pool'));
  go(g, 0, 0, 1, 2);
  assert.ok(miss());
  tick(g, 99);
  assert.ok(room.features.some((f) => f.kind === 'pool'));
  tick(g, 1);
  assert.ok(!room.features.some((f) => f.kind === 'pool'));
});

test('excess flesh hides HP, suspends a limp and mending, and stops crystal love until violet clears it', () => {
  const g = fresh();
  g.hp = 5;
  wound(g, 'sprained ankle', 2);
  wound(g, 'cracked rib', 2);
  const leg = g.injuries[0];
  assert.equal(stepTime(g), 2);
  for (let n = 0; n < 4; n++) applyDose(g, { color: 'flesh', weight: 5 });
  assert.ok(status(g, 'repressed'));
  assert.ok(!status(g, 'healing'));
  assert.equal(g.hp, 5);
  assert.equal(view(g).stats.hp, null);
  act(g, { type: 'menu', id: 'psy' });
  assert.ok(view(g).event.lines.some((line) => line.text === 'hp ??'));
  act(g, { type: 'back' });
  assert.equal(stepTime(g), 1);
  const before = leg.remaining;
  g.energy = 1;
  tick(g, 3);
  assert.equal(leg.remaining, before);
  assert.equal(g.energy, 2);
  go(g, 4, 2, 4, 3);
  const room = g.dungeon.levels[g.depth].rooms[g.room];
  const crystal = room.features.find((f) => f.kind === 'crystal');
  const love = g.love;
  takeAction(environmentActions(g, crystal), 'break crystal');
  assert.equal(g.love, love);
  assert.ok(!room.features.includes(crystal));
  assert.match(g.log.at(-1).text, /no love reaches/);
  applyDose(g, { color: 'violet', weight: 1 });
  assert.ok(!status(g, 'repressed'));
  assert.equal(view(g).stats.hp, g.hp);
  assert.equal(stepTime(g), 2);
  tick(g, 1);
  assert.ok(leg.remaining < before);
});
