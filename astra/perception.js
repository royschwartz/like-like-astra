// The sense page follows the original four paragraphs. It describes the air and
// ground here, and signs that actually carry through an adjoining passage.
import { TEXT } from '../src/text.js';
import { bodies, occupies } from './life-space.js';
import { corpseName, fuseAt, litGroundItem, vision, squareDescription } from './map.js';
import { brokenWord } from './resources.js';
import { cicadaSong } from './resources-conditions.js';
import { itemName } from './resources-carry.js';
import { shaftObservation, shaftSound } from './travel.js';

export function visibleCreatures(g) {
  if (!g.depth) return [];
  const here = bodies(g, g.depth, g.room);
  if (!here.length) return [];
  const seen = vision(g);
  return here.filter(e => seen.some((lit, i) => lit && occupies(e, i % 7, Math.floor(i / 7))));
}

export const visibleHostile = g => visibleCreatures(g).some(e => e.hostile);

const S = TEXT.sense;
const water = (tile) => tile.includes('water');
const fire = (room) => Object.keys(room.fire ?? {}).length > 0;
const openHole = (room) => room.features.some(f => f.kind === 'hole' && !f.hatch?.shut &&
  !room.features.some(other => ['bridge', 'chest', 'closet'].includes(other.kind) && other.x === f.x && other.y === f.y));
const runningFridge = (room) => room.features.some(f => f.kind === 'refrigerator' && f.charges > 0);
const lit = (room) => room.lights?.some(light => light.radius > 0);

function soundFrom(room, side) {
  if (openHole(room)) return 'a stone falls a long way to the ' + side;
  if (room.kind === 'young river' && room.tiles.some(water)) return S.rumble(side);
  if (room.kind === 'falls' && room.tiles.some(water)) return 'water breaks on rock to the ' + side;
  if (runningFridge(room)) return 'a low hum comes from the ' + side;
  if (room.features.some(f => f.kind === 'stairsDown')) return 'a hollow echo comes from the ' + side;
  if (fire(room)) return 'you hear a fire to the ' + side;
  return null;
}

const groundSmell = {
  grass: S.room.first.smell, dirt: 'the dirt smells cool', water: 'the air smells of wet stone',
  ash: 'the smell of ashes stays in your nose', roots: 'the roots smell of earth',
  straw: 'there is a dry smell of straw', bone: 'the air smells of old bones',
  sand: 'there is dust in the air', mud: 'there is a sour smell of mud',
};

function colorOf(g, room, gas) {
  const living = bodies(g, g.depth, g.room);
  if (living.some(e => e.hostile) || fire(room)) return 'red';
  if (gas === 'fume') return 'deep-yellow';
  if (gas === 'smoke' || gas === 'dead air') return 'black';
  if (gas === 'steam') return 'white';
  if (living.length) return 'deep-yellow';
  return room.color?.replaceAll(' ', '-') ?? 'flesh';
}

