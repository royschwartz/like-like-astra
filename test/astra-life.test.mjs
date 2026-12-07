import assert from 'node:assert/strict';
import test from 'node:test';
import { makeDungeon, stepEnvironment } from '../astra/world.js';
import { initBody } from '../astra/resources-body.js';
import { populateResources } from '../astra/resources-deal.js';
import { newItem } from '../astra/resources-catalog.js';
import { recognizeNearby } from '../astra/life-watch.js';
import { splashVessel } from '../astra/resources.js';
import { tickLords, treeAtPassage } from '../astra/life-domain.js';
import { entitiesAt, lifeActions, observeEntity, populateLife, strike, tickLife } from '../astra/life.js';
import { withLegacyRules } from '../astra/save-legacy.js';

function game(seed = 27) {
  const g = {
    dungeon: makeDungeon(seed),
    depth: 0,
    room: 0,
    x: 1,
    y: 2,
    seed,
    turn: 0,
    items: [],
    logLine() {},
  };
  initBody(g);
  populateLife(g);
  populateResources(g);
  return g;
}
const near = (g, e) => Object.assign(g, { depth: e.depth, room: e.room, x: e.x - 1, y: e.y });

function faceToad(g) {
  const toad = g.dungeon.levels[1].animals.find(a => a.species === 1);
  near(g, toad);
  Object.assign(toad, { state: 'hostile', hostile: true, hit: 100, blow: 1, energy: 8 });
  return toad;
}

test('a surviving toad hit can ruin the worn belt and leave its physical torch on the ground', () => {
  const g = game(3);
  faceToad(g);
  const belt = newItem('belt + holster', { slot: 'worn', wear: 2 });
  const spear = newItem('wooden spear', { slot: 'hand' });
  const torch = newItem('torch', { slot: 'holster', gainKey: 'the-bedroom-torch' });
  g.items.push(belt, spear, torch);
  withLegacyRules(g, 18, () => tickLife(g, []));
  assert.equal(g.hp, 9);
  assert.equal(belt.wear, 2);
  assert.equal(torch.slot, 'holster');
  assert.equal(g.wearRng, undefined);

  tickLife(g, []);
  assert.equal(g.hp, 8);
  assert.equal(belt.wear, 3);
  assert.deepEqual(g.items, [belt, spear]);
  assert.equal(belt.slot, 'worn');
  const landing = g.dungeon.levels[g.depth].rooms[g.room].features.find(f => f.item === torch);
  assert.deepEqual([landing.x, landing.y, torch.gainKey], [g.x, g.y, 'the-bedroom-torch']);
});

test('missed, warded, blocked and fatal blows leave the ordinary clothing wear roll for a later hit', () => {
  for (const outcome of ['missed', 'warded', 'blocked', 'fatal']) {
    const g = game(3);
    const toad = faceToad(g);
    const pants = newItem('pants', { slot: 'worn' });
    g.items.push(pants);
    if (outcome === 'missed') toad.hit = 0;
    if (outcome === 'warded') g.effects.luck = { power: 1, left: 2 };
    if (outcome === 'blocked') g.items.push(newItem('jacket', { slot: 'worn', cover: 100 }));
    if (outcome === 'fatal') g.hp = 1;
    const events = [];
    tickLife(g, events);
    const blow = events.find(e => e.type === 'attack');
    assert.ok(blow, outcome);
    assert.equal(blow.hit, outcome === 'fatal', outcome);
    if (outcome === 'blocked') assert.equal(blow.blockedBy, 'jacket');
    assert.equal(g.hp, outcome === 'fatal' ? 0 : 10, outcome);
    assert.equal(pants.wear, 0, outcome);
    assert.equal(g.wearRng, undefined, outcome);
  }
});

test('a lord wears clothing only if the player survives both the blow and its love drain', () => {
  for (const love of [1, 10]) {
    const g = game(3);
    const lord = g.lords.find(l => l.id === 9);
    near(g, lord);
    g.turn = 1;
    g.love = love;
    const pants = newItem('pants', { slot: 'worn' });
    g.items.push(pants);
    Object.assign(lord, { state: 'roused', hit: 100, blow: 1 });
    const events = [];
    tickLords(g, events);
    assert.ok(events.some(e => e.type === 'attack' && e.hit));
    assert.equal(g.love, love - 1);
    assert.equal(g.hp, love === 1 ? 0 : 9);
    assert.equal(pants.wear, love === 1 ? 0 : 1);
  }
});

