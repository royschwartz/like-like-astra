// What the player has learned belongs to the player. Watching a creature changes
// neither its next action nor its attitude.
import { TEXT } from '../src/text.js';
import { baseStat } from './resources-body.js';
import { distance, isWater } from './life-space.js';

const birds = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]);
const beasts = new Set([32, 33, 34, 35, 36, 39, 41, 42, 45, 46, 47, 48, 58, 59]);
function taintWord(taint) {
  if (!taint) return null;
  const heavy = taint.weight >= 5;
  if (taint.color.includes('blue') || taint.color === 'violet') return heavy ? 'demented' : 'lunatic';
  if (taint.color.includes('green')) return heavy ? 'bitter' : 'depressed';
  return heavy ? 'toxic' : 'polluted';
}
export function animalName(g, animal) {
  if (g.animalNames?.[animal.name]) return animal.name;
  if (animal.species === 1 || animal.species === 2) return TEXT.readout.who.toad;
  if (birds.has(animal.species)) return 'bird';
  if ([43, 44].includes(animal.species)) return 'cat';
  if ([54, 55, 56].includes(animal.species)) return 'fish';
  if (animal.species >= 61) return 'serpent';
  if (beasts.has(animal.species)) return 'beast';
  return 'animal';
}

export function identifyAnimal(g, animal) {
  (g.animalNames ??= {})[animal.name] = true;
}
const readingRange = (g) => Math.max(1, 2 * baseStat(g, 'perception') / 10);
export function recognizeNearby(g, room, visible, lit) {
  for (const e of room.animals ?? []) {
    const i = e.y * 7 + e.x;
    if (e.hp <= 0 || e.underUntil || !visible[i]) continue;
    if (e.species === 40) (g.seenDarkDogs ??= {})[e.depth + '/' + e.id] = true;
    if (distance(g, e) <= readingRange(g) && lit[i]) identifyAnimal(g, e);
  }
}

export function watchAnimal(g, e) {
  const level = g.dungeon.levels[e.depth],
    room = level.rooms[e.room];
  const ground = room.tiles[e.y * 7 + e.x];
  if (e.species === 11 && e.state === 'lying still') return 'fox corpse, fresh';
  const vigour = ['starved', 'weakened', null, 'grown', 'fat'][e.vigour + 2];
  const words = [
    /^(fire|burning water)$/.test(ground) && 'burning',
    e.hp < e.maxHp && 'wounded',
    taintWord(e.mealTaint),
    e.enragedUntil > g.turn && e.state !== 'hostile' && 'enraged',
    e.fearUntil > level.lifeTurn && e.state !== 'fleeing' && 'afraid',
    e.energy <= 1 && e.state !== 'spent' && 'spent',
    e.cowedUntil > level.lifeTurn && 'cowed',
    e.vigour < 0 && vigour,
    isWater(ground) && 'wet',
    e.vigour > 0 && vigour,
    e.mourning && e.state !== 'bereft' && 'bereft',
    e.friend && 'friendly',
  ].filter(Boolean);
  const key = e.depth + '/' + e.id;
  const watch = (g.animalWatches ??= {});
  const last = watch[key];
  const mark = words.join(',');
  const index = last?.mark === mark && words.length ? (last.index + 1) % words.length : 0;
  watch[key] = { mark, index };
  // The first encounter keeps Roy's noun for the golden toad throughout.
  const name = e.species === 1 ? TEXT.readout.who.toad : animalName(g, e);
  let doing = e.state;
  if (e.species === 1 && ['roaming', 'returning', 'foraging'].includes(doing)) doing = 'awake';
  return TEXT.readout.line(
    [
      words[index] && (baseStat(g, 'perception') >= 10 || distance(g, e) <= readingRange(g))
        ? TEXT.readout.modified(words[index], name) : name,
      g.effects?.indifferent?.left > 0 ? null : doing,
      ground === 'floor' ? 'dirt' : ground,
    ].filter(Boolean),
  );
}
