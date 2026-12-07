import { waterPosition } from './resources-water.js';
import { frame, light, litFov } from '../src/fov.js';
import { CONFIG } from '../src/config.js';
import { TEXT } from '../src/text.js';
import { paintEsoteric } from '../esoteric/edition.js';
import { itemMask } from '../esoteric/symbols.js';
import { passageFloor } from '../esoteric/terrain.js';
import { animalName, recognizeNearby } from './life-watch.js';
import { LORDS } from './life-lords.js';
import { entitiesAt } from './life.js';
import { brokenWord, playerLight, status } from './resources.js';
import { goods } from './resources-catalog.js';
import { featureAt, roomOf } from './travel.js';

const palette = {
  violet: '#b18cff',
  white: '#fff',
  'light blue': '#8fd8ff',
  'deep blue': '#5b78ff',
  'light yellow': '#fff7a0',
  'deep yellow': '#f0b12c',
  flesh: '#f3b49c',
  red: '#ff5a48',
  'light green': '#9cf06a',
  'deep green': '#2fb35c',
  black: '#8b8198',
};
const materialInks = {
  chalk: 'var(--chalk)',
  steel: 'var(--steel)',
  wood: 'var(--rope)',
  gold: 'var(--sulphur)',
  flame: '#ff9a3c',
};
const itemSigns = {
  weapon: '↑', ammo: '↑', armour: '[', clothing: 'c', pack: '(', bag: '(',
  vessel: '!', food: '%', meat: '%', book: '?', light: '¤', tool: '/', key: '/',
  dynamite: '/', battery: '±', ladder: 'H',
};
const usualInk = {
  weapon: 'steel', ammo: 'wood', armour: 'steel', pack: 'wood', bag: 'wood',
  ladder: 'wood', light: 'steel', key: 'steel', battery: 'flame',
};
// Table entries whose ink differs from the rest of their kind. An ordinary
// tool is chalk, including the wraps, small packets and book of matches.
const itemInks = {
  club: 'wood', staff: 'wood', sling: 'wood', bow: 'wood', 'wooden spear': 'wood',
  'bone club': 'chalk', 'broken bottle': 'chalk', 'wooden shield': 'wood',
  'leather armour': 'wood', 'hard hat': 'chalk', cooler: 'chalk', 'plastic bag': 'chalk',
  box: 'steel', candle: 'chalk', torch: 'wood', hook: 'steel', 'aluminium ladder': 'steel',
  shovel: 'steel', pickaxe: 'steel', crowbar: 'steel', sickle: 'steel', whetstone: 'steel',
  'hand net': 'wood', flute: 'wood', snare: 'steel', 'jaw trap': 'steel', filter: 'steel',
  'lamp oil': 'steel', key: 'steel', 'golden key': 'gold',
};
const baseKinds = {
  bed: 'bed',
  closet: 'closet',
  chest: 'chest',
  hole: 'hole',
  ceiling: 'holeAbove',
  stairsUp: 'upstairs',
  stairsDown: 'stairs',
  passage: 'door',
  wall: 'wall',
  grass: 'grass',
};
const facilitySigns = {
  refrigerator: 'r',
  squeezer: 's',
  healingMachine: '+',
  computer: ':',
  sluice: '=',
  plant: '♣',
  fungus: 'f',
  stone: '*',
  table: 'π',
  rift: '|',
};
const animalSigns = { 1: 'b', 4: 'u', 25: 'c', 32: 's', 45: 't', 48: 'v' };
const groundSigns = { ice: '=', thorns: '#', brambles: '#', roots: '|', seedlings: ',', nest: 'w' };
const characters = { drain: 'o' };
const solid = new Set([
  'closet',
  'chest',
  'bed',
  'table',
  'computer',
  'refrigerator',
  'squeezer',
  'healingMachine',
]);
const hiddenName = (g, e) =>
  e.kind === 'animal' ? animalName(g, e) : e.kind === 'lord' && !e.known ? e.seenAs : e.name;
