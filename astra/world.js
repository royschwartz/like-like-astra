// The authored dungeon is compiled into fresh, mutable rooms for each game.
// A seed changes what happens in play. Every room and every route is placed in FLOORS.
import { receiveLove } from './resources-body.js';
import { goods, newItem } from './resources-catalog.js';
import { usesLegacyRules, usesPreFormat21Rules } from './save-legacy.js';
import { directionFrom } from '../src/grid.js';
import { cutsCorner, NEIGHBOURS } from '../src/path.js';
import { chance, makeRng } from '../src/rng.js';
import { TEXT } from '../src/text.js';
import { FLOORS } from './world-levels.js';
import {
  addFeature,
  buildGround,
  cuttableThorns,
  cutThorns,
  environmentAt,
  lightGround,
  sides,
  soundAt,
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
  const { dx, dy } = side;
  if (!((pos.x === side.x && pos.y === side.y) || (pos.x === side.x - dx && pos.y === side.y - dy)))
    return null;
  const other = sides[side.opposite];
  const id = room.exits[dir],
    next = roomAt(dungeon, { depth: pos.depth, room: id });
  const x = other.x - other.dx,
    y = other.y - other.dy;
  const here = next.features.filter((f) => f.x === x && f.y === y);
  if (
    here.some((f) => f.kind === 'hole') &&
    !here.some((f) => ['chest', 'closet', 'bridge'].includes(f.kind))
  ) {
    // A remembered or rigged shaft in an older game can be immediately
    // inside the mouth of the passage. Step around its rim on arrival.
    for (const sign of [-1, 1]) {
      const sx = x + other.dy * sign,
        sy = y + other.dx * sign;
      if (
        terrainAt(next, sx, sy) !== 'wall' &&
        !next.features.some(
          (f) => f.x === sx && f.y === sy && ['hole', 'bed', 'chest', 'closet'].includes(f.kind),
        )
      )
        return { depth: pos.depth, room: id, x: sx, y: sy };
    }
    return null;
  }
  return { depth: pos.depth, room: id, x, y };
}

