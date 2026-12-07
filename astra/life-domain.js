import { playerBlow, incomingBlow, weaponFails } from './life-combat.js';
import { chance, pick, shuffle } from '../src/rng.js';
import { CONFIG } from '../src/config.js';
import { TEXT } from '../src/text.js';
import { affect, baseStat, bodyStats, incomingHitChance, loadResidue, outgoingDamage, receiveLove, status } from './resources-body.js';
import { takeItem, removeItem, itemName, carrySize, wearWorn } from './resources-carry.js';
import { newItem } from './resources-catalog.js';
import { doseAnimal } from './resources-matter.js';
export { lordPageLines } from './life-lord-words.js';
import { lordWants, roomAddress, sleepClue } from './life-lord-words.js';
import { templeLords } from './life-lords.js';
import {
  approach,
  distance,
  free,
  isWater,
  living,
  openSpot,
  updateHealth,
  wetFootprint,
} from './life-space.js';

const guidePrices = { rope: 5, battery: 6, bread: 4, rag: 2, snare: 4, 'large backpack': 10 };

function initialGoods(lord) {
  if (lord.id === 11)
    return Object.keys(guidePrices).map((name) => newItem(name, name === 'battery' ? { charges: 6 } : {}));
  return [];
}

export function placeLords(g) {
  for (const spec of templeLords()) {
    const depth = spec.homeDepth;
    const room = g.dungeon.levels[depth].rooms[spec.homeRoom];
    if (!room || !free(g, spec, depth, room, spec.x, spec.y))
      throw new Error('Occupied temple: ' + spec.temple);
    g.lords.push({
      ...spec,
      kind: 'lord',
      icon: 'lord:' + spec.id,
      maxHp: spec.hp,
      depth,
      room: room.id,
      homeX: spec.x,
      homeY: spec.y,
      state: spec.sleep ? 'asleep' : 'awake',
      force: spec.maxForce,
      regard: 0,
      taken: 0,
      sated: 0,
      hostile: false,
      met: false,
      known: false,
      asked: {},
      goods: initialGoods(spec),
      fruitReady: 0,
      nextVisit: spec.id === 11 ? 100 : 300 + spec.slot * 100,
    });
  }
}

export function touches(e, point, range = 1) {
  return (
    point.x >= e.x - range &&
    point.x < e.x + (e.width || 1) + range &&
    point.y >= e.y - range &&
    point.y < e.y + (e.height || 1) + range
  );
}

const atHome = (l) => l.depth === l.homeDepth && l.room === l.homeRoom;
const sameRoom = (g, l) => g.depth === l.depth && g.room === l.room;
const provoke = (l) => {
  l.state = 'roused';
  l.hostile = true;
};

function holdLord(g, l, face, turns) {
  l.heldUntil = Math.max(l.heldUntil ?? 0, g.turn + turns);
  l.heldBy = face;
  provoke(l);
}

export function douseLantern(g, l) {
  if (l.kind !== 'lord' || l.id !== 7 || !living(l)) return;
  holdLord(g, l, 'doused', 50);
  if (sameRoom(g, l)) g.logLine('the lantern goes dark');
}

// Physical liquid puts out a light immediately. A lord's bane must build up
// to the dose threshold before its bad face can take hold.
export function receiveLordDose(g, l, dose) {
  if (l.kind !== 'lord' || !living(l)) return;
  const weight = dose.weight ?? 1;
  if (dose.color === 'light green' && l.taint < 16)
    l.force = Math.min(l.maxForce, l.force + Math.min(5, weight));
  if (dose.color !== l.bane) return;
  l.baneWeight = (l.baneWeight ?? 0) + 2 * weight;
  if (l.baneWeight < 16) return;
  l.baneWeight = 0;
  if (l.id === 7) holdLord(g, l, 'swallowed', 20);
  if (l.id === 9) {
    if (!atHome(l)) sendHome(g, l);
    else holdLord(g, l, 'withered', 20);
    if (sameRoom(g, l)) g.logLine('the roots draw back');
  }
}

