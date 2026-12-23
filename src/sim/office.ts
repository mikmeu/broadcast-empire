import { RENT_PER_TILE, SWITCH_BOARD } from '../config/balance';
import { furnitureSpec, mountOf, WALL_EDGES, BUILDINGS, mapBuilding,CONTROL_ROOM_KIT, ROOM_TYPE_NAMES, inText, inRoom, partsOf, tileCount, DOOR_WIDTH, GUEST_DESK_TIER, ONE_DESK_ROOMS, RECEPTION, REMOTE_DESKS, STANDS_IN_FOR, coreOf, receptionOf, STUDIO_REQUIREMENTS, isStudioType, type Building, type FurnitureType, type Rect, type RoomLayout, type RoomShape, type RoomType } from '../config/office';
import { costFactor, regionCostFactor } from './difficulty';
import type { Department, Employee, Furniture, GameState, GraceRule, Id, RentedRoom, Role } from './state';
import { notWorking } from './teams';

/** The office building a company is in: one of the written ones, or (`map`) the one of the custom map the game is played on (src/mods/playMap.ts). */
export const buildingOf = (state: Pick<GameState, 'building'>): Building => (state.building === 'map' ? mapBuilding() : BUILDINGS[state.building]);

/** What a room costs a month: by its floor area, and the difficulty. A room that comes with the building costs nothing. */
export function monthlyRent(room: Pick<RoomShape, 'w' | 'h' | 'parts'> & { fixed?: unknown }, game: Pick<GameState, 'difficulty'> & Partial<Pick<GameState, 'headquarters'>>): number {
  return room.fixed ? 0 : Math.round((tileCount(room) * rentPerTile(game)) / 10) * 10;
}

/** The rent of one tile a month, in this game. */
export const rentPerTile = (game: Pick<GameState, 'difficulty'> & Partial<Pick<GameState, 'headquarters'>>) => RENT_PER_TILE * costFactor(game) * regionCostFactor(game);

/** A room as it is when the player gets it: empty and clean, where the floor plan has it. */
export function newRoom(layout: RoomLayout): RentedRoom {
  const { id, name, floor, x, y, w, h, door, fixed, parts } = layout;
  return { roomId: id, name, floor, x, y, w, h, ...(parts && { parts: parts.map((p) => ({ ...p })) }), door: { ...door }, ...(fixed && { fixed: true as const }), type: fixed ?? null, furniture: [], cleanliness: 100, issue: null };
}

/**
 * A room the player has: one they rent, or one that comes with the building.
 * The reception is always there; it only gets an entry of its own in the
 * state once something is placed in it.
 */
export function findRoom(state: GameState, roomId: string): RentedRoom | undefined {
  return state.rooms.find((r) => r.roomId === roomId) ?? (roomId === RECEPTION.id ? newRoom(receptionOf(buildingOf(state))) : undefined);
}

/** A room of the game as a place on the floor plan. */
export function layoutOf(room: RentedRoom): RoomLayout {
  const { roomId, name, floor, x, y, w, h, door, fixed, type, parts } = room;
  return { id: roomId, name, floor, x, y, w, h, ...(parts && { parts }), door, ...(fixed && type && { fixed: type }) };
}

/** The order of the building: floor by floor, each floor row by row from the north and left to right; what comes with the building last. */
export function inOrder<T extends RoomShape & { fixed?: unknown }>(rooms: readonly T[]): T[] {
  return [...rooms].sort((a, b) => Number(Boolean(a.fixed)) - Number(Boolean(b.fixed)) || a.floor - b.floor || a.y - b.y || a.x - b.x);
}

/**
 * Everything on the floor plan, in the order of the building: the rooms the
 * player has built, where they are, and the reception. The rest of every
 * floor is corridor.
 */
export function floorPlan(state: GameState): RoomLayout[] {
  const hall = state.rooms.some((r) => r.roomId === RECEPTION.id) ? [] : [receptionOf(buildingOf(state))];
  return inOrder([...state.rooms.map(layoutOf), ...hall]);
}

/** A room on the floor plan by its id. */
export const roomLayout = (state: GameState, id: string): RoomLayout | undefined => floorPlan(state).find((r) => r.id === id);

/** What a room is called. */
export const roomName = (state: GameState, id: string): string => roomLayout(state, id)?.name ?? 'a room that is gone';

/** Every room the player has, with the rooms that come with the building, in the order of the building. */
export function allRooms(state: GameState): RentedRoom[] {
  return floorPlan(state).flatMap((layout) => findRoom(state, layout.id) ?? []);
}

/** Whether two rooms are next door to each other: on the same floor, with a stretch of wall in common. */
export function sharesWall(a: RoomShape, b: RoomShape): boolean {
  return sharedWall(a, b) > 0;
}

