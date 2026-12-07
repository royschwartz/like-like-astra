import { NEIGHBOURS } from '../src/path.js';
import { chance, pick } from '../src/rng.js';
import { bandOf, KINDS } from './world-kinds.js';

export const sides = {
  n: { dx: 0, dy: -1, x: 3, y: 0, opposite: 's' },
  e: { dx: 1, dy: 0, x: 6, y: 3, opposite: 'w' },
  s: { dx: 0, dy: 1, x: 3, y: 6, opposite: 'n' },
  w: { dx: -1, dy: 0, x: 0, y: 3, opposite: 'e' },
};
export function terrainAt(room, x, y) {
  return x >= 0 && x < 7 && y >= 0 && y < 7 ? (room?.tiles[y * 7 + x] ?? 'wall') : 'wall';
}
const waters = {
  'shallow water': 1,
  'deep water': 2,
  'under water': 3,
  'cold water': 2,
  'foul water': 2,
  'hot water': 1,
  'strong water': 1,
  'black water': 1,
  'burning water': 1,
  'running water': 1,
};
export const waterDepthAt = (room, x, y) => waters[terrainAt(room, x, y)] ?? 0;
const fuels = {
  straw: 3,
  web: 1,
  grass: 6,
  'glowing grass': 6,
  'purplish grass': 6,
  thorns: 12,
  brambles: 12,
  roots: 20,
  seedlings: 4,
  nest: 10,
};
const gases = {
  'dead air': [40, 'heavy'],
  fume: [20, 'heavy'],
  smoke: [10, 'light'],
  steam: [5, 'light'],
  'marsh air': [60, 'light'],
  dust: [30, 'level'],
};
export function environmentAt(room, x, y, diagonalThorns = true) {
  const i = y * 7 + x,
    terrain = terrainAt(room, x, y);
  const activeGas = Object.entries(room.gas)
    .sort((a, b) => b[1] - a[1])
    .find(([kind, n]) => {
      const weight = gases[kind]?.[1] ?? 'level';
      return (
        n > 0 &&
        (n >= 4 || weight === 'level' || (weight === 'light' ? room.heights[i] === 2 : room.heights[i] === 0))
      );
    });
  const sharp = (ground) => ground === 'thorns' || ground === 'brambles';
  const nextToThorns = NEIGHBOURS.some(([dx, dy]) => {
    if (dx && dy && !diagonalThorns) return false;
    if (diagonalThorns && (x + dx < 0 || x + dx > 6 || y + dy < 0 || y + dy > 6)) return false;
    const ground = terrainAt(room, x + dx, y + dy);
    return (
      sharp(ground) ||
      (ground === 'wall' && room.wall === 'thorny' && !room.cutWall.includes((y + dy) * 7 + x + dx))
    );
  });
  return {
    terrain,
    water: waters[terrain] ?? 0,
    fire: terrain === 'fire' || terrain === 'burning water' || terrain === 'embers',
    thorns: sharp(terrain) ? 0.5 : nextToThorns ? 0.25 : 0,
    gas: activeGas?.[0] ?? null,
    thick: (activeGas?.[1] ?? 0) >= 4,
    soft: ['sand', 'villi', 'glowing villi', 'deep water', 'mud', 'nest'].includes(terrain),
  };
}

const interior = Array.from({ length: 25 }, (_, i) => ({ x: (i % 5) + 1, y: Math.floor(i / 5) + 1 }));
// One glyph corresponds to one of the author's terrain squares in world-levels.
const groundKey = {
  '#': 'wall',
  d: 'dirt',
  g: 'grass',
  G: 'glowing grass',
  P: 'purplish grass',
  '~': 'shallow water',
  '=': 'deep water',
  r: 'running water',
  u: 'under water',
  v: 'foul water',
  x: 'strong water',
  o: 'black water',
  i: 'ice',
  t: 'thorns',
  b: 'brambles',
  k: 'rock',
  s: 'straw',
  a: 'ash',
  h: 'embers',
  f: 'fire',
  n: 'nest',
  '*': 'shards',
};

