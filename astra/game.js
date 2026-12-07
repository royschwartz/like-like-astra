// Astra uses the esoteric game's input, event pages, art and phone renderer.
// Its dungeon and rules live here, with only the active depth advancing.
import { TEXT } from '../src/text.js';
import { wakingPage } from '../src/game.js';
import { STEP } from '../src/gen.js';
import { makeRng, deriveSeed, chance } from '../src/rng.js';
import { stepsFrom, walkDown, isStep } from '../src/path.js';
import { aimActions, flight, release } from './missiles.js';
import { affect } from './resources-body.js';
import { chamber, furnitureActions } from './chamber.js';
import {
  makeDungeon,
  passageDestination,
  environmentAt,
  environmentActions,
  stepEnvironment,
} from './world.js';
import { entitiesAt, populateLife, tickLife, lifeActions, observeEntity, strike } from './life.js';
import {
  initBody,
  populateResources,
  attributes,
  resourceActions,
  inventoryActions,
  weaponInHand,
  tickBody,
  status,
  stepTime,
  wound,
  revivalCost,
  describeItem,
  balks,
  observedDetails,
} from './resources.js';
import {
  near,
  at,
  roomOf,
  featureAt,
  enter,
  travelActions,
  bridgeActions,
  blastAction,
  tickFuse,
} from './travel.js';
import { obstacles, rememberRoom, mapCells, vision, squareDescription, fixtureBlocks } from './map.js';

const inside = (p) =>
  p && Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.x < 7 && p.y >= 0 && p.y < 7;
const pos = (g) => ({ depth: g.depth, room: g.room, x: g.x, y: g.y });
const directionAt = (x, y) => (x === 0 ? 'w' : x === 6 ? 'e' : y === 0 ? 'n' : y === 6 ? 's' : null);
const proper = (f) =>
  f.name ??
  { throneDoor: 'great door', stairsDown: 'stairs', stairsUp: 'stairs', ceiling: 'hole' }[f.kind] ??
  f.kind;
const colourOf = (a) =>
  (
    a.color ??
    (/strike|push|cut|break/.test(a.label)
      ? 'red'
      : /take|wear|carry/.test(a.label)
        ? 'light-yellow'
        : 'light-blue')
  ).replaceAll(' ', '-');
const button = (label, run, more = {}) => ({ label, run, ...more });

// Keep the one method outside the saved world. IndexedDB preserves the shared
// references between animals, room lists, both ends of a rope, and open pages.
export function attachLog(g) {
  g.logLine = function (text, kind = 'plain') {
    if (!text) return;
    const id = this.nextLogId++;
    const prior = this.log.at(-1);
    const count = prior?.text === text ? (this.log.pop().count ?? 1) + 1 : 1;
    this.log.push({ id, text, kind, turn: this.turn, actionId: id, count });
    if (this.log.length > 80) this.log.shift();
    this.fresh = id;
  };
  return g;
}

export function newGame({ seed = Date.now() >>> 0, opening = true, fullscreen = false } = {}) {
  const dungeon = makeDungeon(seed);
  dungeon.levels[0] = chamber(dungeon.entry);
  const g = {
    seed,
    rng: makeRng(seed),
    dungeon,
    depth: 0,
    room: 0,
    x: 1,
    y: 2,
    turn: 0,
    hp: 10,
    maxHp: 10,
    love: 10,
    energy: 8,
    mood: 0,
    items: [],
    crowns: [false, false, false],
    bed: { depth: 0, room: 0, x: 1, y: 2 },
    log: [],
    nextLogId: 1,
    fresh: 1,
    page: opening ? { id: 'waking', stage: 'lines' } : null,
    stack: [],
    going: null,
    fullscreen: fullscreen ? false : null,
    ended: null,
    selfUntil: -1,
    row: [],
  };
  attachLog(g);
  initBody(g);
  populateLife(g);
  populateResources(g);
  rememberRoom(g);
  return g;
}

function show(g, page, nested = false) {
  if (nested && g.page) g.stack.push(g.page);
  else g.stack = [];
  g.page = { ...page, cursor: 0 };
  g.going = null;
}
function back(g) {
  g.page = g.stack.pop() ?? null;
}
function close(g) {
  g.stack = [];
  g.page = null;
}

