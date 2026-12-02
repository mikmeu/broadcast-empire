// Merchandise (0.20.0), a gift shop since 0.21.0, items since 0.24.0: what a station sells from its shows, channels and hosts.
// You make an item (a kind of goods for a show, a channel or a host), name it, and buy it in boxes up front. The boxes stand on the
// pieces of the gift shop (by shelf group) and in the boxes of a storage room, and they sell at the till and by order. What sells
// follows a show's devoted fans and its hype, not just its listeners. The numbers are in MERCH, MERCH_KINDS, MERCH_ERAS,
// MIXTAPE_ERAS and ORDERS in config/balance.ts.

import { MERCH, MERCH_BY_GENRE, MERCH_ERAS, MERCH_GROUPS, MERCH_KINDS, MIXTAPE_ERAS, ORDERS, SEASON, SHIRT_FAME, TAPE_PAY, type MerchGroup, type MerchKind } from '../config/balance';
import { furnitureSpec } from '../config/office';
import { getGenre } from '../config/genres';
import { toCalendarDate } from './calendar';
import { mailLift } from './calls';
import { hasPostRoom, isLicensed } from './content';
import { employeesWithDesk, findRoom, isBroken, isFurnished, sharesWall, type Desks } from './office';
import { onOrders, onTill, salesGrade } from './staff';
import { ownsTech } from './tech';
import { isUnlocked } from './unlocks';
import { addMessage, type Channel, type DayResult, type Employee, type GameState, type Id, type MerchItem, type Show } from './state';

// --- The era, the prices and what a subject can sell ---

/** Whether a show's goods are the player's to sell: a bought title's are not. */
export const sellsMerchandise = (show: Pick<Show, 'genre'>) => !isLicensed(show.genre);

/** The medium of a show's genre. */
const mediumOf = (show: Pick<Show, 'genre'>) => (getGenre(show.genre).medium === 'tv' ? 'tv' : 'radio');

/** The kinds of item a show of this genre can sell (not the channel's mug or the host's shirt); none for a bought title. */
export const kindsOfShow = (show: Pick<Show, 'genre'>): readonly MerchKind[] => (sellsMerchandise(show) ? (MERCH_BY_GENRE[show.genre] ?? []) : []);

/** The tapes a show's medium sells in a year (cassettes, VHS, DVD), or null where there are none yet. */
export function tapeEra(year: number, show: Pick<Show, 'genre'>) {
  const era = [...MERCH_ERAS].reverse().find((e) => e.from <= year) ?? MERCH_ERAS[0]!;
  return era[mediumOf(show)];
}

/** The mixtapes (cassettes, then CDs) of a year. */
export const mixtapeEra = (year: number) => [...MIXTAPE_ERAS].reverse().find((e) => e.from <= year) ?? MIXTAPE_ERAS[0]!;

/** What a unit of a kind costs and sells for in a year, with its name then; null where it does not exist (no TV tapes before 1978). `show` is the show it is for, if it is a show's. */
export function kindTerms(kind: MerchKind, year: number, show?: Pick<Show, 'genre'>): { pay: number; price: number; name: string; demand: number } | null {
  if (kind === 'mixtape') {
    const era = mixtapeEra(year);
    return { pay: era.price * TAPE_PAY, price: era.price, name: era.name, demand: era.demand };
  }
  if (kind === 'seasonTape' || kind === 'boxSet') {
    const era = show ? tapeEra(year, show) : null;
    if (!era) return null;
    const price = kind === 'boxSet' ? era.price * MERCH.boxSetPrice : era.price;
    return { pay: price * TAPE_PAY, price, name: kind === 'boxSet' ? `${era.name} box set` : era.name, demand: era.demand };
  }
  const k = MERCH_KINDS[kind];
  return { pay: k.pay, price: k.price, name: k.name.toLowerCase(), demand: 1 };
}

export const showHype = (show: Pick<Show, 'hype'>) => show.hype ?? MERCH.hype.start;

