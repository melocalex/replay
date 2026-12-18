import { useCallback, useEffect, useRef, useState } from 'react';
import { policiesEqual } from './format.js';
import {
  DEFAULT_PAGE_SIZE,
  type ApiErrorResponse,
  type SimulateRequest,
  type SimulateResponse,
  type DecisionStatus,
  type PeriodWeeks,
  type PolicyRules,
  type TableView,
} from '../../shared/contract.js';

interface QuerySnapshot {
  readonly proposal: PolicyRules;
  readonly periodWeeks: PeriodWeeks;
  readonly view: TableView;
  readonly proposedStatus?: DecisionStatus;
  readonly search: string;
  readonly page: number;
}

export function useSimulation(
  { proposal, periodWeeks, view, proposedStatus, search, page }: QuerySnapshot,
  debounceMs: number,
  retryTick: number,
) {
  const [response, setResponse] = useState<SimulateResponse | null>(null);
  const [appliedQuery, setAppliedQuery] = useState<QuerySnapshot | null>(null);
  const [knownCurrentPolicy, setKnownCurrentPolicy] = useState<PolicyRules | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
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
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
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
        if (seq === requestSeqRef.current) setErrorMessage(message);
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
      setErrorMessage(
        err instanceof DOMException && err.name === 'TimeoutError'
          ? 'Simulation timed out.'
          : 'Network error while running policy simulation.',
      );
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
  }, [
    proposal,
    periodWeeks,
    view,
    proposedStatus,
    search,
    page,
    debounceMs,
    retryTick,
    executeSimulation,
  ]);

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

  return {
    response,
    knownCurrentPolicy,
    errorMessage,
    isSummaryFresh,
    isTableFresh,
    selectedId,
    setSelectedId,
    selectionNotice,
    setSelectionNotice,
  };
}