export function helpless(g, l) {
  if (l.state === 'asleep' || l.heldUntil > g.turn || l.held > 0) return true;
  const room = g.dungeon.levels[l.depth].rooms[l.room];
  const tile = room.tiles[l.y * 7 + l.x];
  if (l.id === 4) return Math.floor(g.turn / 300) % 2 === 1 && atHome(l);
  if (l.id === 6) return g.turn % 150 < 5;
  if (l.id === 7 || l.id === 8) return wetFootprint(room, l);
  if (l.id === 10) return /smoke|gas/.test(tile) || room.gas?.kind === 'smoke';
  return false;
}

function teleport(g, l, depth, room, home = false) {
  if (!room || l.jump || l.heldUntil > g.turn) return false;
  const cost = home ? 0 : 1 + Math.max(0, l.depth - depth);
  if (l.force < cost || (!home && depth < l.reach)) return false;
  const pos =
    home && free(g, l, depth, room, l.homeX, l.homeY)
      ? { x: l.homeX, y: l.homeY }
      : openSpot(g, l, depth, room, g.lordRng);
  if (!pos) return false;
  l.jump = { depth, room: room.id, ...pos, home, left: 3 };
  l.force -= cost;
  if (depth === g.depth && g.effects?.['vertical gaze']?.left > 0 && !g.magic?.verticalClouded) {
    g.mood = Math.min(1, (g.mood ?? 0) + 0.25);
    g.logLine('a sign gathers on this level');
  }
  return true;
}

function sendHome(g, l) {
  if (atHome(l)) {
    l.state = l.sleep ? 'asleep' : 'awake';
    l.hostile = false;
    l.regard = 0;
    l.sated = 0;
    l.nextVisit = g.turn + 600;
    return false;
  }
  return teleport(g, l, l.homeDepth, g.dungeon.levels[l.homeDepth].rooms[l.homeRoom], true);
}

function advanceJump(g, l) {
  const j = l.jump;
  j.left--;
  l.inTransit = true;
  if (j.left > 0) return;
  const room = g.dungeon.levels[j.depth].rooms[j.room];
  const pos = free(g, l, j.depth, room, j.x, j.y) ? j : openSpot(g, l, j.depth, room, g.lordRng);
  if (!pos) {
    // The landing may have filled after the warning. Stay at the source and try another turn.
    l.jump = null;
    l.inTransit = false;
    return;
  }
  Object.assign(l, { depth: j.depth, room: j.room, x: pos.x, y: pos.y, jump: null, inTransit: false });
  if (j.home) {
    l.state = l.sleep ? 'asleep' : 'awake';
    l.hostile = false;
    l.regard = 0;
    l.sated = 0;
    l.nextVisit = g.turn + 600;
  } else if (l.state === 'asleep') l.state = 'awake';
  if (sameRoom(g, l)) g.mood = Math.max(g.mood || 0, 0.7);
}

function siteFits(room, l) {
  const tiles = room.tiles;
  switch (l.id) {
    case 1:
    case 4:
      return tiles.some(isWater) || tiles.includes('ice');
    case 11:
      return room.features.some((f) => f.to);
    case 6:
      return room.features.some((f) => f.kind === 'bed');
    case 8:
    case 3:
      return room.features.some((f) => f.kind === 'carcass');
    case 2:
    case 9:
      return tiles.some((t) => /grass|root|moss|garden|reed/.test(t));
    case 10:
      return room.stocks?.some((s) => s.kind === 'small' && s.count > 0);
    case 7:
      return !room.features.some((f) => f.kind === 'lantern');
    default:
      return true;
  }
}

