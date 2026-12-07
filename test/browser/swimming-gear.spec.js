import { expect, test } from '@playwright/test';
import { choose, event, openJourneySetup, openTile } from './controls.js';
import { lightCandle, reachFalls, swimTo, waterGear } from '../fixtures/astra-swimming-gear.js';

test('a swim ruins exposed gear once, including after reopening under water', async ({ page, context }) => {
  await reachFalls(page, await openJourneySetup(page), lightCandle);
  const dry = await waterGear(page);
  expect(dry).toMatchObject({ area: [2, 2, 4, 3], paperWear: 0, matchWear: 0, matches: 9, lit: true });
  await swimTo(page, 4, 2);
  const wading = await waterGear(page);
  expect(wading).toEqual({ ...dry, area: [2, 2, 4, 2], turn: dry.turn + 1, breadAge: dry.breadAge + 1 });
  await swimTo(page, 3, 2);
  const wet = await waterGear(page);
  expect(wet).toMatchObject({
    area: [2, 2, 3, 2], turn: wading.turn + 2, keys: dry.keys, paperWear: 3, matchWear: 3, matches: 9, lit: false,
  });
  expect(wet.breadAge).toBe(wading.breadAge + wet.keeps + 2);
  expect(wet.dampUntil).toBe(wet.turn + 60);

  await page.waitForFunction(() => !sessionStorage.getItem('likelike.astra.uncommitted'));
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto('./');
  await reopened.waitForFunction(() => !!window.__likelike);
  expect(await waterGear(reopened)).toEqual(wet);
  await reopened.locator('#btn-wait').tap();
  expect((await waterGear(reopened)).breadAge).toBe(wet.breadAge + 1);
  await swimTo(reopened, 4, 3);
  await swimTo(reopened, 3, 2);
  const secondSwim = await waterGear(reopened);
  expect(secondSwim.breadAge).toBe(wet.breadAge + (secondSwim.turn - wet.turn) + wet.keeps);
  await swimTo(reopened, 4, 3);
  await openTile(reopened, 'you', 'inventory');
  await choose(reopened, 'pamphlet');
  await choose(reopened, 'equip');
  await expect(event(reopened)).toContainText('ruined');
  await expect(event(reopened).getByRole('button', { name: /^read act/ })).toHaveCount(0);
});

for (const holder of ['pouch', 'box']) {
  test('swimming with the pamphlet and matches inside the ' + holder, async ({ page }) => {
    const prepare = ['pamphlet', 'matches'].map(name =>
      'inventory [' + holder + '] [put a thing in] [' + name + '] back*2').join(' ');
    await reachFalls(page, await openJourneySetup(page), prepare);
    const original = await waterGear(page);
    await swimTo(page, 4, 2);
    await swimTo(page, 3, 2);
    const wear = holder === 'box' ? 0 : 3;
    expect(await waterGear(page)).toMatchObject({ keys: original.keys, paperWear: wear, matchWear: wear });
    await page.reload();
    await page.waitForFunction(() => !!window.__likelike);
    expect(await waterGear(page)).toMatchObject({ keys: original.keys, paperWear: wear, matchWear: wear });
  });
}

test('a candle kept dry in the plastic bag cannot use the matches soaked in a pocket', async ({ page }) => {
  const packed = 'inventory [box] [drop] inventory [plastic bag] [put a thing in] [candle] back*2';
  await reachFalls(page, await openJourneySetup(page), packed);
  await swimTo(page, 4, 2);
  await swimTo(page, 3, 2);
  await page.locator('#btn-act').tap();
  await choose(page, 'dive for plastic bag');
  await swimTo(page, 4, 3);
  expect(await waterGear(page)).toMatchObject({ matchWear: 3, dampUntil: 0, paperWear: 3 });
  await openTile(page, 'you', 'inventory');
  await choose(page, 'plastic bag');
  await choose(page, 'candle');
  await choose(page, 'back');
  await choose(page, 'candle');
  await choose(page, 'equip');
  await expect(event(page)).toContainText('in hand');
  await expect(event(page).getByRole('button', { name: 'light it', exact: true })).toHaveCount(0);
});
