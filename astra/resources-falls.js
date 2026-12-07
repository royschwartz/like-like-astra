import { chance, makeRng } from '../src/rng.js';
import { TEXT } from '../src/text.js';
import { here, itemName, layDown, removeItem } from './resources-carry.js';
import { isGlassGear } from './resources-catalog.js';
import { spillVesselContents } from './resources.js';
import { usesPreFormat20Rules } from './save-legacy.js';
import { lightGround } from './world-environment.js';

// Take the list at the lip. Objects already lying at the foot can be picked up
// on arrival, but did not fall. Closed holders keep water out, not impacts.
export function carriedFragiles(g) {
  const carried = [];
  if (usesPreFormat20Rules(g)) return carried;
  function visit(item, holder) {
    // Inner glass gets its own roll even if its outer jar is about to break.
    for (const entry of item.contents ?? []) visit(entry.item, item);
    if ((isGlassGear(item) && !(item.wear >= 3)) || (item.kind === 'battery' && item.charges > 0)) {
      carried.push({ item, holder });
    }
  }
  for (const item of g.items) visit(item, null);
  return carried;
}

export function breakGlass(g, item, end) {
  if (item.doses?.length) {
    spillVesselContents(g, item, end);
    // The dose lands its steeping stone itself.
    delete item.stone;
  }
  if (item.name !== 'jar of honey' && item.kind === 'vessel') item.doses = [];
  item.wear = 3;
}

export function scatterGlassContents(room, item, position) {
  const contents = (item.contents ?? []).map(entry => entry.item);
  contents.push(...[item.specimen, item.stone].filter(Boolean));
  for (const stored of contents) layDown(room, stored, position.x, position.y);
  delete item.contents;
  delete item.specimen;
  delete item.stone;
}

export function impactGear(g, carried) {
  for (const { item, holder } of carried) {
    // The body, clothes, and living dungeon keep their own dice.
    g.impactRng ??= makeRng((g.seed ^ 0xfa11) >>> 0);
    if (!chance(g.impactRng, 0.25)) continue;
    if (item.kind === 'battery') {
      item.charges--;
      g.logLine('the battery loses a charge · ' + item.charges + '/8');
      continue;
    }

    const index = holder?.contents?.findIndex(entry => entry.item === item) ?? -1;
    if (index >= 0) {
      holder.contents.splice(index, 1);
      if (holder.name === 'plastic bag' && !holder.contents.length) holder.size = 'tiny';
    } else if (!removeItem(g, item)) {
      continue;
    }

    const room = here(g);
    if (item.kind === 'light') {
      if (item.lit && item.name === 'lantern') lightGround(room, g.x, g.y);
      item.lit = false;
      item.fuel = 0;
    }
    breakGlass(g, item, g);
    const position = layDown(room, item, g.x, g.y);
    scatterGlassContents(room, item, position);
    g.logLine(TEXT.log.breaks(itemName(item), TEXT.condition.broken), 'bad');
  }
}
