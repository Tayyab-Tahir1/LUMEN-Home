// Live readouts floating next to each energy object (HTML overlay so text stays crisp at any size). Each badge leads
// with its device icon on a disc tinted in the source colour, then the live kW in Plex Mono — readable from the back
// of a room. Badges sit beside their device, never over it.
import clsx from 'clsx';
import { BatteryMedium, CarFront, House, Sun, UtilityPole, Zap, type LucideIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import type { SimSnapshot } from '../../../shared/contract';
import { formatKw, formatPercent } from '../../../shared/format';
import { NODE_COLOR, NODE_LABEL } from '../../app/flowLabels';
import { useTween } from '../../app/useTween';
import { BADGE_ANCHOR, toPercent, type CableId } from './scene';
import type { HoverBind } from './useHouseHover';

const ICON: Record<CableId, LucideIcon> = { pv: Sun, battery: BatteryMedium, ev: CarFront, grid: UtilityPole, home: House };

/** Offset from the anchor: fractions of the badge's own size (fx, fy) plus a px nudge (dx, dy). */
interface Place {
  fx: number;
  fy: number;
  dx: number;
  dy: number;
}
const PLACE: Record<CableId, Place> = {
  pv: { fx: -0.25, fy: -1, dx: 0, dy: -8 }, // above the ridge, leaning right so it never dips onto the panels
  battery: { fx: -1, fy: -1, dx: -16, dy: -8 }, // above the battery, ending left of its cable tray
  ev: { fx: -0.75, fy: 0, dx: 0, dy: 10 }, // on the street in front of the bonnet
  grid: { fx: 0, fy: -0.5, dx: 0, dy: 0 }, // up and to the right of the pole top
  home: { fx: 0, fy: 0, dx: 6, dy: -4 }, // on the lawn below the gable, clear of the hero's bottom captions
};

const transform = ({ fx, fy, dx, dy }: Place): string => `translate(calc(${fx * 100}% + ${dx}px), calc(${fy * 100}% + ${dy}px))`;

interface BadgeProps {
  id: CableId;
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  alert?: boolean;
  compact: boolean;
  onSelect: (id: string) => void;
  hover?: HoverBind;
}

function Badge({ id, label, value, sub, alert, compact, onSelect, hover }: BadgeProps) {
  const pos = toPercent(BADGE_ANCHOR[id]);
  const Icon = ICON[id];
  const tone = alert ? 'var(--color-crit)' : NODE_COLOR[id];
  const hovers = hover?.(id);
  return (
    <div
      className={clsx('fh-badge', compact && 'fh-badge-compact', alert && 'fh-badge-alert')}
      style={{ left: `${pos.left}%`, top: `${pos.top}%`, transform: transform(PLACE[id]) }}
      data-testid={`badge-${id}`}
      onClick={() => onSelect(id)}
      onPointerEnter={hovers?.onPointerEnter}
      onPointerMove={hovers?.onPointerMove}
      onPointerLeave={hovers?.onPointerLeave}
      aria-hidden
    >
      <span className="fh-badge-icon" style={{ '--tone': tone } as CSSProperties}>
        <Icon size={compact ? 18 : 24} strokeWidth={2} color={tone} aria-hidden />
      </span>
      <span className="fh-badge-text">
        <span className="fh-badge-label">{label}</span>
        <span className="fh-badge-value">{value}</span>
        {sub && !compact && <span className="fh-badge-sub">{sub}</span>}
      </span>
    </div>
  );
}

/** A live power number with its unit beside it at 60 % size. */
function Kw({ kW, signed = false }: { kW: number; signed?: boolean }) {
  return (
    <>
      <span className="fh-badge-num">{formatKw(kW, { signed, unit: false })}</span>
      <span className="fh-badge-unit">kW</span>
    </>
  );
}

const Word = ({ children }: { children: ReactNode }) => <span className="fh-badge-word">{children}</span>;

export interface BadgesProps {
  snap: SimSnapshot;
  compact: boolean;
  onSelect: (id: string) => void;
  hover?: HoverBind;
}

export function Badges({ snap, compact, onSelect, hover }: BadgesProps) {
  const pv = useTween(snap.pv.kW, 300);
  const batt = useTween(snap.battery.kW, 300);
  const soc = useTween(snap.battery.soc_pct, 300);
  const ev = useTween(snap.ev.kW, 300);
  const evSoc = useTween(snap.ev.soc_pct, 300);
  const net = useTween(snap.grid.net_kW, 300);
  const home = useTween(snap.home.served_kW, 300);
  const battIdle = Math.abs(batt) < 0.05;
  const evAway = snap.ev.mode === 'away';
  const gridDown = !snap.grid.up;
  const gridIdle = Math.abs(net) < 0.05;
  const gridValue = gridDown ? (
    <Word>
      <span className="inline-flex items-center gap-1">
        <Zap size={16} strokeWidth={2.25} aria-hidden /> Grid down
      </span>
    </Word>
  ) : gridIdle ? <Word>balanced</Word> : <Kw kW={Math.abs(net)} />;
  const snow = snap.env.snowOnPanels;
  return (
    <>
      <Badge
        id="pv"
        label={NODE_LABEL.pv}
        value={<Kw kW={pv} />}
        sub={snow ? 'Snow on the panels' : snap.pv.curtailed_kW > 0.05 ? `holding back ${formatKw(snap.pv.curtailed_kW)}` : `of ${formatKw(snap.pv.kWp).replace('kW', 'kWp')}`}
        compact={compact}
        onSelect={onSelect}
        hover={hover}
      />
      <Badge
        id="battery"
        label={`${NODE_LABEL.battery} ${formatPercent(soc)}`}
        value={battIdle ? <Word>idle</Word> : <Kw kW={batt} signed />}
        sub={battIdle ? `reserve ${formatPercent(snap.battery.reserve_pct)}` : batt > 0 ? 'charging' : 'discharging'}
        compact={compact}
        onSelect={onSelect}
        hover={hover}
      />
      <Badge
        id="ev"
        label={evAway ? `${NODE_LABEL.ev} away` : `${NODE_LABEL.ev} ${formatPercent(evSoc)}`}
        value={evAway ? <Word>on the road</Word> : Math.abs(ev) < 0.05 ? <Word>{snap.ev.plugged ? 'plugged in' : 'parked'}</Word> : <Kw kW={ev} signed />}
        sub={!evAway && ev < -0.05 ? 'powering the house' : !evAway && ev > 0.05 ? 'charging' : undefined}
        compact={compact}
        onSelect={onSelect}
        hover={hover}
      />
      <Badge
        id="grid"
        label={NODE_LABEL.grid}
        value={gridValue}
        sub={gridDown || gridIdle ? undefined : net > 0 ? 'importing' : 'exporting'}
        alert={gridDown}
        compact={compact}
        onSelect={onSelect}
        hover={hover}
      />
      <Badge
        id="home"
        label={NODE_LABEL.home}
        value={<Kw kW={home} />}
        sub={snap.home.shed_kW > 0.05 ? `saving ${formatKw(snap.home.shed_kW)}` : 'using now'}
        compact={compact}
        onSelect={onSelect}
        hover={hover}
      />
    </>
  );
}
