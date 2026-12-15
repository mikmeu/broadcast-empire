import { describe, expect, it } from 'vitest';
import { POACH, RIVALRY } from '../config/balance';
import { HINTS, LINES, STEPS } from '../config/guide';
import { STUDIO_REQUIREMENTS, type FurnitureType, type RoomType } from '../config/office';
import { TO_RECORD } from '../config/voiceOver';
import { buildRoom, hire, type ActionResult } from './actions';
import { sensibleBot } from './bots';
import { addMissingEquipment, autoPlaceFurniture, withoutRecordRooms } from './fixtures';
import { DUE, guideView } from './guide';
import { createInitialState } from './newGame';
import { proposeRoom } from './rooms';
import type { GameState, Person } from './state';
import { advance } from './tick';
import { unlockAll } from './unlocks';
import { canteenCoverage } from './upkeep';

function ok(result: ActionResult): GameState & { lastId?: string } {
  if (!result.ok) throw new Error(result.error);
  return Object.assign(result.state, { lastId: result.id });
}

/** A radio station from the sensible test player, a month on the air, with everything open, money to spare and two floors. */
const station = (days = 30): GameState => {
  // Without the library and post room the bot keeps its records in (0.18.0): the tests below build rooms where the game proposes them.
  const s = structuredClone(withoutRecordRooms(unlockAll(advance(sensibleBot(createInitialState(1)), days))));
  s.money = 5_000_000;
  s.floorsUnlocked = 2;
  return s;
};

/** Hires a made-up person straight from the pool. */
function hirePerson(state: GameState, person: Partial<Person> & Pick<Person, 'role'>): GameState & { lastId?: string } {
  const s = structuredClone(state);
  const id = `p-${s.nextId++}`;
  s.candidates.push({ id, name: `Test ${person.role} ${id}`, skill: 80, salary: 2_000, specialties: [], fame: 0, department: null, ...person });
  return Object.assign(ok(hire(s, id)), { lastId: id });
}

/** Builds a room of a kind where the game proposes it, on the lowest floor with room, with everything on its checklist. Its id is `lastId`. */
function room(state: GameState, type: RoomType, ...extra: FurnitureType[]): GameState & { lastId?: string } {
  const floor = [1, 2].find((f) => proposeRoom(state, f, type))!;
  let s = ok(buildRoom(state, { ...proposeRoom(state, floor, type)!, type }));
  const id = s.lastId!;
  if (STUDIO_REQUIREMENTS[type]) s = ok(addMissingEquipment(s, id));
  for (const piece of extra) s = ok(autoPlaceFurniture(s, id, piece));
  return Object.assign(s, { lastId: id });
}

/** A writers' room with places for `n` writers, and `n` writers of this skill at them. Their ids are `writers`. */
function writers(state: GameState, n: number, skill = 80): GameState & { writers: string[] } {
  // The checklist already places the first place.
  let s = room(state, 'writersRoom', ...Array<FurnitureType>(Math.max(0, n - 1)).fill('writingDesk'));
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    s = hirePerson(s, { role: 'writer', skill });
    ids.push(s.lastId!);
  }
  return Object.assign(s, { writers: ids });
}

describe('version 0.14.0', () => {
  describe('Penny (0.14.0)', () => {
    const asked = (s: GameState, id: string) => ({ ...s, guide: { stage: 'on' as const, quiet: 0, seen: [...LINES.map((l) => l.id).filter((x) => x !== id), 'television-later'] } });

    it('says that a sitcom needs writers, that a host works out a month, and that the top floor is open', () => {
      const base = station(130);
      const sitcom = room(base, 'tvSitcomStudio');
      expect(guideView(asked(sitcom, 'writers'))).toMatchObject({ kind: 'hint', line: { id: 'writers' } });
      expect(guideView(asked(writers(sitcom, 1), 'writers'))).toBeNull();

      const leaving = structuredClone(base);
      leaving.employees.find((e) => e.role === 'host')!.leaving = { on: leaving.day + POACH.noticeDays, rivalId: leaving.rivals[0]!.id };
      expect(guideView(asked(leaving, 'notice'))).toMatchObject({ kind: 'hint', line: { id: 'notice' } });

      expect(guideView(asked({ ...base, floorsUnlocked: 6 }, 'top-floor'))).toMatchObject({ kind: 'hint', line: { id: 'top-floor' } });
      expect(guideView(asked({ ...base, floorsUnlocked: 5 }, 'top-floor'))).toBeNull();
    });
  });
});

