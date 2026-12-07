import { affect, loadResidue, status } from './resources-body.js';
import { usesPreFormat17Rules } from './save-legacy.js';

// A full patch has no missing helping to grow. Its first loss starts the clock
// on this floor. Taking another helping leaves that first one growing.
export function takeFromStock(g, room, stock, quantity = 1) {
  if (stock.regrow && stock.count === stock.capacity && !usesPreFormat17Rules(g))
    stock.growAt = (room.localTurn ?? 0) + stock.regrow;
  stock.count -= quantity;
}

export const faces = {
  red: ['strong', 'enraged', 'light blue'],
  flesh: ['healing', 'repressed', 'violet'],
  'deep green': ['fed', 'swallowed', 'light yellow'],
  'light green': ['vigorous', 'dependent', 'white'],
  'light yellow': ['aware', 'dry', 'deep green'],
  'deep yellow': ['calm', 'confused', 'deep blue'],
  'deep blue': ['resolute', 'ruled', 'deep yellow'],
  'light blue': ['light', 'still', 'red'],
  violet: ['unnoticed', 'poisoned', 'flesh'],
  black: ['night-eyed', 'sick', 'light green'],
  white: ['pure', 'afraid', 'black'],
};
export function applyDose(g, dose, stone = '') {
  if (stone === 'moon stone') {
    (g.delayedDoses ??= []).push({ on: g.turn + 40, dose: { ...dose } });
    return;
  }
  if (stone === 'magnetic stone') {
    const previous = faces[dose.color];
    if (previous) for (const name of previous.slice(0, 2)) delete g.effects[name];
    return;
  }
  const face = faces[dose.color];
  if (!face || status(g, 'pure')) return;
  for (const [color, entry] of Object.entries(faces))
    if (entry[2] === dose.color) {
      const active = entry.find((s, i) => i < 2 && status(g, s));
      if (active) {
        delete g.effects[active];
        return;
      }
    }
  const n = dose.weight ?? 1;
  const excessive = loadResidue(g, dose.color, n) >= 8 || stone === 'nightmare stone';
  if (excessive && stone === 'wine stone') return;
  const word = face[Number(excessive)];
  const former = face[Number(!excessive)];
  if (g.effects[former]?.doseColor === dose.color) delete g.effects[former];
  let turns = excessive ? (n < 3 ? 25 : n < 5 ? 50 : 100) : n < 3 ? 50 : n < 5 ? 100 : 200;
  if (['strong', 'aware', 'calm', 'resolute', 'vigorous', 'light', 'night-eyed'].includes(word)) turns = 100;
  if (stone === 'perpetual stone') turns *= 3;
  affect(g, word, turns, n);
  g.effects[word].doseColor = dose.color;
  if (word === 'vigorous') g.energy = Math.min(8, g.energy + n);
  if (word === 'calm') g.mood = Math.max(0, g.mood - (n < 3 ? 0.2 : 0.5));
  if (word === 'afraid' || word === 'enraged') g.mood = Math.max(0.5, g.mood);
  if (word === 'afraid') affect(g, 'cold', turns);
  g.logLine?.(word);
}
export function addDose(vessel, dose) {
  if (vessel.wear >= 3 || vessel.contents?.length || vessel.specimen) return false;
  if (dose.source === 'lunaria' && vessel.doses.length) {
    const siblings = {
      'deep yellow': 'light yellow',
      'deep green': 'light green',
      'deep blue': 'light blue',
      red: 'flesh',
    };
    const last = vessel.doses.at(-1);
    if (siblings[last.color]) {
      last.color = siblings[last.color];
      return;
    }
  }
  const opposite = vessel.doses.findIndex(
    (d) => faces[dose.color]?.[2] === d.color || faces[d.color]?.[2] === dose.color,
  );
  if (opposite >= 0) vessel.doses.splice(opposite, 1);
  else vessel.doses.push({ ...dose });
}
export const squeezeable = (i) =>
  (i.kind === 'small' && !i.dead) ||
  (['plant', 'fungus'].includes(i.kind) && (!i.keeps || i.age < i.keeps * 2));

