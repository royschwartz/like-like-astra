// Boot: make a game, draw it, and from then on: action -> act -> draw.
// A press on the map is a gesture that input.js follows; here it becomes rules actions:
// a tap goes there, a hold looks and then observes, a drag shows the way and letting go goes.

const astra = document.documentElement.dataset.fork === 'astra';
const { newGame, act, view } = astra ? await import('../astra/game.js') : await import('./game.js');
import { createRenderer } from './render.js';
import { bindInput } from './input.js';

const esoteric = document.documentElement.dataset.edition === 'esoteric';
const edition = esoteric ? await import('../esoteric/edition.js') : null;
const preferenceKey = astra ? 'likelike.astra' : esoteric ? 'likelike.esoteric' : 'likelike';
const LOOK_KEY = preferenceKey + '.look';
const OUTLINES_KEY = preferenceKey + '.outlines';

function readSeed() {
  const s = new URLSearchParams(location.search).get('seed');
  if (s != null && /^-?\d+$/.test(s.trim())) return parseInt(s, 10);
  return Date.now() % 2147483647;
}

function readLook(fallback = esoteric ? 'dark' : 'paper') {
  try {
    const look = localStorage.getItem(LOOK_KEY);
    if (look === 'paper' || look === 'dark') return look;
  } catch (e) {
    // storage unavailable: fall through
  }
  return fallback;
}

function saveLook(look) {
  save(LOOK_KEY, look);
}

// The lines round the buttons, as last set in the menu; the game checks the number.
function readOutlines() {
  try {
    const n = localStorage.getItem(OUTLINES_KEY);
    if (n != null && /^\d+$/.test(n)) return parseInt(n, 10);
  } catch (e) {
    // storage unavailable: fall through
  }
  return undefined;
}

function save(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch (e) {
    // storage unavailable: nothing to do
  }
}

// Measure the ink of the wait and action buttons after the edition's face has loaded.
if (esoteric && document.fonts) await document.fonts.load('1em "Crooked Hand"').catch(() => {});
// The esoteric edition begins on its opening screen.
// Full screen, where the browser has it (not an iPhone's Safari): the whole screen black
// round the game (style.css). The menu offers it.
const page = document.documentElement;
const fullscreenEl = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
const canFullscreen = esoteric && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);

// A failed download or read is different from a browser with storage disabled.
// Stop here so a returning player is never shown a new life in place of their save.
function showLoadError(error) {
  const event = document.getElementById('event');
  event.hidden = false;
  document.getElementById('screen').dataset.screen = 'event';
  document.getElementById('event-lines').textContent = 'your game could not be loaded';
  document.getElementById('btn-event-sys').hidden = true;
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'link';
  retry.textContent = 'try again';
  retry.addEventListener('click', () => location.reload());
  document.getElementById('event-links').replaceChildren(retry);
  retry.focus({ preventScroll: true });
  throw error;
}

// Explicit seed links start a reproducible run. Ordinary launches resume Astra.
let saveStore = null;
if (astra && !new URLSearchParams(location.search).has('seed')) {
  let journal, durable;
  try { journal = window.sessionStorage; } catch {}
  try { durable = window.localStorage; } catch {}
  const { openSave } = await import('../astra/save.js').catch(showLoadError);
  try {
    saveStore = await openSave(window.indexedDB, journal, () => location.reload(), durable);
  } catch {}
}
let previous = null;
if (saveStore) previous = await saveStore.load(canFullscreen).catch(showLoadError);
if (previous) {
  // Display settings belong to the player across runs, including older saved worlds.
  const { menuSettings } = await import('../astra/menu.js');
  Object.assign(previous, menuSettings(readLook(previous.look), readOutlines() ?? previous.outlines));
}
let game = previous ?? newGame({ seed: readSeed(), look: readLook(), outlines: readOutlines(), edition: document.documentElement.dataset.edition, opening: esoteric, fullscreen: canFullscreen });
if (!previous && saveStore) {
  try { game = await saveStore.start(game); } catch { saveStore = null; }
}
let currentView = view(game);
const size = currentView.room.size ?? Math.sqrt(currentView.cells.length);
// the square that means more, a new version of it each time one is made (esoteric)
const more = esoteric ? await import('../esoteric/more.js') : null;
// going up and down stairs: the treads fold away and the screen rolls over (decision 346)
const stairs = esoteric ? await import('../esoteric/stairs.js') : null;
// every drawing one bit, at the screen's own pixels ("keep it 1 bit", esoteric/pixels.js)
const pixels = esoteric ? await import('../esoteric/pixels.js') : null;
const astraMap = astra ? await import('../astra/map.js') : null;
const cellPainter = astraMap?.paintAstra ?? edition?.paintEsoteric;
const renderer = createRenderer(document, { cellPainter, moreMark: more?.moreMark, dots: more?.threeDots, size, stairs: stairs?.createStairs, pixels: pixels?.pixelMask });
renderer.draw(currentView, [], game.page);
const timing = renderer.timing;

