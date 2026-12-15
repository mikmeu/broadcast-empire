import { describe, expect, it } from 'vitest';
import { DELIVERY, DELIVERY_VAN, FILM_STUDIOS, MERCH, REQUESTS } from '../config/balance';
import { signStudio, endStudio } from './actions';
import { libraryUsed, updateLibrary } from './content';
import { dealBlocker } from './filmStudios';
import { DUE } from './guide';
import { unlockAll } from './unlocks';
import { buyDeliveryVan, sellDeliveryVan, setClerkTask, setDeliveryRuns } from './actions';
import { clerkTime, postSorted } from './upkeep';
import { dayCalls, letterRoom } from './calls';
import type { FurnitureType } from '../config/office';
import { buyBoxes, deleteItem, deleteShow } from './actions';
import { toDay } from './calendar';
import { afternoonVan, deliveriesStuck, deliveryProblem, incomingUnits, morningVan, pileLeft, pileUnits, sortBlocker, sortCapacity, sortGoods, staffFor, unsortedUnits, vanUnits, warnAboutStudioTitles } from './deliveries';
import { merchandiseStuck, roomLeft, sellMerchandise } from './merchandise';
import { createInitialState } from './newGame';
import { employeesWithDesk } from './office';
import { PLAYER, type DayResult, type Furniture, type GameState, type RentedRoom, type Show, type TitleLot } from './state';

