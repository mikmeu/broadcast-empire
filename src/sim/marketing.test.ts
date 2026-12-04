import { describe, expect, it } from 'vitest';
import { hire, startCampaign, type ActionResult, extendCampaign, setCampaignRepeat } from './actions';
import { autoPlaceFurniture, withoutRecordRooms } from './fixtures';
import { simulateDay } from './broadcast';
import { sensibleBot } from './bots';
import { runCampaigns } from './marketing';
import { createInitialState } from './newGame';
import { unlockAll } from './unlocks';
import { deskFor, deskRoomFor, employeesWithDesk } from './office';
import type { GameState, Person } from './state';
import { tick, advance } from './tick';
import { MARKETING } from '../config/balance';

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
  const candidate: Person = { id: `p-test-${s.candidates.length}`, name: 'Test Person', skill: 80, salary: 2_000, specialties: [], fame: 0, department: null, ...person };
  s.candidates.push(candidate);
  return Object.assign(s, { lastId: candidate.id });
}

/** Hires a made-up person and gives them a desk: a workstation, or for a manager a desk in the management office. */
function hireTest(state: GameState, person: Partial<Person> & Pick<Person, 'role'>): GameState & { lastId?: string } {
  const s = withCandidate(state, person);
  const id = s.lastId!;
  const room = s.rooms.find((r) => r.type === deskRoomFor(person.role))!.roomId;
  return Object.assign(ok(autoPlaceFurniture(ok(hire(s, id)), room, deskFor(person.role))), { lastId: id });
}

describe('marketing', () => {
  it('needs a marketer, costs its budget and raises listeners, then fades', () => {
    let s = tick(station());
    const channelId = s.channels[0]!.id;
    const input = { targetId: channelId, audience: 'all' as const, weeklyBudget: 10_000, weeks: 4 };
    expect(error(startCampaign(s, input))).toMatch(/marketer/);

    s = ok(startCampaign(hireTest(s, { role: 'marketing', skill: 100 }), input));
    const listeners = (state: GameState) => simulateDay(state).channels[0]!.slots.reduce((sum, x) => sum + x.listeners, 0);
    const before = listeners(s);
    const money = s.money;
    for (let i = 0; i < 28; i++) {
      runCampaigns(s, employeesWithDesk(s));
      s.day += 1;
    }
    expect(s.money).toBeCloseTo(money - 40_000);
    expect(s.campaigns).toEqual([]);
    expect(listeners(s)).toBeGreaterThan(before * 1.1);

    const peak = s.promotion[channelId]!.workers!;
    runCampaigns(s, employeesWithDesk(s));
    expect(s.promotion[channelId]!.workers!).toBeLessThan(peak);
  });
});

describe('campaign sizes by grade (#559)', () => {
  const input = (s: GameState, weeklyBudget: number) => ({ targetId: s.channels[0]!.id, audience: 'all' as const, weeklyBudget, weeks: 4 });
  const marketer = (seniority: 'junior' | 'medior' | 'senior') => hireTest(tick(station()), { role: 'marketing', skill: 100, seniority });

  it('refuses a junior more than €2,500 a week, and tells why', () => {
    const s = marketer('junior');
    expect(error(startCampaign(s, input(s, 5_000)))).toMatch(/No free marketer may run €5,000 a week.*Promote one/);
    expect(startCampaign(s, input(s, 2_500)).ok).toBe(true);
  });

  it('lets a medior run €5,000 but not €10,000, and a senior anything', () => {
    const medior = marketer('medior');
    expect(startCampaign(medior, input(medior, 5_000)).ok).toBe(true);
    expect(startCampaign(medior, input(medior, 10_000)).ok).toBe(false);
    const senior = marketer('senior');
    expect(startCampaign(senior, input(senior, 10_000)).ok).toBe(true);
  });

  it('gives a big campaign to the free marketer whose grade allows it, not the most skilled', () => {
    let s = hireTest(tick(station()), { role: 'marketing', skill: 95, seniority: 'junior' });
    const junior = s.lastId!;
    s = hireTest(s, { role: 'marketing', skill: 60, seniority: 'senior' });
    const senior = s.lastId!;
    expect(ok(startCampaign(s, input(s, 2_500))).campaigns[0]!.marketerId).toBe(junior);
    expect(ok(startCampaign(s, input(s, 10_000))).campaigns[0]!.marketerId).toBe(senior);
  });
});

