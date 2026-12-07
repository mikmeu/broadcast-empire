// What an audio engineer does with their days (0.25.0, #580). The one you put on a radio station has a task: it takes a number of days that
// depends on their skill. With no task they make promos and moods for their station, a day of work that builds up what the station is worth in
// appeal (see promosPromotion in marketing.ts). The standing freshness bump of #512 stays during any task (see engineerRota in broadcast.ts).

import { COMMERCIALS, ENGINEER_TASKS, PROMOS } from '../config/balance';
import type { Desks } from './office';
import { addRelationPoints } from './sales';
import { effectiveSkill } from './staff';
import { addMessage, type Channel, type Employee, type EngineerTask, type EngineerTaskKind, type GameState, type Id } from './state';
import { workFactor } from './upkeep';

/** How many days a task of a kind takes at a skill: the base days at skill 50, half of them at 100, twice at 25 or less; never under one. */
export function taskDays(kind: EngineerTaskKind, skill: number): number {
  const { days, baseSkill, slowestSkill } = ENGINEER_TASKS;
  return Math.max(1, Math.round((days[kind] * baseSkill) / Math.max(slowestSkill, skill)));
}

/** What a task is called in the interface. */
export const TASK_NAMES: Record<EngineerTaskKind, string> = { promos: 'Promos and moods', jingles: 'Jingle pack', showJingles: 'Show jingles', tvJingle: 'TV jingle', commercial: 'Commercial' };

/** The task an engineer is on: the one stored, or promos and moods for their station (one day, always) when they have none. Undefined for someone on no station. */
export function engineerTask(state: GameState, engineer: Employee): EngineerTask | undefined {
  if (engineer.task) return engineer.task;
  const channel = state.channels.find((c) => c.engineerId === engineer.id);
  return channel ? { kind: 'promos', channelId: channel.id, startedOn: state.day, daysLeft: ENGINEER_TASKS.days.promos } : undefined;
}

/** The radio station an engineer is put on, if any. */
export const stationOf = (state: GameState, engineerId: Id): Channel | undefined => state.channels.find((c) => c.engineerId === engineerId);

/** Daily: tasks run down and end; an engineer with no task, or on promos, builds their station's promos; a station without a working engineer loses them. */
export function runEngineers(draft: GameState, desked: Desks, digest = false): void {
  for (const channel of draft.channels) {
    if (channel.medium !== 'radio') continue;
    const engineer = draft.employees.find((e) => e.id === channel.engineerId && e.role === 'engineer');
    if (!engineer || !desked.has(engineer.id)) {
      if (channel.promos) channel.promos = channel.promos < 0.001 ? 0 : channel.promos * (1 - PROMOS.fadeRate);
      continue;
    }
    const task = engineer.task;
    if (task) workOnTask(draft, engineer, task, digest);
    // A task of another kind has the engineer's days; promos and moods are the work of one without.
    if (task && task.kind !== 'promos') continue;
    const current = channel.promos ?? 0;
    const target = (effectiveSkill(draft, engineer, desked) / 100) * workFactor(draft, engineer, desked);
    channel.promos = Math.min(1, Math.max(0, current + (target - current) * PROMOS.buildRate));
  }
  // An engineer on no station can still make a jingle for a TV show (0.25.0, #583); the ones on a station were counted above.
  for (const engineer of draft.employees) {
    if (engineer.role !== 'engineer' || engineer.task?.kind !== 'tvJingle' || !desked.has(engineer.id) || stationOf(draft, engineer.id)) continue;
    workOnTask(draft, engineer, engineer.task, digest);
  }
}

/** A day of a task: it runs down and, at its end, gives what it was for. */
function workOnTask(draft: GameState, engineer: Employee, task: EngineerTask, digest: boolean): void {
  task.daysLeft -= 1;
  if (task.daysLeft > 0) return;
  engineer.task = null;
  // A finished jingle pack (0.25.0, #581): the station's shows sound fresher from today.
  if (task.kind === 'jingles') {
    const channel = draft.channels.find((c) => c.id === task.channelId);
    if (channel) {
      channel.jinglesOn = draft.day;
      addMessage(draft, 'good', `${engineer.name} finished a jingle pack for ${channel.name}: its shows sound fresh for six months.`);
    }
  }
  // Jingles for one show (0.25.0, #582); a show cancelled meanwhile has nothing to mark.
  if (task.kind === 'showJingles') {
    const show = draft.shows.find((s) => s.id === task.showId);
    if (show) {
      show.jingleOn = draft.day;
      addMessage(draft, 'good', `${engineer.name} made jingles for “${show.name}”: it sounds fresher for a couple of weeks.`);
    }
  }
  // A commercial for a sponsor (0.25.0, #584): its relationship gains the points a salesperson would earn, and it won't ask again for a while.
  if (task.kind === 'commercial' && task.sponsor) {
    addRelationPoints(draft, task.sponsor, COMMERCIALS.points, digest);
    (draft.relations[task.sponsor] ??= { level: 1, points: 0 }).commercialOn = draft.day;
    addMessage(draft, 'good', `${engineer.name} finished a commercial for ${task.sponsor}: it thinks better of you.`);
  }
  // A jingle for a TV show (0.25.0, #583).
  if (task.kind === 'tvJingle') {
    const show = draft.shows.find((s) => s.id === task.showId);
    if (show) {
      show.jingleOn = draft.day;
      addMessage(draft, 'good', `${engineer.name} finished a jingle for “${show.name}”: it sounds fresher for three years.`);
    }
  }
}
