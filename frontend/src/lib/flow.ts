import type { EvaluateResponse, RankingEntry } from '../api/types';

/*
 * Pure Sankey-style layout for the flow diagram (PHASES-frontend sec 5.2).
 *
 * Every pathway is an alternative, not a share: each feasible route receives the
 * whole sludge stream, so all feed ribbons leave the same source port (they fan
 * out, they do not stack). Inside each pathway node mass is conserved:
 *
 *   in  = wet_t (+ added mass when residue_t_yr exceeds received_t)
 *   out = water_removed_t + residue_t_yr + converted
 *   converted = max(0, received_t - residue_t_yr)
 *
 * Values are kept in tonnes, unrounded. Widths are value * scale, clamped to at
 * least MIN_WIDTH when the value is positive; node heights and slots are sized
 * from the clamped widths so nothing overlaps.
 */

export const MIN_WIDTH = 1;

export const FLOW_GEOMETRY = {
  width: 960,
  padTop: 28,
  padBottom: 16,
  sourceX: 40,
  sourceW: 14,
  nodeX: 360,
  nodeW: 12,
  terminalX: 640,
  terminalW: 8,
  addedRun: 48,
  flowBand: 300,
  maxRowPx: 120,
  labelH: 18,
  rowGap: 14,
  slotMin: 14,
  slotGap: 4,
  stubW: 40,
  stubH: 8,
  /** stub row: label line, hatched stub with gate tag, then the reason line */
  stubTop: 24,
  stubRowH: 58,
} as const;

export type OutputKind = 'residue' | 'water' | 'converted';
export type LinkKind = 'feed' | 'added' | OutputKind;

export const OUTPUT_ORDER: readonly OutputKind[] = ['residue', 'converted', 'water'];

export interface FlowLink {
  id: string;
  pathway: string;
  kind: LinkKind;
  value: number;
  width: number;
  x0: number;
  x1: number;
  /** top and bottom of the band at its start */
  y0: number;
  y1: number;
  /** top and bottom of the band at its end */
  ty0: number;
  ty1: number;
}

export interface FlowTerminal {
  id: string;
  pathway: string;
  kind: OutputKind;
  value: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** label anchor (vertical centre of the slot) */
  labelY: number;
}

export interface FlowNode {
  pathway: string;
  label: string;
  rank: number;
  isWinner: boolean;
  entry: RankingEntry;
  inValue: number;
  outValue: number;
  energyMwh: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** full row box: label line, node and terminal slots */
  rowY: number;
  rowH: number;
}

export interface FlowStub {
  pathway: string;
  label: string;
  gate: string;
  reason: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rowY: number;
  rowH: number;
}

