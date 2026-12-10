import { describe, expect, it } from 'vitest';
import { BRAINSTORM, MEETINGS, REVAMP_COST } from '../config/balance';
import { STUDIO_REQUIREMENTS, type FurnitureType, type RoomType } from '../config/office';
import { buildRoom, callBrainstorm, type ActionResult } from './actions';
import { sensibleBot } from './bots';
import { addMissingEquipment, autoPlaceFurniture } from './fixtures';
import { brainstormBlocker, brainstormCost, brainstormDays, brainstormShows, endBrainstorms } from './morale';
import { createInitialState } from './newGame';
import { proposeRoom } from './rooms';
import { fromSaveFile, SAVE_VERSION, toSaveFile } from './save';
import type { GameState } from './state';
import { brainstormOn, channelMembers, inMeeting, meetingFactor } from './teams';
import { advance } from './tick';
import { unlockAll } from './unlocks';

function ok(result: ActionResult): GameState & { lastId?: string } {
  if (!result.ok) throw new Error(result.error);
  return Object.assign(result.state, { lastId: result.id });
}
const error = (result: ActionResult) => (result.ok ? 'no error' : result.error);

/** A radio station a month on the air with everything open, money to spare and two floors. */
const station = (): GameState => {
  const s = structuredClone(unlockAll(advance(sensibleBot(createInitialState(1)), 30)));
  s.money = 5_000_000;
  s.floorsUnlocked = 2;
  return s;
};

function room(state: GameState, type: RoomType, ...extra: FurnitureType[]): GameState {
  const floor = [1, 2].find((f) => proposeRoom(state, f, type))!;
  let s = ok(buildRoom(state, { ...proposeRoom(state, floor, type)!, type }));
  const id = s.lastId!;
  if (STUDIO_REQUIREMENTS[type]) s = ok(addMissingEquipment(s, id));
  for (const piece of extra) s = ok(autoPlaceFurniture(s, id, piece));
  return s;
}

/** The station with a meeting room and every show of its channel stale. */
function stale(): GameState {
  const s = room(station(), 'meetingRoom');
  for (const show of brainstormShows(s, s.channels[0]!.id)) show.freshness = 0.5;
  for (const id of s.channels[0]!.schedule) {
    const show = s.shows.find((x) => x.id === id);
    if (show) show.freshness = 0.5;
  }
  return s;
}