function restart(g) {
  const fresh = newGame({ seed: deriveSeed(g.seed), fullscreen: g.fullscreen !== null });
  const previousFullscreen = g.fullscreen;
  // The browser holds the same object for the lifetime of the tab.
  for (const key of Object.keys(g)) delete g[key];
  Object.assign(g, fresh, { fullscreen: previousFullscreen });
}
function onDeath(g) {
  close(g);
  g.going = null;
  if (g.love === 0) {
    g.ended = 'lost';
    show(g, { id: 'ending' });
    return;
  }
  g.love = Math.max(0, g.love - revivalCost(g));
  g.hp = Math.min(3, g.maxHp);
  g.energy = Math.max(3, g.energy);
  g.mood = Math.max(0.75, g.mood);
  for (const injury of g.injuries || []) injury.bleeding = false;
  g.bleeding = 0;
  enter(g, g.bed);
  g.logLine('awake', 'story');
}

function hazards(g, effort) {
  if (!g.depth) return;
  const room = roomOf(g),
    h = environmentAt(room, g.x, g.y);
  const bridge = room.features.some((f) => f.kind === 'bridge' && at(f, g));
  if (!bridge && h.fire && !status(g, 'fireproof')) {
    g.hp--;
    g.mood = Math.max(0.55, g.mood);
  }
  const mask = g.items.some((i) => i.slot === 'worn' && /mask/.test(i.name) && i.wear < 3);
  const afloat = status(g, 'solid water') || g.items.some((i) => i.slot === 'worn' && i.name === 'life vest');
  if (!bridge && h.water && !afloat) affect(g, 'wet', 20);
  if (h.thick && h.gas === 'fume' && !mask && !status(g, 'holding breath')) affect(g, 'poisoned', 30);
  if (
    ((!bridge && h.water >= 3 && !afloat) ||
      (h.thick && (h.gas === 'dead air' || (h.gas === 'smoke' && !mask)))) &&
    !status(g, 'holding breath')
  ) {
    if (g.energy >= 1) g.energy--;
    else g.hp--;
  }
  if ((effort === 'move' || effort === 'hardStep') && !bridge && h.thorns && chance(g.rng, h.thorns)) {
    g.hp--;
    wound(g, 'scratch', 1);
  }
}
function spend(g, result, events) {
  const {
    turns = 0,
    effort = 'work',
    effortTurns = Infinity,
    complete,
  } = typeof result === 'number' ? { turns: result } : result || {};
  const start = pos(g);
  let completed = true;
  for (let i = 0; i < turns; i++) {
    const health = g.hp;
    g.turn++;
    tickBody(g, i < effortTurns ? effort : 'idle');
    result?.progress?.();
    if (g.depth > 0) stepEnvironment(g.dungeon.levels[g.depth], g.dungeon);
    tickLife(g);
    hazards(g, effort);
    tickFuse(g);
    g.mood = Math.max(0, g.mood - 0.002);
    if (g.hp <= 0) {
      onDeath(g);
      events.push({ type: 'death' });
      completed = false;
      break;
    }
    if (g.hp < health) {
      g.mood = Math.min(1, Math.max(g.mood, 0.3) + (health - g.hp) * 0.05);
      events.push({ type: 'attack', by: 'animal', hit: true, x: g.x, y: g.y });
      g.going = null;
      if (turns > 1) {
        completed = false;
        break;
      }
    }
    if (start.depth !== g.depth || start.room !== g.room || !at(g, start)) {
      completed = false;
      break;
    }
  }
  if (completed) complete?.();
  if (g.hp <= 0 && !g.ended) {
    onDeath(g);
    events.push({ type: 'death' });
  }
  if (start.depth !== g.depth && !events.some((e) => e.type === 'death')) {
    g.stack = [];
    events.push({ type: g.depth > start.depth ? 'descend' : 'ascend' });
  }
}
function exposed(g, target) {
  const room = roomOf(g);
  return (
    room.features.find((f) => f.kind === 'hole' && at(f, target)) &&
    room.features.some((f) => (f.kind === 'closet' || f.kind === 'chest') && at(f, target))
  );
}
function localActions(g, target) {
  const room = roomOf(g);
  return [
    ...travelActions(g, target),
    ...bridgeActions(g, target),
    ...furnitureActions(g, room, target),
    ...environmentActions(g, target),
    ...resourceActions(g, target),
    ...lifeActions(g, target),
    ...(!target ? blastAction(g) : []),
    ...(!target && (g.hp < g.maxHp || g.energy < 4) && !(room.animals ?? []).some((e) => e.hp > 0 && e.hostile)
      ? [button('rest', () => ({ turns: 10, effort: 'rest' }), { color: 'flesh' })]
      : []),
  ].filter((a) => !a.at || ((!target || at(a.at, target)) && !(a.at.kind === 'hole' && exposed(g, a.at))));
}
function attackChoice(g, e) {
  return button(
    'strike',
    () => {
      if (balks(g, e, e)) return { turns: 1, effort: 'wait' };
      if (g.energy < 1) {
        g.logLine('spent');
        return 0;
      }
      const hp = e.hp;
      strike(g, e, weaponInHand(g));
      return {
        turns: 1,
        effort: 'attack',
        effect: { type: e.hp <= 0 ? 'kill' : 'attack', x: e.x, y: e.y, by: 'player', hit: e.hp < hp },
      };
    },
    { color: 'red' },
  );
}
function interact(g, x, y) {
  const target = { x, y },
    e = entitiesAt(g, x, y)[0];
  if (e) {
    observeEntity(g, e);
    show(g, { id: 'entity', target, entity: e });
  } else {
    const f = featureAt(roomOf(g), target);
    if (f?.kind === 'closet' || f?.kind === 'chest') f.open = true;
    show(g, { id: 'feature', target });
  }
}
function pageContent(g) {
  const p = g.page,
    room = roomOf(g);
  let title = '',
    lines = [],
    options = [],
    id = 'astra-' + p.id;
  const to = (label, page) =>
    button(label, () => {
      show(g, page, true);
      return 0;
    });
  const ret = button(
    'back',
    () => {
      back(g);
      return 0;
    },
    { assumed: true },
  );
  if (p.id === 'waking') {
    const w = TEXT.waking,
      raw = wakingPage(p.stage, p.tried);
    const next = (stage) => {
      g.page = { id: 'waking', stage };
    };
    const rise = () => {
      close(g);
      g.logLine(w.stumble, 'story');
    };
    if (p.stage === 'open' || p.stage === 'heavy')
      options = [
        p.stage === 'open' ? button(w.rise, () => next('heavy')) : button(w.riseUp, rise),
        button(w.sleep, () => next('dream')),
      ];
    if (p.stage === 'awake') options = [button(w.riseUp, rise)];
    if (p.stage === 'dream')
      options = ['escape', 'fight', 'accept'].map((k) =>
        button(w[k], () => {
          g.page = { id: 'waking', stage: 'figure', tried: k };
        }),
      );
    const event = {
      ...raw,
      options,
      lines: raw.passages.flatMap((part, n) =>
        part.map((line) => ({
          ...line,
          text: line.look === 'version' ? line.text + ' · astra' : line.text,
          passage: n,
        })),
      ),
    };
    return { event, options };
  }
  switch (p.id) {
    case 'report':
      title = p.report.title;
      lines = p.report.lines;
      break;
    case 'abilities':
      title = 'abilities';
      options = localActions(g).map((action) => ({ ...action, color: colourOf(action) }));
      break;
    case 'inventory':
      title = 'inventory';
      if (!g.items.length) lines = [TEXT.menu.nothing];
      options = g.items.map((it) => ({
        ...to(it.name, { id: 'item', item: it }),
        kind: 'item',
        place: it.slot,
      }));
      break;
    case 'item': {
      const it = p.item;
      title = it.name;
      lines = describeItem(g, it);
      options = g.items.includes(it) ? [...aimActions(g, it), ...inventoryActions(g, it)] : [];
      break;
    }
    case 'attributes':
      title = 'attributes';
      lines = attributes(g);
      lines.push('level ' + g.depth + ' · ' + room.kind);
      break;
    case 'sense':
      title = room.kind;
      lines = room.senseLines ?? [];
      if (g.depth === 0) lines = Object.values(TEXT.sense.room.top);
      if (room.kind === 'soft grass')
        lines = [room.kind, TEXT.sense.room.first.smell, TEXT.sense.room.first.feel];
      if (!lines.length)
        lines = [
          ...new Set([
            room.wall && room.wall + ' walls',
            room.tendency || g.dungeon.levels[g.depth].tendencies?.[0],
            ...Object.keys(room.gas ?? {}).filter((k) => room.gas[k] > 0),
            ...room.features
              .filter((f) => ['sluice', 'bed', 'drain', 'rift', 'computer'].includes(f.kind))
              .map((f) => f.kind),
            ...room.tiles.filter((t) => !['floor', 'wall', 'passage', 'dirt'].includes(t)),
          ]),
        ]
          .filter(Boolean)
          .slice(0, 4);
      break;
    case 'feature': {
      const f = featureAt(room, p.target);
      title = squareDescription(g, p.target.x, p.target.y);
      options = localActions(g, p.target);
      if (f?.kind === 'throneDoor' || f?.kind === 'computer') {
        lines = g.lords.map(
          (l, i) => (l.met ? l.name : 'crown ' + (i + 1)) + ' · ' + (g.crowns[i] ? 'crowned' : 'empty'),
        );
        if (f.kind === 'computer' && g.crowns.every(Boolean))
          options.unshift(
            button('use computer', () => {
              g.ended = 'won';
              show(g, { id: 'ending' });
            }),
          );
      }
      if (f?.kind === 'bed' && !options.some((o) => o.label === 'sleep') && !lines.length)
        lines.push(g.awake < 300 ? 'rested' : 'awake');
      if (f?.items?.length === 0) lines.push('empty');
      if (f?.locked) lines.push(f.locked === true ? 'locked' : 'locked · ' + f.locked);
      if (f?.gear) lines.push(f.gear.name + ' · ' + (f.gear.uses ?? '∞'));
      break;
    }
    case 'entity':
      title = p.entity.kind === 'lord' && !p.entity.known ? p.entity.seenAs : p.entity.name;
      lines = [p.entity.state].filter(Boolean);
      if (entitiesAt(g, p.target.x, p.target.y).includes(p.entity))
        options = [...lifeActions(g, p.target), attackChoice(g, p.entity)];
      break;
    case 'options':
      id = 'options';
      title = 'menu';
      if (g.fullscreen !== null)
        options.push(
          button(g.fullscreen ? TEXT.menu.exitFullScreen || 'exit full screen' : TEXT.menu.fullScreen, () => ({
            screen: !g.fullscreen,
          })),
        );
      options.push(
        to(TEXT.menu.restart, { id: 'restart' }),
        button('return', () => {
          close(g);
        }),
      );
      break;
    case 'restart':
      title = 'restart';
      options = [button('restart', () => ({ restart: true }))];
      break;
    case 'ending':
      title = g.ended === 'won' ? 'three crowns' : 'game over';
      lines = g.ended === 'won' ? g.lords.map((l) => l.name) : [];
      options = [button('restart', () => ({ restart: true }))];
      break;
  }
  if (!['options', 'ending'].includes(p.id)) options.push(ret);
  const event = {
    id,
    cursor: p.cursor ?? 0,
    now: 0,
    options,
    lines: [{ text: title, passage: 0, title: true }, ...lines.map((text, i) => ({ text, passage: i + 1 }))],
  };
  return { event, options };
}
function runOption(g, option, events) {
  if (!option || option.disabled) return;
  const previous = g.page;
  const result = option.run();
  if (result?.effect) events.push(result.effect);
  if (result?.report) {
    show(g, { id: 'report', report: result.report }, true);
    return;
  }
  if (result?.restart) {
    restart(g);
    events.push({ type: 'restart' });
    return;
  }
  if (typeof result?.screen === 'boolean') {
    events.push({ type: 'fullscreen', on: result.screen });
    return;
  }
  const turns = typeof result === 'number' ? result : result?.turns;
  if (turns && previous === g.page) close(g);
  spend(g, result, events);
}

