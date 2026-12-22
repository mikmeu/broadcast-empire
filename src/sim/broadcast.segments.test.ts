import { describe, expect, it } from 'vitest';
import { JOURNALISTS, SEGMENTS } from '../config/balance';
import { getGenre, segmentsOf, type GenreId, type Segment, type StoryGenre } from '../config/genres';
import { AUDIENCES } from '../config/world';
import { createShow, revampShow, setShowSwitches, swapGain, swapSegments, updateShow, nextSwap, type ActionResult } from './actions';
import { beatFit, segmentFit, showBeatFit } from './broadcast';
import { sensibleBot } from './bots';
import { createInitialState } from './newGame';
import type { Employee, GameState, Show } from './state';
import { advance } from './tick';
import { unlockAll } from './unlocks';

function ok(result: ActionResult): GameState & { lastId?: string } {
  if (!result.ok) throw new Error(result.error);
  return Object.assign(result.state, { lastId: result.id });
}
const error = (result: ActionResult) => (result.ok ? 'no error' : result.error);

/** The sensible bot's station a month on the air, with everything open and money to spare. */
const station = (): GameState => {
  const s = structuredClone(unlockAll(advance(sensibleBot(createInitialState(1)), 30)));
  s.money = 5_000_000;
  return s;
};

/** A new journalist, on no show yet. */
function journalist(s: GameState, id: string, seniority: Employee['seniority'] = 'medior', beat: Employee['beat'] = 'news', skill = 60): string {
  const first = s.employees.find((e) => e.role === 'journalist')!;
  s.employees.push({ ...structuredClone(first), id, seniority, beat, skill, beatXp: undefined });
  return id;
}

/** A station with a news show of four mediors, one on each segment, and the show. */
function withNews(genre: GenreId = 'news'): { s: GameState; show: () => Show; crew: string[] } {
  const s = station();
  const crew = ['j1', 'j2', 'j3', 'j4'].map((id) => journalist(s, id));
  const made = ok(createShow(s, { name: 'The Evening News', genre, hostId: null, staffIds: crew, studioId: null }));
  return { s: made, show: () => made.shows.find((x) => x.id === made.lastId)!, crew };
}

const segs = (...genres: StoryGenre[]): Segment[] => genres.map((genre) => ({ genre, journalistIds: [] }));

describe('segments: the fit of a show (#717)', () => {
  it('a show on its default segments airs exactly as its genre does', () => {
    for (const id of ['news', 'tvNews', 'talk', 'talkShow', 'sportsCommentary', 'tvSports'] as const) {
      const spec = segmentsOf(id)!;
      const fit = getGenre(id).fit;
      expect(segmentFit(fit, segs(...spec.defaults), id)).toEqual(fit);
    }
    // A genre without segments, and a show without any, are left alone.
    const top40 = getGenre('top40').fit;
    expect(segmentFit(top40, segs('sports'), 'top40')).toBe(top40);
    const news = getGenre('news').fit;
    expect(segmentFit(news, undefined, 'news')).toBe(news);
  });

  it('segments in the genre an audience prefers lift it, and those everyone likes lift everyone', () => {
    const news = getGenre('news').fit;
    const all = (genre: StoryGenre) => segmentFit(news, segs(genre, genre, genre, genre), 'news');
    const sports = all('sports');
    for (const audience of AUDIENCES) {
      // The defaults are politics, economy, crime and investigative: two of four are liked by everyone, one of four by seniors (politics) or professionals (economy).
      const defaults = 1 + SEGMENTS.everyone * (2 / 4) + (audience.prefers === 'politics' || audience.prefers === 'economy' ? SEGMENTS.preferred / 4 : 0);
      const lift = 1 + (audience.prefers === 'sports' ? SEGMENTS.preferred : 0);
      expect(sports[audience.id]).toBeCloseTo((news[audience.id] * lift) / defaults, 6);
    }
    // Teens and workers prefer sport, professionals the economy, seniors politics.
    expect(sports.teens).toBeGreaterThan(news.teens);
    expect(sports.professionals).toBeLessThan(news.professionals);
    expect(all('economy').professionals).toBeGreaterThan(news.professionals);
    expect(all('politics').seniors).toBeGreaterThan(news.seniors);
    // Investigative, crime and entertainment interest everyone: the fit rises above the defaults' for every audience that has no taste for the politics or economy they give up.
    for (const genre of ['investigative', 'crime', 'entertainment'] as const) {
      for (const audience of AUDIENCES.filter((a) => a.prefers !== 'politics' && a.prefers !== 'economy')) expect(all(genre)[audience.id]).toBeGreaterThan(news[audience.id]);
    }
  });

  it('a share of the segments lifts by that share', () => {
    const news = getGenre('news').fit;
    const half = segmentFit(news, segs('politics', 'economy', 'sports', 'sports'), 'news');
    const lift = 1 + SEGMENTS.preferred * 0.5;
    // Teens prefer sport; the defaults have nothing of it, and two of four segments everyone likes.
    expect(half.teens).toBeCloseTo((news.teens * lift) / (1 + SEGMENTS.everyone * 0.5), 6);
  });
});

