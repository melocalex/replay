import { useCallback, useEffect, useRef, useState } from 'react';
import {
  formatHeadlineIndicator,
  formatLocalMinor,
  formatSignedInt,
  formatUsdCents,
  policiesEqual,
} from './client/format.js';
import { PurchaseDetail } from './client/PurchaseDetail.js';
import {
  deleteSavedScenario,
  readSavedScenarios,
  type SavedScenarioRecord,
  type StoredScenarioEntry,
  saveNewScenario,
} from './client/scenarios.js';
import { WeeklyChart } from './client/WeeklyChart.js';
import {
  type ApiErrorResponse,
  DECISION_STATUSES,
  DEFAULT_PAGE_SIZE,
  DEMO_PROPOSAL,
  type DecisionStatus,
  LIMIT_RANGE,
  MAX_SEARCH_LENGTH,
  PERIOD_OPTIONS,
  type PeriodWeeks,
  type PolicyRules,
  RECEIPT_RANGE,
  type SimulateRequest,
  type SimulateResponse,
  type TableView,
} from './shared/contract.js';

interface QuerySnapshot {
  readonly proposal: PolicyRules;
  readonly periodWeeks: PeriodWeeks;
  readonly view: TableView;
  readonly proposedStatus?: DecisionStatus;
  readonly search: string;
  readonly page: number;
}

