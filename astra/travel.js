import { chamberLedge } from './chamber.js';
import { fixtureBlocks, landingDescription, lighting } from './map.js';
import { bodies, occupies } from './life-space.js';
import { carrySize, collectGround, hand, loose, pickupSlot, releaseOnStroke, removeItem, wearingProtection, wearWorn } from './resources-carry.js';
import { carriedFragiles, impactGear } from './resources-falls.js';
import { chance } from '../src/rng.js';
import { directionFrom } from '../src/grid.js';
import { CONFIG } from '../src/config.js';
import { TEXT } from '../src/text.js';
import { affect } from './resources-body.js';
import { climbingWear, isRopeLadder, takeItem, wound, status } from './resources.js';
import { openBlastHole, environmentAt, hasGoldenKey } from './world.js';
import { soundAt } from './world-environment.js';
import { usableMatches } from './resources-water.js';
import { usesPreFormat11Rules, usesPreFormat16Rules, usesPreFormat19Rules, usesLegacyRules, usesOldClimbingRules, usesOldHookRules, usesOldShaftChoices } from './save-legacy.js';

export const roomOf = (g) => g.dungeon.levels[g.depth].rooms[g.room];
export const at = (p, q) => p && q && p.x === q.x && p.y === q.y;
export const near = (p, q) => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) <= 1;
export function featureAt(room, p) {
  const here = room.features.filter((f) => at(f, p));
  let surface = here.find((f) => f.kind !== 'ceiling');
  if (surface?.kind === 'plant' || surface?.kind === 'fungus') {
    const body = here.find((f) => ['carcass', 'corpse', 'lordRemains'].includes(f.kind));
    if (body) surface = body;
  }
  return (
    here.find(fixtureBlocks) ??
    here.find((f) => f.kind === 'bridge') ??
    here.find((f) => f.kind === 'hole') ??
    here.find((f) => f.kind === 'stairsUp' || f.kind === 'stairsDown') ??
    here.find((f) => f.kind === 'item') ??
    surface ??
    here[0]
  );
}

export function shaftObservation(f) {
  if (f?.abyss) return f.kind === 'ceiling' ? 'the abyss above' : 'abyss · six-yard drop';
  if (f?.hatch?.shut) return f.kind === 'ceiling' ? 'hatch above, shut' : 'hatch, shut';
  return null;
}
export function shaftSound(g, f) {
  if (!f?.to || f.kind !== 'hole' || f.hatch?.shut || f.to.depth <= g.depth) return null;
  const upper = roomOf(g);
  if (upper.features.some((p) => at(p, f) && ['chest', 'closet'].includes(p.kind))) return null;
  const room = g.dungeon.levels[f.to.depth].rooms[f.to.room];
  if (room.variable === 'stream' || room.kind === 'falls') return 'running water sounds below';
  if (Object.keys(room.fire).length) return 'fire crackles below';
  if (room.features.some((p) => p.kind === 'refrigerator' && (p.battery?.charges ?? p.charges) > 0))
    return 'a motor hums below';
  if (
    bodies(g, f.to.depth, f.to.room).some(
      (e) => e.hp > 0 && e.kind === 'animal' && e.state !== 'sleeping' && near(e, f.to),
    )
  )
    return 'something moves below';
  return f.abyss
    ? 'a stone strikes far below'
    : 'a loose stone drops through the floor. you hear it land below';
}
function rims(room, f) {
  const ledges = [];
  for (let y = 1; y <= 5; y++)
    for (let x = 1; x <= 5; x++) {
      if (x !== 1 && x !== 5 && y !== 1 && y !== 5) continue;
      if (
        room.tiles[y * 7 + x] === 'wall' ||
        room.features.some((o) => o.x === x && o.y === y && (o.kind === 'hole' || fixtureBlocks(o)))
      )
        continue;
      const reach = f.x === 3 && f.y === 3 ? 2 : 1;
      if (Math.max(Math.abs(x - f.x), Math.abs(y - f.y)) <= reach) ledges.push({ x, y });
    }
  return ledges;
}
export function abyssRim(g, target) {
  const room = roomOf(g),
    f = featureAt(room, target);
  return f?.kind === 'hole' && f.abyss ? rims(room, f) : null;
}

