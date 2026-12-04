// Marketing campaigns, theme weeks and the events the player plans.

import { GRADES, MARKETING, SOCIAL, OWN_EVENT_LIMITS, type OwnEventKind, type ThemeWeekKind } from '../../config/balance';
import { freshWork } from '../boredom';
import { themeWeekBlocker, themeWeekCost } from '../themeWeekBooking';
import { channelRegions } from '../broadcast';
import { spend, weeklyCost } from '../economy';
import { ownEventBlocker, ownEventCost, venueName, type EventVenue } from '../ownEvents';
import { automatingManager, automationWaiting } from '../automation';
import { freeMarketer } from '../marketing';
import { employeesWithDesk } from '../office';
import { isUnlocked, lockedReason } from '../unlocks';
import { newId, type CampaignAudience, type GameState, type Id } from '../state';
import { type ActionResult, act, fail, formatEuro } from './core';

export interface CampaignInput {
  /** A channel or show id. */
  targetId: Id;
  audience: CampaignAudience;
  weeklyBudget: number;
  weeks: number;
  /** Start again by itself when it ends. */
  repeat?: boolean;
}

/** Starts a campaign, run by the most skilled marketer who isn't running one yet. */
export function startCampaign(state: GameState, input: CampaignInput): ActionResult {
  return act(state, (draft) => {
    if (!isUnlocked(draft, 'marketing')) return fail(lockedReason('marketing'));
    const isTarget = draft.channels.some((c) => c.id === input.targetId) || draft.shows.some((s) => s.id === input.targetId);
    if (!isTarget) return fail('Choose a channel or show to promote.');
    if (!MARKETING.budgets.includes(input.weeklyBudget)) return fail('Choose one of the weekly budgets.');
    if (!MARKETING.durations.includes(input.weeks)) return fail('Choose one of the campaign lengths.');
    if (draft.money < weeklyCost(draft, input.weeklyBudget)) return fail('Not enough money for the first week of the campaign.');
    const desked = employeesWithDesk(draft);
    const marketer = freeMarketer(draft, desked, input.weeklyBudget);
    if (!marketer) {
      // A free marketer exists, but none of them may run this much (0.24.0, #559).
      if (freeMarketer(draft, desked)) return fail(`No free marketer may run ${formatEuro(input.weeklyBudget)} a week: a junior runs up to ${formatEuro(GRADES.work.campaign.junior)}, a medior up to ${formatEuro(GRADES.work.campaign.medior)}. Promote one on the Staff screen.`);
      return fail('Every marketer is busy, or none has a desk. Hire marketing staff to run more campaigns.');
    }
    // Starting again by itself is the Marketing manager's work (0.24.0, #511).
    if (input.repeat && !automatingManager(draft, 'marketing', desked)) return fail(`A campaign starts again by itself only with a Marketing manager at work. ${automationWaiting(draft, 'marketing', desked) ?? ''}`.trim());
    const id = newId(draft, 'm');
    draft.campaigns.push({ id, ...input, repeat: input.repeat ?? false, marketerId: marketer.id, endDay: draft.day + input.weeks * 7 });
    freshWork(draft, [marketer.id]);
    return id;
  });
}

/** Makes a running campaign longer by one of the campaign lengths; it goes on at the same budget. */
export function extendCampaign(state: GameState, campaignId: Id, weeks: number): ActionResult {
  return act(state, (draft) => {
    const campaign = draft.campaigns.find((c) => c.id === campaignId);
    if (!campaign) return fail('That campaign isn’t running.');
    if (!MARKETING.durations.includes(weeks)) return fail('Choose one of the campaign lengths.');
    campaign.endDay += weeks * 7;
  });
}

/** Has a running campaign start again by itself when it ends, or not. */
export function setCampaignRepeat(state: GameState, campaignId: Id, repeat: boolean): ActionResult {
  return act(state, (draft) => {
    const campaign = draft.campaigns.find((c) => c.id === campaignId);
    if (!campaign) return fail('That campaign isn’t running.');
    // Switching it off always works; on needs a Marketing manager at work, unless it repeated before there was one.
    if (repeat && !campaign.keepsRepeating && !automatingManager(draft, 'marketing', employeesWithDesk(draft))) {
      return fail(`A campaign starts again by itself only with a Marketing manager at work. ${automationWaiting(draft, 'marketing') ?? ''}`.trim());
    }
    campaign.repeat = repeat;
    if (!repeat) delete campaign.keepsRepeating;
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
    const marketer = freeMarketer(draft, employeesWithDesk(draft));
    if (!marketer) return fail('Every marketer is busy, or none has a desk. Hire marketing staff to run an account.');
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
    if (!draft.campaigns.some((c) => c.id === campaignId)) return fail('That campaign isn’t running.');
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
export function planEvent(state: GameState, input: { channelId: Id; name: string; kind: OwnEventKind; venue: EventVenue; hostId: Id | null; day: number; broadcastOn?: Id | null }): ActionResult {
  return act(state, (draft) => {
    if (!isUnlocked(draft, 'events')) return fail(lockedReason('events'));
    const channel = draft.channels.find((c) => c.id === input.channelId);
    if (!channel) return fail('That channel doesn’t exist.');
    const name = input.name.trim();
    if (!name) return fail('Give the event a name.');
    if (name.length > OWN_EVENT_LIMITS.nameLength) return fail(`A name can be up to ${OWN_EVENT_LIMITS.nameLength} letters.`);
    const broadcastOn = input.broadcastOn ?? null;
    const blocker = ownEventBlocker(draft, channel, input.kind, input.venue, input.hostId, input.day, broadcastOn);
    if (blocker) return fail(blocker);
    const second = draft.channels.find((c) => c.id === broadcastOn) ?? null;
    const cost = ownEventCost(draft, channel, input.kind, input.venue, input.hostId, second);
    spend(draft, cost.total, 'events');
    const id = newId(draft, 'ev');
    draft.ownEvents.push({
      id, name, kind: input.kind, channelId: channel.id, channelName: channel.name, venue: input.venue, venueName: venueName(draft, input.venue),
      hostId: input.hostId, broadcastOn, broadcastName: second?.name ?? null, day: input.day, regions: channelRegions(draft, channel.id), cost, status: 'planned', result: null, review: null,
    });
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
