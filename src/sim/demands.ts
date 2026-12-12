// What a manager or a host wants (0.25.0, #671 and #672, parts 1 and 2 of #612). Pure: worked out from skill, fame and the building, so nothing is saved.
// A manager above DEMANDS.office.above wants a bigger management office with something worth looking at in it; above DEMANDS.floor.above also on the
// highest floor you have. A host above DEMANDS.host.room wants a dressing room of their own, above .size a bigger or better-furnished one, above .toilet
// toilets next door to it. Above DEMANDS.parking.above a manager also wants a parking bay of their own (#673), above DEMANDS.helicopter.above an executive helicopter (#674). Poaching, host contracts and morale read `unmetDemands`.

import { DEMANDS } from '../config/balance';
import { furnitureSpec, tileCount, type FurnitureType } from '../config/office';
import { isFurnished, ownDesk, sharesWall } from './office';
import type { Employee, GameState, Id, RentedRoom } from './state';

/** The same managers `isPoachableManager` (poaching.ts) names; not imported, as poaching reads this file and upkeep does too. */
const isManager = (e: Pick<Employee, 'role'>) => e.role === 'channelManager' || e.role === 'manager';

/** What a make-up needs rather than what makes a dressing room nice: these pieces do not count as extras. */
const NOT_EXTRAS: readonly FurnitureType[] = ['makeupTable', 'clothesRail', 'securityCamera', 'domeCamera'];

export interface Demand {
  kind: 'tiles' | 'floor' | 'worth' | 'room' | 'size' | 'toilet' | 'parking' | 'helicopter';
  /** The number asked for: tiles, a floor, or euros of pieces. */
  needs: number;
  met: boolean;
  /** What is asked, for the Staff screen: "20 tiles". */
  text: string;
}

const formatEuro = (n: number) => `€${Math.round(n).toLocaleString('en-IE')}`;

/** The furnished dressing room that is set for this host, if there is one (#672). */
export function privateRoomOf(state: GameState, hostId: Id): RentedRoom | undefined {
  return state.rooms.find((r) => r.type === 'dressingRoom' && r.hostId === hostId && isFurnished(r));
}

/** What the extra pieces in a dressing room cost: everything but the make-up tables, clothes rails and cameras. */
export const extrasWorth = (room: RentedRoom): number => room.furniture.filter((f) => !NOT_EXTRAS.includes(f.type)).reduce((sum, f) => sum + furnitureSpec(f.type).cost, 0);

function hostDemands(state: GameState, e: Employee): Demand[] {
  const { room: askRoom, size, toilet, tiles, worth } = DEMANDS.host;
  const list: Demand[] = [];
  if (e.fame <= askRoom) return list;
  const room = privateRoomOf(state, e.id);
  list.push({ kind: 'room', needs: 1, met: !!room, text: 'a dressing room of their own' });
  if (e.fame > size) list.push({ kind: 'size', needs: tiles, met: !!room && (tileCount(room) >= tiles || extrasWorth(room) >= worth), text: `${tiles} tiles or ${formatEuro(worth)} of pieces` });
  if (e.fame > toilet) list.push({ kind: 'toilet', needs: 1, met: !!room && state.rooms.some((r) => r.type === 'toilets' && isFurnished(r) && sharesWall(r, room)), text: 'toilets next door' });
  return list;
}

/** What a manager's office or a host's dressing room has to be to satisfy them, and whether it is. A manager without an office of their own meets nothing. */
export function demandsOf(state: GameState, e: Employee): Demand[] {
  if (e.role === 'host') return hostDemands(state, e);
  if (!isManager(e) || e.skill <= DEMANDS.office.above) return [];
  const office = ownDesk(state, e);
  const room = office?.room.type === 'managementOffice' ? office.room : undefined;
  const list: Demand[] = [];
  const { tiles, worth } = DEMANDS.office;
  list.push({ kind: 'tiles', needs: tiles, met: !!room && tileCount(room) >= tiles, text: `${tiles} tiles` });
  if (e.skill > DEMANDS.floor.above) list.push({ kind: 'floor', needs: state.floorsUnlocked, met: !!room && room.floor === state.floorsUnlocked, text: `floor ${state.floorsUnlocked}` });
  const pieces = room ? room.furniture.filter((f) => f.id !== office!.item.id).reduce((sum, f) => sum + furnitureSpec(f.type).cost, 0) : 0;
  list.push({ kind: 'worth', needs: worth, met: pieces >= worth, text: `${formatEuro(worth)} of pieces` });
  if (e.skill > DEMANDS.parking.above) list.push({ kind: 'parking', needs: 1, met: e.parkingBay != null, text: 'a parking space' });
  if (e.skill > DEMANDS.helicopter.above) list.push({ kind: 'helicopter', needs: 1, met: state.executiveHelicopter !== null, text: 'a company helicopter' });
  return list;
}

/** How many of someone's demands are not met. */
export const unmetDemands = (state: GameState, e: Employee): number => demandsOf(state, e).filter((d) => !d.met).length;

/** What the unmet demands are, in words: "a bigger office and a higher floor". */
export function wantedText(state: GameState, e: Employee): string {
  const words = {
    tiles: 'a bigger office',
    floor: 'a higher floor',
    worth: 'something nice to look at',
    room: 'a dressing room of their own',
    size: 'a bigger dressing room',
    toilet: 'toilets next to it',
    parking: 'a parking space of their own',
    helicopter: 'a company helicopter',
  } as const;
  const list = demandsOf(state, e).filter((d) => !d.met).map((d) => words[d.kind]);
  return list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}