function pull(g, l, amount, animal = null, quiet = false) {
  const target = animal || g;
  const paid = Math.min(target.love, amount);
  if (paid) l.lastTaken = g.turn;
  target.love -= paid;
  l.taken += paid;
  l.sated += paid;
  l.hp = Math.min(l.maxHp, l.hp + paid);
  if (animal && !animal.love) {
    animal.state = 'empty';
    animal.hostile = false;
  }
  if (!animal && paid) {
    if (!quiet) {
      g.mood = Math.max(g.mood || 0, 0.75);
      g.logLine('love −' + paid);
    }
    if (!g.love) g.hp = 0;
  }
  if (l.fill && l.sated >= l.fill && l.state !== 'roused') sendHome(g, l);
}

function feeding(g, l, animals, inRoom) {
  const closeTo = (p) => touches(l, p, [1, 7, 10].includes(l.id) ? 3 : 1);
  const donor = animals
    .filter((a) => a.love > 0 && closeTo(a))
    .sort((a, b) => distance(a, l) - distance(b, l))[0];
  const canReach = inRoom && closeTo(g);
  if (!canReach && !donor) return;
  if (l.id === 11 || l.id === 3 || l.id === 9) return;
  const period =
    { 1: 6, 2: 10, 4: 2, 5: 3, 6: 2, 7: g.turn - (l.lastTaken ?? g.turn) >= 30 ? 2 : 6, 8: 5, 10: 3 }[l.id] ||
    6;
  if (g.turn % period) return;
  if (canReach && l.id === 4 && !isWater(g.dungeon.levels[g.depth].rooms[g.room].tiles[g.y * 7 + g.x]))
    return;
  if (canReach && l.id === 8 && !g.bleeding) return;
  const protector = animals.find((a) => a.friend && a.love > 0 && distance(a, g) <= 1);
  if (canReach && protector) pull(g, l, 1, protector);
  else if (donor && (!canReach || distance(donor, l) < distance(g, l))) pull(g, l, 1, donor);
  else if (canReach && chance(g.lordRng, 0.55)) pull(g, l, 1);
}

function nextVisit(g, l) {
  if (!atHome(l) || l.force < l.maxForce || g.turn < l.nextVisit || g.depth >= 11) return;
  const priority = g.love >= 40 || l.id === 11;
  const eligible = g.depth >= l.reach && g.depth < l.homeDepth;
  const candidates = eligible
    ? Object.values(g.dungeon.levels[g.depth].rooms).filter((r) => siteFits(r, l))
    : [];
  const near = candidates.find((r) => r.id === g.room) || pick(g.lordRng, candidates);
  if (near && (priority || g.turn >= l.nextVisit + 300)) {
    teleport(g, l, g.depth, near);
  } else if (!l.jump && g.turn >= l.nextVisit + 300) {
    const prey = [];
    for (let d = l.reach; d < l.homeDepth; d++) {
      for (const a of g.dungeon.levels[d].animals) {
        if (living(a) && a.love > 0 && siteFits(g.dungeon.levels[d].rooms[a.room], l)) prey.push(a);
      }
    }
    const a = shuffle(g.lordRng, prey).sort((a, b) => b.love - a.love)[0];
    if (a) teleport(g, l, a.depth, g.dungeon.levels[a.depth].rooms[a.room]);
  }
  if (l.jump || g.turn >= l.nextVisit + 300) l.nextVisit = g.turn + 300;
}

