import { describe, expect, it } from 'vitest';
import { hire, setRoomType, startCampaign, stopCampaign, type ActionResult } from './actions';
import { autoPlaceFurniture, rentRoom, withoutRecordRooms } from './fixtures';
import { simulateDay } from './broadcast';
import { sensibleBot } from './bots';
import { campaignForecast, campaignOutcome, campaignRng, campaignStrength, promotionFor, runCampaigns, seenBeforeFactor, wearOutFactor } from './marketing';
import { createInitialState } from './newGame';
import { unlockAll } from './unlocks';
import { deskFor, deskRoomFor, employeesWithDesk } from './office';
import { removeEmployee } from './staff';
import type { GameState, Person } from './state';
import { tick, advance } from './tick';
import { CAMPAIGN_MEDIA, MARKETING, type CampaignMedium } from '../config/balance';

function ok(result: ActionResult): GameState & { lastId?: string } {
  if (!result.ok) throw new Error(result.error);
  return Object.assign(result.state, { lastId: result.id });
}
const error = (result: ActionResult) => (result.ok ? 'no error' : result.error);

/** The sensible bot's day-0 station: one channel in the Capital, five shows, free desks for two more staff. */
const station = () => structuredClone(unlockAll(sensibleBot(createInitialState(1))));

/** Adds a made-up candidate to the pool, so tests don't depend on the random pool. */
function withCandidate(state: GameState, person: Partial<Person> & Pick<Person, 'role'>): GameState & { lastId?: string } {
  const s = structuredClone(state);
  const candidate: Person = { id: `p-test-${s.nextId++}`, name: 'Test Person', skill: 80, salary: 2_000, specialties: [], fame: 0, department: null, ...person };
  s.candidates.push(candidate);
  return Object.assign(s, { lastId: candidate.id });
}

/** Hires a made-up person and gives them a desk: a workstation, or for a manager a desk in the management office. */
function hireTest(state: GameState, person: Partial<Person> & Pick<Person, 'role'>): GameState & { lastId?: string } {
  const s = withCandidate(state, person);
  const id = s.lastId!;
  const hired = ok(hire(s, id));
  for (const room of hired.rooms.filter((r) => r.type === deskRoomFor(person.role))) {
    const placed = autoPlaceFurniture(hired, room.roomId, deskFor(person.role));
    if (placed.ok) return Object.assign(ok(placed), { lastId: id });
  }
  // The office the bot built is full (its first crew has a desk each): another office takes the desk.
  const more = ok(setRoomType(ok(rentRoom({ ...hired, money: 5_000_000, floorsUnlocked: 2 }, 'L')), 'L', 'office'));
  return Object.assign(ok(autoPlaceFurniture(more, 'L', deskFor(person.role))), { lastId: id });
}

/** A campaign for the first channel, in all its regions, with the given team. */
const input = (s: GameState, team: string[], extra: Partial<Parameters<typeof startCampaign>[1]> = {}) => ({
  name: 'Test campaign', targetId: s.channels[0]!.id, medium: 'newspaperSmall' as CampaignMedium, regions: s.licenses.filter((l) => l.channelId === s.channels[0]!.id).map((l) => l.regionId),
  team, dailyBudget: 350, weeks: 4, ...extra,
});

describe('marketing', () => {
  it('needs a marketer, costs its budget and raises listeners, then fades', () => {
    let s = tick(station());
    const channelId = s.channels[0]!.id;
    expect(error(startCampaign(s, input(s, [])))).toMatch(/team/);

    const hired = hireTest(s, { role: 'marketing', skill: 100, seniority: 'senior' });
    const marketer = hired.lastId!;
    s = ok(startCampaign(hired, input(hired, [marketer], { medium: 'billboards', dailyBudget: 1_500 })));
    const listeners = (state: GameState) => simulateDay(state).channels[0]!.slots.reduce((sum, x) => sum + x.listeners, 0);
    const before = listeners(s);
    const money = s.money;
    for (let i = 0; i < 28; i++) {
      runCampaigns(s, employeesWithDesk(s));
      s.day += 1;
    }
    expect(s.money).toBeCloseTo(money - 1_500 * 28);
    expect(s.campaigns).toEqual([]);
    expect(listeners(s)).toBeGreaterThan(before * 1.05);

    const region = s.licenses.find((l) => l.channelId === channelId)!.regionId;
    const peak = s.promotion[channelId]![region]!.workers!;
    runCampaigns(s, employeesWithDesk(s));
    expect(s.promotion[channelId]![region]!.workers!).toBeLessThan(peak);
  });
});

