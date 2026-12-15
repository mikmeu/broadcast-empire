// Shows made in advance (0.25.0, #589): kids, soap, sitcom and reality shows. Their writers turn in scripts at a pace, the show's
// producers shoot them in the free slots of its studio (at most one in each of the 5 slots a day), and each airing takes an
// episode from the buffer (`takeEpisodes`). An episode's quality is fixed on the day it is shot; its cost is paid when it airs
// (see payEpisodes). With the buffer empty the show airs its own rerun (see `cannedAir` in broadcast.ts).

import { RECORDED, isRecorded } from '../config/balance';
import { getGenre } from '../config/genres';
import { SLOTS } from '../config/world';
import { showQuality } from './broadcast';
import { airings, letOf } from './deals';
import { fromChannel } from './inbox';
import { employeesWithDesk, type Desks } from './office';
import { effectiveSkill } from './staff';
import { addMessage, type DayResult, type GameState, type Id, type Show } from './state';
import { meetingFactor, onStrike } from './teams';

export { isRecorded };

/** The scripts a recorded show gets in a day: RECORDED.perDay for as many writers as the genre needs at skill 50, a writer's skill counting split over their shows. */
export function scriptsPerDay(state: GameState, show: Show, desked: Desks = employeesWithDesk(state)): number {
  const genre = getGenre(show.genre);
  const needed = genre.writers?.needed ?? 1;
  let work = 0;
  for (const id of show.writerIds) {
    const writer = state.employees.find((e) => e.id === id);
    if (!writer || !desked.has(writer.id) || onStrike(state, writer)) continue;
    const load = state.shows.filter((s) => s.writerIds.includes(id)).length;
    work += effectiveSkill(state, writer, desked) * meetingFactor(state, writer) / 50 / Math.max(1, load);
  }
  const written = (RECORDED.perDay * work) / needed;
  // Its host and producers write a show its writers do not lead, slowly.
  return genre.writers?.lead ? written : Math.max(written, RECORDED.unwritten * RECORDED.perDay);
}

/** A recorded show's buffer, filled in when it has none yet. */
function bufferOf(show: Show): { episodes: number; quality: number } {
  return (show.canned ??= { episodes: 0, quality: 0 });
}

/**
 * The slots each recorded show shoots in, with the scripts it has (`scripts`, by show; a show missing from it has none): the
 * shoots `runRecording` makes, which the Staffing screen shares to show them (0.25.0, #590). Reads the game, changes nothing;
 * a show that does not shoot has no entry.
 */
export function shootingPlan(state: GameState, desked: Desks, scripts: ReadonlyMap<Id, number>): Map<Id, number[]> {
  const plan = new Map<Id, number[]>();
  // Who is on a live show in each slot, and which studios it uses: the shoot has to wait for them.
  const live = airings(state).flatMap((a) => {
    const s = state.shows.find((x) => x.id === a.showId);
    return s && !isRecorded(s.genre) ? [{ slot: a.slot, show: s }] : [];
  });
  const busyPeople: Set<Id>[] = SLOTS.map(() => new Set<Id>());
  const busyStudios: Set<string>[] = SLOTS.map(() => new Set<string>());
  for (const { slot, show } of live) {
    if (show.studioId) busyStudios[slot]!.add(show.studioId);
    for (const id of [show.hostId, ...show.staffIds, ...(show.jury ?? [])]) if (id) busyPeople[slot]!.add(id);
  }

  for (const show of state.shows.filter((s) => isRecorded(s.genre))) {
    let left = scripts.get(show.id) ?? 0;
    if (!show.studioId || letOf(state, show.studioId) || left < 1) continue;
    let room = RECORDED.maxCanned - (show.canned?.episodes ?? 0);
    if (room <= 0) continue;
    if (showQuality(state, show, desked).quality <= 0) continue;
    const crew = [show.hostId, ...show.staffIds].filter((id): id is Id => id !== null);
    for (let slot = 0; slot < SLOTS.length && slot < RECORDED.perDayMax; slot++) {
      if (left < 1 || room <= 0) break;
      if (busyStudios[slot]!.has(show.studioId) || crew.some((id) => busyPeople[slot]!.has(id))) continue;
      busyStudios[slot]!.add(show.studioId);
      for (const id of crew) busyPeople[slot]!.add(id);
      left -= 1;
      room -= 1;
      plan.set(show.id, [...(plan.get(show.id) ?? []), slot]);
    }
  }
  return plan;
}

/** The scripts a recorded show has after another day of writing. */
export function scriptsTomorrow(state: GameState, show: Show, desked: Desks): number {
  return Math.min(RECORDED.maxScripts, (show.scripts ?? 0) + scriptsPerDay(state, show, desked));
}

const tomorrowCache = new WeakMap<GameState, Map<Id, number[]>>();

/**
 * The slots each recorded show shoots in tomorrow: the plan of today's scripts and one more day of writing, which the Staffing
 * screen shows and the office follows (0.25.0, #591). Worked out once for a state, for the office asks on every beat.
 */
export function shootsTomorrow(state: GameState): Map<Id, number[]> {
  const cached = tomorrowCache.get(state);
  if (cached) return cached;
  const recorded = state.shows.filter((s) => isRecorded(s.genre));
  let plan = new Map<Id, number[]>();
  if (recorded.length > 0) {
    const desked = employeesWithDesk(state);
    plan = shootingPlan(state, desked, new Map(recorded.map((s) => [s.id, scriptsTomorrow(state, s, desked)])));
  }
  tomorrowCache.set(state, plan);
  return plan;
}

