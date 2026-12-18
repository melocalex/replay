import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { handleApiRequest } from '../../server/api.js';
import { CSV_COLUMNS } from '../../server/csv.js';
import {
  type ApiErrorResponse,
  DEMO_PROPOSAL,
  type EvaluatedTransaction,
  type HealthResponse,
  type PeriodWeeks,
  type PolicyRules,
  type SimulateResponse,
} from '../../shared/contract.js';

let server: Server;
let baseUrl = '';

beforeAll(async () => {
  server = createServer((req, res) => {
    void handleApiRequest(req, res);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

async function postJson(path: string, body: unknown): Promise<{ status: number; json: unknown }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: (await response.json()) as unknown };
}

describe('HTTP API contract, validation, errors, and CSV export', () => {
  it('serves GET /api/health and rejects wrong methods and unknown routes', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as HealthResponse;
    expect(health.status).toBe('ok');
    expect(health.dataVersion).toBe('2026.24w.v1');
    expect(typeof health.buildId).toBe('string');
    expect(health.buildId.length).toBeGreaterThan(0);

    const badHealthMethod = await fetch(`${baseUrl}/api/health`, { method: 'POST' });
    expect(badHealthMethod.status).toBe(405);
    const err405 = (await badHealthMethod.json()) as ApiErrorResponse;
    expect(err405.error.code).toBe('METHOD_NOT_ALLOWED');

    const badSimMethod = await fetch(`${baseUrl}/api/simulate`, { method: 'GET' });
    expect(badSimMethod.status).toBe(405);

    const notFound = await fetch(`${baseUrl}/api/unknown`);
    expect(notFound.status).toBe(404);
    const err404 = (await notFound.json()) as ApiErrorResponse;
    expect(err404.error.code).toBe('NOT_FOUND');
  });

  it('rejects malformed JSON (400) and bodies exceeding 10 KB (413) without stack traces', async () => {
    const malformed = await fetch(`${baseUrl}/api/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"proposal":',
    });
    expect(malformed.status).toBe(400);
    const malformedText = await malformed.text();
    expect(malformedText).not.toContain('src/');
    expect(malformedText).not.toContain('server/');
    expect(malformedText).not.toContain('at ');
    const malformedJson = JSON.parse(malformedText) as ApiErrorResponse;
    expect(malformedJson.error.code).toBe('INVALID_JSON');

    const oversized = await fetch(`${baseUrl}/api/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposal: DEMO_PROPOSAL, periodWeeks: 12, search: 'a'.repeat(11_000) }),
    });
    expect(oversized.status).toBe(413);
    const err413 = (await oversized.json()) as ApiErrorResponse;
    expect(err413.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('rejects invalid ranges, steps, unknown fields, enums, long search, and bad pagination', async () => {
    const invalidBodies: unknown[] = [
      // Below minimum
      { proposal: { ...DEMO_PROPOSAL, autoApprovalLimitCents: -5_000 }, periodWeeks: 12 },
      { proposal: { ...DEMO_PROPOSAL, receiptThresholdCents: -1_000 }, periodWeeks: 12 },
      // Above maximum
      { proposal: { ...DEMO_PROPOSAL, autoApprovalLimitCents: 105_000 }, periodWeeks: 12 },
      { proposal: { ...DEMO_PROPOSAL, receiptThresholdCents: 21_000 }, periodWeeks: 12 },
      // Off step ($225 instead of multiple of $50; $55 instead of multiple of $10)
      { proposal: { ...DEMO_PROPOSAL, autoApprovalLimitCents: 22_500 }, periodWeeks: 12 },
      { proposal: { ...DEMO_PROPOSAL, receiptThresholdCents: 5_500 }, periodWeeks: 12 },
      // Unknown fields at root and nested proposal
      { proposal: DEMO_PROPOSAL, periodWeeks: 12, extraField: true },
      { proposal: { ...DEMO_PROPOSAL, unknownRule: true }, periodWeeks: 12 },
      // Invalid enums
      { proposal: DEMO_PROPOSAL, periodWeeks: 8 },
      { proposal: DEMO_PROPOSAL, periodWeeks: 12, view: 'everything' },
      { proposal: DEMO_PROPOSAL, periodWeeks: 12, proposedStatus: 'Pending' },
      // Search > 64 chars
      { proposal: DEMO_PROPOSAL, periodWeeks: 12, search: 'x'.repeat(65) },
      // Invalid pagination
      { proposal: DEMO_PROPOSAL, periodWeeks: 12, page: 0 },
      { proposal: DEMO_PROPOSAL, periodWeeks: 12, page: 1.5 },
      { proposal: DEMO_PROPOSAL, periodWeeks: 12, pageSize: 0 },
      { proposal: DEMO_PROPOSAL, periodWeeks: 12, pageSize: 101 },
    ];

    for (const badBody of invalidBodies) {
      const { status, json } = await postJson('/api/simulate', badBody);
      expect(status).toBe(400);
      const err = json as ApiErrorResponse;
      expect(err.error.code).toBe('VALIDATION_ERROR');
      expect(typeof err.error.message).toBe('string');
    }

    // Boundary 64-character search is valid
    const ok64 = await postJson('/api/simulate', {
      proposal: DEMO_PROPOSAL,
      periodWeeks: 12,
      search: 'n'.repeat(64),
    });
    expect(ok64.status).toBe(200);
  });

  it('recomputes summary and weekly series across all pages of All transactions for two proposals', async () => {
    const scenarios: readonly { proposal: PolicyRules; periodWeeks: PeriodWeeks }[] = [
      { proposal: DEMO_PROPOSAL, periodWeeks: 12 },
      {
        proposal: {
          autoApprovalLimitCents: 20_000,
          receiptThresholdCents: 10_000,
          flagWeekend: false,
          blockGambling: false,
        },
        periodWeeks: 24,
      },
    ];

    for (const scenario of scenarios) {
      const allItems: EvaluatedTransaction[] = [];
      let firstPageResponse: SimulateResponse | null = null;
      let page = 1;

      while (true) {
        const { status, json } = await postJson('/api/simulate', {
          proposal: scenario.proposal,
          periodWeeks: scenario.periodWeeks,
          view: 'all',
          page,
          pageSize: 100,
        });
        expect(status).toBe(200);
        const data = json as SimulateResponse;
        if (!firstPageResponse) firstPageResponse = data;
        allItems.push(...data.items);
        if (allItems.length >= data.totalFiltered || data.items.length === 0) break;
        page += 1;
      }

      if (!firstPageResponse) throw new Error('Expected at least one page');
      expect(allItems.length).toBe(firstPageResponse.totalFiltered);
      expect(allItems.length).toBe(firstPageResponse.summary.totalTransactionsInPeriod);

      // Verify strict (localDate DESC, id ASC) ordering and unique IDs across paginated responses
      const seenIds = new Set<string>();
      for (let i = 0; i < allItems.length; i += 1) {
        const row = allItems[i];
        if (!row) continue;
        expect(seenIds.has(row.id)).toBe(false);
        seenIds.add(row.id);
        const prev = i > 0 ? allItems[i - 1] : undefined;
        if (prev) {
          const validOrder =
            prev.localDate > row.localDate ||
            (prev.localDate === row.localDate && prev.id < row.id);
          expect(validOrder).toBe(true);
        }
      }

      // Recount transitions, affected employees, affected spend, and weekly counts from raw items
      let approvedToReview = 0;
      let approvedToBlocked = 0;
      let reviewToApproved = 0;
      let reviewToBlocked = 0;
      let affectedSpendUsdCents = 0;
      const employees = new Set<string>();

      for (const tx of allItems) {
        if (tx.current.status === 'Approved' && tx.proposed.status === 'Review') approvedToReview += 1;
        if (tx.current.status === 'Approved' && tx.proposed.status === 'Blocked') approvedToBlocked += 1;
        if (tx.current.status === 'Review' && tx.proposed.status === 'Approved') reviewToApproved += 1;
        if (tx.current.status === 'Review' && tx.proposed.status === 'Blocked') reviewToBlocked += 1;
        if (tx.changed) {
          employees.add(tx.employeeId);
          affectedSpendUsdCents += tx.usdCents;
        }
      }

      const changedDecisions = approvedToReview + approvedToBlocked + reviewToApproved + reviewToBlocked;
      const newReviews = approvedToReview;
      const removedReviews = reviewToApproved + reviewToBlocked;
      const newBlocks = approvedToBlocked + reviewToBlocked;
      const netReviewChange = newReviews - removedReviews;
      const rawDelta = Number((netReviewChange / scenario.periodWeeks).toFixed(1));
      const weeklyReviewDelta = rawDelta === 0 ? 0 : rawDelta;

      expect(firstPageResponse.summary).toEqual({
        transitions: { approvedToReview, approvedToBlocked, reviewToApproved, reviewToBlocked },
        changedDecisions,
        newReviews,
        removedReviews,
        newBlocks,
        netReviewChange,
        weeklyReviewDelta,
        affectedEmployees: employees.size,
        affectedSpendUsdCents,
        totalTransactionsInPeriod: allItems.length,
      });

      // Recount weekly series and confirm sum(netDelta) === netReviewChange
      let weeklyDeltaSum = 0;
      for (const point of firstPageResponse.weeklySeries) {
        const inWeek = allItems.filter(
          (tx) => tx.localDate >= point.weekStart && tx.localDate <= point.weekEnd,
        );
        const curRev = inWeek.filter((tx) => tx.current.status === 'Review').length;
        const propRev = inWeek.filter((tx) => tx.proposed.status === 'Review').length;
        expect(point.currentReviews).toBe(curRev);
        expect(point.proposedReviews).toBe(propRev);
        expect(point.netDelta).toBe(propRev - curRev);
        weeklyDeltaSum += point.netDelta;
      }
      expect(weeklyDeltaSum).toBe(netReviewChange);
    }
  });

  it('keeps global summary invariant under filters and exports CSV matching totalFiltered', async () => {
    const unfiltered = (
      await postJson('/api/simulate', { proposal: DEMO_PROPOSAL, periodWeeks: 12, view: 'all' })
    ).json as SimulateResponse;

    const filteredRes = await postJson('/api/simulate', {
      proposal: DEMO_PROPOSAL,
      periodWeeks: 12,
      view: 'changed',
      proposedStatus: 'Blocked',
      page: 1,
      pageSize: 10,
    });
    expect(filteredRes.status).toBe(200);
    const filtered = filteredRes.json as SimulateResponse;

    // Global summary and weekly series do not change when table view/filter/pagination change
    expect(filtered.summary).toEqual(unfiltered.summary);
    expect(filtered.weeklySeries).toEqual(unfiltered.weeklySeries);
    expect(filtered.totalFiltered).toBeGreaterThan(0);
    expect(filtered.items.every((tx) => tx.changed && tx.proposed.status === 'Blocked')).toBe(true);

    // Reject pagination parameters on /api/export
    const badExport = await postJson('/api/export', {
      proposal: DEMO_PROPOSAL,
      periodWeeks: 12,
      page: 1,
    });
    expect(badExport.status).toBe(400);

    // Export CSV for the exact same filter and confirm line count equals totalFiltered
    const exportRes = await fetch(`${baseUrl}/api/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        proposal: DEMO_PROPOSAL,
        periodWeeks: 12,
        view: 'changed',
        proposedStatus: 'Blocked',
      }),
    });
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get('content-type')).toContain('text/csv');
    expect(exportRes.headers.get('content-disposition')).toContain('attachment');

    const csvText = await exportRes.text();
    const lines = csvText.trimEnd().split('\n');
    expect(lines[0]).toBe(CSV_COLUMNS.join(','));
    // Header + totalFiltered data lines
    expect(lines.length - 1).toBe(filtered.totalFiltered);
  });
});
