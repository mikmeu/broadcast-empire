import { describe, expect, it } from 'vitest';
import { ENGINEER_TASKS, MARKETING, PROMOS } from '../config/balance';
import { runEngineers, taskDays } from './engineers';
import { promosPromotion, promotionFor } from './marketing';
import { sensibleBot } from './bots';
import { createInitialState } from './newGame';
import { advance } from './tick';
import { employeesWithDesk, type Desks } from './office';
import { closeChannel } from './actions';
import { unassign } from './staff';
import type { Employee, GameState } from './state';

/** A radio station with an audio engineer on it, and a desk map that seats them (or not). */
function setup(skill = 100) {
  const s = structuredClone(advance(sensibleBot(createInitialState(1)), 3));
  const desk = [...employeesWithDesk(s).values()][0]!;
  const engineer = { ...s.employees[0]!, id: 'eng-1', role: 'engineer', skill, morale: 100, away: null, trainingUntil: null, task: null } as Employee;
  s.employees.push(engineer);
  const channel = s.channels[0]!;
  channel.medium = 'radio';
  channel.engineerId = engineer.id;
  const seated: Desks = new Map([[engineer.id, desk]]);
  return { s, engineer, channel, seated, unseated: new Map() as Desks };
}

const run = (s: GameState, desked: Desks, days: number) => {
  for (let i = 0; i < days; i++) runEngineers(s, desked);
};

describe('promos and moods (#580)', () => {
  it('builds up on the engineer’s own station, with a desk', () => {
    const { s, channel, seated } = setup();
    run(s, seated, 20);
    expect(channel.promos).toBeGreaterThan(0.4);
    expect(channel.promos).toBeLessThanOrEqual(1);
  });

  it('builds on no other station', () => {
    const { s, seated } = setup();
    const other = structuredClone(s.channels[0]!);
    other.id = 'other';
    other.engineerId = null;
    s.channels.push(other);
    run(s, seated, 20);
    expect(other.promos ?? 0).toBe(0);
  });

  it('does not build without a desk, and fades', () => {
    const { s, channel, unseated } = setup();
    channel.promos = 0.5;
    run(s, unseated, 10);
    expect(channel.promos).toBeCloseTo(0.5 * (1 - PROMOS.fadeRate) ** 10, 6);
  });

  it('fades when the engineer is away', () => {
    const { s, engineer, channel } = setup();
    engineer.away = { from: s.day - 1, until: s.day + 10, kind: 'leave', temp: null } as unknown as Employee['away'];
    channel.promos = 0.5;
    const desked = employeesWithDesk(s);
    run(s, desked, 5);
    expect(channel.promos).toBeLessThan(0.5);
  });

  it('adds appeal under the shared cap, and the marketing tech multiplies it', () => {
    const { s, channel } = setup();
    channel.promos = 1;
    const base = promosPromotion(s, channel.id);
    expect(base).toBeCloseTo(PROMOS.maxPromotion, 6);
    expect(promotionFor(s, [channel.id], 'capital', 'teens')).toBeCloseTo(PROMOS.maxPromotion, 6);
    s.promotion[channel.id] = { capital: { teens: MARKETING.maxPromotion } };
    expect(promotionFor(s, [channel.id], 'capital', 'teens')).toBe(MARKETING.maxPromotion);
  });
});

describe('tasks of an audio engineer (#580)', () => {
  it('takes days by skill, at least one', () => {
    expect(taskDays('promos', 50)).toBe(1);
    expect(taskDays('promos', 100)).toBe(1);
    expect(taskDays('promos', 5)).toBe(2 * ENGINEER_TASKS.days.promos);
  });

  it('a task counts down and ends', () => {
    const { s, engineer, channel, seated } = setup();
    // A kind of a later issue: it has the engineer's days, and the promos wait.
    engineer.task = { kind: 'jingle' as never, channelId: channel.id, startedOn: s.day, daysLeft: 2 };
    run(s, seated, 1);
    expect(engineer.task?.daysLeft).toBe(1);
    expect(channel.promos ?? 0).toBe(0);
    run(s, seated, 1);
    expect(engineer.task).toBeNull();
    run(s, seated, 1);
    expect(channel.promos).toBeGreaterThan(0);
  });

  it('is cleared when the engineer goes or the station closes', () => {
    const { s, engineer, channel } = setup();
    engineer.task = { kind: 'promos', channelId: channel.id, startedOn: s.day, daysLeft: 3 };
    const left = structuredClone(s);
    unassign(left, engineer.id);
    expect(left.employees.find((e) => e.id === engineer.id)!.task).toBeNull();
    const closed = closeChannel(s, channel.id);
    if (closed.ok) expect(closed.state.employees.find((e) => e.id === engineer.id)!.task).toBeNull();
  });
});
