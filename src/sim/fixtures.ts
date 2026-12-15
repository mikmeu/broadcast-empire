// Short cuts for the tests and the bots: ways of doing in one call what a
// player does in several. The game itself offers none of this.

import { SERVERS, SWITCH_BOARD } from '../config/balance';
import { furnitureSpec, CONTROL_ROOM_KIT, ONE_DESK_ROOMS, RECEPTION, ROOM_SIZES, plotsOf, type FurnitureType, type RoomType } from '../config/office';
import type { TechId } from '../config/tech';
import { buildRoom, hire, placeFurniture, type ActionResult } from './actions';
import { cablePlan, licensedChannels, withEveryCable } from './control';
import { pcList, rackList } from './servers';
import { ownsTech } from './tech';
import { spend } from './economy';
import { buildingOf, cableDistance, controlRoomOf, deskFor, deskRoomFor, findFreeSpot, findRoom, isTvStudio, missingFurniture, newRoom } from './office';
import { buildCost, candidatePlans, proposeBeside, proposeRoom, roomError, roomNameFor } from './rooms';
import { newId, type GameState, type OwnEvent, type RentedRoom } from './state';

const fail = (error: string): ActionResult => ({ ok: false, error });

/** The company with technologies researched, for the tests of what only they allow: a job, a news van, a TV format (#207). */
export const withTechs = (state: GameState, ...ids: TechId[]): GameState => ({ ...state, techs: [...new Set([...state.techs, ...ids])] });

/**
 * The company with every host's contract taken away (0.24.0, #550): for a test that jumps in time or plays a year or more of hosts without
 * renewing them, and is about something else. A host without a contract is signed for good.
 */
export function withoutContracts<T extends GameState>(state: T): T {
  for (const e of state.employees) delete e.contract;
  return state;
}

/**
 * The company with guards added until it has `staff` people (0.24.0, #577): bare rooms and scattered teams cost morale only from `BARE.from` and
 * `TOGETHER.from` staff, 20 now, and a test of those costs on a small station pads it. A guard with no desk has no workplace and does no work, so nothing else moves.
 */
export function withStaff(state: GameState, staff: number): GameState {
  const template = state.employees[0]!;
  const extra = Array.from({ length: Math.max(0, staff - state.employees.length) }, (_, i) => ({ ...template, id: `pad-${i}`, role: 'guard' as const, desk: null }));
  return { ...state, employees: [...state.employees, ...extra] };
}

/** The id of a room of a kind, for tests that look up what a bot built: the first of that kind, or the `nth` after it. */
export function roomOfKind(state: GameState, type: RoomType, nth = 0): string {
  const room = state.rooms.filter((r) => r.type === type)[nth];
  if (!room) throw new Error(`There is no ${type} number ${nth + 1}.`);
  return room.roomId;
}

/**
 * Builds one of the rooms of the building's first plan, by its letter: rooms
 * A to G along the hall of the ground floor, and so on up. This is how rooms
 * were had before they could be drawn, and many tests still ask for "room C".
 * It costs what building a room of that size costs and obeys the same rules,
 * and the room has no kind until it is given one.
 */
export function rentRoom(state: GameState, roomId: string): ActionResult {
  if (state.bankrupt) return fail('The company is bankrupt.');
  if (roomId === RECEPTION.id) return fail(`The ${RECEPTION.name.toLowerCase()} comes with the building.`);
  if (findRoom(state, roomId)) return fail('You already rent this room.');
  const plot = plotsOf(buildingOf(state)).find((r) => r.id === roomId);
  if (!plot) return fail('That room doesn’t exist.');
  // The test players keep their records in a library and a post room (0.18.0), in the south row where many a test
  // rents its room. Those two are cleared out of the way; the records stay held, so the shows still play.
  const blocks = (r: GameState['rooms'][number]) =>
    (r.type === 'library' || r.type === 'postRoom') && r.floor === plot.floor && r.x < plot.x + plot.w && plot.x < r.x + r.w && r.y < plot.y + plot.h && plot.y < r.y + r.h;
  const cleared = state.rooms.some(blocks) ? { ...state, rooms: state.rooms.filter((r) => !blocks(r)) } : state;
  const error = roomError(cleared, plot);
  if (error) return fail(error);
  const cost = buildCost(plot);
  if (state.money < cost) return fail(`Not enough money (€${cost.toLocaleString('en-IE')} needed).`);
  const draft = structuredClone(cleared);
  spend(draft, cost, 'purchases');
  draft.rooms.push(newRoom(plot));
  return { ok: true, state: draft };
}

