// Scenario (city × day type × weather) and Clock (speed, play/pause, jump) panels.
import type { CityId, DayType, Speed, Weather } from '../../shared/contract';
import { localClock } from '../../shared/format';
import { useLive } from '../app/store';
import { CommandButton, Panel } from './consoleUi';

const CITIES: ReadonlyArray<{ value: CityId; label: string }> = [
  { value: 'tallinn', label: 'Tallinn' },
  { value: 'helsinki', label: 'Helsinki' },
  { value: 'valencia', label: 'Valencia' },
  { value: 'lviv', label: 'Lviv' },
];
const DAY_TYPES: ReadonlyArray<{ value: DayType; label: string }> = [
  { value: 'average', label: 'Average' },
  { value: 'summer', label: 'Peak summer' },
  { value: 'winter', label: 'Peak winter' },
];
const WEATHERS: ReadonlyArray<{ value: Weather | null; label: string }> = [
  { value: null, label: 'Auto' },
  { value: 'clear', label: 'Clear' },
  { value: 'partly', label: 'Partly cloudy' },
  { value: 'overcast', label: 'Overcast' },
  { value: 'rain', label: 'Rain' },
  { value: 'snow', label: 'Snow on panels' },
  { value: 'storm', label: 'Storm' },
];
const SPEEDS: Speed[] = [1, 60, 300, 1800, 3600];
const JUMP_HOURS = [6, 9, 12, 15, 18, 21, 0];

function Divider() {
  return <span className="mx-0.5 text-console-line-2" aria-hidden>|</span>;
}

export function ScenarioPanel() {
  const snap = useLive((s) => s.snap);
  const city = snap?.city ?? 'tallinn';
  const dayType = snap?.dayType ?? 'average';
  const weather = snap?.weatherOverride ?? null;
  return (
    <Panel title="Scenario">
      {CITIES.map((c) => (
        <CommandButton key={c.value} cmd={{ type: 'setCity', city: c.value }} label={c.label} active={c.value === city} />
      ))}
      <Divider />
      {DAY_TYPES.map((d) => (
        <CommandButton key={d.value} cmd={{ type: 'setDayType', dayType: d.value }} label={d.label} active={d.value === dayType} />
      ))}
      <Divider />
      {WEATHERS.map((w) => (
        <CommandButton
          key={w.label}
          cmd={{ type: 'setWeather', weather: w.value }}
          label={w.label}
          active={w.value === weather}
        />
      ))}
    </Panel>
  );
}

export function ClockPanel() {
  const snap = useLive((s) => s.snap);
  const speed = snap?.speed ?? 60;
  const paused = snap?.paused ?? false;
  return (
    <Panel title="Clock">
      <span className="font-mono text-[20px] leading-none text-console-ink" data-testid="console-clock">
        {snap ? localClock(snap.ts_ms, snap.utcOffset_min, { seconds: true }) : '--:--:--'}
      </span>
      <CommandButton cmd={{ type: 'setPaused', paused: !paused }} label={paused ? 'Play' : 'Pause'} active={paused} />
      {SPEEDS.map((s) => (
        <CommandButton key={s} cmd={{ type: 'setSpeed', speed: s }} label={`${s}×`} active={s === speed} />
      ))}
      <Divider />
      <span className="text-console-ink-3">Jump to</span>
      {JUMP_HOURS.map((h) => (
        <CommandButton key={h} cmd={{ type: 'jumpTo', localHour: h }} label={String(h).padStart(2, '0')} />
      ))}
    </Panel>
  );
}
