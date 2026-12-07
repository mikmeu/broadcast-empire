import { describe, expect, it } from 'vitest';
import { DEMANDS } from '../config/balance';
import { assignDesk } from './actions';
import { sensibleBot } from './bots';
import { demandsOf, unmetDemands, wantedText } from './demands';
import { createInitialState } from './newGame';
import { ownDesk, workplacesIn } from './office';
import type { Employee, GameState } from './state';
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
    const { s, manager } = managed(90);
    manager.desk = null;
    expect(unmetDemands(s, manager)).toBe(3);
    expect(wantedText(s, manager)).toBe('a bigger office, a higher floor and something nice to look at');
  });
});