export function tickLords(g, events) {
  for (const l of g.lords) {
    if (!living(l)) continue;
    if (l.id === 9) {
      while (l.fruitDues?.length && l.fruitDues[0] <= g.turn) {
        l.fruitDues.shift();
        pull(g, l, 1, null, true);
      }
      if (sameRoom(g, l) && g.effects?.swallowed?.lord === l.id && g.turn % 2 === 0)
        pull(g, l, 1, null, true);
    }
    if (l.held > 0) {
      l.held--;
      continue;
    }
    if (l.jump) {
      advanceJump(g, l);
      continue;
    }
    const home = atHome(l);
    if (home && g.turn % 25 === 0) l.force = Math.min(l.maxForce, l.force + 1);
    if (l.depth < 11 && g.turn % (l.id === 11 ? 50 : 25) === 0) l.force = Math.max(0, l.force - 1);
    if (!home && (l.force <= 0 || (g.depth >= 11 && l.depth < 11) || (l.depth < 11 && l.hp <= l.maxHp / 2))) {
      sendHome(g, l);
      continue;
    }
    const here = sameRoom(g, l);
    if (l.state === 'asleep') {
      if (here && !status(g, 'unnoticed') && !status(g, 'dead face'))
        l.regard += 1 + (g.love >= 40 ? 2 : 0) + (touches(l, g) ? 2 : 0);
      if (l.regard >= l.sleep) {
        l.state = 'awake';
        if (here) g.mood = Math.max(g.mood || 0, 0.8);
      }
    }
    nextVisit(g, l);
    if (l.jump || helpless(g, l)) continue;
    const animals = g.dungeon.levels[l.depth].animals.filter((a) => living(a) && a.room === l.room);
    if (l.state === 'roused' && !here && g.depth >= l.reach && l.force > 0 && g.turn % 4 === 0) {
      teleport(g, l, g.depth, g.dungeon.levels[g.depth].rooms[g.room]);
      continue;
    }
    if (here && l.state === 'awake' && l.id === 7) {
      l.lastTaken ??= g.turn;
      if (g.turn >= (l.nextGift || 0)) {
        if (status(g, 'aware')) affect(g, 'dry', 100);
        else affect(g, 'aware', 100);
        l.nextGift = g.turn + 20;
      }
    }
    feeding(g, l, animals, here);
    if (!here || l.jump || g.hp <= 0) continue;
    if (!touches(l, g) && [4, 6, 8, 11].includes(l.id) && g.turn % 2 === 0)
      approach(g, l, g.dungeon.levels[l.depth].rooms[l.room], g, g.lordRng);
    if (
      l.state === 'roused' &&
      touches(l, g, [1, 7, 10].includes(l.id) ? 3 : 1) &&
      (l.id !== 1 || g.turn % 3 === 0)
    ) {
      const shield = animals.find(
        (a) => a.friend && [13, 28, 39].includes(a.species) && distance(g, a) <= 1 && a.love,
      );
      if (shield) {
        pull(g, l, 1, shield);
        continue;
      }
      if (chance(g.lordRng, incomingHitChance(g, l.hit + (g.depth >= 11 ? 10 : 0)))) {
        const harm = incomingBlow(g, l, l.blow, events);
        if (harm && l.id === 9) pull(g, l, 1);
        if (harm >= g.hp && harm > 0) g.love = Math.max(0, g.love - 3);
        g.hp = Math.max(0, g.hp - harm);
        if (harm > 0 && g.hp > 0) wearWorn(g, CONFIG.wears.struck);
        g.mood = Math.max(g.mood || 0, 0.85);
      } else incomingBlow(g, l, 0, events);
    }
  }
}

