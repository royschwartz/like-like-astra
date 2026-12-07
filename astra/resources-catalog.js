import { CONFIG } from '../src/config.js';
import { TEXT } from '../src/text.js';
// The item catalogue defines properties. The authored floor sheets place individual objects.
export const goods = {};
function define(name, kind, size, extra) {
  goods[name] = { name, kind, size, ...extra };
}

const blades = [
  ['knife', 'small', 1],
  ['dagger', 'medium', 2],
  ['sword', 'medium', 2],
  ['long sword', 'large', 4],
  ['great sword', 'large', 5],
  ['hatchet', 'medium', 2],
  ['axe', 'large', 4],
  ['machete', 'medium', 3],
  ['throwing knife', 'small', 1],
];
const weapons = [
  ['club', 'medium', 2],
  ['mace', 'medium', 3],
  ['sledgehammer', 'large', 4],
  ['staff', 'large', 2],
  ['sling', 'small', 2],
  ['wooden spear', 'large', 3],
  ['spear', 'large', 3],
  ['bow', 'large', 3],
];
for (const [name, size, damage] of [...blades, ...weapons]) {
  define(name, 'weapon', size, {
    damage,
    blade: blades.some((row) => row[0] === name),
    pointed: ['wooden spear', 'spear'].includes(name),
    blunt: ['club', 'mace', 'sledgehammer', 'staff', 'sling'].includes(name),
    wear: 0,
  });
}
export const weaponsByColor = {};
for (const [color, base, size, damage, element, blunt] of [
  ['red', 'axe', 'large', 4, 'fire'],
  ['white', 'spear', 'large', 4, 'frost'],
  ['light blue', 'bow', 'large', 4, 'lightning'],
  ['deep blue', 'hammer', 'medium', 4, 'weight', true],
  ['violet', 'dagger', 'medium', 3, 'venom'],
  ['black', 'knife', 'small', 2, 'rot'],
  ['deep green', 'staff', 'large', 3, 'sleep', true],
  ['light green', 'sickle', 'medium', 3, 'thorn'],
  ['deep yellow', 'sling', 'small', 3, 'madness', true],
  ['light yellow', 'sword', 'medium', 3, 'light'],
  ['flesh', 'mace', 'medium', 4, 'blood', true],
]) {
  const name = color + ' ' + base;
  define(name, 'weapon', size, {
    damage,
    element,
    color,
    blunt: !!blunt,
    blade: ['axe', 'dagger', 'knife', 'sickle', 'sword'].includes(base),
    pointed: base === 'spear',
    wear: 0,
  });
  weaponsByColor[color] = name;
}

for (const [name, place, pockets, cover] of [
  ['shirt', 'body', 1, 0],
  ['stained shirt', 'body', CONFIG.carry.wear.stainedShirt.pockets, 0],
  ['pants', 'legs', CONFIG.carry.wear.pants.pockets, 0],
  ['sneakers', 'feet', 0, 0],
  ['belt + holster', 'waist', 0, 0],
  ['jacket', 'over', 2, 5],
  ['coat', 'over', 2, 5],
  ['raincoat', 'over', 2, 0],
  ['vest', 'over', 6, 0],
  ['life vest', 'over', 0, 0],
  ['boots', 'feet', 0, 0],
  ['rubber boots', 'feet', 0, 0],
  ['work gloves', 'hands', 0, 0],
  ['cloth mask', 'face', 0, 0],
  ['gas mask', 'face', 0, 0],
  ['tool belt', 'waist', 2, 0],
  ['lid', 'arm', 0, 10],
  ['wooden shield', 'arm', 0, 15],
  ['steel shield', 'arm', 0, 20],
  ['hard hat', 'head', 0, 5],
  ['helmet', 'head', 0, 10],
  ['leather armour', 'over', 0, 15],
  ['mail shirt', 'over', 0, 25],
  ['breastplate', 'over', 0, 35],
  ['gauntlets', 'hands', 0, 5],
])
  define(
    name,
    [
      'lid',
      'wooden shield',
      'steel shield',
      'hard hat',
      'helmet',
      'leather armour',
      'mail shirt',
      'breastplate',
      'gauntlets',
    ].includes(name)
      ? 'armour'
      : 'clothing',
    'large',
    {
      place,
      pockets,
      cover,
      wear: 0,
      dressTurns: { 'leather armour': 5, 'mail shirt': 5, breastplate: 5 }[name] ?? 0,
    },
  );
