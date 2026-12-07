import { TEXT } from '../src/text.js';
import { NEIGHBOURS } from '../src/path.js';

export const here = (g) => g.dungeon.levels[g.depth].rooms[g.room];
export const hand = (g) => g.items.find((it) => it.slot === 'hand');
export const weaponInHand = (g) => {
  const held = hand(g);
  return held?.damage && !(held.wear >= 3) ? held : null;
};
export const itemName = (it) => (it.name === 'stained shirt' ? TEXT.thing.stainedShirt : it.name);
const bulk = (it) => (it.size === 'tiny' ? 1 : 6);
const foldable = (it) => it.kind === 'clothing' || (it.place && !it.cover && it.kind !== 'pack');
const canHolster = (it) =>
  it.size === 'medium' &&
  (it.kind === 'weapon' ||
    it.name === 'torch' ||
    it.name === 'wine bottle' ||
    ['sickle', 'crowbar', 'hand net'].includes(it.name));
function canFit(others, it, slot) {
  const worn = others.filter((i) => i.slot === 'worn' && !(i.wear >= 3));
  const used = others.filter((i) => i.slot === slot);
  const pack = worn.find((i) => i.kind === 'pack');
  switch (slot) {
    case 'worn':
      return it.place && !(it.wear >= 3) && !others.some((i) => i.slot === 'worn' && i.place === it.place);
    case 'hand':
      return it.size !== 'extra large' && used.length === 0;
    case 'holster':
      return (
        canHolster(it) &&
        used.length <
          worn.reduce(
            (n, i) => n + (i.holsters ?? Number(i.name === 'belt + holster' || i.name === 'tool belt')),
            0,
          )
      );
    case 'pocket': {
      if (!['tiny', 'small'].includes(it.size) || it.name === 'broken bottle') return false;
      const capacity = worn.reduce(
        (c, i) => {
          const n = Number(i.pockets) || 0;
          if (i.pocketSize === 'small' || i.name === 'vest') c.tiny += n * 3;
          else c.small += n * (i.pocketSize === 'large' || i.name === 'coat' ? 2 : 1);
          return c;
        },
        { small: 0, tiny: 0 },
      );
      const small = [...used, it].filter((i) => i.size !== 'tiny').length;
      const tiny = used.length + 1 - small;
      return small <= capacity.small && tiny <= capacity.tiny + (capacity.small - small) * 6;
    }
    case 'pack':
      return (
        pack &&
        it.kind !== 'pack' &&
        (it.size !== 'large' || foldable(it)) &&
        used.reduce((n, i) => n + bulk(i), 0) + bulk(it) <= pack.capacity * 6
      );
    case 'strap':
      return (
        pack &&
        it.kind !== 'pack' &&
        it.size === 'large' &&
        !(it.kind === 'ladder' && it.material !== 'rope') &&
        used.length < pack.straps
      );
    default:
      return false;
  }
}
function destinations(it) {
  if (it.place) return ['worn', 'hand', 'pack', 'strap'];
  return ['tiny', 'small'].includes(it.size)
    ? ['pocket', 'hand', 'pack']
    : ['hand', 'holster', 'pack', 'strap'];
}
function firstFit(g, it, slots, free = null) {
  const others = g.items.filter((i) => i !== it && i !== free);
  return slots.find((slot) => canFit(others, it, slot));
}
function setSlot(it, slot) {
  if (it.name === 'torch' && slot !== 'hand') it.lit = false;
  it.slot = slot;
}
function openPack(g, it) {
  if (!it.contents) return;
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
  if (line) {
    it.gainKey ??= 'item-' + line.id;
    line.item = it.gainKey;
    line.itemName = name;
  }
}
export function takeItem(g, it, wording = TEXT.log.take) {
  if (!it || g.items.includes(it)) return false;
  const slot = firstFit(g, it, destinations(it));
  if (!slot) return false;
  setSlot(it, slot);
  g.items.push(it);
  if (slot === 'worn') openPack(g, it);
  gained(g, it, wording);
  return true;
}
export function collectGround(g) {
  const room = here(g);
  const pile = room.features.filter((f) => f.kind === 'item' && f.x === g.x && f.y === g.y);
  let refused = false;
  for (const feature of pile) {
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
            [
              'bed',
              'chest',
              'closet',
              'hole',
              'computer',
              'squeezer',
              'refrigerator',
              'healingMachine',
            ].includes(f.kind),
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

function resettle(g) {
  const fixed = g.items.filter((it) => it.slot === 'worn' || it.slot === 'hand');
  const displaced = [];
  for (const it of g.items.filter((i) => i.slot !== 'worn' && i.slot !== 'hand')) {
    if (canFit(fixed, it, it.slot)) fixed.push(it);
    else {
      delete it.slot;
      displaced.push(it);
    }
  }
  for (const it of displaced) {
    const to = firstFit(
      g,
      it,
      destinations(it).filter((s) => s !== 'worn'),
    );
    if (to) setSlot(it, to);
    else if (removeItem(g, it)) {
      loose(g, it);
      g.logLine?.(TEXT.log.drops(itemName(it)));
    }
  }
}
function drop(g, it) {
  if (!g.items.includes(it)) return 0;
  const worn = it.slot === 'worn';
  closePack(g, it);
  removeItem(g, it);
  loose(g, it);
  g.logLine?.(TEXT.log.drops(itemName(it)));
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
function changeDress(g, it) {
  if (!g.items.includes(it)) return 0;
  if (it.slot === 'worn') {
    const to = firstFit(g, it, ['hand', 'pack', 'strap']);
    if (!to) {
      g.logLine?.(TEXT.log.handsFull);
      return 0;
    }
    closePack(g, it);
    setSlot(it, to);
    g.logLine?.(TEXT.log.takeOff(itemName(it)));
  } else {
    if (it.wear >= 3) return 0;
    const old = g.items.find((i) => i !== it && i.slot === 'worn' && i.place === it.place);
    if (old) {
      closePack(g, old);
      setSlot(old, it.slot);
    }
    setSlot(it, 'worn');
    openPack(g, it);
    g.logLine?.(TEXT.log.putOn(itemName(it)));
  }
  resettle(g);
  return 0;
}
function stow(g, it, free) {
  return firstFit(
    g,
    it,
    destinations(it).filter((s) => s !== 'hand' && s !== 'worn'),
    free,
  );
}
function equip(g, it) {
  if (!g.items.includes(it)) return 0;
  if (it.slot === 'hand') {
    const to = stow(g, it);
    if (!to) return 0;
    setSlot(it, to);
    g.logLine?.(TEXT.log.putAway(itemName(it)));
  } else {
    const held = hand(g);
    if (held) {
      const to = stow(g, held, it);
      if (!to) {
        g.logLine?.(TEXT.log.handsFull);
        return 0;
      }
      setSlot(held, to);
    }
    setSlot(it, 'hand');
    g.logLine?.(TEXT.log.inHand(itemName(it)));
  }
  return 0;
}
export function readyActions(g, it) {
  const options = [];
  if (it.place) {
    if (it.slot === 'worn' ? firstFit(g, it, ['hand', 'pack', 'strap']) : !(it.wear >= 3))
      options.push({
        label: it.slot === 'worn' ? TEXT.item.takeOff : TEXT.item.putOn,
        run: () => changeDress(g, it),
      });
  } else {
    if (it.slot !== 'hand' || stow(g, it))
      options.push({
        label: it.slot === 'hand' ? TEXT.item.unequip : TEXT.item.equip,
        run: () => equip(g, it),
      });
  }
  return options;
}
export const dropAction = (g, it) => ({ label: TEXT.item.drop, run: () => drop(g, it) });
export function carryActions(g, it) {
  return [...readyActions(g, it), dropAction(g, it)];
}
export function fromContainer(g, container, it) {
  const index = container.items.indexOf(it);
  if (index < 0) return 0;
  if (firstFit(g, it, destinations(it))) {
    container.items.splice(index, 1);
  } else {
    const held = hand(g);
    if (!held || !firstFit(g, it, ['hand'], held)) {
      g.logLine?.(TEXT.log.handsFull);
      return 0;
    }
    removeItem(g, held);
    container.items.splice(index, 1, held);
    g.logLine?.(TEXT.log.putIn(itemName(held), container.kind));
  }
  takeItem(g, it);
  return 0;
}
export function canPutBack(g, container) {
  return g.depth === 0 || container.items.length < (container.capacity ?? 8);
}
export function intoContainer(g, container, it) {
  if (!g.items.includes(it) || !canPutBack(g, container)) return 0;
  const worn = it.slot === 'worn';
  closePack(g, it);
  removeItem(g, it);
  container.items.push(it);
  g.logLine?.(TEXT.log.putIn(itemName(it), container.kind));
  if (worn) resettle(g);
  return 0;
}