/** How many tiles long the wall is that two rooms have in common: part by part, 0 if they are not next door. */
export function sharedWall(a: RoomShape, b: RoomShape): number {
  if (a.floor !== b.floor) return 0;
  const overlap = (from1: number, size1: number, from2: number, size2: number) => Math.max(0, Math.min(from1 + size1, from2 + size2) - Math.max(from1, from2));
  let length = 0;
  for (const p of partsOf(a)) {
    for (const q of partsOf(b)) {
      if (p.x + p.w === q.x || q.x + q.w === p.x) length += overlap(p.y, p.h, q.y, q.h);
      if (p.y + p.h === q.y || q.y + q.h === p.y) length += overlap(p.x, p.w, q.x, q.w);
    }
  }
  return length;
}

/** The rooms next door to a room, in the order of the building. The hall of the building is no room next door. */
export function adjacentRooms(state: GameState, id: string): RoomLayout[] {
  const room = roomLayout(state, id);
  return room ? floorPlan(state).filter((r) => r.id !== id && !r.fixed && sharesWall(r, room)) : [];
}

/** The tiles a piece of furniture covers when turned: a quarter turn swaps its width and depth. */
export function footprint(type: FurnitureType, turn = 0): { w: number; h: number } {
  const { w, h } = furnitureSpec(type);
  return turn % 2 === 0 ? { w, h } : { w: h, h: w };
}

type Door = RoomShape['door'];

/** The tiles a door of a room opens between: the ones just inside it and the ones just outside. A door in the middle of a tile's side has one of each; one on the line between two tiles has two. */
export function doorTiles(room: Rect & { parts?: readonly Rect[] }, door: Door): { inside: [x: number, y: number][]; outside: [x: number, y: number][] } | null {
  if (!room.parts) return doorTilesOfRect(room, door);
  // A room of parts has its door on an outer edge of one of them: the tiles outside it are not the room's own.
  for (const part of room.parts) {
    const tiles = doorTilesOfRect(part, door);
    if (tiles && tiles.outside.every(([x, y]) => !inRoom(room, x, y))) return tiles;
  }
  return null;
}

function doorTilesOfRect(room: Rect, door: Door): { inside: [x: number, y: number][]; outside: [x: number, y: number][] } | null {
  const half = DOOR_WIDTH / 2;
  const span = (at: number) => {
    const tiles: number[] = [];
    for (let t = Math.floor(at - half + 1e-9); t < at + half - 1e-9; t++) tiles.push(t);
    return tiles;
  };
  const along = (at: number, from: number, to: number) => Number.isInteger(at * 2) && at - half >= from && at + half <= to;
  if (door.z === room.y || door.z === room.y + room.h) {
    if (!along(door.x, room.x, room.x + room.w)) return null;
    const north = door.z === room.y;
    return { inside: span(door.x).map((x) => [x, north ? room.y : room.y + room.h - 1]), outside: span(door.x).map((x) => [x, north ? room.y - 1 : room.y + room.h]) };
  }
  if (door.x === room.x || door.x === room.x + room.w) {
    if (!along(door.z, room.y, room.y + room.h)) return null;
    const west = door.x === room.x;
    return { inside: span(door.z).map((y) => [west ? room.x : room.x + room.w - 1, y]), outside: span(door.z).map((y) => [west ? room.x - 1 : room.x + room.w, y]) };
  }
  return null;
}

/**
 * The tiles of a room that have to stay clear of furniture, on the floor as
 * a whole: the ones in front of its own door, the ones a door of another room
 * opens onto (a room beside the hall can have its door there), and in the
 * hall the one where people come in from the entrance.
 */
export function doorways(state: GameState, room: RentedRoom): [x: number, y: number][] {
  const own = doorTiles(room, room.door)?.inside ?? [];
  const others = state.rooms.filter((r) => r.floor === room.floor && r.roomId !== room.roomId).flatMap((r) => doorTiles(r, r.door)?.outside ?? []);
  const entrance: [number, number][] = room.roomId === RECEPTION.id ? [[coreOf(buildingOf(state)).entry.x, coreOf(buildingOf(state)).entry.y]] : [];
  return [...own, ...others, ...entrance].filter(([x, y]) => inRoom(room, x, y));
}

/**
 * Why a piece doesn't fit at (x, y) of a room with this turn, going by the
 * room and what stands in it alone, or null if it fits. `ignoreId` leaves one
 * piece out of the check, for turning or moving it. A room that holds one desk
 * (0.16.0) takes no second one, unless `oneDesk` is false: for the migrations
 * of saves from before that rule.
 */
