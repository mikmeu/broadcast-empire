// The working day: who is at work when, and how they get there. Pure: it
// follows from the game state and the day, so the office (layout.ts) and the
// street (street.ts) tell the same story.
//
// Times are hours on the office clock (OFFICE_DAY): 9 is nine in the morning.
// The simulation knows nothing of this; it is only what the player sees.

import { OFFICE_DAY, SLOTS, SLOT_HOURS } from '../config/world';
import { RECEPTIONIST_NAME } from '../config/names';
import { getGenre } from '../config/genres';
import { presenterOf } from '../sim/backup';
import { onAirIds, slotsOf } from '../sim/deals';
import { eventContext } from '../sim/events';
import { execFlies, rushShows } from '../sim/helicopter';
import { nameFromKey } from '../sim/names';
import { eventAt } from '../sim/ownEvents';
import { driverOf, tripHours } from '../sim/deliveryVan';
import { shiftOf as vanShiftOf, vanCovers, vanCrews } from '../sim/newsVans';
import { buildingOf, employeesWithDesk, isBroken } from '../sim/office';
import { brainstormRoom, channelMeetingLeader, channelTeamText, meetingLeader, meetingRoomsToday } from '../sim/morale';
import { BRAINSTORM, DELIVERY, MEETINGS, isRecorded, type OwnEventKind } from '../config/balance';
import { shootsTomorrow } from '../sim/recording';
import { TEAMS, channelMembers, departmentMembers, notWorking } from '../sim/teams';
import { shops } from '../sim/merchandise';
import { carBays, parkedVans, vanBays } from './parking';
import { siteOfGame } from './sites';
import { layoutOf } from './townLayout';
import { roadsOf } from './traffic';
import { BUS_WALK, busWalkOf } from './walks';
import type { Employee, GameState, Id, RentedRoom, Show, TeamId } from '../sim/state';

/** How someone comes to work and goes home. */
export type Travel = 'walk' | 'bus' | 'taxi' | 'car';

/** The hours someone is at work on a day. */
export interface Shift {
  from: number;
  to: number;
  /** In before the clock starts: at their post when the day begins, without being seen to arrive. */
  early: boolean;
}

export const DAY = {
  /** The hours of everyone but hosts and production staff. */
  office: { from: 9, to: 17 },
  /** How long a shift of the production staff is at least. */
  shift: 8,
  /** A host is in this long before their first show, and stays this long after their last. */
  hostBefore: 0.75,
  hostAfter: 0.25,
  /** Production staff are in this long before the first show they work on, and stay this long after the last. */
  crewBefore: 0.5,
  crewAfter: 0.25,
  /** Lunch is eaten between these hours, dinner between those, and a meal takes this long. */
  lunch: { from: 11, to: 14 },
  dinner: { from: 17, to: 18.75 },
  meal: 0.75,
  /** From getting off the bus to the door, and from the door to wherever they go on leaving: hours on the clock, the time it takes in the street (0.16.0). */
  busWalk: BUS_WALK,
  /** How long it takes to get from one's place to the door when the day is done. */
  wayOut: 0.5,
  /** An audience is in its seats this long before the show, and gets up this long after. */
  audienceBefore: 0.5,
  audienceAfter: 0.25,
  /** The guest of a talk show comes by taxi this long before the show, and goes home this long after it. */
  guestBefore: 0.5,
  guestAfter: 0.25,
  /** Shares of those who come on foot, by bus and by car (0.20.0); the rest take a taxi. */
  onFoot: 0.3,
  byBus: 0.3,
  byCar: 0.25,
  /** The share of hosts who come by car (0.20.0); the rest take a taxi. */
  hostsByCar: 0.5,
  /** A car is in its bay this long before its owner is at the door, and stays this long after they have come out of it. */
  parkedBefore: 0.5,
  parkedAfter: 0.25,
  /** The walk of the driver of your own delivery van (0.25.0, #662) between its bay and the door, hours on the clock: they are at the door this long after the van is in, and out of it this long before it leaves. */
  vanWalk: 0.1,
} as const;

/**
 * The office day of an event in your own event hall (0.24.0, #537), the same for every kind: the audience comes on three morning buses
 * (hours at the stop), sits through three acts and, in the two breaks, about half of it gets up for half an hour. The host and the
 * technician are in from `staffFrom`. Everyone has gone home before the bus of 21:45.
 */
export const EVENT_DAY = {
  buses: [8.75, 9.75, 10.75],
  acts: [[11.25, 13], [14, 17], [18, 20.5]],
  breaks: [[13, 14], [17, 18]],
  staffFrom: 10.5,
  /** How long someone who gets up in a break is gone, and how much later the second half of them gets up. */
  breakFor: 0.5,
  breakStagger: 0.25,
  /** The audience leaves in this many groups, a beat apart, once the last act is over. */
  leaveGroups: 3,
  leaveEvery: 0.25,
} as const;

