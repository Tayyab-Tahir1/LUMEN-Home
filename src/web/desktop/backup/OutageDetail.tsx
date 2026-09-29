// Detail of the selected outage: when and why, every number, what was switched off and the "without Lumen" headline.
import { CircleCheck, ShieldCheck } from 'lucide-react';
import type { OutageEvent } from '../../../shared/contract';
import { formatDuration, formatKwh, formatPercent } from '../../../shared/format';
import { Num } from '../../components/ui/Num';
import { SmallNum, StatusLine } from './bits';
import { CAUSE_ICON } from './causeIcons';
import { applianceNames, causeLabel, counterfactualText, eventDate, eventSpan, eventWeekday, lumenMadeDifference, outageTitle } from './history';

export interface OutageDetailProps {
  event: OutageEvent;
  names: ReadonlyMap<string, string>;
  tz: string;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-caption text-ink-2">{label}</dt>
      <dd>
        <Num value={value} className="text-h3 font-medium" />
      </dd>
    </div>
  );
}

function Headline({ event }: { event: OutageEvent }) {
  const text = counterfactualText(event);
  const value = formatKwh(event.baselineUnserved_kWh);
  const [before, after] = text.includes(value) ? text.split(value) : [text, null];
  return (
    <p className="text-h3 leading-snug font-semibold tracking-[-0.005em]" data-testid="outage-counterfactual">
      {after === null || after === undefined ? (
        text
      ) : (
        <>
          {before}
          <SmallNum value={value} className="font-medium" />
          {after}.
        </>
      )}
    </p>
  );
}

export function OutageDetail({ event: e, names, tz }: OutageDetailProps) {
  const Icon = CAUSE_ICON[e.cause];
  const shed = applianceNames(e.shed, names);
  const made = lumenMadeDifference(e);
  return (
    <section
      aria-live="polite"
      aria-label="Selected outage"
      data-testid="outage-detail"
      data-event={e.id}
      className="grid grid-cols-1 gap-5 rounded-[14px] border border-line bg-surface-sunk/60 p-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-8"
    >
      <div className="flex min-w-0 flex-col gap-3">
        <div>
          <div className="lumen-eyebrow">{e.live ? 'Happening now' : 'Selected outage'}</div>
          <h3 className="mt-1 text-h3 font-semibold">{outageTitle(e)}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-ink-2">
            <StatusLine icon={Icon} tone="neutral">
              {causeLabel(e.cause)}
            </StatusLine>
            <span>
              {eventWeekday(e.start_ms, tz)} {eventDate(e.start_ms, tz)}, <span className="num font-mono">{eventSpan(e, tz)}</span>
            </span>
          </div>
        </div>
        <div className="rounded-[12px] border border-line bg-surface px-4 py-3">
          <div className="mb-1.5 text-caption text-ink-2">
            <StatusLine icon={made ? ShieldCheck : CircleCheck} tone="good">
              {made ? (e.live ? 'Lumen is making the difference' : 'Lumen made the difference') : e.live ? 'Covered either way so far' : 'Covered either way'}
            </StatusLine>
          </div>
          <Headline event={e} />
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <dl className="grid grid-cols-3 gap-x-6 gap-y-4">
          <Fact label={e.live ? 'Duration so far' : 'Duration'} value={formatDuration(e.duration_h)} />
          <Fact label="Lowest battery" value={formatPercent(e.minSoc_pct)} />
          <Fact label="Unserved with Lumen" value={formatKwh(e.unserved_kWh)} />
          <Fact label="From battery" value={formatKwh(e.fromBattery_kWh)} />
          <Fact label="From car" value={formatKwh(e.fromEv_kWh)} />
          <Fact label="From solar" value={formatKwh(e.fromPv_kWh)} />
        </dl>
        <div>
          <div className="text-caption text-ink-2">Switched off</div>
          {shed.length === 0 ? (
            <p className="mt-1 text-small">Nothing. Every load stayed on.</p>
          ) : (
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {shed.map((n) => (
                <li key={n} className="lumen-chip bg-surface text-ink">
                  {n}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
