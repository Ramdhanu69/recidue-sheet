import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { EvaluateResponse } from '../api/types';
import {
  layoutFlow,
  linkPath,
  splitReason,
  type FlowLink,
  type FlowNode,
  type FlowStub,
  type FlowTerminal,
  type OutputKind,
} from '../lib/flow';
import { formatMwh, formatTonnes } from '../lib/format';
import '../styles/flow.css';

const OUTPUT_LABEL: Record<OutputKind, string> = {
  residue: 'Residue',
  converted: 'Converted',
  water: 'Water removed',
};

const LINK_TITLE: Record<FlowLink['kind'], string> = {
  feed: 'Sludge in (wet_t)',
  added: 'Added mass (residue_t_yr above received_t)',
  residue: 'Residue (residue_t_yr)',
  converted: 'Converted (received_t minus residue_t_yr)',
  water: 'Water removed (water_removed_t)',
};

/** Left edge of each row's hover/focus box, just left of the pathway nodes. */
const HIT_X = 300;

export interface FlowDiagramProps {
  result: EvaluateResponse;
  onSelect?: (pathway: string) => void;
}

function terminalText(t: FlowTerminal, node: FlowNode): string {
  const base = `${OUTPUT_LABEL[t.kind]} ${formatTonnes(t.value)}`;
  return t.kind === 'converted' && node.energyMwh > 0
    ? `${base} · ${formatMwh(node.energyMwh)}`
    : base;
}

function nodeAria(node: FlowNode, terms: FlowTerminal[], only: boolean): string {
  const outs = terms.map((t) => terminalText(t, node)).join(', ');
  const tag = only ? ', the only legal route' : node.isWinner ? ', winner' : '';
  return `Rank ${node.rank}, ${node.label}${tag}. In ${formatTonnes(node.inValue)}. Out: ${outs}.`;
}

function stubAria(stub: FlowStub): string {
  return `${stub.label}, rejected at gate ${stub.gate}: ${stub.reason}. Carries no flow.`;
}

