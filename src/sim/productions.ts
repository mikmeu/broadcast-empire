// Production companies (0.25.0, #693): the rules of a season deal. The companies are in config/productionCompanies.ts, the
// numbers in PRODUCTION (config/balance.ts) and the commands in commands/productions.ts.

import { PRODUCTION } from '../config/balance';
import { NEWCOMER_NAMES, NEWCOMER_QUALITY, PRODUCTION_COMPANIES, getCompany, getFlavour, type Flavour, type ProductionCompany, type SeriesKind } from '../config/productionCompanies';
import { formatEuro } from './commands/core';
import { hasServerRack, libraryCapacity, libraryUsed, marketQualityFloor, postRoomNeeded, titleName } from './content';
import { inGrace } from './office';
import { formatDate, toCalendarDate } from './calendar';
import { costFactor } from './difficulty';
import { seedOf } from './legal';
import { Rng } from './rng';
import { genreAvailable, techMultiplier } from './tech';
import { isUnlocked, lockedReason } from './unlocks';
import { PLAYER, addHeadline, addMessage, newId, type DayResult, type GameState, type Id, type SeasonDeal, type Series, type Title } from './state';

export interface SeasonTerms {
  /** The season about to be made. */
  season: number;
  episodes: number;
  /** Each airing, at the deal price. */
  perAiring: number;
  /** Paid when it is signed. */
  upfront: number;
  /** The whole season if every episode airs once: episodes × price per airing. */
  total: number;
}

/** The length of a season, in days. */
export const seasonDays = () => Math.round(PRODUCTION.seasonMonths * PRODUCTION.daysPerMonth);

/**
 * The catalogue of series and cartoons, drawn from a hash of the seed and not from the game's main stream, so that a seeded game is the
 * one it was. Each series starts at a season and a popularity of its own, so that the catalogue has variety from the first day.
 */
export function createSeries(seed: number): Series[] {
  const rng = new Rng(seedOf(`${seed}|series`));
  const taken = new Set<string>();
  const series: Series[] = [];
  for (const company of PRODUCTION_COMPANIES) series.push(...seriesOfCompany(company, rng, taken, PRODUCTION.start.seasons));
  return markStopped(series, seed);
}

/** The series of one company, drawn from `rng` (0.25.0, #696: the code of `createSeries`, for a newcomer too). Each starts at a season from `seasons`. */
function seriesOfCompany(company: ProductionCompany, rng: Rng, taken: Set<string>, seasons: readonly [number, number]): Series[] {
  const series: Series[] = [];
  const count = PRODUCTION.seriesPerCompany[company.tier];
  for (let i = 0; i < count; i++) {
    const kind: SeriesKind = company.kinds.length === 1 ? company.kinds[0]! : i % 3 === 2 ? 'cartoons' : 'series';
    const flavour = rng.pick(flavoursOf(company, kind));
    const name = titleName(rng, kind, taken);
    taken.add(name);
    const [low, high] = company.quality;
    const [fromPop, toPop] = PRODUCTION.start.popularity;
    series.push({
      id: `ser-${company.id}-${i}`,
      companyId: company.id,
      name,
      kind,
      flavour,
      quality: Math.round((low + rng.next() * (high - low)) * 100) / 100,
      season: rng.int(seasons[0], seasons[1]),
      popularity: Math.round((fromPop + rng.next() * (toPop - fromPop)) * 1000) / 1000,
    });
  }
  return series;
}

/** Stops about `startStopped` of the series, by a hash of its own (0.25.0, #695), so the draws above and a seeded game stay as they were. */
export function markStopped(series: Series[], seed: number): Series[] {
  const rng = new Rng(seedOf(`${seed}|stopped`));
  for (const s of series) if (rng.next() < PRODUCTION.order.startStopped) s.stopped = true;
  return series;
}

