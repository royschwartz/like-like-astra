// The first encounter keeps the original song and its distinction between listening, waking
// the toad yourself, and meeting it already awake and peacefully feeding.
import { CONFIG } from '../src/config.js';
import { TEXT } from '../src/text.js';
import { los } from '../src/fov.js';
import { int, pick, chance } from '../src/rng.js';
import { takeItem } from './resources-carry.js';
import { materials } from './resources-matter.js';
import { distance, free } from './life-space.js';

const at = (a, b) => a.x === b.x && a.y === b.y;
const tile = (room, p) => room.tiles[p.y * 7 + p.x];
const worms = (room) => room.stocks?.find((stock) => stock.name === 'worms');
const purple = 'purplish grass';
const words = TEXT.toadEsoteric;
const action = (label, run, color) => ({ label, run, kind: 'action', color });

export function firstEncounter(g, animal, { strike, back }) {
  const p = g.page;
  if (animal.species !== 1 || (animal.state !== 'sleeping' && !p.heard)) return null;
  const heard = p.heard ?? 0;
  const passages = [];
  const paragraph = (lines, look) => passages.push(lines.map((text) => ({ text, look })));
  const verse = (i) => paragraph(words.verses[i], 'close');
  paragraph([TEXT.readout.title.toad], 'title');
  if (heard === 0) {
    paragraph(words.opening);
  } else if (heard === 1) {
    paragraph([words.closer]);
    verse(0);
  } else if (heard === 2) {
    verse(1);
    paragraph([TEXT.toad.stirs]);
  } else if (heard === 3) {
    paragraph([TEXT.toad.growls]);
    verse(2);
  } else {
    for (const line of animal.friend ? TEXT.toad.wakes.slice(0, 1) : TEXT.toad.wakes) paragraph([line]);
  }
  const options = [];
  if (heard < 4) {
    options.push(
      action(TEXT.toad.options.listen, () => {
        p.heard = heard + 1;
        p.cursor = 0;
        if (p.heard === 4) {
          animal.state = animal.friend ? 'awake' : 'hostile';
          animal.hostile = !animal.friend;
          animal.awakeAt = g.dungeon.levels[g.depth].lifeTurn;
          if (animal.hostile) g.mood = Math.max(0.55, g.mood);
        }
      }),
      action(words.attack, strike),
    );
  }
  options.push({ label: TEXT.menu.back, kind: 'back', assumed: true, run: back });
  return {
    event: {
      id: 'toad',
      now: 0,
      cursor: p.cursor ?? 0,
      out: heard === 4,
      options,
      lines: passages.flatMap((lines, passage) =>
        lines.map((line) => ({ ...line, passage, title: line.look === 'title' })),
      ),
    },
    options,
  };
}

export function toadReadout(room, e) {
  const read = TEXT.readout;
  let name = read.who.toad;
  if (e.vigour) name = read.modified(read.modifier[e.vigour < 0 ? 'weakened' : 'grown'], name);
  if (e.hp < e.maxHp) name = read.modified(read.modifier.wounded, name);
  const doing =
    e.state === 'sleeping' ? 'sleeping' : e.hostile ? 'hostile' : e.state === 'eating' ? 'eating' : 'awake';
  const ground = tile(room, e);
  return [name, doing, ground === 'floor' ? 'dirt' : ground].join(', ');
}

export function firstGroundActions(g, target, visibleHostile) {
  if (g.depth !== 1 || (target && !at(target, g))) return [];
  const room = g.dungeon.levels[1].rooms[g.room];
  const ground = tile(room, g);
  if (ground === 'grass' || ground === 'glowing grass') {
    if (g.inspectedGrass?.[ground]) return [];
    return [
      action(
        TEXT.context.inspect,
        () => ({
          turns: 1,
          effort: 'observe',
          complete() {
            (g.inspectedGrass ??= {})[ground] = true;
            g.logLine(ground === 'glowing grass' ? TEXT.inspect.glowing : 'soft grass', 'observe');
          },
        }),
        CONFIG.abilityColors.inspect,
      ),
    ];
  }
  const stock = worms(room);
  if (ground !== purple || !stock) return [];
  const condition = () => (stock.count > 0 ? 'struggles' : 'still');
  const options = [];
  if (room.toldWorms !== condition()) {
    options.push(
      action(
        TEXT.context.inspect,
        () => ({
          turns: 1,
          effort: 'observe',
          complete() {
            room.toldWorms = condition();
            g.logLine(TEXT.inspect.purple[room.toldWorms], 'observe');
            if (!g.knowsWorms) g.logLine(TEXT.inspect.purple.gained, 'good');
            g.knowsWorms = true;
          },
        }),
        CONFIG.abilityColors.inspect,
      ),
    );
  }
  if (g.knowsWorms && (stock.count > 0 || room.toldWorms !== 'still') && !visibleHostile()) {
    options.push(
      action(
        TEXT.menu.dig,
        () => ({
          turns: CONFIG.digTurns,
          effort: 'dig',
          effortTurns: 1,
          quiet: true,
          stopped: TEXT.log.digStopped,
          complete() {
            room.toldWorms = condition();
            if (!stock.count) {
              g.logLine(TEXT.log.digNothing);
              return;
            }
            stock.count--;
            const it = { ...materials.worms };
            if (!takeItem(g, it, () => TEXT.log.digFound)) {
              // A dig leaves its catch in this opening, including when another helping lies there.
              room.features.push({ kind: 'item', name: it.name, item: it, x: g.x, y: g.y });
              g.logLine(TEXT.log.digFound, 'good');
              g.logLine(TEXT.log.handsFull);
            }
          },
        }),
        CONFIG.abilityColors.dig,
      ),
    );
  }
  return options;
}

