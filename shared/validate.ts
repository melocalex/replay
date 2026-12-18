import {
  DECISION_STATUSES, DEFAULT_PAGE_SIZE, type DecisionStatus, LIMIT_RANGE, MAX_PAGE_SIZE,
  MAX_SEARCH_LENGTH, PERIOD_OPTIONS, type PeriodWeeks, type PolicyRules, RECEIPT_RANGE,
  TABLE_VIEWS, type TableView,
} from './contract.js';

export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string; readonly details: { readonly field: string; readonly reason: string } };

export interface NormalizedExportQuery {
  readonly proposal: PolicyRules;
  readonly periodWeeks: PeriodWeeks;
  readonly view: TableView;
  readonly proposedStatus?: DecisionStatus;
  readonly search: string;
}

export interface NormalizedSimulateQuery extends NormalizedExportQuery {
  readonly page: number;
  readonly pageSize: number;
}

const PROPOSAL_KEYS = new Set(['autoApprovalLimitCents', 'receiptThresholdCents', 'flagWeekend', 'blockGambling']);
const EXPORT_KEYS = new Set(['proposal', 'periodWeeks', 'view', 'proposedStatus', 'search']);
const SIMULATE_KEYS = new Set([...EXPORT_KEYS, 'page', 'pageSize']);

function fail<T>(field: string, reason: string): ValidationResult<T> {
  return { ok: false, message: `Invalid ${field}: ${reason}`, details: { field, reason } };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isSteppedInt(v: unknown, min: number, max: number, step: number): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max && v % step === 0;
}

export function isPeriodWeeks(v: unknown): v is PeriodWeeks {
  return typeof v === 'number' && (PERIOD_OPTIONS as readonly number[]).includes(v);
}

export function validatePolicyRules(raw: unknown): ValidationResult<PolicyRules> {
  if (!isPlainObject(raw)) return fail('proposal', 'Must be a JSON object.');
  for (const key of Object.keys(raw)) {
    if (!PROPOSAL_KEYS.has(key)) return fail(`proposal.${key}`, 'Unknown field.');
  }
  if (!isSteppedInt(raw.autoApprovalLimitCents, LIMIT_RANGE.minCents, LIMIT_RANGE.maxCents, LIMIT_RANGE.stepCents)) {
    return fail('proposal.autoApprovalLimitCents', 'Must match allowed range and step.');
  }
  if (!isSteppedInt(raw.receiptThresholdCents, RECEIPT_RANGE.minCents, RECEIPT_RANGE.maxCents, RECEIPT_RANGE.stepCents)) {
    return fail('proposal.receiptThresholdCents', 'Must match allowed range and step.');
  }
  if (typeof raw.flagWeekend !== 'boolean') return fail('proposal.flagWeekend', 'Must be boolean.');
  if (typeof raw.blockGambling !== 'boolean') return fail('proposal.blockGambling', 'Must be boolean.');
  return {
    ok: true,
    value: {
      autoApprovalLimitCents: raw.autoApprovalLimitCents,
      receiptThresholdCents: raw.receiptThresholdCents,
      flagWeekend: raw.flagWeekend,
      blockGambling: raw.blockGambling,
    },
  };
}

function validateBaseFields(raw: unknown, allowedKeys: ReadonlySet<string>): ValidationResult<NormalizedExportQuery> {
  if (!isPlainObject(raw)) return fail('body', 'Request body must be a JSON object.');
  for (const key of Object.keys(raw)) {
    if (!allowedKeys.has(key)) return fail(key, 'Unknown field.');
  }
  const proposal = validatePolicyRules(raw.proposal);
  if (!proposal.ok) return proposal;
  if (!isPeriodWeeks(raw.periodWeeks)) return fail('periodWeeks', 'Must be 4, 12, or 24.');
  const view = raw.view === undefined ? 'changed' : raw.view;
  if (typeof view !== 'string' || !(TABLE_VIEWS as readonly string[]).includes(view)) {
    return fail('view', 'Must be "changed" or "all".');
  }
  if (raw.proposedStatus !== undefined && (typeof raw.proposedStatus !== 'string' || !(DECISION_STATUSES as readonly string[]).includes(raw.proposedStatus))) {
    return fail('proposedStatus', 'Must be "Approved", "Review", or "Blocked".');
  }
  const search = raw.search === undefined ? '' : raw.search;
  if (typeof search !== 'string' || search.length > MAX_SEARCH_LENGTH) {
    return fail('search', `Must be a string up to ${MAX_SEARCH_LENGTH} characters.`);
  }
  return { ok: true, value: { proposal: proposal.value, periodWeeks: raw.periodWeeks, view: view as TableView, proposedStatus: raw.proposedStatus as DecisionStatus | undefined, search } };
}

export function validateExportRequest(raw: unknown): ValidationResult<NormalizedExportQuery> {
  return validateBaseFields(raw, EXPORT_KEYS);
}

export function validateSimulateRequest(raw: unknown): ValidationResult<NormalizedSimulateQuery> {
  const base = validateBaseFields(raw, SIMULATE_KEYS);
  if (!base.ok) return base;
  const obj = raw as Record<string, unknown>;
  const page = obj.page === undefined ? 1 : obj.page;
  const pageSize = obj.pageSize === undefined ? DEFAULT_PAGE_SIZE : obj.pageSize;
  if (!isSteppedInt(page, 1, 1_000_000, 1)) return fail('page', 'Must be an integer >= 1.');
  if (!isSteppedInt(pageSize, 1, MAX_PAGE_SIZE, 1)) return fail('pageSize', `Must be an integer between 1 and ${MAX_PAGE_SIZE}.`);
  return { ok: true, value: { ...base.value, page, pageSize } };
}
