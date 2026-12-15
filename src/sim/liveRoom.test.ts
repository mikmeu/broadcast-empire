import { describe, expect, it } from 'vitest';
import { LIVE_ROOM } from '../config/balance';
import { HINTS } from '../config/guide';
import { isStudioType, STUDIO_REQUIREMENTS, type RoomType } from '../config/office';
import { TO_RECORD } from '../config/voiceOver';
import { buildRoom, hire, setChannelEngineer, type ActionResult } from './actions';
import { sensibleBot } from './bots';
import { simulateDay } from './broadcast';
import { addMissingEquipment } from './fixtures';
import { advance } from './tick';
import { DUE } from './guide';
import { createInitialState } from './newGame';
import { isTvStudio, sharesWall } from './office';
import { proposeBeside, proposeRoom } from './rooms';
import type { GameState } from './state';
import { unlockAll } from './unlocks';
import { isLiveShow, liveAppeal, livePairs, liveRate, liveStudioServed } from './liveRoom';

function ok(result: ActionResult): GameState & { lastId?: string } {
  if (!result.ok) throw new Error(result.error);
  return Object.assign(result.state, { lastId: result.id });
}

const start = (): GameState => ({ ...unlockAll(createInitialState(1)), money: 5_000_000, floorsUnlocked: 2 });

/** Builds a room of a kind in the north row of floor 1, with its door on the corridor. */
function build(state: GameState, type: RoomType, x: number, w: number): GameState & { lastId?: string } {
  return ok(buildRoom(state, { floor: 1, x, y: 0, w, h: 5, door: { x: x + 0.5, z: 5 }, type }));
}

/** A live room with everything on its checklist, built in the north row. */
function liveRoom(state: GameState, x: number): GameState & { lastId?: string } {
  const built = build(state, 'liveRoom', x, 3);
  return Object.assign(ok(addMissingEquipment(built, built.lastId!)), { lastId: built.lastId });
}

/** A radio studio (x 4–8) with a live room next to it (8–11). */
function street(): { s: GameState; studio: string; live: string } {
  let s = build(start(), 'radioStudio', 4, 4);
  const studio = s.lastId!;
  s = liveRoom(s, 8);
  return { s, studio, live: s.lastId! };
}

const music = (studioId: string | null) => ({ genre: 'rock' as const, studioId });

