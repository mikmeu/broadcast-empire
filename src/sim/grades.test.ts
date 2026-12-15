import { describe, expect, it } from 'vitest';
import { GRADES } from '../config/balance';
import { promoteGrade } from './actions';
import { salaryFor } from './economy';
import { generatePerson } from './generate';
import { goingRate, mayLead, gradesFor, gradesShort, isSenior, meetsGrade, nextSeniority, salesJobFactor, seniorityBlocker, wantedSeniority } from './grades';
import { createInitialState } from './newGame';
import { employeesWithDesk } from './office';
import { Rng } from './rng';
import { finishTraining } from './staff';
import type { Employee, GameState, Role, Seniority } from './state';
import { thoughtsOf, describeMorale } from './thoughts';
import { moraleParts } from './upkeep';

/** The command, with the state it leaves: the same state when it refuses. */
function promote(state: GameState, id: string): { ok: boolean; state: GameState } {
  const r = promoteGrade(state, id);
  return { ok: r.ok, state: r.ok ? r.state : state };
}

function withPerson(role: Role, skill: number, seniority?: Seniority, extra: Partial<Employee> = {}): { state: GameState; id: string } {
  const state = createInitialState(1);
  const base = structuredClone(state.employees[0]!);
  const e: Employee = { ...base, id: 'x1', name: 'Sam Doe', role, department: null, skill, salary: 2_000, specialties: [], seniority, away: null, trainingUntil: null, leaving: null, ...extra };
  if (!seniority) delete e.seniority;
  state.employees = [e];
  return { state, id: e.id };
}

