import { TEXT } from '../src/text.js';
import { CONFIG } from '../src/config.js';
import { statusLines } from '../src/game.js';
import { chance, deriveSeed, makeRng, pick } from '../src/rng.js';
import { NEIGHBOURS } from '../src/path.js';
import { fixtureBlocks } from './map.js';
import { goods, wasPocketSupply } from './resources-catalog.js';
import { afloatItem, gearUnderWater, setGearImmersion, waterPosition } from './resources-water.js';
import {
  usesPreFormat9Rules, usesPreFormat10Rules, usesPreFormat12Rules, usesPreFormat13Rules, usesPreFormat14Rules,
  usesPreFormat15Rules, usesPreFormat19Rules,
} from './save-legacy.js';

export const here = (g) => g.dungeon.levels[g.depth].rooms[g.room];
// Most gear already has a pickup-log key. Finds on the floor and older carried
// objects can be chosen before they have one. Keep their identity across moves
// without advancing the event log or depending on other rooms being visited.
export function actionItemKey(g, it) {
  const key = it.actionKey ?? it.gainKey;
  if (key) return key;
  const room = here(g);
  room.nextActionItemKey = (room.nextActionItemKey ?? 0) + 1;
  it.actionKey = 'object-' + g.depth + '-' + g.room + '-' + room.nextActionItemKey;
  return it.actionKey;
}

export const hand = (g) => g.items.find((it) => it.slot === 'hand');
export const weaponInHand = (g) => {
  const held = hand(g);
  return held?.damage && !(held.wear >= 3) ? held : null;
};
export const itemName = (it) => (it.name === 'stained shirt' ? TEXT.thing.stainedShirt : it.name);
export const itemLocation = (it) => TEXT.menu.at[it.slot] ?? (it.slot === 'strap' ? 'on a strap' : '');
export const vesselLocation = (it) =>
  [itemLocation(it), it.doses?.map((d) => d.color).join(' + ')].filter(Boolean).join(', ');
const bulk = (g, it) => (carrySize(g, it) === 'tiny' ? 1 : CONFIG.carry.tinyPerPocket);
const handBag = (items) => items.find((i) => i.slot === 'hand' && i.bag);
export const isHolder = (it) => it?.kind === 'pack' || !!it?.holds;

export function carrySize(g, it) {
  if (usesPreFormat9Rules(g)) {
    if (it.name === 'plastic bag') return 'large';
    if (wasPocketSupply(it)) return 'small';
  }
  return it.size;
}

export const isFoldedBag = (g, it) => it.name === 'plastic bag' && carrySize(g, it) === 'tiny';

function roomIn(g, holder, it) {
  if (
    !isHolder(holder) ||
    holder.wear >= 3 ||
    holder.specimen ||
    holder.doses?.length ||
    holder === it ||
    it.name === holder.name ||
    it.kind === 'pack' ||
    (it.bag && !isFoldedBag(g, it))
  )
    return false;
  const h = holder.holds ?? { count: holder.capacity, upTo: 'medium' };
  const rank = ['tiny', 'small', 'medium', 'large', 'extra large'];
  const size = (t) => (foldable(t) ? 'medium' : carrySize(g, t));
  if (rank.indexOf(size(it)) > rank.indexOf(h.upTo)) return false;
  const cost = (t) =>
    size(t) === 'tiny' ? (h.upTo === 'tiny' ? 6 : 1) : size(t) === 'medium' ? 6 * (h.mediumCost ?? 1) : 6;
  return (holder.contents ?? []).reduce((sum, entry) => sum + cost(entry.item), 0) + cost(it) <= 6 * h.count;
}
const foldable = (it) => it.kind === 'clothing' || (it.place && !it.cover && it.kind !== 'pack');
const canHolster = (it, size) =>
  size === 'medium' &&
  (it.kind === 'weapon' ||
    it.name === 'torch' ||
    it.name === 'wine bottle' ||
    ['sickle', 'crowbar', 'hand net'].includes(it.name));
