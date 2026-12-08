import { describe, expect, it } from 'vitest';
import { PRODUCTION } from '../config/balance';
import { PRODUCTION_COMPANIES, flavourFit, getFlavour } from '../config/productionCompanies';
import { GENRES } from '../config/genres';
import { endSeason, signSeason, type ActionResult } from './actions';
import { pickTitles, refreshMarket, updateLibrary } from './content';
import { sensibleBot } from './bots';
import { Rng } from './rng';
import { advance } from './tick';
import { createInitialState } from './newGame';
import { DUE } from './guide';
import { createSeries, closeSeasons, dealEndDay, nextSeasonEstimate, popularityMultiplier, proposeSeason, warnAboutSeasons, recordSeasonAirings, seasonAppeal, seasonBlocker, seasonDays, seasonPenalty } from './productions';
import { fromSaveFile, toSaveFile } from './save';
import type { DayResult, GameState } from './state';
import { unlockAll } from './unlocks';

function ok(result: ActionResult): GameState & { lastId?: string } {
  if (!result.ok) throw new Error(result.error);
  return Object.assign(result.state, { lastId: result.id });
}

/** A rich company with a library of server racks, which needs no post room. */
function company(): GameState {
  const s = unlockAll(structuredClone(advance(sensibleBot(createInitialState(1)), 30)));
  s.money = 50_000_000;
  s.rooms.push({ type: 'library', furniture: [{ type: 'serverRack', tier: 2 }] } as unknown as GameState['rooms'][number]);
  return s;
}

const aSeries = (s: GameState, tier: 'big' | 'medium' | 'small', kind: 'series' | 'cartoons' = 'series') =>
  s.series.find((x) => x.kind === kind && PRODUCTION_COMPANIES.find((c) => c.id === x.companyId)!.tier === tier)!;

