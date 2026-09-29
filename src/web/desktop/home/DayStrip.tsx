// Home 24 h strip: recorded solar/home use to the left of "now", P10–P90 solar forecast and expected use to the right,
// Lumen's plan as shaded blocks, and the price as its own stepped lane below (never a second axis on the kW lane).
import { scaleLinear } from 'd3-scale';
import { area, curveMonotoneX, line } from 'd3-shape';
import { memo, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Currency, Forecast, Plan } from '../../../shared/contract';
import { formatKw, formatPrice, formatPriceNumber, priceUnit } from '../../../shared/format';
import { TooltipCard } from '../../components/charts/chartKit';
import { Card } from '../../components/ui/Card';
import { Legend } from '../../components/ui/legend';
import { hourLabel, localTicks } from '../lib/time';
import { buildStrip, type StripData } from './dayStripData';
import { BLOCK, NAME, STRIP_LEGEND, TINT_CHEAP, TINT_PEAK } from './dayStripLegend';
import type { ActualSample } from './recorder';

const H_KW = 104;
/** Blocks narrower than this carry no in-chart label (the legend and tooltip still name them). */
const BLOCK_LABEL_MIN_PX = 120;
const H_GAP = 10;
const H_PRICE = 46;
const H_AXIS = 18;
const PAD_L = 34;
const PAD_R = 8;
const HEIGHT = H_KW + H_GAP + H_PRICE + H_AXIS;

function useWidth(): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

interface ChartProps {
  data: StripData;
  width: number;
  offset: number;
  currency: Currency;
}

