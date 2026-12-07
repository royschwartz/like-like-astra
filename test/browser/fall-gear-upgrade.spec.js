import { test, expect } from '@playwright/test';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { choose, event, level, openTile, tile, wake } from './controls.js';
import { float, makeRng } from '../../src/rng.js';

const v51 = 'e40d73d33d4f54b1199c302b2d7dab7c8e12b727';
const v51Release = '9b34d4ab4b214426cc4558895d0ca8c6f63ca7610a2e29fea30fc15892f61e44';
const root = fileURLToPath(new URL('../../', import.meta.url));
const git = promisify(execFile);
const media = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' };
const journalKey = 'likelike.astra.uncommitted';

async function serveV51(page) {
  // Either a V51 checkout or the root of the published V51 package, containing index.html.
  const directory = process.env.ASTRA_V51_DIR;
  await page.route('**/*', async route => {
    const file = decodeURIComponent(new URL(route.request().url()).pathname.slice(1)) || 'index.html';
    try {
      const body = directory ? await readFile(join(directory, file)) :
        (await git('git', ['show', v51 + ':' + file], { cwd: root, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 })).stdout;
      await route.fulfill({ body, contentType: media[extname(file)] ?? 'application/octet-stream' });
    } catch {
      await route.fulfill({ status: 404, body: '' });
    }
  });
}

async function fixture(page, x, y, choice) {
  const option = event(page).getByRole('button', { name: choice, exact: true });
  await expect.poll(async () => {
    if (await option.isVisible()) return true;
    await page.locator('#map [data-cell="' + (7 * y + x) + '"]').tap();
    await page.waitForFunction(() => !__likelike.game.going && !__likelike.renderer.busy());
    return option.isVisible();
  }).toBe(true);
}

async function carryToHatch(page) {
  await serveV51(page);
  await page.clock.setFixedTime(830 * 2147483647 + 27);
  await wake(page);
  const main = await page.locator('script[type="importmap"]').evaluate(script =>
    JSON.parse(script.textContent).imports['./src/main.js']);
  expect(['./src/main.js?v=51', './releases/' + v51Release + '/src/main.js?v=51']).toContain(main);
  await openTile(page, 'closet', 'closet');
  await choose(page, 'pants');
  await choose(page, 'back');
  await openTile(page, 'hole', 'hole');
  await choose(page, 'jump down');
  await tile(page, 'east passage').tap();
  await level(page, 1, 'lantern room');
  await fixture(page, 4, 2, 'jar');
  await choose(page, 'jar');
  await choose(page, 'jar of honey');
  await choose(page, 'back');
  await openTile(page, 'hole', 'hole');
  await choose(page, 'jump down');
  await level(page, 2, 'workshop');
  await fixture(page, 4, 1, 'vial');
  await choose(page, 'vial');
  await choose(page, 'back');
  await fixture(page, 5, 2, 'take battery · 3/8');
  await choose(page, 'take battery · 3/8');
  if (await event(page).isVisible()) await choose(page, 'back');
  await fixture(page, 2, 4, 'open hatch');
  await choose(page, 'open hatch');
  await expect(event(page).getByRole('button', { name: 'jump down', exact: true })).toBeVisible();
}

async function blockSave(holder) {
  await holder.goto('/?seed=1');
  return holder.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('likelike.astra.run', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('game', 'readwrite');
      const store = tx.objectStore('game');
      let held = true;
      window.releaseCheckpoint = () => { held = false; };
      tx.oncomplete = () => db.close();
      function read() {
        const r = store.get('current');
        r.onsuccess = () => {
          window.heldTurn = r.result.world.turn;
          resolve(window.heldTurn);
          if (held) read();
        };
      }
      read();
    };
  }));
}

const saved = page => page.waitForFunction(key => !sessionStorage.getItem(key), journalKey);
const load = page => page.evaluate(() => {
  const g = __likelike.game;
  const room = g.dungeon.levels[g.depth].rooms[g.room];
  return {
    turn: g.turn, at: [g.depth, g.room, g.x, g.y], hp: g.hp, impactRng: g.impactRng ?? null,
    gear: Object.fromEntries(g.items.map(it => [
      it.name, { id: it.gainKey, slot: it.slot, wear: it.wear ?? null, meals: it.meals ?? null, charge: it.charges ?? null },
    ])),
    loose: room.features.filter(f => f.item?.gainKey).map(f => ({
      id: f.item.gainKey, name: f.item.name, wear: f.item.wear, x: f.x, y: f.y,
    })),
    log: g.log.slice(-5).map(line => line.text),
  };
});

