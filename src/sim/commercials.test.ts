import { describe, expect, it } from 'vitest';
import { COMMERCIALS, ENGINEER_TASKS, RELATIONS } from '../config/balance';
import { acceptCommercial, setChannelEngineer, setCommercials } from './actions';
import { askForCommercials, beginCommercial, commercialBlocker, commercialDays, freeEngineers, makerFor, takeCommercials } from './commercials';
import { runEngineers } from './engineers';
import { sensibleBot } from './bots';
import { createInitialState } from './newGame';
import { employeesWithDesk, type Desks } from './office';
import { Rng } from './rng';
import { relationOf } from './sales';
import { advance } from './tick';
import type { Employee, GameState } from './state';

const SPONSOR = 'Ferro Motors';

/** A radio station with an audio engineer on it, a salesperson on brands working a sponsor, and a desk map that seats both. */
function setup(skill = 50) {
  const s = structuredClone(advance(sensibleBot(createInitialState(1)), 3));
  const desk = [...employeesWithDesk(s).values()][0]!;
  const base = { ...s.employees[0]!, skill, morale: 100, away: null, trainingUntil: null, task: null } as Employee;
  const engineer = { ...base, id: 'eng-1', role: 'engineer' } as Employee;
  const seller = { ...base, id: 'sales-1', role: 'sales', salesJob: 'brands', brands: [SPONSOR] } as Employee;
  s.employees.push(engineer, seller);
  const channel = s.channels[0]!;
  channel.medium = 'radio';
  channel.engineerId = engineer.id;
  s.relations[SPONSOR] = { level: 1, points: 0 };
  const seated: Desks = new Map([[engineer.id, desk], [seller.id, desk]]);
  return { s, engineer, seller, channel, seated };
}

/** Mondays until a sponsor asks (the draw is random, 15% a week). */
function askUntilAsked(s: GameState, desked: Desks, tries = 400): boolean {
  for (let i = 0; i < tries && s.commercialRequests.length === 0; i++) askForCommercials(s, new Rng(i + 1), desked);
  return s.commercialRequests.length > 0;
}

