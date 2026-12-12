import { describe, expect, it } from 'vitest';
import { CONTENT, INVESTIGATIONS, MERCH, PRODUCTION, XP } from '../config/balance';
import { documentaryTerms, expireReports, podcastFee, publishBlocker, reportFreshness, reportMonthsLeft } from './reportPublishing';
import { streamingCatalogue, streamingCosts } from './streaming';
import { INVESTIGATION_TOPICS, investigationTopic } from '../config/investigations';
import { dropInvestigation, setInvestigationPublish, setInvestigationShow, startInvestigation, type ActionResult } from './actions';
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

describe('two reports for one show (#724)', () => {
  /** Two reports on news1, both finished on the same day. */
  function twoReady() {
    const { s } = newsroom();
    const started = ok(startInvestigation(ok(startInvestigation(s, 'lead', [], 'news1')), 'other', [], 'news1'));
    for (let i = 0; i < INVESTIGATIONS.days; i++) workOnInvestigations(started, desks('lead', 'other'));
    return started;
  }

  it('the second report takes the next free day, and Penny says why', () => {
    const started = twoReady();
    const days = started.investigations.map((i) => i.airsOn).sort();
    expect(days).toEqual([started.day + 1, started.day + 2]);
    expect(started.messages.at(-1)!.text).toMatch(/airs another report first/);
  });

  it('a day with two reports set for one show settles one; the other waits, with no second lift', () => {
    const started = twoReady();
    started.investigations.forEach((i) => (i.airsOn = started.day + 1));
    started.day += 1;
    const first = reportFor(started, 'news1')!;
    const result = { day: started.day, channels: [{ channelId: started.channels[0]!.id, slots: [{ showId: 'news1', listeners: 1000 }] }] } as unknown as DayResult;
    settleReports(started, result);
    expect(started.investigations).toHaveLength(1);
    expect(started.investigations[0]!.id).not.toBe(first.id);
    expect(started.investigations[0]!.airsOn).toBeUndefined();
    expect(started.shows.find((x) => x.id === 'news1')!.hype).toBeCloseTo(MERCH.hype.start + INVESTIGATIONS.hype);
    expect(started.messages.filter((m) => /aired on/.test(m.text))).toHaveLength(1);
    workOnInvestigations(started, desks());
    expect(started.investigations[0]!.airsOn).toBe(started.day + 1);
  });

  it('moving a report to a show that has one airing tomorrow puts it on the day after', () => {
    const { s } = newsroom();
    s.shows.push({ ...structuredClone(s.shows[0]!), id: 'news2', name: 'Late News', genre: 'tvNews', staffIds: [], writerIds: [], editorIds: [] });
    s.channels[0]!.schedule[1] = 'news2';
    const started = ok(startInvestigation(ok(startInvestigation(s, 'lead', [], 'news1')), 'other', [], 'news2'));
    for (let i = 0; i < INVESTIGATIONS.days; i++) workOnInvestigations(started, desks('lead', 'other'));
    const moved = ok(setInvestigationShow(started, started.investigations[1]!.id, 'news1'));
    workOnInvestigations(moved, desks());
    expect(moved.investigations.map((i) => i.airsOn).sort()).toEqual([moved.day + 1, moved.day + 2]);
  });
});

