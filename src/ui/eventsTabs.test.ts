import { describe, expect, it } from 'vitest';
import { EVENTS_TABS, openEventsTab, useEventsTab } from './eventsTabs';

describe('the Events window tabs (#793)', () => {
  it('has Planned and Past, Planned first', () => {
    expect(EVENTS_TABS.map((t) => t.id)).toEqual(['planned', 'past']);
  });

  it('opens on Planned until a tab is picked, and remembers the pick', () => {
    expect(openEventsTab(null)).toBe('planned');
    expect(openEventsTab('past')).toBe('past');
    useEventsTab.getState().setTab('past');
    expect(openEventsTab(useEventsTab.getState().tab)).toBe('past');
    useEventsTab.setState({ tab: null });
  });
});
