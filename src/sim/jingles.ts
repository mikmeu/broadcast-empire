// A jingle pack for a radio station (0.25.0, #581): a task of the station's audio engineer (see engineers.ts). It takes days that depend on their
// skill, and only the days they sit at their audio desk count. Done, every programme of the station airs fresher for a while (`jingleLift`, used by
// playerChannel in broadcast.ts), fading to nothing. The next pack can be made a year after the last was finished. It costs no money.

import { JINGLES, SHOW_JINGLES, TV_JINGLES } from '../config/balance';
import { getGenre } from '../config/genres';
import { channelSpecialization } from './broadcast';
import { formatDate } from './calendar';
import { saleOf } from './deals';
import { employeesWithDesk } from './office';
import { TASK_NAMES, taskDays } from './engineers';
import type { Channel, Employee, GameState, Id, Show } from './state';

/** The working days a jingle pack takes an engineer of a skill. */
export const jingleDays = (skill: number): number => taskDays('jingles', skill);

/** How much fresher a station's programmes air today (points of freshness): the lift of its last pack, fading in a straight line to nothing. */
export function jingleLift(state: GameState, channel: Channel): number {
  if (channel.jinglesOn == null) return 0;
  const age = state.day - channel.jinglesOn;
  return age < 0 || age >= JINGLES.fade ? 0 : JINGLES.lift * (1 - age / JINGLES.fade);
}

/** How much fresher a show airs today from its own jingles (0.25.0, #582): bigger on a station that specialises in music, fading in a straight line to nothing. */
export function showJingleLift(state: GameState, show: Show, channel: Channel): number {
  // A TV show's jingle has its own lift (`tvJingleLift`, #583).
  if (show.jingleOn == null || channel.medium !== 'radio') return 0;
  const age = state.day - show.jingleOn;
  if (age < 0 || age >= SHOW_JINGLES.fade) return 0;
  const size = channelSpecialization(state, channel) === 'Music' ? SHOW_JINGLES.musicLift : SHOW_JINGLES.lift;
  return size * (1 - age / SHOW_JINGLES.fade);
}

/** Why the engineer of a station can't make jingles for a show now, or null when they can. */
export function showJingleBlocker(state: GameState, showId: Id, channelId: Id): string | null {
  const channel = state.channels.find((c) => c.id === channelId);
  if (!channel) return 'That channel doesn’t exist.';
  const show = state.shows.find((s) => s.id === showId);
  if (!show) return 'That show doesn’t exist.';
  const genre = getGenre(show.genre);
  if (genre.medium !== 'radio' || channel.medium !== 'radio') return 'Only a radio show has jingles.';
  if (genre.kind === 'licensed') return 'A title from the library comes with its own jingles.';
  if (!channel.schedule.includes(showId)) return `“${show.name}” is not on ${channel.name}.`;
  const engineer = engineerOf(state, channel);
  if (!engineer) return 'Put an audio engineer on this station first.';
  if (engineer.task && engineer.task.kind !== 'promos') return `${engineer.name} is busy with a ${TASK_NAMES[engineer.task.kind].toLowerCase()}.`;
  if (show.jingleOn != null && state.day - show.jingleOn < SHOW_JINGLES.every) {
    return `Jingles were made for it ${formatDate(show.jingleOn)}: new ones can be made from ${formatDate(show.jingleOn + SHOW_JINGLES.every)}.`;
  }
  if (!employeesWithDesk(state).has(engineer.id)) return `${engineer.name} has no audio desk to work at.`;
  return null;
}

/** The engineer starts jingles for a show on their station. Call on a draft that `showJingleBlocker` allows. */
export function beginShowJingles(draft: GameState, showId: Id, channelId: Id): void {
  const channel = draft.channels.find((c) => c.id === channelId)!;
  const engineer = engineerOf(draft, channel)!;
  engineer.task = { kind: 'showJingles', channelId, showId, startedOn: draft.day, daysLeft: taskDays('showJingles', engineer.skill) };
}

/** The days a jingle for a TV show takes an engineer of a skill (0.25.0, #583). */
export const tvJingleDays = (skill: number): number => taskDays('tvJingle', skill);

/** The TV channel of yours a show is on the schedule of, if any. */
export const tvChannelOf = (state: GameState, showId: Id): Channel | undefined => state.channels.find((c) => c.medium === 'tv' && c.schedule.includes(showId));

