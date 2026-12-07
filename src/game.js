// The simulation. The UI only calls newGame, act and view.
// The game object is plain data; everything random comes from game.rng.

import { CONFIG } from './config.js';
import { terrainGrid } from './grid.js';
import { TEXT, isSlot } from './text.js';
import { makeRng, chance, float, int, pick, deriveSeed } from './rng.js';
import { DIRS, STEP, OPP, walkable, makeLevel, arrivalCells, fillCloset, placeFurniture, backTo } from './gen.js';
import { fov, frame, los, light, litFov } from './fov.js';
import { NEIGHBOURS, chebyshev, cutsCorner, isStep, stepsFrom, walkDown } from './path.js';

const SQUARE_MENUS = ['inv', 'act', 'psy', 'sys'];

// ---- a new game --------------------------------------------------------

function makeState(seed, look, nextLogId, outlines = CONFIG.outlines.start, edition, opening = false, fullscreen = null) {
  const rng = makeRng(seed);
  const esoteric = edition === 'esoteric';
  // Esoteric: the top floor, depth 0, is made with the first floor below it, and takes
  // nothing from the rng, so the first floor is the same for a seed as it always was.
  // A game begins in bed up there, on the waking page; one made without `opening` (the
  // tests) begins on the floor below, where you arrive down the stairs.
  const first = makeLevel(rng, 1, edition);
  const top = esoteric ? makeLevel(rng, 0, edition) : null;
  // the closet's clothes, from their own rng
  if (top) fillCloset(top.rooms[0].closet, makeRng((seed ^ 0xc105e7) >>> 0));
  // and where the chest and the closet stand (December 3), from theirs
  if (top) placeFurniture(top.rooms[0], makeRng((seed ^ 0xfa57) >>> 0));
  const inBed = esoteric && opening;
  const level = inBed ? top : first;
  const g = {
    seed,
    edition,
    opening, // esoteric: the game begins in bed, on the waking page (and so does a restart)
    look,
    outlines, // the lines round the buttons in the dark look: 0 none, up to CONFIG.outlines.levels
    fullscreen, // esoteric: null where the browser has no full screen, else whether it is on
    rng,
    depth: inBed ? 0 : 1,
    turn: 0,
    level,
    room: level.entrance.room,
    x: level.entrance.x,
    y: level.entrance.y,
    hp: CONFIG.player.hp,
    maxHp: CONFIG.player.hp,
    str: CONFIG.player.str,
    love: CONFIG.player.love,
    will: CONFIG.player.will,
    sensitivity: CONFIG.player.sensitivity, // never shown (decision 17); nothing uses it now
    speed: CONFIG.player.speed, // never shown; grabbing the locket works only once it is above 0
    // Esoteric: you wake with nothing; the chest by the bed holds a dagger, a spear and a
    // torch (November 28). The archived original keeps its sword ("you have a sword").
    items: esoteric ? [] : [{ key: 'sword', inHand: true }],
    // Esoteric: the last bed you slept in, { depth, room }, where you wake when you die
    // ("when you die you wake up in the last bed you slept in"). The first is the one you
    // wake in at the top.
    bed: esoteric ? { depth: 0, room: 0 } : null,
    wokeAt: 0, // the turn you last woke: CONFIG.sleep.tiredAfter turns on, you are tired
    toldTired: false, // the log has said you are tired since you last woke
    aiming: null, // esoteric: an item chosen to throw, { item }, waiting for where (a tap)
    // esoteric: what ails you, [{ id: 'sprain' | 'broken', until }], healed at turn `until`.
    // They carry on past death ("afflictions carry on past death", December 1).
    afflictions: [],
    // hidden: what pushing and pulling spend, back with time and sleep (December 3)
    energy: CONFIG.energy.max,
    // what breaks and how you land: its own chances, so they change nothing else's luck
    fateRng: makeRng((seed ^ 0xb0a7e5) >>> 0),
    // what animals do by themselves (when they are hungry, where they walk): its own chances too
    lifeRng: makeRng((seed ^ 0x11fe0a) >>> 0),
    selfUntil: -1, //  you perceive your own numbers while turn < selfUntil
    sensedTurn: -1, // what pillars hide is drawn while turn === sensedTurn ...
    sensedRoom: -1, // ... in this room
    menu: null, // an option menu, or null
    inv: null, //  the inventory screen: { cursor }, or null
    event: null, // an event over the whole screen, or null (see "events" below)
    observed: {}, // the observations you have had, by id (see "observe" below)
    lastObserved: {}, // the id of the last one said, by what was observed: they go round
    sensed: {}, //   the things you have sensed, by id
    // esoteric: each floor as you left it, by depth, to go back up and down
    floors: esoteric ? (inBed ? { 1: first } : { 0: top }) : {},
    inspected: {}, // the items you have inspected, by key: until then one blinks in the inventory
    // noticing without trying has its own chance, so it changes nothing else's luck
    noticeRng: makeRng((seed ^ 0x6e07ce) >>> 0),
    knowsWorms: false, // the toad's room's last line tells you (inspecting its grass); then digging
    knowsImbue: false,
    memories: [], //   the memories you have, by id, in the order they came back
    recall: null, //   a memory on its way back: { id, turn }, or null
    heardSounds: false, // the bust's sounds were heard on this approach to it
    log: [], //    everything said, in order
    nextLogId,
    fresh: nextLogId, // the first line said by the latest action that said anything
    said: 0, //    how many wrapped lines the action under way has said
    busy: false, // resting or digging: a memory waits until it is done
    going: null, // a fast move under way: where to, { x, y }, or null
    // esoteric, hidden: how stirred you are, 0 (calm) to 1; the waves in the stat row show it
    mood: CONFIG.mood.waking,
    wary: false, // something awake and against you was in the room when you last acted
  };
  // The opening is already behind you: what you arrive in is the status. Each of its lines
  // is an entry of its own. The esoteric edition begins in bed instead ("intro is gone"),
  // with nothing in the log, on the waking page.
  if (!esoteric) {
    for (const line of TEXT.opening) {
      say(g, line, 'story');
      g.said = 0;
    }
  }
  if (!inBed) sayDescend(g);
  see(g);
  // Rise from your bed, or sleep a little longer and dream first: either way you begin beside
  // the bed ("you should start next to the bed not on it", December 3).
  if (inBed) g.event = wakingPage(WAKING[0]);
  return g;
}

// opening: begin the esoteric edition in bed, on the waking page. The page asks for it; a
// game made without it starts on the first floor, as the tests do.
// fullscreen: true if the browser can show the page full screen (the esoteric menu offers it).
export function newGame({ seed, look, outlines, edition, opening, fullscreen } = {}) {
  const s = Number.isInteger(seed) ? seed : Date.now() % 2147483647;
  const lines = Number.isInteger(outlines) && outlines >= 0 && outlines <= CONFIG.outlines.levels ? outlines : undefined;
  const ed = edition === 'esoteric' ? edition : undefined;
  return makeState(s, look === 'dark' ? 'dark' : 'paper', 1, lines, ed, !!ed && opening === true, ed && fullscreen === true ? false : null);
}

// ---- small helpers -----------------------------------------------------

export function currentRoom(g) {
  return g.level.rooms[g.room];
}

export function toadAt(room, x, y) {
  const t = room.toad;
  return t && t.x === x && t.y === y ? t : null;
}

// The mother (esoteric, first floor): she stands in the way on out of her room, and never
// moves.
export function motherAt(room, x, y) {
  const m = room.mother;
  return m && m.x === x && m.y === y ? m : null;
}

// What kind of grass a room has: 'glowing', 'purple' (purple-green) or plain (null).
const grassOf = (room) => room.grass ?? null;

// Is there a lantern on the wall at cell i?
function lanternAt(room, i) {
  const { size } = terrainGrid(room.t);
  return (room.lanterns ?? []).some((l) => l.y * size + l.x === i);
}

function hasItem(g, key) {
  return g.items.some((it) => it.key === key);
}

function corpseAt(room, x, y) {
  // The newest corpse on a cell is the one on top.
  for (let k = room.corpses.length - 1; k >= 0; k--) {
    const c = room.corpses[k];
    if (c.x === x && c.y === y) return c;
  }
  return null;
}

// The log is monospaced and wraps at spaces. Count the actual lines a status uses
// so a two-line observation leaves no room for a second status in the same action.
export function statusLines(text) {
  let lines = 1;
  let used = 0;
  for (const word of text.split(' ')) {
    let width = word.length;
    if (used > 0 && used + 1 + width <= CONFIG.logWidth) {
      used += 1 + width;
      continue;
    }
    if (used > 0) lines++;
    while (width > CONFIG.logWidth) {
      lines++;
      width -= CONFIG.logWidth;
    }
    used = width;
  }
  return lines;
}

// At most two wrapped lines per action ("2 lines at a time"). The opening is
// historical text; the first status an action says is `fresh`.
function say(g, text, kind) {
  const id = g.nextLogId++;
  if (g.said === 0) g.fresh = id;
  g.said += statusLines(text);
  const line = { id, actionId: g.fresh, turn: g.turn, text, kind: isSlot(text) ? 'slot' : kind };
  g.log.push(line);
  return line;
}

// Has the action under way room for another line? For lines that can wait or go unsaid.
const canSay = (g, text) => g.said + statusLines(text) <= CONFIG.saysAtMost;

// A line that comes by itself, unasked (entering a room, say), is said once a game and
// never again: "as a principle you shouldn't get messages like this repeatedly"
// (decision 375). What you ask for, by holding on something, can still be said again.
function sayUnbidden(g, id, text) {
  if (g.observed[id]) return;
  g.observed[id] = true;
  say(g, text, 'observe');
}

function sayDescend(g) {
  const line = say(g, TEXT.log.descend[g.level.entrance.ground], 'story');
  line.arrival = true;
}

function logView(g) {
  const rows = [];
  for (const line of g.log) {
    const previous = rows[rows.length - 1];
    if (g.edition === 'esoteric' && previous && previous.text === line.text) {
      // Keep every occurrence in the history. The visible row belongs to the latest action.
      rows[rows.length - 1] = { ...line, count: (previous.count ?? 1) + 1 };
    } else {
      rows.push({ ...line });
    }
  }
  // A gained item's name, underlined while you still have it (esoteric).
  for (const row of rows) {
    if (row.item && g.edition === 'esoteric') row.link = { key: row.item, name: TEXT.thing[row.item], held: hasItem(g, row.item) };
    delete row.item;
  }
  return rows;
}

// What is lit in a room (December 2: "I want you to program in light sources"): its glowing
// grass ("glowing grass is a light source"), the lanterns on its walls, and its passageways to
// the next room ("light also comes out passageways between rooms"), each as far as
// CONFIG.light says and never behind a wall or the bust.
export function roomLight(room, extra = []) {
  const L = CONFIG.light;
  const sources = [...extra, ...glowing(room), ...(room.lanterns ?? []).map(({ x, y }) => ({ x, y, reach: L.lantern }))];
  const { size } = terrainGrid(room.t);
  const glows = grassOf(room) === 'glowing';
  room.t.forEach((c, i) => {
    const reach = c === 'door' ? L.passage : c === 'grass' && glows ? L.grass : 0;
    if (reach) sources.push({ x: i % size, y: Math.floor(i / size), reach });
  });
  return light(room.t, sources, size);
}

// The entities that give off light (December 3: "all magic entities will give off some amount
// of light", "living beings like monsters don't give off light, though sometimes they do, eg
// the mother/cloaked woman gives off a bright magenta light"): the bust, a little; the mother,
// brightly, in her colour. The toad gives none.
function glowing(room) {
  const L = CONFIG.light;
  const out = [];
  if (room.statue) out.push({ x: room.statue.x, y: room.statue.y, reach: L.statue });
  if (room.mother) out.push({ x: room.mother.x, y: room.mother.y, reach: L.mother, tint: 'magenta' });
  return out;
}

// The colour of the light on each square of a room, where a coloured light reaches: its name,
// or null. For the screen only.
export function roomTint(room) {
  const tint = new Array(room.t.length).fill(null);
  for (const source of glowing(room).filter((s) => s.tint)) {
    light(room.t, [source]).forEach((lit, i) => { if (lit) tint[i] = source.tint; });
  }
  return tint;
}

// What you see from where you stand. In the esoteric edition, what is lit and in a straight
// line, and what is beside you in the dark; in the archived original, all in a straight line.
// A lit torch in your hands lights round you ("yes torch lights", December 2).
function sightFrom(g, room) {
  if (g.edition !== 'esoteric') return fov(room.t, g.x, g.y);
  const own = heldTorch(g)?.lit ? [{ x: g.x, y: g.y, reach: CONFIG.light.torch }] : [];
  return litFov(room.t, g.x, g.y, roomLight(room, own), CONFIG.light.near);
}

// The torch in your hands, lit or not, or null.
function heldTorch(g) {
  return g.items.find((it) => it.key === 'torch' && atOf(it) === 'hand') ?? null;
}

// You can light the torch in your hands at a lantern beside you ("you can light it on
// lanterns", December 2).
function canLightTorch(g) {
  const torch = heldTorch(g);
  if (!torch || torch.lit || burnLeft(torch) <= 0 || gone(torch)) return false;
  const room = currentRoom(g);
  const { idx } = terrainGrid(room.t);
  return around(g).some((c) => lanternAt(room, idx(c.x, c.y)));
}

function lightTorch(g, ev) {
  heldTorch(g).lit = true;
  endTurn(g, ev);
}

// A torch burns down while it is lit (December 3: "[half-gone/almost used up]"): `burnt` is
// the turns it has burned. At the end it goes out, and can't be lit again. Claude's rule.
const burnLeft = (torch) => CONFIG.torch.burns - (torch.burnt ?? 0); // turns of light left

function burnTorch(g) {
  const torch = heldTorch(g);
  if (!torch?.lit) return;
  torch.burnt = (torch.burnt ?? 0) + 1;
  if (burnLeft(torch) > 0) return;
  delete torch.lit;
  say(g, TEXT.log.torchOut, 'plain');
}

// How far it has burned, in his words, or null while more than half is left.
function burnWord(torch) {
  const left = burnLeft(torch);
  const { burns, low } = CONFIG.torch;
  return left <= 0 ? TEXT.burn.out : left <= Math.round(burns * low) ? TEXT.burn.low : left <= burns / 2 ? TEXT.burn.half : null;
}

// Remember what is in sight now.
function see(g) {
  const room = currentRoom(g);
  const { size } = terrainGrid(room.t);
  const vis = sightFrom(g, room);
  const shown = frame(room.t, vis);
  for (let i = 0; i < room.t.length; i++) {
    if (shown[i]) room.seen[i] = true;
    if (vis[i]) room.memCorpse[i] = !!corpseAt(room, i % size, Math.floor(i / size));
  }
}

// Cells the toad may never stand on: walls, doors, the golden door (locked or open),
// the bust, arrival cells. The only terrain that changes after a level is made is the
// golden door opening, and both are blocked, so this is worked out once per room.
const blockCache = new WeakMap();
const CREATURE_BLOCKED = new Set(['wall', 'door', 'golddoor', 'opendoor', 'statue', 'upstairs', 'void', 'bed', 'chest', 'closet', 'hole']);
function creatureBlocked(room) {
  const { idx } = terrainGrid(room.t);
  let b = blockCache.get(room);
  if (!b) {
    // stairs in the wall (esoteric rooms) are the way down, never somewhere to stand
    const walled = terrainGrid(room.t).size === CONFIG.esotericInteriorSize + 2;
    b = room.t.map((c) => CREATURE_BLOCKED.has(c) || (walled && c === 'stairs'));
    for (const [x, y] of arrivalCells(room)) b[idx(x, y)] = true;
    blockCache.set(room, b);
  }
  return b;
}

// Could the toad stand here? (Not on you.)
export function mayStand(g, room, x, y, self = null) {
  const { size, idx } = terrainGrid(room.t);
  if (x < 0 || y < 0 || x >= size || y >= size) return false;
  if (creatureBlocked(room)[idx(x, y)]) return false;
  if (room === currentRoom(g) && x === g.x && y === g.y) return false;
  const other = toadAt(room, x, y);
  return !other || other === self;
}

// The free cell nearest (x, y) by walking, for `self` to be put on; null if none.
function nearestFree(g, room, x, y, self) {
  const { size, idx } = terrainGrid(room.t);
  const dist = stepsFrom(room.t, [idx(x, y)], (i) => walkable(room.t[i]));
  let best = null;
  for (let i = 0; i < room.t.length; i++) {
    if (dist[i] < 0 || !mayStand(g, room, i % size, Math.floor(i / size), self)) continue;
    if (!best || dist[i] < dist[idx(best[0], best[1])]) best = [i % size, Math.floor(i / size)];
  }
  return best;
}

function weaponInHand(g) {
  return g.items.find((it) => HOLDABLE.has(it.key) && it.inHand) || null;
}

// What a blow does: the weapon in hand, or bare hands. An enchanted one does more; twice
// the more if it held a memory.
export function playerDamage(g) {
  const weapon = weaponInHand(g);
  return weapon ? weaponDamage(g, weapon) : Math.max(1, Math.round(strength(g) * CONFIG.fistDamagePerStr));
}

// ---- the turn ----------------------------------------------------------

// After your action the toad acts, the turn goes up and sight is updated. A
// discovery gets reported if you survived, before idle notices and memories.
// `idle`: you may notice things without trying this turn (not while sensing, which is
// the strong search in the archived original, and not while resting or digging).
function endTurn(g, ev, report, idle = true) {
  const r = toadActs(g, ev);
  g.turn++;
  heal(g);
  recover(g);
  if (g.edition === 'esoteric') burnTorch(g);
  see(g);
  if (!r.died) report?.();
  // once, each time you have been awake long enough to sleep again
  if (!r.died && tired(g) && !g.toldTired) {
    g.toldTired = true;
    say(g, TEXT.log.tired, 'plain');
  }
  if (idle && !r.died && !g.busy) noticeIdly(g);
  recallDue(g, ev);
  return r;
}

// Every animal on the floor acts, wherever you are, and the worms come back (the main game,
// December 2); in the archived original, only the toad of the room you are in, as ever.
function toadActs(g, ev) {
  const main = g.edition === 'esoteric';
  if (main) growWorms(g.level);
  let hit = false;
  for (const toad of (main ? g.level.rooms : [currentRoom(g)]).map((r) => r.toad).filter(Boolean)) {
    const room = g.level.rooms.find((r) => r.toad === toad);
    if (!room) continue;
    if (toadTurn(g, room, toad, ev)) hit = true;
    if (g.hp <= 0) {
      die(g, ev);
      return { hit, died: true };
    }
  }
  return { hit, died: false };
}

// Woken by you: by its song, a blow, noise or a grab for its key. It is hostile, whatever it
// was about, and stays awake until it has not seen you for CONFIG.toad.sleepsAfter turns: "it
// should take much longer for monsters to fall asleep again" (decision 193).
function wake(g, toad) {
  toad.asleep = false;
  toad.calm = false;
  toad.sawAt = g.turn;
}

// Has this toad a life of its own (December 2)? The main game's, whose room has worms under
// its grass. A toad without one never wakes by itself or leaves its room.
const lives = (g, toad) => g.edition === 'esoteric' && toad.homeRoom != null && !!g.level.rooms[toad.homeRoom]?.worms;

// What its food has made of it: its hp whole, and its chance to hit.
const toadMaxHp = (toad) => CONFIG.toad.hp + (toad.vigour ?? 0) * CONFIG.life.hp;
const toadHitChance = (toad) => CONFIG.toad.hits + (toad.vigour ?? 0) * CONFIG.life.hits;

// The toad's turn, in whatever room it is. Asleep, it does nothing: only its event, a blow,
// noise or (with a life of its own) hunger wakes it. Returns true if it hit you.
function toadTurn(g, room, toad, ev) {
  const here = room === currentRoom(g);
  const alive = lives(g, toad);
  if (alive) {
    toad.eating = false;
    toad.age ??= 0; // its own turns: those you have spent on its floor
    toad.hungryAt ??= toad.age + int(g.lifeRng, ...CONFIG.life.firstHunger);
    toad.age++;
    // hungry: it wakes by itself, calm, and goes to eat; hostile, it waits until that is over
    if (toad.age >= toad.hungryAt && toad.doing !== 'feeding' && (toad.asleep || toad.calm)) {
      toad.asleep = false;
      toad.calm = true;
      toad.stirred = false;
      toad.doing = 'feeding';
      toad.goal = null;
    }
  }
  if (!toad.asleep && !toad.calm && g.turn - (toad.sawAt ?? g.turn) >= CONFIG.toad.sleepsAfter) {
    toad.stirred = false;
    toad.lastSeen = null;
    if (alive) {
      // its anger over, it goes to eat if it is hungry, and otherwise home to sleep
      toad.calm = true;
      toad.doing = toad.age >= toad.hungryAt ? 'feeding' : 'homing';
      toad.goal = null;
      toad.homingSince = toad.age;
    } else toad.asleep = true;
  }
  if (toad.asleep) return false;
  if (toad.calm) {
    liveOn(g, room, toad);
    return false;
  }
  if (here && los(room.t, toad.x, toad.y, g.x, g.y)) {
    toad.lastSeen = { x: g.x, y: g.y };
    toad.sawAt = g.turn;
    if (isStep(room.t, toad.x, toad.y, g.x, g.y)) return toadAttacks(g, toad, ev);
    stepToward(g, room, toad, g.x, g.y);
    return false;
  }
  if (toad.lastSeen) {
    const moved = stepToward(g, room, toad, toad.lastSeen.x, toad.lastSeen.y);
    if (!moved || (toad.x === toad.lastSeen.x && toad.y === toad.lastSeen.y)) toad.lastSeen = null;
    return false;
  }
  // in a room you are not in, from its own chances, so it changes none of yours
  if (chance(here ? g.rng : g.lifeRng, CONFIG.toad.wander)) {
    const options = NEIGHBOURS.map(([dx, dy]) => [toad.x + dx, toad.y + dy]).filter(
      ([x, y]) => isStep(room.t, toad.x, toad.y, x, y) && mayStand(g, room, x, y, toad),
    );
    if (options.length) [toad.x, toad.y] = pick(here ? g.rng : g.lifeRng, options);
  }
  return false;
}

function toadAttacks(g, toad, ev) {
  const hit = chance(g.rng, toadHitChance(toad));
  const dmg = hit ? CONFIG.toad.damage : 0;
  ev.push({ type: 'attack', by: 'toad', x: g.x, y: g.y, hit, dmg });
  if (!hit) {
    say(g, TEXT.log.toadMisses, 'plain');
    return false;
  }
  g.hp -= dmg;
  // The blow that kills you says only that you die (see die): two statuses at most.
  if (g.hp > 0) say(g, TEXT.log.toadHits(dmg), 'bad');
  if (g.hp > 0) wearWorn(g, CONFIG.wears.struck);
  return true;
}

// One step along the shortest path to (tx, ty), eight ways. Returns whether it moved.
function stepToward(g, room, toad, tx, ty) {
  const { idx } = terrainGrid(room.t);
  const blocked = creatureBlocked(room);
  const dist = stepsFrom(room.t, [idx(tx, ty)], (i) => !blocked[i]);
  let best = null;
  let bestD = dist[idx(toad.x, toad.y)];
  if (bestD < 0) bestD = Infinity;
  for (const [dx, dy] of NEIGHBOURS) {
    const x = toad.x + dx;
    const y = toad.y + dy;
    if (!isStep(room.t, toad.x, toad.y, x, y) || !mayStand(g, room, x, y, toad)) continue;
    const dd = dist[idx(x, y)];
    if (dd >= 0 && dd < bestD) {
      best = [x, y];
      bestD = dd;
    }
  }
  if (!best) return false;
  [toad.x, toad.y] = best;
  return true;
}

// ---- the life of animals (the main game, December 2) --------------------------------------
// "program in the ability for entities like the toad to wander between rooms. though the toad
// should have a home area. the purplish grass. it eats worms there. if that ground is affected
// it will change, grow weaken etc." The rules are Claude's, provisional; the numbers are
// CONFIG.life and CONFIG.worms. A toad with a life of its own wakes when it is hungry, goes
// to its grass and eats, roams (into the rooms beside its own too), then goes home to sleep.
// Awake by itself it is calm: it goes about this and leaves you alone, until you strike it.
// What it found to eat changes it: too little and it weakens a step, a feast and it grows one.