/**
 * The company without the library and the post room the test players keep their records in (0.18.0), for a test that
 * needs the floor they stand on. The records stay held, so the shows still play; the places on the shelves go with the library.
 */
export const withoutRecordRooms = (state: GameState): GameState => ({ ...state, rooms: state.rooms.filter((r) => r.type !== 'library' && r.type !== 'postRoom') });

/**
 * Buys one piece of furniture and puts it at the first free spot of a room,
 * counted from the wall across from its door. A desk for a room that holds one
 * (0.16.0) that already has its desk goes into a new room of the same kind,
 * built where the game proposes one, on the room's floor if it can; the id of
 * the room it went into is `id`.
 */
export function autoPlaceFurniture(state: GameState, roomId: string, type: FurnitureType): ActionResult {
  const room = findRoom(state, roomId);
  if (!room) return fail('You don’t have this room.');
  if (room.type && ONE_DESK_ROOMS[room.type] === type && room.furniture.some((f) => f.type === type)) {
    const floors = [room.floor, ...Array.from({ length: state.floorsUnlocked }, (_, i) => i + 1).filter((f) => f !== room.floor)];
    const floor = floors.find((f) => proposeRoom(state, f, room.type!));
    if (floor === undefined) {
      // The test players' library and post room (0.18.0) may stand where the new room goes: the floor is tight. They are cleared away, the records stay held.
      const cleared = withoutRecordRooms(state);
      return cleared.rooms.length < state.rooms.length ? autoPlaceFurniture(cleared, roomId, type) : fail(`There’s no place left for another ${furnitureSpec(type).name.toLowerCase()}.`);
    }
    const built = buildRoom(state, { ...proposeRoom(state, floor, room.type)!, type: room.type });
    if (!built.ok) return built;
    const placed = autoPlaceFurniture(built.state, built.id!, type);
    return placed.ok ? { ...placed, id: built.id } : placed;
  }
  const spot = findFreeSpot(state, room, type);
  if (!spot) return fail(`There’s no room left for a ${furnitureSpec(type).name.toLowerCase()}.`);
  return placeFurniture(state, roomId, type, spot.x, spot.y, spot.turn);
}

/**
 * Buys and places everything on a room's checklist that it still lacks, or
 * nothing at all if one piece of it can't be had. A TV studio's control desk
 * and audio mixer go into its control room next door (0.16.0), which has to be there.
 */
export function addMissingEquipment(state: GameState, roomId: string): ActionResult {
  if (!findRoom(state, roomId)) return fail('You don’t have this room.');
  if (missingFurniture(state, findRoom(state, roomId)!).length === 0) return fail('This room has everything it needs.');
  const into = (s: GameState, type: FurnitureType): string | null => {
    if (!CONTROL_ROOM_KIT.includes(type) || !isTvStudio(findRoom(s, roomId)!.type)) return roomId;
    return controlRoomOf(s, roomId)?.roomId ?? null;
  };
  // One piece at a time: what was just placed can make something else unnecessary.
  let next = state;
  // A TV studio without a control room gets one built beside it, where the game proposes it.
  const studio = findRoom(state, roomId)!;
  if (isTvStudio(studio.type) && !controlRoomOf(state, roomId)) {
    const plan = proposeBeside(state, roomId, 'controlRoom');
    if (!plan) return fail('A TV studio needs a control room of its own next door, and there is no place beside it.');
    const built = buildRoom(state, { ...plan, type: 'controlRoom' });
    if (!built.ok) return built;
    next = built.state;
  }
  for (let missing = missingFurniture(next, findRoom(next, roomId)!); missing.length > 0; missing = missingFurniture(next, findRoom(next, roomId)!)) {
    const target = into(next, missing[0]![0]);
    if (!target) return fail('A TV studio needs a control room of its own next door first.');
    const result = autoPlaceFurniture(next, target, missing[0]![0]);
    if (!result.ok) return result;
    next = result.state;
  }
  // The cables are drawn too (0.24.0, #516): a test that is not about cables keeps its stations on the air.
  return { ok: true, state: withEveryCable(withSwitchRooms(withServers(next))) };
}

