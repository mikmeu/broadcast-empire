import { describe, expect, it } from 'vitest';
import { BAR_LINKS, linkTitle, moraleIsLow } from './statusBarLinks';

describe('the status bar figures that open windows (#797)', () => {
  it('sends each figure to the window the issue names', () => {
    expect(BAR_LINKS.level.to).toBe('milestones');
    expect(BAR_LINKS.prestige.to).toBe('milestones');
    expect(BAR_LINKS.money.to).toBe('finance');
    expect(BAR_LINKS.result.to).toBe('finance');
    expect(BAR_LINKS.listeners.to).toBe('broadcast:ratings');
    expect(BAR_LINKS.viewers.to).toBe('broadcast:ratings');
    expect(BAR_LINKS.research.to).toBe('research');
    expect(BAR_LINKS.morale.to).toBe('office');
  });

  it('says in the tip where a click goes', () => {
    expect(linkTitle('Money', 'money')).toBe('Money: open Finance');
  });

  it('turns the morale face sad at the level where a team threatens to strike', () => {
    expect(moraleIsLow(20)).toBe(true);
    expect(moraleIsLow(60)).toBe(false);
  });
});
