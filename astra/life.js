import { chance, int, makeRng, pick } from '../src/rng.js';
import { directionFrom } from '../src/grid.js';
import { usesOldCreatureChoices } from './save-legacy.js';
import { playerBlow, incomingBlow } from './life-combat.js';
import { CONFIG } from '../src/config.js';
import { TEXT } from '../src/text.js';
import { los } from '../src/fov.js';
import { lighting, obscured } from './map.js';
import { regrowGrass, toadDay } from './life-first.js';
import { lordReadout } from './life-lord-words.js';
import { identifyAnimal, watchAnimal } from './life-watch.js';
import { ANIMALS } from './life-animals.js';
import { POPULATION } from './life-population.js';
import { placeLords, tickLords, strikeLord, lordActions, touches } from './life-domain.js';
import {
  animalDeath,
  approach,
  bodies,
  creatureTarget,
  clearOldMeal,
  distance,
  free,
  isWater,
  living,
  occupies,
  POINTS,
  swallow,
  updateHealth,
  wetFootprint,
} from './life-space.js';
import { affect, eat as eatMeal, incomingHitChance, outgoingDamage, status } from './resources-body.js';
import { takeItem, removeItem, weaponInHand, loose, wearWorn } from './resources-carry.js';
import { newItem } from './resources-catalog.js';
import { doseAnimal, materials, takeFromStock } from './resources-matter.js';
import { specialTurn, startle } from './life-natures.js';

const byName = new Map(ANIMALS.map((a) => [a.name, a]));
const tameable = new Set([1, 3, 8, 12, 13, 17, 19, 28, 29, 30, 32, 35, 36, 39, 51]);
const refugeKinds = new Set([13, 24, 39, 40, 64, 65, 66]);
const passages = { n: [3, 1, 3, 5], e: [5, 3, 1, 3], s: [3, 5, 3, 1], w: [1, 3, 5, 3] };

export function populateLife(g) {
  g.lords = [];
  g.crowns = [false, false, false];
  g.lordRng = makeRng(g.seed ^ 0xac8102ee);
  for (let d = 1; d <= 12; d++) {
    const level = g.dungeon.levels[d];
    level.animals = [];
    level.lifeWhole = 0;
    level.lifeTurn = 0;
    level.lifeRng = makeRng(g.seed ^ (0xf00d5 + d));
    for (const room of Object.values(level.rooms)) room.animals = [];
  }
  placeLords(g);
  for (let d = 1; d <= 12; d++) {
    const level = g.dungeon.levels[d];
    for (const [name, roomId, x, y, group = null] of POPULATION[d]) {
      const record = byName.get(name === 'flesh dog' ? 'blue dog' : name);
      const room = level.rooms[roomId];
      if (!record || !room || !free(g, record, d, room, x, y, true))
        throw new Error('Occupied den: ' + [d, roomId, x, y, name].join(', '));
      const id = level.animals.length;
      // The original sleeper gets hungry only after the player has time to meet it on level one.
      const wakes = record.id === 1 ? CONFIG.life.firstHunger[0] : 12 + id * 13;
      const animal = {
        ...record,
        id,
        species: record.id,
        name,
        color: name === 'flesh dog' ? 'flesh' : record.color,
        kind: 'animal',
        room: roomId,
        depth: d,
        x,
        y,
        home: { room: roomId, x, y },
        group,
        maxHp: record.hp,
        baseHp: record.hp,
        love: POINTS[record.size],
        state: 'sleeping',
        vigour: 0,
        energy: 8,
        awakeAt: wakes,
        nextMeal: wakes,
        ate: 0,
        remedyUntil: 0,
        lightTurns: 0,
        waited: 0,
        trust: record.id === 12 ? 3 : 0,
        friend: record.id === 12,
        hostile: false,
        lastGift: -300,
        held: 0,
        calm: 0,
        shelter: 0,
      };
      level.animals.push(animal);
      room.animals.push(animal);
      level.lifeWhole += POINTS[animal.size];
    }
    updateHealth(g, level);
    refreshLights(g, level);
  }
}

function refreshLights(g, level) {
  for (const room of Object.values(level.rooms)) {
    room.lights = room.lights.filter(
      (light) => light.kind !== 'creature' && !(room.kind === 'room of light' && light.kind === 'temple'),
    );
    for (const animal of level.animals) {
      if (animal.room !== room.id || !living(animal) || ![19, 25, 64].includes(animal.species)) continue;
      room.lights.push({
        kind: 'creature',
        x: animal.x,
        y: animal.y,
        radius: animal.species === 64 ? 1 : 1.5,
      });
    }
    for (const lord of g.lords) {
      if (!living(lord) || lord.inTransit || lord.depth !== level.depth || lord.room !== room.id) continue;
      if (lord.id === 7 && (lord.heldUntil > g.turn || lord.held > 0 || wetFootprint(room, lord))) continue;
      const radius = lord.id === 7 && lord.state !== 'asleep' ? 7 : 1.5;
      room.lights.push({ kind: 'creature', x: lord.x, y: lord.y, radius });
    }
  }
}

