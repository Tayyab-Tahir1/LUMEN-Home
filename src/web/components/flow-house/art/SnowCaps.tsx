// Snow caps on the ledges: garage roof, door canopy, battery / hub / wallbox tops, heat pump, meter, pole crossarm and
// the car. Built once at module load; each cap is drawn inside its object so it lifts with it on hover.
import type { ScenePalette } from '../palette';
import { CAPS, type CapId } from './snowLayout';
import type { CapShapes } from './snowShapes';

/** One cap in three tones, with the soft shadow its lip casts. Decorative: no pointer events of its own. */
export function CapArt({ c, P }: { c: CapShapes; P: ScenePalette }) {
  return (
    <g pointerEvents="none">
      <path d={c.cast} fill={P.snowCast} opacity={0.4} />
      {c.right && <path d={c.right} fill={P.snowShadow} />}
      <path d={c.left} fill={P.snowMid} />
      <path d={c.top} fill={P.snowLit} stroke={P.snowShadow} strokeWidth={0.8} />
    </g>
  );
}

/** Caps by id, grouped for the snow-layer test. */
export function SnowCaps({ ids, P }: { ids: readonly CapId[]; P: ScenePalette }) {
  return (
    <g data-snow-layer="caps">
      {ids.map((id) => <CapArt key={id} c={CAPS[id]} P={P} />)}
    </g>
  );
}
