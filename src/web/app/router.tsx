import { lazy, Suspense } from 'react';
import { Redirect, Route, Switch, useLocation, useSearch } from 'wouter';
import { LumenMark } from './brand/LumenMark';
import { ErrorBoundary } from './ErrorBoundary';

const DesktopApp = lazy(() => import('../desktop/DesktopApp').then((m) => ({ default: m.DesktopApp })));
const MobileApp = lazy(() => import('../mobile/MobileApp').then((m) => ({ default: m.MobileApp })));
const ConsoleApp = lazy(() => import('../console/ConsoleApp').then((m) => ({ default: m.ConsoleApp })));
const ConnectPage = lazy(() => import('../connect/ConnectPage').then((m) => ({ default: m.ConnectPage })));

/** Narrow screens opening the dashboard get the phone app, unless `?desktop=1` asks otherwise. */
export const MOBILE_BREAKPOINT_PX = 768;

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg" aria-busy="true">
      <LumenMark size={48} ink="#1D1A17" title="Lumen Home is loading" />
    </div>
  );
}

function DesktopRoute() {
  const [location] = useLocation();
  const search = useSearch();
  const narrow = typeof window !== 'undefined' && window.innerWidth < MOBILE_BREAKPOINT_PX;
  if (location === '/' && narrow && !new URLSearchParams(search).has('desktop')) return <Redirect to="/m" replace />;
  return <DesktopApp />;
}

export function AppRouter() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<Splash />}>
        <Switch>
          <Route path="/m" nest>
            <MobileApp />
          </Route>
          <Route path="/console">
            <ConsoleApp />
          </Route>
          <Route path="/connect">
            <ConnectPage />
          </Route>
          <Route>
            <DesktopRoute />
          </Route>
        </Switch>
      </Suspense>
    </ErrorBoundary>
  );
}
