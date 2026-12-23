// Marketing campaigns, theme weeks and the events the player plans.

import { AUTOMATION, CAMPAIGN_MEDIA, MARKETING, SOCIAL, OWN_EVENT_LIMITS, type CampaignMedium, type OwnEventKind, type ThemeWeekKind } from '../../config/balance';
import type { RegionId } from '../../config/world';
import { freshWork } from '../boredom';
import { themeWeekBlocker, themeWeekCost } from '../themeWeekBooking';
import { channelRegions } from '../broadcast';
import { spend, weeklyCost } from '../economy';
import { mayLead } from '../grades';
import { ownEventBlocker, ownEventCost, venueName, type EventVenue } from '../ownEvents';
import { staffEvents } from '../ownEventBooking';
import { campaignForecast, drawResult, freeMarketer, freeMarketers, mediumBlocker, rememberCampaign, reservedMarketers } from '../marketing';
import { formatDate } from '../calendar';
import { employeesWithDesk } from '../office';
import { isUnlocked, lockedReason } from '../unlocks';
import { newId, type EventTeam, type GameState, type Id } from '../state';
import { type ActionResult, act, fail, formatEuro } from './core';

export interface CampaignInput {
  name: string;
  /** A channel or show id. */
  targetId: Id;
  medium: CampaignMedium;
  regions: RegionId[];
  /** One to three free marketers. */
  team: Id[];
  dailyBudget: number;
  weeks: number;
}

/** The regions a target broadcasts in: a channel's own, or all of the player's channels' for a show. */
export function targetRegions(state: GameState, targetId: Id): RegionId[] {
  if (state.channels.some((c) => c.id === targetId)) return channelRegions(state, targetId);
  return [...new Set(state.channels.flatMap((c) => channelRegions(state, c.id)))];
}

/** Sets the most the Marketing manager spends a day on one campaign (0.24.0, #567). */
export function setCampaignBudget(state: GameState, dailyBudget: number): ActionResult {
  return act(state, (draft) => {
    const { min, max, step } = MARKETING.dailyBudget;
    if (!Number.isInteger(dailyBudget) || dailyBudget < min || dailyBudget > max || dailyBudget % step !== 0) return fail(`Choose a budget from ${formatEuro(min)} to ${formatEuro(max)}.`);
    draft.automation.campaignBudget = dailyBudget;
  });
}

/** Why a campaign cannot start as it is put together, or null: the plan's checks, apart from the money. */
export function campaignBlocker(draft: GameState, input: CampaignInput): string | null {
  if (!isUnlocked(draft, 'marketing')) return lockedReason('marketing');
  const name = input.name.trim();
  if (!name) return 'Give the campaign a name.';
  if (name.length > MARKETING.nameLength) return `A name can be up to ${MARKETING.nameLength} letters.`;
  const isTarget = draft.channels.some((c) => c.id === input.targetId) || draft.shows.some((s) => s.id === input.targetId);
  if (!isTarget) return 'Choose a channel or show to promote.';
  if (!CAMPAIGN_MEDIA[input.medium]) return 'Choose a medium.';
  const locked = mediumBlocker(draft, input.medium, input.targetId);
  if (locked) return locked;
  if (input.regions.length === 0) return 'Choose at least one region.';
  const reach = targetRegions(draft, input.targetId);
  if (new Set(input.regions).size !== input.regions.length || input.regions.some((r) => !reach.includes(r))) return 'A campaign can only run where its target broadcasts.';
  if (input.team.length < 1 || input.team.length > MARKETING.teamSize) return `A team is one to ${MARKETING.teamSize} marketers.`;
  const desked = employeesWithDesk(draft);
  const free = new Set(freeMarketers(draft, desked).map((e) => e.id));
  if (new Set(input.team).size !== input.team.length || input.team.some((id) => !free.has(id))) return 'Every marketer must have a desk and run no other campaign or account.';
  // Someone chosen for a planned event takes no campaign that runs into its last weeks (#793). The last day of the run is the day before it ends.
  const lastDay = Number.isFinite(input.weeks) ? draft.day + input.weeks * 7 - 1 : draft.day;
  const reserved = reservedMarketers(draft, lastDay);
  for (const id of input.team) {
    const event = reserved.get(id);
    if (event) return `${draft.employees.find((e) => e.id === id)!.name} is on the team of “${event.name}” from ${formatDate(event.day - OWN_EVENT_LIMITS.teamDays)}, and this campaign would run into it.`;
  }
  const grade = CAMPAIGN_MEDIA[input.medium].grade;
  if (!input.team.some((id) => mayLead(draft.employees.find((e) => e.id === id)!, input.medium))) return `${CAMPAIGN_MEDIA[input.medium].name} needs a ${grade} marketer or better on the team. Promote one on the Staff screen.`;
  const { min, max, step } = MARKETING.dailyBudget;
  if (!Number.isInteger(input.dailyBudget) || input.dailyBudget < min || input.dailyBudget > max || input.dailyBudget % step !== 0) return `Choose a daily budget from ${formatEuro(min)} to ${formatEuro(max)}.`;
  if (!Number.isInteger(input.weeks) || input.weeks < MARKETING.runtime.min || input.weeks > MARKETING.runtime.max) return `A campaign runs ${MARKETING.runtime.min} to ${MARKETING.runtime.max} weeks.`;
  return null;
}

