import { describe, expect, it } from 'vitest';
import { registerFurniture, type FurnitureSpec } from '../config/office';
import { moveFurniture, placeFurniture, rotateFurniture, storeFurniture, setRoomType, type ActionResult } from './actions';
import { registerFurnitureAsset } from '../office/assets';
import { rentRoom } from './fixtures';
import { createInitialState } from './newGame';
import { doorOnEdge, findFreeSpot, nearestWallSpot, placementError } from './office';
import type { GameState } from './state';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}
const error = (result: ActionResult) => (result.ok ? null : result.error);

const ceiling: FurnitureSpec = { name: 'Test lamp', about: 'A lamp for the test.', cost: 100, w: 1, h: 1, mount: 'ceiling', rooms: ['office'] };
registerFurniture('mod:test-ceiling-lamp', ceiling);
registerFurnitureAsset('mod:test-ceiling-lamp', { parts: [{ box: [0.3, 0.1, 0.3], tone: 'lamp', at: [0.5, 0, 0.5] }] });

/** Room C as an office, with money to furnish it. */
const office = () => ({ ...ok(setRoomType(ok(rentRoom(createInitialState(1), 'C')), 'C', 'office')), money: 1_000_000 });
const roomOf = (s: GameState) => s.rooms.find((r) => r.roomId === 'C')!;