export function App() {
  const [proposal, setProposal] = useState<PolicyRules>(DEMO_PROPOSAL);
  const [periodWeeks, setPeriodWeeks] = useState<PeriodWeeks>(12);
  const [view, setView] = useState<TableView>('changed');
  const [proposedStatus, setProposedStatus] = useState<DecisionStatus | undefined>(undefined);
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [debounceMs, setDebounceMs] = useState<number>(0);
  const [retryTick, setRetryTick] = useState<number>(0);

  const [response, setResponse] = useState<SimulateResponse | null>(null);
  const [appliedQuery, setAppliedQuery] = useState<QuerySnapshot | null>(null);
  const [knownCurrentPolicy, setKnownCurrentPolicy] = useState<PolicyRules | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  const [scenarioNotice, setScenarioNotice] = useState<string | null>(null);
  const [scenarioName, setScenarioName] = useState<string>('');
  const [scenarios, setScenarios] = useState<StoredScenarioEntry[]>(() =>
    typeof window !== 'undefined' ? readSavedScenarios(window.localStorage) : [],
  );

  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;

  const executeSimulation = useCallback(async (snapshot: QuerySnapshot) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;
    setErrorMessage(null);

    const payload: SimulateRequest = {
      proposal: snapshot.proposal,
      periodWeeks: snapshot.periodWeeks,
      view: snapshot.view,
      ...(snapshot.proposedStatus ? { proposedStatus: snapshot.proposedStatus } : {}),
      ...(snapshot.search.length > 0 ? { search: snapshot.search } : {}),
      page: snapshot.page,
      pageSize: DEFAULT_PAGE_SIZE,
    };

    try {
      const res = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (seq !== requestSeqRef.current) return;

      if (!res.ok) {
        let message = `Request failed (HTTP ${res.status}).`;
        try {
          const errJson = (await res.json()) as ApiErrorResponse;
          if (errJson?.error?.message) message = errJson.error.message;
        } catch {
          // Keep generic HTTP status message
        }
        setErrorMessage(message);
        return;
      }

      const data = (await res.json()) as SimulateResponse;
      if (seq !== requestSeqRef.current) return;

      setResponse(data);
      setAppliedQuery(snapshot);
      setKnownCurrentPolicy(data.currentPolicy);

      const activeId = selectedIdRef.current;
      if (activeId !== null && !data.items.some((item) => item.id === activeId)) {
        setSelectedId(null);
        setSelectionNotice('Selected purchase is not in the current view');
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (seq !== requestSeqRef.current) return;
      setErrorMessage('Network error while running policy simulation.');
    }
  }, []);

  useEffect(() => {
    void retryTick;
    const snapshot: QuerySnapshot = {
      proposal,
      periodWeeks,
      view,
      proposedStatus,
      search,
      page,
    };
    if (debounceMs <= 0) {
      void executeSimulation(snapshot);
      return;
    }
    const timer = window.setTimeout(() => {
      void executeSimulation(snapshot);
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [proposal, periodWeeks, view, proposedStatus, search, page, debounceMs, retryTick, executeSimulation]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  // Summary and chart are displayed ONLY when echoed API proposal & period match current controls.
  const isSummaryFresh =
    response !== null &&
    policiesEqual(response.proposal, proposal) &&
    response.periodWeeks === periodWeeks;

  const isTableFresh =
    isSummaryFresh &&
    appliedQuery !== null &&
    appliedQuery.view === view &&
    appliedQuery.proposedStatus === proposedStatus &&
    appliedQuery.search === search &&
    response.page === page;

  const handleResetToCurrent = () => {
    if (!knownCurrentPolicy) return;
    setDebounceMs(0);
    setProposal({ ...knownCurrentPolicy });
    setPeriodWeeks(12);
    setView('changed');
    setProposedStatus(undefined);
    setSearch('');
    setPage(1);
    setSelectedId(null);
    setSelectionNotice(null);
    setScenarioNotice(null);
  };

  const handleLoadDemo = () => {
    setDebounceMs(0);
    setProposal({ ...DEMO_PROPOSAL });
    setPeriodWeeks(12);
    setView('changed');
    setProposedStatus(undefined);
    setSearch('');
    setPage(1);
    setSelectedId(null);
    setSelectionNotice(null);
    setScenarioNotice(null);
  };

  const handleSaveScenario = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = scenarioName.trim();
    if (!trimmed) return;
    const activeVersion = response?.dataVersion ?? '2026.24w.v1';
    const next = saveNewScenario(window.localStorage, {
      name: trimmed,
      dataVersion: activeVersion,
      periodWeeks,
      proposal,
    });
    setScenarios(next);
    setScenarioName('');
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

  const handleDeleteScenario = (id: string) => {
    setScenarios(deleteSavedScenario(window.localStorage, id));
  };

  const handleExportCsv = async () => {
    setIsExporting(true);
    setExportError(null);
    try {
      const res = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proposal,
          periodWeeks,
          view,
          ...(proposedStatus ? { proposedStatus } : {}),
          ...(search.length > 0 ? { search } : {}),
        }),
      });
      if (!res.ok) {
        let message = `CSV export failed (HTTP ${res.status}).`;
        try {
          const errJson = (await res.json()) as ApiErrorResponse;
          if (errJson?.error?.message) message = errJson.error.message;
        } catch {
          // Keep status message
        }
        setExportError(message);
        return;
      }
      const csvBlob = await res.blob();
      const url = URL.createObjectURL(csvBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `replay-transactions-${periodWeeks}w.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setExportError('Network error while exporting CSV.');
    } finally {
      setIsExporting(false);
    }
  };

  const selectedPurchase =
    isTableFresh && selectedId ? (response.items.find((item) => item.id === selectedId) ?? null) : null;

  const totalPages =
    response && response.totalFiltered > 0
      ? Math.ceil(response.totalFiltered / response.pageSize)
      : 1;
  const rangeStart =
    response && response.totalFiltered > 0 ? (response.page - 1) * response.pageSize + 1 : 0;
  const rangeEnd = response
    ? Math.min(response.page * response.pageSize, response.totalFiltered)
    : 0;

  const headline = isSummaryFresh
    ? formatHeadlineIndicator(response.summary.netReviewChange, response.periodWeeks)
    : null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-title-group">
          <h1>Replay</h1>
          <p className="topbar-subtitle">Historical expense policy simulator</p>
        </div>
        <p className="sim-meta">
          Simulated dataset · Reference end date:{' '}
          <strong className="num">{response?.referenceEndDate ?? '2026-12-13'}</strong> · Data
          version: <strong className="num">{response?.dataVersion ?? '2026.24w.v1'}</strong>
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
        <section className="panel" aria-labelledby="controls-heading">
          <div className="panel-header">
            <h2 id="controls-heading" className="panel-title">
              Proposed policy rules
            </h2>
            <div className="btn-row">
              <button
                type="button"
                className="btn"
                onClick={handleResetToCurrent}
                disabled={!knownCurrentPolicy}
              >
                Reset to current
              </button>
              <button type="button" className="btn" onClick={handleLoadDemo}>
                Load demo
              </button>
            </div>
          </div>

          <div className="control-block">
            <div className="control-label-row">
              <label htmlFor="limit-slider" className="control-label">
                Auto-approval limit
              </label>
              <span className="control-value num" data-testid="limit-value">
                {formatUsdCents(proposal.autoApprovalLimitCents, true)}
              </span>
            </div>
            <input
              id="limit-slider"
              type="range"
              min={LIMIT_RANGE.minCents / 100}
              max={LIMIT_RANGE.maxCents / 100}
              step={LIMIT_RANGE.stepCents / 100}
              value={proposal.autoApprovalLimitCents / 100}
              onChange={(e) => {
                setDebounceMs(150);
                setPage(1);
                setProposal((prev) => ({
                  ...prev,
                  autoApprovalLimitCents: Number(e.target.value) * 100,
                }));
              }}
            />
            <div className="control-ref num">
              Current policy:{' '}
              {knownCurrentPolicy
                ? formatUsdCents(knownCurrentPolicy.autoApprovalLimitCents, true)
                : '—'}{' '}
              (equal to limit is Approved)
            </div>
          </div>

          <div className="control-block">
            <div className="control-label-row">
              <label htmlFor="receipt-slider" className="control-label">
                Receipt required above
              </label>
              <span className="control-value num" data-testid="receipt-value">
                {formatUsdCents(proposal.receiptThresholdCents, true)}
              </span>
            </div>
            <input
              id="receipt-slider"
              type="range"
              min={RECEIPT_RANGE.minCents / 100}
              max={RECEIPT_RANGE.maxCents / 100}
              step={RECEIPT_RANGE.stepCents / 100}
              value={proposal.receiptThresholdCents / 100}
              onChange={(e) => {
                setDebounceMs(150);
                setPage(1);
                setProposal((prev) => ({
                  ...prev,
                  receiptThresholdCents: Number(e.target.value) * 100,
                }));
              }}
            />
            <div className="control-ref num">
              Current policy:{' '}
              {knownCurrentPolicy
                ? formatUsdCents(knownCurrentPolicy.receiptThresholdCents, true)
                : '—'}{' '}
              (missing receipt above threshold triggers Review)
            </div>
          </div>

          <div className="toggle-list">
            <label className="toggle-row" htmlFor="weekend-toggle">
              <input
                id="weekend-toggle"
                type="checkbox"
                checked={proposal.flagWeekend}
                onChange={(e) => {
                  setDebounceMs(0);
                  setPage(1);
                  setProposal((prev) => ({ ...prev, flagWeekend: e.target.checked }));
                }}
              />
              <span className="toggle-text">
                <span className="control-label">Review weekend purchases (Sat/Sun local date)</span>
                <span className="control-ref">
                  Current policy: {knownCurrentPolicy ? (knownCurrentPolicy.flagWeekend ? 'On' : 'Off') : '—'}
                </span>
              </span>
            </label>

            <label className="toggle-row" htmlFor="gambling-toggle">
              <input
                id="gambling-toggle"
                type="checkbox"
                checked={proposal.blockGambling}
                onChange={(e) => {
                  setDebounceMs(0);
                  setPage(1);
                  setProposal((prev) => ({ ...prev, blockGambling: e.target.checked }));
                }}
              />
              <span className="toggle-text">
                <span className="control-label">Block gambling category (overrides Review)</span>
                <span className="control-ref">
                  Current policy:{' '}
                  {knownCurrentPolicy ? (knownCurrentPolicy.blockGambling ? 'On' : 'Off') : '—'}
                </span>
              </span>
            </label>
          </div>

          <fieldset className="control-block clean-fieldset">
            <legend className="control-label">Replay period</legend>
            <div className="period-group">
              {PERIOD_OPTIONS.map((weeks) => (
                <button
                  key={weeks}
                  type="button"
                  className={`btn ${periodWeeks === weeks ? 'btn-active' : ''}`}
                  aria-pressed={periodWeeks === weeks}
                  onClick={() => {
                    setDebounceMs(0);
                    setPage(1);
                    setPeriodWeeks(weeks);
                  }}
                >
                  {weeks} weeks
                </button>
              ))}
            </div>
            <div className="control-ref num">
              {isSummaryFresh
                ? `Window: ${response.periodStart} to ${response.periodEnd}`
                : 'Updating date window...'}
            </div>
          </fieldset>

          <div className="scenarios-box">
            <div className="scenarios-header">
              <span className="control-label">Saved scenarios</span>
              <span className="scenarios-scope">Saved in this browser only</span>
            </div>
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
                disabled={scenarioName.trim().length === 0}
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
                          onClick={() => handleLoadScenario(entry.record)}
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
        </section>

        <section className="panel" aria-labelledby="impact-heading">
          <div className="panel-header">
            <h2 id="impact-heading" className="panel-title">
              Simulated operational impact
            </h2>
            {isSummaryFresh && (
              <span className="control-ref num">
                {response.summary.totalTransactionsInPeriod.toLocaleString('en-US')} purchases
                evaluated ({response.periodStart} to {response.periodEnd})
              </span>
            )}
          </div>

          {!isSummaryFresh ? (
            <div className="loading-box" role="status" aria-live="polite">
              {errorMessage
                ? 'Simulation paused due to request error.'
                : 'Calculating policy impact...'}
            </div>
          ) : (
            <>
              <div className="headline-box" data-testid="headline-indicator">
                <p className="headline-label">{headline?.label}</p>
                <p className="headline-value num">{headline?.value}</p>
              </div>

              <div className="metrics-grid">
                <div className="metric-cell">
                  <span className="metric-label">Changed decisions</span>
                  <span className="metric-val num" data-testid="metric-changed">
                    {response.summary.changedDecisions.toLocaleString('en-US')}
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">New reviews</span>
                  <span className="metric-val num" data-testid="metric-new-reviews">
                    {response.summary.newReviews.toLocaleString('en-US')}
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">Removed reviews</span>
                  <span className="metric-val num" data-testid="metric-removed-reviews">
                    {response.summary.removedReviews.toLocaleString('en-US')}
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">Net change in reviews</span>
                  <span className="metric-val num" data-testid="metric-net-reviews">
                    {formatSignedInt(response.summary.netReviewChange)}
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">New blocks</span>
                  <span className="metric-val num" data-testid="metric-new-blocks">
                    {response.summary.newBlocks.toLocaleString('en-US')}
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">Affected employees</span>
                  <span className="metric-val num" data-testid="metric-employees">
                    {response.summary.affectedEmployees.toLocaleString('en-US')}
                  </span>
                </div>
                <div className="metric-cell" style={{ gridColumn: 'span 2' }}>
                  <span className="metric-label">Affected spend (USD)</span>
                  <span className="metric-val num" data-testid="metric-spend">
                    {formatUsdCents(response.summary.affectedSpendUsdCents)}
                  </span>
                </div>
              </div>

              <p className="metric-note">
                Affected spend sums the USD value of purchases whose status changed; it does not
                measure cost savings or prevented fraud.
              </p>

              <WeeklyChart series={response.weeklySeries} />
            </>
          )}
        </section>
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

      <section className="panel" aria-labelledby="transactions-heading">
        <div className="table-toolbar">
          <div className="toolbar-group">
            <h2 id="transactions-heading" className="panel-title" style={{ marginRight: 8 }}>
              Transactions
            </h2>
            <fieldset className="btn-row clean-fieldset">
              <legend className="sr-only">Transaction view mode</legend>
              <button
                type="button"
                className={`btn ${view === 'changed' ? 'btn-active' : ''}`}
                aria-pressed={view === 'changed'}
                onClick={() => {
                  setDebounceMs(0);
                  setPage(1);
                  setView('changed');
                }}
              >
                Changed only
              </button>
              <button
                type="button"
                className={`btn ${view === 'all' ? 'btn-active' : ''}`}
                aria-pressed={view === 'all'}
                onClick={() => {
                  setDebounceMs(0);
                  setPage(1);
                  setView('all');
                }}
              >
                All transactions
              </button>
            </fieldset>
          </div>

          <div className="toolbar-group">
            <div className="field-stack">
              <label htmlFor="status-filter" className="field-label">
                Proposed outcome
              </label>
              <select
                id="status-filter"
                className="select-input"
                value={proposedStatus ?? ''}
                onChange={(e) => {
                  setDebounceMs(0);
                  setPage(1);
                  const val = e.target.value;
                  setProposedStatus(val === '' ? undefined : (val as DecisionStatus));
                }}
              >
                <option value="">All outcomes</option>
                {DECISION_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-stack">
              <label htmlFor="search-input" className="field-label">
                Search ID, merchant, or employee
              </label>
              <input
                id="search-input"
                type="search"
                className="text-input"
                maxLength={MAX_SEARCH_LENGTH}
                placeholder="e.g. Northstar or TX-DEMO"
                value={search}
                onChange={(e) => {
                  setDebounceMs(150);
                  setPage(1);
                  setSearch(e.target.value);
                }}
              />
            </div>

            <button
              type="button"
              className="btn"
              onClick={() => void handleExportCsv()}
              disabled={!isTableFresh || response.totalFiltered === 0 || isExporting}
            >
              {isExporting ? 'Exporting...' : 'Export CSV'}
            </button>
          </div>
        </div>

        {exportError && (
          <div className="banner banner-error" role="alert">
            <span>{exportError}</span>
            <button type="button" className="btn" onClick={() => void handleExportCsv()}>
              Try again
            </button>
          </div>
        )}

        {!isTableFresh ? (
          <div className="loading-box" role="status" aria-live="polite">
            {errorMessage ? 'Unable to load transactions.' : 'Loading transactions...'}
          </div>
        ) : response.items.length === 0 ? (
          view === 'changed' &&
          response.summary.changedDecisions === 0 &&
          !proposedStatus &&
          search.trim().length === 0 ? (
            <div className="empty-box" data-testid="zero-changes-state">
              <p className="strong" style={{ margin: '0 0 6px', color: 'var(--text)' }}>
                Zero decision changes
              </p>
              <p style={{ margin: '0 0 10px' }}>
                The proposed rules produce the exact same outcomes as the current policy for this
                period.
              </p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setDebounceMs(0);
                  setPage(1);
                  setView('all');
                }}
              >
                Switch to All transactions
              </button>
            </div>
          ) : (
            <div className="empty-box" data-testid="empty-search-state">
              <p className="strong" style={{ margin: '0 0 6px', color: 'var(--text)' }}>
                No matching transactions
              </p>
              <p style={{ margin: '0 0 10px' }}>
                No purchases matched the active view, outcome filter, and search query.
              </p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setDebounceMs(0);
                  setPage(1);
                  setProposedStatus(undefined);
                  setSearch('');
                }}
              >
                Clear search and filter
              </button>
            </div>
          )
        ) : (
          <>
            <div className="table-scroll">
              <table className="tx-table">
                <thead>
                  <tr>
                    <th scope="col">ID</th>
                    <th scope="col">Local date</th>
                    <th scope="col">Merchant</th>
                    <th scope="col">Category</th>
                    <th scope="col">Employee</th>
                    <th scope="col">Original</th>
                    <th scope="col">USD</th>
                    <th scope="col">Receipt</th>
                    <th scope="col">Current</th>
                    <th scope="col">Proposed</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {response.items.map((item) => {
                    const isSelected = item.id === selectedId;
                    return (
                      <tr
                        key={item.id}
                        className={isSelected ? 'tx-row-selected' : undefined}
                        data-testid={`row-${item.id}`}
                      >
                        <td className="num strong">{item.id}</td>
                        <td className="num">{item.localDate}</td>
                        <td>{item.merchant}</td>
                        <td>{item.category}</td>
                        <td>
                          {item.employeeName} <span className="control-ref">({item.country})</span>
                        </td>
                        <td className="num">
                          {formatLocalMinor(item.amountMinor, item.currency)}
                        </td>
                        <td className="num strong">{formatUsdCents(item.usdCents)}</td>
                        <td>{item.hasReceipt ? 'Yes' : 'No'}</td>
                        <td>
                          <span
                            className={`status-badge status-${item.current.status.toLowerCase()}`}
                          >
                            {item.current.status}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`status-badge status-${item.proposed.status.toLowerCase()}`}
                          >
                            {item.proposed.status}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn"
                            aria-expanded={isSelected}
                            aria-label={`Inspect purchase ${item.id}`}
                            onClick={() => {
                              setSelectionNotice(null);
                              setSelectedId(isSelected ? null : item.id);
                            }}
                          >
                            {isSelected ? 'Close' : 'Inspect'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="pagination-bar">
              <span className="num">
                Showing {rangeStart}–{rangeEnd} of {response.totalFiltered.toLocaleString('en-US')}{' '}
                ({view === 'changed' ? 'Changed only' : 'All transactions'}) · Page {response.page}{' '}
                of {totalPages}
              </span>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn"
                  disabled={response.page <= 1}
                  onClick={() => {
                    setDebounceMs(0);
                    setPage((p) => Math.max(1, p - 1));
                  }}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={response.page >= totalPages}
                  onClick={() => {
                    setDebounceMs(0);
                    setPage((p) => p + 1);
                  }}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
