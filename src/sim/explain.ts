// Decision copy in the Lumen voice: what Lumen did, why (the number), what it gains. Local currency, 24 h clock.
import type { Currency, DecisionKind } from '../shared/contract';
import { formatDuration, formatKw, formatKwh, formatMoney, formatPercent, formatPrice } from '../shared/format';

export type DecisionData = Record<string, number | string>;

const num = (d: DecisionData, k: string): number => {
  const v = d[k];
  return typeof v === 'number' ? v : Number(v ?? 0);
};
const str = (d: DecisionData, k: string): string => String(d[k] ?? '');

/** Commute guard: " The car keeps 12.9 kWh (≈ 58 km) for tomorrow’s 45 km drive." when it lifted the floor. */
function commute(d: DecisionData): string {
  if (num(d, 'keep_kWh') <= 0) return '';
  return ` The car keeps ${formatKwh(num(d, 'keep_kWh'))} (≈ ${num(d, 'keep_km').toFixed(0)} km) for ${str(d, 'when')} `
    + `${num(d, 'trip_km').toFixed(0)} km drive.`;
}

export function explain(kind: DecisionKind, d: DecisionData, cur: Currency): { title: string; text: string } {
  const m = (k: string): string => formatMoney(num(d, k), cur);
  const p = (k: string): string => formatPrice(num(d, k), cur);
  const gain = num(d, 'gain') > 0 ? ` Net after losses and wear: +${m('gain')}.` : '';
  switch (kind) {
    case 'grid_charge':
      if (num(d, 'refill') > 0) {
        const risk = str(d, 'risk');
        const why = risk === 'queue' ? ` before the ${str(d, 'deadline')} queue window`
          : risk === 'storm' ? ` before the storm at ${str(d, 'deadline')}` : `, the cheapest hours before ${str(d, 'deadline')}`;
        return {
          title: 'Refilling the backup reserve',
          text: `Refilling the backup reserve to ${formatPercent(num(d, 'reserve'))} between ${str(d, 'start')} and ${str(d, 'end')} `
            + `at ${p('price')}${why}.`,
        };
      }
      return {
        title: num(d, 'later') > 0 ? `Battery charging planned ${str(d, 'start')}–${str(d, 'end')}` : 'Charging the battery from the grid',
        text: `Charging the battery ${formatKw(num(d, 'kW'))} ${str(d, 'start')}–${str(d, 'end')} at ${p('price')}, `
          + `${num(d, 'deltaPct').toFixed(0)}% below the ${str(d, 'peakAt')} peak of ${p('peak')}.${gain}`,
      };
    case 'hold':
      return {
        title: 'Saving the battery for the peak',
        text: `Holding the battery at ${num(d, 'soc').toFixed(0)}% until ${str(d, 'end')}: power costs ${p('price')} now `
          + `and ${p('peak')} at ${str(d, 'peakAt')}.${gain}`,
      };
    case 'export':
      return {
        title: 'Selling stored energy',
        text: `Exporting ${formatKwh(num(d, 'kWh'))} from the battery ${str(d, 'start')}–${str(d, 'end')} at ${p('price')}.${gain}`,
      };
    case 'ev_schedule':
      return {
        title: `Car charging planned ${str(d, 'start')}–${str(d, 'end')}`,
        text: `Charging the car ${str(d, 'start')}–${str(d, 'end')} when power costs ${p('price')}, `
          + `${num(d, 'soc').toFixed(0)}% by ${str(d, 'departure')}.`
          + `${num(d, 'gain') >= 0.005 ? ` Saves ${m('gain')} against charging on arrival.` : ' Ready in time for departure.'}`,
      };
    case 'ev_v2h':
      if (num(d, 'stayHome') > 0) {
        return {
          title: 'The car stays home',
          text: `The grid is down, so the car skips its ${str(d, 'departure')} trip and keeps backing up the house, `
            + 'as set in "Keep the car home during an outage".',
        };
      }
      return {
        title: num(d, 'later') > 0 ? `The car will power the house ${str(d, 'start')}–${str(d, 'end')}` : 'The car is powering the house',
        text: `The car covers the house ${str(d, 'start')}–${str(d, 'end')} (${formatKwh(num(d, 'kWh'))}) while power costs `
          + `${p('price')}; it refills at ${p('refill')} and stays above ${num(d, 'floor').toFixed(0)}%.${gain}${commute(d)}`,
      };
    case 'curtail':
      return {
        title: 'Solar limited while export prices are negative',
        text: `Export pays ${p('price')} ${str(d, 'start')}–${str(d, 'end')}, so selling would cost money. `
          + `Solar goes to the house, battery and car first; the rest is held back.`,
      };
    case 'no_arbitrage':
      return {
        title: 'No grid charging today',
        text: `The price spread today is ${p('spread')}. After ${num(d, 'rte').toFixed(0)}% round-trip losses it does not `
          + `cover battery wear of ${p('wear')} per cycle, so the battery runs on solar only.`,
      };
    case 'storm_guard':
      if (num(d, 'passed') > 0) {
        return {
          title: 'The storm has passed',
          text: `Storm Guard is standing down with the battery at ${num(d, 'soc').toFixed(0)}%. Lumen is back to normal planning.`,
        };
      }
      if (num(d, 'off') > 0) {
        return {
          title: `Storm expected at ${str(d, 'eta')}`,
          text: `Storm Guard is off, so Lumen is not pre-charging. The battery is at ${num(d, 'soc').toFixed(0)}%.`,
        };
      }
      return {
        title: `Storm expected at ${str(d, 'eta')}`,
        text: `Filling the battery to 100%${num(d, 'evTarget') > 0 ? ` and the car to ${num(d, 'evTarget').toFixed(0)}%` : ''} `
          + `before it hits. Cost of protection: ${m('cost')}.`,
      };
    case 'spike':
      return {
        title: `Price spike ${str(d, 'start')}–${str(d, 'end')}`,
        text: `Power will cost ${p('price')} (×${num(d, 'mult').toFixed(1)}). Lumen re-planned to cover the window from the `
          + `battery and charges the car outside it.`,
      };
    case 'outage':
      return {
        title: `Grid is down since ${str(d, 'start')}`,
        text: `Island mode. Everything important is on: ${formatDuration(num(d, 'hours'))} of backup at current use`
          + `${str(d, 'goalText')}.`,
      };
    case 'shed':
      if (num(d, 'frost') > 0) {
        return {
          title: 'Heating eased to frost protection',
          text: `No lighter level lasts long enough, so heating is down to frost protection (${num(d, 'frostC').toFixed(0)} °C) and `
            + `${str(d, 'list')} are off to keep the fridge, internet and alarm on${str(d, 'goalText')}. The house now lasts `
            + `${formatDuration(num(d, 'hours'))} instead of ${formatDuration(num(d, 'before'))}.`,
        };
      }
      return {
        title: 'Loads switched off to stretch the backup',
        text: `Switched off ${str(d, 'list')}. The house now lasts ${formatDuration(num(d, 'hours'))} `
          + `instead of ${formatDuration(num(d, 'before'))}${str(d, 'goalText')}.`,
      };
    case 'restore_loads':
      return { title: 'Loads back on', text: `${str(d, 'list')} back on — ${str(d, 'reason')}.` };
    case 'grid_restored':
      return {
        title: 'Grid is back',
        text: `Grid restored after ${formatDuration(num(d, 'hours'))}. Battery at ${num(d, 'soc').toFixed(0)}%, `
          + `${num(d, 'unserved') > 0.05 ? `${formatKwh(num(d, 'unserved'))} went unserved` : 'nothing important went off'}.`,
      };
    case 'user':
      return { title: str(d, 'title'), text: str(d, 'text') };
    default:
      return { title: 'Update', text: '' };
  }
}
