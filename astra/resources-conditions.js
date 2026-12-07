import { chance, makeRng, pick } from '../src/rng.js';
import { isStep, NEIGHBOURS } from '../src/path.js';
import { here } from './resources-carry.js';
import { bodies, distance, occupies } from './life-space.js';
import { lighting, obstacles } from './map.js';
import { effectiveWill } from './resources-body.js';
import { usesPreFormat14Rules, usesPreFormat18Rules } from './save-legacy.js';

// Age here is time on the body, independent of the level a condition came from.
const illnesses = {
  surfeit: { hidden: 30, duration: 230, word: 'queasy' },
  'wound-fever': { hidden: 0, duration: 400, word: 'fevered' },
  ague: { hidden: 200, duration: Infinity, word: 'ague' },
  flux: { hidden: 0, duration: 600, word: 'flux' },
  worms: { hidden: 300, duration: Infinity, word: 'worms [in belly]' },
  cough: { hidden: 0, duration: 600, word: 'coughing' },
  fleas: { hidden: 0, duration: Infinity, word: 'lousy' },
  'sacred fire': { hidden: 0, duration: 600, word: 'sacred fire' },
  dance: { hidden: 0, duration: 300, word: 'the dance' },
};
const active = (g, name) => {
  const d = g.illnesses[name];
  return d && d.age >= illnesses[name].hidden;
};
export function infect(g, name, odds = 1) {
  if (!illnesses[name] || g.illnesses[name]) return false;
  // Fixed exposures have already taken hold. For a chance exposure, each
  // point of will changes the existing roll by five points in a hundred.
  const will = odds < 1 ? effectiveWill(g) - (g.residue[0] >= 8 ? 2 : 0) : 10;
  const risk = odds < 1 ? Math.max(0.05, Math.min(0.95, odds + (10 - will) * 0.05)) : odds;
  if (!chance(g.bodyRng, risk)) return false;
  g.illnesses[name] = { age: 0, stage: 0, washed: 0 };
  if (!illnesses[name].hidden) g.logLine?.(illnesses[name].word);
  return true;
}
export function diseaseWords(g, { incubating = false } = {}) {
  return Object.keys(g.illnesses)
    .filter((s) => incubating ? !active(g, s) : active(g, s))
    .map((s) => (s === 'ague' && g.illnesses.ague.shaking ? 'shaking' : illnesses[s].word));
}
export function illnessWeakness(g) {
  return (
    Number(!!active(g, 'surfeit')) +
    Number(!!active(g, 'flux')) +
    Number(!!active(g, 'worms')) +
    Number(!!active(g, 'cough')) +
    2 * Number(!!active(g, 'wound-fever')) +
    (g.illnesses.ague?.shaking ? 2 + g.illnesses.ague.stage : 0)
  );
}
export function appetite(g) {
  return (active(g, 'flux') ? 2 : 1) * (active(g, 'worms') ? 1.5 : 1);
}
export function canWork(g) {
  return (
    !g.illnesses.dance &&
    !g.illnesses.ague?.shaking &&
    !g.effects.crisis &&
    !g.effects.swallowed &&
    !g.effects.still &&
    !g.effects.confused &&
    g.mood < 0.5 &&
    g.residue[2] < 12
  );
}
export function foodExposure(g, item, amount) {
  if (item.keeps && item.age >= item.keeps && item.kind === 'meat') {
    const bad = item.age >= 2 * item.keeps;
    infect(g, 'surfeit', bad ? 0.8 : 0.25);
    if (bad) infect(g, 'flux', 0.45);
  }
  if (item.kind === 'meat' && !item.cooked && g.depth >= 4) infect(g, 'worms', 0.2);
  if (item.name === 'red grass') {
    g.redGrass += amount;
    if (g.redGrass >= 3) {
      infect(g, 'sacred fire');
      g.illnesses['sacred fire'].age = 0;
    }
  }
}
function addHead(g, n) {
  g.residue[2] = Math.min(20, g.residue[2] + n);
  g.residueFloor[2] = Math.min(20, g.residueFloor[2] + n / 5);
}
function hazard(g, p, e) {
  if (e) return e.name;
  if (here(g).features.some((f) => f.kind === 'bridge' && f.x === p.x && f.y === p.y)) return null;
  const r = here(g),
    tile = r.tiles[p.y * 7 + p.x] ?? '';
  if (tile.includes('water')) return 'water';
  if (tile.includes('fire') || tile === 'embers') return 'fire';
  if (r.features.some((f) => f.kind === 'hole' && f.x === p.x && f.y === p.y)) return 'heights';
  if (Object.values(r.gas ?? {}).some((n) => n >= 3)) return 'gas';
  return null;
}
export function balks(g, p, e) {
  if (g.effects.still || g.effects.swallowed || g.effects.asleep || g.collapse > 0) return true;
  const source = hazard(g, p, e);
  if (g.effects.crisis && source === g.lastFright) return true;
  const d = g.dreads[source];
  return !!d && (d.grade >= 3 || d.blockedUntil > g.turn);
}
export function filtersAir(g) {
  const mask = g.items.find((i) => i.slot === 'worn' && i.place === 'face' && !(i.wear >= 3));
  if (mask?.name === 'gas mask' && (mask.filter ?? 200) > 0) return true;
  return ['cloth mask', 'gas mask'].includes(mask?.name) && g.turn % 2 === 1;
}
const stillEfforts = new Set(['wait', 'rest', 'observe', 'read', 'study', 'eat', 'sleep', 'tend', 'speak', 'magic']);
export const keepsStill = (effort) => stillEfforts.has(effort);
// A vented jar lets a specimen be heard wherever it is carried. A wild
// colony sings from its own patch of grass, even before it has been found.
export function cicadaSong(g) {
  const room = g.dungeon?.levels?.[g.depth]?.rooms?.[g.room];
  if (!room) return null;
  const colony = room.stocks?.find((s) => s.name === 'cicadas' && s.count > 0);
  const singsIn = (it) =>
    (it.name === 'cicadas' && !it.dead) ||
    (it.vented && it.specimen?.name === 'cicadas' && !it.specimen.dead) ||
    ((it.name !== 'jar' || it.vented || usesPreFormat14Rules(g)) && it.contents?.some(({ item }) => singsIn(item)));
  const carried = g.items.some(singsIn);
  const fallen = room.features.filter((f) => f.item && singsIn(f.item));
  if (!carried && !colony && !fallen.length) return null;
  const hunting = bodies(g, g.depth, g.room).some(
    (e) => e.state !== 'sleeping' && e.state !== 'asleep' && (e.hostile || e.diet === 'hunter'),
  );
  if (hunting) return 'silent';
  const { lit } = lighting(g);
  const sources = [...fallen];
  if (carried) sources.push(g);
  if (colony) sources.push(colony);
  return sources.some((s) => lit[s.y * 7 + s.x]) ? 'singing' : 'silent';
}
export function mustDance(g, effort, quiet = false) {
  return (
    !!g.illnesses?.dance &&
    (quiet || keepsStill(effort)) &&
    g.hp > 0 &&
    !g.collapse &&
    !['held', 'still', 'swallowed', 'asleep'].some((name) => g.effects[name]) &&
    cicadaSong(g) !== 'singing'
  );
}
export function danceStep(g, effort, quiet = false) {
  if (!mustDance(g, effort, quiet)) return null;
  const room = here(g);
  const ground = obstacles(room);
  const creatures = bodies(g, g.depth, g.room);
  const squares = NEIGHBOURS.map(([dx, dy]) => ({ x: g.x + dx, y: g.y + dy })).filter(({ x, y }) => {
    if (x < 1 || x > 5 || y < 1 || y > 5 || !isStep(ground, g.x, g.y, x, y)) return false;
    if (['wall', 'hole'].includes(ground[y * 7 + x])) return false;
    if (creatures.some((creature) => occupies(creature, x, y))) return false;
    return !room.features.some(
      (f) =>
        f.x === x && f.y === y &&
        !(f.stock && !usesPreFormat18Rules(g)) &&
        !['stock', 'item', 'carcass', 'bridge', 'pool', 'ceiling'].includes(f.kind),
    );
  });
  if (!squares.length) return null;
  g.danceRng ??= makeRng(g.seed ^ 0xda4ce);
  return pick(g.danceRng, squares);
}
export function countDanceStep(g) {
  const dance = g.illnesses?.dance;
  if (dance && ++dance.age >= illnesses.dance.duration) {
    delete g.illnesses.dance;
    g.logLine?.('your feet grow still', 'good');
  }
}
export function conditionsTurn(g, effort) {
  const song = cicadaSong(g);
  if (song !== g.cicadas && (song === 'singing' || (g.cicadas === 'singing' && song === 'silent')))
    g.logLine?.(song === 'singing' ? 'the cicadas sing' : 'the cicadas have fallen silent');
  g.cicadas = song;
  if (song === 'singing' && g.illnesses.dance) {
    delete g.illnesses.dance;
    g.logLine?.('your feet grow still', 'good');
  }
  const r = here(g),
    bridge = r.features.some((f) => f.kind === 'bridge' && f.x === g.x && f.y === g.y),
    tile = bridge ? 'bridge' : r.tiles[g.y * 7 + g.x],
    step = ['move', 'hardStep'].includes(effort),
    wet = tile.includes('water');
  const gas = Object.entries(r.gas ?? {}).find(([, n]) => n >= 3)?.[0];
  const mask = g.items.find((i) => i.place === 'face' && i.slot === 'worn' && !(i.wear >= 3));
  const smoke = !!gas && !g.effects['holding breath'] && !filtersAir(g);
  if (gas && mask?.name === 'gas mask') mask.filter = Math.max(0, (mask.filter ?? 200) - 1);
  g.badAirTurns = smoke ? g.badAirTurns + 1 : 0;
  if (g.badAirTurns >= 10) infect(g, 'cough');
  if (gas === 'marsh air' && g.turn % 25 === 0 && !mask) infect(g, 'ague', 0.1);
  const stock = !bridge && (r.stocks ?? []).find((s) => s.count && s.x === g.x && s.y === g.y);
  if (stock?.name === 'mosquitoes' && g.turn % 10 === 0) infect(g, 'ague', 0.1);
  if (
    stock?.name === 'dance spiders' &&
    step &&
    !g.items.some((i) => i.slot === 'worn' && i.place === 'feet')
  )
    infect(g, 'dance', 0.3);
  if (stock?.name === 'scorpions' && step && chance(g.bodyRng, 0.2))
    g.effects.poisoned = { left: 50, power: 1 };
  if (stock?.name === 'lovers' && g.turn % 50 === 0) g.love = Math.max(0, g.love - 1);
  if (wet) g.effects.wet = { left: 60, power: 1 };
  if (tile === 'ice' || tile === 'cold water')
    if (!g.items.some((i) => i.slot === 'worn' && i.name === 'coat')) g.effects.cold = { left: 60, power: 1 };
  for (const [name, d] of Object.entries(g.illnesses)) {
    if (name === 'dance') continue;
    if (name !== 'cough' || !smoke) d.age++;
    const spec = illnesses[name];
    if (d.age === spec.hidden && spec.hidden > 0) {
      g.logLine?.(spec.word);
      if (name === 'surfeit') g.belly = Math.max(0, g.belly - 1);
    }
    if (active(g, name))
      switch (name) {
        case 'ague':
          d.stage = Math.min(2, Math.floor((d.age - 200) / 1200));
          d.shaking = (d.age - 200) % 400 < 60;
          break;
        case 'worms':
          if (d.age >= 1500 && d.age % 300 === 0) addHead(g, 1);
          break;
        case 'fleas':
          d.washed = wet ? d.washed + 1 : 0;
          d.smoked = gas === 'smoke' ? (d.smoked ?? 0) + 1 : 0;
          if (d.washed >= 5 || d.smoked >= 20) delete g.illnesses[name];
          break;
        case 'cough':
          if (chance(g.bodyRng, 0.05)) {
            for (const e of r.animals ?? [])
              if (e.state === 'sleeping') {
                e.state = 'awake';
                e.awakeAt = 0;
              }
          }
          break;
        case 'wound-fever':
          if (d.age === 300 && !d.washed && chance(g.bodyRng, 0.45)) {
            const w = g.injuries.find((w) => w.festering);
            if (w) w.grade = Math.min(4, w.grade + 1);
            d.age = 0;
          }
          break;
        case 'sacred fire':
          if (d.age % 300 === 0) {
            g.injuries.push({ name: 'burnt arm', grade: 2, remaining: 600 });
            addHead(g, 2);
          }
          break;
      }
    if (d.age >= spec.duration) {
      delete g.illnesses[name];
    }
  }
  for (const w of g.injuries)
    if (
      !w.washed &&
      (!w.tended || w.ragged) &&
      w.grade >= 2 &&
      !w.festering &&
      g.turn % 150 === 0 &&
      chance(g.bodyRng, 0.12)
    ) {
      w.festering = true;
      infect(g, 'wound-fever');
    }
  const visibleLord = g.lords?.find(
    (l) => l.depth === g.depth && l.room === g.room && l.hp > 0 && l.state !== 'asleep',
  );
  const nearAnimal = r.animals?.find((e) => e.hostile && distance(e, g) <= 2);
  const nearFright = hazard(g, g) ?? visibleLord?.name ?? nearAnimal?.name;
  const inDanger = nearFright && (!['water', 'heights'].includes(nearFright) || g.energy < 2);
  if (inDanger) g.lastFright = nearFright;
  if (g.effects.crisis?.left === 1) {
    g.mood = 0.6;
    g.crises++;
    g.nightmares = 3;
    addHead(g, 2);
    const source = g.lastFright ?? 'the dark',
      d = g.dreads[source] ?? { grade: 0, seen: 0, faced: -300 };
    d.grade = Math.min(3, d.grade + 1);
    g.dreads[source] = d;
    if (g.crises === 3) g.effects.indifferent = { left: Infinity, power: 1 };
  } else if (!g.effects.crisis) {
    g.strain = g.mood >= 0.9 ? g.strain + 1 : Math.max(0, g.strain - (g.mood < 0.5 ? 1 : 0));
    if (g.strain >= 12) {
      g.strain = 0;
      g.effects.crisis = { left: 20, power: 1 };
      g.logLine?.('crisis');
    }
  }
  for (const [source, d] of Object.entries(g.dreads)) {
    if (source === nearFright) {
      if (!d.seen && d.grade === 2 && chance(g.bodyRng, 0.5)) d.blockedUntil = g.turn + 20;
      d.seen++;
      g.mood = Math.max(0.5, g.mood);
    } else if (d.seen) {
      if (d.seen >= 20 && g.turn - d.faced >= 300 && !g.effects.crisis) {
        if (--d.grade <= 0) delete g.dreads[source];
        else d.faced = g.turn;
      }
      d.seen = 0;
    }
  }
}
