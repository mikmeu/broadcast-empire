// Marketing campaigns and the promotion they build up.

import { MARKETING, SOCIAL } from '../config/balance';
import { AUDIENCES, type AudienceId } from '../config/world';
import { automatingManager } from './automation';
import { freshWork } from './boredom';
import { spend, weeklyCost } from './economy';
import { campaignCap } from './grades';
import type { Desks } from './office';
import { effectiveSkill } from './staff';
import { isUnlocked } from './unlocks';
import { techMultiplier } from './tech';
import { workFactor } from './upkeep';
import { addMessage, type Campaign, type CampaignAudience, type Employee, type GameState, type Id } from './state';

/**
 * Promotion a campaign builds per targeted audience: grows with the square root
 * of the budget and with the marketer's skill; "all audiences" is weaker per audience.
 */
export function campaignStrength(
  state: GameState,
  marketer: Employee,
  weeklyBudget: number,
  audience: CampaignAudience,
  desked: Desks,
): number {
  if (!desked.has(marketer.id)) return 0;
  return (
    MARKETING.maxPromotion *
    Math.sqrt(Math.min(1, weeklyBudget / MARKETING.fullBudget)) *
    (effectiveSkill(state, marketer, desked) / 100) *
    workFactor(state, marketer, desked) *
    (audience === 'all' ? MARKETING.allAudiences : 1) *
    techMultiplier(state, 'marketing')
  );
}

/** Promotion level a campaign pushes towards, per audience it targets. */
export function campaignTargets(state: GameState, campaign: Campaign, desked: Desks): Partial<Record<AudienceId, number>> {
  const marketer = state.employees.find((e) => e.id === campaign.marketerId);
  if (!marketer) return {};
  const strength = campaignStrength(state, marketer, campaign.weeklyBudget, campaign.audience, desked);
  if (campaign.audience === 'all') return Object.fromEntries(AUDIENCES.map((a) => [a.id, strength]));
  return { [campaign.audience]: strength };
}

export function campaignTargetName(state: GameState, targetId: Id): string {
  return state.channels.find((c) => c.id === targetId)?.name ?? state.shows.find((s) => s.id === targetId)?.name ?? 'A cancelled show';
}

/** Promotion a channel's social media account gives an audience: its following, how far it reaches them, and the marketing tech. */
export function socialPromotion(state: GameState, channelId: Id, audience: AudienceId): number {
  const social = state.channels.find((c) => c.id === channelId)?.social;
  if (!social) return 0;
  return SOCIAL.maxPromotion * social.following * SOCIAL.reach[audience] * techMultiplier(state, 'marketing');
}

/** Marketers who run a campaign or a social media account (a marketer does one or the other). */
export function busyMarketers(state: GameState): Set<Id> {
  const busy = new Set(state.campaigns.map((c) => c.marketerId));
  for (const channel of state.channels) if (channel.social?.marketerId) busy.add(channel.social.marketerId);
  return busy;
}

/** The most skilled marketer with a desk who runs neither a campaign nor an account, and whose grade allows the weekly budget when one is given (0.24.0, #559). */
export function freeMarketer(state: GameState, desked: Desks, budget = 0): Employee | undefined {
  const busy = busyMarketers(state);
  return state.employees.filter((e) => e.role === 'marketing' && desked.has(e.id) && !busy.has(e.id) && campaignCap(e) >= budget).sort((a, b) => b.skill - a.skill)[0];
}

/** Promotion for a show in its channel, per audience: campaigns and social media together, capped at MARKETING.maxPromotion. */
export function promotionFor(state: GameState, ids: readonly Id[], audience: AudienceId): number {
  const total = ids.reduce((sum, id) => sum + (state.promotion[id]?.[audience] ?? 0) + socialPromotion(state, id, audience), 0);
  return Math.min(MARKETING.maxPromotion, total);
}

/** Daily: pay each account's fee, and let its following grow towards what its marketer can build, or fade without one. */
export function runSocial(draft: GameState, desked: Desks): void {
  for (const channel of draft.channels) {
    const social = channel.social;
    if (!social) continue;
    spend(draft, weeklyCost(draft, SOCIAL.weeklyCost) / 7, 'marketing');
    if (!social.marketerId) {
      social.marketerId = freeMarketer(draft, desked)?.id ?? null;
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

/** Days before a campaign ends that the news says so, unless it repeats. */
export const CAMPAIGN_NOTICE_DAYS = 7;

/** Daily: pay for running campaigns, move promotion towards their targets, and let the rest fade. */
export function runCampaigns(draft: GameState, desked: Desks): void {
  runSocial(draft, desked);
  const targets = new Map<Id, Partial<Record<AudienceId, number>>>();
  for (const campaign of draft.campaigns) {
    spend(draft, weeklyCost(draft, campaign.weeklyBudget) / 7, 'marketing');
    const levels = campaignTargets(draft, campaign, desked);
    const current = targets.get(campaign.targetId) ?? {};
    for (const [audience, level] of Object.entries(levels) as [AudienceId, number][]) {
      current[audience] = Math.max(current[audience] ?? 0, level);
    }
    targets.set(campaign.targetId, current);
  }

  const ids = new Set([...Object.keys(draft.promotion), ...targets.keys()]);
  for (const id of ids) {
    const levels = (draft.promotion[id] ??= {});
    for (const audience of AUDIENCES.map((a) => a.id)) {
      const level = levels[audience] ?? 0;
      const target = targets.get(id)?.[audience];
      const next = target !== undefined ? level + (target - level) * MARKETING.buildRate : level * (1 - MARKETING.fadeRate);
      if (next < 0.001) delete levels[audience];
      else levels[audience] = next;
    }
    if (Object.keys(levels).length === 0) delete draft.promotion[id];
  }

  // Repeating needs a Marketing manager at work (0.24.0, #511); a campaign that repeated before there was one goes on until it is stopped.
  const manager = automatingManager(draft, 'marketing', desked);
  for (const campaign of draft.campaigns) {
    const name = campaignTargetName(draft, campaign.targetId);
    const left = campaign.endDay - (draft.day + 1);
    const repeats = campaign.repeat && (!!manager || !!campaign.keepsRepeating);
    if (left === CAMPAIGN_NOTICE_DAYS && !repeats) {
      const why = campaign.repeat ? ' It is set to start again, but no Marketing manager is at work to do it.' : isUnlocked(draft, 'marketingManager') ? ' In Marketing it can be extended, or, with a Marketing manager at work, set to start again by itself.' : ' In Marketing it can be extended.';
      addMessage(draft, 'info', `The campaign for “${name}” ends in a week.${why}`, undefined, 'marketing');
    }
    if (left > 0) continue;
    // A campaign that repeats starts again at once, as long as the money is there for its first week.
    if (repeats && draft.money >= weeklyCost(draft, campaign.weeklyBudget)) {
      campaign.endDay += campaign.weeks * 7;
      continue;
    }
    const stopped = campaign.repeat ? (repeats ? ': there was not the money to start it again' : ': no Marketing manager was at work to start it again') : '';
    addMessage(draft, 'info', `The campaign for “${name}” has ended${stopped}; its effect will slowly fade.`, undefined, 'marketing');
  }
  draft.campaigns = draft.campaigns.filter((c) => draft.day + 1 < c.endDay);
}
