import { afterEach, describe, expect, it, vi } from 'vitest';
import { aggregatePeriod } from '../../src/domain/aggregate.js';
import type { PolicyRules, RawTransaction } from '../../src/shared/contract.js';
import { CURRENT_POLICY } from '../../src/server/data.js';

// Hand-crafted 2-week fixture ending Sunday 2026-12-13:
// Week 1: Mon 2026-11-30 .. Sun 2026-12-06
// Week 2: Mon 2026-12-07 .. Sun 2026-12-13
// Baseline policy (CURRENT_POLICY): limit $500 (50,000), receipt > $100 (10,000), weekend off, gambling off.
// Test proposal (MIXED_PROPOSAL): limit $600 (60,000), receipt > $50 (5,000), weekend on, gambling on.
const MIXED_PROPOSAL: PolicyRules = {
  autoApprovalLimitCents: 60_000,
  receiptThresholdCents: 5_000,
  flagWeekend: true,
  blockGambling: true,
};

const TWO_WEEK_FIXTURE: readonly RawTransaction[] = [
  // 1. Week 1: $80.00 (8,000c) USD, no receipt, Tue -> Current: Approved (8,000 <= 10,000); Proposed: Review (8,000 > 5,000 MISSING_RECEIPT).
  // Transition: Approved -> Review (+1 changed, EMP-A, +8,000c).
  {
    id: 'T-01',
    localDate: '2026-12-01',
    merchant: 'Cafe One',
    category: 'meals',
    currency: 'USD',
    amountMinor: 8_000,
    fxRateMicros: 1_000_000,
    fxMonth: '2026-12',
    hasReceipt: false,
    employeeId: 'EMP-A',
    employeeName: 'Alice Test',
    team: 'Sales',
    country: 'US',
  },
  // 2. Week 1: $200.00 (20,000c) USD, receipt, Wed, gambling -> Current: Approved; Proposed: Blocked (GAMBLING_BLOCKED).
  // Transition: Approved -> Blocked (+1 changed, EMP-B, +20,000c).
  {
    id: 'T-02',
    localDate: '2026-12-02',
    merchant: 'Slots Club',
    category: 'gambling',
    currency: 'USD',
    amountMinor: 20_000,
    fxRateMicros: 1_000_000,
    fxMonth: '2026-12',
    hasReceipt: true,
    employeeId: 'EMP-B',
    employeeName: 'Bob Test',
    team: 'Sales',
    country: 'US',
  },
  // 3. Week 1: $550.00 (55,000c) USD, receipt, Thu -> Current: Review (55,000 > 50,000); Proposed: Approved (55,000 <= 60,000).
  // Transition: Review -> Approved (+1 changed, EMP-A again -> deduplicated employee!, +55,000c).
  {
    id: 'T-03',
    localDate: '2026-12-03',
    merchant: 'Air Ticket',
    category: 'travel',
    currency: 'USD',
    amountMinor: 55_000,
    fxRateMicros: 1_000_000,
    fxMonth: '2026-12',
    hasReceipt: true,
    employeeId: 'EMP-A',
    employeeName: 'Alice Test',
    team: 'Sales',
    country: 'US',
  },
  // 4. Week 1: $700.00 (70,000c) USD, receipt, Fri, gambling -> Current: Review (70,000 > 50,000); Proposed: Blocked (OVER_LIMIT + GAMBLING_BLOCKED).
  // Transition: Review -> Blocked (+1 changed, EMP-C, +70,000c).
  {
    id: 'T-04',
    localDate: '2026-12-04',
    merchant: 'Arena Bet',
    category: 'gambling',
    currency: 'USD',
    amountMinor: 70_000,
    fxRateMicros: 1_000_000,
    fxMonth: '2026-12',
    hasReceipt: true,
    employeeId: 'EMP-C',
    employeeName: 'Carla Test',
    team: 'Ops',
    country: 'US',
  },
  // 5. Week 2: BRL 200.00 (20,000 minor) at rate 200,000 -> floor((4,000,000,000 + 500,000)/1,000,000) = 4,000c ($40.00),
  // receipt, Sat 2026-12-12 -> Current: Approved; Proposed: Review (WEEKEND_PURCHASE).
  // Transition: Approved -> Review (+1 changed, EMP-D, +4,000c).
  {
    id: 'T-05',
    localDate: '2026-12-12',
    merchant: 'Weekend Taxi',
    category: 'travel',
    currency: 'BRL',
    amountMinor: 20_000,
    fxRateMicros: 200_000,
    fxMonth: '2026-12',
    hasReceipt: true,
    employeeId: 'EMP-D',
    employeeName: 'Diego Test',
    team: 'Engineering',
    country: 'BR',
  },
  // 6. Week 2: $90.00 (9,000c) USD, no receipt, Sun 2026-12-13 -> Current: Approved; Proposed: Review with TWO reasons (MISSING_RECEIPT + WEEKEND_PURCHASE).
  // R7: multiple reasons still count as 1 changed purchase (+1 changed, EMP-E, +9,000c).
  {
    id: 'T-06',
    localDate: '2026-12-13',
    merchant: 'Sunday Diner',
    category: 'meals',
    currency: 'USD',
    amountMinor: 9_000,
    fxRateMicros: 1_000_000,
    fxMonth: '2026-12',
    hasReceipt: false,
    employeeId: 'EMP-E',
    employeeName: 'Eva Test',
    team: 'Marketing',
    country: 'US',
  },
  // 7. Week 2: $650.00 (65,000c) USD, no receipt, Sat 2026-12-12 ->
  // Current: Review (OVER_LIMIT + MISSING_RECEIPT).
  // Proposed: Review (OVER_LIMIT + MISSING_RECEIPT + WEEKEND_PURCHASE).
  // R7: reasons changed (2 -> 3), status stayed Review -> Review, so changed === false (0 transitions, EMP-F NOT affected!).
  {
    id: 'T-07',
    localDate: '2026-12-12',
    merchant: 'Grand Hotel',
    category: 'lodging',
    currency: 'USD',
    amountMinor: 65_000,
    fxRateMicros: 1_000_000,
    fxMonth: '2026-12',
    hasReceipt: false,
    employeeId: 'EMP-F',
    employeeName: 'Frank Test',
    team: 'Finance',
    country: 'US',
  },
  // 8. Week 2: $30.00 (3,000c) USD, receipt, Mon 2026-12-07 -> Current: Approved; Proposed: Approved (unchanged).
  {
    id: 'T-08',
    localDate: '2026-12-07',
    merchant: 'Pen Supply',
    category: 'supplies',
    currency: 'USD',
    amountMinor: 3_000,
    fxRateMicros: 1_000_000,
    fxMonth: '2026-12',
    hasReceipt: true,
    employeeId: 'EMP-G',
    employeeName: 'Grace Test',
    team: 'Ops',
    country: 'US',
  },
  // 9. Outside 2-week window (2026-11-29 is Sunday before Mon 2026-11-30) -> excluded from 2-week aggregation.
  {
    id: 'T-09',
    localDate: '2026-11-29',
    merchant: 'Old Bet',
    category: 'gambling',
    currency: 'USD',
    amountMinor: 40_000,
    fxRateMicros: 1_000_000,
    fxMonth: '2026-11',
    hasReceipt: true,
    employeeId: 'EMP-Z',
    employeeName: 'Zoe Test',
    team: 'Ops',
    country: 'US',
  },
];

