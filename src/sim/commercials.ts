// Commercials for sponsors (0.25.0, #584): a sponsor that a salesperson on brands works on sometimes asks for a commercial. An audio engineer on a
// station makes it in a week (fewer days when better, see taskDays in engineers.ts), and the sponsor's relationship gains points. An engineer whose
// switch is on takes a request by themselves; with the switch off you accept it by hand. A request nobody takes in time lapses.

import { COMMERCIALS } from '../config/balance';
import { formatDate } from './calendar';
import { employeesWithDesk, type Desks } from './office';
import { Rng } from './rng';
import { activeBrands, relationOf } from './sales';
import { salesGrade, onBrands } from './staff';
import { stationOf, TASK_NAMES, taskDays } from './engineers';
import { addMessage, newId, type CommercialRequest, type Employee, type GameState, type Id } from './state';

/** Mixed into the state of the game's chance to start the stream the asking is drawn from, so the main stream's draws stay as they were. */
const COMMERCIAL_STREAM = 0x5eed_0584;

/** The working days a commercial takes an engineer of a skill. */
export const commercialDays = (skill: number): number => taskDays('commercial', skill);

/** The commercial an engineer is making, if any. */
export const commercialTask = (engineer: Employee) => (engineer.task?.kind === 'commercial' ? engineer.task : null);

/** The engineer making a commercial for a sponsor, if any. */
export const makerFor = (state: GameState, sponsor: string): Employee | undefined => state.employees.find((e) => e.role === 'engineer' && commercialTask(e)?.sponsor === sponsor);

/** The open request of a sponsor, if any. */
export const requestOf = (state: GameState, sponsor: string) => state.commercialRequests.find((r) => r.sponsor === sponsor);

/** Why an audio engineer can't make a commercial now, or null when they can. */
export function engineerBlocker(state: GameState, engineer: Employee, desked: Desks = employeesWithDesk(state)): string | null {
  if (engineer.role !== 'engineer') return 'Only an audio engineer makes commercials.';
  if (!stationOf(state, engineer.id)) return `${engineer.name} is not on a radio station.`;
  if (engineer.task && engineer.task.kind !== 'promos') return `${engineer.name} is busy with a ${TASK_NAMES[engineer.task.kind].toLowerCase()}.`;
  if (!desked.has(engineer.id)) return `${engineer.name} has no audio desk to work at.`;
  return null;
}

/** The audio engineers who could make a commercial today, the most skilled first. */
export const freeEngineers = (state: GameState, desked: Desks = employeesWithDesk(state)): Employee[] =>
  state.employees.filter((e) => e.role === 'engineer' && engineerBlocker(state, e, desked) === null).sort((a, b) => b.skill - a.skill);

/** Why an open request can't be accepted now, or null when it can. */
export function commercialBlocker(state: GameState, requestId: Id): string | null {
  const request = state.commercialRequests.find((r) => r.id === requestId);
  if (!request) return 'That sponsor has not asked for a commercial, or the request has lapsed.';
  if (freeEngineers(state).length > 0) return null;
  const engineers = state.employees.filter((e) => e.role === 'engineer');
  if (engineers.length === 0) return 'Hire an audio engineer first.';
  return engineerBlocker(state, engineers[0]!) ?? 'No audio engineer is free.';
}

/** An engineer starts a commercial for a request, which is taken off the list. Call on a draft with an engineer `engineerBlocker` allows. */
export function beginCommercial(draft: GameState, request: CommercialRequest, engineer: Employee): void {
  const station = stationOf(draft, engineer.id)!;
  engineer.task = { kind: 'commercial', channelId: station.id, sponsor: request.sponsor, startedOn: draft.day, daysLeft: commercialDays(engineer.skill) };
  draft.commercialRequests = draft.commercialRequests.filter((r) => r.id !== request.id);
}

/** Each Monday: a sponsor that someone at a desk works on in brands may ask for a commercial, if you have an audio engineer to make it. */
export function askForCommercials(draft: GameState, rng: Rng, desked: Desks): void {
  if (!draft.employees.some((e) => e.role === 'engineer')) return;
  const side = new Rng((rng.state ^ COMMERCIAL_STREAM) >>> 0);
  for (const holder of draft.employees.filter((e) => onBrands(e) && desked.has(e.id))) {
    for (const sponsor of activeBrands(holder, salesGrade(draft, holder, desked))) {
      if (requestOf(draft, sponsor) || makerFor(draft, sponsor)) continue;
      const last = relationOf(draft, sponsor).commercialOn;
      if (last != null && draft.day - last < COMMERCIALS.every) continue;
      if (side.next() >= COMMERCIALS.askChance) continue;
      draft.commercialRequests.push({ id: newId(draft, 'cr'), sponsor, askedOn: draft.day, expiresOn: draft.day + COMMERCIALS.waitDays });
      addMessage(draft, 'info', `${sponsor} would like a commercial. An audio engineer can make it: ${holder.name} is working the relationship.`, 'routine', 'sales', undefined, undefined, true);
    }
  }
}

/** Daily: an engineer with the switch on takes each open request (the most skilled free one); a request nobody took in time lapses. */
export function takeCommercials(draft: GameState, desked: Desks): void {
  for (const request of [...draft.commercialRequests]) {
    const taker = freeEngineers(draft, desked).find((e) => e.commercials);
    if (taker) beginCommercial(draft, request, taker);
    else if (draft.day >= request.expiresOn) {
      draft.commercialRequests = draft.commercialRequests.filter((r) => r.id !== request.id);
      addMessage(draft, 'info', `${request.sponsor} didn’t get its commercial: nobody made it by ${formatDate(request.expiresOn)}.`, 'routine', 'sales');
    }
  }
}
