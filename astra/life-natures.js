// Behaviors special to the animals placed in Astra. Food and things transferred
// here come from the actual stocks and items in the rooms.
import { takeFromStock } from './resources-matter.js';
import { distance, isWater, living } from './life-space.js';
import { affect, status } from './resources-body.js';
import { los } from '../src/fov.js';
import { lighting, obscured, vision } from './map.js';

function carryToDen(g, e, level, room, go, growing) {
  if (e.carried) {
    if (e.room !== e.home.room || distance(e, e.home) > 1) go(g, e, level, e.home);
    else {
      const home = level.rooms[e.home.room];
      home.features.push({
        kind: 'item',
        name: e.carried.name,
        item: e.carried,
        x: e.home.x,
        y: e.home.y,
        owner: e.id,
      });
      e.carried = null;
    }
    e.state = 'carrying';
    return true;
  }
  const loose = room.features.find((f) => f.kind === 'item' && f.owner !== e.id && f.item.meals > 0);
  if (loose && e.species === 3) {
    if (distance(e, loose) > 1) go(g, e, level, loose);
    else {
      e.carried = loose.item;
      room.features.splice(room.features.indexOf(loose), 1);
    }
    e.state = 'gathering';
    return true;
  }
  if (growing && level.lifeTurn >= (e.nextSprig || 80) && e.species === 16) {
    const stock = (room.stocks || []).find((s) => s.kind === 'plant' && s.count > 0);
    if (stock) {
      if (distance(e, stock) > 1) go(g, e, level, stock);
      else {
        const { count, capacity, x, y, found, regrow, growAt, ...sprig } = stock;
        e.carried = sprig;
        takeFromStock(g, room, stock);
        e.nextSprig = level.lifeTurn + 250;
      }
      e.state = 'gathering';
      return true;
    }
  }
  return false;
}

function drink(g, e, level, room) {
  const i = room.tiles.findIndex((t) => t === 'foul water');
  if (i < 0 || e.cleansedUntil > level.lifeTurn) return false;
  const p = { x: i % 7, y: Math.floor(i / 7) };
  if (distance(e, p) > 1) return false;
  for (let n = 0; n < room.tiles.length; n++)
    if (room.tiles[n] === 'foul water') room.tiles[n] = 'deep water';
  e.cleansedUntil = level.lifeTurn + 250;
  e.state = 'cleansing';
  return true;
}

function dig(g, e, level, room) {
  const roots = (room.stocks || []).find(
    (s) => s.count && distance(e, s) <= 1 && (s.name.includes('root') || /worm|beetle/.test(s.name)),
  );
  if (!roots || e.dugUntil > level.lifeTurn) return false;
  takeFromStock(g, room, roots);
  const { x, y } = roots;
  const { capacity, count, found, regrow, growAt, ...harvest } = roots;
  room.features.push({ kind: 'item', x, y, name: roots.name, item: harvest });
  e.dugUntil = level.lifeTurn + 40;
  e.state = 'rooting';
  return true;
}

function douse(g, e, level, room, go) {
  const torch = g.room === room.id && g.items.find((i) => i.lit);
  const lamp = room.lights?.find((l) => l.radius > 0 && l.kind === 'lantern');
  const grass = room.tiles.indexOf('glowing grass');
  const light = torch ? g : lamp || (grass >= 0 ? { x: grass % 7, y: Math.floor(grass / 7) } : null);
  if (!light) return false;
  if (distance(e, light) > 1) {
    go(g, e, level, light);
    e.state = 'following';
    e.lightTurns = 0;
    return true;
  }
  e.state = 'feeding';
  if (++e.lightTurns >= 3) {
    if (torch) {
      torch.lit = false;
      e.hostile = true;
    } else if (lamp) lamp.radius = 0;
    else room.tiles[grass] = 'grass';
    e.lightTurns = 0;
  }
  return true;
}

