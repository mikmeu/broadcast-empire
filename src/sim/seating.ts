// Who sits with whom (0.24.0, #515): the people of a department at workstations
// should be in the same room, as far as the offices go. This file only reads the
// state: `apartPeople` says who is away from their team (it costs morale, see
// `moraleParts`), `seatingPlan` says where everyone would sit with each team
// kept in as few rooms as it can be (the command `seatTeams` uses it).

import { TOGETHER } from '../config/balance';
import { deskOf, employeesWithDesk, isBroken, needsDesk, ownDesk, ownerOf, worksIn, type Desks } from './office';
import type { Employee, GameState, Id, RentedRoom, TeamId } from './state';
import { TEAMS, teamOf } from './teams';

/** A department that sits at workstations. Hosts and support staff have no team room to share. */
const isDepartment = (team: TeamId) => TEAMS[team].ledBy !== null;

/** Whether someone works at a workstation (writers, editors and audio engineers have rooms of their own). */
const atWorkstation = (employee: Employee) => needsDesk(employee.role) && deskOf(employee) === 'workstation';

/** The team of someone at a workstation, if it is a department. */
const departmentOf = (employee: Employee): TeamId | null => {
  const team = atWorkstation(employee) ? teamOf(employee.role) : null;
  return team && isDepartment(team) ? team : null;
};

/** A department with its people at workstations today, by the room they sit in, the fullest room first. */
export interface TeamRooms {
  team: TeamId;
  rooms: { roomId: string; people: Employee[] }[];
  size: number;
}

export function teamsAtWorkstations(state: GameState, desked: Desks): TeamRooms[] {
  const teams = new Map<TeamId, Map<string, Employee[]>>();
  for (const e of state.employees) {
    const desk = desked.get(e.id);
    const team = desk ? departmentOf(e) : null;
    if (!desk || !team) continue;
    const rooms = teams.get(team) ?? new Map<string, Employee[]>();
    rooms.set(desk.roomId, [...(rooms.get(desk.roomId) ?? []), e]);
    teams.set(team, rooms);
  }
  return [...teams].map(([team, rooms]) => ({
    team,
    rooms: [...rooms].map(([roomId, people]) => ({ roomId, people })).sort((a, b) => b.people.length - a.people.length),
    size: [...rooms.values()].reduce((n, people) => n + people.length, 0),
  }));
}

/** How many of their team someone should have in the room: `TOGETHER.mates`, or all of them in a smaller team. */
const matesNeeded = (size: number) => Math.min(TOGETHER.mates, size - 1);

/** Who is away from their team: at a workstation with too few of their team in the room. Nobody before the company has `TOGETHER.from` staff. */
export function apartPeople(state: GameState, desked: Desks): ReadonlySet<Id> {
  const apart = new Set<Id>();
  if (state.employees.length < TOGETHER.from) return apart;
  for (const { rooms, size } of teamsAtWorkstations(state, desked)) {
    for (const { people } of rooms) if (people.length - 1 < matesNeeded(size)) for (const p of people) apart.add(p.id);
  }
  return apart;
}

/** The teams that have someone apart, with where they sit. */
export function splitTeams(state: GameState, desked: Desks): TeamRooms[] {
  const apart = apartPeople(state, desked);
  return teamsAtWorkstations(state, desked).filter((t) => t.rooms.some((r) => r.people.some((p) => apart.has(p.id))));
}

/**
 * Where the people at workstations who have no place of their own would sit, by person, as the id of the desk:
 * the largest teams first, each in as few rooms as the free workstations allow. A team goes first to a room
 * where some of it sits already (a place somebody was given), then to the room with room for all of the rest,
 * then to the room with the most places left. Workstations that are broken are left out. The newest come first.
 */
export function seatingPlan(state: GameState): Map<Id, Id> {
  // Only people who have a desk today are moved: whoever there is no desk for (see `employeesWithDesk`) stays without, so nobody loses theirs.
  const desked = employeesWithDesk(state);
  const free = new Map<string, { itemId: Id; tier: number }[]>();
  /** The free places of the offices set for a department (0.26.0, #796): only its people are put there, before the teams are seated. */
  const reserved: { room: RentedRoom; places: { itemId: Id; tier: number }[] }[] = [];
  for (const room of state.rooms) {
    if (room.type !== 'office') continue;
    const places = room.furniture.filter((f) => f.type === 'workstation' && !isBroken(f) && !ownerOf(state, f.id)).map((f) => ({ itemId: f.id, tier: f.tier }));
    places.sort((a, b) => b.tier - a.tier);
    if (places.length === 0) continue;
    if (room.onlyDepartment) reserved.push({ room, places });
    else free.set(room.roomId, places);
  }
  const roomOfOwn = new Map<Id, string>();
  for (const e of state.employees) {
    const own = ownDesk(state, e);
    if (own && atWorkstation(e)) roomOfOwn.set(e.id, own.room.roomId);
  }

  const plan = new Map<Id, Id>();
  const seatedAlready = new Set<Id>();
  for (const { room, places } of reserved) {
    const people = state.employees.filter((e) => atWorkstation(e) && desked.has(e.id) && !roomOfOwn.has(e.id) && !seatedAlready.has(e.id) && worksIn(room, e)).sort((a, b) => a.hiredOn - b.hiredOn);
    people.slice(0, places.length).forEach((e, n) => {
      plan.set(e.id, places[n]!.itemId);
      seatedAlready.add(e.id);
    });
  }

  const teams = new Map<TeamId | 'other', Employee[]>();
  for (const e of state.employees) if (atWorkstation(e) && desked.has(e.id) && !seatedAlready.has(e.id)) teams.set(departmentOf(e) ?? 'other', [...(teams.get(departmentOf(e) ?? 'other') ?? []), e]);

  const order = [...teams].sort(([, a], [, b]) => b.length - a.length);
  for (const [, members] of order) {
    // How many of the team sit in each room: the places somebody was given, and those we give below.
    const present = new Map<string, number>();
    for (const e of members) {
      const room = roomOfOwn.get(e.id);
      if (room) present.set(room, (present.get(room) ?? 0) + 1);
    }
    const waiting = members.filter((e) => !roomOfOwn.has(e.id)).sort((a, b) => a.hiredOn - b.hiredOn);
    while (waiting.length > 0) {
      const open = [...free].filter(([, places]) => places.length > 0);
      if (open.length === 0) break;
      const here = open.filter(([roomId]) => present.has(roomId)).sort(([a], [b]) => present.get(b)! - present.get(a)!)[0];
      const fits = open.filter(([, places]) => places.length >= waiting.length).sort(([, a], [, b]) => a.length - b.length)[0];
      const most = [...open].sort(([, a], [, b]) => b.length - a.length)[0]!;
      const [roomId, places] = here ?? fits ?? most;
      const seated = waiting.splice(0, places.length);
      seated.forEach((e, n) => plan.set(e.id, places[n]!.itemId));
      places.splice(0, seated.length);
      present.set(roomId, (present.get(roomId) ?? 0) + seated.length);
    }
  }
  return plan;
}
