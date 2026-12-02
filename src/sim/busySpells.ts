// Busy spells of the gift shop (0.24.0, #524): the days when fans want more. From Black Friday to Christmas Day, and on the day of an event
// in your own event hall and the day after. All of it is worked out from the date and the saved `Channel.lastEvent`: nothing is saved.
// This file reads the state directly and does not import ownEvents.ts (which imports broadcast.ts and deals.ts): that would be a cycle.

import { BUSY } from '../config/balance';
import { toCalendarDate, toDay } from './calendar';
import type { GameState } from './state';

/** The game day of Black Friday of a year: the day after the fourth Thursday of November (23–29 November). */
export function blackFriday(year: number): number {
  const first = toCalendarDate(toDay(year, 11, 1)).weekday;
  const thursday = 1 + ((4 - first + 7) % 7) + 21;
  return toDay(year, 11, thursday + 1);
}

/** The game day of Christmas Day of a year. */
export const christmasDay = (year: number): number => toDay(year, 12, 25);

/** Whether a day is from Black Friday to Christmas Day, both included. */
export function christmasSpell(day: number): boolean {
  const { year, month } = toCalendarDate(day);
  return month >= 11 && day >= blackFriday(year) && day <= christmasDay(year);
}

/** Days since the latest event in one of your event halls if it was today (0) or yesterday (1), else null (an outside venue, or a hall you no longer have, does not count). */
export function hallEventAge(state: GameState): number | null {
  let age: number | null = null;
  for (const c of state.channels) {
    const last = c.lastEvent;
    if (!last || last.day > state.day || last.day <= state.day - BUSY.eventDays) continue;
    if (!state.rooms.some((r) => r.type === 'eventHall' && r.roomId === last.venue)) continue;
    age = age === null ? state.day - last.day : Math.min(age, state.day - last.day);
  }
  return age;
}

/** Whether a channel held an event in one of your event halls today or yesterday. */
export const hallEvent = (state: GameState): boolean => hallEventAge(state) !== null;

/** How much more the walk-ins want today: the Christmas factor or the event factor, whichever is higher; 1 on a normal day. */
export const walkInFactor = (state: GameState): number => Math.max(christmasSpell(state.day) ? BUSY.christmas : 1, hallEvent(state) ? BUSY.event : 1);

/** How much more orders by post want today: the Christmas factor; an event changes nothing. */
export const orderFactor = (state: GameState): number => (christmasSpell(state.day) ? BUSY.christmas : 1);

/** The average Christmas factor of the 7 days from a day on, for "a week wanted" on the tab. */
export function weekChristmasFactor(day: number): number {
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += christmasSpell(day + i) ? BUSY.christmas : 1;
  return sum / 7;
}

/** The line for the tab while a spell runs, or in the week before Black Friday; null otherwise. */
export function busyLine(state: GameState): string | null {
  const christmas = christmasSpell(state.day);
  if (christmas) return `Busy until Christmas Day: about ${BUSY.christmas === 2 ? 'twice' : `${BUSY.christmas} times`} as much is wanted`;
  const age = hallEventAge(state);
  if (age !== null) return `Busy until ${age === 0 ? 'tomorrow' : 'tonight'}: an event in your event hall`;
  const { year } = toCalendarDate(state.day);
  const ahead = blackFriday(year) - state.day;
  if (ahead > 0 && ahead <= BUSY.warnDays) return `Black Friday is in ${ahead} day${ahead === 1 ? '' : 's'}: until Christmas Day about ${BUSY.christmas === 2 ? 'twice' : `${BUSY.christmas} times`} as much is wanted`;
  return null;
}
