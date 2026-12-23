// The tabs of the Events window (0.26.0, #793). The open tab is a window setting,
// kept while the game runs and not saved, like the Marketing window's (marketingTabs.ts).

import { create } from 'zustand';

export type EventsTab = 'planned' | 'past';

export const EVENTS_TABS: { id: EventsTab; label: string }[] = [
  { id: 'planned', label: 'Planned' },
  { id: 'past', label: 'Past' },
];

/** The tab the window opens on: the last one picked; until one is, Planned. */
export const openEventsTab = (picked: EventsTab | null): EventsTab => picked ?? 'planned';

interface EventsTabView {
  /** Null until a tab is picked. */
  tab: EventsTab | null;
  setTab(tab: EventsTab): void;
}

export const useEventsTab = create<EventsTabView>()((setState) => ({
  tab: null,
  setTab: (tab) => setState({ tab }),
}));
