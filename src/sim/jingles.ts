// A jingle pack for a radio station (0.25.0, #581): a task of the station's audio engineer (see engineers.ts). It takes days that depend on their
// skill, and only the days they sit at their audio desk count. Done, every programme of the station airs fresher for a while (`jingleLift`, used by
// playerChannel in broadcast.ts), fading to nothing. The next pack can be made a year after the last was finished. It costs no money.

import { JINGLES } from '../config/balance';
import { formatDate } from './calendar';
import { employeesWithDesk } from './office';
import { taskDays } from './engineers';
import type { Channel, Employee, GameState, Id } from './state';

/** The working days a jingle pack takes an engineer of a skill. */
export const jingleDays = (skill: number): number => taskDays('jingles', skill);

/** How much fresher a station's programmes air today (points of freshness): the lift of its last pack, fading in a straight line to nothing. */
export function jingleLift(state: GameState, channel: Channel): number {
  if (channel.jinglesOn == null) return 0;
  const age = state.day - channel.jinglesOn;
  return age < 0 || age >= JINGLES.fade ? 0 : JINGLES.lift * (1 - age / JINGLES.fade);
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