describe('aggregatePeriod over 2-week hand-calculated fixture (R7, R8, R9)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('computes transitions, deduplication, spend, and weekly review series accurately', () => {
    const result = aggregatePeriod(
      TWO_WEEK_FIXTURE,
      CURRENT_POLICY,
      MIXED_PROPOSAL,
      '2026-12-13',
      2,
    );

    expect(result.periodStart).toBe('2026-11-30');
    expect(result.periodEnd).toBe('2026-12-13');
    // T-01..T-08 included (8 transactions); T-09 (2026-11-29) excluded.
    expect(result.summary.totalTransactionsInPeriod).toBe(8);

    // Transitions by hand:
    // Approved -> Review: T-01, T-05, T-06 = 3
    // Approved -> Blocked: T-02 = 1
    // Review -> Approved: T-03 = 1
    // Review -> Blocked: T-04 = 1
    expect(result.summary.transitions).toEqual({
      approvedToReview: 3,
      approvedToBlocked: 1,
      reviewToApproved: 1,
      reviewToBlocked: 1,
    });

    // changedDecisions = 3 + 1 + 1 + 1 = 6 (T-07 changed reasons only -> not counted; T-06 had 2 reasons -> counted once).
    expect(result.summary.changedDecisions).toBe(6);
    // newReviews = Approved -> Review = 3
    expect(result.summary.newReviews).toBe(3);
    // removedReviews = (Review -> Approved: 1) + (Review -> Blocked: 1) = 2
    expect(result.summary.removedReviews).toBe(2);
    // newBlocks = (Approved -> Blocked: 1) + (Review -> Blocked: 1) = 2
    expect(result.summary.newBlocks).toBe(2);
    // netReviewChange = 3 - 2 = +1; weeklyReviewDelta over 2 weeks = 1 / 2 = +0.5
    expect(result.summary.netReviewChange).toBe(1);
    expect(result.summary.weeklyReviewDelta).toBe(0.5);

    // Affected employees: EMP-A (T-01 & T-03 deduplicated), EMP-B, EMP-C, EMP-D, EMP-E = 5 unique employees.
    expect(result.summary.affectedEmployees).toBe(5);
    // Affected spend in USD cents: 8,000 + 20,000 + 55,000 + 70,000 + 4,000 + 9,000 = 166,000 cents ($1,660.00).
    expect(result.summary.affectedSpendUsdCents).toBe(166_000);

    // Weekly series by hand:
    // Week 1 (2026-11-30..2026-12-06):
    //   Current Review: T-03, T-04 = 2
    //   Proposed Review: T-01 = 1 -> netDelta = 1 - 2 = -1
    // Week 2 (2026-12-07..2026-12-13):
    //   Current Review: T-07 = 1
    //   Proposed Review: T-05, T-06, T-07 = 3 -> netDelta = 3 - 1 = +2
    // Sum of weekly netDelta = -1 + 2 = +1 === netReviewChange!
    expect(result.weeklySeries).toEqual([
      {
        weekIndex: 1,
        weekStart: '2026-11-30',
        weekEnd: '2026-12-06',
        currentReviews: 2,
        proposedReviews: 1,
        netDelta: -1,
      },
      {
        weekIndex: 2,
        weekStart: '2026-12-07',
        weekEnd: '2026-12-13',
        currentReviews: 1,
        proposedReviews: 3,
        netDelta: 2,
      },
    ]);
  });

  it('returns zero across all change counters when proposal matches current policy', () => {
    const result = aggregatePeriod(
      TWO_WEEK_FIXTURE,
      CURRENT_POLICY,
      { ...CURRENT_POLICY },
      '2026-12-13',
      2,
    );

    expect(result.summary).toEqual({
      transitions: {
        approvedToReview: 0,
        approvedToBlocked: 0,
        reviewToApproved: 0,
        reviewToBlocked: 0,
      },
      changedDecisions: 0,
      newReviews: 0,
      removedReviews: 0,
      newBlocks: 0,
      netReviewChange: 0,
      weeklyReviewDelta: 0,
      affectedEmployees: 0,
      affectedSpendUsdCents: 0,
      totalTransactionsInPeriod: 8,
    });
    expect(result.weeklySeries.every((w) => w.netDelta === 0)).toBe(true);
  });

  it('produces identical output regardless of simulated system clock date', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2019-03-15T04:12:00Z'));
    const pastRun = aggregatePeriod(
      TWO_WEEK_FIXTURE,
      CURRENT_POLICY,
      MIXED_PROPOSAL,
      '2026-12-13',
      2,
    );

    vi.setSystemTime(new Date('2034-11-02T22:45:00Z'));
    const futureRun = aggregatePeriod(
      TWO_WEEK_FIXTURE,
      CURRENT_POLICY,
      MIXED_PROPOSAL,
      '2026-12-13',
      2,
    );

    expect(futureRun).toEqual(pastRun);
  });
});
