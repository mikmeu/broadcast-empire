// What the managers do by themselves (0.24.0, #511). A Sales, Marketing or HR manager who is hired, has a desk and is good enough
// takes work off your hands: the Sales manager buys merchandise again and signs sponsors, the Marketing manager starts campaigns
// again (see runCampaigns in marketing.ts), the HR manager takes on temps. The levels that open them are in config/unlocks.ts.
// Nothing here draws a random number.

import { AUTOMATION, DAYS_PER_YEAR } from '../config/balance';
import type { Feature } from '../config/unlocks';
import { buyBlocker, orderBoxes } from './commands/merch';
import { signOffer } from './commands/content';
import { engageTemp, raiseGrade } from './commands/staff';
import { goingRate, nextSeniority, seniorityBlocker } from './grades';
import { standInFor } from './backup';
import { contractsToRenew, renewBlocker, renewHost } from './hostContracts';
import { monthlyCosts } from './economy';
import { onTheWay } from './deliveries';
import { boxPrice } from './merchandise';
import { employeesWithDesk, type Desks } from './office';
import { showListeners, showsForOffer } from './sales';
import { managerOf, skillAtWork } from './staff';
import { isAway, notWorking } from './teams';
import { isUnlocked, lockedReason } from './unlocks';
import { addMessage, type Department, type Employee, type GameState, type MerchItem, type SponsorOffer } from './state';

const formatEuro = (n: number) => `€${Math.round(n).toLocaleString('en-IE')}`;

/** The departments whose head automates something, and the feature that opens each head. */
export const AUTOMATING: Partial<Record<Department, Feature>> = { sales: 'salesManager', marketing: 'marketingManager', hr: 'hrManager' };

/**
 * The manager who automates their department's work today, or undefined: their level is open, they have a desk, they are at work (or a stand-in
 * is, and then the stand-in's skill counts) and their skill at work is above AUTOMATION.skillAbove. A switch keeps its setting without one; the work waits.
 */
export function automatingManager(state: GameState, department: Department, desked: Desks): Employee | undefined {
  const feature = AUTOMATING[department];
  if (!feature || !isUnlocked(state, feature)) return undefined;
  const manager = managerOf(state, department, desked);
  if (!manager || notWorking(state, manager)) return undefined;
  return skillAtWork(manager) > AUTOMATION.skillAbove ? manager : undefined;
}

/** Why a department's head does not automate today, in a sentence for the screen; null when they do. */
export function automationWaiting(state: GameState, department: Department, desked: Desks = employeesWithDesk(state)): string | null {
  const feature = AUTOMATING[department];
  const name = department === 'hr' ? 'an HR manager' : `a ${department} manager`;
  if (!feature) return null;
  if (!isUnlocked(state, feature)) return lockedReason(feature);
  const manager = state.employees.find((e) => e.role === 'manager' && e.department === department);
  if (!manager) return `Waiting for ${name}: hire one.`;
  if (isAway(state, manager) && !manager.away?.temp) return `Waiting: ${manager.name} is away.`;
  if (!desked.has(manager.id)) return `Waiting: ${manager.name} has no desk.`;
  if (skillAtWork(manager) <= AUTOMATION.skillAbove) return `Waiting: ${manager.name} needs a skill above ${AUTOMATION.skillAbove}${isAway(state, manager) ? ' (a stand-in does less)' : ''}.`;
  return null;
}

/** Cash the Sales manager leaves in the bank: AUTOMATION.reserveDays of running costs (salaries, rent and licence fees). */
export function automationReserve(state: GameState): number {
  const costs = monthlyCosts(state);
  return ((costs.salaries + costs.rent + costs.licenseFees) * 12 * AUTOMATION.reserveDays) / DAYS_PER_YEAR;
}

/** Why the Sales manager cannot buy an item's boxes again today, or null when they can: the button's checks, and the reserve. Unlike the button it ignores whether the item is low. */
export function restockBlocker(state: GameState, item: MerchItem): string | null {
  if (!item.restock) return 'Restocking is off for this item.';
  const blocked = buyBlocker(state, item.id, item.restock.boxes);
  if (blocked) return blocked;
  const cost = boxPrice(state, item)! * item.restock.boxes;
  if (state.money - cost < automationReserve(state)) return `That would leave less than ${AUTOMATION.reserveDays} days of running costs in the bank.`;
  return null;
}

/** Whether an item is under the level the Sales manager buys at: what is in the house and what is on its way together. */
export const needsRestock = (state: GameState, item: MerchItem) => !!item.restock && item.units + onTheWay(state, item.id) < item.restock.under;

/** The Sales manager buys boxes of the items that are running low. Returns what they did, for the day's mail. */
function restockItems(draft: GameState): string[] {
  if (!isUnlocked(draft, 'merchandise')) return [];
  const done: string[] = [];
  for (const item of draft.merch.items) {
    if (!needsRestock(draft, item) || restockBlocker(draft, item) !== null) continue;
    const boxes = item.restock!.boxes;
    const cost = boxPrice(draft, item)! * boxes;
    if (orderBoxes(draft, item.id, boxes) === null) done.push(`${boxes} box${boxes === 1 ? '' : 'es'} of “${item.name}” for ${formatEuro(cost)}`);
  }
  return done;
}

