import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Detail } from '../src/blueprint/Detail';
import { electroplatingFixture, foodFixture } from './fixtures';

afterEach(() => {
  cleanup();
});

describe('Detail component', () => {
  it('renders mass balance, Indian-grouped INR cost, GHG, notes, and basis tags', () => {
    const onClose = vi.fn();
    render(
      <Detail
        result={foodFixture}
        pathwayId="cement_coprocessing"
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: /Cement kiln co-processing detail/i });
    expect(dialog).toBeTruthy();

    // Rounded Indian-grouped INR values (no raw float tails).
    expect(dialog.textContent).toContain('₹11,67,234');
    expect(dialog.textContent).toContain('₹12,24,000');
    expect(dialog.textContent).not.toContain('1167233.7600000002');

    // Mass balance & GHG.
    expect(dialog.textContent).toContain('1,200.0 t/yr');
    expect(dialog.textContent).toContain('912.0 t/yr');
    expect(dialog.textContent).toContain('-85.6 tCO2e/yr');

    // Notes and basis tag.
    expect(dialog.textContent).toContain('recovery score changed from 4 to 5');
    expect(dialog.textContent).toMatch(/assumption/i);

    // Close button and Escape close the panel.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('renders rejected pathway gate, reason, and basis without scores', () => {
    render(
      <Detail
        result={electroplatingFixture}
        pathwayId="incineration"
        onClose={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: /Incineration detail/i });
    expect(dialog.textContent).toContain('organic_pct_min');
    expect(dialog.textContent).toContain('Organic content 6% is below minimum 20%');
    expect(dialog.textContent).toMatch(/assumption/i);
    expect(dialog.textContent).toMatch(/carries no mass flow/i);
  });

  it('renders nothing when pathwayId is null', () => {
    const { container } = render(
      <Detail result={foodFixture} pathwayId={null} onClose={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('moves focus to Close on open and restores focus to opener on close', () => {
    const opener = document.createElement('button');
    opener.textContent = 'Open pathway';
    document.body.appendChild(opener);
    opener.focus();

    const { rerender } = render(
      <Detail result={foodFixture} pathwayId="cement_coprocessing" onClose={vi.fn()} />,
    );
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }));

    rerender(<Detail result={foodFixture} pathwayId={null} onClose={vi.fn()} />);
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});
