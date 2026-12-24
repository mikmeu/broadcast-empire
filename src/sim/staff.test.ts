import { describe, expect, it } from 'vitest';
import { hire, type ActionResult } from './actions';
import { autoPlaceFurniture } from './fixtures';
import { showQuality } from './broadcast';
import { sensibleBot } from './bots';
import { createInitialState } from './newGame';
import { unlockAll } from './unlocks';
import { deskFor, deskRoomFor, employeesWithDesk } from './office';
import { Rng } from './rng';
import { effectiveSkill, gainBeatExperience, gainExperience, salesJobsOpen, xpForNextLevel } from './staff';
import { JOURNALISTS } from '../config/balance';
import type { GenreId } from '../config/genres';
import type { Desks } from './office';
import type { Employee, GameState, Person } from './state';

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

describe('managers and experience', () => {
  it('a production manager raises effective skill and show quality', () => {
    const s = station();
    const show = s.shows[0]!;
    const staff = s.employees.find((e) => e.id === show.staffIds[0])!;
    const before = showQuality(s, show).quality;
    const managed = hireTest(s, { role: 'manager', department: 'production', skill: 100 });
    const desked = employeesWithDesk(managed);
    expect(effectiveSkill(managed, staff, desked)).toBeCloseTo(Math.min(100, staff.skill * 1.2));
    expect(showQuality(managed, show).quality).toBeGreaterThan(before);
  });

  it('allows one manager per department', () => {
    const s = hireTest(station(), { role: 'manager', department: 'sales' });
    const second = withCandidate(s, { role: 'manager', department: 'sales' });
    expect(error(hire(second, second.lastId!))).toMatch(/already have a sales manager/);
  });

  it('levels people up with more skill and a matching salary', () => {
    const s = station();
    const person = s.employees.find((e) => e.role === 'production')!;
    person.xp = xpForNextLevel(person.level) - 1;
    const skill = person.skill;
    gainExperience(s, new Rng(1), employeesWithDesk(s), new Set());
    expect(person.level).toBe(2);
    expect(person.skill).toBeGreaterThan(skill);
    // No e-mail of its own: the month's report tells it.
    expect(s.messages.some((m) => /reached level/.test(m.text))).toBe(false);
    expect(s.levelUps.count).toBe(1);
    expect(s.levelUps.name).toBe(person.name);
    expect(s.levelUps.raise).toBeGreaterThan(0);
  });
});

