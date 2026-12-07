import { survey, surveyReport } from './plan.js';
import { usesPreFormat6Rules, usesPreFormat11Rules } from './save-legacy.js';
import { lighting, vision } from './map.js';
import { los } from '../src/fov.js';
import { canWork, diseaseWords } from './resources-conditions.js';
import { chance } from '../src/rng.js';
import {
  affect,
  effectiveWill,
  loadResidue,
  seatCondition,
  stateOfMind,
  status,
  weakness,
} from './resources-body.js';
import { hand, here, removeItem } from './resources-carry.js';
import { applyDose, addDose, squeezeable } from './resources-matter.js';
import { bodies, distance, occupies } from './life-space.js';

const catalog = {
  'vital magic': [
    ['inner fire', 1, 3],
    ['vital force', 1, 1],
    ['animal step', 2, 1],
    ['long breath', 2, 1],
    ['stable bone', 2, 3],
    ['whole flesh', 2, 3],
    ['birth of the seed', 2, 3],
    ['open essence', 1, 1],
    ['wild heart', 3, 1],
    ['gift of the wound', 3, 30],
    ['dead face', 3, 1],
  ],
  prayer: [
    ['small fortune', 1, 3, 'OPHIEL'],
    ['open earth', 1, 3, 'ARATRON'],
    ['voice of peace', 1, 3, 'OPHIEL'],
    ['solid water', 2, 3, 'PHUL'],
    ['purity of the flesh', 1, 3, 'PHUL'],
    ['constant knot', 1, 3, 'OPHIEL'],
    ['house of return', 2, 30, 'OPHIEL'],
    ['dream of health', 3, 3, 'PHUL'],
    ['great help', 3, 1, 'PHUL'],
    ['eternal moment', 5, 1, 'ARATRON'],
    ['return of the shadow', 3, 1, 'ARATRON'],
  ],
  divination: [
    ['aware gaze', 1, 1],
    ['secret taste', 1, 3],
    ['meaning of the letter', 1, 3],
    ['mirror of the self', 1, 3],
    ['result of the union', 2, 3],
    ['dark gaze', 2, 1],
    ['plan of the ground', 2, 30],
    ['vertical gaze', 2, 3],
    ['sense of the living', 3, 3],
    ['truth of the shadow', 3, 3],
    ['gaze of justice', 3, 1],
  ],
};
const colors = { 'vital magic': 'red', prayer: 'light blue', divination: 'light yellow' };
const ACTS = Object.fromEntries(
  Object.entries(catalog).flatMap(([school, spells]) =>
    spells.map(([name, cost, turns, god], i) => [
      name,
      { name, school, cost, turns: turns === 3 ? 10 : turns, god, degree: i < 5 ? 0 : i < 8 ? 1 : 2 },
    ]),
  ),
);
export function book(school, edition) {
  const range = [
    [0, 1],
    [1, 2],
    [2, 5],
    [5, 8],
    [8, 11],
  ][edition];
  return {
    kind: 'book',
    description:
      edition < 2
        ? 'a few pages, stapled'
        : edition === 4
          ? 'a thick book, bound in leather'
          : 'a thin book. a cloth cover',
    name: edition < 2 ? 'pamphlet' : edition === 4 ? 'large book' : 'book',
    school,
    color: colors[school],
    size: edition < 2 ? 'tiny' : edition === 4 ? 'medium' : 'small',
    acts: catalog[school].slice(...range).map((r) => r[0]),
    wear: 0,
  };
}
export function lightForReading(g) {
  // Seeing the square beside you (or seeing by dark gaze) is different from
  // real light on the page. Use the very same illumination as the map.
  return !!lighting(g).lit[g.y * 7 + g.x];
}
export function readingRefusal(g, it) {
  if (it.wear >= 3) return 'the pages are ruined';
  if (it.slot !== 'hand') return 'hold the book to read it';
  if (status(g, 'blind')) return 'you cannot see the page';
  if (!lightForReading(g)) return 'too dark to read';
  if (
    !canWork(g) ||
    ['afraid', 'enraged', 'anguish', 'confused', 'demented', 'crisis'].includes(stateOfMind(g))
  )
    return 'you cannot settle to read';
  return null;
}

