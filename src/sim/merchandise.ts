// Merchandise (0.20.0), a gift shop since 0.21.0, items since 0.24.0: what a station sells from its shows, channels and hosts.
// You make an item (a kind of goods for a show, a channel or a host), name it, and buy it in boxes up front. The boxes stand on the
// pieces of the gift shop (by shelf group) and in the boxes of a storage room, and they sell at the till and by order. What sells
// follows a show's devoted fans and its hype, not just its listeners. The numbers are in MERCH, MERCH_KINDS, MERCH_ERAS,
// MIXTAPE_ERAS and ORDERS in config/balance.ts.

import { MERCH, isRecorded, MERCH_BY_GENRE, MERCH_ERAS, MERCH_KINDS, MIXTAPE_ERAS, ORDERS, SEASON, SHIRT_FAME, TAPE_PAY, type MerchGroup, type MerchKind } from '../config/balance';
import { furnitureSpec } from '../config/office';
import { getGenre } from '../config/genres';
import { orderFactor, walkInFactor, weekChristmasFactor } from './busySpells';
import { toCalendarDate } from './calendar';
import { mailLift, requestFanLift } from './calls';
import { hasPostRoom, isLicensed } from './content';
import { employeesWithDesk, findRoom, isBroken, isFurnished, sharesWall, type Desks } from './office';
import { addParcel, deliveriesStuck, onTheWay, pileLeft } from './deliveries';
import { onOrders, onTill, salesGrade } from './staff';
import { ownsTech } from './tech';
import { isUnlocked } from './unlocks';
import { addMessage, logSale, type Channel, type DayResult, type Employee, type Furniture, type GameState, type Id, type MerchItem, type RentedRoom, type Show } from './state';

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
export const seasonsAired = (show: Pick<Show, 'episodesAired'>) => Math.floor((show.episodesAired ?? 0) / SEASON.episodes);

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
    const needed = (kind === 'boxSet' ? season + SEASON.boxSet - 1 : season) * SEASON.episodes;
    const left = needed - (show.episodesAired ?? 0);
    if (left > 0) return kind === 'boxSet' ? `A box set needs four finished seasons: ${left} new episodes to go.` : `Opens after ${season === 1 ? `${SEASON.episodes} new episodes` : `${season} seasons`}: ${left} new episodes to go.`;
  }
  return null;
}

/** What it costs to buy a box of an item now, or null if there is none. */
export function boxPrice(state: GameState, item: Pick<MerchItem, 'kind' | 'subject'>): number | null {
  const terms = kindTerms(item.kind, toCalendarDate(state.day).year, showOfItem(state, item));
  return terms ? terms.pay * MERCH.box : null;
}

/** The fair price of a unit now, or null if the item cannot sell (no tapes yet): what it sells for when you set no price. */
export const fairUnitPrice = (state: GameState, item: Pick<MerchItem, 'kind' | 'subject'>): number | null =>
  kindTerms(item.kind, toCalendarDate(state.day).year, showOfItem(state, item))?.price ?? null;

/** What an item sells for a unit now: the price you set, else the fair price; null if it cannot sell. */
export function unitPrice(state: GameState, item: Pick<MerchItem, 'kind' | 'subject' | 'price'>): number | null {
  const fair = fairUnitPrice(state, item);
  return fair === null ? null : item.price ?? fair;
}

/** How much of the demand a price keeps: 1 at the fair price, falling in a straight line to 0 at MERCH.price.spread above and below it. */
export const merchPriceFactor = (price: number, fair: number): number => (fair <= 0 ? 0 : Math.max(0, 1 - Math.abs(price / fair - 1) / MERCH.price.spread));

/** Whether a price is far enough off the fair one to tell the player: too dear or too cheap. */
export const priceVerdict = (price: number, fair: number): 'dear' | 'cheap' | null =>
  fair <= 0 ? null : price / fair - 1 >= MERCH.price.warn ? 'dear' : 1 - price / fair >= MERCH.price.warn ? 'cheap' : null;

/** The price you can set at most: MERCH.price.maxTimes the fair price, in steps. */
export const highestPrice = (fair: number): number => Math.floor((fair * MERCH.price.maxTimes) / MERCH.price.step) * MERCH.price.step;

/** The part of an item's demand its price keeps now. */
function priceKept(state: GameState, item: Pick<MerchItem, 'kind' | 'subject' | 'price'>): number {
  const fair = fairUnitPrice(state, item);
  return fair === null ? 0 : merchPriceFactor(item.price ?? fair, fair);
}

// --- The shop: what it holds, and who works in it ---

/** The gift shops with everything on their checklist. */
export const shops = (state: GameState) => state.rooms.filter((r) => r.type === 'giftShop' && isFurnished(r));

/** A piece of a gift shop that holds goods, with its place in the list the player picks from: "Tape shelf 2". */
export interface ShelfPiece { piece: Furniture; room: RentedRoom; group: MerchGroup; units: number; number: number; label: string }

