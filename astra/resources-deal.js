import { goods, newItem, normalizeItem, wasPocketSupply } from './resources-catalog.js';
import { materials } from './resources-matter.js';
import { DEEP_FORAGE_SITES } from './forage-deep.js';
import { EARLY_FORAGE_SITES } from './forage-sites.js';
import { usesPreFormat15Rules, usesPreFormat18Rules, usesPreFormat20Rules } from './save-legacy.js';
import { book } from './resources-magic.js';

// Supplies lie on particular routes. The lockers by water, the workbenches and the beds are
// places to return to. Each deep weapon has to be brought out of a different hazard.
const CHESTS = [
  [1, 3, 2, 1, ['satchel', 'bandage', 'matches', 'candle']],
  [1, 5, 4, 2, ['wooden ladder', 'pants', 'club', 'jar', 'jar of honey']],
  [1, 2, 2, 3, ['hard hat', 'whetstone', 'dagger']],
  [1, 7, 1, 4, ['boots', 'rag', 'work gloves']],
  [2, 6, 4, 2, ['rope', 'satchel', 'can of beans', 'coat', 'bandage', 'can of fish', 'crackers', 'chocolate']],
  [2, 5, 4, 1, ['vial', 'jar', 'bottle', 'sickle', book('vital magic', 0)]],
  [2, 8, 2, 2, ['cloth mask', 'sewing kit', 'candle', 'flute']],
  [3, 3, 4, 1, ['torch', 'bandage', 'pills', 'backpack', 'lantern']],
  [3, 6, 2, 2, [book('divination', 0), 'matches', 'vial']],
  [3, 2, 4, 2, ['wooden ladder', 'sword', 'lid']],
  [3, 4, 4, 4, ['crowbar', 'tape', 'dynamite', 'jaw trap']],
  [
    4,
    6,
    3,
    1,
    ['battery:8', 'hook', 'jar of honey', 'crackers', 'chocolate', 'chocolate', book('prayer', 0), 'vial'],
  ],
  [4, 4, 1, 2, ['life vest', 'arrows', 'bow', 'dynamite', 'can of beans']],
  [4, 5, 3, 2, ['flask', 'matches', 'candle', book('vital magic', 2)]],
  [5, 5, 3, 1, ['wooden ladder', 'work gloves', 'flask', 'vial', 'pot', book('vital magic', 1)]],
  [5, 3, 5, 4, ['rope', 'torch', 'dried meat', 'bandage', book('prayer', 2)]],
  [5, 1, 4, 3, ['gas mask', 'steel shield', 'dynamite', 'sewing kit']],
  [6, 2, 2, 4, ['rope ladder', 'raincoat', 'pills', 'rag', 'tape', book('divination', 2)]],
  [6, 1, 4, 2, ['canister', 'vial', 'torch', 'matches', book('prayer', 1)]],
  [6, 6, 4, 2, ['dynamite', 'shovel', 'bandage', 'boots']],
  [7, 0, 2, 1, ['wooden ladder', 'bandage', 'candle', 'coat', 'sewing kit', book('divination', 1)]],
  [7, 2, 5, 4, ['flask', 'pot', 'canister', 'matches', 'dynamite', book('prayer', 3)]],
  [7, 8, 2, 2, ['soda', 'soda', book('vital magic', 3)]],
  [8, 7, 4, 2, ['hook', 'pickaxe', 'torch', 'vial', 'candle', book('divination', 3)]],
  [8, 5, 2, 2, ['can of beans', 'salt', 'bandage', 'whetstone', book('vital magic', 4)]],
  [9, 6, 1, 2, ['battery:8', 'aluminium ladder', 'canister', 'flask', 'matches', 'whetstone', 'rag']],
  [9, 2, 3, 2, ['rope', 'large backpack', 'candle', 'soda', 'soda', book('prayer', 4)]],
  [10, 4, 2, 3, ['dynamite', 'whetstone', 'bandage', book('divination', 4)]],
];
const WEAPONS = [
  [5, 1, 5, 2, 'deep green staff'],
  [7, 3, 1, 2, 'black knife'],
  [8, 4, 4, 2, 'flesh mace'],
  [9, 8, 4, 4, 'light yellow sword'],
  [10, 1, 4, 2, 'white spear'],
];
const STOCKS = [
  [1, 1, 2, 1, 'worms', 4],
  [1, 1, 1, 3, 'purplish grass', 4],
  [1, 4, 2, 2, 'glowing grass', 4],
  [1, 7, 4, 3, 'hanged spiders', 2],
  [2, 6, 2, 3, 'tedorixe', 1],
  [2, 0, 2, 2, 'mosquitoes', 2],
  [2, 0, 3, 2, 'fish', 3],
  [2, 4, 3, 3, 'leeches', 3],
  [2, 8, 3, 4, 'fortune herb', 2],
  [2, 2, 2, 3, 'solar drop', 3],
  [3, 0, 4, 3, 'zinziana', 1],
  [3, 0, 1, 2, 'ants', 4],
  [3, 1, 2, 4, 'beetles', 3],
  [3, 5, 1, 4, 'moon milk', 1],
  [3, 7, 2, 3, 'ditimo', 3],
  [4, 0, 3, 2, 'dance spiders', 1],
  [4, 0, 4, 1, 'scorpions', 2],
  [4, 2, 3, 2, 'living sparks', 1],
  [4, 4, 5, 2, 'desert herb', 2],
  [4, 7, 1, 2, 'hanged spiders', 3],
  [5, 8, 2, 2, 'naked snails', 4],
  [5, 4, 1, 2, 'bird flower', 3],
  [5, 1, 1, 3, 'hanged root', 2],
  [5, 4, 3, 2, 'tree worms', 4],
  [5, 8, 2, 3, 'eels', 2],
  [6, 0, 1, 3, 'round fish', 2],
  [6, 4, 2, 2, 'fish', 3],
  [6, 7, 4, 2, 'cold worms', 2],
  [6, 6, 3, 1, 'illioris', 1],
  [6, 1, 3, 1, 'red grass', 2],
  [7, 1, 3, 1, 'desert herb', 2],
  [7, 6, 2, 1, 'full root', 2],
  [7, 3, 2, 1, 'lunaria', 1],
  [7, 8, 4, 2, 'moon stone', 1],
  [8, 0, 4, 4, 'leeches', 3],
  [8, 4, 3, 3, 'round fish', 2],
  [8, 5, 4, 3, 'dead flower', 3],
  [8, 7, 5, 3, 'wine stone', 1],
  [9, 0, 2, 2, 'lupana', 2],
  [9, 8, 1, 4, 'lovers', 2],
  [9, 1, 2, 2, 'luminous cap', 3],
  [9, 7, 4, 3, 'magnetic stone', 1],
  [10, 5, 4, 4, 'lion herb', 2],
  [10, 2, 4, 1, 'nightmare stone', 1],
  [10, 7, 4, 4, 'cold worms', 2],
  [11, 1, 2, 2, 'lovers', 3],
  [11, 7, 4, 3, 'dead flower', 2],
  [11, 3, 2, 2, 'last stem', 1],
  [12, 8, 2, 2, 'tree worms', 3],
  [12, 6, 1, 4, 'cold worms', 2],
  [12, 5, 5, 4, 'lovers', 2],
];
function make(input) {
  if (typeof input !== 'string') return { ...input, acts: [...input.acts] };
  if (input.startsWith('battery:')) return newItem('battery', { charges: Number(input.slice(8)) });
  return newItem(input);
}
const coldFood = {
  1: ['bread', 'sandwich', 'sandwich'],
  3: ['cheese', 'leftovers', 'sandwich', 'milk'],
  5: ['bread'],
  6: ['leftovers', 'cheese'],
  9: ['dried meat'],
};
// Supplies added with portable storage also belong in runs already in progress.
// The version records the deal, so an emptied chest stays empty after a reload.
const CARRY_SUPPLIES = [
  [1, 3, 2, 1, ['sneakers']],
  [1, 5, 4, 2, ['shirt', 'pouch']],
  [1, 2, 2, 3, ['sack']],
  [2, 8, 2, 2, ['plastic bag', 'box']],
  [3, 3, 4, 1, ['cooler']],
  [3, 2, 4, 2, ['bucket']],
];
const LIGHT_SUPPLIES = [
  [3, 3, 4, 1, ['lamp oil']],
  [6, 1, 4, 2, ['safety lamp', 'lamp oil']],
];
function restoreItem(it) {
  if (!it) return;
  const base = goods[it.name];
  if (it.name === 'stained shirt') it.pockets = base.pockets;
  if (it.name === 'pants' && it.key === 'pants' && it.pockets === 2) {
    it.pockets = base.pockets;
    it.origin = 'chamber';
  }
  if (base?.kind === 'armour') {
    it.kind = base.kind;
    it.dressTurns ??= base.dressTurns;
  }
  if (base?.damage) {
    it.damage ??= base.damage;
    it.wear ??= base.wear;
    for (const edge of ['blade', 'blunt', 'pointed']) {
      if (base[edge]) it[edge] ??= true;
    }
    it.description ??= newItem(it.name).description;
  }
  if (base?.holds) it.holds ??= base.holds;
}
function addSupplies(g, supplies) {
  for (const [depth, id, x, y, names] of supplies) {
    const box = g.dungeon.levels[depth]?.rooms[id]?.features.find(
      (f) => f.kind === 'chest' && f.x === x && f.y === y,
    );
    if (!box) continue;
    for (const name of names) if (!box.items.some((it) => it.name === name)) box.items.push(newItem(name));
  }
}
function visitGear(g, visit) {
  function visitItem(it) {
    if (!it) return;
    visit(it);
    for (const child of it.contents ?? []) visitItem(child.item);
  }
  for (const it of g.items) visitItem(it);
  for (const lord of g.lords ?? []) {
    for (const it of lord.goods ?? []) visitItem(it);
    for (const it of lord.bought ?? []) visitItem(it);
  }
  for (const level of g.dungeon.levels) {
    if (!level) continue;
    for (const animal of level.animals ?? []) visitItem(animal.carried);
    for (const room of Object.values(level.rooms))
      for (const feature of room.features) {
        visitItem(feature.item);
        for (const it of feature.items ?? []) visitItem(it);
      }
  }
}
function restoreFirstSupplies(g) {
  addSupplies(g, CARRY_SUPPLIES);
  const worms = g.dungeon.levels[1]?.rooms[1]?.stocks?.find((s) => s.name === 'worms');
  if (worms && worms.capacity === 6) {
    worms.count = Math.max(0, worms.count - 2);
    worms.capacity = 4;
    worms.regrow = 60;
    worms.growAt = Math.min(worms.growAt ?? Infinity, (g.dungeon.levels[1].rooms[1].localTurn ?? 0) + 60);
  }
}
function restoreSupplies(g, previous) {
  if (previous < 2) {
    if (previous < 1) restoreFirstSupplies(g);
    addSupplies(g, LIGHT_SUPPLIES);
  }
  addSupplies(g, [[2, 8, 2, 2, ['hand net']]]);
  const tower = g.dungeon.levels[5]?.rooms[0];
  if (tower && !tower.stocks.some((s) => s.name === 'cicadas'))
    tower.stocks.push({
      ...materials.cicadas,
      x: 2,
      y: 2,
      count: 2,
      capacity: 2,
      found: false,
      growAt: (tower.localTurn ?? 0) + 300,
      regrow: 300,
    });
}
export function restoreCarrying(g) {
  const previous = g.carryRevision ?? 0;
  if (previous >= 4) return;
  if (previous < 3) restoreSupplies(g, previous);
  visitGear(g, it => {
    if (previous < 2) restoreItem(it);
    if (wasPocketSupply(it)) it.size = 'medium';
    if (it.name === 'plastic bag') it.size = it.contents?.length ? 'large' : 'tiny';
  });
  g.carryRevision = 4;
}
export function populateResources(g, rulesFrom = g) {
  for (const level of Object.values(g.dungeon.levels))
    if (level)
      for (const r of Object.values(level.rooms)) {
        r.stocks = [];
        for (const f of r.features) {
          if (f.items) f.items = f.items.map(normalizeItem);
          if (['healingMachine', 'refrigerator', 'squeezer'].includes(f.kind)) {
            if (f.charges) f.battery = newItem('battery', { charges: f.charges });
            else f.battery = null;
          }
          if (f.kind === 'bed' && [4, 9].includes(level.depth)) f.fleas = true;
          if (f.kind === 'refrigerator') f.items = (coldFood[level.depth] ?? []).map((name) => newItem(name));
        }
      }
  const chamber = g.dungeon.levels[0]?.rooms[0];
  if (chamber) {
    const chest = chamber.features.find((f) => f.kind === 'chest');
    if (chest)
      chamber.stocks.push({
        ...materials['circle worms'],
        x: chest.x,
        y: chest.y,
        meals: 0,
        count: 1,
        capacity: 1,
        regrow: 0,
        found: false,
        underChest: true,
      });
    const closet = chamber.features.find((f) => f.kind === 'closet');
    if (closet) closet.moths = { count: 1, found: false, nearFlame: 0 };
  }
  for (const [d, id, x, y, stock] of CHESTS) {
    const room = g.dungeon.levels[d].rooms[id];
    const items = stock.map(make);
    if (d === 1 && id === 5 && !usesPreFormat20Rules(rulesFrom))
      items.find(it => it.name === 'pants').thick = true;
    room.features.push({ kind: 'chest', x, y, items });
  }
  const bedroom = g.dungeon.levels[2].rooms[6];
  const bedsideSupplies = ['chocolate', 'fishing line'].map(make);
  if (usesPreFormat15Rules(rulesFrom)) {
    // Before the footlocker, these were the last two rows of the main chest.
    bedroom.features.find(f => f.kind === 'chest').items.push(...bedsideSupplies);
  } else {
    bedroom.features.push({ kind: 'chest', name: 'footlocker', x: 5, y: 1, back: 'n', items: bedsideSupplies });
  }
  for (const [d, id, x, y, name] of WEAPONS)
    g.dungeon.levels[d].rooms[id].features.push({ kind: 'item', name, x, y, item: newItem(name) });
  // A settled run retains every depleted patch. Only a fresh dungeon gets this deal.
  const olderDeal = usesPreFormat18Rules(rulesFrom);
  const sites = olderDeal ? STOCKS : [...STOCKS, ...EARLY_FORAGE_SITES, ...DEEP_FORAGE_SITES];
  for (const [d, id, x, y, material, count, ground] of sites) {
    const name = !olderDeal && d === 12 && material === 'tree worms' ? 'lovers' : material;
    const room = g.dungeon.levels[d].rooms[id],
      m = materials[name];
    if (ground) room.tiles[y * 7 + x] = ground;
    const stock = {
      ...m,
      x,
      y,
      count,
      capacity: count,
      found: m.kind !== 'small',
      regrow: m.kind === 'stone' ? 0 : d > 7 ? 600 : 150,
      growAt: 150,
    };
    if (d >= 11 && !olderDeal) {
      stock.meals = 0;
      stock.edible = false;
    }
    if (d > 7 && m.kind !== 'stone') stock.weight = Math.max(5, stock.weight);
    if (d === 1 && id === 1 && name === 'worms') Object.assign(stock, { regrow: 60, growAt: 60 });
    room.stocks.push(stock);
    if (stock.found)
      room.features.push({
        kind: m.kind,
        name,
        x,
        y,
        color: m.color,
        stock,
        icon: m.kind === 'stone' ? 4 : m.kind === 'fungus' ? 44 : 40,
      });
  }
  restoreCarrying(g);
}
