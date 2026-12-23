// Marketing campaigns and the promotion they build up (0.24.0, #566): a campaign has a medium, regions, a team and a daily budget. It wears out
// after its peak, works less well when the target saw the same medium in the last two years, and shows the listeners it should bring.
// What it really brings is drawn once, when it starts, from a stream of its own, so the game's main stream does not move.

import { CAMPAIGN_MEDIA, MARKETING, OWN_EVENT_LIMITS, PROMOS, SHARE_EXPONENT, SOCIAL, type CampaignMedium } from '../config/balance';
import { AUDIENCES, type AudienceId, type RegionId } from '../config/world';
import { freshWork } from './boredom';
import { spend, weeklyCost } from './economy';
import { mayLead } from './grades';
import { lifeRng } from './life';
import { shopHolds } from './merchandise';
import type { Desks } from './office';
import type { Rng } from './rng';
import { effectiveSkill } from './staff';
import { ownsTech, techMultiplier } from './tech';
import { workFactor } from './upkeep';
import { addMessage, type Campaign, type CampaignRecord, type Employee, type GameState, type Id, type OwnEvent } from './state';

/** What a campaign is made of before it starts: all that the strength and the forecast need. */
export interface CampaignPlan {
  targetId: Id;
  medium: CampaignMedium;
  regions: readonly RegionId[];
  team: readonly Id[];
  dailyBudget: number;
  weeks?: number;
}

/** Promotion per region and audience. */
export type PromotionLevels = Partial<Record<RegionId, Partial<Record<AudienceId, number>>>>;

/** The week of a campaign a day falls in, counting from 1. */
export const campaignWeek = (startDay: number, day: number): number => Math.floor(Math.max(0, day - startDay) / 7) + 1;

/** How much a campaign has worn out by a week: 1 until the peak, then it falls a little each week, to a floor. */
export function wearOutFactor(week: number): number {
  return week <= MARKETING.peakWeek ? 1 : Math.max(MARKETING.wornFloor, 1 - MARKETING.wearOut * (week - MARKETING.peakWeek));
}

/** What the same medium for the same target within two years does to a campaign that starts or runs on `day`: ×0.5 on the day the last one ended, back to 1 in a straight line. */
export function seenBeforeFactor(state: Pick<GameState, 'day' | 'campaignHistory'>, targetId: Id, medium: CampaignMedium, day = state.day): number {
  let factor = 1;
  for (const seen of state.campaignHistory) {
    if (seen.targetId !== targetId || seen.medium !== medium) continue;
    const age = Math.max(0, day - seen.endDay);
    if (age >= MARKETING.seenBefore.days) continue;
    factor = Math.min(factor, MARKETING.seenBefore.factor + (1 - MARKETING.seenBefore.factor) * (age / MARKETING.seenBefore.days));
  }
  return factor;
}

/** What someone at work adds to a team: their skill, and how well they work today. 0 without a desk. */
function contribution(state: GameState, id: Id, desked: Desks): number {
  const marketer = state.employees.find((e) => e.id === id);
  if (!marketer || !desked.has(marketer.id)) return 0;
  return (effectiveSkill(state, marketer, desked) / 100) * workFactor(state, marketer, desked);
}

/** What a team does: the best of them, and a share of each of the others, up to a cap. */
export function teamStrength(state: GameState, team: readonly Id[], desked: Desks): number {
  const parts = team.map((id) => contribution(state, id, desked)).sort((a, b) => b - a);
  if (parts.length === 0 || parts[0] === 0) return 0;
  return Math.min(MARKETING.teamCap, parts[0]! + MARKETING.helperRate * parts.slice(1).reduce((sum, p) => sum + p, 0));
}

/** What a day's budget buys against the full price of its regions in this medium, 0–1; it grows with the square root. */
export function budgetFactor(plan: Pick<CampaignPlan, 'medium' | 'regions' | 'dailyBudget'>): number {
  const full = MARKETING.regionCost * Math.max(1, plan.regions.length) * CAMPAIGN_MEDIA[plan.medium].cost;
  return Math.sqrt(Math.min(1, plan.dailyBudget / full));
}

/**
 * Promotion a campaign builds in its regions in a week of its run: its medium's reach, the budget, the team, the wear-out, what the target
 * saw before and the marketing tech, times the drawn result (1 for a forecast).
 */