function canFit(g, others, it, slot, keepPocket = false) {
  const worn = others.filter((i) => i.slot === 'worn' && !(i.wear >= 3));
  const used = others.filter((i) => i.slot === slot);
  const pack = worn.find((i) => i.kind === 'pack');
  const size = carrySize(g, it);
  switch (slot) {
    case 'worn':
      return it.place && !others.some((i) => i.slot === 'worn' && i.place === it.place);
    case 'hand':
      return size !== 'extra large' && used.length === 0;
    case 'holster':
      return (
        canHolster(it, size) &&
        used.length <
          worn.reduce(
            (n, i) => n + (i.holsters ?? Number(i.name === 'belt + holster' || i.name === 'tool belt')),
            0,
          )
      );
    case 'pocket': {
      // An old item already pocketed can stay while its pocket still exists.
      const pocketSize = keepPocket && wasPocketSupply(it) ? 'small' : size;
      if (!['tiny', 'small'].includes(pocketSize) || it.name === 'broken bottle') return false;
      const capacity = worn.reduce(
        (c, i) => {
          const n = Number(i.pockets) || 0;
          if (i.pocketSize === 'small' || i.name === 'vest') c.tiny += n * 3;
          else c.small += n * (i.pocketSize === 'large' || i.name === 'coat' ? 2 : 1);
          return c;
        },
        { small: 0, tiny: 0 },
      );
      const small = [...used, it].filter((i) => carrySize(g, i) !== 'tiny').length;
      const tiny = used.length + 1 - small;
      return small <= capacity.small && tiny <= capacity.tiny + (capacity.small - small) * 6;
    }
    case 'pack':
      return (
        pack &&
        it.kind !== 'pack' &&
        (!it.bag || isFoldedBag(g, it)) &&
        size !== 'extra large' &&
        (size !== 'large' || foldable(it)) &&
        used.reduce((n, i) => n + bulk(g, i), 0) + bulk(g, it) <= pack.capacity * 6
      );
    case 'strap':
      return (
        pack &&
        it.kind !== 'pack' &&
        !it.bag &&
        size === 'large' &&
        !foldable(it) &&
        !(it.kind === 'ladder' && it.material !== 'rope') &&
        used.length < pack.straps
      );
    case 'bag':
      return roomIn(g, handBag(others), it);
    case 'kept':
      return true;
    default:
      return false;
  }
}
function destinations(g, it) {
  const size = carrySize(g, it);
  if (size === 'extra large') return [];
  const slots = [];
  if (it.place && it.kind !== 'armour') slots.push('worn');
  if (['tiny', 'small'].includes(size)) slots.push('pocket');
  slots.push('hand');
  if (size === 'medium') slots.push('holster');
  if (it.kind !== 'pack' && (!it.bag || isFoldedBag(g, it))) slots.push('pack', 'strap', 'bag');
  return slots;
}
function firstFit(g, it, slots, free = null) {
  const others = g.items.filter((i) => i !== it && i !== free);
  return slots.find((slot) => canFit(g, others, it, slot));
}
function setSlot(it, slot) {
  if (it.lit && slot !== 'hand') it.lit = false;
  it.slot = slot;
}
function enclose(holder, entry) {
  (holder.contents ??= []).push(entry);
  if (holder.name === 'plastic bag') holder.size = 'large';
}
function openPack(g, it) {
  if (it.kind !== 'pack' || !it.contents) return;
  for (const entry of it.contents) {
    setSlot(entry.item, entry.slot);
    g.items.push(entry.item);
  }
  delete it.contents;
}
function closePack(g, it) {
  if (it.kind !== 'pack' || it.slot !== 'worn') return;
  it.contents = [];
  for (const child of g.items.filter((i) => i.slot === 'pack' || i.slot === 'strap')) {
    it.contents.push({ item: child, slot: child.slot });
    removeItem(g, child);
  }
}
function gained(g, it, wording) {
  const name = itemName(it);
  const line = g.logLine?.(wording(name));
  if (line && typeof line === 'object') {
    it.gainKey ??= 'item-' + line.id;
    line.item = it.gainKey;
    line.itemKind = it.name;
    line.itemName = name;
  }
}
export function pickupSlot(g, it) {
  return it && !g.items.includes(it) ? firstFit(g, it, destinations(g, it)) : undefined;
}
export function takeItem(g, it, wording = TEXT.log.take) {
  const slot = pickupSlot(g, it);
  if (!slot) return false;
  delete it.laidByPlayer;
  if (slot === 'bag') {
    const holder = handBag(g.items);
    enclose(holder, { item: it });
    delete it.slot;
    if (it.lit) it.lit = false;
  } else {
    setSlot(it, slot);
    g.items.push(it);
    if (slot === 'worn') openPack(g, it);
  }
  gained(g, it, wording);
  return true;
}
// Only a real stroke opens the hand. Recovering a thing, waiting, and loading
// a save while in the water leave it alone until the next stroke.
export function releaseOnStroke(g, room, passage) {
  if (usesPreFormat12Rules(g) || (!passage && !gearUnderWater(g, room))) return;
  const it = hand(g);
  if (!it || !['large', 'extra large'].includes(carrySize(g, it))) return;
  setGearImmersion(g, true, [it], g.turn + 1);
  removeItem(g, it);
  // A crossing's far mouth can have a dry landing tile. Remember the flooded
  // passage there so the player can reach their gear at that mouth as well.
  const f = { kind: 'item', item: it, name: it.name, x: g.x, y: g.y, releasedInWater: true };
  if (passage) f.passage = passage;
  room.features.push(f);
  g.logLine('you let go of the ' + it.name + (afloatItem(it) ? ' · it floats' : ' · it sinks'), 'bad');
}

