import { useMemo } from 'react';
import type { CriterionInfo, EvaluateResponse, SensitivityResponse } from '../api/types';
import { formatNumberIn, formatPercent } from '../lib/format';
import { isSingleFeasible } from '../lib/rank';
import {
  getCriterionFlips,
  getSweepPoints,
  summariseRobustness,
} from '../lib/robust';
import type { RequestStatus } from '../state/store';
import '../styles/blueprint-results.css';

export interface RobustnessProps {
  result: EvaluateResponse;
  criteriaMeta: readonly CriterionInfo[];
  sensitivity: SensitivityResponse | null;
  status: RequestStatus;
  error: string | null;
  onRetry: () => void;
}

const SWEEP_W = 220;
const SWEEP_H = 60;
const SWEEP_PAD_X = 8;
const SWEEP_PAD_Y = 12;

function buildPathwayLabelMap(result: EvaluateResponse): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of result.ranking) {
    map.set(entry.pathway, entry.label);
  }
  for (const rej of result.rejected) {
    map.set(rej.pathway, rej.label);
  }
  return map;
}

interface SweepChartProps {
  criterion: CriterionInfo;
  sensitivity: SensitivityResponse;
  winnerId: string;
  labels: Map<string, string>;
}

function SweepChart({ criterion, sensitivity, winnerId, labels }: SweepChartProps) {
  const points = useMemo(
    () => getSweepPoints(sensitivity, criterion.id),
    [sensitivity, criterion.id],
  );
  const flips = useMemo(
    () => getCriterionFlips(sensitivity, criterion.id),
    [sensitivity, criterion.id],
  );

  if (points.length === 0) {
    return null;
  }

  const lanes: string[] = [];
  if (points.some((p) => p.winner === winnerId)) {
    lanes.push(winnerId);
  }
  for (const p of points) {
    if (!lanes.includes(p.winner)) {
      lanes.push(p.winner);
    }
  }
  if (lanes.length === 0) {
    lanes.push(winnerId);
  }

  const tMin = points[0].t;
  const tMax = points[points.length - 1].t;
  const tSpan = tMax - tMin || 1;
  const innerW = SWEEP_W - SWEEP_PAD_X * 2;
  const innerH = SWEEP_H - SWEEP_PAD_Y * 2;

  const xFor = (t: number) => SWEEP_PAD_X + ((t - tMin) / tSpan) * innerW;
  const yFor = (pathway: string) => {
    if (lanes.length === 1) {
      return SWEEP_H / 2;
    }
    const idx = lanes.indexOf(pathway);
    return SWEEP_PAD_Y + (idx / (lanes.length - 1)) * innerH;
  };

  let d = '';
  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    const x = xFor(pt.t);
    const y = yFor(pt.winner);
    if (i === 0) {
      d = `M ${x.toFixed(1)} ${y.toFixed(1)}`;
    } else {
      const prevY = yFor(points[i - 1].winner);
      d += ` L ${x.toFixed(1)} ${prevY.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
  }

  const firstLabel = labels.get(points[0].winner) ?? points[0].winner;
  const lastLabel =
    labels.get(points[points.length - 1].winner) ?? points[points.length - 1].winner;
  const legendText =
    flips.length === 0
      ? `Steady: ${firstLabel}`
      : `${firstLabel} → ${lastLabel}`;

  return (
    <article className="sweep-card">
      <div className="sweep-card__head">
        <span className="sweep-card__title">{criterion.label}</span>
        <span className="sweep-card__flips">
          {flips.length === 0 ? '0 flips' : `${flips.length} flip${flips.length === 1 ? '' : 's'}`}
        </span>
      </div>
      <svg
        className="sweep-card__svg"
        viewBox={`0 0 ${SWEEP_W} ${SWEEP_H}`}
        role="img"
        aria-label={`${criterion.label} weight sweep: ${legendText}, ${flips.length} flips`}
      >
        {/* Subtle horizontal lane guides */}
        {lanes.map((lane) => {
          const y = yFor(lane);
          return (
            <line
              key={lane}
              x1={SWEEP_PAD_X}
              y1={y}
              x2={SWEEP_W - SWEEP_PAD_X}
              y2={y}
              stroke="var(--line)"
              strokeWidth={1}
            />
          );
        })}

        {/* Axis endpoints */}
        <line
          x1={SWEEP_PAD_X}
          y1={SWEEP_H - 4}
          x2={SWEEP_W - SWEEP_PAD_X}
          y2={SWEEP_H - 4}
          stroke="var(--ink-46)"
          strokeWidth={1}
        />

        {/* Step line of winner across sweep */}
        <path
          d={d}
          fill="none"
          stroke={flips.length === 0 ? 'var(--verdigris)' : 'var(--ink)'}
          strokeWidth={1.75}
        />

        {/* Flip ticks */}
        {flips.map((flip, index) => {
          const fx = xFor(flip.t);
          const fromLabel = labels.get(flip.from) ?? flip.from;
          const toLabel = labels.get(flip.to) ?? flip.to;
          return (
            <g key={`${flip.t}-${index}`} data-testid="sweep-flip-tick">
              <title>{`Flip at t=${formatNumberIn(flip.t, 2)}: ${fromLabel} to ${toLabel}`}</title>
              <line
                x1={fx}
                y1={SWEEP_PAD_Y - 6}
                x2={fx}
                y2={SWEEP_H - 4}
                stroke="var(--verdigris)"
                strokeWidth={1}
                strokeDasharray="2 2"
              />
              <line
                x1={fx}
                y1={SWEEP_H - 8}
                x2={fx}
                y2={SWEEP_H}
                stroke="var(--verdigris)"
                strokeWidth={1.5}
              />
            </g>
          );
        })}
      </svg>
      <p className="sweep-card__legend">{legendText}</p>
    </article>
  );
}

export function Robustness({
  result,
  criteriaMeta,
  sensitivity,
  status,
  error,
  onRetry,
}: RobustnessProps) {
  const singleFeasible = isSingleFeasible(result);
  const labels = useMemo(() => buildPathwayLabelMap(result), [result]);

  const summary = useMemo(() => {
    if (!sensitivity || singleFeasible) {
      return null;
    }
    return summariseRobustness(sensitivity, result.winner, result.ranking.length);
  }, [sensitivity, result.winner, result.ranking.length, singleFeasible]);

  if (singleFeasible) {
    return (
      <section className="bp-section" aria-labelledby="robustness-heading">
        <div className="bp-section__head">
          <h2 id="robustness-heading" className="type-serif-32 bp-section__title">
            Robustness &amp; weight sweeps
          </h2>
        </div>
        <div className="robust__empty" role="status">
          <p className="type-small" style={{ margin: 0 }}>
            No alternatives to compare — only one pathway passes the eligibility gates.
          </p>
        </div>
      </section>
    );
  }

  const isLoading = status === 'loading';
  const showSkeleton = isLoading && !sensitivity;

  const sweepCriteria = criteriaMeta.filter(
    (c) => sensitivity && (sensitivity.sweeps[c.id]?.length ?? 0) > 0,
  );

  return (
    <section className="bp-section" aria-labelledby="robustness-heading">
      <div className="bp-section__head">
        <div>
          <h2 id="robustness-heading" className="type-serif-32 bp-section__title">
            Robustness &amp; weight sweeps
          </h2>
          <p className="type-meta bp-section__meta">
            {summary && !summary.noAlternatives
              ? `${summary.n} Monte Carlo draws (seed ${summary.seed}).`
              : 'Monte Carlo rank-1 share and one-at-a-time criterion weight sweeps.'}
          </p>
        </div>
        <div className="bp-section__actions">
          <button
            type="button"
            className="sheet-btn"
            disabled={isLoading}
            onClick={onRetry}
          >
            {isLoading ? 'Running…' : sensitivity ? 'Re-run sensitivity' : 'Run sensitivity'}
          </button>
        </div>
      </div>

      {error ? (
        <div className="bp-error" role="alert">
          <p className="bp-error__text">{error}</p>
          <button type="button" className="sheet-btn" onClick={onRetry}>
            Retry
          </button>
        </div>
      ) : null}

      {showSkeleton ? (
        <div
          className="skeleton-stack"
          role="status"
          aria-label="Loading robustness analysis"
        >
          <div className="skeleton-hatch skeleton-hatch--tall" />
          <div className="skeleton-hatch skeleton-hatch--bar" />
          <div className="skeleton-hatch skeleton-hatch--bar" />
          <div className="skeleton-hatch skeleton-hatch--bar" />
        </div>
      ) : null}

      {!showSkeleton && !sensitivity && !error ? (
        <div className="robust__empty">
          <span className="type-small">Sensitivity results have not been computed yet.</span>
          <button type="button" className="sheet-btn" onClick={onRetry}>
            Run sensitivity
          </button>
        </div>
      ) : null}

      {summary && summary.noAlternatives ? (
        <div className="robust__empty" role="status">
          <p className="type-small" style={{ margin: 0 }}>
            No alternatives to compare.
          </p>
        </div>
      ) : null}

      {summary && !summary.noAlternatives && sensitivity ? (
        <div
          className={isLoading ? 'blueprint__results is-loading' : undefined}
          style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
          aria-busy={isLoading}
        >
          <div
            className={`robust__verdict robust__verdict--${(summary.verdict ?? 'fragile').toLowerCase()}`}
            role="status"
          >
            <p className="robust__verdict-line">
              <span className="robust__verdict-word">{summary.verdict}</span>
              winner takes {formatPercent(summary.winnerShare, 0)} of {summary.n} draws.
            </p>
            <p className="robust__rule">{summary.rule}</p>
          </div>

          <div className="robust__bars" aria-label="Monte Carlo rank-1 share">
            {summary.shares.map((row) => {
              const label = labels.get(row.pathway) ?? row.pathway;
              const widthPct = Math.max(0, Math.min(100, row.share * 100));
              return (
                <div
                  key={row.pathway}
                  className={`robust__bar-row${row.isWinner ? ' robust__bar-row--winner' : ''}`}
                >
                  <div className="robust__bar-label-wrap">
                    <span className="robust__bar-label">{label}</span>
                    <span className="robust__bar-sub">
                      mean rank {formatNumberIn(row.meanRank, 2)}
                    </span>
                  </div>
                  <div className="robust__bar-track" role="presentation">
                    <div
                      className="robust__bar-fill"
                      style={{ width: `${widthPct.toFixed(1)}%` }}
                    />
                  </div>
                  <span className="robust__bar-pct">{formatPercent(row.share, 0)}</span>
                </div>
              );
            })}
          </div>

          {sweepCriteria.length > 0 ? (
            <div className="robust__sweeps" aria-label="Criterion weight sweeps">
              {sweepCriteria.map((criterion) => (
                <SweepChart
                  key={criterion.id}
                  criterion={criterion}
                  sensitivity={sensitivity}
                  winnerId={result.winner}
                  labels={labels}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
