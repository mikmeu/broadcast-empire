import { describe, expect, it } from 'vitest';
import { xpForLevel } from '../config/levels';
import { BARE, COMFORT, DECOR, MORALE } from '../config/balance';
import type { FurnitureType, RoomType } from '../config/office';
import { setRoomType, type ActionResult } from './actions';
import { addMissingEquipment, autoPlaceFurniture, rentRoom, withStaff, withTechs } from './fixtures';
import { sensibleBot } from './bots';
import { createInitialState } from './newGame';
import { employeesWithDesk } from './office';
import type { GameState } from './state';
import { tick } from './tick';
import { bareCost, bareness, canteenComfort, canteenCoverage, comfort, hasToilets, moraleParts, moraleTarget } from './upkeep';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}
const rich = (s: GameState): GameState => ({ ...s, money: 5_000_000 });
const rent = (s: GameState, id: string, type: RoomType) => ok(setRoomType(ok(rentRoom(s, id)), id, type));
const place = (s: GameState, id: string, ...types: FurnitureType[]) => types.reduce((next, type) => ok(autoPlaceFurniture(next, id, type)), s);

/** The sensible bot's station after a month, with money to spend and without its canteen, so morale has room to move. */
function station(): GameState {
  let s = createInitialState(1);
  for (let day = 0; day < 30; day++) s = tick(sensibleBot(s));
  // Padded to the staff a bare room is asked for from (BARE.from is 20 since #577).
  return rich(withStaff({ ...s, rooms: s.rooms.filter((r) => r.type !== 'canteen') }, BARE.from));
}

describe('comfort', () => {
  it('comfort pieces lift the morale of those who work in the room, up to four of them', () => {
    const s = station();
    const worker = s.employees.find((e) => e.role === 'production')!;
    const desked = employeesWithDesk(s);
    const office = desked.get(worker.id)!.roomId;
    const before = moraleTarget(s, worker, desked);
    const one = place(s, office, 'planter');
    // The station has BARE.from staff, so the plant also makes the room less bare (#515).
    expect(moraleTarget(one, worker, employeesWithDesk(one))).toBe(before + COMFORT.perPiece + BARE.perMissing);
    let many = s;
    for (let i = 0; i < 6; i++) many = place(many, office, 'planter');
    expect(comfort(many, worker, employeesWithDesk(many))).toBe(COMFORT.maxPieces * COMFORT.perPiece);
    // Someone who works elsewhere gets nothing from it.
    const host = s.employees.find((e) => e.role === 'host')!;
    expect(comfort(many, host, employeesWithDesk(many))).toBe(0);
  });

  it('a couch, a TV and a radio in the canteen count for everyone it has a seat for', () => {
    // One table: a seat for some, not for all.
    let s = ok(addMissingEquipment(rent({ ...station(), xp: xpForLevel(6) }, 'G', 'canteen'), 'G')); // the couch opens at level 6 (#520)
    const share = canteenCoverage(s);
    expect(share).toBeGreaterThan(0);
    expect(share).toBeLessThan(1);
    expect(canteenComfort(s)).toBe(0);
    s = place(s, 'G', 'couch', 'tvScreen', 'radio');
    expect(canteenComfort(s)).toBeCloseTo(3 * COMFORT.perPiece * share);
    const worker = s.employees.find((e) => e.role === 'production')!;
    const desked = employeesWithDesk(s);
    const bare = moraleParts(s, worker, desked).bare;
    expect(moraleTarget(s, worker, desked)).toBeCloseTo(MORALE.neutral + (MORALE.canteenBonus + 3 * COMFORT.perPiece) * share - bare);
    // With a seat for everyone, the canteen and its comfort count in full; since 0.15.0 that is no longer 100 by itself.
    const few = { ...s, employees: [worker, ...s.employees.filter((e) => e !== worker).slice(0, 5)] };
    expect(canteenCoverage(few)).toBe(1);
    expect(moraleTarget(few, worker, employeesWithDesk(few))).toBeCloseTo(MORALE.neutral + MORALE.canteenBonus + 3 * COMFORT.perPiece + comfort(few, worker, employeesWithDesk(few)));
    expect(moraleTarget(few, worker, employeesWithDesk(few))).toBeLessThan(100);
  });

  it('toilets with two toilets and two sinks lift morale on their floor', () => {
    // In G: the test player's own office stands where D is (0.16.0).
    let s = rent(station(), 'G', 'toilets');
    const worker = s.employees.find((e) => e.role === 'production')!;
    const before = moraleTarget(s, worker, employeesWithDesk(s));
    s = place(s, 'G', 'toilet', 'toilet', 'sink');
    expect(hasToilets(s, 1)).toBe(false);
    s = place(s, 'G', 'sink');
    expect(hasToilets(s, 1)).toBe(true);
    expect(hasToilets(s, 2)).toBe(false);
    expect(moraleTarget(s, worker, employeesWithDesk(s))).toBe(before + COMFORT.toilets);
  });
});

