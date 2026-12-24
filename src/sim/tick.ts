import {
  FAME_DECAY_RATE,
  FLOOR_LEVEL,
  FAME_GROWTH_RATE,
  FAME_HALF_LISTENERS,
  FRESHNESS_DECAY,
  FRESHNESS_MIN,
  MAX_HEADLINES,
  MAX_WEEKLY_REPORTS,
  POST,
  REPUTATION_RATE,
  COMPANY_XP,
  BUSY,
} from '../config/balance';
import { levelOf } from '../config/levels';
import { addXp } from './levels';
import { trimMessages } from './inbox';
import { closeAuctions, issueLicenses, openRenewals } from './auctions';
import { resolveRaises, runAwards } from './awards';
import { engineeredShows, isMarketLeader, simulateDay } from './broadcast';
import { isFirstOfMonth, isStartOfWeek, toCalendarDate } from './calendar';
import { refreshMarket, updateLibrary } from './content';
import { signRivalStudios, warnAboutStudios } from './filmStudios';
import { closeSeasons, deliverOrders, recordSeasonAirings, runCompanyTurnover, warnAboutSales, warnAboutSeasons } from './productions';
import { dividendDue, payDailyCosts, payEpisodes, payRoyalties, payTitles, runningResult, settleMonth } from './economy';
import { reportLosses, type Loss, snapshotSlots, titleSupply, warnAboutTitles, watchOffAir } from './insight';
import { watchCrews } from './staffing';
import { checkDilemmas } from './dilemmas';
import { eventContext, runEvents } from './events';
import { payTrips } from './newsVans';
import { payExecFlight, payFlight } from './helicopter';
import { settleBreakIns } from './breakingNews';
import { autoBreakStory, workOnStories } from './breakingNewsBooking';
import { settleReports, workOnInvestigations } from './investigations';
import { runOwnEvents, staffEvents } from './ownEventBooking';
import { runThemeWeeks } from './themeWeekBooking';
import { fileLawsuits, hearLawsuits } from './legal';
import { adReputation, unsoldShare } from './adMinutes';
import { checkRules, checkVotes, decideComplaints } from './regulator';
import { generateCandidates } from './generate';
import { automatingManager, runAutomation } from './automation';
import { askForCommercials, takeCommercials } from './commercials';
import { runEngineers } from './engineers';
import { runCampaigns } from './marketing';
import { checkMilestones, hasMilestone } from './milestones';
import { buildingOf, employeesWithDesk, type Desks } from './office';
import { endBrainstorms, runMeetings, runUnrest } from './morale';
import { conductEvents, runVisits } from './conduct';
import { runBoreOut } from './boredom';
import { sendChannelAdvice } from './channelAdvice';
import { sendSalesReport } from './salesReport';
import { lifeEvents,sendStaffReport, warnUncovered } from './life';
import { runHostContracts } from './hostContracts';
import { resolvePoachOffers, resolvePoolOffers, runAgreedHosts, rivalManagerOffer, rivalPoachAttempt, rivalPoolOffer } from './poaching';
import { findReplacements, recruitedCandidates } from './recruiting';
import { runDeals } from './deals';
import { runRecording, takeEpisodes, warnAboutCans } from './recording';
import { presenterOf } from './backup';
import { notWorking } from './teams';
import { applyRivalMoves, expandRivals, isSeasonStart, payRival, planRivalMoves, refreshRivalShows, updateRivalry } from './rivals';
import { Rng } from './rng';
import { refreshOffers, showListeners, trackContracts, workOnRelations } from './sales';
import { addMarketDetail, marketResearchPower, pointsPower } from './marketResearch';
import { finishTraining, gainBeatExperience, gainExperience } from './staff';
import { decadeBlocker, nextDecade, researchable, techMultiplier } from './tech';
import { openRivalServices, runStreaming } from './streaming';
import { afternoonVan, morningVan, sortGoods, warnAboutStudioTitles } from './deliveries';
import { blackFriday } from './busySpells';
import { growFans, sellMerchandise, shops } from './merchandise';
import { postCoverage, runFans, runRobberies, runUpkeep } from './upkeep';
import { isUnlocked } from './unlocks';
import type { TechId } from '../config/tech';
import { COUNTRY } from '../config/world';
import { MEDIUM_NAMES } from './licenses';
import { addMessage, type DayResult, type GameState, type Id, type SlotResult, type WeeklyReport } from './state';

