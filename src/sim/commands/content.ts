// Sponsors, and the content market with its auctions.

import { type GenreId } from '../../config/genres';
import { getRegion } from '../../config/world';
import { RECORDS } from '../../config/balance';
import { libraryCapacity, libraryUsed, postRoomNeeded, recordsBlocker } from '../content';
import { costFactor } from '../difficulty';
import { spend } from '../economy';
import { formatDate } from '../calendar';
import { barredUntil, MEDIUM_NAMES, playerAuctionReserve } from '../licenses';
import { checkMilestones } from '../milestones';
import { refundMakegood, renegotiate, renegotiationBlocker, settleContract, showListeners, sponsorRefusal } from '../sales';
import { techMultiplier } from '../tech';
import { isUnlocked, lockedReason, regionOpen, tvLicenseBlocker } from '../unlocks';
import { PLAYER, type GameState, type Id, type TitleOffer } from '../state';
import { regionsHeld } from './channels';
import { type ActionResult, act, fail, formatEuro } from './core';

/** Attaches a sponsor offer to a show. One contract per show. */
export function acceptOffer(state: GameState, offerId: Id, showId: Id): ActionResult {
  return act(state, (draft) => {
    const refused = signOffer(draft, offerId, showId);
    if (refused) return fail(refused);
  });
}

/** Signs an offer with a show, with the checks of the button (0.24.0, #511: the Sales manager signs through it too). Returns why it was not signed, or null. */
export function signOffer(draft: GameState, offerId: Id, showId: Id): string | null {
  const offer = draft.offers.find((o) => o.id === offerId);
  if (!offer || offer.expiresOn < draft.day) return 'That offer is no longer available.';
  const show = draft.shows.find((s) => s.id === showId);
  if (!show) return 'That show doesn’t exist.';
  const refusal = sponsorRefusal(draft, offer, show);
  if (refusal) return refusal;
  draft.offers = draft.offers.filter((o) => o !== offer);
  const { expiresOn: _expired, ...terms } = offer;
  const signedListeners = Math.round((draft.lastDay ? showListeners(draft.lastDay).get(showId) : 0) ?? 0);
  draft.contracts.push({ ...terms, showId, startDay: draft.day, endDay: draft.day + offer.weeks * 7, listenerSum: 0, daysRun: 0, signedListeners });
  // From today the sales staff have a sponsor to look after.
  draft.relations[offer.sponsor] ??= { level: 1, points: 0 };
  // A first contract is a milestone, and it opens Marketing: at once, not with tomorrow's news.
  checkMilestones(draft);
  return null;
}

/** Ends a sponsor contract early; the penalty is always charged. */
export function cancelContract(state: GameState, contractId: Id): ActionResult {
  return act(state, (draft) => {
    const contract = draft.contracts.find((c) => c.id === contractId);
    if (!contract) return fail('That contract doesn’t exist.');
    settleContract(draft, contract, 'you cancelled it');
  });
}

/**
 * Settles a contract that ended under its minimum (0.21.0, #361): a refund (the penalty, and the brand drops a level) or free
 * airtime (the show earns no ad money for the days owed, and nothing is paid). With no choice it is a refund after a week.
 */
export function chooseMakegood(state: GameState, makegoodId: Id, choice: 'refund' | 'airtime'): ActionResult {
  return act(state, (draft) => {
    const makegood = draft.makegoods.find((m) => m.id === makegoodId);
    if (!makegood) return fail('That make-good is settled already.');
    if (makegood.daysLeft !== undefined) return fail('You chose free airtime for this one already.');
    if (choice === 'refund') refundMakegood(draft, makegood);
    else makegood.daysLeft = makegood.days;
  });
}

/** Renegotiates a short contract after a ratings bump (0.21.0, #361): better pay, a higher minimum. */
export function renegotiateContract(state: GameState, contractId: Id): ActionResult {
  return act(state, (draft) => {
    const contract = draft.contracts.find((c) => c.id === contractId);
    if (!contract) return fail('That contract doesn’t exist.');
    const blocker = renegotiationBlocker(draft, contract);
    if (blocker) return fail(blocker);
    renegotiate(draft, contract);
  });
}

export function declineOffer(state: GameState, offerId: Id): ActionResult {
  return act(state, (draft) => {
    if (!draft.offers.some((o) => o.id === offerId)) return fail('That offer is no longer available.');
    draft.offers = draft.offers.filter((o) => o.id !== offerId);
  });
}

/** Market prices after library and satellite technology, and the difficulty. */
export const titlePrice = (state: GameState, listed: number) => Math.round(listed * techMultiplier(state, 'contentPrice') * costFactor(state));

export const rightsPrice = (state: GameState, listed: number) => Math.round(listed * techMultiplier(state, 'sportsPrice') * costFactor(state));

/** What one airing of a title on the market will cost: its price, spread over its airings. */
export const airingPrice = (state: GameState, offer: Pick<TitleOffer, 'price' | 'airings'>) => Math.round(titlePrice(state, offer.price) / offer.airings);

/**
 * Takes a licensed title from this month's market into the library. Nothing is
 * paid now: each airing is paid on the day it airs (payTitles in economy.ts).
 */