describe('grades (#558)', () => {
  describe('who has which', () => {
    it('gives production, sales and marketing three grades, the specialist jobs two, and the rest none', () => {
      // Journalists (0.25.0, #700) have the grades of production.
      for (const role of ['production', 'journalist', 'sales', 'marketing'] as Role[]) expect(gradesFor(role)).toEqual(['junior', 'medior', 'senior']);
      for (const role of ['writer', 'editor', 'engineer', 'reporter', 'meteorologist', 'scheduler', 'researcher', 'lawyer', 'callAgent'] as Role[]) expect(gradesFor(role)).toEqual(['junior', 'senior']);
      for (const role of ['host', 'manager', 'channelManager', 'cleaner', 'technician', 'cook', 'guard', 'psychologist'] as Role[]) expect(gradesFor(role)).toEqual([]);
    });

    it('cuts three grades at 60 and 80, and two at 75', () => {
      const want = (role: Role, skill: number) => wantedSeniority({ role, skill });
      expect([59, 60, 79, 80].map((s) => want('production', s))).toEqual(['junior', 'medior', 'medior', 'senior']);
      expect([74, 75].map((s) => want('writer', s))).toEqual(['junior', 'senior']);
      expect(want('host', 99)).toBeUndefined();
    });
  });

  describe('pay', () => {
    it('raises the going rate for the grade', () => {
      const { state } = withPerson('production', 70);
      const p = { role: 'production' as Role, skill: 70, fame: 0 };
      const base = salaryFor('production', 70, 0, state);
      expect(goingRate({ ...p, seniority: 'junior' }, state)).toBe(Math.round(base / 50) * 50);
      expect(goingRate({ ...p, seniority: 'medior' }, state)).toBe(Math.round((base * GRADES.raise.three.medior) / 50) * 50);
      expect(goingRate({ ...p, seniority: 'senior' }, state)).toBe(Math.round((base * GRADES.raise.three.senior) / 50) * 50);
      expect(goingRate({ role: 'writer', skill: 80, fame: 0, seniority: 'senior' }, state)).toBeGreaterThan(salaryFor('writer', 80, 0, state));
    });

    it('leaves a host’s pay alone', () => {
      const { state } = withPerson('host', 90);
      expect(goingRate({ role: 'host', skill: 90, fame: 40 }, state)).toBe(salaryFor('host', 90, 40, state));
    });

    it('has new candidates come at the grade their skill wants, asking its pay', () => {
      const state = createInitialState(7);
      const rng = new Rng(3);
      for (const role of ['production', 'sales', 'writer', 'engineer'] as Role[]) {
        for (let i = 0; i < 20; i++) {
          const p = generatePerson(state, rng, role, 1995);
          expect(p.seniority).toBe(wantedSeniority(p));
          expect(p.salary).toBe(goingRate(p, state));
        }
      }
      expect(generatePerson(state, rng, 'host', 1995).seniority).toBeUndefined();
      expect(generatePerson(state, rng, 'cleaner', 1995).seniority).toBeUndefined();
    });

    it('keeps the grade’s extra in the raise after a course', () => {
      const { state, id } = withPerson('production', 85, 'senior', { trainingUntil: 1, courseIn: null, salary: 100 });
      state.day = 0;
      finishTraining(state, new Rng(1));
      const e = state.employees.find((x) => x.id === id)!;
      expect(e.salary).toBe(goingRate(e, state));
    });
  });

  describe('promoting', () => {
    it('moves someone up one grade at a time, never past what their skill wants, and pays for it', () => {
      const { state, id } = withPerson('production', 85, 'junior');
      const first = promote(state, id);
      expect(first.ok).toBe(true);
      const medior = first.state.employees[0]!;
      expect(medior.seniority).toBe('medior');
      expect(medior.salary).toBe(goingRate(medior, first.state));
      const second = promote(first.state, id);
      expect(second.state.employees[0]!.seniority).toBe('senior');
      expect(second.state.messages.at(-1)!.text).toContain('promoted to senior');
      expect(promote(second.state, id).ok).toBe(false);
    });

    it('stops at the grade the skill wants', () => {
      const { state, id } = withPerson('sales', 65, 'junior');
      const done = promote(state, id);
      expect(done.state.employees[0]!.seniority).toBe('medior');
      expect(nextSeniority(done.state.employees[0]!)).toBeUndefined();
      expect(promote(done.state, id).ok).toBe(false);
    });

    it('keeps a higher pay than the grade’s', () => {
      const { state, id } = withPerson('production', 85, 'medior', { salary: 99_000 });
      expect(promote(state, id).state.employees[0]!.salary).toBe(99_000);
    });

    it('refuses a host, a manager and someone who is away or held', () => {
      expect(seniorityBlocker(withPerson('host', 99).state.employees[0]!)).not.toBeNull();
      expect(promote(withPerson('manager', 99).state, 'x1').ok).toBe(false);
      const away = withPerson('production', 85, 'junior', { away: { reason: 'sick', from: 0, until: 50, temp: null } });
      expect(seniorityBlocker(away.state.employees[0]!)).toMatch(/away/);
      const held = withPerson('production', 85, 'junior', { contract: { shows: 1, endsOn: 99, held: true } });
      expect(seniorityBlocker(held.state.employees[0]!)).toMatch(/contract/);
    });

    it('has nobody short of a grade when nobody has a grade of their own', () => {
      expect(gradesShort({ role: 'production', skill: 99 })).toBe(0);
    });
  });

  describe('ambition', () => {
    const parts = (e: Employee, state: GameState) => moraleParts(state, e, employeesWithDesk(state));

    it('costs GRADES.ambition for each grade short', () => {
      const a = withPerson('production', 85, 'junior');
      const b = withPerson('production', 85, 'medior');
      const c = withPerson('production', 85, 'senior');
      expect(parts(a.state.employees[0]!, a.state).ambition).toBe(2 * GRADES.ambition);
      expect(parts(b.state.employees[0]!, b.state).ambition).toBe(GRADES.ambition);
      expect(parts(c.state.employees[0]!, c.state).ambition).toBe(0);
    });

    it('is said in a thought and in the morale breakdown, and goes with the promotion', () => {
      const { state, id } = withPerson('production', 85, 'junior');
      const e = state.employees[0]!;
      expect(thoughtsOf(state, e).some((t) => t.kind === 'ambition')).toBe(true);
      expect(describeMorale(parts(e, state))).toContain('−8 ambition');
      const done = promote(promote(state, id).state, id).state;
      expect(thoughtsOf(done, done.employees[0]!).some((t) => t.kind === 'ambition')).toBe(false);
    });
  });
});

