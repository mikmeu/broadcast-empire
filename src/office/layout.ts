// Where everyone is in the 3D office. Pure: it only reads the game state and
// the asset registry, so the view just draws what this returns.

import { BRAINSTORM, EVENT_NEEDS, LIVE_ROOM, MEETINGS, MERCH, PARTY, PSYCHOLOGY, isRecorded } from '../config/balance';
import { partySession } from '../sim/party';
import { isLiveShow, livePairs } from '../sim/liveRoom';
import { visitsToday } from '../sim/conduct';
import { onTill } from '../sim/staff';
import { furnitureSpec, mountOf, AUDIENCE_PER_SEATING, BUILDINGS, CORE, FLOOR, RECEPTION, ROOM_TYPE_NAMES, coreFrame, coreOf, inText, largestPart, partsOf, serviceRoomsOf, type Building, type FurnitureType, type RoomLayout, type RoomShape } from '../config/office';
import { OFFICE_DAY, SLOTS, SLOT_HOURS } from '../config/world';
import { CEO_ID, CEO_SHIFT, DAY, studioHours, studioSlots, atWork, audienceName, busWalkFor, castName, ceoOf, chance, contestantName, doorTime, eventAudience, eventPhase, eventPlays, eventSeat, eventServer, SERVED, serverName, consultantId, consultantStays, guestId, meetingSessions, guestName, guestStays, mealPlan, receptionistName, shiftOf, travelFor, travelOf, vanDriverDay, vanStays, type Meal, type Shift, type Travel } from './day';
import { formatDate, formatHour, hourAt, monthNumber } from '../sim/calendar';
import { SUPPORT_ROLES, buildingOf, doorways, tvControlRooms, borrowedDesks, deskOf, deskRoomOf, employeesWithDesk, findRoom, floorPlan, footprint, inOrder, isBroken, isFurnished, isManager, needsDesk, roomName, type BorrowedDesk } from '../sim/office';
import { presenterOf } from '../sim/backup';
import { onJury } from '../sim/broadcast';
import { eventAt } from '../sim/ownEvents';
import { brainstormRoom } from '../sim/morale';
import { crewOf, isAway, notWorking, onStrike, teamOf } from '../sim/teams';
import type { Employee, Furniture, GameState, Id, RentedRoom, Role, Show } from '../sim/state';
import { furnitureAsset, hasUsedBy, partsForTier, type Activity, type Part, type Spot } from './assets';
import { getGenre, hasHost } from '../config/genres';

export { CEO_ID, castName } from './day';

/** What someone is doing where they are; see `whereabouts`. */
export type Status = 'post' | 'onAir' | 'offAir' | 'lunch' | 'away' | 'waiting' | 'visiting' | 'leaving' | 'passing' | 'meeting';

/** Someone on a floor: where they are (in floor tiles), which way they face and what they are doing. */
export interface Person {
  id: Id;
  name: string;
  /** Their job; `ceo` for the player; or `visitor` for someone who does not work here: the audience, a guest, the receptionist. */
  role: Role | 'ceo' | 'visitor';
  floor: number;
  x: number;
  z: number;
  /** How far above the floor they are, in tiles: on a stage or a step. */
  y?: number;
  /** Quarter turns, counter-clockwise seen from above; 0 faces north. */
  turn: number;
  activity: Activity;
  /** The room they are in, or null in the corridor. */
  roomId: string | null;
  status: Status;
  /** The show they are presenting right now, or working the controls for, if it is on the air; or the event, if `event` is set; or the channel whose brainstorm they sit in, with the status `meeting`. */
  show?: string;
  /** With the status `meeting`, in a team's or a channel's meeting (#638): what it is called, as “a meeting of the sales team”. The leader has `leading` too. */
  meeting?: string;
  /** Leads the meeting they sit in. */
  leading?: boolean;
  /** Has no chair in the meeting (#602): stands in its room. */
  standing?: boolean;
  /** `show` is an event of your own hall (0.24.0, #537): the host on its stage, the technician at its desk, a visitor in its audience. */
  event?: boolean;
  /** `show` is being shot in the studio, not aired (0.25.0, #591): the cast, the host, the operator or a visitor of a recording. */
  shooting?: boolean;
  /** In the queue at a bar or a food stall of an event hall in a break (#538). */
  stand?: 'bar' | 'stall';
  /** Out of sight once they get there: through a door, into a lift or out of the building. */
  away?: boolean;
  /** Where they come from when they turn up on a floor: the lift or the entrance. */
  from?: { x: number; z: number; roomId: string };
  /** For someone who goes into the lifts with others in the same beat: their place in the line in front of the doors, and the seconds they wait there before going in (see `liftQueue`). */
  queue?: { x: number; z: number; wait: number };
  /** Set out for the lift or the entrance in this very beat (those who turn up on a floor have `from`): the footsteps of the beat are theirs. */
  fresh?: boolean;
}

/** The line of the entrance: the middle of the hall between the stairs and the lifts, in tiles from the top of the floor. */
export const CORRIDOR_Z = FLOOR.corridorY + 0.5;

/** The parts of a piece of furniture at its tier. */
export function partsAt(type: FurnitureType, tier: number): Part[] {
  return partsForTier(furnitureAsset(type).parts, tier);
}

/**
 * Which way is into a room from its door, and which way runs along the wall
 * the door is in: by the wall of the room that the door is on.
 */
export function doorway(room: RoomShape): { into: [x: number, z: number]; along: [x: number, z: number] } {
  const { door } = room;
  if (door.z === room.y) return { into: [0, 1], along: [1, 0] };
  if (door.z === room.y + room.h) return { into: [0, -1], along: [1, 0] };
  return { into: [door.x === room.x ? 1 : -1, 0], along: [0, 1] };
}

/**
 * The places in the block at the head of the floor that people go to but that
 * are not rooms of the game: the stairs and the lifts at the front, on every
 * floor, and on the ground floor the rooms of the technicians and the
 * cleaners and the entrance. Each has a way in from the hall.
 */
const serviceIn = (building: Building) => {
  const rooms = serviceRoomsOf(building);
  // The places are written for a core that faces west, as depth from the entrance and distance along it, and turned to the way the building faces (0.20.0).
  const { point } = coreFrame(building);
  return {
    stairs: { name: 'the stairs', door: point(1.5, 3), at: point(1.5, 1.2) },
    technician: { name: 'the technicians’ room', door: rooms.technician.door, at: point(3.9, 1.5) },
    cleaners: { name: 'the cleaners’ room', door: rooms.cleaners.door, at: point(3.9, 9.5) },
    // The ways on and off a floor: the lifts on every floor, and on the ground floor the entrance.
    lifts: { name: 'the lifts', door: point(0.75, 7.6), at: point(0.75, 8.3) },
    entrance: { name: 'the entrance', door: point(CORE.hall.x + CORE.w, 5.5), at: point(0.3, 5.5) },
  } as const;
};
const services = new WeakMap<Building, ReturnType<typeof serviceIn>>();

/** The places in the block at the head of the floor of a building, where its core stands (0.20.0). */
export function serviceOf(building: Building): ReturnType<typeof serviceIn> {
  let made = services.get(building);
  if (!made) {
    made = serviceIn(building);
    services.set(building, made);
  }
  return made;
}

/** The places in the block of the standard building. */
export const SERVICE = serviceOf(BUILDINGS.standard);
export type ServiceId = keyof typeof SERVICE;
const isService = (id: string): id is ServiceId => id in SERVICE;

/** What a room or a place in the block is called. */
export const placeName = (state: GameState, id: string) => (isService(id) ? SERVICE[id].name : roomName(state, id));

/** The places for people at a piece of furniture of a tier. */
export function spotsAt(type: FurnitureType, tier: number): Spot[] {
  return (furnitureAsset(type).spots ?? []).filter((spot) => !spot.tiers || (tier >= spot.tiers[0] && tier <= spot.tiers[1]));
}

/**
 * A point of a piece of furniture, given in tiles from the corner of its
 * unturned footprint, as a point of its footprint after `turn` quarter turns.
 */
export function turned(type: FurnitureType, turn: number, x: number, z: number): [x: number, z: number] {
  const { w, h } = furnitureSpec(type);
  const size = footprint(type, turn);
  const px = x - w / 2;
  const pz = z - h / 2;
  const [rx, rz] = ([[px, pz], [pz, -px], [-px, -pz], [-pz, px]] as const)[((turn % 4) + 4) % 4]!;
  return [size.w / 2 + rx, size.h / 2 + rz];
}