/** The flavours a company gives to a kind of its series. */
function flavoursOf(company: ProductionCompany, kind: SeriesKind): readonly Flavour[] {
  const own = company.flavours.filter((f) => getFlavour(f).kind === kind);
  return own.length > 0 ? own : company.flavours;
}

export const getSeries = (state: GameState, id: Id): Series | undefined => state.series.find((s) => s.id === id);

/** How much of its appeal a season keeps: all of it up to the peak, then `falloff` less with each season. */
export const seasonAppeal = (season: number) => Math.max(0, 1 - PRODUCTION.falloff * Math.max(0, season - PRODUCTION.peakSeasons));

/** What the last season's popularity does to the price. */
export function popularityMultiplier(popularity: number): number {
  const { reference, weight, floor, cap } = PRODUCTION.popularity;
  return Math.min(cap, Math.max(floor, 1 + (weight * (popularity - reference)) / reference));
}

/** What a company proposes for the next season of a series: the tier price, by the popularity and the season number, after technology and difficulty. */
export function proposeSeason(state: GameState, seriesId: Id): SeasonTerms {
  const series = getSeries(state, seriesId);
  if (!series) throw new Error(`Unknown series: ${seriesId}`);
  return seasonTerms(state, series, series.season + 1, series.popularity);
}

/** What the season after a running one would cost: the same price, with the popularity the running season has drawn so far (0.25.0, #694). */
export function nextSeasonEstimate(state: GameState, deal: SeasonDeal): SeasonTerms {
  const series = getSeries(state, deal.seriesId);
  if (!series) throw new Error(`Unknown series: ${deal.seriesId}`);
  return seasonTerms(state, series, deal.season + 1, drawnPopularity(series, deal));
}

/** The popularity a season has drawn so far: its average share, or what the series had if it has not aired yet. */
const drawnPopularity = (series: Series, deal: SeasonDeal) => (deal.aired > 0 ? deal.shareTotal / deal.aired : series.popularity);

function seasonTerms(state: GameState, series: Series, season: number, popularity: number): SeasonTerms {
  const listed =
    PRODUCTION.pricePerEpisode[getCompany(state, series.companyId).tier] *
    (series.kind === 'cartoons' ? PRODUCTION.cartoons : 1) *
    popularityMultiplier(popularity) *
    (1 + PRODUCTION.perSeason * (season - 1));
  const perAiring = Math.round(listed * techMultiplier(state, 'contentPrice') * costFactor(state));
  const episodes = PRODUCTION.episodesPerSeason;
  const total = perAiring * episodes;
  return { season, episodes, perAiring, upfront: Math.round(total * PRODUCTION.upfrontShare), total };
}

/** Daily: an e-mail 30 days before a season of yours ends (0.25.0, #694). */
export function warnAboutSeasons(draft: GameState): void {
  for (const deal of playerSeasons(draft)) {
    if (seasonDaysLeft(draft, deal) !== PRODUCTION.warnDays) continue;
    const series = getSeries(draft, deal.seriesId);
    if (!series) continue;
    const drew = deal.aired > 0 ? `So far it drew ${Math.round((deal.shareTotal / deal.aired) * 100)}% of the audience: season` : 'Season';
    const next =
      deal.season >= PRODUCTION.maxSeasons
        ? 'It is the last season: the series is over then.'
        : `${drew} ${deal.season + 1} would cost about ${formatEuro(nextSeasonEstimate(draft, deal).perAiring)} an airing. You can sign it once this one has ended.`;
    addMessage(
      draft,
      'warning',
      `${series.name}, season ${deal.season}, ends on ${formatDate(deal.endDay)}. Its episodes then leave the library. ${next}`,
      undefined,
      undefined,
      'production',
    );
  }
}

