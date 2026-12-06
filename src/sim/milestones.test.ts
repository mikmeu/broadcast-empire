import { describe, expect, it } from 'vitest';
import { MILESTONES } from '../config/balance';
import { MILESTONE_CATEGORIES, MILESTONE_LIST, type MilestoneId } from '../config/milestones';
import { poachHost, research, type ActionResult } from './actions';
import { simulateDay } from './broadcast';
import { sensibleBot } from './bots';
import { toDay } from './calendar';
import { checkMilestones, hasMilestone } from './milestones';
import { createInitialState } from './newGame';
import { unlockAll } from './unlocks';
import { poachTargets } from './poaching';
import { PLAYER, type GameState } from './state';
import { tick } from './tick';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

/** The sensible bot's station on a date, with money to spend. */
function station(year = 1970, month = 1, dayOfMonth = 1): GameState {
  const s = structuredClone(unlockAll(sensibleBot(createInitialState(1))));
  s.day = toDay(year, month, dayOfMonth);
  s.money = 1_000_000;
  // unlockAll gives the technologies of the jobs (#207), some ahead of 1970: none of them is a milestone here.
  s.techs = [];
  return s;
}

describe('milestones', () => {
  it('are a list of distinct goals', () => {
    expect(new Set(MILESTONE_LIST.map((m) => m.id)).size).toBe(MILESTONE_LIST.length);
    expect(MILESTONE_LIST.every((m) => m.name && m.description)).toBe(true);
  });

  it('a new company has none, and the first broadcast earns the first', () => {
    const s = station();
    expect(s.milestones).toEqual([]);
    const next = tick(s);
    expect(next.milestones).toEqual([{ id: 'onAir', day: 1 }]);
    expect(next.messages.filter((m) => m.text.startsWith('Milestone reached: On the air.'))).toHaveLength(1);
    expect(tick(next).milestones).toEqual([{ id: 'onAir', day: 1 }]);
  });

  it('daily results count listeners per region', () => {
    const s = station();
    for (const channel of simulateDay(s).channels) {
      const byRegion = Object.values(channel.regionListeners).reduce((sum, n) => sum + n, 0);
      expect(byRegion).toBeCloseTo(channel.slots.reduce((sum, slot) => sum + slot.listeners, 0));
    }
  });

  it.each<[MilestoneId, (s: GameState) => GameState]>([
    ['regionNumberOne', (s) => (s.rivals.flatMap((r) => r.channels).flatMap((c) => c.schedule).forEach((x) => (x.quality = 0.01)), s)],
    ['householdName', (s) => ((s.employees.find((e) => e.role === 'host')!.fame = MILESTONES.hostFame + 10), s)],
    ['aheadOfItsTime', (s) => ok(research({ ...s, researchPoints: 10_000 }, 'fmStereo'))],
    ['headhunter', (s) => { const t = poachTargets(s)[0]!; return ok(poachHost(s, t.channel.id, t.slot)); }],
    ['firstDividend', (s) => ({ ...s, day: toDay(1971, 12, 31), money: 5_000_000 })],
    ['eventBroadcaster', (s) => ({ ...s, day: toDay(1970, 6, 15), eventRights: [{ eventId: 'worldCup-1970', holderId: PLAYER }] })],
    ['year1980', (s) => ({ ...s, day: toDay(1979, 12, 31) })],
  ])('%s is reached when its condition is met, and not before', (id, arrange) => {
    const before = tick(station());
    expect(hasMilestone(before, id)).toBe(false);
    expect(hasMilestone(tick(arrange(station())), id)).toBe(true);
  });

  it('the biggest ones need a big company', () => {
    const s = tick(station());
    for (const id of ['everyRegion', 'nationwide', 'bigAudience', 'firstTv', 'fullNetwork', 'dividendsLarge', 'year2030'] as const) {
      expect(hasMilestone(s, id)).toBe(false);
    }
  });
});

/** The milestones a state has met, checked now (without playing a day). */
function met(s: GameState): Set<MilestoneId> {
  const draft = structuredClone(s);
  checkMilestones(draft);
  return new Set(draft.milestones.map((m) => m.id));
}

