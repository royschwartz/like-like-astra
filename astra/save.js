// The checkpoint holds the whole world. IndexedDB preserves shared objects
// (both ends of a rope, or the item on the open page) and infinite timers.
// A short input journal covers the interval before that checkpoint commits.
import { restoreCarrying } from './resources-deal.js';
import { restoreFirstFloor } from './world.js';
import { restoreChamberLedge } from './chamber.js';
import { restoreStairLanding } from './travel.js';
import { act, attachLog, view } from './game.js';
import { legacyFixtureChoices, legacyFixtureMoveUnsafe } from './save-fixtures.js';
import { legacyGuideChoices, legacyMapAbility } from './save-guide.js';
import { withLegacyRules } from './save-legacy.js';

const VERSION = 1;
const CHOICE_FORMAT = 21;
const JOURNAL = 'likelike.astra.uncommitted';
const PENDING = JOURNAL + '.';
const headOf = (entry) => ({ revision: entry?.revision ?? 0, writer: entry?.writer ?? null });
const sameHead = (a, b) => a.revision === b.revision && a.writer === b.writer;

function gearId(g, item) {
  if (!item) return null;
  if (item.gainKey) return item.gainKey;
  const peers = g.items.filter(i => i.name === item.name && i.slot === item.slot);
  return [item.name, item.slot ?? null, peers.indexOf(item), peers.length];
}

function pageId(g) {
  const p = g.page;
  return [p.id, g.depth, g.room, p.target?.x, p.target?.y, p.stage, p.name,
    gearId(g, p.item), gearId(g, p.holder), p.entity?.name, p.lord?.name];
}

const rowMatches = (a, b) =>
  a.label === b.label && a.kind === b.kind && a.place === b.place && a.color === b.color;

function targetField(row) {
  if (row?.shaft) return 'shaft';
  if (row?.ground) return 'ground';
  if (row?.pool) return 'pool';
  if (row?.water) return 'water';
  if (row?.creature) return 'creature';
  if (row?.battery) return 'battery';
  return null;
}

const sameTarget = (a, b) => !!a && a.x === b.x && a.y === b.y && a.label === b.label &&
  a.kind === b.kind && a.key === b.key;

// Capture the option the player saw, before its callback moves the item or closes its page.
export function journalInput(g, action, event, abilities) {
  if (action.type === 'travel' && g.aiming) return { ...action, aimed: true };
  if (!g.page && !g.activity && ['context', 'ability'].includes(action.type) && action.id !== 'sense') {
    const context = action.type === 'context';
    const row = (abilities ?? view(g).abilities).find(a => context ? a.place === 0 : a.id === action.id);
    const field = targetField(row);
    if (field)
      return { ...action, shortcut: row.id, [field]: { ...row[field], depth: g.depth, room: g.room } };
    if (context) return { ...action, shortcut: row?.id ?? null };
  }
  if (!event && action.type === 'choose') return { ...action, choice: null };
  if (!event || !['context', 'choose'].includes(action.type)) return action;
  const options = event.options;
  const index = action.type === 'choose' ? action.index : Math.min(g.page.cursor ?? 0, options.length - 1);
  const row = options[index];
  if (!row) return { ...action, choice: null };
  const peers = options.filter(o => rowMatches(o, row));
  const field = targetField(row);
  return {
    ...action,
    choice: { page: pageId(g), label: row.label, kind: row.kind, place: row.place, color: row.color, key: row.itemKey,
      ...(field && { [field]: row[field] }),
      ordinal: peers.indexOf(row), count: peers.length },
  };
}

function selectedIndex(g, choice, options, originalIndex) {
  if (!choice || JSON.stringify(choice.page) !== JSON.stringify(pageId(g))) return -1;
  const field = targetField(choice);
  if (field) return options.findIndex(row => sameTarget(row[field], choice[field]));
  if (choice.key) return options.findIndex(row =>
    row.kind === choice.kind && row.label === choice.label && row.itemKey === choice.key);
  // Older pour destinations and jar specimens used indistinguishable names in inventory order.
  // Recover the old tap or keyboard cursor only if its ordinal, row and original count agree.
  if (g.page.id === 'item' && g.page.item?.kind === 'vessel' && choice.kind === 'action' &&
      (choice.label?.startsWith('pour into ') || (g.page.item.name === 'jar' && /^put .+ in jar$/.test(choice.label))) &&
      !choice.place && !choice.color && choice.count > 1) {
    const old = options.flatMap((row, i) => row.kind === choice.kind && row.label === choice.label ? [i] : []);
    return old.length === choice.count && old[choice.ordinal] === originalIndex ? originalIndex : -1;
  }
  const matches = options.map((row, i) => rowMatches(row, choice) ? i : -1).filter(i => i >= 0);
  return matches.length === choice.count ? matches[choice.ordinal] ?? -1 : -1;
}

