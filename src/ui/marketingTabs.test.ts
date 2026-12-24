import { describe, expect, it } from 'vitest';
import { createInitialState } from '../sim/newGame';
import { MARKETING_TABS, marketingDots, marketingTabLock, openMarketingTab } from './marketingTabs';

const proposal = (extra: object) => ({ id: 'p1', input: {}, proposedOn: 0, expiresOn: 10, ...extra }) as never;

describe('the Marketing window tabs (#792)', () => {
  it('has the four tabs, Running first', () => {
    expect(MARKETING_TABS.map((t) => t.id)).toEqual(['running', 'proposed', 'promotion', 'social']);
  });

  it('opens on Running until a tab is picked', () => {
    expect(openMarketingTab(null)).toBe('running');
    expect(openMarketingTab('social')).toBe('social');
  });

  it('puts a dot on Proposed for a proposal waiting, not for a declined or lapsed one', () => {
    const game = createInitialState(1);
    expect(marketingDots(game).proposed).toBe(false);
    game.day = 3;
    game.campaignProposals = [proposal({})];
    expect(marketingDots(game).proposed).toBe(true);
    game.campaignProposals = [proposal({ declined: true })];
    expect(marketingDots(game).proposed).toBe(false);
    game.campaignProposals = [proposal({ expiresOn: 3 })];
    expect(marketingDots(game).proposed).toBe(false);
  });

  it('locks Proposed before level 4 and Social media before its research', () => {
    const game = createInitialState(1);
    expect(marketingTabLock(game, 'proposed')).toMatch(/level 4/);
    expect(marketingTabLock(game, 'social')).toMatch(/Social media/);
    expect(marketingTabLock(game, 'running')).toBeNull();
    game.unlocked = [...game.unlocked, 'marketingManager'];
    game.techs = [...game.techs, 'socialMedia'];
    expect(marketingTabLock(game, 'proposed')).toBeNull();
    expect(marketingTabLock(game, 'social')).toBeNull();
  });
});