export function collectGround(g, at = g) {
  const room = here(g);
  const pile = room.features.filter((f) => f.kind === 'item' && f.x === at.x && f.y === at.y);
  let refused = false;
  for (const feature of pile) {
    if (waterPosition(g, room, feature)) continue;
    if (takeItem(g, feature.item, TEXT.log.pickUp)) room.features.splice(room.features.indexOf(feature), 1);
    else refused = true;
  }
  if (refused) g.logLine?.(TEXT.log.handsFull);
}
export function removeItem(g, it) {
  const index = g.items.indexOf(it);
  if (index < 0) return false;
  g.items.splice(index, 1);
  delete it.slot;
  if (it.name === 'torch') it.lit = false;
  return true;
}
function stowItem(g, it) {
  removeItem(g, it);
  if (it.lit) it.lit = false;
}
function clothes(it) {
  return it.kind === 'clothing';
}
export function layDown(room, it, x, y) {
  const available = (p, q) => {
    const there = room.features.filter((f) => f.kind === 'item' && f.x === p && f.y === q);
    return !there.length || (clothes(it) && there.every((f) => clothes(f.item)));
  };
  const queue = [{ x, y }],
    visited = new Set([y * 7 + x]);
  let landing = queue[0];
  for (const p of queue) {
    if (available(p.x, p.y)) {
      landing = p;
      break;
    }
    for (const [dx, dy] of NEIGHBOURS) {
      const xx = p.x + dx,
        yy = p.y + dy,
        index = yy * 7 + xx;
      if (xx < 1 || xx > 5 || yy < 1 || yy > 5 || visited.has(index) || room.tiles[index] === 'wall')
        continue;
      visited.add(index);
      if (
        room.features.some(
          (f) =>
            f.x === xx &&
            f.y === yy &&
            (fixtureBlocks(f) || ['hole', 'stairsUp', 'stairsDown', 'goldenDoor'].includes(f.kind)),
        )
      )
        continue;
      queue.push({ x: xx, y: yy });
    }
  }
  room.features.push({ kind: 'item', name: it.name, item: it, ...landing });
  return landing;
}
export function loose(g, it, x = g.x, y = g.y) {
  return layDown(here(g), it, x, y);
}