export function enter(g, place, collect = true, floodedMouth = null) {
  Object.assign(g, { depth: place.depth, room: place.room, x: place.x, y: place.y, going: null, page: null });
  const room = roomOf(g);
  g.logLine('level ' + g.depth + ' · ' + room.kind);
  if (collect) {
    releaseOnStroke(g, room, floodedMouth);
    collectGround(g);
  }
}

function stairLanding(place) {
  return {
    ...place,
    x: Math.max(1, Math.min(5, place.x)),
    y: Math.max(1, Math.min(5, place.y)),
  };
}

export function restoreStairLanding(g) {
  if (!g.depth || (g.x !== 0 && g.x !== 6 && g.y !== 0 && g.y !== 6)) return;
  const f = featureAt(roomOf(g), g);
  if (f?.kind !== 'stairsUp' && f?.kind !== 'stairsDown') return;
  const foot = stairLanding({ depth: g.depth, room: g.room, x: g.x, y: g.y });
  const clear = freeLanding(g, foot);
  if (clear) Object.assign(g, { x: clear.x, y: clear.y, going: null });
}

function partner(g, f) {
  const room = g.dungeon.levels[f.to.depth].rooms[f.to.room];
  return room.features.find((p) => at(p, f.to) && p.to?.depth === g.depth && p.to?.room === g.room);
}

function takeFixedGear(g, gear, detach) {
  if (!pickupSlot(g, gear)) {
    g.logLine(TEXT.log.handsFull);
    return 0;
  }
  const ladder = gear.kind === 'ladder';
  return {
    turns: ladder ? 10 : 1,
    effort: 'work',
    effortTurns: ladder ? 2 : 1,
    complete() {
      const pullUp = gear.kind === 'rope' && !usesLegacyRules(g);
      if (takeItem(g, gear, pullUp ? () => TEXT.log.pullUp : TEXT.log.take)) detach();
      else g.logLine(TEXT.log.handsFull);
    },
  };
}

function putDown(g, gear) {
  loose(g, gear);
  g.logLine(TEXT.log.drops(gear.name));
}

function recoverHookedRope(g, rope, hook) {
  // Give the climbing gear first claim on the player's real carrying space.
  // Any loose things already on the rim are picked up in their normal order.
  const overflow = [];
  if (rope.uses > 0 && !takeItem(g, rope, () => TEXT.log.pullUp)) overflow.push(rope);
  if (!takeItem(g, hook)) overflow.push(hook);
  collectGround(g);
  for (const gear of overflow) putDown(g, gear);
}

function useClimb(g, gear, fixture, other) {
  if (gear.protectedClimbs > 0 && gear.protectedUntil >= g.turn) {
    gear.protectedClimbs--;
    return true;
  }
  const oldRules = usesOldClimbingRules(g);
  if (gear.uses == null) {
    if (oldRules) return true;
    const scale = isRopeLadder(gear) ? 2 : 1;
    gear.uses = [8 * scale, 6 * scale - 1, 3 * scale - 1, 0][climbingWear(gear)];
  }
  const poor = oldRules ? gear.uses <= 2 : climbingWear(gear) === 2;
  const parted = poor && chance(g.rng, 0.25);
  gear.uses = parted ? 0 : Math.max(0, gear.uses - 1);
  if (!gear.uses) {
    if (fixture.gear === gear) {
      delete fixture.gear;
      if (other) delete other.gear;
      if (oldRules) loose(g, gear, fixture.x, fixture.y);
    } else if (!oldRules) {
      removeItem(g, gear);
    }
    gear.wear = 3;
    g.logLine(parted && !oldRules ? 'the ' + gear.name + ' parts. you fall' : gear.name + ' · broken');
  } else if (!oldRules && isRopeLadder(gear)) {
    gear.wear = climbingWear(gear);
  }
  return !parted;
}
export function freeLanding(g, place, choices, lifting = null) {
  const r = g.dungeon.levels[place.depth].rooms[place.room],
    residents = bodies(g, place.depth, place.room);
  const empty = (p) => {
    if (r.tiles[p.y * 7 + p.x] === 'wall' || residents.some((e) => occupies(e, p.x, p.y))) return false;
    const surface = r.features.filter((f) => at(f, p));
    if (surface.some(fixtureBlocks)) return false;
    if (surface.some((f) => f.kind === 'bridge')) return true;
    return !surface.some((f) => f.kind === 'hole' && (!f.hatch?.shut || f === lifting));
  };
  if (!choices && empty(place)) return place;
  const points =
    choices ?? Array.from({ length: 25 }, (_, i) => ({ x: (i % 5) + 1, y: Math.floor(i / 5) + 1 }));
  // A body already occupies the landing: take the ground nearest the expected
  // footfall. A temple resident keeps every square of its original footprint.
  const candidates = points
    .filter(empty)
    .sort(
      (a, b) => (a.x - place.x) ** 2 + (a.y - place.y) ** 2 - ((b.x - place.x) ** 2 + (b.y - place.y) ** 2),
    );
  return candidates.length ? { ...place, ...candidates[0] } : null;
}
function landingSurface(g, place = g) {
  const r = g.dungeon.levels[place.depth].rooms[place.room],
    h = environmentAt(r, place.x, place.y);
  if (h.water >= 2) return 'deep water';
  if (
    ['villi', 'glowing villi', 'sand', 'ash', 'mud', 'straw', 'nest'].includes(h.terrain) ||
    r.features.some((f) => at(f, place) && f.item?.kind === 'clothing')
  )
    return 'soft';
  if (['rubble', 'bones', 'shards', 'ice'].includes(h.terrain)) return 'hard';
  return 'ordinary';
}