export function FlowDiagram({ result, onSelect }: FlowDiagramProps) {
  const layout = useMemo(() => layoutFlow(result), [result]);
  const [active, setActive] = useState<string | null>(null);
  const hatchId = `flow-hatch-${useId().replace(/:/g, '')}`;
  const refs = useRef(new Map<string, SVGGElement>());

  const { width: W, source, nodes, links, terminals, stubs } = layout;
  const only = nodes.length === 1;
  const order = [...nodes.map((n) => n.pathway), ...stubs.map((s) => s.pathway)];
  const hitW = W - 24 - HIT_X;
  const bracketX = W - 14;

  const enter = (p: string) => setActive(p);
  const leave = (p: string) => setActive((cur) => (cur === p ? null : cur));

  function onKeyDown(e: KeyboardEvent<SVGGElement>, pathway: string) {
    if ((e.key === 'Enter' || e.key === ' ') && onSelect) {
      e.preventDefault();
      onSelect(pathway);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const i = order.indexOf(pathway);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const next = order[(i + step + order.length) % order.length];
      refs.current.get(next)?.focus();
    }
  }

  function groupProps(pathway: string, label: string) {
    return {
      'data-pathway': pathway,
      tabIndex: 0,
      role: onSelect ? 'button' : 'group',
      'aria-label': label,
      ref: (el: SVGGElement | null) => {
        if (el) refs.current.set(pathway, el);
        else refs.current.delete(pathway);
      },
      onMouseEnter: () => enter(pathway),
      onMouseLeave: () => leave(pathway),
      onFocus: () => enter(pathway),
      onBlur: () => leave(pathway),
      onClick: onSelect ? () => onSelect(pathway) : undefined,
      onKeyDown: (e: KeyboardEvent<SVGGElement>) => onKeyDown(e, pathway),
    };
  }

  function classes(pathway: string, ...extra: Array<string | false>): string {
    return [
      'flow__pathway',
      ...extra,
      onSelect ? 'flow__pathway--selectable' : '',
      active === pathway ? 'is-active' : '',
    ]
      .filter(Boolean)
      .join(' ');
  }

  return (
    <figure className={`flow${active ? ' flow--has-active' : ''}`}>
      <svg
        className="flow__svg"
        viewBox={`0 0 ${W} ${Math.ceil(layout.height)}`}
        role="group"
        aria-label={`Flow diagram: ${formatTonnes(source.quantity)} of sludge offered to ${nodes.length} feasible routes, ${stubs.length} rejected. Use arrow keys to move between routes.`}
      >
        <defs>
          <pattern
            id={hatchId}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect className="flow__hatch-bg" width="6" height="6" />
            <line className="flow__hatch-line" x1="0" y1="0" x2="0" y2="6" />
          </pattern>
        </defs>

        <g aria-hidden="true">
          <text className="flow__source-label" x={source.x} y={source.y - 8}>
            Sludge, {formatTonnes(source.quantity)}
          </text>
          <rect
            className="flow__source"
            x={source.x}
            y={source.y}
            width={source.w}
            height={source.h}
          />
          <path
            className="flow__dim"
            d={`M${source.x - 14},${source.y} H${source.x - 6} M${source.x - 10},${source.y} V${source.y + source.h} M${source.x - 14},${source.y + source.h} H${source.x - 6}`}
          />
          <text className="flow__meta" x={source.x} y={source.y + source.h + 16}>
            full stream offered to each route
          </text>
        </g>

        {nodes.map((node) => {
          const nodeLinks = links.filter((l) => l.pathway === node.pathway);
          const nodeTerms = terminals.filter((t) => t.pathway === node.pathway);
          return (
            <g
              key={node.pathway}
              className={classes(node.pathway, node.isWinner && 'flow__pathway--winner')}
              {...groupProps(node.pathway, nodeAria(node, nodeTerms, only))}
            >
              <rect className="flow__hit" x={HIT_X} y={node.rowY} width={hitW} height={node.rowH} />
              {nodeLinks.map((l) => (
                <path key={l.id} className={`flow__link flow__link--${l.kind}`} d={linkPath(l)}>
                  <title>{`${node.label}: ${LINK_TITLE[l.kind]}, ${formatTonnes(l.value)}`}</title>
                </path>
              ))}
              <rect className="flow__node" x={node.x} y={node.y} width={node.w} height={node.h} />
              <text className="flow__label" x={node.x} y={node.rowY + 13}>
                <tspan className="flow__rank">{node.rank}</tspan>
                <tspan dx="8">{node.label}</tspan>
                {only && (
                  <tspan className="flow__meta" dx="8">
                    the only legal route
                  </tspan>
                )}
              </text>
              {nodeTerms.map((t) => (
                <g key={t.id}>
                  <rect className="flow__terminal" x={t.x} y={t.y} width={t.w} height={t.h} />
                  <text
                    className="flow__out-label"
                    x={t.x + t.w + 8}
                    y={t.labelY}
                    dominantBaseline="middle"
                  >
                    {terminalText(t, node)}
                  </text>
                </g>
              ))}
              {node.isWinner && (
                <path
                  className="flow__bracket"
                  data-testid="winner-bracket"
                  d={`M${bracketX - 6},${node.rowY + 4} H${bracketX} V${node.rowY + node.rowH} H${bracketX - 6}`}
                />
              )}
            </g>
          );
        })}

        {stubs.map((stub) => {
          const { first, more } = splitReason(stub.reason);
          const tagX = stub.x + stub.w + 10;
          const tagW = stub.gate.length * 6.6 + 12;
          const midY = stub.y + stub.h / 2;
          return (
            <g
              key={stub.pathway}
              className={classes(stub.pathway, 'flow__pathway--rejected')}
              {...groupProps(stub.pathway, stubAria(stub))}
            >
              <title>{stub.reason}</title>
              <rect className="flow__hit" x={HIT_X} y={stub.rowY} width={hitW} height={stub.rowH} />
              <line className="flow__stub-lead" x1={stub.x - 56} y1={midY} x2={stub.x} y2={midY} />
              <rect
                className="flow__stub"
                x={stub.x}
                y={stub.y}
                width={stub.w}
                height={stub.h}
                fill={`url(#${hatchId})`}
              />
              <rect className="flow__gate" x={tagX} y={midY - 8} width={tagW} height={16} />
              <text className="flow__gate-text" x={tagX + 6} y={midY} dominantBaseline="middle">
                {stub.gate}
              </text>
              <text className="flow__reason" x={stub.x} y={stub.rowY + stub.rowH - 8}>
                {more > 0 ? `${first} (+${more} more)` : first}
              </text>
              <text className="flow__label" x={stub.x} y={stub.rowY + 13}>
                {stub.label}, rejected
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="type-meta flow__caption">
        Ribbon width is proportional to tonnes per year from each route's mass balance. Hatched
        stubs are routes rejected by a gate; they carry no flow.
      </figcaption>
    </figure>
  );
}