export function entitiesAt(g, x, y) {
  if (!g.depth) return [];
  const found = bodies(g, g.depth, g.room).filter((e) => occupies(e, x, y));
  for (const l of g.lords) {
    const j = l.jump;
    if (
      j &&
      j.left < 3 &&
      j.depth === g.depth &&
      j.room === g.room &&
      occupies({ ...j, width: l.width, height: l.height }, x, y)
    )
      found.push({
        kind: 'apparition',
        id: l.id,
        name: l.known ? l.name : l.seenAs,
        icon: l.icon,
        color: l.color,
        state: 'fading',
        dim: true,
        x: j.x,
        y: j.y,
        width: l.width,
        height: l.height,
      });
  }
  return found;
}
export function observeEntity(g, e, { opened = false } = {}) {
  if (e.kind === 'apparition') return [e.name, e.state].join(', ');
  if (e.kind === 'lord') {
    e.met = true;
    return lordReadout(g, e);
  }
  if (opened) {
    identifyAnimal(g, e);
    return e.name;
  }
  return watchAnimal(g, e);
}

function foodFor(e, stock) {
  if (stock.count <= 0) return false;
  if (e.species === 51 || [54, 55, 56].includes(e.species)) return /fish|water/.test(stock.name);
  if (e.diet === 'grazer') return stock.kind === 'plant';
  if (e.diet === 'scavenger') return /fly|beetle|worm|maggot|dead/.test(stock.name);
  if (e.diet === 'hunter') return stock.kind === 'small';
  return ['small', 'plant', 'fungus'].includes(stock.kind);
}

function offeredFood(e, it) {
  if (e.species === 25 || (it.dead && !['hunter', 'scavenger', 'omnivore'].includes(e.diet))) return false;
  if (!['food', 'meat', 'small', 'plant', 'fungus'].includes(it.kind)) return false;
  if (e.species === 1) return /worm|grape|grass|insect/.test(it.name);
  if (e.diet === 'grazer') return it.kind === 'plant' || /bread|grass|fruit|seed/.test(it.name);
  if (e.diet === 'hunter' || e.diet === 'scavenger')
    return it.kind === 'meat' || it.kind === 'small' || /fish|meat/.test(it.name);
  return true;
}

function walkToRoom(g, e, level, dest) {
  if (e.room === dest) return false;
  const seen = new Set([e.room]),
    paths = [[e.room, null]];
  for (let i = 0; i < paths.length; i++) {
    const [r, first] = paths[i];
    for (const [dir, id] of Object.entries(level.rooms[r].exits)) {
      if (seen.has(id) || (level.depth === 12 && id === 4)) continue;
      const passage = level.rooms[r].passages?.[dir];
      if (
        passage?.closed ||
        passage?.kind === 'great door' ||
        (passage?.kind === 'narrow' && e.size === 'large')
      )
        continue;
      const way = first || dir;
      if (id === dest) {
        const here = level.rooms[e.room];
        const [x, y, tx, ty] = passages[way];
        if (e.x !== x || e.y !== y) return approach(g, e, here, { x, y }, level.lifeRng);
        const next = level.rooms[here.exits[way]];
        if (!free(g, e, e.depth, next, tx, ty)) return false;
        e.room = next.id;
        e.x = tx;
        e.y = ty;
        return true;
      }
      seen.add(id);
      paths.push([id, way]);
    }
  }
  return false;
}

function moveNear(g, e, level, goal) {
  if (goal.room !== undefined && goal.room !== e.room) return walkToRoom(g, e, level, goal.room);
  return approach(g, e, level.rooms[e.room], goal, level.lifeRng);
}

function bodyBlow(g, e, damage, events) {
  const harm = incomingBlow(g, e, Math.max(1, damage + Math.min(0, e.vigour)), events);
  if (!harm) return;
  g.hp = Math.max(0, g.hp - harm);
  if (g.hp > 0) wearWorn(g, CONFIG.wears.struck);
  g.mood = Math.max(g.mood || 0, 0.65);
  if (e.species === 61) g.belly = Math.max(0, g.belly - 1);
  else if (e.species === 62) affect(g, 'asleep', 30);
  else if (e.species === 63) g.bleeding = Math.max(g.bleeding || 0, 1);
}

