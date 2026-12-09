// The content market: licensed TV titles (movies, series, …) and sports rights.
// Titles live in the library; a licensed program airs the best available title
// of its genre each day.

import { CONTENT, isRecorded, RECORDS, ROYALTIES, SPORTS_RIGHTS, START_YEAR } from '../config/balance';
import { toCalendarDate } from './calendar';
import { GENRES, getGenre, type GenreId } from '../config/genres';
import { TITLES_PER_RACK, TITLES_PER_SHELF } from '../config/office';
import { getFilmStudio } from '../config/filmStudios';
import { SPORTS_LEAGUES, TITLE_NAMES } from '../config/names';
import { SLOTS, TUNED_IN } from '../config/world';
import { Rng } from './rng';
import { inGrace, isFurnished } from './office';
import { genreAvailable, techMultiplier } from './tech';
import { addMessage, newId, PLAYER, type Furniture, type GameState, type Id, type RightsOffer, type Title, type TitleOffer } from './state';

export const isLicensed = (genre: GenreId) => getGenre(genre).kind === 'licensed';

export type ShowSource = 'live' | 'inHouse' | 'external';
export type TitleSource = 'bought' | 'studio' | 'season' | 'ordered';

/** Where a show comes from (0.25.0, #678): a licensed genre is external, one made in advance is in-house, every other produced show is live. */
export const showSource = (show: { genre: GenreId }): ShowSource => (isLicensed(show.genre) ? 'external' : isRecorded(show.genre) ? 'inHouse' : 'live');

/** Where a library title came from: bought on the market, a studio contract, a season deal, or a show ordered by the player. */
export function titleSource(state: Pick<GameState, 'series'>, title: Pick<Title, 'dealId' | 'seriesId'>): TitleSource {
  if (!title.seriesId) return title.dealId ? 'studio' : 'bought';
  return state.series.find((s) => s.id === title.seriesId)?.orderedBy === PLAYER ? 'ordered' : 'season';
}

/** A licensed title's quality on air, after library technology. */
export const titleQuality = (state: GameState, quality: number) => Math.min(1, quality * techMultiplier(state, 'licensedQuality'));

/** Titles one piece of a library holds: a shelf, or a server rack by its tier. */
const titlesHeld = (f: Furniture) => (f.type === 'shelving' ? TITLES_PER_SHELF : f.type === 'serverRack' ? (TITLES_PER_RACK[Math.min(f.tier, TITLES_PER_RACK.length) - 1] ?? 0) : 0);

/** Titles the player's libraries can hold. */
export function libraryCapacity(state: GameState): number {
  return state.rooms
    .filter((r) => r.type === 'library')
    .reduce((n, r) => n + r.furniture.reduce((titles, f) => titles + titlesHeld(f), 0), 0);
}

/** Whether a genre's shows play records, so that they need a collection in the library (0.18.0). */
export const playsRecords = (genre: GenreId) => ROYALTIES.genres.includes(genre);

/** The genre whose record collection a show of this genre plays, or null if it plays none: a hit list plays the Top 40 records (0.25.0, #585). */
export const recordsOf = (genre: GenreId): GenreId | null => ROYALTIES.plays[genre] ?? (playsRecords(genre) ? genre : null);

/** Whether the library holds the record collection of a genre. */
export const hasRecords = (state: GameState, genre: GenreId) => state.records.includes(genre);

/** Titles of studio contracts on their way: on the van or in the post room (0.25.0, #685). They take their places already. */
export const titlesOnTheWay = (state: Pick<GameState, 'merch'>) => state.merch.deliveries.titles.reduce((n, l) => n + l.titles.length, 0);

/** Places in the library taken: the titles, those on their way, and a shelf's worth for each record collection. */
export const libraryUsed = (state: GameState) => state.library.length + titlesOnTheWay(state) + state.productionOrders.length + state.records.length * RECORDS.libraryUnits;

