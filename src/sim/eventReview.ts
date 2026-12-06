// What an event in your own hall needs, and how it is reviewed (0.24.0, #538): bars, food stalls, toilets and speakers in step with the seats. With too few the review
// is worse, and the event brings less reputation, fame and prestige. An event outside is not reviewed. This file does not import ownEvents.ts, which imports
// it, so that there is no cycle.

import { EVENT_NEEDS, SPEAKERS } from '../config/balance';
import { AUDIENCE_PER_SEATING } from '../config/office';
import { isBroken, isFurnished } from './office';
import type { EventNeed, EventReview, GameState, RentedRoom } from './state';

export type ReviewGrade = 'good' | 'mixed' | 'poor';

/** What a hall has against what its seats call for. */
export type EventNeeds = EventReview['needs'];

/** The seats of a hall: ten to a block of audience seating. */
export const hallSeats = (room: RentedRoom): number => room.furniture.filter((f) => f.type === 'audienceSeating').length * AUDIENCE_PER_SEATING;

/** The working toilets of the complete toilet rooms on a floor. Broken ones, and toilets in a room that lacks something, don't count. */
export function workingToilets(state: GameState, floor: number): number {
  return state.rooms
    .filter((r) => r.type === 'toilets' && r.floor === floor && isFurnished(r))
    .reduce((n, r) => n + r.furniture.filter((f) => f.type === 'toilet' && !isBroken(f)).length, 0);
}

const have = (room: RentedRoom, type: 'eventBar' | 'foodStall') => room.furniture.filter((f) => f.type === type && !isBroken(f)).length;
const need = (seats: number, perPiece: number) => Math.ceil(seats / perPiece);

/** The bars, food stalls, toilets and speakers an event hall has now, and the number its seats call for. The toilets are those on the hall's floor. */
export function eventNeeds(state: GameState, room: RentedRoom): EventNeeds {
  const seats = hallSeats(room);
  return {
    bars: { have: have(room, 'eventBar'), need: need(seats, EVENT_NEEDS.seatsPerBar) },
    stalls: { have: have(room, 'foodStall'), need: need(seats, EVENT_NEEDS.seatsPerStall) },
    toilets: { have: workingToilets(state, room.floor), need: need(seats, EVENT_NEEDS.seatsPerToilet) },
    // A speaker covers two blocks of seating (0.25.0, #625).
    speakers: { have: room.furniture.filter((f) => f.type === 'speaker' && !isBroken(f)).length, need: need(seats, AUDIENCE_PER_SEATING * SPEAKERS.blocksEach) },
  };
}

const share = ({ have, need }: EventNeed) => (need <= 0 ? 1 : Math.min(1, have / need));

/** A score from 0 to 1: the average of the four needs, each counted up to what is called for. */
export const reviewScore = (needs: EventNeeds): number => (share(needs.bars) + share(needs.stalls) + share(needs.toilets) + share(needs.speakers)) / 4;

/** Good when nothing is short; mixed from a score of `EVENT_NEEDS.mixed`; poor below it. */
export function reviewGrade(review: Pick<EventReview, 'score' | 'needs'>): ReviewGrade {
  const { bars, stalls, toilets, speakers } = review.needs;
  if ([bars, stalls, toilets, speakers].every((n) => n.have >= n.need)) return 'good';
  return review.score >= EVENT_NEEDS.mixed ? 'mixed' : 'poor';
}

/** The review a hall would get now. */
export function reviewOf(state: GameState, room: RentedRoom): EventReview {
  const needs = eventNeeds(state, room);
  return { score: reviewScore(needs), needs };
}

/** What the rewards are multiplied by for a score: `EVENT_NEEDS.floor` with nothing, 1 with everything. */
export const rewardShare = (score: number): number => EVENT_NEEDS.floor + (1 - EVENT_NEEDS.floor) * score;

/** A reward of an event for a score. Prestige is rounded, and is at least 1 where there would have been any. */
export const scaledPrestige = (full: number, score: number): number => (full <= 0 ? 0 : Math.max(1, Math.round(full * rewardShare(score))));

const noun = (key: keyof EventNeeds, n: number) => (key === 'bars' ? (n === 1 ? 'bar' : 'bars') : key === 'stalls' ? (n === 1 ? 'food stall' : 'food stalls') : key === 'speakers' ? (n === 1 ? 'speaker' : 'speakers') : n === 1 ? 'toilet' : 'toilets');

/** “Bars 1/2 · Food stalls 0/2 · Toilets on this floor 4/4”: for the window and the room panel. */
export const needsLine = (needs: EventNeeds): string =>
  `Bars ${needs.bars.have}/${needs.bars.need} · Food stalls ${needs.stalls.have}/${needs.stalls.need} · Toilets on this floor ${needs.toilets.have}/${needs.toilets.need} · Speakers ${needs.speakers.have}/${needs.speakers.need}`;

/** What is short, in words: “1 more bar, 2 more food stalls”. Empty if nothing is. */
export function shortLine(needs: EventNeeds): string {
  return (['bars', 'stalls', 'toilets', 'speakers'] as const)
    .filter((key) => needs[key].have < needs[key].need)
    .map((key) => {
      const missing = needs[key].need - needs[key].have;
      return `${missing} more ${noun(key, missing)}${key === 'toilets' ? ' on its floor' : ''}`;
    })
    .join(', ');
}

/** The review in a word, for the list of events. */
export const GRADE_NAMES: Record<ReviewGrade, string> = { good: 'Good review', mixed: 'Mixed review', poor: 'Poor review' };

/** The sentence about a review, for the mail: what the paper wrote, and what was short. */
export function reviewText(review: EventReview): string {
  const grade = reviewGrade(review);
  const lacking = shortLine(review.needs);
  if (grade === 'good') return 'The Media Times gives it a good review: there was enough to eat, drink, queue for and hear.';
  return `The Media Times gives it a ${grade === 'mixed' ? 'mixed' : 'poor'} review. The hall was short of ${lacking}.`;
}
