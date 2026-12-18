import { readFileSync } from 'node:fs';
import { SCENARIOS_STORAGE_KEY } from '../../client/lib/scenarios.js';
import { DEMO_PROPOSAL } from '../../shared/contract.js';
import { expect, test } from './helpers.js';

test('saves, reloads, validates tampered/legacy localStorage scenarios, and deletes', async ({
  page,
  setRangeValue,
}) => {
  await page.goto('/');
  await expect(page.getByText('Saved in this browser only')).toBeVisible();

  // Seed one invalid entry and one older-dataVersion entry before saving a fresh scenario
  await page.evaluate(
    ({ key, demo }) => {
      window.localStorage.setItem(
        key,
        JSON.stringify([
          {
            id: 'tampered-1',
            name: 'Broken Slider Step',
            savedAt: '2026-12-01',
            dataVersion: '2026.24w.v1',
            periodWeeks: 12,
            proposal: { ...demo, autoApprovalLimitCents: 12_345 },
          },
          {
            id: 'legacy-1',
            name: 'Prior Quarter Rules',
            savedAt: '2026-09-01',
            dataVersion: '2026.12w.v0',
            periodWeeks: 24,
            proposal: { ...demo, autoApprovalLimitCents: 35_000 },
          },
        ]),
      );
    },
    { key: SCENARIOS_STORAGE_KEY, demo: DEMO_PROPOSAL },
  );

  // Simulate a cold start. A legacy scenario must wait for the server's data version.
  let release: () => void = () => undefined;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    '**/api/simulate',
    async (route) => {
      await pending;
      await route.continue();
    },
    { times: 1 },
  );
  await page.reload();
  try {
    await expect(page.getByRole('button', { name: 'Load', exact: true })).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.getByText(/Broken Slider Step — Invalid saved entry/)).toBeVisible();

  // Delete invalid entry
  await page.getByRole('button', { name: 'Delete invalid scenario Broken Slider Step' }).click();
  await expect(page.getByText(/Broken Slider Step/)).toHaveCount(0);

  // Load legacy dataVersion entry -> recalculates and shows warning banner
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(page.getByTestId('limit-value')).toHaveText('$350');
  await expect(
    page.getByText(/recalculated using current data version 2026\.24w\.v1/),
  ).toBeVisible();

  // Save a new scenario at $200 limit, reset, reload page, and restore it
  await setRangeValue('#limit-slider', 200);
  await expect(page.getByTestId('limit-value')).toHaveText('$200');
  await page.getByLabel('Scenario name').fill('Tight $200 Policy');
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await page.getByRole('button', { name: 'Reset to current' }).click();
  await expect(page.getByTestId('limit-value')).toHaveText('$500');

  await page.reload();
  const savedItem = page.locator('.scenario-item', { hasText: 'Tight $200 Policy' });
  await expect(savedItem).toBeVisible();
  await savedItem.getByRole('button', { name: 'Load' }).click();
  await expect(page.getByTestId('limit-value')).toHaveText('$200');
});

test('filters outcomes, warns when selected purchase leaves view, handles empty search, and exports CSV', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('headline-indicator')).toBeVisible();

  // Filter by Blocked and inspect first blocked purchase
  await page.getByLabel('Proposed outcome').selectOption('Blocked');
  const firstInspect = page.getByRole('button', { name: /^Inspect purchase / }).first();
  await expect(firstInspect).toBeVisible();
  await firstInspect.click();
  await expect(page.locator('.detail-panel')).toBeVisible();

  // Export CSV for Changed only + Blocked filter
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const download = await downloadPromise;
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  if (downloadPath) {
    const csvContent = readFileSync(downloadPath, 'utf8').trimEnd().split('\n');
    expect(csvContent.length).toBeGreaterThan(1);
    expect(csvContent[0]).toContain('id,localDate,merchant');
    for (const row of csvContent.slice(1)) {
      expect(row).toContain(',Blocked,');
    }
  }

  // Change filter to Approved so the inspected Blocked purchase leaves the current view
  await page.getByLabel('Proposed outcome').selectOption('Approved');
  await expect(page.locator('.detail-panel')).toHaveCount(0);
  await expect(page.getByText('Selected purchase is not in the current view')).toBeVisible();

  // Empty search state and recovery
  await page.getByLabel('Search ID, merchant, or employee').fill('no-such-merchant-xyz99');
  await expect(page.getByTestId('empty-search-state')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search and filter' }).click();
  await expect(page.locator('.tx-table tbody tr').first()).toBeVisible();
});