/** Why a record collection can't be bought today, or null if it can. */
export function recordsBlocker(state: GameState, genre: GenreId): string | null {
  if (!playsRecords(genre)) return 'That genre plays no records.';
  if (!genreAvailable(state, genre)) return 'That music is not on the air yet.';
  if (hasRecords(state, genre)) return `You already hold the ${getGenre(genre).name} records.`;
  if (libraryCapacity(state) === 0) return 'Set up a library with shelving on the Office screen first.';
  if (libraryUsed(state) + RECORDS.libraryUnits > libraryCapacity(state)) return 'Your library is full. Add shelving or let titles run out.';
  return null;
}

/** Whether the company has a post room with its sorting case: where the titles come in (0.17.0). */
export const hasPostRoom = (state: GameState) => state.rooms.some((r) => r.type === 'postRoom' && isFurnished(r));

/** Whether any library holds a server rack: titles that come over the wire need no post room. */
export const hasServerRack = (state: GameState) => state.rooms.some((r) => r.type === 'library' && r.furniture.some((f) => f.type === 'serverRack'));

/**
 * Whether the lack of a post room stands in the way of a library and of
 * buying titles: until the first server rack, titles come by post. A game
 * from before 0.17.0 that has a library gets time for it (`GameState.grace`).
 */
export const postRoomNeeded = (state: GameState) => !hasServerRack(state) && !hasPostRoom(state) && !inGrace(state, 'postRoom');

/** The lowest quality a new title can have in a year (#437): it rises with the era. */
export const marketQualityFloor = (year: number) => Math.min(CONTENT.era.maxMin, CONTENT.quality.min + CONTENT.era.perYear * Math.max(0, year - START_YEAR));

export function titlePrice(genre: GenreId, quality: number, airings: number): number {
  const perAiring = CONTENT.pricePerAiring[genre] ?? 0;
  return Math.round((perAiring * airings * quality ** 1.5) / 500) * 500;
}

export function titleName(rng: Rng, genre: GenreId, taken: Set<string>): string {
  const pool = TITLE_NAMES[genre];
  if (!pool) return getGenre(genre).name;
  for (let i = 0; i < 20; i++) {
    const name = `${rng.pick(pool.first)} ${rng.pick(pool.second)}`;
    if (!taken.has(name)) return name;
  }
  return `${rng.pick(pool.first)} ${rng.pick(pool.second)} ${rng.int(2, 9)}`;
}

/** Mixed into the state of the game's chance to start the stream of the cartoons on the market. */
const CARTOON_STREAM = 0x5eed_0016;
/** The same for the films for adults (0.19.0): the studios' films draw them from it (0.25.0, #683). */
export const ADULT_STREAM = 0x5eed_0019;

