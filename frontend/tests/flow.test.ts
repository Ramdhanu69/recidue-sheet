import { describe, it, expect } from 'vitest';
import type { EvaluateResponse } from '../src/api/types';
import {
  MIN_WIDTH,
  layoutFlow,
  linkPath,
  pathwayFlows,
  splitReason,
  type FlowLayout,
} from '../src/lib/flow';
import { electroplatingFixture, foodFixture, textileFixture } from './fixtures';

const presets: Array<[string, EvaluateResponse]> = [
  ['food_processing', foodFixture],
  ['textile_dyeing', textileFixture],
  ['electroplating', electroplatingFixture],
];

type Interval = [number, number];

function assertDisjoint(intervals: Interval[]) {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < sorted.length; i += 1) {
    expect(sorted[i][0]).toBeGreaterThanOrEqual(sorted[i - 1][1] - 1e-9);
  }
}

function checkInvariants(layout: FlowLayout) {
  for (const node of layout.nodes) {
    const ins = layout.links.filter(
      (l) => l.pathway === node.pathway && (l.kind === 'feed' || l.kind === 'added'),
    );
    const outs = layout.links.filter(
      (l) => l.pathway === node.pathway && l.kind !== 'feed' && l.kind !== 'added',
    );
    const inSum = ins.reduce((a, l) => a + l.value, 0);
    const outSum = outs.reduce((a, l) => a + l.value, 0);

    // ribbons into a node sum to its input; ribbons out sum to its input within 1e-6
    expect(inSum).toBe(node.inValue);
    expect(Math.abs(outSum - node.inValue)).toBeLessThan(1e-6);

    // ports on each side of the node stack inside it without overlap
    assertDisjoint(ins.map((l) => [l.ty0, l.ty1]));
    assertDisjoint(outs.map((l) => [l.y0, l.y1]));
    for (const l of ins) {
      expect(l.ty0).toBeGreaterThanOrEqual(node.y - 1e-9);
      expect(l.ty1).toBeLessThanOrEqual(node.y + node.h + 1e-9);
    }
    for (const l of outs) {
      expect(l.y0).toBeGreaterThanOrEqual(node.y - 1e-9);
      expect(l.y1).toBeLessThanOrEqual(node.y + node.h + 1e-9);
    }
  }

  // minimum ribbon width when flow > 0, and every drawn ribbon carries flow
  for (const l of layout.links) {
    expect(l.value).toBeGreaterThan(0);
    expect(l.width).toBeGreaterThanOrEqual(MIN_WIDTH);
    expect(l.y1 - l.y0).toBeCloseTo(l.width, 9);
    expect(l.ty1 - l.ty0).toBeCloseTo(l.width, 9);
  }

  // no overlap: rows (feasible and rejected), nodes, and output terminals
  assertDisjoint([
    ...layout.nodes.map((n): Interval => [n.rowY, n.rowY + n.rowH]),
    ...layout.stubs.map((s): Interval => [s.rowY, s.rowY + s.rowH]),
  ]);
  assertDisjoint(layout.nodes.map((n) => [n.y, n.y + n.h]));
  assertDisjoint(layout.terminals.map((t) => [t.y, t.y + t.h]));
  for (const node of layout.nodes) {
    expect(node.y).toBeGreaterThanOrEqual(node.rowY);
    expect(node.y + node.h).toBeLessThanOrEqual(node.rowY + node.rowH + 1e-9);
  }
  for (const t of layout.terminals) {
    const row = layout.nodes.find((n) => n.pathway === t.pathway)!;
    expect(t.y).toBeGreaterThanOrEqual(row.rowY);
    expect(t.y + t.h).toBeLessThanOrEqual(row.rowY + row.rowH + 1e-9);
  }

  // every geometry value is finite and the canvas holds everything
  for (const l of layout.links) {
    for (const v of [l.x0, l.x1, l.y0, l.y1, l.ty0, l.ty1]) {
      expect(Number.isFinite(v)).toBe(true);
    }
    expect(Math.max(l.y1, l.ty1)).toBeLessThanOrEqual(layout.height);
  }
  for (const s of layout.stubs) {
    expect(s.rowY + s.rowH).toBeLessThanOrEqual(layout.height);
  }
}

function withMassBalance(
  base: EvaluateResponse,
  patch: Partial<EvaluateResponse['ranking'][number]['mass_balance']>,
): EvaluateResponse {
  const entry = base.ranking[0];
  return {
    ...base,
    ranking: [{ ...entry, mass_balance: { ...entry.mass_balance, ...patch } }],
    rejected: [],
  };
}

