// Display formatting shared by every surface. Numbers use a decimal point, 24-hour clocks, and a
// no-break space between value and unit so "3.4 kW" never wraps.
import type { Currency } from './contract';

const NB = ' ';
const MINUS = '−';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Fixed-decimal number with comma thousands grouping; never returns "-0". */
export function formatNumber(value: number, decimals: number): string {
  const factor = 10 ** decimals;
  const rounded = Math.round(Math.abs(value) * factor) / factor;
  const negative = value < 0 && rounded !== 0;
  const [int = '0', frac] = rounded.toFixed(decimals).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? MINUS : ''}${grouped}${frac ? `.${frac}` : ''}`;
}

function signPrefix(value: number, decimals: number): string {
  const rounded = Math.round(value * 10 ** decimals);
  if (rounded > 0) return '+';
  return '';
}

export interface KwOptions {
  signed?: boolean;
  unit?: boolean;
}

/** Power, always one decimal: "3.4 kW"; signed: "+2.4 kW" / "−1.8 kW". */
export function formatKw(kW: number, opts: KwOptions = {}): string {
  const body = `${opts.signed ? signPrefix(kW, 1) : ''}${formatNumber(kW, 1)}`;
  return opts.unit === false ? body : `${body}${NB}kW`;
}

/** Energy: one decimal below 100 kWh, whole numbers above. */
export function formatKwh(kWh: number, opts: { unit?: boolean } = {}): string {
  const body = formatNumber(kWh, Math.abs(kWh) < 100 ? 1 : 0);
  return opts.unit === false ? body : `${body}${NB}kWh`;
}

export interface MoneyOptions {
  decimals?: number;
  signed?: boolean;
}

/** Money in the household currency: "€12.40", "₴312". */
export function formatMoney(amount: number, currency: Currency, opts: MoneyOptions = {}): string {
  const decimals = opts.decimals ?? (currency === 'EUR' ? 2 : 0);
  const symbol = currency === 'EUR' ? '€' : '₴';
  const factor = 10 ** decimals;
  const rounded = Math.round(amount * factor) / factor;
  const magnitude = formatNumber(Math.abs(rounded), decimals);
  if (rounded < 0) return `${MINUS}${symbol}${magnitude}`;
  const plus = opts.signed && rounded > 0 ? '+' : '';
  return `${plus}${symbol}${magnitude}`;
}

/** The unit prices are shown in: euro cents or hryvnia per kWh. */
export function priceUnit(currency: Currency): string {
  return currency === 'EUR' ? 'c/kWh' : '₴/kWh';
}

/** A price per kWh as a bare number in its display unit (cents for EUR). */
export function formatPriceNumber(perKWh: number, currency: Currency, decimals = currency === 'EUR' ? 1 : 2): string {
  return formatNumber(currency === 'EUR' ? perKWh * 100 : perKWh, decimals);
}

/** Unit price: euro prices in cents ("3.1 c/kWh"), hryvnia as "4.32 ₴/kWh". */
export function formatPrice(perKWh: number, currency: Currency): string {
  return `${formatPriceNumber(perKWh, currency)}${NB}${priceUnit(currency)}`;
}

export function formatPercent(pct: number, decimals = 0): string {
  return `${formatNumber(pct, decimals)}${NB}%`;
}

/** Duration from hours: "45 min", "14 h 20 min", "1 d 14 h". */
export function formatDuration(hours: number): string {
  const totalMin = Math.max(0, Math.round(hours * 60));
  if (totalMin < 60) return `${totalMin} min`;
  if (totalMin < 24 * 60) {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return m === 0 ? `${h} h` : `${h} h ${m} min`;
  }
  const totalH = Math.round(totalMin / 60);
  const d = Math.floor(totalH / 24);
  const h = totalH % 24;
  return h === 0 ? `${d} d` : `${d} d ${h} h`;
}

export interface LocalParts {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0 = Sunday
}

/** Calendar parts of the household's local time (ts is UTC epoch ms). */
export function localParts(ts_ms: number, utcOffset_min: number): LocalParts {
  const d = new Date(ts_ms + utcOffset_min * 60_000);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    weekday: d.getUTCDay(),
  };
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** 24-hour local clock: "18:30" (or "18:30:05"). */
export function localClock(ts_ms: number, utcOffset_min: number, opts: { seconds?: boolean } = {}): string {
  const p = localParts(ts_ms, utcOffset_min);
  const hm = `${pad2(p.hour)}:${pad2(p.minute)}`;
  return opts.seconds ? `${hm}:${pad2(p.second)}` : hm;
}

/** Short local date: "Wed 23 Sep". */
export function localDate(ts_ms: number, utcOffset_min: number): string {
  const p = localParts(ts_ms, utcOffset_min);
  return `${WEEKDAYS[p.weekday] ?? ''} ${p.day} ${MONTHS[p.month - 1] ?? ''}`;
}

/** Plain-language grid direction from net kW (+import, −export). */
export function gridVerb(net_kW: number): string {
  if (Math.abs(net_kW) < 0.05) return 'balanced';
  return net_kW > 0 ? `importing ${formatKw(net_kW)}` : `exporting ${formatKw(-net_kW)}`;
}