/** A spot of a piece of furniture as a place on the floor. */
function spotOn(layout: RoomShape, item: Furniture, index: number) {
  const spot = spotsAt(item.type, item.tier)[index];
  if (!spot) return null;
  const [x, z] = turned(item.type, item.turn, spot.at[0], spot.at[1]);
  return { x: layout.x + item.x + x, z: layout.y + item.y + z, turn: spot.turn + item.turn, activity: spot.activity, ...(spot.up !== undefined && { y: spot.up }) };
}

/** Every place for people at a piece of furniture, as places on the floor. */
const spotsOn = (layout: RoomShape, item: Furniture) => spotsAt(item.type, item.tier).map((_, i) => spotOn(layout, item, i)!);

/**
 * The places of each piece of furniture on a floor with someone at them, as indexes in the piece's whole list of places
 * (what a part's `usedBy` points to). Only pieces with a part tied to a place are looked at. Someone is at a place when they
 * are in its room at its spot, from the beat they are given it: whoever is gone (`away`), on the way out (`leaving`) or
 * through the floor (`passing`) is not. It goes by where people are, not by how the day gave them their places,
 * so every way of being seated counts. The beat's places are numbered after the tier filter, the parts' places before it.
 */
export function spotsInUse(state: GameState, floor: number, beat?: number, onFloor?: Person[]): Map<Id, Set<number>> {
  const inUse = new Map<Id, Set<number>>();
  const rooms = state.rooms.filter((room) => room.floor === floor && room.furniture.some((item) => hasUsedBy(furnitureAsset(item.type).parts)));
  if (rooms.length === 0) return inUse;
  // The floor's people, if the caller has them already (the floor works them out once a beat).
  const people = (onFloor ?? peopleOnFloor(state, floor, beat)).filter((p) => !p.away && p.status !== 'leaving' && p.status !== 'passing');
  for (const room of rooms) {
    const here = people.filter((p) => p.roomId === room.roomId);
    if (here.length === 0) continue;
    for (const item of room.furniture) {
      const all = furnitureAsset(item.type).spots ?? [];
      const shown = spotsAt(item.type, item.tier);
      shown.forEach((spot, n) => {
        const at = spotOn(room, item, n);
        if (!at || !here.some((p) => Math.abs(p.x - at.x) < 0.05 && Math.abs(p.z - at.z) < 0.05)) return;
        const set = inUse.get(item.id) ?? new Set<number>();
        set.add(all.indexOf(spot));
        inUse.set(item.id, set);
      });
    }
  }
  return inUse;
}

/** Which desk each employee with a desk sits at, following the order of `employeesWithDesk`: managers at a manager's desk, the others at a workstation. */
export function deskSeats(state: GameState): Map<Id, { roomId: string; item: Furniture }> {
  const items = new Map(state.rooms.flatMap((r) => r.furniture.map((item): [Id, Furniture] => [item.id, item])));
  const seats = new Map<Id, { roomId: string; item: Furniture }>();
  for (const [employeeId, desk] of employeesWithDesk(state)) {
    const item = items.get(desk.itemId);
    if (item) seats.set(employeeId, { roomId: desk.roomId, item });
  }
  return seats;
}

/**
 * Furniture a host presents from, most likely first: the seats at the talk
 * table, the news desk and the sets, then the chairs at the mixing desk, then
 * the loose microphones of older games.
 */
const HOST_FURNITURE: readonly FurnitureType[] = ['talkTable', 'newsDesk', 'set', 'soapSet', 'gameShowSet', 'kidsSet', 'stage', 'mixingDesk', 'microphone'];

// --- The office's own day ---

/**
 * The office lives by the clock beside the date: a month of the calendar is
 * one day here, from 8 in the morning to 10 at night (OFFICE_DAY). That day is
 * counted in beats of a quarter of an hour; people move when a beat begins.
 * It is only what the player sees; the simulation does not know about it.
 */
export const ROUTINE = {
  beatsPerHour: 4,
  /** How long someone is gone when they leave for the toilets, in beats. */
  awayBeats: 4,
};

/** Beats in the office's day. */
export const DAY_BEATS = (OFFICE_DAY.to - OFFICE_DAY.from) * ROUTINE.beatsPerHour;

const modulo = (n: number, m: number) => ((n % m) + m) % m;

/** The beat the office is in on a game day, `progress` (0–1) into that day. It keeps counting from one month into the next. */
export function beatAt(day: number, progress = 0): number {
  const beat = Math.floor((hourAt(day, progress) - OFFICE_DAY.from) * ROUTINE.beatsPerHour + 1e-6);
  return monthNumber(day) * DAY_BEATS + Math.min(beat, DAY_BEATS - 1);
}

/** The time on the clock when a beat begins, in hours. */
export const hourOfBeat = (beat: number) => OFFICE_DAY.from + modulo(beat, DAY_BEATS) / ROUTINE.beatsPerHour;

/** The beat of a day at which the clock reaches an hour. */
export const beatOfHour = (hour: number) => Math.round((hour - OFFICE_DAY.from) * ROUTINE.beatsPerHour);

/** The slot of the schedule (an index into SLOTS) that is on the air at a beat, or -1 before the first show and after the last. */
export function slotAt(beat: number): number {
  const hour = hourOfBeat(beat);
  return SLOTS.findIndex((slot) => hour >= SLOT_HOURS[slot][0] && hour < SLOT_HOURS[slot][1]);
}

/**
 * The shows made in a studio in a slot (0.25.0, #591): a live show that is on a channel's schedule in it, and a show made in
 * advance (see `studioSlots`) that is shot in it, with `shooting` set: its cast and audience come for the shoot, not the airing.
 */
export function showsInStudio(state: GameState, slot: number): { show: Show; shooting: boolean }[] {
  if (slot < 0) return [];
  const scheduled = new Set(state.channels.map((channel) => channel.schedule[slot]));
  return state.shows
    .filter((show) => show.studioId !== null && (isRecorded(show.genre) ? studioSlots(state, show).includes(slot) : scheduled.has(show.id)))
    .map((show) => ({ show, shooting: isRecorded(show.genre) }));
}


/** What marks a place as a shoot rather than an airing: a show made in advance is only in the studio while it is shot (see `showsInStudio`). */
const shoot = (show: Show): { shooting?: true } => (isRecorded(show.genre) ? { shooting: true } : {});

type Place = Pick<Person, 'x' | 'z' | 'y' | 'turn' | 'activity' | 'roomId' | 'status' | 'floor' | 'show' | 'meeting' | 'leading' | 'standing' | 'event' | 'shooting' | 'stand'>;

/** The chairs at the meeting tables of a meeting room, in the order of the tables, for a meeting that sits in it (#638). */
function meetingChairsOf(room: RentedRoom | undefined, meeting: Pick<Place, 'meeting' | 'show'>): Place[] {
  if (!room) return [];
  return room.furniture
    .filter((f) => f.type === 'meetingTable')
    .flatMap((item) => spotsOn(room, item))
    .map((spot): Place => ({ ...spot, roomId: room.roomId, floor: room.floor, status: 'meeting', ...meeting }));
}

/** The chairs of the room a channel's brainstorm sits in today (#601); none if it is not on. */
const brainstormChairsOf = (state: GameState, channelId: Id): Place[] =>
  meetingChairsOf(brainstormRoom(state, channelId), { show: state.channels.find((c) => c.id === channelId)?.name });

/** How long someone who leaves a floor is still seen on their way to the lift or the door, in beats. */
const LEAVING_BEATS = 4;
/** How long someone who works on a higher floor is seen crossing the ground floor on their way in or out, in beats. */
const PASSING_BEATS = 2;

/** Every seat in every canteen, in the order of the building: the seats of the meal plan (day.ts). */
function canteenChairs(state: GameState): Place[] {
  return inOrder(state.rooms.filter((r) => r.type === 'canteen')).flatMap((room) =>
    // A couch is for lying on in the psychologist's room (#613), not a place for lunch.
    room.furniture.filter((item) => item.type !== 'couch').flatMap((item) => spotsOn(room, item)).map((spot): Place => ({ ...spot, roomId: room.roomId, floor: room.floor, status: 'lunch' })),
  );
}

const mealCache = new WeakMap<GameState, Map<number, Meal[]>>();
/** Who eats when on a day; worked out once for a state of the game. */
function mealsOn(state: GameState, day: number, seats: number): Meal[] {
  const days = mealCache.get(state) ?? new Map<number, Meal[]>();
  mealCache.set(state, days);
  if (!days.has(day)) days.set(day, mealPlan(state, day, seats));
  return days.get(day)!;
}

