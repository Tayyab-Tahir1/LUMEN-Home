// Story mode panel: three scripted sequences, one-click start/stop, live step + caption.
import type { StoryId } from '../../shared/contract';
import { useLive } from '../app/store';
import { CommandButton, Panel } from './consoleUi';

const STORIES: ReadonlyArray<{ value: StoryId; label: string }> = [
  { value: 'tallinn_winter_blackout', label: 'Tallinn winter blackout' },
  { value: 'valencia_summer_arbitrage', label: 'Valencia summer arbitrage' },
  { value: 'lviv_scheduled_outages', label: 'Lviv scheduled outages' },
];

export function StoryPanel() {
  const story = useLive((s) => s.story);
  const running = story?.story ?? null;
  return (
    <Panel title="Story mode">
      {STORIES.map((s) => (
        <CommandButton key={s.value} cmd={{ type: 'story', story: s.value }} label={s.label} active={running === s.value} />
      ))}
      <CommandButton cmd={{ type: 'story', story: null }} label="Stop" />
      {running && (
        <p className="w-full font-mono text-console-ink-2" data-testid="story-caption">
          Step {story?.step ?? 0}/{story?.total ?? 0} · {story?.caption}
        </p>
      )}
    </Panel>
  );
}
