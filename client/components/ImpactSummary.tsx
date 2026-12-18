import type { SimulateResponse } from '../../shared/contract.js';
import { formatHeadlineIndicator, formatSignedInt, formatUsdCents } from '../lib/format.js';
import { WeeklyChart } from './WeeklyChart.js';

export function ImpactSummary({
  response,
  errorMessage,
}: {
  response: SimulateResponse | null;
  errorMessage: string | null;
}) {
  const headline =
    response && formatHeadlineIndicator(response.summary.netReviewChange, response.periodWeeks);
  return (
    <section className="panel" aria-labelledby="impact-heading">
      <div className="panel-header">
        <h2 id="impact-heading" className="panel-title">
          Simulated operational impact
        </h2>
        {response && (
          <span className="control-ref num">
            {response.summary.totalTransactionsInPeriod.toLocaleString('en-US')} purchases evaluated
            ({response.periodStart} to {response.periodEnd})
          </span>
        )}
      </div>

      {!response ? (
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
            Affected spend sums the USD value of purchases whose status changed; it does not measure
            cost savings or prevented fraud.
          </p>

          <WeeklyChart series={response.weeklySeries} />
        </>
      )}
    </section>
  );
}
