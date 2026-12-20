import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  ApiError,
  evaluate,
  exportXlsx,
  getHealth,
  getPathways,
  getPresets,
  getSensitivity,
} from '../src/api/client';
import type { Profile } from '../src/api/types';
import { foodFixture } from './fixtures';

const sampleProfile: Profile = {
  name: 'Food-processing ETP sludge',
  industry: 'food',
  quantity_tpa: 1200,
  moisture_pct: 82,
  organic_pct: 78,
  cv_dry_kcal_kg: 4200,
  metals_mg_kg: { cr: 20, ni: 15, zn: 300, cu: 80, pb: 20, cd: 1 },
  hazardous: false,
  haul_distance_km: 100,
  local_distance_km: 20,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api client', () => {
  it('calls relative /api endpoints and forwards abort signal', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === '/api/health') {
        return new Response(JSON.stringify({ status: 'ok' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/evaluate') {
        return new Response(JSON.stringify(foodFixture), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/presets') {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/pathways') {
        return new Response(
          JSON.stringify({ pathways: [], criteria: [], default_weights: {} }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url === '/api/sensitivity') {
        return new Response(
          JSON.stringify({
            sweeps: {},
            flips: [],
            robustness: { n: 1000, seed: 42, share_first: {}, mean_rank: {} },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(new Uint8Array([80, 75, 3, 4]), {
        status: 200,
        headers: {
          'content-type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
      });
    });

    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    expect(await getHealth(controller.signal)).toEqual({ status: 'ok' });
    expect(await getPresets(controller.signal)).toEqual([]);
    expect(await getPathways(controller.signal)).toEqual({
      pathways: [],
      criteria: [],
      default_weights: {},
    });

    const result = await evaluate({ profile: sampleProfile, method: 'wsm' }, controller.signal);
    expect(result.winner).toBe('anaerobic_digestion');

    await getSensitivity({ profile: sampleProfile }, controller.signal);
    const blob = await exportXlsx({ profile: sampleProfile }, controller.signal);
    expect(blob.size).toBe(4);

    for (const call of fetchMock.mock.calls) {
      expect(String(call[0]).startsWith('/api/')).toBe(true);
      expect((call[1] as RequestInit).signal).toBe(controller.signal);
    }
  });

  it('surfaces FastAPI validation errors as ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          detail: [
            {
              loc: ['body', 'profile', 'moisture_pct'],
              msg: 'Input should be less than or equal to 99',
              type: 'less_than_equal',
            },
          ],
        }),
        { status: 422, headers: { 'content-type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(evaluate({ profile: sampleProfile })).rejects.toMatchObject({
      name: 'ApiError',
      status: 422,
      message: 'body.profile.moisture_pct: Input should be less than or equal to 99',
    });
  });

  it('handles non-JSON error responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('Bad gateway', { status: 502, statusText: 'Bad Gateway' }),
    );
    vi.stubGlobal('fetch', fetchMock);

    try {
      await getHealth();
      throw new Error('expected throw');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(502);
      expect((err as ApiError).message).toBe('Bad gateway');
    }
  });
});