describe('production companies and season deals (#693)', () => {
  it('fifteen companies, of three tiers, and a catalogue of series and cartoons for each', () => {
    expect(PRODUCTION_COMPANIES).toHaveLength(15);
    expect(PRODUCTION_COMPANIES.filter((c) => c.tier === 'big')).toHaveLength(3);
    expect(PRODUCTION_COMPANIES.filter((c) => c.tier === 'medium')).toHaveLength(6);
    expect(PRODUCTION_COMPANIES.filter((c) => c.tier === 'small')).toHaveLength(6);
    const series = createSeries(1);
    for (const c of PRODUCTION_COMPANIES) expect(series.filter((x) => x.companyId === c.id)).toHaveLength(PRODUCTION.seriesPerCompany[c.tier]);
    expect(series.some((x) => x.kind === 'cartoons')).toBe(true);
    expect(new Set(series.map((x) => x.id)).size).toBe(series.length);
    for (const x of series) {
      const c = PRODUCTION_COMPANIES.find((y) => y.id === x.companyId)!;
      expect(c.kinds).toContain(x.kind);
      expect(getFlavour(x.flavour).kind).toBe(x.kind);
      expect(x.quality).toBeGreaterThanOrEqual(c.quality[0]);
      expect(x.quality).toBeLessThanOrEqual(c.quality[1]);
      expect(x.season).toBeGreaterThanOrEqual(PRODUCTION.start.seasons[0]);
      expect(x.season).toBeLessThanOrEqual(PRODUCTION.start.seasons[1]);
    }
  });

  it('the catalogue comes from the seed, and does not touch the main stream of chance', () => {
    expect(createSeries(7)).toEqual(createSeries(7));
    expect(createSeries(7)).not.toEqual(createSeries(8));
    expect(createInitialState(7).series).toEqual(createSeries(7));
  });

  it('the market still draws series and cartoons, ids included, and offers none (a seeded market holds)', () => {
    const state = createInitialState(3);
    expect(state.market.titles.some((t) => t.genre === 'series' || t.genre === 'cartoons')).toBe(false);
    // The same stream of chance and the same ids as when the market offered them: drawn, then thrown away.
    const draft = structuredClone(state);
    draft.nextId = state.nextId;
    const rng = new Rng(state.rngState);
    refreshMarket(draft, rng);
    const licensed = GENRES.filter((g) => g.kind === 'licensed');
    expect(licensed.some((g) => g.id === 'series')).toBe(true);
    expect(draft.nextId).toBeGreaterThan(state.nextId);
    const again = structuredClone(state);
    refreshMarket(again, new Rng(state.rngState));
    expect(again.nextId).toBe(draft.nextId);
    expect(again.market).toEqual(draft.market);
  });

  it('the price rises with the last popularity and with the season', () => {
    const s = company();
    const series = aSeries(s, 'medium');
    const at = (popularity: number, season: number) => proposeSeason({ ...s, series: s.series.map((x) => (x.id === series.id ? { ...x, popularity, season } : x)) }, series.id).perAiring;
    expect(at(0.3, 2)).toBeGreaterThan(at(0.15, 2));
    expect(at(0.15, 2)).toBeGreaterThan(at(0.05, 2));
    expect(at(0.15, 6)).toBeGreaterThan(at(0.15, 2));
    expect(popularityMultiplier(0)).toBe(PRODUCTION.popularity.floor);
    expect(popularityMultiplier(5)).toBe(PRODUCTION.popularity.cap);
    expect(at(0.15, 0)).toBe(PRODUCTION.pricePerEpisode.medium);
    // Big costs more than small, and a cartoon less than a series of its tier.
    const flat = (x: ReturnType<typeof aSeries>) => proposeSeason({ ...s, series: s.series.map((y) => (y.id === x.id ? { ...y, popularity: 0.15, season: 2 } : y)) }, x.id).perAiring;
    expect(flat(aSeries(s, 'big'))).toBeGreaterThan(flat(aSeries(s, 'small')));
    expect(flat(aSeries(s, 'small', 'cartoons'))).toBeLessThan(flat(aSeries(s, 'small')));
    const terms = proposeSeason(s, series.id);
    expect(terms.total).toBe(terms.perAiring * PRODUCTION.episodesPerSeason);
    expect(terms.upfront).toBe(Math.round(terms.total * PRODUCTION.upfrontShare));
  });

  it('appeal is whole to season 7, then falls; there is no season 11', () => {
    expect(seasonAppeal(1)).toBe(1);
    expect(seasonAppeal(PRODUCTION.peakSeasons)).toBe(1);
    expect(seasonAppeal(8)).toBeLessThan(1);
    expect(seasonAppeal(10)).toBeCloseTo(0.64, 5);
    const s = company();
    const series = aSeries(s, 'small');
    const tenth = { ...s, series: s.series.map((x) => (x.id === series.id ? { ...x, season: PRODUCTION.maxSeasons } : x)) };
    expect(seasonBlocker(tenth, series.id)).toMatch(/ended after 10 seasons/);
    const ninth = { ...s, series: s.series.map((x) => (x.id === series.id ? { ...x, season: 9 } : x)) };
    const signed = ok(signSeason(ninth, series.id));
    expect(signed.library[0]!.name).toBe(`${series.name}, season 10`);
    expect(signed.library[0]!.quality).toBeLessThan(ok(signSeason({ ...s, series: s.series.map((x) => (x.id === series.id ? { ...x, season: 3 } : x)) }, series.id)).library[0]!.quality);
  });

  it('says what stands in the way of a season', () => {
    const s = company();
    const series = aSeries(s, 'small');
    expect(seasonBlocker(s, series.id)).toBeNull();
    expect(seasonBlocker(s, 'nope')).toMatch(/doesn’t exist/);
    expect(seasonBlocker({ ...s, rooms: s.rooms.filter((r) => r.type !== 'library') }, series.id)).toMatch(/post room|library/);
    expect(seasonBlocker({ ...s, money: -1 }, series.id)).toMatch(/red/);
    expect(seasonBlocker({ ...s, money: 100 }, series.id)).toMatch(/Not enough money/);
    expect(seasonBlocker({ ...s, unlocked: [] }, series.id)).toMatch(/level/);
    expect(seasonBlocker(ok(signSeason(s, series.id)), series.id)).toMatch(/under a season deal/);
  });

  it('signing pays the upfront part and puts one title in the library', () => {
    const s = company();
    const series = aSeries(s, 'medium');
    const terms = proposeSeason(s, series.id);
    const signed = ok(signSeason(s, series.id));
    expect(signed.money).toBe(s.money - terms.upfront);
    expect(signed.seasonDeals).toHaveLength(1);
    const deal = signed.seasonDeals[0]!;
    expect(deal).toMatchObject({ seriesId: series.id, ownerId: 'player', season: series.season + 1, perAiring: terms.perAiring, episodes: PRODUCTION.episodesPerSeason });
    expect(deal.endDay - deal.startDay).toBe(seasonDays());
    expect(dealEndDay(signed, deal.id)).toBe(deal.endDay);
    expect(signed.library).toHaveLength(1);
    expect(signed.library[0]).toMatchObject({ dealId: deal.id, seriesId: series.id, season: series.season + 1, flavour: series.flavour, newEpisodes: PRODUCTION.episodesPerSeason, genre: series.kind, perAiring: terms.perAiring });
    // Signing does not move the main stream of chance.
    expect(signed.rngState).toBe(s.rngState);
  });

  it('ending a season early costs half of the rest, and it still counts as made', () => {
    const s = ok(signSeason(company(), aSeries(company(), 'medium').id));
    const deal = s.seasonDeals[0]!;
    const series = s.series.find((x) => x.id === deal.seriesId)!;
    const penalty = seasonPenalty(s, deal);
    expect(penalty).toBe(Math.round(deal.episodes * deal.perAiring * PRODUCTION.endShare));
    const ended = ok(endSeason(s, deal.id));
    expect(ended.money).toBe(s.money - penalty);
    expect(ended.seasonDeals).toHaveLength(0);
    expect(ended.library).toHaveLength(0);
    expect(ended.series.find((x) => x.id === series.id)!.season).toBe(series.season + 1);
    expect(ended.messages[ended.messages.length - 1]!.text).toMatch(/ended/);
    expect(endSeason(s, 'nope').ok).toBe(false);
  });

  it('a season that runs out closes: the series moves on with the share it drew, and the title leaves', () => {
    let s = ok(signSeason(company(), aSeries(company(), 'big').id));
    const deal = s.seasonDeals[0]!;
    const title = s.library[0]!;
    const day = (share: number) => ({ day: s.day, channels: [{ slots: [{ titleId: title.id, share }] }] }) as unknown as DayResult;
    recordSeasonAirings(s, day(0.2));
    recordSeasonAirings(s, day(0.3));
    expect(s.seasonDeals[0]).toMatchObject({ aired: 2, shareTotal: 0.5 });
    s.day = deal.endDay - 1;
    closeSeasons(s);
    expect(s.seasonDeals).toHaveLength(0);
    expect(s.library).toHaveLength(0);
    const series = s.series.find((x) => x.id === deal.seriesId)!;
    expect(series.season).toBe(deal.season);
    expect(series.popularity).toBe(0.25);
    expect(s.messages[s.messages.length - 1]!.text).toMatch(/has ended/);
    s = ok(signSeason(s, series.id));
    expect(s.seasonDeals[0]!.season).toBe(deal.season + 1);
  });

  it('new episodes keep the freshness; reruns lose it', () => {
    const s = ok(signSeason(company(), aSeries(company(), 'small').id));
    const title = s.library[0]!;
    const aired = new Set([title.id]);
    updateLibrary(s, aired);
    expect(s.library[0]!.freshness).toBe(1);
    expect(s.library[0]!.newEpisodes).toBe(PRODUCTION.episodesPerSeason - 1);
    s.library[0]!.newEpisodes = 0;
    updateLibrary(s, aired);
    expect(s.library[0]!.freshness).toBeLessThan(1);
    expect(s.library).toHaveLength(1);
  });

  it('a season title can air, and the flavour bends the audiences’ fit', () => {
    const s = ok(signSeason(company(), aSeries(company(), 'small').id));
    expect(s.library[0]!.airingsLeft).toBe(0);
    expect(pickTitles(s)).toBeDefined();
    const base = GENRES.find((g) => g.id === 'series')!.fit;
    const detective = flavourFit(base, 'detective');
    expect(detective.seniors).toBeCloseTo(base.seniors * 1.2, 5);
    expect(detective.teens).toBeCloseTo(base.teens * 0.9, 5);
    expect(detective.workers).toBeGreaterThan(base.workers);
  });

  it('the save: an older game gets the catalogue and no season deals', () => {
    const s = company();
    const old = structuredClone(toSaveFile(s, 0)) as unknown as { version: number; state: Record<string, unknown> };
    old.version = 145;
    delete old.state.series;
    delete old.state.seasonDeals;
    const { state } = fromSaveFile(old);
    expect(state.series).toEqual(createSeries(s.seed));
    expect(state.seasonDeals).toEqual([]);
  });
});

