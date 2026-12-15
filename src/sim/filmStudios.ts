// Film studios (0.25.0, #683): the rules of an exclusive contract. The studios are in config/filmStudios.ts, the numbers in
// FILM_STUDIOS (config/balance.ts) and the commands in commands/filmStudios.ts.

import { FILM_STUDIOS } from '../config/balance';
import { FILM_STUDIO_LIST, type FilmStudio, type StudioGenre, getFilmStudio } from '../config/filmStudios';
import { formatEuro } from './commands/core';
import { formatDate, toCalendarDate, toDay } from './calendar';
import { seedOf } from './legal';
import { libraryCapacity, libraryUsed, postRoomNeeded } from './content';
import { costFactor } from './difficulty';
import { genreAvailable, techMultiplier } from './tech';
import { isUnlocked, lockedReason } from './unlocks';
import { PLAYER, addHeadline, addMessage, type GameState, type Id, type StudioDeal } from './state';

export interface DealTerms {
  /** Each airing, at the contract price. */
  perAiring: number;
  /** Paid when it is signed. */
  upfront: number;
  /** The whole contract if every title airs once: titles × price per airing. */
  total: number;
}

/** The numbers of titles a studio will put in a contract, from the tier's fewest to its catalogue. */
export function titleOptions(studio: FilmStudio): number[] {
  const { min, step } = FILM_STUDIOS.titles;
  const options: number[] = [];
  for (let n = min[studio.tier]; n <= studio.catalogue; n += step) options.push(n);
  return options;
}

/** The lengths of a contract, in days. */
export const monthsToDays = (months: number) => Math.round(months * FILM_STUDIOS.daysPerMonth);

/** The studios that make a genre. */
export const studiosFor = (genre: StudioGenre, studios: readonly FilmStudio[]) => studios.filter((s) => (s.genres as readonly string[]).includes(genre));

/** What the studio proposes for a number of titles: the tier price, less the discount for more titles, after technology and difficulty. */
export function proposeDeal(state: GameState, studioId: string, titles: number): DealTerms {
  const studio = getFilmStudio(studioId);
  const { from, step, perStep, max } = FILM_STUDIOS.discount;
  const discount = Math.min(max, Math.max(0, Math.floor((titles - from) / step)) * perStep);
  const listed = FILM_STUDIOS.pricePerAiring[studio.tier] * (studio.priceFactor ?? 1) * (1 - discount);
  const perAiring = Math.round(listed * techMultiplier(state, 'contentPrice') * costFactor(state));
  const total = perAiring * titles;
  return { perAiring, upfront: Math.round(total * FILM_STUDIOS.upfrontShare), total };
}

/** The contract the player holds with a studio, if any. */
export const dealWith = (state: GameState, studioId: string): StudioDeal | undefined => state.studioDeals.find((d) => d.studioId === studioId);

/** Who holds a contract, by name. */
const holderName = (state: GameState, deal: StudioDeal) => (deal.ownerId === PLAYER ? 'you' : (state.rivals.find((r) => r.id === deal.ownerId)?.name ?? 'a rival'));

/** Why a contract can't be signed today, or null if it can. */
export function dealBlocker(state: GameState, studioId: string, titles: number, months: number): string | null {
  const studio = FILM_STUDIO_LIST.find((s) => s.id === studioId);
  if (!studio) return 'That studio doesn’t exist.';
  if (!isUnlocked(state, 'content')) return lockedReason('content');
  if (!studio.genres.some((g) => genreAvailable(state, g))) return `${studio.name} makes nothing you can air yet.`;
  const held = dealWith(state, studioId);
  if (held) {
    if (held.ownerId === PLAYER) return `${studio.name} is under contract already.`;
    return `${studio.name} is under contract to ${holderName(state, held)} until ${formatDate(held.endDay)}.`;
  }
  if (!FILM_STUDIOS.months.includes(months)) return 'A contract lasts 3, 6 or 12 months.';
  if (!titleOptions(studio).includes(titles)) return `${studio.name} offers ${titleOptions(studio)[0]} to ${studio.catalogue} titles, in tens.`;
  if (postRoomNeeded(state)) return 'The titles come by post: set up a post room with a sorting case on the Office screen first.';
  const capacity = libraryCapacity(state);
  if (capacity === 0) return 'Set up a library with shelving on the Office screen first.';
  if (libraryUsed(state) + titles > capacity) return 'Your library has no room for so many titles. Add shelving or sign for fewer.';
  if (state.money < 0) return 'Not while the company is in the red: the studios want to see money in the bank.';
  const { upfront } = proposeDeal(state, studioId, titles);
  if (state.money < upfront) return `Not enough money (${formatEuro(upfront)} up front).`;
  return null;
}