describe('segments: the journalists on them (#717)', () => {
  const person = (beat: 'news' | 'sport', seniority: 'medior' | 'junior' = 'medior') => ({ id: 'j', role: 'journalist' as const, seniority, beat });
  const news = getGenre('news');

  it('a journalist weighs by the beat of their segments: a sport journalist on a sports segment works in full', () => {
    const on = (...genres: StoryGenre[]): Pick<Show, 'segments'> => ({ segments: genres.map((genre, i) => ({ genre, journalistIds: i === 0 ? ['j'] : [] })) });
    expect(showBeatFit(person('sport'), on('sports', 'politics'), news)).toBe(JOURNALISTS.fit.inBeat);
    expect(showBeatFit(person('sport'), on('politics', 'sports'), news)).toBe(JOURNALISTS.fit.offBeat);
    // On no segment, the beat of the show.
    expect(showBeatFit(person('sport'), { segments: segs('politics') }, news)).toBe(beatFit(person('sport'), 'news'));
    expect(showBeatFit(person('sport'), {}, news)).toBe(JOURNALISTS.fit.offBeat);
    // On several: the average.
    const both: Pick<Show, 'segments'> = { segments: [{ genre: 'sports', journalistIds: ['j'] }, { genre: 'politics', journalistIds: ['j'] }] };
    expect(showBeatFit(person('sport'), both, news)).toBeCloseTo((JOURNALISTS.fit.inBeat + JOURNALISTS.fit.offBeat) / 2, 6);
  });
});

