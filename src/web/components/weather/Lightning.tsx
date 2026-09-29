// Storm lightning: a bolt plus a full-sky flash every 4–7 s, the intervals and bolt positions drawn from a fixed seed.
// It lives in the sky layer, so only the sky brightens and the bolt leaves the cloud deck behind the house. Nothing
// flashes under reduced motion (the caller doesn't mount it) or while the tab is hidden. `?lightning-hold` freezes one
// strike on screen for stills; it is inert otherwise.
import { useEffect, useState } from 'react';
import { seeded } from './weatherScene';

const MIN_S = 4;
const MAX_S = 7;

/** Bottom of the cloud deck, where a bolt starts. */
const DECK_Y = 0.1;
/** Open sky a bolt can be seen in (x range, lowest y as fractions): right of the roof, and the gap above the ridge. */
const LANES: ReadonlyArray<{ x0: number; x1: number; bottom: number }> = [
  { x0: 0.86, x1: 0.96, bottom: 0.5 },
  { x0: 0.54, x1: 0.6, bottom: 0.2 },
];

function boltPath(w: number, h: number, lane: (typeof LANES)[number], r: () => number): string {
  let px = w * (lane.x0 + r() * (lane.x1 - lane.x0));
  let py = h * DECK_Y;
  const pts = [`M${px.toFixed(1)} ${py}`];
  while (py < h * lane.bottom) {
    py += 26 + r() * 30;
    px += (r() - 0.55) * 40;
    pts.push(`L${px.toFixed(1)} ${py.toFixed(1)}`);
  }
  return pts.join('');
}

const holdStrike = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).has('lightning-hold');

export function Lightning({ w, h, seed = 7 }: { w: number; h: number; seed?: number }) {
  const [hold] = useState(holdStrike);
  const [strike, setStrike] = useState<{ n: number; d: string } | null>(() => (hold ? { n: 0, d: boltPath(w, h, LANES[0]!, seeded(seed)) } : null));
  useEffect(() => {
    if (hold) return;
    const r = seeded(seed);
    let n = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = (): void => {
      timer = setTimeout(() => {
        if (typeof document === 'undefined' || !document.hidden) {
          n += 1;
          setStrike({ n, d: boltPath(w, h, LANES[r() < 0.7 ? 0 : 1]!, r) });
        }
        next();
      }, (MIN_S + r() * (MAX_S - MIN_S)) * 1000);
    };
    next();
    return () => clearTimeout(timer);
  }, [w, h, seed, hold]);
  return (
    <g data-wx="lightning">
      {strike && (
        <g key={strike.n} className={hold ? undefined : 'wx-flash'} data-wx="strike">
          <rect x={0} y={0} width={w} height={h} fill="#DCE4FF" opacity={0.55} />
          <path d={strike.d} fill="none" stroke="#BFD0FF" strokeWidth={10} strokeOpacity={0.4} strokeLinejoin="round" />
          <path d={strike.d} fill="none" stroke="#FFFFFF" strokeWidth={3.4} strokeLinejoin="round" />
        </g>
      )}
    </g>
  );
}
