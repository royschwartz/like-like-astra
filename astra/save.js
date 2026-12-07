// The checkpoint holds the whole world. IndexedDB preserves shared objects
// (both ends of a rope, or the item on the open page) and infinite timers.
// A short input journal covers the interval before that checkpoint commits.
import { restoreCarrying } from './resources-deal.js';
import { restoreFirstFloor } from './world.js';
import { restoreChamberLedge } from './chamber.js';
import { restoreStairLanding } from './travel.js';
import { act, attachLog } from './game.js';

const VERSION = 1;
const JOURNAL = 'likelike.astra.uncommitted';
const PENDING = JOURNAL + '.';
const headOf = (entry) => ({ revision: entry?.revision ?? 0, writer: entry?.writer ?? null });
const sameHead = (a, b) => a.revision === b.revision && a.writer === b.writer;

function restore(world) {
  if (world.reading) world.activity = { ...world.reading, kind: 'read' };
  delete world.reading;
  restoreFirstFloor(world);
  restoreChamberLedge(world);
  restoreStairLanding(world);
  restoreCarrying(world);
  return attachLog(world);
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
    const record = actions.length ? JSON.stringify({ base, writer, actions }) : null;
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
    async load(fullscreen) {
      const saved = await read();
      base = headOf(saved);
      if (!saved) return null;
      if (saved.version !== VERSION) throw new Error('Unknown Astra save version');
      let g = restore(saved.world);
      const records = pending();
      for (;;) {
        const journal = records.filter(j => follows(base, j) && j.base.revision <= base.revision && endOf(j) > base.revision)
          .sort((a, b) => endOf(b) - endOf(a))[0];
        if (!journal) break;
        const offset = base.revision - journal.base.revision;
        for (const action of journal.actions.slice(offset)) {
          if (action.type === 'resume') { g.going = null; g.aiming = null; g.activity = null; }
          else act(g, action);
        }
        const next = { writer: journal.writer, revision: endOf(journal) };
        if (await checkpoint(g, base, next)) base = next;
        else {
          // The live tab may have committed a shorter prefix while we were
          // replaying. Start from its checkpoint and recover the remainder.
          const newer = await read();
          if (newer.version !== VERSION) throw new Error('Unknown Astra save version');
          g = restore(newer.world);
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