/**
 * Advances the game by one day. Pure and deterministic: the same input state
 * always produces the same output state, and the input is never mutated.
 */
export function tick(state: GameState): GameState {
  if (state.bankrupt) return state;
  const draft = structuredClone(state);
  const rng = new Rng(draft.rngState);
  const inReach = new Set(researchable(state).map((tech) => tech.id));
  const decadeWasReady = decadeReady(state);
  const desked = employeesWithDesk(draft);
  // With a head of Sales at work, the day's everyday sales news goes into his report on the 1st (0.25.0, #603). Decided once, before the day's sales.
  const salesDigest = automatingManager(draft, 'sales', desked) !== undefined;
  endBrainstorms(draft);
  runMeetings(draft, desked);
  runRecording(draft, desked);

  const result = simulateDay(draft);
  takeEpisodes(draft, result);
  warnAboutCans(draft, desked);
  applyBroadcast(draft, result, desked);
  checkRules(draft, result);
  checkVotes(draft, result);
  payEpisodes(draft, result);
  payRoyalties(draft, result);
  payTrips(draft, result, desked, eventContext(draft));
  payFlight(draft, result);
  payExecFlight(draft);
  growFans(draft, result);
  // Deliveries (0.24.0, #523): the morning van and the sorting come before the shop sells; the afternoon van after it.
  morningVan(draft, result, desked);
  sortGoods(draft, result, desked);
  warnAboutStudioTitles(draft, desked);
  sellMerchandise(draft, result, desked, salesDigest);
  afternoonVan(draft, result, desked);
  trackContracts(draft, result, salesDigest);
  settleBreakIns(draft, result);
  settleReports(draft, result);
  workOnRelations(draft, desked, salesDigest);
  const aired = showListeners(result);
  for (const sale of result.sold ?? []) aired.set(sale.showId, Math.max(aired.get(sale.showId) ?? 0, sale.listeners));
  const hostsOnAir = new Set(draft.shows.filter((s) => (aired.get(s.id) ?? 0) > 0 && s.hostId).map((s) => presenterOf(draft, s)?.id ?? s.hostId!));
  runDeals(draft, result, rng, salesDigest);
  gainExperience(draft, rng, desked, hostsOnAir);
  gainBeatExperience(draft, desked, aired);
  workOnInvestigations(draft, desked);
  workOnStories(draft, desked);
  finishTraining(draft, rng);
  // An event in its last weeks gets its team and stand-ins before a social media account takes a free marketer (#568); `draft.day + 1` is the day that begins.
  staffEvents(draft, desked, draft.day + 1);
  runEngineers(draft, desked, salesDigest);
  takeCommercials(draft, desked);
  runCampaigns(draft, desked);
  draft.researchPoints += pointsPower(draft, desked);
  draft.marketResearch += marketResearchPower(draft, desked);
  runUpkeep(draft, rng, desked);
  runFans(draft, rng, desked);
  runRobberies(draft, rng, desked);
  runUnrest(draft);
  const titlesAired = new Set(result.channels.flatMap((c) => c.slots.map((s) => s.titleId)).filter((id): id is Id => id !== null));
  payTitles(draft, titlesAired);
  runStreaming(draft);
  const supply = titleSupply(draft);
  warnAboutStudios(draft);
  recordSeasonAirings(draft, result);
  warnAboutSeasons(draft);
  warnAboutSales(draft);
  updateLibrary(draft, titlesAired);
  closeSeasons(draft);
  deliverOrders(draft);
  signRivalStudios(draft);
  warnAboutTitles(draft, supply);
  watchOffAir(draft, desked);
  watchCrews(draft, desked);
  // Penny's December hint reads the cash before the last day's bills; settleMonth needs to know if it held.
  const dueBeforeBills = dividendDue(draft);
  payDailyCosts(draft);

  draft.day += 1;
  draft.offers = draft.offers.filter((o) => o.expiresOn >= draft.day);
  closeAuctions(draft, rng);
  openRenewals(draft);
  runEvents(draft, rng);
  checkDilemmas(draft);
  runThemeWeeks(draft);
  runOwnEvents(draft);
  hearLawsuits(draft, desked);
  decideComplaints(draft, desked);
  resolvePoachOffers(draft);
  runAgreedHosts(draft);
  runHostContracts(draft);
  // With a head of HR at work, the day's staff news goes into their report on the 1st (0.25.0, #599). Decided once, before the day's illnesses.
  const digest = automatingManager(draft, 'hr', employeesWithDesk(draft)) !== undefined;
  lifeEvents(draft, digest);
  runBoreOut(draft);
  conductEvents(draft);
  runVisits(draft, desked);
  resolveRaises(draft);
  findReplacements(draft, desked);
  resolvePoolOffers(draft);
  if (isStartOfWeek(draft.day)) {
    const losses = reportLosses(draft);
    if (draft.week.length > 0) fileWeeklyReport(draft, losses);
    else sendWeeklyRatings(draft, [], losses);
    draft.weekAgo = snapshotSlots(draft);
    if (draft.streaming) draft.streaming.weekAgo = draft.streaming.subscribers;
    refreshOffers(draft, rng, desked);
    askForCommercials(draft, rng, desked);
  }
  // The managers who automate work after the day has turned and the Monday offers are in (0.24.0, #511).
  runAutomation(draft);
  // The switch that breaks the lead story by itself, the day after it reaches its percentage (0.25.1, #757).
  autoBreakStory(draft);
  // After the HR temps: someone they covered is not warned of (#599).
  if (digest) warnUncovered(draft);
  if (isFirstOfMonth(draft.day)) {
    settleMonth(draft, dueBeforeBills);
    sendStaffReport(draft);
    sendSalesReport(draft, employeesWithDesk(draft));
    sendChannelAdvice(draft, desked);
    const { year, month } = toCalendarDate(draft.day);
    // Whoever a recruiter found in the place of a leaving host stays in the pool (0.17.0).
    const found = draft.candidates.filter((c) => c.foundFor);
    draft.candidates = [...found, ...generateCandidates(draft, rng, year, false, recruitedCandidates(draft, desked))];
    fileLawsuits(draft, desked);
    expandRivals(draft, rng);
    issueLicenses(draft);
    refreshMarket(draft, rng);
    runCompanyTurnover(draft);
    if (isSeasonStart(month)) {
      const copied = applyRivalMoves(draft, rng);
      refreshRivalShows(draft, rng, copied);
    }
    updateRivalry(draft);
    if (month % 3 === 2) planRivalMoves(draft);
    rivalPoachAttempt(draft, rng);
    rivalManagerOffer(draft);
    rivalPoolOffer(draft);
    runAwards(draft, rng);
    openRivalServices(draft);
    monthInTheBlack(draft);
  }

  announceBusySpell(draft);
  checkMilestones(draft);
  unlockFloors(draft);
  announceResearch(draft, inReach, decadeWasReady);

  draft.rngState = rng.state;
  draft.messages = trimMessages(draft.messages);
  draft.headlines = draft.headlines.slice(-MAX_HEADLINES);
  return draft;
}