describe('work by grade (#559)', () => {
  it('works a salesperson at 90% for each grade short of their job (#577: deals ask a junior, brands a medior)', () => {
    const job = (seniority: Seniority | undefined, salesJob: 'till' | 'orders' | 'deals' | 'brands' | 'airtime' | undefined) => salesJobFactor({ role: 'sales', seniority, salesJob });
    expect(job('junior', 'till')).toBe(1);
    expect(job('junior', 'orders')).toBe(1);
    expect(job('junior', 'deals')).toBe(1);
    expect(job('medior', 'deals')).toBe(1);
    expect(job('junior', 'brands')).toBeCloseTo(0.9);
    expect(job('medior', 'brands')).toBe(1);
    expect(job('junior', 'airtime')).toBeCloseTo(0.9 ** 2);
    expect(job('medior', 'airtime')).toBeCloseTo(0.9);
    expect(job('senior', 'airtime')).toBe(1);
    expect(job('junior', undefined)).toBe(1);
    expect(job(undefined, 'brands')).toBe(1);
    expect(salesJobFactor({ role: 'production', seniority: 'junior', salesJob: undefined })).toBe(1);
  });

  it('lets a marketer lead the media of their grade and below, and any without a grade (#566)', () => {
    expect(['newspaperSmall', 'billboards', 'guerrilla'].map((m) => mayLead({ seniority: 'junior' }, m as never))).toEqual([true, false, false]);
    expect(['newspaperSmall', 'billboards', 'guerrilla'].map((m) => mayLead({ seniority: 'medior' }, m as never))).toEqual([true, true, false]);
    expect(['newspaperSmall', 'billboards', 'guerrilla'].map((m) => mayLead({ seniority: 'senior' }, m as never))).toEqual([true, true, true]);
    expect(mayLead({}, 'guerrilla')).toBe(true);
    // meetsGrade (#568): a grade or higher, and any without a grade.
    expect((['junior', 'medior', 'senior'] as const).map((g) => meetsGrade({ seniority: 'medior' }, g))).toEqual([true, true, false]);
    expect(meetsGrade({}, 'senior')).toBe(true);
  });

  it('counts a senior, or someone without a grade, as senior', () => {
    expect([isSenior({ seniority: 'junior' }), isSenior({ seniority: 'medior' }), isSenior({ seniority: 'senior' }), isSenior({})]).toEqual([false, false, true, true]);
  });
});

describe('a junior journalist becomes a medior (#702)', () => {
  it('takes the beat with the most days on it', () => {
    const { state, id } = withPerson('journalist', 65, 'junior', { beat: 'news', beatXp: { news: 10, sport: 40, entertainment: 5 } });
    const after = promote(state, id);
    expect(after.ok).toBe(true);
    const e = after.state.employees[0]!;
    expect(e.seniority).toBe('medior');
    expect(e.beat).toBe('sport');
    expect(after.state.messages.at(-1)!.text).toMatch(/on the sport beat/);
  });

  it('keeps their own beat on a tie, and with no days at all', () => {
    const tie = withPerson('journalist', 65, 'junior', { beat: 'news', beatXp: { news: 30, sport: 30 } });
    expect(promote(tie.state, tie.id).state.employees[0]!.beat).toBe('news');
    const none = withPerson('journalist', 65, 'junior', { beat: 'entertainment' });
    expect(promote(none.state, none.id).state.employees[0]!.beat).toBe('entertainment');
  });
});