// The worms under the grass come back, one helping at a time, up to what the ground holds as
// a rule; and grass that was eaten comes back, very slowly, a square at a time and only
// beside grass that is left ("grass which doesn't grow back, or grows back very slowly",
// December 3): eaten to its last square, it is gone.
function growWorms(level) {
  for (const room of level.rooms) {
    const w = room.worms;
    if (w) {
      if (w.now >= CONFIG.worms.usual) w.since = 0;
      else if (++w.since >= CONFIG.worms.regrow) {
        w.now++;
        w.since = 0;
      }
    }
    if (!room.eaten?.length || !(CONFIG.grass.back > 0)) continue;
    room.grassSince = (room.grassSince ?? 0) + 1;
    if (room.grassSince < CONFIG.grass.back) continue;
    room.grassSince = 0;
    const { size } = terrainGrid(room.t);
    const besideGrass = (i) =>
      NEIGHBOURS.some(([dx, dy]) => {
        const [x, y] = [(i % size) + dx, Math.floor(i / size) + dy];
        return x >= 0 && y >= 0 && x < size && y < size && room.t[y * size + x] === 'grass';
      });
    const k = room.eaten.findIndex((i) => room.t[i] === 'floor' && besideGrass(i));
    if (k >= 0) room.t[room.eaten.splice(k, 1)[0]] = 'grass';
  }
}

// The squares of a room an animal could be put on or walk to: open ground it may stand on.
function standable(g, room, toad) {
  const { size } = terrainGrid(room.t);
  const out = [];
  room.t.forEach((c, i) => {
    const [x, y] = [i % size, Math.floor(i / size)];
    if ((c === 'floor' || c === 'grass') && mayStand(g, room, x, y, toad)) out.push([x, y]);
  });
  return out;
}

// The side of room `from` to leave by on the shortest way through the rooms to room `to`;
// null if there is none.
function wayTo(level, from, to) {
  const seen = new Set([to]);
  let edge = [to];
  while (edge.length) {
    const next = [];
    for (const id of edge) {
      for (const d of DIRS) {
        const n = level.rooms[id].nb[d];
        if (n === null || n === undefined || seen.has(n)) continue;
        if (n === from) return OPP[d];
        seen.add(n);
        next.push(n);
      }
    }
    edge = next;
  }
  return null;
}

// The rooms within n rooms of room `from`, itself included: a Set of ids.
function roomsNear(level, from, n) {
  const near = new Set([from]);
  let edge = [from];
  for (let k = 0; k < n; k++) {
    const next = [];
    for (const id of edge) {
      for (const d of DIRS) {
        const m = level.rooms[id].nb[d];
        if (m === null || m === undefined || near.has(m)) continue;
        near.add(m);
        next.push(m);
      }
    }
    edge = next;
  }
  return near;
}

// Toward and through the gap on side `dir`, into the next room. A gap is one square wide, and
// an animal never stands in it or on the square just inside it (creatureBlocked), so it goes
// through in one move: from a square beside the one just inside, to one beside the one just
// inside the next room, straight on if it can. You, standing just inside either end, are in
// its way. Returns whether it moved.
function throughGap(g, room, toad, dir) {
  const next = g.level.rooms[room.nb[dir]];
  if (!next) return false;
  const [ax, ay] = terrainGrid(room.t).arrivals[dir];
  if (!isStep(room.t, toad.x, toad.y, ax, ay)) return stepToward(g, room, toad, ax, ay);
  if (next.toad) return false; // a room holds one animal, for now
  const [bx, by] = terrainGrid(next.t).arrivals[OPP[dir]];
  const you = currentRoom(g);
  if ((you === room && g.x === ax && g.y === ay) || (you === next && g.x === bx && g.y === by)) return false;
  const [dx, dy] = STEP[dir];
  const spot = [[dx, dy], ...NEIGHBOURS]
    .map(([nx, ny]) => [bx + nx, by + ny])
    .find(([x, y]) => isStep(next.t, bx, by, x, y) && mayStand(g, next, x, y, toad));
  if (!spot) return false;
  room.toad = null;
  next.toad = toad;
  [toad.x, toad.y] = spot;
  toad.lastSeen = null;
  return true;
}

// A step toward (x, y) in room `to` (its id), through the gaps on the way: 'there', 'moved',
// or 'stuck'.
function goTo(g, room, toad, to, x, y) {
  if (room.id !== to) {
    const dir = wayTo(g.level, room.id, to);
    return dir && throughGap(g, room, toad, dir) ? 'moved' : 'stuck';
  }
  if (toad.x === x && toad.y === y) return 'there';
  return stepToward(g, room, toad, x, y) ? 'moved' : 'stuck';
}

// A calm toad's turn: what it is about.
function liveOn(g, room, toad) {
  if (toad.doing === 'feeding') return feed(g, room, toad);
  if (toad.doing === 'roaming' && toad.age < toad.roamUntil) return roam(g, room, toad);
  if (toad.doing !== 'homing') {
    toad.doing = 'homing';
    toad.goal = null;
    toad.homingSince = toad.age;
  }
  goHome(g, room, toad);
}

// Hungry: home to its grass. Worms lying on the grass first, each where it lies, up to a
// gorge; then from the ground, on the nearest grass, up to its fill; and short of worms, the
// grass itself, a square a helping, up to its fill. A helping a turn. With no grass to
// reach, or nothing more to eat, the meal is over; and kept from its food (you in the only
// way there, say) for CONFIG.life.lost turns, it gives up, with what it has eaten.
function feed(g, room, toad) {
  const L = CONFIG.life;
  const home = g.level.rooms[toad.homeRoom];
  toad.ate ??= 0;
  const went = (moved) => {
    toad.kept = moved ? 0 : (toad.kept ?? 0) + 1;
    if (toad.kept >= L.lost) endMeal(g, toad);
  };
  if (room !== home) return went(goTo(g, room, toad, home.id) === 'moved');
  const { idx } = terrainGrid(home.t);
  const loose = looseIn(home);
  const lying = (x, y) => loose.find((it) => it.key === 'worms' && it.x === x && it.y === y);
  const onGrass = home.t[idx(toad.x, toad.y)] === 'grass';
  const here = onGrass && lying(toad.x, toad.y);
  if (here && toad.ate < L.gorge) {
    loose.splice(loose.indexOf(here), 1);
    return eats(toad);
  }
  // the nearest grass it can get to, of those squares: [x, y], or null
  const blocked = creatureBlocked(home);
  const dist = stepsFrom(home.t, [idx(toad.x, toad.y)], (i) => !blocked[i]);
  const grass = standable(g, home, toad).filter(([x, y]) => home.t[idx(x, y)] === 'grass' && dist[idx(x, y)] >= 0);
  const nearest = (spots) => spots.reduce((best, s) => (!best || dist[idx(...s)] < dist[idx(...best)] ? s : best), null);
  const feast = toad.ate < L.gorge ? nearest(grass.filter(([x, y]) => lying(x, y))) : null;
  if (feast) return went(stepToward(g, home, toad, ...feast));
  if (!onGrass) {
    const spot = nearest(grass);
    if (spot) return went(stepToward(g, home, toad, ...spot));
  } else if (toad.ate < L.fill && home.worms.now > 0) {
    home.worms.now--;
    return eats(toad);
  } else if (toad.ate < L.fill && L.grazes) {
    // no worms under it: the grass itself, which is finite (December 3). The square is dirt
    // now, kept as eaten for when it comes back, and its next helping is the next square.
    home.t[idx(toad.x, toad.y)] = 'floor';
    (home.eaten ??= []).push(idx(toad.x, toad.y));
    return eats(toad);
  }
  endMeal(g, toad);
}

function eats(toad) {
  toad.ate++;
  toad.eating = true;
  toad.kept = 0;
}

// The meal over: what it found makes it what it is. Less than its fill, a step weaker; a
// gorge, a step larger; its fill, as it is, or a step back toward what it was if it had
// weakened. Then it roams.
function endMeal(g, toad) {
  const L = CONFIG.life;
  const ate = toad.ate ?? 0;
  const was = toad.vigour ?? 0;
  let now = was;
  if (ate >= L.gorge) now = Math.min(L.steps, was + 1);
  else if (ate < L.fill) now = Math.max(-L.steps, was - 1);
  else if (was < 0) now = was + 1;
  toad.vigour = now;
  toad.hp = Math.max(1, Math.min(toadMaxHp(toad), toad.hp + (now - was) * L.hp));
  toad.ate = 0;
  toad.kept = 0;
  toad.hungryAt = toad.age + int(g.lifeRng, ...L.hungryEvery);
  toad.doing = 'roaming';
  toad.roamUntil = toad.age + int(g.lifeRng, ...L.roam);
  toad.goal = null;
}

// Roaming: a walk to somewhere in the room it is in, or in a room next door that is near
// enough to home, a step at a time and not every turn; then another.
function roam(g, room, toad) {
  const L = CONFIG.life;
  if (!chance(g.lifeRng, L.stroll)) return;
  toad.goal ??= walkGoal(g, room, toad);
  if (!toad.goal) return;
  if (goTo(g, room, toad, toad.goal.room, toad.goal.x, toad.goal.y) !== 'moved') toad.goal = null;
}

function walkGoal(g, room, toad) {
  const L = CONFIG.life;
  const near = roomsNear(g.level, toad.homeRoom, L.range);
  const beside = DIRS.map((d) => room.nb[d]).filter((n) => n !== null && n !== undefined && near.has(n) && !g.level.rooms[n].toad);
  const to = beside.length && chance(g.lifeRng, L.away) ? g.level.rooms[pick(g.lifeRng, beside)] : room;
  const { idx } = terrainGrid(to.t);
  let spots = standable(g, to, toad);
  // at home, as often as not, to its grass
  const grass = to.id === toad.homeRoom ? spots.filter(([x, y]) => to.t[idx(x, y)] === 'grass') : [];
  if (grass.length && chance(g.lifeRng, L.grass)) spots = grass;
  if (!spots.length) return null;
  const [x, y] = pick(g.lifeRng, spots);
  return { room: to.id, x, y };
}

// Home to where it sleeps, and asleep there; beside it if something is on it; and where it
// is, if it cannot get home.
function goHome(g, room, toad) {
  const { x, y } = toad.home;
  const r = goTo(g, room, toad, toad.homeRoom, x, y);
  const beside = room.id === toad.homeRoom && chebyshev(toad.x, toad.y, x, y) <= 1;
  if (r === 'there' || (r === 'stuck' && beside) || toad.age - toad.homingSince >= CONFIG.life.lost) {
    toad.asleep = true;
    toad.calm = false;
    toad.doing = null;
    toad.goal = null;
  }
}

// Arriving on a square an animal is on (down a hole, by stairs): it moves to the nearest free.
function clearUnder(g) {
  const room = currentRoom(g);
  const toad = toadAt(room, g.x, g.y);
  const spot = toad && nearestFree(g, room, g.x, g.y, toad);
  if (spot) [toad.x, toad.y] = spot;
}

// You die, whole again. In the archived original, back at the level's entrance: the toad
// never leaves its room, and its room is never the entrance's, so nothing can be standing
// there. In the main game you wake beside the last bed you slept in, on its floor ("when you
// die you wake up in the last bed you slept in", November 28; "you should start next to the
// bed not on it", December 3), and you have slept.
function die(g, ev) {
  say(g, TEXT.log.youDie, 'bad');
  ev.push({ type: 'death' });
  g.hp = g.maxHp;
  g.energy = CONFIG.energy.max;
  g.menu = null;
  g.inv = null;
  g.event = null;
  g.going = null;
  // The toad goes back to where it slept, still awake and bloodthirsty: "the toad should be
  // awake and bloodthirsty when you come back" (decision 191). It sleeps again only after
  // a long time without seeing you (193).
  // One that has left its room goes back to it (the main game, December 2); one going about its
  // own day, calm or asleep, stays as it is.
  const tr = g.level.toadRoom;
  for (const room of g.level.rooms) {
    const t = room.toad;
    if (!t) continue;
    if (lives(g, t) ? !t.asleep && !t.calm : room.id === tr) toadGoesHome(g, room);
  }
  if (g.bed) return wakeInBed(g);
  const e = g.level.entrance;
  g.room = e.room;
  g.x = e.x;
  g.y = e.y;
}

// ---- beds and sleep (esoteric, November 28) ----------------------------------------------

const bedRoom = (g) => (g.bed.depth === g.depth ? g.level : g.floors[g.bed.depth]).rooms[g.bed.room];

// A floor kept as you left it, or the one you are on.
const levelAt = (g, depth) => (depth === g.depth ? g.level : g.floors[depth]);

// To (room, x, y) on floor `depth`, the floor you leave kept as it is.
function goToFloor(g, depth, room, x, y) {
  if (depth !== g.depth) {
    g.floors[g.depth] = g.level;
    g.level = g.floors[depth];
    g.depth = depth;
  }
  g.room = room;
  [g.x, g.y] = [x, y];
  clearUnder(g);
  g.menu = null;
  g.inv = null;
  g.going = null;
  g.aiming = null;
}

// Up (or down) to the floor of your bed, beside it, just woken ("you should start next to the
// bed not on it", December 3): on its square for waking, or if something stands there now, the
// first open square round the bed.
function wakeInBed(g) {
  const room = bedRoom(g);
  const at = besideBed(room);
  goToFloor(g, g.bed.depth, room.id, at.x, at.y);
  g.wokeAt = g.turn;
  g.toldTired = false;
  see(g);
}

const tired = (g) => g.edition === 'esoteric' && g.turn - g.wokeAt >= CONFIG.sleep.tiredAfter;

// Where you wake by a bed: its `wake` square, unless a thing stands there now; else the first
// square round it you could stand on.
function besideBed(room) {
  const { idx, size } = terrainGrid(room.t);
  const { bed } = room;
  const open = (x, y) => x >= 0 && y >= 0 && x < size && y < size && walkable(room.t[idx(x, y)]) && !toadAt(room, x, y) && !motherAt(room, x, y);
  if (bed.wake && open(bed.wake.x, bed.wake.y)) return bed.wake;
  for (const [dx, dy] of NEIGHBOURS) if (open(bed.x + dx, bed.y + dy)) return { x: bed.x + dx, y: bed.y + dy };
  return bed;
}

// Walking into a bed: asleep if you are tired, whole when you wake, beside it, where you were
// ("you should start next to the bed not on it", December 3), and it is your bed now.
// Otherwise nothing but a line ("you cannot sleep in a bed if you are not tired").
function intoBed(g, x, y, ev) {
  if (!tired(g)) {
    say(g, TEXT.log.notTired, 'plain');
    return;
  }
  say(g, TEXT.log.sleep, 'good');
  g.turn += CONFIG.sleep.turns;
  g.hp = g.maxHp;
  g.energy = CONFIG.energy.max;
  g.bed = { depth: g.depth, room: g.room };
  g.wokeAt = g.turn;
  g.toldTired = false;
  ev.push({ type: 'sleep' });
  endTurn(g, ev);
}

// The chest: its page, what it holds as a list to take from, and back (as a corpse's take items).
function openChest(g, ev) {
  openEvent(g, { id: 'chest', title: TEXT.readout.who.chest, passages: [] }, ev);
  chestPassages(g, g.event);
}

// The closet (December 1: "add a closet to the chamber", "I'll add items of clothing it might
// contain"): walked into, it opens, and stays open; its page is the chest's, for its clothes.
function openCloset(g, ev) {
  currentRoom(g).closet.open = true;
  openEvent(g, { id: 'closet', title: TEXT.readout.who.closet, passages: [] }, ev);
  chestPassages(g, g.event);
}

// The page of a chest or a closet (e.id), under its title: what it holds, listed, and blank
// if it is empty ("remove nothing. it should just be blank", December 3).
function chestPassages(g, e) {
  e.passages = [];
}

// Putting thing i you carry into the chest or the closet (`what`): as it came, unlit, not in
// your hands. What you wear comes off and goes in too (December 3), and what was in its
// pockets or its holster goes where else it fits on you, or down at your feet.
function intoBox(g, what, i) {
  const it = g.items[i];
  const box = currentRoom(g)[what];
  if (!it || !box) return;
  g.items.splice(i, 1);
  const { inHand, at, lit, ...put } = it;
  box.items.push(put);
  say(g, TEXT.log.putIn(nameOf(it), TEXT.readout.who[what]), 'plain');
  if (atOf(it) === 'worn') resettle(g);
}

// After something worn comes off: what no longer fits where it is (a pocket, a holster, a pack
// that went with it) goes to the first other place it fits, or is put down where you stand.
function resettle(g) {
  const cap = capacity(g);
  for (const at of ['pocket', 'holster', 'pack']) {
    const stay = [];
    for (const it of g.items.filter((x) => atOf(x) === at)) {
      if (holds(cap, at, [...stay, it.key])) {
        stay.push(it.key);
        continue;
      }
      const to = placesFor(it.key).find((p) => p !== at && p !== 'worn' && fits(g, p, it.key));
      if (to) {
        Object.assign(it, { at: to, inHand: to === 'hand' });
        continue;
      }
      g.items.splice(g.items.indexOf(it), 1);
      const { inHand, at: _, lit, ...rest } = it;
      layDown(currentRoom(g), rest, g.x, g.y);
      say(g, TEXT.log.drops(nameOf(it)), 'plain');
    }
  }
}

// Taking thing i from a chest or closet (box). With nowhere to carry it, what is in your hands
// goes in its place, if that frees your hands for it.
function fromBox(g, box, name, i) {
  const items = box.items;
  const it = items[i];
  if (!it) return;
  if (!canCarry(g, it.key)) {
    const other = g.edition === 'esoteric' ? held(g) : null;
    if (!other || !placesFor(it.key).includes('hand')) return say(g, TEXT.log.handsFull, 'plain');
    g.items.splice(g.items.indexOf(other), 1);
    const { inHand, at, lit, ...put } = other;
    items.splice(i, 1, put);
    say(g, TEXT.log.putIn(nameOf(other), name), 'plain');
  } else items.splice(i, 1);
  gain(g, it, TEXT.log.take(nameOf(it)));
}

// ---- the hole and the rope (esoteric, November 28) -----------------------------------------
// "create a hole in the room as well. there will also be a rope in the hole and you have the
// option to tie it to something in the room and slink it down the hole, so you can get back
// up. or you can take the rope with you." Since December 3 the rope is tied only where it can
// be used: "you can no longer tie the rope to items, when there's chance to use it you'll see",
// at the hole ("you should have the option to tie the rope when you go to the hole, should not
// be specified what you tied it to"), and it goes down at once: "if you tie the rope it should
// automatically slink, pressing rope near hole takes the rope back".
//
// At the hole, carrying a rope, with something secure no farther from it than a rope reaches
// (the bed; the chest and the closet move, so they are not), "> tie the rope" ties it there and
// it goes down the hole: it hangs into the room below (hole.rope 'down', hole.tiedTo), where you
// can climb it back up. The hole's page lists it, and pressing it takes it back, untied, into
// your hands. "> climb down" goes down the rope that hangs there; or, with a rope you carry and
// haven't tied, takes it down with you ("climb down should not tie the rope. if you have a rope
// you carry it with you"), and nothing hangs there after. A rope can be cut once, with a dagger
// or the sword, into two pieces, each of them a rope ("you can use the dagger or sword to cut
// off a piece of rope. then you can use it twice").
// Seen from below, a hole is the rope through a ring while a rope hangs from it, and a solid
// hole once you have come down it without one ("we should still see them if they have no rope
// they should be solid shaped hole", December 3; holeAbove).

function openHole(g, ev) {
  openEvent(g, { id: 'hole', title: TEXT.readout.who.hole, passages: [] }, ev);
}

// The square under the hole, on the floor below, and its room.
function holeBelow(g, hole) {
  const level = levelAt(g, hole.below.depth);
  const room = level?.rooms[hole.below.room];
  return room ? { level, room, i: terrainGrid(room.t).idx(hole.below.x, hole.below.y) } : null;
}

// The rope down the hole, or up out of it: the square below has the rope, or is floor again,
// and knows where it leads up to.
function ropeDown(g, room, down) {
  const hole = room.hole;
  hole.rope = down ? 'down' : null;
  const b = holeBelow(g, hole);
  if (!b) return;
  b.room.t[b.i] = down ? 'rope' : 'floor';
  b.room.ropeUp = down ? { depth: g.depth, room: room.id, x: hole.out.x, y: hole.out.y } : null;
}

// What a rope can be tied to, and whether it holds: the bed does; the chest and the closet,
// which move, do not.
const TIES = { bed: true, chest: false, closet: false };
// What can be pushed and pulled ("you can also pull and push objects like the chest";
// December 3: "chest, closet, can be pushed pulled with effort").
const MOVABLE = new Set(['chest', 'closet']);

// How long a rope is, in yards: a whole one, or a piece cut from it.
const yardsOf = (it) => it?.yards ?? CONFIG.rope.yards;
// The rope you carry: the first, or null.
const ropeCarried = (g) => g.items.find((it) => it.key === 'rope') ?? null;

// The squares round you, each way, with what's on them.
function around(g) {
  const room = currentRoom(g);
  const { idx, size } = terrainGrid(room.t);
  const out = [];
  for (const [dx, dy] of NEIGHBOURS) {
    const [x, y] = [g.x + dx, g.y + dy];
    if (x < 0 || y < 0 || x >= size || y >= size) continue;
    out.push({ x, y, dx, dy, t: room.t[idx(x, y)], straight: !dx || !dy });
  }
  return out;
}

// What secure thing in this room a rope could be tied to at the hole: the nearest no farther
// from it than a rope reaches, or null.
function secureNearHole(g) {
  const room = currentRoom(g);
  const hole = room.hole;
  if (!hole) return null;
  const { size, idx } = terrainGrid(room.t);
  let best = null;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const what = room.t[idx(x, y)];
    const d = chebyshev(x, y, hole.x, hole.y);
    if (TIES[what] && d <= CONFIG.rope.length && (!best || d < best.d)) best = { what, x, y, d };
  }
  return best;
}

// Can you tie a rope at the hole now? One carried, the hole empty, something secure in reach.
const canTieAtHole = (g) => !!ropeCarried(g) && !currentRoom(g).hole?.rope && !!secureNearHole(g);

// At the hole, the rope carried: tied to what is secure and in reach, and down the hole at
// once. The page and the log never say what it is tied to.
function tieAtHole(g) {
  if (!canTieAtHole(g)) return;
  const room = currentRoom(g);
  const { what, x, y } = secureNearHole(g);
  const rope = ropeCarried(g);
  g.items.splice(g.items.indexOf(rope), 1);
  room.hole.tiedTo = { what, x, y, ...(rope.yards != null && { yards: rope.yards }) };
  ropeDown(g, room, true);
  say(g, TEXT.log.tiedAtHole, 'plain');
}

// On the hole's page, the rope down it, pressed: up, untied, and into your hands.
function takeRope(g) {
  const room = currentRoom(g);
  const hole = room.hole;
  if (hole.rope !== 'down') return;
  if (!canCarry(g, 'rope')) return say(g, TEXT.log.handsFull, 'plain');
  const yards = hole.tiedTo?.yards;
  hole.tiedTo = null;
  ropeDown(g, room, false);
  gain(g, { key: 'rope', ...(yards != null && { yards }) }, TEXT.log.pullUp);
}

// The rope as a way down the hole you are at: the rope down it, or one you carry. null with
// neither.
function ropeWay(g) {
  const hole = currentRoom(g).hole;
  if (!hole) return null;
  if (hole.rope === 'down') return { kind: 'down' };
  if (ropeCarried(g)) return { kind: 'carried' };
  return null;
}

// "climb down" (December 3: "replace jump down the hole with climb down"): down the rope that
// hangs there, which stays; or with the rope you carry, untied, which goes with you. Never hurt.
function climbDown(g, ev) {
  if (!ropeWay(g)) return;
  jumpDown(g, ev, true);
}

// Is square i of this room under a hole you have come down, with no rope down it now?
const holeAboveAt = (room, i) => room.t[i] !== 'rope' && !!room.holesAbove?.some((h) => terrainGrid(room.t).idx(h.x, h.y) === i);

// A rope cut in two, with a dagger or the sword you carry: two ropes, each half as long. Only
// a whole one is cut. The piece goes where you can carry it, or at your feet.
const BLADES = new Set(['dagger', 'sword']);
const canCut = (g, it) => it?.key === 'rope' && it.yards == null && g.items.some((b) => BLADES.has(b.key));
function cutRope(g, i, ev) {
  const rope = g.items[i];
  if (g.edition !== 'esoteric' || !canCut(g, rope)) return;
  const half = CONFIG.rope.yards / 2;
  rope.yards = half;
  g.event = null;
  if (canCarry(g, 'rope')) gain(g, { key: 'rope', yards: half }, TEXT.log.cut);
  else {
    layDown(currentRoom(g), { key: 'rope', yards: half }, g.x, g.y);
    say(g, TEXT.log.cut, 'plain');
  }
  endTurn(g, ev);
}

