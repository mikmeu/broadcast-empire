import { describe, expect, it } from 'vitest';
import { EVENT_BROADCAST } from '../config/balance';
import { sensibleBot } from './bots';
import { eventBroadcastLift } from './eventBroadcast';
import { ownEventFixture } from './fixtures';
import { createInitialState } from './newGame';
import type { GameState } from './state';
import { advance, tick } from './tick';
import { unlockAll } from './unlocks';

/** The sensible bot's radio station after a week on the air, and a second channel of its own, a copy on TV. */
function twoChannels(): GameState {
  const g = structuredClone(advance(unlockAll(sensibleBot(createInitialState(1))), 8));
  g.money = 2_000_000;
  const base = g.channels[0]!;
  g.channels.push({ ...structuredClone(base), id: 'ch-second', name: 'Second Channel', medium: 'tv' });
  g.licenses.push({ ...structuredClone(g.licenses.find((l) => l.channelId === base.id)!), id: 'lic-second', channelId: 'ch-second', medium: 'tv' });
  return g;
}

/** The evening slot of the second channel on the day after `s`, with an event held that day on the main channel, broadcast on the second or not. */
function evening(s: GameState, broadcastOn: string | null, slot = 3) {
  const day = s.day + 1;
  const withEvent = { ...s, ownEvents: [ownEventFixture({ id: 'ev-b', channelId: s.channels[0]!.id, day, status: 'planned', broadcastOn, broadcastName: broadcastOn ? 'Second Channel' : null, venue: 'small' })] };
  // The first tick simulates today and then holds the event; the second simulates the day of the event.
  const first = tick(withEvent);
  expect(first.ownEvents[0]!.status).toBe('held');
  const done = tick(first);
  return done.lastDay!.channels.find((c) => c.channelId === 'ch-second')!.slots[slot]!;
}

describe('an event broadcast on a second channel (#536)', () => {
  it('lifts the evening slot of that channel on the day of the event, and only the evening slot', () => {
    const s = { ...twoChannels() };
    s.channels[0]!.schedule = s.channels[0]!.schedule.map((id) => id);
    expect(eventBroadcastLift(s, 'ch-second', 3)).toBe(1);
    const held = { ...s, ownEvents: [ownEventFixture({ day: s.day, broadcastOn: 'ch-second', broadcastName: 'Second Channel' })] };
    expect(eventBroadcastLift(held, 'ch-second', 3)).toBe(EVENT_BROADCAST.lift);
    expect(eventBroadcastLift(held, 'ch-second', 2)).toBe(1);
    expect(eventBroadcastLift(held, 'ch-second', 4)).toBe(1);
    // Another channel, another day, a planned or a called-off event: nothing.
    expect(eventBroadcastLift(held, s.channels[0]!.id, 3)).toBe(1);
    expect(eventBroadcastLift({ ...held, day: held.day + 1 }, 'ch-second', 3)).toBe(1);
    expect(eventBroadcastLift({ ...held, ownEvents: [{ ...held.ownEvents[0]!, status: 'planned' }] }, 'ch-second', 3)).toBe(1);
    expect(eventBroadcastLift({ ...held, ownEvents: [{ ...held.ownEvents[0]!, status: 'calledOff' }] }, 'ch-second', 3)).toBe(1);
  });

  it('draws more listeners in the evening of the day it is held, and not in the other slots', () => {
    const s = twoChannels();
    const lifted = evening(s, 'ch-second');
    const plain = evening(s, null);
    expect(lifted.programName).not.toBe('Rerun');
    expect(lifted.listeners).toBeGreaterThan(plain.listeners);
    expect(evening(s, 'ch-second', 2).listeners).toBe(evening(s, null, 2).listeners);
  });

  it('does not lift a rerun or an empty evening slot', () => {
    const s = twoChannels();
    s.channels[1]!.schedule = s.channels[1]!.schedule.map((id, slot) => (slot === 3 ? null : id));
    const lifted = evening(s, 'ch-second');
    const plain = evening(s, null);
    expect(lifted.programName).toBe('Rerun');
    expect(lifted.listeners).toBe(plain.listeners);
  });
});