/** When someone slips away for a moment on a day: once, at a moment of their own within their hours. */
function breakOf(id: Id, shift: Shift, day: number): number {
  const room = Math.max(0, shift.to - shift.from - 2);
  return shift.from + 0.75 + Math.floor((chance(id, day, 7) * room) / 0.25) * 0.25;
}

const peopleCache = new WeakMap<GameState, Map<number, Map<Id, Person>>>();

/**
 * Everyone who is in the building, by their id. Without a beat, everyone is
 * at their post: office staff at their desks, hosts in the studio of their
 * first show, support staff in the room they work in today, and whoever has
 * no place waiting in the hall of floor 1.
 *
 * With a beat the office lives through its day, by the clock (see ROUTINE and day.ts):
 * - Everyone is only there during their hours: nine to five for most, around
 *   their shows for hosts and production staff.
 * - A host is in the studio while one of their shows is on the air, and
 *   between shows sits at a make-up table or in a canteen on that floor (or
 *   the nearest one that has a seat), or waits in the hall.
 * - While a show is on from a studio whose desk stands in a control room next
 *   door, one of the show's production staff works that desk.
 * - Around midday everyone but the hosts eats in a canteen, each at a moment
 *   of their own, as far as there are seats; those who work late eat again
 *   around dinner time.
 * - Everyone who is not on the air leaves for the toilets once a day: to the
 *   toilets on their floor if there are any, or else down the stairs.
 * - People who don't work here come and go with it: a receptionist at the
 *   reception desk, a guest in a radio talk studio from before its show until
 *   after it, and an audience on the audience seating from before a show until after it.
 */
export function peopleAt(state: GameState, beat?: number): Map<Id, Person> {
  const beats = peopleCache.get(state) ?? new Map<number, Map<Id, Person>>();
  peopleCache.set(state, beats);
  const key = beat ?? -1;
  if (!beats.has(key)) {
    // A day's worth of beats is plenty to keep.
    if (beats.size > 2 * DAY_BEATS) beats.clear();
    beats.set(key, findPeople(state, beat));
  }
  return beats.get(key)!;
}