/** Advances the game by `days` days. */
export function advance(state: GameState, days: number): GameState {
  let next = state;
  for (let i = 0; i < days; i++) next = tick(next);
  return next;
}

/** A mail a week before Black Friday and one on the day (0.24.0, #524), with Merchandise unlocked and a gift shop that works. */
function announceBusySpell(draft: GameState): void {
  const ahead = blackFriday(toCalendarDate(draft.day).year) - draft.day;
  if (ahead !== BUSY.warnDays && ahead !== 0) return;
  if (!isUnlocked(draft, 'merchandise') || shops(draft).length === 0) return;
  addMessage(
    draft,
    'info',
    ahead === 0
      ? 'It is Black Friday. Until Christmas Day fans want about twice as much from the gift shop.'
      : 'Black Friday is in a week. Until Christmas Day fans will want about twice as much from the gift shop. Boxes you buy take a day or more to reach the shelves.',
    'routine',
    undefined,
    'sales',
    'salesReports',
  );
}

/** The next decade can be opened today, in time and in points. */
const decadeReady = (state: GameState) => {
  const next = nextDecade(state);
  return next !== null && decadeBlocker(state, next) === null;
};

/** News for the Research window: a technology came within reach today, in points or in time. */
function announceResearch(draft: GameState, before: ReadonlySet<TechId>, decadeWasReady: boolean): void {
  if (!isUnlocked(draft, 'research')) return;
  if (!decadeWasReady && decadeReady(draft)) addMessage(draft, 'info', `Your researchers have the points to open up the ${nextDecade(draft)}s. It is yours to open.`, undefined, 'research', undefined, 'research', true);
  const fresh = researchable(draft).filter((tech) => !before.has(tech.id));
  if (fresh.length === 0) return;
  const more = fresh.length > 1 ? ` and ${fresh.length - 1} more` : '';
  addMessage(draft, 'info', `Your researchers have the points for ${fresh[0]!.name}${more}. It is yours to research.`, undefined, 'research', undefined, 'research', true);
}