// From version015.
{
function ok(result: ActionResult): GameState & { lastId?: string } {
  if (!result.ok) throw new Error(result.error);
  return Object.assign(result.state, { lastId: result.id });
}

/** A radio station from the sensible test player, a month on the air, with everything open, money to spare and two floors; without the cooks it may have hired. */
const station = (): GameState => {
  // Without the library and post room the bot keeps its records in (0.18.0): the tests below build rooms where the game proposes them.
  const s = structuredClone(withoutRecordRooms(unlockAll(advance(sensibleBot(createInitialState(1)), 30))));
  s.money = 5_000_000;
  s.floorsUnlocked = 2;
  s.employees = s.employees.filter((e) => e.role !== 'cook');
  for (const room of s.rooms) room.furniture = room.furniture.filter((f) => f.type !== 'stove');
  return s;
};

/** Hires a made-up person straight from the pool. */
function hirePerson(state: GameState, person: Partial<Person> & Pick<Person, 'role'>): GameState & { lastId?: string } {
  const s = structuredClone(state);
  const id = `p-${s.nextId++}`;
  s.candidates.push({ id, name: `Test ${person.role} ${id}`, skill: 50, salary: 2_000, specialties: [], fame: 0, department: null, ...person });
  return Object.assign(ok(hire(s, id)), { lastId: id });
}

/** Builds a room of a kind where the game proposes it, with everything on its checklist and more pieces. Its id is `lastId`. */
function room(state: GameState, type: RoomType, ...extra: FurnitureType[]): GameState & { lastId?: string } {
  const floor = [1, 2].find((f) => proposeRoom(state, f, type))!;
  let s = ok(buildRoom(state, { ...proposeRoom(state, floor, type)!, type }));
  const id = s.lastId!;
  if (STUDIO_REQUIREMENTS[type]) s = ok(addMissingEquipment(s, id));
  for (const piece of extra) s = ok(autoPlaceFurniture(s, id, piece));
  return Object.assign(s, { lastId: id });
}

/** The station with a canteen that seats everyone. */
function fed(state: GameState): GameState {
  let s = state.rooms.some((r) => r.type === 'canteen') ? state : room(state, 'canteen');
  const canteen = s.rooms.find((r) => r.type === 'canteen')!.roomId;
  while (canteenCoverage(s) < 1) s = ok(autoPlaceFurniture(s, canteen, 'canteenTable'));
  return s;
}

describe('version 0.15.0', () => {
  it('has Penny say something about a cook and a threatened strike', () => {
    const asked = (s: GameState, id: string) => ({ ...s, guide: { stage: 'on' as const, quiet: 0, seen: [...LINES.map((l) => l.id).filter((x) => x !== id), 'television-later'] } });
    let big = fed(station());
    while (big.employees.length < 15) big = hirePerson(big, { role: 'production' });
    expect(guideView(asked(big, 'cook'))).toMatchObject({ kind: 'hint', line: { id: 'cook' } });
    expect(guideView(asked(hirePerson(big, { role: 'cook' }), 'cook'))).toBeNull();
    const warned = { ...station(), unrest: { sales: { since: 0, warnedOn: 14, strikeUntil: null } } };
    expect(guideView(asked(warned, 'strike'))).toMatchObject({ kind: 'hint', line: { id: 'strike' } });
  });
});
}

