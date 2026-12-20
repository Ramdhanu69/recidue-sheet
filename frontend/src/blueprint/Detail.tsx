import { useEffect, useRef } from 'react';
import type { EvaluateResponse } from '../api/types';
import {
  formatGhg,
  formatInr,
  formatMwh,
  formatNumberIn,
  formatScore,
  formatTonnes,
} from '../lib/format';
import '../styles/blueprint-results.css';

export interface DetailProps {
  result: EvaluateResponse;
  pathwayId: string | null;
  onClose: () => void;
}

export function Detail({ result, pathwayId, onClose }: DetailProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!pathwayId) {
      return undefined;
    }
    const prev = document.activeElement;
    openerRef.current = prev instanceof HTMLElement ? prev : null;
    closeBtnRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (openerRef.current && openerRef.current.isConnected) {
        openerRef.current.focus();
      }
      openerRef.current = null;
    };
  }, [pathwayId]);

  if (!pathwayId) {
    return null;
  }

  const entry = result.ranking.find((item) => item.pathway === pathwayId) ?? null;
  const rejected = entry
    ? null
    : result.rejected.find((item) => item.pathway === pathwayId) ?? null;

  if (!entry && !rejected) {
    return null;
  }

  return (
    <div
      className="detail-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <aside
        className="detail-panel"
        role="dialog"
        aria-modal="true"
        aria-label={entry ? `${entry.label} detail` : `${rejected!.label} detail`}
      >
        <div className="detail-panel__head">
          <div>
            {entry ? (
              <div className="detail-panel__rank">
                {entry.rank === 1 ? 'Rank 1' : `Rank ${entry.rank}`}
              </div>
            ) : (
              <span className="matrix__gate-tag">Gate: {rejected!.gate}</span>
            )}
            <h2 className="detail-panel__title">{entry ? entry.label : rejected!.label}</h2>
            <p className="detail-panel__id">{pathwayId}</p>
          </div>
          <button ref={closeBtnRef} type="button" className="sheet-btn" onClick={onClose}>
            Close
          </button>
        </div>

        {rejected ? (
          <>
            <section className="detail-panel__section" aria-label="Rejection gate">
              <h3 className="type-eyebrow detail-panel__section-title">Eligibility gate</h3>
              <div className="detail-rejected-box hatch-reject">
                <span className="matrix__gate-tag" style={{ alignSelf: 'flex-start' }}>
                  {rejected.gate}
                </span>
                <p className="detail-rejected-box__reason">{rejected.reason}</p>
              </div>
              <p className="type-meta" style={{ margin: 0, color: 'var(--ink-64)' }}>
                This pathway carries no mass flow, cost, or ranking score because it failed an
                eligibility gate for the current sludge profile.
              </p>
            </section>

            <section className="detail-panel__section" aria-label="Basis">
              <h3 className="type-eyebrow detail-panel__section-title">Basis</h3>
              <p className="type-meta" style={{ margin: 0, color: 'var(--ink-64)' }}>
                <span className="basis-tag">assumption</span> Gate thresholds are indicative
                screening rules, not regulatory compliance certification.
              </p>
            </section>
          </>
        ) : entry ? (
          <>
            <section className="detail-panel__section" aria-label="Scores">
              <h3 className="type-eyebrow detail-panel__section-title">Scores</h3>
              <div className="detail-scores">
                <div
                  className={`detail-score-box${result.method === 'wsm' ? ' detail-score-box--active' : ''}`}
                >
                  <div className="detail-score-box__label">
                    WSM{result.method === 'wsm' ? ' · active' : ''}
                  </div>
                  <div className="detail-score-box__value">{formatScore(entry.score_wsm)}</div>
                </div>
                <div
                  className={`detail-score-box${result.method === 'topsis' ? ' detail-score-box--active' : ''}`}
                >
                  <div className="detail-score-box__label">
                    TOPSIS{result.method === 'topsis' ? ' · active' : ''}
                  </div>
                  <div className="detail-score-box__value">
                    {formatScore(entry.score_topsis)}
                  </div>
                </div>
              </div>
            </section>

            <section className="detail-panel__section" aria-label="Mass balance">
              <h3 className="type-eyebrow detail-panel__section-title">Mass balance</h3>
              <dl className="detail-kv">
                <dt>Wet sludge input</dt>
                <dd>{formatTonnes(entry.mass_balance.wet_t)}</dd>
                <dt>Dry solids</dt>
                <dd>{formatTonnes(entry.mass_balance.dry_t)}</dd>
                <dt>Final moisture</dt>
                <dd>{formatNumberIn(entry.mass_balance.final_moisture_pct, 1)}%</dd>
                <dt>Received at plant</dt>
                <dd>{formatTonnes(entry.mass_balance.received_t)}</dd>
                <dt>Water removed</dt>
                <dd>{formatTonnes(entry.mass_balance.water_removed_t)}</dd>
                <dt>Residue to landfill</dt>
                <dd>{formatTonnes(entry.mass_balance.residue_t_yr)}</dd>
                <dt>Energy output</dt>
                <dd>{formatMwh(entry.mass_balance.energy_mwh_yr)}</dd>
              </dl>
            </section>

            <section className="detail-panel__section" aria-label="Cost breakdown">
              <h3 className="type-eyebrow detail-panel__section-title">Annual cost (INR)</h3>
              <dl className="detail-kv">
                <dt>Pre-treatment</dt>
                <dd>{formatInr(entry.cost.pretreat)}</dd>
                <dt>Processing</dt>
                <dd>{formatInr(entry.cost.processing)}</dd>
                <dt>Haulage</dt>
                <dd>{formatInr(entry.cost.haul)}</dd>
                <dt>Revenue / credit</dt>
                <dd>{entry.cost.revenue > 0 ? `-${formatInr(entry.cost.revenue)}` : formatInr(0)}</dd>
                <dt className="detail-kv__total">Net annual total</dt>
                <dd className="detail-kv__total">{formatInr(entry.cost.total)}</dd>
                <dt>Cost per wet tonne</dt>
                <dd>{formatInr(entry.cost.per_wet_t)}</dd>
              </dl>
            </section>

            <section className="detail-panel__section" aria-label="Greenhouse gas emissions">
              <h3 className="type-eyebrow detail-panel__section-title">GHG balance</h3>
              <dl className="detail-kv">
                <dt>Net GHG emissions</dt>
                <dd>{formatGhg(entry.criteria.net_ghg_tco2e_yr ?? 0)}</dd>
              </dl>
            </section>

            <section className="detail-panel__section" aria-label="Notes">
              <h3 className="type-eyebrow detail-panel__section-title">Notes</h3>
              {entry.notes.length > 0 ? (
                <ul className="detail-notes">
                  {entry.notes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              ) : (
                <p className="type-meta" style={{ margin: 0, color: 'var(--ink-64)' }}>
                  No pathway adjustment notes for this profile.
                </p>
              )}
            </section>

            <section className="detail-panel__section" aria-label="Basis">
              <h3 className="type-eyebrow detail-panel__section-title">Basis</h3>
              <p className="type-meta" style={{ margin: 0, color: 'var(--ink-64)' }}>
                <span className="basis-tag">assumption</span> Cost rates, haulage factors, GHG
                emission factors, energy yields and qualitative criteria scores come from the
                backend indicative parameter table. Results rank options; they do not certify
                compliance.
              </p>
            </section>
          </>
        ) : null}
      </aside>
    </div>
  );
}
