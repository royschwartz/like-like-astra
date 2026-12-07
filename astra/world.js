// The authored dungeon is compiled into fresh, mutable rooms for each game.
// A seed changes what happens in play. Every room and every route is placed in FLOORS.
import { newItem } from './resources-catalog.js';
import { makeRng } from '../src/rng.js';
import { FLOORS } from './world-levels.js';
import {
  addFeature,
  buildGround,
  cutThorns,
  environmentAt,
  lightGround,
  sides,
  terrainAt,
} from './world-environment.js';
export {
  cutThorns,
  environmentAt,
  lightGround,
  sides,
  stepEnvironment,
  terrainAt,
} from './world-environment.js';

const LOVE = { small: 1, plain: 3, great: 6 };
export function roomAt(dungeon, { depth, room }) {
  return dungeon.levels[depth]?.rooms[room];
}
export function passageDestination(dungeon, pos, dir, crowns = 0) {
  const room = roomAt(dungeon, pos),
    pass = room?.passages[dir],
    side = sides[dir];
  if (!pass || !side) return null;
  if (pass.kind === 'great door') {
    if ((Array.isArray(crowns) ? crowns.filter(Boolean).length : crowns) < 3) return null;
  } else if (pass.closed) return null;
  const { dx, dy, x, y } = side;
  if (!((pos.x === x && pos.y === y) || (pos.x === x - dx && pos.y === y - dy))) return null;
  const other = sides[side.opposite];
  return { depth: pos.depth, room: room.exits[dir], x: other.x - other.dx, y: other.y - other.dy };
}

function connect(level, link, gates) {
  const a = Number(link[0]),
    b = Number(link[1]);
  const dx = (b % 3) - (a % 3),
    dy = Math.floor(b / 3) - Math.floor(a / 3);
  const dir = Object.keys(sides).find((k) => sides[k].dx === dx && sides[k].dy === dy);
  if (!dir) throw Error('invalid passage ' + link);
  const kind = gates[link] ?? 'open';
  const passage = { kind, closed: ['door', 'bars', 'rubble', 'golden door'].includes(kind) };
  const left = level.rooms[a],
    right = level.rooms[b],
    other = sides[dir].opposite;
  left.exits[dir] = b;
  left.passages[dir] = passage;
  right.exits[other] = a;
  right.passages[other] = passage;
}
function buildLevel(depth, seed) {
  const plan = FLOORS[depth];
  const level = {
    depth,
    rooms: {},
    tendencies: [...plan.tendencies],
    elapsed: 0,
    environmentRng: makeRng(seed ^ (0x6de467eb + depth)),
    draught: plan.wind.map((id, i) => [id, plan.wind[i + 1] ?? null]),
  };
  for (const [id, [kind]] of Object.entries(plan.rooms))
    level.rooms[id] = { id: Number(id), kind, exits: {}, passages: {} };
  for (const link of plan.links.split(' ')) connect(level, link, plan.gates);
  for (const [slot, id] of plan.temples ?? []) level.rooms[id].lordSlot = slot;
  for (const room of Object.values(level.rooms))
    buildGround(room, plan.rooms[room.id][1], plan.lights.includes(String(room.id)), depth);
  for (const [id, x, y] of plan.lanterns ?? []) {
    level.rooms[id].lights.push({ kind: 'lantern', x, y, radius: 4.5 });
  }
  for (const [id, kind, x, y, props] of plan.fixtures) {
    const fixture = addFeature(level.rooms[id], kind, x, y, props);
    if (kind === 'crystal') fixture.love = LOVE[fixture.size];
  }
  return level;
}
function linkFloors(dungeon, depth, id, x, y, way, { opposite, ...props } = {}) {
  const upper = { depth, room: id, x, y };
  const [lowerRoom, lowerX, lowerY] = opposite ?? [id, x, y];
  const lower = { depth: depth + 1, room: lowerRoom, x: lowerX, y: lowerY };
  const link = way === 'stairs' ? 'stairsDown' : 'hole',
    back = way === 'stairs' ? 'stairsUp' : 'ceiling';
  const detail = way !== 'hole' && way !== 'stairs' ? { way } : {};
  if (opposite) {
    // The tower's stairs cut the outer wall. At the other end you are still
    // travelling east, just inside the west wall at the far side of the block.
    for (const place of [upper, lower]) {
      const room = roomAt(dungeon, place);
      const index = place.y * 7 + place.x;
      room.tiles[index] = room.beds[index] = 'rock';
    }
  }
  if (props.climbs) detail.gear = newItem('rope', { yards: 3, uses: props.climbs });
  addFeature(roomAt(dungeon, upper), link, x, y, { ...props, ...detail, to: lower });
  addFeature(roomAt(dungeon, lower), back, lower.x, lower.y, {
    ...detail,
    ...(props.climbs ? { climbs: props.climbs } : {}),
    to: upper,
  });
}