/** Whole seasons a show has been on the air. */
export const seasonsAired = (show: Pick<Show, 'daysAired'>) => Math.floor((show.daysAired ?? 0) / SEASON.days);

/** The name of a kind for the player, in a year: "CD" once the mixtapes are CDs, "Season tape (VHS tapes)". */
export function kindLabel(kind: MerchKind, year: number, show?: Pick<Show, 'genre'>): string {
  if (kind === 'mixtape') return mixtapeEra(year).name === 'CDs' ? 'CD' : 'Mixtape';
  const terms = kindTerms(kind, year, show);
  if (kind === 'seasonTape') return terms ? `Season tape (${terms.name})` : MERCH_KINDS[kind].name;
  if (kind === 'boxSet') return terms ? `Box set (${terms.name.replace(' box set', '')})` : MERCH_KINDS[kind].name;
  return MERCH_KINDS[kind].name;
}

export const GROUP_OF = (kind: MerchKind): MerchGroup => MERCH_KINDS[kind].group;

// --- Whose an item is ---

/** The show an item is for, if it is a show's. */
export const showOfItem = (state: GameState, item: Pick<MerchItem, 'kind' | 'subject'>): Show | undefined =>
  MERCH_KINDS[item.kind].subject === 'show' ? state.shows.find((s) => s.id === item.subject) : undefined;

export const hostOf = (state: GameState, id: Id): Employee | undefined => state.employees.find((e) => e.id === id && e.role === 'host');
export const channelOf = (state: GameState, id: Id): Channel | undefined => state.channels.find((c) => c.id === id);

/** The name of what an item is for. */
export function subjectName(state: GameState, item: Pick<MerchItem, 'kind' | 'subject'>): string {
  const subject = MERCH_KINDS[item.kind].subject;
  return (subject === 'show' ? state.shows.find((s) => s.id === item.subject)?.name : subject === 'channel' ? channelOf(state, item.subject)?.name : hostOf(state, item.subject)?.name) ?? 'Unknown';
}

/** The name an item gets when you give it none. */
export function defaultItemName(state: GameState, kind: MerchKind, subjectId: Id, season: number): string {
  const subject = MERCH_KINDS[kind].subject;
  const base = subject === 'show' ? state.shows.find((s) => s.id === subjectId)?.name : subject === 'channel' ? channelOf(state, subjectId)?.name : hostOf(state, subjectId)?.name;
  const what = kind === 'seasonTape' ? `season ${season}` : kind === 'boxSet' ? `box set, seasons ${season}–${season + SEASON.boxSet - 1}` : MERCH_KINDS[kind].name.toLowerCase();
  return `${base ?? 'Unknown'}: ${what}`;
}

/** Whether someone works at an audio desk who is an audio engineer: mixtapes open with them. */
export const hasAudioEngineer = (state: GameState) => {
  const desked = employeesWithDesk(state);
  return state.employees.some((e) => e.role === 'engineer' && desked.has(e.id));
};

/** Why a kind of item cannot be made or bought now for a subject and season, or null. Does not look at the shop or the money. */
export function kindBlocker(state: GameState, kind: MerchKind, subjectId: Id, season: number): string | null {
  const type = MERCH_KINDS[kind].subject;
  const year = toCalendarDate(state.day).year;
  if (type === 'channel') return channelOf(state, subjectId) ? null : 'That channel doesn’t exist.';
  if (type === 'host') {
    const host = hostOf(state, subjectId);
    if (!host) return 'That host doesn’t work for you.';
    return host.fame >= SHIRT_FAME ? null : `${host.name}’s shirts open at fame ${SHIRT_FAME}: they are at ${Math.round(host.fame)}.`;
  }
  const show = state.shows.find((s) => s.id === subjectId);
  if (!show) return 'That show doesn’t exist.';
  if (!sellsMerchandise(show)) return 'The rights to a bought title are not yours: it sells no merchandise.';
  if (!kindsOfShow(show).includes(kind)) return `“${show.name}” sells no ${MERCH_KINDS[kind].name.toLowerCase()}s.`;
  if (kind === 'mixtape' && !hasAudioEngineer(state)) return 'Mixtapes open when an audio engineer works at an audio desk.';
  if (kind === 'seasonTape' || kind === 'boxSet') {
    if (!kindTerms(kind, year, show)) return 'There are no tapes of TV shows yet: the first come in 1978.';
    const needed = (kind === 'boxSet' ? season + SEASON.boxSet - 1 : season) * SEASON.days;
    const left = needed - (show.daysAired ?? 0);
    if (left > 0) return kind === 'boxSet' ? `A box set needs four finished seasons: ${left} days to go.` : `Opens after ${season === 1 ? '3 months' : `${season} seasons`} on the air: ${left} days to go.`;
  }
  return null;
}