/** What a running season of yours says about the next one (#755): it can be signed only once this one has ended. */
export function seasonRenewNote(state: GameState, deal: SeasonDeal): string {
  if (deal.season >= PRODUCTION.maxSeasons) return 'The last season';
  const price = formatEuro(nextSeasonEstimate(state, deal).perAiring);
  return `You can sign season ${deal.season + 1} once this one ends on ${formatDate(deal.endDay)}, at about ${price} an airing`;
}

/** The season deal a series is under, if any. */
export const dealOfSeries = (state: GameState, seriesId: Id): SeasonDeal | undefined => state.seasonDeals.find((d) => d.seriesId === seriesId);

/** Why a season can't be signed today, or null if it can. */
export function seasonBlocker(state: GameState, seriesId: Id): string | null {
  const series = getSeries(state, seriesId);
  if (!series) return 'That series doesn’t exist.';
  const company = getCompany(state, series.companyId);
  if (!isUnlocked(state, 'content')) return lockedReason('content');
  const closed = companyBlocker(company);
  if (closed) return closed;
  if (!genreAvailable(state, series.kind)) return `${company.name} makes nothing you can air yet.`;
  if (dealOfSeries(state, seriesId)) return `${series.name} is under a season deal already.`;
  if (inProduction(state, seriesId)) return `${series.name} is in production: its next season is on order.`;
  if (series.season >= PRODUCTION.maxSeasons) return `${series.name} ended after ${PRODUCTION.maxSeasons} seasons.`;
  if (series.orderedBy !== undefined && series.orderedBy !== PLAYER) return `${series.name} was made for someone else.`;
  if (series.stopped) return `${company.name} stopped ${series.name}. You can order its next season.`;
  const room = roomBlocker(state);
  if (room) return room;
  const { upfront } = proposeSeason(state, seriesId);
  if (state.money < upfront) return `Not enough money (${formatEuro(upfront)} up front).`;
  return null;
}

/** What stands in the way of one more title and of paying, for a deal or an order alike: the post room, the library, its room, the bank. */
function roomBlocker(state: GameState): string | null {
  if (postRoomNeeded(state)) return 'The episodes come by post: set up a post room with a sorting case on the Office screen first.';
  const capacity = libraryCapacity(state);
  if (capacity === 0) return 'Set up a library with shelving on the Office screen first.';
  if (libraryUsed(state) + 1 > capacity) return 'Your library has no room for another title. Add shelving or let titles run out.';
  if (state.money < 0) return 'Not while the company is in the red: the companies want to see money in the bank.';
  return null;
}

/** An order for a series' next season that is still in production, if any. */
export const orderOfSeries = (state: GameState, seriesId: Id) => state.productionOrders.find((o) => o.seriesId === seriesId);
const inProduction = (state: GameState, seriesId: Id) => orderOfSeries(state, seriesId) !== undefined;

/** What an order costs and when it is ready. */
export interface OrderTerms extends SeasonTerms {
  /** Days it takes to make. */
  days: number;
}

const orderTerms = (state: GameState, season: number, episodes: number, perAiringListed: number, days: number): OrderTerms => {
  const perAiring = Math.round(perAiringListed * techMultiplier(state, 'contentPrice') * costFactor(state));
  const total = perAiring * episodes;
  return { season, episodes, perAiring, total, upfront: Math.round(total * PRODUCTION.order.upfrontShare), days };
};

/** The next season of a stopped series, ordered: its price at the markup, from the popularity it stopped at. */
export function orderSeasonTerms(state: GameState, seriesId: Id): OrderTerms {
  const series = getSeries(state, seriesId);
  if (!series) throw new Error(`Unknown series: ${seriesId}`);
  // The price proposed is already rounded after technology and difficulty; the markup goes on top of that.
  const base = proposeSeason(state, seriesId);
  const perAiring = Math.round(base.perAiring * PRODUCTION.order.seasonMarkup);
  const total = perAiring * base.episodes;
  return { ...base, perAiring, total, upfront: Math.round(total * PRODUCTION.order.upfrontShare), days: PRODUCTION.order.seasonDays };
}