let stepTimer = null; // the next step of a fast move
let aim = null; // a drag on the map: the cell letting go would go to, { x, y }, or null

// act, draw, and keep a fast move going
function run(action) {
  const navigating = action.type === 'move' && currentView.event;
  const input = astra && (['choose', 'context', 'ability'].includes(action.type) || (action.type === 'travel' && currentView.aiming)) ? { ...action, paced: true } : action;
  const savedInput = saveStore?.journalInput(game, input, currentView.event, currentView.abilities);
  const events = act(game, input) || [];
  for (const e of events) {
    // the paper or dark look (a looked-at cell's look event has no look of that kind)
    if (e && e.type === 'look' && typeof e.look === 'string') saveLook(e.look);
    if (e && e.type === 'outlines') save(OUTLINES_KEY, e.outlines);
    if (e && e.type === 'fullscreen') setFullscreen(e.on);
  }
  if (saveStore) {
    saveStore.write(game, savedInput);
  }
  currentView = view(game);
  renderer.draw(currentView, events, game.page);
  if (navigating) renderer.revealCursor();
  nextStep(currentView, events);
  return events;
}

// Into full screen or out of it. A browser grants it only during a press it counts, and a
// touch counts as it lifts, not as it lands (when the game acts on it): if the browser says
// no now, it is asked again when the finger comes up.
function setFullscreen(on) {
  if (!on) {
    if (fullscreenEl()) (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document);
    return;
  }
  const request = page.requestFullscreen ?? page.webkitRequestFullscreen;
  if (!request || fullscreenEl()) return;
  const attempt = () =>
    Promise.resolve(request.call(page, { navigationUI: 'hide' })).then(() => screen.orientation?.lock?.('portrait').catch(() => {}));
  attempt().catch(() => {
    // Astra's scrollable menu activates on click, after the finger has lifted.
    // A denial there is final for that press, including when permission is blocked.
    if (astra) return;
    const kinds = ['pointerup', 'keyup', 'click'];
    const again = () => {
      kinds.forEach((k) => document.removeEventListener(k, again, true));
      if (!fullscreenEl()) attempt().catch(() => {});
    };
    kinds.forEach((k) => document.addEventListener(k, again, true));
  });
}
// The browser went in or out (Esc leaves it): the menu says which way it goes next.
for (const kind of ['fullscreenchange', 'webkitfullscreenchange']) {
  document.addEventListener(kind, () => run({ type: 'fullscreen', on: !!fullscreenEl() }));
}

// A fast move takes its next step one step's time from now, unless something has taken
// over: a death, a restart, going down, an event, a menu, the page being hidden.
function nextStep(v, events) {
  clearTimeout(stepTimer);
  stepTimer = null;
  if (v.activity) {
    if (document.hidden) return stop();
    stepTimer = setTimeout(() => { stepTimer = null; run({ type: 'work' }); }, timing.stepMs);
    return;
  }
  if (!v.going) return;
  const over = events.some((e) => e && ['death', 'restart', 'descend', 'ascend', 'event'].includes(e.type));
  if (over || v.event || v.inv || v.menu || document.hidden) return stop();
  // a room sliding in is waited out
  const wait = events.some((e) => e && e.type === 'room') ? timing.slideMs : timing.stepMs;
  stepTimer = setTimeout(() => {
    stepTimer = null;
    run({ type: 'continue' });
  }, wait);
}

