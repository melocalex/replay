import { useState } from 'react';
import type { WeeklyPoint } from '../../shared/contract.js';
import { formatSignedInt } from '../lib/format.js';

interface WeeklyChartProps {
  readonly series: readonly WeeklyPoint[];
}

export function WeeklyChart({ series }: WeeklyChartProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const week = hovered === null ? null : series[hovered];
  const maxReviews = Math.max(
    1,
    ...series.flatMap((point) => [point.currentReviews, point.proposedReviews]),
  );
  const totalCurrent = series.reduce((sum, p) => sum + p.currentReviews, 0);
  const totalProposed = series.reduce((sum, p) => sum + p.proposedReviews, 0);
  const firstWeek = series[0]?.weekStart ?? '';
  const lastWeek = series[series.length - 1]?.weekEnd ?? '';

  const width = 640;
  const height = 156;
  const padLeft = 34;
  const padRight = 10;
  const padTop = 12;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const groupW = series.length > 0 ? plotW / series.length : plotW;
  const barW = Math.max(3, Math.min(12, Math.floor(groupW * 0.34)));

  const ticks = [0, Math.ceil(maxReviews / 2), maxReviews];
  const labelStep = series.length <= 6 ? 1 : series.length <= 12 ? 2 : 4;

  return (
    <figure className="chart-figure">
      <div className="chart-header">
        <figcaption id="weekly-chart-title" className="chart-title">
          Weekly purchases sent to Review ({series.length} weeks)
        </figcaption>
        <div className="chart-legend" aria-hidden="true">
          <span className="legend-item">
            <span className="legend-swatch swatch-current" />
            Current ({totalCurrent})
          </span>
          <span className="legend-item">
            <span className="legend-swatch swatch-proposed" />
            Proposed ({totalProposed})
          </span>
        </div>
      </div>

      <p id="weekly-chart-desc" className="sr-only">
        Weekly comparison from {firstWeek} to {lastWeek}: current policy totals {totalCurrent}{' '}
        reviews across {series.length} weeks; proposed policy totals {totalProposed} reviews (net{' '}
        {formatSignedInt(totalProposed - totalCurrent)}).
      </p>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="chart-svg"
        role="img"
        aria-label={`Weekly review comparison: ${totalCurrent} current versus ${totalProposed} proposed across ${series.length} weeks`}
      >
        <title>
          Weekly purchases sent to Review ({firstWeek} to {lastWeek}): {totalCurrent} current vs{' '}
          {totalProposed} proposed
        </title>
        {ticks.map((tick) => {
          const y = padTop + plotH - (tick / maxReviews) * plotH;
          return (
            <g key={tick}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} className="chart-grid-line" />
              <text x={padLeft - 6} y={y + 4} textAnchor="end" className="chart-axis-text">
                {tick}
              </text>
            </g>
          );
        })}

        {series.map((point, idx) => {
          const groupX = padLeft + idx * groupW;
          const centerX = groupX + groupW / 2;
          const curH = (point.currentReviews / maxReviews) * plotH;
          const propH = (point.proposedReviews / maxReviews) * plotH;
          const showLabel = idx % labelStep === 0 || idx === series.length - 1;
          return (
            <g
              key={point.weekStart}
              className="chart-week"
              onPointerEnter={() => setHovered(idx)}
              onPointerLeave={() => setHovered(null)}
            >
              <rect
                className="week-target"
                x={groupX}
                y={0}
                width={groupW}
                height={height}
                fill="transparent"
              />
              <rect
                x={centerX - barW - 1}
                y={padTop + plotH - curH}
                width={barW}
                rx={2}
                height={Math.max(0, curH)}
                className="bar-current"
              >
                <title>
                  Week {point.weekStart}: Current {point.currentReviews} reviews
                </title>
              </rect>
              <rect
                x={centerX + 1}
                y={padTop + plotH - propH}
                width={barW}
                rx={2}
                height={Math.max(0, propH)}
                className="bar-proposed"
              >
                <title>
                  Week {point.weekStart}: Proposed {point.proposedReviews} reviews (
                  {formatSignedInt(point.netDelta)})
                </title>
              </rect>
              {showLabel && (
                <text x={centerX} y={height - 7} textAnchor="middle" className="chart-axis-text">
                  {point.weekStart.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="week-readout num">
        {week
          ? `Week of ${week.weekStart} · Current ${week.currentReviews} · Proposed ${week.proposedReviews} · Net ${formatSignedInt(week.netDelta)}`
          : 'Point to a week to compare review counts'}
      </div>

      <details className="chart-table-toggle">
        <summary>Weekly review counts table (text alternative)</summary>
        <div className="table-scroll">
          <table className="compact-table">
            <thead>
              <tr>
                <th scope="col">Week</th>
                <th scope="col">Current Review</th>
                <th scope="col">Proposed Review</th>
                <th scope="col">Net change</th>
              </tr>
            </thead>
            <tbody>
              {series.map((point) => (
                <tr key={point.weekStart}>
                  <td>
                    {point.weekStart} to {point.weekEnd}
                  </td>
                  <td className="num">{point.currentReviews}</td>
                  <td className="num">{point.proposedReviews}</td>
                  <td className="num">{formatSignedInt(point.netDelta)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
