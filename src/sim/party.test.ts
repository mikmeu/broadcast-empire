import { describe, expect, it } from 'vitest';
import { BOREDOM, PARTY } from '../config/balance';
import { HINTS } from '../config/guide';
import { buildRoom, setRoomType, throwParty, type ActionResult } from './actions';
import { boredom } from './boredom';
import { sensibleBot } from './bots';
import { toCalendarDate, toDay } from './calendar';
import { addMissingEquipment, autoPlaceFurniture, ownEventFixture } from './fixtures';
import { DUE } from './guide';
import { createInitialState } from './newGame';
import { partyBlocker, partyBoredRelief, partyHeldThisYear, partyLift, partyPlaces, partyRooms, partySession, planParty } from './party';
import { proposeRoom } from './rooms';
import type { Employee, GameState } from './state';
import { thoughtsOf } from './thoughts';
import { unlockAll } from './unlocks';
import { moraleParts, moraleTarget } from './upkeep';
import { employeesWithDesk } from './office';
import { rentRoom } from './fixtures';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}
const error = (result: ActionResult) => (result.ok ? 'no error' : result.error);

/** A station with no canteen yet, money to spend and a staff on the books. */
function station(): GameState {
  const s = structuredClone(unlockAll(sensibleBot(createInitialState(1))));
  s.rooms = s.rooms.filter((r) => r.type !== 'canteen');
  s.employees = s.employees.filter((e) => !['cook', 'cleaner', 'technician', 'maintenance'].includes(e.role));
  s.money = 1_000_000;
  return s;
}

/** The station with a canteen of `tables` tables (four people to a table). */
function withCanteen(tables: number): { s: GameState; canteen: string } {
  let s = ok(setRoomType(ok(rentRoom(station(), 'G')), 'G', 'canteen'));
  for (const type of ['fridge', 'counter', 'counter', 'coffeeMachine'] as const) s = ok(autoPlaceFurniture(s, 'G', type));
  for (let t = 0; t < tables; t++) s = ok(autoPlaceFurniture(s, 'G', 'canteenTable'));
  return { s, canteen: 'G' };
}

/** The same with an event hall of `seating` blocks of audience seating, ready for events. */
function withHall(tables: number, seating: number): { s: GameState; canteen: string; hall: string } {
  const { s: base, canteen } = withCanteen(tables);
  const plan = proposeRoom(base, 1, 'eventHall');
  if (!plan) throw new Error('no place for the event hall');
  const built = buildRoom(base, { ...plan, type: 'eventHall' });
  if (!built.ok) throw new Error(built.error);
  let s = ok(addMissingEquipment(built.state, built.id!));
  for (let n = 2; n < seating; n++) s = ok(autoPlaceFurniture(s, built.id!, 'audienceSeating'));
  return { s, canteen, hall: built.id! };
}

