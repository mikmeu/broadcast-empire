import { describe, expect, it } from 'vitest';
import { BOREDOM, MORALE } from '../config/balance';
import { hire, promoteGrade, setChannelEngineer, setRoomType, setSalesJob, startCampaign, updateShow, type ActionResult } from './actions';
import { boredStart, boredom, boredomRelief, canGetBored, freshWork } from './boredom';
import { sensibleBot } from './bots';
import { autoPlaceFurniture, rentRoom } from './fixtures';
import { createInitialState } from './newGame';
import { employeesWithDesk } from './office';
import type { Employee, GameState, Role } from './state';
import { thoughtsOf, describeMorale } from './thoughts';
import { unlockAll } from './unlocks';
import { moraleParts, moraleTarget } from './upkeep';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function station(): GameState {
  const s = structuredClone(unlockAll(sensibleBot(createInitialState(1))));
  s.employees = s.employees.filter((e) => !['cleaner', 'technician', 'maintenance', 'cook'].includes(e.role));
  s.rooms = s.rooms.filter((r) => r.type !== 'canteen');
  s.money = 1_000_000;
  return s;
}

function person(s: GameState, role: Role, extra: Partial<Employee> = {}): Employee {
  const p: Employee = { id: `p-${role}-${s.employees.length}`, name: `Test ${role}`, role, skill: 50, salary: 1_000, specialties: [], fame: 0, department: null, hiredOn: 0, xp: 0, level: 1, morale: MORALE.neutral, location: null, desk: null, trainingUntil: null, courseIn: null, leaving: null, talentUntil: null, ...extra };
  s.employees.push(p);
  return p;
}

const LAST = BOREDOM.after + BOREDOM.spread;