export function sensedRoom(g) {
  const level = g.dungeon.levels[g.depth], room = level.rooms[g.room];
  const song = cicadaSong(g);
  const cicadas = song === 'singing' ? 'the cicadas sing' : song === 'silent' ? 'the cicadas have fallen silent' : '';
  if (!g.depth) {
    const lines = Object.values(S.room.top);
    if (cicadas) lines[1] += '. ' + cicadas;
    return { color: 'flesh', lines };
  }
  const entry = g.dungeon.entry;
  const first = g.depth === entry.depth && g.room === entry.room;
  const gas = Object.keys(room.gas ?? {}).filter(k => room.gas[k] > 0)
    .sort((a, b) => room.gas[b] - room.gas[a])[0];
  const isWet = room.tiles.some(water);
  const sound = [], light = [], smells = [];
  let breeze;
  for (const [dir, id] of Object.entries(room.exits)) {
    const pass = room.passages[dir], next = level.rooms[id], side = S.side[dir];
    if (pass.kind === 'secret' && pass.closed) {
      breeze = 'a draught stirs against the ' + side + ' wall';
    }
    if (pass.closed || pass.kind === 'flooded') continue;
    const heard = soundFrom(next, side);
    if (heard) sound.push(first && dir === 'w' && runningFridge(next) ? S.rumble(side) : heard);
    if (next.kind === 'lantern room' && lit(next)) light.push('light spills in from the ' + side);
    if (level.draught?.some(([from, to]) => from === id && to === room.id)) {
      breeze = S.breeze(side);
      if (next.gas?.smoke > 0) smells.push('the breeze carries smoke');
    }
  }
  const isFire = fire(room);
  const sight = isFire ? 'the ground is alight' : first ? S.rock('room') :
    room.wall === 'straight' ? 'the walls are straight and close' :
    room.tiles.includes('glowing grass') ? 'the grass gives off a green light' :
    room.tiles.includes('ice') ? 'light catches in the ice' : S.rock(room.kind === 'narrow room' ? 'passage' : 'room');
  if (room.features.some(f => f.kind === 'hole' && f.hatch?.shut)) {
    const seen = vision(g);
    if (room.features.some(f => f.kind === 'hole' && f.hatch?.shut && seen[f.y * 7 + f.x]))
      light.push('a hatch lies flush with the floor');
  }
  if (openHole(room)) {
    const shafts = room.features.filter(f => f.kind === 'hole' && !room.features.some(other =>
      ['bridge', 'chest', 'closet'].includes(other.kind) && other.x === f.x && other.y === f.y));
    const audible = shafts.map(f => shaftSound(g, f)).filter(Boolean);
    if (audible.length) sound.unshift(...new Set(audible));
  }
  else if (runningFridge(room)) sound.unshift('the motor is humming');
  else if (room.kind === 'young river' && isWet) sound.unshift('the water runs over stone');
  const smell = gas === 'smoke' ? 'the air smells of smoke' : gas === 'fume' ? 'the air has a sharp yellow smell' :
    first ? S.room.first.smell : groundSmell[room.ground] ?? (isWet ? groundSmell.water : 'there is little smell');
  const feel = gas === 'steam' ? 'the air is hot and wet' : gas === 'dead air' ? 'the air weighs on your chest' :
    gas === 'dust' ? 'dust catches in your throat' : first ? S.room.first.feel :
    room.tiles.includes('ice') ? 'the cold reaches you through the ground' : isFire ? 'heat rises from the floor' :
    isWet ? 'the air is damp' : 'the stone is cool';
  if (cicadas) sound.push(cicadas);
  const sentences = parts => [...new Set(parts.filter(Boolean))].join('. ');
  return { color: colorOf(g, room, gas), lines: [
    sentences([sight, ...light]), sentences(sound.length ? sound : ['the room is quiet']),
    sentences([smell, ...smells, first && S.faint]), sentences([feel, breeze]),
  ] };
}

export function worthSensing(g) {
  const room = g.dungeon.levels[g.depth].rooms[g.room];
  return !room.sensedAs || room.sensedAs !== JSON.stringify(sensedRoom(g));
}

// Inspecting an object is separate from naming the page you open by bumping
// it. The original hold reports a loose object and the ground underneath it.
export function observeSquare(g, x, y, f) {
  const room = g.dungeon.levels[g.depth].rooms[g.room];
  const terrain = room.tiles[y * 7 + x];
  const r = TEXT.readout;
  const ground = terrain === 'floor' || terrain === 'tile' ? r.ground.plainTile :
    terrain === 'glowing grass' ? r.ground.grass : terrain;
  if (fuseAt(g, x, y)) return squareDescription(g, x, y, ground);
  if (f?.kind === 'item') {
    const it = f.item;
    const name = it.kind === 'clothing' ? r.who.pile : [brokenWord(it), itemName(it)].filter(Boolean).join(' ');
    return r.line([name, ...(litGroundItem(it) ? ['lit'] : []), ground]);
  }
  if (f?.kind === 'hole' || f?.kind === 'ceiling') {
    if (f.kind === 'hole' && f.hatch?.shut) return squareDescription(g, x, y);
    const shaft = shaftObservation(f);
    if (shaft) return shaft;
    if (f.kind === 'ceiling' && f.gear) return f.gear.name;
    return r.line([r.who.hole, f.gear?.name ?? f.way].filter(Boolean));
  }
  if (f?.kind === 'goldenDoor') return r.who.golddoor;
  if (f?.kind === 'carcass' || f?.kind === 'corpse') return r.line([corpseName(f), ground]);
  if (!f && (terrain === 'floor' || terrain === 'tile' || terrain === 'glowing grass')) return ground;
  return squareDescription(g, x, y, ground);
}
