import { useState } from 'react';
import { formatUsdCents } from '../lib/format.js';
import type { PolicyRules, PeriodWeeks } from '../../shared/contract.js';
import {
  deleteSavedScenario,
  readSavedScenarios,
  type SavedScenarioRecord,
  type StoredScenarioEntry,
  saveNewScenario,
} from '../lib/scenarios.js';

interface Props {
  proposal: PolicyRules;
  periodWeeks: PeriodWeeks;
  dataVersion?: string;
  onLoad: (record: SavedScenarioRecord) => void;
}

function readInitial(): StoredScenarioEntry[] | null {
  try {
    return readSavedScenarios(window.localStorage);
  } catch {
    return null;
  }
}

export function SavedScenarios({ proposal, periodWeeks, dataVersion, onLoad }: Props) {
  const [scenarios, setScenarios] = useState(readInitial);
  const [failed, setFailed] = useState(false);
  const [scenarioName, setScenarioName] = useState<string>('');

  if (!scenarios) {
    return (
      <p role="status">
        Storage unavailable. Simulations still work, but scenarios cannot be saved.
      </p>
    );
  }

  const handleSaveScenario = (event: React.FormEvent) => {
    event.preventDefault();
    const name = scenarioName.trim();
    if (!name || !dataVersion) return;
    try {
      setScenarios(
        saveNewScenario(window.localStorage, { name, proposal, periodWeeks, dataVersion }),
      );
      setScenarioName('');
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };

  const handleDeleteScenario = (id: string) => {
    try {
      setScenarios(deleteSavedScenario(window.localStorage, id));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="scenarios-box">
      <div className="scenarios-header">
        <span className="control-label">Saved scenarios</span>
        <span className="scenarios-scope">Saved in this browser only</span>
      </div>
      {failed && <p role="alert">Could not update saved scenarios. Check your browser storage.</p>}
      <form className="scenario-form" onSubmit={handleSaveScenario}>
        <label htmlFor="scenario-name-input" className="sr-only">
          Scenario name
        </label>
        <input
          id="scenario-name-input"
          type="text"
          className="text-input"
          maxLength={64}
          placeholder="Name current rules..."
          value={scenarioName}
          onChange={(e) => setScenarioName(e.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!dataVersion || scenarioName.trim().length === 0}
        >
          Save
        </button>
      </form>

      {scenarios.length > 0 && (
        <ul className="scenario-list" aria-label="Saved scenarios list">
          {scenarios.map((entry) =>
            entry.valid ? (
              <li key={entry.id} className="scenario-item">
                <span className="scenario-meta num">
                  <strong>{entry.record.name}</strong> ·{' '}
                  {formatUsdCents(entry.record.proposal.autoApprovalLimitCents, true)} /{' '}
                  {entry.record.periodWeeks}w
                </span>
                <span className="btn-row">
                  <button
                    type="button"
                    className="btn"
                    disabled={!dataVersion}
                    onClick={() => onLoad(entry.record)}
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    className="btn"
                    aria-label={`Delete scenario ${entry.record.name}`}
                    onClick={() => handleDeleteScenario(entry.id)}
                  >
                    Delete
                  </button>
                </span>
              </li>
            ) : (
              <li key={entry.id} className="scenario-item scenario-item-invalid">
                <span className="scenario-meta">
                  <strong>{entry.label}</strong> — Invalid saved entry ({entry.reason})
                </span>
                <button
                  type="button"
                  className="btn"
                  aria-label={`Delete invalid scenario ${entry.label}`}
                  onClick={() => handleDeleteScenario(entry.id)}
                >
                  Delete
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