/** XP for a month that ended in the black. The first one is the milestone "First profitable month", which has its XP. */
function monthInTheBlack(draft: GameState): void {
  const report = draft.monthlyReports[draft.monthlyReports.length - 1];
  if (report && runningResult(report) > 0 && hasMilestone(draft, 'firstProfit')) addXp(draft, COMPANY_XP.blackMonth);
}

/** A new office floor opens up when the company reaches its level. */
function unlockFloors(draft: GameState): void {
  const level = levelOf(draft.xp);
  for (let nextFloor = draft.floorsUnlocked + 1; nextFloor <= buildingOf(draft).floors; nextFloor++) {
    const needed = FLOOR_LEVEL[nextFloor];
    if (needed === undefined || level < needed) return;
    draft.floorsUnlocked = nextFloor;
    addMessage(draft, 'good', `Your company has reached level ${needed}: floor ${nextFloor} is now open to build on.`);
  }
}

function applyBroadcast(draft: GameState, result: DayResult, desked: Desks): void {
  const byId = new Map(result.channels.map((c) => [c.channelId, c]));

  // Money
  const slots = result.channels.filter((c) => c.isPlayer).flatMap((c) => c.slots);
  const revenue = slots.reduce((sum, slot) => sum + slot.revenue, 0);
  draft.money += revenue;
  draft.ledger.revenue += revenue;
  draft.ledger.sponsorRevenue += slots.reduce((sum, slot) => sum + (slot.sponsorRevenue ?? 0), 0);
  draft.ledger.fees += slots.reduce((sum, slot) => sum + (slot.fee ?? 0), 0);
  draft.ledger.votes += slots.reduce((sum, slot) => sum + (slot.votes ?? 0), 0);

  // Reputation drifts toward the average quality of what a channel airs.
  for (const channel of draft.channels) {
    const day = byId.get(channel.id);
    if (!day) continue;
    const manager = draft.employees.find((e) => e.id === channel.managerId);
    const rate = REPUTATION_RATE * (1 + (manager?.skill ?? 0) / 200);
    // Long ad breaks wear the reputation down (0.21.0, #358): the target is 1 times the quality at 5 minutes.
    const target = (day.slots.reduce((sum, s) => sum + s.quality, 0) / day.slots.length) * adReputation(channel.adMinutes);
    for (const license of draft.licenses.filter((l) => l.channelId === channel.id)) {
      const rep = channel.reputation[license.regionId] ?? 0;
      channel.reputation[license.regionId] = rep + (target - rep) * rate;
    }
  }
  for (const rc of draft.rivals.flatMap((r) => r.channels)) {
    const day = byId.get(rc.id);
    if (!day) continue;
    const target = day.slots.reduce((sum, s) => sum + s.quality, 0) / day.slots.length;
    for (const regionId of rc.regionIds) {
      const rep = rc.reputation[regionId] ?? 0;
      rc.reputation[regionId] = rep + (target - rep) * REPUTATION_RATE;
    }
  }

  // A rival keeps a share of the ad money its channels earned, up to its ceiling; EPB gets its grant (0.23.0, #409).
  for (const rival of draft.rivals) {
    const earned = rival.channels.reduce((sum, rc) => sum + (byId.get(rc.id)?.slots.reduce((s, slot) => s + slot.revenue, 0) ?? 0), 0);
    payRival(draft, rival, earned);
  }

  // Shows that aired get a little staler; a radio show an audio engineer looks after, more slowly (0.15.0).
  const aired = new Map<string, number>();
  for (const slot of result.channels.filter((c) => c.isPlayer).flatMap((c) => c.slots)) {
    if (slot.showId) aired.set(slot.showId, Math.max(aired.get(slot.showId) ?? 0, slot.listeners));
  }
  // A show sold to a rival channel gets staler and earns its host fame there as it does at home (0.20.0).
  for (const sale of result.sold ?? []) aired.set(sale.showId, Math.max(aired.get(sale.showId) ?? 0, sale.listeners));
  const engineered = engineeredShows(draft, desked);
  for (const show of draft.shows) {
    if (aired.has(show.id)) show.freshness = Math.max(FRESHNESS_MIN, show.freshness - FRESHNESS_DECAY * (1 - (engineered.get(show.id)?.slower ?? 0)));
  }

  // Hosts become famous from big audiences and are slowly forgotten off air. Fan mail that reaches them speeds it up (0.15.0).
  const fanMail = postCoverage(draft, desked) > 0 ? POST.fameGrowth : 1;
  // A back-up earns the fame of the shows they stand in for, and the ill host none (0.21.0, #352).
  const presenters = draft.shows.map((s) => ({ id: s.id, presenter: presenterOf(draft, s)?.id, jury: s.jury ?? [] }));
  for (const host of draft.employees.filter((e) => e.role === 'host')) {
    // A host whose temp presents their shows earns no fame meanwhile (0.20.0). A juror of a talent show earns it as its host does,
    // unless they are away or on strike (0.23.0, #405).
    const sits = !notWorking(draft, host);
    const best = host.away?.temp ? 0 : Math.max(0, ...presenters.filter((p) => p.presenter === host.id || (sits && p.jury.includes(host.id))).map((p) => aired.get(p.id) ?? 0));
    if (best > 0) {
      const target = (100 * best) / (best + FAME_HALF_LISTENERS);
      host.fame += (target - host.fame) * Math.min(1, FAME_GROWTH_RATE * techMultiplier(draft, 'fameGrowth') * fanMail);
    } else {
      host.fame -= host.fame * FAME_DECAY_RATE;
    }
  }

  // Top bar KPIs
  const audience = (medium: 'radio' | 'tv') =>
    result.channels
      .filter((c) => c.isPlayer && c.medium === medium)
      .reduce((sum, c) => sum + c.slots.reduce((s, slot) => s + slot.listeners, 0) / c.slots.length, 0);
  draft.listeners = audience('radio');
  draft.viewers = audience('tv');
  const reps = draft.channels.flatMap((c) => Object.values(c.reputation));
  draft.reputation = reps.length > 0 ? (100 * reps.reduce((a, b) => a + b, 0)) / reps.length : 0;

  draft.lastDay = result;
  draft.week.push(result);
}

