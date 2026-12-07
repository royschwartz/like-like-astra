import { chance, makeRng } from '../src/rng.js';
import { CONFIG } from '../src/config.js';
import { TEXT } from '../src/text.js';
import {
  appetite,
  conditionsTurn,
  diseaseWords,
  foodExposure,
  illnessWeakness,
  keepsStill,
} from './resources-conditions.js';
import { visibleHostile } from './perception.js';
import { carrySize, here, resettle } from './resources-carry.js';
import { normalizeItem } from './resources-catalog.js';
import { usesLegacyRules, usesPreFormat19Rules } from './save-legacy.js';

export function initBody(g) {
  g.items = (g.items ?? []).map(normalizeItem);
  Object.assign(g, {
    maxHp: 10,
    hp: 10,
    energy: 8,
    love: g.love ?? 10,
    mood: g.mood ?? 0,
    awake: 0,
    belly: 1,
    emptyTurns: 0,
    vigourLost: 0,
    illnesses: {},
    dreads: {},
    strain: 0,
    crises: 0,
    nightmares: 0,
    redGrass: 0,
    badAirTurns: 0,
    mealCredit: 0,
    stepsWorked: 0,
    stillTurns: 0,
    healTime: 0,
    collapse: 0,
    blood: 0,
    bleeding: 0,
    injuries: [],
    effects: {},
    residue: [0, 0, 0],
    residueFloor: [0, 0, 0],
    magic: { known: [], learned: {}, gods: {} },
    bodyRng: makeRng((g.seed ?? 0) ^ 0x1fa673),
  });
}

// Saves from before the Guide's bargains contain no base stat fields.
export const bodyStats = ['strength', 'speed', 'perception', 'will'];
export const baseStat = (g, stat) => g[stat] ?? 10;

export function incomingHitChance(g, percent) {
  const loss = 10 - baseStat(g, 'speed');
  return (loss ? Math.max(5, Math.min(95, percent + 5 * loss)) : percent) / 100;
}

export const status = (g, name) => g.effects?.[name]?.left > 0;
export function receiveLove(g, amount) {
  if (status(g, 'repressed') || !(amount > 0)) return 0;
  g.love += amount;
  return amount;
}

export function reportBreath(g, energyBefore) {
  if (energyBefore > 0 && g.energy === 0) g.logLine?.('you are spent', 'bad');
  else if (energyBefore > 2 && g.energy <= 2) g.logLine?.('you are winded');
}
export function affect(g, name, left, power = 1) {
  g.effects[name] = { left, power };
}
export const playerLight = (g) =>
  Math.max(
    0,
    ...g.items.map((i) =>
      i.kind === 'light' && i.slot === 'hand' && i.lit && i.fuel > 0
        ? i.radius
        : i.name === 'glowing grass' && i.age < (i.keeps ?? 100)
          ? 1.5
          : 0,
    ),
  );
const tiers = [
  ['impure', 'polluted', 'toxic', 'putrid'],
  ['unsatisfied', 'depressed', 'bitter', 'unloved'],
  ['visionary', 'lunatic', 'demented', 'fool'],
];
const tier = (g, index) => Math.min(4, Math.floor(g.residue[index] / 4));
export function seatCondition(g, index) {
  const grade = tier(g, index);
  return { grade, name: tiers[index][grade - 1] };
}
export function loadResidue(g, color, weight) {
  let fractions;
  if (color === 'red') fractions = [1, 0, 0];
  else if (color === 'flesh') fractions = [0.5, 0, 0];
  else if (color?.endsWith('green')) fractions = [0, 1, 0];
  else if (color?.endsWith('blue')) fractions = [0, 0, 1];
  else if (color?.endsWith('yellow')) fractions = [0.5, 0.5, 0];
  else if (color === 'violet') fractions = [0.5, 0, 0.5];
  else if (color === 'black')
    fractions = g.residue.map((_, i) => Number(i === g.residue.indexOf(Math.max(...g.residue))));
  else fractions = [1 / 3, 1 / 3, 1 / 3];
  let high = 0;
  for (let i = 0; i < 3; i++) {
    if (!fractions[i]) continue;
    const delta = weight * fractions[i];
    g.residue[i] = Math.min(20, g.residue[i] + delta);
    g.residueFloor[i] = Math.min(20, g.residueFloor[i] + delta / 5);
    high = Math.max(high, g.residue[i]);
  }
  return high;
}

function hinderingInjuries(g) {
  return status(g, 'stable bone') || status(g, 'painless') || status(g, 'repressed') ? [] : g.injuries;
}