const nameOf = (f) => f.name ?? f.item?.name ?? f.kind.replace(/([A-Z])/g, ' $1').toLowerCase();
const markArt = (name, art, color) => ({ name, art, color });
const markGlyph = (name, glyph, color) => ({ name, glyph, color });
const inkGlyph = (name, glyph, ink) => ({ name, glyph, ink });
const artUrl = (name) => new URL('./art/' + name + '.png', import.meta.url).href;
const mask = (name) => 'url("' + artUrl(name) + '")';

// A new player has seen only the bedroom. Prepare the masks for the water,
// all the squares of each lord, and the complete signs on the crown page.
export function dungeonArtUrls() {
  const names = ['water'];
  for (const { id, width, height } of LORDS) {
    const name = 'lord-' + id;
    names.push(name);
    if (width * height === 1) continue;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) names.push(name + '-' + x + '-' + y);
  }
  return names.map(artUrl);
}
const isWallLantern = (p, room) => p.kind === 'lantern' || (room.kind === 'chamber' && !p.kind);
const gateSide = (x, y) =>
  x === 3 && y === 0
    ? 'n'
    : x === 6 && y === 3
      ? 'e'
      : x === 3 && y === 6
        ? 's'
        : x === 0 && y === 3
          ? 'w'
          : null;
const hasCrowns = (g) => g.crowns?.length === 3 && g.crowns.every(Boolean);
const compass = { n: 'north', e: 'east', s: 'south', w: 'west' };

export function fixtureBlocks(f) {
  return f && solid.has(f.kind);
}

export function corpseName(f) {
  const corpse = TEXT.thing.corpse;
  if (f.species === 1 || f.goldenKey || !f.name || f.name === 'golden toad' || f.name === corpse) return corpse;
  return f.name + ' ' + corpse;
}

export function litGroundItem(item) {
  return item.lit && (item.kind === 'dynamite' || (item.kind === 'light' && (item.fuel ?? 1) > 0));
}

function looseItemMark(it, name) {
  const kind = it.kind;
  const condition = brokenWord(it);
  const label = condition ? TEXT.readout.modified(condition, name) : name;
  if (kind === 'clothing') return inkGlyph(TEXT.readout.who.pile, 'c', 'chalk');
  if (kind === 'vessel' || it.name === 'bucket') {
    const transparent = ['vial', 'flask', 'jar', 'wine bottle', 'bottle'].includes(it.name);
    const liquid = transparent && it.doses?.[0]?.color;
    return markGlyph(liquid ? label + ' · ' + liquid : label, '!', liquid || null);
  }
  if (kind === 'rope') return { name: label, itemMask: 'rope', ink: 'wood' };
  if (kind === 'light' && it.name === 'torch') return inkGlyph(label, '↑', 'wood');
  if (it.name === 'lamp oil' || it.name === 'alcohol')
    return inkGlyph(label, '!', itemInks[it.name] ?? 'chalk');
  if (it.name === 'fruit' && it.color === 'deep green') return markGlyph(label, 'o', it.color);
  if (!itemSigns[kind]) {
    // Picked fungus, plants and stones retain the signs and colours of their stocks.
    return markGlyph(label, facilitySigns[kind] ?? '!', it.color ?? null);
  }
  if (it.color && (it.element || goods[it.name]?.element || kind === 'book' || kind === 'meat'))
    return markGlyph(label, itemSigns[kind], it.color);
  const lit = litGroundItem(it);
  const ink = lit ? 'flame' : itemInks[it.name] ?? usualInk[kind] ?? 'chalk';
  return inkGlyph(label, itemSigns[kind], ink);
}

