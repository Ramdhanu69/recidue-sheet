import { describe, it, expect } from 'vitest';
import {
  getDisagreement,
  getWinner,
  isSingleFeasible,
  normaliseWeights,
  rankEntriesByMethod,
} from '../src/lib/rank';
import { electroplatingFixture, foodFixture, textileFixture } from './fixtures';

const DEFAULT_WEIGHTS = foodFixture.weights;

function sum(record: Record<string, number>): number {
  return Object.values(record).reduce((acc, v) => acc + v, 0);
}

describe('normaliseWeights', () => {
  it('returns normalised defaults when input is null or undefined', () => {
    const w = normaliseWeights(null, DEFAULT_WEIGHTS);
    expect(sum(w)).toBeCloseTo(1, 12);
    expect(w.cost_total_inr_yr).toBeCloseTo(0.25, 12);
  });

  it('fills missing keys from defaults and scales to sum 1', () => {
    const w = normaliseWeights({ cost_total_inr_yr: 1.0 }, DEFAULT_WEIGHTS);
    // 1.0 + 0.75 (other defaults) = 1.75
    expect(sum(w)).toBeCloseTo(1, 12);
    expect(w.cost_total_inr_yr).toBeCloseTo(1 / 1.75, 12);
    expect(w.net_ghg_tco2e_yr).toBeCloseTo(0.15 / 1.75, 12);
  });

  it('clips negative and non-finite values to zero', () => {
    const w = normaliseWeights(
      { cost_total_inr_yr: -5, net_ghg_tco2e_yr: Number.NaN, recovery: Number.POSITIVE_INFINITY },
      DEFAULT_WEIGHTS,
    );
    expect(w.cost_total_inr_yr).toBe(0);
    expect(w.net_ghg_tco2e_yr).toBe(0);
    expect(w.recovery).toBe(0);
    expect(sum(w)).toBeCloseTo(1, 12);
  });

  it('falls back to defaults when every weight becomes zero', () => {
    const zeroes = Object.fromEntries(Object.keys(DEFAULT_WEIGHTS).map((k) => [k, 0]));
    const w = normaliseWeights(zeroes, DEFAULT_WEIGHTS);
    expect(sum(w)).toBeCloseTo(1, 12);
    expect(w.cost_total_inr_yr).toBeCloseTo(0.25, 12);
  });

  it('falls back to equal weights when defaults also sum to zero', () => {
    const w = normaliseWeights({ a: 0, b: 0 }, { a: 0, b: 0 });
    expect(w.a).toBeCloseTo(0.5, 12);
    expect(w.b).toBeCloseTo(0.5, 12);
  });
});

describe('rank helpers on sample fixtures', () => {
  it('ranks food processing identically for winner under WSM and TOPSIS', () => {
    const wsm = rankEntriesByMethod(foodFixture.ranking, 'wsm');
    const topsis = rankEntriesByMethod(foodFixture.ranking, 'topsis');

    expect(wsm[0].pathway).toBe('anaerobic_digestion');
    expect(topsis[0].pathway).toBe('anaerobic_digestion');
    expect(topsis[1].pathway).toBe('pyrolysis');
    expect(getDisagreement(foodFixture.ranking).disagrees).toBe(false);
    expect(getDisagreement(foodFixture.ranking).message).toBeNull();
  });

  it('detects WSM vs TOPSIS disagreement on textile dyeing fixture', () => {
    const wsm = rankEntriesByMethod(textileFixture.ranking, 'wsm');
    const topsis = rankEntriesByMethod(textileFixture.ranking, 'topsis');
    const info = getDisagreement(textileFixture.ranking);

    expect(wsm[0].pathway).toBe('cement_coprocessing');
    expect(topsis[0].pathway).toBe('pyrolysis');
    expect(info.disagrees).toBe(true);
    expect(info.message).toBe(
      'TOPSIS prefers Pyrolysis / gasification; the weighted sum prefers Cement kiln co-processing',
    );
  });

  it('breaks ties by lower total cost then alphabetical pathway id', () => {
    const base = foodFixture.ranking[0];
    const entries = [
      { ...base, pathway: 'z_path', score_wsm: 0.5, cost: { ...base.cost, total: 100 } },
      { ...base, pathway: 'b_path', score_wsm: 0.5, cost: { ...base.cost, total: 50 } },
      { ...base, pathway: 'a_path', score_wsm: 0.5, cost: { ...base.cost, total: 50 } },
    ];
    expect(rankEntriesByMethod(entries, 'wsm').map((e) => e.pathway)).toEqual([
      'a_path',
      'b_path',
      'z_path',
    ]);
  });

  it('identifies single feasible pathway and winner correctly', () => {
    expect(isSingleFeasible(electroplatingFixture)).toBe(true);
    expect(isSingleFeasible(foodFixture)).toBe(false);
    expect(getWinner(electroplatingFixture)?.pathway).toBe('secured_landfill');
    expect(getWinner(textileFixture)?.pathway).toBe('cement_coprocessing');
    expect(getDisagreement([])).toEqual({
      disagrees: false,
      wsmWinner: null,
      topsisWinner: null,
      message: null,
    });
  });
});
