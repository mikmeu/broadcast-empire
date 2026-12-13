import { describe, expect, it } from 'vitest';
import { EXTRA_PRODUCER, INVESTIGATIONS, JOURNALISTS, JOURNALIST_CANDIDATES, ENGINEERS, FRESHNESS_DECAY, DECOR, DRESSING, EDITOR_CANDIDATES, EDITORS, WRITER_CANDIDATES, WRITERS } from '../config/balance';
import { beatFit, showLimit, productionSkill, engineeredShows, isEngineered, showQuality, madeUpHosts, writingSkill } from './broadcast';
import { sensibleBot, type Bot } from './bots';
import { createInitialState } from './newGame';
import { employeesWithDesk } from './office';
import type { Employee, GameState, Show, Person } from './state';
import { tick, advance } from './tick';
import { getGenre, hasHost, GENRES } from '../config/genres';
import { STUDIO_REQUIREMENTS, type FurnitureType, type RoomType } from '../config/office';
import { buildRoom, hire, type ActionResult, createShow, setChannelEngineer, closeChannel, fire } from './actions';
import { addMissingEquipment, autoPlaceFurniture, withoutRecordRooms } from './fixtures';
import { proposeRoom } from './rooms';
import { unlockAll } from './unlocks';
import { peopleAt } from '../office/layout';
import { generateCandidates } from './generate';
import { Rng } from './rng';
import { ARTICLES } from '../wiki/articles';

/** The sensible bot's company after a number of days. */
function company(days: number, seed = 1, bot: Bot = sensibleBot): GameState {
  let s = createInitialState(seed);
  for (let day = 0; day < days; day++) s = tick(bot(s));
  return s;
}

describe('version 0.10.0', () => {
  describe('an extra producer always helps (R54)', () => {
    it('the best ones count, as many as the genre needs; everyone beyond adds a little', () => {
      const s = company(40);
      const desked = employeesWithDesk(s);
      const [good, weak, third, fourth] = s.employees.filter((e) => e.role === 'production' && desked.has(e.id)).sort((a, b) => b.skill - a.skill);
      expect(good!.skill).toBeGreaterThan(weak!.skill);
      const top40 = (...staff: (Employee | undefined)[]): Show => ({ id: 'x', name: 'x', genre: 'top40', hostId: null, staffIds: staff.map((e) => e!.id), writerIds: [], editorIds: [], studioId: null, freshness: 1, tone: 'normal' });
      const alone = productionSkill(s, top40(good), desked);
      // A show that needs one producer: a second, weaker one used to pull the average down.
      expect(productionSkill(s, top40(good, weak), desked)).toBeCloseTo(alone * (1 + EXTRA_PRODUCER.bonus), 6);
      expect(productionSkill(s, top40(weak, good), desked)).toBeCloseTo(alone * (1 + EXTRA_PRODUCER.bonus), 6);
      // And there is an end to it.
      if (third && fourth) expect(productionSkill(s, top40(good, weak, third, fourth), desked)).toBeCloseTo(alone * (1 + EXTRA_PRODUCER.bonus * EXTRA_PRODUCER.max), 6);
      // A show that is short of staff is still held back by that.
      const morning = { ...top40(good), genre: 'morningShow' as const };
      expect(productionSkill(s, morning, desked)).toBeCloseTo(alone / 2, 6);
    });
  });
});

// From version015.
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

/** The radio station that has a produced show on its schedule. */
const producedStation = (s: GameState) => s.channels.find((c) => c.medium === 'radio' && c.schedule.some((id) => id && isEngineered(getGenre(s.shows.find((x) => x.id === id)!.genre))))!;

