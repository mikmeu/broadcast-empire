import { describe, expect, it } from 'vitest';
import { FLOOR, ROOM_SIZES, ROOM_TYPE_NAMES, buildable } from '../config/office';
import { walkPath } from '../office/routes';
import { serviceOf } from '../office/layout';
import * as actions from './actions';
import { growthBot, sensibleBot, tvBot, type Bot } from './bots';
import { rentRoom } from './fixtures';
import { createInitialState } from './newGame';
import { buildingOf, isStudioReady, placementError } from './office';
import { roomError } from './rooms';
import { slow } from './slow';
import type { GameState } from './state';
import { tick } from './tick';

// A long test: it runs in its own job, when a change touches game logic (see PIPELINE.md, "Testing: what runs where").

const play = (bot: Bot, seed: number, days: number, start: Partial<GameState> = {}) => {
  let s: GameState = { ...createInitialState(seed), ...start };
  for (let day = 0; day < days && !s.bankrupt; day++) s = tick(bot(s));
  return s;
};

describe('Penny, the test bot and the wiki (Phase 13g)', () => {
  describe('the test bot', () => {
    it('builds its rooms the way a player does: where the game proposes them, named after their kind', () => {
      const s = sensibleBot(createInitialState(1));
      const rooms = s.rooms.filter((r) => !r.fixed);
      // And its own office, since 0.16.0, and a post room and a library for its records, since 0.18.0.
      // The first studio is more than 15 tiles from master control, so it also builds a switch room (#631, #721).
      expect(rooms.map((r) => r.name).sort()).toEqual(['CEO’s office', 'Canteen 1', 'Library 1', 'Management office 1', 'Master control room 1', 'Office 1', 'Post room 1', 'Radio studio 1', 'Radio talk studio 1', 'Switch room 1']);
      for (const room of rooms) {
        // No letters any more: every room got its id from the game when it was built, and has the usual size.
        expect(room.roomId).toMatch(/^r\d+$/);
        expect(room.floor).toBe(1);
        // The switch room is put in by the test fixture (`withSwitchRooms`), in the nearest free place, not by the bot: it may stand in a side lane and take that lane's depth.
        if (room.type === 'switchRoom') continue;
        expect({ w: room.w, h: room.h }).toEqual(ROOM_SIZES[room.type!]);
        // In one of the two rows along the hall, with its door on it.
        expect([0, FLOOR.corridorY + 1]).toContain(room.y);
        expect(room.door.z === FLOOR.corridorY || room.door.z === FLOOR.corridorY + 1).toBe(true);
      }
      // It paid for building them like anyone, and they are in use.
      expect(s.ledger.purchases).toBeGreaterThan(0);
      expect(s.shows.every((show) => rooms.some((r) => r.roomId === show.studioId))).toBe(true);
      for (const room of rooms.filter((r) => r.type !== 'office')) expect(isStudioReady(s, room), room.name).toBe(true);
    });

    it('keeps to the rules of building and furnishing for years, on every floor it gets', () => {
      // In the standard building, which has floors to fill (the floors of the capital's courtyard building are three times the size: see below).
      const s = play(tvBot, 3, 2200, { building: 'standard' });
      expect(s.bankrupt).toBe(false);
      const rooms = s.rooms.filter((r) => !r.fixed);
      expect(rooms.length).toBeGreaterThan(7);
      expect(new Set(rooms.map((r) => r.floor)).size).toBeGreaterThan(1);
      expect(rooms.some((r) => r.type === 'tvKidsStudio')).toBe(true);
      // Its soap and its kids' show are written (0.14.0).
      expect(rooms.some((r) => r.type === 'writersRoom')).toBe(true);
      expect(s.shows.some((show) => show.writerIds.length > 0)).toBe(true);
      keepsTheRules(s);
    }, slow(120_000));

    it('keeps to the same rules in the courtyard building of Coax City (0.20.0), where a floor holds all it builds', () => {
      const s = play(tvBot, 3, 2200);
      expect(s.building).toBe('courtyard');
      expect(s.bankrupt).toBe(false);
      const rooms = s.rooms.filter((r) => !r.fixed);
      expect(rooms.length).toBeGreaterThan(7);
      expect(rooms.some((r) => r.type === 'tvKidsStudio')).toBe(true);
      keepsTheRules(s);
    }, slow(120_000));

    /** Every room of a game could be built again where it stands, is furnished by the rules and can be walked to. */
    const keepsTheRules = (s: GameState) => {
      const rooms = s.rooms.filter((r) => !r.fixed);
      for (const room of rooms) {
        // Each room could be built again where it stands: on the floor, clear of the others, within reach.
        expect(roomError(s, { floor: room.floor, x: room.x, y: room.y, w: room.w, h: room.h, door: room.door }, room.roomId), room.name).toBeNull();
        const area = buildable(buildingOf(s), room.floor);
        expect(room.x).toBeGreaterThanOrEqual(area.x);
        // The one of its kind, the CEO's office, has no number.
        expect(room.name).toMatch(new RegExp(`^${ROOM_TYPE_NAMES[room.type!]}( \\d+)?$`));
        // Nothing stands in front of a door, through a wall or on top of something else.
        for (const item of room.furniture) {
          const others = { ...room, furniture: room.furniture.filter((f) => f !== item) };
          expect(placementError(s, others, item.type, item.x, item.y, item.turn), `${item.type} in ${room.name}`).toBeNull();
        }
        // And people can walk to it from the entrance or the lifts.
        const places = serviceOf(buildingOf(s));
        const from = room.floor === 1 ? places.entrance.at : places.lifts.at;
        const path = walkPath(s, room.floor, from, { x: room.x + room.w / 2, z: room.y + room.h / 2 });
        expect(path.at(-1)).toEqual([room.x + room.w / 2, room.y + room.h / 2]);
      }
    };

    it('stops building when no floor has a place left, and plays on', () => {
      // A growing company that never gets a second floor: the ground floor fills up and that is that.
      let s: GameState = createInitialState(2);
      for (let day = 0; day < 1500 && !s.bankrupt; day++) s = tick(growthBot({ ...s, floorsUnlocked: 1 }));
      expect(s.rooms.every((r) => r.floor === 1)).toBe(true);
      expect(s.day).toBe(1500);
    }, slow(120_000));

    it('no longer has short cuts in the game itself: lettered rooms and furnishing in one go are for tests', () => {
      for (const name of ['rentRoom', 'addMissingEquipment', 'autoPlaceFurniture', 'missingCost']) expect(name in actions, name).toBe(false);
      // The fixture that stands in for the old plan still obeys the rules and costs the same.
      const s = createInitialState(1);
      const rented = rentRoom(s, 'C');
      expect(rented.ok && s.money - rented.state.money).toBe(4 * 5 * 50);
      expect(rentRoom(sensibleBot(s), 'A')).toMatchObject({ ok: false, error: expect.stringMatching(/is in the way/) });
    });
  });
});