function route(g, target) {
  if (!inside(target)) return [];
  const room = roomOf(g),
    index = target.y * 7 + target.x,
    shown = vision(g);
  const physical = obstacles(room);
  // Only occupied squares the player can actually see affect a proposed route.
  // On unseen ground, plan to the edge of sight and check again after each step.
  const known = physical.map((t, i) => {
    if (shown[i]) return t;
    if (room.seen?.[i]) return room.memory?.[i]?.obstacle ? 'chest' : room.tiles[i];
    const x = i % 7,
      y = Math.floor(i / 7);
    return (x === 0 || x === 6 || y === 0 || y === 6) && x !== 3 && y !== 3 ? 'wall' : 'floor';
  });
  if (
    known[index] === 'wall' &&
    shown[index] &&
    !room.lights?.some((l) => at(l, target)) &&
    !(room.wall === 'thorny' && !room.cutWall.includes(index))
  )
    return [];
  const dist = stepsFrom(known, [index], (i) => {
    if (i === g.y * 7 + g.x) return true;
    if (['wall', 'bed', 'closet', 'chest'].includes(known[i])) return false;
    return !shown[i] || !entitiesAt(g, i % 7, Math.floor(i / 7)).some((e) => e.kind !== 'apparition');
  });
  const path = walkDown(known, dist, g.x, g.y, target.x, target.y) || [];
  const firstUnknown = path.findIndex((p) => !room.seen?.[p.y * 7 + p.x] && !shown[p.y * 7 + p.x]);
  return firstUnknown < 0 ? path : path.slice(0, firstUnknown + 1);
}
function cross(g, edge, dir, events) {
  const dest = passageDestination(g.dungeon, { ...pos(g), ...edge }, dir, g.crowns.filter(Boolean).length);
  if (!dest) {
    interact(g, edge.x, edge.y);
    return;
  }
  const passage = roomOf(g).passages[dir];
  enter(g, dest);
  events.push({ type: 'room', dir });
  const submerged = passage.kind === 'flooded' && !status(g, 'solid water') &&
    !g.items.some(it => it.slot === 'worn' && it.name === 'life vest');
  if (submerged) {
    affect(g, 'wet', 60);
    if (!status(g, 'holding breath')) g.energy = Math.max(0, g.energy - 1);
  }
  if (passage.kind === 'thorns' && chance(g.rng, 0.25)) {
    wound(g, 'scratch', 1);
    g.hp--;
  }
  spend(g, { turns: submerged ? 2 : 1, effort: submerged ? 'hardStep' : 'move' }, events);
}
function move(g, target, events, explicit = false) {
  const room = roomOf(g);
  if (!inside(target) || !near(g, target) || !isStep(obstacles(room), g.x, g.y, target.x, target.y))
    return false;
  const { x, y } = target,
    tile = room.tiles[y * 7 + x],
    f = featureAt(room, target),
    e = entitiesAt(g, x, y).find((o) => o.kind !== 'apparition');
  if (e) {
    if (e.hostile) runOption(g, attackChoice(g, e), events);
    else interact(g, x, y);
    return false;
  }
  const dir = directionAt(x, y);
  if (dir && room.exits[dir] != null && (tile === 'passage' || f?.kind === 'throneDoor')) {
    cross(g, target, dir, events);
    return false;
  }
  if (tile === 'wall') {
    if (environmentActions(g, target).length) interact(g, x, y);
    return false;
  }
  if (f && (explicit || fixtureBlocks(f))) {
    interact(g, x, y);
    return false;
  }
  if (balks(g, target, e)) {
    spend(g, { turns: 1, effort: 'observe' }, events);
    return false;
  }
  g.x = x;
  g.y = y;
  const water =
    g.depth > 0 &&
    !room.features.some((p) => p.kind === 'bridge' && at(p, target)) &&
    environmentAt(room, x, y).water &&
    !status(g, 'solid water') &&
    !g.items.some((it) => it.slot === 'worn' && it.name === 'life vest');
  spend(
    g,
    { turns: Math.max(water >= 2 ? 2 : 1, stepTime(g)), effort: water >= 2 ? 'hardStep' : 'move' },
    events,
  );
  return true;
}
function shortcuts(g) {
  const opts = localActions(g);
  const row = [];
  // Preserve offered actions in their places when adjacent objects change.
  const prior = g.row ?? [];
  for (const [i, key] of prior.entries()) {
    const a = opts.find((v) => v.label === key);
    if (a) row[i] = a;
  }
  for (const a of opts) {
    if (row.some((e) => e?.label === a.label)) continue;
    if (a.label === 'pull') row[0] = a;
    else if (a.label === 'push') row[1] = a;
    else if (!row[0]) row[0] = a;
    else if (!row[1]) row[1] = a;
  }
  return row;
}

