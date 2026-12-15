// Milestones: each is reached once, recorded in the state with the day, and
// announced. See config/milestones.ts for the list.

import { ACTIVE_REGIONS, CAMPAIGN_MEDIA, MAX_PLAYER_CHANNELS, MILESTONES } from '../config/balance';
import { levelOf } from '../config/levels';
import { MILESTONE_LIST, type MilestoneId } from '../config/milestones';
import { TECHS, getTech } from '../config/tech';
import { FEATURES, UNLOCKS } from '../config/unlocks';
import type { Medium, RegionId } from '../config/world';
import type { CampaignMedium } from '../config/balance';
import { isMarketLeader } from './broadcast';
import { toCalendarDate } from './calendar';
import { companyValue, runningResult } from './economy';
import { playerEvent } from './events';
import { addXp, checkLevels } from './levels';
import { DEPARTMENT_NAMES } from './staff';
import { PLAYER, addMessage, type ChannelDay, type Department, type GameState } from './state';
import { transmitterTier } from './transmitters';
import { averageMorale } from './upkeep';

/** The player's channels that broadcast yesterday. */
const onAir = (state: GameState, medium?: Medium): ChannelDay[] =>
  state.lastDay?.channels.filter((c) => c.isPlayer && c.onAir && (!medium || c.medium === medium)) ?? [];

const leads = (state: GameState, medium: Medium) => {
  const report = state.weeklyReports[state.weeklyReports.length - 1];
  return report !== undefined && isMarketLeader(report, medium);
};

const radioIn = (state: GameState, regionId: RegionId) =>
  (state.lastDay?.channels ?? []).filter((c) => c.medium === 'radio').map((c) => ({ channel: c, listeners: c.regionListeners[regionId] ?? 0 }));

/** True if one of the player's radio channels had the most listeners of any channel in the region yesterday. */
function hasTopChannel(state: GameState, regionId: RegionId): boolean {
  const top = radioIn(state, regionId).sort((a, b) => b.listeners - a.listeners)[0];
  return top !== undefined && top.listeners > 0 && top.channel.isPlayer;
}

/** True if the player's radio channels together had more listeners in the region than each rival's. */
function leadsRegion(state: GameState, regionId: RegionId): boolean {
  const totals = new Map<string, number>();
  for (const { channel, listeners } of radioIn(state, regionId)) totals.set(channel.ownerId, (totals.get(channel.ownerId) ?? 0) + listeners);
  const player = totals.get(PLAYER) ?? 0;
  return player > 0 && [...totals].every(([owner, n]) => owner === PLAYER || n < player);
}

const year = (state: GameState) => toCalendarDate(state.day).year;
const stillOnAir = (from: number) => (state: GameState) => year(state) >= from && onAir(state).length > 0;

/** A grade you have given: someone promoted to it. Those you hire or start with come at theirs, so they don't count (and the tutorial's hires don't move the first levels). */
const given = (s: GameState, of: 'medior' | 'senior') => s.record.gradeUps.includes(of);
/** The company's worth, worked out once for the five value milestones of a daily check (it adds up every piece of furniture). */
let worth: number | null = null;
const value = (s: GameState) => (worth ??= companyValue(s));
const grade = (s: GameState, ...of: ('medior' | 'senior')[]) => s.employees.filter((e) => e.seniority !== undefined && of.includes(e.seniority as 'medior' | 'senior')).length;
const hosts = (s: GameState) => s.employees.filter((e) => e.role === 'host');
const ran = (s: GameState, ...media: CampaignMedium[]) => media.some((m) => s.record.campaignMedia.includes(m));
const spirit = (s: GameState, n: number) => s.employees.length >= MILESTONES.morale[n]!.staff && averageMorale(s) >= MILESTONES.morale[n]!.morale;

