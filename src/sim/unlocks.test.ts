import { describe, expect, it } from 'vitest';
import { ACTIVE_REGIONS } from '../config/balance';
import { FEATURES, UNLOCKS } from '../config/unlocks';
import { buyLicense, createChannel, hire, placeRightsBid, planEvent, research, startCampaign, type ActionResult } from './actions';
import { growthBot, sensibleBot } from './bots';
import { runCheat } from './cheats';
import { createInitialState } from './newGame';
import { SAVE_VERSION, fromSaveFile, toSaveFile } from './save';
import { newAlerts, type GameState } from './state';
import { tick } from './tick';
import { canHire, featureOfRole, isUnlocked, lockedReason, regionOpen, unlockAll } from './unlocks';

const error = (result: ActionResult) => (result.ok ? '' : result.error);
const ok = (result: ActionResult): GameState => {
  if (!result.ok) throw new Error(result.error);
  return result.state;
};

/** A company on its first day with a channel on the air in Coaxia, and money. */
const station = (): GameState => ({ ...sensibleBot(createInitialState(1)), money: 2_000_000 });

/** Plays a bot from a new game and notes the day each thing opened. */
function play(bot: typeof growthBot, days: number, seed = 1): { state: GameState; opened: Record<string, number>; alerts: string[] } {
  let state = createInitialState(seed);
  const opened: Record<string, number> = {};
  const alerts: string[] = [];
  for (let day = 0; day < days; day++) {
    const next = tick(bot(state));
    for (const feature of next.unlocked) opened[feature] ??= next.day;
    alerts.push(...newAlerts(state, next).filter((m) => / (is|are) open: /.test(m.text)).map((m) => `${m.about}: ${m.text}`));
    state = next;
  }
  return { state, opened, alerts };
}

