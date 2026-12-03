// Events the player stages on a channel (a concert, a gala, a telethon): a
// large one-off expense that buys reputation and fame for a while, and prestige for good.
// An event is held at a venue (0.22.0, #404): one of three outside, which charge rent, or the player's own event
// hall, which doesn't and needs a technician on the staff. The host the player picks gets the fame.

import { EVENT_COSTS, OWN_EVENTS, OWN_EVENT_LIMITS, type OwnEventKind } from '../config/balance';
import { ROOM_TYPE_NAMES } from '../config/office';
import { VENUES, VENUE_SIZES, hallSize, venueFits, type VenueSize } from '../config/venues';
import { formatDate, toCalendarDate, toDay } from './calendar';
import { channelOffAirReason, channelRegions } from './broadcast';
import { letOf } from './deals';
import { isStudioReady } from './office';
import { notWorking } from './teams';
import type { Channel, Employee, GameState, Id, OwnEvent, OwnEventCost, RentedRoom } from './state';

/** A venue is 'small', 'medium' or 'large' (outside, with rent), or the room id of an event hall of the company. */
export type EventVenue = string;

export const isOutside = (venue: EventVenue): venue is VenueSize => (VENUE_SIZES as readonly string[]).includes(venue);

/** What an event costs, in its parts. */
export type EventCost = OwnEventCost;

/** The event halls of the company, in the order of the building. */
export const eventHalls = (state: GameState): RentedRoom[] => state.rooms.filter((r) => r.type === 'eventHall');

/** How many blocks of audience seating a hall has. */
export const hallSeating = (room: RentedRoom): number => room.furniture.filter((f) => f.type === 'audienceSeating').length;

/** The size of a venue: the outside one it is, or the event hall by its seats. Null for a room that is no event hall. */
export function venueSize(state: GameState, venue: EventVenue): VenueSize | null {
  if (isOutside(venue)) return venue;
  const room = eventHalls(state).find((r) => r.roomId === venue);
  return room ? hallSize(hallSeating(room)) : null;
}

/** The name of a venue, for the headline and the window. */
export function venueName(state: GameState, venue: EventVenue): string {
  if (isOutside(venue)) return VENUES[venue].name;
  return state.rooms.find((r) => r.roomId === venue)?.name ?? 'an event hall';
}

/** The month of salary a host is paid for fronting an event. */
export const hostFee = (host: Employee | undefined): number => (host ? host.salary * EVENT_COSTS.hostMonths : 0);

/** What an event costs: the rent (outside only), the catering and the host's fee. A venue that doesn't exist costs the outside price. */
export function ownEventCost(state: GameState, channel: Channel, kind: OwnEventKind, venue: EventVenue, hostId: Id | null): EventCost {
  const full = OWN_EVENTS[kind].costPerRegion * channelRegions(state, channel.id).length;
  const outside = isOutside(venue);
  const rent = outside ? Math.round(full * EVENT_COSTS.rentShare) : 0;
  const catering = outside ? full - rent : Math.round(full * EVENT_COSTS.homeCatering);
  const host = hostFee(state.employees.find((e) => e.id === hostId));
  return { rent, catering, host, total: rent + catering + host };
}

export const ownEventPrestige = (state: GameState, channel: Channel, kind: OwnEventKind) =>
  OWN_EVENTS[kind].prestigePerRegion * channelRegions(state, channel.id).length;

const yearOf = (day: number) => toCalendarDate(day).year;
const monthOf = (day: number) => {
  const { year, month } = toCalendarDate(day);
  return year * 12 + month;
};

/** The events that count against the limit and the calendar: planned or held, not called off. */
const standing = (state: GameState) => state.ownEvents.filter((e) => e.status !== 'calledOff');

/** The planned events, the soonest first. */
export const plannedEvents = (state: GameState): OwnEvent[] => state.ownEvents.filter((e) => e.status === 'planned').sort((a, b) => a.day - b.day);

/** The events a channel plans or holds in a calendar year. */
export const ownEventsIn = (state: GameState, channelId: Id, year: number): OwnEvent[] => standing(state).filter((e) => e.channelId === channelId && yearOf(e.day) === year);

/** The first day an event can be planned for: `noticeDays` from today. */
export const firstEventDay = (state: GameState): number => state.day + OWN_EVENT_LIMITS.noticeDays;

/** The last day an event can be planned for: `monthsAhead` months from today. */
export function lastEventDay(state: GameState): number {
  const { year, month, dayOfMonth } = toCalendarDate(state.day);
  return toDay(year, month + OWN_EVENT_LIMITS.monthsAhead, dayOfMonth);
}

/** Why a hall can't hold an event on a day (today if none), or null: it must be ready, not let out that day, and have a technician on the staff. */
export function hallBlocker(state: GameState, room: RentedRoom, day: number = state.day): string | null {
  if (!isStudioReady(state, room)) return `${room.name} isn’t ready: its checklist is not complete.`;
  const deal = letOf(state, room.roomId);
  if (deal && day < deal.endDay) return day === state.day ? `${room.name} is let out.` : `${room.name} is let out until ${formatDate(deal.endDay)}.`;
  if (!state.employees.some((e) => e.role === 'technician' && !notWorking(state, e))) return `${room.name} needs a technician on the staff to run its control room.`;
  return null;
}