// End a fast move. Not through run(), so it can never schedule another step.
function stop() {
  clearTimeout(stepTimer);
  stepTimer = null;
  const action = { type: 'stop' };
  const events = act(game, action) || [];
  saveStore?.write(game, action);
  currentView = view(game);
  renderer.draw(currentView, events, game.page);
}

// Can (x, y) be looked at? Its look event (with the way there), or null. Looking is free
// and changes nothing on the screen, so nothing is drawn.
function lookAt(x, y) {
  const events = act(game, { type: 'look', x, y }) || [];
  return events.find((e) => e && e.type === 'look' && e.x === x && e.y === y) || null;
}

// Have you ever seen (x, y)? A dark cell can be gone to but not observed.
const known = (x, y) => {
  const c = currentView.cells?.[y * size + x];
  return !!c && c.state !== 'unknown';
};

const isPlayer = (x, y) => {
  const p = currentView.player;
  return !!p && p.x === x && p.y === y;
};

// In the esoteric edition a wall, or the black outside a room, that you can see and that
// has nothing on it, is nothing to drag to: letting go there goes nowhere (decision 262).
function obstruction(at) {
  if (!esoteric || !at) return false;
  const c = currentView.cells?.[at.y * size + at.x];
  return !!c && c.state !== 'unknown' && !c.thing && (c.t === 'wall' || c.t === 'void');
}

// A drag is over the cell `at` (null: off the map). Its way is drawn, bright, and the
// cell is marked; over your own cell or one never seen there is nothing to go to.
function aimAt(at) {
  renderer.dropLook();
  const seen = at && !obstruction(at) ? lookAt(at.x, at.y) : null;
  if (!seen || isPlayer(at.x, at.y)) {
    aim = null;
    renderer.clearAim();
    return;
  }
  aim = { x: at.x, y: at.y };
  renderer.showAim(at.x, at.y, seen.path);
}

// Let go after a drag: go to the cell aimed at, if it is still one to go to.
function drop() {
  const at = aim;
  aim = null;
  renderer.clearAim();
  if (!at || isPlayer(at.x, at.y) || obstruction(at) || !lookAt(at.x, at.y)) return;
  if (!esoteric) renderer.flashAim(at.x, at.y);
  run({ type: 'travel', x: at.x, y: at.y });
}

// Every press comes here. During a fast move a press only stops it.
// A press on the map is a gesture (see input.js); its later parts come only if it started.
function dispatch(action) {
  // nothing is pressed while the stairs are animating
  if (renderer.busy()) return false;
  switch (action.type) {
    case 'aim':
      return aimAt(action.at);
    case 'drop':
      return drop();
    case 'cancel':
      aim = null;
      renderer.dropLook();
      renderer.clearAim();
      return;
  }
  if (stepTimer || currentView.going || currentView.activity) {
    stop();
    return false;
  }
  switch (action.type) {
    case 'press':
      return true;
    case 'blink': {
      // held a moment: the cell blinks, if it can be looked at and you have seen it
      if (!lookAt(action.x, action.y) || !known(action.x, action.y)) return false;
      renderer.showLook(action.x, action.y);
      return true;
    }
    case 'hold':
      // held through the blink: observe
      renderer.dropLook();
      return run({ type: 'observe', x: action.x, y: action.y });
    case 'tap':
      // let go before the blink was done: go there (or hit what's there, or wait).
      // Somewhere else, its corners flash, to show which square the finger hit.
      renderer.dropLook();
      // (not in the esoteric edition: no corners on a tap, decision 261)
      if (!esoteric && !isPlayer(action.x, action.y) && lookAt(action.x, action.y)) renderer.flashAim(action.x, action.y);
      return run({ type: 'travel', x: action.x, y: action.y });
    case 'interrupt':
      return;
  }
  if (action.type === 'wait') return waited(action);
  run(action);
}

