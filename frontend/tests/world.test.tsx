import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import World, { WEBGL_UNAVAILABLE_NOTICE } from '../src/implementation/World';
import { StoreProvider, useStore } from '../src/state/store';
import type { LabelFrame, WorldSceneOptions } from '../src/implementation/scene';
import { electroplatingFixture, foodFixture } from './fixtures';
import type { EvaluateResponse } from '../src/api/types';

const sceneMock = vi.hoisted(() => ({
  webgl: true,
  options: null as WorldSceneOptions | null,
  instance: {
    setVisuals: vi.fn(),
    flyTo: vi.fn(),
    resize: vi.fn(),
    dispose: vi.fn(),
  },
}));

vi.mock('../src/implementation/scene', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/implementation/scene')>();
  return {
    ...actual,
    isWebGLAvailable: () => sceneMock.webgl,
    createWorldScene: (_container: HTMLElement, options: WorldSceneOptions) => {
      sceneMock.options = options;
      return sceneMock.instance;
    },
  };
});

function SelectionProbe() {
  const { state } = useStore();
  return <output data-testid="selected">{state.selectedPathway ?? 'none'}</output>;
}

function renderWorld(result: EvaluateResponse | null, onUnavailable = vi.fn()) {
  const utils = render(
    <StoreProvider initial={{ result, mode: 'implementation' }}>
      <World onBackToBlueprint={vi.fn()} onUnavailable={onUnavailable} />
      <SelectionProbe />
    </StoreProvider>,
  );
  return { ...utils, onUnavailable };
}

beforeEach(() => {
  sceneMock.webgl = true;
  sceneMock.options = null;
  Object.values(sceneMock.instance).forEach((fn) => fn.mockClear());
});

afterEach(() => {
  cleanup();
});

describe('World', () => {
  it('feeds the scene from the store result and lists every plant accessibly', () => {
    renderWorld(foodFixture);

    expect(sceneMock.instance.setVisuals).toHaveBeenCalled();
    const visuals = sceneMock.instance.setVisuals.mock.calls.at(-1)![0];
    expect(visuals).toHaveLength(7);
    expect(visuals.find((v: { ring: boolean }) => v.ring).pathway).toBe('anaerobic_digestion');

    const list = screen.getByRole('list', { name: 'Plants on the planet' });
    const buttons = list.querySelectorAll('button');
    expect(buttons).toHaveLength(7);
    expect(buttons[0].textContent).toMatch(/^Rank 1, Anaerobic digestion/);
    expect(screen.getByRole('button', { name: /Brick \/ construction-material reuse, rejected at gate organic_pct_max/ })).toBeTruthy();
  });

  it('selecting a plant from the list or by picking flies to it; clearing returns', () => {
    renderWorld(foodFixture);

    fireEvent.click(screen.getByRole('button', { name: /^Rank 2, Cement kiln co-processing/ }));
    expect(screen.getByTestId('selected').textContent).toBe('cement_coprocessing');
    expect(sceneMock.instance.flyTo).toHaveBeenLastCalledWith('cement_coprocessing');

    act(() => sceneMock.options!.onPick('pyrolysis'));
    expect(screen.getByTestId('selected').textContent).toBe('pyrolysis');
    expect(sceneMock.instance.flyTo).toHaveBeenLastCalledWith('pyrolysis');
  });

  it('positions projected HTML labels from scene frames and hides back-side ones', () => {
    const { container } = renderWorld(electroplatingFixture);
    const frames: LabelFrame[] = [
      { pathway: 'secured_landfill', x: 120.25, y: 80, visible: true },
      { pathway: 'pyrolysis', x: 10, y: 10, visible: false },
    ];
    act(() => sceneMock.options!.onLabels(frames));

    const labels = container.querySelectorAll<HTMLDivElement>('.world-label');
    expect(labels).toHaveLength(7);
    const winner = container.querySelector<HTMLDivElement>('.world-label--winner')!;
    expect(winner.textContent).toContain('1');
    expect(winner.textContent).toContain('Score 1.000');
    expect(winner.style.transform).toBe('translate(120.3px, 80.0px)');
    expect(winner.style.visibility).toBe('visible');
    const hidden = [...labels].find((el) => el.textContent?.includes('Pyrolysis'))!;
    expect(hidden.style.visibility).toBe('hidden');
    expect(container.querySelectorAll('.world-label--rejected')).toHaveLength(6);
  });

  it('disposes the scene on unmount', () => {
    const { unmount } = renderWorld(foodFixture);
    unmount();
    expect(sceneMock.instance.dispose).toHaveBeenCalledTimes(1);
  });

  it('falls back when WebGL is unavailable and never builds a scene', () => {
    sceneMock.webgl = false;
    const { onUnavailable } = renderWorld(foodFixture);
    expect(onUnavailable).toHaveBeenCalledWith(WEBGL_UNAVAILABLE_NOTICE);
    expect(sceneMock.options).toBeNull();
  });
});
