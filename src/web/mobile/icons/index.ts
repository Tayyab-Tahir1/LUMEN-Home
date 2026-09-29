// The phone app's duotone icon set (hand-authored, 24-unit grid). Lucide stays only for small utility glyphs.
import type { ComponentType } from 'react';
import type { NodeId } from '../../app/flowLabels';
import type { DuoIconProps } from './DuoFrame';
import { IconBattery, IconCar, IconHouse, IconPylon, IconSun } from './energyIcons';

export type { DuoIconProps, DuoVariant } from './DuoFrame';
export { IconChart, IconInfo, IconReceipt, IconShield, IconSparkle, IconStorm } from './appIcons';
export { IconBattery, IconBolt, IconCar, IconHeatPump, IconHouse, IconPylon, IconSun } from './energyIcons';
export { IconCloud, IconMoon, IconPartly, IconRain, IconSnow } from './weatherIcons';

/** Icon per energy part, for chips and sheets. */
export const PART_ICON: Record<NodeId, ComponentType<DuoIconProps & { level?: number }>> = {
  pv: IconSun,
  battery: IconBattery,
  ev: IconCar,
  grid: IconPylon,
  home: IconHouse,
};
