import { chance, float } from '../src/rng.js';
import { TEXT } from '../src/text.js';
import { CONFIG } from '../src/config.js';
import { entitiesAt, strike } from './life.js';
import { removeItem, itemName, layDown } from './resources-carry.js';
import { roomOf } from './travel.js';
import { fixtureBlocks } from './map.js';
import { balks, splashVessel } from './resources.js';

export function aimActions(g, item) {
  if (!g.items.includes(item) || item.slot === 'worn') return [];
  const begin = (weapon, missile, shot) => {
    g.aiming = { weapon, missile, shot };
    g.page = null;
    g.stack = [];
    g.going = null;
    g.logLine(shot ? 'shoot · tap a square' : TEXT.log.throwWhere);
    return 0;
  };
  const options = [{ label: 'throw', run: () => begin(item, item, false) }];
  const bow = item.name.endsWith('bow'),
    sling = item.name.endsWith('sling');
  if ((bow || sling) && item.slot === 'hand' && !(item.wear >= 3)) {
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
  if (!Number.isInteger(to.x) || !Number.isInteger(to.y) || to.x < 0 || to.y < 0 || to.x > 6 || to.y > 6)
    return [];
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
      room.features.some(
        (f) => f.x === x && f.y === y && (fixtureBlocks(f) || (f.kind === 'goldenDoor' && f.locked)),
      )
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
  if ((to.x === g.x && to.y === g.y) || !g.items.includes(weapon) || !g.items.includes(missile)) return 0;
  const path = flight(g, to);
  const end = path.at(-1) ?? { x: g.x, y: g.y };
  const body = entitiesAt(g, end.x, end.y)[0];
  if (balks(g, end, body)) return { turns: 1, effort: 'wait' };
  const name = itemName(missile);
  if (
    !shot &&
    missile.kind === 'vessel' &&
    !missile.gas &&
    !['pot', 'bottle'].includes(missile.name) &&
    missile.doses?.length
  ) {
    splashVessel(g, missile, end);
    g.logLine(TEXT.log.throws(name));
    return { turns: 1, effort: 'attack' };
  }
  let projectile = missile;
  if (shot && missile.name === 'arrows') {
    if (--missile.count <= 0) removeItem(g, missile);
    projectile = { name: 'arrow', kind: 'ammo', size: 'tiny', wear: 0 };
  } else removeItem(g, missile);
  const room = roomOf(g);
  const onSquare = room.features.filter((f) => f.x === end.x && f.y === end.y);
  const hole = onSquare.find((f) => f.kind === 'hole');
  const down =
    hole?.to &&
    !body &&
    end.x === to.x &&
    end.y === to.y &&
    !onSquare.some((f) => ['bridge', 'chest', 'closet'].includes(f.kind));
  if (body && (!shot || chance(g.rng, weapon.name.endsWith('bow') ? 0.75 : 0.7))) {
    if (weapon.damage > 0 && !(weapon.wear >= 3)) strike(g, body, weapon);
    else if (body.kind === 'animal') {
      body.hostile = true;
      body.friend = false;
      body.awakeAt = 0;
      body.state = 'hostile';
      g.logLine('the ' + name + ' hits the ' + body.name);
    }
  }
  const before = projectile.wear ?? 0;
  if (!shot && (projectile.kind === 'weapon' || projectile.name === 'torch')) {
    const wear = CONFIG.wears;
    const group = projectile.name === 'wooden spear' ? 'spear' : projectile.name;
    const risk = (wear.thrown[group] ?? 0.12) * (down ? wear.downHole : 1);
    const roll = float(g.rng);
    projectile.wear = Math.min(3, before + (roll < risk * wear.hard ? 2 : Number(roll < risk)));
  }
  if (projectile.name === 'arrow' && chance(g.rng, 0.3)) projectile.wear = 3;
  if (down) {
    const landing = hole.to;
    layDown(g.dungeon.levels[landing.depth].rooms[landing.room], projectile, landing.x, landing.y);
    g.logLine(TEXT.log.throwsDown(name));
  } else {
    layDown(room, projectile, end.x, end.y);
    if (!body) g.logLine(TEXT.log.throws(name));
    if (projectile.wear > before) {
      g.logLine(
        projectile.wear >= 3
          ? TEXT.log.breaks(name, 'broken')
          : TEXT.log.wears(name, ['good', 'fair', 'poor'][projectile.wear]),
      );
    }
  }
  return { turns: 1, effort: 'attack' };
}
