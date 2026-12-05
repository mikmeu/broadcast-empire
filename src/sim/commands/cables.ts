// The cables of the building, drawn by the player (0.24.0, #516).

import { UNLOCKS } from '../../config/unlocks';
import { cableCheck, wireStudio } from '../control';
import { controlRoomOf, findRoom, isTvStudio } from '../office';
import type { GameState } from '../state';
import { isUnlocked } from '../unlocks';
import { type ActionResult, act, fail } from './core';

/** Draws a cable between two points of the Cables window, dragged from either end. Free and at once; a line that goes nowhere is refused, with the reason. */
export function drawCable(state: GameState, a: string, b: string): ActionResult {
  return act(state, (draft) => {
    const check = cableCheck(draft, a, b);
    if (!check.ok) return fail(check.error);
    if (draft.wires.some((w) => w.from === check.from && w.to === check.to)) return fail('That cable is drawn already.');
    draft.wires.push({ from: check.from, to: check.to });
  });
}

/** Takes a drawn cable away, whichever end is named. */
export function removeCable(state: GameState, a: string, b: string): ActionResult {
  return act(state, (draft) => {
    const before = draft.wires.length;
    draft.wires = draft.wires.filter((w) => !((w.from === a && w.to === b) || (w.from === b && w.to === a)));
    if (draft.wires.length === before) return fail('There is no such cable.');
  });
}

/** Draws every cable of one studio, up to master control (from the level the button opens). The line from master control to the antenna stays yours. */
export function connectStudio(state: GameState, roomId: string): ActionResult {
  return act(state, (draft) => {
    if (!isUnlocked(draft, 'connectStudio')) return fail(`This opens at level ${UNLOCKS.connectStudio.level}.`);
    const room = findRoom(draft, roomId);
    if (!room) return fail('You don’t have this room.');
    if (!draft.rooms.some((r) => r.type === 'masterControl')) return fail('Build a master control room first: the cables go to it.');
    if (isTvStudio(room.type) && !controlRoomOf(draft, roomId)) return fail('This studio has no control room next door yet.');
    if (wireStudio(draft, roomId) === 0) return fail('Nothing to draw here: this studio has no cable left to draw.');
  });
}