/** Why the channel can't plan this event at this venue, with this host, for this day, or null. */
export function ownEventBlocker(state: GameState, channel: Channel, kind: OwnEventKind, venue: EventVenue, hostId: Id | null, day: number): string | null {
  const offAir = channelOffAirReason(state, channel);
  if (offAir) return `${channel.name} is off the air (${offAir.toLowerCase()}).`;
  if (!Number.isInteger(day) || day < firstEventDay(state)) return `An event needs at least ${OWN_EVENT_LIMITS.noticeDays} days’ notice.`;
  if (day > lastEventDay(state)) return `An event can be planned up to ${OWN_EVENT_LIMITS.monthsAhead} months ahead.`;
  const year = yearOf(day);
  if (ownEventsIn(state, channel.id, year).length >= OWN_EVENT_LIMITS.perYear) return `${channel.name} has ${OWN_EVENT_LIMITS.perYear} events in ${year} already.`;
  if (standing(state).some((e) => e.channelId === channel.id && e.day === day)) return `${channel.name} has an event on ${formatDate(day)} already.`;
  const size = venueSize(state, venue);
  if (!size) return 'That venue doesn’t exist.';
  if (!venueFits(size, kind)) return `${venueName(state, venue)} is too small for a ${OWN_EVENTS[kind].name.toLowerCase()}.`;
  if (!isOutside(venue)) {
    const hall = hallBlocker(state, state.rooms.find((r) => r.roomId === venue)!, day);
    if (hall) return hall;
    const other = standing(state).find((e) => e.venue === venue && monthOf(e.day) === monthOf(day));
    if (other) return `${venueName(state, venue)} has an event in that month already (${formatDate(other.day)}).`;
  }
  if (hostId !== null) {
    if (!eventHosts(state, channel).some((e) => e.id === hostId)) return `That host has no show on ${channel.name}.`;
    if (standing(state).some((e) => e.hostId === hostId && e.day === day)) return 'That host has another event that day.';
  }
  const cost = ownEventCost(state, channel, kind, venue, hostId).total;
  if (state.money < cost) return `Not enough money (€${cost.toLocaleString('en-IE')} needed).`;
  return null;
}

/** Why a planned event could not go ahead on its day if it were today, or null: the channel, the venue and the hall are read again. The host is not: without one it goes ahead. */
export function eventStopper(state: GameState, event: OwnEvent): string | null {
  const channel = state.channels.find((c) => c.id === event.channelId);
  if (!channel) return `${event.channelName} has been closed.`;
  const offAir = channelOffAirReason(state, channel);
  if (offAir) return `${channel.name} is off the air (${offAir.toLowerCase()}).`;
  const size = venueSize(state, event.venue);
  if (!size) return `${event.venueName} is no longer there.`;
  if (!venueFits(size, event.kind)) return `${event.venueName} is too small now for a ${OWN_EVENTS[event.kind].name.toLowerCase()}.`;
  if (!isOutside(event.venue)) {
    const room = state.rooms.find((r) => r.roomId === event.venue)!;
    const hall = hallBlocker(state, room, event.day);
    if (hall) return hall;
  }
  return null;
}

/** The host of a planned event if they can front it: still there, not away, and with a show on the channel. */
export function eventHostFor(state: GameState, event: OwnEvent): Employee | null {
  const channel = state.channels.find((c) => c.id === event.channelId);
  const host = state.employees.find((e) => e.id === event.hostId);
  if (!channel || !host || notWorking(state, host) || !eventHosts(state, channel).some((e) => e.id === host.id)) return null;
  return host;
}

/** The hosts with a show on the channel's schedule, the most famous first: any of them can front an event. */
export function eventHosts(state: GameState, channel: Channel): Employee[] {
  const hostIds = channel.schedule.map((id) => state.shows.find((s) => s.id === id)?.hostId);
  return state.employees.filter((e) => hostIds.includes(e.id)).sort((a, b) => b.fame - a.fame || a.id.localeCompare(b.id));
}

/** The event held in an event hall today, evening included: the channel, its kind, its name and its host. Null on any other day. */
export function eventAt(state: GameState, roomId: string): { channel: Channel; kind: OwnEventKind; hostId: Id | null; name: string } | null {
  const event = state.ownEvents.find((e) => e.status === 'held' && e.day === state.day && e.venue === roomId);
  const channel = event && state.channels.find((c) => c.id === event.channelId);
  return event && channel ? { channel, kind: event.kind, hostId: event.hostId, name: event.name } : null;
}

/** What the window calls a hall: its name and its size. */
export const hallLabel = (room: RentedRoom): string => `${room.name} (${ROOM_TYPE_NAMES.eventHall.toLowerCase()}, ${hallSize(hallSeating(room))})`;