/** Starts a campaign (0.24.0, #566): its forecast is worked out and its result drawn now, once. */
export function startCampaign(state: GameState, input: CampaignInput): ActionResult {
  return act(state, (draft) => {
    const launched = launchCampaign(draft, input);
    if (launched.refused) return fail(launched.refused);
    return launched.id;
  });
}

/** Starts the campaign with the checks, the forecast and the drawn result of the button (0.24.0, #567: the Marketing manager starts them through it too). */
export function launchCampaign(draft: GameState, input: CampaignInput): { id: Id; refused?: undefined } | { id?: undefined; refused: string } {
  const blocker = campaignBlocker(draft, input);
  if (blocker) return { refused: blocker };
  if (draft.money < weeklyCost(draft, input.dailyBudget) * 7) return { refused: 'Not enough money for the first week of the campaign.' };
  const desked = employeesWithDesk(draft);
  const id = newId(draft, 'm');
  const forecast = campaignForecast(draft, input, desked);
  draft.campaigns.push({
    id, name: input.name.trim(), targetId: input.targetId, medium: input.medium, regions: [...input.regions], team: [...input.team], dailyBudget: input.dailyBudget,
    startDay: draft.day, endDay: draft.day + input.weeks * 7, weeks: input.weeks, expected: { low: forecast.low, high: forecast.high }, result: drawResult(draft, id, input.medium),
  });
  if (!draft.record.campaignMedia.includes(input.medium)) draft.record.campaignMedia.push(input.medium);
  freshWork(draft, input.team);
  return { id };
}

/** Accepts what the Marketing manager proposed (0.25.0, #597): the campaign starts with the checks, the forecast and the drawn result of the button. If a check fails now, the reason is given and the proposal stays until he drops it the next day. */
export function acceptProposal(state: GameState, proposalId: Id): ActionResult {
  return act(state, (draft) => {
    const proposal = draft.campaignProposals.find((p) => p.id === proposalId && !p.declined);
    if (!proposal) return fail('That proposal is gone.');
    const launched = launchCampaign(draft, proposal.input);
    if (launched.refused) return fail(launched.refused);
    draft.campaignProposals = draft.campaignProposals.filter((p) => p !== proposal);
    return launched.id;
  });
}

/** Declines a proposal: its target gets no new one for AUTOMATION.declineDays. */
export function declineProposal(state: GameState, proposalId: Id): ActionResult {
  return act(state, (draft) => {
    const proposal = draft.campaignProposals.find((p) => p.id === proposalId && !p.declined);
    if (!proposal) return fail('That proposal is gone.');
    proposal.declined = true;
    proposal.expiresOn = draft.day + AUTOMATION.declineDays;
  });
}

/** Opens a social media account for a channel, run by the most skilled free marketer (0.18.0). */
export function openSocialAccount(state: GameState, channelId: Id): ActionResult {
  return act(state, (draft) => {
    if (!draft.techs.includes('socialMedia')) return fail('Research Social media first.');
    const channel = draft.channels.find((c) => c.id === channelId);
    if (!channel) return fail('That channel doesn’t exist.');
    if (channel.social) return fail(`${channel.name} has an account already.`);
    if (draft.money < weeklyCost(draft, SOCIAL.weeklyCost)) return fail('Not enough money for the first week of the account.');
    // An account has no end, so nobody chosen for a planned event takes it (#793).
    const marketer = freeMarketer(draft, employeesWithDesk(draft), undefined, Infinity);
    if (!marketer) return fail('Every marketer is busy, chosen for an event, or none has a desk. Hire marketing staff to run an account.');
    channel.social = { marketerId: marketer.id, following: 0 };
    freshWork(draft, [marketer.id]);
  });
}

/** Closes a channel's account; its following is lost. */
export function closeSocialAccount(state: GameState, channelId: Id): ActionResult {
  return act(state, (draft) => {
    const channel = draft.channels.find((c) => c.id === channelId);
    if (!channel?.social) return fail('That channel has no account.');
    channel.social = null;
  });
}

