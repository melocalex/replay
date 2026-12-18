import type { Dispatch, SetStateAction, ReactNode } from 'react';
import {
  LIMIT_RANGE,
  RECEIPT_RANGE,
  PERIOD_OPTIONS,
  type PolicyRules,
  type PeriodWeeks,
} from '../../shared/contract.js';
import { formatUsdCents } from '../lib/format.js';

interface Props {
  proposal: PolicyRules;
  periodWeeks: PeriodWeeks;
  knownCurrentPolicy: PolicyRules | null;
  dateWindow: string;
  setProposal: Dispatch<SetStateAction<PolicyRules>>;
  setPeriodWeeks: (weeks: PeriodWeeks) => void;
  setDebounceMs: (ms: number) => void;
  setPage: (page: number) => void;
  handleResetToCurrent: () => void;
  handleLoadDemo: () => void;
  children: ReactNode;
}

export function PolicyControls({
  proposal,
  periodWeeks,
  knownCurrentPolicy,
  dateWindow,
  setProposal,
  setPeriodWeeks,
  setDebounceMs,
  setPage,
  handleResetToCurrent,
  handleLoadDemo,
  children,
}: Props) {
  return (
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
          · Only amounts above the limit trigger this rule.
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
              Current policy:{' '}
              {knownCurrentPolicy ? (knownCurrentPolicy.flagWeekend ? 'On' : 'Off') : '—'}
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
        <div className="control-ref num">{dateWindow}</div>
      </fieldset>

      {children}
    </section>
  );
}