test('The authored inhabitants and three temple footprints are independent of the seed', () => {
  const a = game(),
    b = game(867);
  const homes = (g) =>
    g.dungeon.levels.slice(1).flatMap((l) => l.animals.map((e) => [e.name, e.depth, e.home]));
  assert.deepEqual(homes(a), homes(b));
  assert.equal(new Set(homes(a).map((e) => e[0])).size >= 35, true);
  assert.deepEqual(
    a.lords.map((l) => [l.id, l.depth, l.room]),
    [
      [7, 11, 2],
      [11, 11, 6],
      [9, 12, 8],
    ],
  );
  for (const l of a.lords) {
    near(a, l);
    for (let dy = 0; dy < l.height; dy++)
      for (let dx = 0; dx < l.width; dx++) assert.ok(entitiesAt(a, l.x + dx, l.y + dy).includes(l));
  }
});

test('The golden key stays in the toad until it fits in the player inventory', () => {
  const g = game(),
    level = g.dungeon.levels[1],
    toad = level.animals.find((a) => a.species === 1);
  near(g, toad);
  g.items = [newItem('torch', { slot: 'hand' })];
  strike(g, toad, newItem('dagger', { damage: 20 }));
  assert.equal(toad.state, 'dead');
  assert.equal(g.love, 12);
  let take = () => lifeActions(g, toad).find((a) => a.label === 'take golden key');
  assert.equal(take().run(), 0);
  g.items = [];
  assert.equal(take().run(), 1);
  assert.equal(take(), undefined);
  assert.equal(g.items[0].name, 'golden key');
  assert.ok(level.lifeRatio < 1);
});

test('An inactive level freezes, the active one feeds, and its killed animals stay dead', () => {
  const g = game(),
    a = g.dungeon.levels[1],
    b = g.dungeon.levels[2];
  const old = structuredClone(b.animals);
  Object.assign(g, { depth: 1, room: 4, x: 3, y: 4 });
  const stock = a.rooms[1].stocks.find((s) => s.name === 'worms');
  const firstMeal = a.animals[0].awakeAt;
  for (let i = 0; i < firstMeal + 2; i++) {
    g.turn++;
    tickLife(g);
  }
  assert.ok(stock.count < stock.capacity);
  assert.deepEqual(b.animals, old);
  const toad = a.animals[0];
  near(g, toad);
  strike(g, toad, newItem('dagger', { damage: 20 }));
  for (let i = 0; i < 350; i++) {
    g.turn++;
    tickLife(g);
  }
  assert.equal(toad.hp, 0);
  assert.equal(a.animals.length, 5);
});

test('Only unbroken magic weapons damage lords, elemental colour changes harm, and crowns persist', () => {
  const g = game();
  const log = [];
  g.logLine = (line) => { log.push(line); };
  for (const l of g.lords) {
    near(g, l);
    l.held = 50;
    const hp = l.hp;
    strike(g, l, newItem('dagger', { damage: 100 }));
    assert.equal(l.hp, hp);
    strike(g, l, newItem('deep green staff', { damage: 100, wear: 3 }));
    assert.equal(l.hp, hp);
    strike(g, l, newItem('deep green staff', { damage: 4, color: l.color }));
    assert.equal(l.hp, hp - 2);
    strike(g, l, newItem('deep green staff', { damage: 4, color: l.bane }));
    assert.equal(l.hp, hp - 10);
    const blade = newItem('deep green staff', { damage: 100, color: l.bane });
    strike(g, l, blade);
    assert.equal(g.crowns[l.slot], true);
    const love = g.love;
    strike(g, l, blade);
    assert.equal(love, g.love);
  }
  assert.deepEqual(g.crowns, [true, true, true]);
  assert.equal(log.filter((line) => line === 'the great door opens').length, 1);
  assert.equal(g.items.length, 0);
  assert.ok(g.dungeon.levels[12].healthy);
});

test('Trading and finding the Guide’s goods draws from the same finite load', () => {
  const g = game(),
    guide = g.lords.find((l) => l.id === 11);
  near(g, guide);
  const trade = lifeActions(g, guide).find((a) => a.label === 'take battery · 6 love');
  assert.equal(trade.run(), 1);
  assert.equal(g.love, 4);
  assert.equal(g.items[0].charges, 6);
  assert.equal(
    lifeActions(g, guide).some((a) => a.label.includes('take battery')),
    false,
  );
  guide.held = 3;
  strike(g, guide, newItem('flesh mace', { damage: 100 }));
  const goods = g.dungeon.levels[11].rooms[6].features.find((f) => f.kind === 'lordRemains').items;
  assert.ok(goods.some((i) => i.name === 'bread' && i.meals === 2));
  assert.ok(goods.some((i) => i.name === 'rope' && i.uses === 8));
  assert.ok(goods.some((i) => i.name === 'marrow' && i.meals === 3));
  assert.ok(!goods.some((i) => i.name === 'battery'));
});