function land(g, carried) {
  // A liquid released on impact can change the water or the body. The fall
  // itself lands in the ground and protection that were there on arrival.
  const ground = environmentAt(roomOf(g), g.x, g.y);
  const openEarth = status(g, 'open earth');
  const light = status(g, 'light');
  impactGear(g, carried);
  wearWorn(g, CONFIG.wears.landing, ['legs', 'feet']);
  if (openEarth) {
    delete g.effects['open earth'];
    return;
  }
  if (light) return;
  if (ground.fire && !status(g, 'fireproof')) {
    g.hp--;
    g.logLine('the fire burns you');
  }
  const surface = ground.water >= 2 ? 'deep water' : landingSurface(g);
  if (surface === 'deep water') {
    affect(g, 'wet', 60);
    g.logLine('you land in deep water');
    return;
  }
  if (ground.terrain === 'shards' && !wearingProtection(g, it => it.place === 'feet')) {
    wound(g, 'bleeding feet', 1);
    g.logLine('the shards cut your feet');
  }
  const impact = surface === 'soft' ? 0.5 : surface === 'hard' ? 1.5 : 1;
  const roll = chance(g.rng, CONFIG.fall.broken * impact)
    ? 'broken'
    : chance(g.rng, CONFIG.fall.sprain * impact)
      ? 'sprained'
      : null;
  if (roll) {
    wound(g, roll === 'broken' ? 'broken leg' : 'sprained ankle', roll === 'broken' ? 3 : 2);
    if (usesPreFormat19Rules(g)) g.logLine(roll);
    else g.logLine(roll === 'broken' ? TEXT.affliction.gotBroken : TEXT.affliction.gotSprain, 'bad');
  }
}

function jumpDown(g, hole) {
  return {
    turns: 1,
    effort: 'climb',
    effortTurns: 0,
    complete() {
      const landing = freeLanding(g, hole.to);
      if (!landing) {
        g.logLine('the landing is occupied');
        return;
      }
      const carried = carriedFragiles(g);
      enter(g, landing);
      land(g, carried);
    },
  };
}

// A satchel fits between the walls. Equipment tied outside a pack still
// occupies space, even though it has left the player's hand.
const outsideGear = (g, it) =>
  ['hand', 'strap', 'holster'].includes(it.slot) && ['large', 'extra large'].includes(carrySize(g, it));
