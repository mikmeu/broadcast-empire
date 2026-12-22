// Breaking news (0.20.0, #21): the race for a story and the break (0.25.0, #620).

import { BREAKING } from '../../config/balance';
import { breakStory, breakInPlan, storyBlocker, validSlot } from '../breakingNewsBooking';
import { leadStory } from '../breakingNews';
import type { AutoBreak, GameState, Id } from '../state';
import { type ActionResult, act, fail } from './core';

/**
 * Breaks the lead story on every channel of the player in a slot, from the day it is far enough along. A channel with a news show in the
 * slot carries it there; on the others a bulletin gives way to the show. Goes out on the next day that is broadcast.
 */
export function breakIn(state: GameState, slot: number): ActionResult {
  return act(state, (draft) => {
    if (!validSlot(slot)) return fail('That is not a slot.');
    const plan = breakInPlan(draft, slot);
    if (plan.blocker) return fail(plan.blocker);
    breakStory(draft, slot, plan);
  });
}

/** Sets the switch that breaks the lead story by itself (0.25.1, #757), or turns it off with null. The story must be at `at` before it goes out. */
export function setAutoBreak(state: GameState, setting: AutoBreak | null): ActionResult {
  return act(state, (draft) => {
    if (setting === null) {
      delete draft.breakingNews.autoBreak;
      return;
    }
    if (!(setting.at >= BREAKING.breakAt && setting.at <= 1)) return fail(`Pick a percentage from ${Math.round(BREAKING.breakAt * 100)}% to 100%.`);
    if (!validSlot(setting.slot)) return fail('That is not a slot.');
    draft.breakingNews.autoBreak = { at: setting.at, slot: setting.slot };
  });
}

/** Puts these journalists, and only these, on the lead story. Whatever else they were working on is paused (an investigation) or kept. */
export function assignToStory(state: GameState, journalistIds: Id[]): ActionResult {
  return act(state, (draft) => {
    const blocker = storyBlocker(draft, journalistIds);
    if (blocker) return fail(blocker);
    const story = leadStory(draft)!;
    // A journalist works on one story at a time.
    for (const other of draft.breakingNews.stories) other.journalistIds = other.journalistIds.filter((id) => !journalistIds.includes(id));
    story.journalistIds = [...journalistIds];
  });
}
