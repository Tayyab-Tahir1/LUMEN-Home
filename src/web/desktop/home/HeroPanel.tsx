// The hero window: ambient sky, the flow house, the notice (opens on news, folds into a pill) and the flow legend. An
// outage keeps the real sky; it shows as the red notice and pill, a thin backup rim on the card and an "On backup" tag.
import { BatteryCharging, MousePointerClick } from 'lucide-react';
import { useRef } from 'react';
import type { Decision, SimSnapshot } from '../../../shared/contract';
import { AmbientSky } from '../../app/brand/AmbientSky';
import { NODE_COLOR } from '../../app/flowLabels';
import { openDrawer } from '../../components/drawers/drawerStore';
import { FlowHouse } from '../../components/flow-house/FlowHouse';
import { WeatherPrecip, WeatherSky } from '../../components/weather/WeatherLayer';
import { HeroNotice } from './HeroNotice';
import { useHouseTop } from './useHouseTop';

const LEGEND = [
  ['pv', 'Solar'],
  ['battery', 'Battery'],
  ['ev', 'Car'],
  ['grid', 'Grid'],
] as const;

export function HeroPanel({ snap, decisions, className }: { snap: SimSnapshot; decisions: readonly Decision[]; className?: string }) {
  const island = !snap.grid.up;
  const hero = useRef<HTMLDivElement>(null);
  const houseTop = useHouseTop(hero, island ? 'island' : 'grid');
  const weather = { weather: snap.weather, env: snap.env, localHour: snap.localHour, island, variant: 'desktop', utcOffset_min: snap.utcOffset_min } as const;
  return (
    <AmbientSky
      ref={hero}
      sunElev_deg={snap.env.sunElev_deg}
      localHour={snap.localHour}
      island={island}
      weather={snap.weather}
      className={`relative isolate overflow-hidden rounded-[22px] border border-line ${island ? 'hero-backup' : 'shadow-[var(--shadow-card)]'} ${className ?? ''}`}
    >
      <WeatherSky {...weather} />
      <div className="absolute inset-x-0 bottom-[34px]" style={{ top: houseTop }} data-testid="hero-house">
        <FlowHouse snap={snap} onSelect={openDrawer} variant="full" />
      </div>
      {/* In front of the house, behind the badges (z 2) and the captions (z 10). */}
      <WeatherPrecip {...weather} className="z-[1]" />
      <HeroNotice snap={snap} decisions={decisions} />
      {island && (
        <div className="hero-backup-tag pointer-events-none absolute top-4 right-4 z-10 text-caption" data-testid="hero-backup-tag" data-hero-caption>
          <BatteryCharging size={14} strokeWidth={2} aria-hidden /> On backup
        </div>
      )}
      <div className="hero-caption pointer-events-none absolute bottom-3 left-4 z-10 flex items-center gap-3 text-caption">
        <span>Power flows in the colour of its source</span>
        {LEGEND.map(([id, label]) => (
          <span key={id} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: NODE_COLOR[id], boxShadow: `0 0 6px ${NODE_COLOR[id]}` }} aria-hidden />
            {label}
          </span>
        ))}
      </div>
      <div className="hero-caption pointer-events-none absolute right-4 bottom-3 z-10 inline-flex items-center gap-1.5 text-caption">
        <MousePointerClick size={14} strokeWidth={1.75} aria-hidden /> Click for details
      </div>
    </AmbientSky>
  );
}