export function buildGround(room, layout, lit, depth) {
  const record = KINDS[room.kind];
  const rows = layout.split('/');
  if (!record || rows.length !== 5 || rows.some((row) => row.length !== 5))
    throw Error('invalid room ' + room.kind);
  room.ground = record.ground;
  room.color = record.color;
  room.variable = record.variable;
  room.wall =
    depth >= 11 || ['echo', 'luminous cave'].includes(room.kind)
      ? 'crystalline'
      : ['painful path', 'wild prison'].includes(room.kind)
        ? 'thorny'
        : room.ground === 'tile'
          ? 'straight'
          : ['falls', 'young river', 'dark mirror'].includes(room.kind)
            ? 'winding'
            : 'cave';
  if (room.wall === 'straight') room.style = 'tiled';
  room.cutWall = [];
  room.lights = [];
  room.gas = {};
  room.fire = {};
  room.features = [];
  room.tiles = Array(49).fill('wall');
  room.heights = Array(49).fill(1);
  for (const { x, y } of interior) {
    const mark = rows[y - 1][x - 1],
      i = y * 7 + x;
    room.tiles[i] = mark === '.' ? room.ground : groundKey[mark];
    if (!room.tiles[i]) throw Error('unknown terrain ' + mark);
    if (waters[room.tiles[i]] || room.variable === 'dead air') room.heights[i] = 0;
    if (['embers', 'fire', 'burning water'].includes(room.tiles[i])) room.fire[i] = -1;
  }
  for (const key of Object.keys(room.exits)) {
    const s = sides[key];
    if (room.passages[key].kind !== 'secret') room.tiles[s.y * 7 + s.x] = 'passage';
  }
  room.beds = room.tiles.map((t) => (waters[t] ? 'rock' : t));
  if (lit) room.lights.push({ kind: 'lantern', x: 0, y: 2, radius: 4.5 });
  if (lit && room.kind === 'lantern room')
    room.lights.push(
      { kind: 'lantern', x: 4, y: 0, radius: 4.5 },
      { kind: 'lantern', x: 6, y: 4, radius: 4.5 },
    );
  if (room.kind === 'room of light') room.lights.push({ kind: 'temple', x: 3, y: 2, radius: 3.5 });
  if (room.variable === 'dead air') room.gas['dead air'] = 5;
  if (room.variable === 'rift') room.gas[depth < 8 ? 'fume' : 'dead air'] = 2;
  if (room.variable === 'marsh air') room.gas['marsh air'] = 3;
  if (room.variable === 'foul water' || room.variable === 'strong water') room.gas.fume = 2;
}

export function addFeature(room, kind, x, y, props = {}) {
  if (room.features.some((f) => f.x === x && f.y === y))
    throw Error('occupied ' + room.kind + ' ' + x + ',' + y + ' for ' + kind);
  if (terrainAt(room, x, y) === 'wall') throw Error('fixture in wall ' + room.kind + ' ' + kind);
  const f = { kind, x, y, ...props };
  room.features.push(f);
  // An opening in the ceiling hangs over the ground. Water, thorns, fire
  // and soft earth below it are precisely what a fall can land in.
  if (kind === 'ceiling') return f;
  const i = y * 7 + x;
  room.heights[i] = 1;
  if (waters[room.tiles[i]] || room.fire[i] || room.tiles[i] === 'brambles' || room.tiles[i] === 'thorns') {
    room.tiles[i] = room.ground === 'tile' ? 'tile' : 'rock';
    room.beds[i] = room.tiles[i];
    delete room.fire[i];
  }
  if (kind === 'sluice') room.sluice = f;
  if (kind === 'drain') room.drain = f;
  if (kind === 'crystal' || kind === 'computer')
    room.lights.push({ x, y, radius: kind === 'crystal' ? 1 : 1.5, kind });
  return f;
}

export function lightGround(room, x, y) {
  const i = y * 7 + x,
    t = terrainAt(room, x, y);
  if (t === 'black water') {
    room.tiles[i] = 'burning water';
    room.fire[i] = -1;
    return true;
  }
  if (!fuels[t] || room.gas['dead air'] >= 4) return false;
  room.fire[i] = fuels[t];
  room.tiles[i] = 'fire';
  return true;
}
const THORN_REGROWTH = 250; // One day on this depth.

function passageMouths(level, room, index) {
  const dir = Object.keys(room.exits).find(d => sides[d].y * 7 + sides[d].x === index);
  if (!dir) return null;
  const far = level.rooms[room.exits[dir]];
  const back = sides[dir].opposite;
  const ends = [room.passages[dir], far?.passages[back]].filter(Boolean);
  const otherIndex = sides[back].y * 7 + sides[back].x;
  return {
    to: room.exits[dir],
    intact: ends.length === 2 && far.exits[back] === room.id &&
      room.tiles[index] === 'passage' && far.tiles[otherIndex] === 'passage',
    ends,
  };
}

export function cuttableThorns(room, x, y, level) {
  if (x < 0 || x > 6 || y < 0 || y > 6) return null;
  const i = y * 7 + x;
  const ground = terrainAt(room, x, y);
  if (ground === 'thorns' || ground === 'brambles') return ground;
  if (ground === 'wall' && room.wall === 'thorny' && !room.cutWall.includes(i)) return 'thorny wall';
  if (level && ground === 'passage') {
    const gap = passageMouths(level, room, i);
    if (gap?.intact && gap.ends.every(p => p.kind === 'thorns')) return 'thorn passage';
  }
  return null;
}

