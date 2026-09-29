// The Plan board: forecast small multiples and the plan on one shared 36 h axis, with a single synced crosshair.
import { useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Currency, Forecast, Plan, Settings } from '../../../shared/contract';
import { Card } from '../../components/ui/Card';
import { BoardFrame, LiveMarks } from './BoardFrame';
import { BoardGutter } from './BoardGutter';
import { BoardLegend } from './BoardLegend';
import { boardModel, hoverDots } from './boardModel';
import { BandRow, PriceRow } from './ForecastRows';
import { boardLayout, boardScales, GUTTER, RIGHT_PAD } from './planLayout';
import { dayTimeLabel, stepIndex } from './planModel';
import { BATT_STYLE, EV_STYLE } from './planModes';
import { LanePatterns, LaneRow, SocRow } from './PlanRows';
import { useElementWidth } from './useElementWidth';
import { PlanTooltip } from './PlanTooltip';
import './plan.css';

const LAYOUT = boardLayout();
const TIP_W = 272;
const TIP_H = 156;
const MIN_PLOT = 240;

export interface PlanBoardProps {
  forecast: Forecast;
  plan: Plan;
  settings: Settings;
  currency: Currency;
  utcOffset: number;
  now: number;
}

interface Hover {
  i: number;
  y: number;
}

export function PlanBoard({ forecast, plan, settings, currency, utcOffset, now }: PlanBoardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useElementWidth(ref);
  const plotW = Math.max(MIN_PLOT, width - GUTTER - RIGHT_PAD);
  const patternPrefix = `plan${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const scales = useMemo(() => boardScales(forecast, currency, plotW, LAYOUT), [forecast, currency, plotW]);
  const model = useMemo(() => boardModel(forecast, plan, settings, utcOffset), [forecast, plan, settings, utcOffset]);
  const [hover, setHover] = useState<Hover | null>(null);

  const n = forecast.pv_kW.p50.length;
  const stepMs = forecast.pv_kW.step_min * 60_000;
  const { rows, plotBottom } = LAYOUT;
  const { x } = scales;
  const nowI = stepIndex(now, forecast.pv_kW.t0_ms, forecast.pv_kW.step_min, n);

  const onPointer = (e: PointerEvent<SVGRectElement>): void => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = stepIndex(x.invert(e.clientX - box.left), forecast.pv_kW.t0_ms, forecast.pv_kW.step_min, n);
    setHover({ i, y: e.clientY - box.top });
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>): void => {
    const delta = { ArrowRight: 1, ArrowLeft: -1, PageDown: 8, PageUp: -8 }[e.key];
    if (e.key === 'Escape') setHover(null);
    if (delta === undefined) return;
    e.preventDefault();
    setHover((h) => ({ i: Math.min(n - 1, Math.max(0, (h?.i ?? nowI) + delta * (e.shiftKey ? 4 : 1))), y: rows.price.top }));
  };

  const hoverT = hover ? forecast.pv_kW.t0_ms + hover.i * stepMs + stepMs / 2 : null;
  const hoverX = hoverT === null ? null : Math.round(x(hoverT)) + 0.5;
  const dots = hover && hoverT !== null ? hoverDots(forecast, plan, model, scales, LAYOUT, hover.i, hoverT) : [];

  const tipLeft = hoverX === null ? 0 : hoverX + 16 + TIP_W > plotW ? GUTTER + hoverX - 16 - TIP_W : GUTTER + hoverX + 16;
  const tipTop = hover ? Math.min(plotBottom - TIP_H, Math.max(0, hover.y - TIP_H / 2)) : 0;

  return (
    <Card
      className="plan-board"
      eyebrow="Next 36 hours"
      title="Forecast and plan"
      data-testid="plan-board"
      action={<span className="text-caption text-ink-2">Point at any time to see the details</span>}
    >
      <div ref={ref} className="relative" style={{ height: LAYOUT.height }}>
        {width > 0 && (
          <>
            <BoardGutter layout={LAYOUT} scales={scales} width={GUTTER} />
            <svg
              className="plan-hit absolute top-0"
              style={{ left: GUTTER }}
              width={plotW}
              height={LAYOUT.height}
              role="img"
              tabIndex={0}
              aria-label={`Forecast and plan from ${dayTimeLabel(model.t0, utcOffset)} to ${dayTimeLabel(model.t1, utcOffset)}. Use the arrow keys to step through time.`}
              onKeyDown={onKey}
              onBlur={() => setHover(null)}
            >
              <LanePatterns prefix={patternPrefix} />
              <BandRow row={rows.pv} series={forecast.pv_kW} color="var(--color-pv)" x={x} y={scales.yPv} ticks={scales.kwTicks} width={plotW} utcOffset={utcOffset} peakWord="Peak" />
              <BandRow row={rows.load} series={forecast.load_kW} color="var(--color-home)" x={x} y={scales.yLoad} ticks={scales.kwTicks} width={plotW} utcOffset={utcOffset} peakWord="Peak" />
              <PriceRow
                row={rows.price}
                series={forecast.price}
                knownUntil_ms={forecast.priceKnownUntil_ms}
                factor={scales.price.factor}
                windows={model.priceWindows}
                x={x}
                y={scales.yPrice}
                ticks={scales.priceTicks}
                width={plotW}
                utcOffset={utcOffset}
              />
              <LaneRow row={rows.batt} segments={model.batt} styles={BATT_STYLE} x={x} patternPrefix={patternPrefix} />
              <LaneRow row={rows.ev} segments={model.ev} styles={EV_STYLE} x={x} patternPrefix={patternPrefix} />
              <SocRow
                row={rows.soc}
                battery={model.batterySoc}
                car={model.carSoc}
                reserve_pct={settings.reserve_pct}
                target_pct={settings.evTarget_pct}
                departures={model.departures}
                x={x}
                y={scales.ySoc}
                ticks={scales.socTicks}
                width={plotW}
                utcOffset={utcOffset}
              />
              <BoardFrame layout={LAYOUT} x={x} width={plotW} ticks={model.ticks} days={model.days} utcOffset={utcOffset} />
              <LiveMarks layout={LAYOUT} width={plotW} nowX={x(now)} nowLabel={dayTimeLabel(now, utcOffset)} hoverX={hoverX} dots={dots} />
              <rect
                x={0}
                y={0}
                width={plotW}
                height={plotBottom}
                style={{ fill: 'transparent' }}
                onPointerMove={onPointer}
                onPointerDown={onPointer}
                onPointerLeave={() => setHover(null)}
              />
            </svg>
            {hover && (
              <div className="plan-tooltip" style={{ left: 0, top: 0, transform: `translate(${tipLeft}px, ${tipTop}px)`, width: TIP_W }}>
                <PlanTooltip forecast={forecast} plan={plan} model={model} currency={currency} utcOffset={utcOffset} i={hover.i} />
              </div>
            )}
          </>
        )}
      </div>
      <BoardLegend />
    </Card>
  );
}