describe('version 0.15.0', () => {
  describe('audio engineers (R47)', () => {
    it('make the radio shows they look after wear more slowly', () => {
      const base = station();
      let s = room(base, 'audioRoom');
      s = hirePerson(s, { role: 'engineer', skill: 60 });
      const engineer = s.lastId!;
      const desked = employeesWithDesk(s);
      expect(desked.has(engineer)).toBe(true);
      // Nobody is placed on a station by themselves (#512).
      expect(engineeredShows(s, desked).size).toBe(0);
      const channel = producedStation(s);
      s = ok(setChannelEngineer(s, channel.id, engineer));
      const looked = engineeredShows(s, desked);
      // All the produced radio shows on the station, not only some of them.
      const produced = new Set(channel.schedule.filter((id) => id && isEngineered(getGenre(s.shows.find((x) => x.id === id)!.genre))));
      expect(produced.size).toBeGreaterThan(0);
      expect(new Set(looked.keys())).toEqual(produced);
      const [showId, { slower }] = [...looked][0]!;
      expect(slower).toBeGreaterThan(0);
      expect(slower).toBeLessThanOrEqual(ENGINEERS.slower);
      // The show loses that much less freshness the next day it airs.
      const fresh = (x: GameState) => x.shows.find((y) => y.id === showId)!.freshness;
      const lost = fresh(s) - fresh(tick(s));
      expect(lost).toBeCloseTo(FRESHNESS_DECAY * (1 - slower), 6);
    });

    it('do nothing without an audio desk', () => {
      let s = hirePerson(station(), { role: 'engineer' });
      s = ok(setChannelEngineer(s, producedStation(s).id, s.lastId!));
      expect(engineeredShows(s, employeesWithDesk(s)).size).toBe(0);
    });

    it('do nothing on no station (#512)', () => {
      let s = room(station(), 'audioRoom');
      s = hirePerson(s, { role: 'engineer' });
      expect(engineeredShows(s, employeesWithDesk(s)).size).toBe(0);
    });

    describe('are put on one radio station (#512)', () => {
      it('refuses a TV channel, anyone but an engineer and an engineer of another station', () => {
        let s = hirePerson(station(), { role: 'engineer' });
        const engineer = s.lastId!;
        const [one, two] = [producedStation(s), { ...producedStation(s), id: 'c-second' }];
        const tv = { ...one, id: 'c-tv', medium: 'tv' as const };
        s.channels.push(two, tv);
        expect(setChannelEngineer(s, 'c-tv', engineer).ok).toBe(false);
        expect(setChannelEngineer(s, one.id, s.employees.find((e) => e.role !== 'engineer')!.id).ok).toBe(false);
        s = ok(setChannelEngineer(s, one.id, engineer));
        expect(setChannelEngineer(s, 'c-second', engineer).ok).toBe(false);
        // Pressing again takes them off.
        s = ok(setChannelEngineer(s, one.id, null));
        expect(s.channels.find((c) => c.id === one.id)!.engineerId).toBeNull();
        expect(setChannelEngineer(s, 'c-second', engineer).ok).toBe(true);
      });

      it('are freed when fired or when the station closes', () => {
        let s = hirePerson(station(), { role: 'engineer' });
        const engineer = s.lastId!;
        const channel = producedStation(s);
        s = ok(setChannelEngineer(s, channel.id, engineer));
        const fired = ok(fire(s, engineer));
        expect(fired.channels.find((c) => c.id === channel.id)!.engineerId).toBeNull();
        const closed = ok(closeChannel(s, channel.id));
        expect(closed.employees.find((e) => e.id === engineer)).toBeDefined();
        expect(closed.channels.some((c) => c.engineerId === engineer)).toBe(false);
      });

      it('give a show on two stations the better engineer', () => {
        let s = room(room(station(), 'audioRoom'), 'audioRoom');
        s = hirePerson(s, { role: 'engineer', skill: 40 });
        const weak = s.lastId!;
        s = hirePerson(s, { role: 'engineer', skill: 90 });
        const good = s.lastId!;
        const desked = employeesWithDesk(s);
        expect(desked.has(weak) && desked.has(good)).toBe(true);
        const first = producedStation(s);
        const showId = first.schedule.find((id) => id && isEngineered(getGenre(s.shows.find((x) => x.id === id)!.genre)))!;
        s.channels.push({ ...structuredClone(first), id: 'c-second', engineerId: null });
        s = ok(setChannelEngineer(s, first.id, weak));
        s = ok(setChannelEngineer(s, 'c-second', good));
        expect(engineeredShows(s, desked).get(showId)!.engineerId).toBe(good);
        // On a tie the first station's engineer keeps it.
        s.employees.find((e) => e.id === weak)!.skill = 90;
        expect(engineeredShows(s, desked).get(showId)!.engineerId).toBe(weak);
      });
    });
  });
});

