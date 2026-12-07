// V8 checkpoints may have a loose object left on solid furniture by an older spill.
// These rules apply only to its unversioned input journal, never to live movement.
import { STEP } from '../src/gen.js';
import { isStep } from '../src/path.js';
import { fixtureBlocks, obstacles } from './map.js';
import { at, featureAt, roomOf } from './travel.js';

const walkToPickUp = new Set([
  'dagger', 'sword', 'wooden spear', 'torch', 'rope', 'stained shirt', 'shirt',
  'pants', 'sneakers', 'belt + holster', 'golden key',
]);
const cabinet = f => f?.kind === 'chest' || f?.kind === 'closet';

export function legacyGroundAction(g, action) {
  const drop = action.at;
  if (drop?.kind !== 'item' || !walkToPickUp.has(drop.item?.name) || at(g, drop)) return true;
  if (!['take ' + drop.item.name, 'wear ' + drop.item.name].includes(action.label)) return true;
  const here = roomOf(g).features.filter(f => at(f, drop));
  return !here.some(fixtureBlocks) || here.some(f => f.kind === 'hole' && f.hatch?.shut);
}

function changedSurface(room, target) {
  const f = featureAt(room, target);
  // Chests, closets, bridges, shafts and stairs already took precedence over drops in V8.
  if (!fixtureBlocks(f) || cabinet(f)) return false;
  return room.features.some(other => other.kind === 'item' && at(other, target));
}

export function legacyFixtureMoveUnsafe(g, action) {
  if (g.page || g.activity || (g.aiming && action.type === 'travel')) return false;
  let target;
  if (action.type === 'travel') target = action;
  else if (action.type === 'continue') target = g.going;
  else if (action.type === 'move' && STEP[action.dir]) {
    const [dx, dy] = STEP[action.dir];
    target = { x: g.x + dx, y: g.y + dy };
  }
  if (!target) return false;
  const room = roomOf(g);
  if (!isStep(obstacles(room), g.x, g.y, target.x, target.y)) return false;
  if (changedSurface(room, target)) return true;
  // A V9 tap opens filled remains. V8 could walk onto that square instead.
  const f = featureAt(room, target);
  return action.type !== 'move' && f?.kind === 'lordRemains' && !!f.items?.length;
}

// Index i in this list names the present-day row for V8 row i.
// -1 denotes a retired action; an empty list admits no safe selection.
export function legacyFixtureChoices(g, options) {
  const page = g.page;
  if (!page?.target || !['feature', 'putBack'].includes(page.id)) return null;
  const room = roomOf(g);
  const f = page.remains ?? featureAt(room, page.target);
  if (!f) return null;
  if (changedSurface(room, page.target)) return [];

  const back = options.findIndex(o => o.kind === 'back');
  const full = f.items && f.items.length >= (f.capacity ?? 8);
  const retiredStorage = (cabinet(f) && full) || (f.kind === 'lordRemains' && !full);
  if (page.id === 'putBack') {
    if (!retiredStorage) return null;
    return [...g.items.map(() => -1), back];
  }

  const addedPickups = new Set();
  for (const drop of room.features) {
    if (drop.kind !== 'item' || !at(drop, page.target)) continue;
    const take = 'take ' + drop.item.name;
    if (!legacyGroundAction(g, { at: drop, label: take })) {
      addedPickups.add(take);
      addedPickups.add('wear ' + drop.item.name);
    }
  }
  const missingPutBack = retiredStorage && g.items.length > 0;
  if (!missingPutBack && !addedPickups.size) return null;
  const indices = options.flatMap((option, i) => addedPickups.has(option.label) ? [] : [i]);
  if (missingPutBack) indices.splice(f.items.length, 0, -1);
  return indices;
}
