import type {
  DecisionStatus,
  EvaluatedTransaction,
  PolicyRules,
  RawTransaction,
  SimulationSummary,
  TableView,
  WeeklyPoint,
} from '../shared/contract.js';
import { convertToUsdCents, evaluatePurchase } from './evaluate.js';

const MS_PER_DAY = 86_400_000;

export function isoDateToEpochDay(isoDate: string): number {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const day = Number(isoDate.slice(8, 10));
  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

export function epochDayToIsoDate(epochDay: number): string {
  return new Date(epochDay * MS_PER_DAY).toISOString().slice(0, 10);
}

function evaluateSingleTransaction(
  raw: RawTransaction,
  currentPolicy: PolicyRules,
  proposal: PolicyRules,
): EvaluatedTransaction {
  const usdCents = convertToUsdCents(raw.amountMinor, raw.currency, raw.fxRateMicros);
  const ruleInput = {
    usdCents,
    hasReceipt: raw.hasReceipt,
    localDate: raw.localDate,
    category: raw.category,
  };
  const current = evaluatePurchase(ruleInput, currentPolicy);
  const proposed = evaluatePurchase(ruleInput, proposal);
  return { ...raw, usdCents, current, proposed, changed: current.status !== proposed.status };
}

export interface AggregatedPeriodResult {
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly summary: SimulationSummary;
  readonly weeklySeries: readonly WeeklyPoint[];
  readonly evaluated: readonly EvaluatedTransaction[];
}

function recordTransition(
  counts: {
    approvedToReview: number;
    approvedToBlocked: number;
    reviewToApproved: number;
    reviewToBlocked: number;
  },
  currentStatus: DecisionStatus,
  proposedStatus: DecisionStatus,
): void {
  if (currentStatus === 'Approved' && proposedStatus === 'Review') counts.approvedToReview += 1;
  if (currentStatus === 'Approved' && proposedStatus === 'Blocked') counts.approvedToBlocked += 1;
  if (currentStatus === 'Review' && proposedStatus === 'Approved') counts.reviewToApproved += 1;
  if (currentStatus === 'Review' && proposedStatus === 'Blocked') counts.reviewToBlocked += 1;
}

export function aggregatePeriod(
  transactions: readonly RawTransaction[],
  currentPolicy: PolicyRules,
  proposal: PolicyRules,
  referenceEndDate: string,
  weeksCount: number,
): AggregatedPeriodResult {
  const endDay = isoDateToEpochDay(referenceEndDate);
  const startDay = endDay - weeksCount * 7 + 1;
  const buckets = Array.from({ length: weeksCount }, (_, idx) => ({
    weekIndex: idx + 1,
    weekStart: epochDayToIsoDate(startDay + idx * 7),
    weekEnd: epochDayToIsoDate(startDay + idx * 7 + 6),
    currentReviews: 0,
    proposedReviews: 0,
  }));
  const counts = { approvedToReview: 0, approvedToBlocked: 0, reviewToApproved: 0, reviewToBlocked: 0 };
  let affectedSpendUsdCents = 0;
  const affectedEmployees = new Set<string>();
  const evaluated: EvaluatedTransaction[] = [];

  for (const raw of transactions) {
    const txDay = isoDateToEpochDay(raw.localDate);
    if (txDay < startDay || txDay > endDay) continue;
    const item = evaluateSingleTransaction(raw, currentPolicy, proposal);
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

  return buildAggregatedResult(
    startDay,
    endDay,
    weeksCount,
    buckets,
    evaluated,
    counts,
    affectedEmployees.size,
    affectedSpendUsdCents,
  );
}

function buildAggregatedResult(
  startDay: number,
  endDay: number,
  weeksCount: number,
  buckets: readonly {
    weekIndex: number;
    weekStart: string;
    weekEnd: string;
    currentReviews: number;
    proposedReviews: number;
  }[],
  evaluated: readonly EvaluatedTransaction[],
  transitions: SimulationSummary['transitions'],
  affectedEmployees: number,
  affectedSpendUsdCents: number,
): AggregatedPeriodResult {
  const changedDecisions =
    transitions.approvedToReview +
    transitions.approvedToBlocked +
    transitions.reviewToApproved +
    transitions.reviewToBlocked;
  const newReviews = transitions.approvedToReview;
  const removedReviews = transitions.reviewToApproved + transitions.reviewToBlocked;
  const newBlocks = transitions.approvedToBlocked + transitions.reviewToBlocked;
  const netReviewChange = newReviews - removedReviews;
  const rawDelta = Number((netReviewChange / weeksCount).toFixed(1));
  const weeklySeries: WeeklyPoint[] = buckets.map((b) => ({
    ...b,
    netDelta: b.proposedReviews - b.currentReviews,
  }));

  return {
    periodStart: epochDayToIsoDate(startDay),
    periodEnd: epochDayToIsoDate(endDay),
    evaluated,
    weeklySeries,
    summary: {
      transitions,
      changedDecisions,
      newReviews,
      removedReviews,
      newBlocks,
      netReviewChange,
      weeklyReviewDelta: rawDelta === 0 ? 0 : rawDelta,
      affectedEmployees,
      affectedSpendUsdCents,
      totalTransactionsInPeriod: evaluated.length,
    },
  };
}

export interface TableQueryOptions {
  readonly view?: TableView;
  readonly proposedStatus?: DecisionStatus;
  readonly search?: string;
}

export function queryEvaluatedTransactions(
  evaluated: readonly EvaluatedTransaction[],
  options: TableQueryOptions,
): EvaluatedTransaction[] {
  const view = options.view ?? 'changed';
  const needle = (options.search ?? '').trim().toLowerCase();
  const filtered = evaluated.filter((item) => {
    if (view === 'changed' && !item.changed) return false;
    if (options.proposedStatus && item.proposed.status !== options.proposedStatus) return false;
    if (needle.length > 0) {
      const matches =
        item.id.toLowerCase().includes(needle) ||
        item.merchant.toLowerCase().includes(needle) ||
        item.employeeName.toLowerCase().includes(needle);
      if (!matches) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    if (a.localDate !== b.localDate) return a.localDate > b.localDate ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
