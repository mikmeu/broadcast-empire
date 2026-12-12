// What staff say (0.20.0, #154).

import { describe, expect, it } from 'vitest';
import { BARE, DEMANDS, MORALE, THOUGHTS } from '../config/balance';
import { roomOfKind } from './fixtures';
import { sensibleBot } from './bots';
import { createInitialState } from './newGame';
import { employeesWithDesk, findRoom } from './office';
import type { Employee, GameState, Role } from './state';
import { describeMorale, thoughtContext, thoughtTally, thoughtsOf } from './thoughts';
import { unlockAll } from './unlocks';
import { moraleParts, moraleTarget } from './upkeep';

function station(): GameState {
  const s = structuredClone(unlockAll(sensibleBot(createInitialState(1))));
  s.employees = s.employees.filter((e) => !['cleaner', 'technician', 'maintenance', 'cook'].includes(e.role));
  s.rooms = s.rooms.filter((r) => r.type !== 'canteen');
  // The company has 11 staff on its first day: a bin and two plants in every room, so that none is bare (#515).
  for (const room of s.rooms) for (const type of ['bin', 'planter', 'planter'] as const) room.furniture.push({ id: `f-${room.roomId}-${room.furniture.length}`, type, x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
  return s;
}

function add(s: GameState, role: Role): Employee {
  const person: Employee = { id: `p-${role}-${s.employees.length}`, name: `Test ${role}`, role, skill: 50, salary: 1_000, specialties: [], fame: 0, department: null, hiredOn: 0, xp: 0, level: 1, morale: MORALE.neutral, location: null, desk: null, trainingUntil: null, courseIn: null, leaving: null, talentUntil: null };
  s.employees.push(person);
  return person;
}

const OFFICE = roomOfKind(station(), 'office');
const kinds = (s: GameState, e: Employee) => thoughtsOf(s, e).map((t) => t.kind);

describe('thoughts', () => {
  it('a dirty office gives the dirt thought, and cleaning it takes it away', () => {
    const s = station();
    const worker = s.employees.find((e) => e.role === 'production')!;
    findRoom(s, OFFICE)!.cleanliness = 0;
    const dirty = thoughtsOf(s, worker).find((t) => t.kind === 'dirt');
    expect(dirty?.tone).toBe('bad');
    findRoom(s, OFFICE)!.cleanliness = 100;
    expect(kinds(s, worker)).not.toContain('dirt');
  });

  it('a host with no shows says so', () => {
    const s = station();
    s.shows = [];
    const host = s.employees.find((e) => e.role === 'host')!;
    expect(kinds(s, host)).toContain('noShow');
  });

  it('someone without a desk says so', () => {
    const s = station();
    const worker = add(s, 'production');
    expect(employeesWithDesk(s).has(worker.id)).toBe(false);
    expect(kinds(s, worker)).toContain('noDesk');
  });

  it('the same state gives the same thoughts', () => {
    const s = station();
    findRoom(s, OFFICE)!.cleanliness = 0;
    for (const e of s.employees) expect(thoughtsOf(s, e)).toEqual(thoughtsOf(structuredClone(s), e));
  });

  it('never more than the most, and the problems come before the good things', () => {
    const s = station();
    findRoom(s, OFFICE)!.cleanliness = 0;
    findRoom(s, OFFICE)!.issue = { kind: 'heating', workLeft: 3 };
    const worker = add(s, 'production');
    worker.trainingUntil = s.day + 10;
    const context = thoughtContext(s);
    for (const e of s.employees) {
      const said = thoughtsOf(s, e, context);
      expect(said.length).toBeLessThanOrEqual(THOUGHTS.max);
      const firstGood = said.findIndex((t) => t.tone === 'good');
      if (firstGood >= 0) expect(said.slice(firstGood).every((t) => t.tone === 'good' || t.kind === 'course')).toBe(true);
    }
    expect(thoughtsOf(s, worker)[0]!.tone).toBe('bad');
  });

  it('says something about the mood when nothing else applies', () => {
    const s = station();
    const worker = s.employees.find((e) => e.role === 'production')!;
    worker.morale = 90;
    expect(thoughtsOf(s, worker).every((t) => t.tone === 'good')).toBe(true);
  });

  it('counts the problems across the company', () => {
    const s = station();
    findRoom(s, OFFICE)!.cleanliness = 0;
    expect(thoughtTally(s).find((t) => t.kind === 'dirt')?.count).toBeGreaterThan(0);
  });

  describe('bare rooms and a team somewhere else (#515)', () => {
    /** A company of BARE.from staff (20 since #577) with a bare office: nothing in it but the workstations. */
    function bare(): GameState {
      const s = station();
      while (s.employees.length < BARE.from) add(s, 'cleaner');
      const office = findRoom(s, OFFICE)!;
      office.furniture = office.furniture.filter((f) => f.type !== 'bin' && f.type !== 'planter');
      return s;
    }

    it('say that the room is dreadful, by its name, and stop saying it when it has a bin and plants', () => {
      const s = bare();
      const worker = s.employees.find((e) => e.role === 'production')!;
      const said = thoughtsOf(s, worker).find((t) => t.kind === 'bare');
      expect(said?.tone).toBe('bad');
      expect(said?.text).toContain(findRoom(s, OFFICE)!.name);
      expect(said?.text).toMatch(/dreadful|bare/i);
      const furnished = structuredClone(s);
      for (const type of ['bin', 'planter', 'planter'] as const) furnished.rooms.find((r) => r.roomId === OFFICE)!.furniture.push({ id: `f-${type}-${furnished.rooms.length}-${Math.random()}`, type, x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
      expect(kinds(furnished, worker)).not.toContain('bare');
    });

    it('name what is missing: the bin alone, or the plants alone', () => {
      const s = bare();
      const worker = s.employees.find((e) => e.role === 'production')!;
      const room = findRoom(s, OFFICE)!;
      const piece = (type: 'bin' | 'planter') => ({ id: `f-${type}-${room.furniture.length}`, type, x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
      room.furniture.push(piece('planter'), { ...piece('planter'), id: 'f-planter-2' });
      expect(thoughtsOf(s, worker).find((t) => t.kind === 'bare')?.text).toMatch(/throw anything away|bin/);
      room.furniture = room.furniture.filter((f) => f.type !== 'planter');
      room.furniture.push(piece('bin'));
      expect(thoughtsOf(s, worker).find((t) => t.kind === 'bare')?.text).toMatch(/plant|bare/);
    });

    it('are counted across the company, and said by nobody in a company under 20 (#577)', () => {
      const s = bare();
      expect(thoughtTally(s).find((t) => t.kind === 'bare')?.count).toBeGreaterThan(0);
      const small = bare();
      small.employees = small.employees.slice(0, BARE.from - 1);
      expect(small.employees.length).toBeLessThan(BARE.from);
      expect(thoughtTally(small).find((t) => t.kind === 'bare')).toBeUndefined();
    });
  });
});

describe('the parts of morale', () => {
  it('moraleTarget is the clamped sum of the parts', () => {
    const s = station();
    findRoom(s, OFFICE)!.cleanliness = 20;
    findRoom(s, OFFICE)!.issue = { kind: 'lighting', workLeft: 2 };
    const desked = employeesWithDesk(s);
    for (const e of s.employees) {
      const p = moraleParts(s, e, desked);
      const sum = MORALE.neutral + p.canteen + p.meals + p.post + p.meeting + p.comfort + p.canteenComfort - p.dirt - p.bare - p.apart - p.issue - p.fans;
      expect(moraleTarget(s, e, desked)).toBeCloseTo(Math.max(0, Math.min(100, sum)));
    }
  });

  it('describes them in words, leaving out the nil ones', () => {
    const s = station();
    findRoom(s, OFFICE)!.cleanliness = 0;
    const worker = s.employees.find((e) => e.role === 'production')!;
    const text = describeMorale(moraleParts(s, worker, employeesWithDesk(s)));
    expect(text).toContain(`${MORALE.neutral} base`);
    expect(text).toContain(`−${MORALE.dirtPenalty} dirt`);
    expect(text).not.toContain('canteen');
  });
});

describe('demands not met (#671)', () => {
  it('cost morale for each, are named in the breakdown, and make the manager say so', () => {
    const s = station();
    const manager = add(s, 'channelManager');
    const desked = employeesWithDesk(s);
    manager.skill = 70;
    const calm = moraleTarget(s, manager, desked);
    expect(moraleParts(s, manager, desked).demands).toBe(0);
    manager.skill = DEMANDS.floor.above + 1;
    const parts = moraleParts(s, manager, desked);
    expect(parts.demands).toBe(3 * DEMANDS.moralePerUnmet);
    expect(moraleTarget(s, manager, desked)).toBeCloseTo(calm - 3 * DEMANDS.moralePerUnmet);
    expect(describeMorale(parts)).toContain(`−${3 * DEMANDS.moralePerUnmet} unmet demands`);
    expect(kinds(s, manager)).toContain('demands');
    expect(thoughtsOf(s, manager).find((t) => t.kind === 'demands')!.tone).toBe('bad');
    expect(thoughtTally(s).some((t) => t.kind === 'demands')).toBe(true);
  });

  it('make a manager above 85 who has no parking space say so (#673)', () => {
    const s = station();
    const manager = add(s, 'channelManager');
    const desked = employeesWithDesk(s);
    manager.skill = DEMANDS.parking.above + 1;
    expect(moraleParts(s, manager, desked).demands).toBe(4 * DEMANDS.moralePerUnmet);
    manager.parkingBay = 0;
    expect(moraleParts(s, manager, desked).demands).toBe(3 * DEMANDS.moralePerUnmet);
  });

  it('make a manager above 90 who has no helicopter say so (#674)', () => {
    const s = station();
    const manager = add(s, 'channelManager');
    const desked = employeesWithDesk(s);
    manager.skill = DEMANDS.helicopter.above + 1;
    manager.parkingBay = 0;
    expect(moraleParts(s, manager, desked).demands).toBe(4 * DEMANDS.moralePerUnmet);
    s.executiveHelicopter = { boughtOn: s.day, price: 1 };
    expect(moraleParts(s, manager, desked).demands).toBe(3 * DEMANDS.moralePerUnmet);
  });

  it('leave everyone else alone', () => {
    const s = station();
    const desked = employeesWithDesk(s);
    for (const e of s.employees.filter((x) => x.role !== 'channelManager')) expect(moraleParts(s, e, desked).demands).toBe(0);
  });

  it('make a famous host ask for a dressing room in their own words (#672)', () => {
    const s = station();
    const host = add(s, 'host');
    const desked = employeesWithDesk(s);
    host.fame = DEMANDS.host.room + 1;
    expect(moraleParts(s, host, desked).demands).toBe(DEMANDS.moralePerUnmet);
    expect(thoughtsOf(s, host).find((t) => t.kind === 'demands')!.text).toMatch(/dressing room/);
    host.fame = DEMANDS.host.toilet + 1;
    expect(moraleParts(s, host, desked).demands).toBe(3 * DEMANDS.moralePerUnmet);
    expect(thoughtsOf(s, host).find((t) => t.kind === 'demands')!.text).toMatch(/dressing room/);
  });
});
