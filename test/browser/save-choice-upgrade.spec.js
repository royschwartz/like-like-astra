import { test, expect } from '@playwright/test';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { choose, openTile, wake } from './controls.js';

const git = promisify(execFile);
const root = fileURLToPath(new URL('../../', import.meta.url));
const v8 = 'f44e6ee5be46e1b583eea7c8f1e498fe758727a9';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' };

async function oldFile(file) {
  if (process.env.ASTRA_V8_DIR) return readFile(resolve(process.env.ASTRA_V8_DIR, file));
  const result = await git('git', ['show', v8 + ':' + file], { cwd: root, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
  return result.stdout;
}

async function holdDatabase(holder) {
  await holder.goto('/?seed=1');
  await holder.evaluate(() => new Promise(resolve => {
    const req = indexedDB.open('likelike.astra.run', 1);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('game', 'readwrite');
      const store = tx.objectStore('game');
      let held = true;
      window.releaseGameStore = () => { held = false; };
      tx.oncomplete = () => db.close();
      function next() {
        const read = store.get('current');
        read.onsuccess = () => {
          window.lastCommittedTurn = read.result.world.turn;
          resolve();
          if (held) next();
        };
      }
      next();
    };
  }));
}

const state = page => page.evaluate(() => {
  const g = window.__likelike.game;
  const room = g.dungeon.levels[g.depth].rooms[g.room];
  return {
    seed: g.seed, turn: g.turn, x: g.x, y: g.y,
    torch: g.items.find(it => it.name === 'torch')?.fuel ?? null,
    floor: room.features.filter(f => f.item?.name === 'torch').map(f => [f.x, f.y, f.item.fuel]),
  };
});

test.use({ serviceWorkers: 'block' });

for (const operation of ['drop', 'throw']) {
  test('a closed V8 tab replays its pending torch ' + operation + ' on the current build', async ({ page, context }) => {
    // Use the exact public V8 client to produce its unversioned journal. Archives or shallow
    // checkouts can point ASTRA_V8_DIR at an exported V8 tree.
    try { await oldFile('index.html'); }
    catch { test.skip(true, 'The historic V8 client needs its Git revision or ASTRA_V8_DIR'); }
    await page.route('**/*', async route => {
      const file = decodeURIComponent(new URL(route.request().url()).pathname.slice(1)) || 'index.html';
      try {
        await route.fulfill({ body: await oldFile(file), contentType: types[extname(file)] ?? 'application/octet-stream' });
      } catch { await route.fulfill({ status: 404, body: '' }); }
    });
    await wake(page);
    await openTile(page, 'chest', 'chest');
    await choose(page, 'torch');
    await choose(page, 'back');
    await page.locator('#map [data-cell="26"]').tap(); // beside the lit right-hand sconce
    await expect.poll(async () => (await state(page)).x).toBe(5);
    await openTile(page, 'you', 'inventory');
    await choose(page, 'torch');
    await expect(page.getByRole('button', { name: 'light it', exact: true })).toHaveCount(0);
    await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
    const before = await state(page);
    const holder = await context.newPage();
    await holdDatabase(holder);
    await choose(page, operation);
    if (operation === 'throw') await page.locator('#map [data-cell="25"]').tap();
    const after = await state(page);
    expect(after.torch).toBeNull();
    expect(after.floor).toHaveLength(1);
    expect(after.turn).toBe(before.turn + 1);
    const journal = await holder.evaluate(() => JSON.parse(
      localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('likelike.astra.uncommitted.'))),
    ));
    expect(journal.choiceFormat).toBeUndefined();
    expect(journal.actions.map(a => a.type)).toEqual(operation === 'throw' ? ['choose', 'travel'] : ['choose']);
    await page.close();
    expect(await holder.evaluate(() => window.lastCommittedTurn)).toBe(before.turn);
    await holder.evaluate(() => window.releaseGameStore());
    const reopened = await context.newPage();
    await reopened.goto('/');
    await reopened.waitForFunction(() => !!window.__likelike);
    expect(await state(reopened)).toEqual(after);
  });
}
