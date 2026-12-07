import { usesPreFormat11Rules, usesPreFormat12Rules } from './save-legacy.js';
import { status } from './resources-body.js';
import { waterDepthAt } from './world-environment.js';

export function usableMatches(g, it) {
  return it.name === 'matches' && it.uses > 0 && !(it.dampUntil > g.turn) &&
    (usesPreFormat11Rules(g) || !(it.wear >= 3));
}

const sealed = new Set(['plastic bag', 'box', 'cooler', 'bottle', 'wine bottle', 'flask', 'vial', 'canister']);
function keepsWaterOut(it) {
  return !(it.wear >= 3) && (sealed.has(it.name) || (it.name === 'jar' && !it.vented));
}

// The original rope is coiled fibre. A wooden haft does not float a steel-headed
// spear or axe. Enclosed cargo stays in its holder when the holder sinks.
const floatingGear = new Set([
  'rope', 'rope ladder', 'wooden spear', 'staff', 'deep green staff',
  'bow', 'light blue bow', 'wooden shield',
]);

export function afloatItem(it) {
  return it.material === 'wood' || floatingGear.has(it.name);
}

export function waterPosition(g, room, f) {
  if (usesPreFormat12Rules(g) || !['large', 'extra large'].includes(f.item?.size)) return null;
  const floodedMouth = f.passage && room.passages?.[f.passage]?.kind === 'flooded';
  if (!floodedMouth && (waterDepthAt(room, f.x, f.y) < 2 ||
      room.features.some(b => b.kind === 'bridge' && b.x === f.x && b.y === f.y))) return null;
  return afloatItem(f.item) ? 'floating' : 'on the bottom';
}

export function gearUnderWater(g, room) {
  return waterDepthAt(room, g.x, g.y) >= 2 && !status(g, 'solid water') &&
    !room.features.some(f => f.kind === 'bridge' && f.x === g.x && f.y === g.y);
}

export function setGearImmersion(g, submerged, items = g.items, turn = g.turn) {
  if (!submerged) {
    delete g.immersedAt;
    return;
  }
  // The same immersion can span several strokes, a long action or a save.
  // Food taken out of a sealed holder while swimming is also newly exposed.
  g.immersedAt ??= turn;
  function soak(it) {
    if (it.kind === 'light') {
      if (it.lit) g.logLine?.('[the ' + it.name + ' goes out]');
      it.lit = false;
      it.dampUntil = Math.max(it.dampUntil ?? 0, turn + 60);
    } else if ((it.kind === 'book' || it.name === 'matches') && !(it.wear >= 3)) {
      it.wear = 3;
      g.logLine?.(it.name === 'matches' ? '[the matches are ruined]' : '[the ' + it.name + ' is ruined]', 'bad');
    } else if ((it.name === 'bread' || it.name === 'sandwich') && it.keeps > 0 &&
               it.lastSoakedAt !== g.immersedAt) {
      it.lastSoakedAt = g.immersedAt;
      const age = it.age ?? 0;
      if (age < 2 * it.keeps) {
        it.age = age + it.keeps;
        g.logLine?.('[the ' + it.name + ' is ' + (age < it.keeps ? 'stale' : 'rotten') + ']', 'bad');
      }
    }
    if (!keepsWaterOut(it)) for (const entry of it.contents ?? []) soak(entry.item);
  }
  for (const it of items) soak(it);
}
