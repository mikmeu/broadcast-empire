// Breaking news (0.20.0, #21): the race for a story and the break (0.25.0, #620).

import { breakInPlan, storyBlocker, validSlot } from '../breakingNewsBooking';
import { breakValue, leadStory } from '../breakingNews';
import type { GameState, Id } from '../state';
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
    const story = leadStory(draft)!;
    const { lift, scale } = breakValue(story, draft.day);
    draft.breakingNews.breakIns.push({
      day: draft.day,
      channelIds: plan.lines.filter((l) => l.kind !== 'none').map((l) => l.channelId),
      slot,
      storyId: story.id,
      storyDay: story.day,
      major: story.major,
      lift,
      scale,
      ...(plan.hostId && { hostId: plan.hostId }),
      ...(plan.studioId && { studioId: plan.studioId }),
    });
    story.brokeOn = draft.day;
    story.journalistIds = [];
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
