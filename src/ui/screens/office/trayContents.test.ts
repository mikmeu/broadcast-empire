import { describe, expect, it } from 'vitest';
import { CONTROL_ROOM_KIT, furnitureSpec, RENTABLE_ROOM_TYPES } from '../../../config/office';
import { nextStored, opensFurnishing, piecesFor, storedLike, trayAfterPlacing, trayGroups, trayPieces } from './trayContents';

describe('the build tray', () => {
  it('lists every rentable kind of room in exactly one group', () => {
    const listed = trayGroups().flatMap((g) => g.kinds);
    expect([...listed].sort()).toEqual([...RENTABLE_ROOM_TYPES].sort());
  });

  it('starts with the Offices group, which holds the office and the management office', () => {
    const [first] = trayGroups();
    expect(first!.name).toBe('Offices');
    expect(first!.kinds).toEqual(expect.arrayContaining(['office', 'managementOffice']));
  });

  it('requires a radio studio’s mixing desk and on-air light', () => {
    expect(trayPieces('radioStudio').required).toEqual([
      { type: 'mixingDesk', need: 1 },
      { type: 'onAirLight', need: 1 },
    ]);
  });

  it('lists the workstation under Required for an office, with no count', () => {
    expect(trayPieces('office').required).toEqual([{ type: 'workstation', need: null }]);
  });

  it('requires a writers’ room’s story board and writer’s place (#514)', () => {
    const { required, improvements } = trayPieces('writersRoom');
    expect(required).toEqual([{ type: 'storyBoard', need: 1 }, { type: 'writingDesk', need: 1 }]);
    expect(improvements).not.toContain('writingDesk');
  });

  it('requires a control room’s two desks, with no count (#514)', () => {
    const { required, improvements } = trayPieces('controlRoom');
    expect(required).toEqual(CONTROL_ROOM_KIT.map((type) => ({ type, need: null })));
    for (const type of CONTROL_ROOM_KIT) expect(improvements).not.toContain(type);
  });

  it('leaves a TV studio’s control room kit out of Required', () => {
    for (const type of CONTROL_ROOM_KIT) expect(trayPieces('tvTalkStudio').required.map((r) => r.type)).not.toContain(type);
  });

  describe('opens Furnishing by itself (#303)', () => {
    const base = { kind: 'radioStudio' as const, placing: null, moving: false, drawing: false, tray: null, narrow: false };

    it('for a room with a kind and pieces', () => {
      expect(opensFurnishing(base)).toBe(true);
      expect(opensFurnishing({ ...base, tray: 'room' })).toBe(true);
      expect(opensFurnishing({ ...base, tray: 'furnish' })).toBe(true);
    });

    it('not for a room with no kind, or while placing, moving or drawing', () => {
      expect(opensFurnishing({ ...base, kind: null })).toBe(false);
      expect(opensFurnishing({ ...base, placing: 'mixingDesk' })).toBe(false);
      expect(opensFurnishing({ ...base, moving: true })).toBe(false);
      expect(opensFurnishing({ ...base, drawing: true })).toBe(false);
    });

    it('leaves the Inventory tray out, and stays shut on a narrow screen', () => {
      expect(opensFurnishing({ ...base, tray: 'inventory' })).toBe(false);
      expect(opensFurnishing({ ...base, narrow: true })).toBe(false);
    });
  });

  describe('the tray after placing, and stored pieces one after another (#794)', () => {
    const piece = (id: number, type: 'planter' | 'workstation', tier = 1) => ({ id: `f${id}`, type, x: 0, y: 0, turn: 0, tier, condition: 100, boughtOn: 0 });

    it('brings back the tray that was out', () => {
      expect(trayAfterPlacing({ before: 'furnish', roomSelected: true, narrow: false })).toBe('furnish');
      expect(trayAfterPlacing({ before: 'inventory', roomSelected: true, narrow: false })).toBe('inventory');
    });

    it('brings back nothing when none was out, no room is selected, or the screen is narrow', () => {
      expect(trayAfterPlacing({ before: null, roomSelected: true, narrow: false })).toBeNull();
      expect(trayAfterPlacing({ before: 'room', roomSelected: true, narrow: false })).toBeNull();
      expect(trayAfterPlacing({ before: 'furnish', roomSelected: false, narrow: false })).toBeNull();
      expect(trayAfterPlacing({ before: 'furnish', roomSelected: true, narrow: true })).toBeNull();
    });

    it('picks the next stored piece of the same type and tier', () => {
      const storage = [piece(1, 'workstation'), piece(2, 'planter', 2), piece(3, 'planter', 1), piece(4, 'planter', 1)];
      expect(nextStored(storage, { type: 'planter', tier: 1 })?.id).toBe('f3');
      expect(nextStored(storage, { type: 'planter', tier: 2 })?.id).toBe('f2');
      expect(storedLike(storage, { type: 'planter', tier: 1 })).toHaveLength(2);
    });

    it('has no next piece when none of its kind is left', () => {
      expect(nextStored([piece(1, 'workstation')], { type: 'planter', tier: 1 })).toBeNull();
      expect(nextStored([piece(1, 'planter', 2)], { type: 'planter', tier: 1 })).toBeNull();
      expect(nextStored([], { type: 'planter', tier: 1 })).toBeNull();
    });
  });

  it('lists every piece once, and nothing that is no longer sold', () => {
    for (const kind of RENTABLE_ROOM_TYPES) {
      const { required, improvements } = trayPieces(kind);
      const all = [...required.map((r) => r.type), ...improvements];
      expect(new Set(all).size).toBe(all.length);
      expect([...all].sort()).toEqual([...piecesFor(kind)].sort());
      for (const type of all) expect(furnitureSpec(type).retired).toBeFalsy();
    }
  });
});
