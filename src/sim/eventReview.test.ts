import { describe, expect, it } from 'vitest';
import { EVENT_NEEDS } from '../config/balance';
import { buildRoom, type ActionResult } from './actions';
import { sensibleBot } from './bots';
import { eventNeeds, GRADE_NAMES, hallSeats, needsLine, reviewGrade, reviewOf, reviewScore, rewardShare, scaledPrestige, shortLine, workingToilets } from './eventReview';
import { addMissingEquipment, autoPlaceFurniture, stockHall } from './fixtures';
import { createInitialState } from './newGame';
import { proposeRoom } from './rooms';
import type { GameState, RentedRoom } from './state';
import { unlockAll } from './unlocks';
import { advance } from './tick';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

/** The sensible bot's station after a week, without any toilets of its own, so that the toilets of a test are the ones it builds. */
function station(): GameState {
  const s = structuredClone(advance(unlockAll(sensibleBot(createInitialState(1))), 8));
  s.money = 5_000_000;
  s.rooms = s.rooms.filter((r) => r.type !== 'toilets');
  return s;
}

/** An event hall on the ground floor with the whole checklist and `extraSeating` more blocks of seating than the two it needs. */
function withHall(extraSeating = 0): { s: GameState; hall: string } {
  const s = station();
  const built = buildRoom(s, { ...proposeRoom(s, 1, 'eventHall')!, type: 'eventHall' });
  if (!built.ok) throw new Error(built.error);
  let next = ok(addMissingEquipment(built.state, built.id!));
  for (let n = 0; n < extraSeating; n++) next = ok(autoPlaceFurniture(next, built.id!, 'audienceSeating'));
  return { s: next, hall: built.id! };
}

const roomOf = (s: GameState, id: string): RentedRoom => s.rooms.find((r) => r.roomId === id)!;

