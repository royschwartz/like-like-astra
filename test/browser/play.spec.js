import { test, expect } from '@playwright/test';

const map = page => page.locator('#map');
const event = page => page.locator('#event');
const tile = (page, label) => map(page).locator('[data-cell]').and(page.getByLabel(label, { exact: true })).first();

async function choose(page, label) {
  const choice = event(page).getByRole('button', { name: new RegExp('^' + RegExp.escape(label) + '(?: \\[.*\\])?$') });
  await choice.tap();
}

async function wake(page) {
  await page.goto('/');
  await expect(event(page)).toBeVisible();
  await expect.poll(async () => {
    if (await event(page).isHidden()) return true;
    const rise = event(page).getByRole('button', { name: /^rise(!| from your bed)$/ });
    if (await rise.isVisible()) await rise.tap();
    else await event(page).tap({ position: { x: 12, y: 36 } });
    return false;
  }, { timeout: 20_000, intervals: [100] }).toBe(true);
  await expect(tile(page, 'you')).toBeVisible();
}

async function level(page, n, room) {
  await expect(page.locator('#log')).toContainText('level ' + n + ' · ' + room);
}

async function openTile(page, label, id) {
  // Running halts if the player picks something up or a creature appears.
  // The next tap resumes from that square, just as it would on the phone.
  await expect.poll(async () => {
    if (await event(page).isVisible()) return event(page).getAttribute('data-id');
    await tile(page, label).tap();
    await page.waitForFunction(() => !window.__likelike.game.going);
    return event(page).isVisible().then(visible => visible ? event(page).getAttribute('data-id') : null);
  }, { intervals: [200], timeout: 6000 }).toBe(id);
}

// All game input in these tests goes through the visible touch controls.
// The simulation is read solely to wait for a walk and to check a saved turn.
test('empty-handed descent through the lantern room and resumption on the second floor', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await wake(page);
  await openTile(page, 'hole', 'hole');
  await choose(page, 'jump down');
  await level(page, 1, 'soft grass');
  await tile(page, 'east passage').tap();
  await level(page, 1, 'lantern room');
  await openTile(page, 'hole', 'hole');
  await choose(page, 'jump down');
  await level(page, 2, 'workshop');
  const position = () => page.evaluate(() => {
    const { depth, room, x, y, turn } = window.__likelike.game;
    return [depth, room, x, y, turn];
  });
  const saved = await position();
  await page.reload();
  await expect(tile(page, 'you')).toBeVisible();
  await expect.poll(position).toEqual(saved);
  await level(page, 2, 'workshop');
  expect(errors).toEqual([]);
});

test('wear, take, put back, secure the rope and return to the bedroom', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await wake(page);
  await openTile(page, 'closet', 'closet');
  for (const name of ['pants', 'belt + holster', 'rope']) await choose(page, name);
  await choose(page, 'put items back');
  await choose(page, 'rope');
  await choose(page, 'back');
  await choose(page, 'rope');
  await choose(page, 'back');
  await openTile(page, 'you', 'inventory');
  await choose(page, 'rope');
  await expect(event(page)).toContainText('6 yards');
  await choose(page, 'back');
  await choose(page, 'back');
  await openTile(page, 'hole', 'hole');
  await choose(page, 'secure the rope and let it down');
  await expect(event(page).getByRole('button', { name: 'rope', exact: true })).toBeVisible();
  await choose(page, 'climb down');
  await level(page, 1, 'soft grass');
  await page.locator('#btn-act').tap();
  await choose(page, 'climb up');
  await level(page, 0, 'chamber');
  await openTile(page, 'hole', 'hole');
  await choose(page, 'rope');
  await expect(event(page).getByRole('button', { name: 'secure the rope and let it down', exact: true })).toBeVisible();
});
