import type { EvaluatedTransaction, PolicyEvaluation } from '../../shared/contract.js';
import {
  formatFxRate,
  formatLocalMinor,
  formatUsdCents,
  formatWeekday,
  REASON_LABELS,
} from '../lib/format.js';

interface PurchaseDetailProps {
  readonly purchase: EvaluatedTransaction;
  readonly onClose: () => void;
}

function OutcomeBlock({
  heading,
  evaluation,
}: {
  readonly heading: string;
  readonly evaluation: PolicyEvaluation;
}) {
  return (
    <div className="outcome-card">
      <div className="outcome-header">
        <span className="outcome-title">{heading}</span>
        <span className={`status-badge status-${evaluation.status.toLowerCase()}`}>
          {evaluation.status}
        </span>
      </div>
      {evaluation.reasons.length === 0 ? (
        <p className="outcome-empty">No review or block rules triggered.</p>
      ) : (
        <ul className="reason-list">
          {evaluation.reasons.map((reason) => (
            <li key={reason}>
              {REASON_LABELS[reason]} <code>({reason})</code>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PurchaseDetail({ purchase, onClose }: PurchaseDetailProps) {
  return (
    <section className="detail-panel" aria-label={`Purchase detail for ${purchase.id}`}>
      <div className="detail-header">
        <div>
          <h3 className="detail-title">
            {purchase.id} — {purchase.merchant}
          </h3>
          <p className="detail-subtitle">
            {purchase.localDate} ({formatWeekday(purchase.localDate)}) · Category:{' '}
            <strong>{purchase.category}</strong> ·{' '}
            {purchase.hasReceipt ? 'Receipt attached' : 'No receipt'}
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close detail
        </button>
      </div>

      <dl className="detail-grid">
        <div>
          <dt>Converted USD amount</dt>
          <dd className="num strong">{formatUsdCents(purchase.usdCents)}</dd>
        </div>
        <div>
          <dt>Original amount</dt>
          <dd className="num">{formatLocalMinor(purchase.amountMinor, purchase.currency)}</dd>
        </div>
        <div>
          <dt>Applied FX rate</dt>
          <dd className="num">
            {formatFxRate(purchase.fxRateMicros, purchase.currency, purchase.fxMonth)}
          </dd>
        </div>
        <div>
          <dt>Employee</dt>
          <dd>
            {purchase.employeeName} ({purchase.employeeId})
          </dd>
        </div>
        <div>
          <dt>Team &amp; Country</dt>
          <dd>
            {purchase.team} · {purchase.country}
          </dd>
        </div>
        <div>
          <dt>Transition</dt>
          <dd>
            {purchase.current.status} → {purchase.proposed.status}{' '}
            {purchase.changed ? '(Changed)' : '(Unchanged)'}
          </dd>
        </div>
      </dl>

      <div className="outcomes-grid">
        <OutcomeBlock heading="Current policy outcome" evaluation={purchase.current} />
        <OutcomeBlock heading="Proposed policy outcome" evaluation={purchase.proposed} />
      </div>
    </section>
  );
}
