// Astra uses the esoteric game's input, event pages, art and phone renderer.
// Its dungeon and rules live here, with only the active depth advancing.
import { CONFIG } from '../src/config.js';
import { TEXT } from '../src/text.js';
import { wakingPage, statusLines } from '../src/game.js';
import { STEP } from '../src/gen.js';
import { makeRng, deriveSeed, chance } from '../src/rng.js';
import { NEIGHBOURS, stepsFrom, walkDown, isStep } from '../src/path.js';
import { flight, release } from './missiles.js';
import { inventoryPage, storagePage, squeezerPage, gainedItem } from './inventory.js';
import { menuPage, menuSettings, hudStats, abilityColor, abilityRow, senseControl, waitColor } from './menu.js';
import { firstEncounter, firstGroundActions } from './life-first.js';
import { guideTradePage, lordPageLines, treeAtPassage, rootTollPage } from './life-domain.js';
import { animalName } from './life-watch.js';
import { creatureTarget } from './life-space.js';
import { sensedRoom, worthSensing, visibleCreatures, visibleHostile, observeSquare } from './perception.js';
import { collectGround, releaseOnStroke, thornExposure, wearingProtection } from './resources-carry.js';
import { affect } from './resources-body.js';
import { sides } from './world-environment.js';
import { setGearImmersion } from './resources-water.js';
import { cicadaSong } from './resources-conditions.js';
import { chamber, furnitureActions } from './chamber.js';
import { crownSlots } from './crowns.js';
import { planPage } from './plan.js';
import { spellPage, aimSpell, castingJob, readingJob, readingRefusal } from './resources-magic.js';
import {
  makeDungeon,
  passageDestination,
  environmentAt,
  environmentActions,
  thornCuts,
  stepEnvironment,
} from './world.js';
import { entitiesAt, populateLife, tickLife, lifeActions, observeEntity, strike } from './life.js';
import {
  initBody,
  populateResources,
  resourceActions,
  machineStatus,
  weaponInHand,
  tickBody,
  reportBreath,
  status,
  stepTime,
  tread,
  mustDance,
  danceStep,
  filtersAir,
  wound,
  revivalCost,
  balks,
  observedDetails,
  climbingCondition,
} from './resources.js';
import { usesOldClimbingRules, usesOldCreatureChoices, usesPreFormat11Rules, usesPreFormat20Rules } from './save-legacy.js';
import {
  near,
  at,
  abyssRim,
  roomOf,
  featureAt,
  enter,
  freeLanding,
  narrowLoad,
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
const button = (label, run, more = {}) => ({ label, run, ...more });

// Keep the one method outside the saved world. IndexedDB preserves the shared
// references between animals, room lists, both ends of a rope, and open pages.
export function attachLog(g) {
  g.logLine = function (text, kind = 'plain') {
    if (!text) return;
    const id = this.nextLogId++;
    const prior = this.log.at(-1);
    const count = prior?.text === text ? (this.log.pop().count ?? 1) + 1 : 1;
    const actionId = this.actionStart ?? id;
    this.log.push({ id, text, kind, turn: this.turn, actionId, count });
    if (this.log.length > 80) this.log.shift();
    this.fresh = id;
    // Only the latest two wrapped lines of an action light up together.
    // Earlier pickups remain in the scrolling log, including their item links.
    let lines = statusLines(text);
    for (let i = this.log.length - 2; lines < CONFIG.saysAtMost && i >= 0; i--) {
      const line = this.log[i];
      lines += statusLines(line.text);
      if (line.actionId !== actionId || lines > CONFIG.saysAtMost) break;
      this.fresh = line.id;
    }
    return this.log.at(-1);
  };
  return g;
}

export function newGame({ seed = Date.now() >>> 0, opening = true, fullscreen = false, look, outlines } = {}, rulesFrom) {
  const dungeon = makeDungeon(seed);
  dungeon.levels[0] = chamber(dungeon.entry);
  const g = {
    seed,
    ...menuSettings(look, outlines),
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
  populateResources(g, rulesFrom);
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
  const fresh = newGame({
    seed: deriveSeed(g.seed),
    fullscreen: g.fullscreen !== null,
    look: g.look,
    outlines: g.outlines,
  }, g);
  const previousFullscreen = g.fullscreen;
  // The browser holds the same object for the lifetime of the tab.
  for (const key of Object.keys(g)) delete g[key];
  Object.assign(g, fresh, { fullscreen: previousFullscreen });
}
function onDeath(g) {
  close(g);
  g.going = null;
  g.activity = null;
  g.logLine(TEXT.log.youDie, 'bad');
  g.breathless = false;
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
  enter(g, wakingPlace(g), false);
  g.logLine('you wake beside your bed', 'story');
}

function wakingPlace(g) {
  const place = g.bed;
  const room = g.dungeon.levels[place.depth].rooms[place.room];
  const bed = room.features.find(f => f.kind === 'bed');
  if (!bed) return place;
  const floor = obstacles(room);
  const there = { ...g, ...place };
  const open = ({ x, y }) => x > 0 && x < 6 && y > 0 && y < 6 &&
    !['wall', 'bed', 'chest', 'closet', 'hole'].includes(floor[y * 7 + x]) &&
    !entitiesAt(there, x, y).length;
  if (open(place)) return place;
  const squares = NEIGHBOURS.map(([dx, dy]) => ({ x: bed.x + dx, y: bed.y + dy }));
  const nearby = [{ x: bed.x, y: bed.y + 1 }, ...squares].find(open);
  return nearby ? { ...place, ...nearby } : place;
}

const wearsLifeVest = g => wearingProtection(g, it => it.name === 'life vest');

function hazards(g, effort, { diving, thornPassage }, firstTurn) {
  if (!g.depth) return;
  const oldThorns = usesPreFormat20Rules(g);
  const room = roomOf(g),
    h = environmentAt(room, g.x, g.y, !oldThorns);
  const bridge = room.features.some((f) => f.kind === 'bridge' && at(f, g));
  // Water can drain or change around a player who stayed still.
  const swimming = !bridge && h.water >= 2 && !status(g, 'solid water');
  if (!usesPreFormat11Rules(g) && swimming !== (g.immersedAt != null)) setGearImmersion(g, swimming);
  if (!bridge && h.fire && !status(g, 'fireproof')) {
    g.hp--;
    g.logLine('the fire burns you', 'bad');
    g.mood = Math.max(0.55, g.mood);
  }
  const mask = filtersAir(g);
  const afloat = status(g, 'solid water') || wearsLifeVest(g);
  if (!bridge && h.water && !afloat) affect(g, 'wet', 20);
  if (h.thick && h.gas === 'fume' && !mask && !status(g, 'holding breath')) {
    if (!status(g, 'poisoned')) g.logLine('the fumes catch in your throat', 'bad');
    affect(g, 'poisoned', 30);
  }
  if (
    (diving || (!bridge && h.water >= 3 && !afloat) ||
      (h.thick && (h.gas === 'dead air' || (h.gas === 'smoke' && !mask)))) &&
    !status(g, 'holding breath')
  ) {
    if (!g.breathless) g.logLine(diving || (h.water >= 3 && !bridge && !afloat) ? 'you are under water' : 'there is no air', 'bad');
    g.breathless = true;
    if (g.energy >= 1) g.energy--;
    else {
      g.hp--;
      g.logLine('you cannot breathe', 'bad');
    }
  } else g.breathless = false;
  if (effort !== 'move' && effort !== 'hardStep') return;
  if (!oldThorns && !firstTurn) return; // A slow step only brushes the thorns once.
  const chanceOfScratch = thornPassage ? 0.5 : bridge ? 0 : h.thorns;
  if (!chanceOfScratch) return;
  const catches = chance(g.rng, chanceOfScratch);
  const inThicket = thornPassage || h.terrain === 'thorns' || h.terrain === 'brambles';
  const place = oldThorns ? 'scratch' : thornExposure(g, inThicket);
  if (place && catches) {
    g.hp--;
    wound(g, oldThorns ? place : 'scratched ' + place, 1);
    g.logLine('the thorns cut you', 'bad');
  }
}
function spend(g, result, events) {
  let job = typeof result === 'number' ? { turns: result } : result || {};
  const dancing = job.turns > 0 && mustDance(g, job.effort, job.quiet);
  if (dancing) {
    const target = danceStep(g, job.effort, job.quiet);
    g.going = null;
    g.logLine(target ? 'your feet dance a step' : 'there is no room to dance');
    job = target ? footfall(g, target) : { turns: 1, effort: 'idle' };
  }
  const {
    turns = 0,
    effort = 'work',
    effortTurns = Infinity,
    complete,
  } = job;
  const start = pos(g);
  let completed = true;
  for (let i = 0; i < turns; i++) {
    const health = g.hp, energy = g.energy, mood = g.mood, firstEvent = events.length;
    g.turn++;
    tickBody(g, i < effortTurns ? effort : 'idle', i === 0 && job.floodedPassage);
    job.progress?.();
    if (g.depth > 0) stepEnvironment(g.dungeon.levels[g.depth], g.dungeon);
    tickLife(g, events);
    hazards(g, effort, job, i === 0);
    tickFuse(g);
    reportBreath(g, energy);
    g.mood = Math.max(0, g.mood - 0.002);
    if (g.hp > 0 && g.hp < health)
      g.mood = Math.min(1, Math.max(g.mood, 0.3) + (health - g.hp) * 0.05);
    if (g.mood > mood && cicadaSong(g) === 'singing')
      g.mood = mood + (g.mood - mood) / 2;
    if (g.hp <= 0) {
      onDeath(g);
      events.push({ type: 'death' });
      completed = false;
      break;
    }
    if (g.hp < health) {
      if (!events.slice(firstEvent).some(e => e.type === 'attack' && e.by === 'animal' && e.hit))
        events.push({ type: 'attack', by: 'animal', hit: true, x: g.x, y: g.y });
      g.going = null;
      if (turns > 1 || job.ongoing) {
        if (job.stopped) g.logLine(job.stopped);
        completed = false;
        break;
      }
    }
    if (job.interrupted?.() || (job.quiet && visibleHostile(g))) {
      if (job.stopped) g.logLine(job.stopped);
      completed = false;
      break;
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
  return completed && !dancing;
}
function exposed(g, target) {
  const room = roomOf(g);
  return (
    room.features.find((f) => f.kind === 'hole' && at(f, target)) &&
    room.features.some((f) => (f.kind === 'closet' || f.kind === 'chest') && at(f, target))
  );
}
export function localActions(g, target) {
  const room = roomOf(g);
  return [
    ...travelActions(g, target),
    ...bridgeActions(g, target),
    ...(!target ? furnitureActions(g, room) : []),
    ...environmentActions(g, target),
    ...firstGroundActions(g, target, () => visibleHostile(g)),
    ...resourceActions(g, target, { includeStorage: false, compactMachines: true, aimSpells: true }),
    ...lifeActions(g, target),
    ...(!target ? blastAction(g) : []),
    ...(!target && !g.illnesses?.dance && (g.hp < g.maxHp || g.energy < 4) && !visibleHostile(g)
      ? [button('rest', () => ({ turns: 10, effort: 'rest', quiet: true, stopped: TEXT.log.restStopped }), { color: 'flesh' })]
      : []),
  ].filter((a) => {
    if (!a.at) return true;
    return (!target || at(a.at, target)) && !(a.at.kind === 'hole' && exposed(g, a.at));
  });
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
    { color: 'red', ...(['animal', 'lord'].includes(e.kind) && { creature: creatureTarget(e, 'strike') }) },
  );
}
function interact(g, x, y) {
  const target = { x, y },
    e = entitiesAt(g, x, y)[0];
  if (e) {
    observeEntity(g, e, { opened: true });
    show(g, { id: 'entity', target, entity: e });
  } else {
    const f = featureAt(roomOf(g), target);
    if (f?.kind === 'closet' || f?.kind === 'chest') f.open = true;
    show(g, { id: 'feature', target });
  }
}
function senseRoom(g) {
  if (!worthSensing(g)) return 0;
  return { turns: 1, effort: 'observe', complete() {
    const sensed = sensedRoom(g);
    roomOf(g).sensedAs = JSON.stringify(sensed);
    show(g, { id: 'sense', sensed });
  } };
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
    { kind: 'back', assumed: true },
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
    case 'guideTrade':
      ({ title, lines, options } = guideTradePage(g, p));
      break;
    case 'roots':
      ({ title, lines, options } = rootTollPage(g, p.lord));
      break;
    case 'report':
      title = p.report.title;
      if (p.report.plan) {
        id = 'astra-plan';
        ({ lines, options } = planPage(g, p.report, to));
      } else lines = p.report.lines;
      break;
    case 'options':
    case 'attributes':
    case 'abilities':
    case 'stats': {
      const actions = p.id === 'abilities' ? localActions(g) : [];
      return menuPage(g, {
        actions,
        row: abilityRow(actions, g.row),
        sense: () => senseRoom(g),
        wait: () => ({ turns: 1, effort: 'wait' }),
        throwItems: () => show(g, { id: 'throw' }, true),
        close: () => close(g),
        back: () => back(g),
        open: (page) => show(g, page, true),
      });
    }
    case 'inventory':
    case 'item':
    case 'putIn':
    case 'throw':
      id = p.id;
      ({ title, lines, options } = inventoryPage(g, p, to, () => back(g)));
      break;
    case 'putBack':
      id = p.id;
      ({ title, lines, options } = storagePage(g, p, featureAt(room, p.target), to));
      break;
    case 'sense': {
      const sensed = p.sensed ?? sensedRoom(g);
      options = [ret];
      return { event: {
        id: 'sense', color: sensed.color, now: 0, cursor: 0, out: true, options,
        lines: sensed.lines.map((text, passage) => ({ text, passage })),
      }, options };
    }
    case 'cutThorns':
      title = 'cut thorns';
      options = thornCuts(g);
      break;
    case 'byHeart':
    case 'spell':
      ({ title, lines, options } = spellPage(g, p, to, () => back(g)));
      break;
    case 'hopper':
    case 'squeeze':
    case 'spout':
      ({ title, lines, options } = squeezerPage(g, p, to));
      break;
    case 'feature': {
      const f = p.remains ?? featureAt(room, p.target);
      title = squareDescription(g, p.target.x, p.target.y);
      options = localActions(g, p.target);
      if (f?.kind === 'hole') id = 'hole';
      if (Array.isArray(f?.items)) {
        const contents = storagePage(g, p, f, to);
        id = f.kind === 'chest' || f.kind === 'closet' ? f.kind : id;
        title = contents.title;
        lines = contents.lines;
        options = [...contents.options, ...options];
      }
      if (f) lines.push(...machineStatus(g, f));
      if (f?.kind === 'throneDoor' || f?.kind === 'computer') {
        lines = crownSlots(g);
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
      if (f?.locked) lines.push(f.locked === true ? 'locked' : 'locked · ' + f.locked);
      if (f?.gear && f.kind !== 'hole') {
        const state = usesOldClimbingRules(g) ? (f.gear.uses ?? '∞') : climbingCondition(f.gear);
        lines.push(f.gear.name + ' · ' + state);
      }
      if (f && !at(f, g) && near(f, g) && !fixtureBlocks(f) && !directionAt(f.x, f.y) &&
          (f.hatch?.shut || !['hole', 'stairsUp', 'stairsDown'].includes(f.kind))) {
        options.push(button('step here', () => ({ step: p.target })));
      }
      break;
    }
    case 'entity': {
      const present = entitiesAt(g, p.target.x, p.target.y).includes(p.entity);
      if (present || usesOldCreatureChoices(g)) {
        const encounter = firstEncounter(g, p.entity, { strike: attackChoice(g, p.entity).run, back: () => back(g) });
        if (encounter) return encounter;
      }
      title = entityName(g, p.entity);
      lines = p.entity.kind === 'lord' ? lordPageLines(g, p.entity) : [p.entity.state].filter(Boolean);
      if (present) options = [...lifeActions(g, p.target), attackChoice(g, p.entity)];
      break;
    }
    case 'restart':
      title = 'restart';
      options = [button('restart', () => ({ restart: true }))];
      break;
    case 'ending':
      title = g.ended === 'won' ? 'three crowns' : 'game over';
      lines = g.ended === 'won' ? crownSlots(g, true) : [];
      options = [button('restart', () => ({ restart: true }))];
      break;
  }
  if (p.id !== 'ending') options.push(ret);
  const event = {
    id,
    cursor: Math.min(p.cursor ?? 0, Math.max(0, options.length - 1)),
    out: options.length === 1 && options[0].assumed,
    now: 0,
    options,
    lines: [
      { text: title, passage: 0, title: true },
      ...lines.map((line, i) => ({ passage: i + 1, ...(typeof line === 'string' ? { text: line } : line) })),
    ],
  };
  return { event, options };
}
function stopActivity(g) {
  if (!g.activity) return;
  g.logLine(g.activity.kind === 'read' ? 'you stop reading' : 'the act breaks off');
  g.activity = null;
}

function continueActivity(g, events) {
  const task = g.activity;
  const reading = task.kind === 'read';
  if (reading) {
    const reason = readingRefusal(g, task.it) ?? (visibleHostile(g) ? 'you stop reading' : null);
    if (reason) {
      g.activity = null;
      g.logLine(reason);
      return;
    }
  }
  const job = reading ? readingJob(g, task) : castingJob(g, task);
  if (job.interrupted?.()) return stopActivity(g);
  const done = job.turns === 1;
  const continued = spend(g, { ...job, turns: 1, ongoing: true, complete: done ? job.complete : null }, events);
  if (!continued || done) g.activity = null;
  else if (!reading) task.left--;
}

function runOption(g, option, events, paced = false) {
  if (!option || option.disabled) return;
  const previous = g.page;
  const previousSlot = previous?.item?.slot;
  if (previous) delete previous.notice;
  const logBefore = g.nextLogId;
  const result = option.run();
  if (result?.step) {
    close(g);
    move(g, result.step, events);
    return;
  }
  if (result?.page) {
    show(g, result.page, true);
    return;
  }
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
  if (turns && previous === g.page && !option.keepPage) close(g);
  if (paced && result?.activity && turns > 1) {
    g.activity = result.activity;
    g.logLine(g.activity.kind === 'read' ? 'you begin to read' : 'you begin the ' + g.activity.name);
    continueActivity(g, events);
    return;
  }
  spend(g, result, events);
  // The map's log is covered by an item or fixture page. Show refusals
  // there too, so a repeated tap never appears to do nothing.
  if (previous && g.page === previous && g.nextLogId !== logBefore) {
    const last = g.log.at(-1);
    const movedItem = previous.id === 'item' && previous.item?.slot !== previousSlot;
    if (!movedItem && !last?.item && last?.text) previous.notice = last.text;
  }
}

function entityName(g, e) {
  if (e.species) return animalName(g, e);
  return e.known ? e.name : e.seenAs ?? e.name;
}

function planTravel(g, target) {
  if (!inside(target)) return { path: [], trail: [] };
  const room = roomOf(g),
    index = target.y * 7 + target.x,
    shown = vision(g);
  const physical = obstacles(room);
  // Only occupied squares the player can actually see affect a proposed route.
  // On unseen ground, plan to the edge of sight and check again after each step.
  const known = physical.map((t, i) => {
    if (shown[i]) return t;
    if (room.seen?.[i]) {
      const mark = room.memory?.[i];
      return mark?.base === 'hole' ? 'hole' : mark?.obstacle ? 'chest' : room.tiles[i];
    }
    const x = i % 7,
      y = Math.floor(i / 7);
    return (x === 0 || x === 6 || y === 0 || y === 6) && x !== 3 && y !== 3 ? 'wall' : 'floor';
  });
  const standing = g.y * 7 + g.x;
  const throughGround = (i) => {
    if (i === standing) return true;
    if (['wall', 'bed', 'closet', 'chest', 'hole', 'passage'].includes(known[i])) return false;
    return !(shown[i] && room.features.some(f => f.kind.startsWith('stairs') && f.y * 7 + f.x === i));
  };
  const blocker = i => shown[i] && entitiesAt(g, i % 7, Math.floor(i / 7)).find(e => e.kind !== 'apparition');
  const pass = i => i === standing || (throughGround(i) && !blocker(i));
  const side = directionAt(target.x, target.y);
  const plainWall = known[index] === 'wall' && room.passages[side]?.kind !== 'secret'
    && !room.lights?.some(l => at(l, target)) && !(room.wall === 'thorny' && !room.cutWall.includes(index));
  const rim = known[index] === 'hole' && (shown[index] || room.seen?.[index]) ? abyssRim(g, target) : null;
  const approach = rim ?? (plainWall ? NEIGHBOURS.map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy })).filter(inside) : null);
  const goals = approach ? approach.map(p => p.y * 7 + p.x).filter(throughGround) : [index];
  const pathWith = allowed => {
    const ends = approach ? goals.filter(allowed) : goals;
    return walkDown(known, stepsFrom(known, ends, allowed), g.x, g.y, target.x, target.y);
  };
  let path = pathWith(pass), blocked;
  if (!path && !plainWall) {
    // An occupied bottleneck: approach the animal the player can actually see.
    // A tap through it must never strike it or silently send the player nowhere.
    const through = pathWith(throughGround) ?? [];
    const stop = through.findIndex(p => !at(p, target) && blocker(p.y * 7 + p.x));
    if (stop >= 0) {
      blocked = blocker(through[stop].y * 7 + through[stop].x);
      path = through.slice(0, stop);
    }
  }
  path ??= [];
  const firstUnknown = path.findIndex(p => !room.seen?.[p.y * 7 + p.x] && !shown[p.y * 7 + p.x]);
  if (firstUnknown >= 0) path = path.slice(0, firstUnknown + 1);
  // Bumping furniture or a shaft activates it from the last square of ground.
  // Its destination corners stay under the finger; only walked squares get a trail.
  const bump = ['bed', 'chest', 'closet', 'hole'].includes(known[index]) && at(path.at(-1), target);
  return { path, trail: bump ? path.slice(0, -1) : path, blocked, atRim: rim?.some(p => at(g, p)) };
}

