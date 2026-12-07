// A divination places one sign for each room in its actual position on the
// three-by-three floor. Its fields are plain data so a gaze can be saved.
import { bodies } from './life-space.js';
import { animalName } from './life-watch.js';

const directions = { n: 'north', e: 'east', s: 'south', w: 'west' };
const places = [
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
const signs = {
  stairsDown: ['stairs down', '>'],
  stairsUp: ['stairs up', '<'],
  hole: ['hole', 'o'],
  ceiling: ['opening overhead', '^'],
  bed: ['bed', '='],
  healingMachine: ['healing machine', '+'],
  squeezer: ['squeezer', '&'],
  refrigerator: ['refrigerator', '%'],
  computer: ['computer', '#'],
};

function terrain(room) {
  const features = room.features
    .filter((f) => signs[f.kind])
    .sort((a, b) => Number(a.kind === 'ceiling') - Number(b.kind === 'ceiling'));
  const fixtures = [
    ...new Set(features.map((f) => (f.hatch?.shut ? 'closed hatch' : (f.way ?? signs[f.kind][0])))),
  ];
  const water = [...new Set(room.tiles.filter((tile) => /water|stream/.test(tile)))];
  const gas = Object.entries(room.gas ?? {})
    .filter(([, n]) => n > 0)
    .map(([name]) => name);
  const burning = room.tiles.some((tile) => ['fire', 'burning water', 'embers'].includes(tile));
  const paths = Object.entries(room.exits).map(([dir]) => {
    const passage = room.passages[dir];
    return directions[dir] + (passage.closed ? ' · closed' : '');
  });
  return {
    glyph: features.length
      ? signs[features[0].kind][1]
      : burning
        ? '*'
        : water.length
          ? '~'
          : gas.length
            ? ':'
            : '·',
    lines: [room.kind, ...fixtures, ...water, ...(burning ? ['fire'] : []), ...gas, ...paths],
    exits: Object.fromEntries(
      Object.entries(room.passages).map(([dir, p]) => [dir, p.closed ? 'shut' : 'open']),
    ),
  };
}

function population(g, depth, room, clouded) {
  const life = clouded ? [] : bodies(g, depth, room.id);
  const lines = life.map((e) => {
    const name = e.kind === 'lord' ? (e.known ? e.name : e.seenAs) : animalName(g, e);
    const regard = e.friend ? 'friendly' : e.hostile ? 'hostile' : 'neutral';
    return [name, e.state, regard].filter(Boolean).join(' · ');
  });
  return { glyph: life.length ? String(life.length) : '·', lines: lines.length ? lines : ['no movement'] };
}

export function survey(g, name) {
  const vertical = name === 'vertical gaze';
  const depths = vertical ? [g.depth - 1, g.depth, g.depth + 1] : [g.depth];
  return depths
    .filter((d) => g.dungeon.levels[d])
    .map((depth) => {
      const level = g.dungeon.levels[depth];
      return {
        depth,
        cells: Object.values(level.rooms).map((room) => {
          const place = places[room.id];
          const reference = vertical && g.depth === depth;
          let contents;
          if (reference) contents = { glyph: '·', lines: [] };
          else if (name === 'plan of the ground') contents = terrain(room);
          else
            contents = population(g, depth, room, vertical ? g.magic.verticalClouded : g.magic.livingClouded);
          if (name === 'plan of the ground' && g.magic.falseRoom === room.id)
            contents = { glyph: '~', lines: ['deep water'] };
          return { id: room.id, place, reference, ...contents };
        }),
      };
    });
}

export function surveyReport(g, name) {
  if (name === 'vertical gaze' && !g.magic.verticalPlan && Array.isArray(g.magic.vertical)) {
    // Before the spatial plan existed, the spell saved only its written snapshot.
    return { title: 'the ' + name, lines: g.magic.vertical };
  }
  const plan = name === 'vertical gaze' ? (g.magic.verticalPlan ?? survey(g, name)) : survey(g, name);
  const warnings =
    name === 'vertical gaze' && !g.magic.verticalClouded
      ? g.lords.filter((l) => l.jump?.depth === g.depth && l.depth !== g.depth).map((l) => l.jump.room)
      : [];
  return { title: 'the ' + name, plan, warnings };
}

export function planPage(g, report, to) {
  const lines = [],
    options = [];
  report.plan.forEach(({ depth, cells }, index) => {
    const part = index + 1;
    lines.push({ text: 'level ' + depth, passage: part });
    for (const cell of cells) {
      const here = g.depth === depth && g.room === cell.id;
      const warning = depth === g.depth && report.warnings?.includes(cell.id);
      const chamber = depth === 0 && cells.length === 1;
      const label = 'level ' + depth + ' · ' + (chamber ? 'chamber' : cell.place);
      const details = [
        ...(here ? ['you are here'] : []),
        ...(warning ? ['something is coming'] : []),
        ...cell.lines,
      ];
      const choice = to(label, { id: 'report', report: { title: label, lines: details } });
      options.push({
        ...choice,
        part,
        roomIndex: chamber ? 4 : cell.id,
        glyph: warning ? '!' : here ? '@' : cell.glyph,
        current: here,
        exits: cell.exits,
      });
    }
  });
  return { lines, options };
}