export function specialTurn(g, e, level, room, go) {
  const t = level.lifeTurn;
  const playerHere = g.room === e.room;
  if (e.species === 7 && e.state === 'sleeping' && t % 250 === 0 && !room.lights?.some((l) => l.radius > 0)) {
    e.vigour = Math.min(2, e.vigour + 1);
    e.maxHp = Math.max(1, Math.round(e.baseHp * (1 + e.vigour / 4)));
    e.hp = e.maxHp;
  }
  if (t < e.awakeAt && !e.hostile) {
    if (e.species === 10 && playerHere && g.items.some((i) => i.lit) && distance(g, e) <= 2) {
      for (const bat of level.animals.filter((a) => a.species === 10 && a.room === e.room && living(a))) {
        bat.awakeAt = t;
        bat.fearUntil = t + 15;
        bat.state = 'fleeing';
      }
      g.mood = Math.max(0.35, g.mood);
    }
    return false;
  }
  if (e.species === 39) return drink(g, e, level, room);
  if (e.species === 31) return dig(g, e, level, room);
  if (e.species === 3 || e.species === 16) return carryToDen(g, e, level, room, go, !e.mourning);
  if (e.species === 46) return douse(g, e, level, room, go);
  if (
    e.species === 40 &&
    playerHere &&
    !e.met &&
    !g.seenDarkDogs?.[e.depth + '/' + e.id] &&
    distance(g, e) <= 3 &&
    !status(g, 'unnoticed') &&
    !status(g, 'mute')
  ) {
    const light = lighting(g);
    const seen = vision(g, light)[e.y * 7 + e.x];
    if (seen) (g.seenDarkDogs ??= {})[e.depth + '/' + e.id] = true;
    if (!seen && (!obscured(room) || distance(g, e) <= 1) && los(light.terrain, e.x, e.y, g.x, g.y)) {
      affect(g, 'mute', 50);
      e.met = true;
      e.state = 'watching';
      return true;
    }
  }
  if (e.species === 44 && e.hostile && !e.sawReflection) {
    const shine = room.features.find(
      (f) => f.kind === 'item' && (/shield|lid/.test(f.name) || f.item?.blade),
    );
    if ((shine && distance(e, shine) <= 1) || isWater(room.tiles[e.y * 7 + e.x])) {
      e.sawReflection = true;
      e.disabled = 10;
      e.state = 'tending';
      return true;
    }
  }
  if (e.species === 15 && playerHere && (g.hp <= g.maxHp / 2 || g.bleeding) && !e.hostile) {
    if (distance(g, e) > 1) go(g, e, level, g);
    e.state = 'waiting';
    if (status(g, 'asleep') && distance(g, e) <= 1 && ++e.waited >= 5) affect(g, 'blind', 30);
    return true;
  }
  if (e.species === 41 && e.ate >= 4) {
    e.awakeAt = t + 120;
    e.ate = 0;
    e.state = 'sleeping';
    return true;
  }
  if (e.species === 42 && e.ate >= 2 && !(e.wedgedUntil > t)) {
    e.state = 'wedged';
    e.disabled = 5;
    e.wedgedUntil = t + 50;
    return true;
  }
  if (e.species === 45 && (t === e.awakeAt || e.breathUntil > t)) {
    if (t === e.awakeAt) e.breathUntil = t + 30;
    for (const animal of level.animals.filter((a) => living(a) && a.room === e.room && a !== e)) {
      if (animal.icon === 32) {
        animal.fearUntil = t + 15;
        animal.state = 'fleeing';
      } else {
        animal.peace = 5;
        animal.hostile = false;
      }
    }
  }
  if (
    e.species === 13 &&
    e.friend &&
    playerHere &&
    distance(g, e) <= 1 &&
    !e.hostile &&
    g.bleeding &&
    t % 30 === 0
  ) {
    g.bleeding = Math.max(0, g.bleeding - 1);
    e.state = 'grooming';
    return true;
  }
  return false;
}

export function startle(g, e, level) {
  const t = level.lifeTurn;
  if (e.species === 5) {
    e.fearUntil = t + 40;
    e.roamUntil = t + 40;
  }
  if (e.species === 6) {
    for (const rabbit of level.animals.filter((a) => a.species === 6 && a.group === e.group && living(a))) {
      rabbit.underUntil = t + 250;
      rabbit.state = 'bolting';
    }
  }
  if (e.species === 3) {
    e.rolledUntil = t + 10;
    e.state = 'rolled';
  }
  if (e.species === 24) {
    for (const l of g.lords.filter((l) => l.depth === level.depth && living(l) && l.state === 'asleep'))
      l.regard = l.sleep;
  }
  if (e.species === 58 && e.state === 'weeping') e.disabled = 0;
  for (const animal of level.animals.filter((a) => a !== e && a.group && a.group === e.group && living(a))) {
    animal.awakeAt = t;
    animal.fearUntil = t + 10;
  }
}