// Down the hole: you land on the square under it, as down stairs, and nothing acts. Down a
// rope (`byRope`), you are never hurt. The room below knows the hole over it from now on.
function jumpDown(g, ev, byRope = false) {
  const room = currentRoom(g);
  const { below } = room.hole;
  if (!levelAt(g, below.depth)) return;
  goToFloor(g, below.depth, below.room, below.x, below.y);
  const under = currentRoom(g);
  (under.holesAbove ??= []).some((h) => h.x === below.x && h.y === below.y) || under.holesAbove.push({ x: below.x, y: below.y });
  sayDescend(g);
  if (!byRope) land(g);
  ev.push({ type: 'descend', by: 'hole' });
  g.turn++;
  pickUp(g, currentRoom(g));
  see(g);
  recallDue(g, ev);
}

// ---- afflictions (December 1) -------------------------------------------------------------
// "jumping down holes can lead you to sprains or breaking bones (afflictions)", "afflictions
// carry on past death". Landing from a jump, you may break a bone, or else sprain your ankle.
// Each heals after its own number of turns, through sleep and death alike; one you have again
// before it heals starts over. Each slows your steps; a broken bone also weakens your blows
// (CONFIG.afflictions). Claude's, provisional.

function land(g) {
  const f = CONFIG.fall;
  wearWorn(g, CONFIG.wears.landing, ['legs', 'feet']);
  // what you wear may soften it (nothing does now: the sneakers guard your feet, December 3)
  const soft = worn(g).reduce((m, w) => m * (w.falls ?? 1), 1);
  const r = float(g.fateRng);
  const id = r < f.broken * soft ? 'broken' : r < (f.broken + f.sprain) * soft ? 'sprain' : null;
  if (!id) return;
  afflict(g, id);
  say(g, id === 'broken' ? TEXT.affliction.gotBroken : TEXT.affliction.gotSprain, 'bad');
}

// With nothing on your feet, a step onto bare ground may cut them (December 3: "your feet
// will just start to bleed and stuff without them", the sneakers). Never on grass, nor on the
// top room's tiles. Its own chances, so they change nothing else's luck. Claude's rule.
function tread(g, room, c) {
  if (g.edition !== 'esoteric' || c !== 'floor' || room.style === 'tiled') return;
  if (worn(g).some((w) => w.feet)) return;
  g.feetRng ??= makeRng((g.seed ^ 0xf007) >>> 0);
  if (float(g.feetRng) >= CONFIG.feet.cut) return;
  const had = g.afflictions?.some((a) => a.id === 'feet');
  afflict(g, 'feet');
  if (!had) say(g, TEXT.affliction.gotFeet, 'bad');
}

function afflict(g, id) {
  g.afflictions ??= [];
  const until = g.turn + CONFIG.afflictions[id].heals;
  const had = g.afflictions.find((a) => a.id === id);
  if (had) had.until = Math.max(had.until, until);
  else g.afflictions.push({ id, until });
}

// What has healed by now goes, and the log says so.
function heal(g) {
  if (!g.afflictions?.length) return;
  for (const a of g.afflictions.filter((a) => g.turn >= a.until)) {
    g.afflictions.splice(g.afflictions.indexOf(a), 1);
    say(g, a.id === 'feet' ? TEXT.affliction.healsFeet : TEXT.affliction.heals(TEXT.affliction[a.id]), 'good');
  }
}

// How many turns a step takes: the slowest affliction's, or one.
const stepTurns = (g) => Math.max(1, ...(g.afflictions ?? []).map((a) => CONFIG.afflictions[a.id]?.slow ?? 1));

// Up the rope, out beside the hole.
function climbRope(g, ev) {
  const up = currentRoom(g).ropeUp;
  if (!up || !levelAt(g, up.depth)) return;
  goToFloor(g, up.depth, up.room, up.x, up.y);
  say(g, TEXT.log.ascend, 'story');
  ev.push({ type: 'ascend', by: 'rope' });
  g.turn++;
  see(g);
  recallDue(g, ev);
}

// ---- pushing and pulling (esoteric, November 28) -----------------------------------------
// "you can also pull and push objects like the chest". Beside a thing that moves, straight on
// (not from a corner), you can push it and pull it, only the way you stand to it ("you should
// only be able to push pull things in the direction you are", December 3; until then also to
// either side, from a page of which way). Pushing moves it one square straight away from you,
// and you step into the square it was in ("when you push you move into the space the object
// was in"). Pulling, you step straight back and it comes after you, into the square you were
// in. It goes only onto open ground with nothing on it, never into a wall; and over the hole,
// which it covers and never falls down ("they are too large to be pushed down the hole";
// December 6: "I should be able to push large objects over holes, they will cover the hole.
// not fall in"). A covered hole is the thing's square, and the hole again once the thing is
// off it; pushed on from over the hole, the thing goes and you stay, the open hole before
// you (Claude's ruling). Each is offered only while it can go. The chest and the closet both
// move, "with effort": each push or pull spends energy, a hidden stat, which comes back with
// time and sleep (CONFIG.energy; "which differs from tiredness which is more clock based").

// The things that move beside you, straight on: [{ what, x, y }]. And the one of a kind
// (`what`: 'chest', 'closet'), or null: between the two, each is its own push and pull.
const movablesBeside = (g) => around(g).filter((n) => n.straight && MOVABLE.has(n.t)).map((c) => ({ what: c.t, x: c.x, y: c.y }));
const movableBeside = (g, what) => movablesBeside(g).find((m) => m.what === what) ?? null;

// Can a thing be moved onto (x, y)? `you`: your square counts as free (you are leaving it).
function openForThing(g, room, x, y, you = false) {
  const { idx, size } = terrainGrid(room.t);
  if (x < 0 || y < 0 || x >= size || y >= size) return false;
  const t = room.t[idx(x, y)];
  if (t !== 'floor' && t !== 'grass' && t !== 'hole') return false; // not a wall; the hole it covers
  if (x === g.x && y === g.y && !you) return false;
  return !(toadAt(room, x, y) || motherAt(room, x, y) || looseAt(room, x, y) || corpseAt(room, x, y));
}

// Where a push or a pull would take it, and you: null if it can't go. Always the way you
// stand to it: a push straight away from you, a pull straight back toward you.
function shovePlan(g, mode, what) {
  const room = currentRoom(g);
  const thing = movableBeside(g, what);
  if (!thing) return null;
  const [dx, dy] = [thing.x - g.x, thing.y - g.y];
  if (mode === 'push') {
    // you step into its square as it goes, unless that is the hole it was covering
    const to = { x: thing.x + dx, y: thing.y + dy };
    if (!openForThing(g, room, to.x, to.y)) return null;
    const overHole = room[thing.what]?.under === 'hole';
    return { thing, to, you: overHole ? { x: g.x, y: g.y } : { x: thing.x, y: thing.y } };
  }
  const you = { x: g.x - dx, y: g.y - dy };
  const { idx, size } = terrainGrid(room.t);
  if (you.x < 0 || you.y < 0 || you.x >= size || you.y >= size) return null;
  const ground = room.t[idx(you.x, you.y)];
  if (!walkable(ground) || ground === 'stairs' || ground === 'door' || ground === 'golddoor') return null;
  if (toadAt(room, you.x, you.y) || motherAt(room, you.x, you.y)) return null;
  const to = { x: g.x, y: g.y };
  if (!openForThing(g, room, to.x, to.y, true)) return null;
  return { thing, to, you };
}

function shove(g, mode, what, ev) {
  const plan = shovePlan(g, mode, what);
  if (!plan) return;
  // "with effort": too little energy left, and it doesn't move
  if ((g.energy ?? CONFIG.energy.max) < CONFIG.energy.shove) return say(g, TEXT.log.spent, 'plain');
  g.energy = (g.energy ?? CONFIG.energy.max) - CONFIG.energy.shove;
  const room = currentRoom(g);
  const { idx } = terrainGrid(room.t);
  const { thing, to, you } = plan;
  const box = room[thing.what]; // the chest or the closet
  room.t[idx(thing.x, thing.y)] = box.under ?? 'floor';
  [g.x, g.y] = [you.x, you.y];
  say(g, (mode === 'push' ? TEXT.log.push : TEXT.log.pull)(TEXT.readout.who[thing.what]), 'plain');
  ev.push({ type: mode, x: to.x, y: to.y });
  box.under = room.t[idx(to.x, to.y)];
  room.t[idx(to.x, to.y)] = thing.what;
  [box.x, box.y] = [to.x, to.y];
  backTo(room, box); // its back to the wall it is against now, if any
  pickUp(g, room);
  endTurn(g, ev);
}

// Energy comes back with time: one every CONFIG.energy.back turns (December 3). Hidden.
function recover(g) {
  const { max, back } = CONFIG.energy;
  if (g.energy != null && g.energy < max && g.turn % back === 0) g.energy++;
}

// ---- carrying (November 28, December 1) --------------------------------------------------
// "there are extra large items, large, medium, and small , and tiny", "small you can put in
// your pockets if you have them", "weapons are too big for pockets, you need to find a
// holster/scabbard + a belt or a backpack", "so you can only carry one weapon at a time. torch
// counts as weapon"; then "holsters can hold a medium size items like most weapons and a torch
// - so not spear", "the belt + holster allows you to carry a medium sized object. pockets allow
// you to hold certain small objects and many tiny". Each thing you carry is somewhere (`at`):
// in your hands, which hold one thing; in a pocket, one small thing or a few tiny ones each; in
// a holster, one medium thing, while you wear a belt; in a pack; or worn. What has nowhere to
// go stays where it is. The pockets, belt, holsters and pack come from what you wear
// (CONFIG.carry.wear). Claude's rules. The archived original carries anything ('kept').

const sizeOf = (key) => CONFIG.carry.size[key] ?? 'medium';
const wornOf = (key) => CONFIG.carry.wear[key] ?? null;
// What kind of thing it is (CONFIG.items): 'weapon', 'clothing', 'armor', or null.
const kindOf = (key) => CONFIG.items[key]?.kind ?? null;
const isClothing = (key) => kindOf(key) === 'clothing';
// Where on you a piece of clothing is worn: one thing to each place.
const onOf = (key) => CONFIG.items[key]?.on ?? key;
// Where a thing is; one without a place (made before December 1, or by a test) is kept.
const atOf = (it) => it.at ?? (it.inHand ? 'hand' : 'kept');
// How many pockets a piece of clothing has: its own number, or its kind's (December 4:
// "amount of pocket and pocket size may differ").
const pocketsOf = (it) => it.pockets ?? wornOf(it.key)?.pockets ?? 0;
// What a thing you wear gives: its kind's, with its own pockets; ruined, nothing at all.
function givesOf(it) {
  const base = wornOf(it.key);
  if (!base || gone(it)) return {};
  return { ...base, pockets: pocketsOf(it), pocketSize: it.pocketSize ?? 'plain' };
}
const worn = (g) => g.items.filter((it) => atOf(it) === 'worn').map(givesOf);

// Where each kind of thing may go, in the order it goes there. Clothing goes on, if you have
// nothing on there, or else is carried as anything else its size is (December 4: "clothing
// worn [or not]").
function placesFor(key) {
  if (wornOf(key)) return ['worn', 'hand', 'pack'];
  const size = sizeOf(key);
  if (size === 'extra large') return [];
  if (size === 'tiny') return ['pocket', 'hand', 'pack'];
  if (size === 'small') return CONFIG.carry.notInPockets.includes(key) ? ['hand', 'pack'] : ['pocket', 'hand', 'pack'];
  if (size === 'medium') return ['hand', 'holster', 'pack'];
  return ['hand', 'pack'];
}

// How much each place holds, by what you wear. Your pockets: how many small things they hold
// between them (`small`), and how many tiny ones the pockets too small for anything else hold
// (`tiny`), by each pocket's size (CONFIG.carry.pocketHolds).
function capacity(g) {
  const on = worn(g);
  const sum = (k) => on.reduce((n, w) => n + (w[k] ?? 0), 0);
  const { pocketHolds, tinyInSmallPocket } = CONFIG.carry;
  const pocket = { small: 0, tiny: 0 };
  for (const w of on) {
    const each = pocketHolds[w.pocketSize] ?? 1;
    pocket.small += (w.pockets ?? 0) * each;
    if (!each) pocket.tiny += (w.pockets ?? 0) * tinyInSmallPocket;
  }
  return {
    hand: CONFIG.carry.hands,
    pocket,
    holster: on.some((w) => w.belt) ? sum('holsters') : 0,
    pack: sum('pack'),
    kept: Infinity,
  };
}

// Whether these things go together in a place that holds `cap`: one each, but in pockets tiny
// things go many to the room of one small thing, and into pockets too small for anything else.
function holds(cap, at, keys) {
  if (at !== 'pocket') return keys.length <= cap[at];
  const tiny = keys.filter((k) => sizeOf(k) === 'tiny').length;
  const small = keys.length - tiny;
  return small <= cap.pocket.small && tiny <= cap.pocket.tiny + (cap.pocket.small - small) * CONFIG.carry.tinyPerPocket;
}

// Whether `key` fits in place `at` beside what is there now, `but` aside. Worn: with nothing
// else on in the same place (one shirt, one pair of pants).
function fits(g, at, key, but = null) {
  if (at === 'worn') return !g.items.some((it) => it !== but && atOf(it) === 'worn' && onOf(it.key) === onOf(key));
  const there = g.items.filter((it) => it !== but && atOf(it) === at).map((it) => it.key);
  return holds(capacity(g), at, [...there, key]);
}

// Where a thing would go if you took it now, or null: nowhere.
function placeFor(g, key) {
  if (g.edition !== 'esoteric') return 'kept';
  return placesFor(key).find((at) => fits(g, at, key)) ?? null;
}
const canCarry = (g, key) => !!placeFor(g, key);
const held = (g) => g.items.find((it) => atOf(it) === 'hand') ?? null;
// Where what is in your hands could go out of them, `free` (a place it might leave) aside, or
// null. Never onto you: clothing is put on by choosing to.
const putAwayTo = (g, it, free = null) => placesFor(it.key).find((at) => at !== 'hand' && at !== 'worn' && fits(g, at, it.key, free)) ?? null;

function toadGoesHome(g, room) {
  const t = room.toad;
  t.lastSeen = null;
  // from another room, back to its own, if nothing else is in it
  const home = g.level.rooms[t.homeRoom ?? room.id] ?? room;
  if (home !== room && !home.toad) {
    room.toad = null;
    home.toad = t;
    t.x = -1; // nowhere yet: put where it slept, below
    room = home;
  }
  t.goal = null;
  if (t.x === t.home.x && t.y === t.home.y) return;
  const best = mayStand(g, room, t.home.x, t.home.y, t) ? [t.home.x, t.home.y] : nearestFree(g, room, t.home.x, t.home.y, t);
  if (best) [t.x, t.y] = best;
  else if (t.x < 0) [t.x, t.y] = [t.home.x, t.home.y];
}

// ---- your actions ------------------------------------------------------

// The arrows: a straight step.
function move(g, dir, ev) {
  step(g, STEP[dir][0], STEP[dir][1], ev);
}

// One step by (dx, dy), any of the eight ways: by arrow or by travel, the same thing.
// A diagonal that cuts a corner is no step at all.
function step(g, dx, dy, ev) {
  const room = currentRoom(g);
  const { idx, arrivals } = terrainGrid(room.t);
  const x = g.x + dx;
  const y = g.y + dy;
  if (!isStep(room.t, g.x, g.y, x, y)) return;
  const c = room.t[idx(x, y)];
  if (c === 'wall' || c === 'void') return; // no turn, nothing
  if (c === 'statue') return openBust(g, ev); // into the bust, never onto it: its event, no turn
  if (c === 'chest') return openChest(g, ev); // its page, no turn
  if (c === 'closet') return openCloset(g, ev); // open, and its page, no turn
  if (c === 'hole') return openHole(g, ev); // its page, no turn
  if (c === 'bed') return intoBed(g, x, y, ev);
  // She stays in the gap. Walking into her opens the encounter without spending a turn.
  // Her page is titled cloaked woman until she has spoken of her baby, on its first screen,
  // and MOTHER after ("it correctly changes CLOAKED WOMAN to MOTHER after she talks about
  // her baby", December 2).
  const mother = motherAt(room, x, y);
  if (mother) {
    const passages = paragraphs(TEXT.mother.opening);
    const title = mother.met ? TEXT.readout.who.motherKnown : TEXT.readout.who.mother;
    mother.met = true;
    return openEvent(g, { id: 'mother', title, passages }, ev);
  }
  if (c === 'golddoor') return goldDoor(g, room, x, y, ev);
  if ((c === 'stairs' && g.edition === 'esoteric') || c === 'upstairs') {
    // Stairs in the wall (esoteric, decisions 251, 257) are walked into, as a gap is, and
    // you go down or back up. Only a straight step reaches them.
    if (dx && dy) return;
    return c === 'stairs' ? descend(g, ev) : ascend(g, ev);
  }
  const toad = toadAt(room, x, y);
  if (toad) {
    // Into the toad asleep: its song, and no turn, as the bust (decision 155). Awake, it is
    // always hostile for now: a blow.
    if (toad.asleep) return openToad(g, ev);
    attack(g, room, toad, ev);
  } else if (c === 'door') {
    // a door is in the wall's ring: only a straight step reaches it
    const dir = DIRS.find((d) => STEP[d][0] === dx && STEP[d][1] === dy);
    if (!dir || room.nb[dir] === null) return;
    g.room = room.nb[dir];
    [g.x, g.y] = arrivals[OPP[dir]];
    ev.push({ type: 'room', dir });
    hearSounds(g);
  } else {
    g.x = x;
    g.y = y;
    pickUp(g, room);
    hearSounds(g);
    tread(g, room, c);
  }
  // a step with a sprain or a broken bone takes more than a turn (December 1)
  const turns = toad ? 1 : stepTurns(g);
  for (let k = 0; k < turns; k++) if (endTurn(g, ev).died) break;
}

// Walking into the golden door: with the key it opens (and that takes the turn);
// without it, nothing but a line.
function goldDoor(g, room, x, y, ev) {
  const { idx } = terrainGrid(room.t);
  if (!hasItem(g, 'key')) {
    say(g, TEXT.log.golddoorLocked, 'plain');
    return;
  }
  room.t[idx(x, y)] = 'opendoor';
  say(g, TEXT.log.golddoorOpens, 'good');
  ev.push({ type: 'unlock', x, y });
  endTurn(g, ev);
}

// You strike the toad. Asleep, it is always hit, and wakes.
function attack(g, room, toad, ev) {
  const hit = toad.asleep || chance(g.rng, CONFIG.playerHits);
  wake(g, toad);
  const dmg = hit ? playerDamage(g) : 0;
  ev.push({ type: 'attack', by: 'player', x: toad.x, y: toad.y, hit, dmg });
  if (!hit) {
    say(g, TEXT.log.youMissToad, 'plain');
    return;
  }
  say(g, TEXT.log.youHitToad(dmg), 'plain');
  wound(g, room, toad, dmg, ev);
}

// The toad takes dmg; at none left it dies, and its corpse keeps its key. In the esoteric
// edition its locket was inside it ("the locket is inside, when you kill it", December 2):
// its corpse holds it, the key in it.
function wound(g, room, toad, dmg, ev) {
  toad.hp -= dmg;
  if (toad.hp <= 0) {
    room.toad = null;
    // its key, on its corpse; in the esoteric edition, in its locket
    const hasKey = toad.key && !hasItem(g, 'key');
    const kept = g.edition === 'esoteric' ? locket() : { key: 'key' };
    room.corpses.push({ x: toad.x, y: toad.y, items: hasKey ? [kept] : [] });
    say(g, TEXT.log.toadDies, 'good');
    ev.push({ type: 'kill', x: toad.x, y: toad.y });
  }
}

// ---- throwing (esoteric, decision 307) --------------------------------------------
// A thrown item leaves you and takes the turn. If the toad is in sight it flies to it:
// the toad wakes, the sword wounds it as a blow with it would, and the item lands where
// the toad is. Otherwise it lands on an open square in sight two or three steps away, or
// nearer if there is none. It lies there, drawn, until you step on it and pick it up.

const looseIn = (room) => (room.loose ??= []);
const looseAt = (room, x, y) => looseIn(room).find((it) => it.x === x && it.y === y) ?? null;

// ---- what lies on the ground (December 4) ---------------------------------------------------
// "clothing can be dropped on the ground, where it will form pile of clothing. clothes can be
// dropped on top of clothes", "only clothing stacks when dropped thrown - other items get their
// own squares". A thing put down, thrown, or fallen out of a pocket comes to lie where it lands
// if nothing lies there, or, clothing, if only clothing does; else on the nearest open square
// that will have it, going round the ground from there. Claude's: nearest is by steps over open
// ground, the eight ways.
const LIES_ON = new Set(['floor', 'grass', 'entrance', 'opendoor', 'rope']);
function mayLie(room, key, x, y) {
  const there = looseIn(room).filter((it) => it.x === x && it.y === y);
  return !there.length || (isClothing(key) && there.every((it) => isClothing(it.key)));
}
function lieAt(room, key, x, y) {
  if (mayLie(room, key, x, y)) return { x, y };
  const { idx, size } = terrainGrid(room.t);
  const seen = new Set([idx(x, y)]);
  let ring = [{ x, y }];
  while (ring.length) {
    const next = [];
    for (const c of ring) {
      // the straight ways first, then the corners
      for (const [dx, dy] of NEIGHBOURS) {
        const [nx, ny] = [c.x + dx, c.y + dy];
        if (nx < 0 || ny < 0 || nx >= size || ny >= size || seen.has(idx(nx, ny))) continue;
        seen.add(idx(nx, ny));
        if (!LIES_ON.has(room.t[idx(nx, ny)])) continue;
        if (mayLie(room, key, nx, ny)) return { x: nx, y: ny };
        next.push({ x: nx, y: ny });
      }
    }
    ring = next;
  }
  return { x, y }; // nowhere else: where it landed after all
}
// Lay it down at (x, y), or as near as it may lie: where it lies.
function layDown(room, it, x, y) {
  const at = lieAt(room, it.key, x, y);
  looseIn(room).push({ ...it, x: at.x, y: at.y });
  return at;
}

// ---- throwing (esoteric, November 28) -------------------------------------------------------
// "there is a throw action in the abilities menu. you select an item to throw then where to
// throw it. down the hole means it shows up there". Choosing an item to throw (from the
// abilities, or its own page) leaves you aiming: the next tap on the map is where. It flies
// in a straight line: it stops at the toad if the toad is in the way, and wakes and wounds it;
// short of a wall or anything else in the way; and a hole it is thrown at, it goes down, and
// shows up on the square under it. Tapping yourself, or doing anything else, puts it away.

function startAim(g, i) {
  if (!g.items[i]) return;
  g.event = null;
  g.aiming = { item: i };
  say(g, TEXT.log.throwWhere, 'plain');
}

// The squares from (ax, ay) to (bx, by), the first left out (Bresenham).
function lineFrom(ax, ay, bx, by) {
  const out = [];
  const dx = Math.abs(bx - ax);
  const dy = -Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1;
  const sy = ay < by ? 1 : -1;
  let err = dx + dy;
  let [x, y] = [ax, ay];
  while (x !== bx || y !== by) {
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
    out.push({ x, y });
  }
  return out;
}

const FLIES_OVER = new Set(['floor', 'grass', 'entrance', 'opendoor', 'rope', 'hole']);

// Where a throw at (tx, ty) goes: { path, land, toad, down }. path: the squares it crosses,
// to show while aiming.
function throwLine(g, tx, ty) {
  const room = currentRoom(g);
  const { idx } = terrainGrid(room.t);
  const path = [];
  let land = { x: g.x, y: g.y };
  for (const c of lineFrom(g.x, g.y, tx, ty)) {
    const t = room.t[idx(c.x, c.y)];
    if (!FLIES_OVER.has(t) || motherAt(room, c.x, c.y)) break;
    path.push(c);
    const toad = toadAt(room, c.x, c.y);
    if (toad) return { path, land: c, toad, down: false };
    if (t === 'hole') {
      if (c.x === tx && c.y === ty) return { path, land: c, toad: null, down: true };
      continue; // over it, not into it
    }
    land = c;
  }
  return { path, land, toad: null, down: false };
}

