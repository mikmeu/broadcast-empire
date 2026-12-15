// The monthly report of a head of Sales (0.25.0, #603): while he works for you, the everyday sales news (what he bought and signed, better terms with a
// sponsor, a contract that ended well, free airtime given, a deal that ended, a show whose merchandise sells) is kept in `salesLog` and comes in one e-mail on
// the 1st, with last month's figures, the best sellers and his advice on the sales team and the merchandise. What you must answer or act on still comes at once.

import { SALES_ADVICE } from '../config/balance';
import { toCalendarDate } from './calendar';
import { automatingManager } from './automation';
import { unsoldShare } from './adMinutes';
import { deliveriesStuck } from './deliveries';
import { fairUnitPrice, packingBlocker, priceVerdict, shopHolds, shops } from './merchandise';
import type { Desks } from './office';
import { hasFreeShow, unworkedBrands } from './sales';
import { onOrders } from './staff';
import { noDesk } from './staffing';
import { isAway } from './teams';
import { isUnlocked } from './unlocks';
import { addMessage, type GameState, type MerchItem, type MonthlyReport } from './state';

const euro = (n: number) => `€${Math.round(n).toLocaleString('en-IE')}`;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** A list of at most `maxListed` items, with "and N more" after them. */
function listed(items: string[]): string {
  const shown = items.slice(0, SALES_ADVICE.maxListed);
  const more = items.length - shown.length;
  return more > 0 ? `${shown.join(', ')} and ${more} more` : shown.join(', ');
}

/** Whole sentences one after the other, at most `maxListed` of them, then how many more there were. */
function sentences(items: string[]): string {
  const shown = items.slice(0, SALES_ADVICE.maxListed);
  const more = items.length - shown.length;
  return more > 0 ? `${shown.join(' ')} And ${more} more.` : shown.join(' ');
}

/** "€12,000, up 20% on the month before", or only the figure when there is nothing to compare. */
function against(now: number, before: number | undefined): string {
  if (before === undefined || before <= 0) return euro(now);
  const change = Math.round((now / before - 1) * 100);
  return `${euro(now)}, ${change === 0 ? 'the same as the month before' : `${Math.abs(change)}% ${change > 0 ? 'up on' : 'down on'} the month before`}`;
}

/** Last month's figures: what sponsors, the gift shop, show sales and studio lets brought in, each against the month before. */
function figures(last: MonthlyReport | undefined, before: MonthlyReport | undefined, monthName: string): string | null {
  if (!last) return null;
  const lines: string[] = [];
  if (last.sponsorRevenue > 0 || (before?.sponsorRevenue ?? 0) > 0) lines.push(`Sponsors added ${against(last.sponsorRevenue, before?.sponsorRevenue)}.`);
  if (last.merchandise > 0 || last.merchStock > 0) lines.push(`The gift shop sold ${against(last.merchandise, before?.merchandise)}, against ${euro(last.merchStock)} of stock bought.`);
  if (last.showSales > 0 || (before?.showSales ?? 0) > 0) lines.push(`Shows sold to rival channels brought in ${against(last.showSales, before?.showSales)}.`);
  if (last.studioLets > 0 || (before?.studioLets ?? 0) > 0) lines.push(`Studios let out brought in ${against(last.studioLets, before?.studioLets)}.`);
  return lines.length > 0 ? `In ${monthName}: ${lines.join(' ')}` : null;
}

/** The month's best-selling items, in units. */
function bestSellers(state: GameState): string | null {
  const best = Object.entries(state.salesLog.units)
    .flatMap(([id, units]) => {
      const item = state.merch.items.find((i) => i.id === id);
      return item && units > 0 ? [{ name: item.name, units: Math.round(units) }] : [];
    })
    .sort((a, b) => b.units - a.units || a.name.localeCompare(b.name))
    .slice(0, SALES_ADVICE.bestSellers);
  return best.length > 0 ? `Best sellers: ${best.map((b) => `“${b.name}” ${b.units.toLocaleString('en-IE')} ${plural(b.units, 'unit', 'units')}`).join(', ')}.` : null;
}

/** The month's news from the log. */
function news(state: GameState): string[] {
  const entries = state.salesLog.entries;
  const texts = (kind: (typeof entries)[number]['kind']) => entries.filter((e) => e.kind === kind).map((e) => e.text);
  const paragraphs: string[] = [];
  const bought = entries.filter((e) => e.kind === 'bought');
  if (bought.length > 0) paragraphs.push(`Bought ${listed(bought.map((e) => e.text))}: ${euro(bought.reduce((sum, e) => sum + (e.amount ?? 0), 0))} in all.`);
  const signed = texts('signed');
  if (signed.length > 0) paragraphs.push(`Signed ${listed(signed)}.`);
  const rest = [...texts('level'), ...texts('contractEnded'), ...texts('airtimeGiven'), ...texts('dealEnded'), ...texts('merchSelling')];
  if (rest.length > 0) paragraphs.push(sentences(rest));
  return paragraphs;
}

