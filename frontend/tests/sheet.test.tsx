import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { App } from '../src/App';
import { LOADER_SESSION_KEY } from '../src/sheet/Loader';
import { Sheet } from '../src/sheet/Sheet';
import { Dimension } from '../src/sheet/Dimension';

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe('Drafting sheet scaffold', () => {
  it('renders App with title block, sheet info, corners, readout, skip link, and aria-live winner line', () => {
    window.sessionStorage.setItem(LOADER_SESSION_KEY, '1');
    const { container } = render(<App />);

    expect(screen.getByText(/Industrial Sludge · Sheet 01/)).toBeTruthy();
    expect(screen.getByText('Sheet 01, Blueprint')).toBeTruthy();
    expect(screen.getByText('Sludge decision sheet')).toBeTruthy();
    expect(screen.getByText('Winner score')).toBeTruthy();
    expect(container.querySelectorAll('.corner-mark')).toHaveLength(4);
    expect(container.querySelector('.sheet__grid')).toBeTruthy();
    expect(container.querySelector('.skip-link')?.getAttribute('href')).toBe('#sheet-main');
    const winnerLine = container.querySelector('.blueprint__winner-line');
    expect(winnerLine?.getAttribute('aria-live')).toBe('polite');
    expect(winnerLine?.getAttribute('aria-atomic')).toBe('true');

    // Drawer toggle opens and Escape closes the input drawer.
    const toggle = screen.getByRole('button', { name: 'Inputs & weights' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('#blueprint-input-drawer.is-open')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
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
