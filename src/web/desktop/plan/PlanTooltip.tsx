// Crosshair readout: forecast medians, price, and what the battery and car are planned to do at that time.
import type { Currency, Forecast, Plan } from '../../../shared/contract';
import { formatKw, formatPercent, formatPrice } from '../../../shared/format';
import { TooltipCard, type TooltipRow } from '../../components/charts/chartKit';
import { socAt, type BoardModel } from './boardModel';
import { dayTimeLabel, priceNote, stepIndex } from './planModel';
import { BATT_STYLE, EV_STYLE } from './planModes';

export interface PlanTooltipProps {
  forecast: Forecast;
  plan: Plan;
  model: BoardModel;
  currency: Currency;
  utcOffset: number;
  /** Forecast step (15 min) under the crosshair. */
  i: number;
}

function Mode({ name, mode }: { name: string; mode: string }) {
  return (
    <span>
      {name} <span className="text-ink-2">· {mode}</span>
    </span>
  );
}

export function PlanTooltip({ forecast, plan, model, currency, utcOffset, i }: PlanTooltipProps) {
  const fc = forecast;
  const t = fc.pv_kW.t0_ms + i * fc.pv_kW.step_min * 60_000;
  const mid = t + (fc.pv_kW.step_min * 60_000) / 2;
  const k = stepIndex(t, plan.t0_ms, plan.step_min, plan.battMode.length);
  const batt = plan.battMode[k];
  const ev = model.evLane[k];
  const soc = socAt(model.batterySoc, mid);
  const carSoc = socAt(model.carSoc, mid);
  const estimated = t >= fc.priceKnownUntil_ms;
  const rows: TooltipRow[] = [
    { key: 'pv', label: 'Solar', value: formatKw(fc.pv_kW.p50[i] ?? 0), color: 'var(--color-pv)', shape: 'line' },
    { key: 'load', label: 'Home use', value: formatKw(fc.load_kW.p50[i] ?? 0), color: 'var(--color-home)', shape: 'line' },
    {
      key: 'price',
      label: 'Price',
      value: formatPrice(fc.price.p50[i] ?? 0, currency),
      color: 'var(--color-ink)',
      shape: 'line',
    },
  ];
  if (batt) {
    rows.push({
      key: 'batt',
      label: <Mode name="Battery" mode={BATT_STYLE[batt].label} />,
      value: soc === null ? '' : formatPercent(soc),
      color: 'var(--color-battery)',
      shape: 'line',
    });
  }
  if (ev) {
    rows.push({
      key: 'ev',
      label: <Mode name="Car" mode={EV_STYLE[ev].label} />,
      value: ev === 'away' || carSoc === null ? '' : formatPercent(carSoc),
      color: 'var(--color-ev)',
      shape: 'line',
    });
  }
  const band = model.priceWindows.find((w) => t >= w.start_ms && t < w.end_ms)?.mode ?? 'mid';
  return <TooltipCard title={dayTimeLabel(t, utcOffset)} rows={rows} footer={priceNote(band, estimated) ?? undefined} />;
}
