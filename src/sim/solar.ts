// Sun position and clear-sky plane-of-array irradiance (SPEC §3.1): Spencer-style EoT, Cooper declination,
// Kasten–Young air mass, Meinel DNI, south-facing tilted plane with a 10 % isotropic diffuse term.
const DEG = Math.PI / 180;

export interface SunState {
  sinAlt: number; // sine of elevation
  elev_deg: number;
  cosTheta: number; // incidence on the south-facing tilted plane
}

function dayOfYearUtc(ts: number): number {
  const d = new Date(ts);
  const y = d.getUTCFullYear();
  return Math.floor((ts - Date.UTC(y, 0, 1)) / 86_400_000) + 1;
}

/** Sun elevation and plane incidence at a UTC instant. */
export function sunState(ts: number, lat: number, lon: number, tilt: number): SunState {
  const n = dayOfYearUtc(ts);
  const B = (2 * Math.PI * (n - 81)) / 364;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B); // minutes
  const decl = 23.45 * DEG * Math.sin((2 * Math.PI * (284 + n)) / 365);
  const utcH = (((ts % 86_400_000) + 86_400_000) % 86_400_000) / 3_600_000;
  const hs = utcH + lon / 15 + eot / 60;
  const omega = 15 * (hs - 12) * DEG;
  const phi = lat * DEG;
  const sinAlt = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(omega);
  const beta = tilt * DEG;
  const cosTheta =
    Math.sin(decl) * Math.sin(phi - beta) + Math.cos(decl) * Math.cos(phi - beta) * Math.cos(omega);
  return { sinAlt, elev_deg: Math.asin(Math.max(-1, Math.min(1, sinAlt))) / DEG, cosTheta };
}

export function sunElev(ts: number, lat: number, lon: number): number {
  return sunState(ts, lat, lon, 0).elev_deg;
}

/** Meinel direct-normal irradiance (kW/m²) for a given elevation; 0 at or below the horizon. */
export function dniClear(elev_deg: number): number {
  if (elev_deg <= 0) return 0;
  const am = 1 / (Math.sin(elev_deg * DEG) + 0.50572 * Math.pow(elev_deg + 6.07995, -1.6364));
  return 1.353 * Math.pow(0.7, Math.pow(am, 0.678));
}

/** Clear-sky plane-of-array irradiance (kW/m²). */
export function poaClear(ts: number, lat: number, lon: number, tilt: number): number {
  const s = sunState(ts, lat, lon, tilt);
  if (s.elev_deg <= 0) return 0;
  const dni = dniClear(s.elev_deg);
  return dni * Math.max(0, s.cosTheta) + 0.1 * dni * (1 + Math.cos(tilt * DEG)) / 2;
}

/** Sunrise and sunset (UTC ms) for the UTC day window starting at dayStart_ms; −0.833° apparent horizon. */
export function sunTimes(dayStart_ms: number, lat: number, lon: number): { sunrise_ms: number; sunset_ms: number } {
  const H = -0.833;
  const step = 10 * 60_000;
  let rise = NaN;
  let set = NaN;
  let prev = sunElev(dayStart_ms, lat, lon);
  for (let t = dayStart_ms + step; t <= dayStart_ms + 86_400_000; t += step) {
    const e = sunElev(t, lat, lon);
    if (Number.isNaN(rise) && prev < H && e >= H) rise = refine(t - step, t, lat, lon, H);
    if (!Number.isNaN(rise) && Number.isNaN(set) && prev >= H && e < H) set = refine(t - step, t, lat, lon, H);
    prev = e;
  }
  if (Number.isNaN(rise)) rise = dayStart_ms;
  if (Number.isNaN(set)) set = dayStart_ms + 86_400_000;
  return { sunrise_ms: rise, sunset_ms: set };
}

function refine(a: number, b: number, lat: number, lon: number, h: number): number {
  let lo = a;
  let hi = b;
  const rising = sunElev(a, lat, lon) < h;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    const below = sunElev(mid, lat, lon) < h;
    if (below === rising) lo = mid;
    else hi = mid;
  }
  return Math.round((lo + hi) / 2);
}