export interface FlowSource {
  quantity: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FlowLayout {
  width: number;
  height: number;
  /** pixels per tonne */
  scale: number;
  source: FlowSource;
  nodes: FlowNode[];
  links: FlowLink[];
  terminals: FlowTerminal[];
  stubs: FlowStub[];
}

export interface PathwayFlows {
  feed: number;
  added: number;
  outputs: Record<OutputKind, number>;
}

/** Split one pathway's mass_balance into conserved in/out flows (tonnes per year). */
export function pathwayFlows(entry: RankingEntry): PathwayFlows {
  const mb = entry.mass_balance;
  const feed = Math.max(0, mb.wet_t);
  const water = Math.max(0, mb.water_removed_t);
  const residue = Math.max(0, mb.residue_t_yr);
  const received = Math.max(0, mb.received_t);
  const converted = Math.max(0, received - residue);
  // Residue above received (for example dry_x1.15 at low moisture) means mass is
  // added in the process; it enters the node as its own inflow so in == out
  // (water_removed_t + received_t == wet_t by the backend formula).
  const added = Math.max(0, residue - received);
  return { feed, added, outputs: { residue, water, converted } };
}

function widthOf(value: number, scale: number): number {
  return value > 0 ? Math.max(MIN_WIDTH, value * scale) : 0;
}

function sum(values: readonly number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

export function layoutFlow(result: EvaluateResponse): FlowLayout {
  const g = FLOW_GEOMETRY;
  const ranking = [...result.ranking].sort((a, b) => a.rank - b.rank);
  const flows = ranking.map(pathwayFlows);
  const nodeValues = flows.map((f) => f.feed + f.added);
  const total = sum(nodeValues);
  const maxValue = Math.max(0, ...nodeValues);
  const scale = total > 0 ? Math.min(g.flowBand / total, g.maxRowPx / maxValue) : 0;

  const nodes: FlowNode[] = [];
  const links: FlowLink[] = [];
  const terminals: FlowTerminal[] = [];

  const quantity = result.summary.wet_t;
  const sourceH = widthOf(quantity, scale);
  // Source x/w are final; y is set once the rows are known.
  const source: FlowSource = { quantity, x: g.sourceX, y: 0, w: g.sourceW, h: sourceH };
  const feedLinks: FlowLink[] = [];

  let cursor = g.padTop;
  ranking.forEach((entry, i) => {
    const f = flows[i];
    const feedW = widthOf(f.feed, scale);
    const addedW = widthOf(f.added, scale);
    const outs = OUTPUT_ORDER.filter((k) => f.outputs[k] > 0).map((kind) => ({
      kind,
      value: f.outputs[kind],
      w: widthOf(f.outputs[kind], scale),
    }));

    const inW = feedW + addedW;
    const outW = sum(outs.map((o) => o.w));
    const nodeH = Math.max(inW, outW, MIN_WIDTH);
    const slots = outs.map((o) => Math.max(o.w, g.slotMin));
    const slotsH = sum(slots) + Math.max(0, slots.length - 1) * g.slotGap;
    const bodyH = Math.max(nodeH, slotsH);

    const rowY = cursor;
    const bodyY = rowY + g.labelH;
    const nodeY = bodyY + (bodyH - nodeH) / 2;
    const node: FlowNode = {
      pathway: entry.pathway,
      label: entry.label,
      rank: entry.rank,
      isWinner: entry.pathway === result.winner,
      entry,
      inValue: f.feed + f.added,
      outValue: sum(outs.map((o) => o.value)),
      energyMwh: entry.mass_balance.energy_mwh_yr,
      x: g.nodeX,
      y: nodeY,
      w: g.nodeW,
      h: nodeH,
      rowY,
      rowH: g.labelH + bodyH,
    };
    nodes.push(node);

    // Inflows stack from the node top: feed first, then any added mass.
    let inY = nodeY;
    if (feedW > 0) {
      const link: FlowLink = {
        id: `${entry.pathway}:feed`,
        pathway: entry.pathway,
        kind: 'feed',
        value: f.feed,
        width: feedW,
        x0: g.sourceX + g.sourceW,
        x1: g.nodeX,
        y0: 0,
        y1: 0,
        ty0: inY,
        ty1: inY + feedW,
      };
      feedLinks.push(link);
      links.push(link);
      inY += feedW;
    }
    if (addedW > 0) {
      links.push({
        id: `${entry.pathway}:added`,
        pathway: entry.pathway,
        kind: 'added',
        value: f.added,
        width: addedW,
        x0: g.nodeX - g.addedRun,
        x1: g.nodeX,
        y0: inY,
        y1: inY + addedW,
        ty0: inY,
        ty1: inY + addedW,
      });
    }

    // Outflows stack from the node top; each ends centred in its own slot.
    let outY = nodeY;
    let slotY = bodyY + (bodyH - slotsH) / 2;
    outs.forEach((o, j) => {
      const slot = slots[j];
      const termY = slotY + (slot - o.w) / 2;
      links.push({
        id: `${entry.pathway}:${o.kind}`,
        pathway: entry.pathway,
        kind: o.kind,
        value: o.value,
        width: o.w,
        x0: g.nodeX + g.nodeW,
        x1: g.terminalX,
        y0: outY,
        y1: outY + o.w,
        ty0: termY,
        ty1: termY + o.w,
      });
      terminals.push({
        id: `${entry.pathway}:${o.kind}`,
        pathway: entry.pathway,
        kind: o.kind,
        value: o.value,
        x: g.terminalX,
        y: termY,
        w: g.terminalW,
        h: o.w,
        labelY: slotY + slot / 2,
      });
      outY += o.w;
      slotY += slot + g.slotGap;
    });

    cursor = rowY + node.rowH + g.rowGap;
  });

  // Source block is centred on the band of feasible rows.
  const bandTop = g.padTop;
  const bandBottom = nodes.length > 0 ? cursor - g.rowGap : g.padTop + g.labelH + sourceH;
  source.y = bandTop + g.labelH + Math.max(0, (bandBottom - bandTop - g.labelH - sourceH) / 2);
  for (const link of feedLinks) {
    link.y0 = source.y;
    link.y1 = source.y + link.width;
  }

  const stubs: FlowStub[] = result.rejected.map((r) => {
    const rowY = cursor;
    cursor += g.stubRowH;
    return {
      pathway: r.pathway,
      label: r.label,
      gate: r.gate,
      reason: r.reason,
      x: g.nodeX,
      y: rowY + g.stubTop,
      w: g.stubW,
      h: g.stubH,
      rowY,
      rowH: g.stubRowH,
    };
  });

  const height = Math.max(cursor, source.y + sourceH) + g.padBottom;

  return { width: g.width, height, scale, source, nodes, links, terminals, stubs };
}

function n(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** Closed SVG path for a ribbon: a band with horizontal cubic tangents at both ends. */
export function linkPath(link: FlowLink): string {
  const xm = (link.x0 + link.x1) / 2;
  return [
    `M${n(link.x0)},${n(link.y0)}`,
    `C${n(xm)},${n(link.y0)} ${n(xm)},${n(link.ty0)} ${n(link.x1)},${n(link.ty0)}`,
    `L${n(link.x1)},${n(link.ty1)}`,
    `C${n(xm)},${n(link.ty1)} ${n(xm)},${n(link.y1)} ${n(link.x0)},${n(link.y1)}`,
    'Z',
  ].join(' ');
}

/** First failed reason for the visible gate tag, and how many more are hidden. */
export function splitReason(reason: string): { first: string; more: number } {
  const parts = reason
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean);
  return { first: parts[0] ?? '', more: Math.max(0, parts.length - 1) };
}