// The bookmark is plain data. It can survive a phone being put away halfway
// through a page; completion and progress always refer to the actual book.
export function readingJob(g, bookmark) {
  const { it, name, dropped, rate, normalTime, readKey, review } = bookmark;
  const turns = Math.max(1, Math.ceil((normalTime - (it.progress?.[readKey] ?? 0)) / rate));
  return {
    turns,
    effort: 'read',
    activity: { ...bookmark, kind: 'read' },
    quiet: true,
    stopped: 'you stop reading',
    interrupted: () => !usesPreFormat11Rules(g) && it.wear >= 3,
    progress() {
      it.progress ??= {};
      it.progress[readKey] = Math.min(normalTime, (it.progress[readKey] ?? 0) + rate);
    },
    complete() {
      if (it.progress) delete it.progress[readKey];
      if (dropped) g.magic.known = g.magic.known.filter((act) => act !== dropped);
      if (!g.magic.known.includes(name)) g.magic.known.push(name);
      const learned = g.magic.learned[name];
      g.magic.learned[name] =
        review || learned === 'clear' || status(g, 'meaning of the letter') ? 'clear' : 'dim';
      delete g.effects['meaning of the letter'];
      if (it.name === 'large book' && !learned) loadResidue(g, 'deep blue', 1);
      g.logLine?.('the ' + name);
    },
  };
}

export function readingActions(g, it) {
  if (readingRefusal(g, it)) return [];
  const a = [];
  const atTable = here(g).features.some((f) => f.kind === 'table' && distance(f, g) <= 1);
  for (const name of it.acts.slice(0, it.wear === 2 ? -1 : it.acts.length)) {
    const learned = g.magic.learned[name],
      held = g.magic.known.includes(name);
    if (held && learned === 'clear') continue;
    const review = held && learned === 'dim';
    const normalTime = learned && !held ? 30 : 100;
    const rate = (atTable ? 2 : 1) / (stateOfMind(g) === 'anxious' ? 1.5 : 1);
    const readKey = name + ' ' + (review ? 'study' : learned ? 'recall' : 'read');
    const turns = Math.max(1, Math.ceil((normalTime - (it.progress?.[readKey] ?? 0)) / rate));
    const choices = g.magic.known.length >= 5 && !held ? g.magic.known : [null];
    for (const dropped of choices) {
      // Until opened, the first unfamiliar text exposes its cover and position only.
      const label =
        learned || status(g, 'meaning of the letter') ? 'the ' + name : 'act ' + (it.acts.indexOf(name) + 1);
      a.push({
        label:
          (review ? 'study ' : learned && !held ? 'recall ' : 'read ') +
          label +
          (dropped ? ' · forget the ' + dropped : '') +
          ' · ' +
          turns,
        run: () => readingJob(g, { it, name, dropped, rate, normalTime, readKey, review }),
      });
    }
  }
  return a;
}
const titheSlots = new Set(['pocket', 'pack', 'holster']);
const smallest = (g, except) =>
  g.items
    .filter((i) => i !== except && titheSlots.has(i.slot))
    .reverse()
    .sort(
      (a, b) =>
        ['tiny', 'small', 'medium', 'large'].indexOf(a.size) -
        ['tiny', 'small', 'medium', 'large'].indexOf(b.size),
    )[0];
const lasting = (g, s, n) => () => affect(g, s, n);
const mapSpells = new Set([
  'birth of the seed',
  'wild heart',
  'voice of peace',
  'eternal moment',
  'return of the shadow',
  'truth of the shadow',
  'gaze of justice',
]);
const creatureSpells = new Set([...mapSpells, 'gift of the wound']);