function throwAt(g, tx, ty, ev) {
  const i = g.aiming.item;
  g.aiming = null;
  const it = g.items[i];
  if (!it || (tx === g.x && ty === g.y)) return;
  const room = currentRoom(g);
  const name = nameOf(it);
  const { inHand, at, lit, ...rest } = it;
  const line = throwLine(g, tx, ty);
  g.items.splice(i, 1);
  // a weapon may wear where it lands, more likely down a hole; it never goes (December 2:
  // "thrown weapons and items don't gone, just go to ruined or diminished")
  const was = it.ruin ?? 0;
  const ruin = g.edition === 'esoteric' ? Math.min(LAST, was + wearing(g, it.key, line.down)) : was;
  const landed = ruin ? { ...rest, ruin } : rest;
  let lies = line.land;
  if (line.toad) {
    const t = line.toad;
    lies = layDown(room, landed, t.x, t.y);
    const dmg = HOLDABLE.has(it.key) ? weaponDamage(g, it) : 0;
    wake(g, t);
    ev.push({ type: 'attack', by: 'player', x: t.x, y: t.y, hit: true, dmg });
    say(g, TEXT.log.thrownHits(name, dmg), 'plain');
    if (dmg) wound(g, room, t, dmg, ev);
  } else if (line.down) {
    const b = holeBelow(g, room.hole);
    if (b) layDown(b.room, landed, room.hole.below.x, room.hole.below.y);
    say(g, TEXT.log.throwsDown(name), 'plain');
  } else {
    lies = layDown(room, landed, line.land.x, line.land.y);
    say(g, TEXT.log.throws(name), 'plain');
  }
  // what wore where you can see it is said; down the hole, you find out when you get there
  if (ruin > was && !line.down) sayWorn(g, landed);
  ev.push({ type: 'throw', x: lies.x, y: lies.y });
  endTurn(g, ev);
}

// ---- condition (December 4) -----------------------------------------------------------------
// "when you click on an item you'll see the details about and then what kind of condition it's
// in. good, fair, poor, broken/ruined", "items become broken, clothes get ruined". A thing's
// `ruin` is how many steps it has worn: none good, one fair, two poor, and at three (LAST) it is
// broken, or ruined if it is clothing, where it stays (December 2: nothing is ever gone). It was
// whole, diminished, ruined, said before the name, until then. What has a condition is what
// wears: weapons, clothing and armor. Claude's reading: broken and ruined are said wherever the
// thing is named with how it is (its brackets, the ground's readout); good, fair and poor only
// on its page.
const CONDITION = ['good', 'fair', 'poor'];
const LAST = CONDITION.length;
const hasCondition = (key) => !!kindOf(key);
const gone = (it) => (it?.ruin ?? 0) >= LAST;
const goneWord = (it) => (isClothing(it.key) ? TEXT.condition.ruined : TEXT.condition.broken);
const conditionOf = (it) => (gone(it) ? goneWord(it) : TEXT.condition[CONDITION[it.ruin ?? 0]]);
// broken or ruined, of a thing that is; else null
const brokenWord = (it) => (hasCondition(it.key) && gone(it) ? goneWord(it) : null);

// A thing's name: what kind of thing it is, plainly ("shirts will be shirts, pants will be
// pants", December 4). How it is is not in its name.
export function nameOf(it) {
  return TEXT.thing[it.key];
}

// The log's line for a thing that has just worn a step: the condition it is in now, or that it
// is broken (ruined, of clothing).
function sayWorn(g, it) {
  const name = TEXT.thing[it.key];
  say(g, gone(it) ? TEXT.log.breaks(name, goneWord(it)) : TEXT.log.wears(name, conditionOf(it)), 'plain');
}

// What you wear wears too (December 4: "clothes get ruined"). With the chance p, one thing
// you have on (on one of `where`, if given) wears a step. It is said only when that ruins it,
// and only if the action has room for the line: the rest you find on its page. Ruined, it
// gives nothing, and what was in its pockets goes elsewhere or down at your feet. Its own
// chances, so they change no other luck. Claude's rule.
function wearWorn(g, p, where = null) {
  if (g.edition !== 'esoteric') return;
  const on = g.items.filter((it) => atOf(it) === 'worn' && !gone(it) && (!where || where.includes(onOf(it.key))));
  if (!on.length) return;
  g.wearRng ??= makeRng((g.seed ^ 0xc107) >>> 0);
  if (float(g.wearRng) >= p) return;
  const it = pick(g.wearRng, on);
  it.ruin = (it.ruin ?? 0) + 1;
  if (!gone(it)) return;
  const line = TEXT.log.breaks(TEXT.thing[it.key], goneWord(it));
  if (canSay(g, line)) say(g, line, 'plain');
  resettle(g);
}

// How many steps a thrown thing wears, "according to some calculus" (December 2), Claude's:
// only a weapon, by its kind ("throwing a weapon can break it depending on the kind of
// weapon", December 1), more likely down a hole ("throwing down a hole can break it even
// more"), and a hard landing, a share of those, two steps.
function wearing(g, key, down) {
  const { thrown, downHole, hard } = CONFIG.wears;
  const p = Math.min(1, (thrown[key] ?? 0) * (down ? downHole : 1));
  if (!p) return 0;
  const r = float(g.fateRng);
  return r < p * hard ? 2 : r < p ? 1 : 0;
}

// Your strength in a blow: less with a broken bone.
function strength(g) {
  const k = g.afflictions?.reduce((m, a) => m * (CONFIG.afflictions[a.id]?.strength ?? 1), 1) ?? 1;
  return g.str * k;
}

// What a weapon does in a blow, held or thrown: strength times its own number.
function weaponDamage(g, weapon) {
  // less as it wears; broken, no more than your bare hands
  const per = gone(weapon) ? CONFIG.fistDamagePerStr : CONFIG.weaponDamagePerStr[weapon.key] * CONFIG.wears.damage[weapon.ruin ?? 0];
  let dmg = Math.max(1, Math.round(strength(g) * per));
  if (weapon.enchanted) dmg += CONFIG.enchant.swordDamage * (weapon.strong ? 2 : 1);
  return dmg;
}

// Stepping onto items on the floor picks them up, as part of the step.
function pickUp(g, room) {
  const here = looseIn(room).filter((it) => it.x === g.x && it.y === g.y);
  if (!here.length) return;
  let refused = false;
  for (const it of here) {
    // what is too large to carry with what you have stays where it is
    if (!canCarry(g, it.key)) {
      refused = true;
      continue;
    }
    room.loose.splice(room.loose.indexOf(it), 1);
    const { x, y, ...rest } = it;
    gain(g, rest, TEXT.log.pickUp(nameOf(it)));
  }
  if (refused) say(g, TEXT.log.handsFull, 'plain');
}

function contextId(g) {
  if (g.inv) return 'inspect';
  const room = currentRoom(g);
  const { idx } = terrainGrid(room.t);
  if (room.t[idx(g.x, g.y)] === 'stairs') return 'stairs';
  if (corpseAt(room, g.x, g.y)) return 'corpse';
  // The esoteric edition has no sense: the ground is inspected where there is
  // something to it, in the grass, while it has something new to tell (December 5), and
  // otherwise the first place has nothing.
  if (g.edition === 'esoteric') return room.t[idx(g.x, g.y)] === 'grass' && worthInspecting(g) ? 'inspect' : null;
  return 'sense';
}

// The esoteric edition's variable actions, by where you stand and what is about:
// the ground's first, then resting and digging. Waiting is always offered beside them.
// Only what would do something you have not had from it (December 5: "make sure extraneous
// abilities aren't shown. Like you don't need to inspect the purple grass twice"): the grass
// while it has something new to tell, and digging unless the ground has told you it is empty
// and still is.
function variableIds(g) {
  const ids = [];
  const room = currentRoom(g);
  const { idx } = terrainGrid(room.t);
  const ground = room.t[idx(g.x, g.y)];
  if (ground === 'stairs') ids.push('stairs');
  if (corpseAt(room, g.x, g.y)) ids.push('corpse');
  if (ground === 'grass' && worthInspecting(g)) ids.push('inspect');
  // on the rope down from a hole: up it ("so you can get back up")
  if (ground === 'rope' && room.ropeUp) ids.push('climb');
  // the torch in your hands, at a lantern beside you
  if (canLightTorch(g)) ids.push('light');
  // the rope is tied only at the hole, on its page, since December 3 ("you can no longer tie
  // the rope to items, when there's chance to use it you'll see")
  // each thing that moves, straight beside you, each way it can go now
  for (const thing of movablesBeside(g)) {
    for (const mode of ['push', 'pull']) if (shovePlan(g, mode, thing.what)) ids.push(`${mode}:${thing.what}`);
  }
  // no rest (December 3: "there's no more rest ability")
  if (!awakeInSight(g) && g.knowsWorms && canDig(g) && !(room.toldWorms === 'still' && wormsNow(room) === 'still')) ids.push('dig');
  return ids;
}

// The row's two places, and what is in each: [id or null, id or null]. A thing to do keeps its
// place while it is offered, and a new one takes a free place; with none free it stays in the
// star's list (December 6: "when I pull an object or whatever and then the push becomes
// available, it should not switch places with the pull"). A new one takes the first place if
// it is free, but a push the second: so a pull is in the first place and a push in the second
// whichever comes first, and neither ever comes where the other just was. So a place can be
// empty with the other full: the pull gone, the push stays where it was. `g.row` is the row
// as it was when you last acted on the map (act keeps it).
function rowPlaces(g) {
  const ids = variableIds(g);
  const row = [0, 1].map((p) => (g.row?.[p] && ids.includes(g.row[p]) ? g.row[p] : null));
  for (const id of ids) {
    if (row.includes(id)) continue;
    const free = (id.startsWith('push:') ? [1, 0] : [0, 1]).find((p) => row[p] === null);
    if (free === undefined) break;
    row[free] = id;
  }
  return row;
}

// Ground-specific actions come first. The map only needs a second shortcut
// when there is something useful to do here; the full list also offers waiting.
function abilityIds(g, shortcutsOnly = false) {
  if (g.edition === 'esoteric') {
    // those on the row first, as they stand on it
    const row = rowPlaces(g).filter(Boolean);
    if (shortcutsOnly) return row;
    const ids = [...row, ...variableIds(g).filter((id) => !row.includes(id))];
    // sense first in the list, when it would show something new (December 5); on the map it
    // has a place of its own, at the start of wait's line (the view's `sense`), so it is not
    // one of the two beside it
    if (worthSensing(g)) ids.unshift('sense');
    if (g.knowsImbue) ids.push('imbue');
    if (g.items.length) ids.push('throw');
    ids.push('wait');
    return ids;
  }
  const here = contextId(g);
  const ids = [here];
  if (here === 'stairs' && corpseHere(g)) ids.push('corpse');
  const quiet = !awakeInSight(g);
  if (quiet && g.hp < g.maxHp) ids.push('rest');
  if (quiet && g.knowsWorms && canDig(g)) ids.push('dig');
  if (here !== 'sense') ids.push('sense');
  if (shortcutsOnly) return ids.slice(0, 2);
  ids.push('wait');
  if (quiet && g.hp === g.maxHp) ids.push('rest');
  return ids;
}

// An ability's colour, by name, one of The Way of Tarot's eleven (December 4: "different
// abilities should have different colors. use jodos color guide to determine"): by what the
// ability is, whatever it is done to (CONFIG.abilityColors).
function abilityColor(id) {
  return CONFIG.abilityColors[String(id ?? '').split(':')[0]] ?? null;
}

function abilityLabel(id) {
  if (id === 'throw') return TEXT.item.throw;
  const [verb, what] = String(id ?? '').split(':');
  if (what) return TEXT.ability[verb](TEXT.readout.who[what]);
  if (id === 'light') return TEXT.ability[id];
  return id === 'wait' ? TEXT.button.waitName : TEXT.context[id] ?? TEXT.menu[id];
}

function runAbility(g, id, ev) {
  const [verb, what] = String(id ?? '').split(':');
  if (verb === 'push' || verb === 'pull') return shove(g, verb, what, ev);
  switch (id) {
    case 'stairs': return descend(g, ev);
    case 'corpse': return openMenu(g, 'corpse');
    case 'sense': return g.edition === 'esoteric' ? senseRoom(g, ev) : sense(g, ev);
    case 'wait': return wait(g, ev);
    case 'rest': return rest(g, ev);
    case 'dig': return dig(g, ev);
    case 'inspect': return inspectGround(g, ev);
    case 'climb': return climbRope(g, ev);
    case 'light': return lightTorch(g, ev);
    case 'throw': {
      // what you carry, to choose one; then where (startAim)
      const lines = [TEXT.item.throw];
      return openEvent(g, { id: 'throw', passages: paragraphs(lines) }, ev);
    }
    case 'imbue': {
      const lines = [TEXT.menu.imbue];
      return openEvent(g, { id: 'imbue', passages: paragraphs(lines) }, ev);
    }
  }
}

// ---- sense (December 3) ----------------------------------------------------------
// "I want to have a sense ability that opens up a subpage when you use it": a page of four
// paragraphs, "sight / sounds / smell / feel of air". Later that day: "we should change things
// when you sense you get ambient details not so much descriptions of what is the room": each
// paragraph is what the place is like to that sense, the room's own line and what carries in
// from next door (a sound and moving air, with their side; smells, with none), and never what
// stands in the room. The pattern of his lines is at TEXT.sense and in design.md, Sense. A sentence he has not written yet, a slot in text.js, is left off the
// page, and so is a paragraph with nothing in it ("build it how you can we'll fill in as it
// goes").
//
// "sensing should also create a screen of different color. rooms project a color which can
// clue you into things", "you get this when you sense": the page is the colour its room
// projects. December 4: "choose a color for every sense page, or programatically determine
// it": it is worked out from the room as it is when you sense (senseColor, below), so every
// room has one, and it changes as the room does. The screen has the shades.

// His "room/passage": a room whose open ground is one square wide all along, nowhere two
// squares across both ways, is a passage.
function spaceOf(room) {
  const { size, idx } = terrainGrid(room.t);
  const open = (x, y) => room.t[idx(x, y)] !== 'wall' && room.t[idx(x, y)] !== 'void';
  for (let y = 1; y + 1 < size - 1; y++) {
    for (let x = 1; x + 1 < size - 1; x++) {
      if (open(x, y) && open(x + 1, y) && open(x, y + 1) && open(x + 1, y + 1)) return 'room';
    }
  }
  return 'passage';
}

// The four paragraphs of the room you are in: each a list of sentences, in order, slots and
// all (sensePage leaves those off). Which sounds, smells and air carry into a room, and from
// which side, is set where the floor is made (room.sense), until what makes them is in the
// game ("at some point in the dungeon there will be a vent and air flows from room to room").
//
// A thing in the room is on the page only as the source of what you sense. The cloaked woman,
// while she is in the room, gives its look (the cast of her light) and its sound (her whistle,
// from her by her name as you know it); the room's smell and feel are its own.
function senseParts(g) {
  const S = TEXT.sense;
  const room = currentRoom(g);
  const { id, rumble, faint, breeze } = room.sense ?? {};
  const own = S.room[id] ?? (room.style === 'tiled' ? S.room.top : S.room.cave);
  const space = S.space[spaceOf(room)];
  const her = room.mother ? S.mother : null;
  return {
    sight: [her ? her.cast(space) : own.sight ?? S.rock(space)],
    sounds: her ? [her.whistle(her.who[room.mother.met ? 'known' : 'unknown'])] : rumble ? [S.rumble(S.side[rumble])] : [own.silence],
    smell: [own.smell, faint ? S.faint : null],
    feel: [own.feel, breeze ? S.breeze(S.side[breeze]) : null],
  };
}

// The colour the room projects, by name, for its page ("choose a color for every sense page,
// or programatically determine it", "you can use jodorowsky's color system", December 4).
// What can be true of a room, by the names CONFIG.sense.projects puts in order and gives a
// colour: the first that is true of the room now is its colour, else CONFIG.sense.bare. So the
// colour is a clue to what is there, seen or not: the toad's room is one colour with the toad
// asleep in it, another with it hostile, another with it away, another with its worms eaten.
const PROJECTS = {
  mother: (room) => !!room.mother,
  hostile: (room) => !!room.toad && !room.toad.asleep && !room.toad.calm,
  animal: (room) => !!room.toad,
  glowing: (room) => grassOf(room) === 'glowing' && room.t.includes('grass'),
  worms: (room) => (room.worms?.now ?? 0) > 0 && room.t.includes('grass'),
  magic: (room) => !!room.statue,
  built: (room) => room.style === 'tiled',
  down: (room) => room.t.includes('stairs') || room.t.includes('hole'),
  up: (room) => room.t.includes('upstairs') || room.t.includes('rope') || !!room.holesAbove?.length,
  grass: (room) => room.t.includes('grass'),
  lantern: (room) => !!room.lanterns?.length,
};
export function senseColor(room) {
  return CONFIG.sense.projects.find(([what]) => PROJECTS[what](room))?.[1] ?? CONFIG.sense.bare;
}

// The page: a paragraph for each sense that has something written, its sentences together
// with full stops between them and none at the end.
function sensePage(g) {
  const parts = senseParts(g);
  return ['sight', 'sounds', 'smell', 'feel']
    .map((k) => parts[k].filter((s) => s && !isSlot(s)).join('. '))
    .filter(Boolean);
}

// Sensing: a turn, quietly, then the page, unless the turn killed you or brought a memory.
// The room keeps what its page was, so sense is offered only when it would show something new.
function senseRoom(g, ev) {
  const r = endTurn(g, ev, null, false);
  if (r.died || g.event) return;
  openEvent(g, { id: 'sense', color: senseColor(currentRoom(g)), passages: paragraphs(sensePage(g)) }, ev);
  currentRoom(g).sensedAs = senseNow(g);
}

// What sensing here would show now: the page's colour and its paragraphs.
const senseNow = (g) => JSON.stringify([senseColor(currentRoom(g)), sensePage(g)]);

// Would sensing show you anything you haven't had from it here (December 5: "hide sense if
// sense would reveal nothing new")? Until you have sensed the room, and again when the page
// would not be the one you had: the room or what carries in from beside it has changed.
const worthSensing = (g) => currentRoom(g).sensedAs !== senseNow(g);

// ---- the bust of DEE -----------------------------------------------------------

function besideStatue(g) {
  const s = currentRoom(g).statue;
  return !!s && chebyshev(g.x, g.y, s.x, s.y) === 1;
}

// An item that still holds a memory you have not got back.
function holdsMemory(g, it) {
  const m = MEMORY_OF[it.key];
  return !!m && !g.memories.includes(m);
}

// Stepping beside the bust with an item that holds a memory: sounds, once each time you come near.
function hearSounds(g) {
  // sounds were sensed: the esoteric edition starts over without them (November 20)
  if (g.edition === 'esoteric') return;
  const s = currentRoom(g).statue;
  if (!s || chebyshev(g.x, g.y, s.x, s.y) > 1) {
    g.heardSounds = false; // away from it: the next approach is a new one
    return;
  }
  if (g.heardSounds || !besideStatue(g) || !g.items.some((it) => holdsMemory(g, it))) return;
  g.heardSounds = true;
  say(g, TEXT.log.sounds, g.edition === 'esoteric' ? 'observe' : 'sense');
}

// Noise: a sleeping animal in the room may wake. Anything noisy calls this.
function makeNoise(g, ev) {
  const room = currentRoom(g);
  const toad = room.toad;
  if (toad && toad.asleep && chance(g.rng, CONFIG.noiseWakes)) {
    wake(g, toad);
    if (sightFrom(g, room)[terrainGrid(room.t).idx(toad.x, toad.y)]) say(g, TEXT.log.toadWakes, 'plain');
  }
  ev.push({ type: 'noise' });
}

// Putting item i in the opening: it is enchanted, once, and is noise. A memory in it
// comes back at once (its event takes the bust's place). Returns the line the event shows;
// nothing of it goes in the log.
function enchant(g, i, ev) {
  const it = g.items[i];
  if (it.enchanted) return TEXT.dee.nothingMore;
  const memory = holdsMemory(g, it) ? MEMORY_OF[it.key] : null;
  it.enchanted = true;
  if (memory) it.strong = true;
  ev.push({ type: 'enchant', key: it.key });
  makeNoise(g, ev);
  if (memory) recall(g, memory, ev);
  return TEXT.dee.enchants;
}

function descend(g, ev) {
  const esoteric = g.edition === 'esoteric';
  // esoteric: each floor is kept as you left it, so you can go back up and down again
  // (decision 257). The stairs up below are on the other side of the screen from these, in
  // the same row or column, so you come out going the way you went in (decision 340).
  let up = null;
  const s = g.level.stairs;
  if (esoteric && s?.side) {
    const edge = terrainGrid(g.level.rooms[s.room].t).size - 1;
    const across = s.side === 'e' || s.side === 'w';
    up = { x: across ? edge - s.x : s.x, y: across ? s.y : edge - s.y, side: OPP[s.side] };
  }
  if (esoteric) g.floors[g.depth] = g.level;
  g.depth++;
  g.level = (esoteric && g.floors[g.depth]) || makeLevel(g.rng, g.depth, g.edition, up);
  const e = g.level.entrance;
  g.room = e.room;
  g.x = e.x;
  g.y = e.y;
  clearUnder(g);
  g.menu = null;
  g.inv = null;
  g.going = null;
  sayDescend(g);
  ev.push({ type: 'descend' });
  g.turn++; // nothing acts this turn
  see(g);
  recallDue(g, ev);
}

// Up the stairs you came down (esoteric): back to the floor above as you left it, just
// inside its stairs down (decision 257).
function ascend(g, ev) {
  const above = g.floors[g.depth - 1];
  if (!above) return;
  g.floors[g.depth] = g.level;
  g.depth--;
  g.level = above;
  const s = above.stairs;
  g.room = s.room;
  g.x = s.x - STEP[s.side][0];
  g.y = s.y - STEP[s.side][1];
  clearUnder(g);
  g.menu = null;
  g.inv = null;
  g.going = null;
  say(g, TEXT.log.ascend, 'story');
  ev.push({ type: 'ascend' });
  g.turn++; // nothing acts this turn
  see(g);
  recallDue(g, ev);
}

// The room's own lines, in order: [{ id, text, worms }]. Only the toad's room has any yet;
// its last tells of the worms. The archived original's only: the esoteric edition starts
// over without what was sensed ("in general we should remove everything else that we
// sense, we're starting over with game content", November 20).
function roomLines(g) {
  if (g.edition === 'esoteric' || g.room !== g.level.toadRoom) return [];
  const last = TEXT.toadRoom.length - 1;
  return TEXT.toadRoom.map((text, k) => ({ id: `toad.${k}`, text, worms: k === last }));
}

// Within CONFIG.observeClose steps of you (eight ways).
const isNear = (g, x, y) => chebyshev(x, y, g.x, g.y) <= CONFIG.observeClose;

// Everything a sensing could find now, in order: the room's own lines. Sense is ambient: the
// air, a feeling, the ground and what is under it. What is about a thing you can point at is
// observed, never sensed (decision 180).
function senseFinds(g) {
  return roomLines(g);
}

// How sensing goes out (decision 113, "for now"): from you, a step at a time, to every
// cell it can go, which is anything you could walk on, and through the toad. What stands
// in its way (a wall, the locked golden door, the bust) takes it in and passes it no
// further. Returns [{ x, y, d, absorb }] in the order it gets there: d is the step it
// arrives on (you are 0); absorb, the cell takes it in. Steps go eight ways, and never
// cut a corner; a cell that takes it in is reached from any of the eight round it.
const SENSE_STOPS = new Set(['wall', 'golddoor', 'statue']);
function senseWave(g) {
  const room = currentRoom(g);
  const { size, idx } = terrainGrid(room.t);
  const d = new Array(room.t.length).fill(-1);
  const wave = [];
  const start = idx(g.x, g.y);
  d[start] = 0;
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const x = i % size;
    const y = (i - x) / size;
    wave.push({ x, y, d: d[i], absorb: false });
    for (const [dx, dy] of NEIGHBOURS) {
      const [nx, ny] = [x + dx, y + dy];
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const n = idx(nx, ny);
      if (d[n] >= 0 || SENSE_STOPS.has(room.t[n]) || cutsCorner(room.t, x, y, dx, dy)) continue;
      d[n] = d[i] + 1;
      queue.push(n);
    }
  }
  // what takes it in: a stop beside a reached cell, one step after the nearest of them
  const taken = [];
  for (let i = 0; i < room.t.length; i++) {
    if (d[i] >= 0 || !SENSE_STOPS.has(room.t[i])) continue;
    const x = i % size;
    const y = (i - x) / size;
    let near = -1;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const [nx, ny] = [x + dx, y + dy];
        if ((dx || dy) && nx >= 0 && ny >= 0 && nx < size && ny < size) {
          const k = d[idx(nx, ny)];
          if (k >= 0 && (near < 0 || k < near)) near = k;
        }
      }
    }
    if (near >= 0) taken.push({ x, y, d: near + 1, absorb: true });
  }
  return wave.concat(taken).sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
}

// ---- noticing: like Brogue's searching (decisions 114, 118, 119) ----------------
// What is unknown about a unit is shown once you have noticed it: from then on it blinks
// while it has something you have not observed. Marks are kept by the room, for good.
// Sensing is the strong search: every unit its wave reaches or that takes it in is noticed,
// and it finds one new thing. Without trying, each turn, you may notice a unit in sight (the
// nearer, the likelier), and now and then a secret of the room comes to you.
const noticedIn = (room) => room.noticed || (room.noticed = {});