export function weakness(g) {
  let wounds = 0;
  for (const w of hinderingInjuries(g)) {
    wounds += w.grade === 4 ? 1 : Math.max(0, w.grade - 1 - (w.tended || w.washed ? 1 : 0));
  }
  return (
    illnessWeakness(g) +
    wounds +
    g.vigourLost * 2 +
    Math.min(2, Math.floor(g.awake / 1200)) +
    Math.min(3, g.blood) +
    Number(status(g, 'cold')) +
    Math.max(0, tier(g, 0) - 1) +
    Number(tier(g, 1) >= 3) +
    Number(status(g, 'poisoned')) * 2
  );
}
export function wound(g, name, grade = 1) {
  const severity = Math.max(1, Math.min(4, Number(grade) || 1));
  const remaining = [0, 150, 600, 1800, Infinity][severity];
  const existing = g.injuries.find((i) => i.name === name);
  if (existing) {
    existing.grade = Math.max(existing.grade, severity);
    existing.remaining = Math.max(existing.remaining, remaining);
  } else
    g.injuries.push({
      name,
      grade: severity,
      remaining,
      tended: false,
    });
}
// Count entries, including the fast walk. A wait or a second turn spent limping on
// the same square does not expose the feet again.
export function tread(g) {
  g.groundSteps = (g.groundSteps ?? 0) + 1;
  const room = here(g);
  if (!g.depth || room.tiles[g.y * 7 + g.x] !== 'dirt') return false;
  if (room.features.some((f) => f.kind === 'bridge' && f.x === g.x && f.y === g.y)) return false;
  if (g.items.some((i) => i.slot === 'worn' && i.place === 'feet' && !(i.wear >= 3))) return false;
  g.feetRng ??= makeRng((g.seed ^ 0xf007) >>> 0);
  if (!chance(g.feetRng, CONFIG.feet.cut)) return false;
  const cut = g.injuries.some((w) => w.name === TEXT.affliction.feet);
  wound(g, TEXT.affliction.feet);
  if (!cut) g.logLine?.(TEXT.affliction.gotFeet, 'bad');
  return true;
}
export const revivalCost = (g) =>
  1 +
  g.injuries.filter((w) => w.grade === 4).length +
  g.residue.filter((n) => n >= 16).length +
  Number(status(g, 'indifferent'));