// V8 already offered lighting in the star, putting out a lit light, and refilling from the oil
// bottle. Only these two new actions on the light's own page displaced old indices (including Back).
function legacyRows(g, options) {
  if (g.page.id === 'item' && g.page.item?.kind === 'light')
    return options.flatMap((o, i) => o.label === 'light it' || o.label === 'fill it' ? [] : [i]);
  return legacyFixtureChoices(g, options) ?? legacyGuideChoices(g, options);
}

function translateCursor(g) {
  if (!g.page || !['item', 'feature', 'putBack', 'entity', 'abilities'].includes(g.page.id)) return;
  const rows = legacyRows(g, view(g).event.options);
  if (rows) g.page.cursor = rows[Math.min(g.page.cursor ?? 0, rows.length - 1)] ?? -1;
}

// An existing selection follows the same target as rows
// change between editions. Back remains safe when the target is gone.
function moveActionCursors(g, from, to) {
  if (![3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 20, 21].some(format => (from < format) !== (to < format))) return;
  const pages = ['feature', 'abilities', 'item', 'entity', 'putIn'];
  if ((from < 15) !== (to < 15)) pages.push('putBack');
  const active = g.page;
  try {
    for (const page of [...g.stack, active]) {
      if (!page || !pages.includes(page.id) || page.cursor < 0) continue;
      g.page = page;
      const old = withLegacyRules(g, from, () => view(g).event);
      const index = Math.min(page.cursor ?? 0, old.options.length - 1);
      const { choice } = journalInput(g, { type: 'choose', index }, old);
      const { options } = withLegacyRules(g, to, () => view(g).event);
      const next = selectedIndex(g, choice, options, index);
      page.cursor = next >= 0 && !options[next].disabled ? next : Math.max(0, options.findIndex(o => o.kind === 'back'));
    }
  } finally {
    g.page = active;
  }
}

// A false result ends this pending sequence at the last known action. Its next tap may have
// been a target for a throw, a purchase confirmation, or a choice inside the missing page.
export function replayInput(g, action, format) {
  if (format === undefined || (Number.isInteger(format) && format >= 1 && format < CHOICE_FORMAT))
    return withLegacyRules(g, format, () => replayAction(g, action, format));
  if (format !== CHOICE_FORMAT) return false;
  return replayAction(g, action, format);
}

function replayAction(g, action, format) {
  if (action.type === 'resume') {
    g.going = null;
    g.aiming = null;
    g.activity = null;
    return true;
  }
  if (format === undefined && legacyFixtureMoveUnsafe(g, action)) return false;
  if (action.type === 'travel' && (action.aimed || (format === undefined && action.paced)) && !g.aiming)
    return false;
  if (format !== undefined && Object.hasOwn(action, 'shortcut')) {
    if (g.page) return false;
    const field = targetField(action);
    const target = field && action[field];
    if (target && (target.depth !== g.depth || target.room !== g.room)) return false;
    const shortcut = view(g).abilities.find(o => target ? sameTarget(o[field], target) : o.id === action.shortcut);
    if (action.shortcut && !shortcut) return false;
    action = { ...action, type: 'ability', id: shortcut?.id ?? null };
  } else if (format === undefined && !g.page && !g.activity && action.type === 'context' && action.id !== 'sense') {
    const label = legacyMapAbility(g);
    if (label === null) return false;
    action = { ...action, type: 'ability', id: label ?? null };
  }
  if (format !== undefined && Object.hasOwn(action, 'choice')) {
    if (!g.page) return false;
    const options = view(g).event.options;
    const originalIndex = action.type === 'context' ? g.page.cursor ?? 0 : action.index;
    const index = selectedIndex(g, action.choice, options, originalIndex);
    if (index < 0 || options[index].disabled) return false;
    act(g, { ...action, type: 'choose', index });
    return true;
  }
  const previous = g.page;
  const oldStack = format === undefined ? g.stack.slice() : [];
  if (format === undefined && previous && ['move', 'choose', 'context'].includes(action.type)) {
    const options = view(g).event.options;
    const rows = legacyRows(g, options);
    if (rows) {
      const cursor = rows.indexOf(previous.cursor ?? 0);
      if (action.type === 'move') {
        if (cursor < 0 || previous.cursor < 0 || !rows.length) return false;
        const delta = ['n', 'w'].includes(action.dir) ? -1 : 1;
        act(g, action);
        previous.cursor = rows[(cursor + delta + rows.length) % rows.length];
        return true;
      }
      const index = rows[action.type === 'choose' ? action.index : cursor];
      if (index == null || index < 0 || options[index].disabled) return false;
      action = { ...action, type: 'choose', index };
    }
  }
  act(g, action);
  if (format === undefined && g.page && g.page !== previous && !oldStack.includes(g.page)) translateCursor(g);
  return true;
}