function eat(g, e, level, room) {
  const scraps = room.features
    .filter((f) => f.kind === 'item' && f.item?.meals > 0 && offeredFood(e, f.item))
    .sort((a, b) => distance(e, a) - distance(e, b));
  const stocks = (room.stocks || []).filter((s) => foodFor(e, s));
  const food = stocks.sort((a, b) => distance(e, a) - distance(e, b))[0];
  const corpse =
    (e.diet === 'scavenger' || e.diet === 'hunter' || e.diet === 'omnivore') &&
    room.features.find((f) => f.kind === 'carcass' && f.meat > 0);
  const prey =
    e.diet === 'hunter' &&
    level.animals.find(
      (a) =>
        living(a) &&
        a.room === e.room &&
        a !== e &&
        a.size === 'small' &&
        a.species !== e.species &&
        (e.species === 8 ? a.icon === 32 || a.species === 65 : POINTS[e.size] >= 2),
    );
  const source = scraps[0] || corpse || prey || food;
  if (source && distance(e, source) > 1) {
    e.state = source === prey ? 'hunting' : 'foraging';
    return moveNear(g, e, level, source);
  }
  if (source) {
    if (source === prey) {
      e.state = 'hunting';
      prey.hp -= Math.max(1, e.blow);
      if (prey.hp <= 0) {
        animalDeath(g, prey);
        if (e.species === 58) {
          e.state = 'weeping';
          e.disabled = 20;
        }
      }
      return true;
    }
    if (source === scraps[0]) {
      const it = source.item;
      if (
        it.laidByPlayer &&
        g.room === e.room &&
        los(room.tiles, e.x, e.y, g.x, g.y) &&
        (e.temper !== 'shy' || distance(e, g) >= 3)
      )
        acceptMeal(g, e);
      swallow(e, it, level.lifeTurn);
      if (it.meals > 1) it.meals--;
      else room.features.splice(room.features.indexOf(source), 1);
    } else {
      swallow(e, source, level.lifeTurn);
      if (source === corpse) source.meat--;
      else takeFromStock(g, room, source);
    }
  } else if (e.diet === 'grazer') {
    const i = e.y * 7 + e.x;
    if (!/grass|straw|seedlings/.test(room.tiles[i])) return false;
    room.tiles[i] = 'dirt';
  } else return false;
  e.state = 'eating';
  e.ate++;
  if (e.ate >= POINTS[e.size]) {
    if (e.vigour < 0) setVigour(e, e.vigour + 1);
    e.roamUntil = level.lifeTurn + 60;
    e.nextMeal = level.lifeTurn + 300;
  }
  return true;
}

function setVigour(e, n) {
  const old = e.maxHp;
  e.vigour = Math.max(-2, Math.min(2, n));
  e.maxHp = Math.max(1, Math.round(e.baseHp * (1 + e.vigour / 4)));
  e.hp = Math.max(1, Math.min(e.maxHp, e.hp + e.maxHp - old));
}

function nature(g, e, level, room, events) {
  const turn = level.lifeTurn,
    here = g.room === e.room,
    tile = room.tiles[e.y * 7 + e.x];
  const localLords = g.lords.filter(
    (l) => living(l) && !l.inTransit && l.depth === e.depth && l.room === e.room,
  );
  if (e.species === 17 && (turn % 100 === 0 || (e.friend && localLords.some((l) => l.jump)))) {
    e.state = 'crowing';
    for (const a of level.animals.filter((a) => living(a) && a.room === e.room)) {
      if (a.species === 65) animalDeath(g, a);
      else if (a.state === 'sleeping') a.awakeAt = turn + 1;
    }
    for (const l of localLords)
      if (l.state === 'awake') {
        l.force = 0;
        l.nextVisit = g.turn + 300;
      }
    return true;
  }

  if (e.species === 45 && turn === e.awakeAt) {
    e.state = 'breathing';
    for (const l of localLords)
      if (l.state === 'awake') {
        l.force = 0;
        l.nextVisit = g.turn + 300;
      }
    return true;
  }
  if (e.species === 32 && e.friend && /brambles|thorns/.test(tile)) {
    room.tiles[e.y * 7 + e.x] = 'dirt';
    e.state = 'clearing';
  }
  if (e.species === 65 && here && turn >= e.awakeAt) {
    const besideWater = room.tiles.some(
      (t, i) => isWater(t) && distance(e, { x: i % 7, y: Math.floor(i / 7) }) <= 1,
    );
    if (besideWater) {
      e.state = 'confused';
      return true;
    }
    if (!e.peace && !(e.cowedUntil > turn) && !status(g, 'unnoticed') && !status(g, 'dead face')) {
      const { terrain, lit } = lighting(g);
      if (
        lit[g.y * 7 + g.x] &&
        (!obscured(room) || distance(e, g) <= 1) &&
        los(terrain, e.x, e.y, g.x, g.y)
      ) {
        e.state = 'looking';
        e.hostile = true;
        bodyBlow(g, e, 3, events);
        return true;
      }
    }
  }
  if (e.species === 56 && here && isWater(room.tiles[g.y * 7 + g.x]) && distance(e, g) <= 1 && g.energy < 3) {
    e.state = 'carrying';
    g.energy = Math.min(8, g.energy + 1);
    return true;
  }
  if (
    e.species === 18 &&
    here &&
    distance(g, e) <= 2 &&
    g.stillTurns >= 3 &&
    (status(g, 'poisoned') || status(g, 'sick')) &&
    e.remedyUntil < turn
  ) {
    delete g.effects.poisoned;
    delete g.effects.sick;
    e.remedyUntil = turn + 100;
    e.state = 'looking';
    return true;
  }
  if (e.species === 66 || e.species === 38) {
    if (e.species === 38 && turn % 300 === 0 && !eat(g, e, level, room)) setVigour(e, e.vigour - 1);
    e.state = e.species === 66 ? 'eating' : 'rooted';
    return true;
  }
  return false;
}

