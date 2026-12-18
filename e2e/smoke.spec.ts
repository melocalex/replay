import { expect, type SliderInfo, test } from './helpers.js';

test('desktop demo walkthrough and first-screen recording layout', async ({ page, setRangeValue }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  // Initial load: 12 weeks + demo proposal ($250 / $50 / both toggles on)
  const banner = page.getByRole('banner');
  await expect(banner).toContainText('Simulated dataset');
  await expect(banner).toContainText('2026-12-13');
  await expect(banner).toContainText('2026.24w.v1');
  await expect(page.getByTestId('limit-value')).toHaveText('$250');
  await expect(page.getByTestId('receipt-value')).toHaveText('$50');
  await expect(page.getByTestId('headline-indicator')).toContainText('per week');

  // Verify above-the-fold criterion at 1440x900 and 1280x800 without scrolling
  for (const vp of [
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(vp);
    const sliderBox = await page.locator('#limit-slider').boundingBox();
    const headlineBox = await page.getByTestId('headline-indicator').boundingBox();
    const chartBox = await page.locator('.chart-svg').boundingBox();
    expect(sliderBox).not.toBeNull();
    expect(headlineBox).not.toBeNull();
    expect(chartBox).not.toBeNull();
    const info: SliderInfo = {
      sliderBottom: (sliderBox?.y ?? 0) + (sliderBox?.height ?? 0),
      headlineBottom: (headlineBox?.y ?? 0) + (headlineBox?.height ?? 0),
      chartBottom: (chartBox?.y ?? 0) + (chartBox?.height ?? 0),
    };
    expect(info.sliderBottom).toBeLessThanOrEqual(vp.height);
    expect(info.headlineBottom).toBeLessThanOrEqual(vp.height);
    expect(info.chartBottom).toBeLessThanOrEqual(vp.height);
  }

  await page.setViewportSize({ width: 1440, height: 900 });

  // Step 1: Reset to current -> 0 decision changes
  await page.getByRole('button', { name: 'Reset to current' }).click();
  await expect(page.getByTestId('limit-value')).toHaveText('$500');
  await expect(page.getByTestId('receipt-value')).toHaveText('$100');
  await expect(page.getByTestId('headline-indicator')).toContainText('No change in weekly reviews');
  await expect(page.getByTestId('zero-changes-state')).toBeVisible();

  // Step 2: Lower only auto-approval limit to $200
  await setRangeValue('#limit-slider', 200);
  await expect(page.getByTestId('limit-value')).toHaveText('$200');
  await expect(page.getByTestId('headline-indicator')).toContainText('Additional reviews per week');
  const headlineAt200 = await page.getByTestId('headline-indicator').innerText();

  // Step 3: Switch to All transactions and search "Northstar" -> 4 demo rows
  await page.getByRole('button', { name: 'All transactions' }).click();
  await page.getByLabel('Search ID, merchant, or employee').fill('Northstar');
  await expect(page.getByTestId('row-TX-DEMO-01')).toBeVisible();
  await expect(page.getByTestId('row-TX-DEMO-02')).toBeVisible();
  await expect(page.getByTestId('row-TX-DEMO-03')).toBeVisible();
  await expect(page.getByTestId('row-TX-DEMO-04')).toBeVisible();

  // Step 4: Inspect $280 purchase (TX-DEMO-01) at $200 limit -> Approved -> Review
  await page.getByRole('button', { name: 'Inspect purchase TX-DEMO-01' }).click();
  const detailPanel = page.getByRole('region', { name: 'Purchase detail for TX-DEMO-01' });
  await expect(detailPanel).toContainText('$280.00');
  await expect(detailPanel).toContainText('Approved → Review');

  // Compare with $300 limit -> TX-DEMO-01 becomes Approved -> Approved, and weekly queue shrinks
  await setRangeValue('#limit-slider', 300);
  await expect(page.getByTestId('limit-value')).toHaveText('$300');
  await expect(detailPanel).toContainText('Approved → Approved');
  const headlineAt300 = await page.getByTestId('headline-indicator').innerText();
  expect(headlineAt300).not.toBe(headlineAt200);

  // Step 5: Reset to current, enable ONLY gambling block, inspect $650 purchase (TX-DEMO-04)
  await page.getByRole('button', { name: 'Reset to current' }).click();
  await page.getByLabel(/Block gambling category/i).check();
  await page.getByLabel('Search ID, merchant, or employee').fill('Northstar');
  await expect(page.getByTestId('row-TX-DEMO-04')).toBeVisible();
  await page.getByRole('button', { name: 'Inspect purchase TX-DEMO-04' }).click();

  const detail650 = page.getByRole('region', { name: 'Purchase detail for TX-DEMO-04' });
  await expect(detail650).toContainText('$650.00');
  await expect(detail650).toContainText('Review → Blocked');
  await expect(detail650).toContainText('OVER_LIMIT');
  await expect(detail650).toContainText('GAMBLING_BLOCKED');
});