describe('what an event hall needs for its audience (#538)', () => {
  it('follows the seats: a bar for every 20, a food stall for every 30 and a toilet for every 10, rounded up', () => {
    const sizes: [number, number, number, number][] = [
      // extra blocks, bars, stalls, toilets
      [0, 1, 1, 2],
      [1, 2, 1, 3],
      [2, 2, 2, 4],
      [3, 3, 2, 5],
    ];
    for (const [extra, bars, stalls, toilets] of sizes) {
      const { s, hall } = withHall(extra);
      expect(hallSeats(roomOf(s, hall))).toBe((2 + extra) * 10);
      expect(eventNeeds(s, roomOf(s, hall)), `${extra} extra blocks`).toMatchObject({ bars: { have: 0, need: bars }, stalls: { have: 0, need: stalls }, toilets: { have: 0, need: toilets } });
    }
  });

  it('counts the bars and stalls in the hall that work, and not a broken one', () => {
    const { s, hall } = withHall(2);
    const stocked = stockHall(s, hall, { bars: 2, stalls: 1 });
    expect(eventNeeds(stocked, roomOf(stocked, hall))).toMatchObject({ bars: { have: 2, need: 2 }, stalls: { have: 1, need: 2 } });
    const worn = structuredClone(stocked);
    roomOf(worn, hall).furniture.find((f) => f.type === 'eventBar')!.condition = 0;
    expect(eventNeeds(worn, roomOf(worn, hall)).bars.have).toBe(1);
  });

  it('counts the working toilets of the complete toilet rooms on the hall’s floor', () => {
    const { s, hall } = withHall(2);
    const floor = roomOf(s, hall).floor;
    expect(workingToilets(s, floor)).toBe(0);
    const stocked = stockHall(s, hall, { toilets: 4 });
    expect(eventNeeds(stocked, roomOf(stocked, hall)).toilets).toEqual({ have: 4, need: 4 });

    // A broken toilet does not count.
    const broken = structuredClone(stocked);
    const toilets = broken.rooms.find((r) => r.type === 'toilets')!;
    toilets.furniture.find((f) => f.type === 'toilet')!.condition = 0;
    expect(workingToilets(broken, floor)).toBe(3);

    // A toilet room that lacks something (a sink) is not complete: none of its toilets count.
    const incomplete = structuredClone(stocked);
    const room = incomplete.rooms.find((r) => r.type === 'toilets')!;
    room.furniture = room.furniture.filter((f) => f.type !== 'sink');
    expect(workingToilets(incomplete, floor)).toBe(0);

    // Toilets on another floor do not count.
    const upstairs = structuredClone(stocked);
    upstairs.rooms.find((r) => r.type === 'toilets')!.floor = floor + 1;
    expect(workingToilets(upstairs, floor)).toBe(0);
    expect(workingToilets(upstairs, floor + 1)).toBe(4);
  });

  it('adds up the toilets of every complete toilet room on the floor', () => {
    const { s, hall } = withHall(2);
    const two = stockHall(stockHall(s, hall, { toilets: 2 }), hall, { toilets: 2 });
    expect(two.rooms.filter((r) => r.type === 'toilets')).toHaveLength(2);
    expect(eventNeeds(two, roomOf(two, hall)).toilets.have).toBe(4);
  });

  it('scores each need up to what is needed, and averages the four', () => {
    const none = { bars: { have: 0, need: 2 }, stalls: { have: 0, need: 2 }, toilets: { have: 0, need: 4 }, speakers: { have: 0, need: 1 } };
    expect(reviewScore(none)).toBe(0);
    expect(reviewScore({ ...none, bars: { have: 1, need: 2 } })).toBeCloseTo(1 / 8);
    // More than is needed does not count for more.
    expect(reviewScore({ bars: { have: 5, need: 2 }, stalls: { have: 2, need: 2 }, toilets: { have: 9, need: 4 }, speakers: { have: 3, need: 1 } })).toBe(1);
    // Nothing needed is a need that is met.
    expect(reviewScore({ bars: { have: 0, need: 0 }, stalls: { have: 0, need: 0 }, toilets: { have: 0, need: 0 }, speakers: { have: 0, need: 0 } })).toBe(1);
  });

  it('is a good review when nothing is short, a mixed one from a score of a half, and a poor one below', () => {
    const met = { bars: { have: 2, need: 2 }, stalls: { have: 2, need: 2 }, toilets: { have: 4, need: 4 }, speakers: { have: 1, need: 1 } };
    expect(reviewGrade({ score: reviewScore(met), needs: met })).toBe('good');
    const nearly = { ...met, toilets: { have: 3, need: 4 } };
    expect(reviewGrade({ score: reviewScore(nearly), needs: nearly })).toBe('mixed');
    const bare = { bars: { have: 0, need: 2 }, stalls: { have: 0, need: 2 }, toilets: { have: 0, need: 4 }, speakers: { have: 0, need: 1 } };
    expect(reviewGrade({ score: reviewScore(bare), needs: bare })).toBe('poor');
    const half = { bars: { have: 1, need: 2 }, stalls: { have: 1, need: 2 }, toilets: { have: 2, need: 4 }, speakers: { have: 1, need: 2 } };
    expect(reviewScore(half)).toBe(0.5);
    expect(reviewGrade({ score: 0.5, needs: half })).toBe('mixed');
    expect(Object.values(GRADE_NAMES)).toHaveLength(3);
  });

  it('wants a speaker for every two blocks of seating (#625): a hall that has all else but its speakers gets a mixed review', () => {
    const { s, hall } = withHall(1);
    const needs = eventNeeds(s, roomOf(s, hall));
    expect(needs.speakers).toEqual({ have: 0, need: 2 });
    const two = withHall(0);
    expect(eventNeeds(two.s, roomOf(two.s, two.hall)).speakers.need).toBe(1);
    const stocked = stockHall(s, hall, { bars: 2, stalls: 1, toilets: 3, speakers: 1 });
    expect(eventNeeds(stocked, roomOf(stocked, hall)).speakers).toEqual({ have: 1, need: 2 });
    expect(shortLine(eventNeeds(stocked, roomOf(stocked, hall)))).toBe('1 more speaker');
    expect(needsLine(eventNeeds(stocked, roomOf(stocked, hall)))).toContain('Speakers 1/2');
    const review = reviewOf(stocked, roomOf(stocked, hall));
    expect(review.score).toBeCloseTo(0.875);
    expect(reviewGrade(review)).toBe('mixed');
    const full = stockHall(stocked, hall, { speakers: 1 });
    expect(reviewGrade(reviewOf(full, roomOf(full, hall)))).toBe('good');
  });

  it('gives half of the rewards for nothing, all of them for everything, and at least 1 prestige where there was any', () => {
    expect(rewardShare(0)).toBe(EVENT_NEEDS.floor);
    expect(rewardShare(1)).toBe(1);
    expect(rewardShare(0.5)).toBe(0.75);
    expect(scaledPrestige(4, 0)).toBe(2);
    expect(scaledPrestige(15, 0)).toBe(8);
    expect(scaledPrestige(4, 1)).toBe(4);
    expect(scaledPrestige(1, 0)).toBe(1);
    expect(scaledPrestige(0, 0)).toBe(0);
  });

  it('says what a hall has and what is short, in words', () => {
    const { s, hall } = withHall(2);
    const stocked = stockHall(s, hall, { bars: 1, toilets: 4 });
    const review = reviewOf(stocked, roomOf(stocked, hall));
    expect(needsLine(review.needs)).toBe('Bars 1/2 · Food stalls 0/2 · Toilets on this floor 4/4 · Speakers 0/2');
    expect(shortLine(review.needs)).toBe('1 more bar, 2 more food stalls, 2 more speakers');
    expect(shortLine(reviewOf(s, roomOf(s, hall)).needs)).toBe('2 more bars, 2 more food stalls, 4 more toilets on its floor, 2 more speakers');
    const full = stockHall(stocked, hall, { bars: 1, stalls: 2, speakers: 2 });
    const done = reviewOf(full, roomOf(full, hall));
    expect(done.score).toBe(1);
    expect(shortLine(done.needs)).toBe('');
    expect(reviewGrade(done)).toBe('good');
  });
});
