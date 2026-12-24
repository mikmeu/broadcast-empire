// Breaking news (0.20.0, #21): stories that break on a few days a year, and break-ins by the player. A running story
// lifts every news show (events.ts asks for the lift), the van gives a crewed news show more (newsVans.ts), and the
// player may break into a slot of a channel with a bulletin (breakingNewsBooking.ts): more listeners and reputation,
// fewer ads, and a day missed for the slot's sponsor. The numbers are in BREAKING in config/balance.ts, the stories in
// config/breakingNews.ts.
//
// The draws come from an Rng of their own, keyed on the seed and the day, as the politics do, so a game always gets the
// same news and the main stream does not move. This file imports no broadcasting code.

import { BREAKING, OWN_EVENT_LIMITS } from '../config/balance';
import { BREAKING_STORIES, KINGDOMS, LANDMARKS, NEIGHBOURS, type StorySpec } from '../config/breakingNews';
import { getGenre, type Genre } from '../config/genres';
import { SLOTS, SLOT_NAMES } from '../config/world';import { formatDate, toCalendarDate } from './calendar';
import { fromChannel } from './inbox';
import { namesInUse, newName } from './politics';
import { Rng } from './rng';
import { addHeadline, addMessage, PLAYER, type BreakIn, type BreakingStory, type DayResult, type GameState, type Id } from './state';

const BREAKING_STREAM = 0xb4ea41;

const newsRng = (seed: number, day: number) => new Rng((seed ^ BREAKING_STREAM ^ Math.imul(day + 1, 0x9e3779b1)) >>> 0);

/** Whether a genre is a news show, which a breaking story lifts. */
export const isNewsGenre = (genre: Genre) => genre.id === 'news' || genre.id === 'tvNews';

/** How many days a story lifts the news shows of a channel that has run it. */
export const storyDays = (major: boolean) => (major ? BREAKING.majorDays : BREAKING.minorDays);

/** How many days a story stays open for the race (0.25.0, #620). */
export const raceDays = (major: boolean) => (major ? BREAKING.raceDays.major : BREAKING.raceDays.minor);

/** Whether a story's general lift on news shows reaches an owner today: the player's from the day they broke it, a rival's from the day it runs it. */
export function storyReaches(story: Pick<BreakingStory, 'major' | 'brokeOn' | 'rivalsOn'>, ownerId: Id, day: number): boolean {
  const from = ownerId === PLAYER ? story.brokeOn : story.rivalsOn[ownerId];
  return from !== undefined && day >= from && day < from + storyDays(story.major);
}

/** The story a journalist is on, while it is open, or undefined. */
export const storyOf = (state: Pick<GameState, 'breakingNews' | 'day'>, employeeId: Id): BreakingStory | undefined =>
  state.breakingNews.stories.find((s) => state.day < s.until && s.brokeOn === undefined && s.journalistIds.includes(employeeId));

/** Whether a journalist is on a story that is still open: they work at part strength on their shows. */
export const onStory = (state: Pick<GameState, 'breakingNews' | 'day'>, employeeId: Id): boolean => storyOf(state, employeeId) !== undefined;

/** How developed a story is for a break: `at80` at the break line, 1 when it is whole. */
export const developed = (progress: number) => BREAKING.at80 + (1 - BREAKING.at80) * Math.max(0, Math.min(1, (progress - BREAKING.breakAt) / (1 - BREAKING.breakAt)));

/** How many rivals with a news show there are for a story, and how many have run it by a day. */
export function rivalRace(story: Pick<BreakingStory, 'rivalsOn'>, day: number): { total: number; ran: number } {
  const days = Object.values(story.rivalsOn);
  return { total: days.length, ran: days.filter((d) => d <= day).length };
}

/** The rivals with a news show for a story, with the day each runs it, soonest first (0.25.1, #756). `ran` is whether they have by `day`. */
export function rivalRunDays(state: Pick<GameState, 'rivals'>, story: Pick<BreakingStory, 'rivalsOn'>, day: number): { id: Id; name: string; day: number; ran: boolean }[] {
  return Object.entries(story.rivalsOn)
    .map(([id, runDay]) => ({ id, name: state.rivals.find((r) => r.id === id)?.name ?? 'A rival', day: runDay, ran: runDay <= day }))
    .sort((a, b) => a.day - b.day || a.name.localeCompare(b.name));
}

/** The share of rivals that have not run the story yet: 1 with no rivals to race. */
export function aheadOfRivals(story: Pick<BreakingStory, 'rivalsOn'>, day: number): number {
  const { total, ran } = rivalRace(story, day);
  return total === 0 ? 1 : (total - ran) / total;
}

