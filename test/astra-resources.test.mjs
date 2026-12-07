import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame } from '../astra/game.js';
import {
  resourceActions,
  inventoryActions,
  tickBody,
  takeItem,
  attributes,
  wound,
  revivalCost,
  status,
} from '../astra/resources.js';
import { book } from '../astra/resources-magic.js';
import { newItem } from '../astra/resources-catalog.js';
import { applyDose } from '../astra/resources-matter.js';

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
  go(g, 8, 4, 1, 1);
  assert.ok(!inventoryActions(g, b).some((a) => a.label.startsWith('read')));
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