function featureMark(f, g, observing = false) {
  const name = f.kind === 'ceiling' ? 'hole above' : nameOf(f),
    it = f.item;
  if (f.kind === 'corpse' || f.kind === 'carcass') {
    const label = corpseName(f);
    return { name: label, base: 'corpse', color: label === TEXT.thing.corpse ? null : f.color };
  }
  if (f.kind === 'lordRemains') return markGlyph('remains of ' + name.toLowerCase(), name[0], f.color);
  if (f.hatch?.shut)
    return markGlyph(f.kind === 'ceiling' ? 'hatch above, shut' : 'hatch, shut', '=', 'white');
  if (f.kind === 'plant' && ['glowing grass', 'purplish grass'].includes(f.name))
    return { name: f.name, base: 'grass', grass: f.name === 'purplish grass' ? 'purple' : 'plain' };
  if (f.abyss && !f.gear)
    return {
      name: f.kind === 'ceiling' ? 'abyss above' : 'abyss',
      base: f.kind === 'ceiling' ? 'holeAbove' : 'hole',
    };
  if (f.abyss && f.kind === 'hole') return { name: 'abyss', base: 'hole' };
  if (f.way === 'slope') return markGlyph('rubble slope', '/', 'white');
  if (f.way === 'chimney') return markGlyph('rock chimney', '|', 'white');
  if (f.way === 'root' && f.kind === 'hole') return { name: 'root, hole', base: 'hole', color: 'deep green' };
  if (f.kind === 'crystal') return markGlyph(f.size + ' crystal', f.size === 'great' ? '✧' : '*', 'white');
  if (f.kind === 'pool') return markGlyph(name, '~', f.dose?.color ?? f.color);
  if (f.kind === 'goldenDoor')
    return f.locked
      ? { name: 'golden door, shut', base: 'golddoor' }
      : { name: 'golden door, open', base: 'door' };
  if (f.kind === 'throneDoor')
    return hasCrowns(g)
      ? { name: 'great door, open', base: 'door', color: 'light yellow' }
      : markGlyph('great door, shut', '≡', 'white');
  if (f.kind === 'trap' || f.kind === 'sprung trap')
    return inkGlyph(name + (f.kind === 'trap' ? ', set' : ', sprung'), '^', 'steel');
  if ((f.kind === 'ceiling' && f.gear?.kind === 'ladder') || f.kind === 'bridge')
    return inkGlyph(f.gear?.name ?? name, 'H', itemInks[f.gear?.name ?? name] ?? 'wood');
  if (f.kind === 'ceiling' && (f.gear || f.way === 'root'))
    return { name: f.gear?.name ?? 'root', base: 'rope', color: f.way === 'root' ? 'deep green' : null };
  if (f.way === 'wheel') return { name: 'wheel', glyph: '0', color: 'white' };
  if (f.locked) return { name: 'stairs, locked', base: 'stairs' };
  if (baseKinds[f.kind])
    return { name: f.way ?? name, base: baseKinds[f.kind], back: f.back, open: !!f.open };
  if (facilitySigns[f.kind]) {
    const label = ['sluice', 'drain'].includes(f.kind) ? name + ', ' + (f.open ? 'open' : 'shut') : name;
    return markGlyph(label, facilitySigns[f.kind], f.color ?? (f.battery ? 'light yellow' : 'white'));
  }
  if (it) {
    const mark = looseItemMark(it, name);
    const position = waterPosition(g, roomOf(g), f);
    if (position) mark.name += ', ' + position;
    if (observing && litGroundItem(it)) mark.name += ', lit';
    return mark;
  }
  return {
    name: f.kind === 'drain' ? name + ', ' + (f.open ? 'open' : 'shut') : name,
    glyph: characters[f.kind] ?? name[0],
    color: f.color ?? 'deep blue',
  };
}
function passageMark(g, room, dir) {
  const p = room.passages[dir];
  const name = compass[dir] + ' passage';
  if (!p) return { name, base: 'door' };
  if (p.kind === 'great door') return featureMark({ kind: 'throneDoor' }, g);
  if (p.kind === 'golden door') return featureMark({ kind: 'goldenDoor', locked: p.closed }, g);
  if (p.closed) {
    if (p.kind === 'bars') return markGlyph('bars, shut', '#', 'white');
    if (p.kind === 'rubble') return { name: 'rubble, choked', glyph: ',', color: 'white' };
    return markGlyph('door, shut', '+', 'white');
  }
  const other = g.dungeon.levels[g.depth].rooms[room.exits[dir]];
  const conditions = [];
  if (p.flood === 0) conditions.push('drained');
  else if (p.kind !== 'open') conditions.push(p.kind);
  if (other?.kind === 'narrow room' && p.kind !== 'narrow') conditions.push('narrow');
  const submerged =
    p.kind === 'flooded' || (p.flood !== 0 && (room.kind === 'throat' || other?.kind === 'throat'));
  if (submerged && p.kind !== 'flooded') conditions.push('under water');
  return {
    name: [name, ...conditions].join(', '),
    base: 'door',
    color: submerged ? 'deep blue' : p.kind === 'thorns' ? 'deep green' : null,
  };
}
function groundMark(g, room, x, y, terrain) {
  if (terrain === 'passage') return passageMark(g, room, gateSide(x, y));
  if (terrain === 'wall') {
    const wall = room.cutWall?.includes(y * 7 + x) ? 'cave' : room.wall;
    const lamp = room.lights?.find((p) => p.x === x && p.y === y && isWallLantern(p, room));
    if (lamp)
      return {
        name: lamp.radius ? 'lantern, lit' : 'lantern, cold',
        base: 'wall',
        lantern: true,
        cold: !lamp.radius,
      };
    return {
      name: wall ? wall + ' wall' : 'wall',
      base: 'wall',
      color: wall === 'thorny' ? 'deep green' : wall === 'crystalline' ? 'light blue' : null,
    };
  }
  if (room.kind === 'abyss' && (x === 1 || x === 5 || y === 1 || y === 5) && !featureAt(room, { x, y }))
    return { name: 'rock ledge', base: 'floor' };
  if (terrain.includes('grass'))
    return { name: terrain, base: 'grass', grass: terrain === 'purplish grass' ? 'purple' : 'plain' };
  if (terrain === 'fire' || terrain === 'burning water') return markGlyph(terrain, '^', 'red');
  if (terrain.includes('water')) {
    if (room.iceUntil > (room.localTurn ?? 0)) return markGlyph('ice', '=', 'light blue');
    const color =
      {
        'strong water': 'light yellow',
        'deep water': 'deep blue',
        'under water': 'deep blue',
        'black water': 'black',
        'foul water': 'violet',
      }[terrain] ?? 'light blue';
    return markArt(terrain, 'water', color);
  }
  const chGround = groundSigns[terrain];
  if (chGround) return markGlyph(terrain, chGround, terrain === 'ice' ? 'white' : 'deep green');
  const ch = {
    bones: ';',
    rubble: ',',
    shards: "'",
    mud: '~',
    'cracked mud': ':',
    web: 'x',
    salt: '.',
    embers: '·',
    straw: '"',
  }[terrain];
  if (ch)
    return {
      name: terrain,
      glyph: ch,
      color:
        { mud: 'deep green', embers: 'red', shards: 'light blue', straw: 'light yellow' }[terrain] ?? 'white',
    };
  return {
    name: terrain,
    base: 'floor',
    color: terrain === 'sand' ? 'light yellow' : terrain === 'ash' ? 'black' : null,
  };
}
function livingMark(g, e, x, y) {
  const name = hiddenName(g, e);
  if (typeof e.icon === 'string' && e.icon.startsWith('lord:')) {
    const part = e.width * e.height > 1 ? '-' + (x - e.x) + '-' + (y - e.y) : '';
    return { ...markArt(name, 'lord-' + e.icon.slice(5) + part, e.color), dim: e.dim || e.jump };
  }
  if (e.icon === 'toad') return { name, base: 'toad', color: e.mealTaint?.color };
  if (Number.isInteger(e.icon)) return markGlyph(name, animalSigns[e.icon] ?? e.name[0], e.color);
  return { name, glyph: e.icon || e.name[0], color: e.color };
}
export function obstacles(room) {
  const t = room.tiles.slice();
  for (const f of room.features) if (f.kind === 'hole' && !f.hatch?.shut) t[f.y * 7 + f.x] = 'hole';
  for (const f of room.features) if (f.kind === 'bridge') t[f.y * 7 + f.x] = 'floor';
  for (const f of room.features)
    if (fixtureBlocks(f)) t[f.y * 7 + f.x] = ['bed', 'chest', 'closet'].includes(f.kind) ? f.kind : 'chest';
  return t;
}
function localLighting(g, player) {
  const room = roomOf(g),
    t = obstacles(room);
  const sources = (room.lights ?? []).filter((p) => p.radius > 0).map((p) => ({ ...p, reach: p.radius }));
  for (const [i, terrain] of room.tiles.entries()) {
    const x = i % 7,
      y = Math.floor(i / 7);
    if (terrain === 'passage') {
      const passage = room.passages[gateSide(x, y)];
      const shut = passage?.closed || (passage?.kind === 'great door' && !hasCrowns(g));
      // The original renderer draws the outline of a gap with the wall. Open
      // mouths also light the ground leading into them, within line of sight.
      t[i] = shut ? 'golddoor' : 'door';
      if (!shut) sources.push({ x, y, reach: CONFIG.light.passage });
    }
    const reach = { 'glowing grass': CONFIG.light.grass, fire: 3.5, embers: 1, 'burning water': 3.5 }[
      terrain
    ];
    if (reach) sources.push({ x, y, reach });
  }
  for (const f of room.features)
    if (f.item?.lit && (f.item.fuel ?? 1) > 0) sources.push({ x: f.x, y: f.y, reach: f.item.radius ?? 2.5 });
  const reach = player ? playerLight(g) : 0;
  if (reach > 0) sources.push({ x: g.x, y: g.y, reach });
  return { terrain: t, lit: light(t, sources) };
}
// Only the square directly under an illuminated mouth receives light from
// above. Looking down carries the observer's real torch to the rim, never to
// the lower room. Nine ceiling cuts share a single reading of the upper room.
export function lighting(g, { player = true, observer = null } = {}) {
  const lights = localLighting(g, player),
    room = roomOf(g),
    overhead = new Map();
  for (const f of room.features) {
    if (f.kind !== 'ceiling' || !f.to || f.hatch?.shut) continue;
    const upper = g.dungeon.levels[f.to.depth]?.rooms[f.to.room];
    if (!upper || upper.features.some((p) => atPoint(p, f.to) && ['chest', 'closet'].includes(p.kind)))
      continue;
    if (!overhead.has(upper)) {
      const playerAbove = observer?.depth === f.to.depth && observer.room === f.to.room;
      overhead.set(upper, localLighting(playerAbove ? observer : { ...g, ...f.to }, playerAbove).lit);
    }
    if (overhead.get(upper)[f.to.y * 7 + f.to.x]) lights.lit[f.y * 7 + f.x] = true;
  }
  return lights;
}
const atPoint = (p, q) => p.x === q.x && p.y === q.y;

