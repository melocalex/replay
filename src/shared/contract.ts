export type Currency = 'USD' | 'BRL' | 'MXN';
export type Country = 'US' | 'BR' | 'MX';
export type Category = 'travel' | 'software' | 'meals' | 'supplies' | 'lodging' | 'gambling';
export type DecisionStatus = 'Approved' | 'Review' | 'Blocked';
export type RuleReason =
  | 'OVER_LIMIT'
  | 'MISSING_RECEIPT'
  | 'WEEKEND_PURCHASE'
  | 'GAMBLING_BLOCKED';

export interface PolicyRules {
  readonly autoApprovalLimitCents: number;
  readonly receiptThresholdCents: number;
  readonly flagWeekend: boolean;
  readonly blockGambling: boolean;
}

export const LIMIT_RANGE = {
  minCents: 0,
  maxCents: 100_000,
  stepCents: 5_000,
} as const;

export const RECEIPT_RANGE = {
  minCents: 0,
  maxCents: 20_000,
  stepCents: 1_000,
} as const;

export const DEMO_PROPOSAL: PolicyRules = {
  autoApprovalLimitCents: 25_000,
  receiptThresholdCents: 5_000,
  flagWeekend: true,
  blockGambling: true,
};

export const PERIOD_OPTIONS = [4, 12, 24] as const;
export type PeriodWeeks = (typeof PERIOD_OPTIONS)[number];

export const TABLE_VIEWS = ['changed', 'all'] as const;
export type TableView = (typeof TABLE_VIEWS)[number];

export const DECISION_STATUSES = ['Approved', 'Review', 'Blocked'] as const;

export const MAX_SEARCH_LENGTH = 64;
export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;
export const MAX_BODY_BYTES = 10_240;

export interface RawTransaction {
  readonly id: string;
  readonly localDate: string;
  readonly merchant: string;
  readonly category: Category;
  readonly currency: Currency;
  readonly amountMinor: number;
  readonly fxRateMicros: number;
  readonly fxMonth: string;
  readonly hasReceipt: boolean;
  readonly employeeId: string;
  readonly employeeName: string;
  readonly team: string;
  readonly country: Country;
}

export interface PolicyEvaluation {
  readonly status: DecisionStatus;
  readonly reasons: readonly RuleReason[];
}

export interface EvaluatedTransaction extends RawTransaction {
  readonly usdCents: number;
  readonly current: PolicyEvaluation;
  readonly proposed: PolicyEvaluation;
  readonly changed: boolean;
}

export interface TransitionCounts {
  readonly approvedToReview: number;
  readonly approvedToBlocked: number;
  readonly reviewToApproved: number;
  readonly reviewToBlocked: number;
}

export interface SimulationSummary {
  readonly transitions: TransitionCounts;
  readonly changedDecisions: number;
  readonly newReviews: number;
  readonly removedReviews: number;
  readonly newBlocks: number;
  readonly netReviewChange: number;
  readonly weeklyReviewDelta: number;
  readonly affectedEmployees: number;
  readonly affectedSpendUsdCents: number;
  readonly totalTransactionsInPeriod: number;
}

export interface WeeklyPoint {
  readonly weekIndex: number;
  readonly weekStart: string;
  readonly weekEnd: string;
  readonly currentReviews: number;
  readonly proposedReviews: number;
  readonly netDelta: number;
}

export interface ExportRequest {
  readonly proposal: PolicyRules;
  readonly periodWeeks: PeriodWeeks;
  readonly view?: TableView;
  readonly proposedStatus?: DecisionStatus;
  readonly search?: string;
}

export interface SimulateRequest extends ExportRequest {
  readonly page?: number;
  readonly pageSize?: number;
}

export interface SimulateResponse {
  readonly dataVersion: string;
  readonly referenceEndDate: string;
  readonly periodWeeks: PeriodWeeks;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly currentPolicy: PolicyRules;
  readonly proposal: PolicyRules;
  readonly summary: SimulationSummary;
  readonly weeklySeries: readonly WeeklyPoint[];
  readonly totalFiltered: number;
  readonly page: number;
  readonly pageSize: number;
  readonly items: readonly EvaluatedTransaction[];
}

export interface HealthResponse {
  readonly status: 'ok';
  readonly dataVersion: string;
  readonly buildId: string;
}

export interface ApiErrorResponse {
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly details: unknown;
  };
}