export function makeDungeon(seed = 1, chamberHole = { x: 3, y: 4 }) {
  const levels = [null];
  for (let depth = 1; depth <= 12; depth++) levels.push(buildLevel(depth, seed));
  const entry = { depth: 1, room: 4, x: chamberHole.x, y: chamberHole.y };
  const dungeon = { levels, entry, firstFloorRevision: 2 };
  addFeature(roomAt(dungeon, entry), 'ceiling', entry.x, entry.y, {
    to: { depth: 0, room: 0, x: entry.x, y: entry.y },
  });
  for (let depth = 1; depth < 12; depth++)
    for (const [id, x, y, way, props] of FLOORS[depth].down) linkFloors(dungeon, depth, id, x, y, way, props);
  for (const [id, dir] of [
    [1, 'e'],
    [2, 'w'],
  ]) {
    const side = sides[dir];
    addFeature(levels[1].rooms[id], 'goldenDoor', side.x, side.y, {
      name: 'golden door',
      locked: 'golden key',
    });
  }
  levels[12].throneApproach = { depth: 12, room: 7, x: 3, y: 1 };
  addFeature(levels[12].rooms[7], 'throneDoor', 3, 0);
  return dungeon;
}

// Move a way in an older save only while both ends are still undiscovered.
// A hanging rope, a known way back, and anything left on the new site stay put.
function restoreUnseenWay(dungeon, from, kind, replacement) {
  const upper = roomAt(dungeon, from);
  const top = upper.features.find((f) => f.kind === kind && f.x === from.x && f.y === from.y);
  if (!top || top.gear || upper.seen?.some(Boolean)) return false;
  const lower = roomAt(dungeon, top.to);
  const foot = lower.features.find((f) => f.x === top.to.x && f.y === top.to.y && f.to?.depth === 1);
  if (!foot || foot.gear || lower.seen?.[foot.y * 7 + foot.x]) return false;
  const [id, x, y, , props] = replacement;
  const [otherId, otherX, otherY] = props?.opposite ?? [id, x, y];
  for (const [room, cx, cy] of [
    [dungeon.levels[1].rooms[id], x, y],
    [dungeon.levels[2].rooms[otherId], otherX, otherY],
  ]) {
    if (room.features.some((f) => f.x === cx && f.y === cy)) return false;
  }
  upper.features.splice(upper.features.indexOf(top), 1);
  lower.features.splice(lower.features.indexOf(foot), 1);
  linkFloors(dungeon, 1, ...replacement);
  return true;
}

export function restoreFirstFloor(g) {
  const dungeon = g.dungeon;
  if (dungeon.firstFloorRevision >= 2) return;
  const original = dungeon.levels[1];
  const authored = buildLevel(1, 0);
  const landing = original.rooms[4];
  for (const [index, tile] of landing.tiles.entries()) {
    if (tile.includes('grass') && authored.rooms[4].tiles[index] === 'dirt') {
      landing.tiles[index] = landing.beds[index] = 'dirt';
    }
  }
  original.draught = authored.draught;
  const [stairs, hole] = FLOORS[1].down;
  for (const room of Object.values(original.rooms)) {
    if (room.wall === 'straight') room.style = 'tiled';
  }
  for (const [id, x, y] of FLOORS[1].lanterns) {
    const lights = original.rooms[id].lights;
    if (!lights.some((l) => l.x === x && l.y === y)) lights.push({ kind: 'lantern', x, y, radius: 4.5 });
  }
  const moved = restoreUnseenWay(dungeon, { depth: 1, room: 0, x: 2, y: 4 }, 'hole', hole);
  if (moved) {
    const oldRoom = original.rooms[0];
    for (const key of ['kind', 'ground', 'color', 'variable', 'wall', 'tiles', 'beds', 'heights']) {
      oldRoom[key] = authored.rooms[0][key];
    }
  }
  restoreUnseenWay(dungeon, { depth: 1, room: 2, x: 5, y: 2 }, 'stairsDown', stairs);
  const towerStair = original.rooms[2].features.find((f) => f.kind === 'stairsDown');
  if (towerStair) delete towerStair.locked;
  dungeon.firstFloorRevision = 2;
}

// The blast belongs to the active room, but the ceiling scar belongs to the level
// underneath it. Neither water nor a turn of that level's clock crosses the floor.
export function openBlastHole(dungeon, pos) {
  const room = roomAt(dungeon, pos),
    { x, y, depth } = pos;
  if (!room || x < 1 || x > 5 || y < 1 || y > 5 || terrainAt(room, x, y) === 'wall') return false;
  const idx = y * 7 + x;
  if (environmentAt(room, x, y).water) return false;
  if (depth >= 11 && pos.room === 4) return false;
  if (room.features.some((f) => f.x === x && f.y === y)) return false;
  room.gas.dust = Math.min(8, (room.gas.dust ?? 0) + 4);
  for (const l of room.lights) if (l.kind === 'lantern') l.radius = 0;
  for (const gate of Object.values(room.passages)) if (gate.kind === 'door') gate.closed = false;
  for (const { dx, dy } of Object.values(sides)) lightGround(room, x + dx, y + dy);
  const below = dungeon.levels[depth + 1]?.rooms[pos.room];
  room.tiles[idx] = 'rubble';
  room.beds[idx] = 'rubble';
  if (
    room.heights[idx] === 0 ||
    !below ||
    terrainAt(below, x, y) === 'wall' ||
    below.features.some((f) => f.x === x && f.y === y)
  ) {
    room.heights[idx] = 0;
    return false;
  }
  linkFloors(dungeon, depth, pos.room, x, y, 'hole');
  below.tiles[idx] = 'rubble';
  below.beds[idx] = 'rubble';
  return true;
}

