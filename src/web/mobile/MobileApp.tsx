// Phone app shell: connects live, shows the compact bar and a collapsing large title, the five frosted bottom
// tabs, in-app alerts, and the detail drawers as swipeable bottom sheets. Shared components (drawers, charts,
// bill cards) are reused, never edited; `kit.css` carries the component classes they need, so /m no longer loads
// the desktop's stylesheet.
import { Route, Switch, useLocation } from 'wouter';
import type { SimSlowState } from '../../shared/contract';
import { AmbientSky } from '../app/brand/AmbientSky';
import { LumenMark } from '../app/brand/LumenMark';
import { useConnection, useSlow, useSnap } from '../app/store';
import { useHomeState } from '../app/useHomeState';
import { useLiveConnection } from '../app/ws';
import { DrawerHost } from '../components/drawers/DrawerHost';
import { useDrawer } from '../components/drawers/drawerStore';
import { monthName } from '../desktop/bill/billMath';
import { AlertBanner } from './alerts/AlertBanner';
import { dismissAlert, useAlertStore } from './alerts/alertStore';
import { useOutageAlerts } from './alerts/useOutageAlerts';
import { AskTab } from './ask/AskTab';
import { BackupTab } from './backup/BackupTab';
import { BillTab } from './bill/BillTab';
import { EnergyTab } from './energy/EnergyTab';
import { HomeTab } from './home/HomeTab';
import { WeatherPill } from './home/WeatherPill';
import './kit.css';
import './mobile.css';
import './shell/wide.css';
import { useSheetSwipe } from './sheet/useSheetSwipe';
import { titleForPath } from './shell/headerCollapse';
import { shellSky } from './shell/shellSky';
import { useCollapsingHeader } from './shell/useCollapsingHeader';
import { useThemeColor } from './shell/useThemeColor';
import { LargeTitle, StatusHeader } from './StatusHeader';
import { TabBar } from './TabBar';

function Connecting() {
  const status = useConnection();
  return (
    <div className="mobile-root grid min-h-dvh place-items-center bg-bg" data-testid="mobile-app" aria-busy="true">
      <div className="flex flex-col items-center gap-4 px-6 text-center">
        <LumenMark size={48} ink="#1D1A17" title="Lumen Home" className="lumen-breathe" />
        <div>
          <div className="text-[20px] font-semibold">Connecting to your home…</div>
          <p className="mt-1 text-[15px] text-ink-2">
            {status === 'closed' ? 'Your home hub is not answering yet. Retrying.' : 'Reading live power, plan and history.'}
          </p>
        </div>
      </div>
    </div>
  );
}

/** Which sheet is open right now (read at call time, so the swipe hook never holds a stale value). */
const openSheetId = (): string | null => useDrawer.getState().objectId;

function subtitleFor(title: string, slow: SimSlowState): string {
  switch (title) {
    case 'Energy':
      return 'Where your power came from';
    case 'Bill':
      return `${monthName(slow.bill.month)} so far, and where it is heading`;
    case 'Backup':
      return 'How long your home runs if the grid goes down';
    case 'Ask':
      return 'Ask Lumen about your home';
    default:
      return slow.household.family;
  }
}

export function MobileApp() {
  useLiveConnection('mobile');
  const snap = useSnap();
  const slow = useSlow();
  const state = useHomeState();
  useOutageAlerts(snap);
  const alert = useAlertStore((s) => s.alert);
  const closeDrawer = useDrawer((s) => s.close);
  useSheetSwipe(closeDrawer, openSheetId);
  const [location] = useLocation();
  const title = titleForPath(location);
  const { compact, onScroll } = useCollapsingHeader(title);
  useThemeColor(snap ? shellSky(snap).top : null);

  if (!snap || !slow) return <Connecting />;

  return (
    <AmbientSky
      sunElev_deg={snap.env.sunElev_deg}
      localHour={snap.localHour}
      island={false}
      weather={snap.weather}
      className="mobile-root mobile-shell mobile-sheet-scope mobile-ask-scope"
    >
      <div data-testid="mobile-app" data-home-state={state} className="flex min-h-0 flex-1 flex-col">
        <StatusHeader snap={snap} state={state} title={title} compact={compact} />
        {alert && <AlertBanner alert={alert} onDismiss={dismissAlert} />}
        <main key={title} className="mobile-page" onScroll={onScroll}>
          <div className="mobile-page-in">
            <LargeTitle title={title} subtitle={subtitleFor(title, slow)} aside={title === 'Home' ? <WeatherPill snap={snap} /> : undefined} />
            <Switch>
              <Route path="/energy">
                <EnergyTab snap={snap} slow={slow} />
              </Route>
              <Route path="/bill">
                <BillTab snap={snap} slow={slow} />
              </Route>
              <Route path="/backup">
                <BackupTab snap={snap} slow={slow} />
              </Route>
              <Route path="/ask" />
              <Route>
                <HomeTab snap={snap} slow={slow} />
              </Route>
            </Switch>
          </div>
          {/* Outside the faded wrapper: its full-screen fixed drawer must not sit in the fade's stacking context. */}
          <Route path="/ask">
            <AskTab />
          </Route>
        </main>
        <TabBar />
        <DrawerHost snap={snap} slow={slow} />
      </div>
    </AmbientSky>
  );
}