function usesFor(g, s) {
  const it = hand(g),
    room = here(g);
  const occupants = creatureSpells.has(s) ? bodies(g, g.depth, g.room) : [];
  const seen = occupants.length ? vision(g) : [];
  const footprint = (entity, test) => {
    for (let y = entity.y; y < entity.y + (entity.height || 1); y++)
      for (let x = entity.x; x < entity.x + (entity.width || 1); x++) if (test(x, y)) return true;
    return false;
  };
  const animals = occupants.filter((e) => footprint(e, (x, y) => los(room.tiles, g.x, g.y, x, y)));
  const visible = occupants.filter((e) => footprint(e, (x, y) => seen[y * 7 + x]));
  const near = animals.filter((e) => footprint(e, (x, y) => distance({ x, y }, g) <= 1));
  const bed = room.features.find((f) => f.kind === 'bed' && distance(f, g) <= 1);
  const one = (run) => (run ? [{ run }] : []);
  const each = (list, apply) =>
    list.map((target) => ({ target: target.name, subject: target, run: () => apply(target) }));
  switch (s) {
    case 'inner fire':
      return one(() => {
        delete g.effects.cold;
        delete g.effects.wet;
        g.belly = Math.max(0, g.belly - 0.1);
        for (const item of g.items) {
          delete item.wetUntil;
          delete item.dampUntil;
        }
      });
    case 'vital force':
      return one(() => {
        g.energy = Math.min(8, g.energy + 4);
        g.awake += 60;
      });
    case 'animal step':
      return one(lasting(g, s, 30));
    case 'long breath':
      return one(lasting(g, 'holding breath', 20));
    case 'stable bone':
      return one(g.injuries.length && lasting(g, s, 150));
    case 'whole flesh':
      return one(() => {
        affect(g, s, 100);
        g.belly = Math.max(0, g.belly - 0.5);
      });
    case 'birth of the seed':
      return each(
        (room.stocks ?? []).filter((f) => distance(f, g) <= 1 && f.count < f.capacity),
        (f) => {
          f.count++;
          f.growAt = (room.localTurn ?? 0) + 1000;
        },
      );
    case 'open essence':
      return one(
        it &&
          squeezeable(it) &&
          (() => {
            room.essenceGas = { color: it.vapour ?? it.color, weight: 1, left: 10 };
            removeItem(g, it);
          }),
      );
    case 'wild heart':
      return [
        {
          run: () => {
            affect(g, 'enraged', 50);
            g.awake += 100;
          },
        },
        ...each(
          near.filter((e) => !e.bane),
          (e) => {
            e.hostile = true;
            e.peace = 0;
            e.enragedUntil = g.turn + 50;
            g.awake += 100;
          },
        ),
      ];
    case 'gift of the wound': {
      const choices = [];
      const recipients = near.filter(
        (e) => (e.friend || ['sleeping', 'asleep', 'knocked out'].includes(e.state)) && !e.bane,
      );
      const small = it?.kind === 'small' && !it.dead ? it : null;
      for (const w of g.injuries)
        for (const e of [...recipients, ...(small && w.grade === 1 ? [small] : [])]) {
          if (w.grade >= 3 && e.size === 'small') continue;
          choices.push({
            target: w.name + ' · ' + e.name,
            subject: e,
            other: w,
            cost: w.grade >= 3 ? 5 : 3,
            run: () => {
              (e.injuries ??= []).push(w);
              e.taint = (e.taint ?? 0) + w.grade;
              g.injuries.splice(g.injuries.indexOf(w), 1);
              if (e.kind === 'small') e.dead = true;
              else {
                e.energy = Math.max(0, e.energy - w.grade);
                e.disabled = Math.max(e.disabled ?? 0, w.grade);
              }
            },
          });
        }
      for (const e of recipients) {
        for (const [key, d] of Object.entries(g.illnesses))
          choices.push({
            target: key + ' · ' + e.name,
            subject: e,
            run: () => {
              (e.illnesses ??= {})[key] = d;
              e.taint = (e.taint ?? 0) + 3;
              e.vigour = Math.max(-2, e.vigour - 1);
              delete g.illnesses[key];
            },
          });
        if (e.size === 'small') continue;
        for (const [seat, n] of g.residue.entries())
          if (n >= 4)
            choices.push({
              target: ['belly', 'heart', 'head'][seat] + ' · ' + e.name,
              subject: e,
              cost: 5,
              run: () => {
                g.residue[seat] = Math.max(g.residueFloor[seat], g.residue[seat] - 4);
                e.taint = (e.taint ?? 0) + 4;
                e.vigour = Math.max(-2, e.vigour - 1);
              },
            });
      }
      return choices;
    }
    case 'dead face':
      return one(lasting(g, s, 30));
    case 'small fortune':
      return one(() => affect(g, 'luck', 300, Math.min(3, (g.effects.luck?.power ?? 0) + 1)));
    case 'open earth':
      return one(lasting(g, s, 100));
    case 'voice of peace':
      return each(
        animals.filter((e) => !e.bane && e.hostile),
        (e) => {
          e.peace = 50;
        },
      );
    case 'solid water':
      return one(
        room.tiles.some((t) => t.includes('water')) &&
          (() => {
            room.iceUntil = (room.localTurn ?? 0) + 30;
            affect(g, s, 30);
          }),
      );
    case 'purity of the flesh':
      return one(
        it?.meals > 0 &&
          !it.purified &&
          (() => {
            it.pureUntil = g.turn + 100;
            it.purified = true;
          }),
      );
    case 'constant knot':
      return each(
        [...g.items, ...room.features.filter((f) => distance(f, g) <= 1 && f.gear).map((f) => f.gear)].filter(
          (i) => i.kind === 'rope' || i.material === 'rope',
        ),
        (i) => {
          i.protectedClimbs = 4;
          i.protectedUntil = g.turn + 200;
        },
      );
    case 'house of return':
      return one(
        bed &&
          (() => {
            g.bed = { depth: g.depth, room: g.room, x: g.x, y: g.y };
          }),
      );
    case 'dream of health': {
      if (!bed || g.awake < 300) return [];
      const targets = [
        ...g.injuries.filter((w) => w.grade < 4).map((w) => ({ name: w.name, kind: 'injury' })),
        ...g.residue.flatMap((n, i) =>
          n > g.residueFloor[i] ? [{ name: ['belly', 'heart', 'head'][i], kind: 'residue', seat: i }] : [],
        ),
        ...(g.nightmares ? [{ name: 'nightmares', kind: 'nightmares' }] : []),
      ];
      return targets.map((t) => ({
        target: t.name,
        run: () => {
          g.dreamOfHealth = t;
          affect(g, s, 1000);
        },
      }));
    }
    case 'great help': {
      const ail = ['choking', 'burning', 'poisoned', 'held', 'blind', 'confused', 'afraid', 'enraged'].find(
        (k) => status(g, k),
      );
      return one(
        (ail || g.bleeding || g.mood >= 0.5) &&
          (() => {
            if (ail) delete g.effects[ail];
            else if (g.bleeding) g.bleeding = 0;
            else g.mood = 0.2;
          }),
      );
    }
    case 'eternal moment':
      return each(visible, (e) => {
        e.held = e.bane ? 3 : 10;
      });
    case 'return of the shadow':
      return each(
        visible.filter((e) => e.bane && !e.held),
        (e) => {
          e.force = 0;
        },
      );
    case 'truth of the shadow':
      return each(visible, (e) => {
        if (e.bane) e.known = true;
        const force =
          e.force <= 0
            ? 'gone'
            : e.force <= e.maxForce / 3
              ? 'low'
              : e.force < e.maxForce
                ? 'waning'
                : 'full';
        const clues = e.bane
          ? [
              e.name,
              e.state,
              e.bane + ' · bane',
              [e.color, e.kin].filter(Boolean).join(', ') + ' · half',
              force,
              e.jump ? 'fading' : 'present',
            ]
          : [e.name, e.state, e.color, e.friend ? 'friendly' : e.hostile ? 'hostile' : 'neutral'];
        g.magic.revelation = { title: e.name, lines: clues };
        g.logLine?.(clues.slice(0, 3).join(', '));
      });
    case 'gaze of justice':
      return each(visible, (e) => {
        e.markedUntil = g.turn + 20;
      });
    case 'vertical gaze':
    case 'sense of the living':
    case 'plan of the ground':
      return one(() => {
        affect(g, s, s === 'sense of the living' ? 100 : 300);
        if (s === 'vertical gaze') {
          g.magic.verticalClouded = false;
          g.magic.verticalPlan = survey(g, s);
        } else if (s === 'sense of the living') g.magic.livingClouded = false;
        else delete g.magic.falseRoom;
        g.magic.planMode = s;
        g.logLine?.(s);
      });
    case 'result of the union': {
      const filled = g.items.filter((i) => i.doses?.length);
      const choices = [];
      for (const [j, left] of filled.entries())
        for (const right of filled.slice(j + 1)) {
          choices.push({
            target: left.name + ' + ' + right.name,
            subject: left,
            other: right,
            run: () => {
              const mix = { doses: [] };
              for (const d of [...left.doses, ...right.doses]) addDose(mix, d);
              const names = mix.doses.map((d) => d.color);
              g.logLine?.(names.join(' + ') || 'empty');
            },
          });
        }
      return choices;
    }
    case 'mirror of the self':
      return one(() => {
        affect(g, s, 100);
        if (!usesPreFormat6Rules(g) && diseaseWords(g, { incubating: true }).length)
          g.mood = Math.min(1, g.mood + 0.1);
      });
    case 'dark gaze':
    case 'meaning of the letter':
      return one(lasting(g, s, 100));
    case 'aware gaze':
    case 'secret taste':
      return one(() => affect(g, s, 50, 3));
  }
  return [];
}
const lengths = [1, 10, 30, 100],
  risks = ['sure', 'slight', 'plain', 'heavy', 'grave'];