export function resettle(g) {
  const fixed = g.items.filter((it) => it.slot === 'worn' || it.slot === 'hand');
  const displaced = [];
  for (const it of g.items.filter((i) => i.slot !== 'worn' && i.slot !== 'hand')) {
    if (canFit(g, fixed, it, it.slot, true)) fixed.push(it);
    else {
      delete it.slot;
      displaced.push(it);
    }
  }
  for (const it of displaced) {
    const to = firstFit(
      g,
      it,
      destinations(g, it).filter((s) => s !== 'worn'),
    );
    if (to === 'bag') {
      stowItem(g, it);
      enclose(handBag(g.items), { item: it });
    } else if (to) setSlot(it, to);
    else if (removeItem(g, it)) {
      loose(g, it);
      g.logLine?.(TEXT.log.drops(itemName(it)));
    }
  }
}

export function brokenWord(it) {
  if (!(it.wear >= 3)) return '';
  const ruined = ['pack', 'clothing', 'bag', 'book'].includes(it.kind) || it.name === 'matches';
  return ruined ? TEXT.condition.ruined : TEXT.condition.broken;
}

export function wearingProtection(g, matches) {
  return g.items.some(it => it.slot === 'worn' && matches(it) &&
    (usesPreFormat19Rules(g) || !(it.wear >= 3)));
}

// A landing or a blow can wear one of the things actually worn. Use the same
// independent stream as the original so a change of clothes never alters an injury roll.
export function wearWorn(g, probability, places = null) {
  if (usesPreFormat19Rules(g)) return;
  const worn = g.items.filter(it =>
    it.slot === 'worn' &&
    (it.wear ?? it.ruin ?? 0) < 3 &&
    (!places || places.includes(it.place)),
  );
  if (!worn.length) return;
  g.wearRng ??= makeRng((g.seed ^ 0xc107) >>> 0);
  if (!chance(g.wearRng, probability)) return;
  const item = pick(g.wearRng, worn);
  wearGarment(g, item);
}

function wearGarment(g, item) {
  item.wear = (item.wear ?? item.ruin ?? 0) + 1;
  if (item.wear < 3) return;

  const line = TEXT.log.breaks(itemName(item), brokenWord(item));
  let lines = statusLines(line);
  for (let i = (g.log?.length ?? 0) - 1; i >= 0 && g.log[i].actionId === g.actionStart; i--) {
    lines += statusLines(g.log[i].text);
  }
  if (lines <= CONFIG.saysAtMost) g.logLine?.(line);
  resettle(g);
}

// In a thicket the leg brushes the thorns. Beside one, a bare arm or leg
// can catch. Choose only among garments actually shielding the exposed places.
export function thornExposure(g, inside) {
  const covers = g.items.filter(it => it.slot === 'worn' && (it.wear ?? it.ruin ?? 0) < 3);
  const legs = covers.filter(it => it.place === 'legs' || it.name === 'boots' || it.name === 'rubber boots');
  const arms = inside ? [] : covers.filter(it => it.place === 'arm' || it.place === 'body' ||
    ['jacket', 'coat', 'raincoat', 'leather armour', 'mail shirt'].includes(it.name));
  if (!inside && !arms.length) return 'arm';
  if (!legs.length) return 'leg';

  g.thornWearRng ??= makeRng((g.seed ^ 0x7a09) >>> 0);
  if (chance(g.thornWearRng, inside ? 0.2 : 0.1)) {
    const item = pick(g.thornWearRng, legs.concat(arms));
    if (!item.thick || chance(g.thornWearRng, 0.5)) wearGarment(g, item);
  }
  return null;
}

const holderConditions = [TEXT.condition.good, TEXT.condition.fair, TEXT.condition.poor];
export const isSoftHolder = it => it.kind === 'pack' || ['sack', 'plastic bag', 'pouch'].includes(it.name);

