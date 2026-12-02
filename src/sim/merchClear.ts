// Clearing the leftover goods of a subject that goes (0.24.0, #521): a show cancelled, a channel closed, a host who leaves.
// A module of its own so the staff rules can use it without a loop through sim/merchandise.ts.

import { MERCH } from '../config/balance';
import { addMessage, type GameState, type Id } from './state';

/** Takes an item off every piece that holds it (in the rooms and in storage): it is gone, or the piece is. */
export function takeOffShelves(draft: GameState, itemIds: readonly Id[]): void {
  const pieces = [...draft.rooms.flatMap((r) => r.furniture), ...draft.storage];
  for (const piece of pieces) if (piece.goods !== undefined && itemIds.includes(piece.goods)) delete piece.goods;
}

/** What the goods bought for a subject's items and not yet in storage cost: the boxes at the door and in the post room. */
const incomingPaidOf = (state: Pick<GameState, 'merch'>, ids: ReadonlySet<Id>): number =>
  [...state.merch.deliveries.ordered, ...state.merch.deliveries.unsorted].reduce((sum, l) => (ids.has(l.item) ? sum + l.paid : sum), 0);

/** What the goods left of a subject's items clear at: a part of what they cost, those still on their way included. Parcels are sold already and still go out. */
export const clearanceOf = (state: Pick<GameState, 'merch'>, subjectId: Id): number => {
  const items = state.merch.items.filter((i) => i.subject === subjectId);
  return (items.reduce((sum, i) => sum + i.paid, 0) + incomingPaidOf(state, new Set(items.map((i) => i.id)))) * MERCH.clearance;
};

/** Takes the items of a subject away: what is left is paid at the clearance price, as merchandise income, and the player is told. */
export function clearItemsOf(draft: GameState, subjectId: Id, label: string): void {
  const items = draft.merch.items.filter((i) => i.subject === subjectId);
  if (items.length === 0) return;
  const cleared = clearanceOf(draft, subjectId);
  const ids = new Set(items.map((i) => i.id));
  takeOffShelves(draft, items.map((i) => i.id));
  draft.merch.items = draft.merch.items.filter((i) => i.subject !== subjectId);
  draft.merch.deliveries.ordered = draft.merch.deliveries.ordered.filter((l) => !ids.has(l.item));
  draft.merch.deliveries.unsorted = draft.merch.deliveries.unsorted.filter((l) => !ids.has(l.item));
  if (cleared <= 0) return;
  draft.money += cleared;
  draft.ledger.revenue += cleared;
  draft.ledger.merchandise += cleared;
  addMessage(draft, 'info', `The leftover goods of ${label} cleared for €${Math.round(cleared).toLocaleString('en-IE')}.`, undefined, undefined, undefined, 'salesReports');
}