for (const [name, capacity, straps] of [
  ['satchel', 4, 0],
  ['backpack', 8, 1],
  ['large backpack', 12, 2],
]) {
  define(name, 'pack', 'large', { capacity, straps, place: 'back', wear: 0 });
}
// A holder carries its own loose contents when it changes hands. Sizes and limits
// are the item table's, in ordinary places (six tiny things per place).
for (const [name, size, count, upTo, bag, mediumCost] of [
  ['sack', 'large', 10, 'medium', true],
  ['plastic bag', 'tiny', 2, 'medium', true, 2],
  ['cooler', 'large', 4, 'medium', true],
  ['bucket', 'large', 4, 'medium', true],
  ['box', 'small', 6, 'tiny', false],
  ['pouch', 'small', 1, 'small', false],
])
  define(name, 'bag', size, { holds: { count, upTo, mediumCost }, bag, wear: 0 });
define('rope', 'rope', 'large', { yards: 6, uses: 8 });
for (const [name, material] of [
  ['wooden ladder', 'wood'],
  ['aluminium ladder', 'metal'],
  ['rope ladder', 'rope'],
])
  define(name, 'ladder', 'large', { material, uses: material === 'rope' ? 16 : null });
define('hook', 'tool', 'small', {});
define('arrows', 'ammo', 'small', { count: 6, damage: 1, pointed: true, wear: 0 });
define('arrow', 'ammo', 'tiny', { damage: 1, pointed: true, wear: 0 });
define('flute', 'tool', 'small', {});
define('hand net', 'tool', 'medium', { wear: 0 });
define('dynamite', 'dynamite', 'small', {});
define('battery', 'battery', 'medium', { charges: 8 });
for (const [name, size, capacity, gas] of [
  ['vial', 'tiny', 1, false],
  ['flask', 'small', 3, false],
  ['jar', 'small', 2, false],
  ['bottle', 'small', 3, false],
  ['wine bottle', 'medium', 3, false],
  ['canister', 'medium', 1, true],
  ['tank', 'large', 4, true],
  ['pot', 'medium', 3, false],
])
  define(
    name,
    'vessel',
    size,
    {
      capacity,
      gas,
      doses: [],
      ...(name === 'jar' && { holds: { count: 1, upTo: 'small' } }),
    },
  );
for (const [name, size, uses] of [
  ['bandage', 'tiny', 1],
  ['rag', 'tiny', 1],
  ['pills', 'tiny', 4],
  ['whetstone', 'small', 4],
  ['sewing kit', 'tiny', 4],
  ['tape', 'small', 4],
  ['matches', 'tiny', 10],
  ['lamp oil', 'small', 2],
  ['salt', 'small', 6],
  ['fishing line', 'tiny', 1],
  ['ball', 'small', 0],
  ['snare', 'small', 0],
  ['jaw trap', 'medium', 0],
])
  define(name, 'tool', size, { uses });
for (const [name, size, damage, edge] of [
  ['sickle', 'medium', 2, 'blade'],
  ['shovel', 'large', 2, 'blunt'],
  ['pickaxe', 'large', 3, 'pointed'],
  ['crowbar', 'medium', 2, 'blunt'],
]) {
  define(name, 'tool', size, { damage, wear: 0, [edge]: true });
}
define('golden key', 'key', 'tiny', {});
for (const [name, fuel, radius, size] of [
  ['torch', 400, 2.5, 'medium'],
  ['candle', 300, 1.5, 'small'],
  ['lantern', 400, 3.5, 'medium'],
  ['safety lamp', 400, 2.5, 'medium'],
]) {
  define(name, 'light', size, { fuel, radius, lit: false, ...(name === 'torch' && { damage: 1, wear: 0 }) });
}
for (const [name, meals, keeps] of [
  ['can of beans', 1, 0],
  ['can of fish', 1, 0],
  ['crackers', 0.5, 0],
  ['chocolate', 0.25, 0],
  ['jar of honey', 2, 0],
  ['dried meat', 0.5, 0],
  ['soda', 0.25, 0],
  ['bread', 2, 900],
  ['cheese', 1, 900],
  ['sandwich', 0.5, 300],
  ['leftovers', 1, 300],
  ['milk', 0.5, 150],
  ['pulp', 0.25, 150],
  ['meat', 1, 150],
])
  define(name, name === 'meat' ? 'meat' : 'food', { chocolate: 'tiny', bread: 'medium' }[name] ?? 'small', {
    meals,
    keeps,
    age: 0,
    color: name === 'jar of honey' ? 'light yellow' : 'white',
    weight: name === 'jar of honey' || name === 'meat' ? 1 : 0.5,
  });