const actColors = {
  'inner fire': 'red',
  'vital force': 'flesh',
  'animal step': 'red',
  'long breath': 'light blue',
  'stable bone': 'flesh',
  'whole flesh': 'light green',
  'birth of the seed': 'deep green',
  'wild heart': 'red',
  'gift of the wound': 'violet',
  'dead face': 'white',
  'aware gaze': 'light yellow',
  'secret taste': 'deep yellow',
  'meaning of the letter': 'light yellow',
  'mirror of the self': 'flesh',
  'result of the union': 'deep yellow',
  'dark gaze': 'deep yellow',
  'plan of the ground': 'deep blue',
  'vertical gaze': 'light blue',
  'sense of the living': 'flesh',
  'truth of the shadow': 'violet',
  'gaze of justice': 'light yellow',
};
const gods = {
  OPHIEL: ['violet', 'smallest possession'],
  PHUL: ['white', 'warmth'],
  ARATRON: ['deep blue', 'a quarter meal'],
};
const effectsText = {
  'inner fire': 'cold, wet · lifted',
  'vital force': 'energy +4 · waking +60',
  'animal step': 'quick · 30 turns',
  'long breath': 'holding breath · 20 turns',
  'stable bone': 'injury held · 150 turns',
  'whole flesh': 'mending ×3 · 100 turns',
  'birth of the seed': 'one helping · now',
  'open essence': 'vapour · 10 turns',
  'wild heart': 'enraged · 50 turns',
  'gift of the wound': 'one ill · transferred',
  'dead face': 'unnoticed while still · 30 turns',
  'small fortune': 'one luck · 300 turns',
  'open earth': 'one fall · 100 turns',
  'voice of peace': 'one animal at peace · 50 turns',
  'solid water': 'water bears weight · 30 turns',
  'purity of the flesh': 'one helping · lighter taint',
  'constant knot': 'rope · four climbs',
  'house of return': 'bed · waking place',
  'dream of health': 'one ill · sleep',
  'great help': 'one trouble · lifted',
  'eternal moment': 'held · 3 or 10 turns',
  'return of the shadow': 'one lord · returns',
  'aware gaze': 'three observations',
  'secret taste': 'three foods',
  'meaning of the letter': 'one act · clear',
  'mirror of the self': 'attributes · 100 turns',
  'result of the union': 'mixture · readout',
  'dark gaze': 'sight · 100 turns',
  'plan of the ground': 'one level · 300 turns',
  'vertical gaze': 'above and below · 300 turns',
  'sense of the living': 'living bodies · 100 turns',
  'truth of the shadow': 'true name, bane, force',
  'gaze of justice': 'marked · 20 turns',
};
function actColor(g, s) {
  return s.god ? gods[s.god][0] : (actColors[s.name] ?? hand(g)?.color ?? 'red');
}
function casting(g, s, target) {
  const color = actColor(g, s);
  const degree = Math.floor(
    Object.keys(g.magic.learned).filter((n) => ACTS[n]?.school === s.school && g.magic.learned[n] === 'clear')
      .length / 3,
  );
  const mode = g.magic.pace ?? 'plain';
  const index = Math.max(
    0,
    Math.min(
      lengths.length - 1,
      lengths.indexOf(s.turns) + (mode === 'care' ? 1 : mode === 'hurry' ? -1 : 0),
    ),
  );
  const turns = lengths[index],
    energy = turns >= 30 ? 2 : 1;
  const seat = ['vital magic', 'prayer', 'divination'].indexOf(s.school);
  const { grade, name } = seatCondition(g, seat);
  const weaknessScore = weakness(g),
    will = effectiveWill(g);
  const attuned =
    g.items.some(
      (i) => i.color === color && (i.slot === 'hand' || (i.slot === 'worn' && i.place === 'head')),
    ) || Object.values(g.effects).some((effect) => effect.doseColor === color && effect.left > 0);
  const likes = Math.min(
    2,
    Number(here(g).color === color) +
      Number(attuned) +
      Number(target?.color === color || target?.mealTaint?.color === color),
  );
  const stirred = g.mood >= 0.5 || ['afraid', 'enraged', 'confused'].some((word) => status(g, word));
  const doubts = [
    ...(g.magic.learned[s.name] !== 'clear' ? ['dim'] : []),
    ...Array(Math.max(0, s.degree - degree)).fill('unready'),
    ...(stirred ? ['stirred'] : []),
    ...(g.energy <= 2 ? ['winded'] : []),
    ...Array(Math.max(0, grade - 1)).fill(name),
    ...(weaknessScore >= 6 ? ['failing', 'failing'] : weaknessScore >= 3 ? ['weak'] : []),
    ...(mode === 'hurry' && s.turns > 1 ? ['hurried'] : []),
    ...Array(Math.max(0, Math.floor((10 - will) / 3))).fill('low will'),
  ];
  const steadier =
    Number(mode === 'care') +
    Math.max(0, Math.floor((will - 10) / 3)) +
    Number(s.school === 'divination' && grade === 1) +
    likes;
  const risk = doubts.length - steadier;
  return { color, turns, energy, doubts, risk: Math.max(0, Math.min(4, risk)) };
}
function badAct(g, name) {
  switch (name) {
    case 'mirror of the self':
      if (usesPreFormat6Rules(g)) break;
      affect(g, name, 100);
      g.effects[name].clouded = true;
      break;
    case 'vertical gaze':
      affect(g, name, 300);
      g.magic.verticalClouded = true;
      g.magic.verticalPlan = survey(g, name);
      break;
    case 'sense of the living':
      affect(g, name, 100);
      g.magic.livingClouded = true;
      break;
    case 'plan of the ground': {
      affect(g, name, 300);
      const rooms = Object.values(g.dungeon.levels[g.depth].rooms);
      g.magic.falseRoom = rooms[g.turn % rooms.length].id;
      break;
    }
    case 'vital force':
      g.energy = 0;
      break;
    case 'inner fire':
      g.injuries.push({ name: 'burnt hand', grade: 1, remaining: 100 });
      break;
    case 'animal step':
      affect(g, 'slowed', 60);
      break;
    case 'long breath':
      affect(g, 'still', 3);
      break;
    case 'stable bone':
      affect(g, 'slowed', 50);
      break;
    case 'whole flesh':
      g.belly = Math.max(0, g.belly - 1);
      break;
    case 'open essence':
      if (hand(g) && squeezeable(hand(g))) {
        const it = hand(g);
        removeItem(g, it);
        applyDose(g, { color: it.vapour ?? it.color, weight: 3 });
      }
      break;
    case 'dead face':
      affect(g, 'asleep', 100);
      break;
    case 'wild heart':
      affect(g, 'enraged', 50);
      g.awake += 100;
      break;
    case 'voice of peace': {
      const e = nearbyEnemy(g);
      if (e) e.hostile = true;
      break;
    }
    case 'solid water':
      affect(g, 'solid water', 3);
      break;
    case 'purity of the flesh':
      if (hand(g)?.keeps) hand(g).age += hand(g).keeps;
      break;
    case 'constant knot': {
      const rope = g.items.find((i) => i.kind === 'rope');
      if (rope) rope.uses = Math.max(0, rope.uses - 2);
      break;
    }
    case 'great help':
      g.mood = Math.min(1, g.mood + 0.25);
      break;
    case 'dark gaze':
      affect(g, 'blind', 30);
      break;
    case 'eternal moment': {
      const e = nearbyEnemy(g);
      if (e) e.held = 1;
      break;
    }
    case 'return of the shadow': {
      const l = bodies(g, g.depth, g.room).find((e) => e.bane);
      if (l) {
        l.hostile = true;
        l.state = 'awake';
      }
      break;
    }
    case 'gift of the wound':
      affect(g, 'poisoned', 25);
      break;
    default:
      break;
  }
}
function nearbyEnemy(g) {
  return bodies(g, g.depth, g.room).find((e) => e.hostile) ?? bodies(g, g.depth, g.room)[0];
}
function paid(g, s) {
  if (s.god === 'OPHIEL') {
    const gift = smallest(g);
    if (gift) removeItem(g, gift);
  }
  if (s.god === 'PHUL') affect(g, 'cold', 60);
  if (s.god === 'ARATRON') g.belly = Math.max(0, g.belly - 0.25);
  if (s.god) g.magic.gods[s.god] = true;
  if (s.school === 'divination')
    g.mood = Math.min(
      1,
      g.mood + (s.name === 'truth of the shadow' ? 0.4 : s.name === 'sense of the living' ? 0.2 : 0.1),
    );
}
function actReport(g, name) {
  const s = ACTS[name],
    c = casting(g, s),
    clarity = g.magic.learned[name] ?? 'unread';
  const fields = [
    s.school,
    s.god,
    s.god && g.magic.gods[s.god] ? gods[s.god][1] : null,
    ['vital magic', 'prayer', 'divination'].indexOf(s.school) === 0
      ? 'breath'
      : s.school === 'prayer'
        ? 'voice'
        : 'gaze',
    c.turns === 1 ? '1 turn' : c.turns + ' turns',
    s.cost + ' love',
    c.energy + ' energy',
    risks[c.risk],
    clarity,
    clarity === 'clear' ? effectsText[name] : null,
  ];
  return fields.filter(Boolean).join(' · ');
}
export function spellPage(g, page, to, back) {
  if (page.id === 'byHeart')
    return {
      title: 'acts by heart',
      lines: [],
      options: g.magic.known.map((name) => ({
        ...to('the ' + name, { id: 'spell', name }),
        color: actColor(g, ACTS[name]).replaceAll(' ', '-'),
      })),
    };
  const name = page.name;
  const spell = ACTS[name];
  const c = casting(g, spell),
    mode = g.magic.pace ?? 'plain';
  const after = g.love - spell.cost;
  const lines = [
    actReport(g, name),
    after < 0 ? 'too little love' : after === 0 ? 'last' : after + ' love left',
    ...new Set(c.doubts),
    ...(g.magic.misses?.[name] ?? []).map((kind) => kind + ' · no answer'),
  ];
  const choices = spellActions(g, true).filter((action) => action.spell === name);
  const options = choices.map((action) => ({
    ...action,
    spell: null,
    label: choices.length === 1 ? 'do it' : 'do it' + action.label.slice(('the ' + name).length),
  }));
  for (const [pace, label] of [
    ['plain', 'plain'],
    ['care', 'take care'],
    ['hurry', 'hurry'],
  ]) {
    if (pace !== mode)
      options.push({
        label,
        run: () => {
          g.magic.pace = pace;
          return 0;
        },
      });
  }
  if (g.magic.known.includes(name))
    options.push({
      label: 'let go',
      run: () => {
        g.magic.known = g.magic.known.filter((held) => held !== name);
        back();
        return 0;
      },
    });
  return { title: 'the ' + name, lines, options };
}