export function campaignStrength(state: GameState, plan: CampaignPlan, desked: Desks, week = 1, result = 1, day = state.day): number {
  return (
    MARKETING.maxPromotion *
    CAMPAIGN_MEDIA[plan.medium].reach *
    budgetFactor(plan) *
    teamStrength(state, plan.team, desked) *
    wearOutFactor(week) *
    seenBeforeFactor(state, plan.targetId, plan.medium, day) *
    techMultiplier(state, 'marketing') *
    result
  );
}

/** How strongly a medium speaks to an audience, 0–1. */
export const leanOf = (medium: CampaignMedium, audience: AudienceId): number => (CAMPAIGN_MEDIA[medium].leans.includes(audience) ? 1 : MARKETING.offLean);

/** Promotion level a campaign pushes towards today, per region it runs in and audience. */
export function campaignTargets(state: GameState, campaign: Campaign, desked: Desks): PromotionLevels {
  const strength = campaignStrength(state, campaign, desked, campaignWeek(campaign.startDay, state.day), campaign.result);
  const levels: PromotionLevels = {};
  for (const region of campaign.regions) levels[region] = Object.fromEntries(AUDIENCES.map((a) => [a.id, strength * leanOf(campaign.medium, a.id)]));
  return levels;
}

export function campaignTargetName(state: GameState, targetId: Id): string {
  return state.channels.find((c) => c.id === targetId)?.name ?? state.shows.find((s) => s.id === targetId)?.name ?? 'A cancelled show';
}

/** Why a medium cannot be used for a target yet, or null: the Internet for online ads and virals, merchandise in storage for a pop-up store. */
export function mediumBlocker(state: GameState, medium: CampaignMedium, targetId: Id): string | null {
  const needs = CAMPAIGN_MEDIA[medium].needs;
  if (needs === 'internet' && !ownsTech(state, 'internet')) return 'Research the Internet first.';
  if (needs === 'merchandise') {
    const isShow = state.shows.some((s) => s.id === targetId);
    const shows = isShow ? [targetId] : state.shows.map((s) => s.id);
    const stored = state.merch.items.some((i) => shows.includes(i.subject) && i.units > shopHolds(state, i));
    if (!stored) return isShow ? 'A pop-up store needs this show’s merchandise in storage.' : 'A pop-up store needs the merchandise of one of your shows in storage.';
  }
  return null;
}

/** The player's listeners per region in the last day, for a channel or a show, on average in a slot: a show's are those of the slots it airs in. */
export function targetListeners(state: GameState, targetId: Id): Partial<Record<RegionId, number>> {
  const out: Partial<Record<RegionId, number>> = {};
  for (const channel of state.lastDay?.channels ?? []) {
    if (!channel.isPlayer) continue;
    if (channel.channelId === targetId) {
      for (const [region, n] of Object.entries(channel.regionListeners) as [RegionId, number][]) out[region] = (out[region] ?? 0) + n / Math.max(1, channel.slots.length);
      continue;
    }
    const total = Object.values(channel.regionListeners).reduce((sum, n) => sum + (n ?? 0), 0);
    if (total <= 0) continue;
    const aired = channel.slots.filter((s) => s.showId === targetId);
    const slots = aired.reduce((sum, s) => sum + s.listeners, 0) / Math.max(1, aired.length);
    if (slots <= 0) continue;
    for (const [region, n] of Object.entries(channel.regionListeners) as [RegionId, number][]) out[region] = (out[region] ?? 0) + (slots * n) / total;
  }
  return out;
}

/** What a campaign should bring: the extra listeners in a slot, on average over its run, low to high. `mid` is the figure the margin is cut around. */
export function campaignForecast(state: GameState, plan: CampaignPlan, desked: Desks): { low: number; high: number; mid: number } {
  const weeks = plan.weeks ?? 1;
  const base = targetListeners(state, plan.targetId);
  const regionBase = plan.regions.reduce((sum, r) => sum + (base[r] ?? 0), 0);
  const lean = AUDIENCES.reduce((sum, a) => sum + leanOf(plan.medium, a.id), 0) / AUDIENCES.length;
  // Walk the days: promotion moves towards what the campaign builds, as it does in the game.
  let level = 0;
  let total = 0;
  for (let d = 0; d < weeks * 7; d++) {
    level += (campaignStrength(state, plan, desked, campaignWeek(0, d), 1, state.day + d) - level) * MARKETING.buildRate;
    total += level;
  }
  const average = (total / (weeks * 7)) * lean;
  const mid = regionBase * ((1 + average) ** SHARE_EXPONENT - 1) * MARKETING.listenerShare;
  const spread = CAMPAIGN_MEDIA[plan.medium].spread;
  return { low: Math.round(mid * (1 - spread)), high: Math.round(mid * (1 + spread)), mid };
}

