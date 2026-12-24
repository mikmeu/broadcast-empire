// What the managers do by themselves (0.24.0, #511). A Sales, Marketing or HR manager who is hired, has a desk and is good enough
// takes work off your hands: the Sales manager buys merchandise again and signs sponsors, the Marketing manager proposes campaigns
// for you to accept (#597; see runCampaigns in marketing.ts), the HR manager takes on temps. The levels that open them are in config/unlocks.ts.
// The head of Facilities (0.25.0, #600) only advises: the Office window's lists and a monthly mail (facilities.ts).
// The head of R&D (0.25.0, #666) lets researchers do market research for the Ratings window (marketResearch.ts).
// Nothing here draws a random number.

import { AUTOMATION, CAMPAIGN_MEDIA, CAMPAIGN_MEDIUM_IDS, DAYS_PER_YEAR, MARKETING, PRODUCTION, type CampaignMedium } from '../config/balance';
import { AUDIENCES, getRegion, type RegionId } from '../config/world';
import type { Feature } from '../config/unlocks';
import { isFirstOfMonth, toCalendarDate } from './calendar';
import { officeMail } from './facilities';
import { buyBlocker, orderBoxes } from './commands/merch';
import { campaignBlocker, targetRegions, type CampaignInput } from './commands/marketing';
import { campaignForecast, campaignTargetName, freeMarketers, mediumBlocker, promotionFor, targetListeners } from './marketing';
import { placeBidIn, signOffer } from './commands/content';
import { signStudioIn } from './commands/filmStudios';
import { signSeasonIn } from './commands/productions';
import { dealBlocker, proposeDeal } from './filmStudios';
import { getSeries, proposeSeason, seasonBlocker } from './productions';
import { getFilmStudio } from '../config/filmStudios';
import { safeRenewalBid } from './licenses';
import { fromChannel } from './inbox';
import { engageTemp, raiseGrade } from './commands/staff';
import { goingRate, mayLead, nextSeniority, seniorityBlocker } from './grades';
import { standInFor } from './backup';
import { logStaff } from './life';
import { formatDate } from './calendar';
import { contractsToRenew, renewBlocker, renewHost } from './hostContracts';
import { monthlyCosts, weeklyCost } from './economy';
import { onTheWay } from './deliveries';
import { boxPrice } from './merchandise';
import { employeesWithDesk, type Desks } from './office';
import { showListeners, showsForOffer } from './sales';
import { managerOf, skillAtWork } from './staff';
import { isAway, notWorking } from './teams';
import { isUnlocked, lockedReason } from './unlocks';
import { addMessage, logSale, newId, PLAYER, type Channel, type Department, type Employee, type GameState, type Id, type MerchItem, type SponsorOffer } from './state';

const formatEuro = (n: number) => `€${Math.round(n).toLocaleString('en-IE')}`;

/** The departments whose head automates something, and the feature that opens each head. */
export const AUTOMATING: Partial<Record<Department, Feature>> = { sales: 'salesManager', marketing: 'marketingManager', hr: 'hrManager', facilities: 'facilityManager', research: 'research' };

/**
 * The manager who automates their department's work today, or undefined: their level is open, they have a desk, they are at work (or a stand-in
 * is, and then the stand-in's skill counts) and their skill at work is above AUTOMATION.skillAbove. A switch keeps its setting without one; the work waits.
 */
export function automatingManager(state: GameState, department: Department, desked: Desks): Employee | undefined {
  const feature = AUTOMATING[department];
  if (!feature || !isUnlocked(state, feature)) return undefined;
  const manager = managerOf(state, department, desked);
  if (!manager || notWorking(state, manager)) return undefined;
  // On the executive course (#647) there is no stand-in: the auto-ticks wait for them.
  if (manager.trainingUntil != null) return undefined;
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
  if (manager.trainingUntil != null) return `Waiting: ${manager.name} is on a course until ${formatDate(manager.trainingUntil)}.`;
  if (skillAtWork(manager) <= AUTOMATION.skillAbove) return `Waiting: ${manager.name} needs a skill above ${AUTOMATION.skillAbove}${isAway(state, manager) ? ' (a stand-in does less)' : ''}.`;
  return null;
}

