import { expect } from '@playwright/test';

const map = page => page.locator('#map');
export const event = page => page.locator('#event');
export const tile = (page, label) => map(page).locator('[data-cell]').and(page.getByLabel(label, { exact: true })).first();

export async function choose(page, label) {
  const choice = event(page).getByRole('button', { name: new RegExp('^' + RegExp.escape(label) + '(?: \\[.*\\])?$') });
  await choice.tap();
}

export async function wake(page, url = '/') {
  await page.goto(url);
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

export async function level(page, n, room) {
  await expect(page.locator('#log')).toContainText('level ' + n + ' · ' + room);
}

export async function openTile(page, label, id) {
  // Running halts if the player picks something up or a creature appears.
  // The next tap resumes from that square, just as it would on the phone.
  await expect.poll(async () => {
    if (await event(page).isVisible()) return event(page).getAttribute('data-id');
    await tile(page, label).tap();
    await page.waitForFunction(() => !window.__likelike.game.going);
    return event(page).isVisible().then(visible => visible ? event(page).getAttribute('data-id') : null);
  }, { intervals: [200], timeout: 6000 }).toBe(id);
}
