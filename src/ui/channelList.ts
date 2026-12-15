// The list of channels on the first page of Channels (0.25.0, #733): one row per
// channel, worked out here so a test can read it without the screen.

import { channelOffAirReason } from '../sim/broadcast';
import { employeesWithDesk } from '../sim/office';
import type { Channel, GameState, Id, WeeklyReport } from '../sim/state';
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

export interface ChannelRatingsFacts {
  /** The channel's row in the latest weekly report. */
  row: WeeklyReport['channels'][number];
  /** Its average listeners or viewers per slot. */
  average: number;
  /** Its place among all channels of its medium in the report, rivals' too (1 is the best), and how many there are. */
  rank: number;
  of: number;
  /** Its share of everyone tuned in to the medium: the sum of the channels' averages. */
  share: number;
  revenue: number;
  /** The share of ad minutes not sold, when the report has it. */
  unsold: number | null;
  /** Its average per slot in each report, oldest first; the weeks the report does not name it are left out. */
  trend: { fromDay: number; audience: number }[];
}

const average = (slots: { listeners: number }[]) => (slots.length > 0 ? slots.reduce((sum, s) => sum + s.listeners, 0) / slots.length : 0);

/** A channel's week for its Ratings tab (0.25.0, #734); null before the first report, or when the latest report does not name the channel. */
export function channelRatings(game: GameState, channelId: Id): ChannelRatingsFacts | null {
  const latest = game.weeklyReports[game.weeklyReports.length - 1];
  const row = latest?.channels.find((c) => c.channelId === channelId);
  if (!latest || !row) return null;
  const peers = latest.channels.filter((c) => c.medium === row.medium);
  const own = average(row.slots);
  const all = peers.reduce((sum, c) => sum + average(c.slots), 0);
  return {
    row,
    average: own,
    rank: 1 + peers.filter((c) => c.channelId !== channelId && average(c.slots) > own).length,
    of: peers.length,
    share: all > 0 ? own / all : 0,
    revenue: row.revenue,
    unsold: row.unsold ?? null,
    trend: game.weeklyReports.flatMap((r) => {
      const c = r.channels.find((x) => x.channelId === channelId);
      return c ? [{ fromDay: r.fromDay, audience: average(c.slots) }] : [];
    }),
  };
}

/** The channel whose page is open, or null when none is, or the one that was open no longer exists: the list shows. */
export function shownChannel(game: GameState, openChannelId: Id | null): Channel | null {
  return (openChannelId && game.channels.find((c) => c.id === openChannelId)) || null;
}
