import { useState } from 'react';
import type { PathwaysOut } from '../api/types';
import { formatPercent } from '../lib/format';

export interface HonestyProps {
  pathwaysMeta: PathwaysOut | null;
  canExport: boolean;
  onExportXlsx: () => Promise<void>;
}

export function Honesty({ pathwaysMeta, canExport, onExportXlsx }: HonestyProps) {
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function handleExport() {
    if (!canExport || exporting) {
      return;
    }
    setExporting(true);
    setExportError(null);
    try {
      await onExportXlsx();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed.';
      setExportError(msg);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="honesty">
      <div className="honesty__bar">
        <p className="type-meta honesty__copy">
          All cost, distance and threshold parameters are indicative assumptions, not measurements.
          Results rank options; they do not certify compliance.
        </p>
        <div className="honesty__actions">
          <button
            type="button"
            className="sheet-link-btn type-meta"
            aria-expanded={open}
            aria-controls="honesty-parameter-panel"
            onClick={() => setOpen((prev) => !prev)}
          >
            {open ? 'Hide parameter basis' : 'Parameter basis'}
          </button>
          <button
            type="button"
            className="sheet-btn sheet-btn--primary"
            disabled={!canExport || exporting}
            onClick={() => {
              void handleExport();
            }}
          >
            {exporting ? 'Exporting…' : 'Export .xlsx'}
          </button>
        </div>
      </div>

      {exportError ? (
        <p className="honesty__error" role="alert">
          {exportError}
        </p>
      ) : null}

      {open ? (
        <section
          id="honesty-parameter-panel"
          className="honesty__panel"
          aria-label="Parameter basis table"
        >
          <div className="honesty__panel-head">
            <h3 className="type-eyebrow" style={{ margin: 0, color: 'var(--ink)' }}>
              Model metadata &amp; basis (from GET /api/pathways)
            </h3>
            <button
              type="button"
              className="sheet-btn"
              onClick={() => setOpen(false)}
            >
              Close
            </button>
          </div>

          <p className="type-meta honesty__panel-note">
            Every numeric cost, gate threshold, emission factor and qualitative score in the
            backend parameter table carries basis &ldquo;assumption&rdquo; (order-of-magnitude
            indicative values, not site measurements). Numeric table constants are held inside the
            backend and are not returned by <code>GET /api/pathways</code>.
          </p>

          {pathwaysMeta ? (
            <>
              <div className="honesty__table-wrap">
                <table className="honesty__table">
                  <thead>
                    <tr>
                      <th>Criterion</th>
                      <th>Direction</th>
                      <th>Unit</th>
                      <th>Default weight</th>
                      <th>Basis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pathwaysMeta.criteria.map((criterion) => (
                      <tr key={criterion.id}>
                        <td>
                          {criterion.label}{' '}
                          <span style={{ color: 'var(--ink-46)' }}>({criterion.id})</span>
                        </td>
                        <td>{criterion.direction}</td>
                        <td>{criterion.unit}</td>
                        <td>
                          {formatPercent(pathwaysMeta.default_weights[criterion.id] ?? 0)}
                        </td>
                        <td>
                          <span className="basis-tag">assumption</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="honesty__table-wrap">
                <table className="honesty__table">
                  <thead>
                    <tr>
                      <th>Pathway</th>
                      <th>Haul class</th>
                      <th>Description</th>
                      <th>Basis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pathwaysMeta.pathways.map((pathway) => (
                      <tr key={pathway.id}>
                        <td>
                          {pathway.label}{' '}
                          <span style={{ color: 'var(--ink-46)' }}>({pathway.id})</span>
                        </td>
                        <td>{pathway.haul}</td>
                        <td>{pathway.description}</td>
                        <td>
                          <span className="basis-tag">assumption</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="type-meta" style={{ margin: 0, color: 'var(--ink-64)' }}>
              Pathway metadata has not loaded yet.
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
}
