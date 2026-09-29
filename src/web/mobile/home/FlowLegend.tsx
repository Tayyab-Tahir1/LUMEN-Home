// Caption under the house figure: flows are drawn in the colour of their source.
import { NODE_COLOR } from '../../app/flowLabels';

const LEGEND = [
  ['pv', 'Solar'],
  ['battery', 'Battery'],
  ['ev', 'Car'],
  ['grid', 'Grid'],
] as const;

export function FlowLegend() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-3 pt-1 pb-3 text-[12px] text-ink-2" data-testid="flow-legend">
      <span>Power flows in its source colour</span>
      {LEGEND.map(([id, label]) => (
        <span key={id} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: NODE_COLOR[id] }} aria-hidden />
          {label}
        </span>
      ))}
    </div>
  );
}