function canKeepWalking(g, target) {
  const next = planTravel(g, target).trail[0];
  if (!next || entitiesAt(g, next.x, next.y).some(e => e.kind !== 'apparition')) return false;
  if (!at(next, target)) return true;
  // A tap on a fixture can open its page from beside it. Only prompt for a
  // final step onto ordinary ground, loose gear, or an open flight of stairs.
  const f = featureAt(roomOf(g), next);
  return !f || f.kind === 'item' || (f.kind.startsWith('stairs') && !f.way && !f.locked);
}
function cross(g, edge, dir, events) {
  const dest = passageDestination(g.dungeon, { ...pos(g), ...edge }, dir, g.crowns.filter(Boolean).length);
  if (!dest) {
    interact(g, edge.x, edge.y);
    return;
  }
  const tree = treeAtPassage(g, dir);
  if (tree) {
    show(g, { id: 'roots', lord: tree });
    return;
  }
  const passage = roomOf(g).passages[dir];
  if ((passage.kind === 'narrow' || g.dungeon.levels[g.depth].rooms[dest.room].kind === 'narrow room') && narrowLoad(g)) {
    g.logLine('too wide to pass with this load');
    return;
  }
  const landing = freeLanding(g, dest);
  if (!landing || !near(landing, dest)) {
    g.logLine('the far end is blocked');
    return;
  }
  const floodedPassage = passage.kind === 'flooded' && !status(g, 'solid water');
  enter(g, landing, true, floodedPassage ? sides[dir].opposite : null);
  tread(g);
  events.push({ type: 'room', dir });
  const submerged = floodedPassage && !wearsLifeVest(g);
  if (submerged) {
    affect(g, 'wet', 60);
    if (!status(g, 'holding breath')) g.energy = Math.max(0, g.energy - 1);
  }
  const thornPassage = passage.kind === 'thorns' && !usesPreFormat20Rules(g);
  if (passage.kind === 'thorns' && !thornPassage && chance(g.rng, 0.25)) {
    wound(g, 'scratch', 1);
    g.hp--;
  }
  spend(g, { turns: Math.max(stepTime(g), submerged || thornPassage ? 2 : 1),
    effort: submerged ? 'hardStep' : 'move', floodedPassage, thornPassage }, events);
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
  if (f?.kind === 'goldenDoor' && room.passages[dir]?.closed) {
    const unlock = environmentActions(g, target).find(option => option.label === 'unlock golden door');
    if (unlock) {
      runOption(g, unlock, events);
      g.logLine(TEXT.log.golddoorOpens, 'good');
      events.push({ type: 'unlock', x, y });
    } else g.logLine(TEXT.log.golddoorLocked);
    return false;
  }
  if ((f?.kind === 'stairsDown' || f?.kind === 'stairsUp') && !f.way && !f.locked) {
    const stairs = travelActions(g, target).find(option => option.at === f);
    if (stairs) runOption(g, stairs, events);
    return false;
  }
  if (dir && room.exits[dir] != null && (tile === 'passage' || f?.kind === 'throneDoor')) {
    cross(g, target, dir, events);
    return false;
  }
  if (tile === 'wall') {
    if (environmentActions(g, target).length) interact(g, x, y);
    return false;
  }
  if (f?.kind === 'bed') {
    const choices = resourceActions(g, f).filter(option =>
      option.at === f || (option.at?.kind === 'item' && at(option.at, f)));
    if (choices.some(option => option.label !== 'sleep')) interact(g, x, y);
    else if (choices.length) {
      g.logLine(TEXT.log.sleep, 'good');
      runOption(g, choices[0], events);
    } else g.logLine(g.awake < 300 ? TEXT.log.notTired : 'you cannot sleep here now');
    return false;
  }
  // A tap on ordinary ground is a step. Open a walkable fixture only
  // when it actually offers a choice; arrows can walk under a hanging rope.
  if (f && (fixtureBlocks(f) || (f.kind === 'hole' && !f.hatch?.shut) ||
      (explicit && f.kind !== 'item' && ((f.kind === 'lordRemains' && f.items?.length) || localActions(g, target).length)))) {
    interact(g, x, y);
    return false;
  }
  if (balks(g, target, e)) {
    spend(g, { turns: 1, effort: 'observe' }, events);
    return false;
  }
  spend(g, footfall(g, target), events);
  return true;
}

