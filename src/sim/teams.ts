// The teams of the company (0.15.0): who meets together in a meeting room and
// who strikes together. The production staff of a channel whose manager is at
// a desk meet with that channel manager instead (0.17.0): see `channelCrews`.
// Besides types and config, only functions are imported (office.ts and
// broadcast.ts import this file), and they are called only inside functions.

import { MEETINGS } from '../config/balance';
import { employeesWithDesk, isFurnished } from './office';
import type { Department, Employee, GameState, Id, Meeting, Role, TeamId } from './state';

export interface Team {
  name: string;
  /** In the middle of a sentence: “the hosts”, “the sales team”. */
  inText: string;
  roles: readonly Role[];
  /** The department whose manager calls its meetings. Null for a team that does not meet (since 0.17.0 the hosts too). */
  ledBy: Department | null;
}

export const TEAMS: Record<TeamId, Team> = {
  hosts: { name: 'Hosts', inText: 'the hosts', roles: ['host'], ledBy: null },
  production: { name: 'Production', inText: 'the production team', roles: ['production', 'writer', 'editor', 'engineer', 'scheduler', 'reporter', 'journalist', 'meteorologist'], ledBy: 'production' },
  sales: { name: 'Sales', inText: 'the sales team', roles: ['sales'], ledBy: 'sales' },
  marketing: { name: 'Marketing', inText: 'the marketing team', roles: ['marketing'], ledBy: 'marketing' },
  research: { name: 'R&D', inText: 'the researchers', roles: ['researcher'], ledBy: 'research' },
  support: { name: 'Support staff', inText: 'the support staff', roles: ['cleaner', 'technician', 'maintenance', 'cook', 'clerk', 'guard', 'recruiter', 'lawyer', 'psychologist', 'callAgent'], ledBy: null },
};

export const TEAM_IDS = Object.keys(TEAMS) as TeamId[];

/** The team someone of a role belongs to; managers belong to none. */
export const teamOf = (role: Role): TeamId | null => TEAM_IDS.find((id) => TEAMS[id].roles.includes(role)) ?? null;

/** Everyone on a team. */
export const teamMembers = (state: Pick<GameState, 'employees'>, team: TeamId): Employee[] => state.employees.filter((e) => TEAMS[team].roles.includes(e.role));

/** Whether a team is on strike today. */
export const isStriking = (state: Pick<GameState, 'unrest' | 'day'>, team: TeamId) => {
  const until = state.unrest[team]?.strikeUntil;
  return until != null && state.day < until;
};

/** Whether someone is on strike today, with their team. */
export function onStrike(state: Pick<GameState, 'unrest' | 'day'>, employee: Pick<Employee, 'role'>): boolean {
  const team = teamOf(employee.role);
  return team !== null && isStriking(state, team);
}

/** Whether someone is away today, on leave or ill, with a temp or without (0.20.0, #174). Leave told ahead is not away yet. */
export const isAway = (state: Pick<GameState, 'day'>, employee: Pick<Employee, 'away'>): boolean => !!employee.away && state.day >= employee.away.from && state.day < employee.away.until;

/** Whether someone is away and nobody does their work: they have no temp. */
export const awayWithoutTemp = (state: Pick<GameState, 'day'>, employee: Pick<Employee, 'away'>): boolean => isAway(state, employee) && !employee.away!.temp;

/** Whether nobody does someone's work today: they are on strike, or away without a temp (0.20.0). A temp does the work of someone away. */
export const notWorking = (state: Pick<GameState, 'unrest' | 'day'>, employee: Pick<Employee, 'role' | 'away'>): boolean => onStrike(state, employee) || awayWithoutTemp(state, employee);

// --- The production team of a channel (0.17.0) ---

const crewCache = new WeakMap<object, { key: readonly unknown[]; crews: ReadonlyMap<Id, Id> }>();

/**
 * The production staff who meet with a channel manager, with the channel they
 * meet for, by the person's id. Someone belongs to a channel whose manager is
 * at a desk when they work on a show on its schedule: as its production staff,
 * or writer or video editor. On shows of more than one such channel, to the one
 * with most of their shows, the first channel on a tie. An audio engineer
 * belongs to the channel they are put on (0.24.0). Everyone else on the production team meets with
 * the manager of Production.
 *
 * Built once for a state (cached on its arrays), since the broadcast asks it
 * for everyone on every show.
 */
export function channelCrews(state: GameState): ReadonlyMap<Id, Id> {
  const key = [state.employees, state.shows, state.channels, state.rooms, state.lastDay] as const;
  const cached = crewCache.get(state.employees);
  if (cached && cached.key.every((part, i) => part === key[i])) return cached.crews;
  const crews = buildCrews(state);
  crewCache.set(state.employees, { key, crews });
  return crews;
}

