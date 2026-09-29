// Whether a forecast storm has already started: the engine keeps `grid.storm` set through the whole storm window,
// so an `eta_ms` in the past means the storm is under way, not still coming (badges and captions must say so).
export function stormUnderWay(eta_ms: number, now_ms: number): boolean {
  return eta_ms <= now_ms;
}
