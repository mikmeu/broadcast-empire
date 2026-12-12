// Investigative reports (0.25.0, #703): a senior journalist leads, up to two mediors join. While it runs the mediors work at half strength on their
// own shows and learn faster in their beat. When the lead has worked its days, the report airs on a news show the player picked: it takes the
// place of the show for a day (broadcast.ts asks `reportFor`), draws far more listeners, and lifts the show's hype. The numbers are in
// INVESTIGATIONS in config/balance.ts, the subjects in config/investigations.ts. No random numbers.
//
// This file imports no broadcasting code, as breakingNews.ts does not.

import { INVESTIGATIONS, MERCH, XP } from '../config/balance';
import { getGenre } from '../config/genres';
import { investigationTopic } from '../config/investigations';
import { isNewsGenre, onStory } from './breakingNews';
import { formatDate } from './calendar';
import type { Desks } from './office';
import { isAway } from './teams';
import { expireReports, publishReport } from './reportPublishing';
import { addMessage, type DayResult, type Employee, type GameState, type Id, type Investigation } from './state';

/** A report still being dug: the lead has not worked all its days. */
export const inProgress = (inv: Investigation) => inv.quality === undefined;

/** The report an employee leads or, as a medior, helps with, while it is dug. */
export const investigationOf = (state: Pick<GameState, 'investigations'>, employeeId: Id): Investigation | undefined =>
  state.investigations.find((i) => inProgress(i) && (i.leadId === employeeId || i.mediorIds.includes(employeeId)));

/** Whether a medior is helping with a report that is not ready: they work at half strength on their shows. */
export const onInvestigation = (state: Pick<GameState, 'investigations'>, employeeId: Id): boolean =>
  state.investigations.some((i) => inProgress(i) && i.mediorIds.includes(employeeId));

/** Whether a show is on the schedule of any channel. */
const scheduled = (state: Pick<GameState, 'channels'>, showId: Id) => state.channels.some((c) => c.schedule.includes(showId));

/** Whether a show can take a report: one of the player's news shows. */
const takesReports = (state: Pick<GameState, 'shows'>, showId: Id | null): boolean => {
  const show = state.shows.find((s) => s.id === showId);
  return !!show && isNewsGenre(getGenre(show.genre));
};

/** Why a report cannot begin with these people on this show, or null. */
export function investigationBlocker(state: GameState, leadId: Id, mediorIds: readonly Id[], showId: Id | null): string | null {
  const lead = state.employees.find((e) => e.id === leadId);
  if (!lead || lead.role !== 'journalist' || lead.seniority !== 'senior') return 'Only a senior journalist can lead an investigation.';
  if (investigationOf(state, leadId)) return `${lead.name} is already on an investigation.`;
  if (new Set(mediorIds).size !== mediorIds.length) return 'A medior can join only once.';
  if (mediorIds.length > INVESTIGATIONS.mediorsMax) return `An investigation takes at most ${INVESTIGATIONS.mediorsMax} mediors.`;
  for (const id of mediorIds) {
    const medior = state.employees.find((e) => e.id === id);
    if (!medior || medior.role !== 'journalist' || medior.seniority !== 'medior') return 'Only medior journalists can join an investigation.';
    if (investigationOf(state, id)) return `${medior.name} is already on an investigation.`;
  }
  if (!takesReports(state, showId)) return 'A report airs on one of your news shows.';
  return null;
}

/** Starts a report, with the subject of the day. */
export function beginInvestigation(draft: GameState, id: Id, leadId: Id, mediorIds: readonly Id[], showId: Id): void {
  const lead = draft.employees.find((e) => e.id === leadId)!;
  const show = draft.shows.find((s) => s.id === showId)!;
  const topic = investigationTopic(draft.day, draft.investigations.map((i) => i.topic));
  draft.investigations.push({ id, leadId, mediorIds: [...mediorIds], showId, topic, startedOn: draft.day, daysDone: 0 });
  addMessage(draft, 'info', `${lead.name} is on a story: “${topic}”. In ${INVESTIGATIONS.days} working days it airs on ${show.name}, with far more listeners than a bulletin.`, undefined, undefined, 'penny', 'breakingNews');
}

/** Drops a report, with a message of why. */
export function dropReport(draft: GameState, inv: Investigation, why: string): void {
  draft.investigations = draft.investigations.filter((i) => i.id !== inv.id);
  addMessage(draft, 'warning', `The report “${inv.topic}” is dropped: ${why}`, undefined, undefined, 'penny', 'breakingNews');
}

/** Someone leaves or is promoted: a medior is off the report; a report with no lead is dropped. */
export function leaveInvestigations(draft: GameState, employeeId: Id): void {
  for (const inv of [...draft.investigations]) {
    if (inv.leadId === employeeId) {
      const name = draft.employees.find((e) => e.id === employeeId)?.name ?? 'The senior journalist';
      dropReport(draft, inv, `${name} no longer leads it.`);
    } else inv.mediorIds = inv.mediorIds.filter((id) => id !== employeeId);
  }
}

/** The quality of a report: the lead's skill, better for each medior. */
export const reportQuality = (lead: Pick<Employee, 'skill'>, mediors: number) => Math.min(1, (lead.skill / 100) * (1 + INVESTIGATIONS.mediorLift * mediors));

/** The first day from tomorrow on when no other report is set for the same show. */
function freeDay(state: Pick<GameState, 'investigations' | 'day'>, inv: Investigation): number {
  let day = state.day + 1;
  while (state.investigations.some((o) => o.id !== inv.id && o.showId === inv.showId && o.airsOn === day)) day += 1;
  return day;
}

