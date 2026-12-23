// Events the player stages on a channel (a concert, a gala, a charity event): a
// large one-off expense that buys reputation and fame for a while, and prestige for good.
// An event is held at a venue (0.22.0, #404): one of three outside, which charge rent, or the player's own event
// hall, which doesn't and needs a technician on the staff. The host the player picks gets the fame.

import { EVENT_BROADCAST, EVENT_COSTS, EVENT_KINDS, OWN_EVENTS, OWN_EVENT_LIMITS, type OwnEventKind } from '../config/balance';
import { ROOM_TYPE_NAMES } from '../config/office';
import { VENUES, VENUE_SIZES, hallSize, venueFits, type VenueSize } from '../config/venues';
import { formatDate, toCalendarDate, toDay } from './calendar';
import { channelOffAirReason, channelRegions, channelSpecialization } from './broadcast';
import { letOf } from './deals';
import { employeesWithDesk, isStudioReady } from './office';
import { freeMarketers } from './marketing';
import { meetsGrade, SENIORITY_NAMES } from './grades';
import { campaignStart, monthsAfter, regularElection, snapElection } from './politics';
import { notWorking } from './teams';
import type { Channel, Employee, EventTeam, GameState, Id, OwnEvent, OwnEventCost, RentedRoom, Seniority } from './state';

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

/** The places of an event's team, the highest grade first. */
export const TEAM_PLACES: readonly Seniority[] = OWN_EVENT_LIMITS.team;

const GRADE_RANK: Record<Seniority, number> = { junior: 0, medior: 1, senior: 2 };
const rankOf = (e: Employee): number => GRADE_RANK[e.seniority ?? 'senior'];

/**
 * Fills the places of a team from marketers (#568): the senior place first, then the medior, then the junior. Each takes the lowest grade that
 * fits, and the most skilled within it, so a senior stays free for the place only a senior can fill. Places in `kept` are left as they are.
 * Returns the team and the places nobody could fill.
 */
export function eventTeam(pool: readonly Employee[], kept: EventTeam = { senior: null, medior: null, junior: null }): { team: EventTeam; missing: Seniority[] } {
  const team: EventTeam = { ...kept };
  const taken = new Set(Object.values(kept).filter((id): id is Id => !!id));
  const missing: Seniority[] = [];
  for (const place of TEAM_PLACES) {
    if (team[place]) continue;
    const fits = pool.filter((e) => !taken.has(e.id) && meetsGrade(e, place)).sort((a, b) => rankOf(a) - rankOf(b) || b.skill - a.skill || a.id.localeCompare(b.id));
    if (fits[0]) {
      team[place] = fits[0].id;
      taken.add(fits[0].id);
    } else missing.push(place);
  }
  return { team, missing };
}

/** The marketers with a desk, busy or not: who an event can be planned with, as the team is put together later. */
export function eventStaff(state: GameState): Employee[] {
  const desked = employeesWithDesk(state);
  return state.employees.filter((e) => e.role === 'marketing' && desked.has(e.id));
}

/** Whether a planned event's team is to be put together by `day`: it needs one, and is within `teamDays` of its own day. */
export const teamDue = (event: OwnEvent, day: number): boolean => event.team !== null && event.day - day <= OWN_EVENT_LIMITS.teamDays;

/** What a team's average skill does to an event's rewards (#568): 1 without a team. */
export function teamShare(state: GameState, event: OwnEvent): number {
  if (!event.team) return 1;
  const skills = Object.values(event.team).map((id) => state.employees.find((e) => e.id === id)?.skill ?? 0);
  const { low, high } = OWN_EVENT_LIMITS.teamShare;
  return low + ((high - low) * (skills.reduce((a, b) => a + b, 0) / skills.length)) / 100;
}

/** The places of a planned event's team nobody fills. */
export const emptyPlaces = (event: OwnEvent): Seniority[] => (event.team ? TEAM_PLACES.filter((p) => !event.team![p]) : []);

