// One lucide icon per outage cause, used next to the cause label (never on its own).
import { CalendarClock, CloudLightning, Hand, Network, Siren, Wrench, ZapOff, type LucideIcon } from 'lucide-react';
import type { OutageCause } from '../../../shared/contract';

export const CAUSE_ICON: Record<OutageCause, LucideIcon> = {
  storm: CloudLightning,
  scheduled: CalendarClock,
  emergency: Siren,
  fault: ZapOff,
  maintenance: Wrench,
  system: Network,
  manual: Hand,
};