function noticeSensed(g, wave) {
  const room = currentRoom(g);
  const marks = noticedIn(room);
  for (const c of wave) {
    if (room.toad && room.toad.x === c.x && room.toad.y === c.y) marks.toad = true;
    if (room.statue && room.statue.x === c.x && room.statue.y === c.y) marks.statue = true;
  }
}

// The units of a room you have not noticed: [kind, x, y].
function unnoticed(room) {
  const marks = noticedIn(room);
  const out = [];
  if (room.toad && !marks.toad) out.push(['toad', room.toad.x, room.toad.y]);
  if (room.statue && !marks.statue) out.push(['statue', room.statue.x, room.statue.y]);
  return out;
}

// The chance, this turn, of noticing a unit this many steps away without trying.
export function noticeChance(steps) {
  const { near, reach } = CONFIG.notice;
  return near * Math.max(0, 1 - (steps - 1) / reach);
}

function noticeIdly(g) {
  // The esoteric edition notices nothing about a thing by itself: what is about a thing comes
  // only from holding on it ("those observations can only occur with direct targeting",
  // November 23). What comes unasked is the place's, once (sayUnbidden).
  if (g.edition === 'esoteric') return;
  const room = currentRoom(g);
  const { idx } = terrainGrid(room.t);
  const vis = fov(room.t, g.x, g.y);
  for (const [kind, x, y] of unnoticed(room)) {
    if (!vis[idx(x, y)] || !hasNew(g, unitCycle(g, room, kind))) continue;
    if (chance(g.noticeRng, noticeChance(chebyshev(x, y, g.x, g.y)))) noticedIn(room)[kind] = true;
  }
  // a secret of the room, unbidden: its next line, but never the worms, which only sensing
  // tells ("worms are down there only happen when you sense"). Never what a unit has to find.
  const line = roomLines(g).find((l) => !g.sensed[l.id]);
  if (line && !line.worms && chance(g.noticeRng, CONFIG.notice.secret) && canSay(g, line.text)) {
    say(g, line.text, 'sense');
    g.sensed[line.id] = true;
  }
}

// Waiting a turn. In the esoteric edition a memory on its way back may come now instead of
// later ("if you wait you may also make more observations or gain new memories", decision 297).
function wait(g, ev) {
  if (g.edition !== 'esoteric') return endTurn(g, ev);
  if (g.recall && g.recall.turn > g.turn + 1 && chance(g.noticeRng, CONFIG.memoryWait)) g.recall.turn = g.turn + 1;
  return endTurn(g, ev);
}

// Inspecting the grass you stand in (esoteric), by its kind. The glowing grass of the first
// room: what it looks like. The purple-green grass of the toad's room: the ground struggling
// under your hand, and the first time, that you can dig for worms now ("purple green grass
// will have worms underneath which you will realize after inspecting"). Plain grass: its
// line, going round as observing does.
function inspectGround(g, ev) {
  ev.push({ type: 'inspect', x: g.x, y: g.y });
  const room = currentRoom(g);
  const kind = grassOf(room);
  endTurn(g, ev, () => {
    if (kind === 'purple') {
      // with no worms left in it, the ground is still (December 2): his to write
      const lines = TEXT.inspect.purple;
      const told = wormsNow(room);
      const line = lines[told];
      if (!canSay(g, line)) return;
      say(g, line, 'observe');
      room.toldWorms = told;
      // An ability gained is said with what gained it, though the two run past two lines:
      // his two lines, one after the other (provisional).
      if (!g.knowsWorms) say(g, lines.gained, 'good');
      g.knowsWorms = true;
      return;
    }
    const { name, list } = grassLines(kind);
    const last = list.findIndex((it) => it.id === g.lastObserved[name]);
    sayObserved(g, name, list.find((it) => !g.observed[it.id]) ?? list[(last + 1) % list.length]);
  }, false);
}

// The lines a grass that isn't the toad's has to tell, by its kind; plain grass, its
// observation's.
function grassLines(kind) {
  const name = kind ? `inspect.${kind}` : 'grass';
  return { name, list: kind ? [].concat(TEXT.inspect[kind]).map((text, k) => ({ id: `${name}.${k}`, text })) : sayings('grass') };
}

// What the toad's ground would tell you now: worms under it, or none ("struggles", "still").
const wormsNow = (room) => (room.worms && room.worms.now <= 0 ? 'still' : 'struggles');

// Has the grass you stand in anything new to tell you (December 5: "you don't need to inspect
// the purple grass twice")? The toad's: until it has shown you that you can dig; after that,
// digging tells you whether there are worms. Other grass: while it has a line you have not had.
function worthInspecting(g) {
  const kind = grassOf(currentRoom(g));
  if (kind === 'purple') return !g.knowsWorms;
  return grassLines(kind).list.some((it) => !g.observed[it.id]);
}

// One sensing, one new thing ("1 thing per sense", decision 150): the first it can find now
// that you have not sensed, or else that there is nothing new, wherever you are.
// The last line of the toad's room is the worms.
function sense(g, ev) {
  const room = currentRoom(g);
  const { size } = terrainGrid(room.t);
  for (let i = 0; i < room.t.length; i++) {
    room.seen[i] = true;
    room.memCorpse[i] = !!corpseAt(room, i % size, Math.floor(i / size));
  }
  const wave = senseWave(g);
  noticeSensed(g, wave);
  const find = senseFinds(g).find((f) => !g.sensed[f.id]);
  ev.push({ type: 'sense', wave });
  const here = g.room;
  // A blow or a death has priority over a discovery. An unsaid discovery stays
  // available for the next sense; a memory waits for spare room.
  endTurn(g, ev, () => {
    const text = find?.text ?? TEXT.log.senseNothing;
    if (canSay(g, text)) {
      say(g, text, 'sense');
      if (find) {
        g.sensed[find.id] = true;
        if (find.worms) g.knowsWorms = true;
      }
    }
    g.selfUntil = g.turn + CONFIG.selfTurns;
    g.sensedTurn = g.turn;
    g.sensedRoom = here;
  }, false);
}

// Something awake that would come for you: a calm toad, going about its day, is not.
function awakeInSight(g) {
  const room = currentRoom(g);
  const t = room.toad;
  return !!t && !t.asleep && !t.calm && sightFrom(g, room)[terrainGrid(room.t).idx(t.x, t.y)];
}

// Resting and digging take several turns, and stop as soon as something awake is in
// sight. So nothing can strike you while you do either: it has to come into sight first.
// A memory waits until they are done. Returns true if every turn passed quietly.
// `stopped` is said if there is room for it.
function quietTurns(g, n, stopped, ev) {
  if (awakeInSight(g)) {
    say(g, stopped, 'plain');
    return false;
  }
  g.busy = true;
  let quiet = true;
  for (let k = 0; k < n && quiet; k++) {
    const r = endTurn(g, ev);
    if (r.died) quiet = false;
    else if (r.hit || awakeInSight(g)) {
      if (canSay(g, stopped)) say(g, stopped, 'plain');
      quiet = false;
    }
  }
  g.busy = false;
  return quiet;
}

function rest(g, ev) {
  say(g, TEXT.log.youRest, 'plain');
  if (quietTurns(g, CONFIG.restTurns, TEXT.log.restStopped, ev)) {
    const gain = Math.min(CONFIG.restHeal, g.maxHp - g.hp);
    if (gain > 0) {
      g.hp += gain;
      say(g, TEXT.log.restBetter, 'good');
    }
  }
  recallDue(g, ev);
}

// Digging for worms: a few turns on grass or dirt. In the esoteric edition, only in the
// purple-green grass, which has worms underneath.
function canDig(g) {
  const room = currentRoom(g);
  const { idx } = terrainGrid(room.t);
  const c = room.t[idx(g.x, g.y)];
  if (g.edition === 'esoteric') return c === 'grass' && grassOf(room) === 'purple';
  return c === 'grass' || c === 'floor';
}

function dig(g, ev) {
  // Ground that keeps count of its worms (the toad's grass, December 2) gives one helping a
  // dig, and none when it has none left: dug out, or eaten.
  const ground = currentRoom(g).worms;
  // With nowhere to carry them (no pocket, and your hands full) you find them and are told you
  // can't take them: "sometimes you may not have pockets to put them in. so you wouldn't be
  // able to take them with you and it will give you that message" (December 3). An action
  // says two lines at most, so then the digging itself goes unsaid.
  const cantTake = !canCarry(g, 'worms') && !(ground && ground.now <= 0);
  if (!cantTake) say(g, TEXT.log.dig, 'plain');
  if (quietTurns(g, CONFIG.digTurns, TEXT.log.digStopped, ev)) {
    // what you learn of the ground, so you aren't offered to dig it again while it is empty
    // (December 5)
    currentRoom(g).toldWorms = wormsNow(currentRoom(g));
    if (ground && ground.now <= 0) say(g, TEXT.log.digNothing, 'plain');
    else {
      if (ground) ground.now--;
      // they lie where you dug (December 1), until a hand or a pocket is free for them: "you
      // may need to put your primary down and then you can hold them in your hand"
      if (canCarry(g, 'worms')) gain(g, { key: 'worms' }, TEXT.log.digFound, 'good');
      else {
        looseIn(currentRoom(g)).push({ key: 'worms', x: g.x, y: g.y });
        say(g, TEXT.log.digFound, 'good');
        if (canSay(g, TEXT.log.handsFull)) say(g, TEXT.log.handsFull, 'plain');
      }
    }
    ev.push({ type: 'dig', x: g.x, y: g.y });
  }
  recallDue(g, ev);
}

function restart(g, ev) {
  const fresh = makeState(deriveSeed(g.seed), g.look, g.nextLogId, g.outlines, g.edition, g.opening, g.fullscreen);
  for (const k of Object.keys(g)) delete g[k];
  Object.assign(g, fresh);
  ev.push({ type: 'restart' });
}

// ---- menus -------------------------------------------------------------

// Back's word is its name, not shown (December 5: "remove back in all places but you can keep
// the arrow symbol. It's just assumed no need to spell it out"): `assumed`, and the screen
// shows its arrow alone. Return, on the options alone, is still spelled out.
const BACK = { label: TEXT.menu.back, kind: 'back', disabled: false, run: 'back', assumed: true };
const MORE = { label: TEXT.menu.more, kind: 'more', disabled: false, run: 'more' };

// The stats on the stat row, in order. In the main game love and hp: "remove str, you can keep
// love (but the stats can come in and out)" (December 3); the psyche has them all.
const barStats = (g) => (g.edition === 'esoteric' ? ['love', 'hp'] : ['str', 'love', 'hp']);

function perceived(g, stat) {
  return g.turn < g.selfUntil ? g[stat] : null;
}

function corpseHere(g) {
  return corpseAt(currentRoom(g), g.x, g.y);
}

function entries(g, menu) {
  switch (menu.id) {
    case 'act': {
      const list = [{ label: TEXT.menu.rest, kind: 'action', disabled: false, run: 'rest' }];
      if (g.knowsWorms) list.push({ label: TEXT.menu.dig, kind: 'action', disabled: !canDig(g), run: 'dig' });
      return list;
    }
    case 'psy':
      return [
        ...['will', 'love'].map((s) => ({
          label: `${TEXT.stat[s]} ${perceived(g, s) ?? TEXT.stat.unknown}`,
          kind: 'info',
          disabled: true,
        })),
        ...g.memories.map((id, i) => ({ label: TEXT.menu.memory, kind: 'action', disabled: false, run: 'memory', arg: i })),
      ];
    case 'sys':
      return [
        { label: TEXT.menu.restart, kind: 'action', disabled: false, run: 'restart' },
        // the whole screen, black round the game ("a full screen mode that makes the screen
        // all black", November 23), where the browser has one
        ...(g.fullscreen === null ? [] : [{
          label: g.fullscreen ? TEXT.menu.leaveFullScreen : TEXT.menu.fullScreen,
          kind: 'action',
          disabled: false,
          run: 'fullscreen',
        }]),
        {
          label: g.look === 'paper' ? TEXT.menu.lookDark : TEXT.menu.lookPaper,
          kind: 'action',
          disabled: false,
          run: 'look',
        },
        // the lines round the buttons: each choice is the next step, round to none again
        { label: TEXT.menu.outlines(g.outlines), kind: 'action', disabled: false, run: 'outlines' },
      ];
    case 'corpse': {
      const items = corpseHere(g)?.items ?? [];
      // esoteric (decision 264): eat it, or take what it has on a view of its own
      if (g.edition === 'esoteric') {
        return [
          { label: TEXT.menu.eat, kind: 'action', disabled: !!corpseHere(g)?.eaten, run: 'eat' },
          { label: TEXT.menu.takeItems, kind: 'action', disabled: false, run: 'loot' },
        ];
      }
      if (items.length === 0) return [{ label: TEXT.menu.nothing, kind: 'info', disabled: true }];
      return items.map((it, i) => ({ label: nameOf(it), kind: 'item', disabled: false, run: 'take', arg: i }));
    }
  }
  return [];
}

// More than three entries: two per page, then `more`; the last page holds up to three.
function pages(list) {
  const out = [];
  let rest = list;
  while (rest.length > 3) {
    out.push([...rest.slice(0, 2), MORE]);
    rest = rest.slice(2);
  }
  out.push(rest);
  return out;
}

function slots(g, menu) {
  const all = pages(entries(g, menu));
  const page = all[Math.min(menu.page, all.length - 1)];
  return [page[0] ?? null, page[1] ?? null, page[2] ?? null, BACK];
}

const choosable = (s) => !!s && !s.disabled;

function firstChoosable(list) {
  return list.findIndex(choosable); // slot 3 (back) always can be chosen
}

function menuTitle(g, menu) {
  if (menu.id === 'corpse') return TEXT.context.corpse;
  return TEXT.button[menu.id];
}

// ---- a corpse, in the esoteric edition (decisions 264, 276) -------------------------
// Standing on it, its menu offers eat, take items and back; stepping off it also closes
// the menu. Take items opens a view of its own, its things as links and back, which goes
// back to the corpse's menu.

function takeFromCorpse(g, i) {
  const [it] = corpseHere(g).items.splice(i, 1);
  gain(g, it, TEXT.log.take(nameOf(it)));
}

function lootPassages(g, e) {
  e.passages = [[prose(TEXT.context.corpse)]];
}

function openLoot(g, ev) {
  const e = { id: 'loot', passages: [] };
  openEvent(g, e, ev, true); // back returns to the corpse's menu
  lootPassages(g, g.event);
}

// Eating it takes a turn and does you good, once; it stays, with whatever it has.
function eatCorpse(g, ev) {
  const corpse = corpseHere(g);
  if (!corpse || corpse.eaten) return;
  corpse.eaten = true;
  g.hp = Math.min(g.maxHp, g.hp + CONFIG.eatHeals);
  say(g, TEXT.log.eat, 'good');
  ev.push({ type: 'eat', x: g.x, y: g.y });
  endTurn(g, ev);
}

// Is the esoteric corpse menu open? Moving, tapping or dragging closes it and goes.
const corpseMenuOpen = (g) => g.edition === 'esoteric' && g.menu?.id === 'corpse';

function openMenu(g, id) {
  g.inv = null;
  g.menu = { id, page: 0, cursor: 0 };
  g.menu.cursor = firstChoosable(slots(g, g.menu));
  if (id === 'corpse' && g.edition !== 'esoteric' && corpseHere(g).items.length === 0) say(g, TEXT.log.corpseEmpty, 'plain');
}

function toggleMenu(g, id) {
  if (id === 'inv') {
    g.menu = null;
    g.inv = g.inv ? null : { cursor: 0 };
  } else if (g.menu && g.menu.id === id) {
    g.menu = null;
  } else {
    openMenu(g, id);
  }
}

function back(g) {
  const m = g.menu;
  if (m.page > 0) {
    m.page--;
    m.cursor = firstChoosable(slots(g, m));
  } else {
    g.menu = null;
  }
}

function moveCursor(g, dir) {
  moveCursorOn(g.menu, slots(g, g.menu), dir);
}

// Four options two by two: the arrows move `holder.cursor` among the choosable ones.
function moveCursorOn(holder, s, dir) {
  const c = holder.cursor;
  const col = c % 2;
  if (dir === 'n' || dir === 's') {
    const row = dir === 'n' ? 0 : 2;
    if (c - col === row) return;
    if (choosable(s[row + col])) holder.cursor = row + col;
    else if (choosable(s[row + 1 - col])) holder.cursor = row + 1 - col;
  } else {
    const to = c - col + (dir === 'e' ? 1 : 0);
    if (choosable(s[to])) holder.cursor = to;
  }
}

// ---- the inventory screen ------------------------------------------------

function invMove(g, dir) {
  if (dir === 'n') g.inv.cursor = Math.max(0, g.inv.cursor - 1);
  if (dir === 's') g.inv.cursor = Math.min(g.items.length - 1, g.inv.cursor + 1);
}

// Items whose first inspection brings a memory back, a while later.
const MEMORY_OF = { worms: 'worms' };

function inspect(g) {
  const it = g.items[g.inv.cursor];
  say(g, TEXT.slot[it.key], 'observe');
  inspected(g, it);
}

// Inspecting an item: it has been, and an item holding a memory starts it on its way back.
function inspected(g, it) {
  g.inspected[it.key] = true;
  if (it.key === 'locket') it.opened = true;
  const m = MEMORY_OF[it.key];
  if (m && !g.memories.includes(m) && !g.recall) g.recall = { id: m, turn: g.turn + CONFIG.memoryDelay };
}

// Items that can be held: the weapons, and the torch (November 28), one at a time.
const HOLDABLE = new Set(Object.keys(CONFIG.items).filter((key) => CONFIG.items[key].kind === 'weapon'));

// Use the selected item. A weapon: in hand, or put away. Nothing else has a use yet.
function use(g) {
  useItem(g, g.items[g.inv.cursor]);
}

// What using it said, or null if it has no use.
function useItem(g, it) {
  if (!it || !HOLDABLE.has(it.key)) return null;
  if (g.edition === 'esoteric') return wield(g, it);
  it.inHand = !it.inHand;
  // one thing in hand at a time (esoteric): what was there is put away
  if (it.inHand && g.edition === 'esoteric') for (const other of g.items) if (other !== it) other.inHand = false;
  const name = nameOf(it);
  const line = it.inHand ? TEXT.log.inHand(name) : TEXT.log.putAway(name);
  say(g, line, 'plain');
  return line;
}

// Esoteric: a weapon into your hands, what was there going where it was, or anywhere else it
// fits; or out of them, into a holster or the pack (or wherever it fits), if one has room.
// What it said, or null.
function wield(g, it) {
  const name = nameOf(it);
  let line;
  if (atOf(it) === 'hand') {
    const to = putAwayTo(g, it);
    if (!to) return null;
    Object.assign(it, { at: to, inHand: false });
    delete it.lit; // a torch goes out when it leaves your hands
    line = TEXT.log.putAway(name);
  } else {
    const other = held(g);
    const from = atOf(it);
    let to = null;
    if (other) {
      // what is in your hands goes where this was, or anywhere else it fits
      to = from === 'kept' ? 'kept' : putAwayTo(g, other, it);
      if (!to) {
        say(g, TEXT.log.handsFull, 'plain');
        return TEXT.log.handsFull;
      }
      Object.assign(other, { at: to, inHand: false });
      delete other.lit;
    }
    Object.assign(it, { at: 'hand', inHand: true });
    line = TEXT.log.inHand(name);
  }
  say(g, line, 'plain');
  return line;
}

// Esoteric: put it down where you stand, or as near as it may lie (layDown). What you wear
// comes off and goes down too (December 4: "clothing can be dropped on the ground"), and what
// was in its pockets goes where else it fits on you, or down as well.
function drop(g, i, ev) {
  const it = g.items[i];
  if (!it) return;
  g.items.splice(i, 1);
  const { inHand, at, lit, ...rest } = it;
  layDown(currentRoom(g), rest, g.x, g.y);
  say(g, TEXT.log.drops(nameOf(it)), 'plain');
  if (at === 'worn') resettle(g);
  g.event = null;
  endTurn(g, ev);
}

// Clothing on and off (December 4: "clothing worn [or not]"). Put on, it goes where it is
// worn, and what you had on there comes off into the place this was (your hands). Taken off,
// it goes into your hands, or a pack; with nowhere for it, it stays on. Either way what your
// pockets no longer hold goes elsewhere or down at your feet. No turn, as equip takes none.
// Claude's rules.
const takeOffTo = (g, it) => placesFor(it.key).find((at) => at !== 'worn' && fits(g, at, it.key)) ?? null;
function dress(g, it) {
  if (!it || !isClothing(it.key)) return;
  const name = nameOf(it);
  if (atOf(it) === 'worn') {
    const to = takeOffTo(g, it);
    if (!to) return say(g, TEXT.log.handsFull, 'plain');
    Object.assign(it, { at: to, inHand: to === 'hand' });
    say(g, TEXT.log.takeOff(name), 'plain');
  } else {
    const from = atOf(it);
    const on = g.items.find((o) => o !== it && atOf(o) === 'worn' && onOf(o.key) === onOf(it.key));
    if (on) Object.assign(on, { at: from, inHand: from === 'hand' });
    Object.assign(it, { at: 'worn', inHand: false });
    say(g, TEXT.log.putOn(name), 'plain');
  }
  resettle(g);
}

// How an item is, beside it: in hand (or where else it is), enchanted, or nothing.
function itemState(it) {
  const at = it.at && it.at !== 'hand' && it.at !== 'kept' ? TEXT.menu.at[it.at] : '';
  return [it.inHand || it.at === 'hand' ? TEXT.menu.inHand : at, it.enchanted ? TEXT.menu.enchanted : ''].filter(Boolean).join(' ');
}

// The esoteric inventory is a page of its own, as the psyche, the abilities and take items
// are (decision 297): what you carry as links, and back. Each item opens its own page.
function openInventory(g, ev, cursor = 0) {
  const passages = [[prose(TEXT.button.inventory)]];
  openEvent(g, { id: 'inventory', passages }, ev);
  g.event.cursor = cursor;
}

// An item's page (decision 306): its name, how it is (in hand, enchanted) and what it is.
// There is no inspect: "we are going to remove inspect option for items, they automatically
// get inspected but further details can be seen like this" (December 3), "> inspect the
// stains". Its choices: its details, equip or unequip if it can be held, throw, drop, and
// back to the inventory. `seen` is the details looked at on this visit: what each says goes
// under what the thing is.
// Where it is is in brackets, which the screen puts round it (December 1: "sneakers [worn]").
function itemPassages(it, shown = true, seen = {}) {
  const place = placeWord(it);
  return [
    [prose(nameOf(it))],
    ...(place ? [[{ text: place, song: false, bracket: true }]] : []),
    ...(it.enchanted ? [[prose(TEXT.menu.enchanted)]] : []),
    ...(shown ? paragraphs(described(it)) : []),
    ...(DETAILS[it.key] ?? []).filter((d) => seen[d]).flatMap((d) => [
      [prose(TEXT.detail[d].says)],
      // the first time, it wakes its memory: the line says so, and its underlined word is
      // the way to the memory's page ("memory underlined brings you to that page")
      ...(seen[d] === 'woke' ? [[{ text: TEXT.gainMemory, song: false, link: { memory: DETAIL_MEMORY[d], name: TEXT.gainMemoryWord } }]] : []),
    ]),
  ];
}

// The further details of a thing, by its key: each a choice on its page (TEXT.detail). And
// the memory a detail wakes, the first time it is looked at (December 3: the stained shirt's
// stains, "you gain a new memory").
const DETAILS = { stainedShirt: ['stains'] };
const DETAIL_MEMORY = { stains: 'shirt' };

// What brought each memory, by its name: "in memory page the item or entity that elicited the
// memory should be noted" (December 3).
const MEMORY_FROM = { worms: () => TEXT.thing.worms, shirt: () => TEXT.thing.stainedShirt };

// Where a thing you carry is, in the inventory's words (December 1: "sneakers [worn]",
// "[in holster]", "[held]", "[in pocket]", "this applies to all items and clothing"), or null.
const placeWord = (it) => TEXT.menu.at[atOf(it)] ?? null;
// What goes in a thing's brackets where it is listed: where it is, and broken or ruined if it
// is (December 4: "dagger [in hand, broken]"), or null.
const stateWords = (it) => [placeWord(it), brokenWord(it)].filter(Boolean).join(', ') || null;

// What inspecting an item says, a paragraph a line. The locket (November 23): its engraving,
// then the first time it opens and you find its key; afterwards what it holds, or that it is
// empty.
// What condition it is in follows what it is, a line of its own (December 4: "you'll see the
// details about and then what kind of condition it's in. good, fair, poor, broken/ruined"),
// for what wears: weapons, clothing, armor.
// The rope says its length ("x yards"), and a torch how far it has burned, after what it
// is ("a stick bound with oily rags at the end [half-gone/almost used up]"), December 3.
function described(it) {
  const how = hasCondition(it.key) ? [gone(it) ? goneWord(it) : TEXT.inCondition(conditionOf(it))] : [];
  if (it.key !== 'locket') return [whatItIs(it), ...how];
  const l = TEXT.locket;
  if (!it.opened && it.holds?.key === 'key') return [l.engraved, l.opens];
  return [l.engraved, it.holds ? l.contains(nameOf(it.holds)) : l.empty];
}