function tickAnimal(g, e, level, events) {
  const r = level.rooms[e.room],
    t = level.lifeTurn,
    rng = level.lifeRng;
  clearOldMeal(e, t);
  if (e.state === 'knocked out' && e.disabled > 0) {
    if (--e.disabled === 0) {
      e.hp = 1;
      e.state = 'awake';
      e.hostile = false;
      e.cowedUntil = t + 250;
    }
    return;
  }
  if (e.cowedUntil > t && e.room === g.room && distance(e, g) < 2 && !e.trap) {
    e.state = 'fleeing';
    approach(g, e, r, g, rng, true);
    return;
  }
  if (e.underUntil > t) return;
  if (e.underUntil) {
    e.underUntil = 0;
    e.awakeAt = t;
    e.state = 'awake';
  }
  if (e.rolledUntil > t) {
    e.state = 'rolled';
    return;
  }
  if (e.trap) {
    e.state = 'held';
    const breaks = e.size === 'medium' ? 0.15 : 0.05;
    if (t % 5 === 0 && chance(rng, breaks)) {
      r.features.push({ kind: 'item', item: e.trap, name: e.trap.name, x: e.x, y: e.y });
      e.trap = null;
    }
    return;
  }
  if (e.held > 0) {
    e.held--;
    e.state = 'held';
    return;
  }
  if (e.peace > 0) {
    e.peace--;
    e.hostile = false;
  }
  if (e.disabled > 0) {
    e.disabled--;
    return;
  }
  if (e.state === 'empty') return;
  if (e.enragedUntil > g.turn) {
    const nearby = level.animals.find(
      (a) => living(a) && a !== e && a.room === e.room && distance(a, e) <= 1,
    );
    if (nearby) {
      e.state = 'enraged';
      nearby.hp -= Math.max(1, e.blow);
      if (nearby.hp <= 0) animalDeath(g, nearby);
      return;
    }
  } else if (e.enragedUntil) {
    e.enragedUntil = 0;
    e.hostile = false;
  }
  if (t % 3 === 0) e.energy = Math.min(8, e.energy + 1);
  if (
    specialTurn(g, e, level, r, moveNear) ||
    nature(g, e, level, r, events) ||
    (t < e.awakeAt && !e.hostile)
  )
    return;
  if (t === e.awakeAt || e.state === 'sleeping') {
    e.state = 'awake';
    e.ate = 0;
  }
  const here = e.room === g.room;
  const lord = bodies(g, e.depth, e.room).find(
    (o) => o.kind === 'lord' && o.state !== 'asleep' && o.id !== 11,
  );
  if (
    (lord || e.fearUntil > t) &&
    !refugeKinds.has(e.species) &&
    !(e.friend && [13, 28, 39].includes(e.species))
  ) {
    e.state = 'fleeing';
    const next = Object.values(r.exits).find((id) => id !== 4 || level.depth !== 12);
    if (next !== undefined) walkToRoom(g, e, level, next);
    return;
  }
  if (
    here &&
    e.temper === 'fierce' &&
    !(e.cowedUntil > t) &&
    !e.peace &&
    !e.friend &&
    distance(g, e) <= 3 &&
    !status(g, 'unnoticed') &&
    !status(g, 'dead face')
  )
    e.hostile = true;
  if (e.species === 1 && e.hostile) {
    if (here && los(r.tiles, e.x, e.y, g.x, g.y)) e.lastSeen = { x: g.x, y: g.y, turn: t };
    if (!e.lastSeen) e.lastSeen = { x: e.x, y: e.y, turn: t };
    if (t - e.lastSeen.turn >= CONFIG.toad.sleepsAfter) {
      e.hostile = false;
      e.state = 'sleeping';
      e.awakeAt = e.nextMeal = t + CONFIG.life.hungryEvery[0];
      e.lastSeen = null;
      e.roamUntil = 0;
      e.ate = 0;
      return;
    }
    if (!here || e.lastSeen.turn !== t) {
      e.state = 'hostile';
      if (here && distance(e, e.lastSeen)) moveNear(g, e, level, e.lastSeen);
      return;
    }
  }
  if (e.hostile && here) {
    if (e.energy <= 1) {
      e.state = 'spent';
      return;
    }
    if ((e.blow <= 0 || e.hp <= e.maxHp / 4) && e.species !== 1) {
      e.state = 'fleeing';
      approach(g, e, r, g, rng, true);
      return;
    }
    e.state = 'hostile';
    if (distance(g, e) > 1) {
      moveNear(g, e, level, g);
      return;
    }
    e.energy = Math.max(0, e.energy - 1);
    for (let n = 0; n < (e.species === 64 ? 2 : 1); n++) {
      if (chance(rng, incomingHitChance(g, e.hit))) bodyBlow(g, e, e.blow, events);
      else incomingBlow(g, e, 0, events);
    }
    return;
  }
  if (e.friend && here && e.comfortUntil > t && distance(e, g) <= 1) {
    e.state = 'cuddling';
    return;
  }
  if (e.friend && here && [13, 28, 39].includes(e.species)) {
    const foe = level.animals.find(
      (other) =>
        other !== e && living(other) && other.hostile && other.room === e.room && distance(g, other) <= 2,
    );
    if (foe) {
      e.state = 'guarding';
      if (distance(e, foe) > 1) moveNear(g, e, level, foe);
      else {
        foe.hp -= Math.max(1, e.blow);
        if (foe.hp <= 0) animalDeath(g, foe);
      }
      return;
    }
  }
  if (e.species === 1) {
    toadDay(g, e, level, moveNear, setVigour, acceptMeal);
    return;
  }
  if (e.species !== 25 && t >= e.nextMeal && e.ate < POINTS[e.size] && eat(g, e, level, r)) return;
  if (e.species !== 25 && t >= e.nextMeal + 60 && e.ate < POINTS[e.size]) {
    setVigour(e, e.vigour - 1);
    e.nextMeal = t + 180;
    e.roamUntil = t + 60;
    e.ate = 0;
  }
  if (e.friend && [12, 13, 28, 32].includes(e.species) && distance(e, g) > 1 && t % 3 === 0) {
    e.state = 'following';
    moveNear(g, e, level, { x: g.x, y: g.y, room: g.room });
    return;
  }
  if (e.roamUntil && t >= e.roamUntil) {
    if (t >= e.roamUntil + 60 || (e.room === e.home.room && distance(e, e.home) <= 1)) {
      e.state = 'sleeping';
      e.awakeAt = Math.max(t + 80, e.nextMeal);
      e.ate = 0;
      e.roamUntil = 0;
      return;
    }
    e.state = 'returning';
    moveNear(g, e, level, e.home);
    return;
  }
  if (e.group) {
    const mate = level.animals.find((a) => a.group === e.group && a !== e && living(a));
    if (mate && e.room === mate.room && distance(e, mate) <= 1) {
      e.state = e.temper === 'playful' ? 'playing' : t % 30 < 18 ? 'cuddling' : 'grooming';
      if (t % 13 !== 0) return;
    } else if (mate && t % 3 === 0) {
      e.state = 'following';
      moveNear(g, e, level, mate);
      return;
    }
  }
  e.state = e.species === 11 && t % 30 < 6 ? 'lying still' : e.species === 19 ? 'glowing' : 'roaming';
  if (t % 7 === 0) {
    const choices = Object.values(r.exits);
    if (choices.length && chance(rng, 0.35)) walkToRoom(g, e, level, pick(rng, choices));
    else moveNear(g, e, level, { x: int(rng, 1, 5), y: int(rng, 1, 5) });
  }
}