export function reportHolderCondition(g, it) {
  g.logLine?.(it.wear >= 3 ? TEXT.log.breaks(itemName(it), TEXT.condition.ruined)
    : TEXT.log.wears(itemName(it), holderConditions[it.wear]));
}

function wearLoadedHolder(g, holder, landing) {
  holder.wear = (holder.wear ?? 0) + 1;
  reportHolderCondition(g, holder);
  if (holder.wear < 3) return;
  for (const entry of holder.contents.splice(0)) {
    loose(g, entry.item, landing.x, landing.y);
  }
  if (holder.name === 'plastic bag') holder.size = 'tiny';
  g.logLine?.('its contents fall out');
}

// Paused on the ground or when folded. The count belongs to the particular bag,
// so storing it or changing floors cannot restore the material.
export function ageCarriedBags(g) {
  if (usesPreFormat10Rules(g)) return;
  for (const bag of g.items) {
    if (bag.name !== 'plastic bag' || bag.wear >= 3 || !bag.contents?.length) continue;
    bag.loadedTurns = (bag.loadedTurns ?? 0) + 1;
    if (bag.loadedTurns >= 100) {
      bag.loadedTurns = 0;
      wearLoadedHolder(g, bag, g);
    }
  }
}

function drop(g, it) {
  if (!g.items.includes(it)) return 0;
  const worn = it.slot === 'worn';
  closePack(g, it);
  removeItem(g, it);
  if (it.meals > 0) it.laidByPlayer = true;
  const landing = loose(g, it);
  g.logLine?.(TEXT.log.drops(itemName(it)));
  if (!usesPreFormat10Rules(g) && it.name === 'sack' && it.contents?.length && !(it.wear >= 3)) {
    g.bagWearRng ??= makeRng(deriveSeed(g.seed));
    if (chance(g.bagWearRng, 0.05)) wearLoadedHolder(g, it, landing);
  }
  if (worn) resettle(g);
  return 1;
}
export function canWear(g, it) {
  return !!it.place && !!firstFit(g, it, ['worn']);
}
export function wornOrTake(g, it, worn) {
  if (!worn) return takeItem(g, it);
  if (!canWear(g, it) || g.items.includes(it)) return false;
  setSlot(it, 'worn');
  g.items.push(it);
  openPack(g, it);
  gained(g, it, TEXT.log.take);
  return true;
}
// Free at-hand transfers keep the original inventory's timing. Fastening a
// strap or putting something inside a pack or hand bag costs one turn.
function storageTurns(g, slot) {
  return Number(!usesPreFormat14Rules(g) && ['pack', 'strap', 'bag'].includes(slot));
}
function changeDress(g, it) {
  if (!g.items.includes(it)) return 0;
  let turns = it.dressTurns ?? 0;
  let replaced;
  if (it.slot === 'worn') {
    const to = takeOffTo(g, it);
    if (!to) {
      g.logLine?.(TEXT.log.handsFull);
      return 0;
    }
    closePack(g, it);
    if (to === 'bag') {
      const bag = handBag(g.items);
      stowItem(g, it);
      enclose(bag, { item: it });
    } else setSlot(it, to);
    turns += storageTurns(g, to);
    g.logLine?.(TEXT.log.takeOff(itemName(it)));
  } else {
    if (it.slot === 'pack') turns += storageTurns(g, 'pack');
    replaced = g.items.find((i) => i !== it && i.slot === 'worn' && i.place === it.place);
    if (replaced) {
      closePack(g, replaced);
      setSlot(replaced, it.slot);
    }
    setSlot(it, 'worn');
    openPack(g, it);
    g.logLine?.(TEXT.log.putOn(itemName(it)));
  }
  resettle(g);
  if (replaced) {
    // A rigid piece may not fit where the folded one came from. Count its
    // final place after the pockets and any displaced gear have settled.
    const inBag = !replaced.slot && hand(g)?.contents?.some(e => e.item === replaced);
    turns += storageTurns(g, inBag ? 'bag' : replaced.slot);
  }
  return { turns, effort: 'work' };
}
function takeOffTo(g, it) {
  return firstFit(
    g,
    it,
    destinations(g, it).filter((slot) => slot !== 'worn'),
  );
}
function stow(g, it, free) {
  return firstFit(
    g,
    it,
    destinations(g, it).filter((s) => s !== 'hand' && s !== 'worn'),
    free,
  );
}
function equip(g, it) {
  if (!g.items.includes(it)) return 0;
  const from = it.slot;
  let stowed;
  if (it.slot === 'hand') {
    const to = stow(g, it);
    if (!to) return 0;
    if (to === 'bag') {
      const holder = handBag(g.items);
      stowItem(g, it);
      enclose(holder, { item: it });
    } else setSlot(it, to);
    stowed = to;
    g.logLine?.(TEXT.log.putAway(itemName(it)));
  } else {
    const held = hand(g);
    if (held) {
      const to = from === 'kept' ? 'kept' : stow(g, held, it);
      if (!to || to === 'bag') {
        g.logLine?.(TEXT.log.handsFull);
        return 0;
      }
      setSlot(held, to);
      stowed = to;
    }
    setSlot(it, 'hand');
    g.logLine?.(TEXT.log.inHand(itemName(it)));
  }
  const drawTurns = Number(from === 'pack' && it.slot === 'hand');
  return drawTurns + storageTurns(g, stowed);
}
export function readyActions(g, it) {
  const options = [];
  if (it.place) {
    if (it.slot !== 'worn' || takeOffTo(g, it))
      options.push({
        label: it.slot === 'worn' ? TEXT.item.takeOff : TEXT.item.putOn,
        keepPage: true,
        run: () => changeDress(g, it),
      });
  } else if (
    it.damage ||
    it.bag ||
    it.name === 'hand net' ||
    ['light', 'dynamite', 'book', 'ladder'].includes(it.kind)
  ) {
    if (it.slot !== 'hand' || stow(g, it))
      options.push({
        label: it.slot === 'hand' ? TEXT.item.unequip : TEXT.item.equip,
        keepPage: true,
        run: () => equip(g, it),
      });
  }
  // A stack inside the pack may go straight into a pocket. Large gear comes
  // off an outside strap into the hand, without displacing anything held.
  const onStrap = it.slot === 'strap' && !usesPreFormat13Rules(g);
  if (it.slot === 'pack' || onStrap) {
    const slots = onStrap
      ? ['hand']
      : destinations(g, it).filter((s) => ['pocket', 'holster', 'hand'].includes(s));
    const to = firstFit(g, it, slots);
    if (to && (to !== 'hand' || !options.some((o) => o.label === TEXT.item.equip)))
      options.push({
        label: 'take out',
        keepPage: true,
        run: () => {
          setSlot(it, to);
          gained(g, it, TEXT.log.take);
          return 1;
        },
      });
  }
  return options;
}
export const dropAction = (g, it) => ({ label: TEXT.item.drop, run: () => drop(g, it) });
export function carryActions(g, it) {
  return [...readyActions(g, it), dropAction(g, it)];
}
function fitsContainer(g, container, it) {
  if (container.kind !== 'refrigerator' || usesPreFormat15Rules(g)) return true;
  const size = carrySize(g, it) ?? goods[it.name]?.size ?? 'small';
  return ['tiny', 'small', 'medium'].includes(size);
}
function tooLargeForFridge(g, it) {
  g.logLine?.('the ' + itemName(it) + ' is too large for the refrigerator');
  return 0;
}
function storageName(container) {
  return container.kind === 'chest' ? (container.name ?? container.kind) : container.kind;
}