const CHECKS: Record<MilestoneId, (state: GameState) => boolean> = {
  onAir: (s) => onAir(s).length > 0,
  firstMonth: (s) => {
    const first = s.milestones.find((m) => m.id === 'onAir');
    return first !== undefined && s.day - first.day >= MILESTONES.firstMonthDays;
  },
  // By the running result, like the monthly report and Penny: a month of shopping can still be one that pays its way.
  firstProfit: (s) => s.monthlyReports.some((r) => runningResult(r) > 0),
  firstSponsor: (s) => s.contracts.length > 0,
  regionNumberOne: (s) => ACTIVE_REGIONS.some((r) => hasTopChannel(s, r)),
  radioLeader: (s) => leads(s, 'radio'),
  everyRegion: (s) => ACTIVE_REGIONS.every((r) => leadsRegion(s, r)),
  twoRegions: (s) => new Set(onAir(s).flatMap((c) => s.licenses.filter((l) => l.channelId === c.channelId).map((l) => l.regionId))).size >= 2,
  nationwide: (s) => onAir(s).some((c) => ACTIVE_REGIONS.every((r) => s.licenses.some((l) => l.channelId === c.channelId && l.regionId === r))),
  bigAudience: (s) => s.listeners >= MILESTONES.listeners,
  tvLicense: (s) => s.licenses.some((l) => l.medium === 'tv'),
  firstTv: (s) => onAir(s, 'tv').length > 0,
  tvLeader: (s) => leads(s, 'tv'),
  fullNetwork: (s) => onAir(s).length >= MAX_PLAYER_CHANNELS,
  householdName: (s) => s.employees.some((e) => e.role === 'host' && e.fame >= MILESTONES.hostFame),
  headhunter: (s) => s.lastPoachDay !== null,
  // Awards bring prestige too (0.18.0): the event itself is what counts.
  firstEvent: (s) => s.ownEvents.some((e) => e.status === 'held'),
  prestigious: (s) => s.prestige >= MILESTONES.prestige,
  awardWinner: (s) => s.awards.past.some((night) => night.nominees.some((n) => n.won && n.ownerId === PLAYER)),
  happyOffice: (s) => s.employees.length >= MILESTONES.happyStaff && averageMorale(s) >= MILESTONES.happyMorale,
  aheadOfItsTime: (s) => s.techs.some((id) => getTech(id).year > year(s)),
  fullTechTree: (s) => s.techs.length >= TECHS.length,
  eventBroadcaster: (s) => playerEvent(s) !== null,
  firstDividend: (s) => s.dividendsPaid > 0,
  dividendsSmall: (s) => s.dividendsPaid >= MILESTONES.dividends[0],
  dividendsMedium: (s) => s.dividendsPaid >= MILESTONES.dividends[1],
  dividendsLarge: (s) => s.dividendsPaid >= MILESTONES.dividends[2],
  year1980: stillOnAir(1980),
  year1990: stillOnAir(1990),
  year2000: stillOnAir(2000),
  year2010: stillOnAir(2010),
  year2020: stillOnAir(2020),
  year2030: stillOnAir(2030),
  // Added in 0.24.0 (#520)
  tvMillion: (s) => s.viewers >= MILESTONES.viewers,
  audience2m: (s) => s.listeners + s.viewers >= MILESTONES.audience[0],
  audience3m: (s) => s.listeners + s.viewers >= MILESTONES.audience[1],
  transmitterTier3: (s) => s.licenses.some((l) => transmitterTier(l) >= 3),
  trafficHelicopter: (s) => s.helicopter !== null,
  firstCampaign: (s) => s.record.campaignMedia.length > 0,
  outdoorCampaign: (s) => ran(s, 'billboards', 'busShelters'),
  viralCampaign: (s) => ran(s, 'virals'),
  popUpCampaign: (s) => ran(s, 'popUp'),
  guerrillaCampaign: (s) => ran(s, 'guerrilla'),
  everyMedium: (s) => (Object.keys(CAMPAIGN_MEDIA) as CampaignMedium[]).every((m) => s.record.campaignMedia.includes(m)),
  themeWeek: (s) => s.themeWeeks.length > 0,
  events5: (s) => s.record.eventsHeld >= MILESTONES.events[0],
  events10: (s) => s.record.eventsHeld >= MILESTONES.events[1],
  events25: (s) => s.record.eventsHeld >= MILESTONES.events[2],
  perfectReview: (s) => s.ownEvents.some((e) => e.status === 'held' && (e.review?.score ?? 0) >= 1),
  merch1k: (s) => s.record.merchSold >= MILESTONES.merch[0],
  merch5k: (s) => s.record.merchSold >= MILESTONES.merch[1],
  merch25k: (s) => s.record.merchSold >= MILESTONES.merch[2],
  merch150k: (s) => s.record.merchSold >= MILESTONES.merch[3],
  merch500k: (s) => s.record.merchSold >= MILESTONES.merch[4],
  merch2m: (s) => s.record.merchSold >= MILESTONES.merch[5],
  // The staff you have now, not everyone you have ever had.
  firstMedior: (s) => given(s, 'medior'),
  firstSenior: (s) => given(s, 'senior'),
  fiveMediors: (s) => grade(s, 'medior') >= MILESTONES.grades.few,
  fiveSeniors: (s) => grade(s, 'senior') >= MILESTONES.grades.few,
  staff25: (s) => grade(s, 'medior', 'senior') >= MILESTONES.grades.many,
  staff50: (s) => grade(s, 'medior', 'senior') >= MILESTONES.grades.most,
  allManagers: (s) => (Object.keys(DEPARTMENT_NAMES) as Department[]).filter((d) => d !== 'facilities').every((d) => s.record.managersHired.includes(d)),
  longContract: (s) => hosts(s).some((e) => (e.contract?.shows ?? 0) >= MILESTONES.longContract),
  allLongContracts: (s) => hosts(s).length >= MILESTONES.longContractHosts && hosts(s).every((e) => (e.contract?.shows ?? 0) >= MILESTONES.longContract),
  morale70: (s) => spirit(s, 0),
  morale80: (s) => spirit(s, 1),
  psychologist: (s) => s.record.coachings > 0,
  lawsuit1: (s) => s.record.lawsuitsSettled >= MILESTONES.lawsuits[0],
  lawsuit5: (s) => s.record.lawsuitsSettled >= MILESTONES.lawsuits[1],
  lawsuit25: (s) => s.record.lawsuitsSettled >= MILESTONES.lawsuits[2],
  suedRival: (s) => s.record.suedRival,
  value5m: (s) => value(s) >= MILESTONES.value[0],
  value10m: (s) => value(s) >= MILESTONES.value[1],
  value25m: (s) => value(s) >= MILESTONES.value[2],
  value50m: (s) => value(s) >= MILESTONES.value[3],
  value100m: (s) => value(s) >= MILESTONES.value[4],
};