/** The stream a campaign's result is drawn from: its own, made of the seed and the campaign's id. */
export const campaignRng = (state: Pick<GameState, 'seed'>, campaignId: Id): Rng => lifeRng({ seed: state.seed, day: 0 }, campaignId, 'campaign');

/** The result of a campaign as a factor on the forecast: within the medium's spread. */
export const drawResult = (state: Pick<GameState, 'seed'>, campaignId: Id, medium: CampaignMedium): number =>
  1 + (campaignRng(state, campaignId).next() * 2 - 1) * CAMPAIGN_MEDIA[medium].spread;

/** What a finished campaign brought, in extra listeners a slot: the middle of its forecast times its result. */
export const campaignOutcome = (campaign: Pick<Campaign, 'expected' | 'result'>): number => Math.round(((campaign.expected.low + campaign.expected.high) / 2) * campaign.result);

/** Promotion a channel's social media account gives an audience: its following, how far it reaches them, and the marketing tech. */
export function socialPromotion(state: GameState, channelId: Id, audience: AudienceId): number {
  const social = state.channels.find((c) => c.id === channelId)?.social;
  if (!social) return 0;
  return SOCIAL.maxPromotion * social.following * SOCIAL.reach[audience] * techMultiplier(state, 'marketing');
}

/** Promotion a radio station's promos and moods give every audience alike (0.25.0, #580): their value, and the marketing tech. */
export function promosPromotion(state: GameState, channelId: Id): number {
  const promos = state.channels.find((c) => c.id === channelId)?.promos;
  if (!promos) return 0;
  return PROMOS.maxPromotion * promos * techMultiplier(state, 'marketing');
}

/** The first day a planned event's team works on it: OWN_EVENT_LIMITS.teamDays before the day. */
const teamStart = (event: OwnEvent): number => event.day - OWN_EVENT_LIMITS.teamDays;

/** Marketers who run a campaign, a social media account or the team of a planned event whose last weeks have begun (a marketer does one of them). */
export function busyMarketers(state: GameState): Set<Id> {
  const busy = new Set(state.campaigns.flatMap((c) => c.team));
  for (const event of state.ownEvents) {
    if (event.status !== 'planned' || !event.team || teamStart(event) > state.day) continue;
    for (const id of Object.values(event.team)) if (id) busy.add(id);
  }
  for (const channel of state.channels) if (channel.social?.marketerId) busy.add(channel.social.marketerId);
  return busy;
}

/**
 * The marketers chosen for planned events (#793) whose last weeks start on or before `untilDay`, with the event they are on: they take no work that
 * runs that long. `Infinity` is work with no end, such as an account.
 */
export function reservedMarketers(state: GameState, untilDay: number): Map<Id, OwnEvent> {
  const reserved = new Map<Id, OwnEvent>();
  for (const event of [...state.ownEvents].sort((a, b) => a.day - b.day)) {
    if (event.status !== 'planned' || !event.team || teamStart(event) > untilDay) continue;
    for (const id of Object.values(event.team)) if (id && !reserved.has(id)) reserved.set(id, event);
  }
  return reserved;
}

/**
 * The marketers with a desk who run neither a campaign nor an account, and whose grade may lead the medium when one is given, the most skilled first.
 * With `untilDay` (the last day of the work they would take) those chosen for an event that starts by then are left out too (#793).
 */
export function freeMarketers(state: GameState, desked: Desks, medium?: CampaignMedium, untilDay?: number): Employee[] {
  const busy = busyMarketers(state);
  const reserved = untilDay === undefined ? new Map<Id, OwnEvent>() : reservedMarketers(state, untilDay);
  return state.employees.filter((e) => e.role === 'marketing' && desked.has(e.id) && !busy.has(e.id) && !reserved.has(e.id) && (!medium || mayLead(e, medium))).sort((a, b) => b.skill - a.skill);
}

/** The most skilled free marketer; with a medium, one who may lead it (0.24.0, #566). */
export const freeMarketer = (state: GameState, desked: Desks, medium?: CampaignMedium, untilDay?: number): Employee | undefined => freeMarketers(state, desked, medium, untilDay)[0];

/** Promotion for a show in its channel in a region, per audience: campaigns, social media and promos together, capped at MARKETING.maxPromotion. */
export function promotionFor(state: GameState, ids: readonly Id[], region: RegionId, audience: AudienceId): number {
  const total = ids.reduce((sum, id) => sum + (state.promotion[id]?.[region]?.[audience] ?? 0) + socialPromotion(state, id, audience) + promosPromotion(state, id), 0);
  return Math.min(MARKETING.maxPromotion, total);
}

