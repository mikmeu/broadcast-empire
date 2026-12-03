// The gift shop: making items and buying boxes of them (0.21.0, #362; items 0.24.0, #521).

import { GROUP_NAMES, MERCH, MERCH_KINDS, MERCH_NAME_MAX, SEASON, type MerchKind } from '../../config/balance';
import { GROUP_OF, boxPrice, defaultItemName, fairUnitPrice, groupHolds, highestPrice, kindBlocker, kindsOfShow, roomLeft, shelfPieces, shopHolds, shops } from '../merchandise';
import { hasGoodsOnTheWay } from '../deliveries';
import { takeOffShelves } from '../merchClear';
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
    draft.merch.items.push({ id, kind, subject: subjectId, season, name: cleanName(name) || defaultItemName(draft, kind, subjectId, season), units: 0, paid: 0, sold: [] });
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
    if (hasGoodsOnTheWay(draft, item)) return fail('Goods of it are still on their way: let them arrive and sell first.');
    draft.merch.items = draft.merch.items.filter((i) => i.id !== itemId);
    takeOffShelves(draft, [itemId]);
  });
}

/** Why a piece cannot hold an item, or null: it must stand in a gift shop and belong to the item's shelf group. */
export function placeBlocker(state: GameState, itemId: Id, furnitureId: Id): string | null {
  const item = state.merch.items.find((i) => i.id === itemId);
  if (!item) return 'That item doesn’t exist.';
  const piece = shelfPieces(state).find((p) => p.piece.id === furnitureId);
  if (!piece) return 'That piece is not in a gift shop.';
  if (piece.group !== GROUP_OF(item.kind)) return `${piece.label} holds ${GROUP_NAMES[piece.group].toLowerCase()}, not ${GROUP_NAMES[GROUP_OF(item.kind)].toLowerCase()}.`;
  return null;
}

/** Puts an item on a piece of the gift shop. A piece holds one item: what stood on it goes back to storage. An item can stand on several pieces. */
export function placeItem(state: GameState, itemId: Id, furnitureId: Id): ActionResult {
  return act(state, (draft) => {
    const blocked = placeBlocker(draft, itemId, furnitureId);
    if (blocked) return fail(blocked);
    shelfPieces(draft).find((p) => p.piece.id === furnitureId)!.piece.goods = itemId;
  });
}

/** Takes what stands on a piece of the gift shop off it: the goods go to storage. */
export function clearShelf(state: GameState, furnitureId: Id): ActionResult {
  return act(state, (draft) => {
    const piece = shelfPieces(draft).find((p) => p.piece.id === furnitureId);
    if (!piece) return fail('That piece is not in a gift shop.');
    delete piece.piece.goods;
  });
}

/** Why a price cannot be set, or null: in whole steps of MERCH.price.step, from its lowest up to MERCH.price.maxTimes the fair price. */
export function priceBlocker(state: GameState, itemId: Id, price: number): string | null {
  const item = state.merch.items.find((i) => i.id === itemId);
  if (!item) return 'That item doesn’t exist.';
  const fair = fairUnitPrice(state, item);
  if (fair === null) return 'This item cannot be sold yet.';
  const { min, step } = MERCH.price;
  if (!Number.isFinite(price) || price < min) return `The lowest price is ${formatEuro(min)}.`;
  if (price > highestPrice(fair)) return `The highest price is ${formatEuro(highestPrice(fair))}.`;
  if (Math.abs(price / step - Math.round(price / step)) > 1e-9) return `Prices go in steps of ${formatEuro(step)}.`;
  return null;
}

/** Sets the price of a unit of an item; null goes back to the fair price of the era. Free, and it works at once. */
export function setItemPrice(state: GameState, itemId: Id, price: number | null): ActionResult {
  return act(state, (draft) => {
    const item = draft.merch.items.find((i) => i.id === itemId);
    if (!item) return fail('That item doesn’t exist.');
    if (price === null) {
      delete item.price;
      return;
    }
    const blocked = priceBlocker(draft, itemId, price);
    if (blocked) return fail(blocked);
    item.price = price;
  });
}

