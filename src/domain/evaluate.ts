import type {
  Category,
  Currency,
  PolicyEvaluation,
  PolicyRules,
  RuleReason,
} from '../shared/contract.js';

export interface PurchaseRuleInput {
  readonly usdCents: number;
  readonly hasReceipt: boolean;
  readonly localDate: string;
  readonly category: Category;
}

// R9: USD purchases skip conversion. Foreign amounts convert once via integer
// half-cent-up rounding: floor((amountMinor * fxRateMicros + 500_000) / 1_000_000).
// BigInt avoids IEEE-754 precision loss on large minor-unit products; for non-negative
// amounts and positive rates, truncating integer division equals mathematical floor.
export function convertToUsdCents(
  amountMinor: number,
  currency: Currency,
  fxRateMicros: number,
): number {
  if (currency === 'USD') {
    return amountMinor;
  }
  const numerator = BigInt(amountMinor) * BigInt(fxRateMicros) + 500_000n;
  return Number(numerator / 1_000_000n);
}

// Parses YYYY-MM-DD in UTC calendar math so weekday never depends on server timezone or clock.
export function isWeekendLocalDate(localDate: string): boolean {
  const year = Number(localDate.slice(0, 4));
  const month = Number(localDate.slice(5, 7));
  const day = Number(localDate.slice(8, 10));
  const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return dayOfWeek === 0 || dayOfWeek === 6;
}

// R3-R6: Strict > comparisons on rounded USD cents. All triggered reasons are kept,
// and Blocked takes precedence over Review when gambling block triggers.
export function evaluatePurchase(
  purchase: PurchaseRuleInput,
  policy: PolicyRules,
): PolicyEvaluation {
  const reasons: RuleReason[] = [];
  if (purchase.usdCents > policy.autoApprovalLimitCents) {
    reasons.push('OVER_LIMIT');
  }
  if (!purchase.hasReceipt && purchase.usdCents > policy.receiptThresholdCents) {
    reasons.push('MISSING_RECEIPT');
  }
  if (policy.flagWeekend && isWeekendLocalDate(purchase.localDate)) {
    reasons.push('WEEKEND_PURCHASE');
  }
  const isGamblingBlocked = policy.blockGambling && purchase.category === 'gambling';
  if (isGamblingBlocked) {
    reasons.push('GAMBLING_BLOCKED');
  }
  const status = isGamblingBlocked ? 'Blocked' : reasons.length > 0 ? 'Review' : 'Approved';
  return { status, reasons };
}
