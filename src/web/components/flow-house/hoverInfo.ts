// What the in-app hover card says for each object in the house: title, live value and a one-line meaning.
import type { SimSnapshot } from '../../../shared/contract';
import { formatKw, formatPercent, formatPrice } from '../../../shared/format';
import { NODE_COLOR, NODE_LABEL } from '../../app/flowLabels';
import type { HoverCardContent } from '../ui/HoverCard';
import { ROOMS, roomStatus } from './rooms';

const DETAILS = 'Click for details';
const IDLE_KW = 0.05;

function battery(snap: SimSnapshot): HoverCardContent {
  const b = snap.battery;
  const f = snap.flows_kW;
  const soc = formatPercent(b.soc_pct);
  let value = `${soc} · idle, reserve ${formatPercent(b.reserve_pct)}`;
  let meaning = 'Holding its charge for later';
  if (b.kW > IDLE_KW) {
    value = `${soc} · charging ${formatKw(b.kW, { signed: true })}`;
    meaning = f['pv>battery'] >= f['grid>battery'] ? 'Stores solar for the evening' : 'Filling up while grid power is cheap';
  } else if (b.kW < -IDLE_KW) {
    value = `${soc} · discharging ${formatKw(b.kW, { signed: true })}`;
    meaning = snap.grid.up ? 'Powering the house so you buy less' : 'Keeping the house running while the grid is down';
  }
  return { tone: NODE_COLOR.battery, title: NODE_LABEL.battery, value, meaning, action: DETAILS };
}

function car(snap: SimSnapshot): HoverCardContent {
  const e = snap.ev;
  const base = { tone: NODE_COLOR.ev, title: NODE_LABEL.ev, action: DETAILS };
  if (e.mode === 'away') return { ...base, value: 'On the road', meaning: 'Lumen plans its charging for when it is back' };
  const soc = formatPercent(e.soc_pct);
  if (e.kW > IDLE_KW) return { ...base, value: `${soc} · charging ${formatKw(e.kW, { signed: true })}`, meaning: `Charging to ${formatPercent(e.target_pct)} for the next trip` };
  if (e.kW < -IDLE_KW) return { ...base, value: `${soc} · ${formatKw(e.kW, { signed: true })}`, meaning: 'The car battery is powering the house' };
  return { ...base, value: `${soc} · ${e.plugged ? 'plugged in' : 'parked'}`, meaning: e.plugged ? 'Waiting for solar or cheaper power' : 'Plug it in so Lumen can plan its charging' };
}

function grid(snap: SimSnapshot): HoverCardContent {
  const base = { tone: NODE_COLOR.grid, title: NODE_LABEL.grid, action: DETAILS };
  if (!snap.grid.up) return { ...base, value: 'Down', meaning: 'The house runs on its battery and solar' };
  const net = snap.grid.net_kW;
  const price = formatPrice(snap.price.import_perKWh, snap.currency);
  if (net > IDLE_KW) return { ...base, value: `importing ${formatKw(net)}`, meaning: `Buying power at ${price}` };
  if (net < -IDLE_KW) return { ...base, value: `exporting ${formatKw(-net)}`, meaning: `Selling the surplus at ${formatPrice(snap.price.export_perKWh, snap.currency)}` };
  return { ...base, value: 'balanced', meaning: `Nothing bought or sold right now · ${price}` };
}

function room(id: string, snap: SimSnapshot, dark: boolean): HoverCardContent | null {
  const def = ROOMS.find((r) => `room:${r.id}` === id);
  if (!def) return null;
  const st = roomStatus(def, snap.appliances, dark);
  const value = st.state === 'shed' ? 'switched off' : st.kW > 0.03 ? `using ${formatKw(st.kW)}` : 'idle';
  const meaning = st.state === 'shed' ? 'Switched off to keep the essentials running' : st.kW > 0.03 ? `${st.present.filter((a) => a.kW > 0.03).map((a) => a.name).join(', ')}` : 'Nothing running here right now';
  return { tone: NODE_COLOR.home, title: def.label, value, meaning, action: DETAILS };
}

/** Hover card content for a house object id ('pv', 'battery', 'ev', 'grid', 'home', 'hub', 'room:<id>' or an
 *  appliance id), or null when there is nothing to say. `dark` is the scene's own flag, so rooms read as drawn. */
export function houseHoverInfo(id: string, snap: SimSnapshot, dark = false): HoverCardContent | null {
  switch (id) {
    case 'pv': {
      const p = snap.pv;
      const value = `${formatKw(p.kW)} of ${formatKw(p.kWp).replace('kW', 'kWp')}`;
      const meaning = snap.env.snowOnPanels ? 'Snow on the panels: almost no output until it clears'
        : p.curtailed_kW > IDLE_KW ? `Holding back ${formatKw(p.curtailed_kW)}: nowhere useful to put it`
        : p.kW > IDLE_KW ? 'Free power from your roof, used first' : 'No sun on the panels right now';
      return { tone: NODE_COLOR.pv, title: NODE_LABEL.pv, value, meaning, action: DETAILS };
    }
    case 'battery':
      return battery(snap);
    case 'ev':
      return car(snap);
    case 'grid':
      return grid(snap);
    case 'home': {
      const h = snap.home;
      const meaning = h.shed_kW > IDLE_KW ? `Lumen switched off ${formatKw(h.shed_kW)} of comfort loads` : 'Every appliance in the house, fed by the sources above';
      return { tone: NODE_COLOR.home, title: NODE_LABEL.home, value: `using ${formatKw(h.served_kW)}`, meaning, action: DETAILS };
    }
    case 'hub':
      return {
        tone: 'var(--color-primary)',
        title: 'Lumen hub',
        value: snap.grid.up ? 'connected to the grid' : 'island mode',
        meaning: 'Every cable in the house meets here; Lumen decides where power goes',
      };
    default: {
      if (id.startsWith('room:')) return room(id, snap, dark);
      const a = snap.appliances.find((x) => x.id === id);
      if (!a) return null;
      return { tone: NODE_COLOR.home, title: a.name, value: formatKw(a.kW), meaning: a.deferrable ? 'Lumen can shift it to cheaper hours' : 'Runs when you need it', action: DETAILS };
    }
  }
}
