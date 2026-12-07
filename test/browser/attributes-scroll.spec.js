import { test, expect } from '@playwright/test';
import { choose, event, wake } from './controls.js';

const ready = page => page.waitForFunction(() => !window.__likelike.renderer.busy());

async function swipeReading(page, x, y) {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++)
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 22 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await session.detach();
  }
}

for (const [width, height] of [[320, 480], [412, 783]]) {
  for (const look of ['dark', 'paper']) {
    test(`the mirror's readings and back arrow are reachable on ${width}×${height} in ${look}`, async ({ page, browserName }) => {
      await page.setViewportSize({ width, height });
      await wake(page, '/?seed=148');
      await page.locator('#btn-options').tap();
      if (look === 'paper') await choose(page, 'paper');
      const size = event(page).getByRole('slider', { name: /text size/i });
      const slider = await size.boundingBox();
      await page.touchscreen.tap(slider.x + slider.width - 1, slider.y + slider.height / 2);
      await expect(size).toHaveValue(await size.getAttribute('max'));
      await choose(page, 'return');

      // The readings of a wet scholar who has recently looked at themselves.
      await page.evaluate(() => {
        const g = window.__likelike.game;
        g.selfUntil = g.turn + 30;
        g.effects.wet = { left: 10, power: 1 };
        g.effects['mirror of the self'] = { left: 100, power: 1 };
      });
      await page.locator('#stats').tap();
      await choose(page, 'more');
      await ready(page);
      const detail = event(page);
      const first = detail.getByText('str 10', { exact: true });
      const last = detail.getByText('head residue 0.0', { exact: true });
      const back = detail.getByRole('button', { name: 'back', exact: true });
      await expect(first).toBeInViewport({ ratio: 1 });
      const overflows = await detail.evaluate(e => e.scrollHeight > e.clientHeight);
      if (width === 320) expect(overflows).toBe(true);
      if (overflows) {
        const x = width / 2, y = Math.floor(height * 0.7);
        expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('#event-lines'), [x, y])).toBe(true);
        if (browserName === 'chromium') await swipeReading(page, x, y);
        else await page.keyboard.press('ArrowDown');
      }
      await expect(last).toBeInViewport({ ratio: 1 });
      // WebKit rounds keyboard scroll positions to whole CSS pixels.
      await expect.poll(() => back.evaluate(el => {
        const row = el.getBoundingClientRect(), frame = el.closest('#event').getBoundingClientRect();
        return row.top >= frame.top - 1 && row.bottom <= frame.bottom + 1;
      })).toBe(true);
      const arrow = await back.boundingBox();
      await page.touchscreen.tap(arrow.x + arrow.width / 2, arrow.y + arrow.height / 2);
      await expect(detail).toHaveAttribute('data-id', 'psyche');
      await choose(page, 'more');
      await ready(page);
      await page.keyboard.press('Escape');
      await expect(detail).toHaveAttribute('data-id', 'psyche');
      await ready(page);
      await page.keyboard.press('Escape');
      await expect(detail).toBeHidden();
    });
  }
}