function nearby(pos, target) {
  return Math.max(Math.abs(pos.x - target.x), Math.abs(pos.y - target.y)) <= 1;
}
export function environmentActions(g, target) {
  const room = g.dungeon.levels[g.depth]?.rooms[g.room];
  if (!room) return [];
  const result = [];
  function offer(label, at, run) {
    if (nearby(g, at) && (!target || (at.x === target.x && at.y === target.y))) {
      const color = label.includes('lantern')
        ? 'light-yellow'
        : label === 'burn'
          ? 'red'
          : ['sluice', 'drain'].some((k) => label.includes(k))
            ? 'deep-blue'
            : label.includes('crystal')
              ? 'white'
              : 'deep-green';
      result.push({ label, at, color, run });
    }
  }
  for (const [dir, pass] of Object.entries(room.passages)) {
    if (!pass.closed || pass.kind === 'great door') continue;
    const s = sides[dir];
    const at = { x: s.x, y: s.y };
    if (
      pass.kind === 'golden door' &&
      !g.items.some((it) => it.key === 'goldenKey' || it.kind === 'golden key' || it.name === 'golden key')
    )
      continue;
    const label = {
      door: 'open door',
      bars: 'raise bars',
      rubble: 'clear rubble',
      'golden door': 'unlock golden door',
    }[pass.kind];
    offer(label, at, () => {
      if (!pass.closed) return 0;
      pass.closed = false;
      const other = g.dungeon.levels[g.depth].rooms[room.exits[dir]];
      other.passages[s.opposite].closed = false;
      if (pass.kind === 'golden door') {
        for (const side of [room, other])
          for (const f of side.features)
            if (f.kind === 'goldenDoor' || f.kind === 'stairsDown') delete f.locked;
      }
      if (other.kind === 'sealed cavern' && !other.unsealed) {
        other.unsealed = true;
        other.gas['dead air'] = 4;
      }
      return { turns: pass.kind === 'door' ? 1 : 3, effort: 'work' };
    });
  }
  for (const f of room.features) {
    if (f.kind === 'crystal')
      offer('break crystal', f, () => {
        if (!room.features.includes(f)) return 0;
        room.features.splice(room.features.indexOf(f), 1);
        room.lights = room.lights.filter((l) => l.kind !== 'crystal' || l.x !== f.x || l.y !== f.y);
        g.love += f.love;
        room.tiles[f.y * 7 + f.x] = 'shards';
        room.beds[f.y * 7 + f.x] = 'shards';
        g.logLine('love +' + f.love);
        return { turns: 1, effort: 'work' };
      });
    if (f.kind === 'rift')
      offer(room.riftStopped ? 'clear rift' : 'stop rift', f, () => {
        room.riftStopped = !room.riftStopped;
        return { turns: 5, effort: 'work' };
      });
    if (f.kind === 'sluice' || f.kind === 'drain')
      offer((f.open ? 'shut ' : 'open ') + f.kind, f, () => {
        f.open = !f.open;
        return { turns: 1, effort: 'work' };
      });
  }
  for (const light of room.lights) {
    if (light.kind === 'lantern' || (room.kind === 'chamber' && !light.kind))
      offer(light.radius ? 'put out lantern' : 'light lantern', light, () => {
        light.radius = light.radius ? 0 : 4.5;
        return 1;
      });
  }
  const held = g.items.find((it) => it.slot === 'hand');
  const square = target ?? { x: g.x, y: g.y };
  if (held && nearby(g, square)) {
    const { x, y } = square,
      t = terrainAt(room, x, y);
    if (
      ['thorns', 'brambles'].includes(t) ||
      (t === 'wall' && room.wall === 'thorny' && !room.cutWall.includes(y * 7 + x))
    ) {
      if ((held.wear ?? 0) < 3 && /sword|knife|dagger|axe|machete|sickle|hatchet/.test(held.name))
        offer('cut thorns', square, () => {
          cutThorns(room, x, y);
          return { turns: 2, effort: 'work' };
        });
    }
    if (
      held.lit &&
      [
        'grass',
        'glowing grass',
        'purplish grass',
        'thorns',
        'brambles',
        'straw',
        'roots',
        'nest',
        'black water',
      ].includes(t)
    )
      offer('burn', square, () => {
        lightGround(room, x, y);
        return 1;
      });
  }
  return result;
}
