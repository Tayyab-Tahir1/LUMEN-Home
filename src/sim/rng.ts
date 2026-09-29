// Seeded randomness for the engine. Nothing in src/sim may call Math.random: every stochastic quantity is a
// pure function of (seed, city, date, purpose) so Lumen, the baseline and the forecasts see identical truth.

export type Rng = () => number;

/** mulberry32: small, fast, good-enough 32-bit PRNG returning floats in [0, 1). */
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable 32-bit hash of the joined parts (FNV-1a + murmur3 finaliser). */
export function seedOf(...parts: Array<string | number>): number {
  const s = parts.join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Standard normal via Box–Muller. */
export function normal(r: Rng): number {
  const u = Math.max(r(), 1e-12);
  const v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function gamma(r: Rng, shape: number): number {
  if (shape < 1) {
    const u = Math.max(r(), 1e-12);
    return gamma(r, shape + 1) * Math.pow(u, 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x = 0;
    let v = 0;
    do {
      x = normal(r);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = Math.max(r(), 1e-300);
    if (u < 1 - 0.0331 * x * x * x * x) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

/** Beta draw parameterised by its mean and concentration κ = α + β (Marsaglia–Tsang gammas). */
export function beta(r: Rng, mean: number, kappa: number): number {
  const m = Math.min(0.999, Math.max(0.001, mean));
  const x = gamma(r, m * kappa);
  const y = gamma(r, (1 - m) * kappa);
  return x + y > 0 ? x / (x + y) : m;
}

/** Uniform draw in [lo, hi). */
export function uniform(r: Rng, lo: number, hi: number): number {
  return lo + (hi - lo) * r();
}
