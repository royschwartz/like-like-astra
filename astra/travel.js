import { chamberLedge } from './chamber.js';
import { collectGround, loose } from './resources-carry.js';
import { chance } from '../src/rng.js';
import { takeItem, wound, status } from './resources.js';
import { openBlastHole, environmentAt } from './world.js';

export const roomOf = (g) => g.dungeon.levels[g.depth].rooms[g.room];
export const at = (p, q) => p && q && p.x === q.x && p.y === q.y;
export const near = (p, q) => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) <= 1;
export function featureAt(room, p) {
  const here = room.features.filter((f) => at(f, p));
  return (
    here.find((f) => f.kind === 'closet' || f.kind === 'chest') ??
    here.find((f) => f.kind === 'bridge') ??
    here.find((f) => f.kind === 'hole' || f.kind === 'ceiling') ??
    here.find((f) => f.kind === 'item') ??
    here[0]
  );
}

export function enter(g, place, collect = true) {
  Object.assign(g, { depth: place.depth, room: place.room, x: place.x, y: place.y, going: null, page: null });
  const room = roomOf(g);
  g.logLine('level ' + g.depth + ' · ' + room.kind);
  if (collect) collectGround(g);
}

function stairLanding(place) {
  return {
    ...place,
    x: Math.max(1, Math.min(5, place.x)),
    y: Math.max(1, Math.min(5, place.y)),
  };
}

function partner(g, f) {
  const room = g.dungeon.levels[f.to.depth].rooms[f.to.room];
  return room.features.find((p) => at(p, f.to) && p.to?.depth === g.depth && p.to?.room === g.room);
}
function useClimb(g, gear, fixture, other) {
  if (gear.protectedClimbs > 0 && gear.protectedUntil >= g.turn) {
    gear.protectedClimbs--;
    return true;
  }
  if (gear.uses == null) return true;
  const parted = gear.uses <= 2 && chance(g.rng, 0.25);
  gear.uses = parted ? 0 : Math.max(0, gear.uses - 1);
  if (!gear.uses) {
    if (fixture.gear === gear) {
      delete fixture.gear;
      if (other) delete other.gear;
      loose(g, gear, fixture.x, fixture.y);
    }
    gear.wear = 3;
    g.logLine(gear.name + ' · broken');
  }
  return !parted;
}
function land(g) {
  if (status(g, 'open earth')) {
    delete g.effects['open earth'];
    return;
  }
  if (status(g, 'light')) return;
  const roll = chance(g.rng, 0.1) ? 'broken' : chance(g.rng, 1 / 3) ? 'sprained' : null;
  if (roll) {
    wound(g, roll === 'broken' ? 'broken leg' : 'sprained ankle', roll === 'broken' ? 3 : 2);
    g.logLine(roll);
  }
}

function jumpDown(g, hole) {
  return {
    turns: 1,
    effort: 'climb',
    effortTurns: 0,
    complete() {
      enter(g, hole.to);
      land(g);
    },
  };
}

export function travelActions(g, target) {
  const room = roomOf(g);
  const options = [];
  for (const f of room.features) {
    if (!f.to || !near(g, f) || (target && !at(f, target))) continue;
    if (room.features.some((p) => p !== f && at(p, f) && ['chest', 'closet', 'bridge'].includes(p.kind)))
      continue;
    const below = f.to.depth > g.depth;
    const other = partner(g, f);
    const add = (label, run, meta = {}) => options.push({ label, at: f, color: 'deep-blue', run, ...meta });
    const firstOption = options.length;
    if (f.locked) {
      const key = g.items.find((i) => i.name === 'golden key' || i.key === 'goldenKey');
      if (key)
        add('unlock', () => {
          f.locked = false;
          return 1;
        });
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
    const ledge = chamberReturn ? chamberLedge(destinationRoom, other) : null;
    if (chamberReturn && !ledge) continue;
    const yards = (below ? room : destinationRoom).kind === 'abyss' ? 6 : 3;
    const carried = g.items.find((i) => i.kind === 'rope' && i.uses > 0 && (i.yards ?? 6) >= yards);
    const ladder = g.items.find((i) => i.kind === 'ladder');
    const hook = g.items.some((i) => i.name === 'hook');
    const rig = f.gear;
    const climb = rig || (below && carried);
    const bedroomShaft = g.depth === 0 || f.to.depth === 0;
    // A rope gives a safe route while you can climb it. When spent you can
    // still choose to fall; a rope secured above stays where you left it.
    if (below && !stairs && !f.way && (!climb || (!bedroomShaft && g.energy < 1))) {
      add('jump down', () => jumpDown(g, f));
    }
    if (stairs || f.way || climb) {
      let label = stairs ? (below ? 'descend' : 'ascend') : below ? 'climb down' : 'climb up';
      if (f.way) label += ' · ' + f.way;
      add(label, () => {
        const cost = stairs ? (below ? 0 : 1) : below ? 1 : 2;
        if (!bedroomShaft && g.energy < cost) {
          g.logLine('spent');
          return 0;
        }
        return {
          turns: stairs ? 1 : below ? 3 : 4,
          effort: 'climb',
          effortTurns: cost,
          complete() {
            const parted = climb && !stairs && !f.way && !useClimb(g, climb, f, other);
            // A rope parting on the ascent drops you back to its foot.
            if (!parted || below) {
              const landing = stairs ? stairLanding(f.to) : { ...f.to, ...ledge };
              enter(g, landing);
            }
            if (parted) land(g);
          },
        };
      });
    }
    const travelCount = options.length - firstOption;
    if (stairs || f.way || !other) continue;
    if (!rig) {
      for (const [gear, label] of [
        [below || hook ? carried : null, below ? 'secure the rope and let it down' : 'hook the rope'],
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
                if (!below && gear === carried && !chance(g.rng, 0.5)) {
                  g.logLine('miss');
                  return;
                }
                g.items.splice(g.items.indexOf(gear), 1);
                delete gear.slot;
                f.gear = other.gear = gear;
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
        () => {
          return {
            turns: rig.kind === 'ladder' ? 10 : 1,
            effort: 'work',
            effortTurns: rig.kind === 'ladder' ? 2 : 1,
            complete() {
              if (takeItem(g, rig)) {
                delete f.gear;
                delete other.gear;
              } else g.logLine('hands full');
            },
          };
        },
        { keepPage: true, ...(onPage && { kind: 'item' }) },
      );
    }
    // On the page, put the rope or its securing action first, then the descent.
    // In the small map row keep the way down/up itself immediately accessible.
    if (target && travelCount && options.length > firstOption + travelCount) {
      options.push(...options.splice(firstOption, travelCount));
    }
  }
  return options;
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
  const ladder = g.items.find((i) => i.kind === 'ladder' && i.wear !== 3);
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
        run: () => ({
          turns: 10,
          effort: 'work',
          effortTurns: 2,
          complete() {
            if (takeItem(g, bridge.gear)) room.features.splice(room.features.indexOf(bridge), 1);
            else g.logLine('hands full');
          },
        }),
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
    !g.items.some((i) => i.lit || i.kind === 'matches' || i.name === 'matches')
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
