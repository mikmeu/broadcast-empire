// Breaking news as a race (0.25.0, #620; breaking in since 0.20.0, #21): the player's journalists build a story day by day, and from
// `BREAKING.breakAt` the player may break it on every channel at once. The lifts and the story are in breakingNews.ts, which imports no
// broadcasting code; this file does.

import { BREAKING } from '../config/balance';
import { getGenre, getStoryGenre } from '../config/genres';
import { SLOTS } from '../config/world';
import { beatFit, channelOffAirReason, showQuality } from './broadcast';
import { aheadOfRivals, breakValue, isNewsGenre, leadStory } from './breakingNews';
import { employeesWithDesk, type Desks } from './office';
import { studioDays } from './staffing';
import { isAway, notWorking } from './teams';
import { addMessage, type BreakingStory, type Channel, type Employee, type GameState, type Id } from './state';

/** What would go out on a channel if the story were broken in a slot. */
export interface BreakLine {
  channelId: Id;
  name: string;
  /** 'news': its own news show carries it. 'bulletin': a bulletin gives way to the slot's show. 'none': nothing goes out on it. */
  kind: 'news' | 'bulletin' | 'none';
  /** The show in the slot, if any. */
  showName?: string;
  /** Why nothing goes out. */
  why?: string;
}

export interface BreakPlan {
  lines: BreakLine[];
  /** Who reads the bulletin, and from which studio, when a channel needs one. */
  hostId?: Id;
  studioId?: Id;
  /** Why the story can't be broken in this slot, or null. */
  blocker: string | null;
}

/** A host who could read a bulletin in a slot: no show in that slot, not away, not on strike. */
function freeHost(state: GameState, slot: number): Employee | undefined {
  const busy = new Set(state.channels.map((c) => state.shows.find((s) => s.id === c.schedule[slot])?.hostId).filter((id): id is Id => !!id));
  return state.employees
    .filter((e) => e.role === 'host' && !busy.has(e.id) && e.leaving === null && e.talentUntil == null && !e.contract?.held && !notWorking(state, e))
    .sort((a, b) => b.skill - a.skill)[0];
}

/** What would go out on each of the player's channels if the lead story were broken in a slot, and what stops it. */
export function breakInPlan(state: GameState, slot: number, desked: Desks = employeesWithDesk(state)): BreakPlan {
  const story = leadStory(state);
  const lines: BreakLine[] = [];
  const none = (blocker: string): BreakPlan => ({ lines, blocker });
  if (!story) return none('No story is breaking.');
  if (story.brokeOn !== undefined) return none('You have broken this story already.');
  if (story.progress < BREAKING.breakAt) return none(`The story is at ${Math.floor(story.progress * 100)}%: you can break it from ${Math.round(BREAKING.breakAt * 100)}%.`);
  if (state.channels.length === 0) return none('You have no channel.');

  const needs: { channel: Channel; line: BreakLine }[] = [];
  for (const channel of state.channels) {
    const line: BreakLine = { channelId: channel.id, name: channel.name, kind: 'none' };
    lines.push(line);
    const offAir = channelOffAirReason(state, channel, desked);
    const show = state.shows.find((s) => s.id === channel.schedule[slot]);
    if (offAir) line.why = `off the air (${offAir.toLowerCase()})`;
    else if (!show) line.why = 'nothing is on in that slot';
    else {
      line.showName = show.name;
      if (isNewsGenre(getGenre(show.genre)) && showQuality(state, show, desked).quality > 0) line.kind = 'news';
      else needs.push({ channel, line });
    }
  }

  let hostId: Id | undefined;
  let studioId: Id | undefined;
  if (needs.length > 0) {
    const host = freeHost(state, slot);
    const studios = studioDays(state).filter((d) => d.slots[slot] === null);
    // A TV studio first; a radio studio only when there is none free, and then for radio channels only.
    const studio = studios.find((d) => d.tv) ?? studios[0];
    for (const { channel, line } of needs) {
      if (!host) line.why = 'no host is free to read a bulletin';
      else if (!studio) line.why = 'no studio is free to make a bulletin';
      else if (!studio.tv && channel.medium === 'tv') line.why = 'only a radio studio is free, and this is a TV channel';
      else line.kind = 'bulletin';
    }
    if (needs.some(({ line }) => line.kind === 'bulletin')) {
      hostId = host!.id;
      studioId = studio!.room.roomId;
    }
  }
  if (lines.every((l) => l.kind === 'none')) {
    return { lines, blocker: `Nothing can go out in that slot: ${lines.find((l) => l.why)?.why ?? 'no channel has a show in it'}.` };
  }
  return { lines, hostId, studioId, blocker: null };
}

/** Why the lead story can't be broken in a slot today, or null. */
export const breakInBlocker = (state: GameState, slot: number): string | null => breakInPlan(state, slot).blocker;

/** What breaking in costs, for the screens: the share of the slot's ads that is lost. */
export const adsLost = () => Math.round((1 - BREAKING.adsKept) * 100);

/** Why these journalists can't go on the lead story, or null. */
export function storyBlocker(state: GameState, journalistIds: readonly Id[]): string | null {
  const story = leadStory(state);
  if (!story) return 'No story is breaking.';
  if (story.brokeOn !== undefined) return 'You have broken this story already.';
  if (new Set(journalistIds).size !== journalistIds.length) return 'A journalist can go on a story only once.';
  for (const id of journalistIds) {
    const person = state.employees.find((e) => e.id === id);
    if (!person || person.role !== 'journalist') return 'Only journalists can work on a story.';
  }
  return null;
}

