// What the On air window shows: one of its sections, or the schedule of one
// channel. Kept apart from the window so that its pages, Penny and the menu
// can all send the player somewhere in it.

import { create } from 'zustand';
import type { Id } from '../sim/state';

/** The menu of the window, and a channel's schedule, which is a page of Channels opened from the channel. */
export type BroadcastSection = 'channels' | 'content' | 'ratings' | 'staffing' | 'streaming' | 'planner' | 'schedule';

interface OnAir {
  section: BroadcastSection;
  /** The channel whose schedule is shown, or null for the first one. */
  channelId: Id | null;
  /** A show whose form the schedule opens with, once (from Staffing), or null. */
  editShowId: Id | null;
  /** The channel whose page Channels shows (0.25.0, #733), or null for the list. */
  openChannelId: Id | null;
  /** The tab of that page. */
  channelTab: ChannelTab;
  /** Shows a section; for the schedule, of the given channel or of the one that was shown last. Channels leads back to the list. */
  show(section: BroadcastSection, channelId?: Id): void;
  /** Opens a channel's schedule with the form of one of its shows. */
  edit(channelId: Id, showId: Id): void;
  /** Opens a channel's page in Channels, on a tab. The schedule and the year planner follow that channel. */
  open(channelId: Id, tab?: ChannelTab): void;
  /** Back from a channel's page to the list. */
  closeChannel(): void;
}

/** The tabs of a channel's page. */
export type ChannelTab = 'settings' | 'licences' | 'staffing' | 'ratings';

export const useOnAir = create<OnAir>()((set) => ({
  section: 'channels',
  channelId: null,
  editShowId: null,
  openChannelId: null,
  channelTab: 'settings',
  show: (section, channelId) =>
    set((now) => ({ section, channelId: channelId ?? now.channelId, editShowId: null, openChannelId: section === 'channels' ? null : now.openChannelId })),
  edit: (channelId, showId) => set({ section: 'schedule', channelId, editShowId: showId }),
  open: (channelId, tab = 'settings') => set({ section: 'channels', openChannelId: channelId, channelId, channelTab: tab, editShowId: null }),
  closeChannel: () => set({ openChannelId: null }),
}));