export function cutThorns(room, x, y, level) {
  const kind = cuttableThorns(room, x, y, level);
  if (!kind) return false;
  const i = y * 7 + x;
  const due = level && level.elapsed + THORN_REGROWTH;
  let to;
  if (kind === 'thorny wall') {
    room.cutWall.push(i);
  } else if (kind === 'thorn passage') {
    const gap = passageMouths(level, room, i);
    to = gap.to;
    // The two ends can be distinct objects in an old save. Mark the existing
    // mouths so replacing either one with a new passage cancels regrowth.
    for (const pass of gap.ends) {
      pass.kind = 'open';
      pass.thornRegrowAt = due;
    }
  } else room.tiles[i] = room.beds[i] = 'dirt';
  if (level) (level.thornCuts ??= []).push({ room: room.id, index: i, kind, due, to });
  return true;
}

function regrowThorns(level) {
  const cuts = level.thornCuts;
  if (!cuts) return;
  while (cuts.length && cuts[0].due <= level.elapsed) {
    const { room: id, index, kind, due, to } = cuts.shift();
    const room = level.rooms[id];
    if (!room) continue;
    if (kind === 'thorn passage') {
      const gap = passageMouths(level, room, index);
      if (!gap || gap.to !== to) continue;
      const grows = gap.intact && gap.ends.every(p =>
        p.thornRegrowAt === due && p.kind === 'open' && !p.closed && !p.flood);
      for (const pass of gap.ends) {
        if (grows) pass.kind = 'thorns';
        if (pass.thornRegrowAt === due) delete pass.thornRegrowAt;
      }
    } else if (kind === 'thorny wall') {
      if (room.wall === 'thorny' && room.tiles[index] === 'wall' && !room.fire[index]) {
        room.cutWall = room.cutWall.filter(i => i !== index);
      }
    } else if (room.tiles[index] === 'dirt' && room.beds[index] === 'dirt' && !room.fire[index]) {
      room.tiles[index] = room.beds[index] = kind;
    }
  }
  if (!cuts.length) delete level.thornCuts;
}
// A local machinery noise wakes an animal without giving it a grudge. A
// collapse travels the whole level, including into a closed bedroom.
export function soundAt(level, roomId, great = false) {
  for (const animal of level.animals ?? []) {
    if (animal.hp > 0 && animal.state === 'sleeping' && (animal.room === roomId || great))
      animal.awakeAt = Math.min(animal.awakeAt, level.lifeTurn + 1);
  }
}

function addGas(room, kind, n) {
  room.gas[kind] = Math.min(8, (room.gas[kind] ?? 0) + n);
}
function tickFire(room, rng) {
  const fires = Object.entries(room.fire);
  if (!fires.length) return;
  for (const [index, left] of fires) {
    const i = Number(index);
    if (left > 0 && (--room.fire[index] === 0 || room.gas['dead air'] >= 4)) {
      delete room.fire[index];
      room.tiles[i] = 'ash';
      room.beds[i] = 'ash';
      continue;
    }
    for (const { dx, dy } of Object.values(sides)) {
      const x = (i % 7) + dx,
        y = Math.floor(i / 7) + dy;
      if (chance(rng, 0.28)) lightGround(room, x, y);
    }
  }
}
function waterSquares(room, rise) {
  return interior.filter(({ x, y }) => {
    const i = y * 7 + x;
    return (
      room.heights[i] <= 1 &&
      terrainAt(room, x, y) !== 'wall' &&
      !room.features.some((f) => f.kind !== 'ceiling' && !f.releasedInWater && f.x === x && f.y === y) &&
      (rise ? !waters[room.tiles[i]] : waters[room.tiles[i]])
    );
  });
}
function changeWater(room, rng, rise, eligible = waterSquares(room, rise)) {
  if (!eligible.length) return false;
  const p = pick(rng, eligible),
    i = p.y * 7 + p.x;
  if (rise) {
    if (room.fire[i]) {
      delete room.fire[i];
      addGas(room, 'steam', 1);
    }
    room.tiles[i] = 'shallow water';
    room.heights[i] = 0;
  } else room.tiles[i] = room.beds[i];
  return true;
}
// A flooded passage has a low sill. Two measures of water seal it. Its
// two mouths can share one saved object or be separate in an older game.
function changePassageWater(level, room, rise) {
  for (const [dir, passage] of Object.entries(room.passages)) {
    if (passage.kind !== 'flooded' && passage.flood == null) continue;
    const back = level.rooms[room.exits[dir]].passages[sides[dir].opposite];
    const water = Math.min(2, Math.max(0, (passage.flood ?? 2) + (rise ? 1 : -1)));
    passage.flood = back.flood = water;
    passage.kind = back.kind = water ? 'flooded' : 'open';
  }
}
function carriesAir(passage) {
  if (!passage || passage.kind === 'great door' || passage.kind === 'flooded') return false;
  return !passage.closed || ['bars', 'rubble', 'secret'].includes(passage.kind);
}