/** Averages daily totals (summed over a day's slots) into listeners per slot over the week; missing days count as zero. */
function perSlot<K extends string>(days: (Partial<Record<K, number>> | undefined)[], slots: number): Partial<Record<K, number>> {
  const totals: Partial<Record<K, number>> = {};
  for (const day of days) for (const key of Object.keys(day ?? {}) as K[]) totals[key] = (totals[key] ?? 0) + (day![key] ?? 0);
  for (const key of Object.keys(totals) as K[]) totals[key] = totals[key]! / (days.length * slots);
  return totals;
}

function fileWeeklyReport(draft: GameState, losses: Loss[]): void {
  const days = draft.week;
  const latest = days[days.length - 1]!;
  const report: WeeklyReport = {
    fromDay: days[0]!.day,
    days: days.length,
    channels: latest.channels.map((channel) => {
      // Days before the channel existed count as zero listeners.
      const history = days.map((d) => d.channels.find((c) => c.channelId === channel.channelId));
      return {
        channelId: channel.channelId,
        name: channel.name,
        ownerId: channel.ownerId,
        isPlayer: channel.isPlayer,
        medium: channel.medium,
        slots: channel.slots.map((slot, si) => {
          const avg = (pick: (s: SlotResult) => number) =>
            history.reduce((sum, c) => sum + (c?.slots[si] ? pick(c.slots[si]) : 0), 0) / days.length;
          return { programName: slot.programName, listeners: avg((s) => s.listeners), share: avg((s) => s.share) };
        }),
        regionListeners: perSlot(history.map((c) => c?.regionListeners), channel.slots.length),
        audienceListeners: perSlot(history.map((c) => c?.audienceListeners), channel.slots.length),
        revenue: history.reduce((sum, c) => sum + (c?.slots.reduce((s, x) => s + x.revenue, 0) ?? 0), 0),
        ...(channel.isPlayer && { unsold: unsoldShare(draft, { channels: days.map((d) => d.channels.find((c) => c.channelId === channel.channelId)).filter((c) => c !== undefined) }) }),
      };
    }),
  };
  // What the researchers on market research did this week says how much the report tells (0.25.0, #666).
  addMarketDetail(draft, report, days, draft.marketResearch);
  draft.marketResearch = 0;
  const previous = draft.weeklyReports[draft.weeklyReports.length - 1];
  for (const medium of ['radio', 'tv'] as const) {
    const leads = isMarketLeader(report, medium);
    if (!previous || leads === isMarketLeader(previous, medium)) continue;
    const name = MEDIUM_NAMES[medium];
    addMessage(
      draft,
      leads ? 'good' : 'warning',
      leads ? `You are now the biggest ${name} company in ${COUNTRY}!` : `You’ve lost the lead in the ${name} market.`,
      undefined,
      undefined,
      'channel',
      'audience',
    );
  }
  draft.weeklyReports = [...draft.weeklyReports, report].slice(-MAX_WEEKLY_REPORTS);
  draft.week = [];

  const average = (channels: WeeklyReport['channels']) => Math.round(channels.reduce((sum, c) => sum + c.slots.reduce((s, x) => s + x.listeners, 0) / c.slots.length, 0));
  const mine = report.channels.filter((c) => c.isPlayer);
  sendWeeklyRatings(draft, mine.map((c) => ({ name: c.name, medium: c.medium, average: average([c]) })), losses);
}