/** Advice on the sales team: what keeps it from selling more. */
function teamAdvice(state: GameState, desked: Desks): string[] {
  const points: string[] = [];
  const seatless = state.employees.filter((e) => e.role === 'sales' && !isAway(state, e) && !desked.has(e.id));
  if (seatless.length > 0) points.push(`Some of the sales team cannot work: ${listed(seatless.map((e) => `${e.name} (${noDesk(e).toLowerCase()})`))}.`);
  const brands = unworkedBrands(state, desked);
  if (brands.length > 0) points.push(`Nobody works on ${plural(brands.length, 'this sponsor', 'these sponsors')}, so ${plural(brands.length, 'its', 'their')} terms do not get better: ${listed(brands)}. Put a salesperson on brands.`);
  const unsold = unsoldShare(state, state.lastDay);
  if (unsold > SALES_ADVICE.unsoldAbove) points.push(`${Math.round(unsold * 100)}% of the ad minutes we ran yesterday found no advertiser. Put someone on airtime, or run fewer ad minutes.`);
  const packers = state.employees.filter((e) => onOrders(e) && desked.has(e.id) && packingBlocker(state, e.id, desked) !== null);
  if (packers.length > 0) points.push(`Some people on orders cannot pack: ${listed(packers.map((e) => `${e.name} (${packingBlocker(state, e.id, desked)!.toLowerCase()})`))}.`);
  if (state.shows.length > 0 && !hasFreeShow(state, 'radio') && !hasFreeShow(state, 'tv')) points.push('Every show already has a sponsor, so Sales brings in no new offers. A new show would get some.');
  return points;
}

/** The price of an item as the shop sells it against the fair price of the era: 'dear', 'cheap' or null. */
function priceOf(state: GameState, item: MerchItem): 'dear' | 'cheap' | null {
  const fair = fairUnitPrice(state, item);
  return fair === null || item.price === undefined ? null : priceVerdict(item.price, fair);
}

/** Advice on the merchandise: prices, shelves, stock and the post room. */
function merchandiseAdvice(state: GameState): string[] {
  if (!isUnlocked(state, 'merchandise') || state.merch.items.length === 0) return [];
  const points: string[] = [];
  const items = state.merch.items;
  const name = (i: MerchItem) => `“${i.name}”`;
  const dear = items.filter((i) => priceOf(state, i) === 'dear');
  if (dear.length > 0) points.push(`Priced too high, so fewer buy: ${listed(dear.map(name))}. Lower the price.`);
  const cheap = items.filter((i) => priceOf(state, i) === 'cheap');
  if (cheap.length > 0) points.push(`Priced too low, so we give money away: ${listed(cheap.map(name))}. Raise the price.`);
  if (shops(state).length > 0) {
    const hidden = items.filter((i) => i.units > 0 && shopHolds(state, i) === 0);
    if (hidden.length > 0) points.push(`In stock but on no shelf, so only orders can sell them: ${listed(hidden.map(name))}.`);
  }
  const soldOut = items.filter((i) => i.units === 0 && !i.restock && i.sold.some((n) => n > 0));
  if (soldOut.length > 0) points.push(`Sold out, and restocking is off: ${listed(soldOut.map(name))}. Buy more, or switch restocking on.`);
  const idle = items.filter((i) => i.units > 0 && (state.salesLog.units[i.id] ?? 0) === 0);
  if (idle.length > 0) points.push(`In stock and sold nothing all month: ${listed(idle.map(name))}. Lower the price, or clear them.`);
  if (deliveriesStuck(state)) points.push('Deliveries are stuck in the post room. Put more clerks on packages, or clear the parcels.');
  return points;
}

/**
 * On the 1st (0.25.0, #603): the head of Sales's one e-mail of last month's sales: its figures, the best sellers, the news kept in the log and, when he works
 * that day, his advice. It goes when he works, or when the log holds news (so none is lost when he is away on the 1st). Then the log is cleared.
 */
export function sendSalesReport(draft: GameState, desked: Desks): void {
  const manager = automatingManager(draft, 'sales', desked);
  const { year, month } = toCalendarDate(draft.day - 1);
  const monthName = new Date(Date.UTC(year, month - 1)).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
  const reports = draft.monthlyReports;
  // All of it is read before the log is cleared: the news, the best sellers and the items that sold nothing come from it.
  const reported = news(draft);
  const best = bestSellers(draft);
  const sold = figures(reports.at(-1), reports.at(-2), monthName);
  const advice = manager ? [...teamAdvice(draft, desked), ...merchandiseAdvice(draft)] : [];
  draft.salesLog = { entries: [], units: {} };
  // Nothing to say and nobody to say it: no e-mail.
  if (!manager && reported.length === 0) return;
  const lead = `${monthName}, Sales report${manager ? ` from ${manager.name}` : ''}.`;
  const closing = manager && advice.length === 0 ? ['Nothing needs doing in Sales this month.'] : advice.length > 0 ? ['What I would do:', ...advice] : [];
  const paragraphs = [lead, sold, best, ...reported, ...closing].filter((p): p is string => p !== null);
  addMessage(draft, 'info', paragraphs.join('\n\n'), 'routine', 'sales', undefined, 'salesReports');
}
