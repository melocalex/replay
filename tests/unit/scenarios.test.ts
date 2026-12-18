import { describe, expect, it } from 'vitest';
import {
  deleteSavedScenario,
  readSavedScenarios,
  SCENARIOS_STORAGE_KEY,
  type StorageLike,
  saveNewScenario,
} from '../../src/client/scenarios.js';
import { DEMO_PROPOSAL } from '../../src/shared/contract.js';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('saved scenarios localStorage validation (Section 8 Optional 5)', () => {
  it('saves rules, period, and dataVersion without results, and deletes cleanly', () => {
    const storage = createMemoryStorage();
    const afterSave = saveNewScenario(storage, {
      name: 'Limit $200 Check',
      dataVersion: '2026.24w.v1',
      periodWeeks: 12,
      proposal: { ...DEMO_PROPOSAL, autoApprovalLimitCents: 20_000 },
    });

    expect(afterSave.length).toBe(1);
    const first = afterSave[0];
    expect(first?.valid).toBe(true);
    if (!first?.valid) throw new Error('Expected valid saved scenario');
    expect(first.record.name).toBe('Limit $200 Check');
    expect(first.record.proposal.autoApprovalLimitCents).toBe(20_000);

    // Raw stored JSON must never contain simulation results
    const raw = storage.getItem(SCENARIOS_STORAGE_KEY) ?? '';
    expect(raw).not.toContain('summary');
    expect(raw).not.toContain('weeklySeries');

    const afterDelete = deleteSavedScenario(storage, first.id);
    expect(afterDelete).toEqual([]);
  });

  it('flags invalid or tampered entries so they cannot be loaded and can be deleted', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      SCENARIOS_STORAGE_KEY,
      JSON.stringify([
        // Invalid off-step slider ($225 = 22,500 cents)
        {
          id: 'bad-step',
          name: 'Tampered Step',
          savedAt: '2026-12-13',
          dataVersion: '2026.24w.v1',
          periodWeeks: 12,
          proposal: { ...DEMO_PROPOSAL, autoApprovalLimitCents: 22_500 },
        },
        // Invalid injected results key
        {
          id: 'bad-results',
          name: 'Cached Results Attempt',
          savedAt: '2026-12-13',
          dataVersion: '2026.24w.v1',
          periodWeeks: 12,
          proposal: DEMO_PROPOSAL,
          summary: { changedDecisions: 999 },
        },
        // Valid older dataVersion entry
        {
          id: 'valid-old-version',
          name: 'Legacy Quarter Rules',
          savedAt: '2026-10-01',
          dataVersion: '2026.12w.v0',
          periodWeeks: 24,
          proposal: DEMO_PROPOSAL,
        },
      ]),
    );

    const entries = readSavedScenarios(storage);
    expect(entries.length).toBe(3);
    expect(entries[0]?.valid).toBe(false);
    expect(entries[1]?.valid).toBe(false);
    expect(entries[2]?.valid).toBe(true);

    const afterDeletingInvalid = deleteSavedScenario(storage, 'bad-step');
    expect(afterDeletingInvalid.length).toBe(2);
    const afterDeletingSecond = deleteSavedScenario(storage, 'bad-results');
    expect(afterDeletingSecond.length).toBe(1);
    expect(afterDeletingSecond[0]?.valid).toBe(true);
  });
});
