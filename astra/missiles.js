import { chance } from '../src/rng.js';
import { entitiesAt, strike } from './life.js';
import { removeItem, loose } from './resources-carry.js';
import { roomOf } from './travel.js';
import { balks, splashVessel } from './resources.js';

export function aimActions(g, item) {
  const glass = item.kind === 'vessel' && !item.gas && item.doses?.length && item.name !== 'pot';
  if (item.slot !== 'hand' || item.wear >= 3 || (!glass && item.kind !== 'weapon')) return [];
  const begin = (weapon, missile, shot) => {
    g.aiming = { weapon, missile, shot };
    g.page = null;
    g.stack = [];
    g.going = null;
    g.logLine(shot ? 'shoot · tap a square' : 'throw · tap a square');
  };
  const options = [{ label: 'throw', run: () => begin(item, item, false) }];
  const bow = item.name.endsWith('bow'),
    sling = item.name.endsWith('sling');
  if (bow || sling) {
    const ammo = g.items.find(
      (i) =>
        i.slot !== 'pack' &&
        (bow ? (i.name === 'arrows' || i.name === 'arrow') && !(i.wear >= 3) : i.kind === 'stone'),
    );
    if (ammo) options.unshift({ label: 'shoot', run: () => begin(item, ammo, true) });
  }
  return options;
}
export function flight(g, to) {
  const room = roomOf(g),
    path = [];
  let x = g.x,
    y = g.y;
  const dx = Math.abs(to.x - x),
    dy = -Math.abs(to.y - y),
    sx = Math.sign(to.x - x),
    sy = Math.sign(to.y - y);
  let error = dx + dy;
  while (x !== to.x || y !== to.y) {
    const next = 2 * error;
    if (next >= dy) {
      error += dy;
      x += sx;
    }
    if (next <= dx) {
      error += dx;
      y += sy;
    }
    if (
      room.tiles[y * 7 + x] === 'wall' ||
      room.features.some((f) => f.kind === 'closet' && f.x === x && f.y === y)
    )
      break;
    path.push({ x, y });
    if (entitiesAt(g, x, y).length) break;
  }
  return path;
}
export function release(g, to) {
  const { weapon, missile, shot } = g.aiming;
  g.aiming = null;
  const path = flight(g, to);
  const end = path.at(-1);
  if (!end || !g.items.includes(weapon) || !g.items.includes(missile)) return 0;
  if (balks(g, end, entitiesAt(g, end.x, end.y)[0])) return { turns: 1, effort: 'wait' };
  if (weapon.kind === 'vessel') {
    splashVessel(g, weapon, end);
    return { turns: 1, effort: 'attack' };
  }
  let projectile = missile;
  if (missile.name === 'arrows') {
    if (--missile.count <= 0) removeItem(g, missile);
    projectile = { name: 'arrow', kind: 'ammo', size: 'tiny', wear: 0 };
  } else removeItem(g, missile);
  const body = entitiesAt(g, end.x, end.y)[0];
  if (body && (!shot || chance(g.rng, weapon.name.endsWith('bow') ? 0.75 : 0.7))) strike(g, body, weapon);
  if (!shot && chance(g.rng, 0.12)) projectile.wear = Math.min(3, (projectile.wear ?? 0) + 1);
  if (projectile.name === 'arrow' && chance(g.rng, 0.3)) projectile.wear = 3;
  const room = roomOf(g);
  const hole = room.features.find((f) => f.kind === 'hole' && f.x === end.x && f.y === end.y);
  if (
    hole &&
    !room.features.some((f) => ['chest', 'closet'].includes(f.kind) && f.x === end.x && f.y === end.y)
  ) {
    const landing = hole.to;
    g.dungeon.levels[landing.depth].rooms[landing.room].features.push({
      kind: 'item',
      name: projectile.name,
      item: projectile,
      x: landing.x,
      y: landing.y,
    });
  } else loose(g, projectile, end.x, end.y);
  return { turns: 1, effort: 'attack' };
}
