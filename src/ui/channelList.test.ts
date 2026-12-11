import { describe, expect, it } from 'vitest';
import { createChannel, type ActionResult } from '../sim/actions';
import { createInitialState } from '../sim/newGame';
import type { GameState } from '../sim/state';
import { channelRows, shownChannel } from './channelList';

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
