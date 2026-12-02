// Clearing the leftover goods of a subject that goes (0.24.0, #521): a show cancelled, a channel closed, a host who leaves.
// A module of its own so the staff rules can use it without a loop through sim/merchandise.ts.

import { MERCH } from '../config/balance';
import { addMessage, type GameState, type Id } from './state';

/** What the goods left of a subject's items clear at: a part of what they cost. */
export const clearanceOf = (state: Pick<GameState, 'merch'>, subjectId: Id): number =>
  state.merch.items.filter((i) => i.subject === subjectId).reduce((sum, i) => sum + i.paid, 0) * MERCH.clearance;

/** Takes the items of a subject away: what is left is paid at the clearance price, as merchandise income, and the player is told. */
export function clearItemsOf(draft: GameState, subjectId: Id, label: string): void {
  const items = draft.merch.items.filter((i) => i.subject === subjectId);
  if (items.length === 0) return;
  const cleared = clearanceOf(draft, subjectId);
  draft.merch.items = draft.merch.items.filter((i) => i.subject !== subjectId);
  if (cleared <= 0) return;
  draft.money += cleared;
  draft.ledger.revenue += cleared;
  draft.ledger.merchandise += cleared;
  addMessage(draft, 'info', `The leftover goods of ${label} cleared for €${Math.round(cleared).toLocaleString('en-IE')}.`, undefined, undefined, undefined, 'salesReports');
}
