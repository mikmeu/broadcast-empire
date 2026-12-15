// Deliveries (0.24.0, #523): boxes you buy come on the vans of the next day, the clerks of the post room sort them into storage, and from
// there they go to the shelves. Orders go the other way: the packers make parcels, the post room sorts them, and the afternoon van takes
// them out and the money comes. Goods on their way are saved in `state.merch.deliveries`; `MerchItem.units` is what the house holds.
// The numbers are in DELIVERY (config/balance.ts). Nothing here draws from the random stream.

import { DELIVERY, DELIVERY_VAN, FILM_STUDIOS, MERCH, ORDERS, SUPPORT, POST, REQUESTS } from '../config/balance';
import { tripHours } from './deliveryVan';
import type { Desks } from './office';
import { clerkTime, helperRate, taskOf } from './upkeep';
import { addMessage, type CallsDay, type DeliveriesDay, type DayResult, type GameState, type Id, type MerchItem, type Parcel, type TitleLot } from './state';

const EPS = 1e-6;

/** Units one van brings. */
export const vanUnits = () => DELIVERY.vanBoxes * MERCH.box;

// --- What is on its way ---

/** Units of an item bought and not yet in storage: at the door's van, or in the post room. */
export function onTheWay(state: Pick<GameState, 'merch'>, itemId: Id): number {
  const { ordered, unsorted } = state.merch.deliveries;
  return ordered.reduce((n, l) => (l.item === itemId ? n + l.units : n), 0) + unsorted.reduce((n, l) => (l.item === itemId ? n + l.units : n), 0);
}

/** Units of all items bought and not yet in storage. */
export const incomingUnits = (state: Pick<GameState, 'merch'>) => onTheWay0(state.merch.deliveries.ordered) + onTheWay0(state.merch.deliveries.unsorted);
const onTheWay0 = (lots: readonly { units: number }[]) => lots.reduce((n, l) => n + l.units, 0);

/** Units waiting in the post room to be sorted into storage. */
export const unsortedUnits = (state: Pick<GameState, 'merch'>) => onTheWay0(state.merch.deliveries.unsorted);

/** Units of parcels in the post room: packed, sorted or not. */
export const pileUnits = (state: Pick<GameState, 'merch'>) => onTheWay0(state.merch.deliveries.parcels);

/** Units of parcels that wait to be sorted. */
export const parcelsToSort = (state: Pick<GameState, 'merch'>) => onTheWay0(state.merch.deliveries.parcels.filter((p) => !p.sorted));

/** Room left in the parcel pile. */
export const pileLeft = (state: Pick<GameState, 'merch'>) => Math.max(0, DELIVERY.pile - pileUnits(state));

/** Whether an item has anything on its way: bought, in the post room, or packed in a parcel. */
export const hasGoodsOnTheWay = (state: Pick<GameState, 'merch'>, item: Pick<MerchItem, 'id'>) =>
  onTheWay(state, item.id) > 0 || state.merch.deliveries.parcels.some((p) => p.item === item.id);

/** What the incoming goods of an item cost, for clearing them. */
export const incomingPaid = (state: Pick<GameState, 'merch'>, itemId: Id) =>
  state.merch.deliveries.ordered.reduce((n, l) => (l.item === itemId ? n + l.paid : n), 0) + state.merch.deliveries.unsorted.reduce((n, l) => (l.item === itemId ? n + l.paid : n), 0);

/** Studio titles waiting in the post room to be sorted into the library (0.25.0, #685). */
export const titlesToSort = (state: Pick<GameState, 'merch'>) =>
  state.merch.deliveries.titles.reduce((n, l) => (l.arrived === undefined ? n : n + l.titles.length), 0);

/** Studio titles waiting for a van: signed, and not yet on one. */
export const titlesAtTheDoor = (state: Pick<GameState, 'merch'>) =>
  state.merch.deliveries.titles.reduce((n, l) => (l.arrived === undefined ? n + l.titles.length : n), 0);

/** Whether titles have waited in the post room for more than DELIVERY.stuckDays days. */
const titlesStuck = (state: Pick<GameState, 'merch' | 'day'>) =>
  state.merch.deliveries.titles.some((l) => l.arrived !== undefined && state.day - l.arrived > DELIVERY.stuckDays);

/** Whether goods or titles have waited in the post room for more than DELIVERY.stuckDays days, or the parcel pile is full. */
export const deliveriesStuck = (state: Pick<GameState, 'merch' | 'day'>) =>
  state.merch.deliveries.unsorted.some((l) => state.day - l.arrived > DELIVERY.stuckDays) || titlesStuck(state) || pileLeft(state) <= 0;

