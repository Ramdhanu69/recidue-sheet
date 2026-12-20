import { useEffect } from 'react';
import type { AppMode } from '../state/store';

export function readModeFromUrl(search = window.location.search): AppMode {
  const params = new URLSearchParams(search);
  const value = params.get('mode');
  return value === 'implementation' ? 'implementation' : 'blueprint';
}

export function writeModeToUrl(mode: AppMode): void {
  const url = new URL(window.location.href);
  url.searchParams.set('mode', mode);
  window.history.replaceState(null, '', url.toString());
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export interface ModeSwitchProps {
  mode: AppMode;
  onChange: (mode: AppMode) => void;
  notice?: string | null;
}

export function ModeSwitch({ mode, onChange, notice }: ModeSwitchProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (isEditableTarget(event.target)) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'b') {
        onChange('blueprint');
      } else if (key === 'i') {
        onChange('implementation');
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onChange]);

  return (
    <div>
      <div className="mode-switch" role="group" aria-label="Sheet view mode">
        <button
          type="button"
          className="mode-switch__btn"
          aria-pressed={mode === 'blueprint'}
          onClick={() => onChange('blueprint')}
        >
          Blueprint
        </button>
        <button
          type="button"
          className="mode-switch__btn"
          aria-pressed={mode === 'implementation'}
          onClick={() => onChange('implementation')}
        >
          Implementation
        </button>
      </div>
      {notice ? (
        <div className="mode-switch__notice" role="status">
          {notice}
        </div>
      ) : null}
    </div>
  );
}