/** The month of salary a host is paid for fronting an event. */
export const hostFee = (host: Employee | undefined): number => (host ? host.salary * EVENT_COSTS.hostMonths : 0);

/** The kinds of event a channel can hold now (#536): by what it specialises in, and its medium if it specialises in nothing. */
export function eventKindsFor(state: GameState, channel: Channel): OwnEventKind[] {
  const group = channelSpecialization(state, channel);
  return (group && EVENT_KINDS.specialization[group]) || EVENT_KINDS.none[channel.medium];
}

/** The channels of the player's that an event of this channel can be broadcast on (#536): a Music channel on another TV channel, a News & Talk channel on one of the other medium; none for the rest. Off the air or not. */
export function broadcastChoices(state: GameState, channel: Channel): Channel[] {
  const group = channelSpecialization(state, channel);
  if (group === 'Music') return state.channels.filter((c) => c.id !== channel.id && c.medium === 'tv');
  if (group === 'News & Talk') return state.channels.filter((c) => c.medium !== channel.medium);
  return [];
}

/** What an event costs: the rent (outside only), the catering, the host's fee and the fee of a second channel. A venue that doesn't exist costs the outside price. */
export function ownEventCost(state: GameState, channel: Channel, kind: OwnEventKind, venue: EventVenue, hostId: Id | null, second: Channel | null = null): EventCost {
  const full = OWN_EVENTS[kind].costPerRegion * channelRegions(state, channel.id).length;
  const outside = isOutside(venue);
  const rent = outside ? Math.round(full * EVENT_COSTS.rentShare) : 0;
  const catering = outside ? full - rent : Math.round(full * EVENT_COSTS.homeCatering);
  const host = hostFee(state.employees.find((e) => e.id === hostId));
  const broadcast = second ? EVENT_BROADCAST.feePerRegion * channelRegions(state, second.id).length : 0;
  return { rent, catering, host, broadcast, total: rent + catering + host + broadcast };
}

/**
 * The days a political debate can be held, as the player knows them (#536): the month before polling day, polling day itself left out.
 * A snap election counts once it is announced; before that the regular one does. `nextElection` is not read, or the date would give away a snap election.
 */
export function debateWindow(state: GameState): { start: number; end: number } {
  const election = snapElection(state.politics, state.day) ?? regularElection(state.politics);
  return { start: monthsAfter(election, -1), end: election };
}