describe('more milestones (#520)', () => {
  it('every milestone has a tab, and the ids are all different', () => {
    expect(MILESTONE_LIST.every((m) => MILESTONE_CATEGORIES.some((c) => c.id === m.category))).toBe(true);
    expect(MILESTONE_LIST.length).toBeGreaterThanOrEqual(75);
  });

  it('the audience: a million viewers, and two and three million listeners and viewers together', () => {
    const s = station();
    expect(met(s).has('tvMillion')).toBe(false);
    expect(met({ ...s, viewers: 1_000_000 }).has('tvMillion')).toBe(true);
    const two = met({ ...s, listeners: 1_200_000, viewers: 800_000 });
    expect(two.has('audience2m')).toBe(true);
    expect(two.has('audience3m')).toBe(false);
    expect(met({ ...s, listeners: 1_500_000, viewers: 1_500_000 }).has('audience3m')).toBe(true);
  });

  it('a traffic helicopter and a third-step transmitter', () => {
    const s = station();
    expect(met(s).has('trafficHelicopter')).toBe(false);
    expect(met(s).has('transmitterTier3')).toBe(false);
    const licenses = structuredClone(s.licenses);
    licenses[0]!.transmitter = { tier: 3, since: 0 } as never;
    expect(met({ ...s, licenses }).has('transmitterTier3')).toBe(true);
  });

  it('campaigns: the first, the outdoor ones, a viral, a pop-up, guerrilla and every medium', () => {
    const s = station();
    expect(met(s).has('firstCampaign')).toBe(false);
    const run = (...media: GameState['record']['campaignMedia']) => met({ ...s, record: { ...s.record, campaignMedia: media } });
    expect(run('newspaperSmall').has('firstCampaign')).toBe(true);
    expect(run('newspaperSmall').has('outdoorCampaign')).toBe(false);
    expect(run('busShelters').has('outdoorCampaign')).toBe(true);
    expect(run('virals').has('viralCampaign')).toBe(true);
    expect(run('popUp').has('popUpCampaign')).toBe(true);
    expect(run('guerrilla').has('guerrillaCampaign')).toBe(true);
    expect(run('guerrilla').has('everyMedium')).toBe(false);
    expect(run('newspaperSmall', 'newspaperPage', 'billboards', 'busShelters', 'onlineAds', 'virals', 'conferences', 'popUp', 'guerrilla').has('everyMedium')).toBe(true);
  });

  it('merchandise sold: six steps, counted from the record', () => {
    const s = station();
    const steps: [number, MilestoneId][] = [[1_000, 'merch1k'], [5_000, 'merch5k'], [25_000, 'merch25k'], [150_000, 'merch150k'], [500_000, 'merch500k'], [2_000_000, 'merch2m']];
    for (const [units, id] of steps) {
      expect(met({ ...s, record: { ...s.record, merchSold: units - 1 } }).has(id)).toBe(false);
      expect(met({ ...s, record: { ...s.record, merchSold: units } }).has(id)).toBe(true);
    }
  });

  it('events: five, ten and 25 held, and a perfect review', () => {
    const s = station();
    expect(met({ ...s, record: { ...s.record, eventsHeld: 5 } }).has('events5')).toBe(true);
    expect(met({ ...s, record: { ...s.record, eventsHeld: 9 } }).has('events10')).toBe(false);
    expect(met({ ...s, record: { ...s.record, eventsHeld: 25 } }).has('events25')).toBe(true);
    const event = { id: 'e1', name: 'Gala', kind: 'gala', channelId: 'c', channelName: 'C', venue: 'large', venueName: 'Hall', hostId: null, broadcastOn: null, broadcastName: null, day: 1, regions: [], cost: { rent: 0, catering: 0, host: 0, broadcast: 0, total: 0 }, status: 'held', result: '', team: null } as never;
    const review = (score: number) => ({ ...s, ownEvents: [{ ...(event as object), review: { score, needs: {} } }] }) as GameState;
    expect(met(review(0.9)).has('perfectReview')).toBe(false);
    expect(met(review(1)).has('perfectReview')).toBe(true);
  });

  it('lawsuits: one, five and 25 settled, and suing a rival', () => {
    const s = station();
    expect(met(s).has('lawsuit1')).toBe(false);
    expect(met({ ...s, record: { ...s.record, lawsuitsSettled: 1 } }).has('lawsuit1')).toBe(true);
    expect(met({ ...s, record: { ...s.record, lawsuitsSettled: 5 } }).has('lawsuit5')).toBe(true);
    expect(met({ ...s, record: { ...s.record, lawsuitsSettled: 24 } }).has('lawsuit25')).toBe(false);
    expect(met({ ...s, record: { ...s.record, suedRival: true } }).has('suedRival')).toBe(true);
  });

  it('people: grades are counted among the staff you have now', () => {
    const s = station();
    const staff = (n: number, seniority: 'medior' | 'senior') => ({ ...s, employees: [...s.employees.map((e) => ({ ...e, seniority: 'junior' as const })), ...Array.from({ length: n }, (_, i) => ({ ...s.employees[0]!, id: `x${seniority}${i}`, seniority }))] });
    expect(met(s).has('firstMedior')).toBe(false); // the staff you start with don't count
    expect(met({ ...s, record: { ...s.record, gradeUps: ['medior'] } }).has('firstMedior')).toBe(true);
    expect(met(staff(1, 'medior')).has('firstMedior')).toBe(false);
    expect(met(staff(1, 'medior')).has('firstSenior')).toBe(false);
    expect(met(staff(4, 'senior')).has('fiveSeniors')).toBe(false);
    expect(met(staff(5, 'senior')).has('fiveSeniors')).toBe(true);
    expect(met(staff(5, 'medior')).has('fiveMediors')).toBe(true);
    expect(met(staff(25, 'medior')).has('staff25')).toBe(true);
    expect(met(staff(24, 'medior')).has('staff25')).toBe(false);
    expect(met(staff(50, 'senior')).has('staff50')).toBe(true);
  });

  it('managers: a head of each of the five departments, hired at least once', () => {
    const s = station();
    expect(met({ ...s, record: { ...s.record, managersHired: ['production', 'sales', 'marketing', 'research'] } }).has('allManagers')).toBe(false);
    expect(met({ ...s, record: { ...s.record, managersHired: ['production', 'sales', 'marketing', 'research', 'hr'] } }).has('allManagers')).toBe(true);
    // The head of Facilities (#600) is not one of them: the milestone reads as it did.
    expect(met({ ...s, record: { ...s.record, managersHired: ['production', 'sales', 'marketing', 'research', 'hr', 'facilities'] } }).has('allManagers')).toBe(true);
    expect(met({ ...s, record: { ...s.record, managersHired: ['production', 'sales', 'marketing', 'research', 'facilities'] } }).has('allManagers')).toBe(false);
  });

  it('host contracts: one host on 500 shows, and every host on one with at least three hosts', () => {
    const s = station();
    const host = s.employees.find((e) => e.role === 'host')!;
    const hosts = (shows: number[]) => ({ ...s, employees: [...s.employees.filter((e) => e.role !== 'host'), ...shows.map((n, i) => ({ ...host, id: `h${i}`, contract: { shows: n, endsOn: s.day + n } }))] });
    expect(met(hosts([365])).has('longContract')).toBe(false);
    expect(met(hosts([365, 500])).has('longContract')).toBe(true);
    expect(met(hosts([500, 500])).has('allLongContracts')).toBe(false);
    expect(met(hosts([500, 500, 365])).has('allLongContracts')).toBe(false);
    expect(met(hosts([500, 500, 500])).has('allLongContracts')).toBe(true);
  });

  it('morale: 70 with ten staff, 80 with twenty', () => {
    const s = station();
    const crew = (n: number, morale: number) => ({ ...s, employees: Array.from({ length: n }, (_, i) => ({ ...s.employees[0]!, id: `m${i}`, morale })) });
    expect(met(crew(9, 75)).has('morale70')).toBe(false);
    expect(met(crew(10, 69)).has('morale70')).toBe(false);
    expect(met(crew(10, 71)).has('morale70')).toBe(true);
    expect(met(crew(19, 85)).has('morale80')).toBe(false);
    expect(met(crew(20, 85)).has('morale80')).toBe(true);
  });

  it('the psychologist: coaching a host once', () => {
    const s = station();
    expect(met(s).has('psychologist')).toBe(false);
    expect(met({ ...s, record: { ...s.record, coachings: 1 } }).has('psychologist')).toBe(true);
  });

  it('a theme week booked', () => {
    const s = station();
    expect(met(s).has('themeWeek')).toBe(false);
    expect(met({ ...s, themeWeeks: [{ id: 'tw1', channelId: 'c', kind: 'x', startDay: 1, paid: 0 }] as never }).has('themeWeek')).toBe(true);
  });

  it('the company value: five steps, from five to a hundred million', () => {
    const s = station();
    expect(met(s).has('value5m')).toBe(false);
    const rich = (money: number) => met({ ...s, money });
    expect(rich(6_000_000).has('value5m')).toBe(true);
    expect(rich(6_000_000).has('value10m')).toBe(false);
    expect(rich(30_000_000).has('value25m')).toBe(true);
    expect(rich(30_000_000).has('value50m')).toBe(false);
    expect(rich(150_000_000).has('value100m')).toBe(true);
  });
});
