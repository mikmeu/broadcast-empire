import { describe, expect, it } from 'vitest';
import { ENGINEER_TASKS, JINGLES, SHOW_JINGLES, TV_JINGLES } from '../config/balance';
import { getGenre } from '../config/genres';
import { closeChannel, deleteShow, setChannelEngineer, startJinglePack, startShowJingles, startTvJingle } from './actions';
import { runEngineers, taskDays } from './engineers';
import { beginJinglePack, beginShowJingles, beginTvJingle, jingleBlocker, jingleDays, jingleLift, showJingleBlocker, showJingleLift, tvJingleBlocker, tvJingleDays, tvJingleLift } from './jingles';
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

/** The station set up above, plus a TV channel with a produced TV show on its first slot. The engineer leaves the radio station when `free` is set. */
function withTvShow(skill = 100, free = false) {
  const made = setup(skill);
  const tv = { ...structuredClone(made.channel), id: 'tv-1', name: 'TV One', medium: 'tv', engineerId: null } as GameState['channels'][number];
  const show = { ...made.s.shows[0]!, id: 'show-tv', name: 'TV show', genre: 'sitcom', jingleOn: null, freshness: 0.5 } as Show;
  tv.schedule = tv.schedule.map((_, i) => (i === 0 ? show.id : null));
  made.s.channels.push(tv);
  made.s.shows.push(show);
  if (free) made.channel.engineerId = null;
  return { ...made, tv, show };
}

describe('a jingle for a TV show (#583)', () => {
  it('takes ten days at skill 50, five at 100, twenty at 25 or less', () => {
    expect(taskDays('tvJingle', 50)).toBe(10);
    expect(taskDays('tvJingle', 100)).toBe(5);
    expect(taskDays('tvJingle', 0)).toBe(20);
    expect(tvJingleDays(50)).toBeGreaterThan(jingleDays(50));
  });

  it('is started by an engineer for a produced show on a TV channel, and not twice', () => {
    const { s, engineer, tv, show } = withTvShow(100, true);
    // The test engineer is in no room of the game's own map, so the desk is what stops them here.
    expect(tvJingleBlocker(s, show.id, engineer.id)).toContain('audio desk');
    expect(tvJingleBlocker(s, 'nope', engineer.id)).toContain('doesn’t exist');
    expect(tvJingleBlocker(s, show.id, 'nobody')).toContain('engineer');
    beginTvJingle(s, show.id, engineer.id);
    expect(engineer.task).toMatchObject({ kind: 'tvJingle', showId: show.id, channelId: tv.id, daysLeft: 5 });
    expect(tvJingleBlocker(s, show.id, engineer.id)).toContain('busy');
  });

  it('is refused for a radio show, a show off the schedule, a show sold to a rival, and a new jingle too soon', () => {
    const { s, engineer, tv, show } = withTvShow(100, true);
    show.genre = 'morningShow';
    expect(tvJingleBlocker(s, show.id, engineer.id)).toContain('TV show');
    show.genre = 'sitcom';
    tv.schedule[0] = null;
    expect(tvJingleBlocker(s, show.id, engineer.id)).toContain('not on a TV channel');
    tv.schedule[0] = show.id;
    s.showSales.push({ id: 'ss-1', showId: show.id, rivalId: 'r', channelId: 'c', slot: 0, startDay: s.day, endDay: s.day + 100, earned: 0 });
    expect(tvJingleBlocker(s, show.id, engineer.id)).toContain('sold');
    s.showSales = [];
    show.jingleOn = s.day;
    s.day += TV_JINGLES.every - 1;
    expect(tvJingleBlocker(s, show.id, engineer.id)).toContain('can be made from');
    s.day += 1;
    expect(tvJingleBlocker(s, show.id, engineer.id)).not.toContain('can be made from');
    expect(startTvJingle(s, 'nope', engineer.id).ok).toBe(false);
  });

  it('gives a lift that fades in a straight line over three years, and none on a radio show', () => {
    const { s, show } = withTvShow();
    expect(tvJingleLift(s, show)).toBe(0);
    show.jingleOn = s.day;
    expect(tvJingleLift(s, show)).toBeCloseTo(TV_JINGLES.lift, 6);
    s.day += TV_JINGLES.fade / 2;
    expect(tvJingleLift(s, show)).toBeCloseTo(TV_JINGLES.lift / 2, 6);
    s.day += TV_JINGLES.fade / 2;
    expect(tvJingleLift(s, show)).toBe(0);
    show.genre = 'morningShow';
    show.jingleOn = s.day;
    expect(tvJingleLift(s, show)).toBe(0);
    // And the radio lift never counts on a TV channel.
    show.genre = 'sitcom';
    expect(showJingleLift(s, show, s.channels.find((c) => c.medium === 'tv')!)).toBe(0);
  });

  it('counts only days at a desk, and an engineer on no station finishes it', () => {
    const { s, engineer, tv, show, seated, unseated } = withTvShow(100, true);
    engineer.task = { kind: 'tvJingle', channelId: tv.id, showId: show.id, startedOn: s.day, daysLeft: 3 };
    run(s, unseated, 5);
    expect(engineer.task!.daysLeft).toBe(3);
    const day = s.day;
    run(s, seated, 2);
    expect(engineer.task!.daysLeft).toBe(1);
    run(s, seated, 1);
    expect(engineer.task).toBeNull();
    expect(show.jingleOn).toBe(day + 2);
    expect(s.messages.some((m) => /jingle for/.test(JSON.stringify(m)))).toBe(true);
  });

  it('counts once a day for an engineer on a station too, and pauses the station’s promos', () => {
    const { s, engineer, channel, tv, show, seated } = withTvShow(100);
    engineer.task = { kind: 'tvJingle', channelId: tv.id, showId: show.id, startedOn: s.day, daysLeft: 4 };
    channel.promos = 0.5;
    run(s, seated, 1);
    expect(engineer.task!.daysLeft).toBe(3);
    expect(channel.promos).toBe(0.5);
    run(s, seated, 3);
    expect(engineer.task).toBeNull();
    expect(show.jingleOn).not.toBeNull();
  });

  it('is lost when the show is cancelled or the TV channel closes', () => {
    const { s, engineer, tv, show } = withTvShow(100, true);
    engineer.task = { kind: 'tvJingle', channelId: tv.id, showId: show.id, startedOn: s.day, daysLeft: 3 };
    const gone = deleteShow(s, show.id);
    expect(gone.ok).toBe(true);
    if (gone.ok) expect(gone.state.employees.find((e) => e.id === engineer.id)!.task).toBeNull();
    const closed = closeChannel(s, tv.id);
    expect(closed.ok).toBe(true);
    if (closed.ok) expect(closed.state.employees.find((e) => e.id === engineer.id)!.task).toBeNull();
  });
});
