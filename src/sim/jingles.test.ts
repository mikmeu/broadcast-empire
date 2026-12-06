import { describe, expect, it } from 'vitest';
import { ENGINEER_TASKS, JINGLES } from '../config/balance';
import { closeChannel, setChannelEngineer, startJinglePack } from './actions';
import { runEngineers } from './engineers';
import { beginJinglePack, jingleBlocker, jingleDays, jingleLift } from './jingles';
import { sensibleBot } from './bots';
import { createInitialState } from './newGame';
import { advance } from './tick';
import { employeesWithDesk, type Desks } from './office';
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
  for (let i = 0; i < days; i++) {
    runEngineers(s, desked);
    s.day += 1;
  }
};

describe('a jingle pack for a radio station (#581)', () => {
  it('takes fewer days with a better engineer, at least one', () => {
    expect(jingleDays(100)).toBeLessThan(jingleDays(50));
    expect(jingleDays(50)).toBe(ENGINEER_TASKS.days.jingles);
    expect(jingleDays(0)).toBe(2 * ENGINEER_TASKS.days.jingles);
  });

  it('is started on a station with an engineer, and not twice', () => {
    const { s, engineer, channel } = setup(100);
    // The test engineer is in no room of the game's own map, so the desk is what stops them here.
    expect(jingleBlocker(s, channel.id)).toContain('audio desk');
    beginJinglePack(s, channel.id);
    expect(engineer.task).toMatchObject({ kind: 'jingles', channelId: channel.id, daysLeft: jingleDays(100) });
    expect(jingleBlocker(s, channel.id)).toContain('already');
  });

  it('is refused on a station with no engineer', () => {
    const { s, channel } = setup();
    channel.engineerId = null;
    expect(jingleBlocker(s, channel.id)).toContain('audio engineer');
    expect(startJinglePack(s, channel.id).ok).toBe(false);
  });

  it('counts down only on days the engineer is at a desk, and ends in a lift', () => {
    const { s, engineer, channel, seated, unseated } = setup();
    engineer.task = { kind: 'jingles', channelId: channel.id, startedOn: s.day, daysLeft: 3 };
    run(s, unseated, 5);
    expect(engineer.task?.daysLeft).toBe(3);
    run(s, seated, 2);
    expect(engineer.task?.daysLeft).toBe(1);
    expect(channel.jinglesOn ?? null).toBeNull();
    const finishedOn = s.day;
    run(s, seated, 1);
    expect(engineer.task).toBeNull();
    expect(channel.jinglesOn).toBe(finishedOn);
    expect(s.messages.some((m) => /jingle pack for/.test(JSON.stringify(m)))).toBe(true);
  });

  it('lifts every programme, then fades in a straight line to nothing', () => {
    const { s, channel } = setup();
    expect(jingleLift(s, channel)).toBe(0);
    channel.jinglesOn = s.day;
    expect(jingleLift(s, channel)).toBeCloseTo(JINGLES.lift, 6);
    s.day += JINGLES.fade / 2;
    expect(jingleLift(s, channel)).toBeCloseTo(JINGLES.lift / 2, 6);
    s.day += JINGLES.fade / 2;
    expect(jingleLift(s, channel)).toBe(0);
  });

  it('a new pack waits for a year after the last', () => {
    const { s, channel } = setup();
    channel.jinglesOn = s.day;
    s.day += JINGLES.every - 1;
    expect(jingleBlocker(s, channel.id)).toContain('can be made from');
    s.day += 1;
    expect(jingleBlocker(s, channel.id)).not.toContain('can be made from');
  });

  it('is lost when the engineer is taken off the station or it closes', () => {
    const { s, engineer, channel } = setup();
    engineer.task = { kind: 'jingles', channelId: channel.id, startedOn: s.day, daysLeft: 5 };
    const off = setChannelEngineer(s, channel.id, null);
    expect(off.ok).toBe(true);
    if (off.ok) expect(off.state.employees.find((e) => e.id === engineer.id)!.task).toBeNull();
    const closed = closeChannel(s, channel.id);
    if (closed.ok) expect(closed.state.employees.find((e) => e.id === engineer.id)!.task).toBeNull();
  });
});
