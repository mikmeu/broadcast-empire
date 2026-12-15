// The news vans (0.20.0): buying one, sending it out on a shift, selling it.

import { DELIVERY_VAN, NEWS_VAN } from '../../config/balance';
import { deliveryVanBlocker, deliveryVanValue, runsBlocker } from '../deliveryVan';
import { vanBlocker, vanValue } from '../newsVans';
import { newId, type GameState, type Id, type VanShift } from '../state';
import { type ActionResult, act, fail, pay } from './core';

/** Buys a news van; it stands parked until it is sent out on a shift. The id of the van comes back with the result. */
export function buyNewsVan(state: GameState): ActionResult {
  return act(state, (draft) => {
    const blocked = vanBlocker(draft);
    if (blocked) return fail(blocked);
    const paid = pay(draft, NEWS_VAN.price, 'purchases');
    if (paid) return paid;
    const id = newId(draft, 'v');
    draft.vans.push({ id, boughtOn: draft.day, price: NEWS_VAN.price, shift: null });
    return id;
  });
}

/** Sells a van for what it is worth (see `vanValue`). */
export function sellNewsVan(state: GameState, vanId: Id): ActionResult {
  return act(state, (draft) => {
    const van = draft.vans.find((v) => v.id === vanId);
    if (!van) return fail('You don’t have this van.');
    draft.vans = draft.vans.filter((v) => v !== van);
    const refund = vanValue(van, draft.day);
    draft.money += refund;
    draft.ledger.purchases -= refund;
  });
}

/** Buys your own delivery van (0.25.0, #611). It starts with the courier's two trips, a driver is a clerk on the driver task. */
export function buyDeliveryVan(state: GameState): ActionResult {
  return act(state, (draft) => {
    const blocked = deliveryVanBlocker(draft);
    if (blocked) return fail(blocked);
    const paid = pay(draft, DELIVERY_VAN.price, 'purchases');
    if (paid) return paid;
    draft.deliveryVan = { boughtOn: draft.day, price: DELIVERY_VAN.price, runs: [...DELIVERY_VAN.defaultRuns] };
  });
}

/** Sells the delivery van for what it is worth. Its driver goes back to everything. */
export function sellDeliveryVan(state: GameState): ActionResult {
  return act(state, (draft) => {
    if (!draft.deliveryVan) return fail('You don’t have a delivery van.');
    const refund = deliveryVanValue(draft.deliveryVan, draft.day);
    draft.deliveryVan = null;
    draft.money += refund;
    draft.ledger.purchases -= refund;
    for (const e of draft.employees) if (e.clerkTask === 'driver') e.clerkTask = null;
  });
}

/** Sets the hours of the delivery van's trips: one to `maxRuns`, each on a whole hour in office hours. */
export function setDeliveryRuns(state: GameState, runs: readonly number[]): ActionResult {
  return act(state, (draft) => {
    if (!draft.deliveryVan) return fail('You don’t have a delivery van.');
    const blocked = runsBlocker(runs);
    if (blocked) return fail(blocked);
    if (runs.length === 0) return fail('The van needs at least one trip.');
    draft.deliveryVan.runs = [...runs].sort((a, b) => a - b);
  });
}

/** Sends a van out on a shift, or parks it (null). A shift has one van: the one that had it before is parked. */
export function assignVan(state: GameState, vanId: Id, shift: VanShift | null): ActionResult {
  return act(state, (draft) => {
    const van = draft.vans.find((v) => v.id === vanId);
    if (!van) return fail('You don’t have this van.');
    if (shift) for (const other of draft.vans) if (other.shift === shift) other.shift = null;
    van.shift = shift;
  });
}