export function strikeLord(g, l, weapon, ranged) {
  const wasHelpless = helpless(g, l);
  l.met = true;
  provoke(l);
  if (!weapon?.element || (weapon.wear ?? 0) >= 3 || weapon.condition === 'broken') {
    coatLord(g, l, weapon);
    weaponFails(g, l);
    return;
  }
  // An elemental weapon's physical blow alone counts. The elemental rider never hits a lord.
  const color = weapon.color;
  const multiplier = color === l.bane ? 2 : color === l.color || color === l.kin ? 0.5 : 1;
  if (!ranged && !wasHelpless && !chance(g.lordRng, 0.8)) {
    playerBlow(g, l, 0);
    return;
  }
  const physical = Math.max(1, Math.round(weapon.damage * (CONFIG.wears.damage[weapon.wear ?? 0] ?? 1)));
  const damage = Math.max(
    1,
    Math.floor(outgoingDamage(g, physical + Number(l.markedUntil > g.turn)) * multiplier),
  );
  coatLord(g, l, weapon);
  l.hp = Math.max(0, l.hp - damage);
  if (chance(g.lordRng, 0.2)) weapon.wear = Math.min(3, (weapon.wear || 0) + 1);
  if (l.hp > 0) {
    playerBlow(g, l, damage);
    if (l.depth >= 11 && !l.called) {
      l.called = true;
      for (const other of g.lords) {
        if (
          other === l ||
          !living(other) ||
          other.depth < 11 ||
          other.bane === l.color ||
          l.bane === other.color
        )
          continue;
        provoke(other);
        teleport(g, other, l.depth, g.dungeon.levels[l.depth].rooms[l.room]);
      }
    }
    return;
  }
  l.state = 'dead';
  if (g.effects?.swallowed?.lord === l.id) {
    delete g.effects.swallowed;
    g.belly = 0;
  }
  l.known = true;
  l.hostile = false;
  l.jump = null;
  g.crowns[l.slot] = true;
  receiveLove(g, 12 + l.taken);
  g.mood = Math.max(g.mood || 0, 0.85);
  g.logLine(l.name + ' dies', 'good');
  g.logLine('a crown fills the ' + ['first', 'second', 'third'][l.slot] + ' slot of the great door', 'good');
  if (g.crowns.every(Boolean)) g.logLine('the great door opens');
  affect(g, 'triumphant', 250);
  g.dungeon.levels[l.depth].rooms[l.room].features.push({
    kind: 'lordRemains',
    name: l.name,
    icon: 'lord:' + l.id,
    x: l.x,
    y: l.y,
    color: 'white',
    dead: true,
    items: deathGoods(l),
  });
  for (const other of g.lords) {
    if (!living(other)) continue;
    other.regard += 10;
    if (l.kin === other.color) provoke(other);
  }
  updateHealth(g, g.dungeon.levels[l.homeDepth]);
}

function coatLord(g, l, weapon) {
  const coat = weapon?.coat;
  if (!coat?.uses) return;
  doseAnimal(l, coat);
  receiveLordDose(g, l, coat);
  if (--coat.uses === 0) delete weapon.coat;
}

function deathGoods(l) {
  if (l.id === 7)
    return [newItem('cold lantern', { kind: 'light', size: 'medium', fuel: 1200, radius: 3, lit: true })];
  if (l.id === 11)
    return [
      ...l.goods.splice(0),
      ...(l.bought ?? []).splice(0),
      newItem('marrow', {
        kind: 'food',
        size: 'small',
        meals: 3,
        age: 0,
        keeps: 150,
        color: 'flesh',
        weight: 1,
      }),
    ];
  if (l.id === 9)
    return Array.from({ length: 8 }, () =>
      newItem('fruit', {
        kind: 'food',
        size: 'small',
        meals: 1,
        age: 0,
        keeps: 250,
        color: 'deep green',
        weight: 1,
      }),
    );
  return [];
}

// A worn pack exposes its children in the live inventory. Taking it off folds
// them back into the object, so selling an unworn pack transfers the whole lot.
function contentsOfSale(it) {
  const names = [];
  for (const { item } of it.contents ?? []) names.push(itemName(item), ...contentsOfSale(item));
  if (it.specimen) names.push(itemName(it.specimen));
  if (it.stone) names.push(itemName(it.stone));
  for (const dose of it.doses ?? []) names.push(dose.color + ' ' + (it.gas ? 'gas' : 'essence'));
  if (it.water) names.push(it.foul ? 'foul water' : 'water');
  return names;
}

function canOffer(it) {
  return it.slot !== 'worn' && it.name !== 'golden key' && !contentsOfSale(it).includes('golden key');
}