// A spell can outlast a tap, a move by its target or a browser checkpoint.
export function castingJob(g, activity) {
  const { name, target, subject, other, gift, offeredDose, price, energy, risk, origin } = activity;
  const spell = ACTS[name];
  const interrupted = () =>
    (!activity.afraid && ['afraid', 'anguish'].includes(stateOfMind(g))) ||
    Object.keys(origin).some((key) => origin[key] !== g[key]);
  const stopped = 'the act breaks off';
  return {
    turns: activity.left,
    effort: 'magic',
    stopped,
    activity,
    interrupted,
    complete() {
      if (g.love < price || g.energy < energy) return g.logLine?.('too spent for the act');
      if (gift && (!g.items.includes(gift) || (offeredDose && !gift.doses?.includes(offeredDose))))
        return g.logLine?.('the offering is gone');
      const now = usesFor(g, name).find(
        (choice) => choice.target === target && choice.subject === subject && choice.other === other,
      );
      if (activity.miss || !now) {
        if (activity.miss && g.magic.learned[name] !== 'clear') {
          const tried = ((g.magic.misses ??= {})[name] ??= []);
          if (!tried.includes(activity.miss)) tried.push(activity.miss);
        }
        return g.logLine?.('nothing answers the act');
      }
      if (
        (spell.god === 'OPHIEL' && !smallest(g, offeredDose ? null : gift)) ||
        (spell.god === 'ARATRON' && g.belly < 0.25)
      )
        return g.logLine?.('the prayer goes unanswered');
      if (offeredDose) gift.doses.splice(gift.doses.indexOf(offeredDose), 1);
      else if (gift) removeItem(g, gift);
      g.love -= price;
      g.energy -= energy;
      paid(g, spell);
      g.magic.learned[name] = 'clear';
      const slips = chance(g.bodyRng, [0, 0.15, 0.35, 0.6, 0.85][risk]);
      if (slips && !status(g, 'luck')) {
        badAct(g, name);
        g.logLine?.('slip');
        return;
      }
      if (slips && --g.effects.luck.power <= 0) delete g.effects.luck;
      if (spell.school === 'vital magic' && g.magic.lastVital) delete g.effects[g.magic.lastVital];
      now.run();
      if (spell.school === 'vital magic')
        g.magic.lastVital = { 'long breath': 'holding breath', 'wild heart': 'enraged' }[name] ?? name;
    },
  };
}