// The toad's own day. The same worms can go into a pocket, be left for the toad,
// or stay under the grass. Its better and worse meals change the animal you encounter.
export function toadDay(g, e, level, moveNear, setVigour, acceptMeal) {
  const room = level.rooms[e.room];
  const home = level.rooms[e.home.room];
  const t = level.lifeTurn;
  const life = CONFIG.life;
  if (e.roamUntil > t) {
    e.state = 'roaming';
    if (!e.goal || (e.room === e.goal.room && at(e, e.goal))) {
      const rooms = Object.entries(home.exits)
        .filter(([dir]) => !home.passages?.[dir]?.closed)
        .map(([, id]) => id);
      const dest =
        rooms.length && chance(level.lifeRng, life.away) ? level.rooms[pick(level.lifeRng, rooms)] : home;
      const spots = [];
      for (let y = 1; y <= 5; y++)
        for (let x = 1; x <= 5; x++)
          if (free(g, e, level.depth, dest, x, y)) spots.push({ room: dest.id, x, y });
      e.goal = spots.length ? pick(level.lifeRng, spots) : null;
    }
    if (e.goal && chance(level.lifeRng, life.stroll)) moveNear(g, e, level, e.goal);
    return;
  }
  if (e.roamUntil) {
    if ((room === home && at(e, e.home)) || t >= e.roamUntil + life.lost) {
      e.state = 'sleeping';
      e.awakeAt = e.nextMeal;
      e.roamUntil = 0;
      e.goal = null;
    } else {
      e.state = 'returning';
      moveNear(g, e, level, e.home);
    }
    return;
  }
  if (t < e.nextMeal) {
    e.state = 'awake';
    return;
  }
  const endMeal = () => {
    if (e.ate >= life.gorge) setVigour(e, e.vigour + 1);
    else if (e.ate < life.fill) setVigour(e, e.vigour - 1);
    else if (e.vigour < 0) setVigour(e, e.vigour + 1);
    e.ate = 0;
    e.kept = 0;
    e.nextMeal = t + int(level.lifeRng, ...life.hungryEvery);
    e.roamUntil = t + int(level.lifeRng, ...life.roam);
    e.state = 'roaming';
  };
  const approach = (spot) => {
    e.state = 'foraging';
    if (moveNear(g, e, level, spot)) e.kept = 0;
    else if ((e.kept = (e.kept ?? 0) + 1) >= life.lost) endMeal();
  };
  if (room !== home) {
    approach(e.home);
    return;
  }
  const offered = room.features
    .filter((f) => f.kind === 'item' && f.item?.kind === 'small' && tile(room, f) === purple)
    .sort((a, b) => distance(e, a) - distance(e, b))[0];
  if (offered && e.ate < life.gorge) {
    if (!at(e, offered)) {
      approach(offered);
      return;
    }
    if (offered.item.laidByPlayer && g.room === e.room && los(room.tiles, e.x, e.y, g.x, g.y))
      acceptMeal(g, e);
    room.features.splice(room.features.indexOf(offered), 1);
  } else if (e.ate >= life.fill) {
    endMeal();
    return;
  } else if (tile(room, e) !== purple) {
    const patches = room.tiles
      .flatMap((kind, i) => (kind === purple ? [{ x: i % 7, y: Math.floor(i / 7) }] : []))
      .filter((p) => free(g, e, level.depth, room, p.x, p.y))
      .sort((a, b) => distance(e, a) - distance(e, b));
    if (patches.length) approach(patches[0]);
    else endMeal();
    return;
  } else {
    const stock = worms(room);
    if (stock?.count > 0) stock.count--;
    else {
      const i = e.y * 7 + e.x;
      room.tiles[i] = 'dirt';
      (room.grazedGrass ??= []).push({ i, back: t + CONFIG.grass.back });
      const plant = room.stocks?.find((s) => s.name === purple);
      if (plant?.count > 0) plant.count--;
    }
  }
  e.state = 'eating';
  e.kept = 0;
  e.ate++;
}

export function regrowGrass(level) {
  const home = level.rooms[level.animals.find((e) => e.species === 1)?.home.room];
  if (!home?.grazedGrass?.length || !level.healthy) return;
  home.grazedGrass = home.grazedGrass.filter(({ i, back }) => {
    if (level.lifeTurn < back) return true;
    if (home.tiles[i] === 'dirt') home.tiles[i] = purple;
    return false;
  });
}