test('Playing earns an otter’s trust; a fish it gives you is taken from the water', () => {
  const g = game(),
    level = g.dungeon.levels[5],
    otter = level.animals.find((a) => a.species === 51);
  const log = [];
  g.logLine = (line) => log.push(line);
  near(g, otter);
  assert.ok(!lifeActions(g, otter).some((a) => a.label === 'play'));
  lifeActions(g, otter)
    .find((a) => a.label === 'wake')
    .run();
  for (let i = 0; i < 3; i++) {
    const play = lifeActions(g, otter).find((a) => a.label === 'play');
    assert.ok(play);
    play.run();
    assert.ok(!lifeActions(g, otter).some((a) => a.label === 'play'));
    level.lifeTurn += 20;
  }
  assert.equal(otter.friend, true);
  assert.equal(log.filter((line) => line === 'you play with the otter').length, 3);
  assert.equal(log.filter((line) => line === 'otter, friendly').length, 1);
  const stock = { name: 'fish', kind: 'small', count: 1, capacity: 1, x: otter.x, y: otter.y };
  level.rooms[otter.room].stocks = [stock];
  assert.equal(
    lifeActions(g, otter)
      .find((a) => a.label === 'take fish')
      .run(),
    3,
  );
  assert.equal(stock.count, 0);
  assert.equal(g.items[0].name, 'fish');
  assert.ok(!lifeActions(g, otter).some((a) => a.label === 'take fish'));
});

test('A coat is consumed on contact, a trap releases its animal, and blunt force can spare it', () => {
  const g = game(),
    toad = g.dungeon.levels[1].animals[0];
  near(g, toad);
  toad.taint = 7;
  const coat = newItem('dagger', { damage: 1, coat: { color: 'light blue', weight: 2, uses: 1 } });
  strike(g, toad, coat);
  assert.equal(toad.held, 10);
  assert.ok(!coat.coat);
  const trap = newItem('jaw trap', { slot: 'hand' });
  g.items = [trap];
  lifeActions(g, toad)
    .find((a) => a.label === 'set jaw trap')
    .run();
  assert.equal(toad.trap, trap);
  assert.equal(g.items.length, 0);
  lifeActions(g, toad)
    .find((a) => a.label === 'free golden toad')
    .run();
  assert.ok(!toad.trap && toad.hp > 0);
  strike(g, toad, newItem('club', { damage: 20 }));
  assert.equal(toad.state, 'knocked out');
  assert.ok(toad.hp > 0);
  assert.ok(g.dungeon.levels[1].rooms[toad.room].features.some((f) => f.item === trap));
});

test('The Lantern’s beam gives sight, then dryness, and a dose of water douses its light', () => {
  const g = game(),
    lord = g.lords.find((l) => l.id === 7);
  near(g, lord);
  lord.state = 'awake';
  g.love = 80;
  for (let i = 0; i < 21; i++) {
    g.turn++;
    tickLife(g);
  }
  assert.ok(g.effects.aware && g.effects.dry);
  const jar = newItem('jar', { slot: 'hand', doses: [{ color: 'light blue', weight: 1 }] });
  g.items = [jar];
  lifeActions(g, lord)
    .find((a) => a.label === 'douse the lantern')
    .run();
  g.turn++;
  tickLife(g);
  assert.equal(jar.doses.length, 0);
  assert.ok(
    !g.dungeon.levels[11].rooms[2].lights.some(
      (l) => l.kind === 'creature' && l.x === lord.x && l.y === lord.y,
    ),
  );
});

test('Liquids reach either square of the Lantern, and drought slackens the roots without harming the Tree', () => {
  const g = game(),
    [lantern, , tree] = g.lords;
  near(g, lantern);
  const jar = newItem('jar', { slot: 'hand', doses: [{ color: 'light blue', weight: 1 }] });
  g.items = [jar];
  assert.ok(splashVessel(g, jar, { x: lantern.x, y: lantern.y + 1 }));
  assert.equal(lantern.heldUntil, g.turn + 50);
  assert.ok(!g.items.includes(jar));
  assert.equal(lantern.hp, lantern.maxHp);
  near(g, tree);
  assert.equal(treeAtPassage(g, 'w'), tree);
  const dry = newItem('jar', {
    slot: 'hand',
    doses: [
      { color: 'light yellow', weight: 5 },
      { color: 'light yellow', weight: 5 },
    ],
  });
  g.items = [dry];
  assert.ok(splashVessel(g, dry, { x: tree.x + 1, y: tree.y + 1 }));
  assert.equal(tree.heldBy, 'withered');
  assert.equal(treeAtPassage(g, 'w'), null);
  assert.equal(tree.hp, tree.maxHp);
});