export function narrowLoad(g) {
  return g.items.some(
    (it) => outsideGear(g, it) || (it.kind === 'pack' && it.slot === 'worn' && it.name !== 'satchel'),
  );
}
function climbCost(stairs, way, gear, below) {
  if (stairs) return [1, below ? 0 : 1];
  if (way === 'chimney') return [8, below ? 1 : 4];
  if (way === 'wheel') return [10, 2];
  if (way === 'slope') return [6, below ? 0 : 1];
  if (way === 'root') return [4, below ? 0 : 2];
  if (gear?.kind === 'ladder') return [2, below ? 0 : 1];
  return below ? [3, 1] : [4, 2];
}
function lookDown(g, f) {
  const below = { ...g, ...f.to };
  const { lit } = lighting(below, { player: false, observer: g });
  const lines = [];
  if (!status(g, 'blind')) {
    for (const [dx, dy, position] of [
      [0, 0, 'below'],
      [0, -1, 'north'],
      [1, -1, 'northeast'],
      [1, 0, 'east'],
      [1, 1, 'southeast'],
      [0, 1, 'south'],
      [-1, 1, 'southwest'],
      [-1, 0, 'west'],
      [-1, -1, 'northwest'],
    ]) {
      const x = f.to.x + dx,
        y = f.to.y + dy;
      if (x < 0 || y < 0 || x > 6 || y > 6 || !lit[y * 7 + x]) continue;
      // Looking at the landing shows the ground; its opening is overhead.
      let mark = landingDescription(below, x, y);
      if (!dx && !dy) {
        const surface = landingSurface(g, f.to);
        if (surface === 'soft') mark += ' · soft landing';
        if (surface === 'hard') mark += ' · hard landing';
      }
      lines.push(position + ' · ' + mark);
    }
  }
  return { report: { title: 'below', lines: lines.length ? lines : ['dark'] } };
}

