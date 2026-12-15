import { describe, expect, it } from 'vitest';
import { RECORDED } from '../config/balance';
import { canSupply, runRecording, scriptsPerDay, warnAboutCans } from './recording';
import { employeesWithDesk } from './office';
import { showQuality } from './broadcast';
import { slotConflict } from './commands/shows';
import { tick } from './tick';
import type { GameState, Id } from './state';
import { hireWithDesk, producedTvShow, tvStation } from './tvFixtures';

const kids = () => producedTvShow(tvStation(), 'kids', 'J', 'tvKidsStudio', 3, null);
const showOf = (s: GameState & { lastId?: string }) => s.shows.find((x) => x.id === s.lastId)!;

describe('recording shows in advance (#589)', () => {
  it('a new show starts with its scripts and an empty can', () => {
    const s = kids();
    expect(showOf(s).scripts).toBe(RECORDED.startScripts);
    expect(showOf(s).canned).toEqual({ episodes: 0, quality: 0 });
  });

  it('shoots one script in each of the five slots a day at most, at the quality of the day', () => {
    const s = structuredClone(kids());
    showOf(s).scripts = 12;
    runRecording(s, employeesWithDesk(s));
    const show = showOf(s);
    expect(show.canned!.episodes).toBe(RECORDED.perDayMax);
    expect(show.canned!.quality).toBeCloseTo(showQuality(s, show).quality);
    expect(show.scripts).toBeCloseTo(12 + scriptsPerDay(s, show) - 5);
  });

  it('shoots only as many episodes as it has scripts, and not past the full can', () => {
    const s = structuredClone(kids());
    showOf(s).scripts = 0;
    runRecording(s, employeesWithDesk(s));
    expect(showOf(s).canned!.episodes).toBe(0);
    showOf(s).scripts = 3;
    showOf(s).canned = { episodes: RECORDED.maxCanned - 1, quality: 0.5 };
    runRecording(s, employeesWithDesk(s));
    expect(showOf(s).canned!.episodes).toBe(RECORDED.maxCanned);
  });

  it('does not shoot in a slot a live show of its host is on the air', () => {
    const base = kids();
    const sports = producedTvShow(base, 'tvSports', 'M', 'tvNewsStudio', 4, 2);
    const s = structuredClone(sports);
    const kidsShow = showOf(base);
    // The kids' host presents the live show in slot 2 as well.
    s.shows.find((x) => x.id === s.lastId)!.hostId = kidsShow.hostId;
    const mine = s.shows.find((x) => x.id === kidsShow.id)!;
    mine.scripts = 12;
    runRecording(s, employeesWithDesk(s));
    expect(mine.canned!.episodes).toBe(RECORDED.perDayMax - 1);
  });

  it('does not shoot in a studio that is let, or during a strike', () => {
    const let_ = structuredClone(kids());
    let_.studioLets.push({ id: 'let1', roomId: 'J', tenant: 'Tenant', monthly: 1_000, startDay: let_.day, endDay: let_.day + 365, earned: 0 });
    showOf(let_).scripts = 6;
    runRecording(let_, employeesWithDesk(let_));
    expect(showOf(let_).canned!.episodes).toBe(0);
    const striking = structuredClone(kids());
    striking.unrest = { production: { since: striking.day - 30, warnedOn: striking.day - 10, strikeUntil: striking.day + 5 } };
    showOf(striking).scripts = 6;
    runRecording(striking, employeesWithDesk(striking));
    expect(showOf(striking).canned!.episodes).toBe(0);
  });

  it('writes faster with more writers, and slowly without any for a show its writers do not lead', () => {
    let s: GameState & { lastId?: string } = structuredClone(kids());
    const show = showOf(s);
    // Every employee counts as at a desk: the writers' room is not what this test is about.
    const everyone = (state: GameState) => {
      const real = employeesWithDesk(state);
      const some = [...real.values()][0]!;
      return new Map<Id, typeof some>(state.employees.map((e) => [e.id, real.get(e.id) ?? some]));
    };
    expect(scriptsPerDay(s, show, everyone(s))).toBeCloseTo(RECORDED.unwritten * RECORDED.perDay);
    s = hireWithDesk(s, { role: 'writer', skill: 50 });
    s.shows.find((x) => x.id === show.id)!.writerIds = [s.lastId!];
    const one = scriptsPerDay(s, s.shows.find((x) => x.id === show.id)!, everyone(s));
    expect(one).toBeGreaterThan(RECORDED.unwritten * RECORDED.perDay);
    s = hireWithDesk(s, { role: 'writer', skill: 50 });
    s.shows.find((x) => x.id === show.id)!.writerIds.push(s.lastId!);
    expect(scriptsPerDay(s, s.shows.find((x) => x.id === show.id)!, everyone(s))).toBeGreaterThan(one);
  });

  it('two shows made in advance from one studio can air in the same slot, since they air from the can', () => {
    const s = structuredClone(producedTvShow(tvStation(), 'kids', 'J', 'tvKidsStudio', 3, 0));
    const first = showOf(s);
    s.shows.push({ ...structuredClone(first), id: 'twin', name: 'Twin' });
    const tv = s.channels.find((c) => c.id === s.tvId)!;
    s.channels.push({ ...structuredClone(tv), id: 'tv2', schedule: tv.schedule.map((_, slot) => (slot === 0 ? 'twin' : null)) });
    expect(slotConflict(s, first)).toBeNull();
    // A live show of that studio would still clash.
    s.shows.find((x) => x.id === 'twin')!.genre = 'talkShow';
    expect(slotConflict(s, first)).toMatch(/studio is already in use/);
  });

  it('the tick writes and shoots, so a new show airs from its first day', () => {
    const s = kids();
    const next = tick(s);
    expect(showOf(next).canned!.episodes).toBe(RECORDED.startScripts);
  });
});

