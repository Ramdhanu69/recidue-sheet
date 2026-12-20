import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { App } from '../src/App';
import { Sheet } from '../src/sheet/Sheet';
import { Dimension } from '../src/sheet/Dimension';

afterEach(() => {
  cleanup();
});

describe('Drafting sheet scaffold', () => {
  it('renders App with title block, sheet info, corners, and readout', () => {
    const { container } = render(<App />);

    expect(screen.getByText(/Industrial Sludge · Sheet 01/)).toBeTruthy();
    expect(screen.getByText('Sheet 01, Blueprint')).toBeTruthy();
    expect(screen.getByText('Sludge decision sheet')).toBeTruthy();
    expect(screen.getByText('Winner score')).toBeTruthy();
    expect(container.querySelectorAll('.corner-mark')).toHaveLength(4);
    expect(container.querySelector('.sheet__grid')).toBeTruthy();
  });

  it('switches Sheet chrome metadata for implementation mode', () => {
    const { container } = render(
      <Sheet
        mode="implementation"
        profileName="Test sludge"
        presetName="Preset"
        readoutLabel="Active route"
        readout="—"
      />,
    );

    const sheetEl = container.querySelector('.sheet');
    expect(sheetEl?.getAttribute('data-mode')).toBe('implementation');
    expect(sheetEl?.classList.contains('sheet--implementation')).toBe(true);
    expect(screen.getByText(/Industrial Sludge · Sheet 02/)).toBeTruthy();
    expect(screen.getByText('Sheet 02, Implementation')).toBeTruthy();
    expect(screen.getByText('Test sludge')).toBeTruthy();
    expect(screen.getByText('Preset')).toBeTruthy();
  });

  it('renders Dimension with label and orientation modifier', () => {
    const { container } = render(
      <Dimension label="Haul distance" orientation="vertical" accent length={80} />,
    );

    const dim = container.querySelector('.dimension');
    expect(dim?.classList.contains('dimension--vertical')).toBe(true);
    expect(dim?.classList.contains('dimension--accent')).toBe(true);
    expect(screen.getByText('Haul distance')).toBeTruthy();
  });
});
