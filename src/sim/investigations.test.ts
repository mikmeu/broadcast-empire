import { describe, expect, it } from 'vitest';
import { INVESTIGATIONS, MERCH, XP } from '../config/balance';
import { INVESTIGATION_TOPICS, investigationTopic } from '../config/investigations';
import { dropInvestigation, setInvestigationShow, startInvestigation, type ActionResult } from './actions';
import { sensibleBot } from './bots';
import { inProgress, investigationBlocker, leaveInvestigations, reportFor, reportQuality, settleReports, workOnInvestigations } from './investigations';
import { createInitialState } from './newGame';
import type { Desks } from './office';
import type { DayResult, Employee, GameState } from './state';
import { unassign } from './staff';
import { unlockAll } from './unlocks';

const station = () => structuredClone(unlockAll(sensibleBot(createInitialState(1))));
const desks = (...ids: string[]) => new Map(ids.map((id) => [id, {}])) as unknown as Desks;
const awayNow = { from: 0, until: 1_000_000, temp: null } as unknown as Employee['away'];

function ok(result: ActionResult): GameState & { lastId?: string } {
  if (!result.ok) throw new Error(result.error);
  return Object.assign(result.state, { lastId: result.id });
}
const error = (result: ActionResult) => (result.ok ? 'no error' : result.error);

/** A station with a news show on the first channel and a few journalists. */
function newsroom() {
  const s = station();
  const journalist = (id: string, seniority: 'junior' | 'medior' | 'senior', beat: 'news' | 'sport' | 'entertainment', skill = 60): Employee => {
    const e: Employee = { ...structuredClone(s.employees[0]!), id, name: id, role: 'journalist', department: null, seniority, beat, skill, away: null, trainingUntil: null, leaving: null, xp: 0 };
    delete e.beatXp;
    s.employees.push(e);
    return e;
  };
  s.shows.push({ ...structuredClone(s.shows[0]!), id: 'news1', name: 'The Evening News', genre: 'news', staffIds: [], writerIds: [], editorIds: [] });
  s.shows.push({ ...structuredClone(s.shows[0]!), id: 'music', name: 'Hits', genre: 'top40', staffIds: [], writerIds: [], editorIds: [] });
  s.channels[0]!.schedule[0] = 'news1';
  const lead = journalist('lead', 'senior', 'news', 80);
  const m1 = journalist('m1', 'medior', 'news');
  const m2 = journalist('m2', 'medior', 'sport');
  const m3 = journalist('m3', 'medior', 'news');
  const junior = journalist('jun', 'junior', 'news');
  const other = journalist('other', 'senior', 'sport');
  return { s, lead, m1, m2, m3, junior, other };
}

