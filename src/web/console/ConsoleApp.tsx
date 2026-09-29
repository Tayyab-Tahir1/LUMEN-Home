// Operator console (/console): dense, dark, keyboard-friendly controls that drive the live simulation for
// every connected screen. Every action is a command that shows pending → ack/error inline (consoleUi.tsx).
import { LumenMark } from '../app/brand/LumenMark';
import { StateBadge } from '../app/brand/StateBadge';
import { useHomeState } from '../app/useHomeState';
import { useLiveConnection } from '../app/ws';
import { ClientsPanel } from './ClientsPanel';
import { GridPanel } from './GridPanel';
import { HouseholdPanel } from './HouseholdPanel';
import { ReadoutPanel } from './ReadoutPanel';
import { ResetPanel } from './ResetPanel';
import { ClockPanel, ScenarioPanel } from './ScenarioClockPanel';
import { StoryPanel } from './StoryPanel';
import { UrlsPanel } from './UrlsPanel';

export function ConsoleApp() {
  useLiveConnection('console', 'Operator console');
  const state = useHomeState();

  return (
    <div className="theme-console" data-testid="console-app">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 p-4">
        <header className="flex items-center gap-3 border-b border-console-line pb-3">
          <LumenMark size={22} state={state} />
          <h1 className="text-[13px] font-semibold text-console-ink">Lumen Home · Operator console</h1>
          <StateBadge state={state} className="ml-auto" />
        </header>
        <ScenarioPanel />
        <ClockPanel />
        <GridPanel />
        <HouseholdPanel />
        <StoryPanel />
        <ReadoutPanel />
        <div className="grid gap-3 sm:grid-cols-2">
          <ClientsPanel />
          <UrlsPanel />
        </div>
        <ResetPanel />
      </div>
    </div>
  );
}
