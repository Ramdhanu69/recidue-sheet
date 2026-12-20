import { useEffect, useRef, useState } from 'react';
import type { BootProgress } from '../state/store';
import { Corners } from './Corners';
import { TitleBlock } from './TitleBlock';
import '../styles/loader.css';

export const LOADER_SESSION_KEY = 'evs_loader_seen';
export const LOADER_TIMEOUT_MS = 6000;
export const LOADER_OPEN_MS = 500;

export function computeBootPercent(boot: BootProgress): number {
  let done = 0;
  if (boot.presetsLoaded) done += 1;
  if (boot.pathwaysLoaded) done += 1;
  if (boot.firstEvaluateDone) done += 1;
  if (boot.fontsReady) done += 1;
  return done * 25;
}

export function hasSeenLoader(): boolean {
  try {
    return window.sessionStorage.getItem(LOADER_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markLoaderSeen(): void {
  try {
    window.sessionStorage.setItem(LOADER_SESSION_KEY, '1');
  } catch {
    // Ignore storage failures (private mode, restricted iframes).
  }
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

type LoaderPhase = 'loading' | 'opening' | 'done';

export interface LoaderProps {
  boot: BootProgress;
  profileName?: string;
  onDone?: () => void;
}

const MILESTONES: ReadonlyArray<{ key: keyof BootProgress; label: string }> = [
  { key: 'presetsLoaded', label: 'Presets' },
  { key: 'pathwaysLoaded', label: 'Pathways' },
  { key: 'firstEvaluateDone', label: 'Evaluate' },
  { key: 'fontsReady', label: 'Fonts' },
];

export function Loader({ boot, profileName, onDone }: LoaderProps) {
  const [phase, setPhase] = useState<LoaderPhase>(() => (hasSeenLoader() ? 'done' : 'loading'));
  const openedRef = useRef(phase !== 'loading');
  const openTimerRef = useRef<number | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const percent = computeBootPercent(boot);

  function triggerOpen() {
    if (openedRef.current) {
      return;
    }
    openedRef.current = true;
    markLoaderSeen();
    setPhase('opening');

    const delay = prefersReducedMotion() ? 0 : LOADER_OPEN_MS;
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = null;
      setPhase('done');
      onDoneRef.current?.();
    }, delay);
  }

  // Open as soon as all four real boot steps settle.
  useEffect(() => {
    if (phase === 'loading' && percent >= 100) {
      triggerOpen();
    }
  }, [phase, percent]);

  // Hard 6-second cap so a slow API or font never traps the user.
  useEffect(() => {
    if (phase !== 'loading') {
      return undefined;
    }
    const capTimer = window.setTimeout(() => {
      triggerOpen();
    }, LOADER_TIMEOUT_MS);

    return () => {
      window.clearTimeout(capTimer);
    };
  }, [phase]);

  // Clean up iris transition timer only on unmount.
  useEffect(() => {
    return () => {
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
    };
  }, []);

  if (phase === 'done') {
    return null;
  }

  const isOpening = phase === 'opening';

  return (
    <div
      className={`loader${isOpening ? ' loader--opening' : ''}`}
      role={isOpening ? undefined : 'status'}
      aria-live={isOpening ? undefined : 'polite'}
      aria-label={isOpening ? undefined : 'Computing mass balance'}
      aria-hidden={isOpening ? true : undefined}
      data-testid="sheet-loader"
    >
      <div className="loader__grid" aria-hidden="true" />
      <Corners />

      <div className="loader__frame">
        <header className="loader__header">
          <TitleBlock sheetNumber="01" profileName={profileName ?? 'Initialising sheet'} />
          <div className="loader__meta type-meta">
            <span>Drafting sheet</span>
            <span className="tabular-nums">4 checks · 6s cap</span>
          </div>
        </header>

        <div className="loader__center" aria-hidden="true">
          <svg
            className="loader__sphere"
            viewBox="0 0 220 220"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <g className="loader__sphere-spin">
              <circle cx="110" cy="110" r="88" stroke="currentColor" strokeWidth="1" />
              <ellipse cx="110" cy="110" rx="88" ry="30" stroke="currentColor" strokeWidth="0.9" />
              <ellipse cx="110" cy="110" rx="88" ry="62" stroke="currentColor" strokeWidth="0.7" strokeOpacity="0.6" />
              <ellipse cx="110" cy="110" rx="34" ry="88" stroke="currentColor" strokeWidth="0.9" />
              <ellipse
                cx="110"
                cy="110"
                rx="64"
                ry="88"
                stroke="var(--verdigris)"
                strokeWidth="1.2"
              />
              <line x1="22" y1="110" x2="198" y2="110" stroke="currentColor" strokeWidth="0.7" strokeOpacity="0.5" />
              <line x1="110" y1="22" x2="110" y2="198" stroke="currentColor" strokeWidth="0.7" strokeOpacity="0.5" />
            </g>
            <circle cx="110" cy="110" r="98" stroke="var(--line)" strokeWidth="1" strokeDasharray="3 4" />
          </svg>
        </div>

        <footer className="loader__footer">
          <div className="loader__readout">
            <span className="type-eyebrow loader__label">Computing mass balance</span>
            <div className="type-serif-128 loader__percent tabular-nums" data-testid="loader-percent">
              {percent}%
            </div>
            <div className="loader__track" role="presentation">
              <div className="loader__fill" style={{ width: `${percent}%` }} />
            </div>
          </div>

          <ul className="loader__milestones" aria-label="Startup checks">
            {MILESTONES.map((item) => {
              const ready = boot[item.key];
              return (
                <li
                  key={item.key}
                  className={`loader__milestone type-meta${ready ? ' is-ready' : ''}`}
                >
                  <span className="loader__dot" aria-hidden="true" />
                  <span>{item.label}</span>
                  <span className="tabular-nums">{ready ? '25%' : '0%'}</span>
                </li>
              );
            })}
          </ul>
        </footer>
      </div>
    </div>
  );
}