export function tickLife(g, events) {
  const level = g.dungeon.levels[g.depth];
  if (!level) return;
  if (g.depth > 0) {
    level.lifeTurn++;
    if (g.depth === 1) regrowGrass(level);
    for (const room of Object.values(level.rooms)) {
      for (const f of room.features) if (f.kind === 'carcass') f.age++;
      const ash = room.phoenixAsh;
      if (ash && room.tiles[ash.y * 7 + ash.x] === 'ash' && level.lifeTurn >= ash.due && level.healthy) {
        room.stocks.push({
          ...materials.worms,
          x: ash.x,
          y: ash.y,
          count: 2,
          capacity: 2,
          regrow: 100,
          growAt: room.localTurn + 100,
          found: false,
        });
        delete room.phoenixAsh;
      }
    }
    for (const e of level.animals) if (living(e)) tickAnimal(g, e, level, events);
    for (const room of Object.values(level.rooms))
      room.animals = level.animals.filter((a) => living(a) && a.room === room.id);
  }
  const affected = new Set(g.lords.map((l) => l.depth));
  tickLords(g, events);
  for (const l of g.lords) affected.add(l.depth);
  if (g.depth > 0) affected.add(g.depth);
  for (const depth of affected) refreshLights(g, g.dungeon.levels[depth]);
}

