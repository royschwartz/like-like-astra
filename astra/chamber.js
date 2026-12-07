import { backTo, TOP_FLOOR } from '../src/gen.js';
import { TEXT } from '../src/text.js';
import { collectGround } from './resources-carry.js';

// The original bedroom, before anything moves. The chest faces west into the
// room. A belt and pocketed pants let the player choose what to take downstairs.
export function chamber(entry) {
  const tiles = Array.from({ length: 49 }, (_, i) =>
    i < 7 || i >= 42 || i % 7 === 0 || i % 7 === 6 ? 'wall' : 'floor',
  );
  const { bed, chest, hole, lanterns } = TOP_FLOOR;
  const features = [
    { kind: 'bed', ...structuredClone(bed) },
    { kind: 'chest', ...structuredClone(chest), x: 5, y: 2, back: 'e' },
    {
      kind: 'closet',
      x: 3,
      y: 1,
      back: 'n',
      items: [
        { key: 'stainedShirt' },
        { key: 'rope', yards: 6, uses: 8 },
        { key: 'pants', pockets: 3, origin: 'chamber' },
        { key: 'belt' },
      ],
    },
    { kind: 'hole', x: hole.x, y: hole.y, out: { ...hole.out }, to: { ...entry } },
  ];
  const room = {
    id: 0,
    depth: 0,
    kind: 'chamber',
    style: 'tiled',
    tiles,
    features,
    exits: {},
    passages: {},
    lanterns,
    lights: lanterns.map((p) => ({ ...p, radius: 5 })),
  };
  return { depth: 0, rooms: { 0: room }, animals: [] };
}

// The rope brings you out on the lip, so the ring is still in sight. The
// chest and closet move; an old save may also predate the stored lip.
export function chamberLedge(room, hole) {
  const { x, y } = hole;
  const candidates = [
    hole.out ?? TOP_FLOOR.hole.out,
    { x, y: y - 1 },
    { x: x + 1, y },
    { x, y: y + 1 },
    { x: x - 1, y },
  ];
  return candidates.find(
    (p) =>
      room.tiles[p.y * 7 + p.x] === 'floor' &&
      !room.features.some(
        (f) => f.x === p.x && f.y === p.y && ['bed', 'closet', 'chest', 'hole'].includes(f.kind),
      ),
  );
}

export function restoreChamberLedge(g) {
  if (g.depth !== 0) return;
  const room = g.dungeon.levels[0].rooms[g.room];
  const here = room.features.filter((f) => f.x === g.x && f.y === g.y);
  const hole = here.find((f) => f.kind === 'hole');
  if (!hole || here.some((f) => f.kind === 'bridge')) return;
  const ledge = chamberLedge(room, hole);
  if (ledge) Object.assign(g, ledge, { going: null });
}

export function furnitureActions(g, room, target) {
  if (g.depth !== 0) return [];
  const options = [];
  for (const f of room.features) {
    if (!['chest', 'closet'].includes(f.kind) || (target && (target.x !== f.x || target.y !== f.y))) continue;
    const dx = f.x - g.x,
      dy = f.y - g.y;
    if (Math.abs(dx) + Math.abs(dy) !== 1) continue;
    for (const push of [false, true]) {
      const x = push ? f.x + dx : g.x - dx;
      const y = push ? f.y + dy : g.y - dy;
      const box = push ? { x, y } : g;
      if (
        room.tiles[box.y * 7 + box.x] !== 'floor' ||
        room.features.some((p) => p.x === box.x && p.y === box.y && p.kind !== 'hole')
      )
        continue;
      if (
        !push &&
        (room.tiles[y * 7 + x] !== 'floor' ||
          room.features.some(
            (p) => p.x === x && p.y === y && ['bed', 'closet', 'chest', 'hole'].includes(p.kind),
          ))
      )
        continue;
      const verb = push ? 'push' : 'pull';
      const name = TEXT.readout.who[f.kind];
      options.push({
        label: TEXT.ability[verb](name),
        at: f,
        color: 'red',
        run() {
          if (g.energy < 2) {
            g.logLine(TEXT.log.spent);
            return 0;
          }
          const previous = { x: f.x, y: f.y };
          Object.assign(f, push ? { x, y } : { x: g.x, y: g.y });
          const uncoversHole = room.features.some(
            (p) => p.kind === 'hole' && p.x === previous.x && p.y === previous.y,
          );
          if (!push || !uncoversHole) Object.assign(g, push ? previous : { x, y });
          backTo({ t: room.tiles }, f);
          g.logLine(TEXT.log[verb](name));
          collectGround(g);
          return { turns: 1, effort: 'push' };
        },
      });
    }
  }
  return options;
}
