import { describe, expect, it } from 'vitest';
import {
  convertToUsdCents,
  evaluatePurchase,
  isWeekendLocalDate,
} from '../../src/domain/evaluate.js';
import { DEMO_PROPOSAL, type PolicyRules } from '../../src/shared/contract.js';
import { CURRENT_POLICY } from '../../src/server/data.js';

describe('convertToUsdCents (R9)', () => {
  it('returns USD minor units untouched without conversion', () => {
    // USD skips FX math: 28,000 cents ($280.00) -> 28,000 cents regardless of rate parameter.
    expect(convertToUsdCents(28_000, 'USD', 999_999)).toBe(28_000);
  });

  it('rounds exact half-cent up for BRL and truncates below half-cent', () => {
    // BRL exact half-cent:
    // amountMinor = 100 (R$ 1.00), rate = 185,000 ($0.185000 / BRL).
    // 100 * 185,000 = 18,500,000 (= 18.5 USD cents).
    // floor((18,500,000 + 500,000) / 1,000,000) = floor(19,000,000 / 1,000,000) = 19 cents.
    expect(convertToUsdCents(100, 'BRL', 185_000)).toBe(19);

    // Just below half-cent:
    // 100 * 184,999 = 18,499,900 (= 18.4999 USD cents).
    // floor((18,499,900 + 500,000) / 1,000,000) = floor(18,999,900 / 1,000,000) = 18 cents.
    expect(convertToUsdCents(100, 'BRL', 184_999)).toBe(18);
  });

  it('rounds exact half-cent up for MXN', () => {
    // MXN exact half-cent:
    // amountMinor = 250 (MX$ 2.50), rate = 50,000 ($0.050000 / MXN).
    // 250 * 50,000 = 12,500,000 (= 12.5 USD cents).
    // floor((12,500,000 + 500,000) / 1,000,000) = floor(13,000,000 / 1,000,000) = 13 cents.
    expect(convertToUsdCents(250, 'MXN', 50_000)).toBe(13);
  });
});