describe('segments: a show is made with them (#717)', () => {
  it('a news show starts on politics, economy, crime and investigative, a journalist on each', () => {
    const { show, crew } = withNews();
    expect(show().segments).toEqual([
      { genre: 'politics', journalistIds: [crew[0]] },
      { genre: 'economy', journalistIds: [crew[1]] },
      { genre: 'crime', journalistIds: [crew[2]] },
      { genre: 'investigative', journalistIds: [crew[3]] },
    ]);
    expect(show().staffIds).toEqual(crew);
  });

  it('with fewer journalists than segments, they sit on several; with more, the rest are spread in turn', () => {
    const s = station();
    const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map((id) => journalist(s, id));
    const two = ok(createShow(s, { name: 'Two', genre: 'news', hostId: null, staffIds: [a!, b!], studioId: null }));
    expect(two.shows.find((x) => x.id === two.lastId)!.segments!.map((x) => x.journalistIds)).toEqual([[a], [b], [a], [b]]);
    const five = ok(createShow(s, { name: 'Five', genre: 'news', hostId: null, staffIds: [a!, b!, c!, d!, e!], studioId: null }));
    expect(five.shows.find((x) => x.id === five.lastId)!.segments!.map((x) => x.journalistIds)).toEqual([[a, e], [b], [c], [d]]);
    const none = ok(createShow(s, { name: 'None', genre: 'news', hostId: null, staffIds: [], studioId: null }));
    expect(none.shows.find((x) => x.id === none.lastId)!.segments!.map((x) => x.journalistIds)).toEqual([[], [], [], []]);
  });

  it('a talk show has two segments and a sports show one, always sports; other shows have none', () => {
    const s = station();
    const [a, b] = ['a', 'b'].map((id) => journalist(s, id));
    const talk = ok(createShow(s, { name: 'Talk', genre: 'talk', hostId: null, staffIds: [a!, b!], studioId: null }));
    expect(talk.shows.find((x) => x.id === talk.lastId)!.segments).toEqual([{ genre: 'entertainment', journalistIds: [a] }, { genre: 'culture', journalistIds: [b] }]);
    const sport = ok(createShow(s, { name: 'Sport', genre: 'sportsCommentary', hostId: null, staffIds: [a!], studioId: null }));
    expect(sport.shows.find((x) => x.id === sport.lastId)!.segments).toEqual([{ genre: 'sports', journalistIds: [a] }]);
    const music = ok(createShow(s, { name: 'Music', genre: 'top40', hostId: null, staffIds: [], studioId: null }));
    expect(music.shows.find((x) => x.id === music.lastId)!.segments).toBeUndefined();
  });

  it('editing a show keeps its segments and follows its staff; a change of genre starts over', () => {
    const { s, show, crew } = withNews();
    const swapped = ok(swapSegments(s, show().id, [{ genre: 'sports', journalistIds: [crew[0]!] }, ...show().segments!.slice(1)]));
    const edit = (state: GameState, staffIds: string[], genre: GenreId = 'news') => updateShow(state, show().id, { name: 'The Evening News', genre, hostId: null, staffIds, studioId: null });
    // One leaves, a new one comes on.
    const extra = journalist(swapped, 'j5');
    const next = ok(edit(swapped, [crew[0]!, crew[1]!, crew[2]!, extra]));
    const now = next.shows.find((x) => x.id === show().id)!;
    expect(now.segments!.map((x) => x.genre)).toEqual(['sports', 'economy', 'crime', 'investigative']);
    expect(now.segments!.flatMap((x) => x.journalistIds).sort()).toEqual([crew[0], crew[1], crew[2], extra].sort());
    expect(now.staffIds).toEqual([crew[0], crew[1], crew[2], extra]);
    // A new genre: that genre's defaults.
    const talk = ok(edit(swapped, [crew[0]!, crew[1]!], 'talk'));
    expect(talk.shows.find((x) => x.id === show().id)!.segments!.map((x) => x.genre)).toEqual(['entertainment', 'culture']);
    // And to a genre without segments: none.
    const music = ok(updateShow(swapped, show().id, { name: 'x', genre: 'top40', hostId: null, staffIds: [], studioId: null }));
    expect(music.shows.find((x) => x.id === show().id)!.segments).toBeUndefined();
  });

  it('segments that are given make up the staff, and must fit the genre', () => {
    const s = station();
    const [a, b] = ['a', 'b'].map((id) => journalist(s, id));
    const given: Segment[] = [{ genre: 'sports', journalistIds: [a!] }, { genre: 'culture', journalistIds: [b!, a!] }];
    const made = ok(createShow(s, { name: 'Talk', genre: 'talk', hostId: null, staffIds: [], segments: given, studioId: null }));
    expect(made.shows.find((x) => x.id === made.lastId)!.staffIds).toEqual([a, b]);
    expect(error(createShow(s, { name: 'Talk', genre: 'talk', hostId: null, staffIds: [], segments: given.slice(0, 1), studioId: null }))).toMatch(/has 2 segments/);
    expect(error(createShow(s, { name: 'Sport', genre: 'sportsCommentary', hostId: null, staffIds: [], segments: [{ genre: 'politics', journalistIds: [a!] }], studioId: null }))).toBe('A sports show only covers sport.');
  });
});

