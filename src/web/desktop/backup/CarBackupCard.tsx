// Car as backup: V2H switch, the "never below" floor slider (range it leaves), and the car's live state.
import { Car, PlugZap } from 'lucide-react';
import type { Household, Settings, SimSnapshot } from '../../../shared/contract';
import { formatDuration, formatKwh, formatPercent } from '../../../shared/format';
import { Card } from '../../components/ui/Card';
import { Slider, Toggle } from '../../components/ui/controls';
import { Num } from '../../components/ui/Num';
import { useCommand } from '../../components/ui/useCommand';
import { CommuteLine, SmallNum, StatusLine } from './bits';
import { carAvailableKwh, carBackupState, carNote, kmOfRange } from './car';
import { useHeldValue } from './useHeldValue';

export interface CarBackupCardProps {
  snap: SimSnapshot;
  settings: Settings;
  household: Household;
}

const pctText = (v: number): string => formatPercent(v);

function SocBar({ soc, floor }: { soc: number; floor: number }) {
  return (
    <div className="relative mt-2 h-2.5 rounded-full bg-surface-sunk" style={{ boxShadow: 'inset 0 0 0 1px var(--color-line)' }} aria-hidden>
      <span
        className="absolute inset-y-0 left-0 rounded-full"
        style={{ width: `${Math.min(100, Math.max(0, soc))}%`, background: 'var(--color-ev)', transition: 'width var(--duration-normal) var(--ease-out-expo)' }}
      />
      <span className="absolute -top-1 -bottom-1 w-[2px] rounded-full bg-ink" style={{ left: `calc(${floor}% - 1px)` }} />
    </div>
  );
}

export function CarBackupCard({ snap, settings, household }: CarBackupCardProps) {
  const toggleCmd = useCommand();
  const floorCmd = useCommand();
  const stayHomeCmd = useCommand();
  const enabled = useHeldValue(settings.v2hEnabled);
  const floor = useHeldValue(settings.v2hFloor_pct);
  const stayHome = useHeldValue(settings.evStayHomeInOutage);
  const { ev } = snap;
  const cap = household.ev.cap_kWh;
  const state = carBackupState({ ...ev, v2hEnabled: enabled.shown, v2hFloor_pct: floor.shown });
  const gain_h = snap.autonomy.shedEv_h - snap.autonomy.shed_h;
  const note = carNote(state, floor.shown);

  const setEnabled = (v: boolean): void => {
    const token = enabled.hold(v);
    void toggleCmd
      .run({ type: 'setEv', v2hEnabled: v }, v ? 'The car now backs up your home' : 'The car no longer backs up your home')
      .then((ok) => enabled.release(token, ok));
  };
  const commitFloor = (v: number): void => {
    const token = floor.hold(v);
    if (v === settings.v2hFloor_pct) {
      floor.release(token, false);
      return;
    }
    void floorCmd.run({ type: 'setEv', v2hFloor_pct: v }, `Car backup stops at ${formatPercent(v)}`).then((ok) => floor.release(token, ok));
  };
  const setStayHome = (v: boolean): void => {
    const token = stayHome.hold(v);
    void stayHomeCmd
      .run({ type: 'setEv', stayHomeInOutage: v }, v ? 'The car stays home during outages' : 'The car keeps its normal routine during outages')
      .then((ok) => stayHome.release(token, ok));
  };

  return (
    <Card eyebrow="Car" title="Car as backup" data-testid="car-backup">
      <div className="flex flex-col gap-4">
        <div className="rounded-[14px] border border-line bg-surface-sunk/60 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-small font-medium">{ev.model}</div>
              <div className="text-caption text-ink-2">
                <StatusLine icon={ev.plugged ? PlugZap : Car} tone={ev.plugged ? 'info' : 'neutral'}>
                  {ev.plugged ? 'Plugged in at home' : 'Away from home'}
                </StatusLine>
              </div>
            </div>
            <div className="text-right">
              <Num value={formatPercent(ev.soc_pct)} className="text-h2 font-medium" />
              <div className="text-caption text-ink-2">
                about <span className="num font-mono text-ink">{kmOfRange(ev.soc_pct, cap, household.ev.kWhPerKm)}</span> km
              </div>
            </div>
          </div>
          <SocBar soc={ev.soc_pct} floor={floor.shown} />
          <div className="mt-2 text-caption text-ink-2" data-testid="car-backup-gain">
            {state === 'ready' ? (
              <>
                The house may use <SmallNum value={formatKwh(carAvailableKwh(ev.soc_pct, floor.shown, cap))} className="text-ink" />
                {gain_h >= 1 / 60 && (
                  <>
                    , adding <SmallNum value={formatDuration(gain_h)} className="text-ink" /> of backup
                  </>
                )}
                .
              </>
            ) : (
              note
            )}
          </div>
        </div>
        <Toggle
          label="Use the car as a home battery"
          description="In an outage the car powers the house, never below the floor you set."
          checked={enabled.shown}
          onChange={setEnabled}
          pending={toggleCmd.pending}
        />
        <Toggle
          label="Keep the car home during an outage"
          description="Skips the commute while the grid is down, so the house can use the car for longer."
          checked={stayHome.shown}
          onChange={setStayHome}
          pending={stayHomeCmd.pending}
        />
        <div>
          <Slider
            label="Never below"
            value={floor.shown}
            min={10}
            max={90}
            step={5}
            onChange={(v) => floor.hold(v)}
            onCommit={commitFloor}
            format={pctText}
            pending={floorCmd.pending}
            accent="var(--color-ev)"
            data-testid="v2h-floor"
          />
          <CommuteLine className="mt-1" snap={snap} cap_kWh={cap} kWhPerKm={household.ev.kWhPerKm} />
        </div>
      </div>
    </Card>
  );
}