/** What it costs to buy a box of an item now, or null if there is none. */
export function boxPrice(state: GameState, item: Pick<MerchItem, 'kind' | 'subject'>): number | null {
  const terms = kindTerms(item.kind, toCalendarDate(state.day).year, showOfItem(state, item));
  return terms ? terms.pay * MERCH.box : null;
}

/** What an item sells for a unit now, or null if it cannot. */
export const unitPrice = (state: GameState, item: Pick<MerchItem, 'kind' | 'subject'>): number | null =>
  kindTerms(item.kind, toCalendarDate(state.day).year, showOfItem(state, item))?.price ?? null;

// --- The shop: what it holds, and who works in it ---

/** The gift shops with everything on their checklist. */
export const shops = (state: GameState) => state.rooms.filter((r) => r.type === 'giftShop' && isFurnished(r));

/** Units of a shelf group the pieces of the shops can hold on show; pieces that are broken hold nothing. */
export function shopHolds(state: GameState, group: MerchGroup): number {
  return shops(state).reduce((sum, r) => sum + r.furniture.reduce((n, f) => {
    const holds = furnitureSpec(f.type).holds;
    return holds && holds.group === group && !isBroken(f) ? n + holds.units : n;
  }, 0), 0);
}

/** Units the boxes in the storage rooms keep, besides what the shop floor holds. */
export function storageHolds(state: GameState): number {
  return state.rooms.filter((r) => r.type === 'storageRoom' && isFurnished(r)).reduce((sum, r) => sum + r.furniture.reduce((n, f) => {
    const holds = furnitureSpec(f.type).holds;
    return holds && holds.group === 'any' && !isBroken(f) ? n + holds.units : n;
  }, 0), 0);
}

/** Units of a shelf group in stock, for all the items. */
export const stockOf = (state: GameState, group: MerchGroup) => state.merch.items.reduce((sum, i) => (GROUP_OF(i.kind) === group ? sum + i.units : sum), 0);

/** Units of a group on show: the stock, up to what the pieces of the shop hold. The rest is in storage. */
export const onShow = (state: GameState, group: MerchGroup) => Math.min(stockOf(state, group), shopHolds(state, group));

/** Units in storage: the stock that does not fit on the pieces. */
export const inStorage = (state: GameState) => MERCH_GROUPS.reduce((sum, group) => sum + Math.max(0, stockOf(state, group) - shopHolds(state, group)), 0);

/** How many units a group has room for on top of what it has: its pieces, and the storage that is left. */
export function roomLeft(state: GameState, group: MerchGroup): number {
  const shelf = Math.max(0, shopHolds(state, group) - stockOf(state, group));
  const spare = Math.max(0, storageHolds(state) - inStorage(state));
  return shelf + (shopHolds(state, group) > 0 ? spare : 0);
}

/** Salespeople on the till who have a place at a till of a shop that works. */
export const tillStaff = (state: GameState, desked: Desks) => state.employees.filter((e) => onTill(e) && desked.has(e.id));