/**
 * The one e-mail of the week about the shows: the averages first, a line for
 * each channel, and a paragraph for each show that lost listeners. With losses
 * it is a warning with the Channels window behind it; without, plain news.
 */
function sendWeeklyRatings(draft: GameState, channels: { name: string; medium: 'radio' | 'tv'; average: number }[], losses: Loss[]): void {
  const total = (medium: 'radio' | 'tv') => {
    const of = channels.filter((c) => c.medium === medium);
    return of.length === 0 ? null : of.reduce((sum, c) => sum + c.average, 0).toLocaleString('en-IE');
  };
  const radio = total('radio');
  const tv = total('tv');
  const parts = [radio && `${radio} listeners`, tv && `${tv} viewers`].filter(Boolean);
  if (parts.length === 0 && losses.length === 0) return;
  const paragraphs = [parts.length > 0 ? `Weekly ratings are in: ${parts.join(' and ')} on average.` : 'Weekly ratings are in.'];
  if (channels.length > 1) paragraphs.push(channels.map((c) => `${c.name}: ${c.average.toLocaleString('en-IE')} ${c.medium === 'tv' ? 'viewers' : 'listeners'}`).join('\n'));
  paragraphs.push(...losses.map((l) => l.text));
  const text = paragraphs.join('\n\n');
  if (losses.length > 0) addMessage(draft, 'warning', text, undefined, 'broadcast:channels', 'channel', 'audience');
  else addMessage(draft, 'info', text, undefined, undefined, 'channel', 'audience');
}