export const obscured = (room) =>
  Object.entries(room.gas ?? {}).some(
    ([air, n]) => n >= 4 && ['smoke', 'steam', 'dust', 'fume'].includes(air),
  );
export function vision(g, illumination) {
  const room = roomOf(g);
  if (status(g, 'blind')) return room.tiles.map((_, i) => i === g.y * 7 + g.x);
  const { terrain: t, lit } = illumination ?? lighting(g);
  const horizon = status(g, 'dark gaze') ? 7 : status(g, 'night-eyed') ? 5 : 1;
  const visible = frame(t, litFov(t, g.x, g.y, lit, horizon));
  if (!obscured(room)) return visible;
  return visible.map(
    (v, i) => v && Math.max(Math.abs(g.x - (i % 7)), Math.abs(g.y - Math.floor(i / 7))) <= 1,
  );
}
export function fuseAt(g, x, y) {
  return g.fuse?.depth === g.depth && g.fuse.room === g.room && g.fuse.x === x && g.fuse.y === y;
}

function roomMark(g, room, x, y, observing = false) {
  if (fuseAt(g, x, y))
    return inkGlyph('dynamite, lit', '/', 'flame');
  const f = featureAt(room, { x, y });
  if (f?.kind === 'hole' && f.hatch?.shut) {
    const onLid = room.features.find((p) => p.kind === 'item' && p.x === x && p.y === y);
    if (onLid) {
      const mark = featureMark(onLid, g, observing);
      return { ...mark, name: mark.name + ' · hatch, shut' };
    }
  }
  const m =
    f && !f.depleted && !((f.stock?.count ?? 1) <= 0)
      ? featureMark(f, g, observing)
      : groundMark(g, room, x, y, room.tiles[y * 7 + x]);
  if (fixtureBlocks(f)) m.obstacle = true;
  if (m.obstacle || f?.kind === 'stairsUp' || f?.kind === 'stairsDown') {
    for (const drop of room.features) {
      if (drop.kind === 'item' && drop.x === x && drop.y === y) m.name += ' · ' + featureMark(drop, g, observing).name;
    }
  }
  return m;
}