function findPeople(state: GameState, beat?: number): Map<Id, Person> {
  const seats = deskSeats(state);
  const rooms = new Map(state.rooms.map((r) => [r.roomId, r]));
  const routine = beat !== undefined;
  const hour = routine ? hourOfBeat(beat) : 0;
  const day = routine ? Math.floor(beat / DAY_BEATS) : 0;
  // The shows made now: live ones on the air, and recorded ones being shot (0.25.0, #591).
  const live = routine ? showsInStudio(state, slotAt(beat)).map((x) => x.show) : [];
  /** The control room of each TV studio, by the studio's id (0.16.0). */
  const controlFor = new Map([...tvControlRooms(state)].map(([studioId, room]) => [studioId, room.roomId]));
  /** Who works the desk in a control room, for the shows that are on from the studio next door. */
  const operators = new Map<Id, { show: Show; desk: BorrowedDesk }>();
  const borrowed = borrowedDesks(state);
  for (const show of live) {
    const desk = borrowed.get(show.studioId!);
    const operator = desk && show.staffIds.find((id) => seats.has(id) && !operators.has(id));
    if (desk && operator && ![...operators.values()].some((o) => o.desk.item.id === desk.item.id)) operators.set(operator, { show, desk });
  }
  /** Host spots already taken, per room. */
  const taken = new Map<string, number>();
  /** Support staff already standing in a room. */
  const helpers = new Map<string, number>();
  /** People already waiting in the hall, per floor. */
  const queue = new Map<number, number>();
  /** The seats of the canteens, who eats where right now, and which seats that leaves. */
  const chairs = canteenChairs(state);
  const eating = new Map<Id, Place>();
  const inUse = new Set<number>();
  if (routine) {
    for (const meal of mealsOn(state, day, chairs.length)) {
      if (meal.from > hour || hour >= meal.to) continue;
      eating.set(meal.id, chairs[meal.seat]!);
      inUse.add(meal.seat);
    }
  }
  /** A seat on a floor that nobody eats at now, for a host between shows: from the far end, which the meals fill last. */
  const spare = (onFloor: number): Place | undefined => {
    for (let n = chairs.length - 1; n >= 0; n--) {
      if (inUse.has(n) || chairs[n]!.floor !== onFloor) continue;
      inUse.add(n);
      return chairs[n];
    }
    return undefined;
  };

  /** The make-up table stools of the dressing rooms that are furnished, in the order of the building, and which of them a host sits at now. */
  // A room set for a host that still is one is theirs alone (0.25.1, #760); one whose host has left is shared, as in `madeUpHosts`.
  const stools = inOrder(state.rooms.filter((r) => r.type === 'dressingRoom' && isFurnished(r))).flatMap((room) => {
    const owner = room.hostId && state.employees.some((e) => e.id === room.hostId && e.role === 'host') ? room.hostId : null;
    return room.furniture
      .filter((f) => f.type === 'makeupTable')
      .flatMap((item) => spotsOn(room, item))
      .map((spot): Place & { owner: Id | null } => ({ ...spot, roomId: room.roomId, floor: room.floor, status: 'offAir', owner }));
  });
  const sitting = new Set<number>();
  /**
   * Where a host waits between shows: a stool in their own dressing room if
   * they have one, else a stool at a make-up table in a shared dressing room
   * on their floor, else a spare canteen seat there, then the same on the
   * nearest other floor (the lower one on a tie); undefined if there is none.
   */
  const restFor = (home: number, personId: Id): Place | undefined => {
    const byDistance = (a: number, b: number) => Math.abs(a - home) - Math.abs(b - home) || a - b;
    const strip = ({ owner: _owner, ...place }: Place & { owner: Id | null }): Place => place;
    const mine = stools.findIndex((p, i) => p.owner === personId && !sitting.has(i));
    if (mine >= 0) {
      sitting.add(mine);
      return strip(stools[mine]!);
    }
    const usable = (p: { owner: Id | null }) => p.owner === null;
    const floors = [...new Set([...stools.filter(usable), ...chairs].map((p) => p.floor))].sort(byDistance);
    for (const floor of floors) {
      const n = stools.findIndex((p, i) => p.floor === floor && usable(p) && !sitting.has(i));
      if (n >= 0) {
        sitting.add(n);
        return strip(stools[n]!);
      }
      const seat = spare(floor);
      if (seat) return { ...seat, status: 'offAir' };
    }
    return undefined;
  };

  const wait = (onFloor: number, status: Status): Place => {
    const n = queue.get(onFloor) ?? 0;
    queue.set(onFloor, n + 1);
    // In the hall between the stairs and the lifts, which is never built on: two rows of three, and then again.
    const at = coreFrame(buildingOf(state)).point(CORE.upper - 0.6 - (Math.floor(n / 2) % 3) * 0.8, 5.5 + (n % 2 === 0 ? -0.2 : 0.2));
    return { ...at, turn: 1, activity: 'idle', roomId: null, floor: onFloor, status };
  };
  /** Support staff with nothing to do wait in their own room on the ground floor, side by side. */
  const idle = (where: 'technician' | 'cleaners'): Place => {
    const n = helpers.get(where) ?? 0;
    helpers.set(where, n + 1);
    const { at } = serviceOf(buildingOf(state))[where];
    return { x: at.x + (n % 2) * 0.9, z: at.z + (Math.floor(n / 2) % 2) * 0.8 - 0.4, turn: 2, activity: 'idle', roomId: where, floor: 1, status: 'post' };
  };
  /** The toilets on each floor that can be used, with the places in them. */
  const toilets = new Map<number, { room: RentedRoom; free: Place[] }>();
  // Every complete toilet room of a floor is used (0.24.0, #538), not only the first: `room` is the first, where someone waits when every place is taken.
  for (const room of state.rooms.filter((r) => r.type === 'toilets' && isFurnished(r))) {
    const places = room.furniture.flatMap((item) => spotsOn(room, item)).map((spot): Place => ({ ...spot, roomId: room.roomId, floor: room.floor, status: 'away' }));
    const there = toilets.get(room.floor);
    if (there) there.free.push(...places);
    else toilets.set(room.floor, { room, free: places });
  }
  /** Where someone is while they are away for a moment: on a toilet, waiting at the sinks, or gone down the stairs. */
  const away = (floor: number): Place & { away?: boolean } => {
    const there = toilets.get(floor);
    if (!there) return { ...serviceOf(buildingOf(state)).stairs.at, turn: 0, activity: 'idle', roomId: 'stairs', floor, status: 'away', away: true };
    const { room } = there;
    const middle = largestPart(room);
    return there.free.shift() ?? { x: middle.x + middle.w / 2, z: middle.y + middle.h / 2, turn: 0, activity: 'idle', roomId: room.roomId, floor, status: 'away' };
  };
  const inStudio = (roomId: string, show: Show, status: Status): Place => {
    const layout = rooms.get(roomId);
    // A show whose studio is gone has nowhere to be made: its host waits.
    if (!layout) return { ...wait(1, 'waiting'), show: show.name };
    const spots = HOST_FURNITURE.flatMap((type) => layout.furniture.filter((f) => f.type === type)).flatMap((item) => spotsOn(layout, item));
    const n = taken.get(roomId) ?? 0;
    taken.set(roomId, n + 1);
    const middle = largestPart(layout);
    const spot = spots[n] ?? { x: middle.x + middle.w / 2 + (n - spots.length) * 0.8, z: middle.y + middle.h / 2, turn: 2, activity: 'idle' as const };
    return { ...spot, roomId, floor: layout.floor, status, show: show.name };
  };

  /** A juror's seat at the jury table of the show's studio, by their place on the jury; in the studio's middle if it has no table. */
  const atJury = (show: Show, e: Employee, status: Status): Place => {
    const layout = rooms.get(show.studioId!);
    const table = layout?.furniture.find((f) => f.type === 'juryTable');
    const spot = layout && table && spotsOn(layout, table)[show.jury!.indexOf(e.id)];
    return spot ? { ...spot, roomId: layout.roomId, floor: layout.floor, status, show: show.name } : inStudio(show.studioId!, show, status);
  };

  /** The events played out in the halls today (0.24.0, #537), and where their programme stands. */
  const plays = routine ? eventPlays(state) : [];
  const phase = eventPhase(hour);
  /** The control desk of the room next door to an event hall, and the technician's seat at it. */
  const atEventDesk = (hallId: string, name: string): Place | null => {
    const control = tvControlRooms(state).get(hallId);
    const desk = control?.furniture.find((f) => f.type === 'controlDesk');
    const seat = control && desk && spotOn(control, desk, 0);
    return control && seat ? { ...seat, roomId: control.roomId, floor: control.floor, status: 'onAir', show: name, event: true } : null;
  };
  /** The host of an event: on its stage in an act, unless a talent show has the stage, and at rest in a break. Null before and after the programme. */
  const atEventStage = (hallId: string, name: string, personId: Id): Place | null => {
    if (phase !== 'act' && phase !== 'break') return null;
    const room = rooms.get(hallId);
    if (!room) return null;
    const stage = room.furniture.find((f) => f.type === 'stage');
    const spot = stage && spotsOn(room, stage)[0];
    if (phase === 'act' && spot && !live.some((s) => s.studioId === hallId)) return { ...spot, roomId: room.roomId, floor: room.floor, status: 'onAir', show: name, event: true };
    return restFor(room.floor, personId) ?? wait(room.floor, 'offAir');
  };

  /** The chairs of the meeting room a channel's brainstorm sits in during its session, the first the consultant's (#601); empty outside the session and on a day it is not on. */
  const brainstormChairs = new Map<Id, Place[]>();
  const brainstormSeated = new Map<Id, number>();
  const chairsOfBrainstorm = (channelId: Id): Place[] => {
    if (!routine || hour < BRAINSTORM.from || hour >= BRAINSTORM.to) return [];
    if (!brainstormChairs.has(channelId)) brainstormChairs.set(channelId, brainstormChairsOf(state, channelId));
    return brainstormChairs.get(channelId)!;
  };
  /** A chair in the brainstorm of the channel someone crews for, if one is on now and has a chair free. */
  const toBrainstorm = (e: Employee): Place | null => {
    const channelId = crewOf(state, e);
    if (!channelId) return null;
    const chair = chairsOfBrainstorm(channelId)[1 + (brainstormSeated.get(channelId) ?? 0)];
    if (!chair) return null;
    brainstormSeated.set(channelId, (brainstormSeated.get(channelId) ?? 0) + 1);
    return chair;
  };

  /** The chairs of the team and channel meetings in session now, by meeting: the leader's first (#638). Empty outside the hours. */
  const sessions = routine && hour >= MEETINGS.from && hour < MEETINGS.to ? meetingSessions(state).map((session) => ({ session, chairs: meetingChairsOf(session.room, { meeting: session.text }), seated: 0, tiles: new RoomTiles(state, session.room) })) : [];
  /** A chair in a meeting that someone leads or sits in, if it is in session and has a chair free. */
  const toMeeting = (e: Employee): Place | null => {
    for (const held of sessions) {
      const leads = held.session.leaderId === e.id;
      if (!leads && !held.session.memberIds.includes(e.id)) continue;
      const chair = held.chairs[leads ? 0 : (held.session.leaderId ? 1 : 0) + held.seated];
      if (!chair) {
        // More people than chairs (#602): the rest stand about the room.
        const tile = leads ? undefined : held.tiles.take();
        if (!tile) continue;
        return { ...tile, status: 'meeting', meeting: held.session.text, standing: true };
      }
      if (!leads) held.seated += 1;
      return leads ? { ...chair, leading: true } : chair;
    }
    return null;
  };

  /** Whoever sees a psychologist now (0.25.0, #613) lies on the couch of their room, from PSYCHOLOGY.visitFrom to visitTo. */
  const visits = routine && hour >= PSYCHOLOGY.visitFrom && hour < PSYCHOLOGY.visitTo ? visitsToday(state, employeesWithDesk(state)) : [];
  const toPsychologist = (e: Employee): Place | null => {
    const visit = visits.find((v) => v.visitor.id === e.id);
    const room = visit && rooms.get(employeesWithDesk(state).get(visit.psychologist.id)?.roomId ?? '');
    const couch = room?.furniture.find((f) => f.type === 'couch');
    const spot = room && couch && spotsOn(room, couch)[0];
    return room && spot ? { ...spot, roomId: room.roomId, floor: room.floor, status: 'meeting', meeting: `a talk with ${visit.psychologist.name}` } : null;
  };

  /** The office party (#615): everyone at work who is not on the air stands about the room it is held in, from PARTY.from to PARTY.to. */
  const party = routine && hour >= PARTY.from && hour < PARTY.to ? partySession(state) : null;
  const partyTiles = party && new RoomTiles(state, party.room);
  const toParty = (): Place | null => {
    const tile = partyTiles?.take();
    return party && tile ? { ...tile, roomId: party.room.roomId, floor: party.room.floor, status: 'meeting', meeting: 'the office party' } : null;
  };

  /** Where an employee is, before anyone leaves for a moment. */
  const placeOf =(e: Employee): Place => {
    if (needsDesk(e.role)) {
      const controls = operators.get(e.id);
      const controlRoom = controls && rooms.get(controls.desk.roomId);
      const atDesk = controls && controlRoom && spotOn(controlRoom, controls.desk.item, 0);
      if (controls && atDesk) return { ...atDesk, roomId: controlRoom.roomId, floor: controlRoom.floor, status: 'onAir', show: controls.show.name, ...shoot(controls.show) };
      const brainstorming = toBrainstorm(e);
      if (brainstorming) return brainstorming;
      const talking = toPsychologist(e);
      if (talking) return talking;
      const meeting = toMeeting(e);
      if (meeting) return meeting;
      const meal = eating.get(e.id);
      if (meal) return meal;
      const seat = seats.get(e.id);
      const office = seat && rooms.get(seat.roomId);
      const spot = seat && office && spotOn(office, seat.item, 0);
      if (!office || !spot) return wait(1, 'post');
      return { ...spot, roomId: office.roomId, floor: office.floor, status: 'post' };
    }
    if (SUPPORT_ROLES.includes(e.role)) {
      // The technician of an event is at its control desk during the acts, and otherwise where they would be.
      const crewing = phase === 'act' ? plays.find((p) => p.techId === e.id) : undefined;
      const desk = crewing && atEventDesk(crewing.roomId, crewing.name);
      if (desk) return desk;
      const meal = eating.get(e.id);
      if (meal) return meal;
      const room = e.location ? rooms.get(e.location) : undefined;
      if (!room) return idle(e.role === 'cleaner' ? 'cleaners' : 'technician');
      const n = helpers.get(room.roomId) ?? 0;
      helpers.set(room.roomId, n + 1);
      // A technician who works the desks of a control room or the master control room (0.16.0) is at them.
      if (e.role === 'technician' && (room.type === 'controlRoom' || room.type === 'masterControl')) {
        const desks = room.furniture.filter((f) => f.type === 'controlDesk' || f.type === 'audioMixer' || f.type === 'mcrDesk');
        const desk = desks[n % Math.max(1, desks.length)];
        const spot = desk && spotOn(room, desk, 0);
        if (spot) return { ...spot, roomId: room.roomId, floor: room.floor, status: room.type === 'controlRoom' && live.some((show) => controlFor.get(show.studioId!) === room.roomId) ? 'onAir' : 'post' };
      }
      // Just inside the door, side by side along the wall it is in.
      const { door } = room;
      const { into, along } = doorway(room);
      const inside = into[0] === 0 ? 0.6 : 0.8;
      const aside = 1.2 + n * 0.8;
      const at = { x: door.x + into[0] * inside + along[0] * aside, z: door.z + into[1] * inside + along[1] * aside };
      return { ...at, turn: 1, activity: e.role === 'cleaner' ? 'clean' : 'work', roomId: room.roomId, floor: room.floor, status: 'post' };
    }
    // A back-up presents the shows of the ill host too (0.21.0, #352).
    const own = state.shows.filter((s) => (presenterOf(state, s)?.id === e.id || onJury(s, e.id)) && s.studioId);
    if (!routine) return own[0] ? (onJury(own[0], e.id) ? atJury(own[0], e, 'post') : inStudio(own[0].studioId!, own[0], 'post')) : wait(1, 'waiting');
    // A juror of a talent show (0.23.0, #405) sits at the jury table while it is on.
    const judging = live.find((s) => onJury(s, e.id) && s.studioId);
    if (judging) return atJury(judging, e, 'onAir');
    const now = live.find((s) => presenterOf(state, s)?.id === e.id);
    if (now) return { ...inStudio(now.studioId!, now, 'onAir'), ...shoot(now) };
    const hosting = plays.find((p) => p.hostId === e.id);
    const front = hosting && atEventStage(hosting.roomId, hosting.name, e.id);
    if (front) return front;
    if (!own[0]) return wait(1, 'waiting');
    // Between shows: a make-up table or a canteen seat, on the floor of their studio or the nearest one, or the hall there.
    const home = rooms.get(own[0].studioId!)?.floor ?? 1;
    return restFor(home, e.id) ?? wait(home, 'offAir');
  };

  const people = new Map<Id, Person>();
  const busWalk = busWalkFor(state);
  const driving = routine ? vanDriverDay(state, day) : null;
  for (const e of state.employees) {
    // Whoever is on strike stays away (0.15.0), and so does whoever is on leave or ill with nobody in their place (0.20.0).
    if (notWorking(state, e)) continue;
    const shift = routine ? shiftOf(state, e) : null;
    // The driver of your own van (#662) is in the building only while the van stands unloaded.
    if (driving && e.id === driving.id) {
      if (!vanStays(driving).some(([from, to]) => hour >= from && hour < to)) continue;
    } else if (routine && !atWork(shift, travelOf(e, day), hour, busWalk)) continue;
    const working = placeOf(e);
    const place = working.status === 'onAir' ? working : (toParty() ?? working);
    // A temp sits at the desk of the one they stand in for, as the character their own name gives.
    const base = { id: e.id, name: e.away?.temp ? e.away.temp.name : e.name, role: e.role };
    // Once a day, at a moment of their own, everyone who is not on the air or at the table is gone for a moment.
    const start = shift ? breakOf(e.id, shift, day) : Infinity;
    const gone = place.status !== 'onAir' && place.status !== 'lunch' && place.status !== 'meeting' && hour >= start && hour < start + ROUTINE.awayBeats / ROUTINE.beatsPerHour;
    people.set(e.id, gone ? { ...base, ...away(place.floor) } : { ...base, ...place });
  }
  if (!routine || atWork(CEO_SHIFT, travelOf(ceoOf(state), day), hour, busWalk)) people.set(CEO_ID, ceo(state));
  if (routine) for (const visitor of visitors(state, hour, live, taken, toilets, busWalk)) people.set(visitor.id, visitor);
  return people;
}