// A shirt and a pair of pants are told apart by their pockets: how many, and their size when
// it is not the plain one (December 4; his "3 pockets").
const BY_POCKETS = new Set(['shirt', 'pants']);
function whatItIs(it) {
  if (it.key === 'rope') return TEXT.slot.rope(yardsOf(it));
  if (BY_POCKETS.has(it.key)) {
    const size = TEXT.slot.pocketSize[it.pocketSize];
    return pocketsOf(it) ? TEXT.slot.pockets(pocketsOf(it), size ? `${size} ` : '') : TEXT.slot.noPockets;
  }
  const burn = it.key === 'torch' ? burnWord(it) : null;
  return burn ? `${TEXT.slot.torch}. ${burn}` : TEXT.slot[it.key];
}

// Opening an item's page inspects it: what it is is under its name at once (December 3).
function openItem(g, i, ev) {
  const it = g.items[i];
  openEvent(g, { id: 'item', item: i, shown: true, seen: {}, passages: itemPassages(it) }, ev);
  inspected(g, it);
}

// The toad's locket, with its key in it.
const locket = () => ({ key: 'locket', holds: { key: 'key' }, opened: false });

// What fits in the locket: anything small, so not the sword, and not the locket itself.
const fitsLocket = (it) => !HOLDABLE.has(it.key) && it.key !== 'locket';

// You gain an item: it goes with what you carry, and the log says so. In the esoteric
// edition the item's name in that line is underlined and opens its page (November 23:
// "objects that you gain that are noted in the status should be underlined").
function gain(g, it, text, kind = 'plain') {
  const { inHand, x, y, at, lit, ...rest } = it; // whatever you gain comes unlit
  const place = g.edition === 'esoteric' ? placeFor(g, rest.key) ?? 'kept' : null;
  g.items.push(place ? { ...rest, at: place, inHand: place === 'hand' } : { ...rest, inHand: false });
  say(g, text, kind).item = it.key;
}

// The underlined name of a gained item, tapped in the log: its page, inspected ("this opens
// up to their inventory page showing automatic inspect"). Nothing if you no longer have it.
function openGained(g, key, ev) {
  const i = g.items.findIndex((it) => it.key === key);
  if (i < 0) return false;
  openItem(g, i, ev);
  return true;
}

// ---- observe -------------------------------------------------------------
// One hold, one observation ("in single instances, not many stacked"). What a thing has
// goes round: each hold says the first one you have not had, and once you have had them
// all, the one after the last it said. A unit's are its plain line and then what sensing has
// found about it (decision 152). Nothing blinks for being there to look at (decision 112),
// nor for its default observation: a unit blinks only once you have noticed it, and then
// while sensing has found something about it you have not had (view: cell.more).

// What is drawn on a cell, by the same sight rules as view():
// 'player', 'toad', 'corpse', or null; undefined for a cell never seen.
function thingAt(g, room, i, vis, shown, sensed) {
  const { size } = terrainGrid(room.t);
  const x = i % size;
  const y = Math.floor(i / size);
  if (x === g.x && y === g.y) return { kind: 'player' };
  if (!shown[i] && !room.seen[i]) return undefined;
  const toad = toadAt(room, x, y);
  if (toad && (vis[i] || sensed)) return { kind: 'toad', asleep: toad.asleep };
  // She stands in a gap, in the wall's ring. The gap is drawn with the walls round what
  // you see, but she is drawn only in a straight line of sight, as the toad is: a wall
  // between you hides her ("mother is visible even with a pillar of cave wall blocking
  // vision", November 22).
  if (vis[i] && motherAt(room, x, y)) return { kind: 'mother' };
  // What lies there. `sort` is its kind, which the map draws it by (December 4: a weapon his
  // up arrow, armor "[", clothing "c", a pile: `pile` is how many pieces).
  const lying = looseIn(room).filter((it) => it.x === x && it.y === y);
  if (lying.length) {
    const [item] = lying;
    const sort = kindOf(item.key);
    return {
      kind: 'item',
      key: item.key,
      ...(item.ruin && { ruin: item.ruin }),
      ...(sort && { sort }),
      ...(sort === 'clothing' && { pile: lying.length }),
    };
  }
  if (vis[i] ? corpseAt(room, x, y) : room.memCorpse[i]) return { kind: 'corpse' };
  return null;
}

const TERRAIN_NAME = {
  grass: 'grass',
  floor: 'dirt',
  wall: 'wall',
  door: 'door',
  golddoor: 'golddoor',
  opendoor: 'door',
  stairs: 'stairs',
  entrance: 'entrance',
  upstairs: 'upstairs',
};

// The lines of a name in TEXT.observe, going round: [{ id, text }].
const sayings = (name) => [].concat(TEXT.observe[name]).map((text, k) => ({ id: `${name}.${k}`, text }));

// The toad's plain line, as Brogue's: who, doing what, on what ground. Its id is by what it
// is doing, so a toad that wakes has a new line to observe. Always "a toad" (decision 185).
function toadLine(g, room, toad) {
  const { idx } = terrainGrid(room.t);
  if (!toad.asleep) return { id: 'unit.toad.awake', text: TEXT.observe.toad, plain: true };
  const u = TEXT.unit;
  const ground = u.ground[room.t[idx(toad.x, toad.y)]];
  return { id: 'unit.toad.asleep', text: ground ? u.line(u.who.toad, u.doing.asleep, ground) : u.elsewhere.toad, plain: true };
}

// What observing a unit goes round, in order: [{ id, text }]. The toad: its plain line and
// what else observing it tells: that it seems stronger, at any distance (172); and within
// CONFIG.observeClose steps, its chain while it has the key and its song while it sleeps.
// One you have had stays at any distance while it holds (decision 180). The bust: its line.
// plain: from observing, not found by sensing, so it never makes a unit blink. Everything
// is, for now: sensing finds nothing about a unit (180).
function unitCycle(g, room, kind) {
  if (kind === 'toad') {
    const t = room.toad;
    const close = isNear(g, t.x, t.y);
    const out = [toadLine(g, room, t)];
    const near = (id, text) => (close || g.observed[id]) && out.push({ id, text, plain: true });
    out.push({ id: 'unit.toad.stronger', text: TEXT.toadSeen.stronger, plain: true });
    if (t.key) near('unit.toad.chain', TEXT.toadSeen.chain);
    if (t.asleep) near('unit.toad.sings', TEXT.toad.singing);
    return out;
  }
  return sayings(room.statue?.spoke ? 'statueLifeless' : 'statue').map((o) => ({ ...o, plain: true }));
}

// ---- the readout (esoteric; decisions 386 to 391) ----------------------------------------
// In the main game, holding on a thing says one plain line: its name, with a modifier before
// it if it has one, what it is doing, what it is on, and what else you make out, with commas
// between ("toad, sleeping, dirt"). A part that doesn't apply is left out. The line is how
// things stand as far as you know, so a thing has one line at a time and nothing goes round.

// His word for the ground at cell i, or null where it has none (a wall, stairs). A gap in the
// wall is the ground it is beside ("gap in the wall will always be the same terrain it is
// adjacent to", decision 393): the first of the four cells round it that has a word.
const GAPS = new Set(['door', 'opendoor']);
// The top room's floor is one plain tile to a square: "just plain tile, 1 tile" (November 29).
function groundWord(room, i) {
  const w = TEXT.readout.ground;
  const own = (k) => {
    if (room.t[k] === 'grass') return grassOf(room) === 'purple' ? w.purple : w.grass;
    if (room.t[k] !== 'floor') return null;
    return room.style === 'tiled' ? w.plainTile : w.floor;
  };
  if (!GAPS.has(room.t[i])) return own(i);
  const { size, idx } = terrainGrid(room.t);
  const [x, y] = [i % size, Math.floor(i / size)];
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const [nx, ny] = [x + dx, y + dy];
    if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
    const word = own(idx(nx, ny));
    if (word) return word;
  }
  return null;
}

// A readout: { id, text, found, slot }. found: ids of what it tells that you had to make out,
// kept as had once it is said; from then on they show at any distance, while they hold.
// slot: a part of it is an empty slot, his to write.
function readout(id, parts, found = []) {
  const said = parts.filter(Boolean);
  return { id, text: TEXT.readout.line(said), found, slot: said.some(isSlot), plain: true };
}

// The toad: "wounded" once it has lost any hp; sleeping, or hostile, since awake it attacks
// on sight ("toad, hostile, dirt", decision 395); its ground. Never its locket: "you only see
// the locket on the toad when you walk into it, never through observation" (November 23).
// Since December 2 a toad that woke by itself is calm, and reads "awake", his neutral word, or
// "eating" on a turn it eats; and what it has found to eat shows before its name, weakened or
// grown ("if that ground is affected it will change, grow weaken etc.").
function toadReadout(g, room) {
  const t = room.toad;
  const r = TEXT.readout;
  const { idx } = terrainGrid(room.t);
  let who = r.who.toad;
  if (t.vigour) who = r.modified(t.vigour < 0 ? r.modifier.weakened : r.modifier.grown, who);
  if (t.hp < toadMaxHp(t)) who = r.modified(r.modifier.wounded, who);
  const doing = t.asleep ? r.doing.asleep : !t.calm ? r.doing.hostile : t.eating ? r.doing.eating : r.doing.awake;
  return readout('readout.toad', [who, doing, groundWord(room, idx(t.x, t.y))]);
}

// What holding on cell i says in the main game: { key, unit, list }, a list of one.
function observableEsoteric(g, room, i, thing) {
  const r = TEXT.readout;
  const one = (key, o) => ({ key, unit: null, list: [o] });
  const ground = groundWord(room, i);
  if (thing?.kind === 'toad') return one('toad', toadReadout(g, room));
  if (thing?.kind === 'mother') {
    return one('mother', readout('readout.mother', [room.mother.met ? r.who.motherKnown : r.who.mother, r.doing.awake, ground]));
  }
  // clothing on the ground is a pile of clothing, one piece or many (December 4); anything
  // else its name, broken before it if it is, as a modifier goes
  if (thing?.kind === 'item' && thing.sort === 'clothing') return one('item', readout('readout.pile', [r.who.pile, ground]));
  if (thing?.kind === 'item') {
    const broken = brokenWord(thing);
    return one('item', readout(`readout.item.${thing.key}`, [broken ? r.modified(broken, nameOf(thing)) : nameOf(thing), ground]));
  }
  if (thing?.kind === 'corpse') return one('corpse', readout('readout.corpse', [TEXT.thing.corpse, ground]));
  if (thing?.kind === 'player') return { key: 'you', unit: null, list: sayings('you') };
  if (room.t[i] === 'statue') return one('statue', readout('readout.statue', [room.statue?.spoke ? r.who.statueKnown : r.who.statue]));
  if (room.t[i] === 'golddoor') return one('golddoor', readout('readout.golddoor', [r.who.golddoor]));
  if (room.t[i] === 'bed') return one('bed', readout('readout.bed', [r.who.bed]));
  if (room.t[i] === 'chest') return one('chest', readout('readout.chest', [r.who.chest]));
  if (room.t[i] === 'closet') return one('closet', readout('readout.closet', [r.who.closet]));
  if (lanternAt(room, i)) return one('lantern', readout('readout.lantern', [r.who.lantern]));
  // a hole in the ceiling, come down without a rope: "hole" (December 3)
  if (holeAboveAt(room, i)) return one('hole', readout('readout.hole', [r.who.hole]));
  // a hole with a rope: above, "hole, rope"; below, the rope
  if (room.t[i] === 'hole') return one('hole', readout('readout.hole', room.hole?.rope ? [r.who.hole, r.who.rope] : [r.who.hole]));
  if (room.t[i] === 'rope') return one('rope', readout('readout.rope', [r.who.rope]));
  if (ground) return one(`ground.${ground}`, readout(`readout.ground.${ground}`, [ground]));
  const name = TERRAIN_NAME[room.t[i]];
  return { key: name, unit: null, list: sayings(name) };
}

// Something found that you have not observed: a default observation never counts
// ("default observations should not cause them to blink").
const hasNew = (g, list) => list.some((o) => !o.plain && !g.observed[o.id]);

// What holding on cell i observes: { key, unit, list }. key: what the last one said is kept
// by; unit: the kind of unit, which can blink, or null.
function observable(g, room, i, thing) {
  if (g.edition === 'esoteric') return observableEsoteric(g, room, i, thing);
  if (thing?.kind === 'toad') return { key: 'toad', unit: 'toad', list: unitCycle(g, room, 'toad') };
  if (thing?.kind === 'mother') return { key: 'mother', unit: null, list: sayings(room.mother.met ? 'motherKnown' : 'mother') };
  // an item on the floor: its name
  if (thing?.kind === 'item') return { key: 'item', unit: null, list: [{ id: `item.${thing.key}`, text: nameOf(thing) }] };
  if (thing) {
    const name = thing.kind === 'player' ? 'you' : 'corpse';
    return { key: name, unit: null, list: sayings(name) };
  }
  if (room.t[i] === 'statue') return { key: 'statue', unit: 'statue', list: unitCycle(g, room, 'statue') };
  const tile = room.t[i];
  const name = TERRAIN_NAME[tile];
  return { key: name, unit: null, list: sayings(name) };
}

function sight(g) {
  const room = currentRoom(g);
  const vis = sightFrom(g, room); //  true sight: the toad and corpses
  const shown = frame(room.t, vis); // sight plus the walls around it: cell state
  const sensed = g.sensedTurn === g.turn && g.sensedRoom === g.room;
  return { room, vis, shown, sensed };
}

function observe(g, x, y, ev) {
  const { room, vis, shown, sensed } = sight(g);
  const { idx } = terrainGrid(room.t);
  const i = idx(x, y);
  const thing = thingAt(g, room, i, vis, shown, sensed);
  if (thing === undefined || (!thing && room.t[i] === 'void')) return;
  const { key, list } = observable(g, room, i, thing);
  const last = list.findIndex((it) => it.id === g.lastObserved[key]);
  const o = list.find((it) => !g.observed[it.id]) ?? list[(last + 1) % list.length];
  // Look at the thing under the finger before it gets its turn to move.
  ev.push({ type: 'observe', x, y });
  endTurn(g, ev, () => {
    if (!sayObserved(g, key, o)) return;
    // In the esoteric edition, with no sense, looking at yourself lets you see your numbers.
    if (key === 'you' && g.edition === 'esoteric') g.selfUntil = g.turn + CONFIG.selfTurns;
  });
}

// Say observation o of the thing kept by `key`, and keep it as had. "it" only right after
// an observation of the same thing, including when a combat line intervenes. A detail is
// left unread if its line doesn't fit. Returns whether it was said.
function sayObserved(g, key, o) {
  const prev = g.log[g.log.length - 1];
  const text = key === 'toad' && prev?.about !== 'toad' ? TEXT.unit.named(o.text, TEXT.unit.the.toad) : o.text;
  if (!canSay(g, text)) return false;
  say(g, text, o.slot ? 'slot' : 'observe');
  if (key === 'toad') g.log[g.log.length - 1].about = 'toad';
  g.observed[o.id] = true;
  for (const id of o.found ?? []) g.observed[id] = true;
  g.lastObserved[key] = o.id;
  return true;
}

// ---- events ----------------------------------------------------------------
// An event is a screen of its own: text, and choices as links. Nothing in it takes time.
// g.event: { id: 'toad' | 'dee' | 'bust' | 'memory', passages: [[{ text, song }]], now, over,
//            cursor, heard (toad: verses heard), memory (memory: its id),
//            page (waking: which screen), lowered (waking: its song stands lower),
//            song (waking: its song comes a line at a time) }
// A passage is a paragraph. A choice puts new passages in place of the old ones, as a
// page of a Twine story does; `now` is the first passage the latest choice brought.

const prose = (text) => ({ text, song: false });
const sung = (text) => ({ text, song: true });
const paragraphs = (lines) => lines.map((line) => [prose(line)]);

// The waking, a screen at a time ("all these breaks are different screens", November 29):
// its screens in order, each a list in TEXT.waking. A screen with no choices goes on to the
// next at a press anywhere ("if there are no options clicking anywhere brings you to the next
// screen"); after the last you are beside the bed. The first is his song, a line to a
// paragraph. It had three notes over it ("the first screen is real music notes 3"); they are
// gone, and its lines stand where they stood under them ("can you remove the notes but keep
// the lines where they are vertically", November 29): `lowered`. It comes a line at a time
// (November 30): `song`. How it comes, and when each line does, is the screen's business
// (render.js, by CONFIG.song); this only says that it does.
// After the song, the title, where the blank black screen was (December 2: "for the blank black
// screen it should say in big letters LIKE LIKE").
const WAKING = ['lines', 'title', 'stir', 'voice', 'open', 'dream', 'figure', 'awake'];
// The title's lines, each as it looks: the name big, the version smaller a space below, the
// instructions below that, "instructions:" and then the line (December 2: "instructions: /
// tap to move, hold to observe"), close together, a paragraph.
const TITLE_LOOKS = ['name', 'version', 'instructions', 'instructions'];
const TITLE_PARAGRAPHS = [[0], [1], [2, 3]];
export function wakingPage(page, tried) {
  const w = TEXT.waking;
  // the figure, when you tried to escape: "so you can't escape" (November 30, "switch the
  // intro text ... if you try to take that option"), and when you fought back ("use can't
  // instead of don't for fight back", December 2); its other paragraphs as they are
  const cant = tried === 'escape' || tried === 'fight';
  const lines = page === 'figure' && cant ? [w.escaped, ...w.figure.slice(1)] : w[page];
  const song = page === 'lines';
  return {
    id: 'waking',
    page,
    passages: song ? lines.map((line) => [sung(line)])
      : page === 'title' ? TITLE_PARAGRAPHS.map((p) => p.map((i) => ({ ...prose(lines[i]), look: TITLE_LOOKS[i] })))
      : paragraphs(lines),
    lowered: song,
    song,
    // the screen after the song fades in, slower ("then when it goes to the paragraph that
    // should fade in to, but take longer", December 1), but for its first words: "just the
    // words you stir should fade in fast", the first paragraph's words up to its comma
    fades: page === 'stir',
    fast: page === 'stir' ? lines[0].split(',')[0] : null,
    now: 0,
    cursor: 0,
  };
}

// On to the event's next screen. After its last, awake, beside the bed; no turn passes.
// `tried`: the choice that brought it, where the next screen reads differently for it.
function turnPage(g, tried) {
  const at = WAKING.indexOf(g.event.page);
  const next = at < 0 ? null : WAKING[at + 1];
  g.event = next ? wakingPage(next, tried) : null;
}

function openEvent(g, e, ev, keepMenu = false) {
  if (!keepMenu) g.menu = null;
  g.inv = null;
  g.event = { now: 0, ...e, cursor: 0 };
  ev.push({ type: 'event', id: e.id });
}

// Moving into the toad asleep. Each time from the first verse; whether it has stirred is kept.
// If you have not been told of its key, the first line tells you (decision 176): from then
// on its chain is one of what observing it goes round, already had, and you can go for it.
function openToad(g, ev) {
  if (g.edition === 'esoteric') {
    // Its song is not heard yet: "listen more" brings it. Nothing of its locket: "the toad no
    // longer has the locket. the locket is inside, when you kill it" (December 2).
    return openEvent(g, { id: 'toad', title: TEXT.readout.title.toad, passages: paragraphs(TEXT.toadEsoteric.opening), heard: 0, over: false }, ev);
  }
  const toad = currentRoom(g).toad;
  // Its key, if you have not been told of it, then that it sings: "it" right after the
  // necklace; alone, the event's first line has nothing before it, so "the toad" (183, 186).
  let opening = [TEXT.unit.named(TEXT.toad.sings, TEXT.unit.the.toad)];
  if (toad.key && !g.observed['unit.toad.chain']) {
    opening = [TEXT.toad.necklace, TEXT.toad.sings];
    g.observed['unit.toad.chain'] = true;
  }
  const passages = [opening.map(prose), TEXT.toad.verses[0].map(sung)];
  openEvent(g, { id: 'toad', passages, heard: 1, over: false }, ev);
}

// Moving into the bust: the first time it speaks; after that, its opening, with what you carry.
function openBust(g, ev) {
  if (g.edition === 'esoteric') return statuePage(g, 'approach', TEXT.statueEsoteric.opening, ev);
  const s = currentRoom(g).statue;
  if (!s.spoke) return openDee(g, ev);
  openEvent(g, { id: 'bust', passages: [[prose(TEXT.observe.statueLifeless)]], over: false }, ev);
}

function statuePage(g, stage, lines, ev) {
  openEvent(g, { id: 'statue', title: TEXT.readout.title.statue, stage, passages: paragraphs(lines) }, ev);
}

// Offering and imbuing select one item by name. Many identical worms need only one row.
function carriedChoices(g, run) {
  const choices = new Map();
  for (const [i, it] of g.items.entries()) {
    const one = `${it.key}/${it.ruin ?? 0}`; // a diminished dagger is not a whole one
    if (choices.has(one) || (run === 'imbueItem' && it.enchanted)) continue;
    choices.set(one, { label: nameOf(it), kind: 'item', run, arg: i });
  }
  return [...choices.values(), BACK];
}

// A choice that is what you say aloud is `said`, and set in capitals ("capitalize all the
// dialogue that you say instead of italics"); every other choice is as written (November 23).
const spoken = (label, run, arg) => ({ label, kind: 'action', run, arg, said: true });

function statueOptions(g) {
  const t = TEXT.statueEsoteric;
  const action = (label, run) => ({ label, kind: 'action', run });
  switch (g.event.stage) {
    case 'approach':
      // touching and inspecting say more on the same page; talking still does nothing
      // no talking to it: "[talk to it] (remove this option)" (December 2)
      return [action(t.touch, 'touch'), action(t.inspect, 'inspectStatue'), action(t.offer, 'offer'), BACK];
    case 'offering':
      return carriedChoices(g, 'place');
    case 'questions':
      return [spoken(t.where, 'where'), spoken(t.who, 'who')];
    case 'answer':
      return [{ ...action(t.continue, 'farewell'), goesOn: true }];
    case 'farewell':
      return [action(t.end, 'learnImbue')];
    case 'again':
      return [action(t.end, 'back')];
  }
}

// The bust's first event, two pages (decision 157). The first ends at its greeting, and its
// one choice is what you say back; the second is what it answers, and then only back.
function openDee(g, ev) {
  const t = TEXT.dee;
  const passages = [t.bust, t.speaks, t.greets].map((l) => [prose(l)]);
  currentRoom(g).statue.spoke = true;
  openEvent(g, { id: 'dee', passages, over: false }, ev);
  makeNoise(g, ev);
}

// A memory's page: what brought it, then the memory (December 3: "in memory page the item or
// entity that elicited the memory should be noted"). The archived original's is as it was.
function openMemory(g, id, ev, keepMenu = false) {
  const from = g.edition === 'esoteric' ? MEMORY_FROM[id]?.() : null;
  const passages = [...(from ? [[{ text: from, song: false, heading: true }]] : []), ...TEXT.memories[id].map((l) => [prose(l)])];
  // its page's colour, chosen for it ("do the same for memories", December 4)
  openEvent(g, { id: 'memory', memory: id, color: CONFIG.memoryColors[id] ?? null, passages, over: true }, ev, keepMenu);
}

// A stat as a line: its name and what you make of it (?? until you can read it).
const statLine = (g, stat) => prose(stat === 'hp' ? `${TEXT.stat.hp} ${g.hp}/${g.maxHp}` : `${TEXT.stat[stat]} ${perceived(g, stat) ?? TEXT.stat.unknown}`);
// what ails you, by name, under hp ("sprains or breaking bones (afflictions)")
const ailments = (g) => (g.afflictions ?? []).map((a) => prose(TEXT.affliction[a.id]));

// The psyche, which the whole stat row opens (December 4: "clicking on this entire bar will
// lead you to psyche, which has stats but also a memories at the bottom", "stats and memories
// have >more option each"): the stats on the row and what ails you, then more, which is all
// of them; under the heading memories the latest few, then more, which is all of them; and
// back, to the game. Its parts are the passages 1 and 2, each with its own choices under it
// (`part`, which the screen draws under that passage).
const PSYCHE_STATS = 1;
const PSYCHE_MEMORIES = 2;
function openPsyche(g, ev) {
  const stats = [...barStats(g).map((stat) => statLine(g, stat)), ...ailments(g)];
  const heading = [{ text: TEXT.button.memories, song: false, heading: true }];
  // Keep what was open under it (the archived original's menus) for back.
  const returnScreen = { inv: g.inv, menu: g.menu };
  // in two halves, the attributes over the memories, each with its share of the page (December
  // 4: "psyche and memories take up 45% of the page each automatically, with small porion at
  // the bottom for back"): `halves` is the passage each begins with
  openEvent(g, { id: 'psyche', passages: [[prose(TEXT.button.psyche)], stats, heading], halves: [0, PSYCHE_MEMORIES], returnScreen }, ev);
}

