import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Robustness } from '../src/blueprint/Robustness';
import type { SensitivityResponse } from '../src/api/types';
import { ROBUSTNESS_RULE } from '../src/lib/robust';
import { CRITERIA_META, electroplatingFixture, foodFixture } from './fixtures';

const FOOD_SENSITIVITY: SensitivityResponse = {
  sweeps: {
    cost_total_inr_yr: [
      { t: 0, winner: 'cement_coprocessing', order: ['cement_coprocessing', 'anaerobic_digestion'] },
      { t: 0.5, winner: 'anaerobic_digestion', order: ['anaerobic_digestion', 'cement_coprocessing'] },
      { t: 1, winner: 'anaerobic_digestion', order: ['anaerobic_digestion', 'cement_coprocessing'] },
    ],
    net_ghg_tco2e_yr: [
      { t: 0, winner: 'anaerobic_digestion', order: ['anaerobic_digestion', 'cement_coprocessing'] },
      { t: 1, winner: 'anaerobic_digestion', order: ['anaerobic_digestion', 'cement_coprocessing'] },
    ],
  },
  flips: [
    {
      criterion: 'cost_total_inr_yr',
      t: 0.5,
      from: 'cement_coprocessing',
      to: 'anaerobic_digestion',
    },
  ],
  robustness: {
    n: 500,
    seed: 42,
    share_first: {
      anaerobic_digestion: 0.56,
      cement_coprocessing: 0.4,
      pyrolysis: 0.04,
    },
    mean_rank: {
      anaerobic_digestion: 1.44,
      cement_coprocessing: 1.6,
      pyrolysis: 2.96,
    },
  },
};

afterEach(() => {
  cleanup();
});

describe('Robustness component', () => {
  it('renders Monte Carlo bars, verdict with rule, and sweep small multiples with flip ticks', () => {
    render(
      <Robustness
        result={foodFixture}
        criteriaMeta={CRITERIA_META}
        sensitivity={FOOD_SENSITIVITY}
        status="success"
        error={null}
        onRetry={vi.fn()}
      />,
    );

    const verdict = screen.getByRole('status');
    expect(verdict.textContent).toContain('Contested');
    expect(verdict.textContent).toContain('56%');
    expect(verdict.textContent).toContain(ROBUSTNESS_RULE);

    const bars = screen.getByLabelText('Monte Carlo rank-1 share');
    expect(bars.textContent).toContain('Anaerobic digestion');
    expect(bars.textContent).toContain('Cement kiln co-processing');
    expect(bars.textContent).toContain('56%');
    expect(bars.textContent).toContain('40%');

    const sweeps = screen.getByLabelText('Criterion weight sweeps');
    expect(sweeps.textContent).toContain('Total annual cost');
    expect(sweeps.textContent).toContain('1 flip');
    expect(sweeps.textContent).toContain('0 flips');
    expect(screen.getAllByTestId('sweep-flip-tick').length).toBe(1);
  });

  it('does not render a one-bar chart for single-feasible pathway', () => {
    const { container } = render(
      <Robustness
        result={electroplatingFixture}
        criteriaMeta={CRITERIA_META}
        sensitivity={FOOD_SENSITIVITY}
        status="success"
        error={null}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByText(/No alternatives to compare/i)).toBeTruthy();
    expect(container.querySelector('.robust__bars')).toBeNull();
    expect(container.querySelector('.robust__sweeps')).toBeNull();
  });

  it('renders hatched skeleton boxes while loading with no prior result', () => {
    const { container } = render(
      <Robustness
        result={foodFixture}
        criteriaMeta={CRITERIA_META}
        sensitivity={null}
        status="loading"
        error={null}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByRole('status', { name: 'Loading robustness analysis' })).toBeTruthy();
    expect(container.querySelectorAll('.skeleton-hatch').length).toBeGreaterThan(0);
  });

  it('renders inline error with retry while preserving previous sensitivity data', () => {
    const onRetry = vi.fn();
    render(
      <Robustness
        result={foodFixture}
        criteriaMeta={CRITERIA_META}
        sensitivity={FOOD_SENSITIVITY}
        status="error"
        error="Sensitivity timeout"
        onRetry={onRetry}
      />,
    );

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Sensitivity timeout');
    expect(screen.getByLabelText('Monte Carlo rank-1 share')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
