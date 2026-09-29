import clsx from 'clsx';
import { BatteryCharging, CalendarClock, ChartColumn, House, LayoutGrid, Receipt, type LucideIcon } from 'lucide-react';
import { Link, useLocation } from 'wouter';

interface NavItem {
  href: string;
  label: string;
  Icon: LucideIcon;
}

const NAV: readonly NavItem[] = [
  { href: '/', label: 'Home', Icon: House },
  { href: '/energy', label: 'Energy', Icon: ChartColumn },
  { href: '/plan', label: 'Plan', Icon: CalendarClock },
  { href: '/bill', label: 'Bill', Icon: Receipt },
  { href: '/backup', label: 'Backup', Icon: BatteryCharging },
  { href: '/devices', label: 'Devices', Icon: LayoutGrid },
];

export function Rail() {
  const [location] = useLocation();
  return (
    <nav aria-label="Main" className="lumen-rail flex w-[84px] shrink-0 flex-col items-center gap-1.5 pt-4">
      {NAV.map(({ href, label, Icon }) => {
        const active = href === '/' ? location === '/' : location.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={clsx('lumen-rail-link', active && 'is-active')}
            data-testid={`nav-${label.toLowerCase()}`}
          >
            <Icon size={20} strokeWidth={1.75} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