// From version016.
{
function ok(result: ActionResult): GameState & { lastId?: string } {
  if (!result.ok) throw new Error(result.error);
  return Object.assign(result.state, { lastId: result.id });
}

/** A radio station from the sensible test player, a month on the air, with everything open, money to spare and two floors. */
const station = (): GameState => {
  const s = structuredClone(unlockAll(advance(sensibleBot(createInitialState(1)), 30)));
  s.money = 5_000_000;
  s.floorsUnlocked = 2;
  return s;
};

/** Hires a made-up person straight from the pool. Their id is `lastId`. */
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

describe('version 0.16.0', () => {
  it('a recording booth makes the shows of its audio engineer better (R130)', () => {
    let s = room(station(), 'audioRoom');
    const audio = s.lastId!;
    s = hirePerson(s, { role: 'engineer', skill: 60 });
    s = ok(setChannelEngineer(s, producedStation(s).id, s.lastId!));
    s = tick(s);
    const show = s.shows.find((x) => getGenre(x.genre).medium === 'radio' && x.studioId && producedStation(s).schedule.includes(x.id) && isEngineered(getGenre(x.genre)))!;
    const before = showQuality(s, show);
    expect(before.recorded).toBe(1);
    s = ok(autoPlaceFurniture(s, audio, 'recordingBooth'));
    const after = showQuality(s, show);
    expect(after.recorded).toBe(1 + DECOR.recordingBooth);
    expect(after.quality).toBeCloseTo(before.quality * (1 + DECOR.recordingBooth));
  });
});
}

