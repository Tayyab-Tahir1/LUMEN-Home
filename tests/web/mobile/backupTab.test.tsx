import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockSlow, mockSnapshot } from '../../../src/shared/fixtures';
import { BackupTab } from '../../../src/web/mobile/backup/BackupTab';

const BANNED = /\b(demo|mock|synthetic|simulated|illustrative|fake|sample)\b/i;

afterEach(cleanup);

describe('Backup tab', () => {
  it('shows autonomy with the goal, load tiers, the car, Storm Guard and outage history', () => {
    render(<BackupTab snap={mockSnapshot()} slow={mockSlow()} />);
    expect(screen.getByTestId('tab-backup-content')).toBeTruthy();
    expect(screen.queryByTestId('backup-island-lead')).toBeNull();

    expect(screen.getByTestId('mobile-autonomy-hero')).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Backup goal' })).toBeTruthy();

    expect(screen.getByTestId('mobile-load-tiers')).toBeTruthy();
    expect(screen.getByTestId('mobile-tier-critical')).toBeTruthy();
    expect(screen.getByTestId('mobile-tier-essential')).toBeTruthy();
    expect(screen.getByTestId('mobile-tier-comfort')).toBeTruthy();

    expect(screen.getByTestId('car-backup')).toBeTruthy();
    expect(screen.getByTestId('storm-guard')).toBeTruthy();

    expect(screen.getByTestId('mobile-outage-history')).toBeTruthy();
    const rows = screen.getAllByTestId('mobile-outage-row');
    expect(rows.length).toBeGreaterThan(0);
    expect(screen.getByTestId('outage-detail')).toBeTruthy();
    expect(document.body.textContent ?? '').not.toMatch(BANNED);
  });

  it('shows the island lead banner while the grid is down', () => {
    const snap = mockSnapshot();
    const island = {
      ...snap,
      grid: { ...snap.grid, up: false, outage: { id: 'o1', start_ms: snap.ts_ms - 3_600_000, restoreEta_ms: null, cause: 'storm' as const } },
    };
    render(<BackupTab snap={island} slow={mockSlow()} />);
    expect(screen.getByTestId('backup-island-lead')).toBeTruthy();
  });
});