const descriptions = {
  knife: 'a folding blade. fits a pocket',
  sword: "a straight blade, arm's length. fits a holster",
  'long sword': 'a long straight blade. too long for a holster',
  'great sword': 'a blade as long as a man. a grip for two hands',
  hatchet: 'a short axe. fits a holster',
  axe: 'a wide blade on a long haft. too long for a holster',
  club: 'a length of hard wood, thick at one end. fits a holster',
  mace: 'a flanged steel head on a short haft. fits a holster',
  sledgehammer: 'a block of steel on a long haft. too long for a holster',
  machete: 'a long, wide blade. fits a holster',
  spear: 'a steel head on an ash shaft. too long for a holster',
  staff: 'a straight pole, shoulder high. too long for a holster',
  'throwing knife': 'a flat blade with no grip. fits a pocket',
  sling: 'a leather cup on two cords. fits a pocket',
  bow: 'a curved stave, strung. too long for a holster',
  arrows: '6 shafts, fletched. tied in a bundle',
  arrow: 'a single shaft, fletched',
  'bone club': 'a long bone, knobbed at both ends. fits a holster',
  'broken bottle': 'the neck of a bottle, jagged',
  'brass knuckles': 'four metal rings, joined',
  lid: 'a dented steel lid. a handle inside',
  'wooden shield': 'round, of planks. a strap inside',
  'steel shield': 'steel, long as a forearm and a half. two straps',
  'hard hat': 'plastic. a web inside',
  helmet: 'steel, open at the face. a chin strap',
  'leather armour': 'boiled leather, laced at the sides',
  'mail shirt': 'steel rings, to the thigh',
  breastplate: 'steel plates, front and back. buckled at the sides',
  gauntlets: 'steel plates over leather',
  jacket: 'denim. 2 pockets',
  coat: 'heavy wool, to the knee. 2 large pockets',
  raincoat: 'rubber, hooded. 2 pockets',
  vest: 'canvas. 6 small pockets',
  'life vest': 'orange foam, buckled at the chest',
  boots: 'leather, laced over the ankle',
  'rubber boots': 'rubber, to the knee',
  'work gloves': 'thick leather',
  'cloth mask': 'a square of cloth, two ties',
  'gas mask': 'rubber, two glass eyes. a filter at the jaw',
  'tool belt': 'leather. holster and 2 pouches',
  blanket: 'grey wool, folded',
  satchel: 'canvas, one shoulder strap. holds 4',
  backpack: 'nylon, zipped. holds 8. 1 strap outside',
  'large backpack': 'canvas on a frame. holds 12. 2 straps outside',
  sack: 'burlap. holds 10',
  'plastic bag': 'thin plastic, two handles',
  box: 'steel, flat. a hinged lid',
  pouch: 'leather, a drawstring',
  cooler: 'grey plastic, a hinged lid. a handle',
  bucket: 'steel. a wire handle',
  hook: 'three steel prongs on a ring',
  'wooden ladder': 'wood. 10 rungs',
  'aluminium ladder': 'aluminium, folding. 10 rungs',
  'rope ladder': 'rope rails, wooden rungs. rolled',
  dynamite: 'a stick of waxed paper. a fuse at one end',
  candle: 'a wax stick, a wick',
  matches: 'a paper book. 10 matches',
  lantern: 'a glass chimney in a wire cage. a wick',
  'lamp oil': 'a flat steel bottle. 2 fills',
  'safety lamp': 'a flame behind wire gauze. a hook on top',
  battery: 'a grey block, two terminals',
  refrigerator: 'a tall pale box, one door',
  squeezer: 'a steel hopper over a press. a spout below',
  'healing machine': 'a padded bench under a hood. a cable',
  vial: 'a glass tube, stoppered',
  flask: 'a round glass flask, corked. holds 3',
  jar: 'glass, a screw lid',
  bottle: 'clear plastic, a screw cap. holds 3',
  'wine bottle': 'green glass, corked. holds 3. fits a holster',
  canister: 'a steel can, a valve on top',
  tank: 'a steel cylinder, long as an arm. a valve',
  pot: 'steel, two handles. a lid',
  pamphlet: 'a few pages, stapled. a cover of its colour',
  book: 'a thin book. a cloth cover of its colour',
  'large book': 'a thick book, bound in leather. a spine of its colour',
  'can of beans': 'a steel can, a paper label',
  'can of fish': 'a flat can. a key on the lid',
  crackers: 'a paper box, sealed',
  chocolate: 'a bar in foil',
  'jar of honey': 'glass, a screw lid. full',
  'dried meat': 'dark strips, hard',
  soda: 'a can, unopened',
  bread: 'a round loaf',
  cheese: 'a wedge in wax',
  sandwich: 'two slices, wrapped in paper',
  leftovers: 'a plastic tub, a lid',
  milk: 'a paper carton',
  shovel: 'a steel blade on a long handle. too long for a holster',
  pickaxe: 'two steel points on a haft. too long for a holster',
  crowbar: 'a steel bar, hooked and split at one end. fits a holster',
  sickle: 'a curved blade on a short grip. fits a holster',
  whetstone: 'a grey stone, flat on two sides',
  'sewing kit': 'a needle, a spool of thread',
  tape: 'a grey roll',
  'fishing line': 'a coil of line, a hook',
  'hand net': 'a mesh hoop on a short handle. fits a holster',
  bandage: 'a roll of clean cloth',
  rag: 'a strip of cloth',
  pills: 'a small bottle. 4 pills',
  alcohol: 'a clear bottle. a flame printed on the label',
  ball: 'rubber, fist sized',
  key: 'a small steel key',
  salt: 'a cloth bag, tied. 6 handfuls',
  filter: 'a grey can, sealed',
  flute: 'a wooden pipe, six holes. fits a pocket',
  snare: 'a loop of wire on a peg',
  'jaw trap': 'two steel jaws on a spring, a chain',
};
const originalText = {
  dagger: 'dagger',
  'wooden spear': 'spear',
  torch: 'torch',
  'belt + holster': 'belt',
  sneakers: 'sneakers',
  'stained shirt': 'stainedShirt',
  worms: 'worms',
};
export function isGlassContainer(item) {
  return ['jar', 'jar of honey', 'vial', 'flask', 'wine bottle'].includes(item.name);
}

export function isGlassGear(item) {
  return isGlassContainer(item) || ['lantern', 'safety lamp', 'alcohol'].includes(item.name);
}

// These three were recorded as small before choice format 9.
export const wasPocketSupply = (it) => it.name === 'pot' || it.name === 'canister' || it.name === 'bread';

export function newItem(name, patch = {}) {
  const source = goods[name] ?? { name, kind: 'tool', size: 'small' };
  const description = TEXT.slot[originalText[name]] ?? descriptions[name];
  const item = { ...source, description, ...(source.doses ? { doses: [] } : {}), ...patch };
  if (name === 'plastic bag' && item.contents?.length) item.size = 'large';
  return item;
}
export function normalizeItem(raw) {
  if (raw.name && raw.kind) return raw;
  const aliases = {
    spear: 'wooden spear',
    stainedShirt: 'stained shirt',
    belt: 'belt + holster',
    goldenKey: 'golden key',
    key: 'golden key',
  };
  const name = raw.name ?? aliases[raw.key] ?? raw.key;
  return newItem(name, {
    ...raw,
    wear: raw.ruin ?? raw.wear ?? 0,
    slot: raw.slot ?? raw.at ?? (raw.inHand ? 'hand' : raw.worn ? 'worn' : undefined),
  });
}
