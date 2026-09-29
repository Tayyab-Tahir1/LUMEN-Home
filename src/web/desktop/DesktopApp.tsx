// Desktop shell: left rail, header, page routes, detail drawers, toasts and the "Ask Lumen" drawer.
import { WifiOff } from 'lucide-react';
import { useEffect, useState, type ComponentType } from 'react';
import { Route, Switch } from 'wouter';
import { localClock } from '../../shared/format';
import { LumenMark } from '../app/brand/LumenMark';
import { useConnection, useLive, useSlow, useSnap } from '../app/store';
import { useHomeState } from '../app/useHomeState';
import { useLiveConnection } from '../app/ws';
import { AssistantDrawer } from '../assistant/AssistantDrawer';
import { DrawerHost } from '../components/drawers/DrawerHost';
import { Toaster } from '../components/ui/Toaster';
import './desktop.css';
import { Header } from './Header';
import { recordSnap } from './home/recorder';
import { BackupPage } from './pages/BackupPage';
import { BillPage } from './pages/BillPage';
import { DevicesPage } from './pages/DevicesPage';
import { EnergyPage } from './pages/EnergyPage';
import { HomePage } from './pages/HomePage';
import { PlanPage } from './pages/PlanPage';
import type { PageProps } from './pages/types';
import { Rail } from './Rail';
import { useLiveToasts } from './useLiveToasts';

const ROUTES: ReadonlyArray<[path: string, Page: ComponentType<PageProps>]> = [
  ['/energy', EnergyPage],
  ['/plan', PlanPage],
  ['/bill', BillPage],
  ['/backup', BackupPage],
  ['/devices', DevicesPage],
];

function Connecting() {
  const status = useConnection();
  return (
    <div className="desktop-root grid min-h-dvh place-items-center" data-testid="desktop-app" aria-busy="true">
      <div className="flex flex-col items-center gap-4 text-center">
        <LumenMark size={56} ink="#1D1A17" title="Lumen Home" className="lumen-breathe" />
        <div>
          <div className="text-h3 font-semibold">Connecting to your home…</div>
          <p className="mt-1 text-small text-ink-2">
            {status === 'closed' ? 'Your home hub is not answering yet. Retrying.' : 'Reading live power, plan and history.'}
          </p>
        </div>
      </div>
    </div>
  );
}

function StaleBanner({ ts, offset }: { ts: number; offset: number }) {
  return (
    <div role="status" className="flex items-center gap-2 border-b border-line bg-surface-sunk px-6 py-1.5 text-caption text-ink-2">
      <WifiOff size={14} strokeWidth={1.75} aria-hidden />
      Connection to your home lost. Showing the last known state from {localClock(ts, offset)}. Reconnecting…
    </div>
  );
}

export function DesktopApp() {
  useLiveConnection('desktop');
  const snap = useSnap();
  const slow = useSlow();
  const state = useHomeState();
  const connection = useConnection();
  const hadData = useLive((s) => s.lastSnapAt > 0);
  const [askOpen, setAskOpen] = useState(false);
  useLiveToasts(snap, slow);
  useEffect(() => {
    if (snap) recordSnap(snap);
  }, [snap]);

  if (!snap || !slow) return <Connecting />;

  return (
    <div data-testid="desktop-app" data-home-state={state} className="desktop-root flex h-dvh min-h-[640px] flex-col overflow-hidden">
      <Header snap={snap} slow={slow} state={state} connection={connection} onAsk={() => setAskOpen(true)} />
      {connection !== 'open' && hadData && <StaleBanner ts={snap.ts_ms} offset={snap.utcOffset_min} />}
      <div className="flex min-h-0 flex-1">
        <Rail />
        <main className="lumen-scroll min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1560px] px-6 py-5">
            <Switch>
              {ROUTES.map(([path, Page]) => (
                <Route key={path} path={path}>
                  <Page snap={snap} slow={slow} />
                </Route>
              ))}
              <Route>
                <HomePage snap={snap} slow={slow} />
              </Route>
            </Switch>
          </div>
        </main>
      </div>
      <DrawerHost snap={snap} slow={slow} />
      <Toaster />
      <AssistantDrawer open={askOpen} onClose={() => setAskOpen(false)} />
    </div>
  );
}
