// Investigative reports (0.25.0, #703): start one, change the show it airs on, drop it.

import { beginInvestigation, dropReport, investigationBlocker, inProgress } from '../investigations';
import { isNewsGenre } from '../breakingNews';
import { getGenre } from '../../config/genres';
import { type GameState, type Id, type PublishKind, newId } from '../state';
import { type ActionResult, act, fail } from './core';

/** A senior journalist leads, up to two mediors join; the report airs on a news show of yours. */
export function startInvestigation(state: GameState, leadId: Id, mediorIds: Id[], showId: Id): ActionResult {
  return act(state, (draft) => {
    const blocker = investigationBlocker(draft, leadId, mediorIds, showId);
    if (blocker) return fail(blocker);
    const id = newId(draft, 'inv');
    beginInvestigation(draft, id, leadId, mediorIds, showId);
    return id;
  });
}

/** Changes the news show a report airs on, until it airs. */
export function setInvestigationShow(state: GameState, id: Id, showId: Id): ActionResult {
  return act(state, (draft) => {
    const inv = draft.investigations.find((i) => i.id === id);
    if (!inv) return fail('There is no such investigation.');
    const show = draft.shows.find((s) => s.id === showId);
    if (!show || !isNewsGenre(getGenre(show.genre))) return fail('A report airs on one of your news shows.');
    if (inv.airsOn !== undefined && inv.airsOn <= draft.day) return fail('The report airs today.');
    inv.showId = showId;
    // A ready report finds its day again in the next tick.
    if (!inProgress(inv)) delete inv.airsOn;
  });
}

/** Chooses where a report goes once it has aired (0.25.0, #621): a documentary, a podcast, both or neither. Until it airs. */
export function setInvestigationPublish(state: GameState, id: Id, publish: PublishKind[]): ActionResult {
  return act(state, (draft) => {
    const inv = draft.investigations.find((i) => i.id === id);
    if (!inv) return fail('There is no such investigation.');
    if (inv.airsOn !== undefined && inv.airsOn <= draft.day) return fail('The report airs today.');
    inv.publish = (['documentary', 'podcast'] as const).filter((k) => publish.includes(k));
  });
}

/** Drops a report: what the lead and the mediors did stays theirs. */
export function dropInvestigation(state: GameState, id: Id): ActionResult {
  return act(state, (draft) => {
    const inv = draft.investigations.find((i) => i.id === id);
    if (!inv) return fail('There is no such investigation.');
    dropReport(draft, inv, 'you called it off.');
  });
}