/** Where someone goes to leave a floor, or comes from to turn up on it: the entrance when it is the street, the lifts when it is another floor. */
const wayOff = (floor: number, outside: boolean) => (floor === 1 && outside ? ('entrance' as const) : ('lifts' as const));

/**
 * Everyone who is on a floor (see `peopleAt`), and with a beat also those who
 * are on their way onto it or off it:
 * - Someone who was not on the floor a moment ago comes from the lifts, or on
 *   the ground floor from the entrance if they come from outside.
 * - Someone who has just left is still seen walking to the lifts or the
 *   entrance, and is out of sight once they get there.
 * - Whoever comes to work on a higher floor, or goes home from one, crosses
 *   the ground floor between the entrance and the lifts.
 */
export function peopleOnFloor(state: GameState, floor: number, beat?: number): Person[] {
  const now = peopleAt(state, beat);
  if (beat === undefined) return [...now.values()].filter((p) => p.floor === floor);
  // Nobody is looked for before the day began: whoever is in early is at their place when it does.
  const sinceDawn = modulo(beat, DAY_BEATS);
  const back = (beats: number) => (beats <= sinceDawn ? peopleAt(state, beat - beats) : null);
  const at = (where: 'entrance' | 'lifts') => ({ ...serviceOf(buildingOf(state))[where].at, roomId: where });
  const hidden = { y: 0, turn: 0, activity: 'idle' as const, floor, show: undefined, away: true };
  const people: Person[] = [];
  const seen = new Set<Id>();
  /** Those who set out for the lifts in this very beat: they queue for them. */
  const setOut = new Set<Id>();

  const before = back(1);
  for (const person of now.values()) {
    const was = before ? before.get(person.id) : person;
    if (person.floor === floor) {
      people.push(was?.floor === floor ? person : { ...person, from: at(wayOff(floor, !was)) });
      seen.add(person.id);
    } else if (floor === 1 && Array.from({ length: PASSING_BEATS }, (_, k) => back(k + 1)).some((then) => then && !then.has(person.id))) {
      // In from the street a moment ago, and up in the lift.
      const fresh = Boolean(before) && !before!.has(person.id);
      people.push({ ...person, ...at('lifts'), ...hidden, status: 'passing', from: at('entrance'), ...(fresh && { fresh }) });
      seen.add(person.id);
      if (fresh) setOut.add(person.id);
    }
  }
  // Those who were here a moment ago: on their way to the lifts or out of the door.
  for (let k = 1; k <= LEAVING_BEATS; k++) {
    for (const was of back(k)?.values() ?? []) {
      if (seen.has(was.id)) continue;
      const here = now.get(was.id);
      if (was.floor === floor) {
        people.push({ ...was, ...at(wayOff(floor, !here)), ...hidden, status: 'leaving', ...(k === 1 && { fresh: true }) });
        seen.add(was.id);
        if (k === 1) setOut.add(was.id);
      } else if (floor === 1 && !here && k <= PASSING_BEATS) {
        // Down in the lift and out into the street.
        people.push({ ...was, ...at('entrance'), ...hidden, status: 'passing', from: at('lifts'), ...(k === 1 && { fresh: true }) });
        seen.add(was.id);
      }
    }
  }
  // Whoever sets out for the lifts together lines up for them (0.20.0).
  const going = people.filter((p) => p.roomId === 'lifts' && p.away && setOut.has(p.id));
  const places = liftQueue(going.map((p) => p.id), buildingOf(state));
  return people.map((p) => (places.has(p.id) ? { ...p, queue: places.get(p.id)! } : p));
}

/** The line for the lifts (0.20.0): how many get into a lift at once, and how often a lift goes, in seconds of game time. */
export const LIFT_QUEUE = { perLift: 3, every: 2, gap: 0.5 };

/**
 * The line in front of the two lift doors for those who go into the lifts in
 * the same beat, in the order of their ids: they take turns at the two doors,
 * a row of them behind each other. The first row of each lift (`perLift`
 * people) goes in at once; the rest wait for the next departure, a lift going
 * every `every` seconds.
 */
