// Season deals with production companies (0.25.0, #693): signing a season and ending it early.

import { getCompany } from '../../config/productionCompanies';
import { hasServerRack } from '../content';
import { spend } from '../economy';
import { inGrace } from '../office';
import { finishSeason, getSeries, proposeSeason, seasonBlocker, seasonDays, seasonPenalty, seasonQuality, seasonTitleName } from '../productions';
import { addMessage, newId, PLAYER, type GameState, type Id, type SeasonDeal, type Title } from '../state';
import { type ActionResult, act, fail, formatEuro } from './core';

/**
 * Signs the next season of a series, exclusively. The upfront part is paid now; each airing is then paid at the deal price, on
 * the day it airs. The season is one title in the library: it comes the way a studio's titles do, and leaves when the season ends.
 */
export function signSeason(state: GameState, seriesId: Id): ActionResult {
  return act(state, (draft) => {
    const blocked = seasonBlocker(draft, seriesId);
    if (blocked) return fail(blocked);
    const series = getSeries(draft, seriesId)!;
    const terms = proposeSeason(draft, seriesId);
    spend(draft, terms.upfront, 'titles');
    const deal: SeasonDeal = {
      id: newId(draft, 'sn'),
      seriesId,
      ownerId: PLAYER,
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
      seriesId,
      season: terms.season,
      flavour: series.flavour,
      newEpisodes: terms.episodes,
    };
    // With a server rack the episodes come over the wire, and an older game is let off the post room for a time; otherwise they wait for the next morning's van.
    if (hasServerRack(draft) || inGrace(draft, 'postRoom')) draft.library.push(title);
    else draft.merch.deliveries.titles.push({ dealId: deal.id, titles: [title], signed: draft.day });
    return deal.id;
  });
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
    addMessage(draft, 'info', `You ended ${series.name}, season ${deal.season}, with ${getCompany(series.companyId).name} early for ${formatEuro(penalty)}. The season counts as made, and its title left the library.`, undefined, undefined, 'production');
  });
}
