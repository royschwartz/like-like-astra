// A phone may discard the tab between two moves. One IndexedDB transaction
// replaces the entire run, including shared objects and Infinity-valued timers.
import { restoreCarrying } from './resources-deal.js';
import { restoreFirstFloor } from './world.js';
import { restoreChamberLedge } from './chamber.js';
import { attachLog } from './game.js';

const VERSION = 1;
export async function openSave(indexedDB) {
  if (!indexedDB) return null;
  const db = await new Promise((ok, fail) => {
    const req = indexedDB.open('likelike.astra.run', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('game');
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
    req.onblocked = () => fail(new Error('another version is open'));
  });
  db.onversionchange = () => db.close();
  let revision = 0;
  let stale = false;
  return {
    async load(fullscreen) {
      const saved = await new Promise((ok, fail) => {
        const req = db.transaction('game').objectStore('game').get('current');
        req.onsuccess = () => ok(req.result);
        req.onerror = () => fail(req.error);
      });
      revision = saved?.revision ?? 0;
      if (!saved || saved.version !== VERSION) return null;
      const g = saved.world;
      g.going = null;
      g.aiming = null;
      g.fullscreen = fullscreen ? false : null;
      restoreFirstFloor(g);
      restoreChamberLedge(g);
      restoreCarrying(g);
      return attachLog(g);
    },
    write(g) {
      if (stale) return;
      const { logLine, ...data } = g;
      const world = structuredClone(data);
      const tx = db.transaction('game', 'readwrite');
      const store = tx.objectStore('game');
      const current = store.get('current');
      // Read/write transactions serialize across tabs. A backgrounded older
      // tab cannot replace a more recent run with its earlier copy.
      let next;
      current.onsuccess = () => {
        if ((current.result?.revision ?? 0) !== revision) {
          stale = true;
          return;
        }
        next = revision + 1;
        store.put({ version: VERSION, revision: next, world }, 'current');
      };
      tx.oncomplete = () => {
        if (next) revision = next;
      };
      tx.onerror = () => {
        /* Play continues when browser storage is full. */
      };
    },
  };
}