/**
 * The company with a switch room, with its board, near every mixer or radio studio that master control and every board are too far from (0.25.0, #631):
 * put in without spending anything, so a test that is not about cables keeps its money and its stations on the air. Where no place is left the
 * studio stays out of reach.
 */
export function withSwitchRooms(state: GameState): GameState {
  let s = state;
  for (let guard = 0; guard < 24; guard++) {
    const plan = cablePlan(s);
    const unit = plan.far[0];
    const room = unit && s.rooms.find((r) => r.roomId === plan.points.find((p) => p.id === unit.unit)?.room);
    if (!room) return s;
    const near = candidatePlans(buildingOf(s), room.floor, ROOM_SIZES.switchRoom)
      .filter((p) => roomError(s, { ...p, type: 'switchRoom' }) === null)
      .map((p) => ({ p, distance: cableDistance(room, undefined, p as unknown as RentedRoom) ?? Infinity }))
      .filter((x) => x.distance <= SWITCH_BOARD.reach - 3)
      .sort((a, b) => a.distance - b.distance)[0];
    if (!near) return s;
    const draft = structuredClone(s);
    const { floor, x, y, w, h, door } = near.p;
    const made: RentedRoom = { roomId: newId(draft, 'r'), name: roomNameFor(draft, 'switchRoom'), floor, x, y, w, h, door: { ...door }, type: 'switchRoom', furniture: [], cleanliness: 100, issue: null };
    draft.rooms.push(made);
    const spot = findFreeSpot(draft, made, 'switchBoard');
    if (!spot) return s;
    made.furniture.push({ id: newId(draft, 'f'), type: 'switchBoard', ...spot, tier: 1, condition: 100, boughtOn: draft.day });
    s = draft;
  }
  return s;
}

/**
 * The company with server racks in a library, as many as its channels and its PCs need (0.25.0, #634): put in without spending anything,
 * as `withSwitchRooms` does, so a test that is not about servers keeps its channels on the air and its PCs at work. Only once the company
 * has Personal computer. The library is built where there is a place if the company has none with room for a rack.
 */
export function withServers(state: GameState): GameState {
  if (!ownsTech(state, 'personalComputer')) return state;
  const wanted = Math.max(licensedChannels(state).length * SERVERS.channelsPerRack, Math.ceil(pcList(state).length / SERVERS.pcsPerRack));
  let s = state;
  for (let guard = 0; guard < 24 && rackList(s).length < wanted; guard++) {
    const draft = structuredClone(s);
    let library = draft.rooms.find((r) => r.type === 'library' && findFreeSpot(draft, r, 'serverRack'));
    if (!library) {
      const plan = [...Array.from({ length: draft.floorsUnlocked }, (_, i) => i + 1)]
        .flatMap((floor) => candidatePlans(buildingOf(draft), floor, ROOM_SIZES.library))
        .find((p) => roomError(draft, { ...p, type: 'library' }) === null);
      if (!plan) return s;
      const { floor, x, y, w, h, door } = plan;
      library = { roomId: newId(draft, 'r'), name: roomNameFor(draft, 'library'), floor, x, y, w, h, door: { ...door }, type: 'library', furniture: [], cleanliness: 100, issue: null } satisfies RentedRoom;
      draft.rooms.push(library);
    }
    const spot = findFreeSpot(draft, library, 'serverRack');
    if (!spot) return s;
    library.furniture.push({ id: newId(draft, 'f'), type: 'serverRack', ...spot, tier: 1, condition: 100, boughtOn: draft.day });
    s = draft;
  }
  return s;
}