function sale(g, lord, item, withContents = false) {
  const name = itemName(item);
  const loaded = contentsOfSale(item).length > 0;
  const valuable = item.element || ['large', 'extra large'].includes(carrySize(g, item));
  const price = item.wear >= 3 ? 1 : valuable ? 3 : 2;
  return {
    label: loaded && !withContents
      ? 'offer ' + name + ' with contents'
      : 'sell ' + name + (loaded ? ' with contents' : '') + ' · ' + price + ' love',
    place: TEXT.menu.at[item.slot] ?? (item.slot === 'strap' ? 'on a strap' : ''),
    run: () => {
      if (!g.items.includes(item) || !canOffer(item) || status(g, 'repressed')) return 0;
      if (loaded && !withContents) return { page: { id: 'guideTrade', lord, item } };
      const received = receiveLove(g, price);
      if (!received) return 0;
      removeItem(g, item);
      (lord.bought ??= []).push(item);
      g.logLine('you sell the ' + name);
      g.logLine('love +' + received, 'good');
      return 1;
    },
  };
}

const saleConsequence = {
  strength: 'your blows will be weaker',
  speed: 'your steps will be slower. blows will find you more often',
  perception: 'you will have to come closer to read a creature',
  will: 'harmful effects will take hold more often',
};

function statTradePage(g, lord, stat) {
  if (!stat) return {
    title: 'sell a point',
    lines: ['the guide offers 8 love for a point of yourself, for good'],
    options: bodyStats.map((name) => ({
      label: name,
      run: () => ({ page: { id: 'guideTrade', lord, stats: true, stat: name } }),
    })),
  };
  if (!bodyStats.includes(stat) || baseStat(g, stat) <= 1)
    return { title: stat, lines: ['the guide will not take your last point'], options: [] };
  return {
    title: stat,
    lines: ['one point of ' + stat + ' is lost for good', saleConsequence[stat]],
    options: [{
      label: 'sell one point of ' + stat + ' · 8 love',
      run: () => {
        const before = baseStat(g, stat);
        if (before <= 1 || !receiveLove(g, 8)) return 0;
        g[stat] = before - 1;
        g.logLine(stat + ' −1, for good', 'bad');
        g.logLine('love +8', 'good');
        return 1;
      },
    }],
  };
}

export function guideTradePage(g, { lord, item, stats, stat }) {
  const title = stats ? 'sell a point' : item ? itemName(item) : 'sell a thing';
  if (!living(lord) || lord.inTransit || lord.hostile || !sameRoom(g, lord) || !touches(lord, g))
    return { title, lines: [], options: [] };
  if (status(g, 'repressed')) return { title, lines: ['repressed · you cannot receive love'], options: [] };
  if (stats) return statTradePage(g, lord, stat);
  if (item) {
    const contents = contentsOfSale(item);
    return {
      title,
      lines: ['the contents go with it', ...contents],
      options: g.items.includes(item) && canOffer(item) ? [sale(g, lord, item, true)] : [],
    };
  }
  return { title, lines: [], options: g.items.filter(canOffer).map(it => sale(g, lord, it)) };
}

