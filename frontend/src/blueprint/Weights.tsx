import type { CriterionInfo, Method } from '../api/types';
import { formatPercent } from '../lib/format';

export interface WeightsProps {
  criteria: CriterionInfo[];
  weights: Record<string, number>;
  method: Method;
  onWeightChange: (criterionId: string, value: number) => void;
  onReset: () => void;
  onMethodChange: (method: Method) => void;
}

export function Weights({
  criteria,
  weights,
  method,
  onWeightChange,
  onReset,
  onMethodChange,
}: WeightsProps) {
  const total = criteria.reduce((sum, c) => sum + (weights[c.id] ?? 0), 0);

  return (
    <div className="weights" aria-label="Decision weights and method">
      <div className="weights__head">
        <h2 className="type-eyebrow input-panel__heading">Weights &amp; method</h2>
        <button type="button" className="sheet-btn" onClick={onReset}>
          Reset
        </button>
      </div>

      <p className="weights__caption">weights are yours, the model re-ranks live</p>

      <div className="method-toggle" role="group" aria-label="Scoring method">
        <button
          type="button"
          className="method-toggle__btn"
          aria-pressed={method === 'wsm'}
          onClick={() => onMethodChange('wsm')}
        >
          WSM
        </button>
        <button
          type="button"
          className="method-toggle__btn"
          aria-pressed={method === 'topsis'}
          onClick={() => onMethodChange('topsis')}
        >
          TOPSIS
        </button>
      </div>

      <div className="weights__list">
        {criteria.map((criterion) => {
          const value = weights[criterion.id] ?? 0;
          const sliderId = `weight-${criterion.id}`;
          return (
            <div className="weight-row" key={criterion.id}>
              <div className="weight-row__meta">
                <label className="weight-row__label" htmlFor={sliderId}>
                  {criterion.label}
                </label>
                <span className="weight-row__value">{formatPercent(value)}</span>
              </div>
              <input
                id={sliderId}
                className="weight-row__slider"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={Number(value.toFixed(4))}
                aria-label={`${criterion.label} weight`}
                aria-valuetext={formatPercent(value)}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (Number.isFinite(next)) {
                    onWeightChange(criterion.id, next);
                  }
                }}
              />
            </div>
          );
        })}
      </div>

      <div className="weight-row__meta">
        <span className="type-meta" style={{ color: 'var(--ink-64)' }}>
          Normalised sum
        </span>
        <span className="weight-row__value">{formatPercent(total)}</span>
      </div>
    </div>
  );
}
