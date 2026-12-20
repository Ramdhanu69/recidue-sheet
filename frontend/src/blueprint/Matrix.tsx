import { Fragment, useMemo, useState } from 'react';
import type { CriterionInfo, EvaluateResponse } from '../api/types';
import { formatCriterionValue, formatScore } from '../lib/format';
import { buildMatrixView, type MatrixSort } from '../lib/matrix';
import '../styles/blueprint-results.css';

export interface MatrixProps {
  result: EvaluateResponse;
  criteriaMeta: readonly CriterionInfo[];
  selectedPathway?: string | null;
  onSelect?: (pathway: string) => void;
}

export function Matrix({
  result,
  criteriaMeta,
  selectedPathway = null,
  onSelect,
}: MatrixProps) {
  const [sort, setSort] = useState<MatrixSort>({ criterion: null, direction: 'best' });

  const view = useMemo(
    () => buildMatrixView(result, criteriaMeta, sort.criterion ? sort : null),
    [result, criteriaMeta, sort],
  );

  function handleSortCriterion(criterionId: string) {
    setSort((prev) => {
      if (prev.criterion !== criterionId) {
        return { criterion: criterionId, direction: 'best' };
      }
      if (prev.direction === 'best') {
        return { criterion: criterionId, direction: 'worst' };
      }
      return { criterion: null, direction: 'best' };
    });
  }

  const activeCriterionLabel = sort.criterion
    ? criteriaMeta.find((item) => item.id === sort.criterion)?.label ?? sort.criterion
    : null;

  const singleWinner = view.singleFeasible ? result.ranking[0] : null;
  const activeMethod = result.method;

  return (
    <section className="bp-section" aria-labelledby="matrix-heading">
      <div className="bp-section__head">
        <div>
          <h2 id="matrix-heading" className="type-serif-32 bp-section__title">
            Decision matrix
          </h2>
          <p className="type-meta bp-section__meta">
            {activeCriterionLabel
              ? `Columns ordered by ${activeCriterionLabel} (${sort.direction === 'best' ? 'best first' : 'worst first'}); model ranking unchanged.`
              : 'Columns ordered by model rank. Click a criterion header to reorder columns.'}
          </p>
        </div>
        {sort.criterion ? (
          <div className="bp-section__actions">
            <button
              type="button"
              className="sheet-btn"
              onClick={() => setSort({ criterion: null, direction: 'best' })}
            >
              Reset column order
            </button>
          </div>
        ) : null}
      </div>

      {view.singleFeasible && singleWinner ? (
        <div className="single-feasible" role="status" aria-label="Single feasible pathway">
          <p className="single-feasible__head">
            <span className="single-feasible__winner">{singleWinner.label}</span> is the only
            legal route for this sludge profile. The remaining {result.rejected.length} pathways
            are listed under their eligibility gates.
          </p>
          {result.rejected.length > 0 ? (
            <ul className="single-feasible__gates">
              {result.rejected.map((item) => (
                <li key={item.pathway} className="single-feasible__gate-item">
                  <span className="single-feasible__gate-label">{item.label}</span>
                  <span className="single-feasible__gate-code">Gate: {item.gate}</span>
                  <span className="single-feasible__gate-reason">{item.reason}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {view.disagreement.disagrees && view.disagreement.message ? (
        <p className="matrix__disagreement" role="note">
          Method disagreement: {view.disagreement.message}.
        </p>
      ) : null}

      <div className="matrix__scroll">
        <table className="matrix__table" aria-label="Decision matrix">
          <caption>
            Raw criterion values with normalised 0 to 1 bars. Both WSM and TOPSIS scores are
            shown; active method is {activeMethod.toUpperCase()}.
          </caption>
          <thead>
            <tr>
              <th scope="col" className="matrix__corner">
                Criterion
              </th>
              {view.columns.map((col) => {
                const isSelected = selectedPathway === col.pathway;
                if (col.kind === 'rejected') {
                  return (
                    <th
                      key={col.pathway}
                      scope="col"
                      className={`matrix__col--rejected hatch-reject${isSelected ? ' matrix__col--selected' : ''}`}
                      title={`Gate ${col.gate}: ${col.reason}`}
                    >
                      <button
                        type="button"
                        className="matrix__pathway-btn"
                        aria-label={`${col.label}, rejected at gate ${col.gate}: ${col.reason}. View detail.`}
                        onClick={onSelect ? () => onSelect(col.pathway) : undefined}
                      >
                        <span className="matrix__gate-tag">
                          Gate:{' '}
                          {col.gate.split('_').map((part, idx, arr) => (
                            <Fragment key={idx}>
                              {part}
                              {idx < arr.length - 1 ? (
                                <>
                                  _<wbr />
                                </>
                              ) : null}
                            </Fragment>
                          ))}
                        </span>
                        <span className="matrix__pathway-label">{col.label}</span>
                      </button>
                    </th>
                  );
                }
                return (
                  <th
                    key={col.pathway}
                    scope="col"
                    className={`${col.isWinner ? 'matrix__col--winner' : ''}${isSelected ? ' matrix__col--selected' : ''}`.trim() || undefined}
                  >
                    <button
                      type="button"
                      className="matrix__pathway-btn"
                      aria-label={`Rank ${col.rank}, ${col.label}${col.isWinner ? ', winner' : ''}. View detail.`}
                      onClick={onSelect ? () => onSelect(col.pathway) : undefined}
                    >
                      <span className="matrix__pathway-rank">{col.rank}</span>
                      <span className="matrix__pathway-label">{col.label}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {view.rows.map((row) => {
              const isSorted = sort.criterion === row.criterion.id;
              const indicator = isSorted ? (sort.direction === 'best' ? '↓' : '↑') : '';
              return (
                <tr key={row.criterion.id}>
                  <th
                    scope="row"
                    className="matrix__row-header"
                    aria-sort={
                      isSorted
                        ? sort.direction === 'best'
                          ? 'descending'
                          : 'ascending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      className="matrix__sort-btn"
                      onClick={() => handleSortCriterion(row.criterion.id)}
                      aria-label={`Sort columns by ${row.criterion.label}`}
                    >
                      <span className="matrix__criterion-top">
                        <span className="matrix__criterion-label">{row.criterion.label}</span>
                        {indicator ? (
                          <span className="matrix__sort-indicator" aria-hidden="true">
                            {indicator}
                          </span>
                        ) : null}
                      </span>
                      <span className="matrix__criterion-meta">
                        {row.criterion.direction === 'min' ? 'lower better' : 'higher better'} ·{' '}
                        {row.criterion.unit}
                      </span>
                    </button>
                  </th>
                  {row.cells.map((cell) => {
                    const isSelected = selectedPathway === cell.pathway;
                    if (cell.rejected) {
                      return (
                        <td
                          key={cell.pathway}
                          className={`matrix__col--rejected hatch-reject${isSelected ? ' matrix__col--selected' : ''}`}
                        >
                          <span className="matrix__rejected-dash" aria-label="Rejected">
                            —
                          </span>
                        </td>
                      );
                    }
                    const norm =
                      typeof cell.normalised === 'number'
                        ? Math.max(0, Math.min(1, cell.normalised))
                        : 0;
                    const rawText =
                      typeof cell.raw === 'number'
                        ? formatCriterionValue(row.criterion.id, cell.raw)
                        : '—';
                    return (
                      <td
                        key={cell.pathway}
                        className={`${cell.isWinner ? 'matrix__col--winner' : ''}${isSelected ? ' matrix__col--selected' : ''}`.trim() || undefined}
                      >
                        <span className="matrix__cell-val">{rawText}</span>
                        <div
                          className="matrix__bar-track"
                          role="presentation"
                          title={`Normalised: ${formatScore(norm)}`}
                        >
                          <div
                            className="matrix__bar-fill"
                            style={{ width: `${(norm * 100).toFixed(1)}%` }}
                          />
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>

          <tfoot>
            <tr
              className={`matrix__score-row${activeMethod === 'wsm' ? ' matrix__score-row--active' : ''}`}
            >
              <th scope="row">
                WSM score
                {activeMethod === 'wsm' ? (
                  <span className="matrix__score-active-tag">active</span>
                ) : null}
              </th>
              {view.columns.map((col) => {
                const isSelected = selectedPathway === col.pathway;
                if (col.kind === 'rejected') {
                  return (
                    <td
                      key={col.pathway}
                      className={`matrix__col--rejected hatch-reject${isSelected ? ' matrix__col--selected' : ''}`}
                    >
                      <span className="matrix__rejected-dash">—</span>
                    </td>
                  );
                }
                return (
                  <td
                    key={col.pathway}
                    className={`${col.isWinner ? 'matrix__col--winner' : ''}${isSelected ? ' matrix__col--selected' : ''}`.trim() || undefined}
                  >
                    <span className="matrix__score-val">{formatScore(col.entry.score_wsm)}</span>
                  </td>
                );
              })}
            </tr>
            <tr
              className={`matrix__score-row${activeMethod === 'topsis' ? ' matrix__score-row--active' : ''}`}
            >
              <th scope="row">
                TOPSIS score
                {activeMethod === 'topsis' ? (
                  <span className="matrix__score-active-tag">active</span>
                ) : null}
              </th>
              {view.columns.map((col) => {
                const isSelected = selectedPathway === col.pathway;
                if (col.kind === 'rejected') {
                  return (
                    <td
                      key={col.pathway}
                      className={`matrix__col--rejected hatch-reject${isSelected ? ' matrix__col--selected' : ''}`}
                    >
                      <span className="matrix__rejected-dash">—</span>
                    </td>
                  );
                }
                return (
                  <td
                    key={col.pathway}
                    className={`${col.isWinner ? 'matrix__col--winner' : ''}${isSelected ? ' matrix__col--selected' : ''}`.trim() || undefined}
                  >
                    <span className="matrix__score-val">
                      {formatScore(col.entry.score_topsis)}
                    </span>
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
