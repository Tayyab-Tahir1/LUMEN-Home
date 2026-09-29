// Storm Guard: pre-fill the battery and car before a forecast storm; shows the storm ETA and the guard's progress.
import { BatteryCharging, CloudLightning, CloudSun, Hourglass, ShieldCheck, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { OutageEvent, Settings, SimSnapshot } from '../../../shared/contract';
import { formatDuration, formatPercent, localClock } from '../../../shared/format';
import { Card } from '../../components/ui/Card';
import { Toggle } from '../../components/ui/controls';
import { useCommand } from '../../components/ui/useCommand';
import { stormUnderWay } from '../lib/storm';
import { SmallNum, StatusLine, type Tone } from './bits';
import { eventDate } from './history';
import { useHeldValue } from './useHeldValue';

export interface StormGuardCardProps {
  snap: SimSnapshot;
  settings: Settings;
  lastStorm: OutageEvent | null;
  tz: string;
}

type Guard = NonNullable<SimSnapshot['grid']['storm']>['guard'];

const GUARD: Record<Guard, { icon: LucideIcon; tone: Tone; label: string }> = {
  idle: { icon: Hourglass, tone: 'neutral', label: 'Getting ready to fill the battery and the car' },
  precharging: { icon: BatteryCharging, tone: 'info', label: 'Filling the battery and the car now' },
  ready: { icon: ShieldCheck, tone: 'good', label: 'Ready — battery and car are filled' },
};

function Target({ label, now, target, color }: { label: string; now: number; target: number; color: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between text-caption">
        <span className="text-ink-2">{label}</span>
        <span>
          <SmallNum value={formatPercent(now)} /> <span className="text-ink-2">→</span> <SmallNum value={formatPercent(target)} className="text-ink-2" />
        </span>
      </div>
      <div className="relative h-2 rounded-full bg-surface-sunk" style={{ boxShadow: 'inset 0 0 0 1px var(--color-line)' }} aria-hidden>
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, now)}%`, background: color }} />
        <span className="absolute -top-1 -bottom-1 w-[2px] rounded-full bg-ink" style={{ left: `calc(${target}% - 1px)` }} />
      </div>
    </div>
  );
}

export function StormGuardCard({ snap, settings, lastStorm, tz }: StormGuardCardProps) {
  const { run, pending } = useCommand();
  const enabled = useHeldValue(settings.stormGuard);
  const storm = snap.grid.storm;
  const evTarget = settings.stormEvTarget_pct;
  const toggle = (v: boolean): void => {
    const token = enabled.hold(v);
    void run({ type: 'setStormGuard', enabled: v }, v ? 'Storm Guard is on' : 'Storm Guard is off').then((ok) => enabled.release(token, ok));
  };
  const guard = storm ? GUARD[storm.guard] : null;
  const underWay = storm ? stormUnderWay(storm.eta_ms, snap.ts_ms) : false;
  const inH = storm ? Math.max(0, (storm.eta_ms - snap.ts_ms) / 3_600_000) : 0;

  return (
    <Card eyebrow="Before a storm" title="Storm Guard" data-testid="storm-guard">
      <div className="flex flex-col gap-4">
        <Toggle
          label="Fill up before a storm"
          description={`When a storm is forecast, Lumen fills the battery to 100 % and the car to ${formatPercent(evTarget)}.`}
          checked={enabled.shown}
          onChange={toggle}
          pending={pending}
        />
        {storm ? (
          <div className="flex flex-col gap-2 rounded-[14px] border border-line bg-surface-sunk/60 px-4 py-3" data-testid="storm-status">
            <div className="text-small">
              <StatusLine icon={CloudLightning} tone="warn">
                {underWay ? (
                  <span className="font-medium">Storm under way</span>
                ) : (
                  <>
                    <span className="font-medium">Storm expected at {localClock(storm.eta_ms, snap.utcOffset_min)}</span>
                    <span className="text-ink-2">
                      {' '}
                      · in <SmallNum value={formatDuration(inH)} />
                    </span>
                  </>
                )}
              </StatusLine>
            </div>
            <div className="text-small">
              {enabled.shown && guard ? (
                <StatusLine icon={guard.icon} tone={guard.tone}>
                  {guard.label}
                </StatusLine>
              ) : (
                <StatusLine icon={TriangleAlert} tone="warn">
                  Storm Guard is off, so the battery is not being filled ahead of the storm.
                </StatusLine>
              )}
            </div>
          </div>
        ) : (
          <div className="text-small text-ink-2">
            <StatusLine icon={CloudSun} tone="neutral">
              No storm in the forecast right now.
            </StatusLine>
          </div>
        )}
        <div className="flex flex-col gap-2.5">
          <div className="text-caption text-ink-2">{storm ? 'Filling to' : 'Where Storm Guard fills to'}</div>
          <Target label="Battery" now={snap.battery.soc_pct} target={100} color="var(--color-battery)" />
          {snap.ev.plugged ? (
            <Target label="Car" now={snap.ev.soc_pct} target={evTarget} color="var(--color-ev)" />
          ) : (
            <p className="text-caption text-ink-2">The car joins in when it is plugged in.</p>
          )}
        </div>
        {lastStorm && (
          <p className="border-t border-line pt-3 text-caption text-ink-2">
            Last storm outage: <span className="text-ink">{eventDate(lastStorm.start_ms, tz)}</span>, lasting{' '}
            <SmallNum value={formatDuration(lastStorm.duration_h)} className="text-ink" />.
          </p>
        )}
      </div>
    </Card>
  );
}
