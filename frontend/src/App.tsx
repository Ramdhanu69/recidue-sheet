import {
  Component,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { evaluate, exportXlsx, getPathways, getPresets, getSensitivity } from './api/client';
import { Detail } from './blueprint/Detail';
import { FlowDiagram } from './blueprint/FlowDiagram';
import { Honesty } from './blueprint/Honesty';
import { InputPanel } from './blueprint/InputPanel';
import { Matrix } from './blueprint/Matrix';
import { Robustness } from './blueprint/Robustness';
import { formatNumberIn, formatScore, formatTonnes } from './lib/format';
import { getWinner, isSingleFeasible } from './lib/rank';
import { hasProfileErrors, validateProfile } from './lib/validate';
import { Dimension } from './sheet/Dimension';
import { Loader } from './sheet/Loader';
import { ModeSwitch, readModeFromUrl, writeModeToUrl } from './sheet/ModeSwitch';
import { Sheet } from './sheet/Sheet';
import { StoreProvider, useStore, type AppMode } from './state/store';

const DEBOUNCE_MS = 250;

const LazyWorld = lazy(() => import('./implementation/World'));

interface ChunkBoundaryProps {
  onError: () => void;
  children: ReactNode;
}

interface ChunkBoundaryState {
  failed: boolean;
}

class ChunkErrorBoundary extends Component<ChunkBoundaryProps, ChunkBoundaryState> {
  state: ChunkBoundaryState = { failed: false };

  static getDerivedStateFromError(): ChunkBoundaryState {
    return { failed: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render(): ReactNode {
    if (this.state.failed) {
      return null;
    }
    return this.props.children;
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === 'AbortError'
    : error instanceof Error && error.name === 'AbortError';
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function AppShell() {
  const { state, dispatch } = useStore();
  const [modeNotice, setModeNotice] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [bootRetryNonce, setBootRetryNonce] = useState(0);
  const [sensitivityNonce, setSensitivityNonce] = useState(0);
  const [bootError, setBootError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerToggleRef = useRef<HTMLButtonElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const drawerWasOpenRef = useRef(false);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
  }, []);

  useEffect(() => {
    if (drawerOpen) {
      drawerWasOpenRef.current = true;
      drawerCloseRef.current?.focus();
    } else if (drawerWasOpenRef.current) {
      drawerWasOpenRef.current = false;
      drawerToggleRef.current?.focus();
    }
  }, [drawerOpen]);

  useEffect(() => {
    if (!drawerOpen) {
      return undefined;
    }
    function handleDrawerKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !state.selectedPathway) {
        event.preventDefault();
        closeDrawer();
      }
    }
    window.addEventListener('keydown', handleDrawerKeyDown);
    return () => window.removeEventListener('keydown', handleDrawerKeyDown);
  }, [drawerOpen, state.selectedPathway, closeDrawer]);

  const profileErrors = useMemo(
    () => (state.profile ? validateProfile(state.profile) : {}),
    [state.profile],
  );
  const isProfileValid = state.profile !== null && !hasProfileErrors(profileErrors);

  const handleModeChange = useCallback(
    (nextMode: AppMode) => {
      setModeNotice(null);
      setDrawerOpen(false);
      dispatch({ type: 'SET_MODE', mode: nextMode });
      writeModeToUrl(nextMode);
    },
    [dispatch],
  );

  const handleImplementationUnavailable = useCallback(
    (message: string) => {
      setModeNotice(message);
      dispatch({ type: 'SET_MODE', mode: 'blueprint' });
      writeModeToUrl('blueprint');
    },
    [dispatch],
  );

  const handleChunkError = useCallback(() => {
    handleImplementationUnavailable('Implementation view failed to load; staying in Blueprint.');
  }, [handleImplementationUnavailable]);

  // Keep mode synced with browser history navigation.
  useEffect(() => {
    function handlePopState() {
      dispatch({ type: 'SET_MODE', mode: readModeFromUrl() });
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [dispatch]);

  // Track font readiness for boot progress.
  useEffect(() => {
    let active = true;
    const fonts = document.fonts;
    if (!fonts?.ready) {
      dispatch({ type: 'SET_FONTS_READY' });
      return undefined;
    }
    void fonts.ready.then(() => {
      if (active) {
        dispatch({ type: 'SET_FONTS_READY' });
      }
    });
    return () => {
      active = false;
    };
  }, [dispatch]);

  // Initial metadata fetch: presets + pathways.
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function loadBoot() {
      try {
        setBootError(null);
        const [presets, pathwaysMeta] = await Promise.all([
          getPresets(controller.signal),
          getPathways(controller.signal),
        ]);
        if (cancelled) {
          return;
        }
        dispatch({ type: 'SET_PRESETS', presets });
        dispatch({ type: 'SET_PATHWAYS_META', meta: pathwaysMeta });
        if (presets.length > 0) {
          const initialPreset =
            presets.find((item) => item.id === 'food_processing') ?? presets[0];
          dispatch({ type: 'SELECT_PRESET', presetId: initialPreset.id });
        }
      } catch (err) {
        if (cancelled || isAbortError(err)) {
          return;
        }
        setBootError(err instanceof Error ? err.message : 'Failed to load initial model data.');
      }
    }

    void loadBoot();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [dispatch, bootRetryNonce]);

  // Debounced auto-evaluate with AbortController.
  useEffect(() => {
    if (!state.profile || !state.pathwaysMeta || !isProfileValid) {
      return undefined;
    }

    const controller = new AbortController();
    const requestPayload = {
      profile: state.profile,
      weights: state.weights,
      method: state.method,
    };

    const timer = window.setTimeout(() => {
      dispatch({ type: 'EVALUATE_START' });
      evaluate(requestPayload, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) {
            dispatch({ type: 'EVALUATE_SUCCESS', result });
          }
        })
        .catch((err) => {
          if (controller.signal.aborted || isAbortError(err)) {
            return;
          }
          dispatch({
            type: 'EVALUATE_ERROR',
            error: err instanceof Error ? err.message : 'Evaluation failed.',
          });
        });
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [state.profile, state.weights, state.method, state.pathwaysMeta, isProfileValid, dispatch, retryNonce]);

  // Request sensitivity after each settled evaluate (skip when only 1 feasible pathway).
  useEffect(() => {
    if (!state.result || !state.profile || !isProfileValid) {
      return undefined;
    }
    if (isSingleFeasible(state.result)) {
      return undefined;
    }

    const controller = new AbortController();
    dispatch({ type: 'SENSITIVITY_START' });
    getSensitivity(
      {
        profile: state.profile,
        weights: state.weights,
        method: state.method,
      },
      controller.signal,
    )
      .then((sensitivity) => {
        if (!controller.signal.aborted) {
          dispatch({ type: 'SENSITIVITY_SUCCESS', sensitivity });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted || isAbortError(err)) {
          return;
        }
        dispatch({
          type: 'SENSITIVITY_ERROR',
          error: err instanceof Error ? err.message : 'Sensitivity analysis failed.',
        });
      });

    return () => {
      controller.abort();
    };
    // Triggered by settled evaluation result or manual retry only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.result, sensitivityNonce, dispatch]);

  const handleExportXlsx = useCallback(async () => {
    if (!state.profile || !isProfileValid) {
      return;
    }
    const blob = await exportXlsx({
      profile: state.profile,
      weights: state.weights,
      method: state.method,
    });
    downloadBlob(blob, 'sludge-model.xlsx');
  }, [state.profile, state.weights, state.method, isProfileValid]);

  const winner = state.result ? getWinner(state.result) : null;
  const activePreset =
    state.activePresetId && state.activePresetId !== 'custom'
      ? state.presets.find((item) => item.id === state.activePresetId)
      : null;
  const presetName =
    state.activePresetId === 'custom' ? 'Custom' : activePreset?.label;
  const isEvaluating = state.status === 'loading';
  const activeError = bootError ?? state.error;

  const scale = state.result
    ? `Scale 1 : ${formatNumberIn(Math.max(1, Math.round(state.result.summary.wet_t)), 0)}`
    : 'Scale 1 : —';

  return (
    <>
      <Loader boot={state.boot} profileName={state.profile?.name} />
      <Sheet
      mode={state.mode}
      profileName={state.profile?.name ?? 'Awaiting evaluation'}
      presetName={presetName}
      scale={scale}
      readout={winner ? formatScore(winner.score) : '—'}
      readoutLabel="Winner score"
      headerCenter={
        <ModeSwitch
          mode={state.mode}
          onChange={handleModeChange}
          notice={modeNotice}
        />
      }
      footerExtra={
        <Honesty
          pathwaysMeta={state.pathwaysMeta}
          canExport={isProfileValid && state.pathwaysMeta !== null}
          onExportXlsx={handleExportXlsx}
        />
      }
    >
      {state.mode === 'implementation' ? (
        <div key="implementation" className="mode-panel">
          <ChunkErrorBoundary onError={handleChunkError}>
            <Suspense
              fallback={
                <div className="impl-stub__canvas">
                  <span className="type-small">Loading Implementation view…</span>
                </div>
              }
            >
              <LazyWorld
                onBackToBlueprint={() => handleModeChange('blueprint')}
                onUnavailable={handleImplementationUnavailable}
              />
            </Suspense>
          </ChunkErrorBoundary>
        </div>
      ) : (
        <div key="blueprint" className="mode-panel blueprint">
          {drawerOpen ? (
            <div
              className="input-drawer-backdrop"
              role="presentation"
              onClick={closeDrawer}
            />
          ) : null}
          <div
            id="blueprint-input-drawer"
            className={`input-drawer${drawerOpen ? ' is-open' : ''}`}
          >
            <InputPanel
              presets={state.presets}
              activePresetId={state.activePresetId}
              profile={state.profile}
              errors={profileErrors}
              criteria={state.pathwaysMeta?.criteria ?? []}
              weights={state.weights}
              method={state.method}
              onSelectPreset={(presetId) => dispatch({ type: 'SELECT_PRESET', presetId })}
              onProfileChange={(patch) => dispatch({ type: 'UPDATE_PROFILE', patch })}
              onWeightChange={(criterion, value) =>
                dispatch({ type: 'UPDATE_WEIGHT', criterion, value })
              }
              onResetWeights={() => dispatch({ type: 'RESET_WEIGHTS' })}
              onMethodChange={(method) => dispatch({ type: 'SET_METHOD', method })}
              onCloseDrawer={closeDrawer}
              drawerCloseRef={drawerCloseRef}
            />
          </div>

          <section className="blueprint__main" aria-label="Blueprint workspace">
            <div className="blueprint__headline">
              <div>
                <h1 className="type-serif-32">Sludge decision sheet</h1>
                <p
                  className="type-small blueprint__winner-line"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {winner ? (
                    <>
                      Rank 1:{' '}
                      <span className="blueprint__winner-name">{winner.label}</span> (
                      {state.result?.method.toUpperCase()} {formatScore(winner.score)})
                    </>
                  ) : (
                    'Select a preset or enter a valid sludge profile to evaluate.'
                  )}
                </p>
              </div>
              <div className="blueprint__dims">
                <button
                  ref={drawerToggleRef}
                  type="button"
                  className="sheet-btn input-drawer-toggle"
                  aria-expanded={drawerOpen}
                  aria-controls="blueprint-input-drawer"
                  onClick={() => setDrawerOpen((prev) => !prev)}
                >
                  {drawerOpen ? 'Hide inputs' : 'Inputs & weights'}
                </button>
                {isEvaluating ? (
                  <span className="type-eyebrow blueprint__status">Evaluating…</span>
                ) : null}
                {state.profile && Number.isFinite(state.profile.quantity_tpa) ? (
                  <Dimension label={formatTonnes(state.profile.quantity_tpa)} length={80} />
                ) : (
                  <Dimension label="Input feed pending" length={96} />
                )}
              </div>
            </div>

            {activeError ? (
              <div className="blueprint__error" role="alert">
                <span className="type-small">{activeError}</span>
                <button
                  type="button"
                  className="sheet-btn"
                  onClick={() => {
                    if (bootError) {
                      setBootRetryNonce((prev) => prev + 1);
                    } else {
                      setRetryNonce((prev) => prev + 1);
                    }
                  }}
                >
                  Retry
                </button>
              </div>
            ) : null}

            <div
              className={`blueprint__results${isEvaluating && state.result ? ' is-loading' : ''}`}
              aria-busy={isEvaluating}
            >
              {state.result ? (
                <>
                  <FlowDiagram
                    result={state.result}
                    onSelect={(pathway) => dispatch({ type: 'SELECT_PATHWAY', pathway })}
                  />
                  <Matrix
                    result={state.result}
                    criteriaMeta={state.pathwaysMeta?.criteria ?? []}
                    selectedPathway={state.selectedPathway}
                    onSelect={(pathway) => dispatch({ type: 'SELECT_PATHWAY', pathway })}
                  />
                  <Robustness
                    result={state.result}
                    criteriaMeta={state.pathwaysMeta?.criteria ?? []}
                    sensitivity={state.sensitivity}
                    status={state.sensitivityStatus}
                    error={state.sensitivityError}
                    onRetry={() => setSensitivityNonce((prev) => prev + 1)}
                  />
                </>
              ) : isEvaluating ? (
                <div
                  className="skeleton-stack"
                  role="status"
                  aria-label="Computing mass balance and pathway scores"
                >
                  <div className="skeleton-hatch skeleton-hatch--tall" />
                  <div className="skeleton-hatch skeleton-hatch--bar" />
                  <div className="skeleton-hatch skeleton-hatch--bar" />
                  <div className="skeleton-hatch skeleton-hatch--tall" />
                </div>
              ) : (
                <div className="blueprint__placeholder type-small">
                  No evaluation result yet.
                </div>
              )}
            </div>
          </section>
        </div>
      )}
      {state.result ? (
        <Detail
          result={state.result}
          pathwayId={state.selectedPathway}
          onClose={() => dispatch({ type: 'SELECT_PATHWAY', pathway: null })}
        />
      ) : null}
    </Sheet>
    </>
  );
}

export function App() {
  const initialMode = useMemo(() => readModeFromUrl(), []);
  return (
    <StoreProvider initial={{ mode: initialMode }}>
      <AppShell />
    </StoreProvider>
  );
}
