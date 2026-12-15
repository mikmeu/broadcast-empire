import { describe, expect, it } from 'vitest';
import { DEMANDS } from '../config/balance';
import type { RoomType } from '../config/office';
import { assignDesk, buildRoom, giveParkingBay, setRoomHost, takeParkingBay } from './actions';
import { freeBays } from './commands/staff';
import { sensibleBot } from './bots';
import { demandsOf, unmetDemands, wantedText } from './demands';
import { addMissingEquipment } from './fixtures';
import { proposeRoom } from './rooms';
import { createInitialState } from './newGame';
import { ownDesk, workplacesIn } from './office';
import type { Employee, GameState } from './state';
import { thoughtsOf } from './thoughts';
import { unlockAll } from './unlocks';

const station = () => structuredClone(unlockAll(sensibleBot(createInitialState(1))));

/** A station whose channel manager has the given skill and an office of their own; returns it with the manager. */
function managed(skill: number): { s: GameState; manager: Employee } {
  let s = station();
  const manager = s.employees.find((e) => e.role === 'channelManager')!;
  const desk = s.rooms.filter((r) => r.type === 'managementOffice').flatMap(workplacesIn)[0]!;
  const given = assignDesk(s, manager.id, desk.id);
  if (!given.ok) throw new Error(given.error);
  s = given.state;
  const seated = s.employees.find((e) => e.id === manager.id)!;
  seated.skill = skill;
  return { s, manager: seated };
}

/** A station with a host of the given fame; hosts of both media ask. */
function famous(fame: number): { s: GameState; host: Employee } {
  const s = station();
  const host = s.employees.find((e) => e.role === 'host')!;
  host.fame = fame;
  return { s, host };
}

/** Builds a room of a kind with all it needs; the id comes back with the state. */
function built(s: GameState, type: RoomType): GameState & { lastId: string } {
  const plan = proposeRoom(s, 1, type);
  if (!plan) throw new Error(`no place for ${type}`);
  const result = buildRoom(s, { ...plan, type });
  if (!result.ok) throw new Error(result.error);
  const equipped = addMissingEquipment(result.state, result.id!);
  if (!equipped.ok) throw new Error(equipped.error);
  return Object.assign(equipped.state, { lastId: result.id! });
}

describe('what hosts want (#672)', () => {
  it('asks nothing of a host of fame 60 or less, and asks for more as fame grows, radio hosts too', () => {
    const { s, host } = famous(DEMANDS.host.room);
    expect(demandsOf(s, host)).toEqual([]);
    host.fame = DEMANDS.host.room + 1;
    expect(demandsOf(s, host).map((d) => d.kind)).toEqual(['room']);
    host.fame = DEMANDS.host.size + 1;
    expect(demandsOf(s, host).map((d) => d.kind)).toEqual(['room', 'size']);
    host.fame = DEMANDS.host.toilet + 1;
    expect(demandsOf(s, host).map((d) => d.kind)).toEqual(['room', 'size', 'toilet']);
    host.specialties = ['top40'];
    expect(unmetDemands(s, host)).toBe(3);
    expect(wantedText(s, host)).toBe('a dressing room of their own, a bigger dressing room and toilets next to it');
  });

  it('meets the room demand with a furnished dressing room set for them, and not with one for everyone', () => {
    const { s: base, host } = famous(65);
    const s = built(base, 'dressingRoom');
    expect(unmetDemands(s, host)).toBe(1);
    const given = setRoomHost(s, s.lastId, host.id);
    if (!given.ok) throw new Error(given.error);
    expect(unmetDemands(given.state, host)).toBe(0);
    // A room that lacks what it needs does not count.
    const bare = structuredClone(given.state);
    bare.rooms.find((r) => r.roomId === s.lastId)!.furniture = [];
    expect(unmetDemands(bare, host)).toBe(1);
  });

  it('meets “bigger or better” with 25 tiles or with €2,000 of pieces besides the tables, rails and cameras', () => {
    const { s: base, host } = famous(75);
    const withRoom = built(base, 'dressingRoom');
    const given = setRoomHost(withRoom, withRoom.lastId, host.id);
    if (!given.ok) throw new Error(given.error);
    const s = given.state;
    const room = s.rooms.find((r) => r.roomId === withRoom.lastId)!;
    expect(demandsOf(s, host).find((d) => d.kind === 'size')!.met).toBe(false);
    // Cameras do not count.
    room.furniture.push({ id: 'cam', type: 'domeCamera', x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: s.day });
    room.furniture.push({ id: 'cam2', type: 'securityCamera', x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: s.day });
    expect(demandsOf(s, host).find((d) => d.kind === 'size')!.met).toBe(false);
    room.furniture.push({ id: 'art', type: 'oilPainting', x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: s.day });
    expect(demandsOf(s, host).find((d) => d.kind === 'size')!.met).toBe(true);
    room.furniture = room.furniture.filter((f) => f.id !== 'art');
    room.parts = undefined;
    room.w = 5;
    room.h = 5;
    expect(demandsOf(s, host).find((d) => d.kind === 'size')!.met).toBe(true);
  });

  it('meets the toilet demand with furnished toilets that share a wall with the room, and not with any others', () => {
    const { s: base, host } = famous(85);
    const withRoom = built(base, 'dressingRoom');
    const given = setRoomHost(withRoom, withRoom.lastId, host.id);
    if (!given.ok) throw new Error(given.error);
    const s = given.state;
    expect(demandsOf(s, host).find((d) => d.kind === 'toilet')!.met).toBe(false);
    const next = built(s, 'toilets');
    const toilets = next.rooms.find((r) => r.roomId === next.lastId)!;
    const room = next.rooms.find((r) => r.roomId === withRoom.lastId)!;
    // Wherever the game put them, move them to the wall of the dressing room, and away again.
    Object.assign(toilets, { floor: room.floor, x: room.x + room.w, y: room.y, parts: undefined });
    expect(demandsOf(next, host).find((d) => d.kind === 'toilet')!.met).toBe(true);
    toilets.floor = room.floor + 1;
    expect(demandsOf(next, host).find((d) => d.kind === 'toilet')!.met).toBe(false);
    toilets.floor = room.floor;
    toilets.furniture = [];
    expect(demandsOf(next, host).find((d) => d.kind === 'toilet')!.met).toBe(false);
  });
});

