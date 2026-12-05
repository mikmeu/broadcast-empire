import { describe, expect, it } from 'vitest';
import { EPISODE_COST, RECORDED } from '../config/balance';
import { getGenre } from '../config/genres';
import { buyRights } from './actions';
import { showQuality, simulateDay, talksOnly } from './broadcast';
import type { GameState } from './state';
import { tick } from './tick';
import { ok, producedTvShow, tvStation } from './tvFixtures';

describe('produced TV shows', () => {
  it('cost their episode budget each day they air', () => {
    const s = producedTvShow(tvStation(), 'kids', 'J', 'tvKidsStudio', 3, 0);
    const next = tick(s);
    // It is shot the morning it airs (#589), so the day's episode is already in the can when it airs.
    expect(next.ledger.production - s.ledger.production).toBe(EPISODE_COST.kids);
    const canned = structuredClone(s);
    canned.shows.find((sh) => sh.id === s.lastId)!.canned = { episodes: 3, quality: 0.6 };
    expect(simulateDay(canned).channels.find((c) => c.channelId === s.tvId)!.slots[0]!.showId).toBe(s.lastId);
  });

  describe('made in advance (#589)', () => {
    const slotOf = (state: GameState & { tvId: string }) => simulateDay(state).channels.find((c) => c.channelId === state.tvId)!.slots[0]!;

    it('takes an episode out of the can each time they air, and airs at the quality it was shot at', () => {
      const s = producedTvShow(tvStation(), 'kids', 'J', 'tvKidsStudio', 3, 0);
      const show = s.shows.find((sh) => sh.id === s.lastId)!;
      show.canned = { episodes: 3, quality: 0.5 };
      show.scripts = 0;
      const next = tick(s);
      const after = next.shows.find((sh) => sh.id === s.lastId)!;
      expect(after.canned!.episodes).toBe(2);
      expect(after.lastEpisode).toBe(0.5);
      expect(slotOf(s).quality).toBeCloseTo(0.5);
    });

    it('air their own rerun when the can is empty, at a share of the last episode and for free', () => {
      const s = producedTvShow(tvStation(), 'kids', 'J', 'tvKidsStudio', 3, 0);
      const show = s.shows.find((sh) => sh.id === s.lastId)!;
      show.canned = { episodes: 0, quality: 0 };
      show.scripts = 0;
      show.lastEpisode = 0.6;
      const slot = slotOf(s);
      expect(slot.rerun).toBe(true);
      expect(slot.programName).toBe('Produced (rerun)');
      expect(slot.quality).toBeCloseTo(0.6 * RECORDED.rerun);
      const next = tick(s);
      expect(next.ledger.production - s.ledger.production).toBe(0);
      expect(next.shows.find((sh) => sh.id === s.lastId)!.canned!.episodes).toBe(0);
    });

    it('keep airing from the can while the production team strikes', () => {
      const s = producedTvShow(tvStation(), 'kids', 'J', 'tvKidsStudio', 3, 0);
      const show = s.shows.find((sh) => sh.id === s.lastId)!;
      show.canned = { episodes: 2, quality: 0.5 };
      s.unrest = { production: { since: s.day - 30, warnedOn: s.day - 10, strikeUntil: s.day + 5 } };
      expect(slotOf(s).quality).toBeCloseTo(0.5);
      expect(slotOf(s).rerun).toBeUndefined();
    });
  });

  it('TV sports airs without broadcast rights, and talks about sport; with rights it shows the games and draws more', () => {
    const s = producedTvShow(tvStation(), 'tvSports', 'J', 'tvNewsStudio', 4, 3);
    const show = s.shows.find((sh) => sh.id === s.lastId)!;
    expect(showQuality(s, show).problems).toEqual([]);
    expect(talksOnly(s, getGenre('tvSports'))).toBe(true);
    const rights = { ...s.market.rights[0]!, prestige: 1 };
    const withRights = ok(buyRights({ ...s, market: { ...s.market, rights: [rights] } }, rights.id));
    expect(talksOnly(withRights, getGenre('tvSports'))).toBe(false);
    const evening = (state: GameState) => simulateDay(state).channels.find((c) => c.channelId === s.tvId)!.slots[3]!;
    expect(evening(s).programName).toBe('Produced');
    expect(evening(withRights).programName).toBe('Produced');
    expect(evening(withRights).listeners).toBeGreaterThan(evening(s).listeners);
  });
});