/** Whether the shop has goods but cannot sell them: nobody is at a till, or nothing stands on the shop floor (the dot on the Merchandise tab). */
export const merchandiseStuck = (state: GameState, desked: Desks) =>
  isUnlocked(state, 'merchandise') && shops(state).length > 0 && state.merch.items.some((i) => i.units > 0) && (tillStaff(state, desked).length === 0 || MERCH_GROUPS.every((g) => onShow(state, g) === 0));

/** Why orders cannot be taken yet, or null: Phone-in lines, a post room, a gift shop. */
export function ordersBlocker(state: GameState): string | null {
  if (!ownsTech(state, 'phoneIns')) return 'Orders open with Phone-in lines (research).';
  if (!hasPostRoom(state)) return 'Orders come by post: build a post room with a sorting case.';
  if (shops(state).length === 0) return 'Orders need a gift shop.';
  return null;
}

/** Whether the storage room a hand truck stands in shares a wall with a gift shop that works. */
export function storageNextToShop(state: GameState, roomId: string): boolean {
  const room = findRoom(state, roomId);
  return room !== undefined && shops(state).some((shop) => sharesWall(room, shop));
}

/** Why a person on orders cannot pack today, or null. */
export function packingBlocker(state: GameState, employeeId: string, desked: Desks): string | null {
  const desk = desked.get(employeeId);
  if (!desk) return 'No hand truck in a storage room';
  const general = ordersBlocker(state);
  if (general) return general;
  return storageNextToShop(state, desk.roomId) ? null : 'The storage room is not next to the gift shop';
}

/** Orders a person on orders handles a week, and the share of the money that comes back, by grade. */
export function ordersBand(grade: number) {
  return ORDERS.bands.reduce((best, band) => (grade >= band.from ? band : best), ORDERS.bands[0]!);
}

/** Whether the orders double: the Internet and a server rack that works. */
export const ordersDoubled = (state: GameState) =>
  ownsTech(state, 'internet') && state.rooms.some((r) => r.type === 'library' && r.furniture.some((f) => f.type === 'serverRack' && !isBroken(f)));

/** The people who pack orders today, with their orders a day and refund share. */
export function orderPackers(state: GameState, desked: Desks): { id: string; units: number; refund: number }[] {
  const factor = (ordersDoubled(state) ? ORDERS.internetFactor : 1) * (1 + mailLift(state.lastDay?.calls));
  return state.employees
    .filter((e) => onOrders(e) && packingBlocker(state, e.id, desked) === null)
    .map((e) => {
      const band = ordersBand(salesGrade(state, e, desked));
      return { id: e.id, units: ((band.perWeek * ORDERS.units) / 7) * factor, refund: band.refund };
    });
}

/** Units a day the tills can sell: each person at a till sells MERCH.tillUnits scaled by their grade. */
export const tillCapacity = (state: GameState, desked: Desks) => tillStaff(state, desked).reduce((sum, e) => sum + (MERCH.tillUnits * salesGrade(state, e, desked)) / 100, 0);

// --- What an item sells ---

/** The part of the demand that walks in: more with audience seating in the show's studio. A channel's or a host's goods have no studio: the base share. */
function walkInShare(state: GameState, show: Show | undefined): number {
  const room = show?.studioId ? state.rooms.find((r) => r.roomId === show.studioId) : undefined;
  const blocks = Math.min(MERCH.maxSeating, room?.furniture.filter((f) => f.type === 'audienceSeating').length ?? 0);
  return Math.min(1, MERCH.walkIn + blocks * MERCH.seatingWalkIn);
}

/** The listeners term of the demand: the square root of the listeners, capped, with a floor so a subject off the air still sells a little. */
export const listenersFactor = (listeners: number) => Math.max(MERCH.listeners.floor, Math.sqrt(Math.min(MERCH.listeners.cap, listeners) / MERCH.listeners.per));

