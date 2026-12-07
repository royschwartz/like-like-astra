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
const v10 = '942d8c8e7e66fff0e3c0ae431bbb6d4387c46823';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' };

async function oldFile(file, revision) {
  const directory = revision === v8 ? process.env.ASTRA_V8_DIR : process.env.ASTRA_V10_DIR;
  if (directory) return readFile(resolve(directory, file));
  const result = await git('git', ['show', revision + ':' + file], { cwd: root, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
  return result.stdout;
}

async function oldClient(page, revision) {
  await page.route('**/*', async route => {
    const file = decodeURIComponent(new URL(route.request().url()).pathname.slice(1)) || 'index.html';
    try {
      await route.fulfill({ body: await oldFile(file, revision), contentType: types[extname(file)] ?? 'application/octet-stream' });
    } catch { await route.fulfill({ status: 404, body: '' }); }
  });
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

async function pendingJournal(writerPage) {
  // The writer's two storage copies are synchronous. Another renderer can still
  // see an older localStorage value when the writer closes immediately after a tap.
  const [session, durable] = await writerPage.evaluate(() => {
    const key = 'likelike.astra.uncommitted';
    const session = sessionStorage.getItem(key);
    const writer = JSON.parse(session)?.writer;
    return [session, localStorage.getItem(key + '.' + writer)];
  });
  expect(session).not.toBeNull();
  expect(durable).toBe(session);
  return JSON.parse(durable);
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
    try { await oldFile('index.html', v8); }
    catch { test.skip(true, 'The historic V8 client needs its Git revision or ASTRA_V8_DIR'); }
    await oldClient(page, v8);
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
    const journal = await pendingJournal(page);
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

async function oldCeiling(page, selection = 'set up ladder') {
  await oldClient(page, v10);
  await page.goto('/?seed=27');
  await page.waitForFunction(() => !!window.__likelike);
  await page.evaluate(async (selection) => {
    const { newGame, act, view } = await import('./astra/game.js');
    const { takeItem } = await import('./astra/resources-carry.js');
    const { openSave } = await import('./astra/save.js');
    const g = newGame({ seed: 27, opening: false });
    const chest = g.dungeon.levels[6].rooms[2].features.find(f => f.kind === 'chest');
    const ladder = chest.items.splice(chest.items.findIndex(i => i.name === 'rope ladder'), 1)[0];
    takeItem(g, ladder);
    Object.assign(g, { depth: 1, room: 4, x: 3, y: 3 });
    act(g, { type: 'travel', x: 3, y: 4 });
    g.page.cursor = view(g).event.options.findIndex(o => o.label === selection);
    if (g.page.cursor < 0) throw Error('V10 ceiling did not offer ' + selection);
    const store = await openSave(indexedDB, sessionStorage);
    await store.start(g);
  }, selection);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'set up ladder', exact: true })).toBeVisible();
}

for (const [oldLabel, newLabel, y] of [['set up ladder', 'back', 3], ['step here', 'step here', 4]]) {
  test('a V10 ceiling cursor restores ' + oldLabel + ' as ' + newLabel, async ({ page, context }) => {
    await oldCeiling(page, oldLabel);
    const resumed = await context.newPage();
    await resumed.goto('/');
    await expect(resumed.getByRole('button', { name: 'back', exact: true })).toBeVisible();
    await expect(resumed.getByRole('button', { name: 'set up ladder', exact: true })).toHaveCount(0);
    await expect.poll(() => resumed.evaluate(() => {
      const { game, view } = window.__likelike;
      return view(game).event.options[game.page.cursor].label;
    })).toBe(newLabel);
    await resumed.keyboard.press('Enter');
    await expect(resumed.locator('#event')).toBeHidden();
    await expect.poll(() => resumed.evaluate(() => window.__likelike.game.items[0].name)).toBe('rope ladder');
    expect(await resumed.evaluate(() => window.__likelike.game.y)).toBe(y);
  });
}

test('a V10 ladder already installed from below survives closing the old tab mid-save', async ({ page, context }) => {
  await oldCeiling(page);
  const holder = await context.newPage();
  await holdDatabase(holder);
  await choose(page, 'set up ladder');
  const read = p => p.evaluate(() => {
    const g = window.__likelike.game;
    const top = g.dungeon.levels[0].rooms[0].features.find(f => f.kind === 'hole');
    const bottom = g.dungeon.levels[1].rooms[4].features.find(f => f.kind === 'ceiling');
    return [g.depth, g.room, g.turn, g.energy, g.items.length, top.gear?.name, top.gear?.uses, top.gear === bottom.gear];
  });
  const before = await read(page);
  expect(before.slice(4)).toEqual([0, 'rope ladder', 16, true]);
  const journal = await pendingJournal(page);
  expect(journal.choiceFormat).toBe(2);
  expect(journal.actions.at(-1).choice.label).toBe('set up ladder');
  await page.close();
  await holder.evaluate(() => window.releaseGameStore());
  const resumed = await context.newPage();
  await resumed.goto('/');
  await expect(resumed.getByRole('button', { name: 'climb up', exact: true })).toBeVisible();
  expect(await read(resumed)).toEqual(before);
  // A second cold read sees the same recovered checkpoint; the new climb
  // then uses today's wear and takes the player back to the bedroom.
  await resumed.reload();
  await choose(resumed, 'climb up');
  await expect.poll(() => read(resumed)).toEqual([0, 0, before[2] + 2, before[3] - 1, 0, 'rope ladder', 15, true]);
});