describe('layoutFlow invariants on every preset', () => {
  it.each(presets)('%s: conservation, no overlap, minimum width', (_name, fixture) => {
    const layout = layoutFlow(fixture);
    checkInvariants(layout);
    expect(layout.nodes).toHaveLength(fixture.ranking.length);
    expect(layout.stubs).toHaveLength(fixture.rejected.length);
    expect(layout.nodes.length + layout.stubs.length).toBe(7);
  });

  it.each(presets)('%s: nodes in rank order, winner flagged once', (_name, fixture) => {
    const layout = layoutFlow(fixture);
    expect(layout.nodes.map((n) => n.rank)).toEqual(
      [...fixture.ranking].map((r) => r.rank).sort((a, b) => a - b),
    );
    const winners = layout.nodes.filter((n) => n.isWinner);
    expect(winners).toHaveLength(1);
    expect(winners[0].pathway).toBe(fixture.winner);
    expect(layout.nodes[0].pathway).toBe(fixture.winner);
  });

  it.each(presets)('%s: each feed ribbon carries the full stream from one source port', (_n, f) => {
    const layout = layoutFlow(f);
    const feeds = layout.links.filter((l) => l.kind === 'feed');
    expect(feeds).toHaveLength(f.ranking.length);
    for (const l of feeds) {
      expect(l.value).toBe(f.summary.wet_t);
      expect(l.y0).toBe(layout.source.y);
      expect(l.width).toBeCloseTo(layout.source.h, 9);
    }
  });

  it('uses unrounded API values for geometry (textile dry_t 499.9999999999999)', () => {
    const layout = layoutFlow(textileFixture);
    const cement = layout.links.find((l) => l.id === 'cement_coprocessing:converted')!;
    const mb = textileFixture.ranking[0].mass_balance;
    expect(cement.value).toBe(mb.received_t - mb.residue_t_yr);
  });
});

describe('layoutFlow single-feasible case (electroplating)', () => {
  const layout = layoutFlow(electroplatingFixture);

  it('draws one node and six hatched stubs with gate tags', () => {
    expect(layout.nodes).toHaveLength(1);
    expect(layout.nodes[0].pathway).toBe('secured_landfill');
    expect(layout.nodes[0].isWinner).toBe(true);
    expect(layout.stubs).toHaveLength(6);
    for (const s of layout.stubs) {
      expect(s.gate.length).toBeGreaterThan(0);
      expect(s.reason.length).toBeGreaterThan(0);
      expect(layout.links.some((l) => l.pathway === s.pathway)).toBe(false);
    }
  });

  it('caps the row height instead of filling the whole band', () => {
    expect(layout.nodes[0].h).toBeLessThanOrEqual(120 + 1e-9);
    expect(layout.scale).toBeCloseTo(120 / 600, 12);
  });
});

describe('layoutFlow edge cases', () => {
  it('clamps tiny positive flows to the minimum ribbon width', () => {
    const tiny = withMassBalance(foodFixture, {
      wet_t: 1200,
      received_t: 1200,
      water_removed_t: 0,
      residue_t_yr: 0.001,
    });
    const layout = layoutFlow(tiny);
    const residue = layout.links.find((l) => l.kind === 'residue')!;
    expect(residue.value).toBe(0.001);
    expect(residue.width).toBe(MIN_WIDTH);
    checkInvariants(layout);
  });

  it('omits zero flows rather than drawing zero-width ribbons', () => {
    const layout = layoutFlow(foodFixture);
    // anaerobic digestion removes no water; cement leaves no residue
    expect(layout.links.find((l) => l.id === 'anaerobic_digestion:water')).toBeUndefined();
    expect(layout.links.find((l) => l.id === 'cement_coprocessing:residue')).toBeUndefined();
  });

  it('adds an inflow when residue exceeds received mass so in equals out', () => {
    // dry_x1.15 residue with low moisture: dry 900, received 1000, residue 1035
    const heavy = withMassBalance(electroplatingFixture, {
      wet_t: 1000,
      received_t: 1000,
      water_removed_t: 0,
      residue_t_yr: 1035,
    });
    const flows = pathwayFlows(heavy.ranking[0]);
    expect(flows.added).toBeCloseTo(35, 9);
    expect(flows.outputs.converted).toBe(0);
    const layout = layoutFlow({ ...heavy, summary: { ...heavy.summary, wet_t: 1000 } });
    expect(layout.links.some((l) => l.kind === 'added')).toBe(true);
    checkInvariants(layout);
  });

  it('survives a response with no feasible pathway', () => {
    const layout = layoutFlow({ ...electroplatingFixture, ranking: [], winner: '' });
    expect(layout.nodes).toHaveLength(0);
    expect(layout.links).toHaveLength(0);
    expect(layout.stubs).toHaveLength(6);
    expect(Number.isFinite(layout.height)).toBe(true);
  });
});

describe('linkPath and splitReason', () => {
  it('builds a closed band path with finite coordinates', () => {
    const layout = layoutFlow(foodFixture);
    for (const l of layout.links) {
      const d = linkPath(l);
      expect(d.startsWith('M')).toBe(true);
      expect(d.endsWith('Z')).toBe(true);
      expect(d).not.toMatch(/NaN|Infinity/);
    }
  });

  it('shows the first failed reason and counts the rest', () => {
    expect(splitReason('A; B; C')).toEqual({ first: 'A', more: 2 });
    expect(splitReason('Only one')).toEqual({ first: 'Only one', more: 0 });
  });
});