/** The listeners a show had yesterday: its best slot. */
export function showListenersOn(result: DayResult | null | undefined, showId: string): number {
  return Math.max(0, ...(result?.channels ?? []).filter((c) => c.isPlayer).flatMap((c) => c.slots).filter((s) => s.showId === showId && !s.titleId).map((s) => s.listeners));
}

/** The listeners a subject of an item had in a day: a show's best slot, a channel's best slot, a host's best show. */
export function subjectListeners(state: GameState, result: DayResult | null | undefined, item: Pick<MerchItem, 'kind' | 'subject'>): number {
  const type = MERCH_KINDS[item.kind].subject;
  if (type === 'show') return showListenersOn(result, item.subject);
  if (type === 'channel') return Math.max(0, ...(result?.channels ?? []).filter((c) => c.channelId === item.subject).flatMap((c) => c.slots.map((s) => s.listeners)));
  const shows = state.shows.filter((s) => s.hostId === item.subject).map((s) => s.id);
  return Math.max(0, ...shows.map((id) => showListenersOn(result, id)));
}

/** The average reputation of a channel across its regions, 0–1. */
export function channelReputation(channel: Pick<Channel, 'reputation'>): number {
  const values = Object.values(channel.reputation).filter((v): v is number => typeof v === 'number');
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * Units a day that the fans of a subject want of a kind, before the shop and its staff limit them, and before a show's season tapes share it.
 * A show: fans × devotion × hype. A channel's mug: its reputation takes the place of fans, with devotion `mugDevotion` and neutral hype. A host's
 * shirt: fame / 100 in place of fans (and nothing below `SHIRT_FAME`).
 */
export function kindDemand(state: GameState, kind: MerchKind, subjectId: Id, year: number, listeners: number): number {
  const type = MERCH_KINDS[kind].subject;
  const k = MERCH_KINDS[kind];
  if (type === 'channel') {
    const channel = channelOf(state, subjectId);
    return channel ? MERCH.base * channelReputation(channel) * MERCH.mugDevotion * (0.5 + MERCH.neutralHype) * listenersFactor(listeners) * k.fit : 0;
  }
  if (type === 'host') {
    const host = hostOf(state, subjectId);
    return host && host.fame >= SHIRT_FAME ? MERCH.base * (host.fame / 100) * MERCH.devotionOther * (0.5 + MERCH.neutralHype) * listenersFactor(listeners) * k.fit : 0;
  }
  const show = state.shows.find((s) => s.id === subjectId);
  if (!show || !kindsOfShow(show).includes(kind)) return 0;
  const terms = kindTerms(kind, year, show);
  if (!terms) return 0;
  const devotion = MERCH.devotion[show.genre] ?? MERCH.devotionOther;
  const fit = show.genre === 'kids' && k.kidsFit !== undefined ? k.kidsFit : k.fit;
  return MERCH.base * (show.fans ?? 0) * devotion * (0.5 + showHype(show)) * listenersFactor(listeners) * fit * terms.demand;
}

/** The items that share one demand: the season tapes of a show, or its box sets. Others stand alone. */
const pooled = (kind: MerchKind) => kind === 'seasonTape' || kind === 'boxSet';

/**
 * The share of its kind's demand an item gets: the newest season counts fully and each older one `MERCH.olderSeason` of the next, among the
 * items of the show with goods, so more seasons add choice and no extra income. An item with no goods gets what it would get with some.
 */
function seasonShare(state: GameState, item: MerchItem): number {
  if (!pooled(item.kind)) return 1;
  const peers = state.merch.items.filter((i) => i.subject === item.subject && i.kind === item.kind && (i.units > 0 || i.id === item.id)).sort((a, b) => b.season - a.season);
  const weight = (index: number) => MERCH.olderSeason ** index;
  const total = peers.reduce((sum, _, index) => sum + weight(index), 0);
  const index = peers.findIndex((i) => i.id === item.id);
  return index < 0 || total <= 0 ? 0 : weight(index) / total;
}

/** Units a day the fans want of an item: from the listeners of a day. */
export function demandFor(state: GameState, item: MerchItem, year: number, listeners: number): number {
  return kindDemand(state, item.kind, item.subject, year, listeners) * seasonShare(state, item);
}

/** Units a week the fans want of an item, for the tab: from yesterday's listeners. */
export function weeklyDemand(state: GameState, item: MerchItem): number {
  return 7 * demandFor(state, item, toCalendarDate(state.day).year, subjectListeners(state, state.lastDay, item));
}

/** The slots of the player's channels that aired a show of their own today. */
function ownSlots(draft: GameState, result: DayResult) {
  return result.channels
    .filter((c) => c.isPlayer)
    .flatMap((c) => c.slots)
    .flatMap((slot) => {
      const show = slot.showId && !slot.titleId ? draft.shows.find((s) => s.id === slot.showId) : undefined;
      return show ? [{ show, slot }] : [];
    });
}

// --- Fans and hype ---

/** Daily: a show that aired moves its fans towards its quality; one off the air loses them slowly. The hype fades, and a good run and a campaign lift it. A day on the air counts towards a season. */
export function growFans(draft: GameState, result: DayResult): void {
  const aired = new Map<string, number>();
  for (const { show, slot } of ownSlots(draft, result)) aired.set(show.id, Math.max(aired.get(show.id) ?? 0, Math.min(1, slot.quality)));
  for (const show of draft.shows) {
    const quality = aired.get(show.id);
    const fans = show.fans ?? 0;
    const hype = showHype(show);
    const campaign = draft.campaigns.some((c) => c.targetId === show.id) ? MERCH.hype.campaign : 0;
    if (quality === undefined) {
      show.hype = Math.max(0, hype * (1 - MERCH.hype.fadeOffAir));
      show.fans = Math.max(0, fans - MERCH.fade);
    } else {
      show.hype = Math.min(1, Math.max(0, hype + (quality * MERCH.hype.rest - hype) * MERCH.hype.fade + Math.max(0, quality - fans) * MERCH.hype.gain + campaign));
      show.fans = fans + (quality - fans) * MERCH.grow;
      show.daysAired = (show.daysAired ?? 0) + 1;
    }
  }
}

/** Fans an award brings a show of the player's, and hype. */
export function awardFans(draft: GameState, showId: string | null, kind: keyof typeof MERCH.awardFans): void {
  const show = draft.shows.find((s) => s.id === showId);
  if (!show) return;
  show.fans = Math.min(1, (show.fans ?? 0) + MERCH.awardFans[kind]);
  show.hype = Math.min(1, showHype(show) + MERCH.hype.award[kind]);
}

// --- Selling ---

/** Takes units out of an item; the money they cost goes with them. */
function takeFromStock(item: MerchItem, units: number): void {
  const taken = Math.min(units, item.units);
  item.paid -= item.units > 0 ? (item.paid * taken) / item.units : 0;
  item.units -= taken;
  if (item.units <= 0.0001) {
    item.units = 0;
    item.paid = 0;
  }
}

/**
 * Daily: the gift shop sells what the fans of each item want, from the stock of that item. At the till: at most what is on show of its
 * shelf group × MERCH.turnover, at most what the people at the tills can ring up. By order: from all the stock, at most what the people
 * packing orders handle, less the refunds. No shop, no sales, and nothing here draws from the random stream.
 * A game in its days of grace after the 0.21.0 update keeps the old daily share until then.
 */
export function sellMerchandise(draft: GameState, result: DayResult, desked: Desks): void {
  if ((draft.merchGraceUntil ?? -1) > draft.day) {
    sellOldShare(draft, result, desked);
    return;
  }
  if (!isUnlocked(draft, 'merchandise') || shops(draft).length === 0) return;
  const year = toCalendarDate(draft.day).year;
  const sellingShows = new Set<string>();
  let tillLeft = tillCapacity(draft, desked);
  const packers = orderPackers(draft, desked);
  let ordersLeft = packers.reduce((sum, p) => sum + p.units, 0);
  const refund = ordersLeft > 0 ? packers.reduce((sum, p) => sum + p.units * p.refund, 0) / ordersLeft : 0;
  let total = 0;
  const units: Record<string, number> = {};
  for (const group of MERCH_GROUPS) {
    const rows = draft.merch.items
      .filter((i) => i.units > 0 && GROUP_OF(i.kind) === group)
      .map((item) => {
        const demand = demandFor(draft, item, year, subjectListeners(draft, result, item));
        const walk = walkInShare(draft, showOfItem(draft, item));
        return { item, walk: demand * walk, order: demand * (1 - walk) };
      });
    if (rows.length === 0) continue;
    const walkDemand = rows.reduce((s, r) => s + r.walk, 0);
    const floor = onShow(draft, group) * MERCH.turnover;
    const walkSold = Math.min(walkDemand, floor, tillLeft);
    tillLeft -= walkSold;
    const orderDemand = rows.reduce((s, r) => s + r.order, 0);
    const orderSold = ordersLeft > 0 ? Math.min(orderDemand, ordersLeft) : 0;
    ordersLeft -= orderSold;
    for (const r of rows) {
      const price = unitPrice(draft, r.item);
      if (price === null) continue;
      const wanted = (walkDemand > 0 ? (walkSold * r.walk) / walkDemand : 0) + (orderDemand > 0 ? (orderSold * r.order) / orderDemand : 0);
      const sold = Math.min(r.item.units, wanted);
      if (sold <= 0) continue;
      const orderPart = orderDemand > 0 ? Math.min(sold, (orderSold * r.order) / orderDemand) : 0;
      const money = price * (sold - orderPart * refund);
      takeFromStock(r.item, sold);
      total += money;
      units[r.item.id] = (units[r.item.id] ?? 0) + sold;
      if (showOfItem(draft, r.item)) sellingShows.add(r.item.subject);
    }
  }
  if (total <= 0) return;
  draft.money += total;
  draft.ledger.revenue += total;
  draft.ledger.merchandise += total;
  result.merchandise = (result.merchandise ?? 0) + total;
  result.merchUnits = units;
  for (const id of sellingShows) {
    const show = draft.shows.find((s) => s.id === id);
    if (show && !show.sells) {
      show.sells = true;
      addMessage(draft, 'good', `Merchandise from “${show.name}” is selling in the gift shop.`, 'routine', undefined, undefined, 'salesReports');
    }
  }
}

// --- Games from before the shop: the old daily share, for the days of grace ---

const oldShare = (show: Pick<Show, 'genre'>) => (isLicensed(show.genre) ? 0 : (MERCH.oldShare.genre[show.genre] ?? MERCH.oldShare.medium[getGenre(show.genre).medium] ?? 0));
const oldCurve = (quality: number) => Math.max(0, Math.min(1, (quality - MERCH.oldShare.minQuality) / (1 - MERCH.oldShare.minQuality)));

/** What the old daily share would pay for a day: of each own show's slot revenue, by its fans and quality. For measuring (npm run simulate) as well as the days of grace. */
export function oldShareToday(state: GameState, result: DayResult): number {
  const mail = 1 + mailLift(result.calls);
  let total = 0;
  for (const { show, slot } of ownSlots(state, result)) {
    const amount = slot.revenue * oldShare(show) * oldCurve(slot.quality) * (show.fans ?? 0) * mail;
    if (amount > 0) total += amount;
  }
  return total;
}

function sellOldShare(draft: GameState, result: DayResult, desked: Desks): void {
  if (!draft.employees.some((e) => e.role === 'sales' && desked.has(e.id))) return;
  const total = oldShareToday(draft, result);
  if (total <= 0) return;
  draft.money += total;
  draft.ledger.revenue += total;
  draft.ledger.merchandise += total;
  result.merchandise = (result.merchandise ?? 0) + total;
}