function castRequest(g, name, c, price, offer) {
  return {
    kind: 'cast',
    name,
    price,
    gift: offer?.item,
    offeredDose: offer?.dose,
    energy: c.energy,
    risk: c.risk,
    left: c.turns,
    afraid: ['afraid', 'anguish'].includes(stateOfMind(g)),
    origin: { depth: g.depth, room: g.room, x: g.x, y: g.y },
  };
}

export function aimSpell(g, square) {
  const request = g.aiming;
  const { name } = request;
  const self = distance(g, square) === 0;
  if (self && name !== 'wild heart') {
    g.aiming = null;
    g.logLine?.('you lower your gaze');
    return 0;
  }
  const nearby = name === 'birth of the seed' || name === 'wild heart';
  const room = here(g);
  const index = square.y * 7 + square.x;
  const inReach = nearby
    ? distance(g, square) <= 1
    : name === 'voice of peace'
      ? los(room.tiles, g.x, g.y, square.x, square.y)
      : vision(g)[index];
  if (!inReach) {
    g.logLine?.(nearby ? 'too far to reach' : 'beyond your reach');
    return 0;
  }
  const option = usesFor(g, name).find((o) =>
    o.subject ? occupies(o.subject, square.x, square.y) : self && name === 'wild heart',
  );
  if (!option && g.magic.learned[name] === 'clear') {
    g.logLine?.('choose a target for the act');
    return 0;
  }
  g.aiming = null;
  const ground = room.features.find((f) => f.x === square.x && f.y === square.y);
  return castingJob(g, {
    ...request,
    kind: 'cast',
    target: option?.target,
    subject: option?.subject,
    risk: casting(g, ACTS[name], option?.subject).risk,
    miss: option ? null : (ground?.name ?? ground?.kind ?? room.tiles[index]),
  });
}

