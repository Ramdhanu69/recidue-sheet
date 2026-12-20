import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { App } from '../src/App';
import { CRITERIA_META, electroplatingFixture, foodFixture, textileFixture } from './fixtures';
import type { PathwaysOut, PresetOut, SensitivityResponse } from '../src/api/types';

// jsdom has no WebGL: stand in for the three.js scene so the World component itself runs.
const webgl = vi.hoisted(() => ({ available: true }));
vi.mock('../src/implementation/scene', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/implementation/scene')>();
  return {
    ...actual,
    isWebGLAvailable: () => webgl.available,
    createWorldScene: () => ({
      setVisuals: () => undefined,
      flyTo: () => undefined,
      resize: () => undefined,
      dispose: () => undefined,
    }),
  };
});

const SENSITIVITY_STUB: SensitivityResponse = {
  sweeps: {
    cost_total_inr_yr: [
      { t: 0, winner: 'anaerobic_digestion', order: ['anaerobic_digestion', 'cement_coprocessing'] },
      { t: 1, winner: 'cement_coprocessing', order: ['cement_coprocessing', 'anaerobic_digestion'] },
    ],
  },
  flips: [
    {
      criterion: 'cost_total_inr_yr',
      t: 0.5,
      from: 'anaerobic_digestion',
      to: 'cement_coprocessing',
    },
  ],
  robustness: {
    n: 200,
    seed: 7,
    share_first: { anaerobic_digestion: 0.56, cement_coprocessing: 0.44 },
    mean_rank: { anaerobic_digestion: 1.44, cement_coprocessing: 1.56 },
  },
};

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
  {
    id: 'electroplating',
    label: 'Electroplating',
    description: 'High metal sludge',
    profile: {
      name: 'Electroplating shop',
      industry: 'electroplating',
      quantity_tpa: 600,
      moisture_pct: 75,
      organic_pct: 6,
      cv_dry_kcal_kg: 0,
      metals_mg_kg: { cr: 18000, ni: 9000, zn: 14000, cu: 7000, pb: 400, cd: 60 },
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
      if (url === '/api/sensitivity') {
        return Promise.resolve(jsonResponse(SENSITIVITY_STUB));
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
    // The 3D world is driven by the same stored result: textile winner is rank 1.
    expect(
      screen.getByRole('button', { name: /^Rank 1, Cement kiln co-processing, .*recommended$/ }),
    ).toBeTruthy();

    // And back again: the Blueprint result is still there, still no refetch.
    fireEvent.click(screen.getByText('Back to Blueprint to change inputs'));
    await waitFor(() => {
      expect(container.querySelector('.blueprint__winner-name')?.textContent).toBe(
        'Cement kiln co-processing',
      );
    });
    await new Promise((r) => setTimeout(r, 350));
    expect(evaluateCalls).toBe(2);
  });

  it('stays in Blueprint with a notice when WebGL is unavailable, keeping the result', async () => {
    webgl.available = false;
    let evaluateCalls = 0;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') return Promise.resolve(jsonResponse(PRESETS));
      if (url === '/api/pathways') return Promise.resolve(jsonResponse(PATHWAYS_META));
      if (url === '/api/sensitivity') return Promise.resolve(jsonResponse(SENSITIVITY_STUB));
      if (url === '/api/evaluate') {
        evaluateCalls += 1;
        return Promise.resolve(jsonResponse(foodFixture));
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const { container } = render(<App />);
      await waitFor(
        () =>
          expect(container.querySelector('.blueprint__winner-name')?.textContent).toBe(
            'Anaerobic digestion',
          ),
        { timeout: 2000 },
      );

      fireEvent.click(screen.getByRole('button', { name: 'Implementation' }));
      await waitFor(() => expect(screen.getByText(/WebGL is not available/)).toBeTruthy());
      expect(container.querySelector('.blueprint__winner-name')?.textContent).toBe(
        'Anaerobic digestion',
      );
      expect(window.location.search).toContain('mode=blueprint');
      expect(evaluateCalls).toBe(1);
    } finally {
      webgl.available = true;
    }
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
      if (url === '/api/sensitivity') {
        return Promise.resolve(jsonResponse(SENSITIVITY_STUB));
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

  it('shows inline error with retry while preserving previous result and selected preset', async () => {
    let textileAttempts = 0;

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return Promise.resolve(jsonResponse(PRESETS));
      }
      if (url === '/api/pathways') {
        return Promise.resolve(jsonResponse(PATHWAYS_META));
      }
      if (url === '/api/sensitivity') {
        return Promise.resolve(jsonResponse(SENSITIVITY_STUB));
      }
      if (url === '/api/evaluate') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          profile?: { industry?: string };
        };
        if (body.profile?.industry === 'textile') {
          textileAttempts += 1;
          if (textileAttempts === 1) {
            return Promise.resolve(jsonResponse({ detail: 'Backend unavailable' }, 503));
          }
          return Promise.resolve(jsonResponse(textileFixture));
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

    fireEvent.click(screen.getByRole('button', { name: 'Textile dyeing' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Backend unavailable');
    });
    // Previous result is preserved on error.
    expect(container.querySelector('.blueprint__winner-name')?.textContent).toBe(
      'Anaerobic digestion',
    );
    expect(
      screen.getByRole('button', { name: 'Textile dyeing' }).getAttribute('aria-pressed'),
    ).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(container.querySelector('.blueprint__winner-name')?.textContent).toBe(
        'Cement kiln co-processing',
      );
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows single-feasible state without requesting sensitivity for electroplating', async () => {
    let sensitivityCalls = 0;

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/presets') {
        return Promise.resolve(jsonResponse(PRESETS));
      }
      if (url === '/api/pathways') {
        return Promise.resolve(jsonResponse(PATHWAYS_META));
      }
      if (url === '/api/sensitivity') {
        sensitivityCalls += 1;
        return Promise.resolve(jsonResponse(SENSITIVITY_STUB));
      }
      if (url === '/api/evaluate') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          profile?: { industry?: string };
        };
        if (body.profile?.industry === 'electroplating') {
          return Promise.resolve(jsonResponse(electroplatingFixture));
        }
        return Promise.resolve(jsonResponse(foodFixture));
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Electroplating' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Electroplating' }));

    const singleStatus = await waitFor(
      () => screen.getByRole('status', { name: 'Single feasible pathway' }),
      { timeout: 2000 },
    );
    expect(singleStatus.textContent).toMatch(/the only legal route/i);
    expect(screen.getByText(/No alternatives to compare/i)).toBeTruthy();
    expect(sensitivityCalls).toBe(0);
  });
});
