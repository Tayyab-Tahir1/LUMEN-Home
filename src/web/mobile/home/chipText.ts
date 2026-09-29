// What each value chip on the house figure says: the big Plex Mono value, its unit, a short state word, an
// optional signed kW detail, and one full sentence for `aria-label`. Pure, so every wording rule is unit-tested.
import type { SimSnapshot } from '../../../shared/contract';
import { formatKw, formatNumber, formatPercent } from '../../../shared/format';
import type { NodeId } from '../../app/flowLabels';
import { MIN_FLOW_KW } from './flowGeometry';

export interface ChipReadout {
  value: string;
  unit: string;
  sub: string;
  /** Signed kW for storage ("+1.2 kW" / "−0.6 kW"), or '' when idle or not applicable. */
  detail: string;
  aria: string;
}

const MINUS = '−';

function signedKw(kW: number): string {
  if (Math.abs(kW) <= MIN_FLOW_KW) return '';
  return `${kW > 0 ? '+' : MINUS}${formatKw(Math.abs(kW))}`;
}

function storage(label: string, soc_pct: number, kW: number, negativeWord: string): ChipReadout {
  const sub = kW > MIN_FLOW_KW ? 'charging' : kW < -MIN_FLOW_KW ? negativeWord : 'idle';
  const soc = formatPercent(soc_pct);
  const aria = sub === 'idle' ? `${label}, ${soc}, idle` : `${label}, ${soc}, ${sub} ${formatKw(Math.abs(kW))}`;
  return { value: formatNumber(soc_pct, 0), unit: '%', sub, detail: signedKw(kW), aria };
}

export function chipReadout(id: NodeId, snap: SimSnapshot): ChipReadout {
  switch (id) {
    case 'pv': {
      const kWp = formatNumber(snap.pv.kWp, 0);
      return {
        value: formatKw(snap.pv.kW, { unit: false }),
        unit: 'kW',
        sub: `of ${kWp} kWp`,
        detail: '',
        aria: `Solar, ${formatKw(snap.pv.kW)} of ${kWp} kWp`,
      };
    }
    case 'grid': {
      if (!snap.grid.up) return { value: '—', unit: '', sub: 'Grid down', detail: '', aria: 'Grid down' };
      const net = snap.grid.net_kW;
      const sub = net > MIN_FLOW_KW ? 'importing' : net < -MIN_FLOW_KW ? 'exporting' : 'idle';
      const aria = sub === 'idle' ? 'Grid, idle' : `Grid, ${sub} ${formatKw(Math.abs(net))}`;
      return { value: formatKw(Math.abs(net), { unit: false }), unit: 'kW', sub, detail: '', aria };
    }
    case 'battery':
      return storage('Battery', snap.battery.soc_pct, snap.battery.kW, 'discharging');
    case 'ev':
      if (!snap.ev.plugged) return { value: '—', unit: '', sub: 'away', detail: '', aria: 'Car, away' };
      return storage('Car', snap.ev.soc_pct, snap.ev.kW, 'powering home');
    case 'home':
      return {
        value: formatKw(snap.home.served_kW, { unit: false }),
        unit: 'kW',
        sub: 'using now',
        detail: '',
        aria: `Home, using ${formatKw(snap.home.served_kW)} now`,
      };
  }
}
