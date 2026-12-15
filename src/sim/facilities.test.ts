import { describe, expect, it } from 'vitest';
import { automationWaiting, runAutomation } from './automation';
import { toDay } from './calendar';
import { officeReport, shortOfStaff } from './facilities';
import { createInitialState } from './newGame';
import { deskFor, deskRoomFor, employeesWithDesk } from './office';
import type { Employee, Furniture, GameState, RentedRoom } from './state';
import { unlockAll } from './unlocks';

const piece = (id: string, type: Furniture['type']): Furniture => ({ id, type, x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
const mgmt: RentedRoom = { roomId: 'mgmt', name: 'mgmt', floor: 1, x: 0, y: 0, w: 6, h: 5, door: { x: 1.5, z: 0 }, type: deskRoomFor('manager'), furniture: [piece('md1', deskFor('manager'))], cleanliness: 100, issue: null };

/** A company on the 1st of a month with a head of Facilities at a desk, and nothing else to say about the office. */
function company(skill = 80): GameState {
  const s = unlockAll(createInitialState(1));
  s.day = toDay(1995, 3, 1);
  s.rooms = [mgmt];
  const base = structuredClone(s.employees[0]!);
  const worker = (id: string, role: Employee['role'], extra: Partial<Employee> = {}): Employee => ({ ...structuredClone(base), id, name: id, role, department: null, skill, away: null, trainingUntil: null, leaving: null, morale: 100, ...extra });
  // A cleaner and a maintenance worker, so that the support staff keep up.
  s.employees = [worker('head', 'manager', { name: 'Fay Facility', department: 'facilities' }), worker('cl', 'cleaner'), worker('mw', 'maintenance')];
  s.messages = [];
  return s;
}

const mailsOf = (s: GameState) => s.messages.filter((m) => m.from.title === 'Head of Facilities');

describe('the head of Facilities (#600)', () => {
  it('writes on the 1st that the office is in good order when nothing is wrong', () => {
    const s = company();
    expect(officeReport(s)).toEqual([]);
    runAutomation(s);
    const [mail] = mailsOf(s);
    expect(mail?.text).toMatch(/Fay Facility, head of Facilities: the office is in good order/);
    expect(mail?.kind).toBe('info');
    expect(mail?.topic).toBe('routine');
  });

  it('lists what is wrong: who has no desk, and the support staff who cannot keep up', () => {
    const s = company();
    const base = s.employees[0]!;
    s.employees.push({ ...structuredClone(base), id: 'rep', name: 'Rep', role: 'sales', department: null });
    expect(officeReport(s)).toContain('1 person has no working desk, and can’t work.');
    runAutomation(s);
    expect(mailsOf(s)[0]?.text).toMatch(/on the office this month: .*no working desk/);
  });

  it('shortOfStaff is true only when there is work and less capacity than it needs', () => {
    expect(shortOfStaff({ needed: 0, capacity: 0 })).toBe(false);
    expect(shortOfStaff({ needed: 2, capacity: 1 })).toBe(true);
    expect(shortOfStaff({ needed: 2, capacity: 2 })).toBe(false);
  });

  it('writes only on the 1st of the month', () => {
    const s = company();
    s.day += 1;
    runAutomation(s);
    expect(mailsOf(s)).toHaveLength(0);
  });

  it('writes nothing without a head who is at work: not locked, not away, with a desk and a skill above 50', () => {
    const locked = company();
    locked.unlocked = locked.unlocked.filter((f) => f !== 'facilityManager');
    runAutomation(locked);
    expect(mailsOf(locked)).toHaveLength(0);
    expect(automationWaiting(locked, 'facilities')).toMatch(/level 5/);

    const away = company();
    away.employees[0]!.away = { reason: 'sick', from: away.day - 1, until: away.day + 5, temp: null };
    runAutomation(away);
    expect(mailsOf(away)).toHaveLength(0);

    const deskless = company();
    deskless.rooms = [];
    expect(employeesWithDesk(deskless).has('head')).toBe(false);
    runAutomation(deskless);
    expect(mailsOf(deskless)).toHaveLength(0);
    expect(automationWaiting(deskless, 'facilities')).toMatch(/no desk/);

    const weak = company(50);
    runAutomation(weak);
    expect(mailsOf(weak)).toHaveLength(0);
    expect(automationWaiting(weak, 'facilities')).toMatch(/skill above 50/);

    const none = company();
    none.employees = [];
    runAutomation(none);
    expect(automationWaiting(none, 'facilities')).toMatch(/hire one/);
    expect(none.messages).toHaveLength(0);
  });

  it('is muted with the Upkeep mail group', () => {
    const s = company();
    s.mailOff = ['upkeep'];
    runAutomation(s);
    expect(mailsOf(s)).toHaveLength(0);
  });

  it('draws no random numbers', () => {
    const s = company();
    const before = s.rngState;
    runAutomation(s);
    expect(s.rngState).toBe(before);
  });
});