function footfall(g, target) {
  const room = roomOf(g);
  g.x = target.x;
  g.y = target.y;
  releaseOnStroke(g, room);
  collectGround(g);
  tread(g);
  const bridge = room.features.some(p => p.kind === 'bridge' && at(p, target));
  const ground = room.tiles[target.y * 7 + target.x];
  const thicket = !bridge && !usesPreFormat20Rules(g) && (ground === 'thorns' || ground === 'brambles');
  const wading = !bridge && g.depth > 0 && environmentAt(room, target.x, target.y).water >= 2 &&
    !status(g, 'solid water') && !wearsLifeVest(g);
  return { turns: Math.max(wading || thicket ? 2 : 1, stepTime(g)), effort: wading ? 'hardStep' : 'move' };
}
function shortcuts(g) {
  return abilityRow(localActions(g), g.row);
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
      ? [{ type: 'look', x: a.x, y: a.y, path: g.aiming?.kind === 'spell' ? [pos(g), { x: a.x, y: a.y }] : g.aiming ? flight(g, a) : planTravel(g, a).trail }]
      : [];
  if (a.type === 'stop') {
    g.going = null;
    stopActivity(g);
    return events;
  }
  g.actionStart = g.nextLogId;
  if (g.activity) {
    if (a.type === 'work' || a.type === 'read') continueActivity(g, events);
    else stopActivity(g);
    rememberRoom(g);
    return events;
  }
  if (a.type !== 'continue') g.going = null;
  if (g.aiming && a.type === 'travel' && inside(a)) {
    if (g.aiming.kind === 'spell') runOption(g, { run: () => aimSpell(g, a) }, events, a.paced);
    else spend(g, release(g, a, events), events);
    rememberRoom(g);
    return events;
  }
  if (g.aiming && a.type !== 'observe') g.aiming = null;
  if (g.page) {
    const p = g.page,
      opts = pageContent(g).options;
    if (a.type === 'inspectSpell' && p.id === 'abilities' && opts.some(o => o.spell === a.name))
      show(g, { id: 'spell', name: a.name }, true);
    if (a.type === 'back' && !['ending', 'waking'].includes(p.id)) back(g);
    if (a.type === 'menu' && a.id === 'options' && p.id === 'options') close(g);
    if (a.type === 'move' && opts.length)
      p.cursor = ((p.cursor || 0) + (['n', 'w'].includes(a.dir) ? -1 : 1) + opts.length) % opts.length;
    if (a.type === 'choose' || a.type === 'context') {
      const index = a.type === 'choose' ? a.index : Math.min(p.cursor ?? 0, opts.length - 1);
      if (opts[index]) {
        p.cursor = index;
        runOption(g, opts[index], events, a.paced);
      }
    }
    if (a.type === 'next' && p.id === 'waking' && !opts.length) {
      const next = { lines: 'title', title: 'stir', stir: 'voice', voice: 'open', figure: 'awake' }[p.stage];
      if (next) g.page = { id: 'waking', stage: next };
    }
  } else {
    const room = roomOf(g);
    if (a.type === 'gained') {
      const item = gainedItem(g, a.key);
      if (item) show(g, { id: 'item', item });
    }
    if (a.type === 'menu') {
      const id = { inv: 'inventory', act: 'abilities', psy: 'attributes', options: 'options', sys: 'options' }[
        a.id
      ];
      if (id) show(g, { id });
    }
    if (a.type === 'wait') spend(g, { turns: 1, effort: 'wait' }, events);
    if (a.type === 'context' || a.type === 'ability') {
      if (a.id === 'sense') {
        spend(g, senseRoom(g), events);
      } else {
        const opts = shortcuts(g);
        runOption(g, a.type === 'context' ? opts[0] : opts.find((o) => o?.label === a.id), events, a.paced);
      }
    }
    if (a.type === 'observe' && inside(a) && room.seen?.[a.y * 7 + a.x]) {
      const index = a.y * 7 + a.x, seen = vision(g)[index];
      const e = seen && entitiesAt(g, a.x, a.y)[0], f = seen && featureAt(room, a);
      const self = at(g, a);
      const base = !seen ? room.memory?.[index]?.name : self ? 'you' :
        e ? observeEntity(g, e) : observeSquare(g, a.x, a.y, f);
      const detail = seen && observedDetails(g, a, e, f);
      const line = detail ? [base, detail].join(', ') : base;
      events.push({ type: 'observe', x: a.x, y: a.y });
      const watching = e?.kind === 'animal';
      spend(g, { turns: watching ? 0 : 1, effort: 'observe', complete() {
        if (self) g.selfUntil = g.turn + CONFIG.selfTurns;
        g.logLine(line, 'observe');
      } }, events);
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
          const plan = planTravel(g, target);
          const step = plan.path[0];
          if (step) {
            const there = at(step, target);
            g.going = there ? null : { x: target.x, y: target.y };
            const log = g.nextLogId;
            const wasVisible = g.going && visibleCreatures(g);
            const health = g.hp;
            const wounds = !there && g.depth <= 2 ? new Set(g.injuries) : null;
            const moved = move(g, step, events, there);
            if (!moved || g.nextLogId !== log) {
              g.going = null;
            } else if (g.going) {
              const now = visibleCreatures(g);
              if (now.some(e => e.hostile || (!wasVisible.includes(e) && !at(e, target)))) g.going = null;
              else events.push({ type: 'travel', x: target.x, y: target.y, path: planTravel(g, target).trail });
            }
            // A first barefoot cut interrupts through its log, even without losing HP.
            // Only suggest another tap when it can actually continue the interrupted walk.
            if (wounds && moved && !g.going && !g.page && roomOf(g) === room && at(g, step)) {
              const hurt = g.hp < health || g.injuries.some(wound => !wounds.has(wound));
              if (hurt && !events.some(e => e.type === 'death') && canKeepWalking(g, target))
                events.push({ type: 'walkHurt' });
            }
          } else {
            g.going = null;
            if (plan.atRim) interact(g, target.x, target.y);
            else if (plan.blocked) {
              g.logLine(entityName(g, plan.blocked) + ' blocks the way');
            }
          }
        }
      }
    }
  }
  rememberRoom(g);
  if (!g.page) g.row = shortcuts(g).map((o) => o?.label);
  return events;
}

