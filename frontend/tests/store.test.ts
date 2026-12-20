import { describe, it, expect } from 'vitest';
import type { PathwaysOut, PresetOut } from '../src/api/types';
import { appReducer, createInitialState } from '../src/state/store';
import { CRITERIA_META, electroplatingFixture, foodFixture } from './fixtures';

const PRESETS: PresetOut[] = [
  {
    id: 'food_processing',
    label: 'Food-processing ETP sludge',
    description: 'Food preset.',
    profile: {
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
    },
  },
];

const PATHWAYS_META: PathwaysOut = {
  pathways: [],
  criteria: CRITERIA_META,
  default_weights: foodFixture.weights,
};

describe('appReducer', () => {
  it('loads presets and pathways metadata and normalises weights', () => {
    let state = createInitialState();
    state = appReducer(state, { type: 'SET_PRESETS', presets: PRESETS });
    state = appReducer(state, { type: 'SET_PATHWAYS_META', meta: PATHWAYS_META });

    expect(state.boot.presetsLoaded).toBe(true);
    expect(state.boot.pathwaysLoaded).toBe(true);
    expect(Object.values(state.weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  });

  it('clones preset profile on select and switches to custom on edit', () => {
    let state = createInitialState({ presets: PRESETS });
    state = appReducer(state, { type: 'SELECT_PRESET', presetId: 'food_processing' });
    expect(state.activePresetId).toBe('food_processing');

    state = appReducer(state, {
      type: 'UPDATE_PROFILE',
      patch: { quantity_tpa: 1500, metals_mg_kg: { ...PRESETS[0].profile.metals_mg_kg, cr: 99 } },
    });
    expect(state.activePresetId).toBe('custom');
    expect(state.profile?.quantity_tpa).toBe(1500);
    expect(state.profile?.metals_mg_kg.cr).toBe(99);
    // Original preset remains untouched
    expect(PRESETS[0].profile.metals_mg_kg.cr).toBe(20);
  });

  it('keeps weights normalised across updates and resets', () => {
    let state = createInitialState({ pathwaysMeta: PATHWAYS_META, weights: foodFixture.weights });
    state = appReducer(state, {
      type: 'UPDATE_WEIGHT',
      criterion: 'cost_total_inr_yr',
      value: 0.75,
    });
    expect(Object.values(state.weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);

    state = appReducer(state, { type: 'RESET_WEIGHTS' });
    expect(state.weights.cost_total_inr_yr).toBeCloseTo(0.25, 12);
  });

  it('preserves previous result across loading, errors, and mode switches', () => {
    let state = createInitialState();
    state = appReducer(state, { type: 'EVALUATE_SUCCESS', result: foodFixture });
    state = appReducer(state, { type: 'SELECT_PATHWAY', pathway: 'composting' });
    expect(state.boot.firstEvaluateDone).toBe(true);

    state = appReducer(state, { type: 'EVALUATE_START' });
    expect(state.status).toBe('loading');
    expect(state.result).toBe(foodFixture);

    state = appReducer(state, { type: 'EVALUATE_ERROR', error: 'timeout' });
    expect(state.status).toBe('error');
    expect(state.error).toBe('timeout');
    expect(state.result).toBe(foodFixture);

    state = appReducer(state, { type: 'SET_MODE', mode: 'implementation' });
    expect(state.mode).toBe('implementation');
    expect(state.result).toBe(foodFixture);

    // Selecting a result that still includes composting (as rejected) keeps selection
    state = appReducer(state, { type: 'EVALUATE_SUCCESS', result: electroplatingFixture });
    expect(state.selectedPathway).toBe('composting');

    // Selecting a pathway absent from result clears it
    state = appReducer(state, { type: 'SELECT_PATHWAY', pathway: 'nonexistent' });
    state = appReducer(state, { type: 'EVALUATE_SUCCESS', result: foodFixture });
    expect(state.selectedPathway).toBeNull();
  });
});