/** Why boxes of an item cannot be bought, or null. A count is checked as well when given. */
export function buyBlocker(state: GameState, itemId: Id, count = 1): string | null {
  if (!isUnlocked(state, 'merchandise')) return lockedReason('merchandise');
  const item = state.merch.items.find((i) => i.id === itemId);
  if (!item) return 'That item doesn’t exist.';
  if (shops(state).length === 0) return 'Build a gift shop with a till and baskets first.';
  const group = GROUP_OF(item.kind);
  if (groupHolds(state, group) === 0) return `The shop has no piece for ${GROUP_NAMES[group].toLowerCase()} yet.`;
  const reason = kindBlocker(state, item.kind, item.subject, item.season);
  if (reason) return reason;
  if (!Number.isInteger(count) || count < 1) return 'Buy at least one box.';
  if (roomLeft(state, item) < count * MERCH.box) {
    return shopHolds(state, item) === 0
      ? 'It stands on no shelf and there is no room in storage: put it on a shelf, or add a stack of boxes in a storage room.'
      : 'There is no room left on its shelves or in storage: put it on another piece, or add a stack of boxes in a storage room.';
  }
  return null;
}

/** Buys boxes of an item: each holds MERCH.box units. They come on a van the next day, and the post room sorts them into storage. Any whole number of boxes from 1. */
export function buyBoxes(state: GameState, itemId: Id, count: number): ActionResult {
  return act(state, (draft) => {
    const refused = orderBoxes(draft, itemId, count);
    if (refused) return fail(refused);
  });
}

/**
 * Buys the boxes, with the checks, the price and the van of the button (0.24.0, #511: the Sales manager buys through it too). Returns what
 * the order cost, or why it was not placed.
 */
export function orderBoxes(draft: GameState, itemId: Id, count: number): string | null {
  if (!Number.isInteger(count) || count < 1) return 'Buy at least one box.';
  const blocked = buyBlocker(draft, itemId, count);
  if (blocked) return blocked;
  const item = draft.merch.items.find((i) => i.id === itemId)!;
  const cost = boxPrice(draft, item)! * count;
  const paid = pay(draft, cost, 'merchStock');
  if (paid) return `Not enough money (${formatEuro(cost)} needed).`;
  // The boxes come on a van of the next day and the post room sorts them into storage (0.24.0, #523).
  const lots = draft.merch.deliveries.ordered;
  const same = lots.find((l) => l.item === itemId && l.day === draft.day);
  if (same) {
    same.units += count * MERCH.box;
    same.paid += cost;
  } else lots.push({ item: itemId, units: count * MERCH.box, paid: cost, day: draft.day });
  return null;
}

/** Sets when the Sales manager buys boxes of an item again, or null to switch it off (0.24.0, #511). */
export function setRestock(state: GameState, itemId: Id, restock: { under: number; boxes: number } | null): ActionResult {
  return act(state, (draft) => {
    const item = draft.merch.items.find((i) => i.id === itemId);
    if (!item) return fail('That item doesn’t exist.');
    if (restock === null) {
      delete item.restock;
      return;
    }
    if (!Number.isInteger(restock.under) || restock.under < 1) return fail('Buy again when there are at least 1 unit left.');
    if (!Number.isInteger(restock.boxes) || restock.boxes < 1) return fail('Buy at least one box.');
    item.restock = { under: restock.under, boxes: restock.boxes };
  });
}

/** The kinds a subject can make an item of (for the "New item" list), whether open now or not. */
export function kindsFor(state: GameState, subjectType: 'show' | 'channel' | 'host', subjectId: Id): MerchKind[] {
  if (subjectType === 'channel') return ['mug'];
  if (subjectType === 'host') return ['shirt'];
  const show = state.shows.find((s) => s.id === subjectId);
  return show ? [...kindsOfShow(show)] : [];
}