test.use({ serviceWorkers: 'block' });

test('a queued V51 jump preserves three glass vessels and a three-charge battery; a fresh jump rolls each one once', async ({ page, context }) => {
  await carryToHatch(page);
  const before = await load(page);
  expect(before.at.slice(0, 2)).toEqual([2, 5]);
  const { jar, 'jar of honey': honey, vial, battery } = before.gear;
  expect([jar.slot, honey.slot, vial.slot, battery.slot]).toEqual(['pocket', 'pocket', 'pocket', 'hand']);
  expect(honey.meals).toBe(2);
  expect(battery.charge).toBe(3);
  expect([jar.id, honey.id, vial.id, battery.id].every(id => /^item-\d+$/.test(id))).toBe(true);
  expect(new Set([jar.id, honey.id, vial.id, battery.id]).size).toBe(4);
  await saved(page);
  const checkpoint = await context.storageState({ indexedDB: true });
  const holder = await context.newPage();
  expect(await blockSave(holder)).toBe(before.turn);
  await choose(page, 'jump down');
  await level(page, 3, 'dark mirror');
  const accepted = await load(page);
  expect(accepted.turn).toBe(before.turn + 1);
  expect(accepted.impactRng).toBeNull();
  expect(accepted.gear).toMatchObject({ jar, 'jar of honey': honey, vial, battery });
  const [session, durable] = await page.evaluate(key => {
    const session = sessionStorage.getItem(key);
    return [session, localStorage.getItem(key + '.' + JSON.parse(session).writer)];
  }, journalKey);
  expect(durable).toBe(session);
  const journal = JSON.parse(durable);
  expect(journal.choiceFormat).toBe(19);
  expect(journal.actions.at(-1).choice.label).toBe('jump down');
  await page.close();
  expect(await holder.evaluate(() => window.heldTurn)).toBe(before.turn);
  await holder.evaluate(() => window.releaseCheckpoint());
  await holder.close();

  const replayed = await context.newPage();
  await replayed.goto('/');
  await level(replayed, 3, 'dark mirror');
  expect(await load(replayed)).toEqual(accepted);
  await saved(replayed);
  await replayed.close();

  // Reopen the exact clean V51 checkpoint again, this time with the jump still to choose.
  await context.setStorageState(checkpoint);
  const current = await context.newPage();
  await current.goto('/');
  await expect(event(current).getByRole('button', { name: 'jump down', exact: true })).toBeVisible();
  expect(await load(current)).toEqual(before);
  await choose(current, 'jump down');
  await level(current, 3, 'dark mirror');
  const landed = await load(current);
  expect([landed.turn, landed.at, landed.hp]).toEqual([accepted.turn, accepted.at, accepted.hp]);
  expect(landed.gear).toMatchObject({ 'jar of honey': honey, vial, battery: { ...battery, charge: 2 } });
  expect(landed.gear.jar).toBeUndefined();
  expect(landed.loose.filter(it => it.id === jar.id)).toEqual([
    { id: jar.id, name: 'jar', wear: 3, x: landed.at[2], y: landed.at[3] },
  ]);
  const rng = makeRng(27 ^ 0xfa11);
  for (let i = 0; i < 4; i++) float(rng);
  expect(landed.impactRng).toEqual(rng);
  await tile(current, 'you').tap();
  await choose(current, 'battery');
  await expect(event(current)).toContainText('■■□□□□□□');
  await saved(current);
  await current.close();
  const reopened = await context.newPage();
  await reopened.goto('/');
  await expect(event(reopened)).toContainText('■■□□□□□□');
  expect(await reopened.evaluate(() => __likelike.game.page.item.gainKey)).toBe(battery.id);
  expect(await load(reopened)).toEqual(landed);
});