// Earlier saves remembered a loose object's name and character, but used a
// single yellow ink for most items. Read only the player's saved observation.
function rememberedMark(mark) {
  if (!mark?.glyph || mark.ink || !mark.name) return mark ?? {};
  const lid = ' · hatch, shut';
  if (mark.name.endsWith(lid)) {
    const item = rememberedMark({ ...mark, name: mark.name.slice(0, -lid.length) });
    return { ...item, name: item.name + lid };
  }
  if (mark.glyph === 'c' && mark.name === TEXT.readout.who.pile)
    return inkGlyph(mark.name, 'c', 'chalk');
  const name = mark.name.replace(/^(?:broken|ruined) /, '');
  const it = Object.hasOwn(goods, name) ? goods[name] : null;
  if (!it) return mark;
  if (it.kind === 'ladder' && mark.glyph === 'H')
    return inkGlyph(mark.name, 'H', itemInks[name] ?? 'wood');
  if (['jaw trap', 'snare'].includes(name) && mark.color === 'deep blue' && mark.glyph === name[0])
    return inkGlyph(mark.name, '^', 'steel');
  if (it.kind === 'meat') return mark.glyph === '!' ? { ...mark, glyph: '%' } : mark;
  if (it.kind === 'food' && mark.glyph === '!') return inkGlyph(mark.name, '%', 'chalk');
  if (mark.color !== 'light yellow') return mark;
  // Before the change a light's remembered sign didn't record its flame.
  if (it.kind === 'light' && it.name !== 'torch') return { ...mark, glyph: '¤' };
  return { ...looseItemMark(it, name), name: mark.name };
}

