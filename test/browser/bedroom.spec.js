import { test, expect } from '@playwright/test';
import { choose, event, wake } from './controls.js';

test.use({ viewport: { width: 360, height: 640 } });

test('standing between the two pieces of bedroom furniture leaves each independently selectable', async ({
  page,
}) => {
  await wake(page, '/?seed=382');
  for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('*');
  await choose(page, 'pull chest');
  await expect(page.locator('#log')).toContainText('you pull the chest');
  await page.locator('#btn-act').tap();
  const options = event(page).getByRole('button');
  await expect(options.filter({ hasText: 'pull chest' })).toHaveCount(1);
  await expect(options.filter({ hasText: 'pull closet' })).toHaveCount(1);
  await choose(page, 'pull closet');
  await expect(page.locator('#log')).toContainText('you pull the closet');
  await expect(page.locator('#map [data-cell="17"]')).toHaveAttribute('aria-label', 'closet');
  await expect(page.locator('#map [data-cell="18"]')).toHaveAttribute('aria-label', 'chest');
  await expect(page.locator('#map [data-cell="24"]')).toHaveAttribute('aria-label', 'you');
});
