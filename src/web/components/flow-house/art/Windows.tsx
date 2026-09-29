// Room windows: warm when the room draws power, dim after dark with the lights on, dark when Lumen shed its loads.
// Each room is a focusable button that opens its main appliance.
import type { KeyboardEvent } from 'react';
import type { ApplianceState } from '../../../../shared/contract';
import { formatKw } from '../../../../shared/format';
import { box, onFront, onSide } from '../iso';
import { ENERGY, type ScenePalette } from '../palette';
import { ROOMS, roomStatus, type RoomId, type WindowState } from '../rooms';
import { HOUSE, WALL } from '../scene';
import type { HoverBind } from '../useHouseHover';
import { CapArt } from './SnowCaps';
import { cap, type CapShapes } from './snowShapes';

interface Pane {
  plane: 'front' | 'side';
  a0: number;
  a1: number;
  z0: number;
  z1: number;
}

const up = { z0: 3.85, z1: 5.25 };
const PANES: Record<RoomId, Pane[]> = {
  kitchen: [{ plane: 'front', a0: 8.2, a1: 9.65, z0: 0.95, z1: 2.25 }],
  living: [
    { plane: 'front', a0: 11.8, a1: 15.4, z0: 0.55, z1: 2.35 },
    { plane: 'side', a0: 8.2, a1: 9.8, z0: 0.9, z1: 2.3 },
  ],
  office: [{ plane: 'front', a0: 7.8, a1: 9.3, ...up }],
  bath: [{ plane: 'front', a0: 10.0, a1: 10.9, z0: 4.3, z1: 5.25 }],
  bedroom: [
    { plane: 'front', a0: 11.8, a1: 13.5, ...up },
    { plane: 'front', a0: 14.2, a1: 15.5, ...up },
    { plane: 'side', a0: 8.0, a1: 9.6, ...up },
    { plane: 'side', a0: 4.2, a1: 5.8, ...up },
  ],
  utility: [{ plane: 'side', a0: 3.8, a1: 5.4, z0: 1.1, z1: 2.2 }],
};

/** Snow on each sill, built once. */
const SILL_SNOW = new Map<Pane, CapShapes>(
  Object.values(PANES).flat().map((p, i) => [
    p,
    p.plane === 'front'
      ? cap(p.a0 - 0.1, p.a1 + 0.1, WALL, WALL + 0.14, p.z0 - 0.06, 0.09, 0.03, 0.06, 70 + i)
      : cap(HOUSE.x1, HOUSE.x1 + 0.14, p.a0 - 0.1, p.a1 + 0.1, p.z0 - 0.06, 0.09, 0.03, 0.06, 70 + i),
  ]),
);

const F = WALL + 0.012;
const S = HOUSE.x1 + 0.012;
const rect = (p: Pane, grow = 0, lift = 0): string =>
  p.plane === 'front'
    ? onFront(F + lift, p.a0 - grow, p.a1 + grow, p.z0 - grow, p.z1 + grow)
    : onSide(S + lift, p.a0 - grow, p.a1 + grow, p.z0 - grow, p.z1 + grow);

function glassFill(state: WindowState, P: ScenePalette): string {
  if (state === 'active') return ENERGY.window.lit;
  if (state === 'lit') return ENERGY.window.dim;
  if (state === 'shed') return ENERGY.window.dark;
  return P.glass;
}

function PaneArt({ p, state, P, dark, glowId, snow }: { p: Pane; state: WindowState; P: ScenePalette; dark: boolean; glowId: string; snow: boolean }) {
  const mid = (p.a0 + p.a1) / 2;
  const mullion: Pane = { ...p, a0: mid - 0.03, a1: mid + 0.03 };
  const hi: Pane = { ...p, a1: p.a0 + (p.a1 - p.a0) * 0.42, z0: p.z0 + (p.z1 - p.z0) * 0.45 };
  const sill = p.plane === 'front'
    ? box(p.a0 - 0.1, p.a1 + 0.1, WALL, WALL + 0.14, p.z0 - 0.14, p.z0 - 0.06)
    : box(HOUSE.x1, HOUSE.x1 + 0.14, p.a0 - 0.1, p.a1 + 0.1, p.z0 - 0.14, p.z0 - 0.06);
  const glowing = dark && (state === 'active' || state === 'lit');
  return (
    <g>
      {glowing && <path d={rect(p, 0.35)} fill={ENERGY.window.lit} opacity={state === 'active' ? 0.75 : 0.4} filter={`url(#${glowId})`} />}
      <path d={rect(p, 0.07)} fill={P.trim} stroke={P.wallEdge} className="fh-t" />
      <path d={rect(p, 0, 0.004)} fill={glassFill(state, P)} stroke="none" className="fh-t fh-glass" />
      {state === 'idle' && <path d={rect(hi, 0, 0.006)} fill={P.glassHi} opacity={dark ? 0.12 : 0.55} className="fh-t" />}
      {state === 'active' && <path d={rect({ ...p, z0: p.z0 + (p.z1 - p.z0) * 0.55 }, 0, 0.006)} fill={ENERGY.window.litHi} opacity={0.7} />}
      <path d={rect(mullion, 0, 0.008)} fill={P.trim} stroke="none" className="fh-t" />
      <path d={sill.top} fill={P.trim} stroke={P.wallEdge} className="fh-t" />
      <path d={p.plane === 'front' ? sill.left : sill.right} fill={P.band} stroke={P.wallEdge} className="fh-t" />
      {snow && <CapArt c={SILL_SNOW.get(p)!} P={P} />}
    </g>
  );
}

export interface RoomWindowsProps {
  appliances: readonly ApplianceState[];
  dark: boolean;
  P: ScenePalette;
  glowId: string;
  onSelect: (id: string) => void;
  hover: HoverBind;
  snow: boolean;
}

function activate(e: KeyboardEvent, fn: () => void): void {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fn();
  }
}

export function RoomWindows({ appliances, dark, P, glowId, onSelect, hover, snow }: RoomWindowsProps) {
  return (
    <g className="fh-edge">
      {ROOMS.map((room) => {
        const st = roomStatus(room, appliances, dark);
        const panes = PANES[room.id];
        const target = st.focusId ?? 'home';
        const what = st.state === 'shed' ? 'switched off to save power' : st.kW > 0.03 ? `using ${formatKw(st.kW)}` : 'idle';
        return (
          <g
            key={room.id}
            role="button"
            tabIndex={0}
            aria-label={`${room.label}: ${what}`}
            className="fh-obj"
            data-testid={`house-room-${room.id}`}
            data-state={st.state}
            onClick={() => onSelect(target)}
            onKeyDown={(e) => activate(e, () => onSelect(target))}
            {...hover(`room:${room.id}`)}
          >
            {panes.map((p, i) => (
              <PaneArt key={i} p={p} state={st.state} P={P} dark={dark} glowId={glowId} snow={snow} />
            ))}
            {panes.map((p, i) => (
              <path key={`f${i}`} d={rect(p, 0.16)} className="fh-focus" />
            ))}
          </g>
        );
      })}
    </g>
  );
}
