import { describe, expect, it } from 'vitest';
import { MARKET_RESEARCH } from '../config/balance';
import { isStartOfWeek, toDay } from './calendar';
import { tick } from './tick';
import { setResearchTask } from './commands/company';
import { addMarketDetail, marketResearchBlocker, marketResearchPower, onMarketCount, pointsPower, researchLevel } from './marketResearch';
import { createInitialState } from './newGame';
import { deskFor, deskRoomFor, employeesWithDesk } from './office';
import type { DayResult, Employee, Furniture, GameState, RentedRoom, WeeklyReport } from './state';
import { unlockAll } from './unlocks';

const piece = (id: string, type: Furniture['type']): Furniture => ({ id, type, x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
const room = (id: string, role: Employee['role'], desks: string[]): RentedRoom => ({ roomId: id, name: id, floor: 1, x: 0, y: 0, w: 6, h: 5, door: { x: 1.5, z: 0 }, type: deskRoomFor(role), furniture: desks.map((d) => piece(d, deskFor(role))), cleanliness: 100, issue: null });

/** A company with a head of R&D (skill 80) and two researchers (skill 50), all at desks. */
function company(headSkill = 80): GameState {
  const s = unlockAll(createInitialState(1));
  s.day = toDay(1995, 3, 1);
  s.rooms = [room('mgmt', 'manager', ['md1']), room('lab', 'researcher', ['rd1', 'rd2'])];
  const base = structuredClone(s.employees[0]!);
  const worker = (id: string, role: Employee['role'], extra: Partial<Employee> = {}): Employee => ({ ...structuredClone(base), id, name: id, role, department: null, skill: 50, away: null, trainingUntil: null, leaving: null, morale: 100, ...extra });
  s.employees = [worker('head', 'manager', { name: 'Rhea Head', department: 'research', skill: headSkill }), worker('r1', 'researcher'), worker('r2', 'researcher')];
  s.messages = [];
  return s;
}

const set = (s: GameState, id: string, task: 'points' | 'market') => {
  const result = setResearchTask(s, id, task);
  return result;
};

describe('market research (#666)', () => {
  it('makes research points by default, and no market research', () => {
    const s = company();
    const desked = employeesWithDesk(s);
    expect(desked.has('r1') && desked.has('r2') && desked.has('head')).toBe(true);
    expect(pointsPower(s, desked)).toBeGreaterThan(0);
    expect(marketResearchPower(s, desked)).toBe(0);
    expect(onMarketCount(s, desked)).toBe(0);
  });

  it('needs a head of R&D at work, with a skill above the automation threshold', () => {
    const none = company();
    none.employees = none.employees.filter((e) => e.id !== 'head');
    const refused = setResearchTask(none, 'r1', 'market');
    expect(refused.ok).toBe(false);
    expect(marketResearchBlocker(none)).toMatch(/hire one/);

    const weak = company(50);
    expect(setResearchTask(weak, 'r1', 'market').ok).toBe(false);
    expect(marketResearchBlocker(weak)).toMatch(/skill above 50/);

    expect(setResearchTask(company(), 'r1', 'market').ok).toBe(true);
    expect(setResearchTask(company(), 'head', 'market').ok).toBe(false);
  });

  it('takes no points from a researcher on market research, and gives market research instead', () => {
    const s = company();
    const before = pointsPower(s, employeesWithDesk(s));
    const result = set(s, 'r1', 'market');
    expect(result.ok).toBe(true);
    const after = result.ok ? result.state : s;
    const desked = employeesWithDesk(after);
    expect(pointsPower(after, desked)).toBeCloseTo(before / 2, 5);
    expect(marketResearchPower(after, desked)).toBeCloseTo(before / 2, 5);
    expect(onMarketCount(after, desked)).toBe(1);
  });

  it('goes back to points, keeping the task, when the head is gone', () => {
    const s = company();
    const result = set(s, 'r1', 'market');
    const after = result.ok ? result.state : s;
    // The same two researchers on points, without a head (who also lifts their skill).
    const plain = company();
    plain.employees = plain.employees.filter((e) => e.id !== 'head');
    const full = pointsPower(plain, employeesWithDesk(plain));
    after.employees = after.employees.filter((e) => e.id !== 'head');
    const desked = employeesWithDesk(after);
    expect(after.employees.find((e) => e.id === 'r1')!.researchTask).toBe('market');
    expect(marketResearchPower(after, desked)).toBe(0);
    expect(pointsPower(after, desked)).toBeCloseTo(full, 5);
  });

  it('counts a level for each amount of research a week asks for', () => {
    const [one, two, three, four] = MARKET_RESEARCH.levels;
    expect([0, one! - 0.01, one, two, three, four, 99].map((n) => researchLevel(n!))).toEqual([0, 0, 1, 2, 3, 4, 4]);
  });

  it('adds up in the days of a week and starts again when the weekly report is filed', () => {
    const s = company();
    const result = set(s, 'r1', 'market');
    let state = result.ok ? result.state : s;
    // Up to the next Monday, then a whole week: the report is filed on the Monday after.
    while (!isStartOfWeek(state.day)) state = tick(state);
    state = tick(state);
    expect(state.marketResearch).toBeGreaterThan(0);
    const first = state.marketResearch;
    state = tick(state);
    expect(state.marketResearch).toBeGreaterThan(first);
    for (let i = 0; i < 12 && !isStartOfWeek(state.day); i++) state = tick(state);
    expect(isStartOfWeek(state.day)).toBe(true);
    expect(state.marketResearch).toBe(0);
  });

  describe('the weekly report', () => {
    const slotResult = (quality: number) => ({ showId: 's1', titleId: null, programName: 'Morning', quality, listeners: 100, share: 0.5, revenue: 0, audiences: { youth: 60, adults: 40 } });
    const days = (): DayResult[] => [0, 1].map((d) => ({ day: d, channels: [{ channelId: 'c1', name: 'One', ownerId: 'player', isPlayer: true, medium: 'radio', onAir: true, slots: [slotResult(0.6)], regionListeners: {}, audienceListeners: {} }] }) as unknown as DayResult);
    const report = (): WeeklyReport => ({ fromDay: 0, days: 2, channels: [{ channelId: 'c1', name: 'One', ownerId: 'player', isPlayer: true, medium: 'radio', slots: [{ programName: 'Morning', listeners: 100, share: 0.5 }], regionListeners: {}, audienceListeners: {}, revenue: 0 }] });

    it('has no detail below the first level, and says so', () => {
      const s = company();
      const r = report();
      addMarketDetail(s, r, days(), MARKET_RESEARCH.levels[0]! - 0.1);
      expect(r.research).toBeUndefined();
      expect(r.channels[0]!.slots[0]!.detail).toBeUndefined();
    });

    it('gives quality and audiences at the first level, then genres, then a forecast', () => {
      const s = company();
      s.shows = [{ id: 's1', genre: 'talk' } as never];
      const first = report();
      addMarketDetail(s, first, days(), MARKET_RESEARCH.levels[0]!);
      expect(first.research).toBe(1);
      expect(first.channels[0]!.slots[0]!.detail).toEqual({ quality: 0.6, audiences: { youth: 60, adults: 40 } });

      const second = report();
      addMarketDetail(s, second, days(), MARKET_RESEARCH.levels[1]!);
      expect(second.channels[0]!.slots[0]!.detail!.genre).toBe('talk');
      expect(second.channels[0]!.slots[0]!.detail!.forecast).toBeUndefined();

      s.weeklyReports = [{ ...report(), channels: [{ ...report().channels[0]!, slots: [{ programName: 'Morning', listeners: 80, share: 0.4 }] }] }];
      const fourth = report();
      addMarketDetail(s, fourth, days(), MARKET_RESEARCH.levels[3]!);
      // 100 listeners, up from 80: the forecast follows half the change.
      expect(fourth.channels[0]!.slots[0]!.detail!.forecast).toBe(100 + MARKET_RESEARCH.trend * 20);
    });
  });
});