describe('paintings on the wall (#624)', () => {
  const setup = () => {
    const s = { ...station(), xp: xpForLevel(15) };
    const worker = s.employees.find((e) => e.role === 'production')!;
    const office = employeesWithDesk(s).get(worker.id)!.roomId;
    const room = s.rooms.find((r) => r.roomId === office)!;
    room.furniture = room.furniture.filter((f) => f.type === 'workstation');
    const comfortOf = (state: GameState) => comfort(state, worker, employeesWithDesk(state));
    return { s, worker, office, comfortOf };
  };

  it('each painting lifts the comfort of the room by its DECOR amount', () => {
    const { s, office, comfortOf } = setup();
    expect(comfortOf(place(s, office, 'printSmall'))).toBe(DECOR.printSmall);
    expect(comfortOf(place(s, office, 'oilPainting'))).toBe(DECOR.oilPainting);
    expect(comfortOf(place(s, office, 'oldMaster'))).toBe(DECOR.oldMaster);
  });

  it('paintings add up', () => {
    const { s, office, comfortOf } = setup();
    expect(comfortOf(place(s, office, 'printSmall', 'oilPainting'))).toBe(DECOR.printSmall + DECOR.oilPainting);
    expect(comfortOf(place(s, office, 'oilPainting', 'oldMaster'))).toBe(DECOR.oilPainting + DECOR.oldMaster);
  });

  it('add up across the prints and the oil paintings (#766)', () => {
    const { s, office, comfortOf } = setup();
    expect(comfortOf(place(s, office, 'watercolour', 'printSmall', 'concertPoster'))).toBe(3 * DECOR.printSmall);
    expect(comfortOf(place(s, office, 'oilLandscape', 'oilPainting'))).toBe(2 * DECOR.oilPainting);
  });

  it('come on top of four planters, and are no comfort pieces for a bare room', () => {
    const { s, office, comfortOf } = setup();
    const planters = place(s, office, 'planter', 'planter', 'planter', 'planter');
    const hung = place(planters, office, 'oldMaster');
    expect(comfortOf(hung)).toBe(comfortOf(planters) + DECOR.oldMaster);
    const bare = (state: GameState) => bareness(state.rooms.find((r) => r.roomId === office)!);
    expect(bare(place(s, office, 'oldMaster')).comfort).toBe(bare(s).comfort);
  });

  it('do nothing for someone who works in another room', () => {
    const { s, office } = setup();
    const host = s.employees.find((e) => e.role === 'host')!;
    const hung = place(s, office, 'oldMaster');
    expect(comfort(hung, host, employeesWithDesk(hung))).toBe(comfort(s, host, employeesWithDesk(s)));
  });
});

describe('the flat screen on the wall (#626)', () => {
  const setup = () => {
    const s = withTechs(station(), 'flatScreens');
    const worker = s.employees.find((e) => e.role === 'production')!;
    const office = employeesWithDesk(s).get(worker.id)!.roomId;
    const room = s.rooms.find((r) => r.roomId === office)!;
    room.furniture = room.furniture.filter((f) => f.type === 'workstation');
    const comfortOf = (state: GameState) => comfort(state, worker, employeesWithDesk(state));
    return { s, office, comfortOf };
  };

  it('lifts the comfort of an office by its DECOR amount, on top of a painting', () => {
    const { s, office, comfortOf } = setup();
    expect(comfortOf(place(s, office, 'flatScreen'))).toBe(DECOR.flatScreen);
    expect(comfortOf(place(s, office, 'printSmall', 'flatScreen'))).toBe(DECOR.printSmall + DECOR.flatScreen);
  });

  it('counts once in a room', () => {
    const { s, office, comfortOf } = setup();
    expect(comfortOf(place(s, office, 'flatScreen', 'flatScreen'))).toBe(DECOR.flatScreen);
  });

  it('lifts canteen comfort by its amount times the share the canteens serve', () => {
    const s = ok(addMissingEquipment(rent(withTechs(station(), 'flatScreens'), 'G', 'canteen'), 'G'));
    const share = canteenCoverage(s);
    expect(share).toBeGreaterThan(0);
    const before = canteenComfort(s);
    expect(canteenComfort(place(s, 'G', 'flatScreen'))).toBeCloseTo(before + DECOR.flatScreen * share);
    expect(canteenComfort(place(s, 'G', 'flatScreen', 'flatScreen'))).toBeCloseTo(before + DECOR.flatScreen * share);
  });

  it('does nothing in a canteen with no seats', () => {
    const s = place(rent(withTechs(station(), 'flatScreens'), 'G', 'canteen'), 'G', 'flatScreen');
    expect(canteenComfort(s)).toBe(0);
  });
});

