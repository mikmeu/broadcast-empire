// Meetings and strikes (0.15.0): what a team's morale comes to when it is
// looked after, and when it is not. The rest of morale is in upkeep.ts. The
// production staff of a channel meet with its channel manager (0.17.0).

import { BRAINSTORM, MEETINGS, STRIKES } from '../config/balance';
import { hasSwappableSegments } from '../config/genres';
import { SEATS_PER_MEETING_TABLE } from '../config/office';
import { roomBoost, roomBoostAmount } from './boosts';
import { formatDate } from './calendar';
import { isLicensed } from './content';
import { formatEuro } from './commands/core';
import { spend } from './economy';
import { isUnlocked, lockedReason } from './unlocks';
import { employeesWithDesk, isFurnished, type Desks } from './office';
import { fromChannel, type From } from './inbox';
import { minutesOf, type MinutesFacts } from './minutes';
import { managerOf } from './staff';
import { addMessage, type Channel, type Employee, type GameState, type Id, type Meeting, type RentedRoom, type Show, type TeamId } from './state';
import { TEAMS, TEAM_IDS, brainstormOn, brainstormRuns, channelMembers, departmentMembers, isStriking, teamMembers } from './teams';

// --- Meetings ---

/** People who sit at the tables of a meeting room. */
export const meetingSeats = (room: RentedRoom) => room.furniture.filter((f) => f.type === 'meetingTable').length * SEATS_PER_MEETING_TABLE;

/** Whether a meeting room has a flip chart (0.16.0), which makes its meetings lift morale DECOR.flipChart more. */
export const hasFlipChart = (room: RentedRoom) => roomBoost(room, 'meetingMorale') !== undefined;

/** The meeting rooms that have a table, the largest first, and of the same size one with a flip chart first. */
export const meetingRooms = (state: GameState) =>
  state.rooms.filter((r) => r.type === 'meetingRoom' && isFurnished(r)).sort((a, b) => meetingSeats(b) - meetingSeats(a) || Number(hasFlipChart(b)) - Number(hasFlipChart(a)));

/** Who calls a team's meetings, at a desk: the manager of its department. */
export function meetingLeader(state: GameState, team: TeamId, desked: Desks = employeesWithDesk(state)): Employee | undefined {
  const { ledBy } = TEAMS[team];
  return ledBy === null ? undefined : managerOf(state, ledBy, desked);
}

/** The day a team may meet again. */
export const nextMeeting = (state: GameState, team: TeamId): number => nextAfter(state, state.meetings[team]);

const nextAfter = (state: GameState, meeting: Meeting | undefined) => (meeting?.on == null ? state.day : meeting.on + MEETINGS.every);

/** The meeting rooms no meeting or brainstorm sits in today (#602), the largest first: each meeting and each brainstorm takes one. */
export function freeMeetingRooms(state: GameState): RentedRoom[] {
  const taken = new Set(meetingRoomsToday(state).map((m) => m.room?.roomId));
  return meetingRooms(state).filter((r) => !taken.has(r.roomId));
}

/** The room a meeting called today gets (#602): the one chosen if it is free, else the largest free one. Undefined when every room is taken. */
export function roomFor(state: GameState, chosen?: Id): RentedRoom | undefined {
  const free = freeMeetingRooms(state);
  return free.find((r) => r.roomId === chosen) ?? free[0];
}

/** What a meeting of so many people would be today (#602): the room it gets, how many of them stand, the lift and the share of the work done. */
export interface MeetingPlan {
  room: RentedRoom;
  seats: number;
  standing: number;
  lift: number;
  work: number;
}

/**
 * The room, lift and work of a meeting of so many people today. Each person with a seat adds MEETINGS.morale, each who stands costs MEETINGS.standing,
 * and the lift is the average of the team, never below nothing. Each person standing also costs MEETINGS.standingWork of a day's work.
 */
export function planMeeting(state: GameState, people: number, chosen?: Id): MeetingPlan | null {
  const room = roomFor(state, chosen);
  if (!room || people === 0) return null;
  const seats = meetingSeats(room);
  const standing = Math.max(0, people - seats);
  const seated = people - standing;
  const each = MEETINGS.morale * (1 + roomBoostAmount(room, 'meetingMorale'));
  const lift = Math.max(0, Math.round(((seated * each - standing * MEETINGS.standing) / people) * 10) / 10);
  return { room, seats, standing, lift, work: MEETINGS.workOnTheDay - (MEETINGS.standingWork * standing) / people };
}

