// A report as a documentary or a podcast (0.25.0, #621): once an investigative report has aired on its news show, it can also go out as a
// documentary (a title in the library, so TV channels can air it and the streaming service offers it) and as a podcast (an item in the streaming
// catalogue for two years). The numbers are INVESTIGATIONS.publish in config/balance.ts. No random numbers.

import { CONTENT, INVESTIGATIONS, PRODUCTION } from '../config/balance';
import { costFactor } from './difficulty';
import { hasAudioEngineer } from './merchandise';
import { libraryCapacity, libraryUsed } from './content';
import { genreAvailable, ownsTech, techMultiplier } from './tech';
import { spend } from './economy';
import { formatEuro } from './commands/core';
import { addMessage, newId, type GameState, type Investigation, type PublishedReport, type PublishKind, type Title } from './state';

/** What a documentary costs, as a custom show from a small production company does: its price per airing, and what is paid up front. */
export function documentaryTerms(state: GameState): { episodes: number; perAiring: number; upfront: number } {
  const episodes = INVESTIGATIONS.publish.episodes;
  const listed = PRODUCTION.pricePerEpisode.small * PRODUCTION.order.customMarkup;
  const perAiring = Math.round(listed * techMultiplier(state, 'contentPrice') * costFactor(state));
  return { episodes, perAiring, upfront: Math.round(perAiring * episodes * PRODUCTION.order.upfrontShare) };
}

/** What a podcast costs: nothing with an audio engineer at an audio desk, otherwise a fee. */
export const podcastFee = (state: GameState, engineer = hasAudioEngineer(state)): number => (engineer ? 0 : Math.round(INVESTIGATIONS.publish.podcastFee * costFactor(state)));

/** Why a report cannot go out in this way today, or null. */
export function publishBlocker(state: GameState, kind: PublishKind): string | null {
  if (kind === 'podcast') {
    if (!ownsTech(state, 'podcasting')) return 'Research Podcasting first.';
    const fee = podcastFee(state);
    if (state.money < fee) return `Not enough money for the podcast (${formatEuro(fee)}).`;
    return null;
  }
  if (!genreAvailable(state, 'documentary')) return 'You cannot air documentaries yet.';
  const capacity = libraryCapacity(state);
  if (capacity === 0) return 'Set up a library with shelving on the Office screen first.';
  if (libraryUsed(state) + 1 > capacity) return 'Your library has no room for another title.';
  const { upfront } = documentaryTerms(state);
  if (state.money < upfront) return `Not enough money for the documentary (${formatEuro(upfront)} up front).`;
  return null;
}

/** Months a podcast has been out. */
const monthsOut = (state: Pick<GameState, 'day'>, report: PublishedReport) => (state.day - report.publishedOn) / PRODUCTION.daysPerMonth;

/** How fresh a podcast is: 1 when it comes out, `CONTENT.minFreshness` a year later. */
export function reportFreshness(state: Pick<GameState, 'day'>, report: PublishedReport): number {
  const aged = Math.min(1, Math.max(0, monthsOut(state, report) / INVESTIGATIONS.publish.freshMonths));
  return 1 - (1 - CONTENT.minFreshness) * aged;
}

/** The podcasts still in the catalogue. */
export const reportsInCatalogue = (state: GameState): PublishedReport[] => state.publishedReports.filter((r) => monthsOut(state, r) < INVESTIGATIONS.publish.keepMonths);

/** Months a podcast has left in the catalogue, rounded up. */
export const reportMonthsLeft = (state: GameState, report: PublishedReport) => Math.max(0, Math.ceil(INVESTIGATIONS.publish.keepMonths - monthsOut(state, report)));

/** Daily: podcasts that have been out their time leave the catalogue. */
export function expireReports(draft: GameState): void {
  const keep = reportsInCatalogue(draft);
  if (keep.length !== draft.publishedReports.length) draft.publishedReports = keep;
}

/**
 * A report that has aired goes out as what the player chose. Each kind that cannot go out is a warning from Penny and nothing is paid for it.
 * `quality` is the report's, fixed when it was ready.
 */
export function publishReport(draft: GameState, inv: Investigation, quality: number): void {
  for (const kind of inv.publish ?? []) {
    const blocker = publishBlocker(draft, kind);
    if (blocker) {
      addMessage(draft, 'warning', `“${inv.topic}” could not go out as a ${kind}: ${blocker}`, undefined, undefined, 'penny', 'breakingNews');
      continue;
    }
    if (kind === 'podcast') {
      const fee = podcastFee(draft);
      if (fee > 0) spend(draft, fee, 'production');
      draft.publishedReports.push({ id: newId(draft, 'rep'), topic: inv.topic, quality, publishedOn: draft.day });
      addMessage(draft, 'good', `“${inv.topic}” is on your streaming service as a podcast${fee > 0 ? ` (${formatEuro(fee)} to put it out)` : ''}.`, undefined, undefined, 'penny', 'breakingNews');
      continue;
    }
    const { episodes, perAiring, upfront } = documentaryTerms(draft);
    spend(draft, upfront, 'titles');
    const title: Title = { id: newId(draft, 't'), name: `${inv.topic}: the documentary`, genre: 'documentary', quality, airingsLeft: episodes, freshness: 1, fee: 0, perAiring };
    draft.library.push(title);
    addMessage(draft, 'good', `“${inv.topic}” is in your library as a documentary of ${episodes} airings. Your TV channels can air it, and your streaming service offers it.`, undefined, undefined, 'penny', 'breakingNews');
  }
}
