// The checkpoint holds the whole world. IndexedDB preserves shared objects
// (both ends of a rope, or the item on the open page) and infinite timers.
// A short input journal covers the interval before that checkpoint commits.
import { restoreCarrying } from './resources-deal.js';
import { restoreFirstFloor } from './world.js';
import { restoreChamberLedge } from './chamber.js';
import { act, attachLog } from './game.js';

const VERSION = 1;
const JOURNAL = 'likelike.astra.uncommitted';
const headOf = (entry) => ({ revision: entry?.revision ?? 0, writer: entry?.writer ?? null });
const sameHead = (a, b) => a.revision === b.revision && a.writer === b.writer;

function restore(world) {
  if (world.reading) world.activity = { ...world.reading, kind: 'read' };
  delete world.reading;
  restoreFirstFloor(world);
  restoreChamberLedge(world);
  restoreCarrying(world);
  return attachLog(world);
}

export async function openSave(indexedDB, journalStore, onConflict) {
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
    try {
      if (actions.length) journalStore?.setItem(JOURNAL, JSON.stringify({ base, writer, actions }));
      else journalStore?.removeItem(JOURNAL);
    } catch { /* IndexedDB is also usable when session storage is disabled. */ }
  }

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
  function checkpoint(game, expected, next) {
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
      store.put({ version: VERSION, ...next, world }, 'current');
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
        stale = true;
        actions = [];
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
    async load(fullscreen) {
      const saved = await read();
      base = headOf(saved);
      if (!saved) return null;
      if (saved.version !== VERSION) throw new Error('Unknown Astra save version');
      let g = restore(saved.world);
      let journal;
      try { journal = JSON.parse(journalStore?.getItem(JOURNAL) ?? 'null'); } catch {}
      if (journal?.base && Array.isArray(journal.actions)) {
        const following = sameHead(base, journal.base) || base.writer === journal.writer;
        const offset = base.revision - journal.base.revision;
        if (following && offset >= 0 && offset < journal.actions.length) {
          // Resume from the committed prefix. A continue or aimed throw
          // still needs its target while replaying an interrupted gesture.
          for (const action of journal.actions.slice(offset)) {
            if (action.type === 'resume') { g.going = null; g.aiming = null; g.activity = null; }
            else act(g, action);
          }
          const next = { writer, revision: journal.base.revision + journal.actions.length };
          const stored = await checkpoint(g, base, next);
          if (stored) base = next;
          else {
            const newer = await read();
            g = restore(newer.world);
            base = headOf(newer);
          }
        }
      }
      updateJournal();
      resume = !!(g.going || g.aiming || g.activity);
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
      return restore(saved.world);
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
