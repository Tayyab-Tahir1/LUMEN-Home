// "Today's flows" card: a Sankey from where today's energy came from to where it went, plus the day's totals.
import { memo, useMemo, useState } from 'react';
import type { Sink, Source } from '../../../shared/contract';
import { formatKwh, formatNumber, formatPercent } from '../../../shared/format';
import { NODE_COLOR, NODE_LABEL } from '../../app/flowLabels';
import { ChartEmpty } from '../../components/charts/chartKit';
import { CHART } from '../../components/charts/chartTheme';
import { Card } from '../../components/ui/Card';
import { Num } from '../../components/ui/Num';
import { flowEdges, sankeyShape, type SankeyLinkShape, type SankeyNodeShape, type TodayFlowInput } from './sankeyLayout';
import { useElementWidth } from './useElementWidth';

const HEIGHT = 288;
const LABEL_W = 84;
const LINK_OPACITY = 0.45;

function linkLit(l: SankeyLinkShape, hover: string | null): boolean | null {
  if (hover === null) return null;
  return hover === l.key || hover === `from:${l.from}` || hover === `to:${l.to}`;
}

function NodeLabel({ n }: { n: SankeyNodeShape }) {
  const left = n.side === 'from';
  const x = left ? n.x0 - 10 : n.x1 + 10;
  const anchor = left ? 'end' : 'start';
  const mid = (n.y0 + n.y1) / 2;
  const edge = left ? n.x0 - 3 : n.x1 + 3;
  return (
    <g aria-hidden>
      {Math.abs(n.labelY - mid) > 6 && (
        <line x1={edge} x2={x + (left ? 4 : -4)} y1={mid} y2={n.labelY} style={{ stroke: CHART.ink2, strokeOpacity: 0.4 }} />
      )}
      <text x={x} y={n.labelY - 3} textAnchor={anchor} style={{ fontSize: 12, fill: CHART.ink2 }}>
        {NODE_LABEL[n.node]}
      </text>
      <text x={x} y={n.labelY + 12} textAnchor={anchor} className="num">
        <tspan style={{ fontFamily: 'var(--font-mono)', fontSize: 13, fill: CHART.ink }}>{formatNumber(n.kWh, n.kWh < 100 ? 1 : 0)}</tspan>
        <tspan style={{ fontSize: 10.5, fill: CHART.ink2 }}> kWh</tspan>
      </text>
    </g>
  );
}

function Sankey({ nodes, links, width, hover, onHover }: {
  nodes: SankeyNodeShape[]; links: SankeyLinkShape[]; width: number; hover: string | null; onHover: (k: string | null) => void;
}) {
  return (
    <svg width={width} height={HEIGHT} className="block" role="img" aria-label="Today's energy from each source to each use">
      <g style={{ fill: 'none' }}>
        {links.map((l) => {
          const lit = linkLit(l, hover);
          return (
            <path
              key={l.key}
              d={l.d}
              onPointerEnter={() => onHover(l.key)}
              onPointerLeave={() => onHover(null)}
              style={{
                stroke: NODE_COLOR[l.from],
                strokeWidth: l.width,
                strokeOpacity: lit === null ? LINK_OPACITY : lit ? 0.72 : 0.14,
                transition: 'stroke-opacity 150ms',
              }}
            >
              <title>{`${NODE_LABEL[l.from]} → ${NODE_LABEL[l.to]}: ${formatKwh(l.kWh)}`}</title>
            </path>
          );
        })}
      </g>
      {nodes.map((n) => (
        <g key={n.id} onPointerEnter={() => onHover(n.id)} onPointerLeave={() => onHover(null)}>
          <rect
            x={n.x0}
            y={n.y0}
            width={n.x1 - n.x0}
            height={Math.max(2, n.y1 - n.y0)}
            rx={2.5}
            style={{ fill: NODE_COLOR[n.node] }}
          />
          <NodeLabel n={n} />
        </g>
      ))}
    </svg>
  );
}

function hoverCaption(hover: string | null, links: readonly SankeyLinkShape[], nodes: readonly SankeyNodeShape[]): string {
  const link = links.find((l) => l.key === hover);
  if (link) return `${NODE_LABEL[link.from]} → ${NODE_LABEL[link.to]}: ${formatKwh(link.kWh)} today`;
  const node = nodes.find((n) => n.id === hover);
  if (node) {
    const verb: Record<Source | Sink, string> = { pv: 'made', battery: node.side === 'from' ? 'given' : 'stored', ev: node.side === 'from' ? 'given' : 'charged', grid: node.side === 'from' ? 'bought' : 'sold', home: 'used' };
    return `${NODE_LABEL[node.node]}: ${formatKwh(node.kWh)} ${verb[node.node]} today`;
  }
  return 'Line width shows kWh since midnight. Each flow keeps the colour of its source.';
}

function DayTotalsRow({ pv, used, imp, exp }: { pv: number; used: number; imp: number; exp: number }) {
  const cells: Array<[string, number]> = [['Solar made', pv], ['Used', used], ['Bought', imp], ['Sold', exp]];
  return (
    <dl className="mt-4 grid grid-cols-4 gap-3 border-t border-line pt-3">
      {cells.map(([label, v]) => (
        <div key={label} className="min-w-0">
          <dt className="truncate text-caption text-ink-2">{label}</dt>
          <dd className="mt-0.5 text-body">
            <Num value={formatKwh(v)} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export interface TodayFlowsCardProps extends TodayFlowInput {
  /** Grid import today, rounded to 0.1 kWh. */
  imp: number;
}

export const TodayFlowsCard = memo(function TodayFlowsCard(p: TodayFlowsCardProps) {
  const { pv, home, ev, exp, battIn, battOut, v2h, ss, imp } = p;
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const edges = useMemo(
    () => flowEdges({ pv, home, ev, exp, battIn, battOut, v2h, ss }),
    [pv, home, ev, exp, battIn, battOut, v2h, ss],
  );
  const shape = useMemo(() => sankeyShape(edges, width, HEIGHT, LABEL_W), [edges, width]);
  return (
    <Card
      eyebrow="Today so far"
      title="Today's flows"
      action={<span className="lumen-chip">{formatPercent(ss)} self-sufficient</span>}
      className="flex h-full flex-col"
      bodyClassName="flex flex-1 flex-col"
      data-testid="energy-today-flows"
    >
      <div className="lumen-eyebrow flex justify-between" aria-hidden>
        <span>From</span>
        <span>To</span>
      </div>
      <div ref={ref} className="mt-1" style={{ height: HEIGHT }}>
        {edges.length === 0 ? (
          <ChartEmpty height={HEIGHT}>No energy has moved yet today.</ChartEmpty>
        ) : (
          width > 0 && <Sankey nodes={shape.nodes} links={shape.links} width={width} hover={hover} onHover={setHover} />
        )}
      </div>
      <p className="mt-2 min-h-[2.9em] text-caption text-ink-2" aria-live="polite">
        {hoverCaption(hover, shape.links, shape.nodes)}
      </p>
      <div className="mt-auto">
        <DayTotalsRow pv={pv} used={home + ev} imp={imp} exp={exp} />
      </div>
    </Card>
  );
});