/** Every day, before broadcasting: the writers turn in scripts, and the producers shoot them where the studio is free. */
export function runRecording(draft: GameState, desked: Desks): void {
  const recorded = draft.shows.filter((s) => isRecorded(s.genre));
  if (recorded.length === 0) return;
  for (const show of recorded) show.scripts = scriptsTomorrow(draft, show, desked);

  const plan = shootingPlan(draft, desked, new Map(recorded.map((s) => [s.id, s.scripts ?? 0])));
  for (const show of recorded) {
    const quality = plan.has(show.id) ? showQuality(draft, show, desked).quality : 0;
    const buffer = bufferOf(show);
    for (const _ of plan.get(show.id) ?? []) {
      show.scripts = show.scripts! - 1;
      buffer.quality = (buffer.quality * buffer.episodes + quality) / (buffer.episodes + 1);
      buffer.episodes += 1;
    }
  }
}

// --- What the can holds, and how long (0.25.0, #590) ---

export interface CanSupply {
  show: Show;
  /** Episodes in the can, and their quality. */
  episodes: number;
  quality: number;
  scripts: number;
  /** Scripts its writers turn in a week. */
  scriptsPerWeek: number;
  /** Airings a week that take an episode: 7 for each of your schedules it is on, and 7 if it is sold. */
  airsPerWeek: number;
  /** Days until the can is empty at that pace; Infinity when the writers keep up (or nothing airs it). */
  days: number;
}

/** Days of episodes at which the game warns. */
export const CAN_LOW_DAYS = 7;
/** The days at which a warned can counts as refilled, and may warn again. */
export const CAN_REFILLED_DAYS = 14;

/** For every recorded show: its can against the pace of its airings. */
export function canSupply(state: GameState, desked: Desks = employeesWithDesk(state)): CanSupply[] {
  const airs = new Map<Id, number>();
  for (const channel of state.channels) for (const id of channel.schedule) if (id) airs.set(id, (airs.get(id) ?? 0) + 7);
  for (const deal of state.showSales) airs.set(deal.showId, (airs.get(deal.showId) ?? 0) + 7);
  return state.shows
    .filter((s) => isRecorded(s.genre))
    .map((show) => {
      const episodes = show.canned?.episodes ?? 0;
      const scriptsPerWeek = scriptsPerDay(state, show, desked) * 7;
      const airsPerWeek = airs.get(show.id) ?? 0;
      const net = airsPerWeek - scriptsPerWeek;
      return { show, episodes, quality: show.canned?.quality ?? 0, scripts: show.scripts ?? 0, scriptsPerWeek, airsPerWeek, days: airsPerWeek > 0 && net > 0 ? Math.floor((episodes * 7) / net) : Infinity };
    });
}

/**
 * Daily, after the airings took their episodes: news, said once, when a can has a week left while the writers are slower than
 * the airings, and when it has none left and the show airs its own rerun. A can that lasts 14 days again may warn once more.
 */
export function warnAboutCans(draft: GameState, desked: Desks): void {
  for (const supply of canSupply(draft, desked)) {
    const { show } = supply;
    if (supply.airsPerWeek <= 0) continue;
    const channel = draft.channels.find((c) => c.schedule.includes(show.id));
    const say = (text: string) => addMessage(draft, 'warning', text, undefined, 'broadcast:staffing', fromChannel(channel?.id));
    if (supply.episodes <= 0) {
      if (show.bufferNews !== 'dry' && (show.lastEpisode ?? 0) > 0) {
        say(`“${show.name}” has no episodes left in the can: it airs its own rerun, at less quality, until new ones are shot. Reruns cost nothing.`);
        show.bufferNews = 'dry';
      }
    } else if (supply.days <= CAN_LOW_DAYS) {
      if (!show.bufferNews) {
        const week = (n: number) => (Math.round(n * 10) / 10).toString();
        say(`“${show.name}” has ${supply.episodes} episode${supply.episodes === 1 ? '' : 's'} in the can, about ${supply.days} day${supply.days === 1 ? '' : 's'}. Its writers turn in ${week(supply.scriptsPerWeek)} a week and it airs ${supply.airsPerWeek}: more writers, or a free slot in its studio, would keep up.`);
        show.bufferNews = 'low';
      }
    } else if (supply.days > CAN_REFILLED_DAYS && show.bufferNews) {
      delete show.bufferNews;
    }
  }
}

/**
 * After the day's broadcast: each airing of a recorded show that was not a rerun took an episode out of the can, on your channels
 * and on a rival's that bought the show. The last one to air is what its rerun is made from.
 */
export function takeEpisodes(draft: GameState, result: DayResult): void {
  const take = (show: Show | undefined) => {
    if (!show || !isRecorded(show.genre) || !show.canned || show.canned.episodes <= 0) return;
    show.lastEpisode = show.canned.quality;
    show.canned.episodes -= 1;
    show.episodesAired = (show.episodesAired ?? 0) + 1; // a new episode counts towards the season (#592)
  };
  for (const slot of result.channels.filter((c) => c.isPlayer).flatMap((c) => c.slots)) {
    if (slot.showId && !slot.titleId && !slot.rerun) take(draft.shows.find((s) => s.id === slot.showId));
  }
  for (const sale of result.sold ?? []) take(draft.shows.find((s) => s.id === sale.showId));
}
