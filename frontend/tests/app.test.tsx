import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { App } from '../src/App';
import { CRITERIA_META, foodFixture, textileFixture } from './fixtures';
import type { PathwaysOut, PresetOut } from '../src/api/types';

const PRESETS: PresetOut[] = [
  {
    id: 'food_processing',
    label: 'Food processing',
    description: 'High organic sludge',
    profile: {
      name: 'Food processing plant',
      industry: 'food',
      quantity_tpa: 3000,
      moisture_pct: 82,
      organic_pct: 75,
      cv_dry_kcal_kg: 3800,
      metals_mg_kg: { cr: 10, ni: 5, zn: 80, cu: 20, pb: 5, cd: 0.5 },
      hazardous: false,
      haul_distance_km: 100,
      local_distance_km: 20,
    },
  },
  {
    id: 'textile_dyeing',
    label: 'Textile dyeing',
    description: 'Dye house sludge',
    profile: {
      name: 'Textile dyeing mill',
      industry: 'textile',
      quantity_tpa: 2500,
      moisture_pct: 80,
      organic_pct: 52,
      cv_dry_kcal_kg: 2600,
      metals_mg_kg: { cr: 120, ni: 40, zn: 250, cu: 150, pb: 30, cd: 2 },
      hazardous: true,
      haul_distance_km: 100,
      local_distance_km: 20,
    },
  },
];

const PATHWAYS_META: PathwaysOut = {
  pathways: foodFixture.ranking.map((r) => ({
    id: r.pathway,
    label: r.label,
    description: `${r.label} description`,
    haul: 'common',
  })),
  criteria: CRITERIA_META,
  default_weights: foodFixture.weights,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('App auto-evaluate and mode switch', () => {
  it('loads presets, evaluates, dims while switching preset, updates winner, and switches mode without refetching', async () => {
    let evaluateCalls = 0;
    let pendingResolve: ((resp: Response) => void) | null = null;
    const signals: AbortSignal[] = [];

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return Promise.resolve(jsonResponse(PRESETS));
      }
      if (url === '/api/pathways') {
        return Promise.resolve(jsonResponse(PATHWAYS_META));
      }
      if (url === '/api/evaluate') {
        evaluateCalls += 1;
        if (init?.signal) {
          signals.push(init.signal);
        }
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          profile?: { industry?: string };
        };
        if (body.profile?.industry === 'textile') {
          return new Promise<Response>((resolve) => {
            pendingResolve = resolve;
          });
        }
        return Promise.resolve(jsonResponse(foodFixture));
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(<App />);

    await waitFor(
      () => {
        expect(container.querySelector('.blueprint__winner-name')?.textContent).toBe(
          'Anaerobic digestion',
        );
      },
      { timeout: 2000 },
    );
    expect(evaluateCalls).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Textile dyeing' }));

    await waitFor(
      () => {
        expect(evaluateCalls).toBe(2);
      },
      { timeout: 2000 },
    );
    expect(container.querySelector('.blueprint__results.is-loading')).toBeTruthy();

    await act(async () => {
      pendingResolve?.(jsonResponse(textileFixture));
    });

    await waitFor(() => {
      expect(container.querySelector('.blueprint__winner-name')?.textContent).toBe(
        'Cement kiln co-processing',
      );
    });
    expect(container.querySelector('.blueprint__results.is-loading')).toBeNull();

    // Switching to Implementation keeps result without refetching /api/evaluate.
    fireEvent.click(screen.getByRole('button', { name: 'Implementation' }));
    await waitFor(() => {
      expect(screen.getByText('Back to Blueprint to change inputs')).toBeTruthy();
    });
    expect(evaluateCalls).toBe(2);
    expect(window.location.search).toContain('mode=implementation');
  });

  it('aborts stale evaluate request when preset changes mid-flight', async () => {
    const capturedSignals: AbortSignal[] = [];

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return Promise.resolve(jsonResponse(PRESETS));
      }
      if (url === '/api/pathways') {
        return Promise.resolve(jsonResponse(PATHWAYS_META));
      }
      if (url === '/api/evaluate') {
        if (init?.signal) {
          capturedSignals.push(init.signal);
        }
        return new Promise<Response>(() => {
          // Intentionally never settles to verify abort.
        });
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    await waitFor(() => expect(capturedSignals.length).toBe(1), { timeout: 2000 });
    expect(capturedSignals[0].aborted).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Textile dyeing' }));
    await waitFor(() => expect(capturedSignals[0].aborted).toBe(true));
  });

  it('blocks /api/evaluate when a profile field is invalid', async () => {
    let evaluateCalls = 0;

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return Promise.resolve(jsonResponse(PRESETS));
      }
      if (url === '/api/pathways') {
        return Promise.resolve(jsonResponse(PATHWAYS_META));
      }
      if (url === '/api/evaluate') {
        evaluateCalls += 1;
        return Promise.resolve(jsonResponse(foodFixture));
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    await waitFor(() => expect(screen.getByLabelText('Moisture (%)')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Moisture (%)'), { target: { value: '120' } });

    await new Promise((r) => setTimeout(r, 350));
    expect(screen.getByText('Must be between 0 and 99.')).toBeTruthy();
    expect(evaluateCalls).toBe(0);
  });
});
