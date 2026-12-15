// Where each point of the cable drawing stands in the office (0.24.0, #548): the piece behind it, or the middle of its room.

import type { FurnitureType } from '../config/office';
import { cablePlan, type ChainKind } from '../sim/control';
import { buildingOf, footprint } from '../sim/office';
import type { GameState, RentedRoom } from '../sim/state';
import { ANTENNA_Z, DISH_Z } from './helipad';

/** A place in the office: the floor (the roof is the one above the top floor) and the x and z of the world. */
export interface CableSpot {
  floor: number;
  x: number;
  z: number;
}

/** The piece each kind of point stands for. */
const PIECE: Partial<Record<ChainKind, FurnitureType>> = { video: 'controlDesk', audio: 'audioMixer', studio: 'mixingDesk', board: 'switchBoard', security: 'securityMonitors', mcr: 'mcrDesk' };

/** The points that are a piece of their own, found by its id: a camera, a microphone, a security camera, a rack, a PC. */
const BY_ID: readonly ChainKind[] = ['camera', 'mic', 'seccam', 'server', 'pc'];

/**
 * Where a point of `cablePlan` is: the camera, the microphone, the control desk, the audio mixer (of a control room, or the one a radio studio
 * borrows, named by its item id), the mixing desk, the master control desk; the antenna and the dish are on the roof. A unit
 * that is missing puts the point in the middle of its room. Null for a point that is not in the plan.
 */
export function cableSpot(state: GameState, pointId: string): CableSpot | null {
  const building = buildingOf(state);
  const roof = building.floors + 1;
  if (pointId === 'antenna') return { floor: roof, x: building.w - 4, z: ANTENNA_Z };
  if (pointId === 'dish') return { floor: roof, x: building.w - 10, z: DISH_Z };
  const point = cablePlan(state).points.find((p) => p.id === pointId);
  const room: RentedRoom | undefined = point?.room ? state.rooms.find((r) => r.roomId === point.room) : undefined;
  if (!point || !room) return null;
  const itemId = pointId.slice(pointId.indexOf(':') + 1);
  const type = PIECE[point.kind];
  // A control room's unit is named by the room, a borrowed mixer by its item, a camera or a microphone by itself.
  const piece = BY_ID.includes(point.kind) ? room.furniture.find((f) => f.id === itemId) : type ? room.furniture.find((f) => f.type === type && (itemId === room.roomId || f.id === itemId)) : undefined;
  if (!piece || point.missing) return { floor: room.floor, x: room.x + room.w / 2, z: room.y + room.h / 2 };
  const size = footprint(piece.type, piece.turn);
  return { floor: room.floor, x: room.x + piece.x + size.w / 2, z: room.y + piece.y + size.h / 2 };
}