function reportWeaponWear(g, weapon) {
  const { name, wear } = weapon;
  g.logLine(wear >= 3 ? TEXT.log.breaks(name, 'broken') : TEXT.log.wears(name, ['good', 'fair', 'poor'][wear]));
}

export function strike(g, e, weapon, { ranged = false } = {}) {
  if (!e || !living(e) || e.inTransit || e.kind === 'apparition') return;
  if (e.kind === 'lord') {
    const wear = weapon?.wear ?? 0;
    strikeLord(g, e, weapon, ranged);
    if (!ranged && weapon?.wear > wear) reportWeaponWear(g, weapon);
    return;
  }
  const level = g.dungeon.levels[e.depth],
    rng = level.lifeRng;
  const knockedOut = e.state === 'knocked out';
  const asleep = e.state === 'sleeping' || e.disabled > 0 || e.held > 0 || e.trap;
  e.hostile = true;
  e.friend = false;
  e.trust = Math.max(-6, e.trust - 3);
  e.awakeAt = 0;
  e.cowedUntil = 0;
  e.state = 'hostile';
  const armed = weapon && !(weapon.wear >= 3);
  if (!ranged && !asleep && chance(rng, (e.cover + (e.species === 3 ? 30 : 0)) / 100)) {
    playerBlow(g, e, 0);
    return;
  }
  const physical = armed
    ? Math.max(1, Math.round(weapon.damage * (CONFIG.wears.damage[weapon.wear ?? 0] ?? 1)))
    : 1;
  const power = outgoingDamage(g, physical) + Number(e.markedUntil > g.turn);
  const tile = level.rooms[e.room].tiles[e.y * 7 + e.x];
  const elemental = armed ? weapon.element : null;
  const damage = power + Number(elemental === 'fire' || (elemental === 'lightning' && isWater(tile)));
  e.hp -= damage;
  if (knockedOut) e.hp = 0;
  if (armed && weapon.coat?.uses) {
    const coat = weapon.coat;
    if (e.hp > 0) doseAnimal(e, coat);
    if (--coat.uses === 0) delete weapon.coat;
  }
  const useWear =
    weapon?.name === 'wooden spear'
      ? 0.04
      : /(?:dagger|knife|axe|machete|hatchet|spear)$/.test(weapon?.name)
        ? 0.02
        : 0.01;
  if (!ranged && armed && chance(rng, useWear)) {
    weapon.wear = Math.min(3, (weapon.wear || 0) + 1);
    reportWeaponWear(g, weapon);
  }
  if (!ranged && !armed && e.species === 2) affect(g, 'poisoned', 25);
  if (!ranged && e.species === 65) affect(g, 'poisoned', 100, 2);
  if (!ranged && !armed && e.species === 3 && e.rolledUntil > level.lifeTurn) affect(g, 'scratched', 25);
  if (e.species === 25 && e.hp < e.maxHp / 2) {
    animalDeath(g, e, true);
    g.logLine('the phoenix burns', 'bad');
    return;
  }
  if (e.hp <= 0) {
    if ((!armed || weapon.blunt) && !elemental && !knockedOut) {
      e.hp = 1;
      e.disabled = 50;
      e.state = 'knocked out';
      e.hostile = false;
      g.logLine(e.name + ', knocked out');
    } else {
      animalDeath(g, e, true);
      g.logLine('the ' + (e.species === 1 ? 'toad' : e.name) + ' dies', 'good');
    }
    return;
  }
  if (elemental === 'sleep') {
    e.disabled = 12;
    e.state = 'sleeping';
  } else if (elemental === 'frost' || elemental === 'weight' || elemental === 'thorn') {
    e.disabled = 4;
    e.state = 'held';
  } else if (elemental === 'venom' || elemental === 'rot') {
    setVigour(e, e.vigour - 1);
  } else if (elemental === 'madness') {
    e.peace = 10;
    e.hostile = false;
    e.state = 'confused';
  } else if (weapon?.blunt && damage >= e.maxHp / 4 && e.stunnedOn !== g.turn - 1) {
    e.disabled = 1;
    e.stunnedOn = g.turn;
    e.state = 'stunned';
  }
  startle(g, e, level);
  playerBlow(g, e, damage);
}