describe('pieces on walls and ceilings (#623)', () => {
  it('hangs a wall piece on the outside edge of a corner tile, and not on an inside edge', () => {
    const s = office();
    const room = roomOf(s);
    // The tile (1, 1) has no wall of the room beside it.
    for (const turn of [0, 1, 2, 3]) expect(placementError(s, room, 'calendar', 1, 1, turn)).toMatch(/hangs on a wall/);
    // The corner (0, 0): its north and west edges are walls, unless the door is there.
    const free = [0, 1, 2, 3].filter((turn) => placementError(s, room, 'calendar', 0, 0, turn) === null);
    expect(free.every((turn) => turn === 0 || turn === 1)).toBe(true);
  });

  it('takes no floor: a desk goes under a wall piece, and the piece stays where it hung', () => {
    let s = office();
    const spot = findFreeSpot(s, roomOf(s), 'calendar')!;
    s = ok(placeFurniture(s, 'C', 'calendar', spot.x, spot.y, spot.turn));
    expect(findFreeSpot(s, roomOf(s), 'calendar')).not.toBeNull();
    const desk = ok(placeFurniture(s, 'C', 'workstation', spot.x, spot.y));
    expect(roomOf(desk).furniture).toHaveLength(2);
  });

  it('keeps two wall pieces off the same edge, but lets them share a tile on two edges', () => {
    let s = office();
    const room = roomOf(s);
    const spot = findFreeSpot(s, room, 'calendar')!;
    s = ok(placeFurniture(s, 'C', 'calendar', spot.x, spot.y, spot.turn));
    expect(error(placeFurniture(s, 'C', 'researchBoard', spot.x, spot.y, spot.turn))).toMatch(/already there/);
    const other = [0, 1, 2, 3].find((t) => t !== spot.turn && placementError(s, roomOf(s), 'researchBoard', spot.x, spot.y, t) === null);
    if (other !== undefined) expect(roomOf(ok(placeFurniture(s, 'C', 'researchBoard', spot.x, spot.y, other))).furniture).toHaveLength(2);
  });

  it('keeps wall pieces off a door', () => {
    const s = office();
    const room = roomOf(s);
    for (let x = 0; x < room.w; x++) {
      for (let y = 0; y < room.h; y++) {
        for (const turn of [0, 1, 2, 3]) {
          if (doorOnEdge(room.door, room.x + x, room.y + y, turn)) expect(placementError(s, room, 'calendar', x, y, turn)).toMatch(/door is in the way/);
        }
      }
    }
  });

  it('turns a wall piece to the next wall of its tile', () => {
    let s = office();
    const room = roomOf(s);
    // The corner farthest from the door has two walls.
    const corner = [[0, 0], [room.w - 1, 0], [0, room.h - 1], [room.w - 1, room.h - 1]].find(([x, y]) => [0, 1, 2, 3].filter((t) => placementError(s, room, 'calendar', x!, y!, t) === null).length === 2)!;
    const [x, y] = corner as [number, number];
    const first = [0, 1, 2, 3].find((t) => placementError(s, room, 'calendar', x, y, t) === null)!;
    s = ok(placeFurniture(s, 'C', 'calendar', x, y, first));
    const id = roomOf(s).furniture[0]!.id;
    s = ok(rotateFurniture(s, 'C', id));
    expect(roomOf(s).furniture[0]!.turn).not.toBe(first);
    s = ok(rotateFurniture(s, 'C', id));
    expect(roomOf(s).furniture[0]!.turn).toBe(first);
    // A tile with one wall has nowhere to turn it to.
    const edge = (() => {
      for (let tx = 0; tx < room.w; tx++) for (let ty = 0; ty < room.h; ty++) {
        const walls = [0, 1, 2, 3].filter((t) => placementError(s, roomOf(s), 'researchBoard', tx, ty, t) === null);
        if (walls.length === 1) return { tx, ty, turn: walls[0]! };
      }
      return null;
    })();
    if (edge) {
      s = ok(placeFurniture(s, 'C', 'researchBoard', edge.tx, edge.ty, edge.turn));
      const other = roomOf(s).furniture.find((f) => f.type === 'researchBoard')!;
      expect(error(rotateFurniture(s, 'C', other.id))).toMatch(/no other wall/);
    }
  });

  it('moves a wall piece to another wall and stores it', () => {
    let s = office();
    const spot = findFreeSpot(s, roomOf(s), 'campaignBoard')!;
    s = ok(placeFurniture(s, 'C', 'campaignBoard', spot.x, spot.y, spot.turn));
    const id = roomOf(s).furniture[0]!.id;
    expect(error(moveFurniture(s, 'C', id, { roomId: 'C', x: 1, y: 1, turn: 0 }))).toMatch(/hangs on a wall/);
    s = ok(storeFurniture(s, 'C', id));
    expect(s.storage).toHaveLength(1);
  });

  it('puts a ceiling piece over a desk, and only one to a tile', () => {
    let s = office();
    s = ok(placeFurniture(s, 'C', 'workstation', 0, 0));
    s = ok(placeFurniture(s, 'C', 'mod:test-ceiling-lamp', 0, 0));
    expect(error(placeFurniture(s, 'C', 'mod:test-ceiling-lamp', 0, 0))).toMatch(/already there/);
    expect(roomOf(ok(placeFurniture(s, 'C', 'mod:test-ceiling-lamp', 1, 0))).furniture).toHaveLength(3);
  });

  it('hangs a two-tile old master along two tiles of one wall, and not past the end of it (#624)', () => {
    let s = { ...office(), xp: 1_000_000 };
    const room = roomOf(s);
    const spot = findFreeSpot(s, room, 'oldMaster')!;
    expect(spot).not.toBeNull();
    expect(placementError(s, room, 'oldMaster', spot.x, spot.y, spot.turn)).toBeNull();
    // The last tile of the north wall has no tile of the room beside it.
    expect(placementError(s, room, 'oldMaster', room.w - 1, 0, 0)).not.toBeNull();
    s = ok(placeFurniture(s, 'C', 'oldMaster', spot.x, spot.y, spot.turn));
    // A one-tile print cannot hang where the old master covers the edge.
    expect(error(placeFurniture(s, 'C', 'printSmall', spot.x, spot.y, spot.turn))).toMatch(/already there/);
  });

  it('snaps the pointer to the wall nearest it, also from a tile in the middle of the room', () => {
    const s = office();
    const room = roomOf(s);
    const spot = nearestWallSpot(s, room, 'calendar', room.x + room.w / 2, room.y + room.h / 2)!;
    expect(placementError(s, room, 'calendar', spot.x, spot.y, spot.turn)).toBeNull();
  });
});
