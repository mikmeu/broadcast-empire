import { describe, expect, it } from 'vitest';
import { TOGETHER } from '../config/balance';
import { assignDesk, buildRoom, seatTeams, setRoomDepartment, type ActionResult } from './actions';
import { autoPlaceFurniture, withStaff } from './fixtures';
import { createInitialState } from './newGame';
import { employeesWithDesk, workplacesIn } from './office';
import { apartPeople, seatingPlan, splitTeams } from './seating';
import type { Employee, GameState, Id, Role } from './state';
import { moraleParts } from './upkeep';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

const worker = (role: Role, n: number, hiredOn = 0): Employee => ({
  id: `${role}-${n}`,
  name: `${role} ${n}`,
  role,
  skill: 50,
  salary: 1_000,
  specialties: [],
  fame: 0,
  department: null,
  hiredOn,
  xp: 0,
  level: 1,
  morale: 60,
  location: null,
  desk: null,
  trainingUntil: null,
  courseIn: null,
  leaving: null,
  talentUntil: null,
});
const people = (role: Role, count: number, hiredOn = 0) => Array.from({ length: count }, (_, n) => worker(role, n, hiredOn));

/** Two offices of six workstations each (floors 2 and 3), a team of four marketers hired first and six salespeople: the marketers take the first office, so the salespeople are split 2 and 4. */
function company(): { s: GameState; a: string; b: string } {
  let s: GameState = { ...createInitialState(1), money: 5_000_000, floorsUnlocked: 3 };
  s = { ...s, rooms: s.rooms.filter((r) => r.type !== 'office'), employees: [...people('marketing', 4), ...people('sales', 6, 1)] };
  const ids: string[] = [];
  for (const floor of [2, 3]) {
    const built = buildRoom(s, { floor, x: 0, y: 0, w: 8, h: 5, door: { x: 4.5, z: 5 }, type: 'office' });
    s = ok(built);
    ids.push(String(built.ok && built.id));
    for (let n = 0; n < 6; n++) s = ok(autoPlaceFurniture(s, ids.at(-1)!, 'workstation'));
  }
  // Padded with cleaners to the staff a scattered team is counted from (TOGETHER.from, 20 since #577).
  return { s: withStaff(s, TOGETHER.from), a: ids[0]!, b: ids[1]! };
}

const roomOf = (s: GameState, id: Id) => employeesWithDesk(s).get(id)!.roomId;
const salesIn = (s: GameState) => new Set(s.employees.filter((e) => e.role === 'sales').map((e) => roomOf(s, e.id)));

describe('who sits away from their team (#515)', () => {
  it('has someone away when too few of their team are in the room, and nobody when the team sits together', () => {
    const { s } = company();
    const apart = apartPeople(s, employeesWithDesk(s));
    // Marketing: four in one room, each has the three mates that count.
    for (const e of s.employees.filter((x) => x.role === 'marketing')) expect(apart.has(e.id)).toBe(false);
    // Sales: two in the first office (one mate), four in the second office (three mates).
    expect(s.employees.filter((e) => e.role === 'sales' && apart.has(e.id))).toHaveLength(2);
    expect(splitTeams(s, employeesWithDesk(s)).map((t) => t.team)).toEqual(['sales']);
  });

  it('asks for all of a small team, and never for someone with no teammates at a workstation', () => {
    const { s: base, a } = company();
    // Two researchers in different offices are apart; a lone researcher is not.
    const [one, two] = people('researcher', 2);
    let s: GameState = { ...base, employees: [...base.employees, one!, two!] };
    s = ok(assignDesk(s, one!.id, workplacesIn(s.rooms.find((r) => r.roomId === a)!)[5]!.id));
    s = ok(assignDesk(s, two!.id, workplacesIn(s.rooms.find((r) => r.roomId !== a && r.type === 'office')!)[5]!.id));
    expect(apartPeople(s, employeesWithDesk(s)).has(one!.id)).toBe(true);
    const lone: GameState = { ...s, employees: s.employees.filter((e) => e.id !== two!.id) };
    expect(apartPeople(lone, employeesWithDesk(lone)).has(one!.id)).toBe(false);
  });

  it('is not counted before the company has 20 staff (#577)', () => {
    const { s } = company();
    const small: GameState = { ...s, employees: s.employees.slice(0, TOGETHER.from - 1) };
    expect(apartPeople(small, employeesWithDesk(small)).size).toBe(0);
  });

  it('costs morale, and only for those who are apart', () => {
    const { s } = company();
    const desked = employeesWithDesk(s);
    const apart = apartPeople(s, desked);
    const [away] = s.employees.filter((e) => apart.has(e.id));
    const [together] = s.employees.filter((e) => !apart.has(e.id));
    expect(moraleParts(s, away!, desked).apart).toBe(TOGETHER.penalty);
    expect(moraleParts(s, together!, desked).apart).toBe(0);
  });
});

describe('seating the teams together (#515)', () => {
  it('puts each team in one office, the largest first', () => {
    const { s, a, b } = company();
    const seated = ok(seatTeams(s));
    expect(salesIn(seated).size).toBe(1);
    expect(new Set(seated.employees.filter((e) => e.role === 'marketing').map((e) => roomOf(seated, e.id))).size).toBe(1);
    expect([...salesIn(seated)][0]).not.toBe(roomOf(seated, 'marketing-0'));
    expect([a, b]).toContain([...salesIn(seated)][0]);
    expect(splitTeams(seated, employeesWithDesk(seated))).toHaveLength(0);
  });

  it('keeps the places you gave, and seats the rest of the team beside them', () => {
    const { s, b } = company();
    const mine = workplacesIn(s.rooms.find((r) => r.roomId === b)!)[0]!;
    const given = ok(assignDesk(s, 'marketing-0', mine.id));
    const seated = ok(seatTeams(given));
    expect(seated.employees.find((e) => e.id === 'marketing-0')!.desk).toBe(mine.id);
    expect(roomOf(seated, 'marketing-0')).toBe(b);
    for (const e of seated.employees.filter((x) => x.role === 'marketing')) expect(roomOf(seated, e.id)).toBe(b);
  });

  it('says so when the teams sit together already', () => {
    const { s } = company();
    const seated = ok(seatTeams(s));
    const again = seatTeams(seated);
    expect(again.ok).toBe(false);
  });

  it('plans no more places than there are free workstations', () => {
    const { s } = company();
    const plan = seatingPlan(s);
    expect(plan.size).toBe(10);
    expect(new Set(plan.values()).size).toBe(10);
  });

  it('puts only the people of an office set for a department there (#796)', () => {
    const { s: open, a, b } = company();
    const s = ok(setRoomDepartment(open, b, 'marketing'));
    // They sit apart from the start: marketing in the office for it, sales in the other.
    for (const e of s.employees.filter((x) => x.role === 'marketing')) expect(roomOf(s, e.id)).toBe(b);
    for (const e of s.employees.filter((x) => x.role === 'sales')) expect(roomOf(s, e.id)).toBe(a);
    // And nobody is planned into it who does not work there.
    const placesOfB = new Set(workplacesIn(s.rooms.find((r) => r.roomId === b)!).map((f) => f.id));
    const plan = seatingPlan(s);
    for (const [id, desk] of plan) expect(placesOfB.has(desk)).toBe(s.employees.find((e) => e.id === id)!.role === 'marketing');
    expect(plan.size).toBe(10);
  });
});
