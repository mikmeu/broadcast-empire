// The yearly office party (0.25.0, #615): once a calendar year you can throw one, in a canteen or in your own event hall, for the whole staff.
// It lifts everyone's morale for a while and halves boredom for a while (see `partyLift` and `partyBoredRelief`). A room too small for the staff lifts less,
// as a meeting room does. The hall has music on its stage: it lifts more and costs more.
// upkeep.ts and boredom.ts read this file and it reads them: import only functions here, and call them only inside functions.

import { PARTY } from '../config/balance';
import { formatDate, toCalendarDate } from './calendar';
import { formatEuro } from './commands/core';
import { letOf } from './deals';
import { spend } from './economy';
import { hallSeats } from './eventReview';
import { isFurnished, isStudioReady } from './office';
import { addMessage, type GameState, type Id, type RentedRoom } from './state';
import { canteenSeats } from './upkeep';

export type PartyKind = keyof Pick<typeof PARTY, 'canteen' | 'hall'>;

/** What a party in a room would be: the room, its kind, the people it holds, the lift it gives and what it costs. */
export interface PartyPlan {
  room: RentedRoom;
  kind: PartyKind;
  places: number;
  lift: number;
  cost: number;
}

/** The people a room holds for a party: a canteen its seats, an event hall its audience places. Nothing while it is not ready or is let out. */
export function partyPlaces(state: GameState, room: RentedRoom): number {
  if (letOf(state, room.roomId)) return 0;
  if (room.type === 'canteen') return isFurnished(room) ? Math.floor(canteenSeats(room)) : 0;
  if (room.type === 'eventHall') return isStudioReady(state, room) ? hallSeats(room) : 0;
  return 0;
}

/** The canteens and event halls that can hold a party, the largest first. */
export const partyRooms = (state: GameState): RentedRoom[] =>
  state.rooms
    .filter((r) => (r.type === 'canteen' || r.type === 'eventHall') && partyPlaces(state, r) > 0)
    .sort((a, b) => partyPlaces(state, b) - partyPlaces(state, a));

/** What a party in a room would give today. Null for a room that cannot hold one. */
export function planParty(state: GameState, roomId: Id | undefined): PartyPlan | null {
  const room = state.rooms.find((r) => r.roomId === roomId);
  const places = room ? partyPlaces(state, room) : 0;
  const people = state.employees.length;
  if (!room || places === 0 || people === 0) return null;
  const kind: PartyKind = room.type === 'eventHall' ? 'hall' : 'canteen';
  return { room, kind, places, lift: Math.round(PARTY[kind].morale * Math.min(1, places / people) * 10) / 10, cost: PARTY[kind].perGuest * people };
}

/** Whether a party has been held in the calendar year of today. */
export const partyHeldThisYear = (state: GameState): boolean => state.officeParty !== null && toCalendarDate(state.officeParty.on).year === toCalendarDate(state.day).year;

/** Why a party can't be held in this room today, or null if it can. */
export function partyBlocker(state: GameState, roomId: Id | undefined): string | null {
  if (state.officeParty && partyHeldThisYear(state)) return `There was a party on ${formatDate(state.officeParty.on)}: the next can be in ${toCalendarDate(state.day).year + 1}.`;
  if (state.employees.length === 0) return 'There is nobody on the staff to invite.';
  if (partyRooms(state).length === 0) return 'A party needs a canteen with seats, or an event hall that is ready.';
  const plan = planParty(state, roomId);
  if (!plan) return 'Choose a canteen or an event hall that is ready for it.';
  if (state.ownEvents.some((e) => e.venue === plan.room.roomId && e.status !== 'calledOff' && e.day === state.day)) return `${plan.room.name} has an event today.`;
  if (state.money < plan.cost) return `Not enough money (${formatEuro(plan.cost)} needed).`;
  return null;
}

/** Throws the party today, paying for it from the salaries line of the books. Call on a draft that `partyBlocker` allows. */
export function holdParty(draft: GameState, roomId: Id): void {
  const plan = planParty(draft, roomId)!;
  spend(draft, plan.cost, 'salaries');
  draft.officeParty = { on: draft.day, roomId, lift: plan.lift };
  addMessage(draft, 'good', `The office party is on in ${plan.room.name}: ${formatEuro(plan.cost)} for ${draft.employees.length} people. Everyone is happier for ${PARTY.lasts} days (+${plan.lift}), and less bored for ${PARTY.boredDays}.`, undefined, 'staff');
}

/** The morale the last party lifts everyone by while it lasts: 0 after PARTY.lasts days. */
export const partyLift = (state: GameState): number => (state.officeParty && state.day - state.officeParty.on < PARTY.lasts ? state.officeParty.lift : 0);

/** The share of boredom the last party takes off while it lasts: 0 after PARTY.boredDays days. */
export const partyBoredRelief = (state: GameState): number => (state.officeParty && state.day - state.officeParty.on < PARTY.boredDays ? PARTY.boredRelief : 0);

/** The room and the hours of today's party, for the office to show, or null when none is held today and has a room. */
export function partySession(state: GameState): { room: RentedRoom; from: number; to: number } | null {
  const party = state.officeParty;
  const room = party?.on === state.day ? state.rooms.find((r) => r.roomId === party.roomId) : undefined;
  return room ? { room, from: PARTY.from, to: PARTY.to } : null;
}