export function rememberRoom(g) {
  const room = roomOf(g);
  room.seen ??= Array(49).fill(false);
  room.memory ??= Array(49).fill(null);
  const illumination = lighting(g);
  const visible = vision(g, illumination);
  if (!status(g, 'blind')) recognizeNearby(g, room, visible, illumination.lit);
  visible.forEach((v, i) => {
    if (v) {
      room.seen[i] = true;
      room.memory[i] = roomMark(g, room, i % 7, Math.floor(i / 7));
    }
  });
}
function airOver(room, i, elapsed) {
  const colors = {
    smoke: 'black',
    steam: 'white',
    dust: 'light yellow',
    fume: 'deep yellow',
    'marsh air': 'light green',
  };
  const entries = Object.entries(room.gas ?? {}).filter(([gas, n]) => colors[gas] && n > 0);
  if (room.essenceGas?.left > 0) entries.push(['essence gas', 4]);
  const entry = entries.sort((a, b) => b[1] - a[1])[0];
  if (!entry) return null;
  const [gas, n] = entry;
  if (gas === 'marsh air' && elapsed % 3 !== 0) return null;
  const phase = (i * 17 + Math.floor(elapsed / 5)) % 9;
  if (phase >= (n >= 4 ? 5 : 2)) return null;
  return markGlyph(
    (n >= 4 ? 'thick ' : 'thin ') + gas,
    gas === 'marsh air' ? '·' : '~',
    colors[gas] ?? room.essenceGas?.color,
  );
}
export function landingDescription(g, x, y) {
  const room = roomOf(g),
    ground = groundMark(g, room, x, y, room.tiles[y * 7 + x]).name;
  const occupant = entitiesAt(g, x, y)[0];
  if (occupant) return hiddenName(g, occupant) + ' · ' + ground;
  const fixture = room.features.find((f) => f.x === x && f.y === y && f.kind !== 'ceiling' && !f.depleted);
  return fixture ? featureMark(fixture, g).name + ' · ' + ground : ground;
}
export function squareDescription(g, x, y, ground) {
  const room = roomOf(g),
    i = y * 7 + x;
  const feature = featureAt(room, { x, y });
  const words = [roomMark(g, room, x, y, true).name];
  const gap = room.passages[gateSide(x, y)];
  if (gap?.kind === 'secret' && gap.closed && Math.max(Math.abs(g.x - x), Math.abs(g.y - y)) <= 1)
    words.push('a draught through the stone');
  const fuse = fuseAt(g, x, y);
  if (!fuse) {
    if (feature?.kind === 'bridge') words.push('lying');
    if (feature?.kind === 'refrigerator' && (feature.battery?.charges ?? feature.charges) > 0) words.push('running');
  }
  if (fuse || ['item', 'bridge', 'trap', 'sprung trap', 'refrigerator'].includes(feature?.kind))
    words.push(ground ?? groundMark(g, room, x, y, room.tiles[i]).name);
  if (room.tiles[i] !== 'wall' && room.tiles[i] !== 'passage') {
    const air = airOver(room, i, g.dungeon.levels[g.depth].elapsed ?? 0);
    if (air) words.push(air.name);
  }
  return TEXT.readout.line(words);
}
export function mapCells(g) {
  const room = roomOf(g),
    shown = vision(g);
  return room.tiles.map((terrain, i) => {
    const x = i % 7,
      y = Math.floor(i / 7),
      visible = shown[i],
      seen = room.seen?.[i];
    const player = x === g.x && y === g.y,
      e = visible && entitiesAt(g, x, y)[0];
    const m = visible ? roomMark(g, room, x, y) : rememberedMark(room.memory?.[i]);
    const background =
      visible && terrain !== 'wall' && terrain !== 'passage'
        ? airOver(room, i, g.dungeon.levels[g.depth].elapsed ?? 0)
        : null;
    const mark = player
      ? { base: 'player', name: 'you' }
      : e
        ? livingMark(g, e, x, y)
        : background && !featureAt(room, { x, y }) && m.base === 'floor'
          ? background
          : m;
    return {
      t: !visible && !seen ? 'void' : (m.base ?? (terrain === 'wall' ? 'wall' : 'floor')),
      state: visible ? 'visible' : seen ? 'remembered' : 'unknown',
      astraMark: mark,
      label: mark.name,
      thing: player ? { kind: 'player' } : e ? { kind: e.icon === 'toad' ? 'toad' : e.kind } : null,
      grass: m.grass,
      open: m.open,
      back: m.back,
      lantern: m.lantern,
    };
  });
}
export function paintAstra(cell, x, y, env) {
  if (!cell?.astraMark || cell.state === 'unknown') return paintEsoteric(cell, x, y, env);
  const m = cell.astraMark,
    fg = m.ink === 'flame' && env?.look === 'paper'
      ? '#b3500f'
      : materialInks[m.ink] ?? palette[m.color] ?? 'var(--chalk)',
    bg = 'var(--unknown)';
  const ink = cell.state === 'remembered' || m.dim ? 'color-mix(in srgb,' + fg + ' 44%,' + bg + ')' : fg;
  let paint;
  if (m.base) {
    paint = paintEsoteric(
      { ...cell, thing: ['player', 'toad'].includes(m.base) ? { kind: m.base } : null, t: m.base },
      x,
      y,
      env,
    );
    if (paint.passage) paint.mask = passageFloor(paint.passage);
    if (m.color) paint.fg = ink;
    if (m.cold && paint.glints) paint.glintInk = 'var(--stone)';
  } else
    paint = {
      ch: m.art || m.itemMask ? '' : (m.glyph ?? '.'),
      fg: ink,
      bg,
      label: m.name,
      mask: m.itemMask ? itemMask(m.itemMask) : m.art ? mask(m.art) : undefined,
    };
  return paint;
}
