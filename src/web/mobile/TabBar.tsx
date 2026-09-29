// Frosted bottom tab bar: Home, Energy, Bill, Backup, Ask — duotone icons (filled when active) on a pill,
// ≥ 44 px targets, bottom padding from the home-indicator safe area.
import clsx from 'clsx';
import type { ComponentType } from 'react';
import { Link, useLocation } from 'wouter';
import { IconChart, IconHouse, IconReceipt, IconShield, IconSparkle, type DuoIconProps } from './icons';

interface TabDef {
  href: string;
  label: string;
  Icon: ComponentType<DuoIconProps>;
}

const TABS: readonly TabDef[] = [
  { href: '/', label: 'Home', Icon: IconHouse },
  { href: '/energy', label: 'Energy', Icon: IconChart },
  { href: '/bill', label: 'Bill', Icon: IconReceipt },
  { href: '/backup', label: 'Backup', Icon: IconShield },
  { href: '/ask', label: 'Ask', Icon: IconSparkle },
];

export function TabBar() {
  const [location] = useLocation();
  return (
    <nav aria-label="Main" className="mobile-tabbar">
      {TABS.map(({ href, label, Icon }) => {
        const active = href === '/' ? location === '/' : location.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={clsx('mobile-tab', active && 'is-active')}
            data-testid={`tab-${label.toLowerCase()}`}
          >
            {active && <span className="mobile-tab-pill" data-testid="tab-pill" aria-hidden />}
            <Icon size={25} variant={active ? 'filled' : 'duo'} knock="var(--color-surface)" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
