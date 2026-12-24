// Answering "Something's come up" (0.26.0, #774): one of the two choices, or declining, which does nothing.

import { applyEffect, choiceBlocker, fillDilemma, specOf } from '../dilemmas';
import { addMessage, type GameState } from '../state';
import { type ActionResult, act, fail } from './core';

/** Answers the dilemma that waits: choice 0 or 1 does what its effects say; 'decline' does nothing. The answer is logged and told in an e-mail. */
export function answerDilemma(state: GameState, choice: 0 | 1 | 'decline'): ActionResult {
  return act(state, (draft) => {
    const pending = draft.dilemma;
    if (!pending) return fail('Nothing is waiting for an answer.');
    const spec = specOf(draft, pending.id);
    const name = pending.personId ? pending.sender.name : null;
    const say = (text: string) => fillDilemma(text, draft, name);
    if (spec && choice !== 'decline') {
      const chosen = spec.choices[choice];
      const blocker = choiceBlocker(draft, chosen);
      if (blocker) return fail(blocker);
      // The person who asks may be gone when the answer comes (a host who left in the meantime): their effects do nothing.
      const there = pending.personId === null || draft.employees.some((e) => e.id === pending.personId);
      for (const effect of chosen.effects) applyEffect(draft, effect, there ? pending.personId : null, name);
      addMessage(draft, 'info', say(chosen.result), 'event', undefined, pending.sender.kind === 'tabby' ? 'tabby' : 'penny', 'events');
    } else if (spec) {
      addMessage(draft, 'info', say(spec.decline), 'event', undefined, pending.sender.kind === 'tabby' ? 'tabby' : 'penny', 'events');
    }
    draft.dilemmaLog.push({ id: pending.id, day: draft.day, choice });
    draft.dilemma = null;
  });
}
