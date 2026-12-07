import { usesPreFormat11Rules } from './save-legacy.js';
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

export function gearUnderWater(g, room) {
  return waterDepthAt(room, g.x, g.y) >= 2 && !status(g, 'solid water') &&
    !room.features.some(f => f.kind === 'bridge' && f.x === g.x && f.y === g.y);
}

export function setGearImmersion(g, submerged) {
  if (!submerged) {
    delete g.immersedAt;
    return;
  }
  // The same immersion can span several strokes, a long action or a save.
  // Food taken out of a sealed holder while swimming is also newly exposed.
  g.immersedAt ??= g.turn;
  function soak(it) {
    if (it.kind === 'light') {
      if (it.lit) g.logLine?.('[the ' + it.name + ' goes out]');
      it.lit = false;
      it.dampUntil = Math.max(it.dampUntil ?? 0, g.turn + 60);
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
  for (const it of g.items) soak(it);
}