/** How much fresher a TV show airs today from its jingle (0.25.0, #583): fading in a straight line to nothing over three years. */
export function tvJingleLift(state: GameState, show: Show): number {
  if (show.jingleOn == null || getGenre(show.genre).medium !== 'tv') return 0;
  const age = state.day - show.jingleOn;
  return age < 0 || age >= TV_JINGLES.fade ? 0 : TV_JINGLES.lift * (1 - age / TV_JINGLES.fade);
}

/** Why an engineer can't make a jingle for a TV show now, or null when they can. */
export function tvJingleBlocker(state: GameState, showId: Id, engineerId: Id): string | null {
  const show = state.shows.find((s) => s.id === showId);
  if (!show) return 'That show doesn’t exist.';
  const genre = getGenre(show.genre);
  if (genre.medium !== 'tv') return 'Only a TV show has a TV jingle.';
  if (genre.kind === 'licensed') return 'A title from the library comes with its own jingle.';
  if (!tvChannelOf(state, showId)) return `“${show.name}” is not on a TV channel of yours.`;
  if (saleOf(state, showId)) return `“${show.name}” is sold to a rival.`;
  if (show.jingleOn != null && state.day - show.jingleOn < TV_JINGLES.every) {
    return `A jingle was made for it ${formatDate(show.jingleOn)}: a new one can be made from ${formatDate(show.jingleOn + TV_JINGLES.every)}.`;
  }
  const engineer = state.employees.find((e) => e.id === engineerId && e.role === 'engineer');
  if (!engineer) return 'That audio engineer doesn’t exist.';
  if (engineer.task && engineer.task.kind !== 'promos') return `${engineer.name} is busy with a ${TASK_NAMES[engineer.task.kind].toLowerCase()}.`;
  if (!employeesWithDesk(state).has(engineer.id)) return `${engineer.name} has no audio desk to work at.`;
  return null;
}

/** The engineer starts a jingle for a TV show. Call on a draft that `tvJingleBlocker` allows. */
export function beginTvJingle(draft: GameState, showId: Id, engineerId: Id): void {
  const engineer = draft.employees.find((e) => e.id === engineerId)!;
  engineer.task = { kind: 'tvJingle', channelId: tvChannelOf(draft, showId)!.id, showId, startedOn: draft.day, daysLeft: tvJingleDays(engineer.skill) };
}

/** The engineer's jingle pack, if they are making one. */
export const jingleTask = (engineer: Employee) => (engineer.task?.kind === 'jingles' ? engineer.task : null);

/** The engineer of a radio station, if there is one. */
export const engineerOf = (state: GameState, channel: Channel): Employee | undefined =>
  channel.engineerId ? state.employees.find((e) => e.id === channel.engineerId && e.role === 'engineer') : undefined;

/** Why a station can't have a jingle pack made now, or null when it can. */
export function jingleBlocker(state: GameState, channelId: Id): string | null {
  const channel = state.channels.find((c) => c.id === channelId);
  if (!channel) return 'That channel doesn’t exist.';
  if (channel.medium !== 'radio') return 'Only a radio station has jingles.';
  const engineer = engineerOf(state, channel);
  if (!engineer) return 'Put an audio engineer on this station first.';
  if (jingleTask(engineer)) return `${engineer.name} is making a jingle pack already.`;
  if (engineer.task && engineer.task.kind !== 'promos') return `${engineer.name} is busy with a ${TASK_NAMES[engineer.task.kind].toLowerCase()}.`;
  if (channel.jinglesOn != null && state.day - channel.jinglesOn < JINGLES.every) {
    return `The last pack was made ${formatDate(channel.jinglesOn)}: a new one can be made from ${formatDate(channel.jinglesOn + JINGLES.every)}.`;
  }
  if (!employeesWithDesk(state).has(engineer.id)) return `${engineer.name} has no audio desk to work at.`;
  return null;
}

/** The engineer starts a jingle pack for their station. Call on a draft that `jingleBlocker` allows. */
export function beginJinglePack(draft: GameState, channelId: Id): void {
  const channel = draft.channels.find((c) => c.id === channelId)!;
  const engineer = engineerOf(draft, channel)!;
  engineer.task = { kind: 'jingles', channelId, startedOn: draft.day, daysLeft: jingleDays(engineer.skill) };
}