/** Daily: pay each account's fee, and let its following grow towards what its marketer can build, or fade without one. */
export function runSocial(draft: GameState, desked: Desks): void {
  for (const channel of draft.channels) {
    const social = channel.social;
    if (!social) continue;
    spend(draft, weeklyCost(draft, SOCIAL.weeklyCost) / 7, 'marketing');
    if (!social.marketerId) {
      // An account has no end: nobody chosen for a planned event takes it (#793).
      social.marketerId = freeMarketer(draft, desked, undefined, Infinity)?.id ?? null;
      if (social.marketerId) freshWork(draft, [social.marketerId]);
    }
    const marketer = draft.employees.find((e) => e.id === social.marketerId);
    if (!marketer || !desked.has(marketer.id)) {
      social.following *= 1 - SOCIAL.fadeRate;
      continue;
    }
    const target = (effectiveSkill(draft, marketer, desked) / 100) * workFactor(draft, marketer, desked);
    social.following = Math.min(1, Math.max(0, social.following + (target - social.following) * SOCIAL.buildRate));
  }
}

/** Days before a campaign ends that the news says so. */
export const CAMPAIGN_NOTICE_DAYS = 7;

/** Puts an ended or stopped campaign in the history: the same medium for the same target works less well for two years. */
export function rememberCampaign(draft: GameState, campaign: Campaign): void {
  draft.campaignHistory.push({ targetId: campaign.targetId, medium: campaign.medium, endDay: Math.min(draft.day, campaign.endDay) } satisfies CampaignRecord);
}

/** Daily: pay for running campaigns, move promotion towards their targets, and let the rest fade. */
export function runCampaigns(draft: GameState, desked: Desks): void {
  runSocial(draft, desked);
  const targets = new Map<Id, PromotionLevels>();
  for (const campaign of draft.campaigns) {
    spend(draft, weeklyCost(draft, campaign.dailyBudget), 'marketing');
    const current = targets.get(campaign.targetId) ?? {};
    for (const [region, audiences] of Object.entries(campaignTargets(draft, campaign, desked)) as [RegionId, Partial<Record<AudienceId, number>>][]) {
      const now = (current[region] ??= {});
      for (const [audience, level] of Object.entries(audiences) as [AudienceId, number][]) now[audience] = Math.max(now[audience] ?? 0, level);
    }
    targets.set(campaign.targetId, current);
  }

  const ids = new Set([...Object.keys(draft.promotion), ...targets.keys()]);
  for (const id of ids) {
    const regions = (draft.promotion[id] ??= {});
    const regionIds = new Set([...Object.keys(regions), ...Object.keys(targets.get(id) ?? {})] as RegionId[]);
    for (const region of regionIds) {
      const levels = (regions[region] ??= {});
      for (const audience of AUDIENCES.map((a) => a.id)) {
        const level = levels[audience] ?? 0;
        const target = targets.get(id)?.[region]?.[audience];
        const next = target !== undefined ? level + (target - level) * MARKETING.buildRate : level * (1 - MARKETING.fadeRate);
        if (next < 0.001) delete levels[audience];
        else levels[audience] = next;
      }
      if (Object.keys(levels).length === 0) delete regions[region];
    }
    if (Object.keys(regions).length === 0) delete draft.promotion[id];
  }

  for (const campaign of draft.campaigns) {
    const left = campaign.endDay - (draft.day + 1);
    if (left === CAMPAIGN_NOTICE_DAYS) {
      addMessage(draft, 'info', `The campaign “${campaign.name}” ends in a week. When it is over, its effect slowly fades. Running the same medium for the same target again within two years works less well.`, undefined, 'marketing', undefined, undefined, true);
    }
    if (left > 0) continue;
    const brought = campaignOutcome(campaign);
    addMessage(draft, 'info', `The campaign “${campaign.name}” for “${campaignTargetName(draft, campaign.targetId)}” has ended. It brought about ${brought.toLocaleString('en-GB')} listeners a slot; ${campaign.expected.low.toLocaleString('en-GB')} to ${campaign.expected.high.toLocaleString('en-GB')} were expected. Its effect will slowly fade.`, undefined, 'marketing');
    rememberCampaign(draft, campaign);
  }
  draft.campaigns = draft.campaigns.filter((c) => draft.day + 1 < c.endDay);
  draft.campaignHistory = draft.campaignHistory.filter((h) => draft.day - h.endDay < MARKETING.seenBefore.days);
}