/** The pieces of an event hall where someone serves, and the audience queues in the breaks. */
export const SERVED: readonly string[] = ['eventBar', 'foodStall'];

/** Where the programme of an event stands at an hour: before the first act, in an act, in a break, or over. */
export type EventPhase = 'before' | 'act' | 'break' | 'over';

export function eventPhase(hour: number): EventPhase {
  const { acts } = EVENT_DAY;
  if (hour < acts[0][0]) return 'before';
  if (hour >= acts[acts.length - 1]![1]) return 'over';
  return acts.some(([from, to]) => hour >= from && hour < to) ? 'act' : 'break';
}

/** When the audience of an event sits in the seat `n` of the hall (counted across its blocks): the hour they walk in, the hours they are up in the breaks, the hour they leave their seat and the hour they walk out of the door. */
export function eventSeat(n: number, busWalk: number): { in: number; away: [from: number, to: number][]; leave: number; out: number } {
  const { buses, breaks, acts, breakFor, breakStagger, leaveGroups, leaveEvery } = EVENT_DAY;
  const leave = acts[acts.length - 1]![1] + (Math.floor(n / buses.length) % leaveGroups) * leaveEvery;
  const away = breaks.flatMap(([from], k): [number, number][] => {
    if ((n + k) % 2 !== 0) return [];
    const start = from + (Math.floor(n / 2) % 2) * breakStagger;
    return [[start, start + breakFor]];
  });
  return { in: buses[n % buses.length]! + busWalk, away, leave, out: leave + DAY.wayOut };
}

/**
 * The hours the one who serves behind a bar or a food stall of an event hall (0.24.0, #538) is in the building: they come on the second bus,
 * stay for the whole programme, and take the bus home when the last act is over. The hours of the bus stop; a walk comes after it.
 */
export function eventServer(busWalk: number): { in: number; leave: number; out: number } {
  const leave = EVENT_DAY.acts[EVENT_DAY.acts.length - 1]![1];
  return { in: EVENT_DAY.buses[1]! + busWalk, leave, out: leave + DAY.wayOut };
}

/** An event being played out in a hall today, with the two people it needs at work: the host and a technician for the control desk (null for either if there is none). */
export interface EventPlay {
  roomId: string;
  name: string;
  kind: OwnEventKind;
  hostId: Id | null;
  techId: Id | null;
}

const playCache = new WeakMap<GameState, EventPlay[]>();

/**
 * The events played out in the halls today, in the order of the building. Each takes one technician, the one hired first who is working and
 * not yet at another hall, so two halls with events get two if there are two. Worked out once for a state, for `shiftOf` runs often.
 */
export function eventPlays(state: GameState): EventPlay[] {
  const cached = playCache.get(state);
  if (cached) return cached;
  const techs = state.employees.filter((e) => e.role === 'technician' && !notWorking(state, e)).sort((a, b) => a.hiredOn - b.hiredOn || a.id.localeCompare(b.id));
  const plays: EventPlay[] = [];
  for (const room of state.rooms) {
    if (room.type !== 'eventHall') continue;
    const event = eventAt(state, room.roomId);
    if (event) plays.push({ roomId: room.roomId, name: event.name, kind: event.kind, hostId: event.hostId, techId: techs[plays.length]?.id ?? null });
  }
  playCache.set(state, plays);
  return plays;
}