export function stopCampaign(state: GameState, campaignId: Id): ActionResult {
  return act(state, (draft) => {
    const campaign = draft.campaigns.find((c) => c.id === campaignId);
    if (!campaign) return fail('That campaign isn’t running.');
    rememberCampaign(draft, campaign);
    draft.campaigns = draft.campaigns.filter((c) => c.id !== campaignId);
  });
}

/** Books a theme week on a radio channel for the week starting on a Monday; it is paid now (0.20.0). */
export function bookThemeWeek(state: GameState, channelId: Id, kind: ThemeWeekKind, startDay: number): ActionResult {
  return act(state, (draft) => {
    const blocker = themeWeekBlocker(draft, channelId, kind, startDay);
    if (blocker) return fail(blocker);
    const paid = themeWeekCost(draft, channelId, kind);
    spend(draft, paid, 'events');
    const id = newId(draft, 'tw');
    draft.themeWeeks.push({ id, channelId, kind, startDay, paid });
    return id;
  });
}

/** Cancels a theme week that has not started: what was paid is given back in full. */
export function cancelThemeWeek(state: GameState, weekId: Id): ActionResult {
  return act(state, (draft) => {
    const week = draft.themeWeeks.find((w) => w.id === weekId);
    if (!week) return fail('That theme week isn’t booked.');
    if (week.startDay <= draft.day) return fail('That theme week has started; it can’t be cancelled.');
    spend(draft, -week.paid, 'events');
    draft.themeWeeks = draft.themeWeeks.filter((w) => w !== week);
  });
}

/** Plans an event on a channel for a day, at a venue, with a host who gets the fame (0.24.0, #535). It is paid now; the rewards come on the day. */
export function planEvent(state: GameState, input: { channelId: Id; name: string; kind: OwnEventKind; venue: EventVenue; hostId: Id | null; day: number; broadcastOn?: Id | null; team?: EventTeam }): ActionResult {
  return act(state, (draft) => {
    if (!isUnlocked(draft, 'events')) return fail(lockedReason('events'));
    const channel = draft.channels.find((c) => c.id === input.channelId);
    if (!channel) return fail('That channel doesn’t exist.');
    const name = input.name.trim();
    if (!name) return fail('Give the event a name.');
    if (name.length > OWN_EVENT_LIMITS.nameLength) return fail(`A name can be up to ${OWN_EVENT_LIMITS.nameLength} letters.`);
    const broadcastOn = input.broadcastOn ?? null;
    const chosen: EventTeam = { senior: input.team?.senior ?? null, medior: input.team?.medior ?? null, junior: input.team?.junior ?? null };
    const blocker = ownEventBlocker(draft, channel, input.kind, input.venue, input.hostId, input.day, broadcastOn, chosen);
    if (blocker) return fail(blocker);
    const second = draft.channels.find((c) => c.id === broadcastOn) ?? null;
    const cost = ownEventCost(draft, channel, input.kind, input.venue, input.hostId, second);
    spend(draft, cost.total, 'events');
    const id = newId(draft, 'ev');
    draft.ownEvents.push({
      id, name, kind: input.kind, channelId: channel.id, channelName: channel.name, venue: input.venue, venueName: venueName(draft, input.venue),
      hostId: input.hostId, broadcastOn, broadcastName: second?.name ?? null, day: input.day, regions: channelRegions(draft, channel.id), cost, status: 'planned', result: null, review: null,
      // The places you picked are kept; the rest are filled in the last weeks before the day (#568), or now when the day is within them.
      team: chosen,
    });
    // Whoever you chose starts on the event now when its last weeks have begun; staffEvents fills the rest and starts the others on their day.
    if (input.day - draft.day <= OWN_EVENT_LIMITS.teamDays) freshWork(draft, Object.values(chosen).filter((id): id is Id => !!id));
    staffEvents(draft, employeesWithDesk(draft));
    return id;
  });
}

/** Cancels a planned event up to the day before it: what was paid is given back in full, and it leaves the list. */
export function cancelEvent(state: GameState, eventId: Id): ActionResult {
  return act(state, (draft) => {
    const event = draft.ownEvents.find((e) => e.id === eventId);
    if (!event || event.status !== 'planned') return fail('That event isn’t planned.');
    if (event.day <= draft.day) return fail('That event is today; it can’t be cancelled.');
    spend(draft, -event.cost.total, 'events');
    draft.ownEvents = draft.ownEvents.filter((e) => e !== event);
  });
}