function restore(world, choiceFormat) {
  if (world.reading) world.activity = { ...world.reading, kind: 'read' };
  delete world.reading;
  restoreFirstFloor(world);
  restoreChamberLedge(world);
  restoreStairLanding(world);
  restoreCarrying(world);
  const g = attachLog(world);
  if (choiceFormat === undefined) {
    const active = g.page;
    for (const page of [...g.stack, active]) {
      g.page = page;
      withLegacyRules(g, choiceFormat, () => translateCursor(g));
    }
    g.page = active;
  }
  return g;
}

export async function openSave(indexedDB, journalStore, onConflict, durableStore) {
  if (!indexedDB) return null;
  const db = await new Promise((ok, fail) => {
    const req = indexedDB.open('likelike.astra.run', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('game');
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
  db.onversionchange = () => db.close();

  const writer = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(36)).join('-');
  let base = headOf(null);
  let actions = [];
  let latest;
  let writing = false;
  let stale = false;
  let resume = false;

  function updateJournal() {
    const record = actions.length ? JSON.stringify({ choiceFormat: CHOICE_FORMAT, base, writer, actions }) : null;
    for (const [store, key] of [[journalStore, JOURNAL], [durableStore, PENDING + writer]]) {
      try {
        if (record) store?.setItem(key, record);
        else store?.removeItem(key);
      } catch { /* A blocked storage area leaves the other saves available. */ }
    }
  }

  // Session storage survives reloads. The per-writer durable copy also
  // survives closing the tab before its last IndexedDB transaction commits.
  function pending() {
    const records = [];
    const collect = (store, key) => {
      try {
        const raw = store?.getItem(key);
        if (!raw) return;
        const journal = JSON.parse(raw);
        if (journal?.base && typeof journal.writer === 'string' &&
            Number.isSafeInteger(journal.base.revision) && Array.isArray(journal.actions))
          records.push({ ...journal, store, key, raw });
      } catch { /* Malformed or unavailable journal. */ }
    };
    collect(journalStore, JOURNAL);
    try {
      for (let i = 0; i < (durableStore?.length ?? 0); i++) {
        const key = durableStore.key(i);
        if (key?.startsWith(PENDING)) collect(durableStore, key);
      }
    } catch { /* A private browser may expose only the session journal. */ }
    return records;
  }

  function discard(record) {
    try {
      if (record.store.getItem(record.key) === record.raw) record.store.removeItem(record.key);
    } catch {}
  }

  const endOf = journal => journal.base.revision + journal.actions.length;
  const follows = (head, journal) => sameHead(head, journal.base) || head.writer === journal.writer;

  function read() {
    return new Promise((ok, fail) => {
      const req = db.transaction('game').objectStore('game').get('current');
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    });
  }

  // Queue the comparison and the snapshot in the same transaction. put()
  // captures the world synchronously, so later turns cannot change this save.
  // An obsolete writer aborts both requests before anything is committed.
  function checkpoint(game, expected, next, cursorFormat = CHOICE_FORMAT) {
    return new Promise((ok, fail) => {
      const tx = db.transaction('game', 'readwrite');
      const store = tx.objectStore('game');
      const current = store.get('current');
      let conflict = false;
      current.onsuccess = () => {
        conflict = !sameHead(headOf(current.result), expected);
        if (conflict) tx.abort();
      };
      const { logLine, ...world } = game;
      store.put({
        version: VERSION,
        choiceFormat: CHOICE_FORMAT,
        ...(cursorFormat !== CHOICE_FORMAT && { cursorFormat }),
        ...next,
        world,
      }, 'current');
      tx.oncomplete = () => ok(true);
      tx.onabort = () => conflict ? ok(false) : fail(tx.error ?? new Error('checkpoint interrupted'));
    });
  }

  async function flush() {
    if (writing || stale || !actions.length) return;
    writing = true;
    const count = actions.length;
    const next = { writer, revision: base.revision + count };
    let committed = false;
    try {
      if (await checkpoint(latest, base, next)) {
        base = next;
        actions.splice(0, count);
        committed = true;
      } else {
        const current = headOf(await read());
        const prefix = current.revision - base.revision;
        // A newly opened tab may already have recovered part of this very
        // journal. Its checkpoint agrees with the actions still in this tab.
        if (current.writer === writer && prefix > 0 && prefix <= actions.length) {
          actions.splice(0, prefix);
          base = current;
          committed = true;
        } else {
          stale = true;
          actions = [];
        }
      }
      updateJournal();
    } catch {
      // Keep unsaved input. A subsequent action can retry the checkpoint.
    } finally {
      writing = false;
    }
    if (stale) onConflict?.();
    else if (committed && actions.length) void flush();
  }

  return {
    journalInput,
    async load(fullscreen) {
      const saved = await read();
      base = headOf(saved);
      if (!saved) return null;
      if (saved.version !== VERSION) throw new Error('Unknown Astra save version');
      let g = restore(saved.world, saved.choiceFormat);
      let cursorFormat = saved.cursorFormat ?? saved.choiceFormat ?? 0;
      const records = pending();
      for (;;) {
        const journal = records.filter(j => follows(base, j) && j.base.revision <= base.revision && endOf(j) > base.revision)
          .sort((a, b) => endOf(b) - endOf(a))[0];
        if (!journal) break;
        const offset = base.revision - journal.base.revision;
        const journalFormat = journal.choiceFormat ?? 0;
        moveActionCursors(g, cursorFormat, journalFormat);
        cursorFormat = journalFormat;
        const complete = journal.actions.slice(offset).every(action => replayInput(g, action, journal.choiceFormat));
        const next = { writer: complete ? journal.writer : writer, revision: endOf(journal) };
        if (await checkpoint(g, base, next, cursorFormat)) base = next;
        else {
          // The live tab may have committed a shorter prefix while we were
          // replaying. Start from its checkpoint and recover the remainder.
          const newer = await read();
          if (newer.version !== VERSION) throw new Error('Unknown Astra save version');
          g = restore(newer.world, newer.choiceFormat);
          cursorFormat = newer.cursorFormat ?? newer.choiceFormat ?? 0;
          base = headOf(newer);
        }
      }
      for (const record of records) {
        // An active tab can append to its record while this one opens. Only
        // discard the exact copy read above and only after its branch is settled.
        if (endOf(record) <= base.revision ||
            (record.base.revision < base.revision && !follows(base, record))) discard(record);
      }
      updateJournal();
      moveActionCursors(g, cursorFormat, CHOICE_FORMAT);
      resume = !!(g.going || g.aiming || g.activity);
      for (const page of [...g.stack, g.page]) if (page?.cursor < 0) page.cursor = 0;
      g.going = null;
      g.aiming = null;
      g.activity = null;
      g.fullscreen = fullscreen ? false : null;
      return g;
    },
    async start(g) {
      // Finish the initial checkpoint before accepting the first input.
      // If two new tabs open together they get the same starting world.
      const next = { writer, revision: base.revision + 1 };
      if (await checkpoint(g, base, next)) {
        base = next;
        return g;
      }
      const saved = await read();
      base = headOf(saved);
      const current = restore(saved.world, saved.choiceFormat);
      moveActionCursors(current, saved.cursorFormat ?? saved.choiceFormat ?? 0, CHOICE_FORMAT);
      return current;
    },
    write(g, action) {
      if (stale) return;
      latest = g;
      if (resume) { actions.push({ type: 'resume' }); resume = false; }
      actions.push(action);
      updateJournal();
      void flush();
    },
    async checkCurrent() {
      if (stale || actions.length) return;
      const head = base;
      const saved = await read();
      if (!stale && actions.length === 0 && sameHead(head, base) && !sameHead(head, headOf(saved))) {
        stale = true;
        onConflict?.();
      }
    },
  };
}
