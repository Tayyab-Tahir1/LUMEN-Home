// One canvas, one requestAnimationFrame loop for every flow. Positions come from pre-sampled paths; kW is eased
// inside the loop (no React renders per frame). Speed ∝ kW, spacing ∝ 1/kW, beads 9–15 px, total capped.
import { useEffect, useRef } from 'react';
import { FLOW_KEYS, type Flows, type Source } from '../../../shared/contract';
import { flowPaths } from './flowPaths';
import { MIN_FLOW_KW, particleCount, particleDiameter, particleSpacing, particleSpeed, spacingScale } from './particles';
import { VIEWBOX } from './scene';

const SOURCES: readonly Source[] = ['pv', 'battery', 'ev', 'grid'];
const FALLBACK: Record<Source, { core: string; glow: string }> = {
  pv: { core: '#C98500', glow: '#E3C766' },
  battery: { core: '#199E70', glow: '#3FCB98' },
  ev: { core: '#3987E5', glow: '#6AA8F0' },
  grid: { core: '#6B7280', glow: '#9FA1A3' },
};
/** Sprite extent relative to the bead: the glow reaches this many bead radii from the centre. */
const HALO = 2.1;
/** Largest bead, px — sprites are rendered once at this size and scaled down. */
const MAX_D = particleDiameter(Infinity);
const EASE_S = 0.35;

type Colors = { core: string; glow: string };

/**
 * A bead of light in the source colour: soft glow in the source's glow tone, a white rim that keeps it distinct on a
 * cable of the same colour, the coloured body, and a white core highlight.
 */
function sprite({ core, glow }: Colors, dpr: number): HTMLCanvasElement {
  const size = Math.ceil(MAX_D * HALO * dpr);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (!g) return c;
  const mid = size / 2;
  const r = mid / HALO;
  const halo = g.createRadialGradient(mid, mid, r * 0.8, mid, mid, mid);
  halo.addColorStop(0, `${glow}B3`);
  halo.addColorStop(0.45, `${glow}40`);
  halo.addColorStop(1, `${glow}00`);
  g.fillStyle = halo;
  g.fillRect(0, 0, size, size);
  g.beginPath();
  g.arc(mid, mid, r, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.fill();
  g.beginPath();
  g.arc(mid, mid, r * 0.8, 0, Math.PI * 2);
  g.fillStyle = core;
  g.fill();
  const hi = g.createRadialGradient(mid - r * 0.12, mid - r * 0.12, 0, mid, mid, r * 0.62);
  hi.addColorStop(0, 'rgba(255,255,255,1)');
  hi.addColorStop(0.55, 'rgba(255,255,255,0.85)');
  hi.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hi;
  g.beginPath();
  g.arc(mid, mid, r * 0.62, 0, Math.PI * 2);
  g.fill();
  return c;
}

function resolveColors(el: Element): Record<Source, Colors> {
  const cs = getComputedStyle(el);
  const hex = (name: string, fallback: string): string => {
    const v = cs.getPropertyValue(name).trim();
    return /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
  };
  const out = {} as Record<Source, Colors>;
  for (const s of SOURCES) out[s] = { core: hex(`--color-${s}`, FALLBACK[s].core), glow: hex(`--color-${s}-glow`, FALLBACK[s].glow) };
  return out;
}

export interface ParticleLayerProps {
  flows: Flows;
  width: number;
  height: number;
  cap: number;
  /** Changes when the skin changes, so source colours are re-read from CSS. */
  skin: string;
}

export function ParticleLayer({ flows, width, height, cap, skin }: ParticleLayerProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef<Flows>(flows);
  useEffect(() => {
    target.current = flows;
  }, [flows]);

  useEffect(() => {
    const el = canvas.current;
    if (!el || width <= 0 || height <= 0) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = Math.round(width * dpr);
    el.height = Math.round(height * dpr);
    const pxPerUnit = width / VIEWBOX.w;
    const scale = pxPerUnit * dpr;
    const colors = resolveColors(el);
    const sprites = Object.fromEntries(SOURCES.map((s) => [s, sprite(colors[s], dpr)])) as Record<Source, HTMLCanvasElement>;
    const paths = flowPaths();
    const kw: Record<string, number> = {};
    const phase: Record<string, number> = {};
    for (const k of FLOW_KEYS) {
      kw[k] = target.current[k];
      phase[k] = (k.length * 7.3) % 20;
    }
    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e?.isIntersecting ?? true;
    });
    io.observe(el);
    let raf = 0;
    let last = performance.now();
    const active: Array<{ key: (typeof FLOW_KEYS)[number]; length: number; spacing: number; kW: number }> = [];

    const frame = (now: number): void => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!visible || document.hidden) return;
      const ease = 1 - Math.exp(-dt / EASE_S);
      active.length = 0;
      for (const k of FLOW_KEYS) {
        const cur = (kw[k] ?? 0) + (target.current[k] - (kw[k] ?? 0)) * ease;
        kw[k] = cur;
        if (cur > MIN_FLOW_KW) active.push({ key: k, length: paths[k].length, spacing: particleSpacing(cur), kW: cur });
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      if (active.length === 0) return;
      ctx.setTransform(scale, 0, 0, scale, -VIEWBOX.x * scale, -VIEWBOX.y * scale);
      const thin = spacingScale(active, cap);
      for (const f of active) {
        const p = paths[f.key];
        const spacing = f.spacing * thin;
        const ph = ((phase[f.key] ?? 0) + particleSpeed(f.kW) * dt) % spacing;
        phase[f.key] = ph;
        const r = (particleDiameter(f.kW) * HALO) / 2 / pxPerUnit;
        const img = sprites[p.source];
        const n = particleCount(p.length, spacing) + 1;
        for (let i = 0; i < n; i++) {
          const s = ph + i * spacing;
          if (s >= p.length) break;
          const idx = (s / p.step) | 0;
          const a = p.alpha[idx] ?? 0;
          if (a <= 0.02) continue;
          ctx.globalAlpha = a;
          ctx.drawImage(img, (p.xs[idx] ?? 0) - r, (p.ys[idx] ?? 0) - r, r * 2, r * 2);
        }
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [width, height, cap, skin]);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      data-testid="flow-particles"
      className="pointer-events-none absolute inset-0"
      style={{ width, height }}
    />
  );
}