export function liftQueue(ids: Id[], building: Building = BUILDINGS.standard): Map<Id, { x: number; z: number; wait: number }> {
  const { point } = coreFrame(building);
  // Two doors side by side, and the line runs from them into the hall, whichever way the core faces.
  const doors = [0.75, 2.25];
  const places = new Map<Id, { x: number; z: number; wait: number }>();
  [...ids].sort().forEach((id, k) => {
    // The line is five rows long, up to the corridor; a longer crowd stands on top of each other rather than in the corridor.
    const row = Math.floor(k / 2) % 5;
    const at = point(doors[k % 2]!, 7.3 - LIFT_QUEUE.gap * row);
    places.set(id, { ...at, wait: Math.floor(k / (2 * LIFT_QUEUE.perLift)) * LIFT_QUEUE.every });
  });
  return places;
}

/**
 * The player, as the CEO: at the CEO's desk in their own office, or else
 * standing in the reception.
 */
function ceo(state: GameState): Person {
  const who = { id: CEO_ID, name: state.playerName, role: 'ceo' as const, status: 'post' as const };
  for (const room of state.rooms.filter((r) => r.type === 'ceoOffice')) {
    const desk = room.furniture.find((f) => f.type === 'ceoDesk');
    const seat = desk && spotOn(room, desk, 0);
    if (seat) return { ...who, ...seat, roomId: room.roomId, floor: room.floor };
  }
  const hall = findRoom(state, RECEPTION.id)!;
  return { ...who, x: hall.x + hall.w - 1, z: hall.y + hall.h / 2 + 1.4, turn: 3, activity: 'idle', roomId: hall.roomId, floor: hall.floor };
}

/** People who play in a game show while it is on. */
const CONTESTANTS = 2;


/** The blocks of audience seating in the studios, with how many people each brings: for the journeys of the day (day.ts). */
export function audienceBlocks(state: GameState): { studioId: string; seats: number }[] {
  return state.rooms.flatMap((room) => room.furniture.filter((f) => f.type === 'audienceSeating').map(() => ({ studioId: room.roomId, seats: AUDIENCE_PER_SEATING })));
}

/** The places for the host and a guest of a radio talk studio, most likely first. */
const guestSeats = (room: RentedRoom) => HOST_FURNITURE.flatMap((type) => room.furniture.filter((f) => f.type === type)).flatMap((item) => spotsOn(room, item));

/** The radio talk studios that have a seat for a guest as well as the host: for the journeys of the day (day.ts) and for `visitors`. */
export function talkGuests(state: GameState): string[] {
  return state.rooms.filter((room) => room.type === 'radioTalkStudio' && guestSeats(room).length > 1).map((room) => room.roomId);
}

/** The pieces a band plays at in a live room, in the order of its members (0.25.0, #614). */
const LIVE_BAND: readonly FurnitureType[] = ['micStand', 'keyboard', 'guitar'];

/** The free tiles of a room, for those who stand about in it (the shoppers of a gift shop, the audience of an event in a break): no piece stands on them, no door opens onto them and nobody has taken them yet. */
class RoomTiles {
  private covered: Set<string>;
  private used = new Set<string>();
  private doors: [number, number][];
  private cursor = 0;

  constructor(
    state: GameState,
    private room: RentedRoom,
  ) {
    // Pieces on a wall or under the ceiling take no floor (0.25.0, #623).
    this.covered = new Set(room.furniture.filter((f) => mountOf(f.type) === 'floor').flatMap((f) => {
      const size = footprint(f.type, f.turn);
      return Array.from({ length: size.w * size.h }, (_, n) => `${f.x + (n % size.w)},${f.y + Math.floor(n / size.w)}`);
    }));
    this.doors = doorways(state, room);
  }

  /** Takes the tile (in tiles from the room's corner) if it is free. */
  claim(tx: number, ty: number): boolean {
    const { room } = this;
    const key = `${tx},${ty}`;
    if (tx < 0 || ty < 0 || tx >= room.w || ty >= room.h || this.covered.has(key) || this.used.has(key) || this.doors.some(([dx, dy]) => dx === room.x + tx && dy === room.y + ty)) return false;
    this.used.add(key);
    return true;
  }

  /** The next free tile of the room, row by row, as a place to stand; undefined when there is none. */
  take(): Place | undefined {
    const { room } = this;
    while (this.cursor < room.w * room.h) {
      const n = this.cursor++;
      if (this.claim(n % room.w, Math.floor(n / room.w))) return { x: room.x + (n % room.w) + 0.5, z: room.y + Math.floor(n / room.w) + 0.5, turn: 0, activity: 'idle', roomId: room.roomId, floor: room.floor, status: 'away' };
    }
    return undefined;
  }
}

/**
 * The people who don't work here: a receptionist at the reception desk, a
 * guest for every show of a radio talk studio from before it until after it, the cast of a
 * sitcom or reality show that is on, two contestants at a game show that is on, and an audience
 * on every block of audience seating in a studio, from before a show there
 * until after it. `taken` is how many host places are in use per studio, so a
 * guest takes the next one.
 */
