import { describe, expect, it } from 'vitest';
import { PRODUCTION } from '../config/balance';
import { PRODUCTION_COMPANIES, flavourFit, getCompany, getFlavour } from '../config/productionCompanies';
import { GENRES } from '../config/genres';
import { toDay } from './calendar';
import { buyCompany, cancelOrder, endSeason, orderSeason, orderShow, signSeason, type ActionResult } from './actions';
import { libraryCapacity, libraryUsed, pickTitles, refreshMarket, updateLibrary } from './content';
import { sensibleBot } from './bots';
import { Rng } from './rng';
import { advance } from './tick';
import { createInitialState } from './newGame';
import { DUE } from './guide';
import { buyBlocker, companyPrice, libraryAirings, libraryTitleCount, runCompanyTurnover, createSeries, closeSeasons, deliverOrders, dealEndDay, finishSeason, orderBlocker, orderSeasonTerms, orderShowBlocker, orderShowTerms, showFlavours, nextSeasonEstimate, popularityMultiplier, proposeSeason, warnAboutSeasons, recordSeasonAirings, seasonAppeal, seasonBlocker, seasonDays, seasonPenalty, seasonRenewNote } from './productions';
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
  s.series.find((x) => !x.stopped && x.kind === kind && PRODUCTION_COMPANIES.find((c) => c.id === x.companyId)!.tier === tier)!;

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

  it('a running season says the next one is signed once it ends (#755)', () => {
    const s = company();
    const series = aSeries(s, 'small');
    const signed = ok(signSeason(s, series.id));
    const deal = signed.seasonDeals[0]!;
    expect(seasonRenewNote(signed, deal)).toMatch(new RegExp(`can sign season ${deal.season + 1} once`));
    expect(seasonRenewNote(signed, deal)).toMatch(/once this one ends on .*an airing/);
    expect(seasonRenewNote(signed, { ...deal, season: PRODUCTION.maxSeasons })).toBe('The last season');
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

describe('ordering a season or a custom show (#695)', () => {
  /** A company with a stopped series of a small company, ready to be ordered. */
  const stoppedOne = () => {
    const s = company();
    const series = aSeries(s, 'small');
    series.stopped = true;
    return { s, series };
  };
  const smallCompany = () => PRODUCTION_COMPANIES.find((c) => c.tier === 'small' && c.kinds.includes('series'))!;
  const aFlavour = (c: ReturnType<typeof smallCompany>) => showFlavours(c, 'series')[0]!;

  it('a season that ends under 8% stops the series; one at or above brings it back', () => {
    const s = company();
    const series = aSeries(s, 'small');
    const deal = ok(signSeason(s, series.id)).seasonDeals[0]!;
    const low = structuredClone(s);
    low.series.find((x) => x.id === series.id)!.stopped = false;
    deal.aired = 10;
    deal.shareTotal = 10 * (PRODUCTION.order.stopBelow - 0.01);
    finishSeason(low, deal);
    expect(low.series.find((x) => x.id === series.id)!.stopped).toBe(true);
    deal.shareTotal = 10 * PRODUCTION.order.stopBelow;
    finishSeason(low, deal);
    expect(low.series.find((x) => x.id === series.id)!.stopped).toBe(false);
  });

  it('about 15% of the series start stopped, and the names and qualities stay what a seed gave', () => {
    const all = [1, 2, 3, 4, 5].flatMap((seed) => createSeries(seed));
    const share = all.filter((x) => x.stopped).length / all.length;
    expect(share).toBeGreaterThan(0.05);
    expect(share).toBeLessThan(0.3);
    expect(createSeries(1).map((x) => [x.name, x.quality, x.season])).toEqual(createSeries(1).map((x) => [x.name, x.quality, x.season]));
    expect(createSeries(1).map((x) => x.name)).toEqual(createInitialState(1).series.map((x) => x.name));
  });

  it('a stopped series can be ordered, not signed', () => {
    const { s, series } = stoppedOne();
    expect(seasonBlocker(s, series.id)).toMatch(/stopped .* You can order its next season/);
    expect(orderBlocker(s, series.id)).toBeNull();
    const free = aSeries(s, 'medium');
    expect(orderBlocker(s, free.id)).toMatch(/not stopped/);
  });

  it('an ordered season costs the markup, half up front, and is ready after the production time', () => {
    const { s, series } = stoppedOne();
    const normal = proposeSeason(s, series.id);
    const terms = orderSeasonTerms(s, series.id);
    expect(terms.perAiring).toBe(Math.round(normal.perAiring * PRODUCTION.order.seasonMarkup));
    expect(terms.upfront).toBe(Math.round(terms.total * PRODUCTION.order.upfrontShare));
    const before = s.money;
    const ordered = ok(orderSeason(s, series.id));
    expect(ordered.money).toBe(before - terms.upfront);
    const order = ordered.productionOrders[0]!;
    expect(order).toMatchObject({ seriesId: series.id, season: series.season + 1, perAiring: terms.perAiring, readyDay: s.day + PRODUCTION.order.seasonDays });
    expect(orderBlocker(ordered, series.id)).toMatch(/in production/);
    expect(seasonBlocker(ordered, series.id)).toMatch(/in production/);
  });

  it('an order in production takes a place in the library', () => {
    const { s, series } = stoppedOne();
    const used = libraryUsed(s);
    expect(libraryUsed(ok(orderSeason(s, series.id)))).toBe(used + 1);
  });

  it('is delivered on its ready day as a season deal, and the series starts again', () => {
    const { s, series } = stoppedOne();
    const ordered = ok(orderSeason(s, series.id));
    const order = ordered.productionOrders[0]!;
    ordered.day = order.readyDay - 1;
    deliverOrders(ordered);
    expect(ordered.productionOrders).toHaveLength(1);
    ordered.day = order.readyDay;
    deliverOrders(ordered);
    expect(ordered.productionOrders).toHaveLength(0);
    expect(ordered.seasonDeals).toHaveLength(1);
    expect(ordered.seasonDeals[0]).toMatchObject({ seriesId: series.id, season: order.season, perAiring: order.perAiring, startDay: order.readyDay });
    // With a server rack it is in the library at once.
    expect(ordered.library.map((t) => t.name)).toContain(`${series.name}, season ${order.season}`);
    expect(ordered.messages[ordered.messages.length - 1]!.text).toMatch(/is ready/);
  });

  it('comes by van without a server rack', () => {
    const { s, series } = stoppedOne();
    const ordered = ok(orderSeason(s, series.id));
    for (const room of ordered.rooms) if (room.type === 'library') room.furniture = room.furniture.filter((f) => f.type !== 'serverRack');
    ordered.day = ordered.productionOrders[0]!.readyDay;
    deliverOrders(ordered);
    expect(ordered.library.some((t) => t.seriesId === series.id)).toBe(false);
    expect(ordered.merch.deliveries.titles.some((l) => l.titles.some((t) => t.seriesId === series.id))).toBe(true);
  });

  it('cancelling frees the place and keeps the upfront fee', () => {
    const { s, series } = stoppedOne();
    const ordered = ok(orderSeason(s, series.id));
    const money = ordered.money;
    const cancelled = ok(cancelOrder(ordered, ordered.productionOrders[0]!.id));
    expect(cancelled.productionOrders).toHaveLength(0);
    expect(cancelled.money).toBe(money);
    expect(libraryUsed(cancelled)).toBe(libraryUsed(ordered) - 1);
    expect(cancelled.messages[cancelled.messages.length - 1]!.text).toMatch(/not refunded/);
  });

  it('a custom show costs the tier price at the markup with no popularity or season term', () => {
    const s = company();
    const c = smallCompany();
    const terms = orderShowTerms(s, c.id, 'series', 26);
    const flat = (episodes: number) => orderShowTerms(s, c.id, 'series', episodes);
    expect(terms.perAiring).toBeGreaterThanOrEqual(Math.round(PRODUCTION.pricePerEpisode.small * PRODUCTION.order.customMarkup * 0.5));
    expect(flat(52).perAiring).toBe(flat(13).perAiring);
    expect(flat(52).total).toBe(flat(13).total * 4);
    expect(terms.upfront).toBe(Math.round(terms.total * PRODUCTION.order.upfrontShare));
    expect(terms.days).toBe(PRODUCTION.order.showDays);
    const cartoons = PRODUCTION_COMPANIES.find((x) => x.kinds.includes('cartoons') && x.tier === 'small');
    if (cartoons) expect(orderShowTerms(s, cartoons.id, 'cartoons', 26).perAiring).toBeLessThan(terms.perAiring);
  });

  it('refuses a kind, flavour or episode count the company does not offer', () => {
    const s = company();
    const c = smallCompany();
    expect(orderShowBlocker(s, c.id, 'series', aFlavour(c), 26)).toBeNull();
    expect(orderShowBlocker(s, c.id, 'series', aFlavour(c), 20)).toMatch(/episode counts/);
    expect(orderShowBlocker(s, c.id, 'series', 'preschool', 26)).toMatch(/makes no/);
    expect(orderShowBlocker(s, 'nobody', 'series', aFlavour(c), 26)).toMatch(/doesn’t exist/);
    s.money = 0;
    expect(orderShowBlocker(s, c.id, 'series', aFlavour(c), 26)).toMatch(/Not enough money/);
  });

  it('a custom show is delivered as season 1 of a new series that is yours alone', () => {
    const s = company();
    const c = smallCompany();
    const flavour = aFlavour(c);
    const count = s.series.length;
    const ordered = ok(orderShow(s, c.id, 'series', flavour, 13));
    const order = ordered.productionOrders[0]!;
    expect(order.seriesId).toBeUndefined();
    expect(order.readyDay).toBe(s.day + PRODUCTION.order.showDays);
    expect(order.quality).toBeGreaterThanOrEqual(c.quality[0]);
    expect(order.quality).toBeLessThanOrEqual(c.quality[1]);
    // The name and quality come from a hash of the order: the same order draws the same show.
    expect(ok(orderShow(s, c.id, 'series', flavour, 13)).productionOrders[0]).toMatchObject({ name: order.name, quality: order.quality });
    ordered.day = order.readyDay;
    deliverOrders(ordered);
    expect(ordered.series).toHaveLength(count + 1);
    const series = ordered.series[count]!;
    expect(series).toMatchObject({ name: order.name, orderedBy: 'player', flavour });
    expect(ordered.seasonDeals[0]).toMatchObject({ seriesId: series.id, season: 1, episodes: 13 });
    expect(ordered.library[ordered.library.length - 1]).toMatchObject({ name: `${order.name}, season 1`, newEpisodes: 13 });
    // Only the one who ordered it can sign its later seasons.
    const later = { ...ordered, seasonDeals: [], series: ordered.series.map((x) => (x.id === series.id ? { ...x, season: 1 } : x)) };
    expect(seasonBlocker(later, series.id)).toBeNull();
    later.series.find((x) => x.id === series.id)!.orderedBy = 'rival';
    expect(seasonBlocker(later, series.id)).toMatch(/made for someone else/);
    expect(orderBlocker(later, series.id)).toMatch(/made for someone else/);
  });

  it('is saved while in production, and a game of the version before loads', () => {
    const { s, series } = stoppedOne();
    const ordered = ok(orderSeason(s, series.id));
    expect(fromSaveFile(toSaveFile(ordered, 0)).state.productionOrders).toEqual(ordered.productionOrders);
    const old = structuredClone(toSaveFile(s, 0)) as unknown as { version: number; state: Record<string, unknown> };
    old.version = 146;
    delete old.state.productionOrders;
    for (const x of old.state.series as { stopped?: boolean }[]) delete x.stopped;
    const { state } = fromSaveFile(old);
    expect(state.productionOrders).toEqual([]);
    expect(state.series.filter((x) => x.stopped).map((x) => x.id)).toEqual(createSeries(s.seed).filter((x) => x.stopped).map((x) => x.id));
  });
});

describe('companies come and go (#696)', () => {
  const firstOfMonth = (year: number, month: number) => toDay(year, month, 1);
  /** A game past the grace period, with a small company that makes the kind put up for sale. */
  const forSale = (kind: 'series' | 'cartoons' = 'series') => {
    const s = company();
    s.day = firstOfMonth(1972, 3);
    const c = s.companies.find((x) => x.tier === 'small' && x.kinds.includes(kind))!;
    c.status = 'forSale';
    c.forSaleUntil = s.day + PRODUCTION.turnover.forSaleDays;
    c.price = companyPrice(s, c);
    return { s, c };
  };
  /** Fills the library with titles until `room` places are left. */
  const fill = (s: GameState, room: number) => {
    s.library = s.library.filter((t) => !t.id.startsWith('fill'));
    const free = libraryCapacity(s) - libraryUsed(s);
    for (let i = 0; i < free - room; i++) s.library.push({ id: `fill${i}`, name: 'Filler', genre: 'movies', quality: 0.5, airingsLeft: 10, freshness: 1, fee: 0, perAiring: 0 });
  };

  it('a new game has the fifteen companies open, and getCompany reads them', () => {
    const s = createInitialState(3);
    expect(s.companies).toHaveLength(15);
    expect(s.companies.every((c) => c.status === 'open')).toBe(true);
    expect(getCompany(s, 'netflicks').name).toBe('Netflicks');
    expect(() => getCompany(s, 'nobody')).toThrow();
  });

  it('turnover is the same for the same seed and day', () => {
    const a = company();
    a.day = firstOfMonth(1975, 6);
    const b = structuredClone(a);
    for (let i = 0; i < 40; i++) {
      a.day += 30;
      b.day += 30;
      runCompanyTurnover(a);
      runCompanyTurnover(b);
    }
    expect(a.companies).toEqual(b.companies);
    expect(a.series).toEqual(b.series);
  });

  it('nothing fails in the grace period; over the years companies fail and open, and a maker of each kind stays', () => {
    const s = company();
    s.day = 0;
    for (let i = 0; i < PRODUCTION.turnover.graceMonths - 1; i++) {
      s.day += 30;
      runCompanyTurnover(s);
    }
    expect(s.companies.filter((c) => c.status === 'forSale')).toHaveLength(0);
    for (let i = 0; i < 12 * 40; i++) {
      s.day += 30;
      runCompanyTurnover(s);
      const open = s.companies.filter((c) => c.status === 'open');
      expect(open.some((c) => c.kinds.includes('series'))).toBe(true);
      expect(open.some((c) => c.kinds.includes('cartoons'))).toBe(true);
    }
    expect(s.companies.some((c) => c.status === 'closed')).toBe(true);
    expect(s.companies.length).toBeGreaterThan(15);
    expect(new Set(s.series.map((x) => x.id)).size).toBe(s.series.length);
  });

  it('a sale that runs out closes the company, and its orders are refunded', () => {
    const { s, c } = forSale();
    const series = s.series.find((x) => x.companyId === c.id)!;
    series.stopped = true;
    c.status = 'open';
    const ordered = ok(orderSeason(s, series.id));
    const paid = ordered.productionOrders[0]!.upfront;
    const money = ordered.money;
    const co = ordered.companies.find((x) => x.id === c.id)!;
    co.status = 'forSale';
    co.forSaleUntil = ordered.day;
    runCompanyTurnover(ordered);
    expect(co.status).toBe('closed');
    expect(ordered.productionOrders).toHaveLength(0);
    expect(ordered.money).toBe(money + paid);
    expect(ordered.headlines.some((h) => h.text === `${c.name} closes its doors.`)).toBe(true);
    expect(ordered.messages.some((m) => m.text.includes('has closed') && m.text.includes('cancelled'))).toBe(true);
  });

  it('a newcomer opens below the minimum, small or medium, with series at season 1', () => {
    const s = company();
    s.day = firstOfMonth(1980, 1);
    for (const c of s.companies.slice(0, 5)) c.status = 'closed';
    const before = s.companies.length;
    runCompanyTurnover(s);
    const fresh = s.companies[before]!;
    expect(s.companies).toHaveLength(before + 1);
    expect(fresh).toMatchObject({ status: 'open', opened: s.day });
    expect(['small', 'medium']).toContain(fresh.tier);
    const own = s.series.filter((x) => x.companyId === fresh.id);
    expect(own).toHaveLength(PRODUCTION.seriesPerCompany[fresh.tier]);
    expect(own.every((x) => x.season === 1)).toBe(true);
    expect(s.headlines.some((h) => h.text.startsWith(`${fresh.name} opens`))).toBe(true);
  });

  it('a company for sale has a price and a library of one title for each season', () => {
    const { s, c } = forSale();
    const own = s.series.filter((x) => x.companyId === c.id);
    const seasons = own.reduce((n, x) => n + x.season, 0);
    expect(libraryTitleCount(s, c)).toBe(seasons);
    expect(libraryAirings(s, c)).toBe(seasons * PRODUCTION.episodesPerSeason);
    const listed = own.reduce((n, x) => n + x.season * PRODUCTION.episodesPerSeason * PRODUCTION.pricePerEpisode.small * (x.kind === 'cartoons' ? PRODUCTION.cartoons : 1), 0);
    expect(Math.abs(companyPrice(s, c) - listed * PRODUCTION.turnover.buyShare)).toBeLessThan(1_000);
  });

  it('buying pays the price, closes the company and puts its seasons in the library as free reruns', () => {
    const { s, c } = forSale();
    const used = libraryUsed(s);
    const money = s.money;
    const bought = ok(buyCompany(s, c.id));
    const titles = libraryTitleCount(s, c);
    expect(bought.money).toBe(money - c.price!);
    expect(bought.companies.find((x) => x.id === c.id)).toMatchObject({ status: 'closed', boughtBy: 'player' });
    expect(libraryUsed(bought)).toBe(used + titles);
    const added = bought.library.filter((t) => t.seriesId !== undefined && s.series.find((x) => x.id === t.seriesId)!.companyId === c.id);
    expect(added).toHaveLength(titles);
    for (const t of added) expect(t).toMatchObject({ perAiring: 0, fee: 0, airingsLeft: PRODUCTION.episodesPerSeason });
    for (const t of added) expect(t.dealId).toBeUndefined();
    expect(bought.headlines.some((h) => h.text.includes(`buys ${c.name}`))).toBe(true);
    expect(buyBlocker(bought, c.id)).toMatch(/not for sale/);
  });

  it('is refused when the library lacks room or the money, or the company is not for sale', () => {
    const { s, c } = forSale();
    const titles = libraryTitleCount(s, c);
    fill(s, titles - 1);
    expect(buyBlocker(s, c.id)).toBe(`Your library has room for ${titles - 1} of its ${titles} titles.`);
    expect(buyCompany(s, c.id).ok).toBe(false);
    fill(s, titles);
    expect(buyBlocker(s, c.id)).toBeNull();
    s.money = 0;
    expect(buyBlocker(s, c.id)).toMatch(/Not enough money/);
    s.money = 50_000_000;
    s.day = c.forSaleUntil! + 1;
    expect(buyBlocker(s, c.id)).toMatch(/not for sale/);
    expect(buyBlocker(s, s.companies.find((x) => x.status === 'open')!.id)).toMatch(/not for sale/);
  });

  it('a company for sale or closed signs and takes nothing new', () => {
    const { s, c } = forSale('series');
    const series = s.series.find((x) => x.companyId === c.id && x.kind === 'series')!;
    expect(seasonBlocker(s, series.id)).toBe(`${c.name} is going under: it signs nothing new.`);
    series.stopped = true;
    expect(orderBlocker(s, series.id)).toMatch(/going under/);
    expect(orderShowBlocker(s, c.id, 'series', showFlavours(c, 'series')[0]!, 13)).toMatch(/going under/);
    c.status = 'closed';
    expect(seasonBlocker(s, series.id)).toBe(`${c.name} has closed.`);
    expect(orderShowBlocker(s, c.id, 'series', showFlavours(c, 'series')[0]!, 13)).toBe(`${c.name} has closed.`);
  });

  it('a season under a deal runs to its end when the company closes', () => {
    const s = company();
    const series = aSeries(s, 'small');
    const signed = ok(signSeason(s, series.id));
    const deal = signed.seasonDeals[0]!;
    const co = signed.companies.find((x) => x.id === series.companyId)!;
    co.status = 'forSale';
    co.forSaleUntil = 0;
    signed.day = firstOfMonth(1975, 1);
    runCompanyTurnover(signed);
    expect(co.status).toBe('closed');
    expect(signed.seasonDeals).toHaveLength(1);
    expect(signed.library.some((t) => t.dealId === deal.id)).toBe(true);
    expect(signed.messages.some((m) => m.text.includes('to the end'))).toBe(true);
  });

  it('is saved, and an older save gets the fifteen companies open', () => {
    const { s } = forSale();
    expect(fromSaveFile(toSaveFile(s, 0)).state.companies).toEqual(s.companies);
    const old = structuredClone(toSaveFile(s, 0)) as unknown as { version: number; state: Record<string, unknown> };
    old.version = 147;
    delete old.state.companies;
    const { state } = fromSaveFile(old);
    expect(state.companies).toEqual(PRODUCTION_COMPANIES);
    expect(state.series).toEqual(s.series);
  });
});
