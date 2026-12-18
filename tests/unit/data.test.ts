import { describe, expect, it } from 'vitest';
import { aggregatePeriod, queryEvaluatedTransactions } from '../../src/domain/aggregate.js';
import { evaluatePurchase, isWeekendLocalDate } from '../../src/domain/evaluate.js';
import { DEMO_PROPOSAL, type PolicyRules } from '../../src/shared/contract.js';
import {
  CURRENT_POLICY,
  REFERENCE_END_DATE,
  TRANSACTIONS,
} from '../../src/server/data.js';

describe('production synthetic dataset and 4 demo purchases (Section 4 & Section 6)', () => {
  it('spans 24 complete Monday-to-Sunday weeks across US, BR, and MX with thousands of rows', () => {
    // 24 weeks * 100 purchases/week = 2,400 purchases
    expect(TRANSACTIONS.length).toBe(2_400);

    const countries = new Set(TRANSACTIONS.map((tx) => tx.country));
    const currencies = new Set(TRANSACTIONS.map((tx) => tx.currency));
    expect(countries).toEqual(new Set(['US', 'BR', 'MX']));
    expect(currencies).toEqual(new Set(['USD', 'BRL', 'MXN']));

    const full24 = aggregatePeriod(
      TRANSACTIONS,
      CURRENT_POLICY,
      DEMO_PROPOSAL,
      REFERENCE_END_DATE,
      24,
    );
    // 24 weeks ending Sunday 2026-12-13 starts Monday 2026-06-29 (168 days inclusive).
    expect(full24.periodStart).toBe('2026-06-29');
    expect(full24.periodEnd).toBe('2026-12-13');
    expect(full24.weeklySeries.length).toBe(24);
    expect(full24.summary.totalTransactionsInPeriod).toBe(2_400);
  });

  it('contains the 4 demo purchases in week 24 matching all 4 policy columns from Section 4', () => {
    const limit200Only: PolicyRules = { ...CURRENT_POLICY, autoApprovalLimitCents: 20_000 };
    const limit300Only: PolicyRules = { ...CURRENT_POLICY, autoApprovalLimitCents: 30_000 };

    const result12 = aggregatePeriod(
      TRANSACTIONS,
      CURRENT_POLICY,
      DEMO_PROPOSAL,
      REFERENCE_END_DATE,
      12,
    );
    const northstarRows = queryEvaluatedTransactions(result12.evaluated, {
      view: 'all',
      search: 'northstar',
    });

    // Searching "northstar" in "All transactions" returns exactly the 4 demo rows.
    expect(northstarRows.length).toBe(4);
    for (const tx of northstarRows) {
      expect(tx.currency).toBe('USD');
      expect(tx.hasReceipt).toBe(true);
      expect(tx.localDate >= '2026-12-07' && tx.localDate <= '2026-12-11').toBe(true);
      expect(isWeekendLocalDate(tx.localDate)).toBe(false);
    }

    const byId = new Map(northstarRows.map((tx) => [tx.id, tx]));
    const tx280 = byId.get('TX-DEMO-01');
    const tx700 = byId.get('TX-DEMO-02');
    const tx150 = byId.get('TX-DEMO-03');
    const tx650 = byId.get('TX-DEMO-04');
    if (!tx280 || !tx700 || !tx150 || !tx650) {
      throw new Error('Expected all four demo purchases in search results');
    }

    // TX-DEMO-01: $280.00 (28,000c), Tuesday 2026-12-08 (UTC day 2 === Tuesday)
    expect(tx280.usdCents).toBe(28_000);
    expect(new Date(Date.UTC(2026, 11, 8)).getUTCDay()).toBe(2);
    expect(evaluatePurchase(tx280, CURRENT_POLICY).status).toBe('Approved');
    expect(evaluatePurchase(tx280, limit200Only).status).toBe('Review');
    expect(evaluatePurchase(tx280, limit300Only).status).toBe('Approved');
    expect(evaluatePurchase(tx280, DEMO_PROPOSAL).status).toBe('Review');

    // TX-DEMO-02: $700.00 (70,000c), same merchant -> Review under all 4 columns
    expect(tx700.usdCents).toBe(70_000);
    expect(tx700.merchant).toBe(tx280.merchant);
    expect(evaluatePurchase(tx700, CURRENT_POLICY).status).toBe('Review');
    expect(evaluatePurchase(tx700, limit200Only).status).toBe('Review');
    expect(evaluatePurchase(tx700, limit300Only).status).toBe('Review');
    expect(evaluatePurchase(tx700, DEMO_PROPOSAL).status).toBe('Review');

    // TX-DEMO-03: $150.00 (15,000c), same merchant -> Approved under all 4 columns
    expect(tx150.usdCents).toBe(15_000);
    expect(tx150.merchant).toBe(tx280.merchant);
    expect(evaluatePurchase(tx150, CURRENT_POLICY).status).toBe('Approved');
    expect(evaluatePurchase(tx150, limit200Only).status).toBe('Approved');
    expect(evaluatePurchase(tx150, limit300Only).status).toBe('Approved');
    expect(evaluatePurchase(tx150, DEMO_PROPOSAL).status).toBe('Approved');

    // TX-DEMO-04: $650.00 (65,000c), gambling merchant -> Review on first 3, Blocked with 2 reasons on Demo
    expect(tx650.usdCents).toBe(65_000);
    expect(tx650.category).toBe('gambling');
    expect(evaluatePurchase(tx650, CURRENT_POLICY).status).toBe('Review');
    expect(evaluatePurchase(tx650, limit200Only).status).toBe('Review');
    expect(evaluatePurchase(tx650, limit300Only).status).toBe('Review');
    expect(evaluatePurchase(tx650, DEMO_PROPOSAL)).toEqual({
      status: 'Blocked',
      reasons: ['OVER_LIMIT', 'GAMBLING_BLOCKED'],
    });
  });

  it('exhibits at least one case of every R8 transition across policy variations', () => {
    // Tightening + gambling block covers Approved -> Review, Approved -> Blocked, and Review -> Blocked.
    const tightened = aggregatePeriod(
      TRANSACTIONS,
      CURRENT_POLICY,
      DEMO_PROPOSAL,
      REFERENCE_END_DATE,
      24,
    );
    expect(tightened.summary.transitions.approvedToReview).toBeGreaterThan(0);
    expect(tightened.summary.transitions.approvedToBlocked).toBeGreaterThan(0);
    expect(tightened.summary.transitions.reviewToBlocked).toBeGreaterThan(0);

    // Relaxing limit to $800 and receipt threshold to $200 covers Review -> Approved.
    const relaxedProposal: PolicyRules = {
      autoApprovalLimitCents: 80_000,
      receiptThresholdCents: 20_000,
      flagWeekend: false,
      blockGambling: false,
    };
    const relaxed = aggregatePeriod(
      TRANSACTIONS,
      CURRENT_POLICY,
      relaxedProposal,
      REFERENCE_END_DATE,
      24,
    );
    expect(relaxed.summary.transitions.reviewToApproved).toBeGreaterThan(0);
  });
});