/** The pieces that hold goods in the gift shops, in the order of the rooms and then the furniture, each numbered among the pieces of its type. */
export function shelfPieces(state: GameState): ShelfPiece[] {
  const counts = new Map<string, number>();
  return state.rooms.filter((r) => r.type === 'giftShop').flatMap((room) => room.furniture.flatMap((piece) => {
    const spec = furnitureSpec(piece.type);
    if (!spec.holds || spec.holds.group === 'any') return [];
    const number = (counts.get(piece.type) ?? 0) + 1;
    counts.set(piece.type, number);
    return [{ piece, room, group: spec.holds.group, units: spec.holds.units, number, label: `${spec.name} ${number}` }];
  }));
}

/** Units of a shelf group the pieces of the shops can hold on show, whatever stands on them; pieces that are broken hold nothing. */
export function groupHolds(state: GameState, group: MerchGroup): number {
  return shops(state).reduce((sum, r) => sum + r.furniture.reduce((n, f) => {
    const holds = furnitureSpec(f.type).holds;
    return holds && holds.group === group && !isBroken(f) ? n + holds.units : n;
  }, 0), 0);
}

/** Units the pieces of the shops that hold an item can show of it; pieces that are broken hold nothing. */
export function shopHolds(state: GameState, item: Pick<MerchItem, 'id' | 'kind'>): number {
  return shops(state).reduce((sum, r) => sum + r.furniture.reduce((n, f) => {
    const holds = furnitureSpec(f.type).holds;
    return f.goods === item.id && holds && holds.group === GROUP_OF(item.kind) && !isBroken(f) ? n + holds.units : n;
  }, 0), 0);
}

/** Units the boxes in the storage rooms keep, besides what the shop floor holds. */
export function storageHolds(state: GameState): number {
  return state.rooms.filter((r) => r.type === 'storageRoom' && isFurnished(r)).reduce((sum, r) => sum + r.furniture.reduce((n, f) => {
    const holds = furnitureSpec(f.type).holds;
    return holds && holds.group === 'any' && !isBroken(f) ? n + holds.units : n;
  }, 0), 0);
}

/** Units of an item on show: its stock, up to what its own pieces hold. The rest is in storage. */
export const onShow = (state: GameState, item: MerchItem) => Math.min(item.units, shopHolds(state, item));

/** Units of a shelf group on show, for all its items. */
export const groupOnShow = (state: GameState, group: MerchGroup) => state.merch.items.reduce((sum, i) => (GROUP_OF(i.kind) === group ? sum + onShow(state, i) : sum), 0);

/** Units in storage: the stock that does not fit on the pieces of its item, or that stands on no piece. */
export const inStorage = (state: GameState) => state.merch.items.reduce((sum, i) => sum + Math.max(0, i.units - shopHolds(state, i)), 0);

/** Units an item claims: what the house holds and what is on its way to it. Goods on their way have a place kept for them. */
const claimed = (state: GameState, item: MerchItem) => item.units + onTheWay(state, item.id);

/** Units of storage claimed: the goods, and those on their way, that do not fit on the pieces of their item. */
const storageClaimed = (state: GameState) => state.merch.items.reduce((sum, i) => sum + Math.max(0, claimed(state, i) - shopHolds(state, i)), 0);

/** How many units an item has room for on top of what it has and what is on its way: its own pieces, and the storage that is left (if the shop has a piece for its group). */
export function roomLeft(state: GameState, item: MerchItem): number {
  const shelf = Math.max(0, shopHolds(state, item) - claimed(state, item));
  const spare = Math.max(0, storageHolds(state) - storageClaimed(state));
  return shelf + (groupHolds(state, GROUP_OF(item.kind)) > 0 ? spare : 0);
}

/** Units an item sold in the last 7 days. */
export const soldThisWeek = (item: Pick<MerchItem, 'sold'>) => (item.sold ?? []).reduce((a, b) => a + b, 0);

/** Salespeople on the till who have a place at a till of a shop that works. */
export const tillStaff = (state: GameState, desked: Desks) => state.employees.filter((e) => onTill(e) && desked.has(e.id));

/**
 * Whether the shop has goods but cannot sell them well: nobody is at a till, goods stand on no shelf, or an item's price is so far off that
 * nobody wants it, or goods wait in the post room for days (the dot on the Merchandise tab).
 */
export const merchandiseStuck = (state: GameState, desked: Desks) => {
  if (!isUnlocked(state, 'merchandise') || shops(state).length === 0) return false;
  if (deliveriesStuck(state)) return true;
  const stocked = state.merch.items.filter((i) => i.units > 0);
  return stocked.length > 0 && (tillStaff(state, desked).length === 0 || stocked.some((i) => shopHolds(state, i) === 0 || priceKept(state, i) === 0));
};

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
  return kindDemand(state, item.kind, item.subject, year, listeners) * seasonShare(state, item) * priceKept(state, item);
}

