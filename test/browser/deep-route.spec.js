import { test, expect } from '@playwright/test';
import { FLOORS } from '../../astra/world-levels.js';

// The recorded seed-19 journey. The address and choice at the left are
// the actual touch target on the floor above each named arrival.
const stages = [
  [4, 3, 4, 'jump down', 4, 'soft grass'],
  [5, 3, 3, 'jump down', 5, 'workshop'],
  [7, 2, 4, 'climb down · root', 7, 'hanged tree'],
  [2, 6, 3, null, 0, 'field of ashes'],
  [5, 4, 2, 'climb down · wheel', 5, 'workshop'],
  [0, 0, 3, null, 2, 'house of health'],
  [3, 3, 2, 'climb down · chimney', 3, 'sealed cavern'],
  [5, 6, 3, null, 3, 'frozen lake'],
  [7, 2, 2, 'climb down · slope', 7, 'hole'],
  [6, 3, 3, 'jump down', 6, 'hole'],
  [6, 5, 2, 'jump down', 6, 'crossing'],
  [5, 6, 3, null, 3, 'echo'],
];
const gates = ['open door', 'raise bars', 'clear rubble'];
const edgeByDelta = { 1: [6, 3], '-1': [0, 3], 3: [3, 6], '-3': [3, 0] };

function nextPassage(depth, start, goal, blocked) {
  const plan = FLOORS[depth],
    queue = [{ room: start, steps: [], cost: 0 }],
    visited = new Set();
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const { room, steps, cost } = queue.shift();
    if (visited.has(room)) continue;
    visited.add(room);
    if (room === goal) return steps[0];
    for (const link of plan.links.split(' ')) {
      const [a, b] = [...link].map(Number);
      if (a !== room && b !== room) continue;
      const kind = plan.gates[link],
        next = a === room ? b : a;
      if (blocked.has(link) || ['secret', 'great door', 'golden door'].includes(kind)) continue;
      const weight = ['flooded', 'thorns', 'rubble'].includes(kind) ? 4 : 1;
      queue.push({
        room: next,
        cost: cost + weight,
        steps: [...steps, { link, point: edgeByDelta[next - room] }],
      });
    }
  }
}

