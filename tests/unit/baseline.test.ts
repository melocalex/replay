import { describe, expect, it } from 'vitest';
import { DEMO_PROPOSAL } from '../../src/shared/contract.js';

describe('contract baseline', () => {
  it('exposes the demo proposal constants in USD cents', () => {
    // $250.00 * 100 = 25,000 cents; $50.00 * 100 = 5,000 cents
    expect(DEMO_PROPOSAL.autoApprovalLimitCents).toBe(25_000);
    expect(DEMO_PROPOSAL.receiptThresholdCents).toBe(5_000);
    expect(DEMO_PROPOSAL.flagWeekend).toBe(true);
    expect(DEMO_PROPOSAL.blockGambling).toBe(true);
  });
});
