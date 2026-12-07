import { wetFootprint } from './life-space.js';

// The lords' dialogue is reserved for the author. These are the facts their
// encounter pages and purchased answers can presently show.
export const lordWants = { 7: 'to see', 11: 'payment', 9: 'to feed' };
export const sleepClue = {
  7: 'it burns low in sleep. movement and another light wake it',
  11: 'it never sleeps. it rests at crossings',
  9: 'it never sleeps. it feels what stands on its ground',
};
const positions = [
  'northwest',
  'north',
  'northeast',
  'west',
  'centre',
  'east',
  'southwest',
  'south',
  'southeast',
];
export const roomAddress = (r) => positions[r.id] + ' · ' + r.kind;
export function lordReadout(g, l) {
  const room = g.dungeon.levels[l.depth].rooms[l.room];
  const tile = room.tiles[l.y * 7 + l.x];
  const name = l.known ? l.name : l.seenAs;
  let doing = { asleep: 'sleeping', awake: 'awake', roused: 'hostile' }[l.state] ?? l.state;
  if (l.jump) doing = 'fading';
  else if (l.heldUntil > g.turn)
    doing = l.heldBy ?? { 7: 'doused', 11: 'bound', 9: 'withered' }[l.id] ?? 'held';
  else if (l.held > 0) doing = 'held';
  else if (l.id === 7 && wetFootprint(room, l)) doing = 'doused';
  else if (l.id === 9 && !l.hostile && l.fruitReady <= g.turn) doing = 'in fruit';
  return [name, doing, tile].join(', ');
}
export function lordPageLines(g, l) {
  const lines = [lordReadout(g, l).split(', ').slice(1).join(', ')];
  if (l.jump) lines.push('its sign is fading');
  else if (l.depth === l.homeDepth && l.room === l.homeRoom && l.force < l.maxForce)
    lines.push('in its temple, its force returns');
  else if (l.known && l.force <= 1) lines.push('its force is nearly spent');
  if (!l.hostile && !l.jump && l.state !== 'asleep') {
    if (l.id === 11) lines.push('the goods are laid out', 'answers cost love');
    if (l.id === 9) lines.push(l.fruitReady > g.turn ? 'the branch is bare' : 'a branch holds out its fruit');
    if (l.id === 7 && !(l.heldUntil > g.turn) && !l.held) lines.push('the light falls on what you carry');
  }
  return lines.concat(l.answer ?? []);
}
