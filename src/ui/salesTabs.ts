// The tabs of the Sales window (0.20.0, #187). The open tab is a window setting,
// kept while the game runs and not saved, like the Staff window's (staffList.ts).

import { create } from 'zustand';
import { merchandiseStuck } from '../sim/merchandise';
import { employeesWithDesk } from '../sim/office';
import { unworkedBrands } from '../sim/sales';
import type { GameState, SponsorContract } from '../sim/state';

export type SalesTab = 'offers' | 'contracts' | 'merchandise' | 'deals' | 'sponsors' | 'team';

export const SALES_TABS: { id: SalesTab; label: string; dot: string }[] = [
  { id: 'offers', label: 'Offers', dot: 'There are sponsor offers to answer' },
  { id: 'contracts', label: 'Contracts', dot: 'A contract is below its minimum, or a make-good waits for your choice' },
  { id: 'merchandise', label: 'Merchandise', dot: 'Nobody is on the till, goods stand on no shelf or at a price nobody pays, or goods wait in the post room for days (see Deliveries)' },
  { id: 'deals', label: 'Deals', dot: '' },
  { id: 'sponsors', label: 'Sponsors', dot: '' },
  { id: 'team', label: 'Team', dot: 'A sponsor under contract has nobody working on it' },
];

/** The tab the window opens on: the last one picked; until one is, Offers. */
export const openSalesTab = (picked: SalesTab | null): SalesTab => picked ?? 'offers';

/** Whether a contract is below its minimum, as the card tags it: it has run a day and its average is short. */
export const belowMinimum = (contract: SponsorContract): boolean => contract.daysRun > 0 && contract.listenerSum / contract.daysRun < contract.minListeners;

/** Which tabs have something to look at: open offers, a contract below its minimum, merchandise that cannot sell. */
export function salesDots(game: GameState): Record<SalesTab, boolean> {
  return {
    offers: game.offers.length > 0,
    contracts: game.contracts.some(belowMinimum) || game.makegoods.some((m) => m.daysLeft === undefined),
    merchandise: merchandiseStuck(game, employeesWithDesk(game)),
    deals: false,
    sponsors: false,
    team: unworkedBrands(game, employeesWithDesk(game)).length > 0,
  };
}

interface SalesTabView {
  /** Null until a tab is picked. */
  tab: SalesTab | null;
  setTab(tab: SalesTab): void;
}

export const useSalesTab = create<SalesTabView>()((setState) => ({
  tab: null,
  setTab: (tab) => setState({ tab }),
}));