const readyToMend = (g) => g.vigourLost < 2 && !status(g, 'dry') && !status(g, 'sick');
export function stepTime(g) {
  const leg = Math.max(
    0,
    ...hinderingInjuries(g)
      .filter((w) => /leg|ankle|foot|feet/.test(w.name))
      .map((w) => (w.grade === 3 ? 2 : w.grade === 2 ? 1 : Number((g.groundSteps ?? 0) % 3 === 0))),
  );
  const speed = Math.max(1, baseStat(g, 'speed'));
  const steps = g.groundSteps ?? 1;
  // At speed 9 a walk of nine steps takes ten turns, with no extra RNG.
  const pace = Math.max(1, Math.floor(steps * 10 / speed) - Math.floor((steps - 1) * 10 / speed));
  const staff = g.items.some((i) => i.slot === 'hand' && i.name === 'staff' && !(i.wear >= 3));
  const weight = g.items.filter(
    (i) => i.slot === 'hand' && i.kind === 'ladder' && i.material !== 'rope',
  ).length;
  return Math.max(
    1,
    pace +
      (staff ? 0 : leg) +
      Number(!!g.illnesses.ague?.shaking) +
      Number(status(g, 'slowed')) +
      (g.energy === 0 || weight ? 1 : 0) -
      Number(status(g, 'animal step')),
  );
}
export function outgoingDamage(g, damage) {
  if (g.energy <= 0) return 1;
  const physical = Math.round(damage * baseStat(g, 'strength') / 10);
  return Math.max(1, physical + (g.effects.strong?.power ?? 0) + Number(status(g, 'enraged')));
}
export function incomingDamage(g, damage, onBlock) {
  if (damage <= 0) return 0;
  if (damage > 0 && status(g, 'luck')) {
    if (--g.effects.luck.power <= 0) delete g.effects.luck;
    return 0;
  }
  for (const item of g.items.filter((i) => i.slot === 'worn' && i.cover > 0 && i.wear < 3)) {
    if (chance(g.bodyRng, item.cover / 100)) {
      if (chance(g.bodyRng, 0.15) && ++item.wear >= 3) resettle(g);
      onBlock?.(item);
      return 0;
    }
  }
  return damage;
}
export function stateOfMind(g) {
  const t = g.residue.map((_, i) => tier(g, i));
  if (t[2] === 4) return 'calm';
  if (status(g, 'crisis')) return 'crisis';
  if (g.mood >= 0.9) return 'anguish';
  if (status(g, 'enraged')) return 'enraged';
  if (g.mood >= 0.5 || status(g, 'afraid')) return 'afraid';
  for (const s of ['ruled', 'dependent', 'repressed', 'confused']) if (status(g, s)) return s;
  if (t[1] >= 2 || t[2] >= 2) return t[2] > t[1] ? tiers[2][t[2] - 1] : tiers[1][t[1] - 1];
  if (status(g, 'indifferent')) return 'indifferent';
  if (status(g, 'mourning')) return 'mourning';
  if (g.love >= 40) return 'narcissistic';
  if (t[2] || t[1]) return t[2] ? 'visionary' : 'unsatisfied';
  if (g.mood >= 0.25) return 'anxious';
  if (status(g, 'aware')) return 'aware';
  if (status(g, 'triumphant')) return 'triumphant';
  return g.belly >= 0.5 && g.awake < 300 && weakness(g) === 0 ? 'content' : 'calm';
}
export function effectiveWill(g) {
  const head = Math.max(0, ...g.injuries.filter((w) => /head/.test(w.name)).map((w) => w.grade));
  return Math.max(
    0,
    baseStat(g, 'will') +
      Number(stateOfMind(g) === 'content') +
      (status(g, 'resolute') ? g.effects.resolute.power : 0) -
      (head === 3 ? 4 : head === 2 ? 2 : 0) -
      2 * g.vigourLost -
      2 * Number(g.awake >= 2400) -
      2 * Number(status(g, 'dependent')) -
      Number(!!g.illnesses.fleas),
  );
}
export function mirrorReadings(g) {
  if (!status(g, 'mirror of the self')) return [];
  // A slipped divination distorts the readings for its lifetime. Looking again
  // costs no turns and consumes none of the world's random sequence.
  const clouded = g.effects['mirror of the self'].clouded;
  const reading = (value, offset, limit = Infinity) => {
    if (!clouded) return value;
    return value + offset <= limit ? value + offset : Math.max(0, value - offset);
  };
  const seats = ['belly', 'heart', 'head'];
  return [
    'energy ' + reading(g.energy, 1, 8).toFixed(1),
    'awake ' + reading(g.awake, 30),
    'belly ' + reading(g.belly, 0.25, 2).toFixed(2),
    'luck ' + reading(status(g, 'luck') ? g.effects.luck.power : 0, 1, 3),
    ...g.residue.map((n, i) => seats[i] + ' residue ' + reading(n, 1, 20).toFixed(1)),
    ...g.injuries.map((w) => {
      if (w.grade === 4) return w.name + ' · lasting';
      return w.name + ' · ' + reading(Math.ceil(w.remaining), 10) + ' turns of healing';
    }),
    ...diseaseWords(g, { incubating: true }).map((word) => word + ' · coming'),
  ];
}
function injuryName(wound) {
  if (wound.name === 'broken leg') return TEXT.affliction.broken;
  if (wound.name === 'sprained ankle') return TEXT.affliction.sprain;
  return wound.name;
}