/** Monthly: a fresh selection of titles and sports rights. Unsold offers are gone. */
export function refreshMarket(draft: GameState, main: Rng): void {
  const taken = new Set([...draft.library.map((t) => t.name)]);
  const titles: TitleOffer[] = [];
  // Cartoons (0.16.0) come from a stream of chance of their own, so the rest of the market is what it was.
  const side = new Rng((main.state ^ CARTOON_STREAM) >>> 0);
  const floor = marketQualityFloor(toCalendarDate(draft.day).year);
  for (const genre of GENRES.filter((g) => g.kind === 'licensed' && genreAvailable(draft, g.id))) {
    const count = CONTENT.titlesPerMonth[genre.id] ?? 0;
    const [minAirings, maxAirings] = CONTENT.airings[genre.id] ?? [5, 10];
    const rng = genre.id === 'cartoons' ? side : main;
    for (let i = 0; i < count; i++) {
      const isTeleshopping = genre.id === 'teleshopping';
      // The era lifts the range (#437); the price keeps to the draw without the lift.
      const draw = rng.next();
      const quality = isTeleshopping ? CONTENT.teleshopping.maxQuality * (0.6 + 0.4 * draw) : CONTENT.quality.min + draw * (CONTENT.quality.max - CONTENT.quality.min);
      const lifted = isTeleshopping ? quality : floor + draw * (CONTENT.quality.max - floor);
      const airings = rng.int(minAirings, maxAirings);
      const name = titleName(rng, genre.id, taken);
      taken.add(name);
      // Films and documentaries come from the film studios' contracts (0.25.0, #683), no longer from the market. They are still drawn (and take an id) and thrown away, so that the rest of a seeded game is what it was.
      const id = newId(draft, 't');
      // Series and cartoons come from the production companies' season deals (0.25.0, #693): drawn and thrown away in the same way.
      if (CONTENT.studioGenres.includes(genre.id) || CONTENT.seasonGenres.includes(genre.id)) continue;
      const { min, max } = CONTENT.teleshopping.feePerAiring;
      titles.push({
        id,
        name,
        genre: genre.id,
        quality: Math.round(lifted * 100) / 100,
        airings,
        price: titlePrice(genre.id, quality, airings),
        fee: isTeleshopping ? Math.round(rng.int(min, max) / 50) * 50 : 0,
      });
    }
  }

  const rights: RightsOffer[] = [];
  const leagues = SPORTS_LEAGUES.filter((l) => !draft.sportsRights.some((r) => r.name === l));
  for (let i = 0; i < SPORTS_RIGHTS.offersPerMonth && leagues.length > 0; i++) {
    const name = leagues.splice(main.int(0, leagues.length - 1), 1)[0]!;
    const prestige = Math.round((SPORTS_RIGHTS.prestige.min + main.next() * (SPORTS_RIGHTS.prestige.max - SPORTS_RIGHTS.prestige.min)) * 100) / 100;
    const months = main.pick(SPORTS_RIGHTS.months);
    rights.push({
      id: newId(draft, 'sr'),
      name,
      prestige,
      months,
      price: Math.round((SPORTS_RIGHTS.pricePerMonth * months * prestige ** 2) / 1000) * 1000,
    });
  }
  draft.market = { titles, rights };
}

/** Best sports rights the player holds today, or null. */
export function activeRights(state: GameState): { name: string; prestige: number } | null {
  return state.sportsRights.filter((r) => r.endDay > state.day).sort((a, b) => b.prestige - a.prestige)[0] ?? null;
}

/** The first slot a film for adults may air in (0.19.0; see REGULATOR in config/balance.ts). */
export const ADULT_FROM = SLOTS.indexOf('lateNight');

/** Whether a title may air in a slot: a film for adults, not before late night. */
export const mayAir = (title: Pick<Title, 'adult'>, slot: number) => !title.adult || slot >= ADULT_FROM;

/** Whether a title can air: one under a studio contract always can (0.25.0, #683), any other while it has airings left. */
export const canAir = (title: Pick<Title, 'airingsLeft' | 'dealId'>) => title.dealId !== undefined || title.airingsLeft > 0;

/** Slot indexes from most to fewest TV viewers, so the best titles go to the biggest slots. */
const SLOTS_BY_VIEWERS = SLOTS.map((_, i) => i).sort(
  (a, b) =>
    Object.values(TUNED_IN.tv).reduce((sum, row) => sum + (row[b] ?? 0), 0) -
    Object.values(TUNED_IN.tv).reduce((sum, row) => sum + (row[a] ?? 0), 0),
);

/**
 * Which title each licensed program airs today: the freshest-best title of its
 * genre that still has airings and isn't already used elsewhere today.
 * Returns a map from `${channelId}:${slot}` to the title.
 */
