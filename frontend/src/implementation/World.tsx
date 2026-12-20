import { useEffect, useMemo, useRef, useState } from 'react';
import { formatScore } from '../lib/format';
import { getWinner } from '../lib/rank';
import { useStore } from '../state/store';
import {
  accessibleName,
  DEFAULT_LABEL_HEIGHT,
  DEFAULT_LABEL_WIDTH,
  labelLines,
  resolveLabelCollisions,
  type LabelBox,
} from './labels';
import {
  createWorldScene,
  derivePlantVisuals,
  isWebGLAvailable,
  type LabelFrame,
  type WorldScene,
} from './scene';
import '../styles/world.css';

export const WEBGL_UNAVAILABLE_NOTICE =
  'WebGL is not available in this browser, so the Implementation view stays on Blueprint.';

export interface WorldProps {
  onBackToBlueprint: () => void;
  onUnavailable: (message: string) => void;
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

export default function World({ onBackToBlueprint, onUnavailable }: WorldProps) {
  const { state, dispatch } = useStore();
  const { result, selectedPathway } = state;
  const visuals = useMemo(() => (result ? derivePlantVisuals(result) : []), [result]);
  const winner = result ? getWinner(result) : null;

  const viewportRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<WorldScene | null>(null);
  const labelRefs = useRef(new Map<string, HTMLDivElement>());
  const [ready, setReady] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    if (!isWebGLAvailable()) {
      onUnavailable(WEBGL_UNAVAILABLE_NOTICE);
      return undefined;
    }

    function applyLabels(frames: LabelFrame[]): void {
      const entries: Array<{ frame: LabelFrame; el: HTMLDivElement }> = [];
      const visibleBoxes: LabelBox[] = [];

      for (const frame of frames) {
        const el = labelRefs.current.get(frame.pathway);
        if (!el) continue;
        entries.push({ frame, el });
        if (!frame.visible) continue;
        const priority = el.classList.contains('world-label--winner')
          ? 0
          : el.classList.contains('world-label--feasible')
            ? 1
            : 2;
        visibleBoxes.push({
          pathway: frame.pathway,
          x: frame.x,
          y: frame.y,
          width: el.offsetWidth > 0 ? el.offsetWidth : DEFAULT_LABEL_WIDTH,
          height: el.offsetHeight > 0 ? el.offsetHeight : DEFAULT_LABEL_HEIGHT,
          priority,
        });
      }

      const adjustedY = resolveLabelCollisions(visibleBoxes);
      for (const { frame, el } of entries) {
        const y = adjustedY.get(frame.pathway) ?? frame.y;
        el.style.transform = `translate(${frame.x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        el.style.visibility = frame.visible ? 'visible' : 'hidden';
      }
    }

    let scene: WorldScene;
    try {
      scene = createWorldScene(viewport, {
        reducedMotion: prefersReducedMotion(),
        onPick: (pathway) => dispatch({ type: 'SELECT_PATHWAY', pathway }),
        onLabels: applyLabels,
      });
    } catch {
      onUnavailable(WEBGL_UNAVAILABLE_NOTICE);
      return undefined;
    }
    sceneRef.current = scene;
    scene.resize(viewport.clientWidth, viewport.clientHeight);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => scene.resize(viewport.clientWidth, viewport.clientHeight));
      observer.observe(viewport);
    }
    setReady(true);

    return () => {
      observer?.disconnect();
      scene.dispose();
      sceneRef.current = null;
      setReady(false);
    };
  }, [dispatch, onUnavailable]);

  useEffect(() => {
    sceneRef.current?.setVisuals(visuals);
  }, [visuals, ready]);

  useEffect(() => {
    sceneRef.current?.flyTo(selectedPathway);
  }, [selectedPathway, ready]);

  return (
    <section className="world" aria-label="Implementation view">
      <div className="impl-stub__strip">
        <span className="type-small">
          {state.profile?.name ?? 'No profile loaded'}
          {winner ? ` · #1 ${winner.label} (${formatScore(winner.score)})` : ''}
        </span>
        <button
          type="button"
          className="sheet-link-btn impl-stub__link type-small"
          onClick={onBackToBlueprint}
        >
          Back to Blueprint to change inputs
        </button>
      </div>

      <div className="world__viewport" ref={viewportRef}>
        <div className="world__labels" aria-hidden="true">
          {visuals.map((visual) => {
            const lines = labelLines(visual);
            return (
              <div
                key={visual.pathway}
                ref={(el) => {
                  if (el) labelRefs.current.set(visual.pathway, el);
                  else labelRefs.current.delete(visual.pathway);
                }}
                className={`world-label world-label--${visual.status}${
                  focused === visual.pathway || selectedPathway === visual.pathway
                    ? ' is-focused'
                    : ''
                }`}
              >
                <span className="world-label__rank">{lines.rank}</span>
                <span className="world-label__text">
                  <span className="world-label__title">{lines.title}</span>
                  <span className="world-label__meta">{lines.meta}</span>
                </span>
              </div>
            );
          })}
        </div>
        {result ? null : (
          <p className="world__empty type-small">No evaluation yet. Go back to Blueprint to enter a profile.</p>
        )}
        <p className="world__hint type-meta">
          Drag to rotate · scroll or pinch to zoom · Tab and Enter to inspect a plant · Esc to return
        </p>
      </div>

      <ul className="world__a11y-list" aria-label="Plants on the planet">
        {visuals.map((visual) => (
          <li key={visual.pathway}>
            <button
              type="button"
              onClick={() => dispatch({ type: 'SELECT_PATHWAY', pathway: visual.pathway })}
              onFocus={() => setFocused(visual.pathway)}
              onBlur={() => setFocused(null)}
            >
              {accessibleName(visual)}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