describe('commercials made by the audio engineer for sponsors (#584)', () => {
  it('a sponsor asks only when a salesperson at a desk works on its brand', () => {
    const a = setup();
    expect(askUntilAsked(a.s, a.seated)).toBe(true);
    expect(a.s.commercialRequests[0]).toMatchObject({ sponsor: SPONSOR, expiresOn: a.s.day + COMMERCIALS.waitDays });
    const noDesk = setup();
    expect(askUntilAsked(noDesk.s, new Map([[noDesk.engineer.id, [...noDesk.seated.values()][0]!]]))).toBe(false);
    const dealer = setup();
    dealer.seller.salesJob = 'deals';
    expect(askUntilAsked(dealer.s, dealer.seated)).toBe(false);
  });

  it('a sponsor does not ask with no audio engineer, while one is open, or within the gap after a commercial', () => {
    const none = setup();
    none.s.employees = none.s.employees.filter((e) => e.role !== 'engineer');
    expect(askUntilAsked(none.s, none.seated)).toBe(false);
    const open = setup();
    open.s.commercialRequests.push({ id: 'cr-x', sponsor: SPONSOR, askedOn: open.s.day, expiresOn: open.s.day + 5 });
    for (let i = 0; i < 100; i++) askForCommercials(open.s, new Rng(i + 1), open.seated);
    expect(open.s.commercialRequests).toHaveLength(1);
    const recent = setup();
    recent.s.relations[SPONSOR]!.commercialOn = recent.s.day - (COMMERCIALS.every - 1);
    expect(askUntilAsked(recent.s, recent.seated)).toBe(false);
    recent.s.relations[SPONSOR]!.commercialOn = recent.s.day - COMMERCIALS.every;
    expect(askUntilAsked(recent.s, recent.seated)).toBe(true);
  });

  it('takes fewer days with a better engineer', () => {
    expect(commercialDays(50)).toBe(ENGINEER_TASKS.days.commercial);
    expect(commercialDays(100)).toBeLessThan(commercialDays(50));
    expect(commercialDays(0)).toBeGreaterThan(commercialDays(50));
  });

  it('is taken by an engineer with the switch on, and not by one with it off', () => {
    const { s, engineer, seated } = setup(50);
    s.commercialRequests.push({ id: 'cr-1', sponsor: SPONSOR, askedOn: s.day, expiresOn: s.day + COMMERCIALS.waitDays });
    takeCommercials(s, seated);
    expect(engineer.task).toBeNull();
    expect(s.commercialRequests).toHaveLength(1);
    engineer.commercials = true;
    takeCommercials(s, seated);
    expect(engineer.task).toMatchObject({ kind: 'commercial', sponsor: SPONSOR, daysLeft: ENGINEER_TASKS.days.commercial });
    expect(s.commercialRequests).toHaveLength(0);
    expect(makerFor(s, SPONSOR)).toBe(engineer);
  });

  it('can be accepted by hand with the switch off, by the most skilled free engineer', () => {
    const { s, engineer, channel, seated } = setup(50);
    s.commercialRequests.push({ id: 'cr-1', sponsor: SPONSOR, askedOn: s.day, expiresOn: s.day + 14 });
    // The test engineer is in no room of the game's own map: with no desk there is nobody to ask.
    expect(commercialBlocker(s, 'cr-1')).toContain('audio desk');
    expect(acceptCommercial(s, 'cr-1').ok).toBe(false);
    expect(commercialBlocker(s, 'nope')).toContain('lapsed');
    const other = { ...engineer, id: 'eng-2', skill: 90 } as Employee;
    s.employees.push(other);
    s.channels.push({ ...channel, id: 'ch-2', engineerId: other.id });
    const desks: Desks = new Map([...seated, [other.id, [...seated.values()][0]!]]);
    expect(freeEngineers(s, desks).map((e) => e.id)).toEqual(['eng-2', 'eng-1']);
    beginCommercial(s, s.commercialRequests[0]!, freeEngineers(s, desks)[0]!);
    expect(other.task).toMatchObject({ kind: 'commercial', sponsor: SPONSOR, daysLeft: commercialDays(90) });
    expect(s.commercialRequests).toHaveLength(0);
  });

  it('counts only the days at the desk, then adds the points and the day, and a level-up', () => {
    const { s, engineer, seated } = setup(50);
    engineer.task = { kind: 'commercial', channelId: s.channels[0]!.id, sponsor: SPONSOR, startedOn: s.day, daysLeft: 3 };
    runEngineers(s, new Map());
    expect(engineer.task?.daysLeft).toBe(3);
    runEngineers(s, seated);
    runEngineers(s, seated);
    expect(relationOf(s, SPONSOR).points).toBe(0);
    s.relations[SPONSOR]!.points = 20;
    runEngineers(s, seated);
    expect(engineer.task).toBeNull();
    // 20 + 15 points is a level-up from 1 (30 points) with 5 left.
    expect(relationOf(s, SPONSOR)).toMatchObject({ level: 2, points: 20 + COMMERCIALS.points - 30, commercialOn: s.day });
    expect(s.messages.some((m) => /commercial for Ferro Motors/.test(m.text))).toBe(true);
    expect(s.messages.some((m) => /level 2/.test(m.text))).toBe(true);
    expect(RELATIONS.levels).toBeGreaterThan(2);
  });

  it('a request nobody takes lapses', () => {
    const { s, seated } = setup();
    s.commercialRequests.push({ id: 'cr-1', sponsor: SPONSOR, askedOn: s.day, expiresOn: s.day + 3 });
    s.day += 2;
    takeCommercials(s, seated);
    expect(s.commercialRequests).toHaveLength(1);
    s.day += 1;
    takeCommercials(s, seated);
    expect(s.commercialRequests).toHaveLength(0);
    expect(s.messages.some((m) => /didn’t get its commercial/.test(m.text))).toBe(true);
  });

  it('is lost when the engineer is taken off the station', () => {
    const { s, engineer, channel } = setup();
    engineer.task = { kind: 'commercial', channelId: channel.id, sponsor: SPONSOR, startedOn: s.day, daysLeft: 5 };
    const off = setChannelEngineer(s, channel.id, null);
    expect(off.ok).toBe(true);
    if (off.ok) expect(off.state.employees.find((e) => e.id === engineer.id)!.task).toBeNull();
  });

  it('the switch is for audio engineers only', () => {
    const { s, engineer } = setup();
    expect(setCommercials(s, engineer.id, true).ok).toBe(true);
    expect(setCommercials(s, 'sales-1', true).ok).toBe(false);
  });
});
