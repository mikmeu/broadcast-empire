import { describe, expect, it } from 'vitest';
import { BREAKING } from '../config/balance';
import { BREAKING_STORIES } from '../config/breakingNews';
import { STORY_GENRES, getGenre } from '../config/genres';
import { SLOTS } from '../config/world';
import { assignToStory, breakIn, setAutoBreak } from './actions';
import { sensibleBot } from './bots';
import { simulateDay } from './broadcast';
import { breakInOn, breakRandomStory, breakValue, eligibleStories, leadStory, rivalRunDays, runBreakingNews, startStory, storiesRunning } from './breakingNews';
import { autoBreakStory, breakInBlocker, breakInPlan, storyForecast, storyPace } from './breakingNewsBooking';
import { runCheat } from './cheats';
import { toDay } from './calendar';
import { eventAppeal, eventContext } from './events';
import { modEventsOf } from '../mods/eventsFile';
import { createInitialState } from './newGame';
import { Rng } from './rng';
import { fromSaveFile, SAVE_VERSION, toSaveFile } from './save';
import { trackContracts } from './sales';
import { advance } from './tick';
import type { GameState } from './state';
import { PLAYER } from './state';
import { unlockAll } from './unlocks';

const station = (): GameState => {
  const s = structuredClone(unlockAll(advance(sensibleBot(createInitialState(1)), 34)));
  // The days played may have brought a story of their own; these tests start with none.
  s.breakingNews = { stories: [], told: [], breakIns: [] };
  return s;
};

const story = { id: 'x', major: true, light: false, genre: 'politics' as const, headline: 'Something happens.' };

/** The station's slots: one with its news show, one with another show. */
function slotsOf(s: GameState) {
  const channel = s.channels[0]!;
  const genreOf = (slot: number) => s.shows.find((x) => x.id === channel.schedule[slot])?.genre;
  const news = SLOTS.findIndex((_, i) => genreOf(i) === 'news');
  const other = SLOTS.findIndex((_, i) => genreOf(i) !== undefined && genreOf(i) !== 'news');
  return { channel, news, other };
}

/** Every story that broke in a number of days (the state keeps only recent ones), oldest first. */
function told(start: GameState, days: number): { id: string; day: number }[] {
  const seen = new Map<string, { id: string; day: number }>();
  let s = start;
  for (let i = 0; i < days && !s.bankrupt; i++) {
    s = advance(s, 1);
    for (const story of s.breakingNews.stories) seen.set(`${story.id}@${story.day}`, { id: story.id, day: story.day });
  }
  return [...seen.values()].sort((a, b) => a.day - b.day);
}

const slotListeners = (s: GameState, slot: number) => simulateDay(s).channels.find((c) => c.isPlayer)!.slots[slot]!;