describe('a bare room (#515)', () => {
  /** The station's office with nothing in it but its workstations. */
  function bareStation() {
    const s = station();
    const worker = s.employees.find((e) => e.role === 'production')!;
    const office = employeesWithDesk(s).get(worker.id)!.roomId;
    const room = s.rooms.find((r) => r.roomId === office)!;
    room.furniture = room.furniture.filter((f) => f.type === 'workstation');
    return { s, worker, office, room };
  }

  it('lacks two comfort points and a bin, and a dreadful room costs 6 morale', () => {
    const { s, worker, room } = bareStation();
    expect(s.employees.length).toBeGreaterThanOrEqual(BARE.from);
    expect(bareness(room)).toEqual({ comfort: BARE.comfort, bin: true });
    expect(bareCost(room)).toBe(3 * BARE.perMissing);
    expect(moraleParts(s, worker, employeesWithDesk(s)).bare).toBe(6);
  });

  it('gives back 2 morale for the bin, and 2 for each comfort point', () => {
    const { s, worker, office } = bareStation();
    const target = (state: GameState) => moraleTarget(state, worker, employeesWithDesk(state));
    const none = target(s);
    const bin = place(s, office, 'bin');
    expect(bareness(bin.rooms.find((r) => r.roomId === office)!)).toEqual({ comfort: 2, bin: false });
    expect(moraleParts(bin, worker, employeesWithDesk(bin)).bare).toBe(4);
    const one = place(bin, office, 'planter');
    expect(moraleParts(one, worker, employeesWithDesk(one)).bare).toBe(2);
    const two = place(one, office, 'planter');
    expect(moraleParts(two, worker, employeesWithDesk(two)).bare).toBe(0);
    // The plants also make the room nicer: the target goes up by the bare cost and the comfort.
    expect(target(two)).toBe(none + 6 + 2 * COMFORT.perPiece);
    // A rubber plant and a cactus are plants too (#766).
    const mixed = place(place(bin, office, 'rubberPlant'), office, 'cactus');
    expect(moraleParts(mixed, worker, employeesWithDesk(mixed)).bare).toBe(0);
    expect(target(mixed)).toBe(target(two));
  });

  it('counts an aquarium as both comfort points', () => {
    const { s, office, room } = bareStation();
    const withAquarium = place({ ...s, xp: xpForLevel(13) }, office, 'aquarium', 'bin'); // the aquarium opens at level 13 (#520)
    expect(bareness(withAquarium.rooms.find((r) => r.roomId === room.roomId)!)).toEqual({ comfort: 0, bin: false });
  });

  it('is not asked for before the company has 20 staff (#577)', () => {
    const { s, worker } = bareStation();
    const small = { ...s, employees: [worker, ...s.employees.filter((e) => e !== worker).slice(0, 4)] };
    expect(moraleParts(small, worker, employeesWithDesk(small)).bare).toBe(0);
  });

  it('is felt by the worst of someone’s workplaces, and not at all by a cleaner', () => {
    const { s, worker } = bareStation();
    const cleaner = { ...worker, id: 'a-cleaner', role: 'cleaner' as const, desk: null };
    const company = { ...s, employees: [...s.employees, cleaner] };
    expect(moraleParts(company, cleaner, employeesWithDesk(company)).bare).toBe(0);
    const host = company.employees.find((e) => e.role === 'host')!;
    const studios = company.shows.filter((x) => x.hostId === host.id).map((x) => company.rooms.find((r) => r.roomId === x.studioId)!);
    expect(moraleParts(company, host, employeesWithDesk(company)).bare).toBe(Math.max(...studios.map(bareCost)));
  });
});