/** A custom show: the tier price at the markup, with no popularity and no season term. */
export function orderShowTerms(state: GameState, companyId: string, kind: SeriesKind, episodes: number): OrderTerms {
  const listed = PRODUCTION.pricePerEpisode[getCompany(state, companyId).tier] * (kind === 'cartoons' ? PRODUCTION.cartoons : 1) * PRODUCTION.order.customMarkup;
  return orderTerms(state, 1, episodes, listed, PRODUCTION.order.showDays);
}

/** Why the next season of a series can't be ordered today, or null if it can. */
export function orderBlocker(state: GameState, seriesId: Id): string | null {
  const series = getSeries(state, seriesId);
  if (!series) return 'That series doesn’t exist.';
  if (!isUnlocked(state, 'content')) return lockedReason('content');
  const company = getCompany(state, series.companyId);
  const closed = companyBlocker(company);
  if (closed) return closed;
  if (!genreAvailable(state, series.kind)) return `${company.name} makes nothing you can air yet.`;
  if (dealOfSeries(state, seriesId)) return `${series.name} is under a season deal already.`;
  if (inProduction(state, seriesId)) return `${series.name} is in production already.`;
  if (series.season >= PRODUCTION.maxSeasons) return `${series.name} ended after ${PRODUCTION.maxSeasons} seasons.`;
  if (series.orderedBy !== undefined && series.orderedBy !== PLAYER) return `${series.name} was made for someone else.`;
  if (!series.stopped) return `${series.name} is not stopped: you can sign its next season.`;
  const room = roomBlocker(state);
  if (room) return room;
  const { upfront } = orderSeasonTerms(state, seriesId);
  if (state.money < upfront) return `Not enough money (${formatEuro(upfront)} up front).`;
  return null;
}

/** Why a custom show can't be ordered today, or null if it can. */
export function orderShowBlocker(state: GameState, companyId: string, kind: SeriesKind, flavour: Flavour, episodes: number): string | null {
  const company = state.companies.find((c) => c.id === companyId);
  if (!company) return 'That company doesn’t exist.';
  const closed = companyBlocker(company);
  if (closed) return closed;
  if (!company.kinds.includes(kind)) return `${company.name} makes no ${kind}.`;
  if (!flavoursOf(company, kind).includes(flavour)) return `${company.name} makes no ${getFlavour(flavour).name.toLowerCase()} ${kind}.`;
  if (!PRODUCTION.order.episodes.includes(episodes)) return 'Pick one of the episode counts on offer.';
  if (!isUnlocked(state, 'content')) return lockedReason('content');
  if (!genreAvailable(state, kind)) return `${company.name} makes nothing you can air yet.`;
  const room = roomBlocker(state);
  if (room) return room;
  const { upfront } = orderShowTerms(state, companyId, kind, episodes);
  if (state.money < upfront) return `Not enough money (${formatEuro(upfront)} up front).`;
  return null;
}

/** The flavours a company makes for a kind, for the order form. */
export const showFlavours = (company: ProductionCompany, kind: SeriesKind) => flavoursOf(company, kind);

/**
 * Starts a season: the deal, and its title in the library or on its way (the same for a signed season and a delivered order). What is due up
 * front has been paid. With a server rack the episodes come over the wire, and an older game is let off the post room for a time; otherwise
 * they wait for the next morning's van.
 */
