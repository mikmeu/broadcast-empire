import { describe, expect, it } from 'vitest';
import { ENGINEER_TASKS, JINGLES, SHOW_JINGLES } from '../config/balance';
import { getGenre } from '../config/genres';
import { closeChannel, deleteShow, setChannelEngineer, startJinglePack, startShowJingles } from './actions';
import { runEngineers, taskDays } from './engineers';
import { beginJinglePack, beginShowJingles, jingleBlocker, jingleDays, jingleLift, showJingleBlocker, showJingleLift } from './jingles';
import { sensibleBot } from './bots';
import { createInitialState } from './newGame';
import { advance } from './tick';
import { employeesWithDesk, type Desks } from './office';
import type { Employee, GameState, Show } from './state';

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

/** The station set up above, with a radio show of a genre on its first slot (on three, so a music show makes the station a music one). */
function withShow(genre: 'hitList' | 'morningShow', skill = 100) {
  const made = setup(skill);
  const show = { ...made.s.shows[0]!, id: 'show-r', name: 'Radio show', genre, jingleOn: null, freshness: 0.5 } as Show;
  made.s.shows.push(show);
  made.channel.schedule = made.channel.schedule.map((_, i) => (i < 3 ? show.id : null));
  return { ...made, show };
}

describe('jingles for one show (#582)', () => {
  it('takes a day for a good engineer and two for a weak one', () => {
    expect(taskDays('showJingles', 100)).toBe(1);
    expect(taskDays('showJingles', 0)).toBe(2);
  });

  it('is started for a radio show on the engineer’s station, not twice', () => {
    const { s, engineer, channel, show } = withShow('morningShow');
    expect(showJingleBlocker(s, show.id, channel.id)).toContain('audio desk');
    beginShowJingles(s, show.id, channel.id);
    expect(engineer.task).toMatchObject({ kind: 'showJingles', showId: show.id, channelId: channel.id, daysLeft: 1 });
    expect(showJingleBlocker(s, show.id, channel.id)).toContain('busy');
    expect(jingleBlocker(s, channel.id)).toContain('busy');
  });

  it('is refused for a show that is not radio, not scheduled there, or on a station with no engineer', () => {
    const { s, channel, show } = withShow('morningShow');
    expect(showJingleBlocker(s, 'nope', channel.id)).toContain('doesn’t exist');
    show.genre = 'sitcom';
    expect(getGenre(show.genre).medium).toBe('tv');
    expect(showJingleBlocker(s, show.id, channel.id)).toContain('radio');
    show.genre = 'morningShow';
    channel.schedule = channel.schedule.map(() => null);
    expect(showJingleBlocker(s, show.id, channel.id)).toContain('not on');
    channel.schedule[0] = show.id;
    channel.engineerId = null;
    expect(showJingleBlocker(s, show.id, channel.id)).toContain('audio engineer');
    expect(startShowJingles(s, channel.id, show.id).ok).toBe(false);
  });

  it('can be made again after 30 days', () => {
    const { s, channel, show } = withShow('morningShow');
    show.jingleOn = s.day;
    s.day += SHOW_JINGLES.every - 1;
    expect(showJingleBlocker(s, show.id, channel.id)).toContain('can be made from');
    s.day += 1;
    expect(showJingleBlocker(s, show.id, channel.id)).not.toContain('can be made from');
  });

  it('ends in a lift that fades to nothing, bigger on a music station', () => {
    const talk = withShow('morningShow');
    const music = withShow('hitList');
    expect(showJingleLift(talk.s, talk.show, talk.channel)).toBe(0);
    talk.show.jingleOn = talk.s.day;
    music.show.jingleOn = music.s.day;
    expect(showJingleLift(talk.s, talk.show, talk.channel)).toBeCloseTo(SHOW_JINGLES.lift, 6);
    expect(showJingleLift(music.s, music.show, music.channel)).toBeCloseTo(SHOW_JINGLES.musicLift, 6);
    talk.s.day += SHOW_JINGLES.fade / 2;
    expect(showJingleLift(talk.s, talk.show, talk.channel)).toBeCloseTo(SHOW_JINGLES.lift / 2, 6);
    talk.s.day += SHOW_JINGLES.fade / 2;
    expect(showJingleLift(talk.s, talk.show, talk.channel)).toBe(0);
  });

  it('marks the show when the task ends, and says so', () => {
    const { s, engineer, channel, show, seated } = withShow('morningShow');
    engineer.task = { kind: 'showJingles', channelId: channel.id, showId: show.id, startedOn: s.day, daysLeft: 1 };
    const day = s.day;
    run(s, seated, 1);
    expect(engineer.task).toBeNull();
    expect(show.jingleOn).toBe(day);
    expect(s.messages.some((m) => /jingles for/.test(JSON.stringify(m)))).toBe(true);
  });

  it('is dropped when the show is cancelled or the station closes, and finishing tolerates a missing show', () => {
    const { s, engineer, channel, show, seated } = withShow('morningShow');
    engineer.task = { kind: 'showJingles', channelId: channel.id, showId: show.id, startedOn: s.day, daysLeft: 3 };
    const gone = deleteShow(s, show.id);
    expect(gone.ok).toBe(true);
    if (gone.ok) expect(gone.state.employees.find((e) => e.id === engineer.id)!.task).toBeNull();
    const closed = closeChannel(s, channel.id);
    expect(closed.ok).toBe(true);
    if (closed.ok) expect(closed.state.employees.find((e) => e.id === engineer.id)!.task).toBeNull();
    engineer.task = { kind: 'showJingles', channelId: channel.id, showId: 'missing', startedOn: s.day, daysLeft: 1 };
    expect(() => run(s, seated, 1)).not.toThrow();
    expect(engineer.task).toBeNull();
  });
});