/** The letters at which the companies of older games had their rooms, by kind, in the order they were taken. */
const OLD_ROOMS: Partial<Record<RoomType, readonly string[]>> = { radioStudio: ['C', 'B'], radioTalkStudio: ['D'], office: ['E', 'A'], managementOffice: ['F', 'I'], canteen: ['G'], ceoOffice: ['B', 'H'], masterControl: ['A', 'J'] };

/**
 * The same company in the rooms of the building's first plan, as a game from
 * before rooms could be drawn has it: every room stands at a lettered place
 * for its kind and goes by that letter, with its furniture as it stood. For
 * the tests about older games and their saves.
 */
export function onLetteredPlan(state: GameState): GameState {
  // The test players' library and post room (0.18.0, for the records) are of a later time than the first plan.
  // Nor had the old plan switch rooms (0.25.0, #631): a game from then keeps its direct lines through the grace.
  const s = structuredClone(withoutRecordRooms(state));
  s.rooms = s.rooms.filter((r) => r.type !== 'switchRoom');
  s.grace = { ...s.grace, switchBoards: Number.MAX_SAFE_INTEGER };
  const taken = new Map<RoomType, number>();
  const letters = new Map<string, string>();
  const plots = plotsOf(buildingOf(s));
  for (const room of s.rooms) {
    if (room.fixed || !room.type) continue;
    const nth = taken.get(room.type) ?? 0;
    taken.set(room.type, nth + 1);
    const plot = plots.find((p) => p.id === OLD_ROOMS[room.type!]?.[nth]);
    if (!plot) throw new Error(`The old plan has no place for ${room.name}.`);
    letters.set(room.roomId, plot.id);
    Object.assign(room, { roomId: plot.id, name: plot.name, floor: plot.floor, x: plot.x, y: plot.y, w: plot.w, h: plot.h, door: { ...plot.door } });
  }
  for (const show of s.shows) if (show.studioId) show.studioId = letters.get(show.studioId) ?? show.studioId;
  for (const employee of s.employees) if (employee.location) employee.location = letters.get(employee.location) ?? employee.location;
  // The rooms have other ids now, so the cables are drawn again (0.24.0, #516).
  s.wires = [];
  return withEveryCable(s);
}

/**
 * A master control room (0.16.0) where the game proposes one, on the lowest
 * floor that has a place, with its desk and its wall of monitors, and a
 * technician of skill 50 to work it if the company has none: what a company
 * needs before a second channel goes on the air.
 */
export function setUpMasterControl(state: GameState): ActionResult {
  let s = state;
  if (!s.rooms.some((r) => r.type === 'masterControl')) {
    const floor = Array.from({ length: s.floorsUnlocked }, (_, i) => i + 1).find((f) => proposeRoom(s, f, 'masterControl'));
    if (floor === undefined) return fail('There is no place for a master control room.');
    const built = buildRoom(s, { ...proposeRoom(s, floor, 'masterControl')!, type: 'masterControl' });
    if (!built.ok) return built;
    const equipped = addMissingEquipment(built.state, built.id!);
    if (!equipped.ok) return equipped;
    s = equipped.state;
  }
  if (!s.employees.some((e) => e.role === 'technician')) {
    const draft = structuredClone(s);
    const id = `p-tech-${draft.nextId++}`;
    draft.employees.push({ id, name: 'Test Technician', role: 'technician', skill: 50, salary: 1_500, specialties: [], fame: 0, department: null, hiredOn: draft.day, xp: 0, level: 1, morale: 60, location: null, desk: null, trainingUntil: null, courseIn: null, leaving: null, talentUntil: null });
    s = draft;
  }
  return { ok: true, state: withEveryCable(withSwitchRooms(withServers(s))) };
}

/**
 * A post room (0.17.0) where the game proposes one, on the lowest floor that
 * has a place, with its sorting case: what a company needs before it builds a
 * library or buys titles. A company that has one with its case keeps it.
 */
