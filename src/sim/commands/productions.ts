// Season deals with production companies (0.25.0, #693): signing a season and ending it early. Ordering a season or a custom show (#695).

import { PRODUCTION } from '../../config/balance';
import { getCompany, getFlavour, type Flavour, type SeriesKind } from '../../config/productionCompanies';
import { spend } from '../economy';
import {
  archiveTitles,
  buyBlocker,
  closeCompany,
  salePrice,
  finishSeason,
  getSeries,
  orderBlocker,
  orderSeasonTerms,
  orderShowBlocker,
  orderShowTerms,
  proposeSeason,
  seasonBlocker,
  startSeason,
  seasonPenalty,
} from '../productions';
import { seedOf } from '../legal';
import { Rng } from '../rng';
import { titleName } from '../content';
import { addHeadline, addMessage, newId, PLAYER, type GameState, type Id, type ProductionOrder } from '../state';
import { type ActionResult, act, fail, formatEuro } from './core';

/**
 * Signs the next season of a series, exclusively. The upfront part is paid now; each airing is then paid at the deal price, on
 * the day it airs. The season is one title in the library: it comes the way a studio's titles do, and leaves when the season ends.
 */
export function signSeason(state: GameState, seriesId: Id): ActionResult {
  return act(state, (draft) => signSeasonIn(draft, seriesId));
}

/** The work of `signSeason` on a state being changed (0.25.0, #679: a channel manager signs through it too). Returns the deal's id, or why it was not signed. */
export function signSeasonIn(draft: GameState, seriesId: Id): { error: string } | Id {
  const blocked = seasonBlocker(draft, seriesId);
  if (blocked) return fail(blocked);
  const series = getSeries(draft, seriesId)!;
  const terms = proposeSeason(draft, seriesId);
  spend(draft, terms.upfront, 'titles');
  return startSeason(draft, series, terms, PLAYER).id;
}

/** Ends a season early: half of the rest of it is paid, the title leaves the library, and the season counts as made. */
export function endSeason(state: GameState, dealId: Id): ActionResult {
  return act(state, (draft) => {
    const deal = draft.seasonDeals.find((d) => d.id === dealId && d.ownerId === PLAYER);
    if (!deal) return fail('That season deal doesn’t exist.');
    const penalty = seasonPenalty(draft, deal);
    if (draft.money < penalty) return fail(`Not enough money to end it (${formatEuro(penalty)} needed).`);
    spend(draft, penalty, 'titles');
    finishSeason(draft, deal);
    draft.library = draft.library.filter((t) => t.dealId !== deal.id);
    draft.merch.deliveries.titles = draft.merch.deliveries.titles.filter((l) => l.dealId !== deal.id);
    draft.seasonDeals = draft.seasonDeals.filter((d) => d !== deal);
    const series = getSeries(draft, deal.seriesId)!;
    addMessage(draft, 'info', `You ended ${series.name}, season ${deal.season}, with ${getCompany(draft, series.companyId).name} early for ${formatEuro(penalty)}. The season counts as made, and its title left the library.`, undefined, undefined, 'production');
  });
}

/** Orders the next season of a series the company stopped (0.25.0, #695): half is paid now, and it is delivered after its production time. */
export function orderSeason(state: GameState, seriesId: Id): ActionResult {
  return act(state, (draft) => {
    const blocked = orderBlocker(draft, seriesId);
    if (blocked) return fail(blocked);
    const series = getSeries(draft, seriesId)!;
    const terms = orderSeasonTerms(draft, seriesId);
    spend(draft, terms.upfront, 'titles');
    const order: ProductionOrder = {
      id: newId(draft, 'po'),
      ownerId: PLAYER,
      companyId: series.companyId,
      seriesId,
      kind: series.kind,
      flavour: series.flavour,
      name: series.name,
      quality: series.quality,
      season: terms.season,
      episodes: terms.episodes,
      perAiring: terms.perAiring,
      upfront: terms.upfront,
      orderedDay: draft.day,
      readyDay: draft.day + terms.days,
    };
    draft.productionOrders.push(order);
    return order.id;
  });
}

/**
 * Orders a custom show (0.25.0, #695): the kind, the flavour and the episodes are yours; the quality (in the company's range) and the name are
 * drawn from a hash of the order and not the game's main stream. Its series is made when it is delivered.
 */
export function orderShow(state: GameState, companyId: string, kind: SeriesKind, flavour: Flavour, episodes: number): ActionResult {
  return act(state, (draft) => {
    const blocked = orderShowBlocker(draft, companyId, kind, flavour, episodes);
    if (blocked) return fail(blocked);
    const company = getCompany(draft, companyId);
    const terms = orderShowTerms(draft, companyId, kind, episodes);
    spend(draft, terms.upfront, 'titles');
    const id = newId(draft, 'po');
    const rng = new Rng(seedOf(`${draft.seed}|order|${id}`));
    const [low, high] = company.quality;
    const taken = new Set([...draft.series.map((s) => s.name), ...draft.productionOrders.map((o) => o.name)]);
    const order: ProductionOrder = {
      id,
      ownerId: PLAYER,
      companyId,
      kind,
      flavour,
      name: titleName(rng, kind, taken),
      quality: Math.round((low + rng.next() * (high - low)) * 100) / 100,
      season: 1,
      episodes,
      perAiring: terms.perAiring,
      upfront: terms.upfront,
      orderedDay: draft.day,
      readyDay: draft.day + PRODUCTION.order.showDays,
    };
    draft.productionOrders.push(order);
    addMessage(draft, 'info', `${company.name} will make ${order.name}, a ${getFlavour(flavour).name.toLowerCase()} show of ${episodes} episodes, for you. It is ready in ${PRODUCTION.order.showDays} days.`, undefined, undefined, 'production');
    return id;
  });
}

/** Cancels an order in production: the upfront fee is not refunded. */
export function cancelOrder(state: GameState, orderId: Id): ActionResult {
  return act(state, (draft) => {
    const order = draft.productionOrders.find((o) => o.id === orderId && o.ownerId === PLAYER);
    if (!order) return fail('That order doesn’t exist.');
    draft.productionOrders = draft.productionOrders.filter((o) => o !== order);
    addMessage(draft, 'info', `You cancelled ${order.name}, season ${order.season}, with ${getCompany(draft, order.companyId).name}. The ${formatEuro(order.upfront)} paid up front is not refunded.`, undefined, undefined, 'production');
  });
}

/**
 * Buys a company that is going under (0.25.0, #696): its price is paid, the company closes, and a title for each season its series made comes
 * into your library at once, as reruns with no cost per airing. All or nothing: the library needs room for all of them.
 */
export function buyCompany(state: GameState, companyId: string): ActionResult {
  return act(state, (draft) => {
    const blocked = buyBlocker(draft, companyId);
    if (blocked) return fail(blocked);
    const company = getCompany(draft, companyId);
    const price = salePrice(draft, company);
    const titles = archiveTitles(draft, company);
    spend(draft, price, 'titles');
    draft.library.push(...titles);
    closeCompany(draft, company, PLAYER);
    addHeadline(draft, `${draft.companyName} buys ${company.name} and its library.`);
    addMessage(draft, 'good', `You bought ${company.name} for ${formatEuro(price)}. Its ${titles.length} titles are in your library as reruns, with no cost per airing. It makes no new seasons.`, undefined, undefined, 'production');
    return company.id;
  });
}
