import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { Matrix } from '../src/blueprint/Matrix';
import {
  CRITERIA_META,
  electroplatingFixture,
  foodFixture,
  textileFixture,
} from './fixtures';

afterEach(() => {
  cleanup();
});

describe('Matrix component', () => {
  it('renders a real table with both scores, winner wash, and hatched rejected columns', () => {
    const onSelect = vi.fn();
    const { container } = render(
      <Matrix
        result={foodFixture}
        criteriaMeta={CRITERIA_META}
        onSelect={onSelect}
      />,
    );

    const table = screen.getByRole('table', { name: 'Decision matrix' });
    expect(table).toBeTruthy();

    // All 8 criteria rows are present.
    for (const c of CRITERIA_META) {
      expect(within(table).getByRole('rowheader', { name: new RegExp(c.label) })).toBeTruthy();
    }

    // Both WSM and TOPSIS score rows are shown, with WSM marked active.
    const wsmRow = within(table).getByRole('rowheader', { name: /WSM score/i });
    const topsisRow = within(table).getByRole('rowheader', { name: /TOPSIS score/i });
    expect(wsmRow.textContent).toMatch(/active/i);
    expect(topsisRow.textContent).not.toMatch(/active/i);

    // Winner column has verdigris wash class.
    expect(container.querySelector('.matrix__col--winner')).toBeTruthy();

    // Rounded score values rendered without raw floats.
    expect(table.textContent).toContain('0.827');
    expect(table.textContent).toContain('0.893');
    expect(table.textContent).not.toContain('0.8267028985');

    // Clicking a pathway header calls onSelect.
    fireEvent.click(within(table).getByRole('button', { name: /Anaerobic digestion/i }));
    expect(onSelect).toHaveBeenCalledWith('anaerobic_digestion');

    // Rejected columns in food preset (if any) are hatched.
    const rejectedHeaders = container.querySelectorAll('th.matrix__col--rejected.hatch-reject');
    expect(rejectedHeaders.length).toBe(foodFixture.rejected.length);
  });

  it('shows plain-language disagreement line when TOPSIS and WSM disagree', () => {
    render(
      <Matrix result={textileFixture} criteriaMeta={CRITERIA_META} />,
    );

    const note = screen.getByRole('note');
    expect(note.textContent).toMatch(/TOPSIS prefers/i);
    expect(note.textContent).toMatch(/weighted sum prefers/i);
  });

  it('reorders columns on criterion header click without changing rank numbers', () => {
    render(
      <Matrix result={foodFixture} criteriaMeta={CRITERIA_META} />,
    );

    const table = screen.getByRole('table', { name: 'Decision matrix' });
    const initialHeaders = within(table)
      .getAllByRole('columnheader')
      .slice(1)
      .map((el) => el.textContent ?? '');
    expect(initialHeaders[0]).toContain('Anaerobic digestion');

    // Sort by Residue to landfill (where Cement kiln co-processing has 0.0 -> best).
    fireEvent.click(
      within(table).getByRole('button', { name: 'Sort columns by Residue to landfill' }),
    );
    const sortedHeaders = within(table)
      .getAllByRole('columnheader')
      .slice(1)
      .map((el) => el.textContent ?? '');
    expect(sortedHeaders[0]).toContain('Cement kiln co-processing');
    // Rank numeral stays 2 (model ranking unchanged).
    expect(sortedHeaders[0]).toMatch(/^2/);

    // Reset restores original rank order.
    fireEvent.click(screen.getByRole('button', { name: 'Reset column order' }));
    const resetHeaders = within(table)
      .getAllByRole('columnheader')
      .slice(1)
      .map((el) => el.textContent ?? '');
    expect(resetHeaders[0]).toContain('Anaerobic digestion');
  });

  it('renders single-feasible state as the only legal route with all 6 gates listed', () => {
    const { container } = render(
      <Matrix result={electroplatingFixture} criteriaMeta={CRITERIA_META} />,
    );

    const status = screen.getByRole('status', { name: 'Single feasible pathway' });
    expect(status.textContent).toMatch(/the only legal route/i);
    expect(status.textContent).toContain('Secured landfill (after stabilisation)');

    const gateItems = within(status).getAllByRole('listitem');
    expect(gateItems.length).toBe(6);
    for (const rej of electroplatingFixture.rejected) {
      expect(status.textContent).toContain(rej.label);
      expect(status.textContent).toContain(rej.gate);
    }

    // All 6 rejected columns in the table are hatched.
    const rejectedHeaders = container.querySelectorAll('th.matrix__col--rejected.hatch-reject');
    expect(rejectedHeaders.length).toBe(6);
  });
});