describe('what a new company can do (Phase 12e)', () => {
  it('starts with everything on the list still to open, each behind a level', () => {
    const s = createInitialState(1);
    expect(s.unlocked).toEqual([]);
    for (const feature of FEATURES) {
      expect(isUnlocked(s, feature)).toBe(false);
      expect(UNLOCKS[feature].level).toBeGreaterThan(0);
    }
    expect(Object.keys(UNLOCKS).sort()).toEqual([...FEATURES].sort());
    expect(lockedReason('sales')).toBe('Sales opens at level 1.');
    expect(lockedReason('regions')).toBe('More regions open at level 1.');
    expect(lockedReason('research')).toBe('Research opens at level 3.');
    expect(lockedReason('events')).toBe('Events of your own open at level 5.');
  });

  it('hires the people who make radio and keep the building going, and nobody for what is not open', () => {
    const s = station();
    for (const role of ['host', 'production', 'channelManager', 'cleaner', 'technician', 'maintenance'] as const) expect(canHire(s, role), role).toBe(true);
    for (const role of ['sales', 'marketing', 'researcher'] as const) {
      expect(canHire(s, role), role).toBe(false);
      const candidate = s.candidates.find((c) => c.role === role)!;
      expect(error(hire(s, candidate.id))).toBe(lockedReason(featureOfRole(role)!));
      expect(hire(unlockAll(s), candidate.id).ok).toBe(true);
    }
    // A manager belongs to a department: one for production can be hired, one for sales cannot.
    expect(canHire(s, 'manager', 'production')).toBe(true);
    expect(canHire(s, 'manager', 'sales')).toBe(false);
    const manager = s.candidates.find((c) => c.role === 'manager' && c.department && c.department !== 'production');
    if (manager) expect(error(hire(s, manager.id))).toMatch(/open at level/);
  });

  it('opens the heads of Marketing, Sales and HR at levels 4, 6 and 9 (#511): hiring and promotion follow them, Production and R&D stay as they were', () => {
    expect(featureOfRole('manager', 'marketing')).toBe('marketingManager');
    expect(featureOfRole('manager', 'sales')).toBe('salesManager');
    expect(featureOfRole('manager', 'hr')).toBe('hrManager');
    expect(featureOfRole('manager', 'production')).toBeNull();
    expect(featureOfRole('manager', 'research')).toBe('research');
    // The staff of a department open before its head.
    expect(featureOfRole('sales')).toBe('sales');
    expect([UNLOCKS.marketingManager.level, UNLOCKS.salesManager.level, UNLOCKS.hrManager.level]).toEqual([4, 6, 9]);
    const s = station();
    s.unlocked = ['sales', 'marketing', 'research'];
    for (const department of ['marketing', 'sales', 'hr'] as const) {
      expect(canHire(s, 'manager', department), department).toBe(false);
      const candidate = s.candidates.find((c) => c.role === 'manager' && c.department === department);
      if (candidate) expect(error(hire(s, candidate.id))).toBe(lockedReason(featureOfRole('manager', department)!));
      s.unlocked.push(featureOfRole('manager', department)!);
      expect(canHire(s, 'manager', department), department).toBe(true);
    }
    // HR is in the pool once a month, drawn after everyone else.
    expect(station().candidates.filter((c) => c.department === 'hr')).toHaveLength(1);
  });

  it('opens the head of Facilities at level 5 (#600), once a month in the pool', () => {
    expect(featureOfRole('manager', 'facilities')).toBe('facilityManager');
    expect(UNLOCKS.facilityManager.level).toBe(5);
    const s = station();
    expect(canHire(s, 'manager', 'facilities')).toBe(false);
    expect(lockedReason('facilityManager')).toMatch(/level 5/);
    expect(canHire({ ...s, unlocked: ['facilityManager'] }, 'manager', 'facilities')).toBe(true);
    expect(s.candidates.filter((c) => c.department === 'facilities')).toHaveLength(1);
  });

  it('sells the first license anywhere, and until more regions open no license outside that region', () => {
    for (const region of ACTIVE_REGIONS) {
      let s: GameState = { ...createInitialState(2), money: 2_000_000 };
      const made = createChannel(s, { name: 'First', logo: { shape: 'circle', color: '#6631d2', initials: 'F' }, medium: 'radio' });
      if (!made.ok) throw new Error(made.error);
      s = ok(buyLicense(made.state, made.id!, region));
      expect(s.licenses).toHaveLength(1);
      for (const other of ACTIVE_REGIONS) expect(regionOpen(s, other), `${region} → ${other}`).toBe(other === region);
      const elsewhere = ACTIVE_REGIONS.find((r) => r !== region)!;
      expect(error(buyLicense(s, made.id!, elsewhere))).toMatch(/can’t buy a license outside .+ yet\. More regions open at level 1\./);
      // Once regions are open it can.
      expect(buyLicense({ ...s, unlocked: ['regions'] }, made.id!, elsewhere).ok).toBe(true);
    }
  });

  it('refuses research, a campaign, an event and a bid for rights with the milestone that opens them', () => {
    const s = station();
    const channel = s.channels[0]!;
    expect(error(research(s, 'stereoBroadcast' as never))).toBe(lockedReason('research'));
    expect(error(startCampaign(s, { name: 'Test', targetId: channel.id, medium: 'newspaperSmall', regions: ['capital'], team: [], dailyBudget: 350, weeks: 8 }))).toBe(lockedReason('marketing'));
    expect(error(planEvent(s, { channelId: channel.id, name: 'Gig', kind: 'concert', venue: 'small', hostId: null, day: s.day + 30 }))).toBe(lockedReason('events'));
    expect(error(placeRightsBid(s, 'none', 1))).toBe(lockedReason('content'));
    // With everything open the same moves get past the lock, to whatever else stands in their way.
    const open = unlockAll(s);
    expect(error(startCampaign(open, { name: 'Test', targetId: channel.id, medium: 'newspaperSmall', regions: ['capital'], team: [], dailyBudget: 350, weeks: 8 }))).toMatch(/team/);
    expect(error(placeRightsBid(open, 'none', 1))).toMatch(/closed/);
  });
});