function distinguishShafts(g, options) {
  const groups = new Map();
  for (const option of options) {
    const group = groups.get(option.label);
    if (group) group.push(option);
    else groups.set(option.label, [option]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const sides = group.map(o => o.at.to.depth > g.depth ? 'below' : 'above');
    const mixed = sides.includes('above') && sides.includes('below');
    const directions = group.map(o => directionFrom(g, o.at));
    const distances = group.map(({ at: f }) => (f.x - g.x) ** 2 + (f.y - g.y) ** 2);
    const nearest = distances.indexOf(Math.min(...distances));
    group.forEach((option, i) => {
      const side = sides[i];
      const sameSide = sides.filter(s => s === side).length;
      let place = side;
      if (sameSide > 1) {
        let bearing = directions[i];
        // Two squares of a wide abyss can lie on the same bearing.
        if (directions.some((d, j) => j !== i && d === bearing && sides[j] === side)) {
          const steps = Math.max(Math.abs(option.at.x - g.x), Math.abs(option.at.y - g.y));
          bearing = steps + ' ' + bearing;
        }
        place = mixed ? side + ', ' + bearing : bearing;
      }
      option.label += ' · ' + place;
      // Preserve room for another verb in the two HUD places. Every reachable
      // opening still has its own action in the star.
      if (i !== nearest) option.starOnly = true;
    });
  }
  return options;
}

export function travelActions(g, target) {
  const room = roomOf(g);
  const options = [];
  const nearestOpening =
    !target && room.kind === 'abyss' && usesOldShaftChoices(g)
      ? room.features
          .filter((f) => f.abyss && f.kind === 'hole' && near(g, f))
          .sort((a, b) => (a.x - g.x) ** 2 + (a.y - g.y) ** 2 - ((b.x - g.x) ** 2 + (b.y - g.y) ** 2))[0]
      : null;
  for (const f of room.features) {
    if (!f.to || (target && !at(f, target))) continue;
    if (f.abyss && f.kind === 'hole') {
      if (nearestOpening && f !== nearestOpening) continue;
      if (!rims(room, f).some((p) => at(p, g))) continue;
    } else if (!near(g, f)) continue;
    if (room.features.some((p) => p !== f && at(p, f) && ['chest', 'closet', 'bridge'].includes(p.kind)))
      continue;
    const below = f.to.depth > g.depth;
    const other = partner(g, f);
    const add = (label, run, meta = {}) => options.push({
      label, at: f, shaft: { x: f.x, y: f.y, kind: f.kind, label }, color: 'deep-blue', run, ...meta,
    });
    const firstOption = options.length;
    if (f.locked) {
      if (hasGoldenKey(g.items))
        add('unlock', () => {
          f.locked = false;
          return 1;
        });
      continue;
    }
    if (f.hatch?.shut) {
      add(
        'open hatch',
        () => ({
          turns: 2,
          effort: 'work',
          effortTurns: 1,
          complete() {
            const upstairs = below ? room : roomOf({ ...g, ...f.to });
            const downstairs = below ? roomOf({ ...g, ...f.to }) : room;
            const top = below ? f : other,
              foot = below ? other : f;
            const topLevel = below ? g.depth : f.to.depth;
            if (top && bodies(g, topLevel, upstairs.id).some((e) => occupies(e, top.x, top.y))) {
              g.logLine('something weighs on the lid');
              return;
            }
            if (below && at(g, top)) {
              const place = { depth: g.depth, room: g.room, x: g.x, y: g.y };
              const rim = freeLanding(g, place, null, top);
              if (!rim || !near(rim, top)) {
                g.logLine('no room to lift the hatch');
                return;
              }
              g.x = rim.x;
              g.y = rim.y;
            }
            soundAt(g.dungeon.levels[g.depth], g.room);
            f.hatch.shut = false;
            if (other?.hatch) other.hatch.shut = false;
            if (top && foot) {
              for (const item of upstairs.features.filter((p) => p.kind === 'item' && at(p, top))) {
                upstairs.features.splice(upstairs.features.indexOf(item), 1);
                item.x = foot.x;
                item.y = foot.y;
                downstairs.features.push(item);
              }
            }
            g.logLine('the hatch opens');
          },
        }),
        { keepPage: true },
      );
      continue;
    }
    const stairs = f.kind.startsWith('stairs');
    const destinationRoom = g.dungeon.levels[f.to.depth].rooms[f.to.room];
    if (
      !below &&
      destinationRoom.features.some((p) => at(p, f.to) && ['chest', 'closet', 'bridge'].includes(p.kind))
    )
      continue;
    const chamberReturn = !below && f.to.depth === 0 && other?.kind === 'hole';
    const ledge = chamberReturn
      ? chamberLedge(destinationRoom, other)
      : !below && other?.abyss
        ? freeLanding(g, f.to, rims(destinationRoom, other))
        : null;
    if (!below && other?.abyss && !ledge) continue;
    if (chamberReturn && !ledge) continue;
    const yards = (below ? room : destinationRoom).kind === 'abyss' ? 6 : 3;
    const oldRules = usesOldClimbingRules(g);
    const carried = g.items.find(
      (i) => i.kind === 'rope' && i.uses > 0 && (i.yards ?? 6) >= yards && (oldRules || climbingWear(i) < 3),
    );
    const ladder = g.items.find(
      (i) => i.kind === 'ladder' && i.wear !== 3 && (oldRules || (climbingWear(i) < 3 && (below || !isRopeLadder(i)))),
    );
    const hook = g.items.find((i) => i.name === 'hook');
    const rig = f.gear;
    const oldHookRules = usesOldHookRules(g);
    const attachedHook = !oldHookRules && rig?.hook;
    const candidate = rig || (below && carried);
    const climb = candidate && (oldRules || climbingWear(candidate) < 3) ? candidate : null;
    const bedroomShaft = g.depth === 0 || f.to.depth === 0;
    const held = hand(g);
    // A small thing fits in the fist. A carried rope is the coil used for the
    // climb or a spare over the shoulder. The original bedroom keeps its rule.
    const handsFull = !bedroomShaft && !stairs && !f.way && climb?.kind === 'rope' &&
      !usesPreFormat16Rules(g) && held && held.kind !== 'rope' && !['tiny', 'small'].includes(carrySize(g, held));
    // A rope gives a safe route while you can climb it. When spent you can
    // still choose to fall; a rope secured above stays where you left it.
    if (!handsFull && below && !stairs && !f.way && (!climb || (!bedroomShaft && g.energy < 1))) {
      add('jump down', () => jumpDown(g, f));
    }
    if (stairs || f.way || climb) {
      let label = stairs ? (below ? 'descend' : 'ascend') : below ? 'climb down' : 'climb up';
      if (f.way) label += ' · ' + f.way;
      add(label, () => {
        if (handsFull) {
          g.logLine(TEXT.log.handsFull);
          return 0;
        }
        const [turns, cost] = climbCost(stairs, f.way, climb, below);
        if (f.way === 'chimney' && narrowLoad(g)) {
          g.logLine('too wide to pass');
          return 0;
        }
        if (f.way === 'wheel' && g.items.filter((it) => outsideGear(g, it)).length > 1) {
          g.logLine('one large thing fits in the bucket');
          return 0;
        }
        if (!bedroomShaft && g.energy < cost) {
          g.logLine('spent');
          return 0;
        }
        return {
          turns,
          effort: 'climb',
          effortTurns: cost,
          complete() {
            const wears = !stairs && !f.way && (climb?.kind === 'rope' || (!oldRules && isRopeLadder(climb)));
            const landing = stairs ? stairLanding(f.to) : { ...f.to, ...ledge };
            const clear = freeLanding(g, landing);
            if (wears && !oldRules && !clear) {
              g.logLine('the landing is occupied');
              return;
            }
            const parted = wears && !useClimb(g, climb, f, other);
            const pullUp = attachedHook && !below && !parted;
            const slide = f.way === 'slope' && g.items.some((it) => outsideGear(g, it)) && chance(g.rng, 0.05);
            if (f.way === 'wheel' || f.way === 'slope') soundAt(g.dungeon.levels[g.depth], g.room, slide);
            if (slide) {
              delete f.way;
              if (other) delete other.way;
              g.logLine('the slope gives way');
            }
            const carried = parted || slide ? carriedFragiles(g) : null;
            // A rope parting on the ascent drops you back to its foot.
            if ((!parted && !slide) || below) {
              if (!clear) {
                g.logLine('the landing is occupied');
                return;
              }
              if (stairs) collectGround(g, f);
              enter(g, clear, !pullUp);
            } else if (parted && !oldRules) {
              const foot = freeLanding(g, { depth: g.depth, room: g.room, x: f.x, y: f.y });
              if (foot) Object.assign(g, { x: foot.x, y: foot.y });
            }
            if (pullUp) {
              delete f.gear;
              delete other.gear;
              delete climb.hook;
              recoverHookedRope(g, climb, attachedHook);
            }
            if (wears && !oldRules && climb.uses === 0) {
              loose(g, climb);
              if (attachedHook && !pullUp) {
                delete climb.hook;
                loose(g, attachedHook);
              }
            }
            if (carried) land(g, carried);
          },
        };
      });
    }
    if (handsFull && below) add('jump down', () => jumpDown(g, f));
    const travelCount = options.length - firstOption;
    if (f.hatch && !rig) {
      add(
        'shut hatch',
        () => ({
          turns: 2,
          effort: 'work',
          effortTurns: 1,
          complete() {
            soundAt(g.dungeon.levels[g.depth], g.room);
            f.hatch.shut = true;
            if (other?.hatch) other.hatch.shut = true;
            g.logLine('the hatch shuts');
          },
        }),
        { keepPage: true },
      );
    }
    if (f.way === 'root') {
      const tool = g.items.find((it) => it.slot === 'hand');
      if (tool && tool.wear !== 3 && (tool.blade || tool.lit)) {
        add(
          tool.lit ? 'burn root' : 'cut root',
          () => ({
            turns: tool.lit ? 10 : 4,
            effort: 'work',
            effortTurns: 2,
            complete() {
              delete f.way;
              if (other) delete other.way;
              g.logLine('the root falls');
            },
          }),
          { keepPage: true },
        );
      }
    }
    // A look belongs to the hole page, never to the two short HUD places.
    const offerLook = () => {
      if (target && below && !stairs) add('look down', () => lookDown(g, f));
    };
    if (stairs || f.way || !other) {
      offerLook();
      continue;
    }
    if (!rig) {
      const canThrowUp = hook && (oldHookRules || at(g, f));
      for (const [gear, label] of [
        [below || canThrowUp ? carried : null, below ? 'secure the rope and let it down' : 'hook the rope'],
        [ladder, 'set up ladder'],
      ]) {
        if (!gear) continue;
        add(
          label,
          () => {
            return {
              turns: gear.kind === 'ladder' ? 10 : 2,
              effort: 'work',
              effortTurns: gear.kind === 'ladder' ? 2 : 1,
              complete() {
                if (!below && gear === carried) {
                  if (!oldHookRules && (!g.items.includes(gear) || !g.items.includes(hook) || f.gear || other.gear))
                    return;
                  if (!chance(g.rng, 0.5)) {
                    g.logLine(oldHookRules ? 'miss' : '[it falls back]');
                    return;
                  }
                  if (!oldHookRules) {
                    removeItem(g, hook);
                    gear.hook = hook;
                    g.logLine('[it catches]', 'good');
                  }
                }
                g.items.splice(g.items.indexOf(gear), 1);
                delete gear.slot;
                f.gear = other.gear = gear;
                // An extra entry in older pending runs would shift later item links.
                if (below && gear.kind === 'rope' && !usesLegacyRules(g)) g.logLine(TEXT.log.tiedAtHole);
              },
            };
          },
          { keepPage: true },
        );
      }
    } else if (below || rig.kind === 'ladder') {
      const onPage = !!target;
      add(
        onPage ? rig.name : 'take ' + rig.name,
        () =>
          takeFixedGear(g, rig, () => {
            delete f.gear;
            delete other.gear;
            if (attachedHook) {
              delete rig.hook;
              if (!takeItem(g, attachedHook)) putDown(g, attachedHook);
            }
          }),
        { keepPage: true, ...(onPage && { kind: 'item' }) },
      );
    }
    // The equipment normally comes first on its page. When a full hand
    // also offers a jump, keep climbing the default so a jump is deliberate.
    if (target && !handsFull && travelCount && options.length > firstOption + travelCount) {
      options.push(...options.splice(firstOption, travelCount));
    }
    offerLook();
  }
  return target || usesOldShaftChoices(g) ? options : distinguishShafts(g, options);
}

const bridgeGround = new Set([
  'thorns',
  'brambles',
  'deep water',
  'under water',
  'mud',
  'embers',
  'shards',
  'strong water',
  'black water',
]);
export function bridgeActions(g, target) {
  const room = roomOf(g),
    actions = [];
  const ladder = g.items.find((i) => i.kind === 'ladder' && i.wear !== 3 && (usesOldClimbingRules(g) || climbingWear(i) < 3));
  // The ability list names one action per direction if several squares can be bridged.
  const points = target
    ? [target]
    : [
        { x: g.x, y: g.y - 1 },
        { x: g.x + 1, y: g.y },
        { x: g.x, y: g.y + 1 },
        { x: g.x - 1, y: g.y },
      ];
  for (const p of points) {
    if (!near(g, p) || p.x < 1 || p.x > 5 || p.y < 1 || p.y > 5) continue;
    const fixtures = room.features.filter((f) => at(f, p)),
      bridge = fixtures.find((f) => f.kind === 'bridge');
    if (bridge) {
      actions.push({
        label: 'take up ladder',
        at: bridge,
        run: () =>
          takeFixedGear(g, bridge.gear, () => room.features.splice(room.features.indexOf(bridge), 1)),
      });
    } else if (
      ladder &&
      !at(g, p) &&
      fixtures.every((f) => f.kind === 'hole') &&
      (fixtures.length || bridgeGround.has(room.tiles[p.y * 7 + p.x]))
    ) {
      const dir = ['north', 'east', 'south', 'west'][p.y < g.y ? 0 : p.x > g.x ? 1 : p.y > g.y ? 2 : 3];
      actions.push({
        label: 'lay ladder ' + dir,
        at: p,
        run: () => ({
          turns: 10,
          effort: 'work',
          effortTurns: 2,
          complete() {
            g.items.splice(g.items.indexOf(ladder), 1);
            delete ladder.slot;
            room.features.push({ kind: 'bridge', name: ladder.name, gear: ladder, x: p.x, y: p.y });
          },
        }),
      });
    }
  }
  return actions;
}
export function blastAction(g) {
  const stick = g.items.find((i) => i.kind === 'dynamite');
  if (!stick || g.depth < 1 || g.depth >= 12 || g.fuse) return [];
  if (
    environmentAt(roomOf(g), g.x, g.y).water ||
    !g.items.some(i => i.lit || (usesPreFormat11Rules(g)
      ? i.kind === 'matches' || i.name === 'matches'
      : usableMatches(g, i)))
  )
    return [];
  return [
    {
      label: 'light dynamite',
      color: 'red',
      run() {
        g.items.splice(g.items.indexOf(stick), 1);
        g.fuse = { depth: g.depth, room: g.room, x: g.x, y: g.y, turns: 4 };
        return 1;
      },
    },
  ];
}

export function tickFuse(g) {
  const f = g.fuse;
  if (!f || f.depth !== g.depth || --f.turns > 0) return;
  g.fuse = null;
  openBlastHole(g.dungeon, f);
  if (f.room === g.room) {
    if (near(g, f)) g.hp -= 6;
    g.logLine('dynamite');
    g.mood = Math.max(g.mood, 0.75);
  }
}