export function fitError(room: RentedRoom, type: FurnitureType, x: number, y: number, turn = 0, ignoreId?: Id, oneDesk = true): string | null {
  const spec = furnitureSpec(type);
  const size = footprint(type, turn);
  if (!room.type) return 'Choose a room type first.';
  if (!spec.rooms.includes(room.type)) return `${spec.name} doesn't belong in this room.`;
  if (x < 0 || y < 0 || x + size.w > room.w || y + size.h > room.h) return 'It doesn’t fit there.';
  if (room.parts) {
    for (let tx = 0; tx < size.w; tx++) for (let ty = 0; ty < size.h; ty++) if (!inRoom(room, room.x + x + tx, room.y + y + ty)) return 'It doesn’t fit there.';
  }
  if (oneDesk && ONE_DESK_ROOMS[room.type] === type && room.furniture.some((f) => f.type === type && f.id !== ignoreId)) return `A ${inText(ROOM_TYPE_NAMES[room.type])} has room for one ${spec.name.toLowerCase()}: build another room for the next one.`;
  const mount = mountOf(type);
  if (mount === 'wall') {
    const edge = WALL_EDGES[((turn % 4) + 4) % 4]!;
    for (let tx = 0; tx < size.w; tx++) {
      for (let ty = 0; ty < size.h; ty++) {
        const [ax, ay] = [room.x + x + tx, room.y + y + ty];
        if (inRoom(room, ax + edge.dx, ay + edge.dy)) return `It hangs on a wall: the ${edge.name} side of this tile isn’t one.`;
        if (doorOnEdge(room.door, ax, ay, turn)) return 'A door is in the way there.';
      }
    }
  }
  // Each kind of place is judged against the pieces of its own: a wall piece only against those on the same edge.
  const overlaps = room.furniture.some((f) => {
    if (f.id === ignoreId || mountOf(f.type) !== mount) return false;
    if (mount === 'wall' && ((f.turn % 4) + 4) % 4 !== ((turn % 4) + 4) % 4) return false;
    const other = footprint(f.type, f.turn);
    return x < f.x + other.w && f.x < x + size.w && y < f.y + other.h && f.y < y + size.h;
  });
  return overlaps ? 'Something is already there.' : null;
}

/** Whether a door has a gap in the edge of a tile that a wall piece hangs on (`turn` as for `WALL_EDGES`); the tile is in floor coordinates. */
export function doorOnEdge(door: Door, tx: number, ty: number, turn: number): boolean {
  const half = DOOR_WIDTH / 2;
  // A door in a wall that runs along x sits on a whole z (its x is the middle of a tile); in a wall along z its z is the middle of a tile.
  const alongX = Number.isInteger(door.z);
  if (alongX !== (((turn % 4) + 4) % 2 === 0)) return false;
  switch (((turn % 4) + 4) % 4) {
    case 0: return door.z === ty && door.x - half < tx + 1 && door.x + half > tx;
    case 2: return door.z === ty + 1 && door.x - half < tx + 1 && door.x + half > tx;
    case 1: return door.x === tx && door.z - half < ty + 1 && door.z + half > ty;
    default: return door.x === tx + 1 && door.z - half < ty + 1 && door.z + half > ty;
  }
}

/**
 * Returns why furniture can't go at (x, y) with this turn, or null if it can:
 * it has to fit, and it may not stand in front of a door.
 * `ignoreId` leaves one piece out of the check, for turning or moving it.
 */
export function placementError(state: GameState, room: RentedRoom, type: FurnitureType, x: number, y: number, turn = 0, ignoreId?: Id): string | null {
  const error = fitError(room, type, x, y, turn, ignoreId);
  if (error) return error;
  const size = footprint(type, turn);
  const mount = mountOf(type);
  if (mount === 'ceiling') return null;
  if (mount === 'wall') {
    // The doors of other rooms that open into this one (the hall) have their gap in a wall of it too.
    const others = state.rooms.filter((r) => r.floor === room.floor && r.roomId !== room.roomId);
    for (let tx = 0; tx < size.w; tx++) for (let ty = 0; ty < size.h; ty++) if (others.some((r) => doorOnEdge(r.door, room.x + x + tx, room.y + y + ty, turn))) return 'A door is in the way there.';
    return null;
  }
  const covers = ([tx, ty]: [number, number]) => tx >= room.x + x && tx < room.x + x + size.w && ty >= room.y + y && ty < room.y + y + size.h;
  return doorways(state, room).some(covers) ? 'Keep the floor in front of a door clear.' : null;
}

/**
 * The first free position for this furniture, scanning row by row from the
 * wall across from the door: a room fills up from the back, and the rows by
 * the door, where less fits, are the last to be used.
 */