describe('brainstorms (0.21.0, #252; they take days, #601)', () => {
  it('is a feature that opens at level 6', () => {
    const s = stale();
    s.unlocked = s.unlocked.filter((f) => f !== 'brainstorms');
    expect(brainstormBlocker(s, s.channels[0]!.id)).toMatch(/Brainstorms open at level 6/);
    expect(error(callBrainstorm(s, s.channels[0]!.id))).toMatch(/level 6/);
  });

  it('costs the consultant and each stale show of yours, which is less than separate revamps from three up', () => {
    const s = stale();
    const channel = s.channels[0]!;
    const shows = brainstormShows(s, channel.id);
    expect(shows.length).toBeGreaterThan(0);
    expect(brainstormCost(s, channel.id)).toBe(BRAINSTORM.consultant + BRAINSTORM.perShow * shows.length);
    expect(BRAINSTORM.consultant + 3 * BRAINSTORM.perShow).toBeLessThan(3 * REVAMP_COST);
    expect(BRAINSTORM.consultant + 2 * BRAINSTORM.perShow).toBeGreaterThan(2 * REVAMP_COST - 1);
  });

  it('leaves out news and talk shows, which freshen by swapping a segment (#717)', () => {
    const s = stale();
    const channel = s.channels[0]!;
    const news = s.shows.find((x) => x.genre === 'news' && channel.schedule.includes(x.id))!;
    expect(news.freshness).toBe(0.5);
    const covered = brainstormShows(s, channel.id);
    expect(covered.map((x) => x.id)).not.toContain(news.id);
    expect(covered.some((x) => x.genre === 'top40' || x.genre === 'rock')).toBe(true);
    expect(brainstormCost(s, channel.id)).toBe(BRAINSTORM.consultant + BRAINSTORM.perShow * covered.length);
    const talk = { ...structuredClone(news), id: 'talk', genre: 'talk' as const, freshness: 0.5 };
    s.shows.push(talk);
    channel.schedule[0] = talk.id;
    expect(brainstormShows(s, channel.id).map((x) => x.id)).not.toContain('talk');
  });

  it('makes the shows fresh, pays under revamps and leaves out fresh shows, other channels and bought titles', () => {
    const s = stale();
    const channel = s.channels[0]!;
    const [first, second] = brainstormShows(s, channel.id);
    expect(second).toBeDefined();
    second!.freshness = 1;
    const other = structuredClone(first!);
    other.id = 'elsewhere';
    other.freshness = 0.3;
    s.shows.push(other);
    const before = s.money;
    const revamps = s.ledger.revamps;
    const price = brainstormCost(s, channel.id);
    const covered = brainstormShows(s, channel.id).map((x) => x.id);
    expect(covered).not.toContain(second!.id);
    expect(covered).not.toContain('elsewhere');
    const started = ok(callBrainstorm(s, channel.id));
    expect(started.money).toBe(before - price);
    expect(started.ledger.revamps).toBe(revamps + price);
    expect(started.brainstorms[channel.id]).toMatchObject({ from: started.day, shows: covered, done: false });
    // Nothing is fresh while it runs (#601): the shows are fresh the day after its last day.
    expect(started.messages.at(-1)!.text).toMatch(/A consultant starts a brainstorm for/);
    for (const id of covered) expect(started.shows.find((x) => x.id === id)!.freshness).toBe(0.5);
    // On its last day nothing has changed; the day after, the covered shows are fresh and no others.
    const last = structuredClone(started);
    last.day = started.brainstorms[channel.id]!.until;
    endBrainstorms(last);
    expect(last.brainstorms[channel.id]!.done).toBe(false);
    const done = structuredClone(started);
    done.day = started.brainstorms[channel.id]!.until + 1;
    endBrainstorms(done);
    for (const id of covered) expect(done.shows.find((x) => x.id === id)!.freshness).toBe(1);
    expect(done.shows.find((x) => x.id === 'elsewhere')!.freshness).toBe(0.3);
    expect(done.brainstorms[channel.id]!.done).toBe(true);
    expect(done.messages.at(-1)!.text).toMatch(/The brainstorm for .* is over: .* fresh again/);
  });

  it('lasts a day for each show it covers, a week at most, and leaves out a show that left the channel (#601)', () => {
    const s = stale();
    const channel = s.channels[0]!;
    const covered = brainstormShows(s, channel.id);
    expect(brainstormDays(s, channel.id)).toBe(Math.min(BRAINSTORM.maxDays, covered.length));
    for (let n = 0; n < 9; n++) s.shows.push({ ...structuredClone(covered[0]!), id: `extra-${n}`, freshness: 0.5 }), channel.schedule.push(`extra-${n}`);
    expect(brainstormDays(s, channel.id)).toBe(BRAINSTORM.maxDays);
    const started = ok(callBrainstorm(s, channel.id));
    const brainstorm = started.brainstorms[channel.id]!;
    expect(brainstorm.until - brainstorm.from + 1).toBe(BRAINSTORM.maxDays);
    // A show that is dropped from the schedule meanwhile is not freshened, and the money is not given back.
    const dropped = brainstorm.shows[0]!;
    started.channels[0]!.schedule = started.channels[0]!.schedule.filter((id) => id !== dropped);
    started.day = brainstorm.until + 1;
    endBrainstorms(started);
    expect(started.shows.find((x) => x.id === dropped)!.freshness).toBe(0.5);
    expect(started.shows.find((x) => x.id === brainstorm.shows[1])!.freshness).toBe(1);
  });

  it('leaves bought titles out: they get fresh by resting', () => {
    const s = stale();
    const channel = s.channels[0]!;
    const before = brainstormShows(s, channel.id).length;
    const bought = { ...structuredClone(s.shows[0]!), id: 'bought', genre: 'movies' as const, freshness: 0.2 };
    s.shows.push(bought);
    channel.schedule[channel.schedule.findIndex((id) => id === null)] = 'bought';
    expect(brainstormShows(s, channel.id)).toHaveLength(before);
  });

  describe('is refused when', () => {
    it('no show of yours in the channel is stale', () => {
      const s = stale();
      for (const show of s.shows) show.freshness = 1;
      expect(brainstormBlocker(s, s.channels[0]!.id)).toMatch(/needs freshening up/);
    });

    it('the channel has one that runs, or had one in the last month (#601)', () => {
      const start = stale();
      const s = ok(callBrainstorm(start, start.channels[0]!.id));
      for (const show of s.shows) show.freshness = 0.5;
      const channel = s.channels[0]!;
      const brainstorm = s.brainstorms[channel.id]!;
      expect(brainstormBlocker(s, channel.id)).toMatch(/has a brainstorm until/);
      const after = structuredClone(s);
      after.day = brainstorm.until + 1;
      endBrainstorms(after);
      for (const show of after.shows) show.freshness = 0.5;
      expect(brainstormBlocker(after, channel.id)).toMatch(/had a brainstorm on .*: the next can be on/);
      after.day = brainstorm.from + BRAINSTORM.every;
      expect(brainstormBlocker(after, channel.id) ?? '').not.toMatch(/had a brainstorm|has a brainstorm/);
    });

    it('there is no meeting room', () => {
      const s = station();
      for (const id of s.channels[0]!.schedule) {
        const show = s.shows.find((x) => x.id === id);
        if (show) show.freshness = 0.5;
      }
      expect(brainstormBlocker(s, s.channels[0]!.id)).toMatch(/Build a meeting room/);
    });

    it('every meeting room is taken today', () => {
      // A brainstorm for another channel has the only room.
      const s = stale();
      const done = ok(callBrainstorm(s, s.channels[0]!.id));
      const twin = { ...structuredClone(done.channels[0]!), id: 'second' };
      done.channels.push(twin);
      for (const show of done.shows) show.freshness = 0.5;
      expect(brainstormBlocker(done, 'second')).toMatch(/Every meeting room is taken/);
    });

    it('there is not enough money', () => {
      const s = stale();
      s.money = 100;
      expect(brainstormBlocker(s, s.channels[0]!.id)).toMatch(/Not enough money/);
    });
  });

  it('takes a meeting room and halves the work of the channel’s production team on each of its days, and not after', () => {
    const s = stale();
    const channel = s.channels[0]!;
    const crew = channelMembers(s, channel.id);
    expect(crew.length).toBeGreaterThan(0);
    expect(crew.every((e) => !inMeeting(s, e))).toBe(true);
    const started = ok(callBrainstorm(s, channel.id));
    const { from, until } = started.brainstorms[channel.id]!;
    for (let day = from; day <= until; day++) {
      const then = { ...started, day };
      expect(brainstormOn(then, channel.id)).toBe(true);
      expect(crew.every((e) => inMeeting(then, e))).toBe(true);
      expect(meetingFactor(then, crew[0]!)).toBe(MEETINGS.workOnTheDay);
    }
    const next = { ...started, day: until + 1 };
    expect(crew.every((e) => !inMeeting(next, e))).toBe(true);
  });

  it('skips a day when there is no meeting room left to sit in', () => {
    const start = stale();
    const s = ok(callBrainstorm(start, start.channels[0]!.id));
    const channel = s.channels[0]!;
    const crew = channelMembers(s, channel.id);
    expect(crew.every((e) => inMeeting(s, e))).toBe(true);
    s.rooms = s.rooms.filter((r) => r.type !== 'meetingRoom');
    expect(brainstormOn(s, channel.id)).toBe(false);
    expect(crew.every((e) => !inMeeting(s, e))).toBe(true);
    // It still ends on time.
    s.day = s.brainstorms[channel.id]!.until + 1;
    endBrainstorms(s);
    expect(s.brainstorms[channel.id]!.done).toBe(true);
  });

  it('loads a save from before it took days: the last brainstorm is a finished one on that day', () => {
    const state = stale();
    const channelId = state.channels[0]!.id;
    const file = JSON.parse(JSON.stringify(toSaveFile(state, 0)));
    file.state.brainstorms = { [channelId]: 40 };
    const loaded = fromSaveFile({ ...file, version: 123 });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.brainstorms[channelId]).toEqual({ from: 40, until: 40, shows: [], done: true });
  });

  it('loads from save version 79 with no brainstorms held', () => {
    const file = JSON.parse(JSON.stringify(toSaveFile(stale(), 0)));
    delete file.state.brainstorms;
    const loaded = fromSaveFile({ ...file, version: 79 });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.brainstorms).toEqual({});
  });
});