/** Days of a contract left, counting today. */
export const daysLeft = (state: GameState, deal: StudioDeal) => Math.max(0, deal.endDay - state.day);

/** What it costs to end a contract today: half of the rest, the titles × the price per airing over the days left of its length. */
export function endPenalty(state: GameState, deal: StudioDeal): number {
  const length = Math.max(1, deal.endDay - deal.startDay);
  const rest = deal.titles * deal.perAiring * (daysLeft(state, deal) / length);
  return Math.round(rest * FILM_STUDIOS.endShare);
}

/** The player's contracts. */
export const playerDeals = (state: GameState) => state.studioDeals.filter((d) => d.ownerId === PLAYER);

/** Daily: an e-mail 30 days before a contract ends (0.25.0, #684). */
export function warnAboutStudios(draft: GameState): void {
  for (const deal of playerDeals(draft)) {
    if (daysLeft(draft, deal) !== FILM_STUDIOS.warnDays) continue;
    const studio = getFilmStudio(deal.studioId);
    addMessage(
      draft,
      'warning',
      `Your contract with ${studio.name} ends on ${formatDate(deal.endDay)}. Its ${deal.titles} titles then leave the library. Once it has ended you can sign it again.`,
      undefined,
      undefined,
      'production',
    );
  }
}

/**
 * Daily: a rival TV channel that airs films or documentaries holds one studio at a time (0.25.0, #686). The sign day of
 * each year is drawn from a hash of the seed, the rival and the year, and so is the studio, so the game's main random
 * stream and its ids do not move. The rival pays nothing and gets no titles: the contract only keeps the studio from you.
 */
export function signRivalStudios(draft: GameState): void {
  const { withinDays, months, tiers } = FILM_STUDIOS.rivals;
  const year = toCalendarDate(draft.day).year;
  for (const rival of draft.rivals) {
    if (draft.studioDeals.some((d) => d.ownerId === rival.id)) continue;
    const tv = rival.channels.find((c) => c.medium === 'tv');
    if (!tv) continue;
    const aired = new Set<string>(tv.schedule.map((s) => s.genre));
    const makes = FILM_STUDIO_LIST.filter((s) => s.genres.some((g) => aired.has(g)));
    if (makes.length === 0) continue;
    const signDay = toDay(year, 1, 1) + (seedOf(`${draft.seed}|${rival.id}|${year}`) % withinDays);
    if (draft.day < signDay) continue;
    const free = makes.filter((s) => !dealWith(draft, s.id));
    if (free.length === 0) continue;
    const preferred = (tiers[rival.personality] ?? []).map((t) => free.filter((s) => s.tier === t)).find((l) => l.length > 0);
    const pool = preferred ?? free;
    const studio = pool[seedOf(`${draft.seed}|${rival.id}|${year}|${draft.day}`) % pool.length]!;
    const deal: StudioDeal = {
      id: `sd-${rival.id}-${draft.day}`,
      studioId: studio.id,
      ownerId: rival.id,
      titles: titleOptions(studio)[seedOf(`${draft.seed}|${rival.id}|${draft.day}|titles`) % titleOptions(studio).length]!,
      perAiring: 0,
      upfront: 0,
      startDay: draft.day,
      endDay: draft.day + monthsToDays(months),
      months,
    };
    const terms = proposeDeal(draft, studio.id, deal.titles);
    deal.perAiring = terms.perAiring;
    draft.studioDeals.push(deal);
    if (studio.tier === 'big') addHeadline(draft, `${rival.name} signs ${studio.name}: its ${studio.genres.includes('movies') && aired.has('movies') ? 'films' : 'documentaries'} go to ${tv.name} until ${formatDate(deal.endDay)}.`);
  }
}

/** The titles of a contract still on their way: on the van or in the post room (0.25.0, #685). */
export const titlesOfDealOnTheWay = (state: GameState, dealId: Id) =>
  state.merch.deliveries.titles.filter((l) => l.dealId === dealId).reduce((n, l) => n + l.titles.length, 0);

/** Where the titles of a contract are: in the library, on their way for a van, or in the post room (0.25.0, #685). */
export function dealWhere(state: GameState, dealId: Id): { library: number; van: number; post: number } {
  let van = 0;
  let post = 0;
  for (const lot of state.merch.deliveries.titles) {
    if (lot.dealId !== dealId) continue;
    if (lot.arrived === undefined) van += lot.titles.length;
    else post += lot.titles.length;
  }
  return { library: dealTitles(state, dealId).length, van, post };
}

/** The titles of a contract in the library. */
export const dealTitles = (state: GameState, dealId: Id) => state.library.filter((t) => t.dealId === dealId);