describe('evaluatePurchase thresholds, precedence, and converted boundary (R3-R6)', () => {
  it('enforces strict > comparison at auto-approval limit ($500.00 vs $500.01)', () => {
    // $500.00 = 50,000 cents; limit = 50,000 cents -> 50,000 > 50,000 is false -> Approved.
    expect(
      evaluatePurchase(
        { usdCents: 50_000, hasReceipt: true, localDate: '2026-12-08', category: 'travel' },
        CURRENT_POLICY,
      ),
    ).toEqual({ status: 'Approved', reasons: [] });

    // $500.01 = 50,001 cents; limit = 50,000 cents -> 50,001 > 50,000 is true -> Review.
    expect(
      evaluatePurchase(
        { usdCents: 50_001, hasReceipt: true, localDate: '2026-12-08', category: 'travel' },
        CURRENT_POLICY,
      ),
    ).toEqual({ status: 'Review', reasons: ['OVER_LIMIT'] });
  });

  it('enforces strict > comparison at receipt threshold ($100.00 vs $100.01 without receipt)', () => {
    // $100.00 = 10,000 cents without receipt; threshold = 10,000 -> 10,000 > 10,000 is false -> Approved.
    expect(
      evaluatePurchase(
        { usdCents: 10_000, hasReceipt: false, localDate: '2026-12-08', category: 'meals' },
        CURRENT_POLICY,
      ),
    ).toEqual({ status: 'Approved', reasons: [] });

    // $100.01 = 10,001 cents without receipt -> 10,001 > 10,000 is true -> Review.
    expect(
      evaluatePurchase(
        { usdCents: 10_001, hasReceipt: false, localDate: '2026-12-08', category: 'meals' },
        CURRENT_POLICY,
      ),
    ).toEqual({ status: 'Review', reasons: ['MISSING_RECEIPT'] });

    // $150.00 = 15,000 cents WITH receipt -> receipt present so MISSING_RECEIPT does not fire -> Approved.
    expect(
      evaluatePurchase(
        { usdCents: 15_000, hasReceipt: true, localDate: '2026-12-08', category: 'meals' },
        CURRENT_POLICY,
      ),
    ).toEqual({ status: 'Approved', reasons: [] });
  });

  it('compares once-rounded converted USD cents against the limit (R3 + R9)', () => {
    const limit200Policy: PolicyRules = {
      ...CURRENT_POLICY,
      autoApprovalLimitCents: 20_000, // $200.00
    };
    // BRL 1,000.02 -> amountMinor = 100,002 at rate = 200,000 ($0.200000 / BRL).
    // Raw product = 20,000,400,000 (= 20,000.4 USD cents, above 20,000 before rounding).
    // Rounded once: floor((20,000,400,000 + 500,000) / 1,000,000) = 20,000 cents === limit -> Approved.
    const roundedEqual = convertToUsdCents(100_002, 'BRL', 200_000);
    expect(roundedEqual).toBe(20_000);
    expect(
      evaluatePurchase(
        { usdCents: roundedEqual, hasReceipt: true, localDate: '2026-12-08', category: 'software' },
        limit200Policy,
      ),
    ).toEqual({ status: 'Approved', reasons: [] });

    // BRL 1,000.03 -> amountMinor = 100,003 at rate = 200,000.
    // Raw product = 20,000,600,000 (= 20,000.6 USD cents) -> rounds to 20,001 cents > 20,000 -> Review.
    const roundedAbove = convertToUsdCents(100_003, 'BRL', 200_000);
    expect(roundedAbove).toBe(20_001);
    expect(
      evaluatePurchase(
        { usdCents: roundedAbove, hasReceipt: true, localDate: '2026-12-08', category: 'software' },
        limit200Policy,
      ),
    ).toEqual({ status: 'Review', reasons: ['OVER_LIMIT'] });
  });

  it('flags Saturday and Sunday local dates only when flagWeekend is enabled', () => {
    // 2026-12-11 is Friday, 2026-12-12 is Saturday, 2026-12-13 is Sunday, 2026-12-07 is Monday.
    expect(isWeekendLocalDate('2026-12-07')).toBe(false);
    expect(isWeekendLocalDate('2026-12-11')).toBe(false);
    expect(isWeekendLocalDate('2026-12-12')).toBe(true);
    expect(isWeekendLocalDate('2026-12-13')).toBe(true);

    const weekendPolicy: PolicyRules = { ...CURRENT_POLICY, flagWeekend: true };

    expect(
      evaluatePurchase(
        { usdCents: 4_000, hasReceipt: true, localDate: '2026-12-12', category: 'meals' },
        CURRENT_POLICY,
      ),
    ).toEqual({ status: 'Approved', reasons: [] });

    expect(
      evaluatePurchase(
        { usdCents: 4_000, hasReceipt: true, localDate: '2026-12-12', category: 'meals' },
        weekendPolicy,
      ),
    ).toEqual({ status: 'Review', reasons: ['WEEKEND_PURCHASE'] });

    expect(
      evaluatePurchase(
        { usdCents: 4_000, hasReceipt: true, localDate: '2026-12-13', category: 'meals' },
        weekendPolicy,
      ),
    ).toEqual({ status: 'Review', reasons: ['WEEKEND_PURCHASE'] });
  });

  it('gives Blocked precedence over Review while preserving all triggered reasons (R5 + R6)', () => {
    // $600.00 (60,000 > 25,000), no receipt (60,000 > 5,000), Saturday 2026-12-12, gambling category.
    // All 4 reasons fire; status must be Blocked (not Review) and list all 4 reasons.
    const result = evaluatePurchase(
      { usdCents: 60_000, hasReceipt: false, localDate: '2026-12-12', category: 'gambling' },
      DEMO_PROPOSAL,
    );
    expect(result).toEqual({
      status: 'Blocked',
      reasons: ['OVER_LIMIT', 'MISSING_RECEIPT', 'WEEKEND_PURCHASE', 'GAMBLING_BLOCKED'],
    });
  });
});
