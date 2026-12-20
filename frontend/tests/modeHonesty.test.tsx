import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ModeSwitch, readModeFromUrl, writeModeToUrl } from '../src/sheet/ModeSwitch';
import { Honesty } from '../src/blueprint/Honesty';
import { CRITERIA_META } from './fixtures';
import type { PathwaysOut } from '../src/api/types';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

const PATHWAYS_META: PathwaysOut = {
  pathways: [
    {
      id: 'anaerobic_digestion',
      label: 'Anaerobic digestion',
      description: 'Biological methane recovery',
      haul: 'local',
    },
    {
      id: 'cement_coprocessing',
      label: 'Cement kiln co-processing',
      description: 'Thermal destruction and fuel substitution',
      haul: 'common',
    },
  ],
  criteria: CRITERIA_META,
  default_weights: {
    cost_total_inr_yr: 0.25,
    net_ghg_tco2e_yr: 0.15,
    residue_t_yr: 0.1,
    env_risk: 0.1,
    recovery: 0.15,
    compliance: 0.15,
    maturity: 0.05,
    risk: 0.05,
  },
};

describe('ModeSwitch', () => {
  it('reads and writes mode in the URL query string', () => {
    expect(readModeFromUrl('')).toBe('blueprint');
    expect(readModeFromUrl('?mode=implementation')).toBe('implementation');
    expect(readModeFromUrl('?mode=invalid')).toBe('blueprint');

    writeModeToUrl('implementation');
    expect(window.location.search).toContain('mode=implementation');
  });

  it('switches on click and B/I keys, but ignores keys inside inputs', () => {
    const onChange = vi.fn();

    render(
      <div>
        <ModeSwitch mode="blueprint" onChange={onChange} />
        <input aria-label="Text field" type="text" />
      </div>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Implementation' }));
    expect(onChange).toHaveBeenCalledWith('implementation');

    onChange.mockClear();
    fireEvent.keyDown(window, { key: 'i' });
    expect(onChange).toHaveBeenCalledWith('implementation');

    fireEvent.keyDown(window, { key: 'B' });
    expect(onChange).toHaveBeenCalledWith('blueprint');

    onChange.mockClear();
    fireEvent.keyDown(screen.getByLabelText('Text field'), { key: 'i' });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('Honesty', () => {
  it('renders persistent strip, toggles parameter basis table, and triggers export', async () => {
    const onExport = vi.fn().mockResolvedValue(undefined);

    render(
      <Honesty
        pathwaysMeta={PATHWAYS_META}
        canExport={true}
        onExportXlsx={onExport}
      />,
    );

    expect(
      screen.getByText(/All cost, distance and threshold parameters are indicative assumptions/),
    ).toBeTruthy();

    expect(screen.queryByRole('region', { name: 'Parameter basis table' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Parameter basis' }));

    expect(screen.getByRole('region', { name: 'Parameter basis table' })).toBeTruthy();
    expect(screen.getAllByText('assumption').length).toBeGreaterThanOrEqual(
      PATHWAYS_META.criteria.length + PATHWAYS_META.pathways.length,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Export .xlsx' }));
    await waitFor(() => expect(onExport).toHaveBeenCalledTimes(1));
  });

  it('displays inline error when export fails', async () => {
    const onExport = vi.fn().mockRejectedValue(new Error('Export server error'));

    render(
      <Honesty
        pathwaysMeta={PATHWAYS_META}
        canExport={true}
        onExportXlsx={onExport}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Export .xlsx' }));
    await waitFor(() => expect(screen.getByText('Export server error')).toBeTruthy());
  });
});
