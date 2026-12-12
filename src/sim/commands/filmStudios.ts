// Exclusive contracts with film studios (0.25.0, #683): signing one and ending it early.

import { REGULATOR } from '../../config/balance';
import { getFilmStudio } from '../../config/filmStudios';
import { toCalendarDate } from '../calendar';
import { ADULT_STREAM, hasServerRack, marketQualityFloor, titleName } from '../content';
import { spend } from '../economy';
import { dealBlocker, dealTitles, endPenalty, monthsToDays, proposeDeal, titlesOfDealOnTheWay } from '../filmStudios';
import { inGrace } from '../office';
import { Rng } from '../rng';
import { genreAvailable } from '../tech';
import { addMessage, newId, PLAYER, type GameState, type Id, type StudioDeal, type Title } from '../state';
import { type ActionResult, act, fail, formatEuro } from './core';

/** A number from a studio's id, so that two studios draw different titles on the same day. */
const hashOf = (text: string) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/** The share of a studio's titles that are documentaries, when it makes both. */
const DOCUMENTARY_SHARE = 0.3;

/** The titles a studio delivers for a contract. They are drawn from a stream of chance of their own, so that signing does not move the game's. */
function deliverTitles(draft: GameState, studioId: string, deal: StudioDeal): Title[] {
  const studio = getFilmStudio(studioId);
  const rng = new Rng((draft.seed ^ hashOf(studioId) ^ draft.day) >>> 0);
  const adults = new Rng((draft.seed ^ hashOf(studioId) ^ draft.day ^ ADULT_STREAM) >>> 0);
  const genres = studio.genres.filter((g) => genreAvailable(draft, g));
  const floor = marketQualityFloor(toCalendarDate(draft.day).year);
  const [low, high] = studio.quality;
  const lowest = Math.max(low, floor);
  const highest = Math.max(high, lowest);
  const taken = new Set(draft.library.map((t) => t.name));
  const titles: Title[] = [];
  for (let i = 0; i < deal.titles; i++) {
    const genre = genres.length === 1 ? genres[0]! : rng.next() < DOCUMENTARY_SHARE ? 'documentary' : 'movies';
    const name = titleName(rng, genre, taken);
    taken.add(name);
    const quality = Math.round((lowest + rng.next() * (highest - lowest)) * 100) / 100;
    const adult = genre === 'movies' && adults.next() < REGULATOR.adultShare;
    titles.push({
      id: newId(draft, 't'),
      name,
      genre,
      quality,
      // A title under contract has no airings cap: its contract ends, not its airings.
      airingsLeft: 0,
      freshness: 1,
      fee: 0,
      perAiring: deal.perAiring,
      dealId: deal.id,
      ...(adult && { adult: true }),
    });
  }
  return titles;
}

/**
 * Signs an exclusive contract with a film studio. The upfront part is paid now; each airing is then paid at the contract
 * price, on the day it airs. The titles go into the library at once, and leave when the contract ends.
 */
export function signStudio(state: GameState, studioId: string, titles: number, months: number): ActionResult {
  return act(state, (draft) => signStudioIn(draft, studioId, titles, months));
}

/** The work of `signStudio` on a state being changed (0.25.0, #679: a channel manager signs through it too). Returns the contract's id, or why it was not signed. */
export function signStudioIn(draft: GameState, studioId: string, titles: number, months: number): { error: string } | Id {
  const blocked = dealBlocker(draft, studioId, titles, months);
  if (blocked) return fail(blocked);
  const terms = proposeDeal(draft, studioId, titles);
  spend(draft, terms.upfront, 'titles');
  const deal: StudioDeal = {
    id: newId(draft, 'sd'),
    studioId,
    ownerId: PLAYER,
    titles,
    perAiring: terms.perAiring,
    upfront: terms.upfront,
    startDay: draft.day,
    endDay: draft.day + monthsToDays(months),
    months,
  };
  draft.studioDeals.push(deal);
  const drawn = deliverTitles(draft, studioId, deal);
  // With a server rack the titles come over the wire, and an older game is let off the post room for a time; otherwise they wait for the next morning's van.
  if (hasServerRack(draft) || inGrace(draft, 'postRoom')) draft.library.push(...drawn);
  else draft.merch.deliveries.titles.push({ dealId: deal.id, titles: drawn, signed: draft.day });
  return deal.id;
}

/** Ends a contract early: half of the rest of it is paid, and its titles leave the library. */
export function endStudio(state: GameState, dealId: Id): ActionResult {
  return act(state, (draft) => {
    const deal = draft.studioDeals.find((d) => d.id === dealId && d.ownerId === PLAYER);
    if (!deal) return fail('That contract doesn’t exist.');
    const penalty = endPenalty(draft, deal);
    if (draft.money < penalty) return fail(`Not enough money to end it (${formatEuro(penalty)} needed).`);
    spend(draft, penalty, 'titles');
    const left = dealTitles(draft, deal.id).length + titlesOfDealOnTheWay(draft, deal.id);
    draft.library = draft.library.filter((t) => t.dealId !== deal.id);
    draft.merch.deliveries.titles = draft.merch.deliveries.titles.filter((l) => l.dealId !== deal.id);
    draft.studioDeals = draft.studioDeals.filter((d) => d !== deal);
    addMessage(draft, 'info', `You ended your contract with ${getFilmStudio(deal.studioId).name} early for ${formatEuro(penalty)}. Its ${left} titles left the library.`, undefined, undefined, 'production');
  });
}
