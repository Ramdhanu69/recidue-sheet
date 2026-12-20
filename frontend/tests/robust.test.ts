import { describe, it, expect } from 'vitest';
import type { SensitivityResponse } from '../src/api/types';
import {
  CONTESTED_THRESHOLD,
  ROBUST_THRESHOLD,
  ROBUSTNESS_RULE,
  classifyRobustness,
  getCriterionFlips,
  getSweepPoints,
  summariseRobustness,
} from '../src/lib/robust';
import { electroplatingFixture, foodFixture } from './fixtures';

function makeSensitivity(
  shareFirst: Record<string, number>,
  meanRank: Record<string, number>,
): SensitivityResponse {
  return {
    sweeps: {
      cost_total_inr_yr: [
        { t: 1.0, winner: 'b', order: ['b', 'a'] },
        { t: 0.0, winner: 'a', order: ['a', 'b'] },
        { t: 0.5, winner: 'b', order: ['b', 'a'] },
      ],
    },
    flips: [
      { criterion: 'cost_total_inr_yr', t: 0.8, from: 'b', to: 'a' },
      { criterion: 'cost_total_inr_yr', t: 0.3, from: 'a', to: 'b' },
      { criterion: 'recovery', t: 0.5, from: 'a', to: 'c' },
    ],
    robustness: {
      n: 1000,
      seed: 42,
      share_first: shareFirst,
      mean_rank: meanRank,
    },
  };
}

describe('robustness classification thresholds', () => {
  it('applies exact 80% and 60% boundary thresholds', () => {
    expect(ROBUST_THRESHOLD).toBe(0.8);
    expect(CONTESTED_THRESHOLD).toBe(0.6);

    expect(classifyRobustness(1.0)).toBe('Robust');
    expect(classifyRobustness(0.8)).toBe('Robust');
    expect(classifyRobustness(0.7999)).toBe('Fragile');
    expect(classifyRobustness(0.6)).toBe('Fragile');
    expect(classifyRobustness(0.5999)).toBe('Contested');
    expect(classifyRobustness(0.56)).toBe('Contested');
    expect(classifyRobustness(0.0)).toBe('Contested');
  });

  it('summarises contested and robust Monte Carlo results with rule text', () => {
    const contested = makeSensitivity(
      { cement_coprocessing: 0.4, anaerobic_digestion: 0.56, pyrolysis: 0.04 },
      { anaerobic_digestion: 1.44, cement_coprocessing: 1.61, pyrolysis: 2.95 },
    );
    const summary = summariseRobustness(
      contested,
      foodFixture.winner,
      foodFixture.ranking.length,
    );

    expect(summary.verdict).toBe('Contested');
    expect(summary.noAlternatives).toBe(false);
    expect(summary.winnerShare).toBe(0.56);
    expect(summary.shares.map((s) => s.pathway)).toEqual([
      'anaerobic_digestion',
      'cement_coprocessing',
      'pyrolysis',
    ]);
    expect(summary.shares[0].isWinner).toBe(true);
    expect(summary.rule).toBe(ROBUSTNESS_RULE);
    expect(summary.sentence).toContain('Contested');
    expect(summary.sentence).toContain('56%');
    expect(summary.sentence).toContain(ROBUSTNESS_RULE);

    const robust = makeSensitivity(
      { cement_coprocessing: 0.85, pyrolysis: 0.15 },
      { cement_coprocessing: 1.15, pyrolysis: 1.85 },
    );
    expect(summariseRobustness(robust, 'cement_coprocessing', 2).verdict).toBe('Robust');
  });

  it('handles single feasible pathway with no alternatives', () => {
    const single = makeSensitivity(
      { secured_landfill: 1.0 },
      { secured_landfill: 1.0 },
    );
    const summary = summariseRobustness(
      single,
      electroplatingFixture.winner,
      electroplatingFixture.ranking.length,
    );

    expect(summary.noAlternatives).toBe(true);
    expect(summary.verdict).toBeNull();
    expect(summary.sentence).toBe('No alternatives to compare.');
  });

  it('sorts sweep points and filters flip events by criterion', () => {
    const data = makeSensitivity(
      { a: 0.7, b: 0.3 },
      { a: 1.3, b: 1.7 },
    );
    expect(getSweepPoints(data, 'cost_total_inr_yr').map((p) => p.t)).toEqual([
      0.0,
      0.5,
      1.0,
    ]);
    expect(getSweepPoints(data, 'missing')).toEqual([]);
    expect(getCriterionFlips(data, 'cost_total_inr_yr').map((f) => f.t)).toEqual([
      0.3,
      0.8,
    ]);
  });
});