export function findFreeSpot(state: GameState, room: RentedRoom, type: FurnitureType): { x: number; y: number; turn: number } | null {
  const clear = doorways(state, room);
  const size = footprint(type);
  const rows = [...Array(room.h).keys()];
  const columns = [...Array(room.w).keys()];
  if (room.door.z === room.y) rows.reverse();
  if (room.door.x === room.x) columns.reverse();
  const mount = mountOf(type);
  if (mount !== 'floor') {
    // A wall piece takes the first edge of the first tile that is a wall; a ceiling piece the first free tile.
    for (const y of rows) {
      for (const x of columns) {
        for (const turn of mount === 'wall' ? [0, 1, 2, 3] : [0]) if (placementError(state, room, type, x, y, turn) === null) return { x, y, turn };
      }
    }
    return null;
  }
  for (const y of rows) {
    for (const x of columns) {
      if (fitError(room, type, x, y) !== null) continue;
      if (!clear.some(([tx, ty]) => tx >= room.x + x && tx < room.x + x + size.w && ty >= room.y + y && ty < room.y + y + size.h)) return { x, y, turn: 0 };
    }
  }
  return null;
}

/**
 * Where a wall piece would hang for a pointer at (`px`, `pz`) on the floor (in floor tiles): the wall edge nearest the pointer
 * that is a wall of the room, with no door in it, whether something hangs there or not (the place then shows as taken).
 * It makes a piece workable with a finger: the pointer need not be on the tile against the wall. Null if the room has no such wall.
 */
export function nearestWallSpot(state: GameState, room: RentedRoom, type: FurnitureType, px: number, pz: number): { x: number; y: number; turn: number } | null {
  const bare = { ...room, furniture: [] };
  let best: { x: number; y: number; turn: number; distance: number } | null = null;
  for (let y = 0; y < room.h; y++) {
    for (let x = 0; x < room.w; x++) {
      for (const turn of [0, 1, 2, 3]) {
        if (placementError(state, bare, type, x, y, turn) !== null) continue;
        const size = footprint(type, turn);
        const [ex, ez] = [room.x + x + (turn === 1 ? 0 : turn === 3 ? size.w : size.w / 2), room.y + y + (turn === 0 ? 0 : turn === 2 ? size.h : size.h / 2)];
        const distance = Math.hypot(ex - px, ez - pz);
        if (!best || distance < best.distance) best = { x, y, turn, distance };
      }
    }
  }
  return best && { x: best.x, y: best.y, turn: best.turn };
}

/** The next wall of a tile that a wall piece can hang on after `turn`, or undefined if there is no other. */
export function nextWallTurn(state: GameState, room: RentedRoom, type: FurnitureType, x: number, y: number, turn: number, ignoreId?: Id): number | undefined {
  return [1, 2, 3].map((n) => (turn + n) % 4).find((t) => placementError(state, room, type, x, y, t, ignoreId) === null);
}

/** The rooms on a floor that a kind of furniture can stand in, in the order of the building. */
export function roomsTaking(state: GameState, floor: number, type: FurnitureType): RentedRoom[] {
  return allRooms(state).filter((r) => r.floor === floor && r.type !== null && furnitureSpec(type).rooms.includes(r.type));
}

/** A desk in a control room that the studio next door uses as its own. */
export interface BorrowedDesk {
  /** The control room it stands in. */
  roomId: string;
  item: Furniture;
}

/**
 * The desk each studio uses in a control room next door, by the studio's room
 * id. A radio studio that needs a mixing desk and has none of its own takes an
 * audio mixer from a control room beside it (0.19.0); every mixer serves one
 * studio. A control room that belongs to a TV studio serves only that studio.
 * Rooms are gone through in the order of the building, so who gets which mixer is fixed.
 */
export function borrowedDesks(state: GameState): Map<string, BorrowedDesk> {
  const served = new Map<string, BorrowedDesk>();
  if (!state.rooms.some((r) => r.type === 'controlRoom')) return served;
  const rooms = inOrder(state.rooms);
  const tvControls = new Set([...tvControlRooms(state).values()].map((r) => r.roomId));
  for (const control of rooms) {
    if (control.type !== 'controlRoom' || tvControls.has(control.roomId)) continue;
    const studios = rooms.filter((r) => r !== control && sharesWall(r, control));
    for (const [type, lent] of Object.entries(REMOTE_DESKS) as [FurnitureType, FurnitureType][]) {
      const desks = control.furniture.filter((f) => f.type === lent);
      for (const studio of studios) {
        if (desks.length === 0) break;
        const needed = studio.type ? STUDIO_REQUIREMENTS[studio.type]?.[type] : undefined;
        if (!needed || served.has(studio.roomId) || studio.furniture.some((f) => f.type === type)) continue;
        served.set(studio.roomId, { roomId: control.roomId, item: desks.shift()! });
      }
    }
  }
  return served;
}

/** The switch rooms that have their switch board, in the order of the building (0.25.0, #631). */
export const switchBoards = (state: GameState): RentedRoom[] => inOrder(state.rooms).filter((r) => r.type === 'switchRoom' && isFurnished(r));

