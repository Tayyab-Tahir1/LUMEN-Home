// Appliance icon names from the engine (lucide names) → components, with a neutral fallback.
import {
  AirVent,
  Car,
  CookingPot,
  Droplets,
  Flame,
  Heater,
  Lamp,
  Laptop,
  Lightbulb,
  Plug,
  Refrigerator,
  Router,
  ShowerHead,
  Tv,
  Utensils,
  WashingMachine,
  Waves,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import { createElement } from 'react';

const ICONS: Record<string, LucideIcon> = {
  'air-vent': AirVent,
  car: Car,
  'cooking-pot': CookingPot,
  droplets: Droplets,
  flame: Flame,
  heater: Heater,
  lamp: Lamp,
  laptop: Laptop,
  lightbulb: Lightbulb,
  refrigerator: Refrigerator,
  router: Router,
  'shower-head': ShowerHead,
  tv: Tv,
  utensils: Utensils,
  'washing-machine': WashingMachine,
  waves: Waves,
  wind: Wind,
};

export function ApplianceIcon({ name, size = 18, className }: { name: string; size?: number; className?: string }) {
  return createElement(ICONS[name] ?? Plug, { size, strokeWidth: 1.75, 'aria-hidden': true, className });
}