// From version014.
{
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

describe('version 0.14.0', () => {
  describe('writers (R110)', () => {
    it('work at a place in a writers’ room, once it has its story board', () => {
      let s = hirePerson(station(), { role: 'writer' });
      const writer = s.lastId!;
      s = ok(buildRoom(s, { ...proposeRoom(s, 1, 'writersRoom')!, type: 'writersRoom' }));
      const roomId = s.lastId!;
      s = ok(autoPlaceFurniture(s, roomId, 'writingDesk'));
      // Without the story board nobody writes there.
      expect(employeesWithDesk(s).has(writer)).toBe(false);
      s = ok(autoPlaceFurniture(s, roomId, 'storyBoard'));
      expect(employeesWithDesk(s).get(writer)).toMatchObject({ roomId });
      // Nobody else takes a writer's place, and a writer takes no workstation.
      const others = s.employees.filter((e) => e.role !== 'writer').map((e) => e.id);
      expect(others.some((id) => employeesWithDesk(s).get(id)?.roomId === roomId)).toBe(false);
      // In the office they sit at it, during their hours.
      expect(peopleAt(s).get(writer)).toMatchObject({ roomId, activity: 'sit' });
    });

    it('come into the hiring pool every month with the editors, without changing anything else a seeded game draws', () => {
      const s = createInitialState(1);
      const rng = new Rng(7);
      const before = s.nextId;
      const pool = generateCandidates(s, rng, 1980);
      const written = pool.filter((p) => p.role === 'writer');
      expect(written).toHaveLength(WRITER_CANDIDATES);
      // They take no number from the game's counter, and their ids are their own.
      expect(pool.filter((p) => p.role === 'editor')).toHaveLength(EDITOR_CANDIDATES);
      // (Nor do the audio engineers, cooks and clerks of 0.15.0, drawn after them, the talent managers of 0.18.0 and the recruiters of 0.17.0.)
      const side = pool.filter((p) => ['writer', 'editor', 'engineer', 'cook', 'clerk', 'talentManager', 'recruiter', 'scheduler', 'guard', 'lawyer', 'callAgent', 'reporter', 'meteorologist', 'psychologist', 'journalist'].includes(p.role) || p.department === 'hr' || p.department === 'facilities').length;
      expect(s.nextId - before).toBe(pool.length - side);
      expect(new Set(pool.map((p) => p.id)).size).toBe(pool.length);
      // Nobody in the pool is best at a genre that has no host.
      expect(pool.flatMap((p) => p.specialties).some((g) => !hasHost(getGenre(g)))).toBe(false);
    });

    it('make a sitcom, which has no host: their writing counts in a host’s place', () => {
      let s = room(station(), 'tvSitcomStudio');
      const studio = s.lastId!;
      s = producers(s, 5);
      const staff = (s as GameState & { staff: string[] }).staff;
      s = hirePerson(s, { role: 'host', specialties: ['sitcom'] });
      const host = s.lastId!;
      // A host given to a sitcom is left out.
      s = ok(createShow(s, { name: 'Coffee & Co', genre: 'sitcom', hostId: host, staffIds: staff, studioId: studio }));
      const id = s.lastId!;
      const show = () => s.shows.find((x) => x.id === id)!;
      expect(show().hostId).toBeNull();
      expect(showQuality(s, show()).problems).toEqual(['No writers']);

      const team = writers(s, 2);
      s = team;
      s = ok(createShow(s, { name: 'Coffee & Co 2', genre: 'sitcom', hostId: null, staffIds: staff, writerIds: team.writers, studioId: studio }));
      const written = s.shows.find((x) => x.id === s.lastId)!;
      const q = showQuality(s, written);
      expect(q.problems).toEqual([]);
      expect(q.host).toBe(q.writing);
      expect(q.writing).toBe(writingSkill(s, written, employeesWithDesk(s)));
      expect(q.quality).toBeGreaterThan(0);
      // One writer of the two it needs counts for half.
      const alone = showQuality(s, { ...written, writerIds: [team.writers[0]!] });
      expect(alone.writing).toBeCloseTo(q.writing / 2, 6);
      // Writers without a place write nothing, and the show says why.
      const noRoom = structuredClone(s);
      noRoom.rooms = noRoom.rooms.filter((r) => r.type !== 'writersRoom');
      expect(showQuality(noRoom, written).problems).toContain('Writers have no place in a writers’ room');
    });

    it('make a kids’ show or a radio drama up to a tenth better, and those keep their host', () => {
      expect(GENRES.filter((g) => g.writers && !g.writers.lead).map((g) => g.id).sort()).toEqual(['kids', 'radioDrama']);
      for (const genre of GENRES.filter((g) => g.writers && !g.writers.lead)) expect(hasHost(genre), genre.id).toBe(true);
      let s: GameState & { lastId?: string } = room(station(), 'tvKidsStudio');
      const studio = s.lastId!;
      s = producers(s, 3);
      const staff = (s as GameState & { staff: string[] }).staff;
      s = hirePerson(s, { role: 'host', specialties: ['kids'] });
      const host = s.lastId!;
      const team = writers(s, 1, 100);
      s = team;
      const kids: Show = { id: 'kids', name: 'Kids Club', genre: 'kids', hostId: host, staffIds: staff, writerIds: [], editorIds: [], studioId: studio, freshness: 1, tone: 'normal' };
      const without = showQuality(s, kids);
      const written = showQuality(s, { ...kids, writerIds: team.writers });
      expect(without.problems).toEqual([]);
      expect(without.writers).toBe(1);
      expect(written.writers).toBeGreaterThan(1);
      expect(written.writers).toBeLessThanOrEqual(1 + WRITERS.bonus);
      expect(written.quality / without.quality).toBeCloseTo(written.writers, 6);
    });

    it('make the soap opera too, which has no host either', () => {
      expect(hasHost(getGenre('soap'))).toBe(false);
      expect(getGenre('soap').writers).toEqual({ needed: 2, lead: true });
      let s: GameState & { lastId?: string } = structuredClone(station());
      s.techs.push('soapOperaFormat');
      s = room(s, 'tvSoapStudio');
      const studio = s.lastId!;
      s = hirePerson(s, { role: 'host', specialties: ['top40'] });
      s = ok(createShow(s, { name: 'Pub Life', genre: 'soap', hostId: s.lastId!, staffIds: [], studioId: studio }));
      const soap = s.shows.find((x) => x.id === s.lastId)!;
      expect(soap.hostId).toBeNull();
      expect(showQuality(s, soap).problems).toContain('No writers');
    });

    it('write two shows each at most', () => {
      let s = room(station(), 'tvSitcomStudio');
      const studio = s.lastId!;
      s = producers(s, 5);
      const staff = (s as GameState & { staff: string[] }).staff;
      const team = writers(s, 2);
      s = team;
      for (let n = 0; n < WRITERS.showsEach; n++) s = ok(createShow(s, { name: `Sitcom ${n}`, genre: 'sitcom', hostId: null, staffIds: [], writerIds: team.writers, studioId: studio }));
      const third = createShow(s, { name: 'One too many', genre: 'sitcom', hostId: null, staffIds: staff, writerIds: team.writers, studioId: studio });
      expect(third).toMatchObject({ ok: false, error: expect.stringMatching(/already writes 2 shows/) });
      // A writer is no producer, and a producer no writer.
      expect(createShow(s, { name: 'Mixed up', genre: 'sitcom', hostId: null, staffIds: [], writerIds: [staff[0]!], studioId: studio })).toMatchObject({ ok: false, error: 'Only writers can write a show.' });
    });
  });

  describe('video editors and the editing room (R46)', () => {
    it('edit a produced TV show, one each, and make it up to a tenth better', () => {
      let s: GameState & { lastId?: string } = room(station(), 'tvKidsStudio');
      const studio = s.lastId!;
      s = producers(s, 3);
      const staff = (s as GameState & { staff: string[] }).staff;
      s = hirePerson(s, { role: 'host', specialties: ['kids'] });
      const host = s.lastId!;
      s = room(s, 'editingRoom');
      const editingRoom = s.lastId!;
      s = hirePerson(s, { role: 'editor', skill: 100 });
      const editor = s.lastId!;
      expect(employeesWithDesk(s).get(editor)).toMatchObject({ roomId: editingRoom });
      s = hirePerson(s, { role: 'editor' });
      const second = s.lastId!;
      // Only one editor a show, and only an editor.
      expect(createShow(s, { name: 'Two', genre: 'kids', hostId: host, staffIds: staff, editorIds: [editor, second], studioId: studio })).toMatchObject({ ok: false, error: 'A show has one editor.' });
      expect(createShow(s, { name: 'Wrong', genre: 'kids', hostId: host, staffIds: staff, editorIds: [staff[0]!], studioId: studio })).toMatchObject({ ok: false, error: 'Only a video editor can edit a show.' });
      s = ok(createShow(s, { name: 'Kids Club', genre: 'kids', hostId: host, staffIds: staff, editorIds: [editor], studioId: studio }));
      const show = s.shows.find((x) => x.id === s.lastId)!;
      const edited = showQuality(s, show);
      const plain = showQuality(s, { ...show, editorIds: [] });
      expect(edited.edited).toBeGreaterThan(1);
      expect(edited.edited).toBeLessThanOrEqual(1 + EDITORS.bonus);
      expect(edited.quality / plain.quality).toBeCloseTo(edited.edited, 6);
      // Radio shows are not edited.
      const radio = ok(createShow(s, { name: 'Radio', genre: 'top40', hostId: null, staffIds: [], editorIds: [second], studioId: null }));
      expect(radio.shows.find((x) => x.id === radio.lastId)!.editorIds).toEqual([]);
    });
  });

  describe('a dressing room (R111)', () => {
    it('makes up two TV hosts for every make-up table, the most famous first, and their shows look better', () => {
      let s: GameState & { lastId?: string } = room(station(), 'tvKidsStudio');
      const studio = s.lastId!;
      s = producers(s, 3);
      const staff = (s as GameState & { staff: string[] }).staff;
      s = hirePerson(s, { role: 'host', specialties: ['kids'], fame: 50 });
      const host = s.lastId!;
      s = ok(createShow(s, { name: 'Kids Club', genre: 'kids', hostId: host, staffIds: staff, studioId: studio }));
      const show = s.shows.find((x) => x.id === s.lastId)!;
      expect(madeUpHosts(s).size).toBe(0);
      const before = showQuality(s, show);
      s = room(s, 'dressingRoom');
      expect(madeUpHosts(s)).toEqual(new Set([host]));
      const after = showQuality(s, show);
      expect(after.madeUp).toBe(1 + DRESSING.bonus);
      expect(after.quality / before.quality).toBeCloseTo(1 + DRESSING.bonus, 6);
      // Radio hosts are not made up.
      expect([...madeUpHosts(s)].every((id) => s.shows.some((x) => x.hostId === id && getGenre(x.genre).medium === 'tv'))).toBe(true);
    });

    it('makes up only its own host in a room set for one host, and shares only the tables of the other rooms (#672)', () => {
      let s: GameState & { lastId?: string } = room(station(), 'tvKidsStudio');
      const studio = s.lastId!;
      s = producers(s, 3);
      const staff = (s as GameState & { staff: string[] }).staff;
      s = hirePerson(s, { role: 'host', specialties: ['kids'], fame: 50 });
      const first = s.lastId!;
      s = ok(createShow(s, { name: 'Kids Club', genre: 'kids', hostId: first, staffIds: staff, studioId: studio }));
      s = hirePerson(s, { role: 'host', specialties: ['kids'], fame: 90 });
      const famous = s.lastId!;
      s.shows.push({ ...structuredClone(s.shows.find((x) => x.name === 'Kids Club')!), id: 'second-show', name: 'Kids Club 2', hostId: famous });
      s = room(s, 'dressingRoom');
      const dressing = s.lastId!;
      // For everyone: two hosts to a table, as before.
      expect(madeUpHosts(s)).toEqual(new Set([first, famous]));
      // Set for the lesser host: they are made up alone, and the famous one waits for a table of the shared rooms, of which there is none.
      s.rooms.find((r) => r.roomId === dressing)!.hostId = first;
      expect(madeUpHosts(s)).toEqual(new Set([first]));
      // A second room for everyone makes up the famous host again.
      s = room(s, 'dressingRoom');
      expect(madeUpHosts(s)).toEqual(new Set([first, famous]));
      // A room set for a host who is gone is for everyone.
      s.rooms.find((r) => r.roomId === dressing)!.hostId = 'nobody';
      expect(madeUpHosts(s).has(famous)).toBe(true);
    });
  });

  it('has a wiki article about writers', () => {
    const article = ARTICLES.find((a) => a.id === 'writers');
    expect(article).toBeDefined();
    expect(JSON.stringify(article)).toMatch(/writers’ room/);
  });
});
}