describe('investigative reports (#703)', () => {
  it('only a senior leads, up to two mediors join, and the show is one of your news shows', () => {
    const { s } = newsroom();
    expect(investigationBlocker(s, 'lead', ['m1', 'm2'], 'news1')).toBeNull();
    expect(investigationBlocker(s, 'm1', [], 'news1')).toMatch(/senior/);
    expect(investigationBlocker(s, 'lead', ['m1', 'm2', 'm3'], 'news1')).toMatch(/at most 2/);
    expect(investigationBlocker(s, 'lead', ['jun'], 'news1')).toMatch(/medior/);
    expect(investigationBlocker(s, 'lead', ['other'], 'news1')).toMatch(/medior/);
    expect(investigationBlocker(s, 'lead', ['m1', 'm1'], 'news1')).toMatch(/only once/);
    expect(investigationBlocker(s, 'lead', [], 'music')).toMatch(/news shows/);
    expect(investigationBlocker(s, 'lead', [], 'nowhere')).toMatch(/news shows/);
  });

  it('nobody is on two investigations at once', () => {
    const { s } = newsroom();
    const started = ok(startInvestigation(s, 'lead', ['m1'], 'news1'));
    expect(started.investigations).toHaveLength(1);
    expect(error(startInvestigation(started, 'lead', [], 'news1'))).toMatch(/already/);
    expect(error(startInvestigation(started, 'other', ['m1'], 'news1'))).toMatch(/already/);
    expect(ok(startInvestigation(started, 'other', ['m2'], 'news1')).investigations).toHaveLength(2);
    // The message tells it began.
    expect(started.messages.at(-1)!.text).toMatch(/The Evening News/);
  });

  it('the subjects are taken from the list by the day, and skip one in use', () => {
    expect(investigationTopic(0, [])).toBe(INVESTIGATION_TOPICS[0]);
    expect(investigationTopic(0, [INVESTIGATION_TOPICS[0]!])).toBe(INVESTIGATION_TOPICS[1]);
    expect(investigationTopic(INVESTIGATION_TOPICS.length, [])).toBe(INVESTIGATION_TOPICS[0]);
  });

  it('a day counts only when the lead works: at a desk, not away, not on a course', () => {
    const { s, lead } = newsroom();
    const started = ok(startInvestigation(s, 'lead', [], 'news1'));
    workOnInvestigations(started, desks('lead'));
    expect(started.investigations[0]!.daysDone).toBe(1);
    workOnInvestigations(started, desks());
    expect(started.investigations[0]!.daysDone).toBe(1);
    const away = structuredClone(started);
    away.employees.find((e) => e.id === lead.id)!.away = awayNow;
    workOnInvestigations(away, desks('lead'));
    expect(away.investigations[0]!.daysDone).toBe(1);
    const course = structuredClone(started);
    course.employees.find((e) => e.id === lead.id)!.trainingUntil = 99999;
    workOnInvestigations(course, desks('lead'));
    expect(course.investigations[0]!.daysDone).toBe(1);
  });

  it('a medior who works gets a day in their own beat and more experience; one without a desk gets nothing', () => {
    const { s } = newsroom();
    const started = ok(startInvestigation(s, 'lead', ['m1', 'm2'], 'news1'));
    workOnInvestigations(started, desks('lead', 'm1'));
    const m1 = started.employees.find((e) => e.id === 'm1')!;
    const m2 = started.employees.find((e) => e.id === 'm2')!;
    expect(m1.beatXp).toEqual({ news: 1 });
    expect(m1.xp).toBe(INVESTIGATIONS.mediorXp * XP.perDay);
    expect(m2.beatXp).toBeUndefined();
    expect(m2.xp).toBe(0);
  });

  it('after its days the quality is fixed, the mediors are freed, and it airs the next day', () => {
    const { s } = newsroom();
    const started = ok(startInvestigation(s, 'lead', ['m1', 'm2'], 'news1'));
    for (let i = 0; i < INVESTIGATIONS.days - 1; i++) workOnInvestigations(started, desks('lead'));
    const inv = started.investigations[0]!;
    expect(inProgress(inv)).toBe(true);
    expect(inv.airsOn).toBeUndefined();
    workOnInvestigations(started, desks('lead'));
    expect(inProgress(inv)).toBe(false);
    expect(inv.quality).toBeCloseTo(Math.min(1, 0.8 * (1 + INVESTIGATIONS.mediorLift * 2)));
    expect(inv.mediorIds).toEqual([]);
    expect(inv.airsOn).toBe(started.day + 1);
    expect(started.messages.at(-1)!.text).toMatch(/is ready/);
    // The mediors are free for another report.
    expect(investigationBlocker(started, 'other', ['m1', 'm2'], 'news1')).toBeNull();
  });

  it('the quality is the lead’s skill, better for each medior, at most 1', () => {
    expect(reportQuality({ skill: 50 }, 0)).toBeCloseTo(0.5);
    expect(reportQuality({ skill: 50 }, 2)).toBeCloseTo(0.5 * (1 + 2 * INVESTIGATIONS.mediorLift));
    expect(reportQuality({ skill: 95 }, 2)).toBe(1);
  });

  it('airs on its day only, on its show', () => {
    const { s } = newsroom();
    const started = ok(startInvestigation(s, 'lead', [], 'news1'));
    for (let i = 0; i < INVESTIGATIONS.days; i++) workOnInvestigations(started, desks('lead'));
    expect(reportFor(started, 'news1')).toBeUndefined();
    started.day += 1;
    expect(reportFor(started, 'news1')?.topic).toBe(started.investigations[0]!.topic);
    expect(reportFor(started, 'music')).toBeUndefined();
  });

  it('once aired it lifts the show’s hype, tells how many listened, and is gone', () => {
    const { s } = newsroom();
    const started = ok(startInvestigation(s, 'lead', [], 'news1'));
    for (let i = 0; i < INVESTIGATIONS.days; i++) workOnInvestigations(started, desks('lead'));
    started.day += 1;
    const result = { day: started.day, channels: [{ channelId: started.channels[0]!.id, slots: [{ showId: 'news1', listeners: 12_345 }] }] } as unknown as DayResult;
    settleReports(started, result);
    expect(started.investigations).toHaveLength(0);
    expect(started.shows.find((x) => x.id === 'news1')!.hype).toBeCloseTo(MERCH.hype.start + INVESTIGATIONS.hype);
    expect(started.messages.at(-1)!.text).toMatch(/12,345/);
  });

  it('a report that did not go out waits for another day', () => {
    const { s } = newsroom();
    const started = ok(startInvestigation(s, 'lead', [], 'news1'));
    for (let i = 0; i < INVESTIGATIONS.days; i++) workOnInvestigations(started, desks('lead'));
    started.day += 1;
    settleReports(started, { day: started.day, channels: [{ channelId: started.channels[0]!.id, slots: [] }] } as unknown as DayResult);
    expect(started.investigations).toHaveLength(1);
    expect(started.investigations[0]!.airsOn).toBeUndefined();
    expect(started.investigations[0]!.waitingSince).toBe(started.day);
  });

  it('a ready report with its show off every schedule waits, then is dropped after the wait', () => {
    const { s } = newsroom();
    const started = ok(startInvestigation(s, 'lead', [], 'news1'));
    for (const channel of started.channels) channel.schedule = channel.schedule.map((id) => (id === 'news1' ? null : id));
    for (let i = 0; i < INVESTIGATIONS.days; i++) workOnInvestigations(started, desks('lead'));
    const inv = started.investigations[0]!;
    expect(inv.airsOn).toBeUndefined();
    expect(inv.waitingSince).toBe(started.day);
    expect(started.messages.at(-1)!.text).toMatch(/no channel/);
    const messages = started.messages.length;
    started.day += INVESTIGATIONS.waitDays - 1;
    workOnInvestigations(started, desks('lead'));
    expect(started.investigations).toHaveLength(1);
    expect(started.messages).toHaveLength(messages);
    started.day += 1;
    workOnInvestigations(started, desks('lead'));
    expect(started.investigations).toHaveLength(0);
    expect(started.messages.at(-1)!.text).toMatch(/dropped/);
  });

  it('a waiting report finds its day when its show is put on a schedule, or another show is picked', () => {
    const { s } = newsroom();
    s.shows.push({ ...structuredClone(s.shows[0]!), id: 'news2', name: 'Late News', genre: 'tvNews', staffIds: [], writerIds: [], editorIds: [] });
    const started = ok(startInvestigation(s, 'lead', [], 'news2'));
    for (let i = 0; i < INVESTIGATIONS.days; i++) workOnInvestigations(started, desks('lead'));
    expect(started.investigations[0]!.airsOn).toBeUndefined();
    expect(error(setInvestigationShow(started, started.investigations[0]!.id, 'music'))).toMatch(/news shows/);
    const changed = ok(setInvestigationShow(started, started.investigations[0]!.id, 'news1'));
    workOnInvestigations(changed, desks('lead'));
    expect(changed.investigations[0]!.airsOn).toBe(changed.day + 1);
    expect(changed.investigations[0]!.showId).toBe('news1');
  });

  it('a medior who leaves is off the report; a lead who leaves ends it', () => {
    const { s } = newsroom();
    const started = ok(startInvestigation(s, 'lead', ['m1', 'm2'], 'news1'));
    unassign(started, 'm1');
    expect(started.investigations[0]!.mediorIds).toEqual(['m2']);
    leaveInvestigations(started, 'lead');
    expect(started.investigations).toHaveLength(0);
    expect(started.messages.at(-1)!.text).toMatch(/dropped/);
  });

  it('you can drop a report', () => {
    const { s } = newsroom();
    const started = ok(startInvestigation(s, 'lead', ['m1'], 'news1'));
    const dropped = ok(dropInvestigation(started, started.investigations[0]!.id));
    expect(dropped.investigations).toHaveLength(0);
    expect(error(dropInvestigation(dropped, 'inv-none'))).toMatch(/no such/);
  });
});