describe('campaigns by medium, region, team and runtime (#566)', () => {
  const withMarketers = (...people: Partial<Person>[]) => {
    let s = tick(station());
    const ids: string[] = [];
    for (const person of people) {
      const hired = hireTest(s, { role: 'marketing', skill: 80, ...person });
      s = hired;
      ids.push(hired.lastId!);
    }
    return { s, ids };
  };

  describe('what a medium needs', () => {
    it('is led by a team whose best marketer has the grade of the medium', () => {
      const { s, ids } = withMarketers({ seniority: 'junior' });
      expect(error(startCampaign(s, input(s, ids, { medium: 'billboards' })))).toMatch(/medior marketer or better.*Promote one/);
      expect(error(startCampaign(s, input(s, ids, { medium: 'guerrilla' })))).toMatch(/senior marketer or better/);
      expect(startCampaign(s, input(s, ids, { medium: 'conferences' })).ok).toBe(true);
    });

    it('is led by the best of the team: a senior with a junior can run a pop-up store’s grade', () => {
      const { s, ids } = withMarketers({ seniority: 'junior' }, { seniority: 'senior' });
      expect(startCampaign(s, input(s, ids, { medium: 'guerrilla' })).ok).toBe(true);
    });

    it('gives a marketer without a grade (an old test person) any medium', () => {
      const { s, ids } = withMarketers({});
      expect(startCampaign(s, input(s, ids, { medium: 'guerrilla' })).ok).toBe(true);
    });

    it('opens online ads and virals with the Internet tech, and nothing else', () => {
      const { s, ids } = withMarketers({ seniority: 'senior' });
      s.techs = s.techs.filter((t) => t !== 'internet');
      expect(error(startCampaign(s, input(s, ids, { medium: 'onlineAds' })))).toMatch(/Internet/);
      expect(error(startCampaign(s, input(s, ids, { medium: 'virals' })))).toMatch(/Internet/);
      s.techs.push('internet');
      expect(startCampaign(s, input(s, ids, { medium: 'onlineAds' })).ok).toBe(true);
      expect(startCampaign(s, input(s, ids, { medium: 'virals' })).ok).toBe(true);
    });

    it('opens a pop-up store for a show with its merchandise in storage', () => {
      const { s, ids } = withMarketers({ seniority: 'senior' });
      const show = s.shows[0]!;
      expect(error(startCampaign(s, input(s, ids, { medium: 'popUp', targetId: show.id })))).toMatch(/merchandise in storage/);
      s.merch.items.push({ id: 'mi-test', kind: 'poster', subject: show.id, season: 1, name: 'Poster', units: 40, paid: 0, sold: [] });
      expect(startCampaign(s, input(s, ids, { medium: 'popUp', targetId: show.id })).ok).toBe(true);
      // The merchandise of another show does not open it.
      expect(error(startCampaign(s, input(s, ids, { medium: 'popUp', targetId: s.shows[1]!.id })))).toMatch(/this show’s merchandise/);
    });
  });

  describe('what a campaign is made of', () => {
    it('needs a name that is not empty or too long', () => {
      const { s, ids } = withMarketers({});
      expect(error(startCampaign(s, input(s, ids, { name: '  ' })))).toMatch(/name/);
      expect(error(startCampaign(s, input(s, ids, { name: 'x'.repeat(MARKETING.nameLength + 1) })))).toMatch(/up to/);
    });

    it('runs only where the target broadcasts, and in at least one region', () => {
      const { s, ids } = withMarketers({});
      expect(error(startCampaign(s, input(s, ids, { regions: [] })))).toMatch(/at least one region/);
      expect(error(startCampaign(s, input(s, ids, { regions: ['highlands'] })))).toMatch(/where its target broadcasts/);
    });

    it('takes one to three marketers, each with a desk and none busy', () => {
      const { s, ids } = withMarketers({}, {}, {});
      expect(startCampaign(s, input(s, ids)).ok).toBe(true);
      expect(error(startCampaign(s, input(s, [...ids, 'a fourth'])))).toMatch(/one to 3/);
      const running = ok(startCampaign(s, input(s, [ids[0]!])));
      expect(error(startCampaign(running, input(running, [ids[0]!, ids[1]!])))).toMatch(/desk and run no other/);
      expect(startCampaign(running, input(running, [ids[1]!])).ok).toBe(true);
      expect(error(startCampaign(s, input(s, [ids[0]!, ids[0]!])))).toMatch(/desk and run no other/);
    });

    it('keeps the budget and the runtime in range', () => {
      const { s, ids } = withMarketers({});
      expect(startCampaign(s, input(s, ids, { dailyBudget: MARKETING.dailyBudget.min })).ok).toBe(true);
      expect(error(startCampaign(s, input(s, ids, { dailyBudget: 25 })))).toMatch(/daily budget/);
      expect(error(startCampaign(s, input(s, ids, { dailyBudget: 3_050 })))).toMatch(/daily budget/);
      expect(error(startCampaign(s, input(s, ids, { dailyBudget: 120 })))).toMatch(/daily budget/);
      expect(startCampaign(s, input(s, ids, { weeks: 16 })).ok).toBe(true);
      expect(error(startCampaign(s, input(s, ids, { weeks: 17 })))).toMatch(/1 to 16 weeks/);
      expect(error(startCampaign(s, input(s, ids, { weeks: 0 })))).toMatch(/1 to 16 weeks/);
    });

    it('needs the money for the first week', () => {
      const { s, ids } = withMarketers({});
      s.money = 350 * 7 - 1;
      expect(error(startCampaign(s, input(s, ids)))).toMatch(/Not enough money/);
    });

    it('is paid by the day, and stopping it ends the cost', () => {
      const { s, ids } = withMarketers({});
      const running = ok(startCampaign(s, input(s, ids)));
      const money = running.money;
      runCampaigns(running, employeesWithDesk(running));
      expect(running.money).toBeCloseTo(money - 350);
      const stopped = ok(stopCampaign(running, running.campaigns[0]!.id));
      expect(stopped.campaigns).toEqual([]);
      expect(stopped.campaignHistory).toHaveLength(1);
    });
  });

  describe('how strong it is', () => {
    it('grows with the budget (by its square root) and shrinks as regions are added', () => {
      const { s, ids } = withMarketers({ seniority: 'senior', skill: 100 });
      const desked = employeesWithDesk(s);
      const plan = { ...input(s, ids, { medium: 'billboards' }), regions: ['capital' as const] };
      const small = campaignStrength(s, { ...plan, dailyBudget: 100 }, desked);
      const big = campaignStrength(s, { ...plan, dailyBudget: 400 }, desked);
      expect(big / small).toBeCloseTo(2, 1);
      const wide = campaignStrength(s, { ...plan, dailyBudget: 100, regions: ['capital', 'north', 'coast', 'heartland'] }, desked);
      expect(wide).toBeLessThan(small);
      // At the full price of the region's medium the budget stops buying more.
      expect(campaignStrength(s, { ...plan, dailyBudget: 3_000 }, desked)).toBeCloseTo(campaignStrength(s, { ...plan, dailyBudget: 1_000 }, desked));
    });

    it('is worth more with more reach, and a better marketer, and a team helps a little', () => {
      const { s, ids } = withMarketers({ skill: 100 }, { skill: 50 });
      const desked = employeesWithDesk(s);
      const plan = { ...input(s, [ids[0]!]), dailyBudget: 3_000, regions: ['capital' as const] };
      expect(campaignStrength(s, { ...plan, medium: 'newspaperPage' }, desked)).toBeGreaterThan(campaignStrength(s, plan, desked));
      expect(campaignStrength(s, plan, desked)).toBeGreaterThan(campaignStrength(s, { ...plan, team: [ids[1]!] }, desked));
      const team = campaignStrength(s, { ...plan, team: ids }, desked);
      expect(team).toBeGreaterThan(campaignStrength(s, plan, desked));
      expect(team).toBeLessThan(campaignStrength(s, plan, desked) * (1 + MARKETING.helperRate));
    });

    it('wears out after its peak, down to a floor', () => {
      expect(wearOutFactor(1)).toBe(1);
      expect(wearOutFactor(MARKETING.peakWeek)).toBe(1);
      expect(wearOutFactor(MARKETING.peakWeek + 1)).toBeCloseTo(1 - MARKETING.wearOut);
      expect(wearOutFactor(MARKETING.peakWeek + 2)).toBeLessThan(wearOutFactor(MARKETING.peakWeek + 1));
      expect(wearOutFactor(16)).toBe(MARKETING.wornFloor);
    });

    it('is weaker when the target saw the same medium within two years, and recovers in a straight line', () => {
      const { s } = withMarketers({});
      const id = s.channels[0]!.id;
      s.campaignHistory = [{ targetId: id, medium: 'billboards', endDay: s.day }];
      expect(seenBeforeFactor(s, id, 'billboards')).toBeCloseTo(MARKETING.seenBefore.factor);
      expect(seenBeforeFactor(s, id, 'billboards', s.day + 365)).toBeCloseTo((1 + MARKETING.seenBefore.factor) / 2, 1);
      expect(seenBeforeFactor(s, id, 'billboards', s.day + MARKETING.seenBefore.days)).toBe(1);
      expect(seenBeforeFactor(s, id, 'virals')).toBe(1);
      expect(seenBeforeFactor(s, s.shows[0]!.id, 'billboards')).toBe(1);
    });

    it('is kept in the history for two years only', () => {
      const { s, ids } = withMarketers({});
      s.money = 1e9;
      let running = ok(startCampaign(s, input(s, ids, { weeks: 1 })));
      running = advance(running, 8);
      expect(running.campaigns).toEqual([]);
      expect(running.campaignHistory).toHaveLength(1);
      running = advance(running, MARKETING.seenBefore.days);
      expect(running.campaignHistory).toEqual([]);
    });
  });

  describe('promotion per region', () => {
    it('counts only in the region it was built in', () => {
      const { s } = withMarketers({});
      const id = s.channels[0]!.id;
      s.promotion = { [id]: { capital: { teens: 0.2 } } };
      expect(promotionFor(s, [id], 'capital', 'teens')).toBeCloseTo(0.2);
      expect(promotionFor(s, [id], 'north', 'teens')).toBe(0);
      expect(promotionFor(s, [id], 'capital', 'seniors')).toBe(0);
    });

    it('builds in each region of a campaign and leans to the audiences of its medium', () => {
      const { s, ids } = withMarketers({ skill: 100 });
      const running = ok(startCampaign(s, input(s, ids, { dailyBudget: 1_000 })));
      for (let i = 0; i < 20; i++) runCampaigns(running, employeesWithDesk(running));
      const id = running.channels[0]!.id;
      const levels = running.promotion[id]!.capital!;
      expect(levels.seniors!).toBeGreaterThan(levels.teens!);
      expect(levels.seniors! / levels.teens!).toBeCloseTo(1 / MARKETING.offLean, 1);
    });
  });

  describe('the draw', () => {
    it('is the same for the same seed and campaign, and inside the medium’s margin', () => {
      const { s, ids } = withMarketers({});
      const a = ok(startCampaign(s, input(s, ids, { medium: 'conferences' }))).campaigns[0]!;
      const b = ok(startCampaign(structuredClone(s), input(s, ids, { medium: 'conferences' }))).campaigns[0]!;
      expect(a.result).toBe(b.result);
      expect(Math.abs(a.result - 1)).toBeLessThanOrEqual(CAMPAIGN_MEDIA.conferences.spread);
      expect(campaignRng(s, a.id).next()).toBe(campaignRng(s, a.id).next());
      const other = { ...s, seed: s.seed + 1 };
      expect(campaignRng(other, a.id).next()).not.toBe(campaignRng(s, a.id).next());
    });

    it('does not move the main random stream', () => {
      const { s, ids } = withMarketers({});
      const state = s.rngState;
      expect(ok(startCampaign(s, input(s, ids))).rngState).toBe(state);
    });
  });

  describe('the forecast', () => {
    it('is a range around the middle, wider for a risky medium, and grows with the budget', () => {
      const { s, ids } = withMarketers({ skill: 100, seniority: 'senior' });
      const desked = employeesWithDesk(s);
      const safe = campaignForecast(s, input(s, ids, { medium: 'newspaperPage' }), desked);
      const risky = campaignForecast(s, input(s, ids, { medium: 'virals' }), desked);
      expect(safe.low).toBeLessThanOrEqual(safe.high);
      expect((risky.high - risky.low) / risky.mid).toBeGreaterThan((safe.high - safe.low) / safe.mid);
      expect(campaignForecast(s, input(s, ids, { dailyBudget: 1_000 }), desked).mid).toBeGreaterThan(campaignForecast(s, input(s, ids, { dailyBudget: 100 }), desked).mid);
    });

    it('is shown on the campaign and holds what it brought when it ends, inside the margin', () => {
      const { s, ids } = withMarketers({ skill: 100 });
      const running = ok(startCampaign(s, input(s, ids)));
      const campaign = running.campaigns[0]!;
      expect(campaign.expected.high).toBeGreaterThanOrEqual(campaign.expected.low);
      expect(campaignOutcome(campaign)).toBeGreaterThanOrEqual(campaign.expected.low - 1);
      expect(campaignOutcome(campaign)).toBeLessThanOrEqual(campaign.expected.high + 1);
      const done = advance(running, 4 * 7 + 1);
      const texts = done.messages.map((m) => m.text);
      expect(texts.some((t) => /ends in a week/.test(t))).toBe(true);
      expect(texts.some((t) => /“Test campaign” for .* has ended. It brought about .* listeners a slot; .* to .* were expected/.test(t))).toBe(true);
    });

    it('lands near what a seeded game really gains', () => {
      let { s, ids } = withMarketers({ skill: 100, seniority: 'senior' });
      s = advance(s, 7);
      const listeners = (state: GameState) => simulateDay(state).channels[0]!.slots.reduce((sum, x) => sum + x.listeners, 0);
      const plan = input(s, ids, { medium: 'billboards', dailyBudget: 1_500, weeks: 4 });
      const forecast = campaignForecast(s, plan, employeesWithDesk(s));
      const base = s.promotion;
      s = ok(startCampaign(s, plan));
      s.campaigns[0]!.result = 1;
      let extra = 0;
      for (let d = 0; d < 28; d++) {
        const without = structuredClone(s);
        without.promotion = structuredClone(base);
        extra += listeners(s) - listeners(without);
        runCampaigns(s, employeesWithDesk(s));
        s.day += 1;
      }
      // The forecast is per slot, on average.
      const measured = extra / 28 / simulateDay(s).channels[0]!.slots.length;      expect(measured).toBeGreaterThan(0);
      expect(forecast.mid / measured).toBeGreaterThan(0.6);
      expect(forecast.mid / measured).toBeLessThan(1.6);
    });
  });

  describe('when staff leave', () => {
    it('goes on without a marketer who leaves the team, and ends when nobody is left', () => {
      const { s, ids } = withMarketers({}, {});
      const running = ok(startCampaign(s, input(s, ids)));
      removeEmployee(running, ids[0]!);
      expect(running.campaigns[0]!.team).toEqual([ids[1]!]);
      removeEmployee(running, ids[1]!);
      expect(running.campaigns).toEqual([]);
      expect(running.campaignHistory).toHaveLength(1);
    });
  });
});

// From version013.
{
  /** A radio station from the sensible test player, a month on the air, with everything open and money to spare. */
  const aStation = (days = 30): GameState => {
    // Without the library and post room the bot keeps its records in (0.18.0): the tests below build rooms where the game proposes them.
    const s = structuredClone(withoutRecordRooms(unlockAll(advance(sensibleBot(createInitialState(1)), days))));
    s.money = 3_000_000;
    s.floorsUnlocked = 2;
    return s;
  };

  describe('version 0.13.0', () => {
    describe('campaigns that end (R90)', () => {
      it('a campaign gives its notice a week before and ends on its day, and does not start again', () => {
        let s = aStation();
        const hired = hireTest(s, { role: 'marketing' });
        s = ok(startCampaign(hired, input(hired, [hired.lastId!])));
        const notices = advance(s, 4 * 7 + 1);
        expect(notices.campaigns).toEqual([]);
        const texts = notices.messages.map((m) => m.text);
        expect(texts.some((t) => /ends in a week/.test(t))).toBe(true);
        expect(texts.some((t) => /has ended/.test(t))).toBe(true);
      });
    });
  });
}
