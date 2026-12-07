import { chance, float } from '../src/rng.js';
import { TEXT } from '../src/text.js';
import { CONFIG } from '../src/config.js';
import { entitiesAt, strike } from './life.js';
import { removeItem, itemName, layDown } from './resources-carry.js';
import { isGlassContainer, newItem } from './resources-catalog.js';
import { usesPreFormat8Rules } from './save-legacy.js';
import { roomOf } from './travel.js';
import { fixtureBlocks } from './map.js';
import { balks, splashVessel, spillWater, giveCreatureDose } from './resources.js';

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
      ['wall', 'passage'].includes(room.tiles[y * 7 + x]) ||
      room.features.some(
        (f) =>
          f.x === x &&
          f.y === y &&
          (fixtureBlocks(f) || ['stairsUp', 'stairsDown', 'goldenDoor'].includes(f.kind)),
      )
    )
      break;
    path.push({ x, y });
    if (entitiesAt(g, x, y).length) break;
  }
  return path;
}
// A line can cross an open hole. It falls through only if aimed at the hole;
// stopped by a wall beyond it, it lies on the last ground it crossed.
function landingAt(g, path, to) {
  const room = roomOf(g);
  for (let i = path.length - 1; i >= 0; i--) {
    const p = path[i];
    if (
      (p.x === to.x && p.y === to.y) ||
      entitiesAt(g, p.x, p.y).length ||
      !room.features.some((f) => f.kind === 'hole' && !f.hatch?.shut && f.x === p.x && f.y === p.y)
    )
      return p;
  }
  return { x: g.x, y: g.y };
}
export function release(g, to, events = []) {
  const { weapon, missile, shot } = g.aiming;
  g.aiming = null;
  if ((to.x === g.x && to.y === g.y) || !g.items.includes(weapon) || !g.items.includes(missile)) return 0;
  const path = flight(g, to);
  const end = landingAt(g, path, to);
  const body = entitiesAt(g, end.x, end.y)[0];
  const health = body?.hp;
  if (balks(g, end, body)) return { turns: 1, effort: 'wait' };
  const name = itemName(missile);
  const glass =
    !shot && isGlassContainer(missile) && !(missile.wear >= 3) &&
    (missile.name !== 'jar of honey' || !usesPreFormat8Rules(g));
  let projectile = missile;
  if (shot && missile.name === 'arrows') {
    if (--missile.count <= 0) removeItem(g, missile);
    projectile = newItem('arrow');
    if (missile.coat?.uses > 0) {
      projectile.coat = { ...missile.coat, uses: 1 };
      if (--missile.coat.uses === 0) delete missile.coat;
    }
  } else if (!glass) removeItem(g, missile);
  const initialWear = projectile.wear ?? 0;
  const room = roomOf(g);
  const onSquare = room.features.filter((f) => f.x === end.x && f.y === end.y);
  const hole = onSquare.find((f) => f.kind === 'hole');
  const down =
    hole?.to &&
    !hole.hatch?.shut &&
    !body &&
    end.x === to.x &&
    end.y === to.y &&
    !onSquare.some((f) => ['bridge', 'chest', 'closet'].includes(f.kind));
  if (glass) {
    if (missile.doses?.length) {
      splashVessel(g, missile, down ? hole.to : end);
      delete missile.stone;
    } else removeItem(g, missile);
    if (missile.name !== 'jar of honey') missile.doses = [];
    missile.wear = 3;
  }
  if (!shot && missile.name === 'pot' && missile.water) spillWater(g, missile, body);
  const onTarget = body && (!shot || chance(g.rng, weapon.name.endsWith('bow') ? 0.75 : 0.7));
  if (onTarget) {
    if (weapon.damage > 0) strike(g, body, weapon, { ranged: true });
    else if (body.kind === 'animal') {
      body.hostile = true;
      body.friend = false;
      body.awakeAt = 0;
      body.state = 'hostile';
      g.logLine('the ' + name + ' hits the ' + body.name);
    }
    if (shot && projectile.coat?.uses) {
      if (body.hp > 0) giveCreatureDose(g, body, projectile.coat);
      delete projectile.coat;
    }
  }
  if (body) {
    const dmg = Math.max(0, health - body.hp);
    events.push({ type: 'attack', by: 'player', x: end.x, y: end.y, hit: !!onTarget, dmg });
    if (health > 0 && body.hp <= 0) events.push({ type: 'kill', x: end.x, y: end.y });
  }
  if (projectile.kind === 'battery' && projectile.charges > 0 && chance(g.rng, 0.25)) projectile.charges--;
  if (!shot && projectile.damage && projectile.kind !== 'ammo') {
    const wear = CONFIG.wears;
    const group = projectile.name === 'wooden spear' ? 'spear' : projectile.name;
    const risk = (wear.thrown[group] ?? 0.12) * (down ? wear.downHole : 1);
    const roll = float(g.rng);
    projectile.wear = Math.min(
      3,
      (projectile.wear ?? 0) + (roll < risk * wear.hard ? 2 : Number(roll < risk)),
    );
  }
  if (shot && projectile.name === 'arrow' && chance(g.rng, 0.3)) projectile.wear = 3;
  const landing = down ? hole.to : end;
  const landingRoom = down ? g.dungeon.levels[landing.depth].rooms[landing.room] : room;
  const position = layDown(landingRoom, projectile, landing.x, landing.y);
  if (glass) {
    const contents = (projectile.contents ?? []).map((e) => e.item);
    contents.push(...[projectile.specimen, projectile.stone].filter(Boolean));
    for (const stored of contents) layDown(landingRoom, stored, position.x, position.y);
    delete projectile.contents;
    delete projectile.specimen;
    delete projectile.stone;
  }
  if (down) {
    g.logLine(TEXT.log.throwsDown(name));
  } else {
    if (!body) g.logLine(TEXT.log.throws(name));
    if (projectile.wear > initialWear) {
      g.logLine(
        projectile.wear >= 3
          ? TEXT.log.breaks(name, 'broken')
          : TEXT.log.wears(name, ['good', 'fair', 'poor'][projectile.wear]),
      );
    }
  }
  const where = down ? end : position;
  events.push({ type: 'throw', x: where.x, y: where.y });
  return { turns: 1, effort: 'attack' };
}
