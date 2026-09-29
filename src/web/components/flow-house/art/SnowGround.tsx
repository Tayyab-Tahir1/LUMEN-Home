// Piled snow on the ground and roof, in three tones (shadow body, mid face, sunlit crest). Static paths from
// snowLayout; only the colours follow the palette. Decorative: no pointer events.
import type { ScenePalette } from '../palette';
import { DRIVE_BANK, FIELD_MOUNDS, HEDGE_DRIFTS, ROAD_BANKS, ROOF_SNOW, SIDE_DRIFT, WALL_DRIFTS } from './snowLayout';
import type { Tones } from './snowShapes';

/** A mound or drift; `shade` for one whose face turns to the shade side (+x). */
function Pile({ t, P, shade = false }: { t: Tones; P: ScenePalette; shade?: boolean }) {
  return (
    <g>
      <path d={t.shadow} fill={P.snowShadow} />
      <path d={t.mid} fill={shade ? P.snowShadow : P.snowMid} />
      <path d={t.lit} fill={shade ? P.snowMid : P.snowLit} />
    </g>
  );
}

function Piles({ layer, list, P, shade }: { layer: string; list: readonly Tones[]; P: ScenePalette; shade?: boolean }) {
  return (
    <g data-snow-layer={layer} pointerEvents="none">
      {list.map((t, i) => <Pile key={i} t={t} P={P} shade={shade} />)}
    </g>
  );
}

/** The lawn's mounds and the plough bank beside the driveway (under everything that stands on the ground). */
export function SnowField({ P }: { P: ScenePalette }) {
  return (
    <>
      <Piles layer="field" list={FIELD_MOUNDS} P={P} />
      <Piles layer="drive-bank" list={[DRIVE_BANK]} P={P} shade />
    </>
  );
}

/** Drifts against the front and gable walls. */
export function SnowWallDrifts({ P }: { P: ScenePalette }) {
  return (
    <>
      <Piles layer="wall-drifts" list={WALL_DRIFTS} P={P} />
      <Piles layer="side-drift" list={[SIDE_DRIFT]} P={P} shade />
    </>
  );
}

export function SnowHedgeDrifts({ P }: { P: ScenePalette }) {
  return <Piles layer="hedge-drifts" list={HEDGE_DRIFTS} P={P} />;
}

export function SnowRoadBanks({ P }: { P: ScenePalette }) {
  return <Piles layer="road-banks" list={ROAD_BANKS} P={P} />;
}

/** The roof's blanket: back slope, front slope under the panels, the rake edges and the eave lip. */
export function RoofBlanket({ P }: { P: ScenePalette }) {
  const s = ROOF_SNOW;
  return (
    <g data-snow-layer="roof" pointerEvents="none">
      <path d={s.back} fill={P.snowMid} stroke={P.snowShadow} strokeWidth={0.8} />
      <path d={s.rakeBack} fill={P.snowShadow} />
      <path d={s.front} fill={P.snowLit} stroke={P.snowShadow} strokeWidth={0.8} />
      <path d={s.rakeFront} fill={P.snowShadow} />
      <path d={s.eave} fill={P.snowMid} stroke={P.snowShadow} strokeWidth={0.8} />
    </g>
  );
}

/** Over the panels: the rounded ridge crest and the drifts above the eave and the top row. */
export function RoofDrifts({ P }: { P: ScenePalette }) {
  const r = ROOF_SNOW.ridge;
  return (
    <g data-snow-layer="roof-drifts" pointerEvents="none">
      <path d={r.right} fill={P.snowShadow} />
      <path d={r.left} fill={P.snowMid} />
      <path d={r.top} fill={P.snowLit} stroke={P.snowShadow} strokeWidth={0.8} />
      {ROOF_SNOW.drifts.map((t, i) => <Pile key={i} t={t} P={P} />)}
    </g>
  );
}
