// Household panel: EV arrive/depart, appliance boosts, AI strategy.
import type { Strategy } from '../../shared/contract';
import { CommandButton, Panel } from './consoleUi';

const EV_ARRIVE_SOC = [20, 40, 60] as const;
const STRATEGIES: ReadonlyArray<{ value: Strategy; label: string }> = [
  { value: 'smart', label: 'Smart (AI)' },
  { value: 'self', label: 'Self-consumption' },
  { value: 'backup', label: 'Backup' },
];
const BOOSTS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'sauna', label: 'Sauna boost' },
  { id: 'cooking', label: 'Oven boost' },
  { id: 'space_heat', label: 'Heat pump boost' },
];

function Divider() {
  return <span className="mx-0.5 text-console-line-2" aria-hidden>|</span>;
}

export function HouseholdPanel() {
  return (
    <Panel title="Household">
      <span className="text-console-ink-2">EV arrive</span>
      {EV_ARRIVE_SOC.map((soc) => (
        <CommandButton key={soc} cmd={{ type: 'setEv', plugged: true, arriveSoc_pct: soc }} label={`${soc}%`} />
      ))}
      <CommandButton cmd={{ type: 'setEv', plugged: false }} label="EV depart" />
      <Divider />
      {BOOSTS.map((b) => (
        <CommandButton key={b.id} cmd={{ type: 'setAppliance', id: b.id, override: 'on' }} label={b.label} />
      ))}
      <Divider />
      <span className="text-console-ink-2">AI</span>
      {STRATEGIES.map((s) => (
        <CommandButton key={s.value} cmd={{ type: 'setStrategy', strategy: s.value }} label={s.label} />
      ))}
    </Panel>
  );
}