test('A ranged bane strike uses the poor weapon’s remaining physical damage', () => {
  const g = game(),
    guide = g.lords[1];
  near(g, guide);
  strike(g, guide, newItem('flesh mace', { damage: 4, wear: 2 }), { ranged: true });
  assert.equal(guide.hp, guide.maxHp - 4);
});

test('A weapon which breaks striking a lord reports its condition before another blow', () => {
  const g = game(),
    guide = g.lords[1],
    mace = newItem('flesh mace', { wear: 2 }),
    log = [];
  g.logLine = (line) => log.push(line);
  near(g, guide);
  guide.held = 3;
  g.lordRng.s = 7;
  strike(g, guide, mace);
  assert.equal(mace.wear, 3);
  assert.ok(log.includes('[the flesh mace is broken]'));
  const health = guide.hp;
  strike(g, guide, mace);
  assert.equal(guide.hp, health);
});

test('A clear vertical gaze warns once as a lord commits to entering the level', () => {
  for (const clouded of [false, true]) {
    const g = game(),
      tree = g.lords[2],
      log = [];
    Object.assign(g, { depth: 11, room: 4, x: 1, y: 1, turn: 4, mood: 0.1 });
    Object.assign(tree, { state: 'roused', hostile: true });
    g.effects['vertical gaze'] = { left: 300, power: 1 };
    g.magic = { verticalClouded: clouded };
    g.logLine = (line) => log.push(line);
    tickLords(g, []);
    assert.equal(tree.jump?.depth, 11);
    g.turn++;
    tickLords(g, []);
    assert.equal(log.filter((line) => line === 'a sign gathers on this level').length, clouded ? 0 : 1);
    assert.ok(Math.abs(g.mood - (clouded ? 0.1 : 0.35)) < 1e-8);
  }
});

test('an injured phoenix burns the surrounding ground, leaves ash and worms, and stays dead', () => {
  const g = game();
  const level = g.dungeon.levels[9];
  const bird = level.animals.find((e) => e.species === 25);
  const room = level.rooms[bird.room],
    i = bird.y * 7 + bird.x;
  near(g, bird);
  assert.ok(!lifeActions(g, bird).some((o) => o.label.startsWith('feed ')));
  strike(g, bird, newItem('dagger', { damage: 4 }));
  assert.equal(bird.hp, 0);
  assert.equal(room.fire[i], 20);
  assert.ok(!room.features.some((f) => f.kind === 'carcass' && f.species === 25));
  for (let t = 0; t < 321; t++) {
    g.turn++;
    stepEnvironment(level, g.dungeon);
    tickLife(g);
  }
  assert.equal(room.tiles[i], 'ash');
  assert.ok(
    room.stocks.some((s) => s.x === bird.x && s.y === bird.y && s.name === 'worms' && s.capacity === 2),
  );
  assert.equal(bird.hp, 0);
});

test('ranged contact uses the impact already rolled, respects weapon condition, and clears no extra durability', () => {
  const g = game(),
    toad = g.dungeon.levels[1].animals[0];
  near(g, toad);
  toad.state = 'awake';
  toad.cover = 100;
  const blade = newItem('dagger', { damage: 5, wear: 2 });
  const hp = toad.hp;
  strike(g, toad, blade);
  assert.equal(toad.hp, hp);
  strike(g, toad, blade, { ranged: true });
  assert.equal(toad.hp, hp - 3);
  assert.equal(blade.wear, 2);
});