export function fromContainer(g, container, it, wear = false) {
  const index = container.items.indexOf(it);
  if (index < 0) return 0;
  if (wear) {
    if (wornOrTake(g, it, true)) {
      container.items.splice(index, 1);
      return it.dressTurns ?? 0;
    }
    return 0;
  }
  if (firstFit(g, it, destinations(g, it))) {
    container.items.splice(index, 1);
  } else {
    const held = hand(g);
    if (!held || !firstFit(g, it, ['hand'], held)) {
      g.logLine?.(TEXT.log.handsFull);
      return 0;
    }
    if (!fitsContainer(g, container, held)) return tooLargeForFridge(g, held);
    stowItem(g, held);
    container.items.splice(index, 1, held);
    g.logLine?.(TEXT.log.putIn(itemName(held), storageName(container)));
  }
  takeItem(g, it);
  return 0;
}
export function canPutBack(g, container, it) {
  return container.items.length < (container.capacity ?? 8) && (!it || fitsContainer(g, container, it));
}
export function intoContainer(g, container, it) {
  if (!g.items.includes(it) || !canPutBack(g, container)) return 0;
  if (!fitsContainer(g, container, it)) return tooLargeForFridge(g, it);
  const worn = it.slot === 'worn';
  closePack(g, it);
  stowItem(g, it);
  container.items.push(it);
  g.logLine?.(TEXT.log.putIn(itemName(it), storageName(container)));
  if (worn) resettle(g);
  return 0;
}