function accept(g, it) {
  if (!takeItem(g, it)) {
    g.logLine('hands full');
    return false;
  }
  return true;
}
function bodyActions(g, body) {
  const options = [];
  if (body.goldenKey)
    options.push({
      label: 'take golden key',
      run: () => {
        if (!body.goldenKey || !accept(g, newItem('golden key', { key: 'goldenKey' }))) return 0;
        body.goldenKey = false;
        return 1;
      },
    });
  if (!(body.meat > 0)) return options;
  const meat = () =>
    newItem('meat', {
      color: body.color,
      age: body.species === 24 ? 0 : body.age,
      keeps: body.species === 24 ? 0 : 150,
      weight: Math.max(1, body.taint ?? 0),
      meals: Math.min(1, body.meat),
    });
  if (g.belly < 2)
    options.push({
      label: 'eat',
      run: () => ({
        turns: 10,
        effort: 'eat',
        quiet: true,
        stopped: 'you stop eating',
        complete() {
          const piece = meat();
          const before = piece.meals;
          if (before > 0 && eatMeal(g, piece)) body.meat = Math.max(0, body.meat - (before - piece.meals));
        },
      }),
    });
  if (weaponInHand(g)?.blade)
    options.push({
      label: 'cut meat',
      run: () => ({
        turns: 5,
        effort: 'work',
        quiet: true,
        stopped: 'you stop cutting',
        complete() {
          const piece = meat();
          if (!piece.meals) return;
          body.meat -= piece.meals;
          if (!takeItem(g, piece)) {
            loose(g, piece, body.x, body.y);
            g.logLine('the meat lies on the ground');
          }
        },
      }),
    });
  return options;
}
function acceptMeal(g, e) {
  e.trust++;
  e.peace = Math.max(e.peace || 0, 10);
  e.hostile = false;
  if (
    !e.friend &&
    tameable.has(e.species) &&
    e.temper !== 'fierce' &&
    e.trust >= (e.temper === 'bold' ? 6 : 3)
  ) {
    e.friend = true;
    g.logLine(e.name + ', friendly', 'good');
  }
}
function animalActions(g, e, level) {
  const actions = [];
  if (e.state === 'knocked out') {
    if (e.carried)
      actions.push({
        label: 'take ' + e.carried.name,
        run: () => {
          if (!e.carried || !accept(g, e.carried)) return 0;
          e.carried = null;
          return 1;
        },
      });
    return actions;
  }
  if (e.trap) {
    actions.push({
      label: 'free ' + e.name,
      run: () => {
        const trap = e.trap;
        if (!trap) return 0;
        e.trap = null;
        e.trust += 3;
        e.hostile = false;
        if (tameable.has(e.species) && e.trust >= (e.temper === 'bold' ? 6 : 3)) e.friend = true;
        level.rooms[e.room].features.push({ kind: 'item', name: trap.name, item: trap, x: e.x, y: e.y });
        e.state = 'awake';
        return 2;
      },
    });
  } else {
    const kind = e.size === 'small' ? 'snare' : e.size === 'medium' ? 'jaw trap' : null;
    const trap = kind && g.items.find((it) => it.name === kind);
    if (trap)
      actions.push({
        label: 'set ' + kind,
        run: () => {
          if (!removeItem(g, trap)) return 0;
          e.trap = trap;
          e.state = 'held';
          e.friend = false;
          e.trust -= 3;
          return 2;
        },
      });
  }
  if (e.species === 66 && weaponInHand(g)?.blade && !(e.cutUntil > level.lifeTurn)) {
    actions.push({
      label: 'cut meat',
      run: () => {
        if (!accept(g, newItem('meat', { color: 'deep blue', weight: 8 }))) return 0;
        e.cutUntil = level.lifeTurn + 100;
        return 10;
      },
    });
  }
  const foods = new Map();
  for (const item of g.items) if (offeredFood(e, item) && !foods.has(item.name)) foods.set(item.name, item);
  for (const food of foods.values()) {
    actions.push({
      label: 'feed ' + food.name,
      run: () => {
        if (!g.items.includes(food)) return 0;
        swallow(e, food, level.lifeTurn);
        if (food.meals > 1) food.meals--;
        else removeItem(g, food);
        e.ate++;
        g.logLine(e.name + ' eats ' + food.name);
        if (e.temper !== 'shy') acceptMeal(g, e);
        e.awakeAt = Math.min(e.awakeAt, level.lifeTurn);
        e.state = 'eating';
        if (e.vigour < 0 || e.ate >= 2 * POINTS[e.size]) setVigour(e, e.vigour + 1);
        return 1;
      },
    });
  }
  if (
    !e.hostile &&
    !e.trap &&
    !e.disabled &&
    e.state !== 'sleeping' &&
    (e.friend || e.fearUntil > level.lifeTurn)
  )
    actions.push({
      label: 'touch',
      run: () => {
        e.fearUntil = Math.max(0, (e.fearUntil || 0) - 10);
        if (e.friend) {
          e.comfortUntil = level.lifeTurn + 3;
          e.state = 'cuddling';
          g.mood = Math.max(0, g.mood - 0.08);
          g.logLine(e.name + ' cuddles you');
        } else g.logLine(e.name + ' grows calmer');
        return 1;
      },
    });
  if (
    e.species === 51 &&
    !e.hostile &&
    !e.trap &&
    !e.disabled &&
    e.state !== 'sleeping' &&
    !(e.playAfter > level.lifeTurn)
  )
    actions.push({
      label: 'play',
      run: () => {
        e.trust++;
        g.logLine('you play with the ' + e.name);
        if (!e.friend && e.trust >= 3) {
          e.friend = true;
          g.logLine(e.name + ', friendly', 'good');
        }
        e.state = 'playing';
        e.playAfter = level.lifeTurn + 20;
        g.mood = Math.max(0, (g.mood || 0) - 0.1);
        return 3;
      },
    });
  if (e.species === 11 && e.state === 'lying still' && weaponInHand(g)?.blade)
    actions.push({
      label: 'cut meat',
      run: () => {
        e.hostile = true;
        e.state = 'hostile';
        bodyBlow(g, e, 1);
        return 1;
      },
    });
  if (e.state === 'sleeping')
    actions.push({
      label: 'wake',
      run: () => {
        e.state = 'awake';
        e.awakeAt = 0;
        e.hostile = e.species === 1 && !e.friend;
        return 1;
      },
    });
  if (e.friend && level.lifeTurn >= e.lastGift + 300 && e.vigour >= 0) {
    const name = { 3: 'fruit', 29: 'fleece', 30: 'milk', 51: 'fish' }[e.species];
    const stock = level.rooms[e.room].stocks?.find(
      (s) => s.count > 0 && (name === 'fish' ? s.name.includes('fish') : foodFor(e, s)),
    );
    if (name && stock)
      actions.push({
        label: { milk: 'milk', fleece: 'shear', fruit: 'take fruit', fish: 'take fish' }[name],
        run: () => {
          if (
            !stock.count ||
            !accept(
              g,
              newItem(
                name,
                ['fruit', 'fish'].includes(name)
                  ? { kind: 'food', meals: 0.5, color: e.color, age: 0, weight: 1 }
                  : name === 'milk'
                    ? { color: e.color, weight: e.mealTaint?.weight ?? 1 }
                    : {},
              ),
            )
          )
            return 0;
          e.lastGift = level.lifeTurn;
          takeFromStock(g, level.rooms[e.room], stock);
          return name === 'fleece' ? 30 : 3;
        },
      });
  }
  return actions;
}
function nameCreatureChoices(g, groups) {
  for (const choices of groups.values()) {
    if (new Set(choices.map(({ option }) => option.creature.key)).size < 2) continue;
    const distances = choices.map(({ contact }) => (contact.x - g.x) ** 2 + (contact.y - g.y) ** 2);
    const nearest = distances.indexOf(Math.min(...distances));
    for (const [i, { option, contact }] of choices.entries()) {
      option.label += ' · ' + directionFrom(g, contact);
      if (i !== nearest) option.starOnly = true;
    }
  }
}