// All the stats, the psyche's first more ("stats and memories have >more option each"): str,
// will, love, hp and what ails you, as the psyche had them until December 4, under the same
// title, attributes. Its more is there only while you perceive str or will (`moreAttributes`).
// Back is to the psyche.
function openStats(g, ev) {
  const stats = [...['str', 'will', 'love', 'hp'].map((stat) => statLine(g, stat)), ...ailments(g)];
  openEvent(g, { id: 'stats', passages: [[prose(TEXT.button.psyche)], stats] }, ev);
}

// All your memories, the psyche's second more. Back is to the psyche.
function openMemories(g, ev) {
  const passages = [[prose(TEXT.button.memories)]];
  openEvent(g, { id: 'memories', passages }, ev);
}

// How many of the latest memories the psyche lists (Claude's, provisional).
const PSYCHE_RECENT = 3;
// Is there an attribute to see that the page does not show? One you perceive now, which is not
// on the stat row (str and will, while you perceive yourself).
const moreAttributes = (g) => ['str', 'will', 'love', 'hp'].some((stat) => !barStats(g).includes(stat) && perceived(g, stat) != null);

// The options, the only options screen (December 4: "the bottom right will have a square
// button, which brings you to the option screen", "this is the only option screen, eliminate
// mention of it from everywhere else"): the two sliders (the screen's), the settings, and
// return, to the game ("return is ONLY in when options menu is clicked"). The square again
// closes it. Since December 5 it is the menu, the word on its box ("make the menu box, say
// menu"), and all of it is in Alignment's face ("the menu will be all in this font").
function openOptions(g, ev) {
  openEvent(g, { id: 'options', passages: [[prose(TEXT.button.sys)]] }, ev);
}

// Return, on the options alone; everywhere else the way back says back and is one page back,
// or to the game from a page the map opened (December 4: "otherwise >back is used , which
// brings you to the screen you were previously on or to the main game screen").
const RETURN = { label: TEXT.menu.return, kind: 'back', disabled: false, run: 'back' };

// A memory on its way back comes back once its turn is reached, when the action
// under way has room to say so and you are not resting or digging.
function recallDue(g, ev) {
  if (!g.recall || g.busy || g.turn < g.recall.turn || !canSay(g, TEXT.log.memory)) return;
  recall(g, g.recall.id, ev);
}

// A memory comes back: the log says so and its event opens. Never twice.
function recall(g, id, ev) {
  if (g.recall && g.recall.id === id) g.recall = null;
  if (g.memories.includes(id)) return;
  g.memories.push(id);
  say(g, TEXT.log.memory, 'story');
  openMemory(g, id, ev);
}

// A page whose only choice is back, or continue, shows none: a press anywhere takes it ("on
// all screens where this back or continue are the only options they should just be blank on
// the bottom and you click out of them", December 3).
function pressOut(g) {
  if (g.edition !== 'esoteric') return false;
  // (the attributes' page keeps its back, in its own strip at the bottom, with nothing else to
  // choose on it too: "with small porion at the bottom for back", December 4)
  if (g.event?.id === 'psyche') return false;
  const opts = eventOptions(g);
  return opts.length === 1 && (opts[0].kind === 'back' || !!opts[0].goesOn);
}

// A memory as a thing listed (decision 305), by what brought it (December 3), or the slot
// where nothing is noted; it keeps the square that means more (December 1).
const memoryChoice = (id, extra) => ({ label: MEMORY_FROM[id]?.() ?? TEXT.menu.memory, kind: 'item', run: 'readMemory', arg: id, more: true, ...extra });

// The choices of the open event, in order: a plain list, the way back last.
// DEE's first page has no way back: it ends at its greeting, and you answer.
function eventOptions(g) {
  const e = g.event;
  if (e.id === 'statue') return statueOptions(g);
  if (e.id === 'psyche') {
    return [
      // more only where there is more to see (December 4: "we should only have more be there if
      // there is indeed more to see"): an attribute you perceive that is not on this page; more
      // memories than the latest few
      ...(moreAttributes(g) ? [{ label: TEXT.menu.more, kind: 'action', run: 'stats', part: PSYCHE_STATS }] : []),
      ...g.memories.slice(-PSYCHE_RECENT).map((id) => memoryChoice(id, { part: PSYCHE_MEMORIES })),
      ...(g.memories.length > PSYCHE_RECENT ? [{ label: TEXT.menu.more, kind: 'action', run: 'memories', part: PSYCHE_MEMORIES }] : []),
      BACK,
    ];
  }
  if (e.id === 'options') return [...entries(g, { id: 'sys' }), RETURN];
  if (e.id === 'imbue') return carriedChoices(g, 'imbueItem');
  // Waking at the top: rise, or sleep a little longer and dream; in the dream, escape, fight
  // back or accept the finger, which all go on the same ("no matter what the choice is it
  // follows this way"), but that trying to escape is told "so you can't escape" (November
  // 30). Rising from your bed is a screen of its own, the body heavy, with "> rise!" ("you
  // resist rising from your bed and get rise! instead", December 5), and still "> sleep a
  // little longer", the dream being interrupted ("you should still get the sleep a little
  // longer option with rise! if the dream is been interrupted"); the last, awake, has
  // "> rise!" alone ("when the dream is over you also get -- rise!"; December 4 it was
  // "> rise from your bed"). Its other screens have none. No way back.
  if (e.id === 'waking') {
    const w = TEXT.waking;
    const up = { label: w.riseUp, kind: 'action', run: 'rise' };
    const sleep = { label: w.sleep, kind: 'action', run: 'sleepLonger' };
    if (e.page === 'open') return [{ label: w.rise, kind: 'action', run: 'heavy' }, sleep];
    if (e.page === 'heavy') return [up, sleep];
    if (e.page === 'awake') return [up];
    if (e.page === 'dream') return ['escape', 'fight', 'accept'].map((key) => ({ label: w[key], kind: 'action', run: 'turnPage', arg: key }));
    return [];
  }
  if (!e.over && e.id === 'dee') return [{ label: TEXT.dee.ask, kind: 'action', run: 'ask' }];
  if (e.id === 'mother') {
    const o = TEXT.mother.options;
    if (e.over) return [{ label: o.die, kind: 'action', run: g.bed ? 'die' : 'restart' }];
    // A question you have asked her, and she has answered, goes away, then and after
    // ("question goes away - this is a new principle", December 2).
    const asked = currentRoom(g).mother?.asked ?? {};
    return [
      ...['happened', 'help'].filter((key) => !asked[key]).map((key) => spoken(o[key], 'motherAnswers', key)),
      { label: o.cloak, kind: 'action', run: 'motherSeizes' },
      { label: o.attack, kind: 'action', run: 'motherSeizes' },
      { label: o.item, kind: 'action', run: 'inventory' },
      BACK,
    ];
  }
  const list = [];
  if (e.id === 'memories') {
    // things in a list, as items are: not marked as choices (decision 305)
    for (const id of g.memories) list.push(memoryChoice(id));
  }
  if (e.id === 'abilities') {
    for (const id of abilityIds(g)) list.push({ label: abilityLabel(id), kind: 'action', run: 'ability', arg: id, color: abilityColor(id) });
  }
  if (e.id === 'locketPlace') {
    // what fits, one row per kind of thing, as the statue's offering lists them
    const kinds = new Set();
    g.items.forEach((it, i) => {
      if (!fitsLocket(it) || kinds.has(it.key)) return;
      kinds.add(it.key);
      list.push({ label: nameOf(it), kind: 'item', run: 'locketPut', arg: i });
    });
  }
  if (e.id === 'hole') {
    const hole = currentRoom(g).hole;
    // the rope down it: a thing to take back, not a choice ("pressing rope near hole takes the
    // rope back", December 3)
    if (hole.rope === 'down') list.push({ label: TEXT.thing.rope, kind: 'item', run: 'takeRope' });
    // carrying one, with something secure in reach: tie it, not saying to what (December 3)
    if (canTieAtHole(g)) list.push({ label: TEXT.hole.tie, kind: 'action', run: 'tieHole' });
    // with a rope, you climb down in place of jumping (December 3)
    list.push(ropeWay(g) ? { label: TEXT.hole.climb, kind: 'action', run: 'climbHole' } : { label: TEXT.hole.jump, kind: 'action', run: 'jumpHole' });
  }
  if (e.id === 'throw') {
    g.items.forEach((it, i) => atOf(it) !== 'worn' && list.push({ label: nameOf(it), kind: 'item', run: 'aim', arg: i, place: stateWords(it) }));
  }
  if (e.id === 'chest' || e.id === 'closet') {
    currentRoom(g)[e.id].items.forEach((it, i) => list.push({ label: nameOf(it), kind: 'item', run: 'fromChest', arg: i, place: brokenWord(it) }));
    // and back the other way ("you should have the option to put items back in a closet/ chest
    // as well as take them", December 3), whenever you carry anything, what you wear too ("you
    // should be able to put items back whenever as long as you have items that can be put back")
    if (g.items.length) list.push({ label: TEXT.menu.putBack, kind: 'action', run: 'putBack' });
  }
  if (e.id === 'putBack') {
    // what you carry, what you wear too, to put in it
    g.items.forEach((it, i) => list.push({ label: nameOf(it), kind: 'item', run: 'intoBox', arg: i, place: stateWords(it) }));
  }
  if (e.id === 'loot') {
    (corpseHere(g)?.items ?? []).forEach((it, i) => list.push({ label: nameOf(it), kind: 'item', run: 'take', arg: i, place: brokenWord(it) }));
  }
  if (e.id === 'inventory') {
    // where each is, and broken or ruined if it is: "dagger [in hand, broken]" (December 4)
    g.items.forEach((it, i) => list.push({ label: nameOf(it), kind: 'item', run: 'item', arg: i, place: stateWords(it) }));
  }
  if (e.id === 'item') {
    const it = g.items[e.item];
    // the locket, once open and inspected here: take out what it holds, or put something in
    if (it?.key === 'locket' && e.shown && it.opened) {
      if (it.holds) list.push({ label: TEXT.locket.take(nameOf(it.holds)), kind: 'action', run: 'locketTake' });
      else list.push({ label: TEXT.locket.place, kind: 'action', run: 'locketPlace' });
    }
    // its further details, each until it has been looked at on this visit
    for (const d of DETAILS[it?.key] ?? []) if (!e.seen?.[d]) list.push({ label: TEXT.detail[d].ask, kind: 'action', run: 'detail', arg: d });
    if (HOLDABLE.has(it?.key)) {
      // esoteric: put away only where there is somewhere to put it (December 1)
      const inHands = g.edition === 'esoteric' ? atOf(it) === 'hand' : it.inHand;
      if (!inHands || g.edition !== 'esoteric' || putAwayTo(g, it)) list.push({ label: inHands ? TEXT.item.unequip : TEXT.item.equip, kind: 'action', run: 'equip' });
    }
    // clothing goes on, and comes off where there is somewhere for it (December 4: "clothing
    // worn [or not]")
    if (g.edition === 'esoteric' && isClothing(it?.key)) {
      const on = atOf(it) === 'worn';
      if (!on || takeOffTo(g, it)) list.push({ label: on ? TEXT.item.takeOff : TEXT.item.putOn, kind: 'action', run: 'dress' });
    }
    // a whole rope, with a blade to cut it ("you can use the dagger or sword to cut off a piece
    // of rope. then you can use it twice", December 3)
    if (g.edition === 'esoteric' && canCut(g, it)) list.push({ label: TEXT.item.cut, kind: 'action', run: 'cut' });
    // what you wear is not thrown, but is put down as anything is (December 4: "clothing can
    // be dropped on the ground")
    if (atOf(it) !== 'worn') list.push({ label: TEXT.item.throw, kind: 'action', run: 'throw' });
    if (g.edition === 'esoteric' && it) list.push({ label: TEXT.item.drop, kind: 'action', run: 'drop' });
  }
  if (!e.over && e.id === 'bust') {
    // The bust's opening: what you carry, by name.
    g.items.forEach((it, i) => atOf(it) !== 'worn' && list.push({ label: nameOf(it), kind: 'item', run: 'give', arg: i }));
  }
  if (!e.over && e.id === 'toad') {
    const toad = currentRoom(g).toad;
    if (g.edition === 'esoteric') {
      // "you cannot talk to it"; you can listen ("> listen more", December 2). Its locket is
      // inside it, and never to grab.
      list.push({ label: TEXT.toad.options.listen, kind: 'action', run: 'listen' });
      list.push({ label: TEXT.toadEsoteric.attack, kind: 'action', run: 'attack' });
      return [...list, BACK];
    }
    const o = TEXT.toad.options;
    list.push({ label: o.listen, kind: 'action', run: 'listen' });
    // only once you know of the key: you have observed its chain, or been told of it here
    if (toad && toad.key && g.observed['unit.toad.chain']) list.push({ label: o.key, kind: 'action', run: 'key' });
    list.push({ label: o.attack, kind: 'action', run: 'attack' });
  }
  const label = { toad: TEXT.toad.options.back, dee: TEXT.dee.back, bust: TEXT.dee.back }[e.id] ?? TEXT.menu.back;
  list.push({ label, kind: 'back', run: 'back', assumed: true });
  return list;
}

function eventChoose(g, i, ev) {
  const before = eventOptions(g);
  const o = before[i];
  if (!o) return;
  const e = g.event;
  const room = currentRoom(g);
  const toad = room.toad;
  const statue = TEXT.statueEsoteric;
  // she has spoken of her baby on her first screen: MOTHER from the next on
  if (e.id === 'mother') e.title = TEXT.readout.who.motherKnown;
  switch (o.run) {
    case 'offer': {
      const lines = [statue.offer];
      statuePage(g, 'offering', lines, ev);
      g.event.parentEvent = e;
      break;
    }
    case 'place': {
      const { key } = g.items[o.arg];
      const glow = statue.glow(nameOf(g.items[o.arg]), key === 'worms');
      if (room.statue.spoke) statuePage(g, 'again', [glow], ev);
      else {
        room.statue.spoke = true;
        statuePage(g, 'questions', [glow, ...statue.greeting], ev);
      }
      break;
    }
    case 'touch':
      statuePage(g, 'approach', statue.cold, ev);
      break;
    case 'inspectStatue':
      statuePage(g, 'approach', statue.engraving, ev);
      break;
    case 'where':
    case 'who':
      statuePage(g, 'answer', o.run === 'where' ? statue.world : statue.friend, ev);
      break;
    case 'farewell':
      statuePage(g, 'farewell', statue.farewell, ev);
      break;
    case 'learnImbue':
      g.knowsImbue = true;
      g.event = null;
      say(g, statue.gained, 'good');
      break;
    case 'imbueItem':
      g.items[o.arg].enchanted = true;
      openItem(g, o.arg, ev);
      break;
    case 'heavy':
      // rising from your bed: the body heavy, a screen of its own (December 5)
      g.event = wakingPage('heavy');
      break;
    case 'sleepLonger':
      // back into the dream, from your eyes opening or from the heavy body
      g.event = wakingPage('dream');
      break;
    case 'rise':
      // up, beside the bed; no turn passes. The log's first line: "the initial event when you
      // come out should be / you stumble out of bed" (December 5)
      g.event = null;
      say(g, TEXT.waking.stumble, 'story');
      break;
    case 'turnPage':
      turnPage(g, o.arg);
      break;
    case 'die':
      die(g, ev);
      break;
    case 'putBack':
      e.cursor = i;
      // it says what the page is for, under the name ("this should say something like put which
      // back", December 4), so it does not read as the closet's own list
      openEvent(g, { id: 'putBack', box: e.id, title: e.title, passages: paragraphs([TEXT.menu.putWhich]) }, ev);
      g.event.parentEvent = e;
      break;
    case 'intoBox': {
      intoBox(g, e.box, o.arg);
      e.cursor = Math.min(e.cursor ?? 0, eventOptions(g).length - 1);
      break;
    }
    case 'fromChest': {
      fromBox(g, room[e.id], TEXT.readout.who[e.id], o.arg);
      chestPassages(g, e);
      e.cursor = Math.min(e.cursor, eventOptions(g).length - 1);
      break;
    }
    case 'takeRope':
      takeRope(g);
      break;
    case 'jumpHole':
      g.event = null;
      jumpDown(g, ev);
      break;
    case 'tieHole':
      tieAtHole(g);
      break;
    case 'climbHole':
      g.event = null;
      climbDown(g, ev);
      break;
    case 'aim':
      startAim(g, o.arg);
      break;
    case 'ability':
      g.event = null;
      runAbility(g, o.arg, ev);
      break;
    case 'back':
      g.event = e.parentEvent ?? null;
      if (g.event) ev.push({ type: 'event', id: g.event.id });
      if (e.returnScreen) {
        g.inv = e.returnScreen.inv;
        g.menu = e.returnScreen.menu;
      }
      break;
    case 'motherAnswers':
      e.passages = paragraphs(TEXT.mother.answers[o.arg]);
      if (room.mother) (room.mother.asked ??= {})[o.arg] = true;
      break;
    case 'motherSeizes':
      e.passages = TEXT.mother.death.map((line) => [prose(line)]);
      e.over = true;
      break;
    case 'restart':
      restart(g, ev);
      break;
    // a page opened from this one (the mother's item, the psyche's two more): back on it is
    // to this one
    case 'inventory':
    case 'stats':
    case 'memories':
      e.cursor = i;
      ({ inventory: openInventory, stats: openStats, memories: openMemories })[o.run](g, ev);
      g.event.parentEvent = e;
      break;
    // the options page: the same as the settings menu's
    case 'look':
    case 'outlines':
    case 'fullscreen':
      changeSetting(g, o.run, ev);
      break;
    case 'take': {
      const items = corpseHere(g)?.items ?? [];
      if (items[o.arg] && !canCarry(g, items[o.arg].key)) {
        say(g, TEXT.log.handsFull, 'plain');
        break;
      }
      takeFromCorpse(g, o.arg);
      lootPassages(g, e);
      e.cursor = Math.min(e.cursor, eventOptions(g).length - 1);
      break;
    }
    case 'item':
      e.cursor = i;
      openItem(g, o.arg, ev);
      g.event.parentEvent = e;
      break;
    case 'detail': {
      // what it says goes under what the thing is; the first time, its memory is yours
      const memory = DETAIL_MEMORY[o.arg];
      const wakes = memory && !g.memories.includes(memory);
      if (wakes) g.memories.push(memory);
      const before = e.passages.length;
      (e.seen ??= {})[o.arg] = wakes ? 'woke' : true;
      e.passages = itemPassages(g.items[e.item], true, e.seen);
      e.now = before;
      e.cursor = Math.min(e.cursor, eventOptions(g).length - 1);
      break;
    }
    case 'locketTake': {
      // what it holds goes with what you carry, and the locket is empty
      const it = g.items[e.item];
      const held = it.holds;
      it.holds = null;
      gain(g, held, TEXT.log.take(nameOf(held)));
      e.passages = itemPassages(it, true, e.seen);
      e.now = e.passages.length - 1;
      break;
    }
    case 'locketPlace': {
      // a page of what fits, and back to the locket
      const it = g.items[e.item];
      const passages = [[prose(TEXT.locket.place)]];
      e.cursor = i;
      openEvent(g, { id: 'locketPlace', locket: it, passages }, ev);
      g.event.parentEvent = e;
      break;
    }
    case 'locketPut': {
      // in it goes, and back to the locket's page, which says what it holds now
      const [{ inHand, at, ...put }] = g.items.splice(o.arg, 1);
      e.locket.holds = put;
      const page = e.parentEvent;
      page.item = g.items.indexOf(e.locket);
      page.passages = itemPassages(e.locket, true, page.seen);
      page.now = page.passages.length - 1;
      page.cursor = 0;
      if (page.parentEvent?.id === 'inventory') page.parentEvent.cursor = page.item;
      g.event = page;
      ev.push({ type: 'event', id: page.id });
      break;
    }
    case 'equip': {
      const it = g.items[e.item];
      useItem(g, it);
      e.passages = itemPassages(it, true, e.seen);
      e.now = e.passages.length;
      break;
    }
    case 'dress': {
      const it = g.items[e.item];
      dress(g, it);
      e.passages = itemPassages(it, true, e.seen);
      e.now = e.passages.length;
      e.cursor = 0;
      break;
    }
    case 'throw':
      startAim(g, e.item);
      break;
    case 'drop':
      drop(g, e.item, ev);
      break;
    case 'cut':
      cutRope(g, e.item, ev);
      break;
    case 'readMemory':
      e.cursor = i;
      openMemory(g, o.arg, ev);
      g.event.parentEvent = e;
      break;
    case 'ask':
      // what you say to DEE: its answer is the second page, and the event is over
      e.passages = [...TEXT.dee.lines, TEXT.statue.opens, TEXT.dee.still].map((l) => [prose(l)]);
      e.now = 0;
      e.over = true;
      break;
    case 'give': {
      // What it says goes under the bust's text, in place of what it said before.
      const line = enchant(g, o.arg, ev);
      if (g.event === e) {
        e.passages = [e.passages[0], [prose(line)]];
        e.now = 1;
      }
      break;
    }
    case 'listen': {
      e.heard++;
      e.now = 0;
      const verses = TEXT.toad.verses;
      if (g.edition === 'esoteric') {
        // The first listen: you get closer, and its first verse. Then the old song, a verse a
        // listen, and the listen after the last wakes it ("bring back the old song", December
        // 2). A verse is one paragraph, in quotation marks, as what the mother says is, its
        // lines close together ("single line it, you know no double space", December 3).
        const verse = (n) => TEXT.toadEsoteric.verses[n].map((t) => ({ ...prose(t), look: 'close' }));
        if (e.heard === 1) e.passages = [[prose(TEXT.toadEsoteric.closer)], verse(0)];
        else if (e.heard === 2) {
          e.passages = [verse(1), [prose(TEXT.toad.stirs)]];
          toad.stirred = true;
        } else if (e.heard === 3) e.passages = [[prose(TEXT.toad.growls)], verse(2)];
        else {
          e.passages = paragraphs(TEXT.toad.wakes);
          wake(g, toad);
          e.over = true;
        }
        break;
      }
      if (e.heard <= verses.length) {
        e.passages = [verses[e.heard - 1].map(sung)];
        if (e.heard === 3) e.passages.unshift([prose(TEXT.toad.growls)]); // before it (188)
        if (e.heard === 2) {
          e.passages.push([prose(TEXT.toad.stirs)]);
          toad.stirred = true;
        }
      } else {
        e.passages = [TEXT.toad.wakes.map(prose)];
        wake(g, toad);
        e.over = true;
      }
      break;
    }
    case 'key': {
      e.now = 0;
      const p = toad.stirred ? CONFIG.keyChance.stirred : CONFIG.keyChance.calm;
      // "it never works until your speed (hidden attribute) or whatever becomes active"
      const quick = g.edition !== 'esoteric' || g.speed > 0;
      if (quick && chance(g.rng, p)) {
        toad.key = false;
        if (g.edition === 'esoteric') gain(g, locket(), TEXT.log.take(TEXT.thing.locket));
        else g.items.push({ key: 'key', inHand: false });
        e.passages = [[prose(TEXT.toad.success)]];
        ev.push({ type: 'key' });
      } else {
        wake(g, toad);
        e.passages = paragraphs(TEXT.toad.failure);
      }
      e.over = true;
      break;
    }
    case 'attack':
      // The event closes and you strike it, wherever it is in the event's reach.
      g.event = null;
      attack(g, room, toad, ev);
      endTurn(g, ev);
      break;
  }
  // The same event with other choices: the keys start from the top again.
  if (g.event === e) {
    const after = eventOptions(g);
    if (after.length !== before.length) e.cursor = 0;
  }
}

// The bottom system menu can cover an event without ending it. A memory opened
// from psy keeps that menu underneath, including its cursor, when sys closes.
function closeEventMenu(g) {
  g.menu = g.event.menuBeforeSys ?? null;
  delete g.event.menuBeforeSys;
}

function chooseEventMenu(g, i, ev) {
  const slot = slots(g, g.menu)[i];
  if (!choosable(slot)) return;
  if (slot.run === 'back') closeEventMenu(g);
  else chooseSlot(g, i, ev);
}

