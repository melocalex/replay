import { expect, test } from '@playwright/test';

test('renders simulator heading', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Replay/i })).toBeVisible();
});