describe('swapping segments (#717)', () => {
  it('is free and brings back freshness by the share changed and the skill of the journalists', () => {
    const { s, show, crew } = withNews();
    show().freshness = 0.5;
    const changed: Segment[] = show().segments!.map((x, i) => ({ genre: i < 2 ? (['sports', 'culture'] as const)[i]! : x.genre, journalistIds: x.journalistIds }));
    const { changed: n, gain } = swapGain(s, show(), changed);
    expect(n).toBe(2);
    expect(gain).toBeCloseTo((2 / 4) * SEGMENTS.swapFull * (0.5 + 0.5 * 0.6), 6);
    const money = s.money;
    const after = ok(swapSegments(s, show().id, changed));
    const now = after.shows.find((x) => x.id === show().id)!;
    expect(now.freshness).toBeCloseTo(0.5 + gain, 6);
    expect(now.segments!.map((x) => x.genre)).toEqual(['sports', 'culture', 'crime', 'investigative']);
    expect(now.segmentsChangedOn).toBe(s.day);
    expect(after.money).toBe(money);
    expect(now.staffIds).toEqual(crew);
  });

  it('brings back no more than is missing, and skilled journalists bring more', () => {
    const { s, show } = withNews();
    const all = segs('sports', 'culture', 'entertainment', 'economy').map((x, i) => ({ ...x, journalistIds: show().segments![i]!.journalistIds }));
    show().freshness = 0.9;
    expect(swapGain(s, show(), all).gain).toBeCloseTo(0.1, 6);
    show().freshness = 0;
    const plain = swapGain(s, show(), all).gain;
    for (const e of s.employees.filter((x) => ['j1', 'j2', 'j3', 'j4'].includes(x.id))) e.skill = 100;
    expect(swapGain(s, show(), all).gain).toBeGreaterThan(plain);
    expect(swapGain(s, show(), all).gain).toBeCloseTo(SEGMENTS.swapFull, 6);
  });

  it('can be done again only after the cooldown', () => {
    const { s, show } = withNews();
    const first = show().segments!.map((x, i) => (i === 0 ? { ...x, genre: 'sports' as const } : x));
    const once = ok(swapSegments(s, show().id, first));
    const again = once.shows.find((x) => x.id === show().id)!.segments!.map((x, i) => (i === 0 ? { ...x, genre: 'culture' as const } : x));
    const next = nextSwap(once.shows.find((x) => x.id === show().id)!)!;
    expect(next).toBe(s.day + SEGMENTS.cooldownDays);
    expect(error(swapSegments(once, show().id, again))).toMatch(/You can swap again on /);
    once.day = next;
    expect(swapSegments(once, show().id, again).ok).toBe(true);
  });

  it('refuses a sports show, an unchanged set, a show without segments and a wrong number', () => {
    const { s, show } = withNews();
    expect(error(swapSegments(s, show().id, show().segments!))).toMatch(/Change the story genre of at least one segment/);
    expect(error(swapSegments(s, show().id, show().segments!.slice(0, 3)))).toMatch(/has 4 segments/);
    expect(error(swapSegments(s, 'nothing', show().segments!))).toBe('That show doesn’t exist.');
    const sport = ok(createShow(s, { name: 'Sport', genre: 'sportsCommentary', hostId: null, staffIds: ['j1'], studioId: null }));
    expect(error(swapSegments(sport, sport.lastId!, [{ genre: 'politics', journalistIds: ['j1'] }]))).toBe('A sports show only covers sport.');
    const music = ok(createShow(s, { name: 'Music', genre: 'top40', hostId: null, staffIds: [], studioId: null }));
    expect(error(swapSegments(music, music.lastId!, segs('sports')))).toBe('This show has no segments.');
  });

  it('needs a journalist on every segment, who works on the show or has a free hand', () => {
    const { s, show } = withNews();
    const swap = (patch: (x: Segment, i: number) => Segment) => swapSegments(s, show().id, show().segments!.map(patch));
    expect(error(swap((x, i) => (i === 0 ? { genre: 'sports', journalistIds: [] } : x)))).toBe('Every segment needs a journalist.');
    expect(error(swap((x, i) => (i === 0 ? { genre: 'sports', journalistIds: [s.employees.find((e) => e.role === 'production')!.id] } : x)))).toBe('Only journalists can work on a segment.');
    // Someone free joins the show; someone with a full load does not.
    const free = journalist(s, 'free');
    const joined = ok(swap((x, i) => (i === 0 ? { genre: 'sports', journalistIds: [free] } : x)));
    expect(joined.shows.find((x) => x.id === show().id)!.staffIds).toEqual(['free', 'j2', 'j3', 'j4']);
    const busy = journalist(s, 'busy', 'junior');
    for (let n = 0; n < JOURNALISTS.showsEach.junior; n++) s.shows.push({ ...structuredClone(show()), id: `other${n}`, staffIds: [busy], segments: [] });
    expect(error(swap((x, i) => (i === 0 ? { genre: 'sports', journalistIds: [busy] } : x)))).toMatch(/already works on 2 shows/);
  });

  it('puts an investigative segment only in the hands of a medior or a senior', () => {
    const s = station();
    const juniors = ['a', 'b', 'c', 'd'].map((id) => journalist(s, id, 'junior'));
    // A show of juniors may keep its default investigative segment.
    const made = ok(createShow(s, { name: 'Juniors', genre: 'news', hostId: null, staffIds: juniors, studioId: null }));
    const id = made.lastId!;
    const current = () => made.shows.find((x) => x.id === id)!;
    expect(current().segments![3]!.genre).toBe('investigative');
    // A new investigative segment on a junior is refused ...
    const wanted = current().segments!.map((x, i) => (i === 0 ? { genre: 'investigative' as const, journalistIds: x.journalistIds } : x));
    expect(error(swapSegments(made, id, wanted))).toBe('An investigative segment needs a medior or a senior journalist.');
    // ... and allowed once a medior is on it.
    const medior = journalist(made, 'm', 'medior');
    expect(swapSegments(made, id, wanted.map((x, i) => (i === 0 ? { ...x, journalistIds: [...x.journalistIds, medior] } : x))).ok).toBe(true);
    expect(swapSegments(made, id, wanted.map((x, i) => (i === 0 ? { ...x, journalistIds: [medior] } : x))).ok).toBe(true);
  });

  it('is the only way to freshen a news or talk show: a revamp is refused, a sports show can still be revamped', () => {
    const { s, show } = withNews();
    show().freshness = 0.5;
    expect(error(revampShow(s, show().id))).toBe('Swap a segment instead.');
    const talk = ok(createShow(s, { name: 'Talk', genre: 'talk', hostId: null, staffIds: ['j1', 'j2'], studioId: null }));
    expect(error(revampShow(talk, talk.lastId!))).toBe('Swap a segment instead.');
    const sport = ok(createShow(s, { name: 'Sport', genre: 'tvSports', hostId: null, staffIds: ['j1'], studioId: null }));
    sport.shows.find((x) => x.id === sport.lastId)!.freshness = 0.5;
    expect(revampShow(sport, sport.lastId!).ok).toBe(true);
  });
});