// --- The post room's time ---

/**
 * Units a day the clerks sort into storage: the time their letters leave over (the staff's post comes first), each person's worth of it sorting
 * DELIVERY.unitsPerPerson. The hit lists' requests they answered come next (`calls` of the day, #585; REQUESTS.perStaff of them to a person's worth), before the goods.
 */
export function sortCapacity(state: GameState, desked: Desks, calls?: CallsDay): number {
  // Clerk tasks (#611): clerks on letters do the post and then the requests, never the goods; clerks on packages do only the goods; clerks on everything do what is left.
  const time = clerkTime(state, desked);
  const staff = state.employees.length;
  const lettersLeft = Math.max(0, time.letters - staff);
  const everythingLeft = Math.max(0, time.everything - Math.max(0, staff - time.letters));
  const requests = (calls?.requests?.letters ?? 0) / REQUESTS.perStaff;
  const fromEverything = Math.max(0, requests - lettersLeft);
  return (time.packages + Math.max(0, everythingLeft - fromEverything)) * DELIVERY.unitsPerPerson;
}

/** Why the post room sorts no goods, or null: no clerk on packages or everything at a sorting case, or all of their time goes to letters. */
export function sortBlocker(state: GameState, desked: Desks): string | null {
  const sorters = state.employees.filter((e) => e.role === 'clerk' && desked.has(e.id) && taskOf(e) !== 'driver' && taskOf(e) !== 'letters');
  if (sorters.length === 0) {
    return state.employees.some((e) => e.role === 'clerk' && desked.has(e.id)) ? 'No clerk is on packages or everything: letters and the van are other tasks.' : 'No clerk works at a sorting case in a post room.';
  }
  return sortCapacity(state, desked) > 0 ? null : 'The clerks’ time goes to the staff’s letters: another clerk would sort the goods.';
}

// --- A day ---

/** The day's record, made when something first moves. */
function dayOf(result: DayResult): DeliveriesDay {
  return (result.deliveries ??= { arrived: 0, sortedIn: 0, packed: 0, sortedOut: 0, sent: 0 });
}

function addUnsorted(draft: GameState, item: Id, units: number, paid: number, pm: boolean): void {
  const lots = draft.merch.deliveries.unsorted;
  const same = lots.find((l) => l.item === item && l.arrived === draft.day && !!l.pm === pm);
  if (same) {
    same.units += units;
    same.paid += paid;
  } else lots.push(pm ? { item, units, paid, arrived: draft.day, pm } : { item, units, paid, arrived: draft.day });
}

/** The titles of contracts signed on an earlier day go first, each taking `titleUnits` of the van; a lot can be split. Returns the units they took. */
function bringTitles(draft: GameState, result: DayResult, pm: boolean, room: number): number {
  const d = draft.merch.deliveries;
  const unit = FILM_STUDIOS.titleUnits;
  let left = Math.floor((room + EPS) / unit);
  let count = 0;
  const lots: TitleLot[] = [];
  for (const lot of d.titles) {
    if (lot.arrived !== undefined || lot.signed >= draft.day || left <= 0) {
      lots.push(lot);
      continue;
    }
    const n = Math.min(left, lot.titles.length);
    left -= n;
    count += n;
    const load = lot.titles.slice(0, n);
    const same = lots.find((l) => l.dealId === lot.dealId && l.arrived === draft.day && !!l.pm === pm);
    if (same) same.titles.push(...load);
    else lots.push({ dealId: lot.dealId, titles: load, signed: lot.signed, arrived: draft.day, ...(pm && { pm }) });
    if (n < lot.titles.length) lots.push({ ...lot, titles: lot.titles.slice(n) });
  }
  d.titles = lots;
  dayOf(result).arrived += count * unit;
  return count * unit;
}

/** A van brings up to a load: the studio titles first, then what was bought on an earlier day, the oldest first. Returns the units it brought. */
function bring(draft: GameState, result: DayResult, pm: boolean): number {
  const d = draft.merch.deliveries;
  let room = vanUnits();
  let brought = bringTitles(draft, result, pm, room);
  room -= brought;
  const rest: typeof d.ordered = [];
  for (const lot of d.ordered) {
    if (lot.day >= draft.day || room <= EPS) {
      rest.push(lot);
      continue;
    }
    const n = Math.min(room, lot.units);
    const paid = (lot.paid * n) / lot.units;
    room -= n;
    brought += n;
    addUnsorted(draft, lot.item, n, paid, pm);
    dayOf(result).arrived += n;
    if (lot.units - n > EPS) rest.push({ ...lot, units: lot.units - n, paid: lot.paid - paid });
  }
  d.ordered = rest;
  return brought;
}