describe('the can in the news and in numbers (#590)', () => {
  const aired = () => producedTvShow(tvStation(), 'kids', 'J', 'tvKidsStudio', 3, 0);
  const news = (s: GameState) => s.messages.filter((m) => m.text.includes('Produced'));

  it('counts the can against the pace of the writers and the airings', () => {
    const s = aired();
    showOf(s).canned = { episodes: 20, quality: 0.6 };
    const supply = canSupply(s).find((c) => c.show.id === s.lastId)!;
    expect(supply.airsPerWeek).toBe(7);
    expect(supply.episodes).toBe(20);
    expect(supply.days).toBe(Math.floor((20 * 7) / (7 - supply.scriptsPerWeek)));
    // Nothing airs it: the can does not run down.
    expect(canSupply(producedTvShow(tvStation(), 'kids', 'J', 'tvKidsStudio', 3, null))[0]!.days).toBe(Infinity);
  });

  it('says once when the can runs low, once when it is dry, and again after a refill', () => {
    const s = aired();
    const show = showOf(s);
    const desked = employeesWithDesk(s);
    show.canned = { episodes: 4, quality: 0.6 };
    warnAboutCans(s, desked);
    expect(news(s)).toHaveLength(1);
    expect(show.bufferNews).toBe('low');
    expect(news(s)[0]!.text).toMatch(/4 episodes in the can/);
    warnAboutCans(s, desked);
    expect(news(s)).toHaveLength(1);
    show.canned = { episodes: 0, quality: 0.6 };
    show.lastEpisode = 0.6;
    warnAboutCans(s, desked);
    expect(news(s)).toHaveLength(2);
    expect(show.bufferNews).toBe('dry');
    warnAboutCans(s, desked);
    expect(news(s)).toHaveLength(2);
    // A can that lasts 14 days again re-arms the news.
    show.canned = { episodes: 60, quality: 0.6 };
    warnAboutCans(s, desked);
    expect(show.bufferNews).toBeUndefined();
    show.canned = { episodes: 3, quality: 0.6 };
    warnAboutCans(s, desked);
    expect(news(s)).toHaveLength(3);
  });

  it('says nothing about a show that airs nowhere', () => {
    const s = producedTvShow(tvStation(), 'kids', 'J', 'tvKidsStudio', 3, null);
    showOf(s).canned = { episodes: 1, quality: 0.6 };
    warnAboutCans(s, employeesWithDesk(s));
    expect(news(s)).toHaveLength(0);
  });
});
