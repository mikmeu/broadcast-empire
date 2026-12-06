// What the head of Facilities tells you about the office (0.25.0, #600): the monthly mail, and the one rule the Office window shares with it,
// whether the support staff keep up. It reads the state and draws no random numbers.

import { furnitureSpec } from '../config/office';
import { employeesWithDesk, needsDesk, type Desks } from './office';
import { roomAdvice } from './roomAdvice';
import { notWorking } from './teams';
import { canteenStatus, technicianTitle, upkeepLoad, type Workload } from './upkeep';
import type { GameState } from './state';

/** How many recommendations the mail holds. */
const MAIL_ROWS = 3;

/** Whether the staff for a task cannot do all of its work: there is work, and less capacity than it needs. */
export const shortOfStaff = (load: Workload) => load.needed > 0 && load.capacity < load.needed;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What the office needs, as lines for a mail: the worst rooms, the work the support staff cannot keep up with, the canteen and the people without a desk. Empty when all is well. */
export function officeReport(state: GameState, desked: Desks = employeesWithDesk(state)): string[] {
  const lines = roomAdvice(state, desked).rows.slice(0, MAIL_ROWS).map((row) => row.text);
  const load = upkeepLoad(state, desked);
  const technician = technicianTitle(state).toLowerCase();
  const tasks: [Workload, string][] = [
    [load.cleaning, 'cleaners'],
    [load.repairs, `${technician}s`],
    [load.maintenance, 'maintenance staff'],
  ];
  for (const [work, who] of tasks) {
    if (shortOfStaff(work)) lines.push(work.capacity === 0 ? `There are no ${who}, and there is work for them.` : `There are not enough ${who} for the work.`);
  }
  const canteen = canteenStatus(state);
  if (canteen.kind === 'incomplete') lines.push(`The canteen still needs ${canteen.missing.map(([type, n]) => plural(n, furnitureSpec(type).name.toLowerCase())).join(', ')}.`);
  else if (canteen.kind === 'filthy') lines.push('The canteen is too dirty to eat in.');
  else if (canteen.kind === 'open' && canteen.coverage < 1) lines.push(`The canteen serves ${Math.floor(canteen.coverage * 100)}% of the staff: it needs more seats.`);
  const without = state.employees.filter((e) => needsDesk(e.role) && !desked.has(e.id) && !notWorking(state, e)).length;
  if (without > 0) lines.push(`${plural(without, 'person', 'people')} ${without === 1 ? 'has' : 'have'} no working desk, and can’t work.`);
  return lines;
}

/** The text of the monthly mail from the head of Facilities. */
export function officeMail(state: GameState, name: string, desked: Desks): string {
  const lines = officeReport(state, desked);
  if (lines.length === 0) return `${name}, head of Facilities: the office is in good order this month. Nothing to report.`;
  return `${name}, head of Facilities, on the office this month: ${lines.join(' ')}`;
}
