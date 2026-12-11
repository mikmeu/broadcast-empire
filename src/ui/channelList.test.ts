import { describe, expect, it } from 'vitest';
import { createChannel, type ActionResult } from '../sim/actions';
import { createInitialState } from '../sim/newGame';
import type { GameState } from '../sim/state';
import { channelRatings, channelRows, shownChannel } from './channelList';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

const logo = { shape: 'circle' as const, color: '#000', initials: 'T' };

function withChannels(): GameState {
  let s = createInitialState(1);
  s = ok(createChannel(s, { name: 'First FM', logo, medium: 'radio' }));
  return s;
}

describe('the list of channels (#733)', () => {
  it('has a row per channel with its medium, no manager, no licence and a dash before the first report', () => {
    const rows = channelRows(withChannels());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ medium: 'radio', manager: null, audience: null, licenses: 0 });
    expect(rows[0]!.offAir).toBe('No license');
  });

  it('averages the listeners per slot of the latest weekly report', () => {
    const s = withChannels();
    const channel = s.channels[0]!;
    const slot = (listeners: number) => ({ programName: 'x', listeners, share: 0 });
    s.weeklyReports = [
      { fromDay: 0, days: 7, channels: [{ channelId: channel.id, name: channel.name, ownerId: 'player', isPlayer: true, medium: 'radio', slots: [slot(100)] }] },
      { fromDay: 7, days: 7, channels: [{ channelId: channel.id, name: channel.name, ownerId: 'player', isPlayer: true, medium: 'radio', slots: [slot(100), slot(300)] }] },
    ] as unknown as GameState['weeklyReports'];
    expect(channelRows(s)[0]!.audience).toBe(200);
  });

  it('shows the open channel, and the list when it no longer exists', () => {
    const s = withChannels();
    const id = s.channels[0]!.id;
    expect(shownChannel(s, id)?.id).toBe(id);
    expect(shownChannel(s, null)).toBeNull();
    expect(shownChannel({ ...s, channels: [] }, id)).toBeNull();
  });
});

describe('a channel’s ratings (#734)', () => {
  const slot = (listeners: number) => ({ programName: 'x', listeners, share: 0 });
  const row = (channelId: string, listeners: number, medium: 'radio' | 'tv' = 'radio', isPlayer = false) => ({
    channelId, name: channelId, ownerId: isPlayer ? 'player' : 'rival', isPlayer, medium, slots: [slot(listeners)], revenue: 50, unsold: 0.25,
  });
  const report = (fromDay: number, ...channels: ReturnType<typeof row>[]) => ({ fromDay, days: 7, channels });

  it('is null before the first report, and for a channel the report does not name', () => {
    const s = withChannels();
    const id = s.channels[0]!.id;
    expect(channelRatings(s, id)).toBeNull();
    s.weeklyReports = [report(0, row('other', 10))] as unknown as GameState['weeklyReports'];
    expect(channelRatings(s, id)).toBeNull();
  });

  it('ranks the channel among those of its medium and gives its share', () => {
    const s = withChannels();
    const id = s.channels[0]!.id;
    s.weeklyReports = [report(0, row(id, 200, 'radio', true), row('a', 600), row('b', 200), row('tv', 9000, 'tv'))] as unknown as GameState['weeklyReports'];
    const facts = channelRatings(s, id)!;
    expect(facts).toMatchObject({ average: 200, rank: 2, of: 3, share: 0.2, revenue: 50, unsold: 0.25 });
  });

  it('gives one trend point per report, in week order', () => {
    const s = withChannels();
    const id = s.channels[0]!.id;
    s.weeklyReports = [report(0, row(id, 100)), report(7, row('a', 5)), report(14, row(id, 300))] as unknown as GameState['weeklyReports'];
    expect(channelRatings(s, id)!.trend).toEqual([
      { fromDay: 0, audience: 100 },
      { fromDay: 14, audience: 300 },
    ]);
  });
});
