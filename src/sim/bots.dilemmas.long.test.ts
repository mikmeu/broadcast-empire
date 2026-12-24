import { describe, expect, it } from 'vitest';
import { DAYS_PER_YEAR } from '../config/balance';
import { answerDilemma } from './actions';
import { tvBot, type Bot } from './bots';
import { formatDate } from './calendar';
import { createInitialState } from './newGame';
import { slow } from './slow';
import type { GameState } from './state';
import { tick } from './tick';

// A long test: it runs in its own job, when a change touches game logic (see PIPELINE.md, "Testing: what runs where").
// Measured when it was written (seed 3, the TV player, 25 years): level 11 on 1 Oct 1973, 22 dilemmas in all, and at the end €13.7M when
// it always declined, €13.3M on always the first choice and €14.0M on always the second; prestige 2077, 2069 and 2175. The list then held six
// dilemmas and the test player heard about one a year. Since #776 it holds 28, so it hears about two a year (see the numbers below).

/** A test player who answers every dilemma with one choice, before it plays the day (the test players themselves decline). */
const answering =
  (choice: 0 | 1 | 'decline', bot: Bot): Bot =>
  (state) => {
    const answered = state.dilemma ? answerDilemma(state, choice) : null;
    return bot(answered?.ok ? answered.state : state);
  };

/** Plays until the end year or bankruptcy. */
function play(choice: 0 | 1 | 'decline', years: number) {
  let s: GameState = createInitialState(3);
  const player = answering(choice, tvBot);
  let levelEleven: number | null = null;
  while (s.day < years * DAYS_PER_YEAR && !s.bankrupt) {
    s = tick(player(s));
    if (levelEleven === null && s.level >= 11) levelEleven = s.day;
  }
  console.log(`always ${choice}: level 11 on ${levelEleven === null ? 'never' : formatDate(levelEleven)}, ${s.dilemmaLog.length} dilemmas, €${Math.round(s.money).toLocaleString('en-IE')}, prestige ${Math.round(s.prestige)}`);
  return { s, levelEleven };
}

describe('Something’s come up on the test players (#774)', () => {
  for (const choice of ['decline', 0, 1] as const) {
    it(`a company that always answers ${choice} stays in business, with at most two dilemmas a year`, () => {
      const { s, levelEleven } = play(choice, 14);
      expect(s.bankrupt).toBe(false);
      expect(levelEleven).not.toBeNull();
      expect(s.dilemmaLog.length).toBeGreaterThan(0);
      expect(s.dilemmaLog.length).toBeLessThanOrEqual(Math.ceil((s.day - levelEleven!) / DAYS_PER_YEAR) * 2);
    }, slow(600_000));
  }
});