const records = [
  ['poor moths', 'small', 'flesh', 1, 0, 200],
  ['worms', 'small', 'deep green', 1, 0.25, 600],
  ['leeches', 'small', 'red', 1, 0, 300],
  ['mosquitoes', 'small', 'white', 1, 0, 100],
  ['dance spiders', 'small', 'deep yellow', 5, 0, 300],
  ['cicadas', 'small', 'light blue', 3, 0, 1000],
  ['bees', 'small', 'light yellow', 3, 0, 200],
  ['hornets', 'small', 'red', 3, 0, 200],
  ['beetles', 'small', 'black', 3, 0.25, 300],
  ['ants', 'small', 'deep blue', 1, 0.25, 300],
  ['scorpions', 'small', 'deep yellow', 3, 0, 400],
  ['fish', 'small', 'light blue', 1, 0.5, 150],
  ['eels', 'small', 'light blue', 1, 0.5, 150],
  ['naked snails', 'small', 'black', 1, 0.25, 400],
  ['tree worms', 'small', 'deep green', 1, 0.25, 400],
  ['circle worms', 'small', 'white', 1, 0.25, 400],
  ['hanged spiders', 'small', 'violet', 1, 0, 300],
  ['lovers', 'small', 'violet', 3, 0, 300],
  ['cold worms', 'small', 'white', 5, 0, 150],
  ['round fish', 'small', 'light yellow', 5, 0, 200],
  ['living sparks', 'small', 'red', 5, 0, 200],
  ['purplish grass', 'plant', 'deep green', 1, 0, 200],
  ['glowing grass', 'plant', 'light green', 1, 0, 100],
  ['fortune herb', 'plant', 'deep yellow', 3, 1 / 6, 300],
  ['solar drop', 'plant', 'red', 1, 0, 800, 'white'],
  ['ditimo', 'plant', 'flesh', 3, 0, 300],
  ['desert herb', 'plant', 'light yellow', 5, 0, 600],
  ['dead flower', 'plant', 'violet', 1, 0.25, 1000],
  ['bird flower', 'plant', 'light yellow', 3, 0, 200],
  ["fool's seed", 'plant', 'deep yellow', 5, 0, 600],
  ['lupana', 'plant', 'violet', 5, 0, 300],
  ['lunaria', 'plant', 'white', 3, 0, 300],
  ['zinziana', 'plant', 'light yellow', 3, 0, 1000],
  ['illioris', 'plant', 'deep blue', 3, 0, 1000],
  ['full root', 'plant', 'deep green', 5, 0, 1000],
  ['hanged root', 'plant', 'violet', 5, 0, 1000, 'deep green'],
  ['lion herb', 'plant', 'red', 5, 0, 300],
  ['luminous cap', 'fungus', 'white', 3, 1 / 6, 150],
  ['tedorixe', 'plant', 'light green', 1, 0, 600],
  ['breath moss', 'plant', 'light blue', 1, 0, 600],
  ['red grass', 'plant', 'red', 3, 1 / 6, 200],
  ['last stem', 'plant', 'white', 8, 0, 300],
  ['moon milk', 'stone', 'white', 1, 0, 0],
  ['moon stone', 'stone', 'white', 1, 0, 0],
  ['perpetual stone', 'stone', 'red', 1, 0, 0],
  ['wine stone', 'stone', 'violet', 1, 0, 0],
  ['nightmare stone', 'stone', 'flesh', 1, 0, 0],
  ['magnetic stone', 'stone', 'black', 1, 0, 0],
];
export const materials = Object.fromEntries(
  records.map(([name, kind, color, weight, meals, keeps, vapour]) => [
    name,
    {
      name,
      kind,
      color,
      weight,
      meals,
      keeps,
      vapour: vapour ?? color,
      edible: meals > 0,
      size: kind === 'stone' ? 'tiny' : 'small',
      age: 0,
    },
  ]),
);

export function doseAnimal(e, dose) {
  const weight = (dose.weight ?? 1) * (e.bane === dose.color ? 2 : 1);
  e.taint = (e.taint ?? 0) + weight;
  if (e.color === dose.color) {
    e.hp = Math.min(e.maxHp ?? e.hp, e.hp + 1);
    return;
  }
  if (e.taint >= (e.bane ? 16 : 8)) {
    if (['deep green', 'light blue', 'deep yellow'].includes(dose.color)) e.held = e.bane ? 3 : 10;
    if (dose.color === 'red') e.hostile = true;
    if (dose.color === 'white') e.peace = 20;
    if (dose.color === 'violet' && !e.bane) e.hp = Math.max(1, e.hp - 2);
  }
}
