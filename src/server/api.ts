import type { IncomingMessage, ServerResponse } from 'node:http';
import { DEMO_PROPOSAL, type HealthResponse, type SimulateResponse } from '../shared/contract.js';
import { BUILD_ID } from './buildId.js';

const DATA_VERSION = '2026.24w.v1';

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

export async function handleApiRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const rawUrl = req.url ?? '/';
  const parsedUrl = new URL(rawUrl, 'http://localhost');
  const pathname = parsedUrl.searchParams.get('__pathname') ?? parsedUrl.pathname;
  const method = req.method ?? 'GET';

  if (pathname === '/api/health') {
    if (method !== 'GET') {
      sendJson(res, 405, {
        error: { code: 'METHOD_NOT_ALLOWED', message: 'Use GET for /api/health.', details: null },
      });
      return;
    }
    const payload: HealthResponse = {
      status: 'ok',
      dataVersion: DATA_VERSION,
      buildId: BUILD_ID,
    };
    sendJson(res, 200, payload);
    return;
  }

  if (pathname === '/api/simulate') {
    if (method !== 'POST') {
      sendJson(res, 405, {
        error: {
          code: 'METHOD_NOT_ALLOWED',
          message: 'Use POST for /api/simulate.',
          details: null,
        },
      });
      return;
    }
    const placeholder: SimulateResponse = {
      dataVersion: DATA_VERSION,
      referenceEndDate: '2026-12-13',
      periodWeeks: 12,
      periodStart: '2026-09-21',
      periodEnd: '2026-12-13',
      currentPolicy: {
        autoApprovalLimitCents: 50_000,
        receiptThresholdCents: 10_000,
        flagWeekend: false,
        blockGambling: false,
      },
      proposal: DEMO_PROPOSAL,
      summary: {
        transitions: {
          approvedToReview: 0,
          approvedToBlocked: 0,
          reviewToApproved: 0,
          reviewToBlocked: 0,
        },
        changedDecisions: 0,
        newReviews: 0,
        removedReviews: 0,
        newBlocks: 0,
        netReviewChange: 0,
        weeklyReviewDelta: 0,
        affectedEmployees: 0,
        affectedSpendUsdCents: 0,
        totalTransactionsInPeriod: 0,
      },
      weeklySeries: [],
      totalFiltered: 0,
      page: 1,
      pageSize: 25,
      items: [],
    };
    sendJson(res, 200, placeholder);
    return;
  }

  sendJson(res, 404, {
    error: { code: 'NOT_FOUND', message: 'Endpoint not found.', details: null },
  });
}