describe('repeating campaigns need a Marketing manager (#511)', () => {
  /** A marketer and a head of Marketing at work, and a campaign. `head` false: no head. */
  function running(head: boolean): GameState {
    let s = tick(station());
    s = hireTest(s, { role: 'marketing', skill: 100 });
    if (head) s = hireTest(s, { role: 'manager', department: 'marketing', skill: 80 });
    return ok(startCampaign(s, { targetId: s.channels[0]!.id, audience: 'all', weeklyBudget: MARKETING.budgets[0]!, weeks: 4 }));
  }

  it('cannot be set to repeat without a head of Marketing at work, but can be switched off', () => {
    let s = running(false);
    const id = s.campaigns[0]!.id;
    expect(error(setCampaignRepeat(s, id, true))).toMatch(/only with a Marketing manager at work.*hire one/);
    const free = hireTest(tick(station()), { role: 'marketing', skill: 100 });
    expect(error(startCampaign(free, { targetId: free.channels[0]!.id, audience: 'all', weeklyBudget: MARKETING.budgets[0]!, weeks: 4, repeat: true }))).toMatch(/Marketing manager/);
    s = ok(setCampaignRepeat(s, id, false));
    expect(s.campaigns[0]!.repeat).toBe(false);
  });

  it('starts again by itself with a head at work', () => {
    let s = running(true);
    const id = s.campaigns[0]!.id;
    const end = s.campaigns[0]!.endDay;
    s = ok(setCampaignRepeat(s, id, true));
    s = advance(s, 4 * 7 + 1);
    expect(s.campaigns[0]!.endDay).toBe(end + 28);
  });

  it('ends when the head goes, and says why; the setting is kept meanwhile', () => {
    let s = running(true);
    const id = s.campaigns[0]!.id;
    s = ok(setCampaignRepeat(s, id, true));
    s.employees = s.employees.filter((e) => e.role !== 'manager');
    expect(s.campaigns[0]!.repeat).toBe(true);
    s = advance(s, 4 * 7 + 1);
    expect(s.campaigns).toEqual([]);
    const texts = s.messages.map((m) => m.text);
    expect(texts.some((t) => /no Marketing manager is at work to do it/.test(t))).toBe(true);
    expect(texts.some((t) => /has ended: no Marketing manager was at work to start it again/.test(t))).toBe(true);
  });

  it('a campaign that repeated before keeps going without a head, until it is switched off', () => {
    let s = running(false);
    s.campaigns[0]!.repeat = true;
    s.campaigns[0]!.keepsRepeating = true;
    const end = s.campaigns[0]!.endDay;
    expect(setCampaignRepeat(s, s.campaigns[0]!.id, true).ok).toBe(true);
    s = advance(s, 4 * 7 + 1);
    expect(s.campaigns[0]!.endDay).toBe(end + 28);
    s = ok(setCampaignRepeat(s, s.campaigns[0]!.id, false));
    expect(s.campaigns[0]!.keepsRepeating).toBeUndefined();
    expect(error(setCampaignRepeat(s, s.campaigns[0]!.id, true))).toMatch(/Marketing manager/);
  });
});

// From version013.
{
  function ok(result: ActionResult): GameState & { lastId?: string } {
    if (!result.ok) throw new Error(result.error);
    return Object.assign(result.state, { lastId: result.id });
  }

  /** A radio station from the sensible test player, a month on the air, with everything open and money to spare. */
  const station = (days = 30): GameState => {
    // Without the library and post room the bot keeps its records in (0.18.0): the tests below build rooms where the game proposes them.
    const s = structuredClone(withoutRecordRooms(unlockAll(advance(sensibleBot(createInitialState(1)), days))));
    s.money = 3_000_000;
    s.floorsUnlocked = 2;
    return s;
  };

  /** Hires a made-up person straight from the pool. */
  function hirePerson(state: GameState, person: Partial<Person> & Pick<Person, 'role'>): GameState & { lastId?: string } {
    const s = structuredClone(state);
    const id = `p-${s.nextId++}`;
    s.candidates.push({ id, name: 'Test Person', skill: 80, salary: 2_000, specialties: [], fame: 0, department: null, ...person });
    return Object.assign(ok(hire(s, id)), { lastId: id });
  }

  describe('version 0.13.0', () => {
    describe('campaigns that go on (R90)', () => {
      it('a campaign can be made longer, and one that repeats starts again when it ends', () => {
        let s = station();
        s = hirePerson(s, { role: 'marketing' });
        s = ok(autoPlaceFurniture(s, s.rooms.find((r) => r.type === 'office')!.roomId, 'workstation'));
        s = ok(startCampaign(s, { targetId: s.channels[0]!.id, audience: 'all', weeklyBudget: MARKETING.budgets[0]!, weeks: 4 }));
        const id = s.campaigns[0]!.id;
        const end = s.campaigns[0]!.endDay;
        s = ok(extendCampaign(s, id, 4));
        expect(s.campaigns[0]!.endDay).toBe(end + 28);
        expect(extendCampaign(s, id, 3).ok).toBe(false);
        // Starting again by itself is a Marketing manager's work (0.24.0, #511).
        s.employees.push({ ...structuredClone(s.employees[0]!), id: 'head', name: 'Head', role: 'manager', department: 'marketing', skill: 80, desk: null, away: null, trainingUntil: null, leaving: null });
        s = ok(autoPlaceFurniture(s, s.rooms.find((r) => r.type === deskRoomFor('manager'))?.roomId ?? s.rooms[0]!.roomId, deskFor('manager')));
        s = ok(setCampaignRepeat(s, id, true));
        s = advance(s, 8 * 7 + 1);
        expect(s.campaigns).toHaveLength(1);
        expect(s.campaigns[0]!.endDay).toBe(end + 28 + 28);
        s = ok(setCampaignRepeat(s, id, false));
        const notices = advance(s, 4 * 7 + 1).messages.map((m) => m.text);
        expect(notices.some((t) => /ends in a week/.test(t))).toBe(true);
        expect(notices.some((t) => /has ended/.test(t))).toBe(true);
      });
    });
  });
}
