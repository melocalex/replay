import type {
  Category,
  Currency,
  PolicyEvaluation,
  PolicyRules,
  RuleReason,
} from '../../shared/contract.js';

export interface PurchaseRuleInput {
  readonly usdCents: number;
  readonly hasReceipt: boolean;
  readonly localDate: string;
  readonly category: Category;
}

// R9: USD skips conversion. Foreign amounts convert once with integer half-cent-up rounding:
// floor((amountMinor * fxRateMicros + 500_000) / 1_000_000), using BigInt to avoid float drift.
export function convertToUsdCents(
  amountMinor: number,
  currency: Currency,
  fxRateMicros: number,
): number {
  if (currency === 'USD') return amountMinor;
  return Number((BigInt(amountMinor) * BigInt(fxRateMicros) + 500_000n) / 1_000_000n);
}

// UTC calendar math keeps weekday independent of server timezone and system clock.
export function isWeekendLocalDate(localDate: string): boolean {
  const y = Number(localDate.slice(0, 4));
  const m = Number(localDate.slice(5, 7));
  const d = Number(localDate.slice(8, 10));
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 || day === 6;
}

// R3-R6: Strict > comparisons on rounded USD cents. Blocked overrides Review; keep all reasons.
export function evaluatePurchase(
  purchase: PurchaseRuleInput,
  policy: PolicyRules,
): PolicyEvaluation {
  const reasons: RuleReason[] = [];
  if (purchase.usdCents > policy.autoApprovalLimitCents) reasons.push('OVER_LIMIT');
  if (!purchase.hasReceipt && purchase.usdCents > policy.receiptThresholdCents) {
    reasons.push('MISSING_RECEIPT');
  }
  if (policy.flagWeekend && isWeekendLocalDate(purchase.localDate)) {
    reasons.push('WEEKEND_PURCHASE');
  }
  const blocked = policy.blockGambling && purchase.category === 'gambling';
  if (blocked) reasons.push('GAMBLING_BLOCKED');
  return { status: blocked ? 'Blocked' : reasons.length > 0 ? 'Review' : 'Approved', reasons };
}