export function lifeActions(g, target = null) {
  if (g.depth === 0) return [];
  const level = g.dungeon.levels[g.depth],
    room = level.rooms[g.room],
    out = [];
  const groups = !target && !usesOldCreatureChoices(g) ? new Map() : null;
  for (const e of bodies(g, g.depth, g.room)) {
    if (!touches(e, g) || (target && !occupies(e, target.x, target.y))) continue;
    // Point at the nearest occupied square. A large animal or lord can be
    // right beside the player even when the top left of its body is farther away.
    const contact = {
      x: Math.max(e.x, Math.min(g.x, e.x + (e.width || 1) - 1)),
      y: Math.max(e.y, Math.min(g.y, e.y + (e.height || 1) - 1)),
    };
    for (const option of e.kind === 'lord' ? lordActions(g, e) : animalActions(g, e, level)) {
      option.creature = creatureTarget(e, option.label);
      out.push(option);
      if (groups) {
        if (!groups.has(option.label)) groups.set(option.label, []);
        groups.get(option.label).push({ option, contact });
      }
    }
  }
  if (groups) nameCreatureChoices(g, groups);
  for (const f of room.features) {
    if (distance(g, f) > 1 || (target && distance(f, target) !== 0)) continue;
    if (f.kind === 'carcass') out.push(...bodyActions(g, f));
    if (!target && f.kind === 'lordRemains' && f.items.length)
      out.push({
        label: 'search the remains',
        run: () => ({ page: { id: 'feature', target: { x: f.x, y: f.y }, remains: f } }),
      });
  }
  if (!target) {
    const listeners = level.animals.filter(
      (a) =>
        living(a) &&
        a.room === room.id &&
        (a.fearUntil || 0) <= level.lifeTurn &&
        (a.state === 'sleeping' || a.temper === 'shy') &&
        !a.friend &&
        !a.trap,
    );
    if (listeners.length && !status(g, 'mute'))
      out.push({
        label: 'shout',
        run: () => {
          for (const animal of listeners) {
            animal.awakeAt = level.lifeTurn;
            animal.fearUntil = level.lifeTurn + 15;
            startle(g, animal, level);
            if (animal.species === 1 && !animal.friend) animal.hostile = true;
          }
          return 1;
        },
      });
  }
  return out;
}
