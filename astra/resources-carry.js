export const here = (g) => g.dungeon.levels[g.depth].rooms[g.room];
export const hand = (g) => g.items.find((i) => i.slot === 'hand');
export const weaponInHand = (g) => {
  const held = hand(g);
  return held?.damage && !(held.wear >= 3) ? held : null;
};
const bulk = (i) => (i.size === 'tiny' ? 1 : 6);
function available(g, it, skip) {
  const others = g.items.filter((i) => i !== it && i !== skip);
  const worn = others.filter((i) => i.slot === 'worn' && !(i.wear >= 3));
  const pockets = worn.reduce((n, i) => n + (Number(i.pockets) || 0) * 6, 0);
  const used = (slot) => others.filter((i) => i.slot === slot);
  if (
    ['tiny', 'small'].includes(it.size) &&
    used('pocket').reduce((n, i) => n + bulk(i), 0) + bulk(it) <= pockets
  )
    return 'pocket';
  if (
    it.size === 'medium' &&
    ['weapon', 'light'].includes(it.kind) &&
    worn.some((i) => i.place === 'waist') &&
    !used('holster').length
  )
    return 'holster';
  const pack = worn.find((i) => i.kind === 'pack');
  if (pack && it.kind !== 'pack') {
    if (
      (it.size !== 'large' || it.kind === 'clothing') &&
      used('pack').reduce((n, i) => n + bulk(i), 0) + bulk(it) <= pack.capacity * 6
    )
      return 'pack';
    if (
      it.size === 'large' &&
      !(it.kind === 'ladder' && it.material !== 'rope') &&
      used('strap').length < pack.straps
    )
      return 'strap';
  }
  return null;
}
export function takeItem(g, it) {
  const slot = available(g, it) ?? (!hand(g) ? 'hand' : null);
  if (!slot) return false;
  it.slot = slot;
  g.items.push(it);
  return true;
}
export function removeItem(g, it) {
  const at = g.items.indexOf(it);
  if (at < 0) return false;
  g.items.splice(at, 1);
  delete it.slot;
  if (it.name === 'torch') it.lit = false;
  return true;
}
export function loose(g, it, x = g.x, y = g.y) {
  here(g).features.push({ kind: 'item', name: it.name, item: it, x, y });
}
// Putting a loaded pack down keeps its contents inside it. Losing pockets spills only the overflow.
export function detach(g, it) {
  if (it.slot !== 'worn') return;
  it.slot = 'hand';
  if (it.kind === 'pack') {
    it.contents = g.items
      .filter((i) => ['pack', 'strap'].includes(i.slot))
      .map((i) => ({ item: i, slot: i.slot }));
    for (const child of it.contents) removeItem(g, child.item);
  }
  const contents = g.items.filter((i) => ['pocket', 'holster'].includes(i.slot));
  for (const child of contents) {
    g.items.splice(g.items.indexOf(child), 1);
    const next = available(g, child);
    if (next) {
      child.slot = next;
      g.items.push(child);
    } else {
      delete child.slot;
      loose(g, child);
    }
  }
}
function wear(g, it) {
  if (!it.place || g.items.some((i) => i !== it && i.slot === 'worn' && i.place === it.place)) return 0;
  if (!g.items.includes(it)) g.items.push(it);
  it.slot = 'worn';
  for (const child of it.contents ?? []) {
    child.item.slot = child.slot;
    g.items.push(child.item);
  }
  delete it.contents;
  return 1;
}
export function canWear(g, it) {
  return !!it.place && !(it.wear >= 3) && !g.items.some((i) => i.slot === 'worn' && i.place === it.place);
}
export function wornOrTake(g, it, worn) {
  return worn ? wear(g, it) > 0 : takeItem(g, it);
}
export function carryActions(g, it) {
  const out = [];
  if (it.slot !== 'worn' && canWear(g, it)) out.push({ label: 'wear ' + it.name, run: () => wear(g, it) });
  if (it.slot !== 'hand' && it.slot !== 'worn') {
    const held = hand(g);
    if (!held || available(g, held, it))
      out.push({
        label: 'hold ' + it.name,
        run: () => {
          if (held) {
            held.slot = available(g, held, it);
            if (held.name === 'torch') held.lit = false;
          }
          it.slot = 'hand';
          return 1;
        },
      });
  }
  if (it.slot === 'hand' && available(g, it))
    out.push({
      label: 'put away ' + it.name,
      run: () => {
        it.slot = available(g, it);
        if (it.name === 'torch') it.lit = false;
        return 1;
      },
    });
  out.push({
    label: 'put down ' + it.name,
    run: () => {
      detach(g, it);
      removeItem(g, it);
      loose(g, it);
      return 1;
    },
  });
  return out;
}
