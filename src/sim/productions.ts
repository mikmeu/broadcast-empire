// Production companies (0.25.0, #693): the rules of a season deal. The companies are in config/productionCompanies.ts, the
// numbers in PRODUCTION (config/balance.ts) and the commands in commands/productions.ts.

import { PRODUCTION } from '../config/balance';
import { PRODUCTION_COMPANIES, getCompany, getFlavour, type Flavour, type ProductionCompany, type SeriesKind } from '../config/productionCompanies';
import { formatEuro } from './commands/core';
import { libraryCapacity, libraryUsed, marketQualityFloor, postRoomNeeded, titleName } from './content';
import { formatDate, toCalendarDate } from './calendar';
import { costFactor } from './difficulty';
import { seedOf } from './legal';
import { Rng } from './rng';
import { genreAvailable, techMultiplier } from './tech';
import { isUnlocked, lockedReason } from './unlocks';
import { PLAYER, addMessage, type DayResult, type GameState, type Id, type SeasonDeal, type Series } from './state';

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
  for (const company of PRODUCTION_COMPANIES) {
    const count = PRODUCTION.seriesPerCompany[company.tier];
    for (let i = 0; i < count; i++) {
      const kind: SeriesKind = company.kinds.length === 1 ? company.kinds[0]! : i % 3 === 2 ? 'cartoons' : 'series';
      const flavours = flavoursOf(company, kind);
      const flavour = rng.pick(flavours);
      const name = titleName(rng, kind, taken);
      taken.add(name);
      const [low, high] = company.quality;
      const [fromSeason, toSeason] = PRODUCTION.start.seasons;
      const [fromPop, toPop] = PRODUCTION.start.popularity;
      series.push({
        id: `ser-${company.id}-${i}`,
        companyId: company.id,
        name,
        kind,
        flavour,
        quality: Math.round((low + rng.next() * (high - low)) * 100) / 100,
        season: rng.int(fromSeason, toSeason),
        popularity: Math.round((fromPop + rng.next() * (toPop - fromPop)) * 1000) / 1000,
      });
    }
  }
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
    PRODUCTION.pricePerEpisode[getCompany(series.companyId).tier] *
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

/** The season deal a series is under, if any. */
export const dealOfSeries = (state: GameState, seriesId: Id): SeasonDeal | undefined => state.seasonDeals.find((d) => d.seriesId === seriesId);

/** Why a season can't be signed today, or null if it can. */
export function seasonBlocker(state: GameState, seriesId: Id): string | null {
  const series = getSeries(state, seriesId);
  if (!series) return 'That series doesn’t exist.';
  const company = getCompany(series.companyId);
  if (!isUnlocked(state, 'content')) return lockedReason('content');
  if (!genreAvailable(state, series.kind)) return `${company.name} makes nothing you can air yet.`;
  if (dealOfSeries(state, seriesId)) return `${series.name} is under a season deal already.`;
  if (series.season >= PRODUCTION.maxSeasons) return `${series.name} ended after ${PRODUCTION.maxSeasons} seasons.`;
  if (postRoomNeeded(state)) return 'The episodes come by post: set up a post room with a sorting case on the Office screen first.';
  const capacity = libraryCapacity(state);
  if (capacity === 0) return 'Set up a library with shelving on the Office screen first.';
  if (libraryUsed(state) + 1 > capacity) return 'Your library has no room for another title. Add shelving or let titles run out.';
  if (state.money < 0) return 'Not while the company is in the red: the companies want to see money in the bank.';
  const { upfront } = proposeSeason(state, seriesId);
  if (state.money < upfront) return `Not enough money (${formatEuro(upfront)} up front).`;
  return null;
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
    const average = deal.aired > 0 ? ` It drew ${Math.round((deal.shareTotal / deal.aired) * 100)}% of the audience on average.` : '';
    addMessage(
      draft,
      'warning',
      `${series.name}, season ${deal.season}, has ended and leaves the library.${average} You can sign ${deal.season >= PRODUCTION.maxSeasons ? `no more of it: it has run its ${PRODUCTION.maxSeasons} seasons` : `season ${deal.season + 1} now`}.`,
      undefined,
      undefined,
      'production',
    );
  }
  draft.library = draft.library.filter((t) => t.dealId === undefined || !ids.has(t.dealId));
  draft.merch.deliveries.titles = draft.merch.deliveries.titles.filter((l) => !ids.has(l.dealId));
  draft.seasonDeals = draft.seasonDeals.filter((d) => !ids.has(d.id));
}