/** A number from 0 to 1 that is different for every person and day, and always the same for one. */
export function chance(id: Id, day: number, salt: number): number {
  let h = (day * 374761393 + salt * 668265263) | 0;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/**
 * The slots a show is made in today (0.25.0, #591): the slots it airs in if it is live, the slots it shoots in if it is made in
 * advance (the plan of tomorrow's shoots that the Staffing screen shows): the cast and the audience come for these, not for the airing.
 */
export function studioSlots(state: GameState, show: Show): number[] {
  return isRecorded(show.genre) ? shootsTomorrow(state).get(show.id) ?? [] : slotsOf(state, show.id);
}

/** The shows that are made today: live ones on a schedule, and recorded ones that shoot (also those that air nowhere yet), all with a studio. */
const made = (state: GameState): Show[] => {
  const scheduled = onAirIds(state);
  return state.shows.filter((show) => show.studioId !== null && (isRecorded(show.genre) ? studioSlots(state, show).length > 0 : scheduled.has(show.id)));
};

/** The hours a show is made today: one stretch for every slot it fills on the air, or shoots in if it is made in advance. */
export function studioHours(state: GameState, show: Show): [from: number, to: number][] {
  const slots = new Set(studioSlots(state, show));
  return [...slots].sort((a, b) => a - b).map((slot) => [SLOT_HOURS[SLOTS[slot]!][0], SLOT_HOURS[SLOTS[slot]!][1]]);
}

/** The first start and the last end of the shows someone presents or works on today, or null if they have none. */
function span(state: GameState, mine: (show: Show) => boolean): [first: number, last: number] | null {
  const times = made(state).filter(mine).flatMap((show) => studioHours(state, show));
  return times.length === 0 ? null : [Math.min(...times.map((t) => t[0])), Math.max(...times.map((t) => t[1]))];
}

const FIRST_SHOW = SLOT_HOURS[SLOTS[0]][0];

/**
 * When someone is at work today, or null for a host without a show on the air:
 *
 * - Hosts come shortly before their first show and leave shortly after their last.
 * - Production staff work a day of eight hours around the shows they make:
 *   the usual nine to five if that covers them, from the start of the day if
 *   they have the first show, and into the evening if they have a late one.
 * - Everyone else works from nine to five.
 *
 * Whoever is needed for the first show of the day is in before the clock starts.
 */
export function shiftOf(state: GameState, employee: Employee): Shift | null {
  const { office } = DAY;
  // Whoever fronts an event or works its control desk (0.24.0, #537) is in for the whole programme.
  const plays = eventPlays(state);
  const playing = plays.length > 0 && plays.some((p) => p.hostId === employee.id || p.techId === employee.id);
  const event: [number, number] = [EVENT_DAY.staffFrom, EVENT_DAY.acts[EVENT_DAY.acts.length - 1]![1] + DAY.hostAfter];
  if (employee.role === 'host') {
    // A juror of a talent show (0.23.0, #405) is at work for its slot too.
    const shows = span(state, (show) => presenterOf(state, show)?.id === employee.id || (show.jury?.includes(employee.id) ?? false));
    if (!shows) return playing ? { from: event[0], to: event[1], early: false } : null;
    const early = shows[0] <= FIRST_SHOW;
    const from = early ? OFFICE_DAY.from : shows[0] - DAY.hostBefore;
    const to = Math.min(OFFICE_DAY.to, shows[1] + DAY.hostAfter);
    if (!playing) return { from, to, early };
    return { from: early ? from : Math.min(from, event[0]), to: Math.max(to, event[1]), early };
  }
  if (employee.role === 'technician' && playing) return { from: event[0], to: event[1], early: false };
  if (employee.role !== 'production' && employee.role !== 'journalist') return { ...office, early: false };
  const shows = span(state, (show) => show.staffIds.includes(employee.id));
  if (!shows) return { ...office, early: false };
  const early = shows[0] - DAY.crewBefore < office.from;
  const late = shows[1] > office.to;
  // Never home before the last show they work on is over.
  const to = Math.min(OFFICE_DAY.to, Math.max(shows[1] + DAY.crewAfter, late ? 0 : early ? OFFICE_DAY.from + DAY.shift : office.to));
  const from = early ? OFFICE_DAY.from : late ? Math.max(office.from, to - DAY.shift) : office.from;
  return { from, to, early };
}

/** The id the player's own character goes by among the people of the office. */
export const CEO_ID = 'ceo';
/** The player keeps office hours. */
export const CEO_SHIFT: Shift = { ...DAY.office, early: false };
/** The player as someone who comes to work. */
export const ceoOf = (state: GameState) => ({ id: CEO_ID, name: state.playerName, role: 'ceo' as const });

/**
 * How someone would like to travel on a day. Hosts come by car or take a taxi;
 * the others walk, take the bus, drive or take a taxi as the day has it. Whether
 * there is a bay for the car is another matter: see `travelFor`.
 */
export function travelOf(employee: { id: Id; role: Employee['role'] | 'ceo'; parkingBay?: number }, day: number): Travel {
  if (employee.parkingBay != null) return 'car';
  const roll = chance(employee.id, day, 1);
  if (employee.role === 'host') return roll < DAY.hostsByCar ? 'car' : 'taxi';
  return roll < DAY.onFoot ? 'walk' : roll < DAY.onFoot + DAY.byBus ? 'bus' : roll < DAY.onFoot + DAY.byBus + DAY.byCar ? 'car' : 'taxi';
}

/** The bays for cars that are open in this game's car park. */
export const companyCarBays = (state: GameState) => carBays(buildingOf(state), state.floorsUnlocked, layoutOf(siteOfGame(state)));

/** The bays of the company's car park that go to the cars of a day, by the id of whoever parks there (0.20.0). */
export type CarPlan = Map<Id, number>;

let planned: { state: GameState; employees: GameState['employees']; floors: number; day: number; plan: CarPlan } | null = null;

/**
 * Who parks where on a day. Everyone who would come by car (`travelOf`) gets a
 * bay of the open part of the lot (parking.ts) that is free for as long as
 * their car is there, starting from a place in the lot that follows from their
 * id; a manager with a bay of their own always parks in it; someone for whom there is none takes a taxi instead. No random numbers
 * are drawn, so nothing else in a seeded game moves.
 */
export function carPlan(state: GameState, day: number): CarPlan {
  if (planned?.state === state && planned.employees === state.employees && planned.floors === state.floorsUnlocked && planned.day === day) return planned.plan;
  const open = companyCarBays(state);
  // A manager's own bay (#673) is theirs alone: it leaves the pool, and their car goes straight into it.
  const own = new Map<Id, number>();
  for (const e of state.employees) if (e.parkingBay != null && open.some((b) => b.id === e.parkingBay) && ![...own.values()].includes(e.parkingBay)) own.set(e.id, e.parkingBay);
  const reserved = new Set(own.values());
  const bays = open.filter((b) => !reserved.has(b.id));
  // The driver of your own van (#662) comes and goes with the van, not in a car of their own.
  const driver = vanDriverDay(state, day)?.id;
  const wishes = [...state.employees, ceoOf(state)].flatMap((person) => {
    if (travelOf(person, day) !== 'car' || person.id === driver) return [];
    const shift = person.role === 'ceo' ? CEO_SHIFT : shiftOf(state, person);
    if (!shift) return [];
    const from = (doorTime(shift, 'car') ?? OFFICE_DAY.from) - DAY.parkedBefore;
    const to = shift.to + DAY.wayOut + DAY.parkedAfter;
    return [{ id: person.id, from, to }];
  });
  const plan: CarPlan = new Map();
  const taken: { bay: number; from: number; to: number }[] = [];
  for (const { id, from, to } of wishes.sort((a, b) => a.from - b.from || (a.id < b.id ? -1 : 1))) {
    if (own.has(id)) {
      plan.set(id, own.get(id)!);
      continue;
    }
    const first = Math.floor(chance(id, day, 7) * bays.length);
    for (let n = 0; n < bays.length; n++) {
      const bay = bays[(first + n) % bays.length]!.id;
      if (taken.some((t) => t.bay === bay && t.from < to && from < t.to)) continue;
      taken.push({ bay, from, to });
      plan.set(id, bay);
      break;
    }
  }
  planned = { state, employees: state.employees, floors: state.floorsUnlocked, day, plan };
  return plan;
}

/** How someone travels on a day: as `travelOf` has it, but by taxi where the car park has no bay left for their car. */
export function travelFor(state: GameState, employee: { id: Id; role: Employee['role'] | 'ceo' }, day: number): Travel {
  const wish = travelOf(employee, day);
  return wish === 'car' && !carPlan(state, day).has(employee.id) ? 'taxi' : wish;
}

/** The bus someone takes to be in by a time: the last one that stands at the stop no later than a quarter of an hour before it. */
export const busBefore = (hour: number) => Math.floor(hour - 0.75 - 0.25 + 1e-9) + 0.75;

/**
 * When someone walks in through the door: at the start of their shift, or for
 * those who come by bus a walk after the bus that stands at the stop at a
 * quarter to. Null for those who are in before the day begins.
 */
export function doorTime(shift: Shift, travel: Travel, busWalk: number = DAY.busWalk): number | null {
  if (shift.early) return null;
  return travel === 'bus' ? Math.max(shift.from, busBefore(shift.from + 0.25) + busWalk) : shift.from;
}

/** The walk from the bus stop to the door in the town of the company's headquarters (#221). */
export const busWalkFor = (state: GameState): number => busWalkOf(roadsOf(layoutOf(siteOfGame(state))));

/** Whether someone is in the building at an hour: from walking in until their shift ends. */
export function atWork(shift: Shift | null, travel: Travel, hour: number, busWalk: number = DAY.busWalk): boolean {
  if (!shift) return false;
  return hour >= (doorTime(shift, travel, busWalk) ?? OFFICE_DAY.from) && hour < shift.to;
}

/** A journey to or from the office that can be seen in the street. */
export interface Trip {
  /** Unique for the day: who, and which way. */
  key: string;
  /** Whose journey: an employee's id, or a name for someone who does not work here. */
  id: Id;
  name: string;
  way: 'in' | 'out';
  travel: Travel;
  /** For the way in: when they walk through the door. For the way out: when they come out of it. */
  at: number;
  /** For those who come by car (0.20.0): the car of the day, the same on the way in and the way out, and the bay it stands in (parking.ts). */
  car?: { key: string; bay: number };
  /** For the driver of your own delivery van (0.25.0, #662): the car is the van, which the street moves by its visits (`stepDeliveries`), so the walk neither orders, parks nor sends it off by itself. */
  van?: true;
}

/** A made-up name, the same every time for the same key: for the people who come here but don't work here. */
const madeUpName = nameFromKey;

/**
 * The name of one of the cast of a show that has no host (0.14.0): made up,
 * and the same every time for that show and place, so they keep their looks.
 */
export const castName = (showId: string, n: number): string => madeUpName(`${showId}:${n}`);

/**
 * The name of someone in the audience of a show (0.17.0), by their seat
 * counted across all the blocks of seating in the studio: the same for the
 * one who comes by bus and the one in the seat, and the same every time that
 * show is on.
 */
export const audienceName = (showId: string, seat: number): string => madeUpName(`${showId}:audience:${seat}`);

/** The key the audience of an event in an event hall is named by: the same in the office and on the bus. */
export const eventAudience = (hallId: string): string => `event:${hallId}`;

/** The name of the one who serves at a bar or a food stall of an event hall (#538): made up, and the same in the office and on the bus. */
export const serverName = (hallId: string, pieceId: string): string => madeUpName(`event:${hallId}:server:${pieceId}`);

/** The receptionist's name (0.17.0): the same in every game, since #155 a fixed one (config/names.ts). */
export const receptionistName = (): string => RECEPTIONIST_NAME;

/** The name of the guest of a talk show (0.17.0). */
export const guestName = (showId: string): string => madeUpName(`${showId}:guest`);

/** The name of a contestant on a game show (0.17.0), by their place. */
export const contestantName = (showId: string, n: number): string => madeUpName(`${showId}:contestant:${n}`);

/**
 * The shows of a studio that bring a guest, with the hours the guest is there
 * today: from before the show until after it. Shared by the office (layout.ts)
 * and the street, so the one who gets out of the taxi is the one at the table.
 */
export function guestStays(state: GameState, studioId: string): { show: Show; from: number; to: number }[] {
  return made(state)
    .filter((show) => show.studioId === studioId)
    .flatMap((show) => studioHours(state, show).map(([from, to]) => ({ show, from: from - DAY.guestBefore, to: to + DAY.guestAfter })));
}

/** The id of the guest of the talk show in a studio: the same in the office and in the street. */
export const guestId = (studioId: string) => `visitor-guest-${studioId}`;

/** The id of the consultant of a channel's brainstorm (0.25.0, #601): the same in the office and in the street. */
export const consultantId = (channelId: string) => `visitor-consultant-${channelId}`;

/** The name of the consultant of a channel's brainstorm: made up, and the same for that channel and brainstorm. */
export const consultantName = (channelId: string, from: number): string => madeUpName(`${channelId}:consultant:${from}`);

/** The channels whose brainstorm sits in a meeting room today, with the hours of the session: the consultant is there from a little before it until a little after. */
export function consultantStays(state: GameState): { channelId: Id; name: string; from: number; to: number }[] {
  return state.channels
    .filter((c) => brainstormRoom(state, c.id))
    .map((c) => ({ channelId: c.id, name: consultantName(c.id, state.brainstorms[c.id]!.from), from: BRAINSTORM.from - DAY.guestBefore, to: BRAINSTORM.to + DAY.guestAfter }));
}

/** A team's or a channel's production team's meeting that sits in a meeting room today (#638): who sits in it, the leader first, and what it is called. */
export interface MeetingSession {
  /** In the middle of a sentence: “a meeting of the sales team”. */
  text: string;
  room: RentedRoom;
  leaderId: Id | null;
  memberIds: Id[];
  from: number;
  to: number;
}

/** The team and channel meetings held today that have a room, in the order the rooms were handed out. */
export function meetingSessions(state: GameState): MeetingSession[] {
  const sessions: MeetingSession[] = [];
  for (const { kind, id, room } of meetingRoomsToday(state)) {
    if (!room || kind === 'brainstorm') continue;
    const channel = kind === 'channel' ? state.channels.find((c) => c.id === id) : undefined;
    if (kind === 'channel' && !channel) continue;
    const team = id as TeamId;
    sessions.push({
      text: `a meeting of ${channel ? channelTeamText(channel) : TEAMS[team].inText}`,
      room,
      leaderId: (channel ? channelMeetingLeader(state, id) : meetingLeader(state, team))?.id ?? null,
      memberIds: (channel ? channelMembers(state, id) : departmentMembers(state, team)).map((e) => e.id),
      from: MEETINGS.from,
      to: MEETINGS.to,
    });
  }
  return sessions;
}

/**
 * Everyone's journeys of a day: staff coming in and going home, the audiences
 * of the shows, and the guests of the talk shows, who come and go by taxi.
 * `guests` are the studios of the talk shows that have a seat for a guest.
 */
export function tripsOf(state: GameState, day: number, audiences: { studioId: string; seats: number }[] = [], guests: string[] = []): Trip[] {
  const trips: Trip[] = [];
  const cars = carPlan(state, day);
  const busWalk = busWalkFor(state);
  const driving = vanDriverDay(state, day);
  for (const person of [...state.employees, ceoOf(state)]) {
    const shift = person.role === 'ceo' ? CEO_SHIFT : shiftOf(state, person);
    if (!shift) continue;
    // The driver of your own van (#662) walks to the door from the van and back to it, for each of its visits, and has no commute.
    if (driving && person.id === driving.id) {
      driving.visits.forEach((visit, n) => {
        const car = { key: visit.key, bay: visit.bay };
        trips.push({ key: `${day}:${person.id}:van${n}:in`, id: person.id, name: person.name, way: 'in', travel: 'car', at: visit.in + DAY.vanWalk, car, van: true });
        trips.push({ key: `${day}:${person.id}:van${n}:out`, id: person.id, name: person.name, way: 'out', travel: 'car', at: visit.out - DAY.vanWalk, car, van: true });
      });
      continue;
    }
    const travel = travelFor(state, person, day);
    const bay = travel === 'car' ? cars.get(person.id) : undefined;
    const car = bay === undefined ? {} : { car: { key: `${day}:${person.id}`, bay } };
    const door = doorTime(shift, travel, busWalk);
    if (door !== null) trips.push({ key: `${day}:${person.id}:in`, id: person.id, name: person.name, way: 'in', travel, at: door, ...car });
    // Whoever works until the day ends is not seen to leave.
    const out = shift.to + DAY.wayOut;
    if (out < OFFICE_DAY.to) trips.push({ key: `${day}:${person.id}:out`, id: person.id, name: person.name, way: 'out', travel, at: out, ...car });
  }
  // Seats are counted across the blocks of a studio, as in the office (layout.ts), so a second block brings people of its own.
  const counted = new Map<string, number>();
  for (const { studioId, seats } of audiences) {
    const first = counted.get(studioId) ?? 0;
    counted.set(studioId, first + seats);
    const slots = made(state).filter((show) => show.studioId === studioId).flatMap((show) => studioHours(state, show).map((hours) => [show, ...hours] as const));
    for (const [show, from, to] of slots) {
      for (let n = first; n < first + seats; n++) {
        const id = `audience-${studioId}-${from}-${n}`;
        const name = audienceName(show.id, n);
        // They come by the bus before the show and take the next one home.
        if (from - DAY.audienceBefore > OFFICE_DAY.from + 0.5) trips.push({ key: `${day}:${id}:in`, id, name, way: 'in', travel: 'bus', at: from - DAY.audienceBefore });
        if (to + DAY.audienceAfter + DAY.wayOut < OFFICE_DAY.to) trips.push({ key: `${day}:${id}:out`, id, name, way: 'out', travel: 'bus', at: to + DAY.audienceAfter + DAY.wayOut });
      }
    }
    // The office day of an event held in this hall (#537): the audience comes on the morning buses, as the seats fill, and takes the bus home as they empty.
    if (eventAt(state, studioId)) {
      for (let n = first; n < first + seats; n++) {
        const id = `audience-${studioId}-event-${n}`;
        const name = audienceName(eventAudience(studioId), n);
        const seat = eventSeat(n, busWalk);
        trips.push({ key: `${day}:${id}:in`, id, name, way: 'in', travel: 'bus', at: seat.in });
        if (seat.out < OFFICE_DAY.to) trips.push({ key: `${day}:${id}:out`, id, name, way: 'out', travel: 'bus', at: seat.out });
      }
    }
  }
  // One person serves behind each bar and food stall of a hall with an event: they come on a morning bus and go home when the programme is over. Not staff, and they cost nothing.
  const server = eventServer(busWalk);
  for (const room of state.rooms) {
    if (room.type !== 'eventHall' || !eventAt(state, room.roomId)) continue;
    for (const piece of room.furniture.filter((f) => SERVED.includes(f.type) && !isBroken(f))) {
      const id = `server-${room.roomId}-${piece.id}`;
      const name = serverName(room.roomId, piece.id);
      trips.push({ key: `${day}:${id}:in`, id, name, way: 'in', travel: 'bus', at: server.in });
      if (server.out < OFFICE_DAY.to) trips.push({ key: `${day}:${id}:out`, id, name, way: 'out', travel: 'bus', at: server.out });
    }
  }
  for (const studioId of guests) {
    const id = guestId(studioId);
    for (const { show, from, to } of guestStays(state, studioId)) {
      const name = guestName(show.id);
      if (from > OFFICE_DAY.from + 0.5) trips.push({ key: `${day}:${id}:${from}:in`, id, name, way: 'in', travel: 'taxi', at: from });
      if (to + DAY.wayOut < OFFICE_DAY.to) trips.push({ key: `${day}:${id}:${from}:out`, id, name, way: 'out', travel: 'taxi', at: to + DAY.wayOut });
    }
  }
  // The consultant of a brainstorm comes by taxi and goes home by taxi, like the guest of a talk show (#601).
  for (const { channelId, name, from, to } of consultantStays(state)) {
    const id = consultantId(channelId);
    trips.push({ key: `${day}:${id}:in`, id, name, way: 'in', travel: 'taxi', at: from });
    if (to + DAY.wayOut < OFFICE_DAY.to) trips.push({ key: `${day}:${id}:out`, id, name, way: 'out', travel: 'taxi', at: to + DAY.wayOut });
  }
  return trips.sort((a, b) => a.at - b.at);
}

/** How long before its first show a news van leaves, and how long after the last it is back (0.20.0). */
export const VAN_DAY = { before: 2, after: 1 } as const;

/** A news van's day: the bay it stands in, and when it drives out and back, if it goes out at all. */
export interface VanTrip {
  /** Unique for the day. */
  key: string;
  vanId: Id;
  /** The bay of the lot it stands in (parking.ts), the same whatever the day. */
  bay: number;
  /** When it drives out, and when it is back; null for a van that stays parked, and for one that is not back before the day ends. */
  out: number | null;
  back: number | null;
}

/**
 * The news vans of the company on a day (0.20.0, #20): each stands in a bay of the
 * van zone, and one that is crewed goes out `VAN_DAY.before` hours before the
 * first of the shows it has something to report on in its shift, and is back
 * `VAN_DAY.after` hours after the last. A van beyond the open van bays has no bay and is not drawn.
 * The town only reads the game: nothing here flows back into it.
 */
export function vanTripsOf(state: GameState, day: number): VanTrip[] {
  if (state.vans.length === 0) return [];
  const events = eventContext(state);
  const crews = vanCrews(state, employeesWithDesk(state));
  return parkedVans(state.vans, buildingOf(state), state.floorsUnlocked, layoutOf(siteOfGame(state))).map(({ van, bay }): VanTrip => {
    const key = `${day}:van:${van.id}`;
    const hours: [number, number][] = [];
    if (van.shift && crews.has(van.id)) {
      state.channels.forEach((channel) => {
        channel.schedule.forEach((id, slot) => {
          const show = state.shows.find((s) => s.id === id);
          if (show && vanShiftOf(slot) === van.shift && vanCovers(getGenre(show.genre), events)) hours.push([SLOT_HOURS[SLOTS[slot]!][0], SLOT_HOURS[SLOTS[slot]!][1]]);
        });
      });
    }
    if (hours.length === 0) return { key, vanId: van.id, bay: bay.id, out: null, back: null };
    const out = Math.max(OFFICE_DAY.from + 0.25, Math.min(...hours.map((h) => h[0])) - VAN_DAY.before);
    const back = Math.max(...hours.map((h) => h[1])) + VAN_DAY.after;
    return { key, vanId: van.id, bay: bay.id, out, back: back < OFFICE_DAY.to ? back : null };
  });
}

/** A visit of the delivery van (0.24.0, #523): the bay it stands in, and when it drives in and out, on the office clock. */
export interface DeliveryTrip {
  /** Unique for the day. */
  key: string;
  bay: number;
  in: number;
  out: number;
  /** The clerk who drives it, when it is your own van (0.25.0, #662); never the hired courier. */
  driver?: { id: Id; name: string };
}

/**
 * The visits of the delivery van on a day: at `DELIVERY.morning` and `DELIVERY.afternoon` o'clock on the office clock it stands in a van bay
 * for `DELIVERY.stay` hours, while the company has a gift shop that works and items to sell. It takes a bay no news van uses that day, or one
 * whose van is out for the whole visit; with none free it is not drawn (the goods come all the same). The office clock shows one day for each
 * month, so the town sees it twice a month, while the game brings two vans every day. The town only reads the game.
 */
export function deliveryTripsOf(state: GameState, day: number): DeliveryTrip[] {
  if (state.merch.items.length === 0 || shops(state).length === 0) return [];
  const news = vanTripsOf(state, day);
  const bays = vanBays(buildingOf(state), state.floorsUnlocked, layoutOf(siteOfGame(state)));
  // Your own van (0.25.0, #611) comes at the hours you set when a driver is at work; else the hired courier at his two.
  const desked = employeesWithDesk(state);
  const { hours, own } = tripHours(state, desked);
  const clerk = own ? driverOf(state, desked) : null;
  const driver = clerk ? { driver: { id: clerk.id, name: clerk.name } } : {};
  return hours.flatMap((from, n): DeliveryTrip[] => {
    const to = from + DELIVERY.stay;
    const bay = bays.find((b) => news.every((t) => t.bay !== b.id || (t.out !== null && t.out <= from && (t.back === null || t.back >= to))));
    return bay ? [{ key: `${day}:delivery:${n}`, bay: bay.id, in: from, out: to, ...driver }] : [];
  });
}

/** The driver of your own delivery van on a day it drives (0.25.0, #662), with the visits they come to the building for. */
export interface VanDriverDay {
  id: Id;
  name: string;
  visits: DeliveryTrip[];
}

const driverCache = new WeakMap<GameState, { day: number; plan: VanDriverDay | null }>();

/**
 * Who drives your own van on a day, or null on a day it does not drive (no van, no driver, no gift shop or goods, no bay free for any visit):
 * then the clerk keeps their normal day. A driver is on the road with the van, so they are in the building only while it stands unloaded:
 * from `DAY.vanWalk` after it is in to `DAY.vanWalk` before it leaves, for each visit that is drawn. The town only reads the game.
 */
export function vanDriverDay(state: GameState, day: number): VanDriverDay | null {
  const cached = driverCache.get(state);
  if (cached && cached.day === day) return cached.plan;
  const visits = deliveryTripsOf(state, day);
  const first = visits[0]?.driver;
  const plan = first ? { ...first, visits } : null;
  driverCache.set(state, { day, plan });
  return plan;
}

/** The hours the driver of a van day is in the building: from the van's walk to the door to the walk back out, for each visit. */
export const vanStays = (plan: VanDriverDay): [from: number, to: number][] => plan.visits.map((v) => [v.in + DAY.vanWalk, v.out - DAY.vanWalk]);

/**
 * When the traffic helicopter of the company flies (0.22.0, #395), by the clock of the office day: the hours of each rush slot
 * that has one of its own news shows on the air, so nothing for a company without a helicopter, and the pad is all there is to
 * see on a day with no news in the morning or the evening. The town only reads the game.
 */
export function helicopterHoursOf(state: GameState): [number, number][] {
  if (!state.helicopter) return [];
  const slots = new Set(rushShows(state).map((a) => a.slot));
  return [...slots].sort((a, b) => a - b).map((slot) => [SLOT_HOURS[SLOTS[slot]!][0], SLOT_HOURS[SLOTS[slot]!][1]]);
}

/**
 * When the executive helicopter flies (0.25.0, #674): the lunch hours of a day someone who wants it works for the company, so never
 * together with the traffic helicopter, which keeps to the rush slots. Nothing otherwise: it stays on its pad.
 */
export function execHelicopterHoursOf(state: GameState): [number, number][] {
  return execFlies(state) ? [[SLOT_HOURS.lunch[0], SLOT_HOURS.lunch[1]]] : [];
}

/** A meal in the canteen: who eats on which seat, from when to when. */
export interface Meal {
  id: Id;
  seat: number;
  from: number;
  to: number;
}

/**
 * Who eats when. Everyone who is at work over lunch picks a moment between
 * eleven and two, and whoever works into the evening one around dinner time.
 * They take a seat that is free for the whole meal, a little later if need
 * be; with no seat free in time they go without. `seats` is how many seats
 * the canteens have together.
 */
export function mealPlan(state: GameState, day: number, seats: number): Meal[] {
  const meals: Meal[] = [];
  const busWalk = busWalkFor(state);
  const free = (seat: number, from: number, to: number) => !meals.some((meal) => meal.seat === seat && meal.from < to && from < meal.to);
  const driver = vanDriverDay(state, day)?.id;
  const wishes = state.employees.flatMap((employee) => {
    if (employee.role === 'host' || employee.id === driver) return [];
    const shift = shiftOf(state, employee);
    if (!shift) return [];
    const door = doorTime(shift, travelOf(employee, day), busWalk) ?? shift.from;
    return [DAY.lunch, DAY.dinner].flatMap((window, n) => {
      // Dinner is for those who are still at work when it is over.
      if (n === 1 && shift.to < window.to) return [];
      const from = Math.max(window.from, door + 0.5);
      const until = Math.min(window.to, shift.to - 0.25) - DAY.meal;
      if (until < from) return [];
      const wish = from + Math.floor((chance(employee.id, day, 2 + n) * (until - from)) / 0.25 + 1e-9) * 0.25;
      return [{ id: employee.id, wish, until }];
    });
  });
  for (const { id, wish, until } of wishes.sort((a, b) => a.wish - b.wish || (a.id < b.id ? -1 : 1))) {
    for (let from = wish; from <= until + 1e-9; from += 0.25) {
      const seat = Array.from({ length: seats }, (_, n) => n).find((n) => free(n, from, from + DAY.meal));
      if (seat === undefined) continue;
      meals.push({ id, seat, from, to: from + DAY.meal });
      break;
    }
  }
  return meals;
}