describe('beat experience and mentoring (#702)', () => {
  const journalist = (s: GameState, id: string, seniority: 'junior' | 'medior' | 'senior', beat: 'news' | 'sport' | 'entertainment', extra: Partial<Employee> = {}) => {
    const e: Employee = { ...structuredClone(s.employees[0]!), id, role: 'journalist', department: null, seniority, beat, away: null, trainingUntil: null, leaving: null, ...extra };
    delete e.beatXp;
    s.employees.push(e);
    return e;
  };
  const desks = (...ids: string[]) => new Map(ids.map((id) => [id, {}])) as unknown as Desks;
  const addShow = (s: GameState, id: string, genre: GenreId, staffIds: string[], aired: Map<string, number>) => {
    s.shows.push({ ...structuredClone(s.shows[0]!), id, genre, staffIds, writerIds: [], editorIds: [] });
    aired.set(id, 1000);
  };
  const awayNow = { from: 0, until: 1_000_000, temp: null } as unknown as Employee['away'];
  const setup = () => {
    const s = station();
    s.shows = [];
    return s;
  };

  it('gives one day on the beat of each show on the air, two news shows count once', () => {
    const s = setup();
    const j = journalist(s, 'j1', 'junior', 'news');
    const aired = new Map<string, number>();
    addShow(s, 'n1', 'news', ['j1'], aired);
    addShow(s, 'n2', 'tvNews', ['j1'], aired);
    addShow(s, 'sp', 'sportsCommentary', ['j1'], aired);
    gainBeatExperience(s, desks('j1'), aired);
    expect(j.beatXp).toEqual({ news: 1, sport: 1 });
  });

  it('gives no day when they are away, have no desk, or the show did not air', () => {
    const s = setup();
    const away = journalist(s, 'away', 'junior', 'news', { away: awayNow });
    const course = journalist(s, 'course', 'junior', 'news', { trainingUntil: 99999 });
    const noDesk = journalist(s, 'nodesk', 'junior', 'news');
    const idle = journalist(s, 'idle', 'junior', 'news');
    const aired = new Map<string, number>();
    addShow(s, 'n1', 'news', ['away', 'course', 'nodesk'], aired);
    addShow(s, 'quiet', 'news', ['idle'], new Map());
    gainBeatExperience(s, desks('away', 'course', 'idle'), aired);
    for (const e of [away, course, noDesk, idle]) expect(e.beatXp).toBeUndefined();
  });

  it('doubles a junior’s days with a medior or senior of the beat on the show, but not otherwise', () => {
    const s = setup();
    const withMedior = journalist(s, 'a', 'junior', 'news');
    const withSenior = journalist(s, 'b', 'junior', 'news');
    const otherBeat = journalist(s, 'c', 'junior', 'news');
    const mentorAway = journalist(s, 'd', 'junior', 'news');
    const medior = journalist(s, 'm1', 'medior', 'news');
    const senior = journalist(s, 'm2', 'senior', 'news');
    const sporty = journalist(s, 'm3', 'medior', 'sport');
    const away = journalist(s, 'm4', 'medior', 'news', { away: awayNow });
    const aired = new Map<string, number>();
    addShow(s, 's1', 'news', ['a', 'm1'], aired);
    addShow(s, 's2', 'news', ['b', 'm2'], aired);
    addShow(s, 's3', 'news', ['c', 'm3'], aired);
    addShow(s, 's4', 'news', ['d', 'm4'], aired);
    gainBeatExperience(s, desks('a', 'b', 'c', 'd', 'm1', 'm2', 'm3', 'm4'), aired);
    expect(withMedior.beatXp).toEqual({ news: JOURNALISTS.experience.mentorFactor });
    expect(withSenior.beatXp).toEqual({ news: JOURNALISTS.experience.mentorFactor });
    expect(otherBeat.beatXp).toEqual({ news: 1 });
    expect(mentorAway.beatXp).toEqual({ news: 1 });
    // Mediors and seniors count days too, and are not doubled.
    expect(medior.beatXp).toEqual({ news: 1 });
    expect(senior.beatXp).toEqual({ news: 1 });
    expect(sporty.beatXp).toEqual({ news: 1 });
    expect(away.beatXp).toBeUndefined();
  });
});

describe('the sales jobs the Team tab offers (#791)', () => {
  it('hides the till until the gift shop and orders until phone lines are researched', () => {
    const s = structuredClone(createInitialState(1));
    s.unlocked = s.unlocked.filter((f) => f !== 'merchandise');
    s.techs = s.techs.filter((t) => t !== 'phoneIns');
    expect(salesJobsOpen(s)).toEqual(['deals', 'brands', 'airtime']);
    s.unlocked.push('merchandise');
    expect(salesJobsOpen(s)).toEqual(['deals', 'brands', 'airtime', 'till']);
    s.techs.push('phoneIns');
    expect(salesJobsOpen(s)).toEqual(['deals', 'brands', 'airtime', 'till', 'orders']);
  });

  it('still shows a locked job someone already holds', () => {
    const s = structuredClone(createInitialState(1));
    s.unlocked = s.unlocked.filter((f) => f !== 'merchandise');
    s.techs = s.techs.filter((t) => t !== 'phoneIns');
    expect(salesJobsOpen(s, ['orders'])).toEqual(['deals', 'brands', 'airtime', 'orders']);
  });
});