export function startSeason(draft: GameState, series: Series, terms: SeasonTerms, ownerId: Id): SeasonDeal {
  const deal: SeasonDeal = {
    id: newId(draft, 'sn'),
    seriesId: series.id,
    ownerId,
    season: terms.season,
    episodes: terms.episodes,
    perAiring: terms.perAiring,
    upfront: terms.upfront,
    startDay: draft.day,
    endDay: draft.day + seasonDays(),
    aired: 0,
    shareTotal: 0,
  };
  draft.seasonDeals.push(deal);
  const title: Title = {
    id: newId(draft, 't'),
    name: seasonTitleName(series, terms.season),
    genre: series.kind,
    quality: seasonQuality(draft, series, terms.season),
    // A season has no airings cap: its days end, not its airings.
    airingsLeft: 0,
    freshness: 1,
    fee: 0,
    perAiring: deal.perAiring,
    dealId: deal.id,
    seriesId: series.id,
    season: terms.season,
    flavour: series.flavour,
    newEpisodes: terms.episodes,
  };
  if (hasServerRack(draft) || inGrace(draft, 'postRoom')) draft.library.push(title);
  else draft.merch.deliveries.titles.push({ dealId: deal.id, titles: [title], signed: draft.day });
  return deal;
}

/** Daily: an order whose time is up is delivered as a season deal; a custom show's series is made now. */
export function deliverOrders(draft: GameState): void {
  const ready = draft.productionOrders.filter((o) => o.readyDay <= draft.day);
  if (ready.length === 0) return;
  draft.productionOrders = draft.productionOrders.filter((o) => !ready.includes(o));
  for (const order of ready) {
    let series = order.seriesId === undefined ? undefined : getSeries(draft, order.seriesId);
    if (!series) {
      series = {
        id: `ser-ord-${order.id}`,
        companyId: order.companyId,
        name: order.name,
        kind: order.kind,
        flavour: order.flavour,
        quality: order.quality,
        season: 0,
        popularity: PRODUCTION.popularity.reference,
        orderedBy: order.ownerId,
      };
      draft.series.push(series);
    }
    const total = order.perAiring * order.episodes;
    startSeason(draft, series, { season: order.season, episodes: order.episodes, perAiring: order.perAiring, upfront: order.upfront, total }, order.ownerId);
    const how = hasServerRack(draft) || inGrace(draft, 'postRoom') ? 'The episodes are in the library.' : 'The episodes come on tomorrow’s van.';
    addMessage(draft, 'info', `${order.name}, season ${order.season}, is ready. ${how}`, undefined, undefined, 'production');
  }
}

/** Days of a season left, counting today. */
export const seasonDaysLeft = (state: GameState, deal: SeasonDeal) => Math.max(0, deal.endDay - state.day);

/** What it costs to end a season today: half of the rest, the episodes × the price per airing over the days left of its length. */
export function seasonPenalty(state: GameState, deal: SeasonDeal): number {
  const length = Math.max(1, deal.endDay - deal.startDay);
  const rest = deal.episodes * deal.perAiring * (seasonDaysLeft(state, deal) / length);
  return Math.round(rest * PRODUCTION.endShare);
}

/** The player's season deals. */
export const playerSeasons = (state: GameState) => state.seasonDeals.filter((d) => d.ownerId === PLAYER);

/** The day a deal of either kind ends: a film studio's contract or a season (0.25.0, #693). */
export const dealEndDay = (state: GameState, dealId: Id): number | undefined => state.studioDeals.find((d) => d.id === dealId)?.endDay ?? state.seasonDeals.find((d) => d.id === dealId)?.endDay;

/** The quality a season's title has: the series' quality after the lowest of the year, times the season's appeal. */
export function seasonQuality(state: GameState, series: Series, season: number): number {
  const floor = marketQualityFloor(toCalendarDate(state.day).year);
  return Math.round(Math.max(series.quality, floor) * seasonAppeal(season) * 100) / 100;
}

/** The name of a season's title. */
export const seasonTitleName = (series: Series, season: number) => `${series.name}, season ${season}`;