// From version017.
describe('Penny points out the cables (0.17.0, #46)', () => {
  it('says in the master control step that it has to be connected, and the next step sends her to Cables (#516)', () => {
    const mcr = STEPS.find((line) => line.id === 'mcr')!;
    expect(mcr.say).toMatch(/Then it has to be connected, and that is yours to do\.$/);
    expect(mcr.say).not.toMatch(/lay themselves/);
    expect(STEPS[STEPS.indexOf(mcr) + 1]!.id).toBe('cables');
    expect(STEPS.find((line) => line.id === 'cables')!.say).toMatch(/Open Cables, in the menu/);
    // The words changed in 0.24.0; the recordings are in.
    expect(TO_RECORD.mcr).toBeUndefined();
    expect(TO_RECORD.cables).toBeUndefined();
    expect(TO_RECORD['cable-loose']).toBeUndefined();
  });

  it('is told about a loose cable once a show has been on the air (#516)', () => {
    const hint = HINTS.find((line) => line.id === 'cable-loose')!;
    expect(hint.say).toMatch(/Something is not plugged in/);
  });
});

describe('Penny says a studio is too far from a switch board (0.25.0, #631)', () => {
  const piece = (id: string, type: FurnitureType) => ({ id, type, x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
  const rooms = () => [
    { roomId: 'r', name: 'R', type: 'radioStudio' as const, floor: 1, x: 40, y: 0, w: 3, h: 3, door: { x: 40, z: 0 }, furniture: [piece('d', 'mixingDesk'), piece('l', 'onAirLight')], cleanliness: 100, issue: null },
    { roomId: 'm', name: 'M', type: 'masterControl' as const, floor: 1, x: 0, y: 0, w: 3, h: 5, door: { x: 0, z: 0 }, furniture: [piece('k', 'mcrDesk'), piece('w', 'monitorWall')], cleanliness: 100, issue: null },
  ];

  it('is due while a mixer or radio studio has no board and no master control in reach, and waits for a recording', () => {
    const s = { ...createInitialState(1), rooms: rooms() };
    expect(DUE.switchboard!(s)).toBe(true);
    // Master control within reach, or a board within reach, or the grace of an older game, and it is quiet.
    expect(DUE.switchboard!({ ...s, rooms: [{ ...rooms()[0]!, x: 6 }, rooms()[1]!] })).toBe(false);
    expect(DUE.switchboard!({ ...s, rooms: [...rooms(), { roomId: 'sw', name: 'S', type: 'switchRoom' as const, floor: 1, x: 36, y: 0, w: 1, h: 2, door: { x: 36, z: 0 }, furniture: [piece('b', 'switchBoard')], cleanliness: 100, issue: null }] })).toBe(false);
    expect(DUE.switchboard!({ ...s, grace: { switchBoards: s.day + 10 } })).toBe(false);
    expect(HINTS.find((line) => line.id === 'switchboard')!.say).toMatch(/too far from any switch board/);
    expect(TO_RECORD.switchboard).toBeUndefined();
  });
});

describe('Penny says a rival has noticed you (0.23.0, #410)', () => {
  it('is due once a rival watches you, and waits for a recording', () => {
    const s = createInitialState(1);
    expect(DUE.rivalry!(s)).toBe(false);
    s.rivals[0]!.rivalry = RIVALRY.watch;
    expect(DUE.rivalry!(s)).toBe(true);
    expect(TO_RECORD.rivalry).toBeUndefined();
  });
});

describe('Penny says a third TV channel is open (0.23.0, #479)', () => {
  it('is due once it is open, two TV channels are on air and a TV licence is free, and waits for a recording', () => {
    const s = createInitialState(1);
    expect(DUE['third-tv']!(s)).toBe(false);
    s.unlocked = [...s.unlocked, 'thirdTvChannel'];
    s.licenses.push(
      { id: 'l1', regionId: 'capital', medium: 'tv', channelId: 't1', price: 1, expiresOn: s.day + 900 },
      { id: 'l2', regionId: 'north', medium: 'tv', channelId: 't2', price: 1, expiresOn: s.day + 900 },
    );
    s.licensesIssued.tv.coast = (s.licensesIssued.tv.coast ?? 0) + 1;
    expect(DUE['third-tv']!(s)).toBe(true);
    expect(TO_RECORD['third-tv']).toBeUndefined();
  });
});
