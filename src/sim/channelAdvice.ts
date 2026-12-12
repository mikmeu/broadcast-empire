// The monthly advice of a channel manager (0.25.0, #598): on the 1st each channel's own manager writes to you about how to get more audience on it.
// It only reads the game, and nothing is saved: the shows gone stale, the hosts off their genre, the shows short of producers, a jingle pack that
// can be made, last month's audience against the month before, and what is left of the hosts' contracts. A channel without a manager gets no e-mail.

import { CHANNEL_ADVICE, REVAMP_COST } from '../config/balance';
import { crewWord, getGenre, hasFormat, hasSwappableSegments } from '../config/genres';
import { formatDate, toCalendarDate, toDay } from './calendar';
import { isLicensed } from './content';
import { fromChannel } from './inbox';
import { jingleBlocker } from './jingles';
import type { Desks } from './office';
import { shortOfProducers, showCrew } from './staffing';
import { addMessage, type Channel, type GameState, type Id, type Show } from './state';

const euro = (n: number) => `€${Math.round(n).toLocaleString('en-IE')}`;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** A list of at most `maxListed` items, with "and N more" after them. */
function listed(items: string[]): string {
  const shown = items.slice(0, CHANNEL_ADVICE.maxListed);
  const more = items.length - shown.length;
  return more > 0 ? `${shown.join(', ')} and ${more} more` : shown.join(', ');
}

/** The produced shows on a channel's schedule, each once. */
function showsOf(state: GameState, channel: Channel): Show[] {
  const ids = new Set(channel.schedule.filter((id): id is Id => id !== null));
  return state.shows.filter((s) => ids.has(s.id) && !isLicensed(s.genre));
}

/** The average audience of a channel in the weeks that began between two days, or null when no full week did. */
function audienceBetween(state: GameState, channelId: Id, from: number, to: number): number | null {
  const averages = state.weeklyReports
    .filter((r) => r.fromDay >= from && r.fromDay < to && r.days >= 7)
    .flatMap((r) => {
      const slots = r.channels.find((c) => c.channelId === channelId && c.isPlayer)?.slots ?? [];
      return slots.length > 0 ? [slots.reduce((sum, s) => sum + s.listeners, 0) / slots.length] : [];
    });
  return averages.length > 0 ? averages.reduce((a, b) => a + b, 0) / averages.length : null;
}

/** Last month's audience of a channel against the month before. */
function statsParagraph(state: GameState, channel: Channel, monthName: string): string {
  const { year, month } = toCalendarDate(state.day - 1);
  const lastStart = toDay(year, month, 1);
  const before = toCalendarDate(lastStart - 1);
  const last = audienceBetween(state, channel.id, lastStart, state.day);
  const prior = audienceBetween(state, channel.id, toDay(before.year, before.month, 1), lastStart);
  const word = channel.medium === 'tv' ? 'viewers' : 'listeners';
  if (last === null) return `We have no full week of ratings for ${monthName} to report.`;
  const figure = `In ${monthName} ${channel.name} had ${Math.round(last).toLocaleString('en-IE')} ${word} per show on average`;
  if (prior === null || prior <= 0) return `${figure}.`;
  const change = Math.round((last / prior - 1) * 100);
  return `${figure}, ${change === 0 ? 'the same as the month before' : `${Math.abs(change)}% ${change > 0 ? 'up on' : 'down on'} the month before`}.`;
}

/** The hosts on a channel's shows, with what is left of their contracts. */
function contractsParagraph(state: GameState, shows: Show[]): string | null {
  const hosts = new Set(shows.map((s) => s.hostId).filter((id): id is Id => id !== null));
  const lines = state.employees
    .filter((e) => hosts.has(e.id) && e.contract && !e.contract.held)
    .map((e) => {
      const left = Math.max(0, e.contract!.endsOn - state.day);
      const note = e.contract!.ending ? ', and they are leaving then' : e.contract!.ask !== undefined ? `, and they are up for renewal at ${euro(e.contract!.ask)} a month` : '';
      return `${e.name}: ${left} ${plural(left, 'show', 'shows')} left${note}`;
    });
  return lines.length > 0 ? `Contracts of our hosts: ${listed(lines)}.` : null;
}