/** What a break of this story brings today: the lift, and the scale of the reputation it earns (0 to 1). */
export function breakValue(story: BreakingStory, day: number): { lift: number; scale: number } {
  const scale = developed(story.progress) * aheadOfRivals(story, day);
  return { lift: 1 + (BREAKING.breakInLift[story.major ? 'major' : 'minor'] - 1) * scale, scale };
}

/** What a story does to every news show: the lift of a major or a minor story. */
export const storyLift = (story: Pick<BreakingStory, 'major'>) => (story.major ? BREAKING.majorLift : BREAKING.minorLift);

/** The stories running on a day. */
export const storiesRunning = (state: GameState, day = state.day): BreakingStory[] => state.breakingNews.stories.filter((s) => day >= s.day && day < s.until);

/** The story that counts today: the biggest running, the newest of those. */
export function leadStory(state: GameState, day = state.day): BreakingStory | null {
  return [...storiesRunning(state, day)].sort((a, b) => Number(b.major) - Number(a.major) || b.day - a.day)[0] ?? null;
}

/** The break-in on a channel's slot for today, if the player made one. */
export const breakInOn = (state: GameState, channelId: Id, slot: number): BreakIn | undefined =>
  state.breakingNews.breakIns.find((b) => b.day === state.day && b.slot === slot && b.channelIds.includes(channelId));

/** How much more appealing a slot is with a bulletin in it; the van adds to the part above 1 when its shift is crewed. */
export const breakInLift = (breakIn: Pick<BreakIn, 'lift'>, crewed: boolean) => 1 + (breakIn.lift - 1) * (crewed ? BREAKING.breakInVanLift : 1);

/** A rival's strength in the race: the best quality of its news shows, or null when it has none on a schedule. */
const newsStrength = (rival: GameState['rivals'][number]): number | null => {
  const qualities = rival.channels.flatMap((c) => c.schedule.filter((s) => isNewsGenre(getGenre(s.genre))).map((s) => s.quality));
  return qualities.length === 0 ? null : Math.max(...qualities);
};

/**
 * The day each rival with a news show runs a story, from a stream of its own (the story's day and the seed), so the main stream does not
 * move and a seed always gives the same race. A stronger rival draws a sooner day, from the `rivalFirstDay`th day of the race to its last.
 */
export function drawRivalDays(state: GameState, major: boolean): Record<Id, number> {
  const rng = new Rng((state.seed ^ BREAKING_STREAM ^ 0x2f6e2b1 ^ Math.imul(state.day + 1, 0x85ebca6b)) >>> 0);
  const first = BREAKING.rivalFirstDay;
  const last = raceDays(major) - 1;
  const days: Record<Id, number> = {};
  for (const rival of state.rivals) {
    const strength = newsStrength(rival);
    if (strength === null) continue;
    const slow = 1 - 0.5 * Math.min(1, strength);
    days[rival.id] = state.day + Math.min(last, first + Math.floor(rng.next() * slow * (last - first + 1)));
  }
  return days;
}

/**
 * A story breaks: it is kept, with the day each rival will run it, and makes a headline (red in the paper, unless the calendar made one
 * already) and an e-mail, from the reporter if there is one, otherwise Penny.
 */
export function startStory(draft: GameState, story: Pick<BreakingStory, 'id' | 'major' | 'light' | 'headline' | 'genre'>, make: { headline?: boolean; message?: boolean } = {}): void {
  draft.breakingNews.stories.push({ ...story, day: draft.day, until: draft.day + raceDays(story.major), progress: 0, journalistIds: [], rivalsOn: drawRivalDays(draft, story.major) });
  if (make.headline ?? true) addHeadline(draft, story.headline, true);
  if (!(make.message ?? true)) return;
  const last = formatDate(draft.day + raceDays(story.major) - 1);
  const act = draft.channels.length > 0 ? ` Put your journalists on it in the Channels window: from ${Math.round(BREAKING.breakAt * 100)}% you can break it, before your rivals do.` : '';
  addMessage(draft, 'info', `Breaking news: ${story.headline}\n\nThe story is open until ${last}.${act}`, 'event', undefined, draft.employees.some((e) => e.role === 'reporter') ? 'reporter' : 'penny', 'breakingNews', true);
}

const fill = (spec: StorySpec, rng: Rng, draft: GameState): string =>
  spec.headline
    .replace('{place}', () => rng.pick(NEIGHBOURS))
    .replace('{kingdom}', () => rng.pick(KINGDOMS))
    .replace('{landmark}', () => rng.pick(LANDMARKS))
    .replace('{name}', () => newName(rng, namesInUse(draft, draft.politics.history)));

