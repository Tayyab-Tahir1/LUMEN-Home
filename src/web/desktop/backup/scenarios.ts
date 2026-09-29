// The three autonomy scenarios (as it is → smart shedding → + car) as one list the tiles and bars both read.
import type { Autonomy, ShedLevel } from '../../../shared/contract';
import { formatPercent } from '../../../shared/format';
import { sunKeepsGoing } from '../lib/autonomyScale';
import { carNote, type CarBackupState } from './car';

export type ScenarioKey = 'asIs' | 'shed' | 'car';

export interface Scenario {
  key: ScenarioKey;
  label: string;
  /** Short name for the bar rows and level ladder. */
  short: string;
  blurb: string;
  hours: number;
  level: ShedLevel;
  reached: boolean;
  /** Hours this step adds over the previous one (null for the first). */
  gain_h: number | null;
  /** At the engine's 72 h look-ahead with the goal reached: the sun keeps the home going. */
  capped: boolean;
}

/** Lumen applies the car level when the car can help, otherwise the shedding level. */
export function pickedScenario(car: CarBackupState): ScenarioKey {
  return car === 'ready' ? 'car' : 'shed';
}

export function buildScenarios(a: Autonomy, car: CarBackupState, floor_pct: number): Scenario[] {
  return [
    {
      key: 'asIs', label: 'As it is', short: 'As it is', blurb: 'Nothing switched off, car not used.',
      hours: a.asIs_h, level: a.level[0], reached: a.reaches[0], gain_h: null, capped: sunKeepsGoing(a.asIs_h, a.reaches[0], a.goal),
    },
    {
      key: 'shed', label: 'With smart shedding', short: 'Smart shedding', blurb: 'Lumen switches off only what the goal needs.',
      hours: a.shed_h, level: a.level[1], reached: a.reaches[1], gain_h: a.shed_h - a.asIs_h, capped: sunKeepsGoing(a.shed_h, a.reaches[1], a.goal),
    },
    {
      key: 'car', label: 'With the car', short: 'With the car',
      blurb: carNote(car, floor_pct) ?? `Smart shedding plus the car, down to ${formatPercent(floor_pct)}.`,
      hours: a.shedEv_h, level: a.level[2], reached: a.reaches[2], gain_h: a.shedEv_h - a.shed_h, capped: sunKeepsGoing(a.shedEv_h, a.reaches[2], a.goal),
    },
  ];
}