/** Whether a switch room's board works: it has one and it is not broken (0.25.0, #632). A broken board stays in the plan, so the lines drawn to it are kept. */
export const boardWorks = (room: RentedRoom): boolean => room.furniture.some((f) => f.type === 'switchBoard' && !isBroken(f));

/** The middle of a piece on the floor, in tiles. */
const centreOf = (room: RentedRoom, piece: Furniture | null | undefined) => {
  if (!piece) return { x: room.x + room.w / 2, y: room.y + room.h / 2 };
  const size = footprint(piece.type, piece.turn);
  return { x: room.x + piece.x + size.w / 2, y: room.y + piece.y + size.h / 2 };
};

/**
 * The distance in tiles between a piece (the middle of its room if the unit is not there) and a room that takes cables,
 * master control or a switch board: the Manhattan distance of their middles, or null if they are not on one floor (0.25.0, #631).
 */
export function cableDistance(room: RentedRoom, piece: Furniture | null | undefined, hub: RentedRoom): number | null {
  if (room.floor !== hub.floor) return null;
  const a = centreOf(room, piece);
  const b = centreOf(hub, null);
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Whether a piece of a room is within `reach` tiles of a hub on its own floor (0.25.0, #631). */
export const inReach = (room: RentedRoom, piece: Furniture | null | undefined, hub: RentedRoom, reach = SWITCH_BOARD.reach): boolean => {
  const distance = cableDistance(room, piece, hub);
  return distance !== null && distance <= reach;
};

/** Whether a rule of 0.16.0 or later still waits in a game from before it (see `GameState.grace`). */
export const inGrace = (state: Pick<GameState, 'grace' | 'day'>, rule: GraceRule) => (state.grace?.[rule] ?? -1) > state.day;

/** Whether a kind of room is a TV studio: one that has a control room of its own (0.16.0). */
export const isTvStudio = (type: RoomType | null) => type !== null && isStudioType(type) && STUDIO_REQUIREMENTS[type]?.controlDesk !== undefined;

/**
 * The control room of each TV studio, by the studio's room id (0.16.0): a
 * control room wall to wall with it that no other TV studio has. Studios go in
 * the order of the building, and each takes the control room next door that
 * has the most of what it needs (the control desk and the audio mixer), the
 * first in the order of the building if they have the same.
 */
export function tvControlRooms(state: GameState): Map<string, RentedRoom> {
  const paired = new Map<string, RentedRoom>();
  const controls = inOrder(state.rooms.filter((r) => r.type === 'controlRoom'));
  if (controls.length === 0) return paired;
  const taken = new Set<string>();
  const kitIn = (room: RentedRoom) => room.furniture.filter((f) => CONTROL_ROOM_KIT.includes(f.type)).length;
  for (const studio of inOrder(state.rooms.filter((r) => isTvStudio(r.type)))) {
    const control = controls.filter((c) => !taken.has(c.roomId) && sharesWall(c, studio)).sort((a, b) => kitIn(b) - kitIn(a))[0];
    if (!control) continue;
    paired.set(studio.roomId, control);
    taken.add(control.roomId);
  }
  return paired;
}

/** The control room of a TV studio, if it has one next door. */
export const controlRoomOf = (state: GameState, studioId: string) => tvControlRooms(state).get(studioId);

/**
 * Everything that counts as a room's equipment: its own furniture, and the
 * desk it uses next door. A TV studio's control desk and audio mixer are the
 * ones in its control room (0.16.0); those that still stand in the studio of a
 * game from before count only while that game waits for the rule.
 */
export function studioKit(state: GameState, room: RentedRoom): Furniture[] {
  if (isTvStudio(room.type)) {
    const own = inGrace(state, 'controlRooms') ? room.furniture : room.furniture.filter((f) => !CONTROL_ROOM_KIT.includes(f.type));
    const control = controlRoomOf(state, room.roomId);
    return control ? [...own, ...control.furniture.filter((f) => CONTROL_ROOM_KIT.includes(f.type))] : own;
  }
  const borrowed = borrowedDesks(state).get(room.roomId);
  return borrowed ? [...room.furniture, borrowed.item] : room.furniture;
}

/**
 * What a room needs before it can be used: its checklist, less what its own
 * equipment makes unnecessary. A radio talk studio with a mixing desk of its
 * own that seats guests needs no talk table.
 */
export function requirements(room: RentedRoom): [FurnitureType, number][] {
  const required = room.type ? STUDIO_REQUIREMENTS[room.type] : undefined;
  if (!required) return [];
  const guestDesk = room.furniture.some((f) => f.type === 'mixingDesk' && f.tier >= GUEST_DESK_TIER);
  return (Object.entries(required) as [FurnitureType, number][]).filter(([type]) => !(type === 'talkTable' && guestDesk));
}

/** How many pieces of a kit count towards a line of the checklist: a lent audio mixer counts as the studio's mixing desk. */
export const countOf = (kit: readonly Furniture[], type: FurnitureType) => kit.filter((f) => f.type === type || f.type === REMOTE_DESKS[type] || f.type === STANDS_IN_FOR[type]).length;

function lacking(room: RentedRoom, kit: readonly Furniture[]): [FurnitureType, number][] {
  return requirements(room)
    .map(([type, count]): [FurnitureType, number] => [type, count - countOf(kit, type)])
    .filter(([, missing]) => missing > 0);
}

/** Furniture a room still needs before it can be used, counting a desk in a control room next door. Empty for rooms without a checklist. */
export function missingFurniture(state: GameState, room: RentedRoom): [FurnitureType, number][] {
  return lacking(room, studioKit(state, room));
}

/**
 * Whether a room with a checklist (a studio, a library, a canteen) has
 * everything on it. In a game from before 0.16.0 that still waits for the
 * rule, a TV studio does without the control room of its own.
 */
export function isStudioReady(state: GameState, room: RentedRoom): boolean {
  if (room.type === null || STUDIO_REQUIREMENTS[room.type] === undefined) return false;
  const missing = missingFurniture(state, room);
  const waits = (type: FurnitureType) => (inGrace(state, 'controlRooms') && CONTROL_ROOM_KIT.includes(type)) || (inGrace(state, 'ceilingMics') && type === 'ceilingMic');
  return missing.length === 0 || (isTvStudio(room.type) && missing.every(([type]) => waits(type)));
}

/** The same from the room's own furniture alone: for rooms that never use a control room. */
export function isFurnished(room: RentedRoom): boolean {
  return room.type !== null && STUDIO_REQUIREMENTS[room.type] !== undefined && lacking(room, room.furniture).length === 0;
}

export function workstationCount(state: GameState): number {
  return state.rooms
    .filter((r) => r.type === 'office')
    .reduce((n, r) => n + r.furniture.filter((f) => f.type === 'workstation').length, 0);
}

/** Cleaners, technicians and maintenance staff: they work around the building and are assigned automatically. */
export const SUPPORT_ROLES: readonly Role[] = ['cleaner', 'technician', 'maintenance'];

/** Hosts work in studios and support staff around the building; everyone else needs a desk (see `deskFor`). */
export const needsDesk = (role: Role) => role !== 'host' && !SUPPORT_ROLES.includes(role);

export const isBroken = (item: Furniture) => item.condition <= 0;

/** Whether this kind of furniture wears out and needs a technician. */
export const wearsOut = (type: FurnitureType) => !furnitureSpec(type).durable;

/** Channel managers and the managers of departments: they work at a manager's desk in a management office. */
export const MANAGER_ROLES: readonly Role[] = ['channelManager', 'manager'];
export const isManager = (role: Role) => MANAGER_ROLES.includes(role);

/**
 * The kinds of desk there are, each in a kind of room of its own: a manager's desk, a writer's place and an
 * editing desk (0.14.0), an audio desk, a stove and a sorting case (0.15.0), a trainer's desk (0.18.0), and the
 * workstation of everyone else.
 */
const DESKS = [
  { type: 'managerDesk', room: 'managementOffice', roles: MANAGER_ROLES },
  { type: 'writingDesk', room: 'writersRoom', roles: ['writer'] },
  { type: 'editingDesk', room: 'editingRoom', roles: ['editor'] },
  { type: 'audioDesk', room: 'audioRoom', roles: ['engineer'] },
  { type: 'schedulingDesk', room: 'musicSchedulingOffice', roles: ['scheduler'] },
  { type: 'stove', room: 'canteen', roles: ['cook'] },
  { type: 'sortingCase', room: 'postRoom', roles: ['clerk'] },
  { type: 'callDesk', room: 'callCentre', roles: ['callAgent'] },
  { type: 'trainerDesk', room: 'workshop', roles: ['talentManager'] },
  { type: 'securityDesk', room: 'securityRoom', roles: ['guard'] },
  { type: 'weatherDesk', room: 'weatherStudio', roles: ['meteorologist'] },
  // The psychologist works in a room of their own, in an armchair beside a couch (0.25.0, #613).
  { type: 'psychologistChair', room: 'psychologistRoom', roles: ['psychologist'] },
  // The till of a gift shop and the hand truck of a storage room are for salespeople on those jobs only (0.21.0): see `deskOf`.
  { type: 'till', room: 'giftShop', roles: [] },
  { type: 'handTruck', room: 'storageRoom', roles: [] },
  { type: 'workstation', room: 'office', roles: [] },
] as const satisfies readonly { type: FurnitureType; room: RoomType; roles: readonly Role[] }[];
type DeskKind = (typeof DESKS)[number];

const kindOfType = (type: FurnitureType): DeskKind => DESKS.find((kind) => kind.type === type)!;
const deskKindOf = (role: Role): DeskKind => DESKS.find((kind) => (kind.roles as readonly Role[]).includes(role)) ?? DESKS[DESKS.length - 1]!;
/** The kind of desk a person works at: by their role, and for a salesperson by their job (0.21.0). */
const deskKindOfPerson = (e: Pick<Employee, 'role' | 'salesJob'>): DeskKind =>
  e.role === 'sales' && e.salesJob === 'till' ? kindOfType('till') : e.role === 'sales' && e.salesJob === 'orders' ? kindOfType('handTruck') : deskKindOf(e.role);

/** The piece of furniture someone of a role works at, for the roles that work at a desk. A salesperson on the till or on orders works elsewhere: see `deskOf`. */
export const deskFor = (role: Role): FurnitureType => deskKindOf(role).type;
/** The kind of room that piece stands in. */
export const deskRoomFor = (role: Role): RoomType => deskKindOf(role).room;
/** The piece of furniture this person works at (0.21.0): by role, and for sales by job (a till in a gift shop, a hand truck in a storage room, else a workstation). */
export const deskOf = (employee: Pick<Employee, 'role' | 'salesJob'>): FurnitureType => deskKindOfPerson(employee).type;
/** The kind of room that piece stands in. */
export const deskRoomOf = (employee: Pick<Employee, 'role' | 'salesJob'>): RoomType => deskKindOfPerson(employee).room;

export function managerDeskCount(state: GameState): number {
  return state.rooms.filter((r) => r.type === 'managementOffice').reduce((n, r) => n + r.furniture.filter((f) => f.type === 'managerDesk').length, 0);
}

/** Who gets a desk first when there aren't enough: lower numbers first. */
const DESK_PRIORITY: Partial<Record<Role, number>> = { channelManager: 0, manager: 1, production: 2, journalist: 2 };

/** The department of each job, for the jobs that sit in an office. Managers have the one they lead (see `workDepartment`); channel managers have none. */
const DEPARTMENT_OF_ROLE: Partial<Record<Role, Department>> = {
  production: 'production', journalist: 'production', reporter: 'production', writer: 'production', editor: 'production', engineer: 'production', scheduler: 'production', meteorologist: 'production',
  sales: 'sales',
  marketing: 'marketing',
  researcher: 'research',
  recruiter: 'hr',
  lawyer: 'hr',
};

/** The department someone works in, if they have one (0.26.0, #796). */
export const workDepartment = (employee: Pick<Employee, 'role' | 'department'>): Department | null => (employee.role === 'manager' ? employee.department : (DEPARTMENT_OF_ROLE[employee.role] ?? null));

const ALL_DEPARTMENTS: readonly Department[] = ['production', 'sales', 'marketing', 'research', 'hr', 'facilities'];

/**
 * The departments an office or a management office can be set for (0.26.0, #796): those with a job that works at the
 * room's kind of desk. Empty for every other room, which already holds a single job.
 */
export function roomDepartments(room: Pick<RentedRoom, 'type'>): Department[] {
  if (room.type === 'managementOffice') return [...ALL_DEPARTMENTS];
  if (room.type !== 'office') return [];
  return ALL_DEPARTMENTS.filter((d) => (Object.keys(DEPARTMENT_OF_ROLE) as Role[]).some((role) => DEPARTMENT_OF_ROLE[role] === d && deskOf({ role }) === 'workstation'));
}

/** Whether this person may work in a room: any room, unless it is set for another department. */
export const worksIn = (room: Pick<RentedRoom, 'onlyDepartment'>, employee: Pick<Employee, 'role' | 'department'>) => !room.onlyDepartment || workDepartment(employee) === room.onlyDepartment;

/** The desk an employee works at: a workstation, or for a manager a manager's desk. */
export interface Desk {
  tier: number;
  roomId: string;
  /** The piece of furniture itself. */
  itemId: Id;
  /** The department the room it stands in is set for (0.26.0, #796). */
  only?: Department;
}

/** Employees who have a working desk. */
export type Desks = ReadonlyMap<Id, Desk>;

/** Everyone who works at a kind of desk, in the order in which they get one when there aren't enough. Whoever is on strike stays at home (0.15.0). */
function deskWorkers(state: GameState, kind: DeskKind): Employee[] {
  // A game from before the psychologist had a room gets the usual days of grace: with no room yet, they work at a workstation (0.25.0, #613).
  const chair = kindOfType('psychologistChair');
  const roomless = inGrace(state, 'psychologistRoom') && workingDesks(state, chair).length === 0;
  const kindOf = (e: Employee): DeskKind => (roomless && e.role === 'psychologist' ? kindOfType('workstation') : deskKindOfPerson(e));
  return state.employees
    .filter((e) => needsDesk(e.role) && kindOf(e) === kind && !notWorking(state, e))
    .sort((a, b) => (DESK_PRIORITY[a.role] ?? 3) - (DESK_PRIORITY[b.role] ?? 3) || a.hiredOn - b.hiredOn);
}

/**
 * The desks of a kind that can be worked at, the newest first: workstations in
 * the offices, manager's desks in the management offices, and the places in a
 * room that has everything on its checklist: a writers' room with its story
 * board, a canteen that can serve lunch.
 */
function workingDesks(state: GameState, kind: DeskKind): Desk[] {
  return state.rooms
    .filter((r) => r.type === kind.room && (STUDIO_REQUIREMENTS[kind.room] === undefined || isFurnished(r)))
    .flatMap((r) => r.furniture.filter((f) => f.type === kind.type && !isBroken(f)).map((f): Desk => ({ tier: f.tier, roomId: r.roomId, itemId: f.id, ...(r.onlyDepartment && { only: r.onlyDepartment }) })))
    .sort((a, b) => b.tier - a.tier);
}

/**
 * Employees who have a desk that isn't broken. Managers work at the manager's
 * desks in the management offices, writers at their places in a writers'
 * room, everyone else who works at a desk at the workstations in the offices. Whoever was given a place of their own has
 * it, as long as it stands and works. The others take what is left: channel
 * managers before department managers, production before the rest and then
 * by hiring date, the newest desks going to them in that order.
 */
export function employeesWithDesk(state: GameState): Desks {
  const seated = (people: Employee[], places: Desk[]): [Id, Desk][] => {
    const own = new Map<Id, Desk>();
    const taken = new Set<Id>();
    for (const e of people) {
      const desk = e.desk ? places.find((d) => d.itemId === e.desk) : undefined;
      if (!desk || taken.has(desk.itemId) || (desk.only && desk.only !== workDepartment(e))) continue;
      own.set(e.id, desk);
      taken.add(desk.itemId);
    }
    const free = places.filter((d) => !taken.has(d.itemId));
    const rest = people.filter((e) => !own.has(e.id));
    // People whose department has an office set for it fill that office first (0.26.0, #796); nobody else sits in it.
    const first: [Id, Desk][] = [];
    const left = rest.filter((e) => {
      const i = free.findIndex((d) => d.only !== undefined && d.only === workDepartment(e));
      if (i < 0) return true;
      first.push([e.id, free.splice(i, 1)[0]!]);
      return false;
    });
    const open = free.filter((d) => d.only === undefined);
    return [...own, ...first, ...left.slice(0, open.length).map((e, i): [Id, Desk] => [e.id, open[i]!])];
  };
  return new Map(DESKS.flatMap((kind) => seated(deskWorkers(state, kind), workingDesks(state, kind))));
}

/** Who works at each desk today, by the id of the desk. */
export function deskHolders(state: GameState): Map<Id, Id> {
  return new Map([...employeesWithDesk(state)].map(([employeeId, desk]) => [desk.itemId, employeeId]));
}

/** Whether a piece of furniture is a place to work at a desk: a workstation in an office, a manager's desk in a management office, or a writer's place in a writers' room. */
export const isWorkplace = (room: RentedRoom, item: Furniture) => DESKS.some((kind) => room.type === kind.room && item.type === kind.type);

/** The workplaces of a room, in the order they were placed. */
export const workplacesIn = (room: RentedRoom): Furniture[] => room.furniture.filter((item) => isWorkplace(room, item));

/**
 * The place someone was given as their own, with the room it stands in, if it
 * still stands in a room of the right kind. The first of two people who were
 * given the same desk has it.
 */
export function ownDesk(state: GameState, employee: Employee): { room: RentedRoom; item: Furniture } | undefined {
  if (!employee.desk || !needsDesk(employee.role)) return undefined;
  for (const room of state.rooms) {
    const item = room.furniture.find((f) => f.id === employee.desk);
    if (!item) continue;
    if (!isWorkplace(room, item) || item.type !== deskOf(employee) || !worksIn(room, employee)) return undefined;
    return state.employees.find((e) => e.desk === item.id && needsDesk(e.role) && deskOf(e) === item.type && worksIn(room, e)) === employee ? { room, item } : undefined;
  }
  return undefined;
}

/** Who a desk was given to as their own, if anyone. */
export function ownerOf(state: GameState, itemId: Id): Employee | undefined {
  const owner = state.employees.find((e) => e.desk === itemId);
  return owner && ownDesk(state, owner) ? owner : undefined;
}