export function view(g) {
  const room = roomOf(g),
    opts = g.page ? [] : shortcuts(g);
  const event = g.page ? pageContent(g).event : null;
  if (event) {
    const notice = g.page.notice;
    if (notice && !event.lines.some(line => line.text === notice))
      event.lines.push({ text: notice, passage: (event.lines.at(-1)?.passage ?? 0) + 1 });
    event.options = event.options.map(({ run, at, keepPage, ...option }) => ({ kind: 'action', ...option }));
  }
  return {
    seed: g.seed,
    depth: g.depth,
    turn: g.turn,
    going: !!g.going,
    activity: g.activity?.kind,
    aiming: !!g.aiming,
    look: g.look ?? 'dark',
    outlines: g.outlines ?? 0,
    player: { x: g.x, y: g.y },
    room: { id: room.id, key: room.key ?? g.depth * 11 + g.room, size: 7, style: room.style || null },
    cells: mapCells(g),
    stats: hudStats(g),
    mood: g.mood,
    context: { label: '' },
    abilities: g.activity ? [{ id: 'stop', label: g.activity.kind === 'read' ? 'stop reading' : 'break off', color: 'white', place: 0 }] : opts.flatMap((a, place) =>
      a ? [{
        id: a.label, label: a.label, color: abilityColor(a), place,
        ...(a.shaft && { shaft: a.shaft }),
        ...(a.ground && { ground: a.ground }),
        ...(a.pool && { pool: a.pool }),
        ...(a.water && { water: a.water }),
        ...(a.creature && { creature: a.creature }),
        ...(a.battery && { battery: a.battery }),
      }] : [],
    ),
    sense: !g.page ? senseControl(g, room) : null,
    waitColor,
    event,
    menu: null,
    inv: null,
    log: g.log.map((line) => {
      if (!line.item) return line;
      const link = { key: line.item, name: line.itemName, held: !!gainedItem(g, line.item) };
      return { ...line, link };
    }),
    fresh: g.fresh,
  };
}
