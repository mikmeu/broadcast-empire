// Shows made in advance (0.25.0, #589): kids, soap, sitcom and reality shows. Their writers turn in scripts at a pace, the show's
// producers shoot them in the free slots of its studio (at most one in each of the 5 slots a day), and each airing takes an
// episode from the buffer (`takeEpisodes`). An episode's quality is fixed on the day it is shot; its cost is paid when it airs
// (see payEpisodes). With the buffer empty the show airs its own rerun (see `cannedAir` in broadcast.ts).

import { RECORDED, isRecorded } from '../config/balance';
import { getGenre } from '../config/genres';
import { SLOTS } from '../config/world';
import { showQuality } from './broadcast';
import { airings, letOf } from './deals';
import { employeesWithDesk, type Desks } from './office';
import { effectiveSkill } from './staff';
import type { DayResult, GameState, Id, Show } from './state';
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

/** Every day, before broadcasting: the writers turn in scripts, and the producers shoot them where the studio is free. */
export function runRecording(draft: GameState, desked: Desks): void {
  const recorded = draft.shows.filter((s) => isRecorded(s.genre));
  if (recorded.length === 0) return;
  for (const show of recorded) {
    show.scripts = Math.min(RECORDED.maxScripts, (show.scripts ?? 0) + scriptsPerDay(draft, show, desked));
  }

  // Who is on a live show in each slot, and which studios it uses: the shoot has to wait for them.
  const live = airings(draft).flatMap((a) => {
    const s = draft.shows.find((x) => x.id === a.showId);
    return s && !isRecorded(s.genre) ? [{ slot: a.slot, show: s }] : [];
  });
  const busyPeople: Set<Id>[] = SLOTS.map(() => new Set<Id>());
  const busyStudios: Set<string>[] = SLOTS.map(() => new Set<string>());
  for (const { slot, show } of live) {
    if (show.studioId) busyStudios[slot]!.add(show.studioId);
    for (const id of [show.hostId, ...show.staffIds, ...(show.jury ?? [])]) if (id) busyPeople[slot]!.add(id);
  }

  for (const show of recorded) {
    if (!show.studioId || letOf(draft, show.studioId) || (show.scripts ?? 0) < 1) continue;
    const buffer = bufferOf(show);
    if (buffer.episodes >= RECORDED.maxCanned) continue;
    const quality = showQuality(draft, show, desked).quality;
    if (quality <= 0) continue;
    const crew = [show.hostId, ...show.staffIds].filter((id): id is Id => id !== null);
    for (let slot = 0; slot < SLOTS.length && slot < RECORDED.perDayMax; slot++) {
      if ((show.scripts ?? 0) < 1 || buffer.episodes >= RECORDED.maxCanned) break;
      if (busyStudios[slot]!.has(show.studioId) || crew.some((id) => busyPeople[slot]!.has(id))) continue;
      busyStudios[slot]!.add(show.studioId);
      for (const id of crew) busyPeople[slot]!.add(id);
      show.scripts = show.scripts! - 1;
      buffer.quality = (buffer.quality * buffer.episodes + quality) / (buffer.episodes + 1);
      buffer.episodes += 1;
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
  };
  for (const slot of result.channels.filter((c) => c.isPlayer).flatMap((c) => c.slots)) {
    if (slot.showId && !slot.titleId && !slot.rerun) take(draft.shows.find((s) => s.id === slot.showId));
  }
  for (const sale of result.sold ?? []) take(draft.shows.find((s) => s.id === sale.showId));
}
