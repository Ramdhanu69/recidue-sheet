import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import type { EvaluateResponse } from '../src/api/types';
import { FlowDiagram } from '../src/blueprint/FlowDiagram';
import { electroplatingFixture, foodFixture, textileFixture } from './fixtures';

afterEach(() => {
  cleanup();
});

const presets: Array<[string, EvaluateResponse]> = [
  ['food_processing', foodFixture],
  ['textile_dyeing', textileFixture],
  ['electroplating', electroplatingFixture],
];

function groups(container: HTMLElement) {
  return Array.from(container.querySelectorAll<SVGGElement>('g[data-pathway]'));
}

describe('FlowDiagram', () => {
  it.each(presets)('renders every pathway from the %s sample response', (_name, fixture) => {
    const { container } = render(<FlowDiagram result={fixture} />);
    const all = groups(container);
    expect(all).toHaveLength(7);
    expect(all.map((g) => g.dataset.pathway)).toEqual([
      ...fixture.ranking.map((r) => r.pathway),
      ...fixture.rejected.map((r) => r.pathway),
    ]);

    const rejected = container.querySelectorAll('.flow__pathway--rejected');
    expect(rejected).toHaveLength(fixture.rejected.length);
    for (const r of fixture.rejected) {
      const g = container.querySelector(`g[data-pathway="${r.pathway}"]`)!;
      expect(g.querySelector('.flow__stub')?.getAttribute('fill')).toMatch(/^url\(#flow-hatch-/);
      expect(g.querySelector('.flow__gate-text')?.textContent).toBe(r.gate);
      expect(g.querySelectorAll('.flow__link')).toHaveLength(0);
    }

    const winner = container.querySelector(`g[data-pathway="${fixture.winner}"]`)!;
    expect(winner.classList.contains('flow__pathway--winner')).toBe(true);
    expect(winner.querySelector('.flow__rank')?.textContent).toBe('1');
    expect(winner.querySelector('[data-testid="winner-bracket"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="winner-bracket"]')).toHaveLength(1);
    expect(container.textContent).not.toMatch(/\d\.\d{4,}/);
  });

  it('labels the single feasible route and lists the six gates', () => {
    const { container } = render(<FlowDiagram result={electroplatingFixture} />);
    expect(container.textContent).toContain('the only legal route');
    expect(container.querySelectorAll('.flow__gate')).toHaveLength(6);
    expect(container.textContent).toContain('Sludge, 600.0 t/yr');
  });

  it('highlights the hovered pathway and fades the rest', () => {
    const { container } = render(<FlowDiagram result={foodFixture} />);
    const figure = container.querySelector('figure')!;
    const target = container.querySelector('g[data-pathway="pyrolysis"]')!;

    fireEvent.mouseEnter(target);
    expect(figure.classList.contains('flow--has-active')).toBe(true);
    expect(target.classList.contains('is-active')).toBe(true);
    expect(container.querySelectorAll('.flow__pathway.is-active')).toHaveLength(1);

    fireEvent.mouseLeave(target);
    expect(figure.classList.contains('flow--has-active')).toBe(false);
    expect(target.classList.contains('is-active')).toBe(false);
  });

  it('is keyboard reachable: focus highlights, arrows move, Enter selects', () => {
    const onSelect = vi.fn();
    const { container } = render(<FlowDiagram result={textileFixture} onSelect={onSelect} />);
    const all = groups(container);
    for (const g of all) {
      expect(g.getAttribute('tabindex')).toBe('0');
      expect(g.getAttribute('role')).toBe('button');
      expect(g.getAttribute('aria-label')).toBeTruthy();
    }

    act(() => all[0].focus());
    expect(document.activeElement).toBe(all[0]);
    expect(all[0].classList.contains('is-active')).toBe(true);

    fireEvent.keyDown(all[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(all[1]);
    expect(all[1].classList.contains('is-active')).toBe(true);
    expect(all[0].classList.contains('is-active')).toBe(false);

    fireEvent.keyDown(all[1], { key: 'ArrowUp' });
    fireEvent.keyDown(all[0], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(all[all.length - 1]);

    fireEvent.keyDown(all[all.length - 1], { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(textileFixture.rejected.at(-1)!.pathway);

    fireEvent.click(all[0]);
    expect(onSelect).toHaveBeenLastCalledWith('cement_coprocessing');
  });

  it('puts the full gate reason in the accessible name of a rejected stub', () => {
    const { container } = render(<FlowDiagram result={electroplatingFixture} />);
    const r = electroplatingFixture.rejected.find((x) => x.pathway === 'anaerobic_digestion')!;
    const g = container.querySelector('g[data-pathway="anaerobic_digestion"]')!;
    expect(g.getAttribute('aria-label')).toContain(r.reason);
    expect(g.querySelector('.flow__reason')?.textContent).toMatch(/\(\+3 more\)$/);
  });
});
