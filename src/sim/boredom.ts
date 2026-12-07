// Boredom (0.24.0, #518, #560): someone who does the same work for two or three years gets bored, and it costs morale (see `bored` in upkeep.ts).
// New work (a new show, station, sales job, campaign or grade) starts the count again. A new TV screen or radio in the canteen eases it for a while.
// The day they get bored is drawn for each person from the day their work began, so nothing but `sameWorkSince` is saved.

import { BOREDOM, BOREOUT, DAYS_PER_YEAR, LIFE, PSYCHOLOGY } from '../config/balance';
import { formatDate } from './calendar';
import { lifeRng, retiresOn } from './life';
import { partyBoredRelief } from './party';
import { removeEmployee } from './staff';
import { addMessage, type Employee, type GameState, type Id } from './state';
import { isAway } from './teams';
import { canteenCoverage, canteenSeats } from './upkeep';

/** Whether this job has work that can change. */
export const canGetBored = (e: Pick<Employee, 'role'>): boolean => BOREDOM.roles.includes(e.role);

/** Starts the count again for these people: they have new work today, and a notice they handed in is taken back (0.24.0, #561). Someone who has no count (an old test person) or no such job is left alone. */
export function freshWork(state: GameState, ids: Iterable<Id>): void {
  const fresh = new Set(ids);
  for (const e of state.employees) {
    if (!fresh.has(e.id) || !canGetBored(e)) continue;
    e.sameWorkSince = state.day;
    takeBackNotice(state, e);
  }
}

/** Takes back a bored person's notice, with a message. Nothing happens for someone who has not handed one in. */
export function takeBackNotice(state: GameState, e: Employee): void {
  if (!e.quitting) return;
  e.quitting = null;
  addMessage(state, 'good', `${e.name} has new work and takes back their notice.`, undefined, 'staff', undefined, 'staffNews');
}

/** The day someone gets bored: 2 to 3 years after their work began, drawn from the day and their id. Undefined if they cannot get bored. */
export function boredStart(state: Pick<GameState, 'seed'>, e: Pick<Employee, 'id' | 'role' | 'sameWorkSince'>): number | undefined {
  if (e.sameWorkSince === undefined || !canGetBored(e)) return undefined;
  return e.sameWorkSince + BOREDOM.after + Math.floor(lifeRng({ seed: state.seed, day: e.sameWorkSince }, e.id, 'bored').next() * BOREDOM.spread);
}

/** What a canteen's newest TV screen or radio takes off boredom: BOREDOM.relief while it is new, as far as the canteens serve the staff. 0 to 1. */
export function boredomRelief(state: GameState): number {
  const fresh = state.rooms.some((r) => canteenSeats(r) > 0 && r.furniture.some((f) => (f.type === 'tvScreen' || f.type === 'flatScreen' || f.type === 'radio') && state.day - f.boughtOn < BOREDOM.reliefDays));
  return fresh ? BOREDOM.relief * canteenCoverage(state) : 0;
}

/** Morale points someone loses to boredom: 0 before they get bored, then growing evenly to BOREDOM.max over a year, less with a new TV or radio in the canteen. */
export function boredom(state: GameState, e: Employee): number {
  const start = boredStart(state, e);
  if (start === undefined || state.day <= start) return 0;
  const grown = BOREDOM.max * Math.min(1, (state.day - start) / BOREDOM.grows);
  // A visit to the psychologist halves it for a while, on top of the canteen's relief (0.25.0, #613), and so does the yearly party (#615).
  const visited = e.visitedOn !== undefined && state.day - e.visitedOn < PSYCHOLOGY.visitDays ? 1 - PSYCHOLOGY.visitRelief : 1;
  return grown * (1 - boredomRelief(state)) * visited * (1 - partyBoredRelief(state));
}

/** How bored someone is, from 0 to 1 (0.24.0, #561): what bore-out makes them ill by. */
export const boreOutShare = (state: GameState, e: Employee): number => boredom(state, e) / BOREDOM.max;

/** Whether someone has been bored for at least BOREOUT.after days. */
export function longBoreOut(state: GameState, e: Employee): boolean {
  const start = boredStart(state, e);
  return start !== undefined && state.day - start >= BOREOUT.after;
}

/**
 * Daily, after the life events (0.24.0, #561): whoever's notice has come leaves; whoever has been bored a long time at low morale may hand in
 * theirs. It is drawn from a stream of its own, so the sickness and leave draws stay what they were.
 */
export function runBoreOut(draft: GameState): void {
  for (const e of [...draft.employees]) {
    if (e.quitting && draft.day >= e.quitting.on) {
      removeEmployee(draft, e.id);
      addMessage(draft, 'danger', `${e.name} has left, bored of doing the same work. Their work needs someone new.`, undefined, 'staff', undefined, 'staffNews');
      continue;
    }
    if (e.quitting || e.leaving || e.contract?.held || isAway(draft, e) || !canGetBored(e)) continue;
    if (e.morale >= BOREOUT.below || !longBoreOut(draft, e)) continue;
    if (e.bornOn !== undefined && retiresOn(e.bornOn) - draft.day <= LIFE.retireNotice) continue;
    if (lifeRng(draft, e.id, 'quit').next() >= BOREOUT.perYear / DAYS_PER_YEAR) continue;
    e.quitting = { on: draft.day + BOREOUT.noticeDays };
    addMessage(draft, 'warning', `${e.name} is bored of their work and hands in their notice: they leave on ${formatDate(e.quitting.on)}. New work or a promotion keeps them.`, undefined, 'staff', undefined, 'staffNews');
  }
}