export function act(g, a) {
  const events = [];
  if (!a || typeof a !== 'object') return events;
  if (a.type === 'fullscreen') {
    if (g.fullscreen !== null) g.fullscreen = !!a.on;
    return events;
  }
  if (a.type === 'look')
    return !g.page && inside(a)
      ? [{ type: 'look', x: a.x, y: a.y, path: g.aiming ? flight(g, a) : route(g, a) }]
      : [];
  if (a.type === 'stop') {
    g.going = null;
    return events;
  }
  if (a.type !== 'continue') g.going = null;
  if (g.aiming && a.type === 'travel' && inside(a)) {
    spend(g, release(g, a), events);
    rememberRoom(g);
    return events;
  }
  if (g.aiming && a.type !== 'observe') g.aiming = null;
  if (g.page) {
    const p = g.page,
      opts = pageContent(g).options;
    if (a.type === 'back' && !['ending', 'waking'].includes(p.id)) back(g);
    if (a.type === 'move' && opts.length)
      p.cursor = ((p.cursor || 0) + (['n', 'w'].includes(a.dir) ? -1 : 1) + opts.length) % opts.length;
    if (a.type === 'choose' || a.type === 'context')
      runOption(g, opts[a.type === 'choose' ? a.index : p.cursor || 0], events);
    if (a.type === 'next' && p.id === 'waking' && !opts.length) {
      const next = { lines: 'title', title: 'stir', stir: 'voice', voice: 'open', figure: 'awake' }[p.stage];
      if (next) g.page = { id: 'waking', stage: next };
    }
  } else {
    const room = roomOf(g);
    if (a.type === 'menu') {
      const id = { inv: 'inventory', act: 'abilities', psy: 'attributes', options: 'options', sys: 'options' }[
        a.id
      ];
      if (id) show(g, { id });
    }
    if (a.type === 'wait') spend(g, { turns: 1, effort: 'wait' }, events);
    if (a.type === 'context' || a.type === 'ability') {
      if (a.id === 'sense' && !room.sensed) {
        room.sensed = true;
        spend(g, { turns: 1, effort: 'observe' }, events);
        if (!g.page && !events.some((e) => e.type === 'death')) show(g, { id: 'sense' });
      } else {
        const opts = shortcuts(g);
        runOption(g, a.type === 'context' ? opts[0] : opts.find((o) => o?.label === a.id), events);
      }
    }
    if (a.type === 'observe' && inside(a) && vision(g)[a.y * 7 + a.x]) {
      const e = entitiesAt(g, a.x, a.y)[0],
        f = featureAt(room, a);
      if (at(g, a)) g.selfUntil = g.turn + 12;
      const base = at(g, a) ? 'you' : e ? observeEntity(g, e) : squareDescription(g, a.x, a.y);
      const detail = observedDetails(g, a, e, f);
      const line = detail ? [base, detail].join(', ') : base;
      g.logLine(line, 'observe');
      spend(g, { turns: 1, effort: 'observe' }, events);
      events.push({ type: 'observe', x: a.x, y: a.y });
    }
    if (a.type === 'move' && STEP[a.dir]) {
      const [dx, dy] = STEP[a.dir];
      move(g, { x: g.x + dx, y: g.y + dy }, events);
    }
    if (a.type === 'travel' || a.type === 'continue') {
      const target = a.type === 'continue' ? g.going : a;
      if (inside(target)) {
        if (at(g, target)) {
          g.going = null;
          show(g, { id: 'inventory' });
        } else {
          const path = route(g, target),
            step = path[0];
          if (step) {
            const there = at(step, target);
            g.going = there ? null : { x: target.x, y: target.y };
            if (!move(g, step, events, there)) g.going = null;
          } else g.going = null;
        }
      }
    }
  }
  rememberRoom(g);
  g.row = g.page ? [] : shortcuts(g).map((o) => o?.label);
  return events;
}