/** The morale a meeting today would lift the team by: those of the team who meet with their department manager. */
export const meetingLiftToday = (state: GameState, team: TeamId): number => teamPlan(state, team)?.lift ?? 0;

/** The meeting a team's call today would be: the room it chose, or the largest free one. */
export const teamPlan = (state: GameState, team: TeamId): MeetingPlan | null => planMeeting(state, departmentMembers(state, team).length, state.meetings[team]?.roomChoice);

/** As `teamPlan`, for a channel's production team. */
export const channelPlan = (state: GameState, channelId: Id): MeetingPlan | null => planMeeting(state, channelMembers(state, channelId).length, state.channelMeetings[channelId]?.roomChoice);

/** Why a team can't meet today, or null if it can. */
export function meetingBlocker(state: GameState, team: TeamId, desked: Desks = employeesWithDesk(state)): string | null {
  const { ledBy, inText } = TEAMS[team];
  if (ledBy === null) return `There are no meetings for ${inText}.`;
  if (teamMembers(state, team).length === 0) return `There is nobody in ${inText} yet.`;
  if (departmentMembers(state, team).length === 0) return 'Everyone in production meets with their channel manager.';
  const blocked = roomBlocker(state, state.meetings[team], team, inText);
  if (blocked) return blocked;
  if (!meetingLeader(state, team, desked)) return `A meeting of ${inText} is called by its manager, at a desk: hire one first.`;
  return null;
}