export function setUpPostRoom(state: GameState): ActionResult {
  if (state.rooms.some((r) => r.type === 'postRoom' && missingFurniture(state, r).length === 0)) return { ok: true, state };
  const floor = Array.from({ length: state.floorsUnlocked }, (_, i) => i + 1).find((f) => proposeRoom(state, f, 'postRoom'));
  if (floor === undefined) return fail('There is no place for a post room.');
  const built = buildRoom(state, { ...proposeRoom(state, floor, 'postRoom')!, type: 'postRoom' });
  if (!built.ok) return built;
  const equipped = addMissingEquipment(built.state, built.id!);
  return equipped.ok ? { ...equipped, id: built.id } : equipped;
}

/**
 * Hires a marketing team for an event (#568), each with a desk: a senior, a medior and a junior of the given skills (an average of 60 by default,
 * which brings 4% more than the standard). Throws if a desk can't be placed.
 */
export function withEventTeam(state: GameState, skills: { senior: number; medior: number; junior: number } = { senior: 85, medior: 60, junior: 35 }): GameState {
  let s = structuredClone(state);
  for (const seniority of ['senior', 'medior', 'junior'] as const) {
    const id = `p-team-${seniority}-${s.nextId++}`;
    s.candidates.push({ id, name: `Team ${seniority}`, role: 'marketing', skill: skills[seniority], salary: 2_000, specialties: [], fame: 0, department: null, seniority });
    const hired = hire(s, id);
    if (!hired.ok) throw new Error(hired.error);
    let next = hired.state;
    let placed = autoPlaceFurniture(next, next.rooms.find((r) => r.type === deskRoomFor('marketing'))!.roomId, deskFor('marketing'));
    // A second team: its office is full, so another is built.
    for (let floor = 1; !placed.ok && floor <= next.floorsUnlocked; floor++) {
      const plan = proposeRoom(next, floor, deskRoomFor('marketing'));
      const built = plan ? buildRoom(next, { ...plan, type: deskRoomFor('marketing') }) : null;
      if (built?.ok) {
        next = built.state;
        placed = autoPlaceFurniture(next, built.id!, deskFor('marketing'));
      }
    }
    if (!placed.ok) throw new Error(placed.error);
    s = placed.state;
  }
  return s;
}

/** An event of the player's, held by default, for a test to put in `state.ownEvents` (#535). */
export const ownEventFixture = (over: Partial<OwnEvent> = {}): OwnEvent => ({
  id: 'ev-test', name: 'Test Concert', kind: 'concert', channelId: 'ch1', channelName: 'Test', venue: 'small', venueName: 'a small venue', hostId: null, broadcastOn: null, broadcastName: null, day: 0,
  regions: ['capital'], cost: { rent: 0, catering: 0, host: 0, broadcast: 0, total: 0 }, status: 'held', result: null, review: null, team: null, ...over,
});

/**
 * What an event hall needs for its audience (#538), put in for a test: `bars` and `stalls` in the hall, `speakers` on its wall, and a toilet room on its floor with `toilets`
 * toilets (two come with the room's checklist). The toilets are built only when there are any to build.
 */
export function stockHall(state: GameState, hallId: string, { bars = 0, stalls = 0, toilets = 0, speakers = 0 }: { bars?: number; stalls?: number; toilets?: number; speakers?: number }): GameState {
  const need = (result: ActionResult): GameState => {
    if (!result.ok) throw new Error(result.error);
    return result.state;
  };
  let next = state;
  for (let n = 0; n < bars; n++) next = need(autoPlaceFurniture(next, hallId, 'eventBar'));
  for (let n = 0; n < stalls; n++) next = need(autoPlaceFurniture(next, hallId, 'foodStall'));
  for (let n = 0; n < speakers; n++) next = need(autoPlaceFurniture(next, hallId, 'speaker'));
  if (toilets > 0) {
    const floor = findRoom(next, hallId)!.floor;
    const built = buildRoom(next, { ...proposeRoom(next, floor, 'toilets')!, type: 'toilets' });
    if (!built.ok) throw new Error(built.error);
    next = need(addMissingEquipment(built.state, built.id!));
    for (let n = 2; n < toilets; n++) next = need(autoPlaceFurniture(next, built.id!, 'toilet'));
  }
  return next;
}