// What an action does while an event is open. False: ignored.
function eventAct(g, a, ev) {
  if (a.type === 'menu' && a.id === 'sys') {
    if (g.menu?.id === 'sys') closeEventMenu(g);
    else {
      g.event.menuBeforeSys = g.menu;
      openMenu(g, 'sys');
    }
    return true;
  }
  if (g.menu?.id === 'sys') {
    switch (a.type) {
      case 'move': {
        if (!DIRS.includes(a.dir)) return false;
        const choices = slots(g, g.menu).map((s, i) => choosable(s) ? i : -1).filter((i) => i >= 0);
        const step = a.dir === 'n' || a.dir === 'w' ? -1 : 1;
        const next = Math.max(0, Math.min(choices.length - 1, choices.indexOf(g.menu.cursor) + step));
        g.menu.cursor = choices[next];
        return true;
      }
      case 'context':
        chooseEventMenu(g, g.menu.cursor, ev);
        return true;
      case 'choose':
        if (![0, 1, 2, 3].includes(a.index)) return false;
        chooseEventMenu(g, a.index, ev);
        return true;
      case 'back':
        closeEventMenu(g);
        return true;
      default:
        return false;
    }
  }
  if (g.event.id === 'abilities' && a.type === 'menu' && a.id === 'act') {
    g.event = null;
    return true;
  }
  // the options: the square again closes it, as its return does
  if (g.event.id === 'options' && a.type === 'menu' && a.id === 'options') {
    g.event = null;
    return true;
  }
  const options = eventOptions(g);
  const n = options.length;
  // A screen with no choices only goes on to the next one, and only a screen with none does.
  if (!n || a.type === 'next') {
    if (n || a.type !== 'next') return false;
    turnPage(g);
    return true;
  }
  switch (a.type) {
    case 'move':
      if (!DIRS.includes(a.dir)) return false;
      // up the list or down it
      g.event.cursor = Math.max(0, Math.min(n - 1, g.event.cursor + (a.dir === 'n' || a.dir === 'w' ? -1 : 1)));
      return true;
    case 'context':
      eventChoose(g, g.event.cursor, ev);
      return true;
    case 'choose':
      if (!Number.isInteger(a.index) || a.index < 0 || a.index >= n) return false;
      eventChoose(g, a.index, ev);
      return true;
    case 'memory': {
      // the underlined word of "you gain a new memory": that memory's page, and back to here
      const from = g.event;
      if (!g.memories.includes(a.id) || !from.passages.some((p) => p.some((l) => l.link?.memory === a.id))) return false;
      openMemory(g, a.id, ev);
      g.event.parentEvent = from;
      return true;
    }
    case 'back':
      // the way back, when there is one: never another choice made for you
      if (options[n - 1].run !== 'back') return false;
      eventChoose(g, n - 1, ev);
      return true;
  }
  return false;
}

// A setting, from the settings menu or the options page: the look, the outlines, full screen.
function changeSetting(g, run, ev) {
  if (run === 'look') {
    g.look = g.look === 'paper' ? 'dark' : 'paper';
    ev.push({ type: 'look', look: g.look });
  } else if (run === 'outlines') {
    g.outlines = (g.outlines + 1) % (CONFIG.outlines.levels + 1);
    ev.push({ type: 'outlines', outlines: g.outlines });
  } else if (run === 'fullscreen') {
    // the screen code asks the browser; what it did comes back as a fullscreen action
    ev.push({ type: 'fullscreen', on: !g.fullscreen });
  }
}

function chooseSlot(g, i, ev) {
  const slot = slots(g, g.menu)[i];
  if (!choosable(slot)) return;
  switch (slot.run) {
    case 'back':
      back(g);
      break;
    case 'more':
      g.menu.page++;
      g.menu.cursor = firstChoosable(slots(g, g.menu));
      break;
    case 'rest':
      g.menu = null;
      rest(g, ev);
      break;
    case 'dig':
      g.menu = null;
      dig(g, ev);
      break;
    case 'eat':
      eatCorpse(g, ev);
      break;
    case 'loot':
      openLoot(g, ev);
      break;
    case 'memory':
      openMemory(g, g.memories[slot.arg], ev, true); // back returns to psy
      break;
    case 'restart':
      restart(g, ev);
      break;
    case 'look':
    case 'outlines':
    case 'fullscreen':
      changeSetting(g, slot.run, ev);
      break;
    case 'take': {
      takeFromCorpse(g, slot.arg);
      const s = slots(g, g.menu);
      if (!choosable(s[g.menu.cursor])) g.menu.cursor = firstChoosable(s);
      break;
    }
  }
}

// ---- travel: a fast move, as Brogue's ----------------------------------------
// Tap a cell to go there, or drag to see the way there and let go to go. Each step is a
// real turn, taken as a step by arrow is. A cell you have never seen is taken to be open
// ground until you see otherwise, so the way can go into the dark and to a dark cell; it is
// planned again at each step, from what you know then. It never goes through a wall, the
// bust or the locked golden door you know of, never through a door (one can only be its
// end), and around any toad you can see. Into what
// you bump rather than step on (the bust, the locked golden door, a toad you can see)
// it never steps: it stops beside it, and from there a travel to it is the bump.

const PATH_STOPS = new Set(['wall', 'statue', 'golddoor', 'void', 'bed', 'chest', 'closet', 'hole']);

// The way to (tx, ty): { bump, path }. bump: (tx, ty) is a bump one legal step away.
// path: [{ x, y }] from the first step to where it stops; [] if there is no way, or you
// are already there; for a cell that can't be stood on, it stops at the nearest cell
// beside it (by a legal step, for a bump).
function plan(g, tx, ty) {
  const { room, vis, shown, sensed } = sight(g);
  const { size, idx } = terrainGrid(room.t);
  // the room as you know it: what you have never seen is open ground
  // (void, outside an esoteric room's shape, is never seen or drawn, but never walked on)
  const t = room.t.map((c, i) => (room.seen[i] || shown[i] || c === 'void' ? c : 'floor'));
  const there = idx(tx, ty);
  if (tx === g.x && ty === g.y) return { bump: false, path: [] };
  const drawnToad = (i) => thingAt(g, room, i, vis, shown, sensed)?.kind === 'toad';
  // Gaps are destinations, never intermediate steps. Going to the mother's gap
  // takes the final step into her encounter, just as walking there by arrow does.
  const pass = (i) => !PATH_STOPS.has(t[i]) && t[i] !== 'door' && t[i] !== 'upstairs' && !drawnToad(i);
  const targetToad = drawnToad(there);
  // the bed and the chest are walked into, as the bust is (November 28)
  const furniture = t[there] === 'bed' || t[there] === 'chest' || t[there] === 'closet' || t[there] === 'hole';
  const isBump = t[there] === 'statue' || t[there] === 'golddoor' || furniture || targetToad;
  const encounter = g.edition === 'esoteric' && (t[there] === 'statue' || furniture || (targetToad && room.toad.asleep));
  if (isBump && isStep(t, g.x, g.y, tx, ty)) return { bump: true, encounter, path: [] };
  let goals;
  if (pass(there) || t[there] === 'door' || t[there] === 'upstairs') {
    goals = [there];
  } else {
    // beside it: one legal step from it for a bump, any of the eight round a wall
    goals = [];
    for (const [dx, dy] of NEIGHBOURS) {
      const [x, y] = [tx + dx, ty + dy];
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      if (!pass(idx(x, y)) && !(x === g.x && y === g.y)) continue;
      if (isBump && !isStep(t, x, y, tx, ty)) continue;
      goals.push(idx(x, y));
    }
  }
  const dist = stepsFrom(t, goals, (i) => pass(i) || i === idx(g.x, g.y));
  return { bump: false, encounter, path: walkDown(t, dist, g.x, g.y, tx, ty) ?? [] };
}

function toadInView(g) {
  const room = currentRoom(g);
  const { idx } = terrainGrid(room.t);
  const t = room.toad;
  return !!t && sightFrom(g, room)[idx(t.x, t.y)];
}

// The woman in her gap, in a straight line of sight: the rule she is drawn by (thingAt).
function motherInView(g) {
  const room = currentRoom(g);
  const m = room.mother;
  return !!m && sightFrom(g, room)[terrainGrid(room.t).idx(m.x, m.y)];
}

// One step of a travel to (tx, ty). `first`: the press that starts it, which may wait
// (your own cell) or bump. A tap on an esoteric encounter takes its final step into it.
function travel(g, tx, ty, ev, first) {
  g.going = null;
  if (first && tx === g.x && ty === g.y) {
    endTurn(g, ev); // a wait
    return;
  }
  const way = plan(g, tx, ty);
  if (way.bump) {
    if (first || way.encounter) step(g, tx - g.x, ty - g.y, ev);
    return;
  }
  const next = way.path[0];
  const room = currentRoom(g);
  // never into a toad, seen or not: travel only bumps what it was sent to
  if (!next || toadAt(room, next.x, next.y)) return;
  const before = { hp: g.hp, room: g.room, turn: g.turn, saw: toadInView(g), sawHer: motherInView(g), ...noticedIn(room) };
  step(g, next.x - g.x, next.y - g.y, ev);
  const now = currentRoom(g);
  const marks = noticedIn(now);
  const stopped =
    g.turn === before.turn ||
    g.hp < before.hp ||
    ev.some((e) => e.type === 'death') ||
    g.room !== before.room ||
    !!g.event ||
    (g.said > 0 && !(way.encounter && g.log.at(-1)?.about === 'toad')) ||
    (!before.saw && toadInView(g) && !way.encounter) ||
    // she comes into view from behind a wall: stop, as for the toad, and tap again to go on
    (!before.sawHer && motherInView(g)) ||
    awakeInSight(g) ||
    (marks.toad && !before.toad) ||
    (marks.statue && !before.statue);
  const onward = stopped ? null : plan(g, tx, ty);
  const path = onward?.path ?? [];
  ev.push({ type: 'travel', x: tx, y: ty, path });
  if (path.length || (onward?.bump && onward.encounter)) g.going = { x: tx, y: ty };
}

// Looking at a cell: the way a travel there would walk. Free.
function look(g, x, y) {
  return [{ type: 'look', x, y, path: plan(g, x, y).path }];
}

// Can a cell be looked at or travelled to? Any cell of the room, a dark one too, but not
// under a menu, the inventory or an event.
function canTarget(g, a) {
  return (!g.menu || corpseMenuOpen(g)) && !g.inv && !g.event && inRoom(a.x, g) && inRoom(a.y, g);
}

// ---- the API -----------------------------------------------------------

const inRoom = (n, g) => Number.isInteger(n) && n >= 0 && n < terrainGrid(currentRoom(g).t).size;

// ---- mood (esoteric, December 4) ----------------------------------------------------------
// "the waves should get stronger and fiercer if your mood shifts, if something scary happens,
// they'll be dynamic throughout the game. going through very calm (but still moving)". The
// mood is one hidden number, 0 (calm) to 1, and only the waves at the end of the stat row show
// it (esoteric/waves.js). What frightens raises it at once: a blow, an injury, something
// turning on you, a memory coming back, walking into the mother, dying. Then, turn by turn, it
// goes toward how things stand: calm, unless something hostile is awake in the room, you are
// wounded or ailing, or she is near. It is worked out from what an action changed, after the
// action, so nothing else in the game needs to know of it, and it uses no dice. The rules and
// the numbers are Claude's, provisional (CONFIG.mood).

// Is something awake in the room and against you?
const threatened = (g) => {
  const t = currentRoom(g).toad;
  return !!t && !t.asleep && !t.calm;
};

// What an action might change that you would feel, as it is now.
function feeling(g) {
  return {
    turn: g.turn,
    hp: g.hp,
    ails: g.afflictions.length,
    memories: g.memories.length,
    page: g.event?.id ?? null,
    waking: g.event?.id === 'waking' ? g.event.page : null,
    over: !!g.event?.over,
  };
}

// How things stand: what the mood goes toward as turns pass.
function standing(g) {
  const M = CONFIG.mood;
  let to = 0;
  if (threatened(g)) to += M.threat;
  if (currentRoom(g).mother) to += M.near;
  to += M.wounded * (1 - g.hp / g.maxHp);
  to += M.ailing * g.afflictions.length;
  return Math.min(1, to);
}

// The mood after an action, from how things were before it (`was`) and what it did.
function feel(g, was, ev) {
  if (ev.some((e) => e.type === 'restart')) return;
  const M = CONFIG.mood;
  let mood = g.mood ?? M.waking;
  // up from your bed: as you woke, or out of the dream
  if (was.page === 'waking' && !g.event) mood = was.waking === 'awake' ? M.dreamt : M.waking;
  // what frightens, at once
  if (ev.some((e) => e.type === 'death')) mood = Math.max(mood, M.died);
  else if (g.hp < was.hp) mood += M.hurt * (was.hp - g.hp);
  if (g.afflictions.length > was.ails) mood += M.injured;
  // (by how it was when you last acted, so it counts however the thing came to be there)
  const threat = threatened(g);
  if (threat && !g.wary) mood += M.turned;
  g.wary = threat;
  if (g.memories.length > was.memories) mood += M.memory;
  if (g.event && g.event.id !== was.page && M.pages[g.event.id] != null) mood = Math.max(mood, M.pages[g.event.id]);
  if (g.event?.id === 'mother' && g.event.over && !was.over) mood = M.seized;
  mood = Math.max(0, Math.min(1, mood));
  // and with each turn, toward how things stand: quickly up to it, slowly down to it
  const turns = g.turn - was.turn;
  if (turns > 0) {
    const to = standing(g);
    mood = to + (mood - to) * (1 - (mood < to ? M.rises : M.settles)) ** turns;
  }
  g.mood = Math.max(0, Math.min(1, mood));
}

// One action. The events it made, for the screen.
export function act(g, a) {
  const was = g && g.edition === 'esoteric' && a && typeof a === 'object' ? feeling(g) : null;
  // the row as it stands while you act on the map: what is on it keeps its place (rowPlaces)
  if (g && g.edition === 'esoteric' && !g.event && !g.menu && !g.inv) g.row = rowPlaces(g);
  const ev = takeAction(g, a);
  if (was) feel(g, was, ev);
  return ev;
}

function takeAction(g, a) {
  if (!a || typeof a !== 'object') return [];
  // The browser went into full screen or out of it (Esc, say). Nothing else changes.
  if (a.type === 'fullscreen') {
    if (g.fullscreen !== null) g.fullscreen = !!a.on;
    return [];
  }
  const ev = [];
  g.said = 0;
  // anything but going on with it ends a travel
  const going = g.going;
  if (a.type !== 'continue') g.going = null;
  if (a.type === 'stop') return going ? [{ type: 'stop' }] : [];
  if (g.event) return eventAct(g, a, ev) ? ev : [];
  // Aiming a throw: a tap is where it goes, and looking shows its flight. Holding on a thing
  // still observes it; anything else puts the throw away (back, only that).
  if (g.aiming) {
    if (a.type === 'travel' || a.type === 'look') {
      if (!inRoom(a.x, g) || !inRoom(a.y, g)) return [];
      if (a.type === 'look') return [{ type: 'look', x: a.x, y: a.y, path: throwLine(g, a.x, a.y).path }];
      throwAt(g, a.x, a.y, ev);
      return ev;
    }
    if (a.type !== 'observe') g.aiming = null;
    if (a.type === 'back') return [];
  }
  switch (a.type) {
    case 'move':
      if (!DIRS.includes(a.dir)) return [];
      if (g.inv) invMove(g, a.dir);
      else if (corpseMenuOpen(g)) {
        g.menu = null;
        move(g, a.dir, ev);
      } else if (g.menu) moveCursor(g, a.dir);
      else move(g, a.dir, ev);
      break;
    case 'context':
      if (g.inv) inspect(g);
      else if (g.menu) chooseSlot(g, g.menu.cursor, ev);
      else runAbility(g, contextId(g), ev);
      break;
    case 'ability':
      if (g.edition !== 'esoteric' || g.inv || g.menu || !abilityIds(g).includes(a.id)) return [];
      runAbility(g, a.id, ev);
      break;
    case 'menu':
      if (g.edition === 'esoteric' && a.id === 'psy') {
        openPsyche(g, ev);
        break;
      }
      if (g.edition === 'esoteric' && a.id === 'inv') {
        openInventory(g, ev);
        break;
      }
      // the square at the bottom right: the options (December 4)
      if (g.edition === 'esoteric' && a.id === 'options') {
        openOptions(g, ev);
        break;
      }
      if (!SQUARE_MENUS.includes(a.id)) return [];
      if (g.edition === 'esoteric' && a.id === 'act') {
        if (!g.inv && !g.menu) openEvent(g, { id: 'abilities', passages: [[prose(TEXT.button.abilities)]] }, ev);
        break;
      }
      toggleMenu(g, a.id);
      break;
    case 'choose':
      if (!g.menu || ![0, 1, 2, 3].includes(a.index)) return [];
      chooseSlot(g, a.index, ev);
      break;
    case 'back':
      if (g.inv) g.inv = null;
      else if (g.menu) back(g);
      break;
    case 'wait':
      if (!g.menu && !g.inv) wait(g, ev);
      break;
    case 'use':
      if (g.inv) use(g);
      break;
    case 'pick':
      if (g.inv && Number.isInteger(a.index) && a.index >= 0 && a.index < g.items.length) g.inv.cursor = a.index;
      break;
    case 'gained':
      if (g.edition !== 'esoteric' || g.inv || !openGained(g, a.key, ev)) return [];
      break;
    case 'observe':
      if ((g.menu && !corpseMenuOpen(g)) || g.inv || !inRoom(a.x, g) || !inRoom(a.y, g)) return [];
      observe(g, a.x, a.y, ev);
      break;
    case 'look':
      return canTarget(g, a) ? look(g, a.x, a.y) : [];
    case 'travel':
      if (!canTarget(g, a)) return [];
      if (corpseMenuOpen(g) && !(a.x === g.x && a.y === g.y)) g.menu = null;
      else if (corpseMenuOpen(g)) return [];
      // a tap on yourself opens the inventory (December 3: "clicking on the @ symbol brings
      // you to inventory"); in the archived original it waits
      if (g.edition === 'esoteric' && a.x === g.x && a.y === g.y) {
        openInventory(g, ev);
        break;
      }
      travel(g, a.x, a.y, ev, true);
      break;
    case 'continue':
      if (!g.going) return [];
      travel(g, g.going.x, g.going.y, ev, false);
      break;
    default:
      return [];
  }
  return ev;
}

export function view(g) {
  const { room, vis, shown, sensed } = sight(g);
  const tint = g.edition === 'esoteric' ? roomTint(room) : null;
  const cells = [];
  for (let i = 0; i < room.t.length; i++) {
    const state = room.t[i] === 'void' ? 'unknown' : shown[i] ? 'visible' : room.seen[i] ? 'remembered' : 'unknown';
    const thing = thingAt(g, room, i, vis, shown, sensed) ?? null;
    // A unit in sight that you have noticed, with something you have not observed, blinks.
    const cell = { t: room.t[i], state, thing, more: false };
    if (g.edition === 'esoteric') {
      // Use the same name for the map and a hold, including on remembered squares.
      const kind = thing?.kind ?? cell.t;
      if (state !== 'unknown' && (kind === 'grass' || kind === 'statue' || kind === 'mother')) {
        cell.label = observable(g, room, i, thing).list[0].text;
      }
    } else if (state === 'visible') {
      const o = observable(g, room, i, thing);
      cell.more = !!o.unit && !!noticedIn(room)[o.unit] && hasNew(g, o.list);
    }
    if (room.t[i] === 'grass' && grassOf(room)) cell.grass = grassOf(room);
    if (room.t[i] === 'hole') cell.rope = !!room.hole?.rope;
    if (holeAboveAt(room, i)) cell.holeAbove = true;
    if (room.t[i] === 'closet') cell.open = !!room.closet?.open;
    // which way it is turned: its back to the wall (December 3)
    if (room.t[i] === 'closet' || room.t[i] === 'chest') cell.back = room[room.t[i]]?.back ?? 'n';
    if (lanternAt(room, i)) cell.lantern = true;
    // in a coloured light, while you see it (the mother's magenta)
    if (tint?.[i] && state === 'visible') cell.tint = tint[i];
    cells.push(cell);
  }
  const ctx = contextId(g);
  let menu = null;
  if (g.menu) {
    menu = {
      id: g.menu.id,
      title: menuTitle(g, g.menu),
      options: slots(g, g.menu).map((s) => (s ? { label: s.label, kind: s.kind, disabled: s.disabled, ...(s.assumed && g.edition === 'esoteric' && { assumed: true }) } : null)),
      cursor: g.menu.cursor,
    };
  }
  let event = null;
  if (g.event) {
    const e = g.event;
    // A thing you walk into titles its page with its name, underlined, above all else on it
    // (December 1), a passage of its own: in lower case, as everything is, but for a proper name
    // (December 3: "use lowercase fro everything except for the proper noun names / MOTHER").
    const title = g.edition === 'esoteric' && e.title ? [{ text: e.title, song: false, slot: false, passage: 0, title: true }] : [];
    const shift = title.length;
    event = {
      id: e.id,
      lines: [
        ...title,
        ...e.passages.flatMap((p, n) => p.map((l) => ({ text: l.text, song: l.song, slot: isSlot(l.text), passage: n + shift, ...(l.bracket && { bracket: true }), ...(l.look && { look: l.look }), ...(l.heading && { heading: true }), ...(l.link && { link: l.link }) }))),
      ],
      now: e.now > 0 ? e.now + shift : e.now,
      page: e.page ?? null, // which of its screens, where it has several (the waking)
      color: e.color ?? null, // the page's colour, by name: a sensed room's, a memory's
      lowered: !!e.lowered, // its song stands lower on the page, where it stood under its notes
      song: !!e.song, // its song comes a line at a time
      fades: !!e.fades, // it fades in, all at once
      fast: e.fast ?? null, // its first words, which fade in fast
      // `part`: a choice drawn under that passage of the page, not under all of it (the psyche's)
      options: eventOptions(g).map((o) => ({ label: o.label, kind: o.kind, slot: isSlot(o.label), ...(o.said && { said: true }), ...(o.more && { more: true }), ...(o.place && { place: o.place }), ...(o.apart && { apart: true }), ...(o.color && { color: o.color }), ...(o.assumed && g.edition === 'esoteric' && { assumed: true }), ...(Number.isInteger(o.part) && { part: o.part + shift }) })),
      cursor: e.cursor,
      out: pressOut(g),
      // a page in halves: the passage each half begins with (the attributes over the memories)
      ...(e.halves && { halves: e.halves.map((n) => n + shift) }),
    };
  }
  let inv = null;
  if (g.inv) {
    inv = {
      title: TEXT.button.inv,
      items: g.items.map((it) => ({
        key: it.key,
        name: nameOf(it),
        state: itemState(it),
        // something to find out by inspecting it: it blinks in the list (decision 117)
        more: g.edition !== 'esoteric' && !g.inspected[it.key],
      })),
      cursor: g.inv.cursor,
    };
  }
  return {
    seed: g.seed,
    depth: g.depth,
    turn: g.turn,
    going: !!g.going, // a travel is under way: the screen sends continue, or stop
    aiming: !!g.aiming, // a throw waits for where: the next tap on the map
    look: g.look,
    outlines: g.outlines,
    room: { id: g.room, key: room.key, size: terrainGrid(room.t).size, style: room.style ?? null },
    player: { x: g.x, y: g.y },
    cells,
    stats: {
      str: perceived(g, 'str'),
      love: perceived(g, 'love'),
      will: perceived(g, 'will'),
      hp: g.hp,
      maxHp: g.maxHp,
      bar: barStats(g),
    },
    // how stirred you are, 0 to 1: the waves at the end of the stat row (esoteric, December 4)
    mood: g.edition === 'esoteric' ? g.mood ?? 0 : 0,
    // The wide button never blinks any more (decision 116); `more` stays for the screen code.
    context: { id: ctx, label: ctx ? TEXT.context[ctx] : '', more: false },
    // each with its place on the row, 0 or 1, which it keeps while it is offered (December 6)
    abilities: g.edition === 'esoteric' && !g.menu && !g.inv && !g.event
      ? rowPlaces(g).flatMap((id, place) => (id ? [{ id, label: abilityLabel(id), color: abilityColor(id), place }] : []))
      : [],
    // sense, on the map at the start of wait's line (December 3), when it would show something
    // new (December 5: "hide sense if sense would reveal nothing new")
    sense: g.edition === 'esoteric' && !g.menu && !g.inv && !g.event && worthSensing(g) ? { id: 'sense', label: abilityLabel('sense'), color: abilityColor('sense') } : null,
    // wait's colour, as an ability's (the esoteric edition's)
    waitColor: g.edition === 'esoteric' ? abilityColor('wait') : null,
    menu,
    inv,
    event,
    log: logView(g),
    fresh: g.fresh,
  };
}
