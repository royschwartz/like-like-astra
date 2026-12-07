import { usesPreFormat18Rules } from './save-legacy.js';
import { receiveLove } from './resources-body.js';
import { shuffle } from '../src/rng.js';

export const POINTS = { small: 1, medium: 2, large: 4 };
export const MEALS = { small: 1, medium: 3, large: 8 };
export const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
export const occupies = (e, x, y) =>
  x >= e.x && y >= e.y && x < e.x + (e.width || 1) && y < e.y + (e.height || 1);
export function creatureTarget(e, label) {
  const key = e.kind === 'lord' ? 'lord-' + e.slot : 'animal-' + e.depth + '-' + e.id;
  return { key, x: e.x, y: e.y, label };
}

export const living = (entity) => entity.hp > 0;
export const isWater = (tile) => /water|pool|stream|flood|drowned|awash/.test(tile);

export function wetFootprint(room, e) {
  for (let y = e.y; y < e.y + (e.height || 1); y++)
    for (let x = e.x; x < e.x + (e.width || 1); x++) if (isWater(room.tiles[y * 7 + x])) return true;
  return false;
}

// A strong colour passes from a stock to its eater and then to its meat.
// Ordinary animals and slight food keep their own colour.
export function swallow(e, food, turn) {
  const weight = food.weight ?? food.taint ?? 0;
  if (!food.color || weight < 3) return;
  e.naturalColor ??= e.color;
  e.mealTaint = { color: food.color, weight, until: turn + 500 };
  e.color = food.color;
}
export function clearOldMeal(e, turn) {
  if (!e.mealTaint || e.mealTaint.until > turn) return;
  e.color = e.naturalColor;
  delete e.mealTaint;
}

export function bodies(g, depth, roomId) {
  const animals = g.dungeon.levels[depth]?.animals || [];
  return [...animals, ...g.lords].filter(
    (e) =>
      living(e) &&
      !e.inTransit &&
      !(e.underUntil > g.dungeon.levels[depth].lifeTurn) &&
      e.depth === depth &&
      e.room === roomId,
  );
}

export function free(g, e, depth, room, x, y, spawn = false) {
  const occupants = bodies(g, depth, room.id);
  const approach = g.dungeon.levels[12]?.throneApproach;
  for (let sy = y; sy < y + (e.height || 1); sy++) {
    for (let sx = x; sx < x + (e.width || 1); sx++) {
      if (
        sx < 1 ||
        sy < 1 ||
        sx > 5 ||
        sy > 5 ||
        !room.tiles[sy * 7 + sx] ||
        room.tiles[sy * 7 + sx].includes('wall')
      )
        return false;
      if (g.depth === depth && g.room === room.id && g.x === sx && g.y === sy) return false;
      if (
        depth === 12 &&
        (room.id === 4 || (room.id === approach?.room && sx === approach.x && sy === approach.y))
      )
        return false;
      if (occupants.some((o) => o !== e && occupies(o, sx, sy))) return false;
      if (
        room.features.some(
          (f) =>
            f.x === sx &&
            f.y === sy &&
            !(f.stock && !usesPreFormat18Rules(g)) &&
            !['item', 'carcass', 'stock', 'lantern'].includes(f.kind) &&
            !(f.kind === 'hole' && f.hatch?.shut) &&
            !(f.kind === 'ceiling' && f.abyss),
        )
      )
        return false;
      if (
        spawn &&
        g.dungeon.entry?.depth === depth &&
        g.dungeon.entry.room === room.id &&
        g.dungeon.entry.x === sx &&
        g.dungeon.entry.y === sy
      )
        return false;
    }
  }
  return true;
}

export function openSpot(g, e, depth, room, rng) {
  const cells = [];
  for (let y = 1; y <= 5; y++) for (let x = 1; x <= 5; x++) cells.push({ x, y });
  return shuffle(rng, cells).find((p) => free(g, e, depth, room, p.x, p.y, true));
}

export function approach(g, e, room, target, rng, away = false) {
  const moves = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && free(g, e, e.depth, room, e.x + dx, e.y + dy))
        moves.push({ x: e.x + dx, y: e.y + dy });
    }
  if (!moves.length) return false;
  const score = (p) => Math.abs(p.x - target.x) + Math.abs(p.y - target.y);
  shuffle(rng, moves).sort((a, b) => (score(a) - score(b)) * (away ? -1 : 1));
  if (away ? score(moves[0]) <= score(e) : score(moves[0]) >= score(e)) return false;
  Object.assign(e, moves[0]);
  return true;
}

export function updateHealth(g, level) {
  level.lifeRatio = level.lifeWhole
    ? level.animals.filter(living).reduce((n, e) => n + POINTS[e.size], 0) / level.lifeWhole
    : 0;
  level.healthy =
    level.lifeRatio >= 0.5 && !g.lords.some((lord) => living(lord) && lord.homeDepth === level.depth);
}

export function animalDeath(g, animal, byPlayer = false) {
  const level = g.dungeon.levels[animal.depth];
  const room = level.rooms[animal.room];
  animal.hp = 0;
  animal.state = 'dead';
  animal.hostile = false;
  const friend = animal.friend;
  animal.friend = false;
  if (friend && g.depth === animal.depth && g.room === animal.room && g.effects) {
    g.effects.mourning = { left: 250, power: 1 };
    g.mood = Math.max(0.65, g.mood);
  }
  if (animal.species === 16 && animal.group) {
    for (const mate of level.animals.filter((a) => a !== animal && a.group === animal.group && living(a))) {
      mate.mourning = true;
      mate.state = 'bereft';
    }
  }
  const meat =
    animal.species === 2 ? 0 : Math.max(1, Math.round(MEALS[animal.size] * (1 + animal.vigour / 4)));
  const corpse = {
    kind: 'carcass',
    name: animal.name,
    color: animal.color,
    species: animal.species,
    taint: Math.max(animal.mealTaint?.weight ?? 1, animal.taint ?? 0),
    x: animal.x,
    y: animal.y,
    meat,
    age: 0,
    goldenKey: animal.species === 1,
    size: animal.size,
    icon: '%',
  };
  if (animal.species === 25) {
    for (let y = Math.max(1, animal.y - 1); y <= Math.min(5, animal.y + 1); y++) {
      for (let x = Math.max(1, animal.x - 1); x <= Math.min(5, animal.x + 1); x++) {
        const i = y * 7 + x;
        if (room.tiles[i] === 'wall') continue;
        room.fire[i] = 20;
        room.tiles[i] = 'fire';
      }
    }
    room.phoenixAsh = { x: animal.x, y: animal.y, due: level.lifeTurn + 320 };
  } else room.features.push(corpse);
  if (byPlayer) {
    const shell = g.lords.find(
      (l) => living(l) && l.id === 3 && l.depth === animal.depth && l.state !== 'asleep',
    );
    const tithe = shell ? Math.floor(animal.love / 2) : 0;
    if (shell) shell.taken += tithe;
    receiveLove(g, animal.love - tithe);
  }
  updateHealth(g, level);
}