describe('the yearly office party (#615)', () => {
  it('is held in a canteen: it costs the staff, lifts everyone and shows in their morale', () => {
    const { s, canteen } = withCanteen(3);
    const staff = s.employees.length;
    expect(partyPlaces(s, s.rooms.find((r) => r.roomId === canteen)!)).toBeGreaterThanOrEqual(staff);
    expect(partyBlocker(s, canteen)).toBeNull();
    const plan = planParty(s, canteen)!;
    expect(plan.cost).toBe(PARTY.canteen.perGuest * staff);
    expect(plan.lift).toBe(PARTY.canteen.morale);
    const held = ok(throwParty(s, canteen));
    expect(held.money).toBe(s.money - plan.cost);
    expect(held.ledger.salaries).toBe(s.ledger.salaries + plan.cost);
    expect(held.officeParty).toEqual({ on: s.day, roomId: canteen, lift: PARTY.canteen.morale });
    expect(held.messages.at(-1)!.text).toMatch(/office party/);
    const e = held.employees[0]!;
    const desked = employeesWithDesk(held);
    expect(moraleParts(held, e, desked).party).toBe(PARTY.canteen.morale);
    expect(moraleTarget(held, e, desked)).toBeGreaterThan(moraleTarget(s, s.employees[0]!, employeesWithDesk(s)));
    expect(thoughtsOf(held, e).some((t) => t.kind === 'party')).toBe(true);
  });

  it('lifts less in a canteen too small for the staff', () => {
    const { s, canteen } = withCanteen(1);
    s.employees = s.employees.slice(0, 5).flatMap((e) => [e, { ...e, id: `${e.id}-b` }, { ...e, id: `${e.id}-c` }]);
    const plan = planParty(s, canteen)!;
    expect(plan.places).toBeLessThan(s.employees.length);
    expect(plan.lift).toBeLessThan(PARTY.canteen.morale);
    expect(plan.lift).toBe(Math.round(PARTY.canteen.morale * (plan.places / s.employees.length) * 10) / 10);
  });

  it('lasts PARTY.lasts days for morale and PARTY.boredDays for boredom', () => {
    const { s, canteen } = withCanteen(3);
    const held = ok(throwParty(s, canteen));
    expect(partyLift(held)).toBe(PARTY.canteen.morale);
    expect(partyLift({ ...held, day: held.day + PARTY.lasts - 1 })).toBe(PARTY.canteen.morale);
    expect(partyLift({ ...held, day: held.day + PARTY.lasts })).toBe(0);
    expect(partyBoredRelief({ ...held, day: held.day + PARTY.boredDays - 1 })).toBe(PARTY.boredRelief);
    expect(partyBoredRelief({ ...held, day: held.day + PARTY.boredDays })).toBe(0);
    expect(partyLift(s)).toBe(0);
  });

  it('halves boredom while it lasts', () => {
    const { s, canteen } = withCanteen(3);
    const e = s.employees.find((x) => x.role === 'production')!;
    e.sameWorkSince = 0;
    s.day = BOREDOM.after + BOREDOM.spread + BOREDOM.grows;
    const bored = boredom(s, e);
    expect(bored).toBeGreaterThan(0);
    const held = ok(throwParty(s, canteen));
    expect(boredom(held, held.employees.find((x) => x.id === e.id) as Employee)).toBeCloseTo(bored * (1 - PARTY.boredRelief), 5);
  });

  it('is held once a calendar year, not once in 365 days', () => {
    const { s, canteen } = withCanteen(3);
    const december = { ...s, day: toDay(toCalendarDate(s.day).year, 12, 20) };
    const held = ok(throwParty(december, canteen));
    expect(partyHeldThisYear(held)).toBe(true);
    expect(error(throwParty(held, canteen))).toMatch(/next can be in/);
    const january = { ...held, day: toDay(toCalendarDate(held.day).year + 1, 1, 2) };
    expect(partyHeldThisYear(january)).toBe(false);
    expect(partyBlocker(january, canteen)).toBeNull();
  });

  it('needs a canteen or a ready event hall, a staff and the money', () => {
    const bare = station();
    expect(partyRooms(bare)).toHaveLength(0);
    expect(error(throwParty(bare, 'nowhere'))).toMatch(/canteen with seats, or an event hall/);
    const { s, canteen } = withCanteen(3);
    expect(error(throwParty({ ...s, money: 100 }, canteen))).toMatch(/Not enough money/);
    expect(error(throwParty({ ...s, employees: [] }, canteen))).toMatch(/nobody on the staff/);
    expect(error(throwParty(s, 'nowhere'))).toMatch(/Choose a canteen or an event hall/);
  });

  it('is held in the event hall too, where it lifts more and costs more, the largest room first', () => {
    const { s, canteen, hall } = withHall(1, 4);
    const staff = s.employees.length;
    const inHall = planParty(s, hall)!;
    expect(inHall.kind).toBe('hall');
    expect(inHall.places).toBe(40);
    expect(inHall.cost).toBe(PARTY.hall.perGuest * staff);
    expect(inHall.cost).toBeGreaterThan(planParty(s, canteen)!.cost);
    expect(PARTY.hall.morale).toBeGreaterThan(PARTY.canteen.morale);
    expect(partyRooms(s).map((r) => r.roomId)).toEqual([hall, canteen]);
    const held = ok(throwParty(s, hall));
    expect(held.officeParty!.lift).toBe(Math.round(PARTY.hall.morale * Math.min(1, 40 / staff) * 10) / 10);
  });

  it('is not held in a hall with an event of yours that day', () => {
    const { s, hall } = withHall(1, 4);
    const busy = { ...s, ownEvents: [ownEventFixture({ status: 'planned', venue: hall, day: s.day })] };
    expect(error(throwParty(busy, hall))).toMatch(/has an event today/);
    const later = { ...s, ownEvents: [ownEventFixture({ status: 'planned', venue: hall, day: s.day + 3 })] };
    expect(partyBlocker(later, hall)).toBeNull();
    const off = { ...s, ownEvents: [ownEventFixture({ status: 'calledOff', venue: hall, day: s.day })] };
    expect(partyBlocker(off, hall)).toBeNull();
  });

  it('shows in the office on its day only, in its room', () => {
    const { s, canteen } = withCanteen(3);
    expect(partySession(s)).toBeNull();
    const held = ok(throwParty(s, canteen));
    expect(partySession(held)).toMatchObject({ from: PARTY.from, to: PARTY.to });
    expect(partySession(held)!.room.roomId).toBe(canteen);
    expect(partySession({ ...held, day: held.day + 1 })).toBeNull();
  });

  it('is hinted by Penny when morale is low, a room can hold one and none was thrown this year', () => {
    expect(HINTS.some((h) => h.id === 'party')).toBe(true);
    const { s } = withCanteen(3);
    expect(DUE.party!(s)).toBe(false);
    const low = { ...s, employees: s.employees.map((e) => ({ ...e, morale: PARTY.hintBelow - 10 })) };
    expect(DUE.party!(low)).toBe(true);
    expect(DUE.party!({ ...low, officeParty: { on: low.day, roomId: 'G', lift: 10 } })).toBe(false);
    expect(DUE.party!({ ...low, rooms: low.rooms.filter((r) => r.type !== 'canteen') })).toBe(false);
  });
});