/** The advice itself, as paragraphs after the first: what to do, in the order of what helps most. Empty when there is nothing to do. */
function advicePoints(state: GameState, channel: Channel, shows: Show[], desked: Desks): string[] {
  const points: string[] = [];

  const stale = shows.filter((s) => s.freshness < CHANNEL_ADVICE.staleBelow).sort((a, b) => a.freshness - b.freshness);
  if (stale.length > 0) {
    const names = stale.map((s) => `“${s.name}” (${Math.round(s.freshness * 100)}% fresh)`);
    const swaps = stale.some((s) => hasSwappableSegments(s.genre));
    const rest = stale.filter((s) => !hasSwappableSegments(s.genre));
    const revamp = rest.some((s) => hasFormat(s.genre))
      ? `A revamp costs ${euro(REVAMP_COST)}; a show its writers lead needs a rewrite of its format instead.`
      : `A revamp costs ${euro(REVAMP_COST)} a show.`;
    // A news or talk show is freshened by swapping a segment, not by a revamp (0.25.0, #717).
    const fix = !swaps ? revamp : rest.length === 0 ? 'A news or talk show needs a segment swapped instead of a revamp.' : `${revamp} A news or talk show needs a segment swapped instead.`;
    points.push(`Refresh ${plural(stale.length, 'this show', 'these shows')}, ${plural(stale.length, 'which has', 'which have')} gone stale: ${listed(names)}. ${fix}`);
  }

  const offGenre = new Map<Id, string>();
  for (const show of shows) {
    const host = showCrew(state, show, desked).host;
    if (host && !host.fits && !offGenre.has(host.employee.id)) offGenre.set(host.employee.id, `${host.employee.name} on “${show.name}”`);
  }
  if (offGenre.size > 0) points.push(`Some hosts are not in the genre they are best at, so the Staffing overview marks them: ${listed([...offGenre.values()])}.`);

  const short = shows.flatMap((s) => {
    const gap = shortOfProducers(state, s, desked);
    return gap ? [`“${s.name}” has ${gap.working} of the ${gap.needed} ${crewWord(getGenre(s.genre))}s it needs`] : [];
  });
  if (short.length > 0) points.push(`Production is short: ${listed(short)}.`);

  if (channel.medium === 'radio' && jingleBlocker(state, channel.id) === null) {
    points.push(
      channel.jinglesOn == null
        ? `${channel.name} has no jingle pack yet. Our audio engineer can make one, and all our shows sound fresher for a while.`
        : `Our last jingle pack was made ${formatDate(channel.jinglesOn)}. It is time for a new one: our audio engineer can start now.`,
    );
  }
  return points;
}

/** On the 1st: every channel with a manager gets its e-mail of advice. Run after `settleMonth`, so that the weekly reports of last month are all in. */
export function sendChannelAdvice(draft: GameState, desked: Desks): void {
  const monthName = new Date(Date.UTC(toCalendarDate(draft.day - 1).year, toCalendarDate(draft.day - 1).month - 1)).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
  for (const channel of draft.channels) {
    if (!draft.employees.some((e) => e.id === channel.managerId && e.role === 'channelManager')) continue;
    const shows = showsOf(draft, channel);
    const points = advicePoints(draft, channel, shows, desked);
    const lead = points.length > 0 ? `${monthName} advice for ${channel.name}: here is what I would do to win more ${channel.medium === 'tv' ? 'viewers' : 'listeners'}.` : `${monthName} advice for ${channel.name}: nothing needs doing this month.`;
    const paragraphs = [lead, ...points, statsParagraph(draft, channel, monthName), contractsParagraph(draft, shows)].filter((p): p is string => p !== null);
    addMessage(draft, 'info', paragraphs.join('\n\n'), 'routine', undefined, fromChannel(channel.id), 'channelAdvice');
  }
}