/** The milestones added in 0.24.0 (#520): a game from before gets the ones it has met already, quietly. */
const NEW_MILESTONES = MILESTONE_LIST.slice(MILESTONE_LIST.findIndex((m) => m.id === 'tvMillion'));

/**
 * Save migration (0.24.0, #520): records the new milestones a loaded game has already met, on the day it loads, with their XP, and sends no
 * e-mail. The level they reach is paid the next day as usual. Returns the XP given.
 */
export function catchUpMilestones(draft: GameState): number {
  let given = 0;
  worth = null;
  for (const milestone of NEW_MILESTONES) {
    if (hasMilestone(draft, milestone.id) || !CHECKS[milestone.id](draft)) continue;
    draft.milestones.push({ id: milestone.id, day: draft.day });
    given += milestone.xp;
  }
  addXp(draft, given);
  return given;
}

export const hasMilestone = (state: GameState, id: MilestoneId) => state.milestones.some((m) => m.id === id);

/** Daily: record and announce every milestone reached for the first time, and add its XP; then pay the levels the XP reaches. */
export function checkMilestones(draft: GameState): void {
  worth = null;
  for (const milestone of MILESTONE_LIST) {
    if (hasMilestone(draft, milestone.id) || !CHECKS[milestone.id](draft)) continue;
    draft.milestones.push({ id: milestone.id, day: draft.day });
    addXp(draft, milestone.xp);
    addMessage(draft, 'good', `Milestone reached: ${milestone.name}. +${milestone.xp} XP.\n\n${milestone.thanks}`, 'milestone', undefined, undefined, 'milestones');
  }
  checkLevels(draft);
  openFeatures(draft);
}

/** Opens what the company level (or a milestone) reached so far opens, each with news about the window it is in. */
function openFeatures(draft: GameState): void {
  const level = levelOf(draft.xp);
  for (const feature of FEATURES) {
    const unlock = UNLOCKS[feature];
    if (draft.unlocked.includes(feature) || (level < unlock.level && !(unlock.milestone && hasMilestone(draft, unlock.milestone)))) continue;
    draft.unlocked.push(feature);
    addMessage(draft, 'good', `${unlock.name} ${unlock.plural ? 'are' : 'is'} open: ${unlock.opens}.`, undefined, unlock.window);
  }
}