describe('what managers want (#671)', () => {
  it('asks nothing of a manager at skill 70 or less, nor of a host, nor of a talent manager', () => {
    const { s, manager } = managed(DEMANDS.office.above);
    expect(demandsOf(s, manager)).toEqual([]);
    expect(unmetDemands(s, manager)).toBe(0);
    expect(demandsOf(s, s.employees.find((e) => e.role === 'host')!)).toEqual([]);
    manager.role = 'talentManager';
    manager.skill = 99;
    expect(demandsOf(s, manager)).toEqual([]);
  });

  it('asks for size and pieces above 70, and for the highest floor too above 80', () => {
    const { s, manager } = managed(DEMANDS.office.above + 1);
    expect(demandsOf(s, manager).map((d) => d.kind)).toEqual(['tiles', 'worth']);
    manager.skill = DEMANDS.floor.above + 1;
    expect(demandsOf(s, manager).map((d) => d.kind)).toEqual(['tiles', 'floor', 'worth']);
  });

  it('meets the size demand with an office of enough tiles, and a bigger room after it is enlarged', () => {
    const { s, manager } = managed(75);
    const room = ownDesk(s, manager)!.room;
    expect(room.type).toBe('managementOffice');
    room.parts = undefined;
    room.w = 4;
    room.h = 4;
    expect(demandsOf(s, manager).find((d) => d.kind === 'tiles')!.met).toBe(false);
    room.w = 5;
    room.h = 4;
    expect(demandsOf(s, manager).find((d) => d.kind === 'tiles')!.met).toBe(true);
  });

  it('meets the floor demand only on the highest floor you have', () => {
    const { s, manager } = managed(90);
    const room = ownDesk(s, manager)!.room;
    s.floorsUnlocked = 3;
    room.floor = 3;
    expect(demandsOf(s, manager).find((d) => d.kind === 'floor')).toMatchObject({ needs: 3, met: true });
    s.floorsUnlocked = 4;
    expect(demandsOf(s, manager).find((d) => d.kind === 'floor')).toMatchObject({ needs: 4, met: false });
  });

  it('counts the catalogue price of the pieces, not the manager’s desk', () => {
    const { s, manager } = managed(75);
    const room = ownDesk(s, manager)!.room;
    room.furniture = room.furniture.filter((f) => f.type === 'managerDesk' || f.id === manager.desk);
    expect(demandsOf(s, manager).find((d) => d.kind === 'worth')!.met).toBe(false);
    room.furniture.push({ id: 'art', type: 'oilPainting', x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: s.day });
    expect(demandsOf(s, manager).find((d) => d.kind === 'worth')!.met).toBe(true);
  });

  it('leaves every demand unmet for a manager without an office of their own', () => {
    const { s, manager } = managed(DEMANDS.floor.above + 1);
    manager.desk = null;
    expect(unmetDemands(s, manager)).toBe(3);
    expect(wantedText(s, manager)).toBe('a bigger office, a higher floor and something nice to look at');
  });

  it('gives a manager the free bay nearest the door, once, and takes it back (#673)', () => {
    const { s, manager } = managed(90);
    const other = s.employees.find((e) => e.role === 'manager' && e.id !== manager.id) ?? s.employees.find((e) => e.role === 'channelManager' && e.id !== manager.id);
    const near = freeBays(s)[0]!;
    const given = giveParkingBay(s, manager.id);
    if (!given.ok) throw new Error(given.error);
    expect(given.state.employees.find((e) => e.id === manager.id)!.parkingBay).toBe(near.id);
    expect(freeBays(given.state).some((b) => b.id === near.id)).toBe(false);
    expect(giveParkingBay(given.state, manager.id).ok).toBe(false);
    if (other) {
      const second = giveParkingBay(given.state, other.id);
      if (second.ok) expect(second.state.employees.find((e) => e.id === other.id)!.parkingBay).not.toBe(near.id);
    }
    const back = takeParkingBay(given.state, manager.id);
    if (!back.ok) throw new Error(back.error);
    expect(back.state.employees.find((e) => e.id === manager.id)!.parkingBay).toBeUndefined();
    expect(takeParkingBay(back.state, manager.id).ok).toBe(false);
  });

  it('refuses a bay for a host, and when no bay is free (#673)', () => {
    const { s, manager } = managed(90);
    const host = s.employees.find((e) => e.role === 'host')!;
    expect(giveParkingBay(s, host.id).ok).toBe(false);
    for (const [n, bay] of freeBays(s).entries()) s.employees.push({ ...structuredClone(manager), id: `held-${n}`, role: 'clerk', parkingBay: bay.id });
    const full = giveParkingBay(s, manager.id);
    expect(full.ok).toBe(false);
  });

  it('says so in words about parking when the office is right and the bay is all that is missing (#673)', () => {
    const { s, manager } = managed(90);
    const room = ownDesk(s, manager)!.room;
    room.parts = undefined;
    room.w = 6;
    room.h = 6;
    room.floor = s.floorsUnlocked;
    room.furniture.push({ id: 'art', type: 'oilPainting', x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: s.day });
    expect(demandsOf(s, manager).filter((d) => !d.met).map((d) => d.kind)).toEqual(['parking']);
    expect(thoughtsOf(s, manager).find((t) => t.kind === 'demands')!.text).toMatch(/parking/);
  });

  it('asks for a parking space of their own above 85 (#673), met by holding a bay', () => {
    const { s, manager } = managed(DEMANDS.parking.above);
    expect(demandsOf(s, manager).some((d) => d.kind === 'parking')).toBe(false);
    manager.skill = DEMANDS.parking.above + 1;
    expect(demandsOf(s, manager).map((d) => d.kind)).toEqual(['tiles', 'floor', 'worth', 'parking']);
    expect(demandsOf(s, manager).find((d) => d.kind === 'parking')!.met).toBe(false);
    expect(wantedText(s, manager)).toContain('a parking space of their own');
    manager.parkingBay = 2;
    expect(demandsOf(s, manager).find((d) => d.kind === 'parking')!.met).toBe(true);
  });

  it('asks for a company helicopter above 90 (#674), met only by the executive one', () => {
    const { s, manager } = managed(DEMANDS.helicopter.above);
    expect(demandsOf(s, manager).some((d) => d.kind === 'helicopter')).toBe(false);
    manager.skill = DEMANDS.helicopter.above + 1;
    expect(demandsOf(s, manager).map((d) => d.kind)).toEqual(['tiles', 'floor', 'worth', 'parking', 'helicopter']);
    expect(wantedText(s, manager)).toContain('a company helicopter');
    s.helicopter = { boughtOn: s.day, price: 1 };
    expect(demandsOf(s, manager).find((d) => d.kind === 'helicopter')!.met).toBe(false);
    s.executiveHelicopter = { boughtOn: s.day, price: 1 };
    expect(demandsOf(s, manager).find((d) => d.kind === 'helicopter')!.met).toBe(true);
  });

  it('says so in words about the helicopter when it is all that is missing (#674)', () => {
    const { s, manager } = managed(DEMANDS.helicopter.above + 1);
    const room = ownDesk(s, manager)!.room;
    room.parts = undefined;
    room.w = 6;
    room.h = 6;
    room.floor = s.floorsUnlocked;
    room.furniture.push({ id: 'art', type: 'oilPainting', x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: s.day });
    manager.parkingBay = 0;
    expect(demandsOf(s, manager).filter((d) => !d.met).map((d) => d.kind)).toEqual(['helicopter']);
    expect(thoughtsOf(s, manager).find((t) => t.kind === 'demands')!.text).toMatch(/helicopter/);
  });
});
