import { describe, expect, it } from 'vitest';
import { BUILDINGS, type FurnitureType } from '../config/office';
import { DELIVERY } from '../config/balance';
import { buyNewsVan } from '../sim/actions';
import { sensibleBot } from '../sim/bots';
import { createInitialState } from '../sim/newGame';
import { advance } from '../sim/tick';
import { unlockAll } from '../sim/unlocks';
import type { Furniture, GameState } from '../sim/state';
import { deliveryTripsOf } from './day';
import { vanBays } from './parking';
import { SITES } from './sites';
import { createStreet, stepDeliveries } from './street';
import { touching } from './touching';
import { HOUR_SECONDS, clockHours, createTraffic, lotCarFor, stepTraffic } from './traffic';

const piece = (id: string, type: FurnitureType, x: number, y: number): Furniture => ({ id, type, x, y, turn: 0, tier: 1, condition: 100, boughtOn: 0 });

/** A station with a gift shop that works and an item to sell (#523). */
function withShop(): GameState {
  const s = structuredClone(unlockAll(advance(sensibleBot(createInitialState(1)), 34)));
  s.money = 5_000_000;
  s.rooms.push({
    roomId: 'giftshop', name: 'Gift shop', floor: 1, x: 40, y: 0, w: 6, h: 5, door: { x: 41.5, z: 0 }, type: 'giftShop', cleanliness: 100, issue: null,
    furniture: [piece('t', 'till', 4, 4), piece('b', 'shoppingBasket', 2, 4), piece('m', 'mugShelf', 0, 0)],
  } as never);
  s.merch.items = [{ id: 'mug', kind: 'mug', subject: s.channels[0]!.id, season: 1, name: 'Mug', units: 0, paid: 0, sold: [] }];
  return s;
}

const FRAME = 0.25;

describe('the delivery van in the town (0.24.0, #523)', () => {
  it('comes at nine and at two, and stays half an hour, in the first bay of the van zone', () => {
    const s = withShop();
    const trips = deliveryTripsOf(s, 0);
    expect(trips.map((t) => [t.in, t.out])).toEqual([[DELIVERY.morning, DELIVERY.morning + DELIVERY.stay], [DELIVERY.afternoon, DELIVERY.afternoon + DELIVERY.stay]]);
    expect(trips[0]!.bay).toBe(vanBays(BUILDINGS.standard, s.floorsUnlocked)[0]!.id);
    expect(new Set(trips.map((t) => t.key)).size).toBe(2);
  });

  it('your own van comes at the hours you set when a clerk drives it (#611)', () => {
    const s = withShop();
    s.deliveryVan = { boughtOn: 0, price: 20_000, runs: [8, 10, 16] };
    // No driver: the courier.
    expect(deliveryTripsOf(s, 0).map((t) => t.in)).toEqual([DELIVERY.morning, DELIVERY.afternoon]);
    const clerk = { ...structuredClone(s.employees[0]!), id: 'driver', role: 'clerk' as const, clerkTask: 'driver' as const };
    s.employees.push(clerk);
    s.rooms.push({
      roomId: 'post', name: 'Post room', floor: 1, x: 30, y: 0, w: 4, h: 4, door: { x: 31.5, z: 0 }, type: 'postRoom', cleanliness: 100, issue: null,
      furniture: [piece('case', 'sortingCase', 0, 0)],
    } as never);
    const hours = deliveryTripsOf(s, 0).map((t) => t.in);
    expect(hours.length).toBeGreaterThan(0);
    for (const h of hours) expect([8, 10, 16]).toContain(h);
  });

  it('does not come without a gift shop that works, or without items', () => {
    const s = withShop();
    expect(deliveryTripsOf({ ...s, merch: { ...s.merch, items: [] } }, 0)).toEqual([]);
    expect(deliveryTripsOf({ ...s, rooms: s.rooms.filter((r) => r.type !== 'giftShop') }, 0)).toEqual([]);
  });

  it('takes a bay no news van stands in', () => {
    const s = withShop();
    const result = buyNewsVan(s);
    if (!result.ok) throw new Error(result.error);
    const van = result.state;
    const [news] = van.vans;
    expect(news).toBeDefined();
    const bays = vanBays(BUILDINGS.standard, van.floorsUnlocked);
    // The news van, with no shift, stands in the first bay all day: the delivery van takes the next one, if the lot has one.
    for (const trip of deliveryTripsOf(van, 0)) expect(trip.bay).not.toBe(bays[0]!.id);
  });

  it('drives into its bay, stands there, and drives out again without touching anything', () => {
    const s = withShop();
    const trips = deliveryTripsOf(s, 0);
    const traffic = createTraffic(7, clockHours(0, 8), SITES.capital.traffic, BUILDINGS.standard);
    const street = createStreet();
    const dawn = clockHours(0, 8);
    const key = trips[0]!.key;
    let parked = false;
    let left = false;
    while (traffic.hours < clockHours(0, 12)) {
      const hours = traffic.hours + FRAME / HOUR_SECONDS;
      stepTraffic(traffic, FRAME, hours);
      stepDeliveries(street, traffic, trips, dawn, hours);
      expect(touching(traffic)).toBeNull();
      const car = lotCarFor(traffic, key);
      if (car?.state === 'parked') parked = true;
      if (car?.state === 'leaving') left = true;
    }
    expect(parked).toBe(true);
    expect(left).toBe(true);
  }, 120_000);
});
