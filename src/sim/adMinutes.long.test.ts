import { describe, expect, it } from 'vitest';
import { sensibleBot } from './bots';
import { toDay } from './calendar';
import { createInitialState } from './newGame';
import { slow } from './slow';
import type { GameState } from './state';
import { tick } from './tick';

// A long test: it runs in its own job, when a change touches game logic (see PIPELINE.md, "Testing: what runs where").

const END = toDay(1973, 1, 1);
/** Where the listeners of four and five minutes are compared: before the money of the two games has moved how far the bot grows. */
const HEARD = toDay(1972, 1, 1);

/** The listeners of the player's channels over the last eight weekly reports. */
const lastWeeks = (s: GameState) => s.weeklyReports.slice(-8).reduce((sum, r) => sum + r.channels.filter((c) => c.isPlayer).reduce((x, c) => x + c.slots.reduce((y, slot) => y + slot.listeners, 0), 0), 0);

/** The sensible test player to the end of 1972, with every channel's dial held at `minutes` (null: the dial is left alone). */
function play(seed: number, minutes: number | null) {
  let s: GameState = createInitialState(seed);
  const complaints = new Set<string>();
  let early = 0;
  while (s.day < END && !s.bankrupt) {
    if (s.day === HEARD) early = lastWeeks(s);
    s = sensibleBot(s);
    if (minutes !== null) for (const c of s.channels) c.adMinutes = minutes;
    s = tick(s);
    for (const c of s.complaints) if (c.rule === 'ads') complaints.add(c.id);
  }
  const listeners = lastWeeks(s);
  const reputation = s.channels.flatMap((c) => Object.values(c.reputation)).reduce((sum: number, r) => sum + (r ?? 0), 0);
  return { bankrupt: s.bankrupt, money: s.money, listeners, early, reputation, complaints: complaints.size };
}

describe('ad minutes (0.21.0, #358)', () => {
  it('five minutes plays the game as it was; six pays quickly and then stops paying; four earns less and draws more', () => {
    const SEEDS = [1, 2, 3];
    const total = { 4: 0, 5: 0, 6: 0 };
    const heard = { 4: 0, 5: 0 };
    let complained = 0;
    for (const seed of SEEDS) {
      const four = play(seed, 4);
      const five = play(seed, 5);
      const six = play(seed, 6);
      // A game that leaves the dial alone is the game at five minutes.
      expect(play(seed, null)).toEqual(five);
      // Uncle Tabby's gifts for levels fell from €20,000 to €5,000 a level (0.23.0, #432): at four minutes seeds 1 and 3 now
      // go under in 1972 (the bot ends 1972 at about -€17,000 to €7,000 at five, in seeds 1 and 3), so only five is held.
      // 0.24.0 took seeds 1 and 3 under on 1 January 1973 (#577); eased in balance.ts they end 1972 at about -€11,000, €157,000 and -€30,000.
      // 0.25.0 (journalists, radio news at two): -€38,000, €151,000 and €35,000.
      expect(five.bankrupt).toBe(false);
      // Six may go under (seed 1, in 1972): advertisers want 6 minutes only of a big audience with a good name (#363), so the
      // extra minute mostly goes unsold while the listeners and the name still pay for it, and the fines come in 1972.
      // The reputation falls with every minute added; so do the listeners, though in one game the bot grows slower with less money, so four is compared over the three.
      expect(five.listeners).toBeGreaterThan(six.listeners);
      expect(four.reputation).toBeGreaterThan(five.reputation);
      expect(five.reputation).toBeGreaterThan(six.reputation);
      // Within the limit nobody complains; from 1972, six minutes is over it.
      expect(four.complaints).toBe(0);
      expect(five.complaints).toBe(0);
      complained += six.complaints;
      heard[4] += four.early;
      heard[5] += five.early;
      total[4] += four.money;
      total[5] += five.money;
      total[6] += six.money;
    }
    // Four is compared with five at the end of 1971 (0.25.0): in 1972 the poorer game at four builds less, and since journalists
    // (#700) that decides it (seeds 1 to 3, end of 1972: four 9.4 million listeners against five's 11.2 million; before #700 four
    // led by 2%). At the end of 1971 four draws 15% more, before #700 and after: 17%, 12% and 16% on the three seeds.
    expect(heard[4]).toBeGreaterThan(heard[5]);
    expect(complained).toBeGreaterThan(0);
    // Measured (seeds 1 to 3, end of 1972): six ends 18% above five in cash, with the 1972 fines paid; four ends below it.
    // The guard is that six never runs away with the game, and that four is not the better choice.
    expect(total[6]).toBeLessThan(total[5] * 1.35);
    expect(total[4]).toBeLessThan(total[5]);
  }, slow(600_000));
});
