import { useState } from 'react';
import {
  DEMO_PROPOSAL,
  type PolicyRules,
  type PeriodWeeks,
  type DecisionStatus,
  type TableView,
} from '../shared/contract.js';
import type { SavedScenarioRecord } from './lib/scenarios.js';
import { SavedScenarios } from './components/SavedScenarios.js';
import { PolicyControls } from './components/PolicyControls.js';
import { ImpactSummary } from './components/ImpactSummary.js';
import { TransactionsTable } from './components/TransactionsTable.js';
import { useSimulation } from './lib/useSimulation.js';
import { PurchaseDetail } from './components/PurchaseDetail.js';
export function App() {
  const [proposal, setProposal] = useState<PolicyRules>(DEMO_PROPOSAL);
  const [periodWeeks, setPeriodWeeks] = useState<PeriodWeeks>(12);
  const [view, setView] = useState<TableView>('changed');
  const [proposedStatus, setProposedStatus] = useState<DecisionStatus | undefined>(undefined);
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [debounceMs, setDebounceMs] = useState<number>(0);
  const [retryTick, setRetryTick] = useState<number>(0);

  const [scenarioNotice, setScenarioNotice] = useState<string | null>(null);

  const {
    response,
    knownCurrentPolicy,
    errorMessage,
    isSummaryFresh,
    isTableFresh,
    selectedId,
    setSelectedId,
    selectionNotice,
    setSelectionNotice,
  } = useSimulation(
    { proposal, periodWeeks, view, proposedStatus, search, page },
    debounceMs,
    retryTick,
  );

  const reset = (rules: PolicyRules) => {
    setDebounceMs(0);
    setProposal({ ...rules });
    setPeriodWeeks(12);
    setView('changed');
    setProposedStatus(undefined);
    setSearch('');
    setPage(1);
    setSelectedId(null);
    setSelectionNotice(null);
    setScenarioNotice(null);
  };

  const handleLoadScenario = (record: SavedScenarioRecord) => {
    const activeVersion = response?.dataVersion ?? null;
    setDebounceMs(0);
    setProposal({ ...record.proposal });
    setPeriodWeeks(record.periodWeeks);
    setPage(1);
    if (activeVersion && record.dataVersion !== activeVersion) {
      setScenarioNotice(
        `Scenario "${record.name}" was saved with data version ${record.dataVersion} and recalculated using current data version ${activeVersion}.`,
      );
    } else {
      setScenarioNotice(null);
    }
  };

  const selectedPurchase =
    response && isTableFresh && selectedId
      ? (response.items.find((item) => item.id === selectedId) ?? null)
      : null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-title-group">
          <h1>
            <img src="/replay.svg" width="32" height="32" alt="" />
            Replay
          </h1>
          <p className="topbar-subtitle">Historical expense policy simulator</p>
        </div>
        <p className="sim-meta">
          Simulated dataset · Reference end date:{' '}
          <strong className="num">{response?.referenceEndDate ?? '—'}</strong> · Data version:{' '}
          <strong className="num">{response?.dataVersion ?? '—'}</strong>
        </p>
      </header>

      {errorMessage && (
        <div className="banner banner-error" role="alert">
          <span>Simulation error: {errorMessage}</span>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setDebounceMs(0);
              setRetryTick((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}

      {scenarioNotice && (
        <div className="banner banner-warn" role="status">
          <span>{scenarioNotice}</span>
          <button type="button" className="btn" onClick={() => setScenarioNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className="top-grid">
        <PolicyControls
          proposal={proposal}
          periodWeeks={periodWeeks}
          knownCurrentPolicy={knownCurrentPolicy}
          dateWindow={
            response && isSummaryFresh
              ? `Window: ${response.periodStart} to ${response.periodEnd}`
              : '—'
          }
          setProposal={setProposal}
          setPeriodWeeks={setPeriodWeeks}
          setPage={setPage}
          setDebounceMs={setDebounceMs}
          handleResetToCurrent={() => knownCurrentPolicy && reset(knownCurrentPolicy)}
          handleLoadDemo={() => reset(DEMO_PROPOSAL)}
        >
          <SavedScenarios
            proposal={proposal}
            periodWeeks={periodWeeks}
            dataVersion={response?.dataVersion}
            onLoad={handleLoadScenario}
          />
        </PolicyControls>
        <ImpactSummary response={isSummaryFresh ? response : null} errorMessage={errorMessage} />
      </div>

      {selectionNotice && (
        <div className="banner banner-warn" role="status">
          <span>{selectionNotice}</span>
          <button type="button" className="btn" onClick={() => setSelectionNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      {selectedPurchase && (
        <PurchaseDetail
          purchase={selectedPurchase}
          onClose={() => {
            setSelectedId(null);
            setSelectionNotice(null);
          }}
        />
      )}

      <TransactionsTable
        response={isTableFresh ? response : null}
        errorMessage={errorMessage}
        view={view}
        search={search}
        proposedStatus={proposedStatus}
        selectedId={selectedId}
        setPage={setPage}
        setDebounceMs={setDebounceMs}
        setView={setView}
        setSearch={setSearch}
        setProposedStatus={setProposedStatus}
        setSelectionNotice={setSelectionNotice}
        setSelectedId={setSelectedId}
      />
    </div>
  );
}