/** Makes a ready report airing tomorrow (or the next free day for its show) if its show is on a schedule; otherwise it waits. */
function schedule(draft: GameState, inv: Investigation): void {
  if (inv.showId && !draft.shows.some((s) => s.id === inv.showId)) inv.showId = null;
  if (inv.showId && scheduled(draft, inv.showId)) {
    delete inv.waitingSince;
    inv.airsOn = freeDay(draft, inv);
    const show = draft.shows.find((s) => s.id === inv.showId)!;
    const text = inv.airsOn === draft.day + 1
      ? `“${inv.topic}” is ready. It airs on ${show.name} on ${formatDate(inv.airsOn)}.`
      : `“${inv.topic}” is ready. ${show.name} airs another report first, so this one airs on ${formatDate(inv.airsOn)}.`;
    addMessage(draft, 'good', text, undefined, undefined, 'penny', 'breakingNews');
    return;
  }
  const first = inv.waitingSince === undefined;
  inv.waitingSince ??= draft.day;
  if (first) addMessage(draft, 'warning', `“${inv.topic}” is ready, but its news show is on no channel’s schedule. Put one on the air, or pick another show, within ${INVESTIGATIONS.waitDays} days.`, undefined, undefined, 'penny', 'breakingNews');
}

/**
 * Daily, after the day's experience: a day counts when the lead works (at a desk, not away, not on a course). A medior who works that day gets a day
 * in their own beat and more experience. A ready report finds its day, or waits, or is dropped when it has waited too long.
 */
export function workOnInvestigations(draft: GameState, desked: Desks): void {
  // A journalist on a breaking story has paused the report (0.25.0, #620): their days go to the story.
  const works = (e: Employee) => e.trainingUntil == null && !isAway(draft, e) && desked.has(e.id) && !onStory(draft, e.id);
  for (const inv of [...draft.investigations]) {
    if (!inProgress(inv)) {
      if (inv.airsOn !== undefined) {
        // Airs tomorrow, or later: if its show is gone from the schedules, it waits again.
        if (inv.airsOn > draft.day && !(inv.showId && scheduled(draft, inv.showId))) {
          delete inv.airsOn;
          schedule(draft, inv);
        }
        continue;
      }
      schedule(draft, inv);
      if (inv.airsOn === undefined && inv.waitingSince !== undefined && draft.day - inv.waitingSince >= INVESTIGATIONS.waitDays) {
        dropReport(draft, inv, 'no news show took it in time.');
      }
      continue;
    }
    const lead = draft.employees.find((e) => e.id === inv.leadId);
    if (!lead) {
      dropReport(draft, inv, 'its lead has gone.');
      continue;
    }
    if (!works(lead)) continue;
    inv.daysDone += 1;
    const mediors = inv.mediorIds.map((id) => draft.employees.find((e) => e.id === id)).filter((e): e is Employee => e !== undefined);
    for (const medior of mediors.filter(works)) {
      if (medior.beat) {
        medior.beatXp ??= {};
        medior.beatXp[medior.beat] = (medior.beatXp[medior.beat] ?? 0) + 1;
      }
      medior.xp += INVESTIGATIONS.mediorXp * XP.perDay;
    }
    if (inv.daysDone < INVESTIGATIONS.days) continue;
    inv.quality = reportQuality(lead, mediors.length);
    inv.mediorIds = [];
    schedule(draft, inv);
  }
}

/** The report that airs today on a show, if there is one. */
export const reportFor = (state: Pick<GameState, 'investigations' | 'day'>, showId: Id): Investigation | undefined =>
  state.investigations.find((i) => i.quality !== undefined && i.showId === showId && i.airsOn === state.day);

/** Daily, once the day has been broadcast: a report that aired lifts its show's hype and the player is told how it went. */
export function settleReports(draft: GameState, result: DayResult): void {
  // A show airs one report a day: the one reportFor gives takes its place. Any other (a leftover) waits for a free day.
  const winners = new Map<Id, Id>();
  for (const inv of draft.investigations) if (inv.showId && reportFor(draft, inv.showId) === inv) winners.set(inv.showId, inv.id);
  for (const inv of [...draft.investigations].filter((i) => i.airsOn !== undefined && i.airsOn <= draft.day)) {
    if (inv.showId && winners.has(inv.showId) && winners.get(inv.showId) !== inv.id) {
      delete inv.airsOn;
      continue;
    }
    const slots = result.channels.flatMap((c) => c.slots).filter((s) => s.showId === inv.showId && inv.showId !== null);
    const show = draft.shows.find((s) => s.id === inv.showId);
    if (!show || slots.length === 0) {
      // It did not go out (the show was off the air): it waits for another day.
      delete inv.airsOn;
      inv.waitingSince = draft.day;
      continue;
    }
    const listeners = slots.reduce((sum, s) => sum + s.listeners, 0);
    show.hype = Math.min(1, (show.hype ?? MERCH.hype.start) + INVESTIGATIONS.hype);
    draft.investigations = draft.investigations.filter((i) => i.id !== inv.id);
    addMessage(draft, 'good', `“${inv.topic}” aired on ${show.name} and drew ${Math.round(listeners).toLocaleString('en-IE')} listeners. The show is the talk of the day.`, undefined, undefined, 'penny', 'breakingNews');
    publishReport(draft, inv, inv.quality ?? 0);
  }
  expireReports(draft);
}