function visitors(state: GameState, hour: number, live: Show[], taken: Map<string, number>, toilets: Map<number, { room: RentedRoom; free: Place[] }>, busWalk: number): Person[] {
  const guests: Person[] = [];
  const visitor = (id: string, name: string, place: Place): Person => ({ id, name, role: 'visitor', ...place });

  const reception = findRoom(state, RECEPTION.id);
  const desk = reception?.furniture.find((f) => f.type === 'receptionDesk');
  const seat = reception && desk && spotOn(reception, desk, 0);
  if (reception && seat) guests.push(visitor('visitor-reception', receptionistName(), { ...seat, roomId: reception.roomId, floor: reception.floor, status: 'visiting' }));

  // The guest comes by taxi before the show and goes home by taxi after it (0.20.0): they are in the studio all that time.
  for (const studioId of talkGuests(state)) {
    const room = findRoom(state, studioId)!;
    const stay = guestStays(state, studioId).find((s) => hour >= s.from && hour < s.to);
    if (!stay) continue;
    // The guest takes the next free seat at the talk table or the mixing desk: the one after the host's, while the show is not on.
    const seats = guestSeats(room);
    const free = seats[live.some((s) => s.studioId === studioId) ? taken.get(studioId) ?? 0 : 1];
    if (free) guests.push(visitor(guestId(studioId), guestName(stay.show.id), { ...free, roomId: studioId, floor: room.floor, status: 'visiting', show: stay.show.name }));
  }

  // The consultant of a brainstorm takes the first chair at the meeting table, from before the session until after it (#601).
  for (const { channelId, name, from, to } of consultantStays(state)) {
    if (hour < from || hour >= to) continue;
    const chair = brainstormChairsOf(state, channelId)[0];
    if (chair) guests.push(visitor(consultantId(channelId), name, { ...chair, status: 'visiting' }));
  }

  // The cast of a show that has no host, on its set while it is on, and one of them in the confession booth (0.14.0).
  for (const show of live.filter((s) => !hasHost(getGenre(s.genre)))) {
    const room = findRoom(state, show.studioId!);
    const set = room?.furniture.find((f) => f.type === getGenre(show.genre).set);
    if (!room || !set) continue;
    const booth = room.furniture.find((f) => f.type === 'confessionBooth');
    const places = [...spotsOn(room, set), ...(booth ? spotsOn(room, booth) : [])];
    places.forEach((place, i) => {
      guests.push(visitor(`visitor-cast-${room.roomId}-${i}`, castName(show.id, i), { ...place, roomId: room.roomId, floor: room.floor, status: 'visiting', show: show.name, ...shoot(show) }));
    });
  }

  // A band plays in the live room next door while a music show is on: a singer, a keyboard player and a guitarist, for looking at only (0.25.0, #614).
  const pairs = livePairs(state);
  for (const show of live.filter((s) => s.studioId && pairs.has(s.studioId) && isLiveShow(s))) {
    const room = pairs.get(show.studioId!)!;
    LIVE_BAND.slice(0, LIVE_ROOM.members).forEach((type, i) => {
      const piece = room.furniture.find((f) => f.type === type);
      const spot = piece && spotOn(room, piece, 0);
      if (spot) guests.push(visitor(`visitor-band-${room.roomId}-${i}`, castName(show.id, 100 + i), { ...spot, roomId: room.roomId, floor: room.floor, status: 'visiting', show: show.name }));
    });
  }

  // Two contestants at the game show, behind the teams' desks, while it is on (0.13.0).
  for (const show of live.filter((s) => s.genre === 'gameShow')) {
    const room = findRoom(state, show.studioId!);
    const set = room?.furniture.find((f) => f.type === 'gameShowSet');
    if (!room || !set) continue;
    const places = spotsOn(room, set).slice(1, 1 + CONTESTANTS);
    places.forEach((place, i) => {
      guests.push(visitor(`visitor-contestant-${room.roomId}-${i}`, contestantName(show.id, i), { ...place, roomId: room.roomId, floor: room.floor, status: 'visiting', show: show.name }));
    });
  }

  for (const room of state.rooms) {
    const blocks = room.furniture.filter((f) => f.type === 'audienceSeating');
    if (blocks.length === 0) continue;
    // The show they have come for: the one that is on, about to begin or just over.
    const show = state.shows
      .filter((s) => s.studioId === room.roomId)
      .find((s) => studioHours(state, s).some(([from, to]) => hour >= from - DAY.audienceBefore && hour < to + DAY.audienceAfter));
    // The office day of an event held here (0.24.0, #537): its audience is in from its bus until it leaves, and a talent show in the hall plays to the same seats.
    const event = room.type === 'eventHall' ? eventAt(state, room.roomId) : null;
    const playing = event ? live.find((s) => s.studioId === room.roomId) : undefined;
    const free = event ? new RoomTiles(state, room) : null;
    // The queues at the bars and the food stalls are claimed first, so that nobody who needs a free tile stands in one (0.24.0, #538).
    const lines = free ? eventQueues(room, free) : [];
    const served = (kind: 'bar' | 'stall') => lines.filter((q) => q.kind === kind);
    // Where someone who gets up goes: the bars, the stalls and the toilets share the audience by seat number, and when the one that is theirs is full they try the others.
    const goTo = (n: number): Place | undefined => {
      const groups = [served('bar'), served('stall'), null] as const;
      for (let k = 0; k < groups.length; k++) {
        const group = groups[(n + k) % groups.length]!;
        if (!group) {
          const toilet = toilets.get(room.floor)?.free.shift();
          if (toilet) return toilet;
          continue;
        }
        for (let p = 0; p < group.length; p++) {
          const line = group[(Math.floor(n / groups.length) + p) % group.length]!;
          const place = line.places[line.used];
          if (place) {
            line.used++;
            return place;
          }
        }
      }
      return free!.take();
    };
    // Seats are counted across the blocks, as for the bus (day.ts), so a second block brings people of its own.
    blocks.forEach((block, b) => {
      spotsOn(room, block).slice(0, AUDIENCE_PER_SEATING).forEach((spot, i) => {
        const n = b * AUDIENCE_PER_SEATING + i;
        const id = `visitor-audience-${block.id}-${i}`;
        const seat = event ? eventSeat(n, busWalk) : null;
        if (event && seat && hour >= seat.in && hour < seat.leave) {
          const name = audienceName(eventAudience(room.roomId), n);
          const shown = playing?.name ?? event.name;
          // In a break part of the audience gets up (not while a talent show is on): to a bar, a food stall or a toilet, else to a free tile in the hall, else they stay seated.
          const up = playing ? undefined : seat.away.find(([from, to]) => hour >= from && hour < to);
          const there = up ? goTo(n) : undefined;
          if (there) guests.push(visitor(id, name, { ...there, status: 'away', show: shown, event: true }));
          else guests.push(visitor(id, name, { ...spot, roomId: room.roomId, floor: room.floor, status: 'visiting', show: shown, event: true }));
        } else if (show) {
          guests.push(visitor(id, audienceName(show.id, n), { ...spot, roomId: room.roomId, floor: room.floor, status: 'visiting', show: show.name, ...shoot(show) }));
        }
      });
    });
    // One person serves behind each bar and food stall while the programme runs, from their bus until the last act is over.
    if (event) {
      const serving = eventServer(busWalk);
      if (hour >= serving.in && hour < serving.leave) {
        for (const piece of room.furniture.filter((f) => SERVED.includes(f.type) && !isBroken(f))) {
          const spot = spotOn(room, piece, 0);
          if (spot) guests.push(visitor(`visitor-server-${piece.id}`, serverName(room.roomId, piece.id), { ...spot, roomId: room.roomId, floor: room.floor, status: 'visiting', show: playing?.name ?? event.name, event: true, stand: piece.type === 'eventBar' ? 'bar' : 'stall' }));
        }
      }
    }
  }

  // Shoppers in the gift shop (0.21.0, #362): during shop hours, while someone is on the till, as many as yesterday's sales
  // call for, at most MERCH.shoppers.perPiece at a piece. They stand on the free tiles in front of the pieces that hold goods.
  const bought = Object.values(state.lastDay?.merchUnits ?? {}).reduce((sum, n) => sum + n, 0);
  if (bought > 0 && hour >= MERCH.shoppers.hours[0] && hour < MERCH.shoppers.hours[1]) {
    const desked = employeesWithDesk(state);
    for (const room of state.rooms.filter((r) => r.type === 'giftShop' && isFurnished(r))) {
      if (!state.employees.some((e) => onTill(e) && desked.get(e.id)?.roomId === room.roomId)) continue;
      let left = Math.round(bought / MERCH.shoppers.unitsPerShopper);
      const tiles = new RoomTiles(state, room);
      let n = 0;
      // Only at the pieces whose item has goods (0.24.0, #522).
      for (const piece of room.furniture.filter((f) => furnitureSpec(f.type).holds && furnitureSpec(f.type).holds!.group !== 'any' && state.merch.items.some((i) => i.id === f.goods && i.units > 0))) {
        const size = footprint(piece.type, piece.turn);
        const front = [...Array(size.w).keys()].flatMap((i) => [[piece.x + i, piece.y + size.h, 0], [piece.x + i, piece.y - 1, 2]] as const);
        let here = 0;
        for (const [tx, ty, turn] of front) {
          if (left <= 0 || here >= MERCH.shoppers.perPiece) break;
          if (!tiles.claim(tx, ty)) continue;
          here++;
          left--;
          guests.push(visitor(`visitor-shopper-${room.roomId}-${n}`, audienceName(room.roomId, n), { x: room.x + tx + 0.5, z: room.y + ty + 0.5, turn, activity: 'idle', roomId: room.roomId, floor: room.floor, status: 'visiting' }));
          n++;
        }
      }
    }
  }
  return guests;
}

/** A queue at a bar or a food stall of an event hall: the places in it, front to back, and how many are taken. */
interface Line {
  kind: 'bar' | 'stall';
  places: Place[];
  used: number;
}

/**
 * The queues of an event hall (0.24.0, #538): straight out from the front of each bar and food stall that works, at most `EVENT_NEEDS.queuePerPiece` long.
 * The tiles are claimed through `tiles`, so no one else stands on them; a queue ends where a tile is a wall, a door or in use.
 */
function eventQueues(room: RentedRoom, tiles: RoomTiles): Line[] {
  return room.furniture.filter((f) => SERVED.includes(f.type) && !isBroken(f)).map((piece): Line => {
    const spec = furnitureSpec(piece.type);
    const places: Place[] = [];
    for (let k = 0; k < EVENT_NEEDS.queuePerPiece; k++) {
      // The front is the side the server faces away from: the unturned piece's far edge, from the middle of it.
      const [x, z] = turned(piece.type, piece.turn, Math.floor(spec.w / 2) + 0.5, spec.h + 0.5 + k);
      const tx = Math.floor(piece.x + x);
      const ty = Math.floor(piece.y + z);
      if (!tiles.claim(tx, ty)) break;
      places.push({ x: room.x + tx + 0.5, z: room.y + ty + 0.5, turn: piece.turn, activity: 'idle', roomId: room.roomId, floor: room.floor, status: 'away', stand: piece.type === 'eventBar' ? 'bar' : 'stall' });
    }
    return { kind: piece.type === 'eventBar' ? 'bar' : 'stall', places, used: 0 };
  });
}

/** The rooms on a floor, with the reception on the ground floor. */
export const roomsOnFloor = (state: GameState, floor: number): RoomLayout[] => floorPlan(state).filter((r) => r.floor === floor);

/**
 * The room or the place in the block at the head of the floor that a point is
 * in, or null in the corridor and the hall: where someone who is on their way
 * is right now, so that they go on from there.
 */
