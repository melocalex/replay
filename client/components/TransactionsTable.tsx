import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  DECISION_STATUSES,
  MAX_SEARCH_LENGTH,
  type DecisionStatus,
  type SimulateResponse,
  type TableView,
  type ApiErrorResponse,
} from '../../shared/contract.js';
import { formatLocalMinor, formatUsdCents } from '../lib/format.js';

interface Props {
  response: SimulateResponse | null;
  errorMessage: string | null;
  view: TableView;
  search: string;
  proposedStatus?: DecisionStatus;
  selectedId: string | null;
  setPage: Dispatch<SetStateAction<number>>;
  setDebounceMs: (ms: number) => void;
  setView: (view: TableView) => void;
  setSearch: (search: string) => void;
  setProposedStatus: (status?: DecisionStatus) => void;
  setSelectionNotice: (notice: string | null) => void;
  setSelectedId: (id: string | null) => void;
}

export function TransactionsTable({
  response,
  errorMessage,
  view,
  search,
  proposedStatus,
  selectedId,
  setPage,
  setDebounceMs,
  setView,
  setSearch,
  setProposedStatus,
  setSelectionNotice,
  setSelectedId,
}: Props) {
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const lastExportRequestRef = useRef<{
    readonly periodWeeks: number;
    readonly body: string;
  } | null>(null);

  const runExportRequest = async (reqSnapshot: { readonly periodWeeks: number; readonly body: string }) => {
    if (isExporting) return;
    lastExportRequestRef.current = reqSnapshot;
    setIsExporting(true);
    setExportError(null);
    try {
      const res = await fetch('/api/export', {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: { 'Content-Type': 'application/json' },
        body: reqSnapshot.body,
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
      link.download = `replay-transactions-${reqSnapshot.periodWeeks}w.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(
        err instanceof DOMException && err.name === 'TimeoutError'
          ? 'CSV export timed out.'
          : 'Network error while exporting CSV.',
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportCsv = async () => {
    if (response) {
      const { proposal, periodWeeks } = response;
      await runExportRequest({
        periodWeeks,
        body: JSON.stringify({
          proposal,
          periodWeeks,
          view,
          ...(proposedStatus ? { proposedStatus } : {}),
          ...(search.length > 0 ? { search } : {}),
        }),
      });
      return;
    }
    if (lastExportRequestRef.current) {
      await runExportRequest(lastExportRequestRef.current);
    }
  };

  const totalPages =
    response && response.totalFiltered > 0
      ? Math.ceil(response.totalFiltered / response.pageSize)
      : 1;
  const rangeStart =
    response && response.totalFiltered > 0 ? (response.page - 1) * response.pageSize + 1 : 0;
  const rangeEnd = response
    ? Math.min(response.page * response.pageSize, response.totalFiltered)
    : 0;

  return (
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
            disabled={!response || response.totalFiltered === 0 || isExporting}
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

      {!response ? (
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
                      <td className="num">{formatLocalMinor(item.amountMinor, item.currency)}</td>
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
              Showing {rangeStart}–{rangeEnd} of {response.totalFiltered.toLocaleString('en-US')} (
              {view === 'changed' ? 'Changed only' : 'All transactions'}) · Page {response.page} of{' '}
              {totalPages}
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
  );
}
