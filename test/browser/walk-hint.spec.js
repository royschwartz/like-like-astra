import { expect, test } from '@playwright/test';
import { choose, event, level, openTile, tile, wake } from './controls.js';

const message = 'tap there again to keep walking';
const settled = page => page.waitForFunction(() => !__likelike.game.going && !__likelike.renderer.busy());

async function descend(page, seed, look, percent) {
  await wake(page, '/?seed=' + seed);
  if (look) {
    await page.locator('#btn-options').tap();
    if (look === 'paper') await choose(page, 'paper');
    const size = event(page).getByRole('slider', { name: /text size/i });
    const box = await size.boundingBox();
    await page.touchscreen.tap(box.x + box.width - 1, box.y + box.height / 2);
    const maximum = Number(await size.getAttribute('max'));
    for (let value = maximum; value > percent; value--) await size.press('ArrowLeft');
    await expect(size).toHaveValue(String(percent));
    await choose(page, 'return');
    await expect(page.locator('#screen')).toHaveAttribute('data-look', look);
  }
  await openTile(page, 'hole', 'hole');
  await choose(page, 'jump down');
  await level(page, 1, 'soft grass');
  await settled(page);
}

async function checkReading(page, info, injury) {
  const hint = page.getByText(message, { exact: true });
  const status = page.locator('#log .line.now').filter({ hasText: injury });
  await expect(hint).toBeVisible();
  // The injury blinks before settling. Measure its text, excluding the empty
  // padding above the row, against the viewport that actually clips its ink.
  await expect(status).toBeVisible();
  await settled(page);
  // The three-frame damage jolt translates the log and map together.
  // Read every rectangle in one frame so two jolt positions cannot be compared.
  const { note, line, band, lines, map } = await status.evaluate(el => {
    function textBounds(node) {
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect().toJSON();
    }
    const bounds = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
    return {
      note: textBounds(document.querySelector('#log .walk-hint')),
      line: textBounds(el),
      band: bounds('#log'),
      lines: bounds('#log-lines'),
      map: bounds('#map-wrap'),
    };
  });
  expect(note.y).toBeGreaterThanOrEqual(band.y - 1);
  expect(note.y + note.height).toBeLessThanOrEqual(line.y + 1);
  expect(line.y).toBeGreaterThanOrEqual(lines.y - 1);
  expect(line.bottom).toBeLessThanOrEqual(lines.y + lines.height + 1);
  expect(line.y + line.height).toBeLessThanOrEqual(map.y);
  expect(note.x + note.width).toBeLessThanOrEqual(page.viewportSize().width);
  expect(await page.locator('#controls').getByText(message).count()).toBe(0);
  expect(await page.evaluate(text => __likelike.game.log.some(l => l.text === text), message)).toBe(false);
  await page.screenshot({ path: info.outputPath('walk-hint.png') });
}

for (const [width, height, percent] of [[320, 455, 92], [320, 455, 100], [320, 480, 100], [412, 783, 100]]) {
  for (const look of ['dark', 'paper']) {
    test(`the injury and cue fit the ${width}×${height} ${look} log at ${percent}% text size`, async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      await descend(page, 1675983, look, percent);
      const map = page.locator('#map-wrap'), controls = page.locator('#controls');
      const beforeMap = await map.boundingBox(), beforeControls = await controls.boundingBox();
      await tile(page, 'east passage').tap();
      await checkReading(page, info, 'your feet start to bleed');
      expect(await map.boundingBox()).toEqual(beforeMap);
      expect(await controls.boundingBox()).toEqual(beforeControls);
    });
  }
}

test('the barefoot stop gives one temporary instruction above the native injury; a second tap reaches the passage', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await descend(page, 1675983);
  const exit = tile(page, 'east passage');
  await exit.tap();
  await checkReading(page, info, 'your feet start to bleed');
  const state = () => page.evaluate(() => {
    const g = __likelike.game;
    return [g.depth, g.room, g.x, g.y, g.turn, g.hp, g.items.length, g.log.at(-1).text];
  });
  const stopped = await state();
  expect(stopped).toEqual([1, 4, 4, 4, 5, 10, 0, 'your feet start to bleed']);
  await expect(page.getByText(message)).toHaveCount(0, { timeout: 8000 });
  expect(await state()).toEqual(stopped);
  await exit.tap();
  await level(page, 1, 'lantern room');
  expect((await state()).slice(0, 7)).toEqual([1, 5, 1, 3, 11, 10, 0]);
});

test('thorns on an automatic step show the same cue once; inventory and later injuries behave normally', async ({ page }, info) => {
  await descend(page, 382);
  await tile(page, 'south passage').tap();
  await level(page, 1, 'painful path');
  await settled(page);
  const cell = (x, y) => page.locator('#map [data-cell="' + (7 * y + x) + '"]');
  await cell(5, 5).tap();
  await checkReading(page, info, 'the thorns cut you');
  await tile(page, 'you').tap();
  await expect(event(page)).toHaveAttribute('data-id', 'inventory');
  await expect(event(page)).not.toContainText(message);
  await settled(page);
  await event(page).tap({ position: { x: 12, y: 36 } });
  await expect(event(page)).toBeHidden();
  await expect(page.getByText(message)).toHaveCount(0);
  await cell(1, 5).tap();
  await settled(page);
  await cell(2, 2).tap();
  await expect.poll(() => page.evaluate(() => __likelike.game.hp)).toBe(8);
  await expect(page.locator('#log .now')).toContainText('the thorns cut you');
  await expect(page.getByText(message)).toHaveCount(0);
});

test('a mouse can resume the same destination, while an injured single arrow step stays quiet', async ({ page }) => {
  await descend(page, 1675983);
  const exit = tile(page, 'east passage');
  await exit.click();
  await expect(page.getByText(message)).toBeVisible();
  await exit.click();
  await level(page, 1, 'lantern room');
  await descend(page, 1675983);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#log .now')).toContainText('your feet start to bleed');
  await expect(page.getByText(message)).toHaveCount(0);
});
