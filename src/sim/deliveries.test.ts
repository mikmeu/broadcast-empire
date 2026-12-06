import { describe, expect, it } from 'vitest';
import { DELIVERY, MERCH, REQUESTS } from '../config/balance';
import { dayCalls, letterRoom } from './calls';
import type { FurnitureType } from '../config/office';
import { buyBoxes, deleteItem, deleteShow } from './actions';
import { toDay } from './calendar';
import { afternoonVan, deliveriesStuck, deliveryProblem, incomingUnits, morningVan, pileLeft, pileUnits, sortCapacity, sortGoods, staffFor, unsortedUnits, vanUnits } from './deliveries';
import { merchandiseStuck, roomLeft, sellMerchandise } from './merchandise';
import { createInitialState } from './newGame';
import { employeesWithDesk } from './office';
import { PLAYER, type DayResult, type Furniture, type GameState, type RentedRoom, type Show } from './state';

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
    expect(deliveryProblem({ ...big, merch: { ...big.merch, deliveries: { ordered: [], unsorted: [{ item: 'toy', units: 5, paid: 1, arrived: big.day }], parcels: [] } } }, employeesWithDesk(big))?.text).toMatch(/another clerk/);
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
    expect(s.money - before).toBeCloseTo(parcel.money);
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
