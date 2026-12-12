import { describe, expect, it } from 'vitest';
import { RECORDED } from '../config/balance';
import { STUDIO_REQUIREMENTS, type FurnitureType, type RoomType } from '../config/office';
import { SLOTS } from '../config/world';
import { DAY_BEATS, castName, peopleAt, slotAt, whereabouts } from './layout';
import { buildRoom, buyLicense, createChannel, createShow, hire, scheduleShow, setChannelManager, type ActionResult } from '../sim/actions';
import { sensibleBot } from '../sim/bots';
import { addMissingEquipment, autoPlaceFurniture, withoutRecordRooms } from '../sim/fixtures';
import { createInitialState } from '../sim/newGame';
import { shootsTomorrow } from '../sim/recording';
import { proposeRoom } from '../sim/rooms';
import type { GameState, Person } from '../sim/state';
import { advance } from '../sim/tick';
import { unlockAll } from '../sim/unlocks';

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

/** A TV channel in Coaxia with a manager of its own, beside the radio station. */
function withTv(state: GameState): GameState {
  let s = ok(createChannel(state, { name: 'Test TV', logo: { shape: 'square', color: '#000', initials: 'TV' }, medium: 'tv' }));
  const tvId = s.lastId!;
  s = ok(buyLicense(s, tvId, 'capital'));
  s = hirePerson(s, { role: 'channelManager' });
  const manager = s.lastId!;
  s = ok(autoPlaceFurniture(s, s.rooms.find((r) => r.type === 'managementOffice')!.roomId, 'managerDesk'));
  return ok(setChannelManager(s, tvId, manager));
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

/** Production staff with a workstation each. */
function producers(state: GameState, n: number): GameState & { staff: string[] } {
  let s = room(state, 'office', ...Array<FurnitureType>(n).fill('workstation'));
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    s = hirePerson(s, { role: 'production' });
    ids.push(s.lastId!);
  }
  return Object.assign(s, { staff: ids });
}

/** A TV station with a sitcom or reality show of its own, with its writers and five producers. It is not on a schedule. */
function withSet(genre: 'sitcom' | 'reality', type: 'tvSitcomStudio' | 'tvRealityStudio'): GameState & { lastId?: string; studio: string } {
  let s: GameState & { lastId?: string } = withTv(structuredClone(station()));
  s.techs.push('realityFormat');
  s = room(s, type);
  const studio = s.lastId!;
  const team = writers(s, 2);
  s = producers(team, 5);
  const staff = (s as GameState & { staff: string[] }).staff;
  s = ok(createShow(s, { name: 'On the set', genre, hostId: null, staffIds: staff, writerIds: team.writers, studioId: studio }));
  return Object.assign(s, { studio });
}

/** The first beat of a slot. */
const beatOfSlot = (slot: number) => Array.from({ length: DAY_BEATS }, (_, b) => b).find((b) => slotAt(b) === slot)!;
const castAt = (s: GameState, beat: number) => [...peopleAt(s, beat).values()].filter((p) => p.id.startsWith('visitor-cast-'));

describe('version 0.14.0', () => {
  describe('a cast on the set (R87)', () => {
    it('plays a sitcom or reality show while it is shot, one of them in the confession booth', () => {
      for (const [genre, type, cast] of [['sitcom', 'tvSitcomStudio', 3], ['reality', 'tvRealityStudio', 5]] as const) {
        const made = withSet(genre, type);
        const { studio } = made;
        let s: GameState = made;
        const showId = made.lastId!;
        const tv = s.channels.find((c) => c.medium === 'tv')!;
        s = ok(scheduleShow(s, tv.id, SLOTS.indexOf('evening'), showId));
        // A new show starts with scripts: it shoots in the slots its studio has free (see shootsTomorrow).
        const slot = shootsTomorrow(s).get(showId)![0]!;
        const people = castAt(s, beatOfSlot(slot));
        expect(people, genre).toHaveLength(cast);
        expect(people.every((p) => p.roomId === studio)).toBe(true);
        expect(people.map((p) => p.name)).toEqual(people.map((_, i) => castName(showId, i)));
        expect(whereabouts(s, people[0]!)).toMatch(/Shooting “On the set” in .*, in the cast/);
        // Not while no slot is on: before the first show.
        expect(castAt(s, 0)).toEqual([]);
      }
    });
  });
});

describe('the cast comes for the shoot (#591)', () => {
  const sitcom = () => withSet('sitcom', 'tvSitcomStudio');

  it('is there for a show that shoots but airs nowhere', () => {
    const s = sitcom();
    const showId = s.lastId!;
    const slots = shootsTomorrow(s).get(showId)!;
    expect(slots.length).toBeGreaterThan(0);
    expect(castAt(s, beatOfSlot(slots[0]!))).toHaveLength(3);
  });

  it('is not there in the slot it airs in when it does not shoot, with the can full', () => {
    const made = sitcom();
    const showId = made.lastId!;
    let s: GameState = made;
    const tv = s.channels.find((c) => c.medium === 'tv')!;
    s = ok(scheduleShow(s, tv.id, SLOTS.indexOf('evening'), showId));
    s.shows.find((x) => x.id === showId)!.canned = { episodes: RECORDED.maxCanned, quality: 60 };
    s = structuredClone(s);
    expect(shootsTomorrow(s).has(showId)).toBe(false);
    for (let slot = 0; slot < SLOTS.length; slot++) expect(castAt(s, beatOfSlot(slot)), `slot ${slot}`).toEqual([]);
  });

  it('is not there when there are no scripts to shoot', () => {
    const made = sitcom();
    const showId = made.lastId!;
    let s: GameState = made;
    const tv = s.channels.find((c) => c.medium === 'tv')!;
    s = ok(scheduleShow(s, tv.id, SLOTS.indexOf('evening'), showId));
    const show = s.shows.find((x) => x.id === showId)!;
    show.scripts = 0;
    show.writerIds = [];
    s = structuredClone(s);
    expect(shootsTomorrow(s).has(showId)).toBe(false);
    for (let slot = 0; slot < SLOTS.length; slot++) expect(castAt(s, beatOfSlot(slot)), `slot ${slot}`).toEqual([]);
  });
});