export function lordActions(g, l) {
  if (l.state === 'dead' || l.inTransit) return [];
  const actions = [];
  if (l.id === 7 && !(l.heldUntil > g.turn) && !wetFootprint(g.dungeon.levels[l.depth].rooms[l.room], l)) {
    const vessel = g.items.find((i) => i.kind === 'vessel' && i.doses?.length && !i.gas);
    if (vessel)
      actions.push({
        label: 'douse the lantern',
        run: () => {
          if (!vessel.doses.length) return 0;
          const dose = vessel.doses.pop();
          douseLantern(g, l);
          doseAnimal(l, dose);
          receiveLordDose(g, l, dose);
          return 1;
        },
      });
  }
  const crossing = g.dungeon.levels[l.depth].rooms[l.room];
  if (
    l.id === 11 &&
    !helpless(g, l) &&
    (crossing.kind === 'crossing' || crossing.features.some((f) => f.to))
  ) {
    const trap = g.items.find((i) => i.name === 'jaw trap');
    if (trap)
      actions.push({
        label: 'set jaw trap',
        run: () => {
          removeItem(g, trap);
          holdLord(g, l, 'bound', 15);
          return 2;
        },
      });
  }
  if (l.hostile || (g.residue?.[2] || 0) >= 16) return actions;
  if (l.state === 'asleep') {
    actions.push({
      label: 'wake',
      run: () => {
        l.state = 'awake';
        l.met = true;
        g.mood = Math.max(g.mood || 0, 0.7);
        return 1;
      },
    });
    return actions;
  }
  function offer(key, label, price, answer, once = true, keepPage = false) {
    if (!l.asked[key] && g.love >= price)
      actions.push({
        label,
        ...(l.id === 11 && !label.includes(' · ') && { place: price + ' love' }),
        keepPage,
        run: () => {
          if (l.asked[key] || g.love < price || answer() === false) return 0;
          if (once) l.asked[key] = true;
          l.met = true;
          pull(g, l, price);
          return 1;
        },
      });
  }
  function sell(name, price, patch = {}) {
    offer(name, 'take ' + name + ' · ' + price + ' love', price, () => {
      if (!takeItem(g, newItem(name, patch))) {
        g.logLine('hands full');
        return false;
      }
    });
  }
  function answer(key, label, price, lines) {
    offer(
      key,
      label,
      price,
      () => {
        l.known = true;
        l.answer = typeof lines === 'function' ? lines() : lines;
        g.logLine(l.answer[0]);
      },
      true,
      true,
    );
  }
  answer('want', 'ask what it wants', 1, [lordWants[l.id]]);
  answer('stock', 'ask what it has', 1, () => {
    if (l.id === 11) return l.goods.length ? l.goods.map((it) => it.name) : ['its pack is empty'];
    if (l.id === 7) return ['a cold flame', 'a map of this level'];
    return ['fruit', 'a branch', 'a ladder of living wood', 'sap for a wound'];
  });
  offer('name', 'ask its name', 1, () => {
    l.known = true;
    l.answer = [l.name];
    g.logLine(l.name);
  });
  for (const other of g.lords) {
    if (other === l || l.kin === other.color || !living(other)) continue;
    offer(
      'secret' + other.id,
      'ask about ' + (other.known ? other.name : other.seenAs),
      l.id === 11 ? 4 : l.bane === other.color ? 1 : 2,
      () => {
        other.known = true;
        l.known = true;
        l.answer = [other.name + ', ' + other.weakness + ', ' + other.bane];
        g.logLine(l.answer[0]);
      },
    );
  }
  if (l.id === 11) {
    for (const item of l.goods) {
      const price = guidePrices[item.name];
      offer(item.name, 'take ' + item.name + ' · ' + price + ' love', price, () => {
        if (!takeItem(g, item)) {
          g.logLine('hands full');
          return false;
        }
        l.goods.splice(l.goods.indexOf(item), 1);
      });
    }
    offer('lords', 'ask who rules here · 2 love', 2, () => {
      for (const other of g.lords) other.known = true;
      l.answer = g.lords.map((other) => other.name);
      g.logLine(l.answer.join(', '));
    });
    for (const other of g.lords.filter((other) => other !== l && living(other))) {
      answer(
        'sleep' + other.id,
        'ask how ' + (other.known ? other.name : other.seenAs) + ' sleeps · 2 love',
        2,
        [sleepClue[other.id]],
      );
    }
    const held = g.items.find((item) => item.slot === 'hand');
    const repressed = status(g, 'repressed');
    if (!repressed && held && canOffer(held)) actions.push(sale(g, l, held));
    if (g.items.some(it => (repressed || it !== held) && canOffer(it)))
      actions.push({ label: 'sell a thing', run: () => ({ page: { id: 'guideTrade', lord: l } }) });
    actions.push({ label: 'sell a point', run: () => ({ page: { id: 'guideTrade', lord: l, stats: true } }) });
    const identify = g.items.find((it) => it.slot === 'hand' && it.element && !it.knownPower);
    if (identify)
      offer(
        'read ' + identify.name,
        'ask about ' + identify.name + ' · 2 love',
        2,
        () => {
          identify.knownPower = true;
          l.known = true;
          l.answer = [identify.name + ' · ' + identify.element];
          g.logLine(l.answer[0]);
        },
        true,
        true,
      );
    const ways = g.dungeon.levels[g.depth];
    if (Object.values(ways.rooms).some((r) => r.features.some((f) => f.to?.depth > g.depth)))
      offer('ways' + g.depth, 'ask the ways down · 1 love', 1, () => {
        const cells = Object.values(ways.rooms).filter((r) => r.features.some((f) => f.to?.depth > g.depth));
        l.answer = cells.map(roomAddress);
        g.logLine(l.answer.join(', '));
      });
    offer(
      'touch',
      'accept its touch · 3 love',
      3,
      () => {
        const face = status(g, 'unnoticed') ? 'poisoned' : 'unnoticed';
        affect(g, face, 100);
        g.logLine(face, face === 'unnoticed' ? 'good' : 'bad');
      },
      false,
    );
  }
  if (l.id === 7) {
    sell('cold flame', 3, { kind: 'light', size: 'small', fuel: 500, lit: true, radius: 3 });
    const key = 'map' + g.depth;
    answer(key, 'ask for a map · 4 love', 4, () => {
      const floor = g.dungeon.levels[g.depth];
      const known = Object.values(floor.rooms).map(roomAddress);
      (g.lordMaps ??= {})[g.depth] = known;
      return known;
    });
    if (g.lordMaps?.[g.depth] && g.page?.id === 'entity')
      actions.push({
        label: 'read the map',
        keepPage: true,
        run: () => {
          l.answer = [...g.lordMaps[g.depth]];
          return 0;
        },
      });
  }
  if (l.id === 9) {
    if (l.fruitReady <= g.turn && g.belly < 2 && g.love >= 2)
      actions.push({
        label: 'eat its fruit',
        run: () => {
          l.fruitReady = g.turn + 50;
          g.belly = Math.min(2, g.belly + 1);
          loadResidue(g, 'deep green', 5);
          l.passUntil = g.turn + 200;
          (l.fruitDues ??= []).push(g.turn + 50, g.turn + 100);
          l.fruitDues.sort((a, b) => a - b);
          const face = status(g, 'fed') ? 'swallowed' : 'fed';
          affect(g, face, face === 'fed' ? 200 : 100);
          if (face === 'swallowed') g.effects.swallowed.lord = l.id;
          g.logLine(face, face === 'fed' ? 'good' : 'bad');
          l.met = true;
          return 1;
        },
      });
    sell('staff', 3);
    sell('wooden ladder', 6);
    if (g.bleeding)
      offer('sap', 'take sap', 2, () => {
        g.bleeding = 0;
      });
  }
  if (g.love && l.fill)
    actions.push({
      label: 'give love',
      run: () => {
        pull(g, l, 1);
        return 1;
      },
    });
  return actions;
}

export function treeAtPassage(g, dir) {
  if (g.depth !== 12 || g.room !== 8 || dir !== 'w') return null;
  const tree = g.lords.find((lord) => lord.id === 9 && living(lord) && !lord.inTransit && sameRoom(g, lord));
  if (!tree || helpless(g, tree)) return null;
  const passUntil = tree.passUntil ?? (tree.fruitReady > 0 ? tree.fruitReady + 150 : 0);
  return passUntil > g.turn ? null : tree;
}

export function rootTollPage(g, tree) {
  const lines = ['roots stretch across the passage'];
  const fruit = lordActions(g, tree).find((a) => a.label === 'eat its fruit');
  if (fruit) lines.push('a branch holds out its fruit');
  else if (tree.hostile) lines.push('the roots hold fast');
  else if (tree.fruitReady > g.turn) lines.push('the branch is bare');
  else if (g.belly >= 2) lines.push('you are too full to eat');
  else if (g.love < 2) lines.push('the fruit needs 2 love');
  else lines.push('the branch stays out of reach');
  return { title: 'roots', lines, options: fruit ? [fruit] : [] };
}