/** A trip is paid for: your own van's `run` or the courier's `courierRun`, with the news vans' running costs (#611). */
function payTrip(draft: GameState, result: DayResult, own: boolean): void {
  const cost = own ? DELIVERY_VAN.run : DELIVERY_VAN.courierRun;
  draft.money -= cost;
  draft.ledger.newsVans += cost;
  const today = dayOf(result);
  today.trips = (today.trips ?? 0) + 1;
  today.tripCost = (today.tripCost ?? 0) + cost;
}

/** Trips of a day on the van's clock: those before noon bring goods sorted the same day, those from noon on bring goods for the next and take the parcels out. */
function tripsToday(draft: GameState, desked: Desks | undefined, pm: boolean): { count: number; own: boolean } {
  const { hours, own } = desked ? tripHours(draft, desked) : { hours: [DELIVERY.morning, DELIVERY.afternoon], own: false };
  return { count: hours.filter((h) => (h >= DELIVERY_VAN.noon) === pm).length, own };
}

/** The morning van (about 9:00): what was bought on an earlier day. Your own van makes each of its trips before noon, the hired courier one. Without `desked` the courier comes. */
export function morningVan(draft: GameState, result: DayResult, desked?: Desks): void {
  const { count, own } = tripsToday(draft, desked, false);
  for (let i = 0; i < count; i++) if (bring(draft, result, false) > 0) payTrip(draft, result, own);
}

/**
 * The clerks sort, with the time their letters leave over: first the parcels of orders (the money waits in them), then the goods the vans
 * brought, the oldest first. The goods of the afternoon van wait until the next day. Sorted goods join the stock of their item; the shelves
 * fill from it as they did before.
 */
export function sortGoods(draft: GameState, result: DayResult, desked: Desks): void {
  const d = draft.merch.deliveries;
  if (d.unsorted.length === 0 && d.titles.length === 0 && d.parcels.every((p) => p.sorted)) return;
  let time = sortCapacity(draft, desked, result.calls);
  const today = dayOf(result);
  const parcels: Parcel[] = [];
  const addSorted = (p: Parcel) => {
    const same = parcels.find((q) => q.sorted && q.item === p.item);
    if (same) {
      same.units += p.units;
      same.money += p.money;
    } else parcels.push(p);
  };
  for (const p of d.parcels) {
    if (p.sorted) addSorted(p);
    else if (time <= EPS) parcels.push(p);
    else {
      const n = Math.min(time, p.units);
      time -= n;
      today.sortedOut += n;
      addSorted({ ...p, units: n, money: (p.money * n) / p.units, sorted: true });
      if (p.units - n > EPS) parcels.push({ ...p, units: p.units - n, money: p.money - (p.money * n) / p.units });
    }
  }
  d.parcels = parcels;
  // Then the studio titles (0.25.0, #685), each taking `titleUnits` of the time; the afternoon van's wait until the next day. They go into the library.
  const unit = FILM_STUDIOS.titleUnits;
  const lots: TitleLot[] = [];
  for (const lot of d.titles) {
    if (lot.arrived === undefined || (lot.pm && lot.arrived >= draft.day) || time < unit - EPS) {
      lots.push(lot);
      continue;
    }
    const n = Math.min(Math.floor((time + EPS) / unit), lot.titles.length);
    time -= n * unit;
    draft.library.push(...lot.titles.slice(0, n));
    today.sortedIn += n * unit;
    if (n < lot.titles.length) lots.push({ ...lot, titles: lot.titles.slice(n) });
  }
  d.titles = lots;
  const rest: typeof d.unsorted = [];
  for (const lot of d.unsorted) {
    const item = draft.merch.items.find((i) => i.id === lot.item);
    if (!item) continue;
    if ((lot.pm && lot.arrived >= draft.day) || time <= EPS) {
      rest.push(lot);
      continue;
    }
    const n = Math.min(time, lot.units);
    const paid = (lot.paid * n) / lot.units;
    time -= n;
    item.units += n;
    item.paid += paid;
    today.sortedIn += n;
    if (lot.units - n > EPS) rest.push({ ...lot, units: lot.units - n, paid: lot.paid - paid });
  }
  d.unsorted = rest;
}