/** How much a journalist adds to a story in a day of work: their skill, by their fit with its beat, more when it is their own beat. */
export function storyPace(journalist: Pick<Employee, 'role' | 'seniority' | 'beat' | 'beatXp' | 'skill'>, story: Pick<BreakingStory, 'genre'>): number {
  const beat = getStoryGenre(story.genre).beat;
  const match = journalist.seniority !== 'junior' && journalist.beat === beat;
  return BREAKING.progressPerDay * (journalist.skill / 100) * beatFit(journalist, beat) * (match ? BREAKING.inGenreFit : 1);
}

/** Whether a journalist works on their story today: at a desk, not away, not on a course. */
export const storyWorks =(state: GameState, desked: Desks) => (e: Employee) => e.trainingUntil == null && !isAway(state, e) && desked.has(e.id);

/** What the journalists on a story would do at today's pace (0.25.1, #756). */
export interface StoryForecast {
  /** How much the journalists who work today add in a day. */
  perDay: number;
  /** The day the story reaches `BREAKING.breakAt` at this pace, or null when no one works on it or it will not get there before it closes. */
  breakDay: number | null;
  /** How many rivals have not run the story by that day (the ones with a news show to race), or null with no break day. */
  ahead: number | null;
}

/** When the story reaches the break line if the journalists on it keep today's pace: counted as `workOnStories` does, day by day. */
export function storyForecast(state: GameState, story: BreakingStory, desked: Desks = employeesWithDesk(state)): StoryForecast {
  const works = storyWorks(state, desked);
  const paces = story.journalistIds
    .map((id) => state.employees.find((e) => e.id === id))
    .filter((e): e is Employee => e !== undefined && e.role === 'journalist' && works(e))
    .map((e) => storyPace(e, story));
  const perDay = paces.reduce((sum, p) => sum + p, 0);
  let breakDay: number | null = null;
  if (story.progress >= BREAKING.breakAt) breakDay = state.day;
  else if (perDay > 0) {
    // Work is added at the end of each day that is not the last two; it shows from the day after.
    let progress = story.progress;
    for (let day = state.day; day + 1 < story.until && breakDay === null; day++) {
      for (const pace of paces) progress = Math.min(1, progress + pace);
      if (progress >= BREAKING.breakAt) breakDay = day + 1;
    }
  }
  const ahead = breakDay === null ? null : Object.values(story.rivalsOn).filter((d) => d > breakDay!).length;
  return { perDay, breakDay, ahead };
}

/**
 * Daily, after the day has been broadcast: each journalist on a story who works today (at a desk, not away, not on a course) builds it.
 * Those who left are taken off it; when the story is over, everyone is free again.
 */
export function workOnStories(draft: GameState, desked: Desks): void {
  const works = storyWorks(draft, desked);
  for (const story of draft.breakingNews.stories) {
    if (story.journalistIds.length === 0) continue;
    if (draft.day + 1 >= story.until || story.brokeOn !== undefined) {
      story.journalistIds = [];
      continue;
    }
    const people = story.journalistIds.map((id) => draft.employees.find((e) => e.id === id)).filter((e): e is Employee => e !== undefined && e.role === 'journalist');
    story.journalistIds = people.map((e) => e.id);
    for (const person of people.filter(works)) story.progress = Math.min(1, story.progress + storyPace(person, story));
  }
}

/** Whether a slot index is valid for the schedule. */
export const validSlot = (slot: number) => Number.isInteger(slot) && slot >= 0 && slot < SLOTS.length;

/** Breaks the lead story as the plan says, in a slot: the button and the switch (0.25.1, #757) do exactly this. */
export function breakStory(draft: GameState, slot: number, plan: BreakPlan, auto = false): void {
  const story = leadStory(draft)!;
  const { lift, scale } = breakValue(story, draft.day);
  draft.breakingNews.breakIns.push({
    day: draft.day,
    channelIds: plan.lines.filter((l) => l.kind !== 'none').map((l) => l.channelId),
    slot,
    storyId: story.id,
    storyDay: story.day,
    major: story.major,
    ...(auto && { auto: true as const }),
    lift,
    scale,
    ...(plan.hostId && { hostId: plan.hostId }),
    ...(plan.studioId && { studioId: plan.studioId }),
  });
  story.brokeOn = draft.day;
  story.journalistIds = [];
}

/** The slots to try for the switch: the one set, then the others from the evening outward. */
function autoSlots(slot: number): number[] {
  const evening = SLOTS.indexOf('evening');
  const others = SLOTS.map((_, i) => i).filter((i) => i !== slot).sort((a, b) => Math.abs(a - evening) - Math.abs(b - evening) || a - b);
  return [slot, ...others];
}

/**
 * Daily, on the new day (0.25.1, #757): when the switch is on and the lead story is at the set percentage, breaks it in the slot set, or
 * the nearest that works. It does not break a story every rival has run already. When it can't, it says so once for the story.
 */
export function autoBreakStory(draft: GameState): void {
  const setting = draft.breakingNews.autoBreak;
  const story = leadStory(draft);
  if (!setting || !story || story.brokeOn !== undefined || story.progress < setting.at) return;
  const note = (text: string) => {
    if (story.autoNoted) return;
    story.autoNoted = true;
    addMessage(draft, 'warning', text, undefined, undefined, undefined, 'breakingNews');
  };
  if (aheadOfRivals(story, draft.day) <= 0) {
    note('Every rival has run the story already, so the switch left it. You can still break it by hand.');
    return;
  }
  const desked = employeesWithDesk(draft);
  for (const slot of autoSlots(setting.slot)) {
    const plan = breakInPlan(draft, slot, desked);
    if (plan.blocker) continue;
    breakStory(draft, slot, plan, true);
    return;
  }
  note(`The story is at ${Math.floor(story.progress * 100)}%, but it can’t go out in any slot, so the switch waits. Look at your schedule and your hosts.`);
}
