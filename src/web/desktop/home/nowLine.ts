// The hero's "Right now" sentence. The engine's headline stays on its last alert or action, so it goes stale once the
// grid is back, the storm has passed or the decision is hours old; the sentence is then composed from the live flows.
import type { Decision, FlowKey, Flows, SimSnapshot } from '../../../shared/contract';

const MIN_KW = 0.1;
/** A decision older than this no longer describes "right now". */
const MAX_AGE_MS = 3 * 3_600_000;
const PV_USES: ReadonlyArray<[FlowKey, string]> = [
  ['pv>home', 'running the house'],
  ['pv>battery', 'charging the battery'],
  ['pv>ev', 'charging the car'],
  ['pv>grid', 'selling the surplus'],
];

/** True when the headline describes a state the home has already left. */
export function headlineIsStale(snap: SimSnapshot, decisions: readonly Decision[]): boolean {
  const id = snap.headline.decisionId;
  if (!snap.headline.text) return true;
  if (id === null) return false;
  const d = decisions.find((x) => x.id === id);
  if (!d) return false;
  if (snap.ts_ms - d.ts_ms > MAX_AGE_MS) return true;
  if (snap.grid.up && (d.kind === 'outage' || d.kind === 'shed')) return true;
  // The car only "powers the house" while it is plugged in and discharging; otherwise say what the house is doing.
  if (d.kind === 'ev_v2h' && !d.data.stayHome && (!snap.ev.plugged || snap.ev.kW > -MIN_KW)) return true;
  // Likewise "Charging the battery from the grid" (present tense) only while the grid is charging it.
  if (d.kind === 'grid_charge' && !d.data.refill && d.data.later !== 1 && snap.flows_kW['grid>battery'] < MIN_KW) return true;
  return d.kind === 'storm_guard' && snap.grid.storm === null;
}

/** "Solar is charging the battery and running the house." and friends, from the live flows. */
export function flowSentence(flows: Readonly<Flows>): string {
  const pv = PV_USES.filter(([k]) => flows[k] >= MIN_KW)
    .sort((a, b) => flows[b[0]] - flows[a[0]])
    .slice(0, 2)
    .map(([, words]) => words);
  if (pv.length > 0) return `Solar is ${pv.join(' and ')}.`;
  if (flows['battery>home'] >= MIN_KW) return 'The battery is running the house.';
  if (flows['ev>home'] >= MIN_KW) return 'The car is powering the house.';
  if (flows['grid>battery'] >= MIN_KW) return 'The battery is charging from the grid.';
  return 'The house is running on the grid.';
}

/** The sentence under "Right now", and whether it comes from a Lumen decision. */
export function nowLine(snap: SimSnapshot, decisions: readonly Decision[]): { text: string; fromDecision: boolean } {
  if (headlineIsStale(snap, decisions)) return { text: flowSentence(snap.flows_kW), fromDecision: false };
  return { text: snap.headline.text, fromDecision: snap.headline.decisionId !== null };
}
