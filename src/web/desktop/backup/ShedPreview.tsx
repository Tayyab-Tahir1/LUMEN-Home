// What Lumen's pick switches off, named appliance by appliance, under the autonomy bars.
import { CircleCheck } from 'lucide-react';
import type { ApplianceState } from '../../../shared/contract';
import { ApplianceIcon } from '../../components/ui/icons';
import { StatusLine } from './bits';

export interface ShedPreviewProps {
  appliances: readonly ApplianceState[];
  shedIds: readonly string[];
  island: boolean;
}

export function ShedPreview({ appliances, shedIds, island }: ShedPreviewProps) {
  const ids = new Set(shedIds);
  const off = appliances.filter((a) => ids.has(a.id));
  const on = appliances.length - off.length;
  return (
    <section aria-labelledby="shed-preview-title" className="rounded-[12px] border border-line px-4 py-3" data-testid="shed-preview">
      <h3 id="shed-preview-title" className="text-small font-semibold">
        {island ? 'Switched off right now' : 'If the grid went down now, Lumen would switch off'}
      </h3>
      {off.length === 0 ? (
        <p className="mt-1.5 text-small">
          <StatusLine icon={CircleCheck} tone="good">
            Nothing. All {appliances.length} loads stay on.
          </StatusLine>
        </p>
      ) : (
        <>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {off.map((a) => (
              <li key={a.id} className="lumen-chip gap-1.5 bg-surface-sunk py-0.5 text-ink">
                <ApplianceIcon name={a.icon} size={14} />
                {a.name}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-caption text-ink-2">
            The other {on} {on === 1 ? 'load stays' : 'loads stay'} on. Change any of them under Load tiers.
          </p>
        </>
      )}
    </section>
  );
}
