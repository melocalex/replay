import type {
  DecisionStatus, EvaluatedTransaction, PolicyRules, RawTransaction,
  SimulationSummary, TableView, TransitionCounts, WeeklyPoint,
} from '../../shared/contract.js';
import { convertToUsdCents, evaluatePurchase } from './evaluate.js';

const MS_PER_DAY = 86_400_000;

export function isoDateToEpochDay(isoDate: string): number {
  const y = Number(isoDate.slice(0, 4));
  const m = Number(isoDate.slice(5, 7));
  const d = Number(isoDate.slice(8, 10));
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function epochDayToIsoDate(epochDay: number): string {
  return new Date(epochDay * MS_PER_DAY).toISOString().slice(0, 10);
}

function evaluateRow(raw: RawTransaction, currentPolicy: PolicyRules, proposal: PolicyRules): EvaluatedTransaction {
  const usdCents = convertToUsdCents(raw.amountMinor, raw.currency, raw.fxRateMicros);
  const input = { usdCents, hasReceipt: raw.hasReceipt, localDate: raw.localDate, category: raw.category };
  const current = evaluatePurchase(input, currentPolicy);
  const proposed = evaluatePurchase(input, proposal);
  return { ...raw, usdCents, current, proposed, changed: current.status !== proposed.status };
}

type MutableTransitions = { -readonly [K in keyof TransitionCounts]: number };

function recordTransition(c: MutableTransitions, cur: DecisionStatus, prop: DecisionStatus): void {
  if (cur === 'Approved' && prop === 'Review') c.approvedToReview += 1;
  if (cur === 'Approved' && prop === 'Blocked') c.approvedToBlocked += 1;
  if (cur === 'Review' && prop === 'Approved') c.reviewToApproved += 1;
  if (cur === 'Review' && prop === 'Blocked') c.reviewToBlocked += 1;
}

function computeSummary(
  t: TransitionCounts, weeksCount: number, affectedEmployees: number, affectedSpendUsdCents: number, total: number,
): SimulationSummary {
  const changedDecisions = t.approvedToReview + t.approvedToBlocked + t.reviewToApproved + t.reviewToBlocked;
  const newReviews = t.approvedToReview;
  const removedReviews = t.reviewToApproved + t.reviewToBlocked;
  const newBlocks = t.approvedToBlocked + t.reviewToBlocked;
  const netReviewChange = newReviews - removedReviews;
  const delta = Number((netReviewChange / weeksCount).toFixed(1));
  return {
    transitions: t, changedDecisions, newReviews, removedReviews, newBlocks, netReviewChange,
    weeklyReviewDelta: delta === 0 ? 0 : delta, affectedEmployees, affectedSpendUsdCents,
    totalTransactionsInPeriod: total,
  };
}

export interface AggregatedPeriodResult {
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly summary: SimulationSummary;
  readonly weeklySeries: readonly WeeklyPoint[];
  readonly evaluated: readonly EvaluatedTransaction[];
}

export function aggregatePeriod(
  transactions: readonly RawTransaction[], currentPolicy: PolicyRules, proposal: PolicyRules,
  referenceEndDate: string, weeksCount: number,
): AggregatedPeriodResult {
  const endDay = isoDateToEpochDay(referenceEndDate);
  const startDay = endDay - weeksCount * 7 + 1;
  const buckets = Array.from({ length: weeksCount }, (_, i) => ({
    weekIndex: i + 1, weekStart: epochDayToIsoDate(startDay + i * 7),
    weekEnd: epochDayToIsoDate(startDay + i * 7 + 6), currentReviews: 0, proposedReviews: 0,
  }));
  const counts: MutableTransitions = { approvedToReview: 0, approvedToBlocked: 0, reviewToApproved: 0, reviewToBlocked: 0 };
  let affectedSpendUsdCents = 0;
  const affectedEmployees = new Set<string>();
  const evaluated: EvaluatedTransaction[] = [];

  for (const raw of transactions) {
    const txDay = isoDateToEpochDay(raw.localDate);
    if (txDay < startDay || txDay > endDay) continue;
    const item = evaluateRow(raw, currentPolicy, proposal);
    evaluated.push(item);
    const bucket = buckets[Math.floor((txDay - startDay) / 7)];
    if (bucket) {
      if (item.current.status === 'Review') bucket.currentReviews += 1;
      if (item.proposed.status === 'Review') bucket.proposedReviews += 1;
    }
    recordTransition(counts, item.current.status, item.proposed.status);
    if (item.changed) {
      affectedEmployees.add(item.employeeId);
      affectedSpendUsdCents += item.usdCents;
    }
  }

  return {
    periodStart: epochDayToIsoDate(startDay), periodEnd: epochDayToIsoDate(endDay), evaluated,
    weeklySeries: buckets.map((b) => ({ ...b, netDelta: b.proposedReviews - b.currentReviews })),
    summary: computeSummary(counts, weeksCount, affectedEmployees.size, affectedSpendUsdCents, evaluated.length),
  };
}

export interface TableQueryOptions {
  readonly view?: TableView;
  readonly proposedStatus?: DecisionStatus;
  readonly search?: string;
}

export function queryEvaluatedTransactions(
  evaluated: readonly EvaluatedTransaction[], options: TableQueryOptions,
): EvaluatedTransaction[] {
  const view = options.view ?? 'changed';
  const needle = (options.search ?? '').trim().toLowerCase();
  return evaluated
    .filter((tx) => {
      if (view === 'changed' && !tx.changed) return false;
      if (options.proposedStatus && tx.proposed.status !== options.proposedStatus) return false;
      if (!needle) return true;
      return tx.id.toLowerCase().includes(needle) || tx.merchant.toLowerCase().includes(needle) || tx.employeeName.toLowerCase().includes(needle);
    })
    .sort((a, b) => (a.localDate !== b.localDate ? (a.localDate > b.localDate ? -1 : 1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