test('watching cycles the gravest visible conditions without changing the animal and remembers its name', () => {
  const g = game(),
    level = g.dungeon.levels[5];
  const otter = level.animals.find((e) => e.species === 51);
  near(g, otter);
  otter.hp--;
  otter.vigour = -1;
  const creature = structuredClone(otter);
  const ground = level.rooms[otter.room].tiles[otter.y * 7 + otter.x];
  assert.equal(observeEntity(g, otter), 'wounded animal, sleeping, ' + ground);
  assert.equal(observeEntity(g, otter), 'weakened animal, sleeping, ' + ground);
  assert.deepEqual(otter, creature);
  observeEntity(g, otter, { opened: true });
  assert.match(observeEntity(g, otter), /otter, sleeping, /);
  assert.deepEqual(otter, creature);

  const bird = level.animals.find((e) => e.species === 16),
    i = bird.y * 7 + bird.x;
  near(g, bird);
  const seen = Array(49).fill(false),
    lit = Array(49).fill(false);
  seen[i] = true;
  recognizeNearby(g, level.rooms[bird.room], seen, lit);
  assert.match(observeEntity(g, bird), /^bird, /);
  lit[i] = true;
  recognizeNearby(g, level.rooms[bird.room], seen, lit);
  assert.match(observeEntity(g, bird), /^bird of the branch, /);
});

test('a little king needs an awake clear gaze on lit ground; its poison cannot travel back from a throw', () => {
  const g = game(),
    level = g.dungeon.levels[12];
  const king = level.animals.find((e) => e.species === 65),
    room = level.rooms[king.room];
  near(g, king);
  room.tiles = room.tiles.map((_, i) => (i % 7 === 0 || i % 7 === 6 || i < 7 || i >= 42 ? 'wall' : 'dirt'));
  room.lights = [{ x: 5, y: 1, radius: 1 }];
  const step = () => {
    g.turn++;
    tickLife(g);
  };
  const hp = g.hp;
  step();
  assert.equal(g.hp, hp, 'asleep');
  king.awakeAt = 0;
  king.state = 'awake';
  step();
  assert.equal(g.hp, hp, 'a lamp across the room leaves you in darkness');
  Object.assign(king, { x: 3, y: 4 });
  room.lights[0] = { x: g.x, y: g.y, radius: 1 };
  step();
  assert.equal(g.hp, hp - 3);
  assert.equal(king.state, 'looking');
  room.tiles[king.y * 7 + king.x] = 'water';
  step();
  assert.equal(king.state, 'confused');
  assert.equal(g.hp, hp - 3);
  const blade = newItem('dagger', { damage: 1 });
  strike(g, king, blade, { ranged: true });
  assert.ok(!g.effects.poisoned);
  strike(g, king, blade);
  assert.equal(g.effects.poisoned.power, 2);
});

test('a spared animal wakes with one hp, avoids its attacker, and its carried object can be taken once', () => {
  const g = game(),
    level = g.dungeon.levels[1];
  const urchin = level.animals.find((e) => e.species === 3);
  near(g, urchin);
  urchin.carried = newItem('crackers');
  strike(g, urchin, newItem('club', { damage: 6 }));
  assert.equal(urchin.state, 'knocked out');
  const take = lifeActions(g, urchin).find((o) => o.label === 'take crackers');
  assert.equal(take.run(), 1);
  assert.equal(take.run(), 0);
  const tile = [urchin.x, urchin.y],
    oldLove = g.love;
  for (let i = 0; i < 49; i++) {
    g.turn++;
    tickLife(g);
  }
  assert.equal(urchin.state, 'knocked out');
  g.turn++;
  tickLife(g);
  assert.equal(urchin.hp, 1);
  assert.equal(urchin.state, 'awake');
  assert.equal(urchin.hostile, false);
  assert.equal(urchin.cowedUntil, level.lifeTurn + 250);
  g.turn++;
  tickLife(g);
  assert.notDeepEqual([urchin.x, urchin.y], tile);
  assert.equal(g.love, oldLove);
});

test('the dark dog takes the voice only if it first sees a player who has not seen it', () => {
  const encounter = (sawItFirst) => {
    const g = game(),
      level = g.dungeon.levels[7];
    const dog = level.animals.find((e) => e.species === 40),
      room = level.rooms[dog.room];
    Object.assign(g, { depth: dog.depth, room: dog.room, x: 4, y: 2 });
    room.tiles = room.tiles.map((_, i) => (i % 7 === 0 || i % 7 === 6 || i < 7 || i >= 42 ? 'wall' : 'dirt'));
    room.lights = [];
    const visible = Array(49).fill(false);
    if (sawItFirst) visible[dog.y * 7 + dog.x] = true;
    recognizeNearby(g, room, visible, visible);
    dog.awakeAt = 0;
    dog.state = 'awake';
    g.turn++;
    tickLife(g);
    return g;
  };
  assert.equal(encounter(false).effects.mute.left, 50);
  assert.ok(!encounter(true).effects.mute);
});
