// The tabs of the Marketing window (0.26.0, #792). The open tab is a window setting,
// kept while the game runs and not saved, like the Sales window's (salesTabs.ts).

import { create } from 'zustand';
import { isUnlocked, lockedReason } from '../sim/unlocks';
import type { GameState } from '../sim/state';

export type MarketingTab = 'running' | 'proposed' | 'promotion' | 'social';

export const MARKETING_TABS: { id: MarketingTab; label: string; dot: string }[] = [
  { id: 'running', label: 'Running', dot: '' },
  { id: 'proposed', label: 'Proposed', dot: 'Your Marketing manager has proposed campaigns to answer' },
  { id: 'promotion', label: 'Promotion now', dot: '' },
  { id: 'social', label: 'Social media', dot: '' },
];

/** The tab the window opens on: the last one picked; until one is, Running. */
export const openMarketingTab = (picked: MarketingTab | null): MarketingTab => picked ?? 'running';

/** Open proposals, as the Proposed tab lists them: not declined and not lapsed. */
export const openProposals = (game: GameState) => game.campaignProposals.filter((p) => !p.declined && game.day < p.expiresOn);

/** Which tabs have something to answer: proposals waiting. */
export function marketingDots(game: GameState): Record<MarketingTab, boolean> {
  return { running: false, proposed: openProposals(game).length > 0, promotion: false, social: false };
}

/** Why a tab is shut, or null: Proposed follows the level of the Marketing manager, Social media its research. */
export function marketingTabLock(game: GameState, tab: MarketingTab): string | null {
  if (tab === 'proposed' && !isUnlocked(game, 'marketingManager')) return lockedReason('marketingManager');
  if (tab === 'social' && !game.techs.includes('socialMedia')) return 'Research “Social media” (2008) to open an account for a channel.';
  return null;
}

interface MarketingTabView {
  /** Null until a tab is picked. */
  tab: MarketingTab | null;
  setTab(tab: MarketingTab): void;
}

export const useMarketingTab = create<MarketingTabView>()((setState) => ({
  tab: null,
  setTab: (tab) => setState({ tab }),
}));