async function position(page) {
  return page.evaluate(() => {
    const g = window.__likelike.game;
    return {
      depth: g.depth,
      room: g.room,
      x: g.x,
      y: g.y,
      turn: g.turn,
      hp: g.hp,
      energy: g.energy,
      breathless: g.breathless,
      page: g.page?.id,
      log: g.log.slice(-3).map((l) => l.text),
      name: g.dungeon.levels[g.depth].rooms[g.room].kind,
      injuries: g.injuries.map((i) => i.name),
    };
  });
}
async function settle(page) {
  await page.waitForFunction(() => !window.__likelike.game.going && !window.__likelike.renderer.busy());
  // The original event page types its lines before exposing the choices.
  if (await page.evaluate(() => !!window.__likelike.game.page))
    await page.locator('#event [data-choose]').first().waitFor({ state: 'visible' });
}
async function square(page, x, y) {
  await page.locator('#map [data-cell="' + (y * 7 + x) + '"]').tap();
  await settle(page);
}
async function followTrail(page, x, y) {
  const before = await position(page);
  await square(page, x, y);
  const after = await position(page);
  if (after.page || after.turn !== before.turn || !after.log.at(-1)?.endsWith(' blocks the way')) return;
  // A tap beyond a creature stops at it without advancing the clock. Startle
  // a sleeper or a shy animal, then give it a turn to leave the passage.
  await page.locator('#btn-act').tap();
  await settle(page);
  if (await choose(page, 'shout')) return;
  await choose(page, 'back');
  await page.locator('#btn-wait').tap();
}
function button(page, label) {
  const name = new RegExp('^' + RegExp.escape(label) + '(?: \\[.*\\])?$');
  return page.locator('#event').getByRole('button', { name });
}
async function choose(page, label) {
  const option = button(page, label);
  if (!(await option.isVisible())) return false;
  await option.tap();
  await settle(page);
  return true;
}
async function rest(page, minimum = 2) {
  const st = await position(page);
  if (st.energy >= minimum || st.breathless || st.page) return;
  await page.locator('#btn-act').tap();
  await settle(page);
  if (await choose(page, 'rest')) return;
  if (await page.locator('#event').isVisible()) await choose(page, 'back');
  if (await page.locator('#btn-wait').isVisible()) {
    for (let wait = 0; wait < 3; wait++) {
      const here = await position(page);
      if (here.depth !== st.depth || here.breathless || here.hp < st.hp) break;
      await page.locator('#btn-wait').tap();
    }
  }
}
async function reachRoom(page, depth, goal) {
  // The final approach follows the outside of the domain: the lit middle
  // is occupied by a lord. An injured traveller can reach the tower there
  // without stopping to rest within striking distance.
  const skipped = new Set(depth === 11 ? ['36', '47', '45'] : []);
  let stopped = 0,
    standing;
  for (let attempts = 0; attempts < 70; attempts++) {
    const st = await position(page);
    expect(st.depth, JSON.stringify(st)).toBe(depth);
    if (st.room === goal && !st.page) return;
    if (st.page) {
      let opened = false;
      for (const gate of gates)
        if (await choose(page, gate)) {
          opened = true;
          break;
        }
      if (!opened) await choose(page, 'back');
      continue;
    }
    if (depth !== 11) await rest(page);
    const next = nextPassage(depth, st.room, goal, skipped);
    expect(next, 'route from ' + st.room + ' to ' + goal).toBeTruthy();
    await followTrail(page, ...next.point);
    const after = await position(page),
      key = [after.room, after.x, after.y].join();
    stopped = key === standing ? stopped + 1 : 0;
    standing = key;
    if (stopped < 2 || after.page) continue;
    // In the recorded run a fox occupied the east mouth of thirsty sand.
    // Try another actual passage if an animal keeps occupying the doorway.
    skipped.add(next.link);
    if (!nextPassage(depth, after.room, goal, skipped)) skipped.delete(next.link);
    if (!after.breathless) await page.locator('#btn-wait').tap();
    stopped = 0;
  }
  throw Error('room unreachable · ' + JSON.stringify(await position(page)));
}
async function descend(page, depth, x, y, choice) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const st = await position(page);
    if (st.depth > depth) return;
    expect(st.depth, JSON.stringify(st)).toBe(depth);
    if (st.page) {
      if (await choose(page, 'open hatch')) continue;
      if (choice && (await choose(page, choice))) {
        if ((await position(page)).depth > depth) return;
      }
      if ((await position(page)).page) await choose(page, 'back');
    }
    if (depth !== 11) await rest(page, choice?.includes('wheel') ? 3 : 2);
    await followTrail(page, x, y);
  }
  throw Error('could not descend · ' + JSON.stringify(await position(page)));
}

test('an injured traveller reaches all twelve floors on foot', async ({ page }) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(5_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 412, height: 783 });
  await page.goto('/?seed=19');
  const event = page.locator('#event');
  await expect(event).toBeVisible();
  await expect
    .poll(
      async () => {
        if (await event.isHidden()) return true;
        const rise = event.getByRole('button', { name: /^rise(!| from your bed)$/ });
        if (await rise.isVisible()) await rise.tap();
        else await event.tap({ position: { x: 12, y: 36 } });
        return false;
      },
      { timeout: 20_000, intervals: [100] },
    )
    .toBe(true);
  await square(page, 3, 1);
  for (const label of ['pants', 'belt + holster', 'back']) expect(await choose(page, label)).toBe(true);
  for (const [depth, stage] of stages.entries()) {
    const [from, x, y, choice, room, name] = stage;
    await test.step('level ' + (depth + 1) + ' · ' + name, async () => {
      if (depth) await reachRoom(page, depth, from);
      await descend(page, depth, x, y, choice);
      const st = await position(page);
      expect([st.depth, st.room, st.name]).toEqual([depth + 1, room, name]);
      expect(st.injuries).toContain('broken leg');
      expect(st.hp).toBeGreaterThan(0);
    });
  }
  expect(errors).toEqual([]);
});
