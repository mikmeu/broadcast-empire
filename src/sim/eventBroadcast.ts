// An event broadcast on a second channel (0.24.0, #536): on the day it is held, the evening show of that channel draws more. It is worked out from the
// date and the saved events (`GameState.ownEvents`), nothing is saved. This file reads the state directly and does not import ownEvents.ts (which
// imports broadcast.ts): that would be a cycle, as it would be for busySpells.ts.

import { EVENT_BROADCAST } from '../config/balance';
import type { GameState, Id } from './state';

/** Whether a held event of today is broadcast on this channel. */
export const carriesEvent = (state: GameState, channelId: Id): boolean =>
  state.ownEvents.some((e) => e.status === 'held' && e.day === state.day && e.broadcastOn === channelId);

/** How much more the evening show of a channel draws today: the lift while it carries an event, 1 in any other slot or on any other day. A rerun is not lifted: the caller asks only for a real show. */
export const eventBroadcastLift = (state: GameState, channelId: Id, slot: number): number =>
  slot === EVENT_BROADCAST.slot && carriesEvent(state, channelId) ? EVENT_BROADCAST.lift : 1;