export function view(g) {
  const room = roomOf(g),
    opts = g.page ? [] : shortcuts(g);
  const event = g.page ? pageContent(g).event : null;
  if (event)
    event.options = event.options.map(({ label, kind = 'action', color, place, assumed, disabled }) => ({
      label,
      kind,
      color,
      place,
      assumed,
      disabled,
    }));
  return {
    seed: g.seed,
    depth: g.depth,
    turn: g.turn,
    going: !!g.going,
    aiming: !!g.aiming,
    look: 'dark',
    outlines: 0,
    player: { x: g.x, y: g.y },
    room: { id: room.id, key: room.key ?? g.depth * 11 + g.room, size: 7, style: room.style || null },
    cells: mapCells(g),
    stats: { bar: ['love', 'hp'], hp: g.hp, maxHp: g.maxHp, love: g.turn <= g.selfUntil ? g.love : null },
    mood: g.mood,
    context: { label: '' },
    abilities: opts.flatMap((a, place) =>
      a ? [{ id: a.label, label: a.label, color: colourOf(a), place }] : [],
    ),
    sense: !room.sensed && !g.page ? { id: 'sense', label: 'sense', color: 'violet' } : null,
    waitColor: 'light-blue',
    event,
    menu: null,
    inv: null,
    log: g.log,
    fresh: g.fresh,
  };
}