/** The channel manager who works for a channel today, or undefined: they have a desk, are at work (or a stand-in is), are not on a course and their skill at work is above AUTOMATION.skillAbove (0.25.0, #679). */
export function automatingChannelManager(state: GameState, channel: Channel, desked: Desks): Employee | undefined {
  const manager = state.employees.find((e) => e.id === channel.managerId && e.role === 'channelManager');
  if (!manager || !desked.has(manager.id) || notWorking(state, manager) || manager.trainingUntil != null) return undefined;
  return skillAtWork(manager) > AUTOMATION.skillAbove ? manager : undefined;
}

/** Why no channel manager of these channels automates today, in a sentence for the screen; null when one does (0.25.0, #679). */
export function channelAutomationWaiting(state: GameState, channels: readonly Channel[], desked: Desks = employeesWithDesk(state)): string | null {
  if (channels.some((c) => automatingChannelManager(state, c, desked))) return null;
  const managers = channels.map((c) => state.employees.find((e) => e.id === c.managerId && e.role === 'channelManager')).filter((e): e is Employee => !!e);
  const manager = managers[0];
  if (!manager) return 'Waiting for a channel manager: hire one and put them over a channel.';
  if (isAway(state, manager) && !manager.away?.temp) return `Waiting: ${manager.name} is away.`;
  if (!desked.has(manager.id)) return `Waiting: ${manager.name} has no desk.`;
  if (manager.trainingUntil != null) return `Waiting: ${manager.name} is on a course until ${formatDate(manager.trainingUntil)}.`;
  return `Waiting: ${manager.name} needs a skill above ${AUTOMATION.skillAbove}${isAway(state, manager) ? ' (a stand-in does less)' : ''}.`;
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

/** The Sales manager buys boxes of the items that are running low. What they bought goes into the month's sales log, with its cost, for his report on the 1st (#603). */
function restockItems(draft: GameState): void {
  if (!isUnlocked(draft, 'merchandise')) return;
  for (const item of draft.merch.items) {
    if (!needsRestock(draft, item) || restockBlocker(draft, item) !== null) continue;
    const boxes = item.restock!.boxes;
    const cost = boxPrice(draft, item)! * boxes;
    if (orderBoxes(draft, item.id, boxes) === null) logSale(draft, 'bought', `${boxes} box${boxes === 1 ? '' : 'es'} of “${item.name}” for ${formatEuro(cost)}`, cost);
  }
}

/** The Sales manager signs sponsor offers: the best rate first, each to the show with the most listeners yesterday that can take it, if it had at least the offer's minimum. */
function signOffers(draft: GameState): void {
  if (!draft.lastDay) return;
  const listeners = showListeners(draft.lastDay);
  const best = [...draft.offers].sort((a: SponsorOffer, b: SponsorOffer) => b.cpmMultiplier - a.cpmMultiplier || a.id.localeCompare(b.id));
  for (const offer of best) {
    const show = showsForOffer(draft, offer)[0];
    if (!show || (listeners.get(show.id) ?? 0) < offer.minListeners) continue;
    const terms = [offer.exclusive ? 'exclusive' : '', offer.strings ? `strings: ${offer.strings}` : ''].filter(Boolean).join(', ');
    if (signOffer(draft, offer.id, show.id) === null) logSale(draft, 'signed', `${offer.sponsor} with “${show.name}”${terms ? ` (${terms})` : ''}`);
  }
}

/** The HR manager takes on an agency temp for everyone who is away with nobody in their place: not for one whose temp you sent away, nor a host whose back-up stands in. */
function hireTemps(draft: GameState): void {
  for (const e of draft.employees) {
    if (!isAway(draft, e) || e.away!.temp || e.away!.noFlex) continue;
    if (e.role === 'host' && standInFor(draft, e)) continue;
    // The head of HR works today: the temp goes in the monthly HR report, not in a mail of its own (0.25.0, #599).
    if (engageTemp(draft, e) === null) logStaff(draft, { kind: 'temp', name: e.name, role: e.role, by: e.away!.temp!.name });
  }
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

const GRADE_ORDER = ['junior', 'medior', 'senior'] as const;

/** How much a target wants a campaign: its listeners yesterday, times how much of the promotion cap it has not got. 0 when it is on the air nowhere or already promoted. */
function campaignNeed(state: GameState, targetId: Id, regions: readonly RegionId[]): number {
  const listeners = Object.values(targetListeners(state, targetId)).reduce((sum, n) => sum + (n ?? 0), 0);
  if (listeners <= 0 || regions.length === 0) return 0;
  const levels = regions.flatMap((r) => AUDIENCES.map((a) => promotionFor(state, [targetId], r, a.id)));
  const promoted = levels.reduce((sum, l) => sum + l, 0) / levels.length;
  return promoted >= AUTOMATION.promotedBelow ? 0 : listeners * (1 - promoted / MARKETING.maxPromotion);
}

/** The team for a medium: the lowest grade who may lead it, the most skilled of that grade, with free juniors to help. Empty when nobody free may lead. */
function campaignTeam(free: readonly Employee[], medium: CampaignMedium): Id[] {
  const leaders = free.filter((e) => mayLead(e, medium)).sort((a, b) => GRADE_ORDER.indexOf(a.seniority ?? 'senior') - GRADE_ORDER.indexOf(b.seniority ?? 'senior') || b.skill - a.skill);
  const lead = leaders[0];
  if (!lead) return [];
  const helpers = free.filter((e) => e.id !== lead.id && e.seniority === 'junior').slice(0, MARKETING.teamSize - 1);
  return [lead.id, ...helpers.map((e) => e.id)];
}

/** The daily budget that buys full strength in the regions, rounded up to the step, and held to the range and to the player's dial. */
function fullBudget(medium: CampaignMedium, regions: number, dial: number): number {
  const { min, max, step } = MARKETING.dailyBudget;
  const full = Math.ceil((MARKETING.regionCost * Math.max(1, regions) * CAMPAIGN_MEDIA[medium].cost) / step) * step;
  return Math.max(min, Math.min(max, dial, full));
}

/** The best way to promote a target now: the medium with the most forecast listeners per euro, its team and budget, the budget lowered a step at a time until the whole run leaves the reserve. */
function bestCampaign(state: GameState, targetId: Id, regions: readonly RegionId[], desked: Desks, taken: ReadonlySet<Id>): CampaignInput | null {
  const weeks = AUTOMATION.campaignWeeks;
  // He leaves out whoever you chose for an event that starts before the run ends (#793); the last day of the run is the day before it ends.
  const free = freeMarketers(state, desked, undefined, state.day + weeks * 7 - 1).filter((e) => !taken.has(e.id));
  const targetName = campaignTargetName(state, targetId);
  const year = toCalendarDate(state.day).year;
  let best: { input: CampaignInput; value: number } | null = null;
  for (const medium of CAMPAIGN_MEDIUM_IDS) {
    if (mediumBlocker(state, medium, targetId)) continue;
    const team = campaignTeam(free, medium);
    if (team.length === 0) continue;
    const { min, step } = MARKETING.dailyBudget;
    let dailyBudget = fullBudget(medium, regions.length, state.automation.campaignBudget);
    while (dailyBudget >= min && state.money - weeklyCost(state, dailyBudget) * 7 * weeks < automationReserve(state)) dailyBudget -= step;
    if (dailyBudget < min) continue;
    const name = `${targetName} · ${CAMPAIGN_MEDIA[medium].name} ${year}`.slice(0, MARKETING.nameLength);
    const input: CampaignInput = { name, targetId, medium, regions: [...regions], team, dailyBudget, weeks };
    const value = campaignForecast(state, input, desked).mid / dailyBudget;
    if (!best || value > best.value) best = { input, value };
  }
  return best?.input ?? null;
}

/** Takes off the list the proposals that have lapsed, whose target is gone or already has a campaign, or that can no longer be accepted (a declined one only waits out its days). */
function dropProposals(draft: GameState): void {
  const targets = new Set([...draft.channels.map((c) => c.id), ...draft.shows.map((s) => s.id)]);
  const running = new Set(draft.campaigns.map((c) => c.targetId));
  draft.campaignProposals = draft.campaignProposals.filter((p) => draft.day < p.expiresOn && targets.has(p.input.targetId) && !running.has(p.input.targetId) && (p.declined || campaignBlocker(draft, p.input) === null));
}

/** The Marketing manager proposes campaigns for the targets that need them most, while free marketers last; you accept or decline them (0.25.0, #597). Returns what he proposed, for the day's mail. */
function proposeCampaigns(draft: GameState): string[] {
  if (!isUnlocked(draft, 'marketing')) return [];
  dropProposals(draft);
  const desked = employeesWithDesk(draft);
  const running = new Set(draft.campaigns.map((c) => c.targetId));
  // A target with a proposal open, or declined lately, waits; a marketer is in one open proposal at most.
  const proposed = new Set(draft.campaignProposals.map((p) => p.input.targetId));
  const taken = new Set(draft.campaignProposals.filter((p) => !p.declined).flatMap((p) => p.input.team));
  const targets = [...draft.channels.map((c) => c.id), ...draft.shows.map((s) => s.id)]
    .filter((id) => !running.has(id) && !proposed.has(id))
    .map((id) => ({ id, regions: targetRegions(draft, id) }))
    .map((t) => ({ ...t, need: campaignNeed(draft, t.id, t.regions) }))
    .filter((t) => t.need > 0)
    .sort((a, b) => b.need - a.need || a.id.localeCompare(b.id));
  const done: string[] = [];
  for (const target of targets) {
    if (freeMarketers(draft, desked).every((e) => taken.has(e.id))) break;
    const input = bestCampaign(draft, target.id, target.regions, desked, taken);
    if (!input) continue;
    const forecast = campaignForecast(draft, input, desked);
    draft.campaignProposals.push({ id: newId(draft, 'cp'), input, proposedOn: draft.day, expiresOn: draft.day + AUTOMATION.proposalDays });
    for (const id of input.team) taken.add(id);
    done.push(`“${input.name}” for ${campaignTargetName(draft, target.id)}: ${CAMPAIGN_MEDIA[input.medium].name}, ${input.weeks} weeks, ${formatEuro(input.dailyBudget)} a day, +${forecast.low.toLocaleString('en-GB')} to +${forecast.high.toLocaleString('en-GB')} listeners a slot`);
  }
  return done;
}

/** A channel manager defends your licences in a renewal round: with a rival interested and no bid yet, the licence's own manager bids what no rival can beat, if that leaves the reserve (0.25.0, #679). With no rival interested the reserve is paid anyway. */
function defendLicenses(draft: GameState, desked: Desks): void {
  for (const auction of draft.auctions) {
    const holder = auction.holder;
    if (holder?.ownerId !== PLAYER || auction.bid || auction.interested === 0) continue;
    const channel = draft.channels.find((c) => c.id === holder.channelId);
    const manager = channel && automatingChannelManager(draft, channel, desked);
    if (!channel || !manager) continue;
    const amount = safeRenewalBid(draft, auction);
    if (amount <= auction.reserve || draft.money - amount < automationReserve(draft)) continue;
    if (!placeBidIn(draft, auction.id, channel.id, amount)) {
      addMessage(draft, 'info', `${manager.name} bid ${formatEuro(amount)} to keep ${channel.name}’s licence in ${getRegion(auction.regionId).name}.`, 'routine', undefined, fromChannel(channel.id));
    }
  }
}

/** The TV channel manager with the highest skill who works today: the one who signs contracts and seasons, which belong to the company, not a channel. */
function dealManager(draft: GameState, desked: Desks): { manager: Employee; channel: Channel } | undefined {
  const found = draft.channels
    .filter((c) => c.medium === 'tv')
    .map((channel) => ({ channel, manager: automatingChannelManager(draft, channel, desked) }))
    .filter((x): x is { channel: Channel; manager: Employee } => !!x.manager)
    .sort((a, b) => skillAtWork(b.manager) - skillAtWork(a.manager) || a.channel.id.localeCompare(b.channel.id));
  return found[0];
}

/** A channel manager signs again what ended today: a film studio contract on the same terms, and the next season of a series whose last season drew at least the reference share (0.25.0, #679). */
function renewDeals(draft: GameState, desked: Desks): void {
  const ended = draft.automation.ended;
  draft.automation.ended = [];
  const who = dealManager(draft, desked);
  if (!who || ended.length === 0) return;
  const { manager, channel } = who;
  const reason = (blocked: string | null) => (blocked ? blocked.replace(/\.$/, '') : `that would leave less than ${AUTOMATION.reserveDays} days of running costs in the bank`);
  const say = (text: string) => addMessage(draft, 'info', text, 'routine', undefined, fromChannel(channel.id));
  for (const deal of ended) {
    if (deal.kind === 'studio') {
      const name = getFilmStudio(deal.studioId).name;
      const blocked = dealBlocker(draft, deal.studioId, deal.titles, deal.months);
      const upfront = blocked ? 0 : proposeDeal(draft, deal.studioId, deal.titles).upfront;
      if (blocked || draft.money - upfront < automationReserve(draft)) {
        say(`${manager.name} did not sign ${name} again: ${reason(blocked)}.`);
        continue;
      }
      const terms = proposeDeal(draft, deal.studioId, deal.titles);
      if (typeof signStudioIn(draft, deal.studioId, deal.titles, deal.months) === 'string') say(`${manager.name} signed ${name} again: ${deal.titles} titles for ${deal.months} months, ${formatEuro(terms.perAiring)} an airing.`);
    } else {
      const series = getSeries(draft, deal.seriesId);
      if (!series || series.popularity < PRODUCTION.popularity.reference) continue;
      const blocked = seasonBlocker(draft, series.id);
      const upfront = blocked ? 0 : proposeSeason(draft, series.id).upfront;
      if (blocked || draft.money - upfront < automationReserve(draft)) {
        say(`${manager.name} did not sign season ${series.season + 1} of ${series.name}: ${reason(blocked)}.`);
        continue;
      }
      const terms = proposeSeason(draft, series.id);
      if (typeof signSeasonIn(draft, series.id) === 'string') say(`${manager.name} signed season ${series.season + 1} of ${series.name} again for ${formatEuro(terms.perAiring)} an airing.`);
    }
  }
}

/** Daily, once the day has turned and the offers are in: each manager who automates does their work. The Sales manager's work goes into the sales log (his report on the 1st, #603); the HR manager sends one mail of it. */
export function runAutomation(draft: GameState): void {
  // The desks are worked out again: people may have left, retired or fallen ill today.
  const desked = employeesWithDesk(draft);
  const sales = automatingManager(draft, 'sales', desked);
  // What the head of Sales buys and signs goes into the month's sales log, for his report on the 1st (0.25.0, #603): no mail a day.
  if (sales) {
    restockItems(draft);
    if (draft.automation.sponsors) signOffers(draft);
  }
  const marketing = draft.automation.campaigns ? automatingManager(draft, 'marketing', desked) : undefined;
  if (marketing) {
    const proposed = proposeCampaigns(draft);
    if (proposed.length > 0) addMessage(draft, 'info', `${marketing.name}, head of Marketing, proposes ${proposed.join('; ')}. Accept or decline them on the Proposed tab of the Marketing window.`, 'routine', 'marketing', undefined, undefined, true);
  }
  // The head of Facilities writes on the 1st of the month, when he is at work (0.25.0, #600). Without a switch: the Upkeep mail group mutes it.
  const facilities = isFirstOfMonth(draft.day) ? automatingManager(draft, 'facilities', desked) : undefined;
  if (facilities) addMessage(draft, 'info', officeMail(draft, facilities.name, desked), 'routine', undefined, 'facilities', 'upkeep');
  const hr = draft.automation.temps || draft.automation.contracts || draft.automation.promotions ? automatingManager(draft, 'hr', desked) : undefined;
  if (hr && draft.automation.temps) {
    hireTemps(draft);
  }
  if (hr && draft.automation.contracts) {
    const renewed = renewContracts(draft);
    if (renewed.length > 0) addMessage(draft, 'info', `${hr.name}, head of HR, renewed ${renewed.join('; ')}.`, 'routine', 'staff', undefined, 'staffNews');
  }
  if (draft.automation.licenses) defendLicenses(draft, desked);
  if (draft.automation.contentDeals) renewDeals(draft, desked);
  if (hr && draft.automation.promotions) {
    const promoted = promoteGrades(draft);
    if (promoted.length > 0) addMessage(draft, 'info', `${hr.name}, head of HR, promoted ${promoted.join('; ')}.`, 'routine', 'staff', undefined, 'staffNews');
  }
}