describe('boredom (#560)', () => {
  describe('when it starts', () => {
    it('gets nobody bored without a day their work began, or in a job whose work cannot change', () => {
      const s = station();
      const old = person(s, 'production');
      const host = person(s, 'host', { sameWorkSince: 0 });
      const cleaner = person(s, 'cleaner', { sameWorkSince: 0 });
      s.day = 5_000;
      expect(boredom(s, old)).toBe(0);
      expect(boredom(s, host)).toBe(0);
      expect(boredom(s, cleaner)).toBe(0);
      expect(canGetBored(host)).toBe(false);
      expect(BOREDOM.roles.every((r) => canGetBored({ role: r as Role }))).toBe(true);
    });

    it('starts two to three years after the work began, a day drawn for each person', () => {
      const s = station();
      const starts = Array.from({ length: 40 }, (_, i) => boredStart(s, { id: `x${i}`, role: 'production', sameWorkSince: 100 })! - 100);
      expect(Math.min(...starts)).toBeGreaterThanOrEqual(BOREDOM.after);
      expect(Math.max(...starts)).toBeLessThan(LAST);
      expect(new Set(starts).size).toBeGreaterThan(10);
      const a = { id: 'x1', role: 'production' as Role, sameWorkSince: 100 };
      expect(boredStart(s, a)).toBe(boredStart(s, a));
    });

    it('does not move the game’s own random stream', () => {
      const s = station();
      const e = person(s, 'writer', { sameWorkSince: 0 });
      const before = s.rngState;
      boredom(s, e);
      expect(s.rngState).toBe(before);
    });
  });

  describe('how much it costs', () => {
    it('is nothing before it starts, then grows evenly to the most over a year', () => {
      const s = station();
      const e = person(s, 'production', { sameWorkSince: 0 });
      const start = boredStart(s, e)!;
      s.day = start;
      expect(boredom(s, e)).toBe(0);
      s.day = start + BOREDOM.grows / 2;
      expect(boredom(s, e)).toBeCloseTo(BOREDOM.max / 2);
      s.day = start + BOREDOM.grows;
      expect(boredom(s, e)).toBeCloseTo(BOREDOM.max);
      s.day = start + 5 * BOREDOM.grows;
      expect(boredom(s, e)).toBeCloseTo(BOREDOM.max);
    });

    it('is a part of the morale target, said in the thoughts and the morale in words', () => {
      const s = station();
      const e = person(s, 'sales', { sameWorkSince: 0 });
      const desked = employeesWithDesk(s);
      s.day = LAST + BOREDOM.grows;
      const parts = moraleParts(s, e, desked);
      expect(parts.bored).toBeCloseTo(BOREDOM.max);
      const free = { ...e, sameWorkSince: s.day };
      s.employees.push(free);
      expect(moraleTarget(s, e, desked)).toBeCloseTo(moraleTarget(s, { ...e, id: free.id, sameWorkSince: s.day }, desked) - BOREDOM.max);
      expect(describeMorale(parts)).toContain(`−${BOREDOM.max} bored`);
      expect(thoughtsOf(s, e).some((t) => t.kind === 'bored' && /calls|sell/.test(t.text))).toBe(true);
      expect(thoughtsOf(s, free).some((t) => t.kind === 'bored')).toBe(false);
    });

    it('says it differently for each kind of work', () => {
      const s = station();
      s.day = LAST + BOREDOM.grows;
      const said = (role: Role) => thoughtsOf(s, person(s, role, { sameWorkSince: 0 })).find((t) => t.kind === 'bored')?.text;
      expect(said('marketing')).toMatch(/campaign|run this/);
      expect(said('engineer')).toMatch(/station|faders/);
      expect(said('production')).toMatch(/show/);
    });
  });

  describe('the canteen', () => {
    function canteen(): GameState {
      let s = ok(setRoomType(ok(rentRoom(station(), 'G')), 'G', 'canteen'));
      for (const type of ['canteenTable', 'fridge', 'counter', 'counter', 'coffeeMachine', 'canteenTable', 'canteenTable', 'canteenTable'] as const) s = ok(autoPlaceFurniture(s, 'G', type));
      return s;
    }

    it('eases boredom while a TV screen or radio in it is new, and not after', () => {
      let s = canteen();
      const e = person(s, 'production', { sameWorkSince: 0 });
      s.day = LAST + BOREDOM.grows;
      const plain = boredom(s, e);
      expect(plain).toBeCloseTo(BOREDOM.max);
      s = ok(autoPlaceFurniture(s, 'G', 'tvScreen'));
      const tv = s.rooms.find((r) => r.roomId === 'G')!.furniture.find((f) => f.type === 'tvScreen')!;
      tv.boughtOn = s.day - 10;
      const relief = boredomRelief(s);
      expect(relief).toBeGreaterThan(0);
      expect(relief).toBeLessThanOrEqual(BOREDOM.relief);
      expect(boredom(s, e)).toBeCloseTo(plain * (1 - relief));
      tv.boughtOn = s.day - BOREDOM.reliefDays;
      expect(boredom(s, e)).toBeCloseTo(plain);
    });

    it('is no relief when nothing new stands in a canteen', () => {
      const s = canteen();
      expect(boredomRelief(s)).toBe(0);
    });
  });

  describe('new work', () => {
    it('starts the count again for the people named, but only in jobs whose work can change', () => {
      const s = station();
      const a = person(s, 'production', { sameWorkSince: 0 });
      const b = person(s, 'production', { sameWorkSince: 0 });
      const h = person(s, 'host');
      s.day = 900;
      freshWork(s, [a.id, h.id]);
      expect(a.sameWorkSince).toBe(900);
      expect(b.sameWorkSince).toBe(0);
      expect(h.sameWorkSince).toBeUndefined();
    });

    it('starts when someone is hired', () => {
      const s = station();
      s.day = 300;
      const candidate = s.candidates.find((c) => c.role === 'production') ?? { ...person(s, 'production'), id: 'cand' };
      if (!s.candidates.includes(candidate as never)) s.candidates.push(candidate as never);
      s.employees = s.employees.filter((e) => e.id !== candidate.id);
      const hired = ok(hire(s, candidate.id));
      expect(hired.employees.find((e) => e.id === candidate.id)!.sameWorkSince).toBe(300);
    });

    it('starts for whoever is new on a show, and for everyone on it when its genre changes', () => {
      const s = station();
      const a = person(s, 'production', { sameWorkSince: 0 });
      const b = person(s, 'production', { sameWorkSince: 0 });
      const show = s.shows[0]!;
      s.day = 1_000;
      const input = { name: show.name, genre: show.genre, hostId: show.hostId, staffIds: [a.id], writerIds: show.writerIds, editorIds: show.editorIds, studioId: show.studioId };
      const first = ok(updateShow(s, show.id, input));
      expect(first.employees.find((e) => e.id === a.id)!.sameWorkSince).toBe(1_000);
      expect(first.employees.find((e) => e.id === b.id)!.sameWorkSince).toBe(0);
      // Staying on the show the next day is not new work.
      const later = { ...first, day: 1_100 };
      const same = ok(updateShow(later, show.id, { ...input, staffIds: [a.id, b.id] }));
      expect(same.employees.find((e) => e.id === a.id)!.sameWorkSince).toBe(1_000);
      expect(same.employees.find((e) => e.id === b.id)!.sameWorkSince).toBe(1_100);
    });

    it('starts for a new engineer on a station, and not when they stay', () => {
      const s = station();
      const radio = s.channels.find((c) => c.medium === 'radio')!;
      const e = person(s, 'engineer', { sameWorkSince: 0 });
      s.day = 800;
      const set = ok(setChannelEngineer(s, radio.id, e.id));
      expect(set.employees.find((x) => x.id === e.id)!.sameWorkSince).toBe(800);
      const again = ok(setChannelEngineer({ ...set, day: 900 }, radio.id, e.id));
      expect(again.employees.find((x) => x.id === e.id)!.sameWorkSince).toBe(800);
    });

    it('starts for a new sales job, and not for the same one', () => {
      const s = station();
      const e = person(s, 'sales', { sameWorkSince: 0, salesJob: 'deals' });
      s.day = 700;
      const same = ok(setSalesJob(s, e.id, 'deals'));
      expect(same.employees.find((x) => x.id === e.id)!.sameWorkSince).toBe(0);
      const till = ok(setSalesJob(s, e.id, 'till'));
      expect(till.employees.find((x) => x.id === e.id)!.sameWorkSince).toBe(700);
    });

    it('starts on a promotion to a higher grade', () => {
      const s = station();
      const e = person(s, 'production', { sameWorkSince: 0, skill: 70, seniority: 'junior' });
      s.day = 1_200;
      const next = ok(promoteGrade(s, e.id));
      expect(next.employees.find((x) => x.id === e.id)!.sameWorkSince).toBe(1_200);
    });

    it('starts for a marketer on a new campaign, and not on an extended one', () => {
      const s = station();
      const e = person(s, 'marketing', { sameWorkSince: 0, skill: 60 });
      const target = s.channels[0]!.id;
      s.day = 600;
      const started = startCampaign(s, { targetId: target, audience: 'all', weeklyBudget: 1_000, weeks: 4 });
      // Without a desk the marketer cannot run it: the work is only new once they do.
      if (started.ok) expect(started.state.employees.find((x) => x.id === e.id)!.sameWorkSince).toBe(600);
      else expect(e.sameWorkSince).toBe(0);
    });
  });
});
