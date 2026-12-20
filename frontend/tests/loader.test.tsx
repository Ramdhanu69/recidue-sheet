import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import {
  Loader,
  LOADER_OPEN_MS,
  LOADER_SESSION_KEY,
  LOADER_TIMEOUT_MS,
  computeBootPercent,
} from '../src/sheet/Loader';
import type { BootProgress } from '../src/state/store';

function boot(overrides?: Partial<BootProgress>): BootProgress {
  return {
    presetsLoaded: false,
    pathwaysLoaded: false,
    firstEvaluateDone: false,
    fontsReady: false,
    ...overrides,
  };
}

beforeEach(() => {
  window.sessionStorage.clear();
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

describe('computeBootPercent', () => {
  it('scores each of the four real boot milestones at 25%', () => {
    expect(computeBootPercent(boot())).toBe(0);
    expect(computeBootPercent(boot({ presetsLoaded: true }))).toBe(25);
    expect(computeBootPercent(boot({ presetsLoaded: true, pathwaysLoaded: true }))).toBe(50);
    expect(
      computeBootPercent(
        boot({ presetsLoaded: true, pathwaysLoaded: true, firstEvaluateDone: true }),
      ),
    ).toBe(75);
    expect(
      computeBootPercent(
        boot({
          presetsLoaded: true,
          pathwaysLoaded: true,
          firstEvaluateDone: true,
          fontsReady: true,
        }),
      ),
    ).toBe(100);
  });
});

describe('Loader component', () => {
  it('tracks real progress, opens with 500ms iris wipe at 100%, and marks sessionStorage', () => {
    const onDone = vi.fn();
    const { rerender } = render(<Loader boot={boot()} profileName="Food plant" onDone={onDone} />);

    expect(screen.getByText('Computing mass balance')).toBeTruthy();
    expect(screen.getByTestId('loader-percent').textContent).toBe('0%');

    rerender(<Loader boot={boot({ presetsLoaded: true })} profileName="Food plant" onDone={onDone} />);
    expect(screen.getByTestId('loader-percent').textContent).toBe('25%');

    rerender(
      <Loader
        boot={boot({ presetsLoaded: true, pathwaysLoaded: true, firstEvaluateDone: true })}
        profileName="Food plant"
        onDone={onDone}
      />,
    );
    expect(screen.getByTestId('loader-percent').textContent).toBe('75%');

    rerender(
      <Loader
        boot={boot({
          presetsLoaded: true,
          pathwaysLoaded: true,
          firstEvaluateDone: true,
          fontsReady: true,
        })}
        profileName="Food plant"
        onDone={onDone}
      />,
    );
    expect(screen.getByTestId('loader-percent').textContent).toBe('100%');
    expect(screen.getByTestId('sheet-loader').classList.contains('loader--opening')).toBe(true);
    expect(window.sessionStorage.getItem(LOADER_SESSION_KEY)).toBe('1');
    expect(onDone).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(LOADER_OPEN_MS);
    });
    expect(screen.queryByTestId('sheet-loader')).toBeNull();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('opens anyway after the 6s timeout even if boot steps stall', () => {
    const onDone = vi.fn();
    render(<Loader boot={boot({ presetsLoaded: true })} onDone={onDone} />);

    expect(screen.getByTestId('loader-percent').textContent).toBe('25%');

    act(() => {
      vi.advanceTimersByTime(LOADER_TIMEOUT_MS - 1);
    });
    expect(screen.getByTestId('sheet-loader').classList.contains('loader--opening')).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByTestId('sheet-loader').classList.contains('loader--opening')).toBe(true);
    expect(window.sessionStorage.getItem(LOADER_SESSION_KEY)).toBe('1');

    act(() => {
      vi.advanceTimersByTime(LOADER_OPEN_MS);
    });
    expect(screen.queryByTestId('sheet-loader')).toBeNull();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('skips rendering on reload when sessionStorage marks it seen', () => {
    window.sessionStorage.setItem(LOADER_SESSION_KEY, '1');
    const { container } = render(<Loader boot={boot()} />);
    expect(container.firstChild).toBeNull();
  });

  it('opens immediately (0ms) when prefers-reduced-motion is enabled', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );

    const onDone = vi.fn();
    render(
      <Loader
        boot={boot({
          presetsLoaded: true,
          pathwaysLoaded: true,
          firstEvaluateDone: true,
          fontsReady: true,
        })}
        onDone={onDone}
      />,
    );

    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(screen.queryByTestId('sheet-loader')).toBeNull();
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