/** Daily: each slot of yours that aired a season's title adds its share of the audience to the deal. Call it before `closeSeasons`. */
export function recordSeasonAirings(draft: GameState, result: DayResult): void {
  if (draft.seasonDeals.length === 0) return;
  for (const channel of result.channels) {
    for (const slot of channel.slots) {
      if (!slot.titleId) continue;
      const title = draft.library.find((t) => t.id === slot.titleId);
      const deal = title?.dealId === undefined ? undefined : draft.seasonDeals.find((d) => d.id === title.dealId);
      if (!deal) continue;
      deal.aired += 1;
      deal.shareTotal += slot.share;
    }
  }
}

/** A season is over: the series moves on, and its popularity is what the airings drew. A season that never aired draws half of what it had. */
export function finishSeason(draft: GameState, deal: SeasonDeal): void {
  const series = getSeries(draft, deal.seriesId);
  if (!series) return;
  series.season = Math.max(series.season, deal.season);
  series.popularity = Math.round((deal.aired > 0 ? deal.shareTotal / deal.aired : series.popularity / 2) * 1000) / 1000;
  // A season under the bottom of the starting range stops the series; one above it brings it back (0.25.0, #695).
  series.stopped = series.popularity < PRODUCTION.order.stopBelow;
}

/** Daily: a season whose days are over closes, and its title leaves the library, as a studio contract's do. */
export function closeSeasons(draft: GameState): void {
  const ended = draft.seasonDeals.filter((d) => d.endDay <= draft.day + 1);
  if (ended.length === 0) return;
  const ids = new Set(ended.map((d) => d.id));
  for (const deal of ended) {
    finishSeason(draft, deal);
    const series = getSeries(draft, deal.seriesId)!;
    if (deal.ownerId !== PLAYER) continue;
    if (draft.automation.contentDeals) draft.automation.ended.push({ kind: 'season', seriesId: deal.seriesId });
    const average = deal.aired > 0 ? ` It drew ${Math.round((deal.shareTotal / deal.aired) * 100)}% of the audience on average.` : '';
    addMessage(
      draft,
      'warning',
      `${series.name}, season ${deal.season}, has ended and leaves the library.${average} You can sign ${deal.season >= PRODUCTION.maxSeasons ? `no more of it: it has run its ${PRODUCTION.maxSeasons} seasons` : series.stopped ? `no more of it: the company stopped it, but you can order season ${deal.season + 1}` : `season ${deal.season + 1} now`}.`,
      undefined,
      undefined,
      'production',
    );
  }
  draft.library = draft.library.filter((t) => t.dealId === undefined || !ids.has(t.dealId));
  draft.merch.deliveries.titles = draft.merch.deliveries.titles.filter((l) => !ids.has(l.dealId));
  draft.seasonDeals = draft.seasonDeals.filter((d) => !ids.has(d.id));
}

// --- Companies come and go (0.25.0, #696) ---

/** Why a company signs and takes nothing new, or null if it is open. */
export function companyBlocker(company: ProductionCompany): string | null {
  if (company.status === 'forSale') return `${company.name} is going under: it signs nothing new.`;
  if (company.status === 'closed') return `${company.name} has closed.`;
  return null;
}

/** The series of a company whose seasons come into your library if you buy it: those it made for itself, not the shows made for someone. */
const archiveOf = (state: GameState, company: ProductionCompany) => state.series.filter((s) => s.companyId === company.id && s.season >= 1 && s.orderedBy === undefined);

/** The titles of a company's library: one for each season its series have made. */
export const libraryTitleCount = (state: GameState, company: ProductionCompany) => archiveOf(state, company).reduce((sum, s) => sum + s.season, 0);

/** The airings of those titles: each season is one run of its episodes, as reruns. */
export const libraryAirings = (state: GameState, company: ProductionCompany) => libraryTitleCount(state, company) * PRODUCTION.episodesPerSeason;