const piece = (id: string, type: FurnitureType, x = 0, y = 0): Furniture => ({ id, type, x, y, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
const room = (roomId: string, type: RentedRoom['type'], x: number, w: number, kit: [string, FurnitureType, number?, number?][]): RentedRoom => ({
  roomId, name: roomId, floor: 1, x, y: 0, w, h: 5, door: { x: x + 1.5, z: 0 }, type, furniture: kit.map(([id, t, px, py]) => piece(id, t, px, py)), cleanliness: 100, issue: null,
});
const kids: Show = { id: 'kids', name: 'kids', genre: 'kids', hostId: null, staffIds: [], writerIds: [], editorIds: [], studioId: null, freshness: 1, tone: 'normal', fans: 0.8, hype: 0.8, episodesAired: 400 };

/** A company in 1995 with a gift shop, a storage room, a post room with a clerk, and a toy item with no goods. Staff: the clerk, a person on orders. */
function game(clerks = 1): GameState {
  const s = createInitialState(1);
  s.day = toDay(1995, 3, 1);
  s.unlocked = ['merchandise'];
  s.techs = [...s.techs, 'phoneIns'];
  s.money = 10_000_000;
  s.rooms = [
    room('shop', 'giftShop', 0, 6, [['till1', 'till', 4, 4], ['bask', 'shoppingBasket', 2, 4], ['toys1', 'toyShelf', 4, 0], ['toys2', 'toyShelf', 5, 0], ['toys3', 'toyShelf', 0, 0]]),
    room('store', 'storageRoom', 6, 3, [['truck', 'handTruck'], ['boxes', 'boxStack'], ['boxes2', 'boxStack', 1, 0]]),
    room('post', 'postRoom', 10, 4, Array.from({ length: clerks }, (_, i) => [`case${i}`, 'sortingCase', i, 0] as [string, FurnitureType, number, number])),
  ];
  s.channels = [{ id: 'ch1', name: 'Test', logo: { shape: 'circle', color: '#000000', initials: 'T' }, medium: 'tv', managerId: null, schedule: [], reputation: {}, social: null, adMinutes: 0 } as unknown as GameState['channels'][number]];
  s.shows = [{ ...kids }];
  s.merch.items = [{ id: 'toy', kind: 'toy', subject: 'kids', season: 1, name: 'Kids: toy', units: 0, paid: 0, sold: [] }];
  for (const f of s.rooms[0]!.furniture.filter((f) => f.type === 'toyShelf')) f.goods = 'toy';
  const base = structuredClone(s.employees[0]!);
  s.employees = [
    ...Array.from({ length: clerks }, (_, i) => ({ ...structuredClone(base), id: `clerk${i}`, role: 'clerk' as const, skill: 50, morale: 100 })),
    { ...structuredClone(base), id: 'packer', role: 'sales' as const, salesJob: 'orders' as const, skill: 100, morale: 100 },
  ];
  return s;
}

const dayOf = (state: GameState, listeners = 100_000): DayResult => ({
  day: state.day,
  channels: [{ channelId: 'ch1', name: 'Test', onAir: true, ownerId: PLAYER, isPlayer: true, medium: 'tv', slots: [{ showId: 'kids', titleId: null, programName: 'Test', quality: 0.9, listeners, share: 0.1, revenue: 1_000 }], regionListeners: {}, audienceListeners: {}, revenue: 1_000 } as DayResult['channels'][number]],
});

const bought = (s: GameState, boxes: number) => {
  const r = buyBoxes(s, 'toy', boxes);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

const toy = (s: GameState) => s.merch.items[0]!;

/** Goods in every place: the house, the door, the post room, and the parcels (sold already, so not counted). */
const total = (s: GameState) => toy(s).units + incomingUnits(s);

describe('deliveries: the vans (#523)', () => {
  it('boxes bought today come on the vans of the next day, not today', () => {
    const s = bought(game(), 2);
    expect(toy(s).units).toBe(0);
    expect(incomingUnits(s)).toBe(2 * MERCH.box);
    const today = dayOf(s);
    morningVan(s, today);
    expect(unsortedUnits(s)).toBe(0);
    s.day += 1;
    morningVan(s, dayOf(s));
    expect(unsortedUnits(s)).toBe(2 * MERCH.box);
    expect(s.merch.deliveries.ordered).toEqual([]);
  });

  it('a van brings at most a van load: the rest waits a day, and the afternoon van brings a second load', () => {
    expect(vanUnits()).toBe(DELIVERY.vanBoxes * MERCH.box);
    const s = game();
    s.merch.deliveries.ordered = [{ item: 'toy', units: 30 * MERCH.box, paid: 30 * 200, day: s.day }];
    s.day += 1;
    const result = dayOf(s);
    morningVan(s, result);
    expect(unsortedUnits(s)).toBe(vanUnits());
    expect(s.merch.deliveries.ordered[0]!.units).toBe(10 * MERCH.box);
    afternoonVan(s, result);
    expect(unsortedUnits(s)).toBe(30 * MERCH.box);
    expect(result.deliveries!.arrived).toBe(30 * MERCH.box);
    expect(s.merch.deliveries.unsorted.some((l) => l.pm)).toBe(true);
  });

  it('what the afternoon van brings waits until the next day to be sorted', () => {
    const s = bought(game(), 1);
    s.day += 1;
    const result = dayOf(s);
    afternoonVan(s, result);
    sortGoods(s, result, employeesWithDesk(s));
    expect(toy(s).units).toBe(0);
    s.day += 1;
    sortGoods(s, dayOf(s), employeesWithDesk(s));
    expect(toy(s).units).toBeGreaterThan(0);
  });
});

describe('deliveries: the post room (#523)', () => {
  it('sorts the morning goods into the stock that day, at the rate the clerk’s spare time allows', () => {
    const s = bought(game(), 10);
    s.day += 1;
    const result = dayOf(s);
    morningVan(s, result);
    const capacity = sortCapacity(s, employeesWithDesk(s));
    expect(capacity).toBeGreaterThan(100);
    sortGoods(s, result, employeesWithDesk(s));
    expect(toy(s).units).toBeCloseTo(Math.min(capacity, 10 * MERCH.box));
    expect(result.deliveries!.sortedIn).toBeCloseTo(toy(s).units);
    // What waits keeps its cost with it.
    expect(toy(s).paid + s.merch.deliveries.unsorted.reduce((n, l) => n + l.paid, 0)).toBeCloseTo(10 * MERCH.box * 4 * 1, 6);
  });

  it('needs a clerk: with none, nothing is sorted, however much waits', () => {
    const s = bought(game(0), 2);
    s.day += 1;
    morningVan(s, dayOf(s));
    expect(sortCapacity(s, employeesWithDesk(s))).toBe(0);
    sortGoods(s, dayOf(s), employeesWithDesk(s));
    expect(toy(s).units).toBe(0);
    expect(unsortedUnits(s)).toBe(2 * MERCH.box);
    expect(deliveryProblem(s, employeesWithDesk(s))?.text).toMatch(/No clerk/);
  });

  it('sorts the letters first: a bigger staff leaves the clerk less time for goods', () => {
    const small = game();
    const big = game();
    const base = structuredClone(big.employees[0]!);
    for (let i = 0; i < 20; i++) big.employees.push({ ...structuredClone(base), id: `x${i}`, role: 'sales', salesJob: 'deals' });
    expect(sortCapacity(big, employeesWithDesk(big))).toBeLessThan(sortCapacity(small, employeesWithDesk(small)));
    for (let i = 0; i < 40; i++) big.employees.push({ ...structuredClone(base), id: `y${i}`, role: 'sales', salesJob: 'deals' });
    expect(sortCapacity(big, employeesWithDesk(big))).toBe(0);
    expect(deliveryProblem({ ...big, merch: { ...big.merch, deliveries: { ordered: [], unsorted: [{ item: 'toy', units: 5, paid: 1, arrived: big.day }], parcels: [], titles: [] } } }, employeesWithDesk(big))?.text).toMatch(/another clerk/);
  });

  it('sorts the parcels of orders before the goods the vans brought', () => {
    const s = game();
    s.merch.deliveries.parcels = [{ item: 'toy', name: 'Toy', units: 100, money: 800, sorted: false }];
    s.merch.deliveries.unsorted = [{ item: 'toy', units: 1_000, paid: 400, arrived: s.day - 1 }];
    const capacity = sortCapacity(s, employeesWithDesk(s));
    const result = dayOf(s);
    sortGoods(s, result, employeesWithDesk(s));
    expect(s.merch.deliveries.parcels.every((p) => p.sorted)).toBe(true);
    expect(result.deliveries!.sortedOut).toBe(100);
    expect(toy(s).units).toBeCloseTo(capacity - 100);
  });
});

describe('deliveries: the hit list’s requests (#585)', () => {
  it('answers the requests with the clerks’ spare time before the goods, REQUESTS.perStaff of them to a person’s worth', () => {
    const s = bought(game(), 10);
    s.day += 1;
    const desked = employeesWithDesk(s);
    const room = letterRoom(s, desked);
    expect(room).toBeGreaterThan(100);
    const calls = dayCalls(0, 0, [], 1, room)!;
    expect(calls.requests).toEqual({ wanted: REQUESTS.perShow, answered: Math.min(REQUESTS.perShow, room), letters: Math.min(REQUESTS.perShow, room) });
    const used = (calls.requests!.letters / REQUESTS.perStaff) * DELIVERY.unitsPerPerson;
    expect(sortCapacity(s, desked, calls)).toBeCloseTo(sortCapacity(s, desked) - used);
    // The goods get what is left.
    const result = { ...dayOf(s), calls };
    morningVan(s, result);
    sortGoods(s, result, desked);
    expect(toy(s).units).toBeCloseTo(Math.min(sortCapacity(s, desked, calls), 10 * MERCH.box));
  });

  it('leaves the goods nothing when the requests take all the time', () => {
    const s = game();
    const calls = dayCalls(0, 0, [], 100, 1e9)!;
    expect(sortCapacity(s, employeesWithDesk(s), calls)).toBe(0);
  });
});

describe('deliveries: orders out (#523)', () => {
  /** The shop with stock on the shelves and a day on which orders sell. */
  function stocked(): GameState {
    const s = game();
    toy(s).units = 150;
    toy(s).paid = 600;
    s.shows[0]!.fans = 1;
    return s;
  }

  it('packs orders as parcels and pays when the afternoon van takes them, a day later', () => {
    const s = stocked();
    s.employees = s.employees.filter((e) => e.id !== 'seller');
    const first = dayOf(s);
    const money = s.money;
    sellMerchandise(s, first, employeesWithDesk(s));
    afternoonVan(s, first);
    // Packed today, not sorted, so not sent.
    expect(first.deliveries!.packed).toBeGreaterThan(0);
    expect(first.deliveries!.sent ?? 0).toBe(0);
    expect(s.money).toBe(money);
    const parcel = s.merch.deliveries.parcels[0]!;
    expect(parcel.sorted).toBe(false);
    s.day += 1;
    const second = dayOf(s);
    sortGoods(s, second, employeesWithDesk(s));
    expect(s.merch.deliveries.parcels[0]!.sorted).toBe(true);
    const before = s.money;
    afternoonVan(s, second);
    expect(second.deliveries!.sent).toBeCloseTo(parcel.units);
    // The courier charges for the trip (#611).
    expect(s.money - before).toBeCloseTo(parcel.money - DELIVERY_VAN.courierRun);
    expect(second.merchandise).toBeCloseTo(parcel.money);
    expect(s.ledger.merchandise).toBeCloseTo(parcel.money);
    expect(s.merch.deliveries.parcels).toEqual([]);
  });

  it('a full parcel pile stops the packers', () => {
    const s = stocked();
    s.merch.deliveries.parcels = [{ item: 'toy', name: 'Toy', units: DELIVERY.pile, money: 1, sorted: false }];
    expect(pileLeft(s)).toBe(0);
    const result = dayOf(s);
    sellMerchandise(s, result, employeesWithDesk(s));
    expect(pileUnits(s)).toBe(DELIVERY.pile);
    expect(result.deliveries?.packed ?? 0).toBe(0);
    expect(deliveriesStuck(s)).toBe(true);
    expect(deliveryProblem(s, employeesWithDesk(s))?.stage).toBe('parcels');
  });

  it('the till still pays on the day', () => {
    const s = stocked();
    s.employees.push({ ...structuredClone(s.employees[0]!), id: 'till', role: 'sales', salesJob: 'till', skill: 100, morale: 100 });
    const result = dayOf(s);
    sellMerchandise(s, result, employeesWithDesk(s));
    expect(result.merchandise).toBeGreaterThan(0);
  });
});

describe('deliveries: goods on their way count (#523)', () => {
  it('units are conserved from the buying to the shelf', () => {
    let s = bought(game(), 12);
    expect(total(s)).toBe(12 * MERCH.box);
    for (let day = 0; day < 6; day++) {
      s.day += 1;
      const result = dayOf(s);
      morningVan(s, result);
      sortGoods(s, result, employeesWithDesk(s));
      afternoonVan(s, result);
      expect(total(s)).toBeCloseTo(12 * MERCH.box, 6);
    }
    expect(incomingUnits(s)).toBe(0);
    expect(toy(s).units).toBeCloseTo(12 * MERCH.box);
    s = bought(s, 1);
    expect(total(s)).toBeCloseTo(13 * MERCH.box, 6);
  });

  it('room is kept for what is on its way, so storage cannot overfill', () => {
    const s = game();
    const room0 = roomLeft(s, toy(s));
    const after = bought(s, 3);
    expect(roomLeft(after, toy(after))).toBe(room0 - 3 * MERCH.box);
    expect(buyBoxes(after, 'toy', Math.floor(room0 / MERCH.box)).ok).toBe(false);
  });

  it('an item cannot be deleted while goods of it are on their way, or in a parcel', () => {
    const s = bought(game(), 1);
    const r = deleteItem(s, 'toy');
    expect(r.ok ? '' : r.error).toMatch(/on their way/);
    const parcelled = game();
    parcelled.merch.deliveries.parcels = [{ item: 'toy', name: 'Toy', units: 5, money: 5, sorted: true }];
    expect(deleteItem(parcelled, 'toy').ok).toBe(false);
  });

  it('a cancelled show clears the goods on their way, and its parcels still go out', () => {
    const s = bought(game(), 2);
    s.merch.deliveries.parcels = [{ item: 'toy', name: 'Toy', units: 5, money: 50, sorted: true }];
    const before = s.money;
    const r = deleteShow(s, 'kids');
    if (!r.ok) throw new Error(r.error);
    expect(r.state.money - before).toBeCloseTo(2 * MERCH.box * 4 * MERCH.clearance);
    expect(incomingUnits(r.state)).toBe(0);
    expect(r.state.merch.deliveries.parcels).toHaveLength(1);
    const result = dayOf(r.state);
    afternoonVan(r.state, result);
    expect(result.merchandise).toBe(50);
  });

  it('the tab’s dot shows when goods have waited in the post room more than 3 days', () => {
    const s = game();
    s.employees.push({ ...structuredClone(s.employees[0]!), id: 'till', role: 'sales', salesJob: 'till', skill: 100, morale: 100 });
    toy(s).units = 10;
    expect(merchandiseStuck(s, employeesWithDesk(s))).toBe(false);
    s.merch.deliveries.unsorted = [{ item: 'toy', units: 50, paid: 200, arrived: s.day - DELIVERY.stuckDays }];
    expect(merchandiseStuck(s, employeesWithDesk(s))).toBe(false);
    s.merch.deliveries.unsorted[0]!.arrived -= 1;
    expect(merchandiseStuck(s, employeesWithDesk(s))).toBe(true);
  });
});

describe('deliveries: the hint for staff (#523)', () => {
  it('says how many packers and clerks a number of units a week needs, and counts the staff you have', () => {
    const s = game();
    const hint = staffFor(s, employeesWithDesk(s), 600);
    expect(hint.packers).toBeGreaterThan(0);
    expect(hint.clerks).toBeGreaterThanOrEqual(1);
    expect(hint.clerksHave).toBe(1);
    expect(hint.packersHave).toBe(1);
    expect(staffFor(s, employeesWithDesk(s), 6_000).clerks).toBeGreaterThan(hint.clerks);
    expect(staffFor(s, employeesWithDesk(s), 0).packers).toBe(0);
  });
});

describe('deliveries: clerk tasks and your own van (#611)', () => {
  const task = (s: GameState, id: string, t: 'driver' | 'letters' | 'packages' | null) => {
    const r = setClerkTask(s, id, t);
    if (!r.ok) throw new Error(r.error);
    return r.state;
  };
  const withVan = (s: GameState, runs: number[]) => ({ ...s, deliveryVan: { boughtOn: s.day, price: DELIVERY_VAN.price, runs } });

  it('a game where every clerk is on everything sorts as before: what the staff’s letters leave over', () => {
    const s = game(3);
    const desked = employeesWithDesk(s);
    expect(sortCapacity(s, desked)).toBeCloseTo(Math.max(0, postSorted(s, desked) - s.employees.length) * DELIVERY.unitsPerPerson);
  });

  it('a clerk on letters never sorts goods; one on packages sorts only goods', () => {
    const every = game(3);
    const all = sortCapacity(every, employeesWithDesk(every));
    const letters = task(every, 'clerk0', 'letters');
    expect(sortCapacity(letters, employeesWithDesk(letters))).toBeLessThan(all);
    const packages = task(every, 'clerk0', 'packages');
    const time = clerkTime(packages, employeesWithDesk(packages));
    expect(time.packages).toBeGreaterThan(0);
    expect(sortCapacity(packages, employeesWithDesk(packages))).toBeGreaterThanOrEqual(time.packages * DELIVERY.unitsPerPerson);
    // Only clerks on packages: no letters are sorted, so the post is not done, but the goods are.
    let lone = every;
    for (const id of ['clerk0', 'clerk1', 'clerk2']) lone = task(lone, id, 'packages');
    expect(postSorted(lone, employeesWithDesk(lone))).toBe(0);
    expect(sortCapacity(lone, employeesWithDesk(lone))).toBeGreaterThan(0);
    // Only letters: nothing for the goods, and the blocker says why.
    let none = every;
    for (const id of ['clerk0', 'clerk1', 'clerk2']) none = task(none, id, 'letters');
    expect(sortCapacity(none, employeesWithDesk(none))).toBe(0);
    expect(sortBlocker(none, employeesWithDesk(none))).toMatch(/packages or everything/);
  });

  it('the driver sorts nothing and counts for no post; one driver at most', () => {
    const s = task(game(3), 'clerk0', 'driver');
    const plain = game(3);
    expect(clerkTime(s, employeesWithDesk(s)).everything).toBeLessThan(clerkTime(plain, employeesWithDesk(plain)).everything);
    const second = task(s, 'clerk1', 'driver');
    expect(second.employees.filter((e) => e.clerkTask === 'driver').map((e) => e.id)).toEqual(['clerk1']);
    expect(second.employees.find((e) => e.id === 'clerk0')!.clerkTask).toBeNull();
    expect(setClerkTask(s, 'packer', 'letters').ok).toBe(false);
  });

  it('buys, sells and sets the trips of the van within its limits', () => {
    const s = game(3);
    const r = buyDeliveryVan(s);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.deliveryVan!.runs).toEqual([...DELIVERY_VAN.defaultRuns]);
    expect(r.state.money).toBe(s.money - DELIVERY_VAN.price);
    expect(buyDeliveryVan(r.state).ok).toBe(false);
    expect(setDeliveryRuns(r.state, [8, 11, 15, 18]).ok).toBe(false);
    expect(setDeliveryRuns(r.state, [7]).ok).toBe(false);
    expect(setDeliveryRuns(r.state, [9, 9]).ok).toBe(false);
    expect(setDeliveryRuns(r.state, []).ok).toBe(false);
    const set = setDeliveryRuns(r.state, [15, 8, 10]);
    if (!set.ok) throw new Error(set.error);
    expect(set.state.deliveryVan!.runs).toEqual([8, 10, 15]);
    const driven = task(set.state, 'clerk0', 'driver');
    const sold = sellDeliveryVan(driven);
    if (!sold.ok) throw new Error(sold.error);
    expect(sold.state.deliveryVan).toBeNull();
    expect(sold.state.employees.find((e) => e.id === 'clerk0')!.clerkTask).toBeNull();
    expect(sold.state.money).toBeGreaterThan(driven.money);
    expect(buyDeliveryVan({ ...s, unlocked: [] }).ok).toBe(false);
  });

  it('your van makes each trip before noon bring a load, paid per trip; the courier comes with no driver', () => {
    const s = task(withVan(game(3), [8, 10, 14]), 'clerk0', 'driver');
    s.merch.deliveries.ordered = [{ item: 'toy', units: 50 * MERCH.box, paid: 50 * 200, day: s.day }];
    s.day += 1;
    const result = dayOf(s);
    const money = s.money;
    morningVan(s, result, employeesWithDesk(s));
    expect(unsortedUnits(s)).toBe(2 * vanUnits());
    expect(s.money).toBe(money - 2 * DELIVERY_VAN.run);
    expect(s.merch.deliveries.unsorted.every((l) => !l.pm)).toBe(true);
    afternoonVan(s, result, employeesWithDesk(s));
    expect(s.merch.deliveries.unsorted.some((l) => l.pm)).toBe(true);
    expect(result.deliveries!.trips).toBe(3);
    expect(result.deliveries!.tripCost).toBe(3 * DELIVERY_VAN.run);
    // No driver: the courier brings one load before noon, and charges.
    const c = withVan(game(3), [8, 10, 14]);
    c.merch.deliveries.ordered = [{ item: 'toy', units: 50 * MERCH.box, paid: 50 * 200, day: c.day }];
    c.day += 1;
    const after = c.money;
    morningVan(c, dayOf(c), employeesWithDesk(c));
    expect(unsortedUnits(c)).toBe(vanUnits());
    expect(c.money).toBe(after - DELIVERY_VAN.courierRun);
  });

  it('a trip before noon is sorted the same day, and a trip from noon on sends the parcels', () => {
    const s = task(withVan(game(3), [9, 13]), 'clerk0', 'driver');
    s.merch.deliveries.ordered = [{ item: 'toy', units: 2 * MERCH.box, paid: 400, day: s.day }];
    s.merch.deliveries.parcels = [{ item: 'toy', name: 'Toy', units: 10, money: 100, sorted: true }];
    s.day += 1;
    const desked = employeesWithDesk(s);
    const result = dayOf(s);
    morningVan(s, result, desked);
    sortGoods(s, result, desked);
    expect(toy(s).units).toBeGreaterThan(0);
    const money = s.money;
    afternoonVan(s, result, desked);
    expect(result.deliveries!.sent).toBe(10);
    expect(s.money).toBe(money + 100 - DELIVERY_VAN.run);
    // A van that makes no trip from noon on leaves the parcels in the post room.
    const early = task(withVan(game(3), [9]), 'clerk0', 'driver');
    early.merch.deliveries.parcels = [{ item: 'toy', name: 'Toy', units: 10, money: 100, sorted: true }];
    afternoonVan(early, dayOf(early), employeesWithDesk(early));
    expect(early.merch.deliveries.parcels).toHaveLength(1);
  });
});

describe('studio titles by van and post room (#685)', () => {
  /** The 1995 company with a library of shelving, and a film studio signed for `titles` titles; with `rack`, a server rack too. */
  function signed(titles = 60, rack = false): GameState {
    const s = game();
    s.unlocked = unlockAll(s).unlocked;
    const kit = Array.from({ length: 120 }, (_, i) => [`sh${i}`, 'shelving' as FurnitureType] as [string, FurnitureType]);
    if (rack) kit.push(['rack', 'serverRack']);
    s.rooms.push(room('lib', 'library', 20, 6, kit));
    const r = signStudio(s, titles > 60 ? 'gmg' : 'miramaxi', titles, 6);
    if (!r.ok) throw new Error(r.error);
    return r.state;
  }
  const lots = (s: GameState) => s.merch.deliveries.titles;
  const count = (list: TitleLot[]) => list.reduce((n, l) => n + l.titles.length, 0);

  it('the titles wait for the next morning’s van, then the post room, then the library', () => {
    const s = signed(60);
    expect(s.library).toHaveLength(0);
    expect(count(lots(s))).toBe(60);
    morningVan(s, dayOf(s), employeesWithDesk(s));
    expect(lots(s)[0]!.arrived).toBeUndefined();
    s.day += 1;
    const result = dayOf(s);
    morningVan(s, result, employeesWithDesk(s));
    expect(lots(s)[0]!.arrived).toBe(s.day);
    expect(result.deliveries!.arrived).toBe(60 * FILM_STUDIOS.titleUnits);
    const can = Math.min(60, Math.floor(sortCapacity(s, employeesWithDesk(s)) / FILM_STUDIOS.titleUnits));
    sortGoods(s, result, employeesWithDesk(s));
    expect(s.library).toHaveLength(can);
    expect(s.library.length + count(lots(s))).toBe(60);
  });

  it('a van carries 1,000 units: 200 titles, and a lot is split', () => {
    const s = signed(300);
    s.day += 1;
    morningVan(s, dayOf(s), employeesWithDesk(s));
    const vanTitles = vanUnits() / FILM_STUDIOS.titleUnits;
    expect(count(lots(s).filter((l) => l.arrived !== undefined))).toBe(vanTitles);
    expect(count(lots(s).filter((l) => l.arrived === undefined))).toBe(300 - vanTitles);
    expect(libraryUsed(s)).toBe(300);
  });

  it('the titles come before the goods on the van, and the post room sorts parcels, then titles, then goods', () => {
    const s = signed(10);
    s.merch.deliveries.ordered = [{ item: 'toy', units: 2_000, paid: 100, day: s.day }];
    s.day += 1;
    const result = dayOf(s);
    morningVan(s, result, employeesWithDesk(s));
    expect(s.merch.deliveries.unsorted.reduce((n, l) => n + l.units, 0)).toBe(vanUnits() - 10 * FILM_STUDIOS.titleUnits);
    s.merch.deliveries.parcels = [{ item: 'toy', name: 'Toy', units: 100, money: 800, sorted: false }];
    const capacity = sortCapacity(s, employeesWithDesk(s));
    sortGoods(s, result, employeesWithDesk(s));
    expect(s.merch.deliveries.parcels.every((p) => p.sorted)).toBe(true);
    expect(s.library).toHaveLength(10);
    expect(toy(s).units).toBeCloseTo(capacity - 100 - 10 * FILM_STUDIOS.titleUnits);
  });

  it('titles the afternoon van brought wait until the next day', () => {
    const s = signed(10);
    s.day += 1;
    afternoonVan(s, dayOf(s), employeesWithDesk(s));
    expect(lots(s)[0]!.pm).toBe(true);
    sortGoods(s, dayOf(s), employeesWithDesk(s));
    expect(s.library).toHaveLength(0);
    s.day += 1;
    sortGoods(s, dayOf(s), employeesWithDesk(s));
    expect(s.library).toHaveLength(10);
  });

  it('with no clerk the titles stay in the post room, and Production says so once', () => {
    const s = signed(10);
    s.employees = s.employees.filter((e) => e.role !== 'clerk');
    s.day += 1;
    morningVan(s, dayOf(s), employeesWithDesk(s));
    for (let i = 0; i < DELIVERY.stuckDays + 3; i++) {
      s.day += 1;
      sortGoods(s, dayOf(s), employeesWithDesk(s));
      warnAboutStudioTitles(s, employeesWithDesk(s));
    }
    expect(s.library).toHaveLength(0);
    expect(deliveriesStuck(s)).toBe(true);
    expect(deliveryProblem(s, employeesWithDesk(s))?.text).toMatch(/No clerk/);
    expect(s.messages.filter((m) => /Studio titles have waited/.test(m.text))).toHaveLength(1);
    expect(DUE['studio-clerk']!(s)).toBe(true);
  });

  it('with a server rack they arrive at once, and so in a post room’s grace period', () => {
    const s = signed(10, true);
    expect(s.library).toHaveLength(10);
    expect(lots(s)).toHaveLength(0);
    const g = game();
    g.unlocked = unlockAll(g).unlocked;
    g.rooms = g.rooms.filter((r) => r.type !== 'postRoom');
    g.rooms.push(room('lib', 'library', 20, 6, Array.from({ length: 120 },(_, i) => [`sh${i}`, 'shelving' as FurnitureType] as [string, FurnitureType])));
    g.grace = { ...g.grace, postRoom: g.day + 100 };
    const r = signStudio(g, 'miramaxi', 30, 6);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.library).toHaveLength(30);
  });

  it('titles on their way take their places in the library', () => {
    const s = signed(60);
    expect(libraryUsed(s)).toBe(60);
    expect(dealBlocker(s, 'discovelry', 10, 6)).toBeNull();
    const full = structuredClone(s);
    full.rooms.find((r) => r.type === 'library')!.furniture.splice(2);
    expect(dealBlocker(full, 'discovelry', 10, 6)).toMatch(/no room/);
  });

  it('ending a contract, or its running out, takes the titles on their way with it', () => {
    const s = signed(60);
    const id = s.studioDeals[0]!.id;
    const ended = endStudio(s, id);
    if (!ended.ok) throw new Error(ended.error);
    expect(lots(ended.state)).toHaveLength(0);
    expect(ended.state.messages.at(-1)!.text).toMatch(/Its 60 titles/);
    const over = structuredClone(s);
    over.day = s.studioDeals[0]!.endDay - 1;
    updateLibrary(over, new Set());
    expect(lots(over)).toHaveLength(0);
    expect(libraryUsed(over)).toBe(0);
  });
});
