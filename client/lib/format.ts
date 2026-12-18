import type { Currency, PeriodWeeks, PolicyRules, RuleReason } from '../../shared/contract.js';

export const REASON_LABELS: Readonly<Record<RuleReason, string>> = {
  OVER_LIMIT: 'Exceeds auto-approval limit',
  MISSING_RECEIPT: 'Missing receipt above threshold',
  WEEKEND_PURCHASE: 'Weekend purchase',
  GAMBLING_BLOCKED: 'Gambling category blocked',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function policiesEqual(a: PolicyRules, b: PolicyRules): boolean {
  return (
    a.autoApprovalLimitCents === b.autoApprovalLimitCents &&
    a.receiptThresholdCents === b.receiptThresholdCents &&
    a.flagWeekend === b.flagWeekend &&
    a.blockGambling === b.blockGambling
  );
}

// Formats integer USD cents without floating-point division so R9 values never re-round.
export function formatUsdCents(cents: number, omitZeroCents = false): string {
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const remainder = abs % 100;
  const wholeFormatted = dollars.toLocaleString('en-US');
  const sign = negative ? '−' : '';
  if (omitZeroCents && remainder === 0) {
    return `${sign}$${wholeFormatted}`;
  }
  return `${sign}$${wholeFormatted}.${String(remainder).padStart(2, '0')}`;
}

export function formatLocalMinor(amountMinor: number, currency: Currency): string {
  const major = Math.floor(amountMinor / 100).toLocaleString('en-US');
  const minor = String(amountMinor % 100).padStart(2, '0');
  const prefix = currency === 'USD' ? 'US$' : currency === 'BRL' ? 'R$' : 'MX$';
  return `${prefix} ${major}.${minor} (${currency})`;
}

export function formatFxRate(fxRateMicros: number, currency: Currency, fxMonth: string): string {
  if (currency === 'USD') {
    return '1.000000 (USD — no conversion applied)';
  }
  const whole = Math.floor(fxRateMicros / 1_000_000);
  const frac = String(fxRateMicros % 1_000_000).padStart(6, '0');
  return `1 ${currency} = ${whole}.${frac} USD (${fxMonth} table)`;
}

export function formatSignedInt(value: number): string {
  if (value > 0) return `+${value.toLocaleString('en-US')}`;
  if (value < 0) return `−${Math.abs(value).toLocaleString('en-US')}`;
  return '0';
}

export function formatHeadlineIndicator(
  netReviewChange: number,
  periodWeeks: PeriodWeeks,
): { readonly label: string; readonly value: string } {
  const absWeekly = (Math.abs(netReviewChange) / periodWeeks).toFixed(1);
  if (netReviewChange > 0) {
    return {
      label: 'Additional reviews per week',
      value: `+${absWeekly} per week (+${netReviewChange.toLocaleString('en-US')} over ${periodWeeks} weeks)`,
    };
  }
  if (netReviewChange < 0) {
    return {
      label: 'Fewer reviews per week',
      value: `−${absWeekly} per week (−${Math.abs(netReviewChange).toLocaleString('en-US')} over ${periodWeeks} weeks)`,
    };
  }
  return {
    label: 'No change in weekly reviews',
    value: `0.0 per week (0 over ${periodWeeks} weeks)`,
  };
}

export function formatWeekday(localDate: string): string {
  const y = Number(localDate.slice(0, 4));
  const m = Number(localDate.slice(5, 7));
  const d = Number(localDate.slice(8, 10));
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return WEEKDAYS[day] ?? '';
}
