// Plain-words names and one-line explanations for the six shedding levels (SPEC §3.6).
import type { ApplianceState, ShedLevel } from '../../../shared/contract';

export const SHED_LEVELS: readonly ShedLevel[] = [0, 1, 2, 3, 4, 5];

export const LEVEL_LABEL: Record<ShedLevel, string> = {
  0: 'Everything on',
  1: 'Flexible jobs wait',
  2: 'Comfort loads off',
  3: 'Essentials in eco mode',
  4: 'Heat pump turned down',
  5: 'Critical loads only',
};

export function levelLabel(level: ShedLevel): string {
  return LEVEL_LABEL[level];
}

export type ApplianceBrief = Pick<ApplianceState, 'id' | 'name' | 'tier' | 'deferrable'>;

/** "A", "A and B", "A, B and C"; after `max` names: "A, B, C and 2 more". */
export function joinNames(names: readonly string[], max = 3): string {
  if (names.length === 0) return '';
  if (names.length > max) return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
  if (names.length === 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] ?? ''}`;
}

const HEAT_ID = 'space_heat';

/** One sentence per level, naming this home's own appliances where that makes it concrete. */
export function levelDetail(level: ShedLevel, appliances: readonly ApplianceBrief[]): string {
  const names = (pick: (a: ApplianceBrief) => boolean): string[] => appliances.filter(pick).map((a) => a.name);
  const hasHeatPump = appliances.some((a) => a.id === HEAT_ID);
  switch (level) {
    case 0:
      return 'Nothing is switched off. The battery carries the whole house.';
    case 1: {
      const flexible = names((a) => a.deferrable);
      return flexible.length > 0
        ? `${joinNames(flexible)} ${flexible.length === 1 ? 'waits' : 'wait'} until the grid is back.`
        : 'Jobs that can wait are moved until the grid is back.';
    }
    case 2: {
      const comfort = names((a) => a.tier === 'comfort' && !a.deferrable);
      return `${joinNames([...comfort, 'car charging'])} switch off.`;
    }
    case 3:
      return hasHeatPump
        ? 'Heating runs 2\u00a0°C lower, hot water only from solar, lights at 60\u00a0%.'
        : 'Hot water only from solar, lights at 60\u00a0%.';
    case 4:
      return hasHeatPump
        ? 'The heat pump holds the house at 16\u00a0°C. One cooking slot at a time.'
        : 'One cooking slot at a time.';
    case 5: {
      const critical = names((a) => a.tier === 'critical');
      const base = critical.length > 0 ? `Only ${joinNames(critical)} stay on.` : 'Only the critical loads stay on.';
      return hasHeatPump ? `${base} The heat pump only guards against frost, 10\u00a0°C.` : base;
    }
  }
}
