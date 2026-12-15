import { describe, expect, it } from 'vitest';
import { cableChain, cablePlan } from '../sim/control';
import { createInitialState } from '../sim/newGame';
import { buildingOf, footprint } from '../sim/office';
import type { Furniture, GameState, RentedRoom } from '../sim/state';
import type { FurnitureType, RoomType } from '../config/office';
import { cableSpot } from './cableSpots';

let n = 0;
const item = (type: FurnitureType, x = 0, y = 0): Furniture => ({ id: `s${++n}`, type, x, y, turn: 0, tier: 1, condition: 100, boughtOn: 0 });

function room(id: string, type: RoomType, floor: number, x: number, y: number, w: number, h: number, kit: FurnitureType[]): RentedRoom {
  return { roomId: id, name: id, type, floor, x, y, w, h, door: { x, z: y }, furniture: kit.map((t, i) => item(t, i % w, 0)), cleanliness: 100, issue: null };
}

const game = (rooms: RentedRoom[]): GameState => ({ ...structuredClone(createInitialState(1)), rooms });

describe('where the cable points stand in the office (#548)', () => {
  const rooms = () => [
    room('tv', 'tvNewsStudio', 1, 0, 0, 5, 5, ['camera', 'camera', 'studioLights', 'studioLights', 'newsDesk']),
    room('ctl', 'controlRoom', 1, 5, 0, 3, 5, ['controlDesk', 'audioMixer']),
    room('mcr', 'masterControl', 2, 8, 0, 3, 5, ['mcrDesk', 'monitorWall']),
  ];

  it('every point of the plan has a spot on the floor of its room, the roof for the antenna', () => {
    const s = game(rooms());
    for (const point of cablePlan(s).points) {
      const spot = cableSpot(s, point.id);
      expect(spot, point.id).not.toBeNull();
      expect(spot!.floor).toBe(point.floor ?? buildingOf(s).floors + 1);
    }
  });

  it('a unit stands where its piece is, and a control room’s two mixers are two places', () => {
    const s = game(rooms());
    const video = cableSpot(s, 'video:ctl')!;
    const audio = cableSpot(s, 'audio:ctl')!;
    expect(video).toMatchObject({ floor: 1, z: 0.5 });
    expect(audio.x).not.toBe(video.x);
  });

  it('a missing unit puts the point in the middle of its room', () => {
    const r = rooms();
    r[1]!.furniture = [];
    expect(cableSpot(game(r), 'video:ctl')).toEqual({ floor: 1, x: 6.5, z: 2.5 });
  });

  it('a mixer a radio studio borrows is found by its item id', () => {
    const lent = game([room('r', 'radioStudio', 1, 0, 0, 3, 3, ['onAirLight']), room('ctl', 'controlRoom', 1, 3, 0, 3, 3, ['audioMixer']), room('mcr', 'masterControl', 1, 8, 0, 3, 5, ['mcrDesk'])]);
    const mixer = lent.rooms[1]!.furniture[0]!;
    expect(cableSpot(lent, `audio:${mixer.id}`)).toEqual({ floor: 1, x: 3 + footprint('audioMixer').w / 2, z: footprint('audioMixer').h / 2 });
    expect(cableSpot(lent, 'studio:r')).toMatchObject({ floor: 1 });
  });

  it('a switch board has its plug on the board, from any floor of the plan (#631)', () => {
    const board = { ...room('sw', 'switchRoom', 1, 4, 6, 1, 2, ['switchBoard']) };
    board.furniture[0]!.y = 1;
    const s = game([...rooms(), board]);
    expect(cableSpot(s, 'board:sw')).toEqual({ floor: 1, x: 4 + footprint('switchBoard').w / 2, z: 6 + 1 + footprint('switchBoard').h / 2 });
    expect(cablePlan(s).points.some((p) => p.id === 'board:sw')).toBe(true);
  });

  it('a point that is not there has no spot', () => {
    expect(cableSpot(game(rooms()), 'video:nowhere')).toBeNull();
  });

  it('every point of every line of the chain has a spot (#548)', () => {
    const s = game(rooms());
    for (const link of cableChain(s, () => true).links) {
      expect(cableSpot(s, link.from), link.from).not.toBeNull();
      expect(cableSpot(s, link.to), link.to).not.toBeNull();
    }
  });
});