const StripChart = memo(function StripChart({ data, width, offset, currency }: ChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const x = scaleLinear().domain([data.start, data.end]).range([PAD_L, width - PAD_R]);
  const y = scaleLinear().domain([0, data.maxKw * 1.08]).range([H_KW, 4]).nice();
  const prices = data.prices.map((p) => p.price);
  const pMin = Math.min(0, ...prices);
  const pMax = Math.max(0.01, ...prices);
  const py = scaleLinear().domain([pMin, pMax]).range([H_KW + H_GAP + H_PRICE - 3, H_KW + H_GAP + 5]);
  const inLane = py.ticks(2).filter((v) => v >= pMin && v <= pMax);
  // Two labels fit the lane: its lowest and highest nice tick.
  const priceTicks = inLane.length > 2 ? [inLane[0]!, inLane[inLane.length - 1]!] : inLane;
  const priceDecimals = currency === 'EUR' ? (pMax - pMin > 0.05 ? 0 : 1) : 1;
  const band = area<StripData['pv'][number]>().x((d) => x(d.t)).y0((d) => y(d.lo)).y1((d) => y(d.hi)).curve(curveMonotoneX);
  const mid = line<{ t: number; v: number }>().x((d) => x(d.t)).y((d) => y(d.v)).curve(curveMonotoneX);
  const ticks = localTicks(data.start, data.end, offset, 3);
  const stepPath = data.prices.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.t0).toFixed(1)} ${py(p.price).toFixed(1)}H${x(p.t1).toFixed(1)}`).join('');
  const nowX = x(data.now);
  const tickHalf = 17;
  const shownTicks = ticks.filter((t) => x(t) - tickHalf >= 0 && x(t) + tickHalf <= width && Math.abs(x(t) - nowX) > 2 * tickHalf);
  const hoverT = hover === null ? null : x.invert(hover);
  const at = <T extends { t: number }>(arr: readonly T[], t: number): T | undefined =>
    arr.reduce<T | undefined>((best, p) => (best === undefined || Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best), undefined);
  const tip = hoverT === null ? null : (() => {
    const past = hoverT <= data.now;
    const a = past ? at(data.actual, hoverT) : undefined;
    const f = past ? undefined : at(data.pv, hoverT);
    const l = past ? undefined : at(data.load, hoverT);
    const pr = data.prices.find((p) => hoverT >= p.t0 && hoverT < p.t1);
    const blocks = data.blocks.filter((b) => hoverT >= b.t0 && hoverT < b.t1).map((b) => BLOCK[b.kind].label);
    return { past, a, f, l, pr, blocks };
  })();

  return (
    <div className="relative" style={{ height: HEIGHT }} onMouseLeave={() => setHover(null)} data-testid="day-strip-chart">
      <svg width={width} height={HEIGHT} role="img" aria-label="Solar and home use for the next 24 hours, with price and Lumen's plan" onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const px = e.clientX - r.left;
        setHover(px >= PAD_L && px <= width - PAD_R ? px : null);
      }}>
        {data.blocks.map((b, i) => (
          <g key={i}>
            <rect x={x(b.t0)} y={0} width={Math.max(1, x(b.t1) - x(b.t0))} height={H_KW} fill={BLOCK[b.kind].fill} />
            {BLOCK[b.kind].edge && (
              <line data-testid="plan-edge" x1={x(b.t0)} x2={x(b.t1)} y1={1} y2={1} stroke={BLOCK[b.kind].edge} strokeWidth={2} />
            )}
            {x(b.t1) - x(b.t0) > BLOCK_LABEL_MIN_PX && (
              <text x={x(b.t0) + 5} y={12} className="fill-ink-2 text-[10.5px] font-medium">{BLOCK[b.kind].label}</text>
            )}
          </g>
        ))}
        {y.ticks(3).map((v) => (
          <g key={v}>
            <line x1={PAD_L} x2={width - PAD_R} y1={y(v)} y2={y(v)} stroke="var(--color-grid-line)" />
            <text x={PAD_L - 6} y={y(v) + 3.5} textAnchor="end" className="fill-ink-2 font-mono text-[10.5px]">{v}</text>
          </g>
        ))}
        <text x={2} y={10} className="fill-ink-2 text-[10px]">kW</text>
        {data.prices.map((p, i) => {
          const tint = p.price <= data.cheapBelow ? TINT_CHEAP : p.price >= data.peakAbove ? TINT_PEAK : null;
          return tint ? <rect key={i} x={x(p.t0)} y={H_KW + H_GAP} width={Math.max(0.5, x(p.t1) - x(p.t0))} height={H_PRICE} fill={tint} /> : null;
        })}
        <line x1={PAD_L} x2={width - PAD_R} y1={H_KW + H_GAP + H_PRICE} y2={H_KW + H_GAP + H_PRICE} stroke="var(--color-line)" />
        <path d={band(data.pv) ?? ''} fill="var(--color-pv)" opacity={0.18} />
        <path d={mid(data.pv.map((p) => ({ t: p.t, v: p.mid }))) ?? ''} fill="none" stroke="var(--color-pv)" strokeWidth={1.5} />
        <path d={mid(data.load.map((p) => ({ t: p.t, v: p.mid }))) ?? ''} fill="none" stroke="var(--color-home)" strokeWidth={1.5} strokeDasharray="4 3" />
        {data.actual.length > 1 && (
          <>
            <path d={mid(data.actual.map((s) => ({ t: s.t, v: s.pv }))) ?? ''} fill="none" stroke="var(--color-pv)" strokeWidth={2.5} />
            <path d={mid(data.actual.map((s) => ({ t: s.t, v: s.load }))) ?? ''} fill="none" stroke="var(--color-home)" strokeWidth={2} />
          </>
        )}
        <path d={stepPath} fill="none" stroke="var(--color-ink)" strokeWidth={1.5} />
        {priceTicks.map((v) => (
          <text key={v} data-testid="price-tick" x={PAD_L - 6} y={py(v) + 3.5} textAnchor="end" className="fill-ink-2 font-mono text-[10.5px]">
            {formatPriceNumber(v, currency, priceDecimals)}
          </text>
        ))}
        <text x={PAD_L + 4} y={H_KW + H_GAP + 10} className="fill-ink-2 text-[10px]">Price, {priceUnit(currency)}</text>
        {shownTicks.map((t) => (
          <text key={t} x={x(t)} y={HEIGHT - 4} textAnchor="middle" className="fill-ink-2 font-mono text-[10.5px]">{hourLabel(t, offset)}</text>
        ))}
        <line x1={nowX} x2={nowX} y1={0} y2={H_KW + H_GAP + H_PRICE + 4} stroke="var(--color-ink)" strokeWidth={1} />
        <text x={nowX} y={HEIGHT - 4} textAnchor={nowX - PAD_L < tickHalf ? 'start' : 'middle'} className="fill-ink text-[10.5px] font-semibold">Now</text>
        {hover !== null && <line x1={hover} x2={hover} y1={0} y2={H_KW + H_GAP + H_PRICE} stroke="var(--color-ink-2)" strokeDasharray="2 2" />}
      </svg>
      {tip && hoverT !== null && (
        <div className="pointer-events-none absolute top-0 z-10" style={{ left: Math.min(width - 190, Math.max(0, (hover ?? 0) + 12)) }}>
          <TooltipCard
            title={`${hourLabel(hoverT, offset)} · ${tip.past ? 'measured' : 'expected'}`}
            rows={[
              { key: 'pv', label: tip.past ? NAME.pvMeasured : NAME.pvForecast, color: 'var(--color-pv)', shape: tip.past ? 'thick' : 'line', value: tip.past ? formatKw(tip.a?.pv ?? 0) : `${formatKw(tip.f?.mid ?? 0)}` },
              ...(!tip.past && tip.f ? [{ key: 'band', label: NAME.pvRange, color: 'var(--color-pv)', shape: 'band' as const, value: `${formatKw(tip.f.lo, { unit: false })}–${formatKw(tip.f.hi)}` }] : []),
              { key: 'load', label: tip.past ? NAME.homeMeasured : NAME.homeForecast, color: 'var(--color-home)', shape: tip.past ? 'line' : 'dash', value: formatKw(tip.past ? tip.a?.load ?? 0 : tip.l?.mid ?? 0) },
              ...(tip.pr ? [{ key: 'price', label: NAME.price, color: 'var(--color-ink)', shape: 'line' as const, value: formatPrice(tip.pr.price, currency) }] : []),
            ]}
            footer={tip.blocks.length > 0 ? tip.blocks.join(' · ') : undefined}
          />
        </div>
      )}
    </div>
  );
});

export interface DayStripProps {
  now: number;
  offset: number;
  currency: Currency;
  forecast: Forecast;
  plan: Plan;
  actual: readonly ActualSample[];
}

export function DayStrip({ now, offset, currency, forecast, plan, actual }: DayStripProps) {
  const [ref, width] = useWidth();
  const minute = Math.floor(now / 60_000);
  const data = useMemo(() => buildStrip(minute * 60_000, actual, forecast, plan), [minute, actual, forecast, plan]);
  return (
    <Card
      eyebrow="Next 24 hours"
      data-testid="day-strip"
      bodyClassName="!pt-2 !pb-3"
    >
      <div ref={ref}>{width > 0 && <StripChart data={data} width={width} offset={offset} currency={currency} />}</div>
      <Legend items={STRIP_LEGEND} className="mt-2 gap-x-3.5" />
    </Card>
  );
}