describe('Breaking news (0.20.0, #21; a race since #620)', () => {
  describe('the stories', () => {
    it('come the same for the same seed, and leave the main stream of chance alone', () => {
      const a = told(sensibleBot(createInitialState(7)), 600);
      const b = told(sensibleBot(createInitialState(7)), 600);
      expect(a).toEqual(b);
      expect(a.length).toBeGreaterThan(0);
      // Breaking a story takes nothing from the main stream.
      const s = createInitialState(3);
      const rng = s.rngState;
      runBreakingNews(structuredClone(s));
      breakRandomStory(s);
      expect(s.rngState).toBe(rng);
    });

    it('come about five times a year, at least the gap apart', () => {
      // The calendar's own stories (a fall, polling day, a drama in a cup) come when they come.
      const days = told(sensibleBot(createInitialState(2)), 365 * 3).filter((x) => !['snap', 'polling', 'sports'].includes(x.id)).map((x) => x.day);
      expect(days.length).toBeGreaterThanOrEqual(4);
      for (let i = 1; i < days.length; i++) expect(days[i]! - days[i - 1]!).toBeGreaterThanOrEqual(BREAKING.gapDays);
    });

    it('never tell the story of a decade twice', () => {
      const s = createInitialState(5);
      const year = 1995;
      s.day = toDay(year, 3, 1);
      const eligible = eligibleStories(s, year);
      const first = eligible.find((x) => x.from !== undefined)!;
      s.breakingNews.told.push(first.id);
      expect(eligibleStories(s, year).some((x) => x.id === first.id)).toBe(false);
      // Stories of any time can come again, and stories of another decade cannot come now.
      expect(eligibleStories(s, year).some((x) => x.from === undefined)).toBe(true);
      expect(eligibleStories(s, 1972).every((x) => x.from === undefined || (x.from <= 1972 && x.to! >= 1972))).toBe(true);
    });

    it('can be a story of an event pack (#782), and the draw is the same with no packs', () => {
      const s = createInitialState(5);
      s.day = toDay(1985, 3, 1);
      const plain = eligibleStories(s, 1985).map((x) => x.id);
      s.modEvents = modEventsOf([{ format: 1, id: 'mine', name: 'Mine', dilemmas: [], stories: [{ id: 'cake', major: false, light: true, genre: 'culture', headline: 'A giant cake is baked in {place}.' }] }]);
      expect(eligibleStories(s, 1985).map((x) => x.id)).toEqual([...plain, 'mod:mine:cake']);
      s.modEvents = modEventsOf([]);
      expect(eligibleStories(s, 1985).map((x) => x.id)).toEqual(plain);
      // A pack's story is told on a day the draw picks it.
      s.modEvents = modEventsOf([{ format: 1, id: 'mine', name: 'Mine', dilemmas: [], stories: [{ id: 'cake', major: false, light: true, genre: 'culture', headline: 'A giant cake is baked in {place}.' }] }]);
      const days = [...Array(300).keys()].map((d) => breakRandomStory(structuredClone(s), new Rng(d + 1))?.id);
      expect(days).toContain('mod:mine:cake');
    });

    it('give a famous person a name nobody else in the game has', () => {
      const s = station();
      const people = new Set([s.playerName, ...s.employees.map((e) => e.name), ...s.candidates.map((e) => e.name), s.politics.president.name]);
      for (let day = 0; day < 40; day++) {
        const draft = structuredClone(s);
        draft.day += day;
        const made = breakRandomStory(draft, new Rng(day + 1));
        const name = /^(?:The film world mourns )?(.+?)(?:,| the)/.exec(made?.headline ?? '')?.[1];
        if (made && (made.id === 'actorDies' || made.id === 'singerDies')) expect(people.has(name!)).toBe(false);
      }
      expect(BREAKING_STORIES.length).toBeGreaterThanOrEqual(45);
    });
  });

  describe('the lift', () => {
    it('lifts the news shows of a channel only from the day it ran the story, for the days a story lifts', () => {
      const s = station();
      startStory(s, story);
      expect(storiesRunning(s)).toHaveLength(1);
      const news = getGenre('tvNews');
      // Nobody has run it yet: no news show draws more.
      expect(eventAppeal(eventContext(s), news, PLAYER)).toBe(1);
      expect(eventAppeal(eventContext(s), getGenre('news'), 'r1')).toBe(1);
      s.breakingNews.stories[0]!.brokeOn = s.day;
      s.breakingNews.stories[0]!.rivalsOn = { r1: s.day };
      const context = eventContext(s);
      expect(eventAppeal(context, news, PLAYER)).toBe(BREAKING.majorLift);
      // A rival's news show gets it too, from the day it runs it; a music show does not.
      expect(eventAppeal(context, getGenre('news'), 'r1')).toBe(BREAKING.majorLift);
      expect(eventAppeal(context, getGenre('news'), 'r2')).toBe(1);
      expect(eventAppeal(context, getGenre('top40'), PLAYER)).toBe(1);
      const minor = station();
      startStory(minor, { ...story, major: false });
      minor.breakingNews.stories[0]!.brokeOn = minor.day;
      expect(eventAppeal(eventContext(minor), news, PLAYER)).toBe(BREAKING.minorLift);
      // The lift ends after its days, while the story is still open.
      const later = structuredClone(s);
      later.day += BREAKING.majorDays;
      expect(leadStory(later)).not.toBeNull();
      expect(eventAppeal(eventContext(later), news, PLAYER)).toBe(1);
      const over = structuredClone(s);
      over.day += BREAKING.raceDays.major;
      expect(leadStory(over)).toBeNull();
    });

    it('draws more listeners to the news show of the station once it has run the story', () => {
      const s = station();
      const { news } = slotsOf(s);
      const plain = slotListeners(s, news).listeners;
      startStory(s, story);
      expect(slotListeners(s, news).listeners).toBe(plain);
      s.breakingNews.stories[0]!.brokeOn = s.day;
      expect(slotListeners(s, news).listeners).toBeGreaterThan(plain);
    });
  });

  describe('the race (#620)', () => {
    const journalist = (beat: 'news' | 'sport', seniority: 'junior' | 'medior' = 'medior') => ({ role: 'journalist' as const, seniority, beat, skill: 60, beatXp: {} });

    it('gives every story a genre', () => {
      for (const spec of BREAKING_STORIES) expect(STORY_GENRES.some((g) => g.id === spec.genre), spec.id).toBe(true);
    });

    it('draws the days the rivals run it from the story’s own stream: the same for a seed, inside the race, and nothing from the main stream', () => {
      const s = station();
      const a = structuredClone(s);
      const b = structuredClone(s);
      const before = s.rngState;
      startStory(a, story);
      startStory(b, story);
      expect(a.breakingNews.stories[0]!.rivalsOn).toEqual(b.breakingNews.stories[0]!.rivalsOn);
      expect(a.rngState).toBe(before);
      const days = Object.values(a.breakingNews.stories[0]!.rivalsOn);
      expect(days.length).toBe(a.rivals.filter((r) => r.channels.some((c) => c.schedule.some((x) => x.genre === 'news' || x.genre === 'tvNews'))).length);
      for (const day of days) {
        expect(day).toBeGreaterThanOrEqual(a.day + BREAKING.rivalFirstDay);
        expect(day).toBeLessThan(a.day + BREAKING.raceDays.major);
      }
    });

    it('is built faster by a journalist whose beat matches the genre, and by a better one', () => {
      const politics = { genre: 'politics' as const };
      const inBeat = storyPace(journalist('news'), politics);
      expect(inBeat).toBeGreaterThan(storyPace(journalist('sport'), politics) * BREAKING.inGenreFit);
      expect(storyPace({ ...journalist('news'), skill: 90 }, politics)).toBeGreaterThan(inBeat);
      // A junior has no beat to count yet.
      expect(storyPace(journalist('news', 'junior'), politics)).toBeLessThan(inBeat);
    });

    it('moves on each working day of the journalists put on it, and frees them when the story is over', () => {
      const s = station();
      const crew = s.employees.filter((e) => e.role === 'journalist');
      expect(crew.length).toBeGreaterThan(0);
      startStory(s, story);
      const done = assignToStory(s, crew.map((e) => e.id));
      if (!done.ok) throw new Error(done.error);
      expect(leadStory(done.state)!.journalistIds).toHaveLength(crew.length);
      const next = advance(done.state, 1);
      const progress = leadStory(next)!.progress;
      expect(progress).toBeGreaterThan(0);
      expect(progress).toBeLessThanOrEqual(1);
      // Someone who is not a journalist cannot be put on it.
      const host = s.employees.find((e) => e.role === 'host')!;
      expect(assignToStory(s, [host.id]).ok).toBe(false);
      const over = structuredClone(done.state);
      over.day = leadStory(over)!.until - 2;
      expect(advance(over, 3).breakingNews.stories[0]!.journalistIds).toEqual([]);
    });

    describe('the forecast (#756)', () => {
      const withCrew = (count: number) => {
        const s = station();
        startStory(s, story);
        const crew = s.employees.filter((e) => e.role === 'journalist').slice(0, count);
        const done = assignToStory(s, crew.map((e) => e.id));
        if (!done.ok) throw new Error(done.error);
        return done.state;
      };

      it('has no break day with no one on the story', () => {
        const s = withCrew(0);
        expect(storyForecast(s, leadStory(s)!)).toEqual({ perDay: 0, breakDay: null, ahead: null });
      });

      it('does not count a journalist who is away or on a course', () => {
        const s = withCrew(1);
        const j = s.employees.find((e) => e.id === leadStory(s)!.journalistIds[0])!;
        expect(storyForecast(s, leadStory(s)!).perDay).toBeGreaterThan(0);
        j.trainingUntil = s.day + 5;
        expect(storyForecast(s, leadStory(s)!)).toEqual({ perDay: 0, breakDay: null, ahead: null });
      });

      it('has no break day when the pace is too slow for the days left', () => {
        const s = withCrew(1);
        const open = leadStory(s)!;
        open.until = s.day + 2;
        expect(storyForecast(s, open).breakDay).toBeNull();
      });

      it('is today when the story is past the break line, and counts the rivals still behind', () => {
        const s = withCrew(1);
        const open = leadStory(s)!;
        open.progress = BREAKING.breakAt;
        open.rivalsOn = { a: s.day, b: s.day + 3 };
        expect(storyForecast(s, open)).toMatchObject({ breakDay: s.day, ahead: 1 });
      });

      it('names the day a real run first reaches the break line', () => {
        for (const count of [1, 2, 3]) {
          let s = withCrew(count);
          const forecast = storyForecast(s, leadStory(s)!);
          if (forecast.breakDay === null) continue;
          let reached: number | null = null;
          for (let i = 0; i < 20 && reached === null; i++) {
            s = advance(s, 1);
            if (leadStory(s)!.progress >= BREAKING.breakAt) reached = s.day;
          }
          expect(reached).toBe(forecast.breakDay);
        }
      });
    });

    it('lists the rivals by name with the day they run the story, soonest first', () => {
      const s = station();
      const [first, second] = s.rivals;
      const runs = rivalRunDays(s, { rivalsOn: { [second!.id]: s.day + 4, [first!.id]: s.day + 2 } }, s.day + 3);
      expect(runs.map((r) => r.name)).toEqual([first!.name, second!.name]);
      expect(runs.map((r) => r.ran)).toEqual([true, false]);
    });

    it('lets a journalist on a story pause their investigation', () => {
      const s = station();
      const lead = s.employees.find((e) => e.role === 'journalist')!;
      lead.seniority = 'senior';
      s.investigations.push({ id: 'i1', leadId: lead.id, mediorIds: [], showId: null, topic: 'T', startedOn: s.day, daysDone: 3 });
      startStory(s, story);
      const done = assignToStory(s, [lead.id]);
      if (!done.ok) throw new Error(done.error);
      expect(done.state.investigations).toHaveLength(1);
      const next = advance(done.state, 1);
      expect(next.investigations[0]!.daysDone).toBe(3);
    });

    it('values a break by how developed the story is and how many rivals are still behind', () => {
      const s = station();
      startStory(s, story);
      const open = s.breakingNews.stories[0]!;
      open.rivalsOn = {};
      open.progress = BREAKING.breakAt;
      expect(breakValue(open, s.day).scale).toBeCloseTo(BREAKING.at80);
      open.progress = 1;
      expect(breakValue(open, s.day).scale).toBeCloseTo(1);
      expect(breakValue(open, s.day).lift).toBeCloseTo(BREAKING.breakInLift.major);
      open.rivalsOn = { a: s.day, b: s.day + 3 };
      expect(breakValue(open, s.day).scale).toBeCloseTo(0.5);
      open.rivalsOn = { a: s.day, b: s.day };
      expect(breakValue(open, s.day)).toEqual({ lift: 1, scale: 0 });
    });
  });

  describe('breaking in', () => {
    const ready = (progress = 1) => {
      const s = station();
      startStory(s, story);
      s.breakingNews.stories[0]!.progress = progress;
      s.breakingNews.stories[0]!.rivalsOn = {};
      return s;
    };

    it('is refused without a story, below 80%, and twice for one story', () => {
      const s = station();
      const { other } = slotsOf(s);
      expect(breakInBlocker(s, other)).toMatch(/No story/);
      expect(breakInBlocker(ready(0.5), other)).toMatch(/80%/);
      const r = ready();
      expect(breakInBlocker(r, other)).toBeNull();
      const done = breakIn(r, other);
      expect(done.ok).toBe(true);
      if (done.ok) expect(breakInBlocker(done.state, other)).toMatch(/already/);
    });

    it('is refused when no channel can carry it', () => {
      const r = ready();
      const { news, other } = slotsOf(r);
      r.channels[0]!.schedule[news] = null as never;
      r.employees = r.employees.filter((e) => e.role !== 'host');
      expect(breakInBlocker(r, other)).toMatch(/Nothing can go out/);
      expect(breakIn(r, other).ok).toBe(false);
    });

    it('is carried by the news show of a channel, with all its ads', () => {
      const r = ready();
      const { channel, news } = slotsOf(r);
      const plan = breakInPlan(r, news);
      expect(plan.lines.find((l) => l.channelId === channel.id)!.kind).toBe('news');
      const before = slotListeners(r, news);
      const done = breakIn(r, news);
      if (!done.ok) throw new Error(done.error);
      const after = slotListeners(done.state, news);
      expect(breakInOn(done.state, channel.id, news)).toBeDefined();
      expect(after.listeners).toBeGreaterThan(before.listeners);
      expect(after.revenue / after.listeners).toBeCloseTo(before.revenue / before.listeners, 4);
    });

    it('draws more listeners, loses ads and counts as a day missed for the sponsor, on a show that gives way', () => {
      const r = ready();
      const { channel, other } = slotsOf(r);
      const plan = breakInPlan(r, other);
      expect(plan.blocker).toBeNull();
      expect(plan.lines.find((l) => l.channelId === channel.id)!.kind).toBe('bulletin');
      expect(plan.hostId).toBeDefined();
      expect(plan.studioId).toBeDefined();
      const before = slotListeners(r, other);
      const done = breakIn(r, other);
      if (!done.ok) throw new Error(done.error);
      const after = slotListeners(done.state, other);
      expect(after.listeners).toBeGreaterThan(before.listeners);
      // Revenue per listener falls to the share that stays.
      expect(after.revenue / after.listeners).toBeCloseTo((before.revenue / before.listeners) * BREAKING.adsKept, 4);
      // The sponsor hears nobody that day.
      const showId = after.showId!;
      const state = structuredClone(done.state);
      state.contracts.push({ id: 'c1', showId, sponsor: 'X', cpmMultiplier: 1, preferredAudience: null, minListeners: 1, endDay: state.day + 50, listenerSum: 0, daysRun: 0, penalty: 0 } as never);
      trackContracts(state, simulateDay(state));
      expect(state.contracts[0]!.listenerSum).toBe(0);
      expect(state.contracts[0]!.daysRun).toBe(1);
    });

    it('draws more at 100% than at 80%, and nothing extra when every rival has run it', () => {
      const listeners = (progress: number, rivalsOn: Record<string, number> = {}) => {
        const r = ready(progress);
        r.breakingNews.stories[0]!.rivalsOn = rivalsOn;
        const { other } = slotsOf(r);
        const done = breakIn(r, other);
        if (!done.ok) throw new Error(done.error);
        return slotListeners(done.state, other).listeners;
      };
      const base = station();
      const { other } = slotsOf(base);
      const plain = slotListeners(base, other).listeners;
      expect(listeners(1)).toBeGreaterThan(listeners(BREAKING.breakAt));
      expect(listeners(BREAKING.breakAt)).toBeGreaterThan(plain);
      expect(listeners(1, { a: 0, b: 0 })).toBeCloseTo(plain, 6);
    });

    it('lifts the reputation of the channels when the day is played, and is forgotten after', () => {
      const r = ready();
      const { channel, other } = slotsOf(r);
      const done = breakIn(r, other);
      if (!done.ok) throw new Error(done.error);
      const regions = done.state.licenses.filter((l) => l.channelId === channel.id).map((l) => l.regionId);
      const after = advance(done.state, 1);
      const rep = (s: GameState) => regions.reduce((sum, id) => sum + (s.channels[0]!.reputation[id] ?? 0), 0);
      const control = advance(r, 1);
      expect(rep(after)).toBeGreaterThan(rep(control));
      expect(advance(after, 3).breakingNews.breakIns).toHaveLength(0);
    });
  });

  describe('with the calendar', () => {
    it('breaks a story when the government falls and on polling day', () => {
      let s = station();
      s.politics.snap = true;
      const falls = toDay(2020, 1, 1);
      s.politics.nextElection = toDay(2020, 6, 1);
      s.day = falls - 2 - 0;
      s = structuredClone(s);
      for (let i = 0; i < 400 && !s.breakingNews.stories.some((x) => x.id === 'polling'); i++) s = advance(s, 1);
      expect(s.breakingNews.stories.some((x) => x.id === 'polling' || x.id === 'snap')).toBe(true);
    });

    it('breaks one drama during a World Cup', () => {
      let s = station();
      s.day = toDay(1974, 6, 1);
      for (let i = 0; i < 40 && !s.breakingNews.stories.some((x) => x.id === 'sports'); i++) s = advance(s, 1);
      expect(s.breakingNews.stories.some((x) => x.id === 'sports')).toBe(true);
      expect(s.headlines.some((h) => h.breaking)).toBe(true);
    });
  });

  describe('the cheat', () => {
    it('breaks a story today, without moving the calendar', () => {
      const s = station();
      const result = runCheat(s, 'event breaking');
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.state.day).toBe(s.day);
        expect(leadStory(result.state)).not.toBeNull();
        expect(result.state.headlines.at(-1)?.breaking).toBe(true);
      }
    });

    it('moves a running story along with the calendar', () => {
      const s = station();
      startStory(s, story);
      const moved = runCheat(s, 'year 2000');
      if (!moved.ok) throw new Error(moved.error);
      expect(moved.state.breakingNews.stories[0]!.day).toBeGreaterThan(s.breakingNews.stories[0]!.day);
      expect(storiesRunning(moved.state)).toHaveLength(1);
    });
  });

  describe('the save', () => {
    it('loads a game from before breaking news with none told', () => {
      const s = station();
      const file = toSaveFile(s, 1);
      const old = structuredClone(file) as unknown as { version: number; state: Record<string, unknown> };
      old.version = 58;
      delete old.state.breakingNews;
      const { state, version } = fromSaveFile(old);
      expect(version).toBe(SAVE_VERSION);
      expect(state.breakingNews).toEqual({ stories: [], told: [], breakIns: [] });
    });
  });

  describe('auto-break (#757)', () => {
    /** A station with a story open at a progress and the switch set, a slot with a news show to carry it. */
    function armed(progress: number, setting: { at: number; slot: number } | null = null) {
      const s = station();
      startStory(s, story);
      const open = s.breakingNews.stories[0]!;
      open.progress = progress;
      open.rivalsOn = { r1: s.day + 5 };
      const slot = setting?.slot ?? slotsOf(s).news;
      if (setting) s.breakingNews.autoBreak = { at: setting.at, slot };
      return { s, open, slot };
    }

    it('is off by default', () => {
      const { s } = armed(1);
      expect(s.breakingNews.autoBreak).toBeUndefined();
      autoBreakStory(s);
      expect(s.breakingNews.breakIns).toHaveLength(0);
    });

    it('breaks at the set percentage, in the slot set, and not before', () => {
      const { s, open, slot } = armed(0.89, { at: 0.9, slot: slotsOf(station()).news });
      autoBreakStory(s);
      expect(open.brokeOn).toBeUndefined();
      expect(s.breakingNews.breakIns).toHaveLength(0);
      open.progress = 0.9;
      autoBreakStory(s);
      expect(open.brokeOn).toBe(s.day);
      expect(s.breakingNews.breakIns).toHaveLength(1);
      expect(s.breakingNews.breakIns[0]).toMatchObject({ slot, day: s.day, auto: true, storyId: 'x' });
    });

    it('does the same as the button, apart from saying it was automatic', () => {
      const a = armed(0.9, { at: 0.9, slot: slotsOf(station()).news });
      autoBreakStory(a.s);
      const by = armed(0.9);
      const pressed = breakIn(by.s, by.slot);
      if (!pressed.ok) throw new Error(pressed.error);
      const { auto, ...auto1 } = a.s.breakingNews.breakIns[0]!;
      expect(auto).toBe(true);
      expect(auto1).toEqual(pressed.state.breakingNews.breakIns[0]);
    });

    it('never breaks a story twice', () => {
      const { s } = armed(1, { at: 0.8, slot: slotsOf(station()).news });
      autoBreakStory(s);
      autoBreakStory(s);
      expect(s.breakingNews.breakIns).toHaveLength(1);
    });

    it('moves to another slot when the one set is blocked, and tells once when none works', () => {
      const { s, open } = armed(1, { at: 0.8, slot: slotsOf(station()).news });
      const { channel, news } = slotsOf(s);
      const blocked = structuredClone(s);
      blocked.channels[0]!.schedule[news] = null as never;
      const elsewhere = SLOTS.findIndex((_, i) => i !== news && breakInPlan(blocked, i).blocker === null);
      expect(elsewhere).toBeGreaterThanOrEqual(0);
      autoBreakStory(blocked);
      expect(blocked.breakingNews.breakIns[0]!.slot).not.toBe(news);
      // No slot at all: nothing goes out, and the player hears of it once.
      const none = structuredClone(s);
      none.channels = none.channels.map((c) => ({ ...c, schedule: c.schedule.map(() => null) as never }));
      const before = none.messages.length;
      autoBreakStory(none);
      autoBreakStory(none);
      expect(none.breakingNews.breakIns).toHaveLength(0);
      expect(none.breakingNews.stories[0]!.brokeOn).toBeUndefined();
      expect(none.messages.length).toBe(before + 1);
      expect(open.brokeOn).toBeUndefined();
      expect(channel).toBeDefined();
    });

    it('leaves a story every rival has run already', () => {
      const { s, open } = armed(1, { at: 0.8, slot: slotsOf(station()).news });
      open.rivalsOn = { r1: s.day };
      autoBreakStory(s);
      expect(open.brokeOn).toBeUndefined();
      expect(s.breakingNews.breakIns).toHaveLength(0);
    });

    it('goes out in the broadcast of the day after the journalists reach the percentage', () => {
      const { s, open } = armed(0.9, { at: 0.9, slot: slotsOf(station()).news });
      const day = s.day;
      const next = advance(s, 1);
      expect(next.day).toBe(day + 1);
      expect(next.breakingNews.stories[0]!.brokeOn).toBe(day + 1);
      expect(open.brokeOn).toBeUndefined();
    });

    it('stays on for the next story', () => {
      const { s } = armed(1, { at: 0.85, slot: 3 });
      s.day += BREAKING.raceDays.major;
      startStory(s, { ...story, id: 'y' });
      expect(s.breakingNews.autoBreak).toEqual({ at: 0.85, slot: 3 });
      const next = leadStory(s)!;
      expect(next.id).toBe('y');
      next.rivalsOn = {};
      next.progress = 0.85;
      autoBreakStory(s);
      expect(next.brokeOn).toBe(s.day);
    });

    it('is set and turned off by a command, which refuses a percentage below the break line or a bad slot', () => {
      const s = station();
      const on = setAutoBreak(s, { at: 0.9, slot: 3 });
      if (!on.ok) throw new Error(on.error);
      expect(on.state.breakingNews.autoBreak).toEqual({ at: 0.9, slot: 3 });
      const off = setAutoBreak(on.state, null);
      if (!off.ok) throw new Error(off.error);
      expect(off.state.breakingNews.autoBreak).toBeUndefined();
      expect(setAutoBreak(s, { at: 0.7, slot: 3 }).ok).toBe(false);
      expect(setAutoBreak(s, { at: 1.1, slot: 3 }).ok).toBe(false);
      expect(setAutoBreak(s, { at: 0.9, slot: 9 }).ok).toBe(false);
    });
  });
});
