import { describe, it, expect } from 'vitest';
import {
  buildMatrixColumns,
  buildMatrixRows,
  buildMatrixView,
} from '../src/lib/matrix';
import {
  CRITERIA_META,
  electroplatingFixture,
  foodFixture,
  textileFixture,
} from './fixtures';

describe('matrix ordering and view builder', () => {
  it('orders feasible columns by rank and appends rejected columns for every preset', () => {
    const foodCols = buildMatrixColumns(foodFixture, CRITERIA_META);
    expect(foodCols.map((c) => c.pathway)).toEqual([
      'anaerobic_digestion',
      'cement_coprocessing',
      'pyrolysis',
      'composting',
      'incineration',
      'secured_landfill',
      'brick_reuse',
    ]);
    expect(foodCols[0].kind).toBe('feasible');
    expect(foodCols[0].kind === 'feasible' && foodCols[0].isWinner).toBe(true);
    expect(foodCols[6].kind).toBe('rejected');

    const textileCols = buildMatrixColumns(textileFixture, CRITERIA_META);
    expect(textileCols.slice(0, 4).map((c) => c.pathway)).toEqual([
      'cement_coprocessing',
      'pyrolysis',
      'incineration',
      'secured_landfill',
    ]);
    expect(textileCols.slice(4).every((c) => c.kind === 'rejected')).toBe(true);

    const electroCols = buildMatrixColumns(electroplatingFixture, CRITERIA_META);
    expect(electroCols).toHaveLength(7);
    expect(electroCols[0].pathway).toBe('secured_landfill');
    expect(electroCols.slice(1).every((c) => c.kind === 'rejected')).toBe(true);
  });

  it('re-orders feasible columns by criterion without mutating input fixture', () => {
    const originalOrder = foodFixture.ranking.map((r) => r.pathway);

    const byCostBest = buildMatrixColumns(foodFixture, CRITERIA_META, {
      criterion: 'cost_total_inr_yr',
      direction: 'best',
    });
    expect(byCostBest.slice(0, 6).map((c) => c.pathway)).toEqual([
      'anaerobic_digestion',
      'cement_coprocessing',
      'pyrolysis',
      'composting',
      'secured_landfill',
      'incineration',
    ]);
    expect(byCostBest[6].kind).toBe('rejected');

    const byResidueBest = buildMatrixColumns(foodFixture, CRITERIA_META, {
      criterion: 'residue_t_yr',
      direction: 'best',
    });
    // Zero residue: cement_coprocessing (rank 2) then composting (rank 4)
    expect(byResidueBest.slice(0, 2).map((c) => c.pathway)).toEqual([
      'cement_coprocessing',
      'composting',
    ]);

    const byCostWorst = buildMatrixColumns(foodFixture, CRITERIA_META, {
      criterion: 'cost_total_inr_yr',
      direction: 'worst',
    });
    expect(byCostWorst[0].pathway).toBe('incineration');
    expect(foodFixture.ranking.map((r) => r.pathway)).toEqual(originalOrder);
  });

  it('builds aligned rows with null values for rejected columns', () => {
    const cols = buildMatrixColumns(textileFixture, CRITERIA_META);
    const rows = buildMatrixRows(cols, CRITERIA_META);

    expect(rows).toHaveLength(8);
    const costRow = rows[0];
    expect(costRow.criterion.id).toBe('cost_total_inr_yr');
    expect(costRow.cells).toHaveLength(cols.length);
    expect(costRow.cells[0].raw).toBeCloseTo(3246616.666666666, 6);
    expect(costRow.cells[0].normalised).toBe(1);
    expect(costRow.cells[0].isWinner).toBe(true);
    expect(costRow.cells[4].rejected).toBe(true);
    expect(costRow.cells[4].raw).toBeNull();
    expect(costRow.cells[4].normalised).toBeNull();
  });

  it('exposes disagreement and singleFeasible flags in buildMatrixView', () => {
    const textileView = buildMatrixView(textileFixture, CRITERIA_META);
    expect(textileView.disagreement.disagrees).toBe(true);
    expect(textileView.singleFeasible).toBe(false);

    const electroView = buildMatrixView(electroplatingFixture, CRITERIA_META);
    expect(electroView.singleFeasible).toBe(true);
    expect(electroView.disagreement.disagrees).toBe(false);
  });
});
