import type { ReactNode } from 'react';
import { Corners } from './Corners';
import { TitleBlock } from './TitleBlock';

export type SheetMode = 'blueprint' | 'implementation';

export interface SheetProps {
  mode?: SheetMode;
  profileName?: string;
  presetName?: string;
  scale?: string;
  readout?: ReactNode;
  readoutLabel?: string;
  headerCenter?: ReactNode;
  footerExtra?: ReactNode;
  children?: ReactNode;
}

export function Sheet({
  mode = 'blueprint',
  profileName,
  presetName,
  scale = 'Scale 1 : —',
  readout = '—',
  readoutLabel = 'Score',
  headerCenter,
  footerExtra,
  children,
}: SheetProps) {
  const sheetNumber = mode === 'implementation' ? '02' : '01';
  const modeLabel = mode === 'implementation' ? 'Implementation' : 'Blueprint';

  return (
    <div
      className={`sheet${mode === 'implementation' ? ' sheet--implementation' : ''}`}
      data-mode={mode}
    >
      <a className="skip-link type-small" href="#sheet-main">
        Skip to sheet content
      </a>
      <div className="sheet__grid" aria-hidden="true" />
      <Corners />
      <div className="sheet__frame">
        <header className="sheet__header">
          <TitleBlock sheetNumber={sheetNumber} profileName={profileName} />
          <div className="sheet__header-center">{headerCenter}</div>
          <div className="sheet-info type-meta">
            <span className="sheet-info__primary">
              Sheet {sheetNumber}, {modeLabel}
            </span>
            <span className="tabular-nums">{scale}</span>
            {presetName ? <span>{presetName}</span> : null}
          </div>
        </header>
        <main id="sheet-main" className="sheet__main" tabIndex={-1}>
          {children}
        </main>
        <footer className="sheet__footer">
          <div className="sheet__readout">
            <span className="type-eyebrow sheet__readout-label">
              {readoutLabel}
            </span>
            <div className="type-serif-84 sheet__readout-value">{readout}</div>
          </div>
          {footerExtra ? (
            <div className="sheet__footer-extra">{footerExtra}</div>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
