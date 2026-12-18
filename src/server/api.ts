import type { IncomingMessage, ServerResponse } from 'node:http';
import { aggregatePeriod, queryEvaluatedTransactions } from '../domain/aggregate.js';
import {
  type ApiErrorResponse,
  type HealthResponse,
  MAX_BODY_BYTES,
  type SimulateResponse,
} from '../shared/contract.js';
import { validateExportRequest, validateSimulateRequest } from '../shared/validate.js';
import { BUILD_ID } from './buildId.js';
import { formatTransactionsCsv } from './csv.js';
import { CURRENT_POLICY, DATA_VERSION, REFERENCE_END_DATE, TRANSACTIONS } from './data.js';

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function sendError(
  res: ServerResponse,
  statusCode: number,
  code: string,
  message: string,
  details: unknown = null,
): void {
  const payload: ApiErrorResponse = { error: { code, message, details } };
  sendJson(res, statusCode, payload);
}

type BodyReadResult =
  | { readonly ok: true; readonly data: unknown }
  | { readonly ok: false; readonly status: 400 | 413; readonly code: string; readonly message: string };

async function readJsonBody(req: IncomingMessage): Promise<BodyReadResult> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    totalBytes += buf.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      return { ok: false, status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 10 KB limit.' };
    }
    chunks.push(buf);
  }
  const rawText = Buffer.concat(chunks).toString('utf8');
  if (rawText.trim().length === 0) {
    return { ok: false, status: 400, code: 'INVALID_JSON', message: 'Request body is empty.' };
  }
  try {
    return { ok: true, data: JSON.parse(rawText) as unknown };
  } catch {
    return { ok: false, status: 400, code: 'INVALID_JSON', message: 'Malformed JSON body.' };
  }
}

async function handleSimulate(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await readJsonBody(req);
  if (!body.ok) return sendError(res, body.status, body.code, body.message);
  const validated = validateSimulateRequest(body.data);
  if (!validated.ok) return sendError(res, 400, 'VALIDATION_ERROR', validated.message, validated.details);

  const q = validated.value;
  const aggregated = aggregatePeriod(TRANSACTIONS, CURRENT_POLICY, q.proposal, REFERENCE_END_DATE, q.periodWeeks);
  const filtered = queryEvaluatedTransactions(aggregated.evaluated, q);
  const offset = (q.page - 1) * q.pageSize;
  const response: SimulateResponse = {
    dataVersion: DATA_VERSION,
    referenceEndDate: REFERENCE_END_DATE,
    periodWeeks: q.periodWeeks,
    periodStart: aggregated.periodStart,
    periodEnd: aggregated.periodEnd,
    currentPolicy: CURRENT_POLICY,
    proposal: q.proposal,
    summary: aggregated.summary,
    weeklySeries: aggregated.weeklySeries,
    totalFiltered: filtered.length,
    page: q.page,
    pageSize: q.pageSize,
    items: filtered.slice(offset, offset + q.pageSize),
  };
  sendJson(res, 200, response);
}

async function handleExport(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await readJsonBody(req);
  if (!body.ok) return sendError(res, body.status, body.code, body.message);
  const validated = validateExportRequest(body.data);
  if (!validated.ok) return sendError(res, 400, 'VALIDATION_ERROR', validated.message, validated.details);

  const q = validated.value;
  const aggregated = aggregatePeriod(TRANSACTIONS, CURRENT_POLICY, q.proposal, REFERENCE_END_DATE, q.periodWeeks);
  const filtered = queryEvaluatedTransactions(aggregated.evaluated, q);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="replay-transactions-${q.periodWeeks}w.csv"`);
  res.setHeader('Cache-Control', 'no-store');
  res.end(formatTransactionsCsv(filtered));
}

export async function handleApiRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
    const pathname = parsedUrl.searchParams.get('__pathname') ?? parsedUrl.pathname;
    const method = req.method ?? 'GET';

    if (pathname === '/api/health') {
      if (method !== 'GET') return sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET for /api/health.');
      const health: HealthResponse = { status: 'ok', dataVersion: DATA_VERSION, buildId: BUILD_ID };
      return sendJson(res, 200, health);
    }
    if (pathname === '/api/simulate') {
      if (method !== 'POST') return sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for /api/simulate.');
      return await handleSimulate(req, res);
    }
    if (pathname === '/api/export') {
      if (method !== 'POST') return sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Use POST for /api/export.');
      return await handleExport(req, res);
    }
    sendError(res, 404, 'NOT_FOUND', 'Endpoint not found.');
  } catch {
    sendError(res, 500, 'INTERNAL_ERROR', 'Internal server error.');
  }
}