/** Units a week the fans want of an item, for the tab: from yesterday's listeners, with the Christmas spell of the coming 7 days (events are too short to count). */
export function weeklyDemand(state: GameState, item: MerchItem): number {
  return 7 * weekChristmasFactor(state.day) * demandFor(state, item, toCalendarDate(state.day).year, subjectListeners(state, state.lastDay, item));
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
      // A hit list whose requests are answered wins its fans faster (0.25.0, #585).
      const lift = show.genre === 'hitList' ? requestFanLift(result.calls) : 1;
      show.fans = fans + (quality - fans) * Math.min(1, MERCH.grow * lift);
      // A live show counts each day on the air; a recorded show counts its new episodes as they leave the can (takeEpisodes, #592).
      if (!isRecorded(show.genre)) show.episodesAired = (show.episodesAired ?? 0) + 1;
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
export function sellMerchandise(draft: GameState, result: DayResult, desked: Desks, digest = false): void {
  if ((draft.merchGraceUntil ?? -1) > draft.day) {
    sellOldShare(draft, result, desked);
    return;
  }
  if (!isUnlocked(draft, 'merchandise') || shops(draft).length === 0) return;
  const year = toCalendarDate(draft.day).year;
  const sellingShows = new Set<string>();
  const tillLeft = tillCapacity(draft, desked);
  const packers = orderPackers(draft, desked);
  const packersCan = packers.reduce((sum, p) => sum + p.units, 0);
  // The packers stop when the post room's parcel pile is full.
  const ordersLeft = Math.min(packersCan, pileLeft(draft));
  const refund = packersCan > 0 ? packers.reduce((sum, p) => sum + p.units * p.refund, 0) / packersCan : 0;
  const walkBusy = walkInFactor(draft);
  const orderBusy = orderFactor(draft);
  let total = 0;
  const units: Record<string, number> = {};
  const rows = draft.merch.items
    .filter((i) => i.units > 0)
    .map((item) => {
      const demand = demandFor(draft, item, year, subjectListeners(draft, result, item));
      const walk = walkInShare(draft, showOfItem(draft, item));
      // At the till an item sells from its own pieces only: at most MERCH.turnover of what is on show of it. Orders are packed from all the stock.
      // A busy spell (Christmas, an event in your own hall) multiplies the demand before these limits.
      return { item, walk: Math.min(demand * walk * walkBusy, onShow(draft, item) * MERCH.turnover), order: demand * (1 - walk) * orderBusy };
    });
  // When the tills or the packers cannot take it all, every item is cut by the same share.
  const walkDemand = rows.reduce((s, r) => s + r.walk, 0);
  const walkShare = walkDemand > 0 ? Math.min(1, tillLeft / walkDemand) : 0;
  const orderDemand = rows.reduce((s, r) => s + r.order, 0);
  const orderShare = orderDemand > 0 ? Math.min(1, ordersLeft / orderDemand) : 0;
  for (const r of rows) {
    const price = unitPrice(draft, r.item);
    if (price === null) continue;
    const orderSold = r.order * orderShare;
    const sold = Math.min(r.item.units, r.walk * walkShare + orderSold);
    if (sold <= 0) continue;
    const orderPart = Math.min(sold, orderSold);
    takeFromStock(r.item, sold);
    // The till pays now. An order is packed as a parcel: the money comes when the afternoon van takes it away.
    total += price * (sold - orderPart);
    if (orderPart > 0) addParcel(draft, result, r.item, orderPart, price * orderPart * (1 - refund));
    units[r.item.id] = (units[r.item.id] ?? 0) + sold;
    // Counted once here, whether sold at the till or ordered (a parcel is not counted again when the van takes it).
    draft.record.merchSold += sold;
    if (showOfItem(draft, r.item)) sellingShows.add(r.item.subject);
  }
  // An item that sold nothing all week keeps its empty list: touching every item every day makes the state copy slow.
  for (const item of draft.merch.items) {
    const today = units[item.id] ?? 0;
    if (today > 0 || (item.sold ?? []).some((n) => n > 0)) item.sold = [...(item.sold ?? []), today].slice(-7);
  }
  if (Object.keys(units).length === 0) return;
  // The month's units per item, for the best sellers in the head of Sales's report (0.25.0, #603): counted whoever is at the desk.
  for (const [id, n] of Object.entries(units)) draft.salesLog.units[id] = (draft.salesLog.units[id] ?? 0) + n;
  if (total > 0) {
    draft.money += total;
    draft.ledger.revenue += total;
    draft.ledger.merchandise += total;
    result.merchandise = (result.merchandise ?? 0) + total;
  }
  result.merchUnits = units;
  for (const id of sellingShows) {
    const show = draft.shows.find((s) => s.id === id);
    if (show && !show.sells) {
      show.sells = true;
      const text = `Merchandise from “${show.name}” is selling in the gift shop.`;
      if (digest) logSale(draft, 'merchSelling', text);
      else addMessage(draft, 'good', text, 'routine', undefined, undefined, 'salesReports');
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