/** Daily: Production says, once, that studio titles wait in the post room and nobody sorts them (0.25.0, #685). */
export function warnAboutStudioTitles(draft: GameState, desked: Desks): void {
  const d = draft.merch.deliveries;
  if (titlesToSort(draft) === 0) {
    d.titlesWarned = false;
    return;
  }
  if (d.titlesWarned || !titlesStuck(draft)) return;
  const blocker = sortBlocker(draft, desked);
  if (!blocker) return;
  d.titlesWarned = true;
  addMessage(draft, 'warning', `Studio titles have waited in the post room for more than ${DELIVERY.stuckDays} days. ${blocker}`, undefined, undefined, 'production');
}

/** A packed order joins the parcel pile, to be sorted and sent. `money` is what it pays, after the refunds. */
export function addParcel(draft: GameState, result: DayResult, item: MerchItem, units: number, money: number): void {
  const same = draft.merch.deliveries.parcels.find((p) => !p.sorted && p.item === item.id);
  if (same) {
    same.units += units;
    same.money += money;
  } else draft.merch.deliveries.parcels.push({ item: item.id, name: item.name, units, money, sorted: false });
  dayOf(result).packed += units;
}

/** The afternoon van (about 14:00): takes the sorted parcels out, and the money comes; and brings its own load for the post room. */
export function afternoonVan(draft: GameState, result: DayResult, desked?: Desks): void {
  const d = draft.merch.deliveries;
  const { count, own } = tripsToday(draft, desked, true);
  for (let i = 0; i < count; i++) {
    let moved = 0;
    // The first trip from noon on takes the sorted parcels out; the money comes then.
    const sent = i === 0 ? d.parcels.filter((p) => p.sorted) : [];
    if (sent.length > 0) {
      const money = sent.reduce((n, p) => n + p.money, 0);
      moved += sent.reduce((n, p) => n + p.units, 0);
      dayOf(result).sent += moved;
      d.parcels = d.parcels.filter((p) => !p.sorted);
      if (money > 0) {
        draft.money += money;
        draft.ledger.revenue += money;
        draft.ledger.merchandise += money;
        result.merchandise = (result.merchandise ?? 0) + money;
      }
    }
    moved += bring(draft, result, true);
    if (moved > 0) payTrip(draft, result, own);
  }
}

// --- For the Deliveries tab ---

/** Which stage holds the goods back, and why: for the tag and the sentence on the tab, or null when the flow runs. */
export function deliveryProblem(state: GameState, desked: Desks): { stage: 'post' | 'parcels'; text: string } | null {
  const waiting = unsortedUnits(state) + parcelsToSort(state) + titlesToSort(state) * FILM_STUDIOS.titleUnits;
  const blocker = sortBlocker(state, desked);
  if (waiting > 0 && blocker) return { stage: 'post', text: blocker };
  if (pileLeft(state) <= 0) return { stage: 'parcels', text: 'The parcel pile is full: orders wait until the post room has sorted some out.' };
  if (waiting > sortCapacity(state, desked) * (DELIVERY.stuckDays + 1) && sortCapacity(state, desked) > 0) return { stage: 'post', text: 'The goods come faster than the clerks sort them: another clerk would help.' };
  return null;
}

/** What the people of a stage would be, for a number of units sent out a week: packers and clerks needed, from your own staff's average (skill 50 if you have none). */
export function staffFor(state: GameState, desked: Desks, perWeek: number, packerUnits?: number): { packers: number; clerks: number; packersHave: number; clerksHave: number } {
  const units = Math.max(0, perWeek) / 7;
  const mine = state.employees.filter((e) => e.role === 'clerk' && desked.has(e.id) && taskOf(e) !== 'driver');
  const rate = mine.length > 0 ? mine.reduce((n, e) => n + helperRate(state, e, desked), 0) / mine.length : SUPPORT.skillBase + 0.5;
  const band = ORDERS.bands.find((b) => b.from >= 50) ?? ORDERS.bands[0]!;
  // A packer of your own: the units a day they pack (the caller reads it from `orderPackers`, which this file cannot import); else a packer of skill 50.
  const packer = packerUnits ?? (band.perWeek * ORDERS.units) / 7;
  // Letters come first: the goods in and the parcels out, the same number of units, each take DELIVERY.unitsPerPerson to a person's worth of time.
  const people = state.employees.length + (2 * units) / DELIVERY.unitsPerPerson;
  return {
    packers: Math.max(0, Math.ceil(units / packer - 1e-9)),
    clerks: Math.ceil(people / (POST.staffEach * rate) - 1e-9),
    packersHave: state.employees.filter((e) => e.role === 'sales' && e.salesJob === 'orders').length,
    clerksHave: mine.length,
  };
}
