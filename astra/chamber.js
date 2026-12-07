import { TOP_FLOOR } from '../src/gen.js';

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
        { key: 'pants', pockets: 2 },
        { key: 'belt' },
      ],
    },
    { kind: 'hole', x: hole.x, y: hole.y, to: { ...entry } },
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
      if (
        room.tiles[y * 7 + x] !== 'floor' ||
        room.features.some((p) => p.x === x && p.y === y && p.kind !== 'hole')
      )
        continue;
      options.push({
        label: push ? 'push' : 'pull',
        at: f,
        color: 'red',
        run() {
          if (g.energy < 2) {
            g.logLine('spent');
            return 0;
          }
          const previous = { x: f.x, y: f.y };
          Object.assign(f, push ? { x, y } : { x: g.x, y: g.y });
          Object.assign(g, push ? previous : { x, y });
          for (const [dir, sx, sy] of [
            ['n', 0, -1],
            ['s', 0, 1],
            ['w', -1, 0],
            ['e', 1, 0],
          ]) {
            if (room.tiles[(f.y + sy) * 7 + f.x + sx] === 'wall') {
              f.back = dir;
              break;
            }
          }
          return { turns: 1, effort: 'push' };
        },
      });
    }
  }
  return options;
}
