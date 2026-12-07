// What a manager wants (0.25.0, #671, part 1 of #612). Pure: worked out from skill and the building, so nothing is saved. A manager above
// DEMANDS.office.above wants a bigger management office with something worth looking at in it; above DEMANDS.floor.above also on the highest floor
// you have. Poaching, host contracts and morale read `unmetDemands`. Hosts get theirs in #672.

import { DEMANDS } from '../config/balance';
import { furnitureSpec, tileCount } from '../config/office';
import { ownDesk } from './office';
import type { Employee, GameState } from './state';

/** The same managers `isPoachableManager` (poaching.ts) names; not imported, as poaching reads this file and upkeep does too. */
const isManager = (e: Pick<Employee, 'role'>) => e.role === 'channelManager' || e.role === 'manager';

export interface Demand {
  kind: 'tiles' | 'floor' | 'worth';
  /** The number asked for: tiles, a floor, or euros of pieces. */
  needs: number;
  met: boolean;
  /** What is asked, for the Staff screen: "20 tiles". */
  text: string;
}

const formatEuro = (n: number) => `€${Math.round(n).toLocaleString('en-IE')}`;

/** What a manager's office has to be to satisfy them, and whether theirs is. A manager without an office of their own meets nothing. */
export function demandsOf(state: GameState, e: Employee): Demand[] {
  if (!isManager(e) || e.skill <= DEMANDS.office.above) return [];
  const office = ownDesk(state, e);
  const room = office?.room.type === 'managementOffice' ? office.room : undefined;
  const list: Demand[] = [];
  const { tiles, worth } = DEMANDS.office;
  list.push({ kind: 'tiles', needs: tiles, met: !!room && tileCount(room) >= tiles, text: `${tiles} tiles` });
  if (e.skill > DEMANDS.floor.above) list.push({ kind: 'floor', needs: state.floorsUnlocked, met: !!room && room.floor === state.floorsUnlocked, text: `floor ${state.floorsUnlocked}` });
  const pieces = room ? room.furniture.filter((f) => f.id !== office!.item.id).reduce((sum, f) => sum + furnitureSpec(f.type).cost, 0) : 0;
  list.push({ kind: 'worth', needs: worth, met: pieces >= worth, text: `${formatEuro(worth)} of pieces` });
  return list;
}

/** How many of someone's demands are not met. */
export const unmetDemands = (state: GameState, e: Employee): number => demandsOf(state, e).filter((d) => !d.met).length;

/** What the unmet demands are, in words: "a bigger office and a higher floor". */
export function wantedText(state: GameState, e: Employee): string {
  const words = { tiles: 'a bigger office', floor: 'a higher floor', worth: 'something nice to look at' } as const;
  const list = demandsOf(state, e).filter((d) => !d.met).map((d) => words[d.kind]);
  return list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}