/** What a company for sale costs: a share of what its seasons cost new, after technology and difficulty. */
export function companyPrice(state: GameState, company: ProductionCompany): number {
  const listed = archiveOf(state, company).reduce(
    (sum, s) => sum + s.season * PRODUCTION.episodesPerSeason * PRODUCTION.pricePerEpisode[company.tier] * (s.kind === 'cartoons' ? PRODUCTION.cartoons : 1),
    0,
  );
  return Math.max(500, Math.round((listed * PRODUCTION.turnover.buyShare * techMultiplier(state, 'contentPrice') * costFactor(state)) / 500) * 500);
}

/** The price a company was put up for sale at. */
export const salePrice = (state: GameState, company: ProductionCompany) => company.price ?? companyPrice(state, company);

/** One title for each season a series has made: reruns with no cost per airing. */
export function archiveTitles(draft: GameState, company: ProductionCompany): Title[] {
  const titles: Title[] = [];
  for (const series of archiveOf(draft, company)) {
    for (let season = 1; season <= series.season; season++) {
      titles.push({
        id: newId(draft, 't'),
        name: seasonTitleName(series, season),
        genre: series.kind,
        quality: seasonQuality(draft, series, season),
        airingsLeft: PRODUCTION.episodesPerSeason,
        freshness: 1,
        fee: 0,
        perAiring: 0,
        seriesId: series.id,
        season,
        flavour: series.flavour,
      });
    }
  }
  return titles;
}

/** Why the player can't buy a company today, or null if they can. */
export function buyBlocker(state: GameState, companyId: string): string | null {
  const company = state.companies.find((c) => c.id === companyId);
  if (!company) return 'That company doesn’t exist.';
  if (company.status !== 'forSale' || (company.forSaleUntil ?? 0) < state.day) return `${company.name} is not for sale.`;
  const price = salePrice(state, company);
  if (state.money < price) return `Not enough money (${formatEuro(price)}).`;
  const titles = libraryTitleCount(state, company);
  const room = libraryCapacity(state) - libraryUsed(state);
  if (titles > room) return `Your library has room for ${Math.max(0, room)} of its ${titles} titles.`;
  return null;
}

/** A company closes, or is bought: the orders it had in production are cancelled and what was paid up front is refunded. */
export function closeCompany(draft: GameState, company: ProductionCompany, boughtBy?: Id): void {
  company.status = 'closed';
  company.closedDay = draft.day;
  delete company.forSaleUntil;
  delete company.price;
  if (boughtBy !== undefined) company.boughtBy = boughtBy;
  const orders = draft.productionOrders.filter((o) => o.companyId === company.id);
  draft.productionOrders = draft.productionOrders.filter((o) => o.companyId !== company.id);
  const mine = orders.filter((o) => o.ownerId === PLAYER);
  const refund = mine.reduce((sum, o) => sum + o.upfront, 0);
  if (refund > 0) {
    draft.money += refund;
    draft.ledger.titles -= refund;
  }
  if (boughtBy === PLAYER) return;
  const running = draft.seasonDeals.filter((d) => d.ownerId === PLAYER && getSeries(draft, d.seriesId)?.companyId === company.id);
  if (mine.length === 0 && running.length === 0) return;
  const parts = [
    running.length > 0 ? `Your ${running.length === 1 ? 'season' : `${running.length} seasons`} with it run${running.length === 1 ? 's' : ''} to the end.` : '',
    mine.length > 0 ? `Your ${mine.length === 1 ? 'order' : `${mine.length} orders`} in production ${mine.length === 1 ? 'is' : 'are'} cancelled and ${formatEuro(refund)} paid up front comes back.` : '',
  ].filter(Boolean);
  addMessage(draft, 'warning', `${company.name} has closed. ${parts.join(' ')}`, undefined, undefined, 'production');
}

/** Whether the others still make series and cartoons if this company stops. */
function othersStillMake(state: GameState, company: ProductionCompany): boolean {
  const others = state.companies.filter((c) => c.status === 'open' && c.id !== company.id);
  return (['series', 'cartoons'] as const).every((kind) => others.some((c) => c.kinds.includes(kind)));
}