/** The Sales manager signs sponsor offers: the best rate first, each to the show with the most listeners yesterday that can take it, if it had at least the offer's minimum. */
function signOffers(draft: GameState): string[] {
  if (!draft.lastDay) return [];
  const done: string[] = [];
  const listeners = showListeners(draft.lastDay);
  const best = [...draft.offers].sort((a: SponsorOffer, b: SponsorOffer) => b.cpmMultiplier - a.cpmMultiplier || a.id.localeCompare(b.id));
  for (const offer of best) {
    const show = showsForOffer(draft, offer)[0];
    if (!show || (listeners.get(show.id) ?? 0) < offer.minListeners) continue;
    const terms = [offer.exclusive ? 'exclusive' : '', offer.strings ? `strings: ${offer.strings}` : ''].filter(Boolean).join(', ');
    if (signOffer(draft, offer.id, show.id) === null) done.push(`${offer.sponsor} with “${show.name}”${terms ? ` (${terms})` : ''}`);
  }
  return done;
}

/** The HR manager takes on an agency temp for everyone who is away with nobody in their place: not for one whose temp you sent away, nor a host whose back-up stands in. */
function hireTemps(draft: GameState): string[] {
  const done: string[] = [];
  for (const e of draft.employees) {
    if (!isAway(draft, e) || e.away!.temp || e.away!.noFlex) continue;
    if (e.role === 'host' && standInFor(draft, e)) continue;
    if (engageTemp(draft, e) === null) done.push(`${e.away!.temp!.name} for ${e.name}`);
  }
  return done;
}

/** The HR manager renews the contracts of the hosts who present a show, at the pay asked and the length they had (0.24.0, #550). Idle hosts are left for you to decide. */
function renewContracts(draft: GameState): string[] {
  const done: string[] = [];
  for (const host of contractsToRenew(draft)) {
    if (!draft.shows.some((s) => s.hostId === host.id)) continue;
    const shows = host.contract!.shows;
    if (renewBlocker(host, shows) === null) done.push(`${host.name} for ${shows} shows at ${formatEuro(renewHost(host, shows))} a month`);
  }
  return done;
}

/** The HR manager promotes everyone whose skill is past their grade, one grade each a day, while the raises leave the reserve in the bank (0.24.0, #558). */
function promoteGrades(draft: GameState): string[] {
  const done: string[] = [];
  for (const e of draft.employees) {
    if (seniorityBlocker(e) !== null) continue;
    const next = nextSeniority(e)!;
    const raise = Math.max(0, goingRate(e, draft, next) - e.salary);
    if (draft.money - raise * 12 < automationReserve(draft)) continue;
    if (raiseGrade(draft, e) === null) done.push(`${e.name} to ${next}`);
  }
  return done;
}

/** Daily, once the day has turned and the offers are in: each manager who automates does their work, and the Sales and HR managers send one mail of it. */
export function runAutomation(draft: GameState): void {
  // The desks are worked out again: people may have left, retired or fallen ill today.
  const desked = employeesWithDesk(draft);
  const sales = automatingManager(draft, 'sales', desked);
  if (sales) {
    const bought = restockItems(draft);
    const signed = draft.automation.sponsors ? signOffers(draft) : [];
    const lines = [bought.length > 0 ? `Bought ${bought.join('; ')}.` : '', signed.length > 0 ? `Signed ${signed.join('; ')}.` : ''].filter(Boolean);
    if (lines.length > 0) addMessage(draft, 'info', `${sales.name}, head of Sales: ${lines.join(' ')}`, 'routine', 'sales', undefined, 'salesReports');
  }
  const hr = draft.automation.temps || draft.automation.contracts || draft.automation.promotions ? automatingManager(draft, 'hr', desked) : undefined;
  if (hr && draft.automation.temps) {
    const taken = hireTemps(draft);
    if (taken.length > 0) addMessage(draft, 'info', `${hr.name}, head of HR, took on ${taken.join('; ')} from the agency.`, 'routine', 'staff', undefined, 'staffNews');
  }
  if (hr && draft.automation.contracts) {
    const renewed = renewContracts(draft);
    if (renewed.length > 0) addMessage(draft, 'info', `${hr.name}, head of HR, renewed ${renewed.join('; ')}.`, 'routine', 'staff', undefined, 'staffNews');
  }
  if (hr && draft.automation.promotions) {
    const promoted = promoteGrades(draft);
    if (promoted.length > 0) addMessage(draft, 'info', `${hr.name}, head of HR, promoted ${promoted.join('; ')}.`, 'routine', 'staff', undefined, 'staffNews');
  }
}