describe('The live room (0.25.0, #614)', () => {
  describe('the room', () => {
    it('has a microphone stand, a keyboard, a guitar and an audio mixer, and is no studio', () => {
      expect(STUDIO_REQUIREMENTS.liveRoom).toEqual({ micStand: 1, keyboard: 1, guitar: 1, audioMixer: 1 });
      expect(isStudioType('liveRoom')).toBe(false);
      expect(isTvStudio('liveRoom')).toBe(false);
    });

    it('is furnished by its checklist', () => {
      const { s, live } = street();
      expect(s.rooms.find((r) => r.roomId === live)!.furniture.map((f) => f.type).sort()).toEqual(['audioMixer', 'guitar', 'keyboard', 'micStand']);
    });

    it('waits for Multitrack recording', () => {
      const fresh = { ...createInitialState(1), money: 5_000_000 };
      expect(fresh.techs).not.toContain('multitrack');
      expect(buildRoom(fresh, { floor: 1, x: 4, y: 0, w: 3, h: 5, door: { x: 4.5, z: 5 }, type: 'liveRoom' }).ok).toBe(false);
      expect(buildRoom({ ...fresh, techs: [...fresh.techs, 'multitrack'] }, { floor: 1, x: 4, y: 0, w: 3, h: 5, door: { x: 4.5, z: 5 }, type: 'liveRoom' }).ok).toBe(true);
    });
  });

  describe('pairing', () => {
    it('goes by a shared wall, with a radio studio', () => {
      const { s, studio, live } = street();
      expect(livePairs(s).get(studio)?.roomId).toBe(live);
      expect(liveStudioServed(s, live)?.roomId).toBe(studio);
    });

    it('gives a second live room beside the same studio nothing, and the next studio the second one', () => {
      const { s, studio } = street();
      const west = liveRoom(s, 1);
      // Rooms go in the order of the building, west first: one of the two serves the studio, the other nothing.
      expect(livePairs(west).get(studio)?.roomId).toBe(west.lastId);
      expect(livePairs(west).size).toBe(1);
      const more = liveRoom(build(s, 'radioStudio', 11, 4), 15);
      expect(livePairs(more).size).toBe(2);
    });

    it('pairs nothing that is not next door, or not furnished, and no radio talk studio', () => {
      let s = build(start(), 'radioStudio', 4, 4);
      expect(livePairs(liveRoom(s, 12)).size).toBe(0);
      s = build(s, 'liveRoom', 8, 3);
      expect(sharesWall(s.rooms.find((r) => r.roomId === s.lastId)!, s.rooms.find((r) => r.type === 'radioStudio')!)).toBe(true);
      expect(livePairs(s).size).toBe(0);
      const talk = liveRoom(build(start(), 'radioTalkStudio', 4, 4), 8);
      expect(livePairs(talk).size).toBe(0);
    });
  });

  describe('the lift', () => {
    it('is for music shows made in the studio, scaled by the engineer’s skill, and capped', () => {
      const { s, studio } = street();
      const pairs = livePairs(s);
      expect(isLiveShow(music(studio))).toBe(true);
      expect(liveAppeal(music(studio), 0, false, pairs)).toBe(1);
      const low = liveAppeal(music(studio), 25, false, pairs);
      const mid = liveAppeal(music(studio), 60, false, pairs);
      const high = liveAppeal(music(studio), 100, false, pairs);
      expect(low).toBeGreaterThan(1);
      expect(mid).toBeGreaterThan(low);
      expect(high).toBeGreaterThan(mid);
      expect(mid).toBeCloseTo(1 + (LIVE_ROOM.lift - 1) * 0.6);
      expect(liveAppeal(music(studio), 500, false, pairs)).toBeCloseTo(1 + (LIVE_ROOM.lift - 1) * LIVE_ROOM.maxCrew);
      expect(liveRate(500)).toBe(LIVE_ROOM.maxCrew);
    });

    it('is nothing for a talk show, a bought title, an unpaired studio or no studio', () => {
      const { s, studio, live } = street();
      const pairs = livePairs(s);
      expect(liveAppeal({ genre: 'talkShow', studioId: studio }, 100, false, pairs)).toBe(1);
      expect(liveAppeal(music(studio), 100, true, pairs)).toBe(1);
      expect(liveAppeal(music(live), 100, false, pairs)).toBe(1);
      expect(liveAppeal(music(null), 100, false, pairs)).toBe(1);
      expect(liveAppeal(music(studio), 100, false, new Map())).toBe(1);
    });
  });

  describe('placing', () => {
    it('is proposed wall to wall with a radio studio that has none', () => {
      const s = build(start(), 'radioStudio', 4, 4);
      const studio = s.rooms.find((r) => r.roomId === s.lastId)!;
      const plan = proposeRoom(s, 1, 'liveRoom');
      expect(plan).not.toBeNull();
      expect(sharesWall(plan!, studio)).toBe(true);
    });
  });

  describe('on the air', () => {
    /** A music station a month on the air, with an audio engineer at a desk of their own on it. */
    const station = (skill: number): GameState => {
      let s: GameState & { lastId?: string } = structuredClone(unlockAll(advance(sensibleBot(createInitialState(1)), 30)));
      s.money = 5_000_000;
      s.floorsUnlocked = 2;
      const floor = [1, 2].find((f) => proposeRoom(s, f, 'audioRoom'))!;
      s = ok(buildRoom(s, { ...proposeRoom(s, floor, 'audioRoom')!, type: 'audioRoom' }));
      const audioId = s.lastId!;
      s = ok(addMissingEquipment(s, audioId));
      s.candidates.push({ id: 'eng', name: 'Test Engineer', role: 'engineer', skill, salary: 2_000, specialties: [], fame: 0, department: null, foundFor: null });
      s = ok(hire(s, 'eng'));
      return ok(setChannelEngineer(s, s.channels[0]!.id, 'eng'));
    };

    /** Every music show of the station moved to a new radio studio, with a live room beside it. */
    function withLiveRoom(s: GameState): GameState {
      // The second floor is empty, with room on both sides of a new studio.
      let t = ok(buildRoom(s, { ...proposeRoom(s, 2, 'radioStudio')!, type: 'radioStudio' }));
      const studioId = t.lastId!;
      t = ok(addMissingEquipment(t, studioId));
      t = { ...t, shows: t.shows.map((x) => (isLiveShow(x) && x.studioId ? { ...x, studioId } : x)) };
      const plan = proposeBeside(t, studioId, 'liveRoom')!;
      t = ok(buildRoom(t, { ...plan, type: 'liveRoom' }));
      const liveId = t.lastId!;
      return ok(addMissingEquipment(t, liveId));
    }

    const listeners = (s: GameState, slot: number) => simulateDay(s).channels.find((c) => c.channelId === s.channels[0]!.id)!.slots[slot]!.listeners;

    it('draws more listeners to a music show with a live room and a good engineer than without', () => {
      const base = station(90);
      const built = withLiveRoom(base);
      expect(livePairs(built).size).toBe(1);
      const channel = base.channels[0]!;
      const slot = channel.schedule.findIndex((id) => isLiveShow(base.shows.find((x) => x.id === id)!));
      expect(slot).toBeGreaterThanOrEqual(0);
      expect(listeners(built, slot)).toBeGreaterThan(listeners(base, slot));
    });

    it('draws more with a better engineer', () => {
      const weak = withLiveRoom(station(30));
      const strong = withLiveRoom(station(100));
      const slot = weak.channels[0]!.schedule.findIndex((id) => isLiveShow(weak.shows.find((x) => x.id === id)!));
      expect(listeners(strong, slot)).toBeGreaterThan(listeners(weak, slot));
    });

    it('draws nothing more with no engineer at work', () => {
      const base = station(90);
      const built = withLiveRoom(base);
      const idle = ok(setChannelEngineer(built, built.channels[0]!.id, null));
      const slot = base.channels[0]!.schedule.findIndex((id) => isLiveShow(base.shows.find((x) => x.id === id)!));
      expect(listeners(idle, slot)).toBeLessThanOrEqual(listeners(ok(setChannelEngineer(base, base.channels[0]!.id, null)), slot));
    });

    it('is something Penny speaks of once there is a music station with an engineer and no live room', () => {
      const line = HINTS.find((h) => h.id === 'live-room')!;
      expect(line.wiki).toBe('live-room');
      expect(line.say).toContain('live room');
      expect(TO_RECORD['live-room']).toBeUndefined();
      const due = DUE['live-room']!;
      const base = station(60);
      expect(due(base)).toBe(true);
      expect(due(withLiveRoom(base))).toBe(false);
      expect(due(ok(setChannelEngineer(base, base.channels[0]!.id, null)))).toBe(false);
    });
  });
});