describe('reordering segments (#754)', () => {
  it('counts the positions whose genre changed, so a reorder freshens the show', () => {
    const { s, show } = withNews();
    show().freshness = 0.5;
    const now = show().segments!;
    const reordered = [now[1]!, now[0]!, now[2]!, now[3]!];
    expect(swapGain(s, show(), reordered).changed).toBe(2);
    const after = ok(swapSegments(s, show().id, reordered)).shows.find((x) => x.id === show().id)!;
    expect(after.freshness).toBeGreaterThan(0.5);
    expect(after.segments!.map((x) => x.genre)).toEqual(reordered.map((x) => x.genre));
    expect(after.segments!.map((x) => x.journalistIds)).toEqual(reordered.map((x) => x.journalistIds));
  });

  it('lets an older investigative segment with juniors move to another place', () => {
    const s = station();
    const juniors = ['a', 'b', 'c', 'd'].map((id) => journalist(s, id, 'junior'));
    const made = ok(createShow(s, { name: 'Juniors', genre: 'news', hostId: null, staffIds: juniors, studioId: null }));
    const id = made.lastId!;
    const now = made.shows.find((x) => x.id === id)!.segments!;
    expect(now[3]!.genre).toBe('investigative');
    const moved = [now[3]!, now[0]!, now[1]!, now[2]!];
    expect(swapSegments(made, id, moved).ok).toBe(true);
  });
});

