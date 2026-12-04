// Boredom (0.24.0, #518, #560): someone who does the same work for two or three years gets bored, and it costs morale (see `bored` in upkeep.ts).
// New work (a new show, station, sales job, campaign or grade) starts the count again. A new TV screen or radio in the canteen eases it for a while.
// The day they get bored is drawn for each person from the day their work began, so nothing but `sameWorkSince` is saved.

import { BOREDOM } from '../config/balance';
import { lifeRng } from './life';
import type { Employee, GameState, Id } from './state';
import { canteenCoverage, canteenSeats } from './upkeep';

/** Whether this job has work that can change. */
export const canGetBored = (e: Pick<Employee, 'role'>): boolean => BOREDOM.roles.includes(e.role);

/** Starts the count again for these people: they have new work today. Someone who has no count (an old test person) or no such job is left alone. */
export function freshWork(state: Pick<GameState, 'day' | 'employees'>, ids: Iterable<Id>): void {
  const fresh = new Set(ids);
  for (const e of state.employees) if (fresh.has(e.id) && canGetBored(e)) e.sameWorkSince = state.day;
}

/** The day someone gets bored: 2 to 3 years after their work began, drawn from the day and their id. Undefined if they cannot get bored. */
export function boredStart(state: Pick<GameState, 'seed'>, e: Pick<Employee, 'id' | 'role' | 'sameWorkSince'>): number | undefined {
  if (e.sameWorkSince === undefined || !canGetBored(e)) return undefined;
  return e.sameWorkSince + BOREDOM.after + Math.floor(lifeRng({ seed: state.seed, day: e.sameWorkSince }, e.id, 'bored').next() * BOREDOM.spread);
}

/** What a canteen's newest TV screen or radio takes off boredom: BOREDOM.relief while it is new, as far as the canteens serve the staff. 0 to 1. */
export function boredomRelief(state: GameState): number {
  const fresh = state.rooms.some((r) => canteenSeats(r) > 0 && r.furniture.some((f) => (f.type === 'tvScreen' || f.type === 'radio') && state.day - f.boughtOn < BOREDOM.reliefDays));
  return fresh ? BOREDOM.relief * canteenCoverage(state) : 0;
}

/** Morale points someone loses to boredom: 0 before they get bored, then growing evenly to BOREDOM.max over a year, less with a new TV or radio in the canteen. */
export function boredom(state: GameState, e: Employee): number {
  const start = boredStart(state, e);
  if (start === undefined || state.day <= start) return 0;
  const grown = BOREDOM.max * Math.min(1, (state.day - start) / BOREDOM.grows);
  return grown * (1 - boredomRelief(state));
}
