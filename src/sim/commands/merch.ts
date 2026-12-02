// The gift shop: making items and buying boxes of them (0.21.0, #362; items 0.24.0, #521).

import { GROUP_NAMES, MERCH, MERCH_KINDS, MERCH_NAME_MAX, SEASON, type MerchKind } from '../../config/balance';
import { GROUP_OF, boxPrice, defaultItemName, kindBlocker, kindsOfShow, roomLeft, shopHolds, shops } from '../merchandise';
import { isUnlocked, lockedReason } from '../unlocks';
import { newId, type GameState, type Id, type MerchItem } from '../state';
import { type ActionResult, act, fail, formatEuro, pay } from './core';

const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ').slice(0, MERCH_NAME_MAX);

/** The item of a subject, kind and season, if one was made. */
export const findItem = (state: GameState, kind: MerchKind, subjectId: Id, season: number): MerchItem | undefined =>
  state.merch.items.find((i) => i.kind === kind && i.subject === subjectId && i.season === season);

/** Why an item cannot be made, or null. */
export function createBlocker(state: GameState, kind: MerchKind, subjectId: Id, season: number): string | null {
  if (!isUnlocked(state, 'merchandise')) return lockedReason('merchandise');
  if (!MERCH_KINDS[kind]) return 'There is no such kind of item.';
  if (!Number.isInteger(season) || season < 1) return 'Pick a season.';
  if (kind !== 'seasonTape' && kind !== 'boxSet' && season !== 1) return 'Only tapes have seasons.';
  if (kind === 'boxSet' && (season - 1) % SEASON.boxSet !== 0) return 'A box set holds four seasons: 1–4, 5–8 and so on.';
  if (findItem(state, kind, subjectId, season)) return 'You have made this item already.';
  return kindBlocker(state, kind, subjectId, season);
}

/** Makes an item of a kind for a show, channel or host, and names it (a blank name gets a plain one). A box set's season is its first. */
export function createItem(state: GameState, subjectId: Id, kind: MerchKind, season: number, name: string): ActionResult {
  return act(state, (draft) => {
    const blocked = createBlocker(draft, kind, subjectId, season);
    if (blocked) return fail(blocked);
    const id = newId(draft, 'mi');
    draft.merch.items.push({ id, kind, subject: subjectId, season, name: cleanName(name) || defaultItemName(draft, kind, subjectId, season), units: 0, paid: 0 });
    return id;
  });
}

/** Gives an item another name. */
export function renameItem(state: GameState, itemId: Id, name: string): ActionResult {
  return act(state, (draft) => {
    const item = draft.merch.items.find((i) => i.id === itemId);
    if (!item) return fail('That item doesn’t exist.');
    const clean = cleanName(name);
    if (!clean) return fail('Give the item a name.');
    item.name = clean;
  });
}

/** Takes an item with no goods left off the list. */
export function deleteItem(state: GameState, itemId: Id): ActionResult {
  return act(state, (draft) => {
    const item = draft.merch.items.find((i) => i.id === itemId);
    if (!item) return fail('That item doesn’t exist.');
    if (item.units > 0) return fail('It still has goods: let them sell first.');
    draft.merch.items = draft.merch.items.filter((i) => i.id !== itemId);
  });
}

/** Why boxes of an item cannot be bought, or null. A count is checked as well when given. */
export function buyBlocker(state: GameState, itemId: Id, count = 1): string | null {
  if (!isUnlocked(state, 'merchandise')) return lockedReason('merchandise');
  const item = state.merch.items.find((i) => i.id === itemId);
  if (!item) return 'That item doesn’t exist.';
  if (shops(state).length === 0) return 'Build a gift shop with a till and baskets first.';
  const group = GROUP_OF(item.kind);
  if (shopHolds(state, group) === 0) return `The shop has no piece for ${GROUP_NAMES[group].toLowerCase()} yet.`;
  const reason = kindBlocker(state, item.kind, item.subject, item.season);
  if (reason) return reason;
  if (!Number.isInteger(count) || count < 1) return 'Buy at least one box.';
  if (roomLeft(state, group) < count * MERCH.box) return 'There is no room left on the pieces or in storage: add a piece for it, or a stack of boxes in a storage room.';
  return null;
}

/** Buys boxes of an item: each holds MERCH.box units. They stand in the shop and in storage until they sell. Any whole number of boxes from 1. */
export function buyBoxes(state: GameState, itemId: Id, count: number): ActionResult {
  return act(state, (draft) => {
    if (!Number.isInteger(count) || count < 1) return fail('Buy at least one box.');
    const blocked = buyBlocker(draft, itemId, count);
    if (blocked) return fail(blocked);
    const item = draft.merch.items.find((i) => i.id === itemId)!;
    const cost = boxPrice(draft, item)! * count;
    const paid = pay(draft, cost, 'merchStock');
    if (paid) return fail(`Not enough money (${formatEuro(cost)} needed).`);
    item.units += count * MERCH.box;
    item.paid += cost;
  });
}

/** The kinds a subject can make an item of (for the "New item" list), whether open now or not. */
export function kindsFor(state: GameState, subjectType: 'show' | 'channel' | 'host', subjectId: Id): MerchKind[] {
  if (subjectType === 'channel') return ['mug'];
  if (subjectType === 'host') return ['shirt'];
  const show = state.shows.find((s) => s.id === subjectId);
  return show ? [...kindsOfShow(show)] : [];
}