describe('the weather and the traffic report switches (#717)', () => {
  it('are on until the player turns them off, on a news show only', () => {
    const { s, show } = withNews();
    expect(show().weatherOn).toBeUndefined();
    const off = ok(setShowSwitches(s, show().id, { weatherOn: false }));
    const now = off.shows.find((x) => x.id === show().id)!;
    expect(now.weatherOn).toBe(false);
    expect(now.trafficOn).toBeUndefined();
    const back = ok(setShowSwitches(off, show().id, { weatherOn: true, trafficOn: false }));
    expect(back.shows.find((x) => x.id === show().id)).toMatchObject({ weatherOn: true, trafficOn: false });
    const talk = ok(createShow(s, { name: 'Talk', genre: 'talk', hostId: null, staffIds: ['j1', 'j2'], studioId: null }));
    expect(error(setShowSwitches(talk, talk.lastId!, { weatherOn: false }))).toMatch(/Only a news show/);
  });
});

describe('segments in the show form (#718)', () => {
  const input = (segments: Segment[], extra: Partial<Parameters<typeof createShow>[1]> = {}) => ({ name: 'The Evening News', genre: 'news' as GenreId, hostId: null, staffIds: [], segments, studioId: null, ...extra });

  it('the weather and traffic switches are made and edited with a news show, and left off any other', () => {
    const { s, show, crew } = withNews();
    const rows = show().segments!.map((x, i) => ({ genre: x.genre, journalistIds: [crew[i]!] }));
    const made = ok(createShow(s, input(rows, { weatherOn: false, trafficOn: true })));
    expect(made.shows.find((x) => x.id === made.lastId)).toMatchObject({ weatherOn: false, trafficOn: true });
    const edited = ok(updateShow(made, made.lastId!, input(rows, { weatherOn: true, trafficOn: false })));
    expect(edited.shows.find((x) => x.id === made.lastId)).toMatchObject({ weatherOn: true, trafficOn: false });
    // Left out, they stay as they were.
    const same = ok(updateShow(edited, made.lastId!, input(rows)));
    expect(same.shows.find((x) => x.id === made.lastId)).toMatchObject({ weatherOn: true, trafficOn: false });
    const talk = ok(createShow(s, { name: 'Talk', genre: 'talk', hostId: null, staffIds: [], segments: segs('entertainment', 'culture').map((x, i) => ({ ...x, journalistIds: [crew[i]!] })), studioId: null, weatherOn: false }));
    expect(talk.shows.find((x) => x.id === talk.lastId)!.weatherOn).toBeUndefined();
  });

  it('the journalists move through the form, but the story genres change only through a swap', () => {
    const { s, show, crew } = withNews();
    const rows = show().segments!.map((x) => ({ genre: x.genre, journalistIds: [...x.journalistIds] }));
    // A journalist moves to another segment.
    const moved = rows.map((x, i) => (i === 0 ? { ...x, journalistIds: [crew[0]!, crew[1]!] } : i === 1 ? { ...x, journalistIds: [crew[2]!] } : x));
    const ok1 = ok(updateShow(s, show().id, input(moved)));
    expect(ok1.shows.find((x) => x.id === show().id)!.segments![0]!.journalistIds).toEqual([crew[0], crew[1]]);
    // A new story genre is refused, with the swap's cooldown not skipped.
    const aimed = rows.map((x, i) => (i === 0 ? { ...x, genre: 'sports' as StoryGenre } : x));
    expect(error(updateShow(s, show().id, input(aimed)))).toBe('Swap segments on the show’s card.');
    expect(s.shows.find((x) => x.id === show().id)!.segments![0]!.genre).toBe('politics');
    // A change of genre still starts the segments over.
    const talk = ok(updateShow(s, show().id, { name: 'Talk', genre: 'talk', hostId: null, staffIds: [], segments: segs('sports', 'culture').map((x, i) => ({ ...x, journalistIds: [crew[i]!] })), studioId: null }));
    expect(talk.shows.find((x) => x.id === show().id)!.segments!.map((x) => x.genre)).toEqual(['sports', 'culture']);
  });
});
