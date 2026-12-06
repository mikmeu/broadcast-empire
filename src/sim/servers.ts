// Servers for PCs, channels and streaming (0.25.0, #634): from the PC era every licensed channel needs a server rack with a
// line to master control, and every 15 PCs share a rack. This file holds only the rule, so that `staff.ts` and `control.ts`
// can both read it (it imports `office.ts` and no more).

import { SERVERS } from '../config/balance';
import { formatDate } from './calendar';
import { boardWorks, inGrace, inOrder, inReach, isBroken, isFurnished, switchBoards } from './office';
import { ownsTech } from './tech';
import type { Furniture, GameState, Id, RentedRoom } from './state';

/** What the player is told when the research is done, and what an older game is told (see the migration). */
export const serversWarning = (until: number): string =>
  `From now on every channel needs a server, and every ${SERVERS.pcsPerRack} PCs share one: a server rack in a library, with a cable to master control. Do it before ${formatDate(until)}, or channels go off the air and PCs work like typewriters.`;

/** A piece with the room it stands in. */
export interface Placed {
  room: RentedRoom;
  item: Furniture;
}

/** The server racks of the company's libraries, in the order of the building (broken ones too: their lines are kept). */
export const rackList = (state: GameState): Placed[] =>
  inOrder(state.rooms).filter((r) => r.type === 'library').flatMap((room) => room.furniture.filter((f) => f.type === 'serverRack').map((item) => ({ room, item })));

/** A PC: a workstation in an office or a writer's place in a writers' room, of tier 3 or more. */
export const isPc = (room: RentedRoom, item: Furniture): boolean => item.tier >= 3 && ((room.type === 'office' && item.type === 'workstation') || (room.type === 'writersRoom' && item.type === 'writingDesk'));

/** The PCs of the company, in the order of the building. */
export const pcList = (state: GameState): Placed[] =>
  inOrder(state.rooms).flatMap((room) => room.furniture.filter((f) => isPc(room, f)).map((item) => ({ room, item })));

/** Whether the rule is in force: the company has the research Personal computer and its grace is over. */
export const serversRequired = (state: GameState): boolean => ownsTech(state, 'personalComputer') && !inGrace(state, 'servers');

const wired = (state: GameState, from: string, to: string) => (state.wires ?? []).some((w) => w.from === from && w.to === to);

/** The master control room the cables go to: the one that serves, or else the first there is (as in `control.ts`). */
const mcrIdOf = (state: GameState): string | null => {
  const rooms = inOrder(state.rooms).filter((r) => r.type === 'masterControl');
  const room = rooms.find((r) => isFurnished(r)) ?? rooms[0];
  return room ? `mcr:${room.roomId}` : null;
};

/** The racks that work and have their line to master control drawn. */
export function fedRacks(state: GameState): Placed[] {
  const mcr = mcrIdOf(state);
  return mcr ? rackList(state).filter((r) => !isBroken(r.item) && wired(state, `server:${r.item.id}`, mcr)) : [];
}

/** How many channels have a server: the racks that work and are drawn to master control, one channel each. */
export const channelServers = (state: GameState): number => fedRacks(state).length * SERVERS.channelsPerRack;

/** The racks that serve the streaming service: every working rack, and once servers are required only those drawn to master control. */
export const streamingRacks = (state: GameState): Furniture[] => (serversRequired(state) ? fedRacks(state) : rackList(state).filter((r) => !isBroken(r.item))).map((r) => r.item);

interface Memo {
  rooms: unknown;
  wires: unknown;
  day: number;
  unserved: Set<Id>;
}
const memo = new WeakMap<GameState, Memo>();

/** The PCs that have a place on a working rack, by the id of the piece: each PC takes the first rack it reaches with a place left. */
export function servedPcs(state: GameState): Set<Id> {
  const racks = rackList(state).filter((r) => !isBroken(r.item));
  const boards = switchBoards(state).filter(boardWorks);
  const left = new Map(racks.map((r) => [r.item.id, SERVERS.pcsPerRack]));
  const served = new Set<Id>();
  for (const { room, item } of pcList(state)) {
    const unit = `pc:${item.id}`;
    const reachable = boards.filter((b) => inReach(room, item, b) && wired(state, unit, `board:${b.roomId}`));
    const rack = racks.find(
      (r) =>
        (left.get(r.item.id) ?? 0) > 0 &&
        ((wired(state, unit, `server:${r.item.id}`) && inReach(room, item, r.room)) || reachable.some((b) => wired(state, `board:${b.roomId}`, `server:${r.item.id}`))),
    );
    if (!rack) continue;
    left.set(rack.item.id, left.get(rack.item.id)! - 1);
    served.add(item.id);
  }
  return served;
}

/**
 * The PCs that work like electric typewriters because they have no server (empty before the rule is in force). It is kept for
 * the state it is asked about, as `effectiveSkill` asks once for each person.
 */
export function unservedPcs(state: GameState): Set<Id> {
  if (!serversRequired(state)) return new Set();
  const kept = memo.get(state);
  if (kept && kept.rooms === state.rooms && kept.wires === state.wires && kept.day === state.day) return kept.unserved;
  const served = servedPcs(state);
  const unserved = new Set(pcList(state).filter((p) => !served.has(p.item.id)).map((p) => p.item.id));
  memo.set(state, { rooms: state.rooms, wires: state.wires, day: state.day, unserved });
  return unserved;
}