// A wait, which a held wait button repeats (input.js) for as long as this answers true:
// until something is said, an event opens, or you die or change floors. Then the finger
// has to be lifted and put back down to wait on.
function waited(action) {
  const before = currentView.fresh;
  const events = run(action);
  const v = currentView;
  const over = events.some((e) => e && ['death', 'restart', 'descend', 'ascend', 'event'].includes(e.type));
  return !over && !v.event && !v.menu && !v.inv && v.fresh === before;
}

// A press anywhere, or a key, on a screen with no choices: on to the next screen, once this
// one is all there (a key held down goes no farther). The song the game begins with brings
// its next line at a press while it is coming, and goes before the next screen comes
// (render.js). False on any other screen.
// A page whose only choice is back or continue shows none, and a press anywhere takes it
// (December 3), but for a press on an underlined word in its text, which opens that word's page.
// A page open over a corpse's menu (its things to take) is the page on the screen: the menu
// under it doesn't hold the press back (December 5: "I got stuck on corpse page", the list
// emptied and nothing to press). Only the settings' menu, which opens over a page, does.
function turn(repeated, target = null) {
  const { event, menu } = currentView;
  if (!event || menu?.id === 'sys') return false;
  if (event.out) {
    if (target?.closest?.('[data-memory], [data-item]')) return false;
    if (!repeated && !renderer.busy()) run({ type: 'choose', index: 0 });
    return true;
  }
  if (event.options.length) return false;
  if (!repeated) renderer.goOn(() => run({ type: 'next' }));
  return true;
}

bindInput(document.getElementById('screen'), dispatch, { graceMs: timing.graceMs, lookMs: timing.lookMs }, size, turn);

// Hidden, nothing goes on by itself: no fast move. (input.js drops a gesture under way.)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (stepTimer || currentView.going || currentView.activity) stop();
  } else saveStore?.checkCurrent().catch(() => {});
});

window.__likelike = { game, act, view, renderer };

// The load event can precede completion of the game's module imports. Warm
// the first offline launch after the playable screen and its engine exist.
if (astra && 'serviceWorker' in navigator) {
  const workers = navigator.serviceWorker;
  const reported = new WeakSet();
  let manifest;
  function gameManifest() {
    const resources = performance.getEntriesByType('resource').map(entry => entry.name);
    const imports = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const typefaces = [];
    for (const sheet of document.styleSheets) {
      if (!sheet.href || new URL(sheet.href).origin !== location.origin) continue;
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of rules ?? []) {
        if (rule.type !== CSSRule.FONT_FACE_RULE) continue;
        const path = rule.style.getPropertyValue('src').match(/url\(\s*["']?([^)"']+)/i)?.[1];
        if (path) typefaces.push(new URL(path, sheet.href).href);
      }
    }
    return { type: 'remember-game', urls: [
      ...resources,
      ...astraMap.dungeonArtUrls(),
      ...typefaces,
      ...Array.from(document.querySelectorAll('script[type="module"][src], link[rel="stylesheet"][href], link[rel="preload"][href]'), el => el.src || el.href),
      ...Object.values(imports).map(path => new URL(path, document.baseURI).href),
    ] };
  }
  function remember(worker) {
    if (!worker || reported.has(worker)) return;
    manifest ??= gameManifest();
    try {
      worker.postMessage(manifest);
      reported.add(worker);
    } catch {} // A redundant worker can disappear during an update.
  }
  // A playable tab can start under the outgoing controller. Its replacement
  // checks the same document's manifest against the shell it can publish.
  workers.addEventListener('controllerchange', () => remember(workers.controller));
  workers.ready.then(({ active }) => remember(workers.controller ?? active)).catch(() => {});
}
