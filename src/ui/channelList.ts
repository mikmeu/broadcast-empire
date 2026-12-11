// The list of channels on the first page of Channels (0.25.0, #733): one row per
// channel, worked out here so a test can read it without the screen.

import { channelOffAirReason } from '../sim/broadcast';
import { employeesWithDesk } from '../sim/office';
import type { Channel, GameState, Id } from '../sim/state';
import type { Medium } from '../config/world';

export interface ChannelRow {
  channel: Channel;
  medium: Medium;
  /** Why it is not broadcasting, or null when it is. */
  offAir: string | null;
  /** The name of its manager, or null when it has none. */
  manager: string | null;
  /** Its average listeners or viewers per slot in the latest weekly report; null before the first report names it. */
  audience: number | null;
  licenses: number;
}

/** The rows of the list, in the order of the channels. */
export function channelRows(game: GameState, channels: Channel[] = game.channels): ChannelRow[] {
  const desked = employeesWithDesk(game);
  const latest = game.weeklyReports[game.weeklyReports.length - 1];
  return channels.map((channel) => {
    const slots = latest?.channels.find((c) => c.channelId === channel.id)?.slots ?? [];
    return {
      channel,
      medium: channel.medium,
      offAir: channelOffAirReason(game, channel, desked),
      manager: game.employees.find((e) => e.id === channel.managerId)?.name ?? null,
      audience: slots.length > 0 ? slots.reduce((sum, s) => sum + s.listeners, 0) / slots.length : null,
      licenses: game.licenses.filter((l) => l.channelId === channel.id).length,
    };
  });
}

/** The channel whose page is open, or null when none is, or the one that was open no longer exists: the list shows. */
export function shownChannel(game: GameState, openChannelId: Id | null): Channel | null {
  return (openChannelId && game.channels.find((c) => c.id === openChannelId)) || null;
}