function buildCrews(state: GameState): Map<Id, Id> {
  const crews = new Map<Id, Id>();
  if (!state.channels.some((c) => c.managerId !== null)) return crews;
  const desked = employeesWithDesk(state);
  const led = state.channels.filter((c) => c.managerId !== null && desked.has(c.managerId) && state.employees.some((e) => e.id === c.managerId && e.role === 'channelManager'));
  if (led.length === 0) return crews;
  const production = new Set(teamMembers(state, 'production').map((e) => e.id));
  const shows = new Map<Id, Map<Id, number>>();
  for (const channel of led) {
    for (const showId of new Set(channel.schedule)) {
      const show = showId ? state.shows.find((s) => s.id === showId) : undefined;
      if (!show) continue;
      for (const id of new Set([...show.staffIds, ...show.writerIds, ...show.editorIds])) {
        if (!production.has(id)) continue;
        const counts = shows.get(id) ?? new Map<Id, number>();
        counts.set(channel.id, (counts.get(channel.id) ?? 0) + 1);
        shows.set(id, counts);
      }
    }
  }
  for (const [id, counts] of shows) {
    // `led` keeps the order of the channels, and only more shows win: a tie goes to the first.
    let best: Id | null = null;
    for (const channel of led) if ((counts.get(channel.id) ?? 0) > (best ? counts.get(best)! : 0)) best = channel.id;
    if (best) crews.set(id, best);
  }
  // An audio engineer meets for their own station, even when it has no produced show yet (0.24.0, #512).
  for (const channel of led) {
    const engineer = channel.engineerId ? state.employees.find((e) => e.id === channel.engineerId && e.role === 'engineer') : undefined;
    if (engineer && production.has(engineer.id)) crews.set(engineer.id, channel.id);
  }
  return crews;
}

/** The channel someone meets for, or null if they meet with their team (or not at all). */
export function crewOf(state: GameState, employee: Pick<Employee, 'id' | 'role'>): Id | null {
  return teamOf(employee.role) === 'production' ? (channelCrews(state).get(employee.id) ?? null) : null;
}

/** The production staff who meet with a channel's manager. */
export const channelMembers = (state: GameState, channelId: Id): Employee[] => {
  const crews = channelCrews(state);
  return state.employees.filter((e) => crews.get(e.id) === channelId);
};

/** The people on a team who meet with its department manager: on the production team, those who meet with no channel manager. */
export const departmentMembers = (state: GameState, team: TeamId): Employee[] => {
  if (team !== 'production') return teamMembers(state, team);
  const crews = channelCrews(state);
  return teamMembers(state, team).filter((e) => !crews.has(e.id));
};

// --- Meetings ---

/** Whether a channel's brainstorm (0.25.0, #601) is on its days today, whether or not there is a room for it. */
export const brainstormRuns = (state: Pick<GameState, 'brainstorms' | 'day'>, channelId: Id): boolean => {
  const b = state.brainstorms[channelId];
  return !!b && !b.done && state.day >= b.from && state.day <= b.until;
};

/** Whether a channel's brainstorm sits in a meeting room today: one of its days, and a meeting room to sit in (a day without one is skipped). */
export const brainstormOn = (state: GameState, channelId: Id): boolean =>
  brainstormRuns(state, channelId) && state.rooms.some((r) => r.type === 'meetingRoom' && isFurnished(r));

/** Whether any channel's production team sits in a meeting today. */
const channelMeetingToday = (state: GameState) =>
  Object.values(state.channelMeetings).some((m) => m?.on === state.day) || Object.keys(state.brainstorms).some((id) => brainstormOn(state, id));

/** The meeting someone sits in: their channel's, or their team's. */
function meetingOf(state: GameState, employee: Pick<Employee, 'id' | 'role'>, team: TeamId): Meeting | undefined {
  const channel = team === 'production' ? crewOf(state, employee) : null;
  return channel ? state.channelMeetings[channel] : state.meetings[team];
}

/** Whether someone's team, or their channel's production team, sits in a meeting today: they get only part of their work done (MEETINGS.workOnTheDay). */
export function inMeeting(state: GameState, employee: Pick<Employee, 'id' | 'role'>): boolean {
  const team = teamOf(employee.role);
  if (team === null) return false;
  // Most days nobody meets: then there is no need to ask who meets with whom.
  if (state.meetings[team]?.on !== state.day && !(team === 'production' && channelMeetingToday(state))) return false;
  if (meetingOf(state, employee, team)?.on === state.day) return true;
  // A brainstorm (0.21.0, #252) keeps a channel's production team from its work for half a day too, on each of its days (0.25.0).
  const channel = team === 'production' ? crewOf(state, employee) : null;
  return channel !== null && brainstormOn(state, channel);
}

/** What someone gets done today against a normal day: less on the day of their meeting. */
export function meetingFactor(state: GameState, employee: Pick<Employee, 'id' | 'role'>): number {
  if (!inMeeting(state, employee)) return 1;
  const team = teamOf(employee.role);
  const meeting = team === null ? undefined : meetingOf(state, employee, team);
  // A brainstorm has no record of its own: the production team gets the usual share. A meeting held in a room too small gets less (#602).
  return meeting?.on === state.day ? meeting.work ?? MEETINGS.workOnTheDay : MEETINGS.workOnTheDay;
}

/** The morale a meeting lifts by on a day: its lift, while it lasts. */
export const liftOf = (meeting: Meeting | undefined, day: number): number => (meeting?.on != null && day - meeting.on < MEETINGS.lasts ? meeting.lift : 0);

/** The morale someone gains from their last meeting, while it lasts. */
export function meetingLift(state: GameState, employee: Pick<Employee, 'id' | 'role'>): number {
  const team = teamOf(employee.role);
  if (team === null) return 0;
  return liftOf(meetingOf(state, employee, team), state.day);
}
