import type { PeriodWeeks, PolicyRules } from '../shared/contract.js';
import { isPeriodWeeks, validatePolicyRules } from '../shared/validate.js';

export const SCENARIOS_STORAGE_KEY = 'replay.savedScenarios.v1';

export interface SavedScenarioRecord {
  readonly id: string;
  readonly name: string;
  readonly savedAt: string;
  readonly dataVersion: string;
  readonly periodWeeks: PeriodWeeks;
  readonly proposal: PolicyRules;
}

export type StoredScenarioEntry =
  | { readonly valid: true; readonly id: string; readonly record: SavedScenarioRecord }
  | { readonly valid: false; readonly id: string; readonly label: string; readonly reason: string };

const RECORD_KEYS = new Set(['id', 'name', 'savedAt', 'dataVersion', 'periodWeeks', 'proposal']);

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function parseEntry(raw: unknown, index: number): StoredScenarioEntry {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { valid: false, id: `invalid-${index}`, label: `Invalid scenario #${index + 1}`, reason: 'Not an object.' };
  }
  const obj = raw as Record<string, unknown>;
  const fallbackId = typeof obj.id === 'string' && obj.id.length > 0 ? obj.id : `invalid-${index}`;
  const fallbackLabel =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 48)
      : `Invalid scenario #${index + 1}`;

  for (const key of Object.keys(obj)) {
    if (!RECORD_KEYS.has(key)) {
      return { valid: false, id: fallbackId, label: fallbackLabel, reason: `Unexpected field "${key}".` };
    }
  }
  if (typeof obj.id !== 'string' || obj.id.trim().length === 0) {
    return { valid: false, id: fallbackId, label: fallbackLabel, reason: 'Missing scenario ID.' };
  }
  if (typeof obj.name !== 'string' || obj.name.trim().length === 0 || obj.name.length > 64) {
    return { valid: false, id: fallbackId, label: fallbackLabel, reason: 'Invalid scenario name.' };
  }
  if (typeof obj.savedAt !== 'string' || obj.savedAt.length === 0) {
    return { valid: false, id: fallbackId, label: fallbackLabel, reason: 'Missing timestamp.' };
  }
  if (typeof obj.dataVersion !== 'string' || obj.dataVersion.trim().length === 0) {
    return { valid: false, id: fallbackId, label: fallbackLabel, reason: 'Missing dataVersion.' };
  }
  if (!isPeriodWeeks(obj.periodWeeks)) {
    return { valid: false, id: fallbackId, label: fallbackLabel, reason: 'Invalid periodWeeks.' };
  }
  const validatedRules = validatePolicyRules(obj.proposal);
  if (!validatedRules.ok) {
    return { valid: false, id: fallbackId, label: fallbackLabel, reason: validatedRules.message };
  }

  return {
    valid: true,
    id: obj.id,
    record: {
      id: obj.id,
      name: obj.name.trim(),
      savedAt: obj.savedAt,
      dataVersion: obj.dataVersion,
      periodWeeks: obj.periodWeeks,
      proposal: validatedRules.value,
    },
  };
}

export function readSavedScenarios(storage: StorageLike): StoredScenarioEntry[] {
  const rawJson = storage.getItem(SCENARIOS_STORAGE_KEY);
  if (!rawJson) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson) as unknown;
  } catch {
    return [{ valid: false, id: '__corrupted_json__', label: 'Corrupted saved data', reason: 'Invalid JSON in browser storage.' }];
  }
  if (!Array.isArray(parsed)) {
    return [{ valid: false, id: '__corrupted_root__', label: 'Corrupted saved data', reason: 'Expected an array of scenarios.' }];
  }
  return parsed.map((item, idx) => parseEntry(item, idx));
}

export function saveNewScenario(
  storage: StorageLike,
  input: {
    readonly name: string;
    readonly dataVersion: string;
    readonly periodWeeks: PeriodWeeks;
    readonly proposal: PolicyRules;
  },
): StoredScenarioEntry[] {
  const existing = readSavedScenarios(storage);
  const validRecords = existing.filter((e): e is Extract<StoredScenarioEntry, { valid: true }> => e.valid).map((e) => e.record);
  const nextRecord: SavedScenarioRecord = {
    id: `scn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: input.name.trim().slice(0, 64),
    savedAt: new Date().toISOString().slice(0, 10),
    dataVersion: input.dataVersion,
    periodWeeks: input.periodWeeks,
    proposal: { ...input.proposal },
  };
  const updated = [nextRecord, ...validRecords];
  storage.setItem(SCENARIOS_STORAGE_KEY, JSON.stringify(updated));
  return readSavedScenarios(storage);
}

export function deleteSavedScenario(storage: StorageLike, idToRemove: string): StoredScenarioEntry[] {
  if (idToRemove === '__corrupted_json__' || idToRemove === '__corrupted_root__') {
    storage.removeItem(SCENARIOS_STORAGE_KEY);
    return [];
  }
  const rawJson = storage.getItem(SCENARIOS_STORAGE_KEY);
  if (!rawJson) return [];
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    if (!Array.isArray(parsed)) {
      storage.removeItem(SCENARIOS_STORAGE_KEY);
      return [];
    }
    const remaining = parsed.filter((item, index) => {
      if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
        const obj = item as Record<string, unknown>;
        const itemId = typeof obj.id === 'string' && obj.id.length > 0 ? obj.id : `invalid-${index}`;
        return itemId !== idToRemove;
      }
      return `invalid-${index}` !== idToRemove;
    });
    storage.setItem(SCENARIOS_STORAGE_KEY, JSON.stringify(remaining));
  } catch {
    storage.removeItem(SCENARIOS_STORAGE_KEY);
    return [];
  }
  return readSavedScenarios(storage);
}