export function attributes(g, includeReadings = true) {
  let breath = '';
  const weak = weakness(g);
  if (g.energy <= 0) breath = 'spent';
  else if (weak >= 6) breath = 'failing';
  else if (g.energy <= 2) breath = 'winded';
  else if (weak >= 3) breath = 'weak';
  const sleep =
    g.awake >= 2400 ? 'sleepless' : g.awake >= 1200 ? 'weary' : g.awake >= 300 ? 'tired' : 'rested';
  const values = [weak >= 8 ? 'exhausted' : [sleep, breath].filter(Boolean).join(', '), stateOfMind(g)];
  const room = g.dungeon?.levels?.[g.depth]?.rooms?.[g.room];
  const fire = ['fire', 'embers', 'burning water'].includes(room?.tiles[g.y * 7 + g.x]);
  const bridge = fire && room.features.some((f) => f.kind === 'bridge' && f.x === g.x && f.y === g.y);
  if (g.love === 0) values.push('empty');
  if (g.bleeding) values.push('bleeding');
  if (g.breathless || status(g, 'choking')) values.push('choking');
  if (status(g, 'burning') || (fire && !bridge && !status(g, 'fireproof'))) values.push('burning');
  if (status(g, 'poisoned')) values.push('poisoned');
  if (tier(g, 0) === 4) values.push('putrid');
  if (g.belly <= 0 && g.cicadas !== 'singing') values.push('starving');
  else if (g.belly < 0.5 && g.cicadas !== 'singing') values.push('hungry');
  else if (g.belly >= 1.5) values.push('full');
  if (g.vigourLost > 0)
    values.push(['', 'weakened', 'starved', 'wasted', 'exhausted'][Math.min(4, g.vigourLost)]);
  for (const w of [...g.injuries].sort((a, b) => b.grade - a.grade)) {
    const care = [
      typeof w.tended === 'string' ? w.tended : w.tended && 'tended',
      w.washed && 'washed',
      w.festering && 'festering',
    ];
    values.push(
      injuryName(w) +
        care
          .filter(Boolean)
          .map((word) => ' [' + word + ']')
          .join(''),
    );
  }
  values.push(...diseaseWords(g));
  for (const name of ['wet', 'cold', 'hot']) if (status(g, name)) values.push(name);
  if (g.blood) values.push('pale');
  for (const i of [1, 2]) {
    if (tier(g, i)) values.push(tiers[i][tier(g, i) - 1]);
  }
  if (g.love >= 40) values.push('narcissistic');
  for (const name of ['mourning', 'indifferent']) if (status(g, name)) values.push(name);
  values.push(...Object.keys(g.dreads).map((k) => 'dread [' + k + ']'));
  if (g.nightmares) values.push('nightmares');
  if (tier(g, 0)) values.push(tiers[0][tier(g, 0) - 1]);
  values.push(...Object.keys(g.effects).filter((k) => status(g, k)));
  if (includeReadings) values.push(...mirrorReadings(g));
  return [...new Set(values)];
}
export function eat(g, item) {
  const meal = Math.min(1, item.meals ?? 0, 2 - g.belly);
  if (meal <= 0) return 0;
  const spoiled = item.keeps > 0 && item.age >= item.keeps * 2;
  const strength = item.pureUntil > g.turn ? Math.max(1, (item.weight ?? 1) - 2) : (item.weight ?? 1);
  loadResidue(g, item.color ?? 'white', strength * meal * (spoiled ? 2 : 1));
  foodExposure(g, item, meal);
  g.belly = Math.min(2, g.belly + meal * (g.illnesses.surfeit?.age >= 30 ? 0.5 : 1));
  g.emptyTurns = 0;
  if (g.vigourLost && !g.illnesses.flux) {
    g.mealCredit += meal;
    const price = tier(g, 0) >= 2 ? 2 : 1;
    if (g.mealCredit >= price) {
      g.vigourLost--;
      g.mealCredit -= price;
    }
  }
  if (item.name === 'soda') g.awake = Math.max(0, g.awake - 50);
  item.meals -= meal;
  if (item.meals < Number.EPSILON) item.meals = 0;
  g.logLine?.('[you eat the ' + item.name + ']');
  return 1;
}
export function tickPhysiology(g, effort = 'wait') {
  g.awake++;
  if (g.awake === 300) g.logLine?.('[you are tired]');
  conditionsTurn(g, effort);
  const weak = weakness(g),
    cap = Math.max(0, Math.floor((8 - weak) / (status(g, 'dependent') ? 2 : 1)));
  const still = !g.illnesses.dance && keepsStill(effort) &&
    !(effort === 'observe' && usesLegacyRules(g));
  let spent = 0;
  if ((effort === 'move' || effort === 'hardStep' || effort === 'attack') && status(g, 'dead face')) {
    delete g.effects['dead face'];
    affect(g, 'cold', 60);
  }
  if (effort === 'move' || effort === 'hardStep') {
    g.stepsWorked +=
      effort === 'hardStep' || g.items.some((i) => i.slot === 'hand' && carrySize(g, i) === 'large') ? 4 : 1;
    if (g.stepsWorked >= 20) {
      spent = 1;
      g.stepsWorked -= 20;
    }
  } else if (!still && effort !== 'idle') spent = ['push', 'pull', 'set ladder'].includes(effort) ? 2 : 1;
  g.energy = Math.max(0, g.energy - spent);
  g.stillTurns = still ? g.stillTurns + 1 : 0;
  let sight;
  const hostile = () =>
    (sight ??= !!(g.dungeon?.levels?.[g.depth]?.rooms?.[g.room] && g.lords && visibleHostile(g)));
  if (still && g.energy < cap && g.stillTurns >= 3) {
    const chest = !status(g, 'repressed') && g.injuries.some((w) => w.grade >= 2 && /chest|rib/.test(w.name));
    const breath =
      (hostile() ? 12 : 3) * (g.belly < 0.5 ? 2 : 1) * (status(g, 'cold') ? 2 : 1) * (chest ? 2 : 1);
    if (g.stillTurns >= breath) {
      g.energy = Math.min(cap, g.energy + (status(g, 'vigorous') ? 2 : 1));
      g.stillTurns = 0;
    }
  }
  if (g.energy > cap && g.turn % 50 === 0) g.energy--;
  const beforeMeal = g.belly;
  g.belly = Math.max(
    0,
    g.belly - ((status(g, 'fed') ? 0.5 : status(g, 'dry') ? 2 : 1) * appetite(g)) / 300 - spent / 160,
  );
  if (g.cicadas !== 'singing') {
    if (g.belly === 0 && beforeMeal > 0) g.logLine?.('[you are starving]', 'bad');
    else if (g.belly < 0.5 && beforeMeal >= 0.5) g.logLine?.('[you are hungry]');
  }
  if (g.belly === 0 && ++g.emptyTurns >= 250) {
    if (g.vigourLost < 4)
      g.logLine?.('[you are ' + ['weakened', 'starved', 'wasted', 'exhausted'][g.vigourLost] + ']', 'bad');
    g.vigourLost = Math.min(4, g.vigourLost + 1);
    g.emptyTurns = 0;
  }
  if (readyToMend(g)) {
    const speed = status(g, 'whole flesh') ? 3 : status(g, 'healing') ? 2 : 1;
    if (!status(g, 'repressed')) {
      for (const w of g.injuries) {
        if (w.grade < 4) w.remaining -= speed * (effort === 'sleep' ? 2 : 1) * (w.festering ? 0.5 : 1);
        if (w.remaining <= 0)
          g.logLine?.(
            w.name === TEXT.affliction.feet ? TEXT.affliction.healsFeet
              : TEXT.affliction.heals(usesPreFormat19Rules(g) ? w.name : injuryName(w)),
            'good',
          );
      }
      g.injuries = g.injuries.filter((w) => w.remaining > 0);
    }
    if (
      still &&
      !hostile() &&
      effort !== 'eat' &&
      !g.bleeding &&
      !status(g, 'poisoned') &&
      !(g.illnesses.surfeit?.age >= 30) &&
      tier(g, 0) < 2
    ) {
      g.healTime += speed;
      if (g.healTime >= (tier(g, 0) ? 20 : 10)) {
        g.hp = Math.min(g.maxHp, g.hp + 1);
        g.healTime = 0;
      }
    } else g.healTime = 0;
  }
  if (g.bleeding && g.turn % 30 === 0) {
    g.hp--;
    g.logLine?.('[blood loss, −1 hp]', 'bad');
    g.blood = Math.min(3, g.blood + 1);
  }
  // Staying in fume renews the dose. Its remaining duration cannot measure the
  // time the body has spent breathing it.
  g.poisonTurns = status(g, 'poisoned') ? (g.poisonTurns ?? 0) + 1 : 0;
  if (g.poisonTurns && g.poisonTurns % 12 === 0) {
    g.hp--;
    g.logLine?.('[poison, −1 hp]', 'bad');
  }
  if (g.turn % 300 === 0) {
    for (let i = 0; i < 3; i++) g.residue[i] = Math.max(g.residueFloor[i], g.residue[i] - 1);
    if (tier(g, 1) === 4) g.love = Math.max(0, g.love - 1);
  }
  if (g.turn % 200 === 0 && tier(g, 0) === 4) {
    g.hp--;
    g.logLine?.('[putrid, −1 hp]', 'bad');
  }
  if (weak >= 8 && g.energy <= 0) {
    if (++g.collapse >= 50) {
      g.hp = 0;
      g.logLine?.('[you collapse from exhaustion]', 'bad');
      g.collapse = 0;
    }
  } else g.collapse = 0;
  for (const [name, e] of Object.entries(g.effects))
    if (--e.left <= 0) {
      delete g.effects[name];
      if (name === 'poisoned') g.poisonTurns = 0;
      if (name === 'dead face') affect(g, 'cold', 60);
      if (name === 'holding breath') g.energy = Math.max(0, g.energy - 2);
      if (name === 'animal step') affect(g, 'slowed', 30);
      if (name === 'stable bone') affect(g, 'slowed', 50);
    }
}
