import { test, expect } from './helpers.js';

test('replays even when browser storage is disabled', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage disabled', 'SecurityError');
      },
    });
  });
  await page.goto('/');
  await expect(page.getByTestId('metric-changed')).toHaveText('444');
  await expect(page.getByText(/Storage unavailable/)).toBeVisible();
  await page.getByRole('button', { name: 'Reset to current' }).click();
  await expect(page.getByTestId('metric-changed')).toHaveText('0');
});

test('preserves saved entries and reports failed writes', async ({ page }) => {
  await page.goto('/');
  await page.locator('#scenario-name-input').fill('Finance');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await page.getByRole('button', { name: 'Delete scenario Finance' }).click();
  await expect(page.getByText(/Could not update/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Delete scenario Finance' })).toBeVisible();
});

for (const endpoint of ['simulate', 'export']) {
  test(`recovers after a stalled ${endpoint} request`, async ({ page }) => {
    await page.route(
      `**/api/${endpoint}`,
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 12000));
        await route.abort().catch(() => {});
      },
      { times: 1 },
    );
    await page.goto('/');
    if (endpoint === 'export') {
      const button = page.getByRole('button', { name: 'Export CSV' });
      await button.click();
    }
    await expect(page.getByRole('alert')).toContainText('timed out', { timeout: 11500 });
    const download = endpoint === 'export' ? page.waitForEvent('download') : null;
    await page.getByRole('alert').getByRole('button').click();
    if (download) await download;
    await expect(page.getByTestId('metric-changed')).toHaveText('444');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
}