export function pickTitles(state: GameState): Map<string, Title> {
  const picks = new Map<string, Title>();
  if (libraryCapacity(state) === 0) return picks;
  const used = new Set<Id>();
  const score = (t: Title) => t.quality * t.freshness;
  for (const slot of SLOTS_BY_VIEWERS) {
    for (const channel of state.channels) {
      const show = state.shows.find((s) => s.id === channel.schedule[slot]);
      if (!show || !isLicensed(show.genre)) continue;
      const fits = state.library.filter((t) => t.genre === show.genre && canAir(t) && !used.has(t.id));
      // A film for adults stays out of the slots before late night; only when nothing else is left does it air anyway, and the authority hears of it (0.19.0).
      const title = (fits.some((t) => mayAir(t, slot)) ? fits.filter((t) => mayAir(t, slot)) : fits).sort((a, b) => score(b) - score(a))[0];
      if (!title) continue;
      used.add(title.id);
      picks.set(`${channel.id}:${slot}`, title);
    }
  }
  return picks;
}

/** Daily: titles that aired lose freshness and an airing; the rest recover. Used-up titles leave the library. */
export function updateLibrary(draft: GameState, airedTitleIds: Set<Id>): void {
  for (const title of draft.library) {
    if (airedTitleIds.has(title.id)) {
      if (title.dealId === undefined) title.airingsLeft -= 1;
      // A new episode of a season (0.25.0, #693) is fresh: it keeps the title's freshness. Reruns then lose it as any title does.
      if (title.newEpisodes !== undefined && title.newEpisodes > 0) title.newEpisodes -= 1;
      else title.freshness = Math.max(CONTENT.minFreshness, title.freshness * CONTENT.freshnessPerAiring);
    } else {
      title.freshness = Math.min(1, title.freshness + CONTENT.freshnessRecovery);
    }
  }
  // A studio contract that has ended takes its titles with it (0.25.0, #683), as sports rights run out.
  // A rival's contract ends without a message (#686).
  for (const deal of draft.studioDeals.filter((d) => d.ownerId === PLAYER && d.endDay <= draft.day + 1)) {
    const studio = getFilmStudio(deal.studioId);
    addMessage(draft, 'warning', `Your contract with ${studio.name} has ended: its ${deal.titles} titles leave the library.`, undefined, undefined, 'production');
    // A channel manager signs it again, if you let them (#679).
    if (draft.automation.contentDeals) draft.automation.ended.push({ kind: 'studio', studioId: deal.studioId, titles: deal.titles, months: deal.months });
  }
  const ended = new Set(draft.studioDeals.filter((d) => d.endDay <= draft.day + 1).map((d) => d.id));
  if (ended.size > 0) {
    draft.library = draft.library.filter((t) => t.dealId === undefined || !ended.has(t.dealId));
    draft.merch.deliveries.titles = draft.merch.deliveries.titles.filter((l) => !ended.has(l.dealId));
    draft.studioDeals = draft.studioDeals.filter((d) => !ended.has(d.id));
  }
  const finished = draft.library.filter((t) => t.dealId === undefined && t.airingsLeft <= 0);
  if (finished.length > 0) {
    const names = finished.map((t) => `“${t.name}”`);
    const list = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    addMessage(draft, 'info', `${list} ${names.length === 1 ? 'has' : 'have'} used up ${names.length === 1 ? 'its' : 'their'} airings and ${names.length === 1 ? 'leaves' : 'leave'} the library.`, undefined, undefined, 'production');
  }
  draft.library = draft.library.filter(canAir);

  const expired = draft.sportsRights.filter((r) => r.endDay <= draft.day + 1);
  for (const rights of expired) addMessage(draft, 'warning', `Your ${rights.name} broadcast rights have run out.`, undefined, undefined, 'production');
  draft.sportsRights = draft.sportsRights.filter((r) => r.endDay > draft.day + 1);
}

/** Total airings left in the library per genre (for the UI and the bots). */
export function airingsByGenre(state: GameState): Map<GenreId, number> {
  const totals = new Map<GenreId, number>();
  for (const t of state.library) totals.set(t.genre, (totals.get(t.genre) ?? 0) + t.airingsLeft);
  return totals;
}
