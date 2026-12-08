import { describe, expect, it } from 'vitest';
import { createInitialState } from '../sim/newGame';
import type { Employee } from '../sim/state';
import { GROUPS, GROUP_SUBS, TEAM_TABS, groupOf, openSub, openTop, topDots, visiblePoolGroups, visibleStaffGroups } from './staffList';

const ROLES = GROUPS.flatMap((g) => g.roles);

describe('the groups of the Staff window', () => {
  it('has every role in exactly one group, and every tab of the list in one group', () => {
    expect(new Set(ROLES).size).toBe(ROLES.length);
    expect(ROLES).toHaveLength(24);
    for (const tab of TEAM_TABS) expect(new Set(tab.roles.map((r) => groupOf([r]))).size).toBe(1);
  });

  it('hides a group until something in it can be hired', () => {
    const game = createInitialState(1);
    const ids = visiblePoolGroups(game).map((g) => g.id);
    expect(ids).toContain('hosts');
    expect(ids).toContain('management');
    expect(visiblePoolGroups(game).find((g) => g.id === 'business')?.tabs.map((t) => t.id) ?? []).not.toContain('sales');
    expect(visibleStaffGroups(game).map((g) => g.id)).toEqual(ids.filter((id) => visibleStaffGroups(game).some((g) => g.id === id)));
  });

  it('gives a group with one kind of staff a single tab, so no second row', () => {
    const game = createInitialState(1);
    expect(visiblePoolGroups(game).find((g) => g.id === 'hosts')!.tabs).toHaveLength(1);
    expect(visibleStaffGroups(game).find((g) => g.id === 'hosts')!.tabs).toHaveLength(1);
  });
});

describe('the tabs of the Staff window (#604)', () => {
  const withPerson = (role: 'host' | 'production') => {
    const game = createInitialState(1);
    return { ...game, employees: [{ ...game.candidates.find((c) => c.role === role)! } as unknown as Employee] };
  };

  it('gives every group Employed, and Hiring or the host market', () => {
    for (const g of GROUPS) {
      const ids = GROUP_SUBS[g.id].map((s) => s.id);
      expect(ids[0]).toBe('employed');
      expect(ids.includes('hiring') || ids.includes('market')).toBe(true);
    }
    expect(GROUP_SUBS.hosts.map((s) => s.id)).toEqual(['employed', 'rivals', 'market', 'backups']);
  });

  it('opens a company with nobody on Management, and otherwise on the last tab used or the first group with people', () => {
    const game = createInitialState(1);
    expect(openTop(game, null)).toBe('management');
    expect(openTop(game, 'teams')).toBe('teams');
    expect(openTop(game, 'hr')).toBe('hr');
    expect(openTop(withPerson('production'), null)).toBe('content');
  });

  it('opens a group on Hiring while nobody in it works for you, on Employed after', () => {
    const game = createInitialState(1);
    expect(openSub(game, 'management', undefined)).toBe('hiring');
    expect(openSub(game, 'hosts', undefined)).toBe('market');
    expect(openSub(withPerson('production'), 'content', undefined)).toBe('employed');
    expect(openSub(withPerson('production'), 'content', 'hiring')).toBe('hiring');
    // A sub-tab the group does not have is not kept.
    expect(openSub(withPerson('production'), 'content', 'backups')).toBe('employed');
  });

  it('shows no dots in a new company, and one on a group when a recruiter has found someone for it', () => {
    const game = createInitialState(1);
    expect(topDots(game)).toEqual({ hr: false, hosts: false, content: false, management: false, business: false, support: false, teams: false });
    const found = { ...game, candidates: game.candidates.map((c, i) => (i === 0 ? { ...c, foundFor: 'someone' } : c)) };
    expect(topDots(found)[groupOf([found.candidates[0]!.role])]).toBe(true);
    expect(topDots(found).hr).toBe(false);
  });

  it('puts the HR dot on someone away with nobody in their place, and no dot once a temp stands in', () => {
    const game = withPerson('production');
    const away = { reason: 'sick' as const, from: game.day, until: game.day + 5, temp: null };
    game.employees[0]!.away = away;
    expect(topDots(game).hr).toBe(true);
    game.employees[0]!.away = { ...away, temp: { name: 'Temp', salary: 100 } };
    expect(topDots(game).hr).toBe(false);
  });
});