describe('a report as a documentary and a podcast (#621)', () => {
  /** A report that has aired today, with what the player chose, on a station with money, Podcasting and a library with room. */
  function aired(publish: ('documentary' | 'podcast')[], tweak: (s: GameState) => void = () => {}) {
    const { s } = newsroom();
    s.money = 1_000_000;
    if (!s.techs.includes('podcasting')) s.techs.push('podcasting');
    s.library = [];
    s.records = [];
    s.productionOrders = [];
    tweak(s);
    const begun = ok(startInvestigation(s, 'lead', [], 'news1'));
    const started = ok(setInvestigationPublish(begun, begun.investigations[0]!.id, publish));
    for (let i = 0; i < INVESTIGATIONS.days; i++) workOnInvestigations(started, desks('lead'));
    started.day += 1;
    const result = { day: started.day, channels: [{ channelId: started.channels[0]!.id, slots: [{ showId: 'news1', listeners: 1000 }] }] } as unknown as DayResult;
    return { started, settle: () => settleReports(started, result) };
  }
  const noEngineer = (s: GameState) => {
    s.employees = s.employees.filter((e) => e.role !== 'engineer');
  };

  it('you can choose both, and change it until the report airs', () => {
    const started = ok(startInvestigation(newsroom().s, 'lead', [], 'news1'));
    const id = started.investigations[0]!.id;
    expect(ok(setInvestigationPublish(started, id, ['podcast', 'documentary'])).investigations[0]!.publish).toEqual(['documentary', 'podcast']);
    started.investigations[0]!.airsOn = started.day;
    expect(error(setInvestigationPublish(started, id, []))).toMatch(/airs today/);
    expect(error(setInvestigationPublish(started, 'inv-none', []))).toMatch(/no such/);
  });

  it('a podcast is free with an audio engineer at an audio desk, and has a fee without', () => {
    // An engineer with no desk to work at does not make it free.
    const deskless = aired(['podcast'], (s) => {
      s.employees.push({ ...structuredClone(s.employees[0]!), id: 'eng', role: 'engineer' } as Employee);
    });
    expect(podcastFee(deskless.started)).toBeGreaterThan(0);
    expect(podcastFee(deskless.started, true)).toBe(0);
    const fee = aired(['podcast'], noEngineer);
    const before = fee.started.money;
    fee.settle();
    expect(before - fee.started.money).toBe(podcastFee(fee.started));
    expect(fee.started.publishedReports).toHaveLength(1);
    expect(fee.started.messages.at(-1)!.text).toMatch(/podcast/);
  });

  it('a podcast needs the research Podcasting and money, and Penny says why when it cannot go out', () => {
    const noTech = aired(['podcast'], (s) => {
      s.techs = s.techs.filter((t) => t !== 'podcasting');
    });
    expect(publishBlocker(noTech.started, 'podcast')).toMatch(/Podcasting/);
    noTech.settle();
    expect(noTech.started.publishedReports).toHaveLength(0);
    expect(noTech.started.messages.some((m) => /could not go out as a podcast/.test(m.text))).toBe(true);
    const poor = aired(['podcast'], noEngineer);
    poor.started.money = 0;
    expect(publishBlocker(poor.started, 'podcast')).toMatch(/Not enough money/);
  });

  it('a documentary is a library title priced as a custom show, and needs room in a library', () => {
    const full = aired(['documentary'], (s) => {
      s.rooms = s.rooms.filter((r) => r.type !== 'library');
    });
    expect(publishBlocker(full.started, 'documentary')).toMatch(/library/);
    full.settle();
    expect(full.started.library).toHaveLength(0);
    expect(full.started.money).toBe(1_000_000);

    const { started, settle } = aired(['documentary']);
    expect(publishBlocker(started, 'documentary')).toBeNull();
    const terms = documentaryTerms(started);
    const before = started.money;
    settle();
    expect(before - started.money).toBe(terms.upfront);
    const title = started.library.find((t) => t.genre === 'documentary')!;
    expect(title).toMatchObject({ airingsLeft: terms.episodes, perAiring: terms.perAiring });
    expect(title.quality).toBeGreaterThan(0);
  });

  it('a podcast counts in the streaming catalogue, and loses its freshness over a year', () => {
    const { started, settle } = aired(['podcast'], noEngineer);
    const base = streamingCatalogue(started);
    settle();
    const catalogue = streamingCatalogue(started);
    expect(catalogue.reports).toBe(1);
    expect(catalogue.size).toBe(base.size + 1);
    const report = started.publishedReports[0]!;
    expect(reportFreshness(started, report)).toBe(1);
    started.day += Math.round((INVESTIGATIONS.publish.freshMonths * PRODUCTION.daysPerMonth) / 2);
    expect(reportFreshness(started, report)).toBeLessThan(1);
    expect(reportFreshness(started, report)).toBeGreaterThan(CONTENT.minFreshness);
    started.day += Math.round(INVESTIGATIONS.publish.freshMonths * PRODUCTION.daysPerMonth);
    expect(reportFreshness(started, report)).toBeCloseTo(CONTENT.minFreshness);
    expect(reportMonthsLeft(started, report)).toBeGreaterThan(0);
  });

  it('a podcast leaves the catalogue after 24 months', () => {
    const { started, settle } = aired(['podcast'], noEngineer);
    settle();
    started.day += Math.ceil(INVESTIGATIONS.publish.keepMonths * PRODUCTION.daysPerMonth) + 1;
    expect(streamingCatalogue(started).reports).toBe(0);
    expireReports(started);
    expect(started.publishedReports).toHaveLength(0);
  });

  it('a podcast costs nothing a month in the streaming service', () => {
    const { started, settle } = aired(['podcast'], noEngineer);
    const before = streamingCosts(started);
    settle();
    expect(streamingCosts(started)).toEqual(before);
  });
});
