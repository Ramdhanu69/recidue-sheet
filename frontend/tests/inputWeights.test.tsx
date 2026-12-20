import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Weights } from '../src/blueprint/Weights';
import { InputPanel } from '../src/blueprint/InputPanel';
import { normaliseWeights } from '../src/lib/rank';
import { validateProfile } from '../src/lib/validate';
import { CRITERIA_META } from './fixtures';
import type { PresetOut, Profile } from '../src/api/types';

afterEach(() => {
  cleanup();
});

const DEFAULT_WEIGHTS: Record<string, number> = {
  cost_total_inr_yr: 0.25,
  net_ghg_tco2e_yr: 0.15,
  residue_t_yr: 0.1,
  env_risk: 0.1,
  recovery: 0.15,
  compliance: 0.15,
  maturity: 0.05,
  risk: 0.05,
};

const SAMPLE_PROFILE: Profile = {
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
};

const PRESETS: PresetOut[] = [
  {
    id: 'food_processing',
    label: 'Food processing',
    description: 'High organic sludge',
    profile: SAMPLE_PROFILE,
  },
  {
    id: 'textile_dyeing',
    label: 'Textile dyeing',
    description: 'Dye house sludge',
    profile: { ...SAMPLE_PROFILE, name: 'Textile mill', industry: 'textile', hazardous: true },
  },
];

describe('Weights', () => {
  it('renders 8 sliders, reset, method toggle, and live-normalised caption', () => {
    const onWeightChange = vi.fn();
    const onReset = vi.fn();
    const onMethodChange = vi.fn();

    render(
      <Weights
        criteria={CRITERIA_META}
        weights={normaliseWeights(null, DEFAULT_WEIGHTS)}
        method="wsm"
        onWeightChange={onWeightChange}
        onReset={onReset}
        onMethodChange={onMethodChange}
      />,
    );

    expect(screen.getAllByRole('slider')).toHaveLength(8);
    expect(screen.getByText('weights are yours, the model re-ranks live')).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Total annual cost weight'), {
      target: { value: '0.5' },
    });
    expect(onWeightChange).toHaveBeenCalledWith('cost_total_inr_yr', 0.5);

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(onReset).toHaveBeenCalledTimes(1);

    const topsisBtn = screen.getByRole('button', { name: 'TOPSIS' });
    fireEvent.click(topsisBtn);
    expect(onMethodChange).toHaveBeenCalledWith('topsis');
  });
});

describe('InputPanel', () => {
  it('renders presets and triggers selection callback', () => {
    const onSelectPreset = vi.fn();

    render(
      <InputPanel
        presets={PRESETS}
        activePresetId="food_processing"
        profile={SAMPLE_PROFILE}
        errors={validateProfile(SAMPLE_PROFILE)}
        criteria={CRITERIA_META}
        weights={DEFAULT_WEIGHTS}
        method="wsm"
        onSelectPreset={onSelectPreset}
        onProfileChange={vi.fn()}
        onWeightChange={vi.fn()}
        onResetWeights={vi.fn()}
        onMethodChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Food processing' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Custom' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Textile dyeing' }));
    expect(onSelectPreset).toHaveBeenCalledWith('textile_dyeing');
  });

  it('shows inline validation errors and blocks notice for invalid profile fields', () => {
    const badProfile: Profile = {
      ...SAMPLE_PROFILE,
      quantity_tpa: 0,
      moisture_pct: 100,
    };

    render(
      <InputPanel
        presets={PRESETS}
        activePresetId="custom"
        profile={badProfile}
        errors={validateProfile(badProfile)}
        criteria={CRITERIA_META}
        weights={DEFAULT_WEIGHTS}
        method="wsm"
        onSelectPreset={vi.fn()}
        onProfileChange={vi.fn()}
        onWeightChange={vi.fn()}
        onResetWeights={vi.fn()}
        onMethodChange={vi.fn()}
      />,
    );

    expect(screen.getByText('Must be greater than 0.')).toBeTruthy();
    expect(screen.getByText('Must be between 0 and 99.')).toBeTruthy();
    expect(screen.getByText('Fix highlighted fields to run evaluation.')).toBeTruthy();
    expect(screen.getByLabelText('Moisture (%)').getAttribute('aria-invalid')).toBe('true');
  });
});