/** Why a political debate can't be held on a day, or null. `known` is what the player knows; otherwise the real campaign is read (a snap election may have moved it). */
export function debateBlocker(state: GameState, day: number, known = true): string | null {
  const { start, end } = known ? debateWindow(state) : { start: campaignStart(state.politics), end: state.politics.nextElection };
  if (day >= start && day < end) return null;
  return known ? `A political debate is held in the election campaign: ${formatDate(start)} to ${formatDate(end - 1)}.` : 'There is no election campaign on its day.';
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

/**
 * Why the marketers you picked can't be the team of an event on a day, or null (#793): each must be a marketer with a desk who fits the place, not
 * picked for another event whose last weeks overlap, and free of work that runs into these last weeks (a campaign past their start, or an account).
 */
export function eventPickBlocker(state: GameState, team: EventTeam, day: number): string | null {
  const desked = employeesWithDesk(state);
  const start = day - OWN_EVENT_LIMITS.teamDays;
  const picked = TEAM_PLACES.filter((place) => team[place]);
  const ids = picked.map((place) => team[place]!);
  if (new Set(ids).size !== ids.length) return 'One marketer can’t fill two places.';
  for (const place of picked) {
    const e = state.employees.find((x) => x.id === team[place]);
    if (!e || e.role !== 'marketing') return 'Pick marketers for the team.';
    if (!desked.has(e.id)) return `${e.name} has no desk.`;
    if (!meetsGrade(e, place)) return `${e.name} is not a ${place} marketer or better.`;
    const other = state.ownEvents.find((o) => o.status === 'planned' && o.team && Object.values(o.team).includes(e.id) && o.day - OWN_EVENT_LIMITS.teamDays <= day && start <= o.day);
    if (other) return `${e.name} is on the team of “${other.name}” from ${formatDate(other.day - OWN_EVENT_LIMITS.teamDays)} to ${formatDate(other.day)}.`;
    const campaign = state.campaigns.find((c) => c.team.includes(e.id) && c.endDay > start);
    if (campaign) return `${e.name} runs the campaign “${campaign.name}” until ${formatDate(campaign.endDay - 1)}, into the last ${OWN_EVENT_LIMITS.teamDays / 7} weeks before the event.`;
    if (state.channels.some((c) => c.social?.marketerId === e.id)) return `${e.name} runs a social media account, which has no end.`;
  }
  return null;
}

/** Why the channel can't plan this event at this venue, with this host, for this day, or null. */
export function ownEventBlocker(state: GameState, channel: Channel, kind: OwnEventKind, venue: EventVenue, hostId: Id | null, day: number, broadcastOn: Id | null = null, team: EventTeam | null = null): string | null {
  const offAir = channelOffAirReason(state, channel);
  if (offAir) return `${channel.name} is off the air (${offAir.toLowerCase()}).`;
  if (!eventKindsFor(state, channel).includes(kind)) return `${channel.name} can’t hold a ${OWN_EVENTS[kind].name.toLowerCase()}: ${kindsLine(state, channel)}.`;
  if (!Number.isInteger(day) || day < firstEventDay(state)) return `An event needs at least ${OWN_EVENT_LIMITS.noticeDays} days’ notice.`;
  if (day > lastEventDay(state)) return `An event can be planned up to ${OWN_EVENT_LIMITS.monthsAhead} months ahead.`;
  const year = yearOf(day);
  if (ownEventsIn(state, channel.id, year).length >= OWN_EVENT_LIMITS.perYear) return `${channel.name} has ${OWN_EVENT_LIMITS.perYear} events in ${year} already.`;
  if (standing(state).some((e) => e.channelId === channel.id && e.day === day)) return `${channel.name} has an event on ${formatDate(day)} already.`;
  if (kind === 'debate') {
    const debate = debateBlocker(state, day);
    if (debate) return debate;
  }
  const carrying = standing(state).some((e) => e.broadcastOn === channel.id && e.day === day);
  if (carrying) return `${channel.name} carries another channel’s event on ${formatDate(day)}.`;
  let second: Channel | null = null;
  if (broadcastOn !== null) {
    second = broadcastChoices(state, channel).find((c) => c.id === broadcastOn) ?? null;
    if (!second) return `${channel.name} can’t broadcast an event on that channel.`;
    const secondOff = channelOffAirReason(state, second);
    if (secondOff) return `${second.name} is off the air (${secondOff.toLowerCase()}).`;
    if (standing(state).some((e) => e.channelId === second!.id && e.day === day)) return `${second.name} has an event of its own on ${formatDate(day)}.`;
    if (standing(state).some((e) => e.broadcastOn === second!.id && e.day === day)) return `${second.name} carries another event on ${formatDate(day)}.`;
  }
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
  if (team) {
    const pick = eventPickBlocker(state, team, day);
    if (pick) return pick;
  }
  // The team is put together in the last weeks, so planning needs the marketers on the staff; if the day is within those weeks, they must be free now (#568).
  // The places you picked are kept (#793); the rest are filled from the others.
  const soon = day - state.day <= OWN_EVENT_LIMITS.teamDays;
  const { missing } = eventTeam(soon ? freeMarketers(state, employeesWithDesk(state), undefined, day) : eventStaff(state), team ?? undefined);
  if (missing.length > 0) return `An event needs a senior, a medior and a junior marketer with a desk${soon ? ' and free of other work' : ''}. You have no ${missing.map((g) => `${soon ? 'free ' : ''}${SENIORITY_NAMES[g].toLowerCase()}`).join(' or ')}. Promote or hire one on the Staff screen.`;
  const cost = ownEventCost(state, channel, kind, venue, hostId, second).total;
  if (state.money < cost) return `Not enough money (€${cost.toLocaleString('en-IE')} needed).`;
  return null;
}

/**
 * Why a planned event could not go ahead on its day if it were today, or null: the channel, the venue and the hall are read again, and a
 * debate against the real campaign. The host is not: without one it goes ahead. A warning ahead of the day passes `known`, so that it reads
 * only the election the player knows of, and does not give away a snap one.
 */
export function eventStopper(state: GameState, event: OwnEvent, known = false): string | null {
  const channel = state.channels.find((c) => c.id === event.channelId);
  if (!channel) return `${event.channelName} has been closed.`;
  const offAir = channelOffAirReason(state, channel);
  if (offAir) return `${channel.name} is off the air (${offAir.toLowerCase()}).`;
  if (event.kind === 'debate') {
    const debate = debateBlocker(state, event.day, known);
    if (debate) return `The election campaign is not on ${formatDate(event.day)}: polling day has moved.`;
  }
  const size = venueSize(state, event.venue);
  if (!size) return `${event.venueName} is no longer there.`;
  if (!venueFits(size, event.kind)) return `${event.venueName} is too small now for a ${OWN_EVENTS[event.kind].name.toLowerCase()}.`;
  if (!isOutside(event.venue)) {
    const room = state.rooms.find((r) => r.roomId === event.venue)!;
    const hall = hallBlocker(state, room, event.day);
    if (hall) return hall;
  }
  const short = emptyPlaces(event)[0];
  if (short) return `The team is short of a ${short} marketer.`;
  return null;
}

/** Why the second channel of an event can't carry it on the day, as what follows its name, or null (also null without one): “has been closed” or “is off the air (…)”. The event then goes on without it. */
export function broadcastStopper(state: GameState, event: OwnEvent): string | null {
  if (event.broadcastOn === null) return null;
  const second = state.channels.find((c) => c.id === event.broadcastOn);
  if (!second) return 'has been closed';
  const offAir = channelOffAirReason(state, second);
  return offAir ? `is off the air (${offAir.toLowerCase()})` : null;
}

/** The line that says what a channel can hold, for the window and for a kind it can't: “Music channel: concert, award show”. */
export function kindsLine(state: GameState, channel: Channel): string {
  const group = channelSpecialization(state, channel);
  const label = group ? `${group} channel` : `${channel.medium === 'tv' ? 'TV' : 'Radio'} channel with no specialisation`;
  return `${label}: ${eventKindsFor(state, channel).map((k) => OWN_EVENTS[k].name.toLowerCase()).join(', ')}`;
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
  return state.employees.filter((e) => hostIds.includes(e.id) && !e.contract?.held).sort((a, b) => b.fame - a.fame || a.id.localeCompare(b.id));
}

/**
 * The event the hall plays out in the calendar month of today (#537): planned or held, so one on the 20th is seen from the 1st, and not one
 * that is called off. Its kind, its own name and its host, who is null if they have left, are away or have no show on the channel any more.
 * Nothing while the hall is let out. A save with two events in a hall in a month shows the earlier.
 */
export function eventAt(state: GameState, roomId: string): { id: Id; kind: OwnEventKind; hostId: Id | null; name: string; day: number } | null {
  if (letOf(state, roomId)) return null;
  const month = monthOf(state.day);
  let event: OwnEvent | null = null;
  for (const e of state.ownEvents) if (e.status !== 'calledOff' && e.venue === roomId && monthOf(e.day) === month && (!event || e.day < event.day)) event = e;
  return event ? { id: event.id, kind: event.kind, hostId: eventHostFor(state, event)?.id ?? null, name: event.name, day: event.day } : null;
}

/** What the window calls a hall: its name and its size. */
export const hallLabel = (room: RentedRoom): string => `${room.name} (${ROOM_TYPE_NAMES.eventHall.toLowerCase()}, ${hallSize(hallSeating(room))})`;
