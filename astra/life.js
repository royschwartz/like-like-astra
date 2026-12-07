import { chance, int, makeRng, pick } from '../src/rng.js';
import { ANIMALS } from './life-animals.js';
import { POPULATION } from './life-population.js';
import { placeLords, tickLords, strikeLord, lordActions, touches } from './life-domain.js';
import {
  animalDeath,
  approach,
  bodies,
  distance,
  free,
  isWater,
  living,
  occupies,
  POINTS,
  updateHealth,
} from './life-space.js';
import { affect, incomingDamage, outgoingDamage, status } from './resources-body.js';
import { takeItem, removeItem, weaponInHand } from './resources-carry.js';
import { newItem } from './resources-catalog.js';
import { doseAnimal } from './resources-matter.js';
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
        awakeAt: 12 + id * 13,
        nextMeal: 12 + id * 13,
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
      room.lights.push({ kind: 'creature', x: animal.x, y: animal.y, radius: animal.species === 64 ? 1 : 1.5 });
    }
    for (const lord of g.lords) {
      if (!living(lord) || lord.inTransit || lord.depth !== level.depth || lord.room !== room.id) continue;
      if (lord.id === 7 && (lord.heldUntil > g.turn || lord.held > 0)) continue;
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
export function observeEntity(g, e) {
  if (e.kind === 'lord') {
    e.met = true;
    const state = e.jump ? 'fading' : e.held > 0 || e.heldUntil > g.turn ? 'held' : e.state;
    return [e.known ? e.name : e.seenAs, state].join(', ');
  }
  e.met = true;
  if (e.species === 11 && e.state === 'lying still') return 'fox corpse, fresh';
  const vigor = ['starved', 'weakened', null, 'grown', 'fat'][e.vigour + 2];
  return [e.name, e.state, vigor, e.friend ? 'friendly' : null].filter(Boolean).join(', ');
}

function foodFor(e, stock) {
  if (stock.count <= 0) return false;
  if (e.species === 1) return /worm|grass|grapes/.test(stock.name);
  if (e.species === 51 || [54, 55, 56].includes(e.species)) return /fish|water/.test(stock.name);
  if (e.diet === 'grazer') return stock.kind === 'plant';
  if (e.diet === 'scavenger') return /fly|beetle|worm|maggot|dead/.test(stock.name);
  if (e.diet === 'hunter') return stock.kind === 'small';
  return ['small', 'plant', 'fungus'].includes(stock.kind);
}

function offeredFood(e, it) {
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

function bodyBlow(g, e, damage) {
  const harm = incomingDamage(g, Math.max(1, damage + Math.min(0, e.vigour)));
  if (!harm) return;
  g.hp = Math.max(0, g.hp - harm);
  g.mood = Math.max(g.mood || 0, 0.65);
  if (e.species === 61) g.belly = Math.max(0, g.belly - 1);
  else if (e.species === 62) affect(g, 'asleep', 30);
  else if (e.species === 63) g.bleeding = Math.max(g.bleeding || 0, 1);
  if (e.species !== 61) g.logLine(e.name + ', −' + harm + ' hp');
}

function eat(g, e, level, room) {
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
  const source = corpse || prey || food;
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
    if (source === corpse) source.meat--;
    else source.count--;
  } else if (e.species === 1 || e.diet === 'grazer') {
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

function nature(g, e, level, room) {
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
  if (
    e.species === 65 &&
    here &&
    !isWater(tile) &&
    distance(e, g) <= 3 &&
    (room.lights?.length || g.items.some((i) => i.lit))
  ) {
    e.state = 'looking';
    bodyBlow(g, e, 3);
    return true;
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

function tickAnimal(g, e, level) {
  const r = level.rooms[e.room],
    t = level.lifeTurn,
    rng = level.lifeRng;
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
    const nearby = level.animals.find((a) => living(a) && a !== e && a.room === e.room && distance(a, e) <= 1);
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
  if (specialTurn(g, e, level, r, moveNear) || nature(g, e, level, r) || (t < e.awakeAt && !e.hostile)) return;
  if (t === e.awakeAt || e.state === 'sleeping') {
    e.state = 'awake';
    e.ate = 0;
  }
  const here = e.room === g.room;
  const lord = bodies(g, e.depth, e.room).find((o) => o.kind === 'lord' && o.state !== 'asleep' && o.id !== 11);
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
    !e.peace &&
    !e.friend &&
    distance(g, e) <= 3 &&
    !status(g, 'unnoticed') &&
    !status(g, 'dead face')
  )
    e.hostile = true;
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
    for (let n = 0; n < (e.species === 64 ? 2 : 1); n++) if (chance(rng, e.hit / 100)) bodyBlow(g, e, e.blow);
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
  if (t >= e.nextMeal && e.ate < POINTS[e.size] && eat(g, e, level, r)) return;
  if (t >= e.nextMeal + 60 && e.ate < POINTS[e.size]) {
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

export function tickLife(g) {
  const level = g.dungeon.levels[g.depth];
  if (!level) return;
  if (g.depth > 0) {
    level.lifeTurn++;
    for (const room of Object.values(level.rooms)) {
      for (const f of room.features) if (f.kind === 'carcass') f.age++;
    }
    for (const e of level.animals) if (living(e)) tickAnimal(g, e, level);
    for (const room of Object.values(level.rooms))
      room.animals = level.animals.filter((a) => living(a) && a.room === room.id);
  }
  const affected = new Set(g.lords.map((l) => l.depth));
  tickLords(g);
  for (const l of g.lords) affected.add(l.depth);
  if (g.depth > 0) affected.add(g.depth);
  for (const depth of affected) refreshLights(g, g.dungeon.levels[depth]);
}

export function strike(g, e, weapon) {
  if (!e || !living(e) || e.inTransit || e.kind === 'apparition') return;
  if (e.kind === 'lord') {
    strikeLord(g, e, weapon);
    return;
  }
  const level = g.dungeon.levels[e.depth],
    rng = level.lifeRng;
  const asleep = e.state === 'sleeping' || e.disabled > 0 || e.held > 0 || e.trap;
  e.hostile = true;
  e.friend = false;
  e.trust = Math.max(-6, e.trust - 3);
  e.awakeAt = 0;
  e.state = 'hostile';
  const armed = weapon && !(weapon.wear >= 3);
  if (!asleep && chance(rng, (e.cover + (e.species === 3 ? 30 : 0)) / 100)) {
    g.logLine('miss');
    return;
  }
  const power = outgoingDamage(g, armed ? weapon.damage : 1) + Number(e.markedUntil > g.turn);
  const tile = level.rooms[e.room].tiles[e.y * 7 + e.x];
  const elemental = armed ? weapon.element : null;
  const damage = power + Number(elemental === 'fire' || (elemental === 'lightning' && isWater(tile)));
  e.hp -= damage;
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
  if (armed && chance(rng, useWear)) weapon.wear = Math.min(3, (weapon.wear || 0) + 1);
  if (!armed && e.species === 2) affect(g, 'poisoned', 25);
  if (!armed && e.species === 3 && e.rolledUntil > level.lifeTurn) affect(g, 'scratched', 25);
  if (e.hp <= 0) {
    if ((!armed || weapon.blunt) && !elemental && !e.disabled) {
      e.hp = 1;
      e.disabled = 30;
      e.state = 'knocked out';
      e.hostile = false;
      g.logLine(e.name + ', knocked out');
    } else {
      animalDeath(g, e, true);
      g.logLine(e.name + ', dead');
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
  g.logLine(e.name + ', −' + damage + ' hp');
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
  const blade = weaponInHand(g)?.blade;
  if (body.meat > 0 && blade)
    options.push({
      label: 'cut meat',
      run: () => {
        const m = newItem('meat', {
          color: body.color,
          age: body.species === 24 ? 0 : body.age,
          keeps: body.species === 24 ? 0 : 150,
          weight: 1 + Number(g.depth >= 4) + Number(g.depth >= 8),
        });
        if (!body.meat || !accept(g, m)) return 0;
        body.meat--;
        return 10;
      },
    });
  return options;
}
function animalActions(g, e, level) {
  const actions = [];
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
          e.trust -= 1;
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
  if (!e.friend && tameable.has(e.species)) {
    const food = g.items.find((i) => offeredFood(e, i));
    if (food)
      actions.push({
        label: 'feed ' + food.name,
        run: () => {
          if (!removeItem(g, food)) return 0;
          e.ate++;
          e.trust += 1;
          e.hostile = false;
          e.friend = e.trust >= (e.temper === 'bold' ? 6 : 3);
          e.state = 'eating';
          setVigour(e, e.vigour + 1);
          return 1;
        },
      });
  }
  if (e.species === 51 && !e.hostile && !(e.playAfter > level.lifeTurn))
    actions.push({
      label: 'play',
      run: () => {
        e.trust++;
        e.friend = e.trust >= 3;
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
                  : {},
              ),
            )
          )
            return 0;
          e.lastGift = level.lifeTurn;
          stock.count--;
          return name === 'fleece' ? 30 : 3;
        },
      });
  }
  return actions;
}
export function lifeActions(g, target = null) {
  if (g.depth === 0) return [];
  const level = g.dungeon.levels[g.depth],
    room = level.rooms[g.room],
    out = [];
  for (const e of bodies(g, g.depth, g.room)) {
    if (!touches(e, g) || (target && !occupies(e, target.x, target.y))) continue;
    out.push(...(e.kind === 'lord' ? lordActions(g, e) : animalActions(g, e, level)));
  }
  for (const f of room.features)
    if (f.kind === 'carcass' && distance(g, f) <= 1 && (!target || distance(f, target) === 0))
      out.push(...bodyActions(g, f));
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