/** Why a meeting can't be held today, for a strike, the last meeting or the meeting rooms, or null. */
function roomBlocker(state: GameState, meeting: Meeting | undefined, team: TeamId, inText: string): string | null {
  if (isStriking(state, team)) return `${capital(TEAMS[team].inText)} are on strike.`;
  if (meeting?.on === state.day) return `${capital(inText)} met today.`;
  if (nextAfter(state, meeting) > state.day) return `${capital(inText)} met on ${formatDate(meeting!.on!)}: the next meeting can be on ${formatDate(nextAfter(state, meeting))}.`;
  if (meetingRooms(state).length === 0) return 'Build a meeting room and put a meeting table in it first.';
  if (freeMeetingRooms(state).length === 0) return 'Every meeting room is taken today.';
  return null;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A team meets today: it is happier for a month, and gets less done today. Call on a draft that `meetingBlocker` allows. */
export function holdMeeting(draft: GameState, team: TeamId): void {
  const plan = teamPlan(draft, team);
  const previous = draft.meetings[team];
  const facts = minutesFacts(draft, { team }, TEAMS[team].inText, meetingLeader(draft, team), departmentMembers(draft, team), previous?.monthly ?? false, plan);
  draft.meetings[team] = held(previous, draft.day, plan);
  if (facts && draft.meetings[team]!.minutes) sendMinutes(draft, facts, TEAMS[team].ledBy!);
}

/** The record of a meeting held today, keeping what its team chose. */
const held = (previous: Meeting | undefined, day: number, plan: MeetingPlan | null): Meeting => ({
  on: day,
  lift: plan?.lift ?? 0,
  work: plan?.work ?? MEETINGS.workOnTheDay,
  monthly: previous?.monthly ?? false,
  minutes: previous?.minutes ?? true,
  room: plan?.room.roomId,
  ...(previous?.roomChoice ? { roomChoice: previous.roomChoice } : {}),
});

/** What the minutes of a meeting held today in the room it gets need (call before the meeting is recorded), or null if there is no room or no leader. */
function minutesFacts(state: GameState, of: MinutesFacts['of'], inText: string, leader: Employee | undefined, members: Employee[], monthly: boolean, plan: MeetingPlan | null): MinutesFacts | null {
  const room = plan?.room;
  if (!room || !leader) return null;
  return {
    of,
    inText,
    leader,
    members,
    room: { name: room.name, seats: meetingSeats(room), flipChart: hasFlipChart(room), cleanliness: room.cleanliness },
    next: monthly ? state.day + MEETINGS.every : null,
  };
}

/** The leader's minutes to the CEO: low priority, so only in the inbox. */
const sendMinutes = (draft: GameState, facts: MinutesFacts, from: From) => addMessage(draft, 'info', minutesOf(draft, facts), 'routine', undefined, from, 'minutes');

// --- The meetings of a channel's production team (0.17.0) ---

/** In the middle of a sentence: “the production team of Coaxia FM”. */
export const channelTeamText = (channel: Pick<Channel, 'name'>) => `the production team of ${channel.name}`;

/** Who calls the meetings of a channel's production team: its channel manager, at a desk. */
export function channelMeetingLeader(state: GameState, channelId: Id, desked: Desks = employeesWithDesk(state)): Employee | undefined {
  const managerId = state.channels.find((c) => c.id === channelId)?.managerId;
  return managerId ? state.employees.find((e) => e.id === managerId && e.role === 'channelManager' && desked.has(e.id)) : undefined;
}

/** The day a channel's production team may meet again. */
export const nextChannelMeeting = (state: GameState, channelId: Id): number => nextAfter(state, state.channelMeetings[channelId]);

/** The morale a meeting today would lift a channel's production team by. */
export const channelMeetingLiftToday = (state: GameState, channelId: Id): number => channelPlan(state, channelId)?.lift ?? 0;

/** Why a channel's production team can't meet today, or null if it can. */
export function channelMeetingBlocker(state: GameState, channelId: Id, desked: Desks = employeesWithDesk(state)): string | null {
  const channel = state.channels.find((c) => c.id === channelId);
  if (!channel) return 'That channel doesn’t exist.';
  if (!channelMeetingLeader(state, channelId, desked)) return `A meeting of ${channelTeamText(channel)} is called by its channel manager, at a desk: give it one first.`;
  if (channelMembers(state, channelId).length === 0) return `Nobody in production works on the shows of ${channel.name} yet.`;
  return roomBlocker(state, state.channelMeetings[channelId], 'production', channelTeamText(channel));
}

/** A channel's production team meets today: happier for a month, less done today. Call on a draft that `channelMeetingBlocker` allows. */
export function holdChannelMeeting(draft: GameState, channelId: Id): void {
  const plan = channelPlan(draft, channelId);
  const previous = draft.channelMeetings[channelId];
  const channel = draft.channels.find((c) => c.id === channelId);
  const facts = channel && minutesFacts(draft, { channelId }, channelTeamText(channel), channelMeetingLeader(draft, channelId), channelMembers(draft, channelId), previous?.monthly ?? false, plan);
  draft.channelMeetings[channelId] = held(previous, draft.day, plan);
  if (facts && draft.channelMeetings[channelId]!.minutes) sendMinutes(draft, facts, fromChannel(channelId));
}

/** Calls the meetings that are held every month and are due, as far as there are rooms: the teams first, then the channels in their order. */
export function runMeetings(draft: GameState, desked: Desks): void {
  for (const team of TEAM_IDS) {
    if (draft.meetings[team]?.monthly && meetingBlocker(draft, team, desked) === null) holdMeeting(draft, team);
  }
  for (const channel of draft.channels) {
    if (draft.channelMeetings[channel.id]?.monthly && channelMeetingBlocker(draft, channel.id, desked) === null) holdChannelMeeting(draft, channel.id);
  }
}

// --- Brainstorms (0.21.0, #252) ---

/** The shows a brainstorm for a channel makes fresh: those you made yourself in its slots that have lost some freshness. Bought titles get fresh by resting; news and talk shows by swapping a segment (0.25.0, #717). */
export function brainstormShows(state: GameState, channelId: Id): Show[] {
  const channel = state.channels.find((c) => c.id === channelId);
  if (!channel) return [];
  const ids = new Set(channel.schedule);
  return state.shows.filter((s) => ids.has(s.id) && !isLicensed(s.genre) && !hasSwappableSegments(s.genre) && s.freshness < 1);
}

/** What a brainstorm for a channel costs: the consultant, and each show it makes fresh. */
export const brainstormCost = (state: GameState, channelId: Id): number => BRAINSTORM.consultant + BRAINSTORM.perShow * brainstormShows(state, channelId).length;

/** How many days a brainstorm for a channel takes: one for each show it covers, a week at most. */
export const brainstormDays = (state: GameState, channelId: Id): number => Math.min(BRAINSTORM.maxDays, brainstormShows(state, channelId).length);

/** The day a channel may have its next brainstorm: a month after the last started. */
export const nextBrainstorm = (state: GameState, channelId: Id): number => {
  const last = state.brainstorms[channelId];
  return last ? last.from + BRAINSTORM.every : state.day;
};

/** Why a brainstorm can't be held for a channel today, or null if it can. */
export function brainstormBlocker(state: GameState, channelId: Id): string | null {
  const channel = state.channels.find((c) => c.id === channelId);
  if (!channel) return 'That channel doesn’t exist.';
  if (!isUnlocked(state, 'brainstorms')) return lockedReason('brainstorms');
  if (brainstormRuns(state, channelId)) return `${channel.name} has a brainstorm until ${formatDate(state.brainstorms[channelId]!.until)}.`;
  if (nextBrainstorm(state, channelId) > state.day) return `${channel.name} had a brainstorm on ${formatDate(state.brainstorms[channelId]!.from)}: the next can be on ${formatDate(nextBrainstorm(state, channelId))}.`;
  if (brainstormShows(state, channelId).length === 0) return `None of the shows of ${channel.name} that you made needs freshening up.`;
  if (meetingRooms(state).length === 0) return 'Build a meeting room and put a meeting table in it first.';
  if (freeMeetingRooms(state).length === 0) return 'Every meeting room is taken today.';
  if (state.money < brainstormCost(state, channelId)) return `Not enough money (${formatEuro(brainstormCost(state, channelId))} needed).`;
  return null;
}

/**
 * A consultant starts a brainstorm for a channel (#601): it pays now, and the production team meets the consultant in a meeting room on each of its days,
 * with less of its work done. The shows are fresh again when it ends (`endBrainstorms`). Call on a draft that `brainstormBlocker` allows.
 */
export function holdBrainstorm(draft: GameState, channelId: Id): void {
  const channel = draft.channels.find((c) => c.id === channelId)!;
  const shows = brainstormShows(draft, channelId);
  const days = brainstormDays(draft, channelId);
  spend(draft, brainstormCost(draft, channelId), 'revamps');
  draft.brainstorms[channelId] = { from: draft.day, until: draft.day + days - 1, shows: shows.map((s) => s.id), done: false };
  addMessage(draft, 'info', `A consultant starts a brainstorm for ${channel.name}: ${days === 1 ? 'one day' : `${days} days`} in a meeting room, until ${formatDate(draft.day + days - 1)}.`);
}

/** A meeting or brainstorm held today, and the meeting room it sits in (undefined when every room is taken: a brainstorm skips the day). */
export interface MeetingToday {
  kind: 'team' | 'channel' | 'brainstorm';
  /** The team, or the channel. */
  id: Id;
  room: RentedRoom | undefined;
}

/**
 * Every meeting and brainstorm of today with its room (#638): the teams first, then the channels, then the brainstorms. A meeting sits in the room it was held in;
 * one held before rooms were remembered, and every brainstorm, takes the next room no other has today.
 */
export function meetingRoomsToday(state: GameState): MeetingToday[] {
  const rooms = meetingRooms(state);
  const held: Omit<MeetingToday, 'room'>[] = [
    ...TEAM_IDS.filter((id) => state.meetings[id]?.on === state.day).map((id) => ({ kind: 'team' as const, id })),
    ...state.channels.filter((c) => state.channelMeetings[c.id]?.on === state.day).map((c) => ({ kind: 'channel' as const, id: c.id })),
  ];
  const remembered = (m: Omit<MeetingToday, 'room'>) => (m.kind === 'team' ? state.meetings[m.id as TeamId] : state.channelMeetings[m.id])?.room;
  const taken = new Set(held.map(remembered).filter((id): id is Id => rooms.some((r) => r.roomId === id)));
  const free = () => rooms.find((r) => !taken.has(r.roomId));
  const placed = (m: Omit<MeetingToday, 'room'>): MeetingToday => {
    const room = rooms.find((r) => r.roomId === remembered(m)) ?? free();
    if (room) taken.add(room.roomId);
    return { ...m, room };
  };
  const brainstorms = state.channels.filter((c) => brainstormOn(state, c.id)).map((c) => ({ kind: 'brainstorm' as const, id: c.id }));
  return [...held, ...brainstorms].map(placed);
}

/** The meeting room a team's meeting, a channel's meeting or a channel's brainstorm sits in today, or undefined when it is not held or has no room. */
export const meetingRoomOf = (state: GameState, kind: MeetingToday['kind'], id: Id): RentedRoom | undefined => meetingRoomsToday(state).find((m) => m.kind === kind && m.id === id)?.room;

/** The meeting room a channel's brainstorm sits in today. Undefined when the brainstorm is not on, or when every room is taken (it skips the day). */
export const brainstormRoom = (state: GameState, channelId: Id): RentedRoom | undefined => meetingRoomOf(state, 'brainstorm', channelId);

/** The day after a brainstorm's last: the shows it covers that are still on the channel are fresh again. */
export function endBrainstorms(draft: GameState): void {
  for (const [channelId, brainstorm] of Object.entries(draft.brainstorms)) {
    if (!brainstorm || brainstorm.done || draft.day <= brainstorm.until) continue;
    brainstorm.done = true;
    const channel = draft.channels.find((c) => c.id === channelId);
    if (!channel) continue;
    const onChannel = new Set(channel.schedule);
    const fresh = draft.shows.filter((s) => brainstorm.shows.includes(s.id) && onChannel.has(s.id));
    for (const show of fresh) show.freshness = 1;
    addMessage(draft, 'good', `The brainstorm for ${channel.name} is over: ${fresh.length === 1 ? '1 show is' : `${fresh.length} shows are`} fresh again.`);
  }
}

// --- Strikes ---

/** A team's average morale, or null for a team with nobody in it. */
export function teamMorale(state: GameState, team: TeamId): number | null {
  const members = teamMembers(state, team);
  return members.length === 0 ? null : members.reduce((sum, e) => sum + e.morale, 0) / members.length;
}

/** The day a team that threatened to strike walks out, if its morale is still low then. */
export const strikeDay = (warnedOn: number) => warnedOn + STRIKES.strikeAfter;

/** What it costs to end a strike at once: a bonus for each striker. */
export const strikeBonus = (state: GameState, team: TeamId) =>
  Math.round(teamMembers(state, team).reduce((sum, e) => sum + e.salary * STRIKES.bonusMonths, 0) / 100) * 100;

/** A strike is over: the team comes back, a little happier for having been heard. */
function endOf(draft: GameState, team: TeamId): void {
  delete draft.unrest[team];
  for (const e of teamMembers(draft, team)) e.morale = Math.min(100, e.morale + STRIKES.moraleAfter);
}

/** Ends a strike at once by paying the strikers a bonus. Call on a draft. Returns an error, or null. */
export function payStrikeBonus(draft: GameState, team: TeamId): string | null {
  if (!isStriking(draft, team)) return `${capital(TEAMS[team].inText)} are not on strike.`;
  const cost = strikeBonus(draft, team);
  if (draft.money < cost) return `Not enough money (€${cost.toLocaleString('en-IE')} needed).`;
  spend(draft, cost, 'salaries');
  endOf(draft, team);
  addMessage(draft, 'good', `${capital(TEAMS[team].inText)} took the bonus and are back at work.`, undefined, 'staff');
  return null;
}

/**
 * Daily, after morale has moved: a team whose morale stays low first
 * threatens to strike and then walks out, unless its morale recovers in time.
 * A strike ends by itself after STRIKES.days.
 */
export function runUnrest(draft: GameState): void {
  for (const team of TEAM_IDS) {
    const { inText } = TEAMS[team];
    const unrest = draft.unrest[team];
    if (unrest?.strikeUntil != null) {
      if (draft.day + 1 < unrest.strikeUntil) continue;
      endOf(draft, team);
      addMessage(draft, 'good', `The strike is over: ${inText} are back at work tomorrow.`, undefined, 'staff');
      continue;
    }
    const morale = teamMorale(draft, team);
    if (morale === null || morale >= STRIKES.recover) {
      if (unrest?.warnedOn != null) addMessage(draft, 'good', `The threat of a strike is off: ${inText} are happier again.`, undefined, 'staff');
      delete draft.unrest[team];
      continue;
    }
    if (morale >= STRIKES.below) continue;
    if (!unrest) {
      draft.unrest[team] = { since: draft.day, warnedOn: null, strikeUntil: null };
      continue;
    }
    if (unrest.warnedOn === null && draft.day - unrest.since >= STRIKES.warnAfter) {
      unrest.warnedOn = draft.day;
      addMessage(
        draft,
        'warning',
        `${capital(inText)} threaten to strike: their morale is ${Math.round(morale)}. If it is still under ${STRIKES.below} on ${formatDate(strikeDay(draft.day))}, they walk out for ${STRIKES.days} days.`,
        undefined,
        'staff',
      );
    } else if (unrest.warnedOn !== null && draft.day >= strikeDay(unrest.warnedOn)) {
      unrest.strikeUntil = draft.day + 1 + STRIKES.days;
      addMessage(draft, 'danger', `${capital(inText)} are on strike until ${formatDate(unrest.strikeUntil)}. Nothing they do gets done; a bonus ends it at once.`, undefined, 'staff');
    }
  }
}