export function holderContents(g, holder) {
  if (holder.kind === 'pack' && holder.slot === 'worn')
    return g.items.filter((i) => i.slot === 'pack' || i.slot === 'strap');
  return (holder.contents ?? []).map((e) => e.item);
}
export function canStore(g, holder, it) {
  if (!g.items.includes(holder) || !g.items.includes(it) || it === holder || it.slot === 'worn') return false;
  const held = hand(g);
  if (isFoldedBag(g, holder) && held && held !== holder && held !== it) return false;
  if (holder.kind === 'pack' && holder.slot === 'worn')
    return !['pack', 'strap'].includes(it.slot) && !!firstFit(g, it, ['pack', 'strap']);
  return roomIn(g, holder, it);
}
const jarSpecimen = (g, holder, it) => holder.name === 'jar' && it.kind === 'small' && !usesPreFormat14Rules(g);
function transferTurns(g, holder, it) {
  return Number(!!holder.bag || holder.kind === 'pack' || jarSpecimen(g, holder, it));
}
export function storeCarried(g, holder, it) {
  if (!canStore(g, holder, it)) return 0;
  if (holder.kind === 'pack' && holder.slot === 'worn') setSlot(it, firstFit(g, it, ['pack', 'strap']));
  else if (jarSpecimen(g, holder, it) && !holder.contents?.length) {
    removeItem(g, it);
    holder.specimen = it;
    holder.closedTurns = 0;
  } else {
    stowItem(g, it);
    if (isFoldedBag(g, holder)) setSlot(holder, 'hand');
    enclose(holder, { item: it, slot: 'pack' });
  }
  g.logLine?.(TEXT.log.putIn(itemName(it), itemName(holder)));
  return transferTurns(g, holder, it);
}
export function retrieveCarried(g, holder, it) {
  const index = (holder.contents ?? []).findIndex((entry) => entry.item === it);
  if (index < 0 || !g.items.includes(holder)) return 0;
  const place = firstFit(g, it, destinations(g, it));
  if (!place || (place === 'bag' && hand(g) === holder)) {
    // The last thing can trade places with its bag if the empty bag will fit.
    const canFold = holder.name === 'plastic bag' && holder.slot === 'hand' &&
      holder.contents.length === 1 && !usesPreFormat9Rules(g);
    const bagSlot = canFold && firstFit(g, it, ['hand'], holder) &&
      firstFit(g, { ...holder, size: 'tiny', contents: [] }, ['pocket', 'pack'], holder);
    if (!bagSlot) {
      g.logLine?.(TEXT.log.handsFull);
      return 0;
    }
    setSlot(holder, bagSlot);
  }
  holder.contents.splice(index, 1);
  if (holder.name === 'plastic bag' && !holder.contents.length) holder.size = 'tiny';
  takeItem(g, it);
  return transferTurns(g, holder, it);
}
