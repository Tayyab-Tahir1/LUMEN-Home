// The plot as a model-like tile: a mown lawn with tufts, flower beds, a stepping-stone path, trimmed hedges, shrubs by
// the heat pump and trees; the street, driveway and the house's cast shadow. Under snow the lawn becomes a white field
// with mounds, drifts and banks (SnowGround). Static paths from gardenLayout / snowLayout; colours follow the palette.
import { memo } from 'react';
import { line, poly } from '../iso';
import type { ScenePalette } from '../palette';
import { DRIVE, HOUSE, PLOT, STREET, WALL } from '../scene';
import { BEDS, PATH_GRAVEL, SNOW_TUFTS, STONES, STRIPES, TUFTS } from './gardenLayout';
import { Hedge, Shrub, Tree } from './Plants';
import { SnowField, SnowHedgeDrifts, SnowRoadBanks } from './SnowGround';

interface GroundProps {
  P: ScenePalette;
  snow: boolean;
}

const BLOOMS = ['bloomA', 'bloomB', 'bloomC'] as const;

function Beds({ P }: { P: ScenePalette }) {
  return (
    <g data-garden="beds">
      {BEDS.map((b, i) => (
        <g key={i}>
          <path d={b.soil.left} fill={P.soilEdge} stroke={P.soilEdge} className="fh-t" />
          <path d={b.soil.right} fill={P.soilEdge} stroke={P.soilEdge} className="fh-t" />
          <path d={b.soil.top} fill={P.soil} stroke={P.soilEdge} className="fh-t" />
          {b.plants.map(({ at: [x, y], bloom }, j) => (
            <g key={j}>
              <circle cx={x + 1.5} cy={y + 1} r={6.2} fill={P.hedgeShade} className="fh-t" />
              <circle cx={x - 1} cy={y - 1} r={4.6} fill={P.hedge} className="fh-t" />
              {bloom !== null && (
                <>
                  <circle cx={x - 2.5} cy={y - 3.5} r={2.3} fill={P[BLOOMS[bloom]]} className="fh-t" />
                  <circle cx={x + 2.6} cy={y - 1.8} r={2} fill={P[BLOOMS[(bloom + 1) % 3]!]} className="fh-t" />
                </>
              )}
            </g>
          ))}
        </g>
      ))}
    </g>
  );
}

function Path({ P }: { P: ScenePalette }) {
  return (
    <g data-garden="path">
      <path d={PATH_GRAVEL} fill={P.gravel} stroke={P.pavingEdge} className="fh-t" />
      {STONES.map((s, i) => (
        <g key={i}>
          <path d={s.left} fill={P.stoneEdge} stroke={P.stoneEdge} className="fh-t" />
          <path d={s.right} fill={P.stoneEdge} stroke={P.stoneEdge} className="fh-t" />
          <path d={s.top} fill={P.stone} stroke={P.stoneEdge} className="fh-t" />
        </g>
      ))}
    </g>
  );
}

export const GroundBack = memo(function GroundBack({ P, snow }: GroundProps) {
  const { x0, x1, y0, thick } = PLOT;
  const yEnd = STREET.y1;
  const shadow = poly([[HOUSE.x1, WALL, 0], [HOUSE.x1 + 2.1, WALL - 1.5, 0], [HOUSE.x1 + 3.3, HOUSE.ridgeY - 2.1, 0], [HOUSE.x1 + 2.1, HOUSE.y0 - 1.5, 0], [HOUSE.x1, HOUSE.y0, 0]]);
  return (
    <g className="fh-edge">
      <path d={poly([[x0, yEnd, 0], [x1, yEnd, 0], [x1, yEnd, -thick], [x0, yEnd, -thick]])} fill={P.streetEdgeL} stroke={P.lawnEdgeR} className="fh-t" />
      <path d={poly([[x1, yEnd, 0], [x1, y0, 0], [x1, y0, -thick], [x1, yEnd, -thick]])} fill={P.lawnEdgeR} stroke={P.lawnEdgeR} className="fh-t" />
      <path d={poly([[x0, y0, 0], [x1, y0, 0], [x1, STREET.y0, 0], [x0, STREET.y0, 0]])} fill={P.lawn} stroke={P.lawnEdgeL} className="fh-t" />
      <g data-garden="lawn">
        {!snow && STRIPES.map((d, i) => <path key={i} d={d} fill={P.lawnLine} stroke="none" className="fh-t" />)}
        {(snow ? SNOW_TUFTS : TUFTS).map((d, i) => <path key={`t${i}`} d={d} stroke={P.tuft} strokeWidth={1.3} strokeLinecap="round" fill="none" className="fh-t" />)}
      </g>
      <path d={poly([[x0, STREET.y0 - 0.7, 0], [x1, STREET.y0 - 0.7, 0], [x1, STREET.y0, 0], [x0, STREET.y0, 0]])} fill={P.curb} stroke={P.pavingEdge} className="fh-t" />
      <path d={poly([[x0, STREET.y0, 0], [x1, STREET.y0, 0], [x1, yEnd, 0], [x0, yEnd, 0]])} fill={P.street} stroke={P.streetEdgeL} className="fh-t" />
      <path d={line([[x0 + 0.5, (STREET.y0 + yEnd) / 2, 0], [x1 - 0.5, (STREET.y0 + yEnd) / 2, 0]])} stroke={P.streetLine} strokeWidth={1.6} strokeDasharray="14 12" fill="none" className="fh-t" />
      <path d={poly([[DRIVE.x0, WALL, 0], [DRIVE.x1, WALL, 0], [DRIVE.x1 + 0.4, STREET.y0 - 0.7, 0], [DRIVE.x0 - 0.4, STREET.y0 - 0.7, 0]])} fill={P.paving} stroke={P.pavingEdge} className="fh-t" />
      <Path P={P} />
      {!snow && <Beds P={P} />}
      <path d={shadow} fill={P.shadow} stroke="none" />
      {snow && <SnowField P={P} />}
      <Hedge x0={22.55} x1={22.95} y0={1.4} y1={11.2} P={P} snow={snow} />
      <Shrub x={17.0} y={0.95} s={0.55} P={P} snow={snow} />
      <Shrub x={18.3} y={1.05} s={0.62} P={P} snow={snow} />
      <Shrub x={18.45} y={3.95} s={0.6} P={P} snow={snow} />
      <Tree x={-0.2} y={2.6} s={1.15} P={P} snow={snow} />
      <Tree x={19.2} y={2.2} s={1.3} P={P} snow={snow} />
      <Tree x={-1.0} y={8.4} s={0.95} P={P} snow={snow} />
    </g>
  );
});

/** Scenery in front of the house (drawn after the building). */
export const GroundFront = memo(function GroundFront({ P, snow }: GroundProps) {
  return (
    <g>
      {snow && <SnowHedgeDrifts P={P} />}
      <Hedge x0={7.3} x1={9.8} y0={16.05} y1={16.5} P={P} snow={snow} />
      <Hedge x0={11.5} x1={19.5} y0={16.05} y1={16.5} P={P} snow={snow} />
      {snow && <SnowRoadBanks P={P} />}
      <Tree x={20.2} y={12.2} s={1.0} P={P} snow={snow} />
    </g>
  );
});