// Work from one snapshot of each source. A puff may reach a sleeping level
// through a shaft, but nothing else there moves until the player visits.
function moveGas(level, dungeon) {
  const transfers = [];
  const transfer = (room, kind, to) => transfers.push({ room, kind, to });
  for (const [a, b] of level.draught) {
    const room = level.rooms[a],
      dir = Object.keys(room.exits).find((d) => room.exits[d] === b);
    if (b != null && !carriesAir(room.passages[dir])) continue;
    for (const [kind, n] of Object.entries(room.gas))
      if (n > 0 && gases[kind]?.[1] !== 'heavy') transfer(room, kind, level.rooms[b]);
  }
  for (const room of Object.values(level.rooms)) {
    for (const [kind, n] of Object.entries(room.gas)) {
      const weight = gases[kind]?.[1];
      if (!n || weight === 'level') continue;
      if (dungeon)
        for (const f of room.features) {
          if (
            !f.to ||
            f.to.depth < 1 ||
            f.hatch?.shut ||
            !['hole', 'ceiling', 'stairsUp', 'stairsDown'].includes(f.kind)
          )
            continue;
          if (f.to.depth > level.depth ? weight !== 'heavy' : weight !== 'light') continue;
          const next = dungeon.levels[f.to.depth].rooms[f.to.room];
          if ((next.gas[kind] ?? 0) < n) transfer(room, kind, next);
        }
      if (weight === 'heavy' && n >= 4)
        for (const [dir, id] of Object.entries(room.exits)) {
          const next = level.rooms[id];
          if (carriesAir(room.passages[dir]) && (next.gas[kind] ?? 0) <= n - 2) transfer(room, kind, next);
        }
    }
  }
  for (const { room, kind, to } of transfers) {
    if (!room.gas[kind] || (to?.gas[kind] ?? 0) >= 8) continue;
    --room.gas[kind];
    if (to) addGas(to, kind, 1);
    if (room.gas[kind] === 0) delete room.gas[kind];
  }
}

export function stepEnvironment(level, dungeon) {
  const turn = ++level.elapsed,
    rng = level.environmentRng;
  for (const room of Object.values(level.rooms)) {
    for (const root of room.features) {
      if (root.way !== 'root' || !room.fire[root.y * 7 + root.x] || !dungeon) continue;
      delete root.way;
      const other = dungeon.levels[root.to.depth].rooms[root.to.room].features.find(
        (f) => f.x === root.to.x && f.y === root.to.y && f.way === 'root',
      );
      if (other) delete other.way;
    }
    tickFire(room, rng);
    if (turn % 5 !== 0) continue;
    for (const [kind, amount] of Object.entries(room.gas)) {
      if (amount > 0 && turn % (gases[kind]?.[0] ?? 20) === 0) room.gas[kind]--;
      if (room.gas[kind] === 0) delete room.gas[kind];
    }
    const n = Object.keys(room.fire).length;
    if (n) addGas(room, 'smoke', Math.ceil(n / 3));
    if (n && room.gas['marsh air']) {
      const thick = room.gas['marsh air'] >= 4;
      delete room.gas['marsh air'];
      if (thick) for (const p of interior) lightGround(room, p.x, p.y);
    }
    if (room.variable === 'marsh air' && turn % 30 === 0) addGas(room, 'marsh air', 1);
    if (room.variable === 'dead air' && turn % 20 === 0) addGas(room, 'dead air', 1);
    if (room.variable === 'hot water') addGas(room, 'steam', 1);
    if (room.variable === 'rift' && !room.riftStopped && turn % 60 === 0)
      addGas(
        room,
        level.depth < 4 ? 'marsh air' : level.depth < 8 ? 'fume' : 'dead air',
        [2, 4, 6, 6][bandOf(level.depth)],
      );
    if (room.variable === 'spring' && turn % (level.depth <= 3 ? 200 : 50) === 0)
      changeWater(room, rng, true);
    if (room.drain?.open && turn % 10 === 0) {
      // The sill still holds water after the room's ground has emptied.
      changeWater(room, rng, false);
      changePassageWater(level, room, false);
    }
    if (room.sluice?.open && turn % 10 === 0) {
      const target = level.rooms[room.sluice.outlet];
      if (target && target.kind !== 'throne room') {
        const space = waterSquares(target, true);
        if (space.length && changeWater(room, rng, false)) {
          changeWater(target, rng, true, space);
          changePassageWater(level, room, false);
          changePassageWater(level, target, true);
        }
      }
    }
  }
  regrowThorns(level);
  if (turn % 5 === 0) moveGas(level, dungeon);
}