export function buyTitle(state: GameState, offerId: Id): ActionResult {
  return act(state, (draft) => {
    if (!isUnlocked(draft, 'content')) return fail(lockedReason('content'));
    const offer = draft.market.titles.find((t) => t.id === offerId);
    if (!offer) return fail('That title is no longer for sale.');
    if (postRoomNeeded(draft)) return fail('The titles come by post: set up a post room with a sorting case on the Office screen first.');
    const capacity = libraryCapacity(draft);
    if (capacity === 0) return fail('Set up a library with shelving on the Office screen first.');
    if (libraryUsed(draft) >= capacity) return fail('Your library is full. Add shelving or let titles run out.');
    if (draft.money < 0) return fail('Not while the company is in the red: the distributors want to see money in the bank.');
    draft.market.titles = draft.market.titles.filter((t) => t !== offer);
    draft.library.push({
      id: offer.id,
      name: offer.name,
      genre: offer.genre,
      quality: offer.quality,
      airingsLeft: offer.airings,
      freshness: 1,
      fee: offer.fee,
      perAiring: airingPrice(draft, offer),
      ...(offer.adult && { adult: true }),
    });
    return offer.id;
  });
}

/** What a genre's record collection costs, after the difficulty. */
export const recordsPrice = (state: GameState, genre: GenreId) => Math.round((RECORDS.price[genre] ?? 0) * costFactor(state));

/**
 * Buys the record collection of a music genre (0.18.0), once and for good: it
 * takes a shelf's worth of room in the library, and the shows of that genre
 * can go on the air. It needs no TV license, as the content market does.
 */
export function buyRecords(state: GameState, genre: GenreId): ActionResult {
  return act(state, (draft) => {
    const blocked = recordsBlocker(draft, genre);
    if (blocked) return fail(blocked);
    const price = recordsPrice(draft, genre);
    if (draft.money < price) return fail(`Not enough money (${formatEuro(price)} needed).`);
    // Like furniture and licenses, a thing bought once: it is not a running cost.
    spend(draft, price, 'purchases');
    draft.records.push(genre);
  });
}

/** Throws a title out of the library. Its airings were paid as they aired, so the ones left cost nothing. */
export function discardTitle(state: GameState, titleId: Id): ActionResult {
  return act(state, (draft) => {
    const title = draft.library.find((t) => t.id === titleId);
    if (!title) return fail('That title isn’t in your library.');
    if (title.dealId !== undefined) return fail('That title belongs to a studio contract: it leaves when the contract ends.');
    draft.library = draft.library.filter((t) => t.id !== titleId);
  });
}

export function buyRights(state: GameState, offerId: Id): ActionResult {
  return act(state, (draft) => {
    if (!isUnlocked(draft, 'content')) return fail(lockedReason('content'));
    if (!isUnlocked(draft, 'sportsRights')) return fail(lockedReason('sportsRights'));
    const offer = draft.market.rights.find((r) => r.id === offerId);
    if (!offer) return fail('Those rights are no longer for sale.');
    const price = rightsPrice(draft, offer.price);
    if (draft.money < price) return fail(`Not enough money (${formatEuro(price)} needed).`);
    spend(draft, price, 'content');
    draft.market.rights = draft.market.rights.filter((r) => r !== offer);
    draft.sportsRights.push({ id: offer.id, name: offer.name, prestige: offer.prestige, endDay: draft.day + Math.round(offer.months * 30.44) });
  });
}

/** Places (or replaces) the player's sealed bid. The money is only paid if the bid wins. */
export function placeBid(state: GameState, auctionId: Id, channelId: Id, amount: number): ActionResult {
  return act(state, (draft) => placeBidIn(draft, auctionId, channelId, amount));
}

/** The work of `placeBid` on a state being changed (0.25.0, #679: a channel manager bids through it too). Returns why the bid was not placed, if so. */
export function placeBidIn(draft: GameState, auctionId: Id, channelId: Id, amount: number): { error: string } | void {
  const auction = draft.auctions.find((a) => a.id === auctionId);
  if (!auction) return fail('That auction has closed.');
  const channel = draft.channels.find((c) => c.id === channelId);
  if (!channel) return fail('Choose a channel for the license.');
  if (channel.medium !== auction.medium) return fail(`This is a ${MEDIUM_NAMES[auction.medium]} license; choose a ${MEDIUM_NAMES[auction.medium]} channel.`);
  const renewing = auction.holder?.channelId === channelId;
  if (auction.holder?.ownerId === PLAYER && !renewing) return fail('Only the channel that holds this license can renew it.');
  if (!renewing && !regionOpen(draft, auction.regionId)) return fail(`You can’t bid for a license outside ${regionsHeld(draft)} yet. ${lockedReason('regions')}`);
  const tvBlocker = !renewing && channel.medium === 'tv' ? tvLicenseBlocker(draft, channelId) : null;
  if (tvBlocker) return fail(tvBlocker);
  if (!renewing && draft.licenses.some((l) => l.channelId === channelId && l.regionId === auction.regionId)) {
    return fail(`${channel.name} already broadcasts in ${getRegion(auction.regionId).name}.`);
  }
  const barred = renewing ? undefined : barredUntil(draft, auction.medium, auction.regionId);
  if (barred !== undefined) return fail(`The authority won’t give you a ${MEDIUM_NAMES[auction.medium]} license in ${getRegion(auction.regionId).name} until ${formatDate(barred)}.`);
  const least = playerAuctionReserve(draft, auction);
  if (!Number.isFinite(amount) || amount < least) return fail(least > auction.reserve ? `Bid at least ${formatEuro(least)}: the reserve of ${formatEuro(auction.reserve)}, and more for each radio license you hold.` : `Bid at least the reserve of ${formatEuro(auction.reserve)}.`);
  if (amount > draft.money) return fail(`You can’t bid more than you have (${formatEuro(Math.floor(draft.money))}).`);
  auction.bid = { channelId, amount: Math.round(amount) };
}

export function withdrawBid(state: GameState, auctionId: Id): ActionResult {
  return act(state, (draft) => {
    const auction = draft.auctions.find((a) => a.id === auctionId);
    if (!auction?.bid) return fail('You haven’t bid in that auction.');
    auction.bid = null;
  });
}