function offerings(g, color) {
  const choices = new Map();
  for (const item of g.items) {
    const dose = item.doses?.find((d) => d.color === color);
    if (dose) {
      const label = color + ' dose from ' + item.name;
      if (!choices.has(label)) choices.set(label, { item, dose, label });
    } else if (item.color === color && ['plant', 'fungus', 'small', 'stone'].includes(item.kind)) {
      if (!choices.has(item.name)) choices.set(item.name, { item, label: item.name });
    }
  }
  return [...choices.values()];
}

export function spellActions(g, aimSpells = false) {
  const list = [];
  for (const name of g.magic.known) {
    const s = ACTS[name],
      c = casting(g, s),
      r = here(g);
    if (
      weakness(g) >= 8 ||
      status(g, 'crisis') ||
      status(g, 'still') ||
      status(g, 'swallowed') ||
      g.energy < c.energy ||
      g.love <= 0
    )
      continue;
    if (
      s.school === 'divination'
        ? status(g, 'blind')
        : status(g, 'holding breath') || status(g, 'choking') || r.tiles[g.y * 7 + g.x] === 'under water'
    )
      continue;
    if (s.school === 'prayer' && status(g, 'mute')) continue;
    if ((s.god === 'OPHIEL' && !smallest(g)) || (s.god === 'ARATRON' && g.belly < 0.25)) continue;
    const options = usesFor(g, name);
    const aimed = aimSpells && mapSpells.has(name);
    const canTry = options.length > 0 || g.magic.learned[name] === 'dim';
    for (const option of aimed && canTry ? [{}] : options) {
      const cost = option.cost ?? s.cost;
      const offers = cost > 1 ? [null, ...offerings(g, c.color)] : [null];
      for (const offer of offers) {
        const price = cost - (offer ? 1 : 0);
        if (price > g.love) continue;
        if (offer && s.god === 'OPHIEL' && !smallest(g, offer.dose ? null : offer.item)) continue;
        list.push({
          label:
            'the ' +
            name +
            (option.target ? ' · ' + option.target : '') +
            ' · ' +
            price +
            ' love' +
            (offer ? ' + ' + offer.label : ''),
          spell: name,
          color: c.color.replaceAll(' ', '-'),
          run: () => {
            const request = castRequest(
              g,
              name,
              option.subject ? casting(g, s, option.subject) : c,
              price,
              offer,
            );
            if (aimed) {
              g.aiming = { ...request, kind: 'spell' };
              g.page = null;
              g.stack = [];
              g.going = null;
              g.logLine?.('the ' + name + ' · tap a square');
              return 0;
            }
            return castingJob(g, {
              ...request,
              target: option.target,
              subject: option.subject,
              other: option.other,
            });
          },
        });
      }
    }
  }
  if (g.magic.known.length) {
    list.push({
      label: 'acts by heart',
      run: () =>
        aimSpells
          ? { page: { id: 'byHeart' } }
          : {
              report: {
                title: 'acts by heart',
                lines: g.magic.known.map((n) => 'the ' + n + ' · ' + actReport(g, n)),
              },
            },
    });
    const paces = ['plain', 'care', 'hurry'];
    const next = paces[(paces.indexOf(g.magic.pace ?? 'plain') + 1) % 3];
    list.push({
      label: 'cast · ' + next,
      run: () => {
        g.magic.pace = next;
        g.logLine?.('cast · ' + next);
        return 0;
      },
    });
  }
  for (const name of ['vertical gaze', 'sense of the living', 'plan of the ground'])
    if (status(g, name)) {
      list.push({
        label: 'plan · the ' + name,
        run: () => ({
          report: surveyReport(g, name),
        }),
      });
    }
  if (g.magic.revelation)
    list.push({
      label: 'the truth of the shadow · ' + g.magic.revelation.title,
      run: () => ({ report: g.magic.revelation }),
    });
  return list.map((action) => ({ ...action, starOnly: true }));
}
