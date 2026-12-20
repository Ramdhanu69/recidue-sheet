import { describe, it, expect } from 'vitest';
import {
  formatCriterionValue,
  formatGhg,
  formatInr,
  formatMwh,
  formatNumberIn,
  formatPercent,
  formatScore,
  formatTonnes,
  roundTo,
} from '../src/lib/format';
import { electroplatingFixture, foodFixture, textileFixture } from './fixtures';

describe('format', () => {
  it('rounds floats safely and eliminates negative zero', () => {
    expect(roundTo(499.9999999999999, 1)).toBe(500);
    expect(Object.is(roundTo(-0.0001, 3), 0)).toBe(true);
    expect(Object.is(roundTo(Number.NaN, 2), 0)).toBe(true);
  });

  it('formats INR with Indian digit grouping from sample fixtures', () => {
    const foodAd = foodFixture.ranking[0];
    const foodCement = foodFixture.ranking[1];
    const textileInc = textileFixture.ranking[2];
    const electro = electroplatingFixture.ranking[0];

    expect(formatInr(foodAd.cost.total)).toBe('₹1,390');
    expect(formatInr(foodCement.cost.total)).toBe('₹11,67,234');
    expect(formatInr(textileInc.cost.total)).toBe('₹1,08,03,300');
    expect(formatInr(electro.cost.total)).toBe('₹24,60,000');
    expect(formatInr(-240000)).toBe('-₹2,40,000');
    expect(formatInr(-0.1)).toBe('₹0');
  });

  it('formats plain numbers with Indian grouping', () => {
    expect(formatNumberIn(1234567.89, 0)).toBe('12,34,568');
    expect(formatNumberIn(textileFixture.summary.dry_t, 1)).toBe('500.0');
    expect(formatNumberIn(123456.789, 2)).toBe('1,23,456.79');
  });

  it('formats tonnes, GHG, MWh, scores, and percents without raw float noise', () => {
    expect(formatTonnes(textileFixture.summary.dry_t)).toBe('500.0 t/yr');
    expect(formatTonnes(foodFixture.ranking[0].mass_balance.residue_t_yr, false)).toBe('47.5');
    expect(formatGhg(foodFixture.ranking[0].criteria.net_ghg_tco2e_yr)).toBe('-220.8 tCO2e/yr');
    expect(formatMwh(foodFixture.ranking[0].mass_balance.energy_mwh_yr)).toBe('316.5 MWh/yr');
    expect(formatScore(foodFixture.ranking[0].score_wsm)).toBe('0.827');
    expect(formatScore(electroplatingFixture.ranking[0].score)).toBe('1.000');
    expect(formatScore(-0.0001)).toBe('0.000');
    expect(formatPercent(0.25)).toBe('25%');
    expect(formatPercent(0.5623, 1)).toBe('56.2%');
  });

  it('dispatches criterion formatting cleanly', () => {
    const ad = foodFixture.ranking[0];
    expect(formatCriterionValue('cost_total_inr_yr', ad.criteria.cost_total_inr_yr)).toBe('₹1,390');
    expect(formatCriterionValue('net_ghg_tco2e_yr', ad.criteria.net_ghg_tco2e_yr)).toBe('-220.8');
    expect(formatCriterionValue('residue_t_yr', ad.criteria.residue_t_yr)).toBe('47.5');
    expect(formatCriterionValue('recovery', ad.criteria.recovery)).toBe('4');
    expect(formatCriterionValue('custom_metric', 12.345)).toBe('12.35');
  });
});
