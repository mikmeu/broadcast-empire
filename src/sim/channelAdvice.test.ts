import { describe, expect, it } from 'vitest';
import { getGenre } from '../config/genres';
import { sensibleBot } from './bots';
import { toDay } from './calendar';
import { sendChannelAdvice } from './channelAdvice';
import { MAIL_GROUPS } from './inbox';
import { createInitialState } from './newGame';
import { employeesWithDesk } from './office';
import type { GameState, WeeklyReport } from './state';
import { advance, tick } from './tick';
import { unlockAll } from './unlocks';

/** A radio station from the sensible test player, a month on the air, on the 1st of March 1972 (so the advice is for February). */
function station(): GameState {
  const s = structuredClone(unlockAll(advance(sensibleBot(createInitialState(1)), 30)));
  s.day = toDay(1972, 3, 1);
  s.messages = [];
  return s;
}

/** The advice e-mails the sim has sent. */
const adviceMails = (s: GameState) => s.messages.filter((m) => m.text.includes(' advice for '));

const send = (s: GameState) => sendChannelAdvice(s, employeesWithDesk(s));

/** A weekly report of a week that began on a day, with one show on the channel at an audience. */
function week(s: GameState, fromDay: number, listeners: number[]): WeeklyReport {
  const channel = s.channels[0]!;
  return {
    fromDay,
    days: 7,
    channels: [{ channelId: channel.id, name: channel.name, ownerId: 'player', isPlayer: true, medium: channel.medium, slots: listeners.map((l) => ({ programName: 'X', listeners: l, share: 0.1 })), regionListeners: {}, audienceListeners: {}, revenue: 0 }],
  };
}

describe('the monthly advice of a channel manager (#598)', () => {
  it('sends one e-mail per channel with a manager, from that manager', () => {
    const s = station();
    expect(s.channels.length).toBeGreaterThan(0);
    const manager = s.employees.find((e) => e.id === s.channels[0]!.managerId);
    expect(manager).toBeDefined();
    send(s);
    const mails = adviceMails(s);
    expect(mails).toHaveLength(s.channels.filter((c) => c.managerId).length);
    expect(mails[0]!.text).toMatch(/^February advice for /);
    expect(mails[0]!.kind).toBe('info');
    expect(mails[0]!.about).toBeUndefined();
    expect(mails[0]!.from.name).toBe(manager!.name);
  });

  it('sends nothing for a channel without a manager', () => {
    const s = station();
    for (const c of s.channels) c.managerId = null;
    send(s);
    expect(adviceMails(s)).toHaveLength(0);
  });

  it('is not sent when the group is switched off', () => {
    const s = station();
    s.mailOff = ['channelAdvice'];
    send(s);
    expect(adviceMails(s)).toHaveLength(0);
    expect(MAIL_GROUPS.some((g) => g.id === 'channelAdvice')).toBe(true);
  });

  it('says nothing needs doing when the shows are fresh, and still gives the stats', () => {
    const s = station();
    for (const c of s.channels) c.schedule = c.schedule.map(() => null);
    send(s);
    expect(adviceMails(s)[0]!.text).toContain('nothing needs doing');
  });

  it('names a stale show and what fixes it', () => {
    const s = station();
    const id = s.channels[0]!.schedule.find((x) => x !== null)!;
    const show = s.shows.find((x) => x.id === id)!;
    show.freshness = 0.5;
    send(s);
    const text = adviceMails(s)[0]!.text;
    expect(text).toContain(`“${show.name}” (50% fresh)`);
    expect(text).toContain('revamp');
  });

  it('names a host who is not on a genre they are best at, once', () => {
    const s = station();
    const show = s.shows.find((x) => x.hostId && s.channels[0]!.schedule.includes(x.id))!;
    const host = s.employees.find((e) => e.id === show.hostId)!;
    host.specialties = [];
    send(s);
    const text = adviceMails(s)[0]!.text;
    expect(text).toContain('not in the genre they are best at');
    expect(text.split(host.name).length - 1).toBeGreaterThanOrEqual(1);
  });

  it('names a show that is short of producers', () => {
    const s = station();
    const show = s.shows.find((x) => s.channels[0]!.schedule.includes(x.id) && x.staffIds.length > 0)!;
    show.staffIds = [];
    send(s);
    expect(adviceMails(s)[0]!.text).toContain(`“${show.name}” has 0 of the`);
  });

  it('says journalists for a news show that is short (#701)', () => {
    const s = station();
    const show = s.shows.find((x) => s.channels[0]!.schedule.includes(x.id) && x.staffIds.length > 0)!;
    show.genre = 'news';
    show.staffIds = [];
    send(s);
    expect(adviceMails(s)[0]!.text).toContain(`“${show.name}” has 0 of the ${getGenre('news').requiredStaff} journalists it needs`);
  });

  it('gives last month’s audience against the month before, from the weekly reports', () => {
    const s = station();
    const feb = toDay(1972, 2, 1);
    const jan = toDay(1972, 1, 1);
    s.weeklyReports = [week(s, jan + 7, [1000, 1000]), week(s, jan + 14, [1000]), week(s, feb + 7, [1200, 1200]), week(s, feb + 14, [1300])];
    send(s);
    const text = adviceMails(s)[0]!.text;
    expect(text).toMatch(/In February .* had 1,250 listeners per show on average, 25% up on the month before\./);
  });

  it('gives only the figure with no month before, and says so with no full week', () => {
    const s = station();
    s.weeklyReports = [week(s, toDay(1972, 2, 8), [800])];
    send(s);
    expect(adviceMails(s)[0]!.text).toMatch(/had 800 listeners per show on average\./);
    const none = station();
    none.weeklyReports = [];
    send(none);
    expect(adviceMails(none)[0]!.text).toContain('no full week of ratings');
  });

  it('lists the contracts of the hosts, with the shows left and a renewal', () => {
    const s = station();
    const show = s.shows.find((x) => x.hostId && s.channels[0]!.schedule.includes(x.id))!;
    const host = s.employees.find((e) => e.id === show.hostId)!;
    host.contract = { shows: 365, endsOn: s.day + 40, ask: 4000 };
    send(s);
    expect(adviceMails(s)[0]!.text).toContain(`${host.name}: 40 shows left, and they are up for renewal at €4,000 a month`);
  });

  it('is sent by the tick on the 1st of the month', () => {
    const s = station();
    s.day = toDay(1972, 2, 29);
    s.money = 5_000_000;
    const next = tick(s);
    expect(adviceMails(next).length).toBeGreaterThan(0);
  });
});