/** Monthly (the 1st): a sale that has run out closes its company, a company may start failing and a new one may open. Drawn from a hash of the seed and the day. */
export function runCompanyTurnover(draft: GameState): void {
  const T = PRODUCTION.turnover;
  const rng = new Rng(seedOf(`${draft.seed}|companies|${draft.day}`));
  for (const company of draft.companies) {
    if (company.status !== 'forSale' || (company.forSaleUntil ?? 0) > draft.day) continue;
    closeCompany(draft, company);
    addHeadline(draft, `${company.name} closes its doors.`);
  }
  const grace = draft.day < T.graceMonths * PRODUCTION.daysPerMonth;
  for (const company of draft.companies) {
    if (company.status !== 'open') continue;
    const own = draft.series.filter((s) => s.companyId === company.id);
    let chance = T.failChance * (company.tier === 'small' ? T.smallFactor : 1);
    if (own.length > 0 && own.filter((s) => s.stopped).length * 2 >= own.length) chance *= T.stoppedFactor;
    if (rng.next() >= chance || grace || !othersStillMake(draft, company)) continue;
    company.status = 'forSale';
    company.forSaleUntil = draft.day + T.forSaleDays;
    company.price = companyPrice(draft, company);
    addHeadline(draft, `${company.name} is in trouble and up for sale.`);
    if (isUnlocked(draft, 'content')) {
      const titles = libraryTitleCount(draft, company);
      addMessage(
        draft,
        'info',
        `${company.name} is up for sale until ${formatDate(company.forSaleUntil)}. Its library of ${titles} titles (${libraryAirings(draft, company)} airings, no cost per airing) costs ${formatEuro(company.price)}. Buy it on the Content screen.`,
        undefined,
        undefined,
        'production',
      );
    }
  }
  const open = draft.companies.filter((c) => c.status === 'open').length;
  const opens = rng.next() < T.openChance && open < T.maxOpen;
  if (open < T.minOpen || opens) openCompany(draft, rng);
}

/** A newcomer: small (two in three) or medium, with a name nobody has now and series at their first season. */
function openCompany(draft: GameState, rng: Rng): void {
  const used = new Set(draft.companies.filter((c) => c.status !== 'closed').map((c) => c.name));
  const names = NEWCOMER_NAMES.filter((n) => !used.has(n.name));
  if (names.length === 0) return;
  const profile = rng.pick(names);
  const tier = rng.next() < PRODUCTION.turnover.newcomerSmall ? 'small' : 'medium';
  const company: ProductionCompany = { id: newId(draft, 'co'), ...profile, tier, quality: NEWCOMER_QUALITY[tier], status: 'open', opened: draft.day };
  draft.companies.push(company);
  const taken = new Set([...draft.series.map((s) => s.name), ...draft.productionOrders.map((o) => o.name)]);
  draft.series.push(...seriesOfCompany(company, new Rng(seedOf(`${draft.seed}|company|${company.id}`)), taken, [1, 1]));
  const kinds = company.kinds.length === 2 ? 'series and cartoons' : company.kinds[0] === 'cartoons' ? 'cartoons' : 'series';
  addHeadline(draft, `${company.name} opens: a new maker of ${kinds}.`);
}

/** Daily: an e-mail 30 days before a sale ends, if you have the room and the money to buy. */
export function warnAboutSales(draft: GameState): void {
  for (const company of draft.companies) {
    if (company.status !== 'forSale' || (company.forSaleUntil ?? 0) - draft.day !== PRODUCTION.turnover.warnDays) continue;
    if (!isUnlocked(draft, 'content') || buyBlocker(draft, company.id)) continue;
    addMessage(draft, 'info', `${company.name} is still for sale, until ${formatDate(company.forSaleUntil!)}, for ${formatEuro(salePrice(draft, company))}. Then it closes.`, undefined, undefined, 'production', undefined, true);
  }
}