test('stacks into a single column at 390x844 mobile viewport without horizontal scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByTestId('headline-indicator')).toBeVisible();

  const controlsBox = await page
    .getByRole('region', { name: 'Proposed policy rules' })
    .boundingBox();
  const impactBox = await page
    .getByRole('region', { name: 'Simulated operational impact' })
    .boundingBox();
  expect(controlsBox).not.toBeNull();
  expect(impactBox).not.toBeNull();
  // Single column: impact panel starts below controls panel and shares same left x alignment
  expect(impactBox?.x).toBe(controlsBox?.x);
  expect(impactBox?.y ?? 0).toBeGreaterThan((controlsBox?.y ?? 0) + (controlsBox?.height ?? 0));

  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(390);
});

test('recovers from API errors via Try again and discards out-of-order delayed responses', async ({
  page,
  setRangeValue,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('headline-indicator')).toBeVisible();

  // 1. Simulate a transient 500 API error on next rule change, then recover via Try again
  let failOnce = true;
  await page.route('**/api/simulate', async (route) => {
    if (failOnce) {
      failOnce = false;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'INTERNAL_ERROR', message: 'Temporary backend failure.', details: null },
        }),
      });
      return;
    }
    await route.continue();
  });

  await page.getByRole('button', { name: '24 weeks' }).click();
  await expect(page.getByRole('alert')).toContainText('Temporary backend failure.');
  // Stale 12-week headline numbers must not be shown while 24-week request failed
  await expect(page.getByTestId('headline-indicator')).toHaveCount(0);

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByTestId('headline-indicator')).toContainText('over 24 weeks');
  await page.unroute('**/api/simulate');

  // 2. Out-of-order delayed response: delay $200 response by 500ms, let $400 response finish immediately
  await page.route('**/api/simulate', async (route) => {
    const postData = route.request().postDataJSON() as {
      proposal?: { autoApprovalLimitCents?: number };
    };
    if (postData?.proposal?.autoApprovalLimitCents === 20_000) {
      await new Promise((r) => setTimeout(r, 500));
    }
    await route.continue();
  });

  await setRangeValue('#limit-slider', 200);
  // Wait for 150ms debounce to dispatch the slow $200 request
  await page.waitForTimeout(180);
  // Immediately change to $400 before $200 returns
  await setRangeValue('#limit-slider', 400);
  await expect(page.getByTestId('limit-value')).toHaveText('$400');
  await expect(page.getByTestId('headline-indicator')).toBeVisible();
  const settledAt400 = (await page.getByTestId('headline-indicator').textContent()) ?? '';
  expect(settledAt400.length).toBeGreaterThan(0);

  // Wait past the 500ms delay of the stale $200 request and confirm $400 result was NOT overwritten
  await page.waitForTimeout(600);
  await expect(page.getByTestId('limit-value')).toHaveText('$400');
  await expect(page.getByTestId('headline-indicator')).toHaveText(settledAt400);
});

test('supports keyboard focus visibility, slider arrow keys, and chart text-table alternative', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('headline-indicator')).toBeVisible();

  await page.keyboard.press('Tab');
  const outlineStyle = await page.evaluate(() => {
    const active = document.activeElement;
    return active ? window.getComputedStyle(active).outlineStyle : 'none';
  });
  expect(outlineStyle).toBe('solid');

  const limitSlider = page.locator('#limit-slider');
  await limitSlider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('limit-value')).toHaveText('$300');

  // Toggle accessible textual weekly table alternative
  await page.getByText('Weekly review counts table (text alternative)').click();
  await expect(page.getByRole('columnheader', { name: 'Current Review' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Proposed Review' })).toBeVisible();
});
