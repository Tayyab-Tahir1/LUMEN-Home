// The live weather over a scene, as two layers: `WeatherSky` (sun, moon, stars, clouds, lightning) goes behind the
// illustration and `WeatherPrecip` (rain, snow) in front of it. `WeatherLayer` renders both for simple mounts.
// Decorative only: aria-hidden, no pointer events. Reduced motion gets a static composition.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { SimSnapshot, Weather } from '../../../shared/contract';
import { useReducedMotion } from '../flow-house/hooks';
import { Clouds } from './Clouds';
import { Lightning } from './Lightning';
import { Precipitation } from './Precipitation';
import { Moon, Stars, Sun } from './SkyBodies';
import './weather.css';
import { weatherScene, type WeatherScene } from './weatherScene';

export interface WeatherLayerProps {
  weather: Weather;
  env: SimSnapshot['env'];
  localHour: number;
  island: boolean;
  variant: 'desktop' | 'phone';
  /** Optional: centres the sun's arc on true solar noon. */
  utcOffset_min?: number;
}

type LayerProps = WeatherLayerProps & {
  className?: string;
  /** A scene already built for these props (by `WeatherLayer`); otherwise the layer builds its own. */
  scene?: WeatherScene;
};

const DEFAULT_ASPECT = 1.5;
/** Aspect is quantised so a resize only re-lays out the sky on a visible change. */
const ASPECT_STEP = 0.05;

/** Width / height of the element, quantised; the default until it has been measured. */
function useAspect(ref: RefObject<Element | null>): number {
  const [aspect, setAspect] = useState(DEFAULT_ASPECT);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = (): void => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setAspect(Math.round(r.width / r.height / ASPECT_STEP) * ASPECT_STEP);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return aspect;
}

function useScene({ weather, env, localHour, island, variant, utcOffset_min }: WeatherLayerProps, aspect: number): WeatherScene {
  // Re-layout on weather/variant/size changes and on meaningful sun moves, not on every tick.
  const elev = Math.round(env.sunElev_deg * 2) / 2;
  const hour = Math.round(localHour * 12) / 12;
  const clear = Math.round(env.clearness * 20) / 20;
  const cold = env.ambient_C <= 0;
  const { sunrise_ms, sunset_ms } = env;
  return useMemo(
    () => weatherScene({
      weather, localHour: hour, island, variant, aspect,
      ...(utcOffset_min === undefined ? {} : { utcOffset_min }),
      env: { sunElev_deg: elev, clearness: clear, ambient_C: cold ? -1 : 1, sunrise_ms, sunset_ms },
    }),
    [weather, hour, island, variant, aspect, utcOffset_min, elev, clear, cold, sunrise_ms, sunset_ms],
  );
}

interface SvgProps {
  scene: WeatherScene;
  layer: 'sky' | 'precip';
  className?: string;
  still: boolean;
  svgRef?: RefObject<SVGSVGElement | null>;
  children: ReactNode;
}

function Svg({ scene, layer, className, still, svgRef, children }: SvgProps) {
  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${scene.view.w} ${scene.view.h}`}
      preserveAspectRatio="xMidYMid slice"
      className={`wx-layer ${className ?? ''}`}
      style={{ pointerEvents: 'none' }}
      aria-hidden="true"
      focusable="false"
      data-wx-layer={layer}
      data-static={still ? 'true' : 'false'}
    >
      {children}
    </svg>
  );
}

export function WeatherSky(props: LayerProps) {
  const ref = useRef<SVGSVGElement>(null);
  const own = useScene(props, useAspect(ref));
  const scene = props.scene ?? own;
  const animate = !useReducedMotion();
  const uid = useId().replace(/:/g, '');
  return (
    <Svg scene={scene} layer="sky" className={props.className} still={!animate} svgRef={ref}>
      <Stars stars={scene.stars} animate={animate} />
      {scene.moon && <Moon moon={scene.moon} uid={uid} />}
      {scene.sun && <Sun sun={scene.sun} uid={uid} />}
      <Clouds scene={scene} animate={animate} uid={uid} />
      {scene.lightning && animate && <Lightning w={scene.view.w} h={scene.view.h} />}
    </Svg>
  );
}

export function WeatherPrecip(props: LayerProps) {
  const ref = useRef<SVGSVGElement>(null);
  const own = useScene(props, useAspect(ref));
  const scene = props.scene ?? own;
  const animate = !useReducedMotion();
  // Always mounted (empty when dry), so the layer keeps its measured size across weather changes.
  return (
    <Svg scene={scene} layer="precip" className={props.className} still={!animate} svgRef={ref}>
      <Precipitation scene={scene} animate={animate} />
    </Svg>
  );
}

/** Both layers over one box, sharing a single scene build. */
export function WeatherLayer(props: WeatherLayerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const scene = useScene(props, useAspect(ref));
  return (
    <div ref={ref} className="wx-layer" aria-hidden="true">
      <WeatherSky {...props} scene={scene} />
      <WeatherPrecip {...props} scene={scene} />
    </div>
  );
}