/** The stories that can break today: those of their time not yet told, and those of any time. */
export function eligibleStories(state: GameState, year: number): StorySpec[] {
  // The game's own stories, then those of the packs the game plays with (0.26.0, #782).
  const all = state.modEvents.stories.length > 0 ? [...BREAKING_STORIES, ...state.modEvents.stories] : BREAKING_STORIES;
  return all.filter((s) => (s.from === undefined || (year >= s.from && year <= s.to! && !state.breakingNews.told.includes(s.id))));
}

/** Daily, on the new day: drops what is old and, on a few days a year, breaks a story. */
export function runBreakingNews(draft: GameState): void {
  const news = draft.breakingNews;
  news.stories = news.stories.filter((s) => s.until + BREAKING.keepDays > draft.day);
  news.breakIns = news.breakIns.filter((b) => b.day >= draft.day - 1);

  const rng = newsRng(draft.seed, draft.day);
  const last = Math.max(-Infinity, ...news.stories.map((s) => s.day));
  if (draft.day - last < BREAKING.gapDays || rng.next() >= BREAKING.chance) return;
  breakRandomStory(draft, rng);
}

/** Breaks a story of the day's choosing, whatever the chance: the draw of a day, and the cheat. Returns it, or null if none is left. */
export function breakRandomStory(draft: GameState, rng = newsRng(draft.seed, draft.day)): BreakingStory | null {
  const news = draft.breakingNews;
  const lastId = news.stories[news.stories.length - 1]?.id;
  const eligible = eligibleStories(draft, toCalendarDate(draft.day).year).filter((s) => s.id !== lastId);
  if (eligible.length === 0) return null;
  const spec = rng.pick(eligible);
  if (spec.from !== undefined) news.told.push(spec.id);
  startStory(draft, { id: spec.id, major: spec.major, light: spec.light, genre: spec.genre, headline: fill(spec, rng, draft) });
  return news.stories[news.stories.length - 1]!;
}

/** Daily, once the day has been broadcast: a break lifts the reputation of its channels, and the player is told how it went. */
export function settleBreakIns(draft: GameState, result: DayResult): void {
  for (const breakIn of draft.breakingNews.breakIns.filter((b) => b.day === draft.day)) {
    const channels = draft.channels.filter((c) => breakIn.channelIds.includes(c.id));
    if (channels.length === 0) continue;
    const rise = BREAKING.reputation[breakIn.major ? 'major' : 'minor'] * breakIn.scale;
    for (const channel of channels) {
      for (const license of draft.licenses.filter((l) => l.channelId === channel.id)) {
        channel.reputation[license.regionId] = Math.min(OWN_EVENT_LIMITS.maxReputation, (channel.reputation[license.regionId] ?? 0) + rise);
      }
    }
    const listeners = result.channels.filter((c) => breakIn.channelIds.includes(c.channelId)).reduce((sum, c) => sum + (c.slots[breakIn.slot]?.listeners ?? 0), 0);
    const names = channels.map((c) => c.name);
    const where = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    const how = breakIn.scale <= 0 ? 'Every rival had run the story already, so it brought nothing extra.' : breakIn.scale < 0.6 ? 'The rivals were ahead of us on it, so it drew less than it might have.' : 'The station’s reputation is up a little.';
    const by = breakIn.auto ? ' (the switch broke it by itself)' : '';
    addMessage(draft, 'good', `Our bulletin on ${where} went out in the ${SLOT_NAMES[SLOTS[breakIn.slot]!].toLowerCase()} slot${by} and drew ${Math.round(listeners).toLocaleString('en-IE')} listeners. ${how} The sponsors of the shows we interrupted count the day as missed.`, undefined, undefined, fromChannel(channels[0]!.id), 'breakingNews');
  }
}

/** The shows that were interrupted on a broadcast day: their sponsors count the day as missed (sales.ts). A news show that carries the story is not one. */
export function interruptedShows(state: GameState, result: DayResult): Set<Id> {
  const ids = new Set<Id>();
  for (const breakIn of state.breakingNews.breakIns.filter((b) => b.day === result.day)) {
    for (const channel of result.channels.filter((c) => breakIn.channelIds.includes(c.channelId))) {
      const showId = channel.slots[breakIn.slot]?.showId;
      const show = showId ? state.shows.find((s) => s.id === showId) : undefined;
      if (show && !isNewsGenre(getGenre(show.genre))) ids.add(show.id);
    }
  }
  return ids;
}