describe('season deals: the warning before the end (#694)', () => {
  const signed = () => {
    const s = ok(signSeason(company(), aSeries(company(), 'small').id));
    return { s, deal: s.seasonDeals[0]! };
  };

  it('goes out once, exactly 30 days before the end', () => {
    const { s, deal } = signed();
    const mails = () => s.messages.filter((m) => /ends on/.test(m.text)).length;
    s.day = deal.endDay - PRODUCTION.warnDays - 1;
    warnAboutSeasons(s);
    expect(mails()).toBe(0);
    s.day += 1;
    warnAboutSeasons(s);
    expect(mails()).toBe(1);
    expect(s.messages[s.messages.length - 1]!.text).toMatch(new RegExp(`[sS]eason ${deal.season + 1} would cost about`));
    s.day += 1;
    warnAboutSeasons(s);
    expect(mails()).toBe(1);
  });

  it('says the series is over at season 10', () => {
    const { s, deal } = signed();
    deal.season = PRODUCTION.maxSeasons;
    s.day = deal.endDay - PRODUCTION.warnDays;
    warnAboutSeasons(s);
    expect(s.messages[s.messages.length - 1]!.text).toMatch(/the series is over/);
  });

  it('is due for Penny only in the last 30 days', () => {
    const { s, deal } = signed();
    s.day = deal.endDay - PRODUCTION.warnDays - 1;
    expect(DUE['season-ending']!(s)).toBe(false);
    s.day += 1;
    expect(DUE['season-ending']!(s)).toBe(true);
  });

  it('prices the next season from the share drawn so far', () => {
    const { s, deal } = signed();
    deal.aired = 10;
    deal.shareTotal = 10 * 0.05;
    const low = nextSeasonEstimate(s, deal).perAiring;
    deal.shareTotal = 10 * 0.4;
    expect(nextSeasonEstimate(s, deal).perAiring).toBeGreaterThan(low);
  });
});