function connect(level, link, gates) {
  const a = Number(link[0]),
    b = Number(link[1]);
  const dx = (b % 3) - (a % 3),
    dy = Math.floor(b / 3) - Math.floor(a / 3);
  const dir = Object.keys(sides).find((k) => sides[k].dx === dx && sides[k].dy === dy);
  if (!dir) throw Error('invalid passage ' + link);
  const kind = gates[link] ?? 'open';
  const passage = { kind, closed: ['door', 'bars', 'rubble', 'golden door', 'secret'].includes(kind) };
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
  if (props.abyss) Object.assign(detail, { abyss: true, yards: 6 });
  if (props.hatch) detail.hatch = { shut: true };
  if (opposite) {
    // Stairs emerge on the opposite wall at the far end of their row or column.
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

// The old six-yard shaft at (2,4) is one of the nine openings, so a rope
// anchored there still leads to exactly the same point in the temple.
function expandAbyss(dungeon, traveller) {
  if (dungeon.abyssRevision) return;
  const upper = dungeon.levels[10].rooms[2],
    lower = dungeon.levels[11].rooms[2];
  const first = upper.features.find((p) => p.kind === 'hole' && p.x === 2 && p.y === 4);
  if (!first) return;
  const squares = [];
  for (let y = 2; y <= 4; y++)
    for (let x = 2; x <= 4; x++) {
      if (x === first.x && y === first.y) continue;
      const index = y * 7 + x;
      if (
        traveller &&
        (upper.seen?.[index] ||
          lower.seen?.[index] ||
          (traveller.depth === 10 && traveller.room === 2 && traveller.x === x && traveller.y === y) ||
          [upper, lower].some((r) => r.features.some((p) => p.x === x && p.y === y)))
      ) {
        // Keep a player's explored floor, stored belongings and hanging gear.
        dungeon.abyssRevision = 1;
        return;
      }
      squares.push([x, y]);
    }
  const foot = lower.features.find((p) => p.x === first.to.x && p.y === first.to.y && p.kind === 'ceiling');
  if (!foot) return;
  if (!upper.lights.some((l) => l.kind === 'lantern'))
    upper.lights.push({ kind: 'lantern', x: 0, y: 2, radius: 4.5 });
  first.abyss = foot.abyss = true;
  first.yards = foot.yards = 6;
  for (const [x, y] of squares) linkFloors(dungeon, 10, 2, x, y, 'hole', { abyss: true, yards: 6 });
  dungeon.abyssRevision = 1;
}

export function makeDungeon(seed = 1, chamberHole = { x: 3, y: 4 }) {
  const levels = [null];
  for (let depth = 1; depth <= 12; depth++) levels.push(buildLevel(depth, seed));
  const entry = { depth: 1, room: 4, x: chamberHole.x, y: chamberHole.y };
  const dungeon = { levels, entry, firstFloorRevision: 3, deepRoutesRevision: 1 };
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
  expandAbyss(dungeon);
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
  const foot = lower.features.find((f) => f.x === top.to.x && f.y === top.to.y && f.to?.depth === from.depth);
  if (!foot || foot.gear || lower.seen?.[foot.y * 7 + foot.x]) return false;
  const [id, x, y, , props] = replacement;
  const [otherId, otherX, otherY] = props?.opposite ?? [id, x, y];
  for (const [room, cx, cy] of [
    [dungeon.levels[from.depth].rooms[id], x, y],
    [dungeon.levels[from.depth + 1].rooms[otherId], otherX, otherY],
  ]) {
    if (!room || room.seen?.[cy * 7 + cx] || room.features.some((f) => f.x === cx && f.y === cy))
      return false;
  }
  upper.features.splice(upper.features.indexOf(top), 1);
  lower.features.splice(lower.features.indexOf(foot), 1);
  linkFloors(dungeon, from.depth, ...replacement);
  return true;
}

export function restoreFirstFloor(g) {
  const dungeon = g.dungeon;
  restoreDeepRoutes(dungeon);
  expandAbyss(dungeon, g);
  if (!(dungeon.firstFloorRevision >= 2)) restoreOriginalFirstFloor(dungeon);
  if (!(dungeon.firstFloorRevision >= 3)) restoreEasternShaft(g);
  for (const [id, x, y] of FLOORS[1].lanterns) {
    const lights = dungeon.levels[1].rooms[id].lights;
    if (!lights.some((l) => l.x === x && l.y === y)) lights.push({ kind: 'lantern', x, y, radius: 4.5 });
  }
}
function restoreOriginalFirstFloor(dungeon) {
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

function restoreEasternShaft(g) {
  const { dungeon } = g,
    upper = dungeon.levels[1].rooms[5],
    lower = dungeon.levels[2].rooms[5];
  const eastern = upper.features.find(
    (f) =>
      f.kind === 'hole' &&
      f.to?.depth === 2 &&
      f.to.room === 5 &&
      lower.features.some(
        (p) =>
          p.kind === 'ceiling' && p.x === f.to.x && p.y === f.to.y && p.to?.room === 5 && p.to.depth === 1,
      ),
  );
  if (eastern) {
    dungeon.firstFloorRevision = 3;
    return;
  }
  const spots = Array.from({ length: 25 }, (_, i) => ({ x: (i % 5) + 1, y: Math.floor(i / 5) + 1 })).sort(
    (a, b) => (a.x - 3) ** 2 + (a.y - 3) ** 2 - ((b.x - 3) ** 2 + (b.y - 3) ** 2),
  );
  const occupied = (depth, r, p) => {
    if (g.depth === depth && g.room === r.id && g.x === p.x && g.y === p.y) return true;
    if (g.bed?.depth === depth && g.bed.room === r.id && g.bed.x === p.x && g.bed.y === p.y) return true;
    if (r.features.some((f) => f.x === p.x && f.y === p.y)) return true;
    const residents = [...(dungeon.levels[depth].animals ?? []), ...(g.lords ?? [])];
    if (
      residents.some(
        (e) =>
          e.hp > 0 &&
          !e.inTransit &&
          e.depth === depth &&
          e.room === r.id &&
          p.x >= e.x &&
          p.x < e.x + (e.width ?? 1) &&
          p.y >= e.y &&
          p.y < e.y + (e.height ?? 1),
      )
    )
      return true;
    // Keep the square just inside each entrance free.
    if (
      Object.keys(r.exits).some(
        (dir) => p.x === sides[dir].x - sides[dir].dx && p.y === sides[dir].y - sides[dir].dy,
      )
    )
      return true;
    return !['rock', 'floor', 'tile', 'dirt', 'grass'].includes(terrainAt(r, p.x, p.y));
  };
  const p = spots.find((p) => !occupied(1, upper, p) && !occupied(2, lower, p));
  if (!p) return; // The next load tries again if every dry pair was occupied.
  linkFloors(dungeon, 1, 5, p.x, p.y, 'hole');
  const i = p.y * 7 + p.x;
  for (const [r, base, name] of [
    [upper, 'hole', 'hole'],
    [lower, 'holeAbove', 'hole above'],
  ]) {
    // Only refresh terrain already in memory. Unexplored squares stay dark.
    if (r.seen?.[i]) (r.memory ??= Array(49))[i] = { base, name };
  }
  dungeon.firstFloorRevision = 3;
}

function addUnseenRoom(dungeon, depth, id) {
  const level = dungeon.levels[depth];
  if (level.rooms[id]) return true;
  const room = buildLevel(depth, 0).rooms[id];
  // An unseen room may join untouched walls; never punch a new doorway
  // through an already recorded wall or through something left against it.
  for (const [dir, neighbor] of Object.entries(room.exits)) {
    const next = level.rooms[neighbor];
    const side = sides[sides[dir].opposite];
    if (
      !next ||
      next.seen?.[side.y * 7 + side.x] ||
      next.features.some((f) => f.x === side.x && f.y === side.y)
    )
      return false;
  }
  level.rooms[id] = room;
  for (const [dir, neighbor] of Object.entries(room.exits)) {
    const next = level.rooms[neighbor],
      back = sides[dir].opposite,
      side = sides[back];
    next.exits[back] = id;
    next.passages[back] = room.passages[dir];
    next.tiles[side.y * 7 + side.x] = next.beds[side.y * 7 + side.x] = 'passage';
  }
  return true;
}
function addUnseenShaft(dungeon, depth, placement, missingRoomDepth) {
  const [id, x, y] = placement;
  for (const d of [depth, depth + 1]) {
    const r = dungeon.levels[d].rooms[id];
    if (!r && d !== missingRoomDepth) return;
    if (r && (r.seen?.[y * 7 + x] || r.features.some((f) => f.x === x && f.y === y))) return;
  }
  if (missingRoomDepth && !addUnseenRoom(dungeon, missingRoomDepth, id)) return;
  linkFloors(dungeon, depth, ...placement);
}

function restoreDeepRoutes(dungeon) {
  if (dungeon.deepRoutesRevision) return;
  // Keep established stairs and the former ninth-floor bedroom exactly where
  // the traveller remembers them. Unseen ordinary towers can use their wall.
  for (const [depth, room, x, y] of [
    [2, 1, 4, 1],
    [3, 2, 1, 2],
    [5, 0, 1, 3],
    [7, 5, 5, 4],
    [11, 5, 2, 4],
  ]) {
    const stairs = FLOORS[depth].down.find((d) => d[3] === 'stairs');
    restoreUnseenWay(dungeon, { depth, room, x, y }, 'stairsDown', stairs);
  }
  // New workshops open onto unused ground. Established ways keep working.
  for (const [depth, missingRoomDepth] of [
    [2, 2],
    [5, 6],
    [7, 8],
    [9, null],
  ]) {
    const newWay = FLOORS[depth].down.find((p) => (depth === 2 ? p[3] === 'root' : p[4]?.hatch));
    addUnseenShaft(dungeon, depth, newWay, missingRoomDepth);
  }
  const oldRoot = dungeon.levels[2].rooms[5].features.find((f) => f.way === 'root' && f.kind === 'hole');
  if (oldRoot && dungeon.levels[2].rooms[7]?.features.some((f) => f.way === 'root')) {
    const workshop = dungeon.levels[2].rooms[5],
      underneath = roomAt(dungeon, oldRoot.to);
    const foot = underneath.features.find(
      (f) => f.way === 'root' && f.x === oldRoot.to.x && f.y === oldRoot.to.y,
    );
    const unused =
      !workshop.seen?.some(Boolean) && !underneath.seen?.some(Boolean) && !oldRoot.gear && !foot?.gear;
    if (foot && unused) {
      delete oldRoot.way;
      delete foot.way;
      oldRoot.hatch = foot.hatch = { shut: true };
    }
  }
  const pool = dungeon.levels[8].rooms[1],
    lake = dungeon.levels[8].rooms[4];
  if (!pool.seen?.some(Boolean) && !lake.seen?.some(Boolean) && pool.passages.s?.kind === 'open') {
    for (const [r, dir] of [
      [pool, 's'],
      [lake, 'n'],
    ]) {
      const s = sides[dir];
      r.passages[dir].kind = 'secret';
      r.passages[dir].closed = true;
      r.tiles[s.y * 7 + s.x] = r.beds[s.y * 7 + s.x] = 'wall';
    }
  }
  const sandHole = FLOORS[3].down.find(([room, , , way]) => room === 0 && way === 'hole');
  restoreUnseenWay(dungeon, { depth: 3, room: 0, x: 3, y: 5 }, 'hole', sandHole);
  for (const level of dungeon.levels.slice(2)) {
    for (const room of Object.values(level.rooms)) {
      if (room.wall === 'straight') room.style = 'tiled';
    }
  }
  dungeon.deepRoutesRevision = 1;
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
export function hasGoldenKey(items) {
  return items.some((stored) => {
    const it = stored.item ?? stored;
    return it.key === 'goldenKey' || it.key === 'key' || it.name === 'golden key' ||
      it.kind === 'golden key' || (Array.isArray(it.contents) && hasGoldenKey(it.contents));
  });
}
// The blade works from the square beside the growth. Keep the ordinary tap
// free for walking, and use the star's familiar choices when two cuts are in reach.
export function thornCuts(g, target) {
  const blade = g.items.find(it => it.slot === 'hand');
  if (!blade || (blade.wear ?? 0) >= 3 || !(blade.blade ?? goods[blade.name]?.blade)) return [];
  const level = g.dungeon.levels[g.depth];
  const room = level.rooms[g.room];
  const cuttingWear = blade.name === 'machete' ? 0.05 : blade.name.endsWith('sickle') ? 0.03 : 0;
  const cuts = [];
  for (const [dx, dy] of [[0, 0], ...NEIGHBOURS]) {
    const x = g.x + dx, y = g.y + dy;
    if (target && (x !== target.x || y !== target.y)) continue;
    if (cutsCorner(room.tiles, g.x, g.y, dx, dy)) continue;
    const kind = cuttableThorns(room, x, y, level);
    if (!kind) continue;
    const at = { x, y };
    cuts.push({
      label: kind + ' · ' + directionFrom(g, at),
      at,
      ground: { x, y, kind, key: 'cut', label: 'cut thorns' },
      color: 'deep-green',
      run: () => ({
        turns: cuttingWear ? 2 : 6,
        effort: 'work',
        complete() {
          if (blade.slot !== 'hand' || (blade.wear ?? 0) >= 3 || !cutThorns(room, x, y, level)) return;
          g.logLine('you cut back the thorns');
          if (cuttingWear) {
            g.cuttingRng ??= makeRng((g.seed ^ 0xc071) >>> 0);
            if (chance(g.cuttingRng, cuttingWear)) {
              blade.wear = (blade.wear ?? 0) + 1;
              if (blade.wear === 3) g.logLine(TEXT.log.breaks(blade.name, TEXT.condition.broken), 'bad');
            }
          }
        },
      }),
    });
  }
  return cuts;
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
    if (pass.kind === 'great door') continue;
    const s = sides[dir];
    const at = { x: s.x, y: s.y };
    if (!pass.closed) {
      if (pass.kind === 'door' || pass.kind === 'bars') {
        offer(pass.kind === 'door' ? 'shut door' : 'lower bars', at, () => {
          pass.closed = g.dungeon.levels[g.depth].rooms[room.exits[dir]].passages[s.opposite].closed = true;
          if (pass.kind === 'bars') soundAt(g.dungeon.levels[g.depth], room.id);
          return { turns: pass.kind === 'door' ? 1 : 3, effort: 'work' };
        });
      }
      continue;
    }
    if (pass.kind === 'secret') {
      const pick = g.items.find((item) => item.name === 'pickaxe' && item.slot === 'hand' && item.wear !== 3);
      if (!pick) continue;
      offer('dig through wall', at, () => {
        const other = g.dungeon.levels[g.depth].rooms[room.exits[dir]],
          reverse = other.passages[s.opposite],
          back = sides[s.opposite];
        const dug = pass.dug ?? 0,
          paid = pass.digPaid ?? 0;
        // A thin wall takes ten turns and four energy. A tired or interrupted
        // traveller can return to the cut already made in this same wall.
        const cost = Math.min(4 - paid, g.energy);
        const end = Math.floor(((paid + cost) * 10) / 4),
          turns = end - dug;
        if (turns <= 0) {
          g.logLine('spent');
          return 0;
        }
        const finish = () => {
          if (!pass.closed) return;
          pass.closed = reverse.closed = false;
          pass.kind = reverse.kind = 'open';
          room.tiles[s.y * 7 + s.x] = room.beds[s.y * 7 + s.x] = 'passage';
          other.tiles[back.y * 7 + back.x] = other.beds[back.y * 7 + back.x] = 'passage';
          soundAt(g.dungeon.levels[g.depth], room.id);
          g.logLine('a passage opens');
        };
        return {
          turns,
          effort: 'work',
          effortTurns: cost,
          stopped: 'stone chips away',
          progress() {
            const next = (pass.dug ?? 0) + 1;
            pass.dug = reverse.dug = next;
            if (next - dug <= cost) pass.digPaid = reverse.digPaid = (pass.digPaid ?? 0) + 1;
            if (next === 10) finish();
          },
          complete() {
            if (end === 10) finish();
            else g.logLine('stone chips away');
          },
        };
      });
      continue;
    }
    if (pass.kind === 'golden door' && !hasGoldenKey(g.items))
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
      if (pass.kind === 'bars' || pass.kind === 'rubble') soundAt(g.dungeon.levels[g.depth], room.id);
      if (other.kind === 'sealed cavern' && !other.unsealed) {
        other.unsealed = true;
        other.gas['dead air'] = 4;
      }
      if (pass.kind === 'golden door' && !usesLegacyRules(g)) return { turns: 1, effort: 'wait' };
      return { turns: pass.kind === 'door' ? 1 : 3, effort: 'work' };
    });
  }
  for (const f of room.features) {
    if (f.kind === 'crystal')
      offer('break crystal', f, () => {
        if (!room.features.includes(f)) return 0;
        room.features.splice(room.features.indexOf(f), 1);
        room.lights = room.lights.filter((l) => l.kind !== 'crystal' || l.x !== f.x || l.y !== f.y);
        const received = receiveLove(g, f.love);
        room.tiles[f.y * 7 + f.x] = 'shards';
        room.beds[f.y * 7 + f.x] = 'shards';
        g.logLine(received ? 'love +' + received : 'the crystal breaks. no love reaches you');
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
        if (f.kind === 'sluice') soundAt(g.dungeon.levels[g.depth], room.id);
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
  const oldCut = usesPreFormat21Rules(g);
  if (!oldCut) {
    const cuts = thornCuts(g, target);
    if (cuts.length === 1) result.push({ ...cuts[0], label: 'cut thorns' });
    if (cuts.length > 1) result.push({
      label: 'cut thorns', color: 'deep-green', run: () => ({ page: { id: 'cutThorns' } }),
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
      if (oldCut && (held.wear ?? 0) < 3 && /sword|knife|dagger|axe|machete|sickle|hatchet/.test(held.name))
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