describe('what the levels open (Phase 12e, levels 0.20.0)', () => {
  it('opens more regions and sales with level 1 (the first profit), marketing with level 2 and research with level 3', () => {
    const { state, opened, alerts } = play(growthBot, 400);
    for (const feature of ['regions', 'sales', 'marketing', 'research'] as const) expect(opened[feature], feature).toBeDefined();
    const day = (id: string) => state.milestones.find((m) => m.id === id)!.day;
    expect(day('firstMonth') - day('onAir')).toBe(30);
    // Level 1 is reached with the first profit: 5 + 10 + 15 XP.
    expect(opened.regions).toBe(opened.sales);
    expect(opened.sales).toBe(day('firstProfit'));
    expect(opened.marketing!).toBeGreaterThanOrEqual(opened.sales!);
    expect(opened.research!).toBeGreaterThanOrEqual(opened.marketing!);
    // Nobody was hired for something before it was open.
    expect(state.employees.filter((e) => e.role === 'sales').every((e) => e.hiredOn >= opened.sales!)).toBe(true);
    expect(state.employees.filter((e) => e.role === 'marketing').every((e) => e.hiredOn >= opened.marketing!)).toBe(true);
    expect(state.employees.filter((e) => e.role === 'researcher').every((e) => e.hiredOn >= opened.research!)).toBe(true);
    // Each opening is news about the window it is in.
    expect(alerts.some((a) => a.startsWith('licenses: More regions are open'))).toBe(true);
    expect(alerts.some((a) => a.startsWith('sales: Sales is open'))).toBe(true);
    expect(alerts.some((a) => a.startsWith('marketing: Marketing is open'))).toBe(true);
    expect(alerts.some((a) => a.startsWith('research: Research is open'))).toBe(true);
    expect(new Set(alerts).size).toBe(alerts.length);
  });

  it('opens the content market with a TV license, whatever the level', () => {
    const { state } = play(growthBot, 60);
    // No television yet, so no content market.
    expect(state.licenses.some((l) => l.medium === 'tv')).toBe(false);
    expect(isUnlocked(state, 'content')).toBe(false);
    // A TV license opens it the next day.
    const withTv = structuredClone(state);
    withTv.licenses.push({ ...withTv.licenses[0]!, id: 'l-tv', medium: 'tv' });
    const next = tick(withTv);
    expect(next.milestones.some((m) => m.id === 'tvLicense')).toBe(true);
    expect(isUnlocked(next, 'content')).toBe(true);
    expect(newAlerts(withTv, next).some((m) => m.about === 'broadcast:content' && /The content market is open/.test(m.text))).toBe(true);
  });
});

describe('older games, and the way round (Phase 12e)', () => {
  it('opens everything in a game from before the locks', () => {
    const file = JSON.parse(JSON.stringify(toSaveFile(createInitialState(4), 0)));
    delete file.state.unlocked;
    const { version, state } = fromSaveFile({ ...file, version: 19 });
    expect(version).toBe(SAVE_VERSION);
    // Merchandise waits for its level again (the gift shop, #362), so a game below level 9 does not have it.
    const opened = state.level >= UNLOCKS.merchandise.level ? FEATURES : FEATURES.filter((f) => f !== 'merchandise');
    expect([...state.unlocked].sort()).toEqual([...opened].sort());
    // A game saved now keeps what it has opened.
    const mine = { ...createInitialState(4), unlocked: ['regions' as const] };
    expect(fromSaveFile(JSON.parse(JSON.stringify(toSaveFile(mine, 0)))).state.unlocked).toEqual(['regions']);
  });

  it('opens everything with a cheat code', () => {
    const result = runCheat(createInitialState(1), 'unlock');
    expect(result.ok).toBe(true);
    if (result.ok) for (const feature of FEATURES) expect(isUnlocked(result.state, feature)).toBe(true);
  });
});