export function roomAt(state: GameState, floor: number, x: number, z: number): string | null {
  const inside = (r: { x: number; y: number; w: number; h: number }) => x >= r.x && x <= r.x + r.w && z >= r.y && z <= r.y + r.h;
  const room = floorPlan(state).find((r) => r.floor === floor && partsOf(r).some(inside));
  if (room) return room.id;
  const core = coreOf(buildingOf(state));
  for (const id of ['stairs', 'lifts'] as const) if (inside(core[id])) return id;
  if (floor > 1) return null;
  for (const id of ['technician', 'cleaners'] as const) if (inside(core[id])) return id;
  // The strip inside the entrance, in front of the hall.
  const strip = coreFrame(buildingOf(state)).rect(0, CORE.hall.y, CORE.hall.x + CORE.w, CORE.hall.h);
  return x >= strip.x && x < strip.x + strip.w && z >= strip.y && z < strip.y + strip.h ? 'entrance' : null;
}

/** In words, what someone is doing where they are: for the person panel. */
export function whereabouts(state: GameState, person: Person): string {
  const room = person.roomId ? placeName(state, person.roomId) : null;
  if (person.status === 'passing') return person.roomId === 'lifts' ? 'On the way up in the lift.' : 'On the way out.';
  if (person.status === 'leaving') return person.roomId === 'entrance' ? 'On the way out.' : 'On the way to the lift.';
  if (person.role === 'visitor' && person.id.startsWith('visitor-cast-') && person.shooting) return `Shooting “${person.show}” in ${room}, in the cast.`;
  if (person.role === 'visitor' && person.id.startsWith('visitor-cast-')) return `On the air in ${room}, in the cast of “${person.show}”.`;
  if (person.role === 'visitor' && person.id.startsWith('visitor-server-')) return `Serving at the ${person.stand === 'bar' ? 'bar' : 'food stall'} in ${room}, for “${person.show}”.`;
  if (person.role === 'visitor' && person.id.startsWith('visitor-audience-') && person.stand) return `Queuing at the ${person.stand === 'bar' ? 'bar' : 'food stall'} in ${room}, in a break from “${person.show}”.`;
  if (person.role === 'visitor' && person.id.startsWith('visitor-audience-')) return person.status === 'away' ? `Taking a break from “${person.show}”.` : person.shooting ? `In the audience of a recording of “${person.show}”.` : `In the audience of “${person.show}”.`;
  if (person.role === 'visitor' && person.id.startsWith('visitor-shopper-')) return `Looking at the shelves in ${room}.`;
  if (person.role === 'visitor' && person.id.startsWith('visitor-consultant-')) return `The consultant of a brainstorm for ${person.show}, in ${room}.`;
  if (person.status === 'meeting' && person.meeting && person.standing) return `Standing in ${person.meeting}, in ${room}: there are not enough chairs.`;
  if (person.status === 'meeting' && person.meeting) return person.leading ? `Leading ${person.meeting}, in ${room}.` : `In ${person.meeting}, in ${room}.`;
  if (person.status === 'meeting') return `In a brainstorm for ${person.show}, in ${room}.`;
  if (person.role === 'visitor' && person.id.startsWith('visitor-guest-')) return `A guest on “${person.show}”, in ${room}.`;
  if (person.role === 'visitor' && person.id.startsWith('visitor-band-')) return `Playing live in ${room}, for “${person.show}”.`;
  if (person.role === 'visitor' && person.id.startsWith('visitor-contestant-')) return `A contestant on “${person.show}”, in ${room}.`;
  if (person.role === 'visitor') return person.show ? `Here for “${person.show}”.` : 'The receptionist, at the reception desk.';
  if (person.role === 'ceo') return person.activity === 'sit' ? 'At your desk in your own office.' : 'In the reception. Build a CEO’s office and put a CEO’s desk in it: that is where you would work.';
  if (person.status === 'away') return person.away ? 'Away for a moment.' : `In ${room}, for a moment.`;
  if (person.status === 'lunch') return `Having lunch in ${room}.`;
  if (person.status === 'onAir' && person.event) return person.role === 'host' ? `On the stage in ${room}, hosting “${person.show}”.` : `At the controls in ${room} for the event “${person.show}”.`;
  if (person.status === 'onAir' && person.shooting) return person.role === 'host' ? `Shooting “${person.show}” in ${room}, presenting it.` : `At the controls in ${room}, shooting “${person.show}”.`;
  if (person.status === 'onAir') return person.role === 'host' ? `On the air in ${room}, presenting “${person.show}”.` : `At the controls in ${room} for “${person.show}”.`;
  if (person.status === 'offAir') return room ? `Between shows, in ${room}.` : 'Between shows, waiting in the hall: there is no free seat in a canteen or a dressing room.';
  if (needsDesk(person.role)) {
    if (room) return `At their desk in ${room}.`;
    if (isManager(person.role)) return 'Waiting in the hall: there is no manager’s desk for them in a management office.';
    if (person.role === 'writer') return 'Waiting in the hall: there is no writer’s place for them in a writers’ room with a story board.';
    if (person.role === 'cook') return 'Waiting in the hall: there is no stove for them in a canteen that has all it needs.';
    const worker = state.employees.find((e) => e.id === person.id) ?? { role: person.role as Role, salesJob: undefined };
    const piece = deskOf(worker);
    if (piece === 'workstation') return 'Waiting in the hall: there is no working workstation for them.';
    const kind = inText(ROOM_TYPE_NAMES[deskRoomOf(worker)]);
    return `Waiting in the hall: there is no working ${furnitureSpec(piece).name.toLowerCase()} for them in ${/^[aeiou]/i.test(kind) ? 'an' : 'a'} ${kind}.`;
  }
  if (SUPPORT_ROLES.includes(person.role)) {
    if (!room || isService(person.roomId!)) return `Nothing to do today: waiting in ${room ?? 'the hall'}.`;
    const job = person.role === 'cleaner' ? 'Cleaning' : person.role === 'technician' ? 'Repairing equipment in' : 'Fixing the building in';
    return `${job} ${room}.`;
  }
  const shows = state.shows.filter((s) => s.hostId === person.id).map((s) => `“${s.name}”`);
  const juries = state.shows.filter((s) => s.jury?.includes(person.id)).map((s) => `“${s.name}”`);
  if (shows.length === 0 && juries.length > 0) return room ? `In ${room}, on the jury of ${juries.join(' and ')}.` : `Waiting in the hall: the studio of ${juries.join(' and ')} is gone.`;
  if (!room) return shows.length > 0 ? 'Waiting in the hall: their show has no studio.' : 'Waiting in the hall: no show to present.';
  return `In ${room}, presenting ${shows.join(' and ')}.`;
}

const TRAVEL_WORDS: Record<Travel, string> = { walk: 'on foot', bus: 'by bus', taxi: 'by taxi', car: 'by car' };

/**
 * In words, what someone who works here is doing at a beat, wherever they
 * are: in the office (see `whereabouts`), or not in yet, or gone home.
 */
export function whereaboutsOf(state: GameState, id: Id, beat: number): string {
  const person = peopleAt(state, beat).get(id);
  if (person) return whereabouts(state, person);
  const employee = state.employees.find((e) => e.id === id);
  const you = id === CEO_ID;
  if (!employee && !you) return 'Not in the office.';
  if (employee && onStrike(state, employee)) return `On strike until ${formatDate(state.unrest[teamOf(employee.role)!]!.strikeUntil!)}: at home.`;
  if (employee && isAway(state, employee)) return `${employee.away!.reason === 'leave' ? 'On leave' : 'Ill'} until ${formatDate(employee.away!.until - 1)}: at home.`;
  const day = Math.floor(beat / DAY_BEATS);
  const driving = employee ? vanDriverDay(state, day) : null;
  if (driving && driving.id === id) {
    const next = vanStays(driving).find(([from]) => from > hourOfBeat(beat));
    return next ? `Out with the delivery van: back at ${formatHour(next[0])}.` : 'Gone home with the delivery van.';
  }
  const shift = employee ? shiftOf(state, employee) : CEO_SHIFT;
  if (!shift) return 'At home: no show of theirs is on the air today.';
  const travel = travelFor(state, employee ?? ceoOf(state), day);
  const hours = `${formatHour(shift.from)} to ${formatHour(shift.to)}`;
  if (hourOfBeat(beat) >= shift.to) return `Gone home ${TRAVEL_WORDS[travel]}. ${you ? 'Your' : 'Their'} hours today were ${hours}.`;
  const door = doorTime(shift, travel, busWalkFor(state)) ?? shift.from;
  return `Not in yet: coming ${TRAVEL_WORDS[travel]}, in at ${formatHour(door)}. ${you ? 'Your' : 'Their'} hours today are ${hours}.`;
}