describe('journalists on news, sports and talk shows (#700)', () => {
  const journalistsAt = (s: GameState) => {
    const desked = employeesWithDesk(s);
    return { desked, js: s.employees.filter((e) => e.role === 'journalist' && desked.has(e.id)) };
  };
  const newsShow = (staff: Employee[], genre: Show['genre'] = 'news'): Show => ({ id: 'x', name: 'x', genre, hostId: null, staffIds: staff.map((e) => e.id), writerIds: [], editorIds: [], studioId: null, freshness: 1, tone: 'normal' });

  it('a junior counts for less than a medior in their beat, a medior off their beat for less again', () => {
    const news = getGenre('news').beat;
    expect(beatFit({ role: 'journalist', seniority: 'junior', beat: 'news' }, news)).toBe(JOURNALISTS.fit.junior);
    expect(beatFit({ role: 'journalist', seniority: 'junior', beat: 'sport' }, news)).toBe(JOURNALISTS.fit.junior);
    expect(beatFit({ role: 'journalist', seniority: 'medior', beat: 'news' }, news)).toBe(JOURNALISTS.fit.inBeat);
    expect(beatFit({ role: 'journalist', seniority: 'senior', beat: 'sport' }, news)).toBe(JOURNALISTS.fit.offBeat);
    // Anyone else, and a show without a beat, are not weighed.
    expect(beatFit({ role: 'production', seniority: 'medior', beat: undefined }, news)).toBe(1);
    expect(beatFit({ role: 'journalist', seniority: 'junior', beat: 'news' }, getGenre('top40').beat)).toBe(1);
  });

  it('a junior grows towards the top with their days on the beat of the show (#702)', () => {
    const news = getGenre('news').beat;
    const { fullDays, juniorMax } = JOURNALISTS.experience;
    const junior = (beatXp?: Employee['beatXp']) => ({ role: 'journalist' as const, seniority: 'junior' as const, beat: 'news' as const, beatXp });
    expect(beatFit(junior(), news)).toBe(JOURNALISTS.fit.junior);
    expect(beatFit(junior({ news: fullDays / 2 }), news)).toBeCloseTo((JOURNALISTS.fit.junior + juniorMax) / 2);
    expect(beatFit(junior({ news: fullDays }), news)).toBeCloseTo(juniorMax);
    expect(beatFit(junior({ news: fullDays * 3 }), news)).toBeCloseTo(juniorMax);
    // Days on another beat do not count; mediors are unchanged.
    expect(beatFit(junior({ sport: fullDays }), news)).toBe(JOURNALISTS.fit.junior);
    expect(beatFit({ role: 'journalist', seniority: 'medior', beat: 'news', beatXp: { news: fullDays } }, news)).toBe(JOURNALISTS.fit.inBeat);
  });

  it('the ratings and the staffing report weigh a journalist by their fit with the beat of the show', () => {
    const s = structuredClone(company(40));
    const { desked, js } = journalistsAt(s);
    const crew = js.slice(0, getGenre('news').requiredStaff);
    expect(crew).toHaveLength(getGenre('news').requiredStaff);
    for (const j of crew) Object.assign(j, { skill: 40, seniority: 'medior', beat: 'news' });
    const inBeat = productionSkill(s, newsShow(crew), desked);
    for (const j of crew) j.beat = 'sport';
    expect(productionSkill(s, newsShow(crew), desked)).toBeCloseTo(inBeat * JOURNALISTS.fit.offBeat, 6);
    for (const j of crew) {
      j.seniority = 'junior';
      delete j.beatXp; // the days of the 40 played already would lift their fit (#702)
    }
    expect(productionSkill(s, newsShow(crew), desked)).toBeCloseTo(inBeat * JOURNALISTS.fit.junior, 6);
  });

  it('a medior on an investigation works at half strength on their shows until the report is ready (#703)', () => {
    const s = structuredClone(company(40));
    const { desked, js } = journalistsAt(s);
    const crew = js.slice(0, 3);
    for (const j of crew) Object.assign(j, { skill: 40, seniority: 'medior', beat: 'news' });
    const full = productionSkill(s, newsShow(crew), desked);
    s.investigations.push({ id: 'i1', leadId: 'lead', mediorIds: crew.map((j) => j.id), showId: null, topic: 'x', startedOn: s.day, daysDone: 3 });
    expect(productionSkill(s, newsShow(crew), desked)).toBeCloseTo(full * INVESTIGATIONS.mediorWork, 6);
    s.investigations[0]!.quality = 0.5;
    s.investigations[0]!.mediorIds = [];
    expect(productionSkill(s, newsShow(crew), desked)).toBeCloseTo(full, 6);
  });

  it('a junior is on two shows at most, a medior or a senior on three', () => {
    expect(showLimit({ role: 'journalist', seniority: 'junior' })).toBe(JOURNALISTS.showsEach.junior);
    expect(showLimit({ role: 'journalist', seniority: 'medior' })).toBe(JOURNALISTS.showsEach.medior);
    expect(showLimit({ role: 'journalist', seniority: 'senior' })).toBe(JOURNALISTS.showsEach.senior);
    expect(JOURNALISTS.showsEach.junior).toBe(2);
    expect(JOURNALISTS.showsEach.medior).toBe(3);
    const s = structuredClone(company(40));
    const first = s.employees.find((e) => e.role === 'journalist')!;
    const person = (id: string, seniority: 'junior' | 'medior'): Employee => ({ ...structuredClone(first), id, seniority });
    s.employees.push(person('jr', 'junior'), person('md', 'medior'));
    const make = (state: GameState, id: string, n: number) => createShow(state, { name: `Talk ${n}`, genre: 'talk', hostId: null, staffIds: [id], studioId: null });
    let junior = s;
    for (let n = 1; n <= 2; n++) junior = ok(make(junior, 'jr', n));
    const third = make(junior, 'jr', 3);
    expect(third.ok).toBe(false);
    expect(!third.ok && third.error).toMatch(/already works on 2 shows/);
    let medior = s;
    for (let n = 1; n <= 3; n++) medior = ok(make(medior, 'md', n));
    const fourth = make(medior, 'md', 4);
    expect(!fourth.ok && fourth.error).toMatch(/already works on 3 shows/);
  });

  it('news, sports and talk shows take journalists only, and other shows production staff only', () => {
    const s = unlockAll(structuredClone(company(40)));
    const journalist = s.employees.find((e) => e.role === 'journalist')!;
    const producer = s.employees.find((e) => e.role === 'production')!;
    for (const genre of ['news', 'tvNews', 'sportsCommentary', 'tvSports', 'talk', 'talkShow'] as const) {
      const refused = createShow(s, { name: 'x', genre, hostId: null, staffIds: [producer.id], studioId: null });
      expect(!refused.ok && refused.error).toBe('Only journalists can work on a news, sports or talk show.');
    }
    const music = createShow(s, { name: 'x', genre: 'top40', hostId: null, staffIds: [journalist.id], studioId: null });
    expect(!music.ok && music.error).toBe('Only production staff can produce a show.');
    // The podcast talk show keeps producers.
    expect(getGenre('podcastTalk').beat).toBeUndefined();
  });

  it('journalists come into the hiring pool each month, with a beat, and the pool before them is the same', () => {
    const s = createInitialState(1);
    const pool = generateCandidates(s, new Rng(7), 1970);
    const journalists = pool.filter((p) => p.role === 'journalist');
    expect(journalists).toHaveLength(JOURNALIST_CANDIDATES);
    expect(journalists.every((p) => p.beat !== undefined && p.seniority !== undefined)).toBe(true);
    expect(pool.slice(-JOURNALIST_CANDIDATES).map((p) => p.role)).toEqual(journalists.map(() => 'journalist'));
    expect(pool.filter((p) => p.role !== 'journalist').every((p) => p.beat === undefined)).toBe(true);
  });
});
