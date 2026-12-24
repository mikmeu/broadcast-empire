import { describe, expect, it } from 'vitest';
import { sensibleBot } from './bots';
import { channelOffAirReason } from './broadcast';
import { cablesToDraw } from './control';
import { createInitialState } from './newGame';
import { unlockAll } from './unlocks';
import { buildingOf, findRoom, placementError } from './office';
import { fromSaveFile, SAVE_VERSION, toSaveFile } from './save';
import type { GameState, Person, Show } from './state';
import { tick, advance } from './tick';
import { PENNY } from './inbox';
import { AUTOMATION, BARE, DAYS_PER_YEAR, GRACE, MORALE, RENEWAL, RIVALRY } from '../config/balance';
import { getGenre } from '../config/genres';
import { levelOf, xpForLevel } from '../config/levels';
import { MILESTONE_LIST } from '../config/milestones';
import { toDay } from './calendar';
import { withoutRecordRooms, addMissingEquipment, autoPlaceFurniture } from './fixtures';
import { STUDIO_REQUIREMENTS, type FurnitureType, type RoomType } from '../config/office';
import { buildRoom, hire, type ActionResult } from './actions';
import { proposeRoom } from './rooms';
import { producedTvShow, tvStation } from './tvFixtures';

/** The sensible bot's day-0 station: one channel in the Capital, five shows, free desks for two more staff. */
const station = () => structuredClone(unlockAll(sensibleBot(createInitialState(1))));

describe('saves from Phase 1', () => {
  it('upgrade to the Phase 2 state', () => {
    const s = structuredClone(station()) as unknown as Record<string, unknown> & GameState;
    // Shape a Phase 1 save: one rival, no Phase 2 fields, an unused license.
    const old = s as unknown as Record<string, unknown>;
    for (const key of ['offers', 'contracts', 'campaigns', 'promotion', 'loan', 'floorsUnlocked']) delete old[key];
    s.rivals = [s.rivals[0]!];
    delete (s.rivals[0] as unknown as Record<string, unknown>).personality;
    for (const e of s.employees) {
      delete (e as unknown as Record<string, unknown>).xp;
      delete (e as unknown as Record<string, unknown>).level;
    }
    for (const l of s.licenses) delete (l as unknown as Record<string, unknown>).price;
    (s.licenses as unknown[]).push({ id: 'l-old', regionId: 'north', medium: 'radio', channelId: null });
    const money = s.money;

    const { state, version } = fromSaveFile({ version: 2, savedAt: 1, state: s });
    expect(version).toBe(SAVE_VERSION);
    expect(state.rivals).toHaveLength(4);
    expect(state.employees.every((e) => e.level === 1 && e.xp === 0)).toBe(true);
    expect(state.licenses.map((l) => l.id)).not.toContain('l-old');
    expect(state.money).toBe(money + 20_000);
    // Every floor of the building is open in a save from before the levels (0.20.0).
    expect(state.floorsUnlocked).toBe(buildingOf(state).floors);
  });
});

// From phase3.
describe('saves from Phase 2', () => {
  it('upgrade to the Phase 3 state', () => {
    const s = structuredClone(unlockAll(sensibleBot(createInitialState(1)))) as unknown as Record<string, unknown> & GameState;
    const old = s as unknown as Record<string, unknown>;
    for (const key of ['viewers', 'licensesIssued', 'auctions', 'library', 'market', 'sportsRights']) delete old[key];
    for (const rival of s.rivals) rival.channels = rival.channels.filter((c) => c.medium === 'radio');
    const { state, version } = fromSaveFile({ version: 3, savedAt: 1, state: s });
    expect(version).toBe(SAVE_VERSION);
    expect(state.rivals.flatMap((r) => r.channels).filter((c) => c.medium === 'tv')).toHaveLength(1);
    expect(state.licensesIssued.tv.capital).toBe(2);
    expect(state.series.length).toBeGreaterThan(0);
    expect(tick(state).day).toBe(state.day + 1);
  });
});

// From phase4a.
describe('saves from Phase 3', () => {
  it('upgrade with tier-1 furniture and no techs', () => {
    const s = structuredClone(unlockAll(sensibleBot(createInitialState(1)))) as unknown as Record<string, unknown> & GameState;
    delete (s as Record<string, unknown>).techs;
    for (const room of s.rooms) for (const f of room.furniture) delete (f as unknown as Record<string, unknown>).tier;
    const { state, version } = fromSaveFile({ version: 4, savedAt: 1, state: s });
    expect(version).toBe(SAVE_VERSION);
    expect(state.techs).toEqual([]);
    expect(state.rooms.flatMap((r) => r.furniture).every((f) => f.tier === 1)).toBe(true);
  });
});

// From phase4b.
describe('saves from Phase 4a', () => {
  it('upgrade with a clean office, equipment in good repair and neutral morale', () => {
    const s = structuredClone(unlockAll(sensibleBot(createInitialState(1)))) as unknown as Record<string, unknown> & GameState;
    for (const e of s.employees) {
      delete (e as unknown as Record<string, unknown>).morale;
      delete (e as unknown as Record<string, unknown>).location;
    }
    for (const r of s.rooms) {
      delete (r as unknown as Record<string, unknown>).cleanliness;
      delete (r as unknown as Record<string, unknown>).issue;
      for (const f of r.furniture) delete (f as unknown as Record<string, unknown>).condition;
    }
    const { state, version } = fromSaveFile({ version: 5, savedAt: 1, state: s });
    expect(version).toBe(SAVE_VERSION);
    expect(state.employees.every((e) => e.morale === MORALE.neutral && e.location === null)).toBe(true);
    expect(state.rooms.every((r) => r.cleanliness === 100 && r.issue === null && r.furniture.every((f) => f.condition === 100))).toBe(true);
    expect(tick(state).day).toBe(1);
  });
});

// From phase4c.
describe('saves from Phase 4b', () => {
  it('upgrade with named rival hosts and no events in progress', () => {
    const s = structuredClone(unlockAll(sensibleBot(createInitialState(1)))) as unknown as Record<string, unknown> & GameState;
    for (const key of ['rightsAuctions', 'eventRights', 'poachOffers', 'lastPoachDay', 'headlines']) delete (s as Record<string, unknown>)[key];
    for (const show of s.rivals.flatMap((r) => r.channels).flatMap((c) => c.schedule)) delete (show as unknown as Record<string, unknown>).hostName;
    const { state, version } = fromSaveFile({ version: 6, savedAt: 1, state: s });
    expect(version).toBe(SAVE_VERSION);
    expect(state.headlines).toEqual([]);
    expect(state.lastPoachDay).toBeNull();
    const shows = state.rivals.flatMap((r) => r.channels).flatMap((c) => c.schedule);
    expect(shows.every((x) => (getGenre(x.genre).kind === 'produced') === (x.hostName !== ''))).toBe(true);
    expect(tick(state).day).toBe(1);
  });
});

// From phase5a.
describe('saves from Phase 4c', () => {
  it('upgrade as a normal game with no dividends paid', () => {
    const s = structuredClone(advance(sensibleBot(createInitialState(1)), 40)) as unknown as Record<string, unknown> & GameState;
    delete (s as Record<string, unknown>).difficulty;
    delete (s as Record<string, unknown>).dividendsPaid;
    delete (s.ledger as unknown as Record<string, unknown>).dividends;
    for (const r of s.monthlyReports) delete (r as unknown as Record<string, unknown>).dividends;
    const { state, version } = fromSaveFile({ version: 7, savedAt: 1, state: s });
    expect(version).toBe(SAVE_VERSION);
    expect(state).toMatchObject({ difficulty: 'normal', dividendsPaid: 0 });
    expect(state.ledger.dividends).toBe(0);
    expect(state.monthlyReports.every((r) => r.dividends === 0)).toBe(true);
    expect(tick(state).day).toBe(41);
  });
});

// From phase5b.
{
  /** The sensible bot's station on a date, with money to spend. */
  function station(year = 1970, month = 1, dayOfMonth = 1): GameState {
    const s = structuredClone(unlockAll(sensibleBot(createInitialState(1))));
    s.day = toDay(year, month, dayOfMonth);
    s.money = 1_000_000;
    // unlockAll gives the technologies of the jobs (#207), some ahead of 1970: none of them is a milestone here.
    s.techs = [];
    return s;
  }

  const reached = (s: GameState) => s.milestones.map((m) => m.id);

  describe('saves from Phase 5a', () => {
    it('upgrade with no milestones, which are then picked up on the next day', () => {
      const played = tick(station());
      const old = structuredClone(played) as unknown as Record<string, unknown> & GameState;
      delete (old as Record<string, unknown>).milestones;
      for (const c of old.lastDay!.channels) delete (c as unknown as Record<string, unknown>).regionListeners;
      for (const day of old.week) for (const c of day.channels) delete (c as unknown as Record<string, unknown>).regionListeners;
      const { state, version } = fromSaveFile({ version: 8, savedAt: 1, state: old });
      expect(version).toBe(SAVE_VERSION);
      expect(state.milestones).toEqual([]);
      expect(state.lastDay!.channels.every((c) => c.regionListeners !== undefined)).toBe(true);
      expect(reached(tick(state))).toEqual(['onAir']);
    });
  });
}

// From phase5c.
{
  const station = (): GameState => structuredClone(sensibleBot(createInitialState(1)));

  describe('saves from before Phase 5c', () => {
    it('upgrade with empty audience and region breakdowns', () => {
      const s = structuredClone(advance(station(), 10)) as unknown as Record<string, unknown> & GameState;
      for (const day of [s.lastDay!, ...s.week]) for (const c of day.channels) delete (c as unknown as Record<string, unknown>).audienceListeners;
      for (const r of s.weeklyReports) {
        for (const c of r.channels) {
          delete (c as unknown as Record<string, unknown>).audienceListeners;
          delete (c as unknown as Record<string, unknown>).regionListeners;
        }
      }
      const { state, version } = fromSaveFile({ version: 10, savedAt: 1, state: s });
      expect(version).toBe(SAVE_VERSION);
      expect(state.weeklyReports.every((r) => r.channels.every((c) => c.regionListeners && c.audienceListeners))).toBe(true);
      expect(tick(state).lastDay!.channels[0]!.audienceListeners.teens).toBeGreaterThan(0);
    });
  });
}

// From phase5d.
describe('saves from before Phase 5d', () => {
  it('upgrade with staggered expiry dates and no prestige', () => {
    const s = structuredClone(advance(unlockAll(sensibleBot(createInitialState(1))), 40)) as unknown as Record<string, unknown> & GameState;
    for (const key of ['prestige', 'licenseBars']) delete (s as Record<string, unknown>)[key];
    for (const l of s.licenses) delete (l as unknown as Record<string, unknown>).expiresOn;
    for (const c of s.channels) delete (c as unknown as Record<string, unknown>).lastEventDay;
    for (const c of s.rivals.flatMap((r) => r.channels)) delete (c as unknown as Record<string, unknown>).licenseExpiry;
    delete (s.ledger as unknown as Record<string, unknown>).events;
    delete (s.ledger as unknown as Record<string, unknown>).renewals;
    const { state, version } = fromSaveFile({ version: 11, savedAt: 1, state: s });
    expect(version).toBe(SAVE_VERSION);
    expect(state).toMatchObject({ prestige: 0, licenseBars: [] });
    const first = state.day + Math.round(RENEWAL.firstTermYears.min * 365.25);
    expect(state.licenses.every((l) => l.expiresOn >= first)).toBe(true);
    expect(state.rivals.flatMap((r) => r.channels).every((c) => c.regionIds.every((r) => c.licenseExpiry[r]! >= first))).toBe(true);
    expect(state.ledger.events + state.ledger.renewals).toBe(0);
    expect(tick(state).day).toBe(41);
  });
});

// From phase5g.
describe('saves from before Phase 5g', () => {
  it('load with every piece of furniture unturned', () => {
    let s = createInitialState(1);
    for (let day = 0; day < 40; day++) s = tick(sensibleBot(s));
    const old = structuredClone(s) as unknown as Record<string, unknown> & GameState;
    for (const room of old.rooms) for (const item of room.furniture) delete (item as unknown as Record<string, unknown>).turn;
    const { state, version } = fromSaveFile({ version: 12, savedAt: 1, state: old });
    expect(version).toBe(SAVE_VERSION);
    const furniture = state.rooms.flatMap((r) => r.furniture);
    expect(furniture.length).toBeGreaterThan(0);
    expect(furniture.every((f) => f.turn === 0)).toBe(true);
    expect(tick(state).day).toBe(41);
  });
});

// From version013.
{
  /** A radio station from the sensible test player, a month on the air, with everything open and money to spare. */
  const station = (days = 30): GameState => {
    // Without the library and post room the bot keeps its records in (0.18.0): the tests below build rooms where the game proposes them.
    const s = structuredClone(withoutRecordRooms(unlockAll(advance(sensibleBot(createInitialState(1)), days))));
    s.money = 3_000_000;
    s.floorsUnlocked = 2;
    return s;
  };

  describe('version 0.13.0', () => {
    it('a save from 0.12 keeps loading, with the new books and the week’s figures to come', () => {
      const s = station();
      const old = structuredClone(toSaveFile(s, 0)) as unknown as { version: number; state: Record<string, any> };
      old.version = 28;
      delete old.state.weekAgo;
      delete old.state.ledger.sponsorRevenue;
      delete old.state.ledger.fees;
      old.state.campaigns = [{ id: 'm1', targetId: s.channels[0]!.id, audience: 'all', weeklyBudget: 1_000, marketerId: 'x', endDay: s.day + 10 }];
      const { state } = fromSaveFile(old);
      expect(state.weekAgo).toEqual({});
      expect(state.ledger).toMatchObject({ sponsorRevenue: 0, fees: 0 });
      expect(state.campaigns[0]).toMatchObject({ weeks: 2, medium: 'newspaperSmall' });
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

describe('version 0.14.0', () => {
  describe('a game from 0.13.0', () => {
    it('turns a production studio into the studio of what it made, with that decor, and frees the host of a sitcom', () => {
      let s: GameState & { lastId?: string } = structuredClone(station());
      s = room(s, 'tvKidsStudio');
      const kidsRoom = s.lastId!;
      s = room(s, 'tvKidsStudio');
      const mixed = s.lastId!;
      s = hirePerson(s, { role: 'host', specialties: ['sitcom'] });
      const host = s.lastId!;
      // As 0.13.0 had them: production studios without a set, one making a kids' show, one a sitcom and a kids' show.
      for (const id of [kidsRoom, mixed]) {
        const r = findRoom(s, id)!;
        r.type = 'tvProductionStudio' as RoomType;
        r.furniture = r.furniture.filter((f) => f.type !== 'kidsSet');
      }
      findRoom(s, kidsRoom)!.name = 'TV production studio 1';
      findRoom(s, mixed)!.name = 'Studio Two';
      const show = (id: string, genre: Show['genre'], studioId: string, hostId: string | null = null): Show => ({ id, name: id, genre, hostId, staffIds: [], writerIds: [], editorIds: [], studioId, freshness: 1, tone: 'normal' });
      s.shows.push(show('kids', 'kids', kidsRoom), show('sitcom', 'sitcom', mixed, host), show('sitcom2', 'sitcom', mixed), show('kids2', 'kids', mixed));
      const old = JSON.parse(JSON.stringify(toSaveFile(s, 0)));
      for (const sh of old.state.shows) delete sh.writerIds;
      for (const e of old.state.employees) delete e.leaving;
      const rivalSitcom = old.state.rivals.flatMap((r: GameState['rivals'][number]) => r.channels).flatMap((c: { schedule: { genre: string; hostName: string }[] }) => c.schedule);
      rivalSitcom[0].genre = 'sitcom';
      rivalSitcom[0].hostName = 'Old Host';

      const { state } = fromSaveFile({ ...old, version: 29 });
      expect(findRoom(state, kidsRoom)).toMatchObject({ type: 'tvKidsStudio', name: 'TV kids’ studio 1' });
      expect(findRoom(state, kidsRoom)!.furniture.some((f) => f.type === 'kidsSet')).toBe(true);
      // Most of what the second made were sitcoms: it is a sitcom studio, and keeps the name it was given.
      expect(findRoom(state, mixed)).toMatchObject({ type: 'tvSitcomStudio', name: 'Studio Two' });
      expect(findRoom(state, mixed)!.furniture.some((f) => f.type === 'sitcomSet')).toBe(true);
      const studioOf = (id: string) => state.shows.find((x) => x.id === id)!.studioId;
      expect([studioOf('kids'), studioOf('sitcom'), studioOf('sitcom2'), studioOf('kids2')]).toEqual([kidsRoom, mixed, mixed, null]);
      expect(state.messages.some((m) => /“kids2” needs a TV kids’ studio now/.test(m.text))).toBe(true);
      // The sitcom's host is free, and the sitcom needs writers.
      expect(state.shows.find((x) => x.id === 'sitcom')!.hostId).toBeNull();
      expect(state.messages.some((m) => /“sitcom” needs writers now.*is free for another show/.test(m.text))).toBe(true);
      expect(state.shows.every((x) => Array.isArray(x.writerIds))).toBe(true);
      expect(state.employees.every((e) => e.leaving === null)).toBe(true);
      expect(state.rivals.flatMap((r) => r.channels).flatMap((c) => c.schedule)[0]!.hostName).toBe('');
      // Every show that has a studio has one of its kind.
      for (const sh of state.shows.filter((x) => x.studioId)) expect(findRoom(state, sh.studioId!)!.type, sh.id).toBe(getGenre(sh.genre).studio);
    });
  });
});
}

// From version015.
{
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

  describe('version 0.15.0', () => {
    it('loads a game saved in 0.14.0 with no meetings and nobody unhappy', () => {
      const old = JSON.parse(JSON.stringify(toSaveFile(station(), 0)));
      delete old.state.meetings;
      delete old.state.unrest;
      const { state } = fromSaveFile({ ...old, version: 30 });
      expect(state.meetings).toEqual({});
      expect(state.unrest).toEqual({});
      expect(tick(state).day).toBe(state.day + 1);
    });
  });
}

// Version 84 (0.22.0, #404).
describe('saves from before the event hall (#404)', () => {
  it('turn the day of the last event into a held concert at a small venue with no host picked, or into nothing', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    const old = structuredClone(s) as unknown as { channels: Record<string, unknown>[] };
    old.channels[0]!.lastEventDay = 123;
    delete old.channels[0]!.lastEvent;
    const withEvent = fromSaveFile({ version: 83, savedAt: 1, state: old as never });
    expect(withEvent.version).toBe(SAVE_VERSION);
    expect(withEvent.state.ownEvents).toHaveLength(1);
    expect(withEvent.state.ownEvents[0]).toMatchObject({ day: 123, kind: 'concert', venue: 'small', hostId: null, status: 'held' });
    expect('lastEventDay' in withEvent.state.channels[0]!).toBe(false);

    old.channels[0]!.lastEventDay = null;
    const without = fromSaveFile({ version: 83, savedAt: 1, state: old as never });
    expect(without.state.ownEvents).toEqual([]);
    expect(tick(without.state).day).toBe(without.state.day + 1);
  });
});

// Version 85 (0.23.0, #405).
describe('saves from before the talent show (#405)', () => {
  it('load unchanged: no show has a jury, and the game goes on', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    const loaded = fromSaveFile({ version: 84, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.shows.some((show) => show.jury !== undefined)).toBe(false);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 86 (0.23.0, #409).
describe('saves from before rival money (#409)', () => {
  const old = (s: GameState) => {
    const copy = structuredClone(s) as unknown as { rivals: Record<string, unknown>[] };
    for (const r of copy.rivals) for (const key of ['money', 'rivalry', 'move']) delete r[key];
    return copy as never;
  };

  it('give each rival its start money without a weekly report, no rivalry and no move', () => {
    const s = structuredClone(advance(station(), 1)) as unknown as GameState;
    s.weeklyReports = [];
    const { state } = fromSaveFile({ version: 85, savedAt: 1, state: old(s) });
    for (const rival of state.rivals) {
      expect(rival.money).toBe(RIVALRY.startMoney[rival.personality]);
      expect(rival.rivalry).toBe(0);
      expect(rival.move).toBeNull();
    }
    expect(tick(state).day).toBe(state.day + 1);
  });

  it('take the money from the revenue of the last weekly report, up to the ceiling', () => {
    const s = structuredClone(advance(station(), 1)) as unknown as GameState;
    const [first, second] = s.rivals;
    const row = (ownerId: string, revenue: number) => ({ channelId: ownerId, name: 'R', ownerId, isPlayer: false, medium: 'radio' as const, slots: [], regionListeners: {}, audienceListeners: {}, revenue });
    s.weeklyReports = [{ fromDay: 0, days: 7, channels: [row(first!.id, 7000), row(second!.id, 7e9)] }];
    const { state } = fromSaveFile({ version: 85, savedAt: 1, state: old(s) });
    expect(state.rivals[0]!.money).toBeCloseTo(1000 * RIVALRY.keptShare * DAYS_PER_YEAR);
    expect(state.rivals[1]!.money).toBe(RIVALRY.startMoney[second!.personality] * RIVALRY.ceilingTimesStart);
  });
});

// Version 87 (0.23.0, #413).
describe('saves from before aimed poaching (#413)', () => {
  it('load unchanged: no host was courted, no offer has a fee, and the game goes on', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    const loaded = fromSaveFile({ version: 86, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.employees.some((e) => e.courtedOn != null)).toBe(false);
    expect(loaded.state.poachOffers.some((o) => o.fee !== undefined)).toBe(false);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 88 (0.23.0, #415).
describe('saves from before a rival’s offer in the hiring pool (#415)', () => {
  it('load unchanged: no candidate has a rival’s offer, and the game goes on', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    const loaded = fromSaveFile({ version: 87, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.candidates.some((c) => c.rivalOffer != null)).toBe(false);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 89 (0.23.0, #430).
describe('saves from before a new radio license builds up its listeners (#430)', () => {
  it('load unchanged: no license has a start day, so each is established, and the game goes on', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    const loaded = fromSaveFile({ version: 88, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.licenses.length).toBeGreaterThan(0);
    expect(loaded.state.licenses.some((l) => l.since !== undefined)).toBe(false);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 90 (0.23.0, #476).
describe('saves from before takeovers (#476)', () => {
  it('load unchanged: no license was taken over, and the game goes on', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    const loaded = fromSaveFile({ version: 89, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.licenses.length).toBeGreaterThan(0);
    expect(loaded.state.licenses.some((l) => l.takenOver !== undefined)).toBe(false);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 91 (0.23.0, #477).
describe('saves from before buying a whole rival (#477)', () => {
  it('load unchanged: no rival was bought, all three are still there, and the game goes on', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    const loaded = fromSaveFile({ version: 90, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.boughtRivals ?? []).toEqual([]);
    expect(loaded.state.rivals.length).toBe(s.rivals.length);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 92 (0.23.0, #478).
describe('saves from before transmitters (#478)', () => {
  it('load unchanged: no licence has a transmitter, and the game goes on', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    const loaded = fromSaveFile({ version: 91, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.licenses.length).toBeGreaterThan(0);
    expect(loaded.state.licenses.some((l) => l.transmitter !== undefined)).toBe(false);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 94 (0.23.1, #499).
describe('saves from before a flex worker had a standing choice (#499)', () => {
  it('load with their flex workers as they were: no focus, and the game goes on', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    s.flexWorkers = [{ id: 'flex-1', name: 'Flo Flex', salary: 2_500, hiredOn: s.day }];
    const loaded = fromSaveFile({ version: 93, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.flexWorkers).toHaveLength(1);
    expect(loaded.state.flexWorkers[0]!.focus).toBeUndefined();
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 95 (0.24.0, #521).
describe('saves from before merchandise items (#521)', () => {
  const oldShow = (id: string, genre: string, fans: number, stock: Record<string, { units: number; paid: number }>) =>
    ({ id, name: id, genre, hostId: null, staffIds: [], writerIds: [], editorIds: [], studioId: null, freshness: 1, tone: 'normal', fans, hype: 0.5, stock }) as unknown as Show;

  /** A station whose channel airs the soap, with old shelves in the shop and in storage, and old stock on five shows. */
  function oldGame() {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    const channel = s.channels[0]!;
    s.shows = [
      oldShow('soap', 'soap', 0.7, { tapes: { units: 100, paid: 1_000 }, clothes: { units: 50, paid: 300 }, gifts: { units: 50, paid: 150 } }),
      oldShow('hits', 'top40', 0.2, { tapes: { units: 50, paid: 200 }, clothes: { units: 50, paid: 300 } }),
      oldShow('news', 'news', 0.1, { tapes: { units: 50, paid: 200 }, gifts: { units: 50, paid: 150 } }),
      oldShow('quiet', 'sitcom', 0.1, {}),
    ];
    channel.schedule[0] = 'soap';
    const furniture = (id: string, type: string) => ({ id, type, x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
    s.rooms = [...s.rooms, { roomId: 'shop', name: 'Shop', floor: 1, x: 0, y: 20, w: 6, h: 5, door: { x: 1, z: 20 }, type: 'giftShop', furniture: [furniture('a', 'shelfBags'), furniture('b', 'displayCans'), furniture('c', 'tapeShelf')], cleanliness: 100, issue: null } as never];
    s.storage = [furniture('d', 'displayFlowers') as never];
    return { s, channel };
  }

  it('renames the shelf pieces in the rooms and in storage', () => {
    const { s } = oldGame();
    const loaded = fromSaveFile({ version: 94, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.rooms.find((r) => r.roomId === 'shop')!.furniture.map((f) => f.type)).toEqual(['mugShelf', 'posterStand', 'tapeShelf']);
    expect(loaded.state.storage.map((f) => f.type)).toEqual(['toyShelf']);
  });

  it('turns stock into items: what the genre sells stays, the rest becomes mugs of the channel that airs the show, and nothing is lost', () => {
    const { s, channel } = oldGame();
    const loaded = fromSaveFile({ version: 94, savedAt: 1, state: s as never }).state;
    const items = loaded.merch.items;
    const find = (kind: string, subject: string) => items.find((i) => i.kind === kind && i.subject === subject);
    expect(find('seasonTape', 'soap')).toMatchObject({ units: 100, paid: 1_000, season: 1, name: 'soap: season 1' });
    expect(find('clothing', 'soap')).toMatchObject({ units: 50, paid: 300 });
    expect(find('mixtape', 'hits')).toMatchObject({ units: 50, paid: 200, name: 'hits: mixtape' });
    // Radio loses its clothes, news its tapes and gifts, the soap its gifts: all mugs of the channel, adding up.
    expect(find('mug', channel.id)).toMatchObject({ units: 50 + 50 + 50 + 50, paid: 150 + 300 + 200 + 150 });
    expect(items.reduce((sum, i) => sum + i.units, 0)).toBe(400);
    expect(loaded.shows.every((show) => (show as { stock?: unknown }).stock === undefined)).toBe(true);
  });

  it('pays the stock back at cost when there is no channel, and counts the days on the air', () => {
    const { s } = oldGame();
    s.channels = [];
    const loaded = fromSaveFile({ version: 94, savedAt: 1, state: s as never }).state;
    expect(loaded.merch.items.some((i) => i.kind === 'mug')).toBe(false);
    expect(loaded.money).toBe(s.money + 150 + 300 + 200 + 150);
    const days = (id: string) => loaded.shows.find((show) => show.id === id)!.episodesAired;
    expect(days('soap')).toBe(65);
    expect(days('hits')).toBe(65);
    expect(days('news')).toBe(65);
    expect(days('quiet')).toBe(0);
  });

  it('goes on after the move', () => {
    const { s } = oldGame();
    const loaded = fromSaveFile({ version: 94, savedAt: 1, state: s as never });
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 96 (0.24.0, #522).
describe('saves from before shelves and prices (#522)', () => {
  const item = (id: string, kind: string, units: number) => ({ id, kind, subject: 'x', season: 1, name: id, units, paid: units });
  const piece = (id: string, type: string) => ({ id, type, x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });

  /** A shop with two tape shelves, a clothing table and a mug shelf, and goods for more than they hold. */
  function oldGame() {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    s.rooms = [...s.rooms, { roomId: 'shop', name: 'Shop', floor: 1, x: 0, y: 20, w: 6, h: 5, door: { x: 1, z: 20 }, type: 'giftShop', furniture: [piece('t1', 'tapeShelf'), piece('t2', 'tapeShelf'), piece('c1', 'clothingTable'), piece('m1', 'mugShelf')], cleanliness: 100, issue: null } as never];
    s.merch.items = [item('small', 'mixtape', 50), item('big', 'seasonTape', 150), item('tee', 'clothing', 40), item('poster', 'poster', 30)] as never;
    return s;
  }

  it('fills the pieces per group, each with the item that has the most units not on a shelf yet', () => {
    const loaded = fromSaveFile({ version: 95, savedAt: 1, state: oldGame() as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    const goods = Object.fromEntries(loaded.state.rooms.find((r) => r.roomId === 'shop')!.furniture.map((f) => [f.id, f.goods]));
    // The big tape takes the first shelf (50 of it are left over), and then ties with the small one, which comes first in the list.
    expect(goods).toEqual({ t1: 'big', t2: 'small', c1: 'tee', m1: undefined });
  });

  it('starts with no sales and no set price, and says which goods stand on no shelf', () => {
    const loaded = fromSaveFile({ version: 95, savedAt: 1, state: oldGame() as never }).state;
    for (const i of loaded.merch.items) {
      expect(i.sold).toEqual([]);
      expect(i.price).toBeUndefined();
    }
    const message = loaded.messages.find((m) => /stand on no shelf/.test(m.text));
    expect(message?.text).toMatch(/poster/);
    expect(message?.text).not.toMatch(/small|big|tee/);
  });

  it('goes on after the move', () => {
    const loaded = fromSaveFile({ version: 95, savedAt: 1, state: oldGame() as never });
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 97 (0.24.0, #523).
describe('saves from before the deliveries (#523)', () => {
  function oldGame(withShop: boolean) {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    if (withShop) s.rooms = [...s.rooms, { roomId: 'shop', name: 'Shop', floor: 1, x: 0, y: 20, w: 6, h: 5, door: { x: 1, z: 20 }, type: 'giftShop', furniture: [], cleanliness: 100, issue: null } as never];
    s.merch.items = [{ id: 'mug', kind: 'mug', subject: 'x', season: 1, name: 'Mug', units: 80, paid: 80, sold: [] }] as never;
    delete (s.merch as { deliveries?: unknown }).deliveries;
    return s;
  }

  it('starts with nothing on its way and leaves the stock where it is', () => {
    const loaded = fromSaveFile({ version: 96, savedAt: 1, state: oldGame(true) as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.merch.deliveries).toEqual({ ordered: [], unsorted: [], parcels: [], titles: [] });
    expect(loaded.state.merch.items[0]!.units).toBe(80);
  });

  it('tells a game with a gift shop where the goods go now, and a game without one nothing', () => {
    expect(fromSaveFile({ version: 96, savedAt: 1, state: oldGame(true) as never }).state.messages.some((m) => /delivery van/.test(m.text))).toBe(true);
    expect(fromSaveFile({ version: 96, savedAt: 1, state: oldGame(false) as never }).state.messages.some((m) => /delivery van/.test(m.text))).toBe(false);
  });

  it('goes on after the move', () => {
    const loaded = fromSaveFile({ version: 96, savedAt: 1, state: oldGame(true) as never });
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 98 (0.24.0, #512).
describe('saves from before an audio engineer to a station (#512)', () => {
  function oldGame(skills: number[]) {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    const radio = s.channels.find((c) => c.medium === 'radio')!;
    const second = { ...structuredClone(radio), id: 'c-second' };
    s.channels.push(second);
    s.employees = s.employees.filter((e) => e.role !== 'engineer');
    skills.forEach((skill, i) => s.employees.push({ ...s.employees[0]!, id: `eng-${i}`, role: 'engineer', skill }));
    for (const c of s.channels) delete (c as { engineerId?: unknown }).engineerId;
    return { s, radio, second };
  }

  it('puts the most skilled engineer on the station with the most listeners, then the next', () => {
    const { s, radio, second } = oldGame([40, 80]);
    s.lastDay = { channels: [radio, second].map((c, i) => ({ channelId: c.id, isPlayer: true, slots: [{ listeners: i === 0 ? 10 : 500 }] })) } as never;
    const loaded = fromSaveFile({ version: 97, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    const by = (id: string) => loaded.state.channels.find((c) => c.id === id)!.engineerId;
    expect(by('c-second')).toBe('eng-1');
    expect(by(radio.id)).toBe('eng-0');
  });

  it('goes by the order of the stations without a last day, and frees the engineers left over', () => {
    const { s, radio } = oldGame([50, 60, 70]);
    s.lastDay = null;
    const loaded = fromSaveFile({ version: 97, savedAt: 1, state: s as never });
    expect(loaded.state.channels.find((c) => c.id === radio.id)!.engineerId).toBe('eng-2');
    expect(loaded.state.channels.find((c) => c.id === 'c-second')!.engineerId).toBe('eng-1');
    expect(loaded.state.messages.some((m) => /no station/.test(m.text))).toBe(true);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 99 (0.24.0, #535).
describe('saves from before the events list (#535)', () => {
  it('turn the last event of each channel into a held event named after its kind, with nothing paid, and drop the field', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState & { channels: Record<string, unknown>[] };
    delete (s as unknown as Record<string, unknown>).ownEvents;
    s.channels[0]!.lastEvent = { day: 40, kind: 'gala', venue: 'medium', hostId: 'h1' };
    const loaded = fromSaveFile({ version: 98, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect('lastEvent' in loaded.state.channels[0]!).toBe(false);
    expect(loaded.state.ownEvents).toHaveLength(1);
    expect(loaded.state.ownEvents[0]).toMatchObject({
      name: `${loaded.state.channels[0]!.name} Gala`, kind: 'gala', channelId: loaded.state.channels[0]!.id, venue: 'medium', day: 40, hostId: 'h1',
      status: 'held', cost: { rent: 0, catering: 0, host: 0, total: 0 },
    });
    expect(loaded.state.ownEvents[0]!.regions.length).toBeGreaterThan(0);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });

  it('a channel that never held one gives nothing', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState & { channels: Record<string, unknown>[] };
    for (const c of s.channels) c.lastEvent = null;
    expect(fromSaveFile({ version: 98, savedAt: 1, state: s as never }).state.ownEvents).toEqual([]);
  });
});

// Version 100 (0.24.0, #536).
describe('saves from before kinds by channel (#536)', () => {
  it('turn the telethon into a charity event, keep the names, and give every event no second channel and no broadcast fee', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    const old = (kind: string, id: string, name: string, status: 'planned' | 'held') => ({
      id, name, kind, channelId: s.channels[0]!.id, channelName: s.channels[0]!.name, venue: 'large', venueName: 'Skywave Arena', hostId: null, day: 400,
      regions: ['capital'], cost: { rent: 1, catering: 2, host: 3, total: 6 }, status, result: null,
    });
    s.ownEvents = [old('telethon', 'e1', 'Big Telethon', 'planned'), old('gala', 'e2', 'My Gala', 'held'), old('concert', 'e3', 'Test Telethon', 'held')] as never;
    const loaded = fromSaveFile({ version: 99, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.ownEvents.map((e) => [e.kind, e.name, e.status])).toEqual([['charity', 'Big Telethon', 'planned'], ['gala', 'My Gala', 'held'], ['concert', 'Test Telethon', 'held']]);
    for (const e of loaded.state.ownEvents) expect(e).toMatchObject({ broadcastOn: null, broadcastName: null, cost: { rent: 1, catering: 2, host: 3, broadcast: 0, total: 6 } });
    // A planned charity event on a channel that can no longer hold one is kept, and goes ahead.
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
    expect(loaded.state.ownEvents[0]!.status).toBe('planned');
  });
});

// Version 101 (0.24.0, #538).
describe('saves from before bars, food stalls and toilets for events (#538)', () => {
  const old = (s: GameState, id: string, venue: string, status: 'planned' | 'held') => ({
    id, name: id, kind: 'concert', channelId: s.channels[0]!.id, channelName: s.channels[0]!.name, venue, venueName: venue, hostId: null, broadcastOn: null, broadcastName: null, day: 400,
    regions: ['capital'], cost: { rent: 0, catering: 2, host: 0, broadcast: 0, total: 2 }, status, result: null,
  });

  it('give every event no review, and say once that events planned in your own hall count under the new rule', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    s.ownEvents = [old(s, 'e1', 'D', 'planned'), old(s, 'e2', 'D', 'held'), old(s, 'e3', 'small', 'planned')] as never;
    const before = s.messages.length;
    const loaded = fromSaveFile({ version: 100, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.ownEvents.map((e) => e.review)).toEqual([null, null, null]);
    const mails = loaded.state.messages.slice(before).filter((m) => /A new rule for events in your own hall/.test(m.text));
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toMatch(/the event you have planned/);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });

  it('say nothing when no event is planned in your own hall', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as GameState;
    s.ownEvents = [old(s, 'e1', 'D', 'held'), old(s, 'e2', 'small', 'planned')] as never;
    const loaded = fromSaveFile({ version: 100, savedAt: 1, state: s as never });
    expect(loaded.state.messages.some((m) => /A new rule for events in your own hall/.test(m.text))).toBe(false);
  });
});

// Version 102 (0.24.0, #511).
describe('saves from before the managers who take work over (#511)', () => {
  const older = (xp: number) => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    delete s.automation;
    s.xp = xp;
    s.unlocked = ['sales', 'marketing', 'merchandise'];
    s.merch.items = [{ id: 'mi1', kind: 'mug', subject: 'ch', season: 1, name: 'Mug', units: 3, paid: 6, sold: [] }];
    s.campaigns = [
      { id: 'm1', targetId: s.channels[0].id, audience: 'all', weeklyBudget: 1, marketerId: 'x', endDay: s.day + 20, weeks: 4, repeat: true },
      { id: 'm2', targetId: s.channels[0].id, audience: 'all', weeklyBudget: 1, marketerId: 'y', endDay: s.day + 20, weeks: 4, repeat: false },
    ];
    return s;
  };

  it('switch the managers’ work off, restock nothing, and keep the campaigns that already repeat going', () => {
    const loaded = fromSaveFile({ version: 101, savedAt: 1, state: older(0) as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.automation).toEqual({ sponsors: false, temps: false, contracts: false, promotions: false, campaigns: false, campaignBudget: AUTOMATION.campaignBudget, licenses: false, contentDeals: false, ended: [] });
    expect(loaded.state.merch.items[0]!.restock).toBeUndefined();
    // Campaigns are put together by medium since save 111 (#566): they no longer start again.
    expect(loaded.state.campaigns.map((c) => [c.team, c.medium])).toEqual([[['x'], 'newspaperSmall'], [['y'], 'newspaperSmall']]);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });

  it('open the heads of Marketing, Sales and HR by the company’s level, and no earlier', () => {
    const at = (xp: number) => fromSaveFile({ version: 101, savedAt: 1, state: older(xp) as never }).state.unlocked.filter((f) => /^(marketing|sales|hr)Manager$/.test(f));
    expect(at(0)).toEqual([]);
    expect(at(xpForLevel(3))).toEqual([]);
    expect(at(xpForLevel(4))).toEqual(['marketingManager']);
    expect(at(xpForLevel(6))).toEqual(['marketingManager', 'salesManager']);
    expect(at(xpForLevel(9))).toEqual(['marketingManager', 'salesManager', 'hrManager']);
  });
});

// Version 103 (0.24.0, #516).
describe('saves from before the cables you draw yourself (#516)', () => {
  const older = (xp: number) => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    delete s.wires;
    s.xp = xp;
    s.unlocked = ['sales'];
    return s;
  };

  it('load with every cable the building needs drawn, so nobody goes off the air, and say so once', () => {
    const loaded = fromSaveFile({ version: 102, savedAt: 1, state: older(0) as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(cablesToDraw(loaded.state)).toBe(0);
    expect(loaded.state.wires.length).toBeGreaterThan(0);
    expect(loaded.state.channels.every((c) => channelOffAirReason(loaded.state, c) === null)).toBe(true);
    expect(loaded.state.messages.filter((m) => m.about === 'cables')).toHaveLength(1);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });

  it('open the button that connects a studio at level 13, and not before', () => {
    const at = (xp: number) => fromSaveFile({ version: 102, savedAt: 1, state: older(xp) as never }).state.unlocked.includes('connectStudio');
    expect(at(xpForLevel(12))).toBe(false);
    expect(at(xpForLevel(13))).toBe(true);
  });
});

// Version 104 (0.24.0, #550).
describe('saves from before host contracts (#550)', () => {
  const older = () => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    for (const e of s.employees) delete e.contract;
    s.automation = { sponsors: false, temps: false };
    return s;
  };

  it('give every host a year-long contract with 30 to 365 shows left, spread out, and say so once', () => {
    const state = older();
    const hosts = state.employees.filter((e: any) => e.role === 'host');
    expect(hosts.length).toBeGreaterThan(0);
    const loaded = fromSaveFile({ version: 103, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    for (const e of loaded.state.employees) {
      if (e.role !== 'host') expect(e.contract).toBeUndefined();
      else {
        expect(e.contract!.shows).toBe(365);
        const left = e.contract!.endsOn - loaded.state.day;
        expect(left).toBeGreaterThanOrEqual(30);
        expect(left).toBeLessThanOrEqual(365);
      }
    }
    expect(loaded.state.automation.contracts).toBe(false);
    expect(loaded.state.messages.filter((m) => m.text.startsWith('Hosts have contracts now'))).toHaveLength(1);
  });
});

// Version 105 (0.24.0, #551).
describe('saves from before contract fines (#551)', () => {
  it('get a ledger line for fines received, on the ledger and every monthly report, and no host is held', () => {
    const state = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    delete state.ledger.contractFines;
    state.monthlyReports = [{ ...state.ledger, year: 1970, month: 1, net: 0, balance: 0 }];
    delete state.monthlyReports[0].contractFines;
    const loaded = fromSaveFile({ version: 104, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.ledger.contractFines).toBe(0);
    expect(loaded.state.monthlyReports[0]!.contractFines).toBe(0);
    expect(loaded.state.employees.some((e) => e.contract?.held)).toBe(false);
  });
});

// Version 106 (0.24.0, #552).
describe('saves from before contract cases (#552)', () => {
  it('get an empty list of claims on rivals', () => {
    const state = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    delete state.contractClaims;
    const loaded = fromSaveFile({ version: 105, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.contractClaims).toEqual([]);
  });
});

// Version 110 (0.24.0, #566).
describe('saves from before campaigns by medium, region and team (#566)', () => {
  const older = () => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    const channel = s.channels[0];
    s.campaigns = [{ id: 'm1', targetId: channel.id, audience: 'all', weeklyBudget: 3_500, marketerId: 'x', endDay: s.day + 20, weeks: 4, repeat: true }];
    s.promotion = { [channel.id]: { teens: 0.2, seniors: 0.1 } };
    delete s.campaignHistory;
    return s;
  };

  it('turn a running campaign into a small newspaper ad in its target’s regions, and say so once', () => {
    const loaded = fromSaveFile({ version: 110, savedAt: 1, state: older() as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    const [campaign] = loaded.state.campaigns;
    expect(campaign).toMatchObject({ id: 'm1', medium: 'newspaperSmall', team: ['x'], dailyBudget: 500, weeks: 4, result: 1 });
    expect(campaign!.name).toBe(`Campaign for ${loaded.state.channels[0]!.name}`);
    expect(campaign!.regions).toEqual(loaded.state.licenses.filter((l) => l.channelId === loaded.state.channels[0]!.id).map((l) => l.regionId));
    expect(campaign!.expected.low).toBeLessThanOrEqual(campaign!.expected.high);
    expect(campaign).not.toHaveProperty('repeat');
    expect(loaded.state.campaignHistory).toEqual([]);
    expect(loaded.state.messages.filter((m) => /put together by medium now/.test(m.text))).toHaveLength(1);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });

  it('copy what a target has to each region it broadcasts in', () => {
    const loaded = fromSaveFile({ version: 110, savedAt: 1, state: older() as never });
    expect(loaded.state.promotion[loaded.state.channels[0]!.id]).toEqual({ capital: { teens: 0.2, seniors: 0.1 } });
  });

  it('say nothing when no campaign runs', () => {
    const s = older();
    s.campaigns = [];
    const loaded = fromSaveFile({ version: 110, savedAt: 1, state: s as never });
    expect(loaded.state.messages.some((m) => /put together by medium now/.test(m.text))).toBe(false);
  });
});

// Version 111 (0.24.0, #567).
describe('saves from before the Marketing manager started campaigns (#567)', () => {
  it('get the switch off and a budget to spend', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    s.automation = { sponsors: true, temps: false, contracts: false, promotions: true };
    const loaded = fromSaveFile({ version: 111, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.automation).toEqual({ sponsors: true, temps: false, contracts: false, promotions: true, campaigns: false, campaignBudget: AUTOMATION.campaignBudget, licenses: false, contentDeals: false, ended: [] });
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 112 (0.24.0, #568).
describe('saves from before events needed a marketing team (#568)', () => {
  it('get no team on every event, planned or past, and a planned one goes ahead', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    const event = { id: 'ev-1', name: 'Old', kind: 'concert', channelId: s.channels[0].id, channelName: 'X', venue: 'small', venueName: 'a venue', hostId: null, broadcastOn: null, broadcastName: null, day: s.day + 2, regions: ['capital'], cost: { rent: 0, catering: 0, host: 0, broadcast: 0, total: 0 }, status: 'planned', result: null, review: null };
    s.ownEvents = [event, { ...event, id: 'ev-2', status: 'held', day: s.day - 20 }];
    const loaded = fromSaveFile({ version: 112, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.ownEvents.map((e) => e.team)).toEqual([null, null]);
    expect(advance(loaded.state, 2).ownEvents[0]!.status).toBe('held');
  });
});

// Version 113 (0.24.0, #520).
describe('saves from before the new milestones (#520)', () => {
  const older = () => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    delete s.record;
    s.xp = 0;
    s.level = 0;
    s.milestones = [];
    return s;
  };

  it('count what the old game still shows, and start the rest at 0', () => {
    const s = older();
    const host = s.employees.find((e: any) => e.role === 'host');
    host.conduct = { since: 1, coachedUntil: null, cleared: true };
    s.employees.push({ ...host, id: 'boss', role: 'manager', department: 'sales', contract: undefined });
    s.ownEvents = [{ id: 'ev', status: 'held', review: null, day: 1 }, { id: 'ev2', status: 'planned', day: s.day + 9 }];
    s.campaigns = [{ id: 'm1', medium: 'billboards' }];
    s.campaignHistory = [{ targetId: 't', medium: 'virals', endDay: 1 }, { targetId: 't', medium: 'billboards', endDay: 2 }];
    s.lawsuits = [{ id: 'l1', side: 'by' }];
    const loaded = fromSaveFile({ version: 113, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.record).toEqual({ merchSold: 0, lawsuitsSettled: 0, eventsHeld: 1, campaignMedia: ['billboards', 'virals'], managersHired: ['sales'], suedRival: true, coachings: 1, gradeUps: [] });
  });

  it('give the new milestones a game has met on the day it loads, with their XP and without a message', () => {
    const s = older();
    s.listeners = 2_500_000;
    s.helicopter = { id: 'h' };
    const loaded = fromSaveFile({ version: 113, savedAt: 1, state: s as never });
    const ids = loaded.state.milestones.map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining(['audience2m', 'trafficHelicopter']));
    expect(loaded.state.milestones.find((m) => m.id === 'audience2m')!.day).toBe(loaded.state.day);
    expect(loaded.state.xp).toBe(MILESTONE_LIST.filter((m) => ids.includes(m.id)).reduce((sum, m) => sum + m.xp, 0));
    expect(loaded.state.messages.some((m) => /Milestone reached: (Two million|Eye in the sky)/.test(m.text))).toBe(false);
  });

  it('never drop a company a level: XP is raised to what its level takes now', () => {
    const s = older();
    s.level = 12;
    s.xp = 100;
    const loaded = fromSaveFile({ version: 113, savedAt: 1, state: s as never });
    expect(loaded.state.xp).toBeGreaterThanOrEqual(xpForLevel(12));
    expect(levelOf(loaded.state.xp)).toBeGreaterThanOrEqual(12);
  });
});

// Version 114 (0.25.0, #589).
describe('saves from before episodes in the can (#589)', () => {
  it('give a recorded show 14 episodes at today’s quality, no scripts, and none to one that cannot be made', () => {
    const made = producedTvShow(tvStation(), 'kids', 'J', 'tvKidsStudio', 3, 0);
    const s = structuredClone(made) as unknown as Record<string, any>;
    const show = s.shows.find((x: any) => x.id === made.lastId);
    delete show.canned;
    delete show.scripts;
    s.shows.push({ ...structuredClone(show), id: 'broken', hostId: null });
    const loaded = fromSaveFile({ version: 114, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    const kids = loaded.state.shows.find((x) => x.id === made.lastId)!;
    expect(kids.canned!.episodes).toBe(14);
    expect(kids.canned!.quality).toBeGreaterThan(0);
    expect(kids.lastEpisode).toBe(kids.canned!.quality);
    expect(kids.scripts).toBe(0);
    expect(loaded.state.shows.find((x) => x.id === 'broken')!.canned).toEqual({ episodes: 0, quality: 0 });
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 115 (0.25.0, #590).
describe('saves from before the news about a can (#590)', () => {
  it('mark a show on the air whose can is low or empty, and leave a full one alone', () => {
    const made = producedTvShow(tvStation(), 'kids', 'J', 'tvKidsStudio', 3, 0);
    const mark = (episodes: number) => {
      const s = structuredClone(made) as unknown as Record<string, any>;
      s.shows.find((x: any) => x.id === made.lastId).canned = { episodes, quality: 0.6 };
      return fromSaveFile({ version: 115, savedAt: 1, state: s as never }).state.shows.find((x) => x.id === made.lastId)!;
    };
    expect(mark(0).bufferNews).toBe('dry');
    expect(mark(3).bufferNews).toBe('low');
    expect(mark(60).bufferNews).toBeUndefined();
  });
});

// Version 116 (0.25.0, #597).
describe('saves from before the Marketing manager proposed campaigns (#597)', () => {
  it('get an empty list of proposals and keep the switch', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    delete s.campaignProposals;
    s.automation.campaigns = true;
    const loaded = fromSaveFile({ version: 116, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.campaignProposals).toEqual([]);
    expect(loaded.state.automation.campaigns).toBe(true);
    expect(tick(loaded.state).day).toBe(loaded.state.day + 1);
  });
});

// Version 117 (0.25.0, #592).
describe('saves from before a season was counted in new episodes (#592)', () => {
  it('turn the days on the air into episodes, keeping each show’s finished seasons', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    const days = [0, 89, 90, 179, 180, 400];
    s.shows = days.map((daysAired, i) => ({ ...s.shows[0], id: `old${i}`, daysAired, episodesAired: undefined }));
    const loaded = fromSaveFile({ version: 117, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    const shows = loaded.state.shows as unknown as Record<string, any>[];
    expect(shows.map((show) => show.daysAired)).toEqual(days.map(() => undefined));
    expect(shows.map((show) => show.episodesAired)).toEqual([0, 64, 65, 129, 130, 289]);
    expect(shows.map((show) => Math.floor(show.episodesAired / 65))).toEqual(days.map((d) => Math.floor(d / 90)));
  });
});

// Version 118 (0.25.0, #617).
describe('saves from before the journalist became the reporter (#617)', () => {
  it('give the staff, the candidates and the mail of a journalist the new job', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    s.employees = [{ ...s.employees[0], id: 'old-j', role: 'journalist' }, ...s.employees];
    s.candidates = [{ ...s.candidates[0], id: 'old-c', role: 'journalist' }, ...s.candidates];
    s.messages = [{ id: 9_999, day: 1, kind: 'info', text: 'Breaking news', from: { name: 'Jo', title: 'Journalist', kind: 'staff' }, read: false }, ...s.messages];
    const loaded = fromSaveFile({ version: 118, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.employees.find((e) => e.id === 'old-j')!.role).toBe('reporter');
    expect(loaded.state.candidates.find((c) => c.id === 'old-c')!.role).toBe('reporter');
    expect(loaded.state.messages.find((m) => m.id === 9_999)!.from.title).toBe('Reporter');
    expect(loaded.state.messages.some((m) => m.from.title === 'Journalist')).toBe(false);
  });
});

// Version 119 (0.25.0, #580).
describe('saves from before the audio engineer had tasks (#580)', () => {
  it('give every station no promos yet and every engineer an empty task slot', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    const loaded = fromSaveFile({ version: 119, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.channels.every((c) => c.promos === 0)).toBe(true);
    expect(loaded.state.employees.every((e) => e.task === null)).toBe(true);
  });
});

// Version 120 (0.25.0, #581).
describe('saves from before the jingle packs (#581)', () => {
  it('give every station no jingle pack yet', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    const loaded = fromSaveFile({ version: 120, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.channels.every((c) => c.jinglesOn === null)).toBe(true);
  });
});

// Version 122 (0.25.0, #600).
describe('saves from before the head of Facilities (#600)', () => {
  const old = (level: number, staff: number) => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    s.xp = xpForLevel(level);
    s.unlocked = [];
    s.messages = [];
    s.employees = Array.from({ length: staff }, (_, i) => ({ ...s.employees[0], id: `e${i}` }));
    return fromSaveFile({ version: 122, savedAt: 1, state: s as never });
  };

  it('open him at level 5, and say so in one mail when there are as many staff as the advice starts at', () => {
    const loaded = old(5, BARE.from);
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.unlocked).toContain('facilityManager');
    const mails = loaded.state.messages.filter((m) => /head of Facilities/.test(m.text));
    expect(mails).toHaveLength(1);
    expect(mails[0]!.from).toEqual(PENNY);
  });

  it('stay quiet with fewer staff, and keep him shut below level 5', () => {
    expect(old(5, BARE.from - 1).state.messages.filter((m) => /head of Facilities/.test(m.text))).toHaveLength(0);
    const early = old(4, BARE.from);
    expect(early.state.unlocked).not.toContain('facilityManager');
    expect(early.state.messages.filter((m) => /head of Facilities/.test(m.text))).toHaveLength(0);
  });
});

// Version 121 (0.25.0, #599).
describe('saves from before the HR report (#599)', () => {
  it('start with an empty staff log', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    delete s.staffLog;
    const loaded = fromSaveFile({ version: 121, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.staffLog).toEqual([]);
  });
});

// Version 124 (0.25.0, #623).
describe('saves from before pieces hung on walls (#623)', () => {
  it('hang a calendar from the floor on a wall, or store it', () => {
    const s = structuredClone(unlockAll(sensibleBot(createInitialState(1)))) as unknown as GameState;
    const room = s.rooms.find((r) => r.type === 'office')!;
    room.furniture = room.furniture.filter((f) => f.type !== 'calendar');
    room.furniture.push({ id: 'f-old-1', type: 'calendar', x: 1, y: 1, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
    const loaded = fromSaveFile({ version: 124, savedAt: 1, state: structuredClone(s) as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    const now = loaded.state.rooms.find((r) => r.roomId === room.roomId)!;
    const hung = now.furniture.find((f) => f.id === 'f-old-1');
    const stored = loaded.state.storage.find((f) => f.id === 'f-old-1');
    expect(Boolean(hung) !== Boolean(stored)).toBe(true);
    if (hung) expect(placementError(loaded.state, { ...now, furniture: now.furniture.filter((f) => f.id !== hung.id) }, 'calendar', hung.x, hung.y, hung.turn)).toBeNull();
  });
});

// Version 128 (0.25.0, #584).
describe('saves from before commercials for sponsors (#584)', () => {
  it('load with no requests, and every engineer’s switch off', () => {
    const s = structuredClone(sensibleBot(createInitialState(1))) as unknown as GameState;
    delete (s as Partial<GameState>).commercialRequests;
    const loaded = fromSaveFile({ version: 128, savedAt: 1, state: structuredClone(s) as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.commercialRequests).toEqual([]);
    for (const e of loaded.state.employees) expect(e.commercials ?? false).toBe(false);
  });
});

// Version 127 (0.25.0, #582).
describe('saves from before jingles for one show (#582)', () => {
  it('load with no jingles made for any show', () => {
    const s = structuredClone(sensibleBot(createInitialState(1))) as unknown as GameState;
    for (const show of s.shows) delete show.jingleOn;
    const loaded = fromSaveFile({ version: 127, savedAt: 1, state: structuredClone(s) as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.shows.length).toBeGreaterThan(0);
    for (const show of loaded.state.shows) expect(show.jingleOn).toBeNull();
  });
});

// Version 126 (0.25.0, #625).
describe('saves from before ceiling microphones and speakers (#625)', () => {
  const base = () => {
    const s = structuredClone(unlockAll(sensibleBot(createInitialState(1)))) as unknown as GameState;
    s.rooms = s.rooms.filter((r) => r.type !== 'tvNewsStudio' && r.type !== 'eventHall');
    s.grace = {};
    return s;
  };
  const studio = (s: GameState, type: 'tvNewsStudio' | 'eventHall') => {
    const room = structuredClone(s.rooms.find((r) => r.type === 'office')!);
    s.rooms.push({ ...room, roomId: `old-${type}`, name: 'Old studio', type, furniture: [] });
  };

  it('give a game with a TV studio the usual time to fit microphones, and one warning', () => {
    const s = base();
    studio(s, 'tvNewsStudio');
    const loaded = fromSaveFile({ version: 126, savedAt: 1, state: structuredClone(s) as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.grace.ceilingMics).toBe(s.day + GRACE.days);
    expect(loaded.state.messages.filter((m) => /ceiling microphone/.test(m.text))).toHaveLength(1);
  });

  it('give the event hall the same time', () => {
    const s = base();
    studio(s, 'eventHall');
    expect(fromSaveFile({ version: 126, savedAt: 1, state: structuredClone(s) as never }).state.grace.ceilingMics).toBe(s.day + GRACE.days);
  });

  it('say nothing to a game without a TV studio', () => {
    const loaded = fromSaveFile({ version: 126, savedAt: 1, state: structuredClone(base()) as never });
    expect(loaded.state.grace.ceilingMics).toBeUndefined();
    expect(loaded.state.messages.filter((m) => /ceiling microphone/.test(m.text))).toHaveLength(0);
  });

  it('give the reviews of events already held no speakers to count, and keep their score', () => {
    const s = base() as unknown as Record<string, any>;
    s.ownEvents = [{ id: 'e1', review: { score: 0.6, needs: { bars: { have: 1, need: 2 }, stalls: { have: 1, need: 1 }, toilets: { have: 2, need: 2 } } } }, { id: 'e2', review: null }];
    const loaded = fromSaveFile({ version: 126, savedAt: 1, state: s as never });
    expect(loaded.state.ownEvents[0]!.review).toMatchObject({ score: 0.6, needs: { speakers: { have: 0, need: 0 } } });
    expect(loaded.state.ownEvents[1]!.review).toBeNull();
  });
});

// Version 125 (0.25.0, #638).
describe('saves from before meetings were seen in the meeting room (#638)', () => {
  it('load with a meeting that has no room yet', () => {
    const s = structuredClone(advance(station(), 3)) as unknown as Record<string, any>;
    s.meetings = { sales: { on: 2, lift: 8, monthly: false, minutes: true } };
    const loaded = fromSaveFile({ version: 125, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.meetings.sales).toEqual({ on: 2, lift: 8, monthly: false, minutes: true });
  });
});

// Version 129 (0.25.0, #627).
describe('saves from before security cameras (#627)', () => {
  const base = () => structuredClone(unlockAll(sensibleBot(createInitialState(1)))) as unknown as GameState;
  const withDesk = (s: GameState) => {
    const room = structuredClone(s.rooms.find((r) => r.type === 'office')!);
    s.rooms.push({ ...room, roomId: 'old-security', name: 'Old security', type: 'securityRoom', furniture: [{ ...room.furniture[0]!, id: 'old-desk', type: 'securityDesk' }] });
  };

  it('give a game with a security desk the usual time to hang cameras, and one warning', () => {
    const s = base();
    withDesk(s);
    const loaded = fromSaveFile({ version: 129, savedAt: 1, state: structuredClone(s) as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.grace.securityCameras).toBe(s.day + GRACE.days);
    expect(loaded.state.messages.filter((m) => /A guard needs cameras/.test(m.text))).toHaveLength(1);
  });

  it('say nothing to a game without a security desk', () => {
    const loaded = fromSaveFile({ version: 129, savedAt: 1, state: structuredClone(base()) as never });
    expect(loaded.state.grace.securityCameras).toBeUndefined();
    expect(loaded.state.messages.filter((m) => /A guard needs cameras/.test(m.text))).toHaveLength(0);
  });
});

// Version 133 (0.25.0, #609).
describe('saves from before robberies (#609)', () => {
  it('give the books an insurance line, in the ledger and in every monthly report', () => {
    const s = structuredClone(unlockAll(sensibleBot(createInitialState(1)))) as any;
    delete s.ledger.insurance;
    s.monthlyReports = [{ ...s.ledger, year: 1970, month: 1, net: 0, balance: 0 }];
    delete s.monthlyReports[0].insurance;
    const loaded = fromSaveFile({ version: 133, savedAt: 1, state: s as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.ledger.insurance).toBe(0);
    expect(loaded.state.monthlyReports[0]!.insurance).toBe(0);
  });
});

// Version 134 (0.25.0, #613).
describe('saves from before the psychologist’s room (#613)', () => {
  const base = () => structuredClone(unlockAll(sensibleBot(createInitialState(1)))) as unknown as GameState;
  const withPsychologist = (s: GameState) => {
    s.employees.push({ id: 'p-psy', name: 'Dr Psy', role: 'psychologist', skill: 50, salary: 2_000, specialties: [], fame: 0, department: null, hiredOn: 0, xp: 0, level: 1, morale: MORALE.neutral, location: null, desk: null, trainingUntil: null, courseIn: null, leaving: null, talentUntil: null });
  };

  it('give a game with a psychologist the usual time to build their room, and one warning', () => {
    const s = base();
    withPsychologist(s);
    const loaded = fromSaveFile({ version: 134, savedAt: 1, state: structuredClone(s) as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.grace.psychologistRoom).toBe(s.day + GRACE.days);
    expect(loaded.state.messages.filter((m) => /A psychologist works in a room of their own/.test(m.text))).toHaveLength(1);
  });

  it('say nothing to a game without a psychologist', () => {
    const loaded = fromSaveFile({ version: 134, savedAt: 1, state: structuredClone(base()) as never });
    expect(loaded.state.grace.psychologistRoom).toBeUndefined();
    expect(loaded.state.messages.filter((m) => /A psychologist works in a room of their own/.test(m.text))).toHaveLength(0);
  });

  it('open the room for a company at level 6, and not before', () => {
    const early = base();
    early.xp = 0;
    early.unlocked = early.unlocked.filter((f) => f !== 'psychologistRoom');
    expect(fromSaveFile({ version: 134, savedAt: 1, state: structuredClone(early) as never }).state.unlocked).not.toContain('psychologistRoom');
    const late = base();
    late.xp = xpForLevel(6);
    late.unlocked = late.unlocked.filter((f) => f !== 'psychologistRoom');
    expect(fromSaveFile({ version: 134, savedAt: 1, state: structuredClone(late) as never }).state.unlocked).toContain('psychologistRoom');
  });
});

// Version 132 (0.25.0, #634).
describe('saves from before servers (#634)', () => {
  const base = () => structuredClone(unlockAll(sensibleBot(createInitialState(1)))) as unknown as GameState;

  it('give a game that has Personal computer the usual time to put in servers, and one warning', () => {
    const s = base();
    s.techs.push('personalComputer');
    const loaded = fromSaveFile({ version: 132, savedAt: 1, state: structuredClone(s) as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.grace.servers).toBe(s.day + GRACE.days);
    expect(loaded.state.messages.filter((m) => /needs a server/.test(m.text))).toHaveLength(1);
  });

  it('leave a game whose server time is already running as it was', () => {
    const s = base();
    s.techs.push('personalComputer');
    s.grace = { servers: s.day + 20 };
    const loaded = fromSaveFile({ version: 132, savedAt: 1, state: structuredClone(s) as never });
    expect(loaded.state.grace.servers).toBe(s.day + 20);
    expect(loaded.state.messages.filter((m) => /needs a server/.test(m.text))).toHaveLength(0);
  });

  it('say nothing to a game without Personal computer', () => {
    const loaded = fromSaveFile({ version: 132, savedAt: 1, state: structuredClone(base()) as never });
    expect(loaded.state.grace.servers).toBeUndefined();
  });
});

// Version 158 (0.26.0, #799).
describe('saves from before the camera monitors went (#799)', () => {
  const base = () => structuredClone(unlockAll(sensibleBot(createInitialState(1)))) as unknown as GameState;
  const piece = (id: string) => ({ id, type: 'securityMonitors', x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });

  it('takes the monitors out of a room and out of storage, and buys them back at full price with one message', () => {
    const s = base() as any;
    s.rooms[0].furniture.push(piece('m1'), piece('m2'));
    s.storage = [...(s.storage ?? []), piece('m3')];
    const money = s.money;
    const purchases = s.ledger.purchases;
    const loaded = fromSaveFile({ version: 158, savedAt: 1, state: structuredClone(s) as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.rooms.flatMap((r) => r.furniture).some((f) => (f.type as string) === 'securityMonitors')).toBe(false);
    expect(loaded.state.storage.some((f) => (f.type as string) === 'securityMonitors')).toBe(false);
    expect(loaded.state.money).toBe(money + 3 * 2_500);
    expect(loaded.state.ledger.purchases).toBe(purchases - 3 * 2_500);
    expect(loaded.state.messages.filter((m) => /camera monitors are gone/.test(m.text))).toHaveLength(1);
  });

  it('says nothing to a game without them', () => {
    const loaded = fromSaveFile({ version: 158, savedAt: 1, state: structuredClone(base()) as never });
    expect(loaded.state.messages.filter((m) => /camera monitors are gone/.test(m.text))).toHaveLength(0);
  });
});

// Version 131 (0.25.0, #633).
describe('saves from before wired cameras and walls of monitors (#633)', () => {
  const base = () => structuredClone(unlockAll(sensibleBot(createInitialState(1)))) as unknown as GameState;
  const withDesk = (s: GameState) => {
    const room = structuredClone(s.rooms.find((r) => r.type === 'office')!);
    s.rooms.push({ ...room, roomId: 'old-security', name: 'Old security', type: 'securityRoom', furniture: [{ ...room.furniture[0]!, id: 'old-desk', type: 'securityDesk' }] });
  };

  it('give a game with a security desk and no time running the usual time to wire its cameras, and one warning', () => {
    const s = base();
    withDesk(s);
    const loaded = fromSaveFile({ version: 131, savedAt: 1, state: structuredClone(s) as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.grace.securityCameras).toBe(s.day + GRACE.days);
    expect(loaded.state.messages.filter((m) => /wired to the security room now/.test(m.text))).toHaveLength(1);
  });

  it('leave a game whose camera time is already running as it was', () => {
    const s = base();
    withDesk(s);
    s.grace = { securityCameras: s.day + 20 };
    const loaded = fromSaveFile({ version: 131, savedAt: 1, state: structuredClone(s) as never });
    expect(loaded.state.grace.securityCameras).toBe(s.day + 20);
    expect(loaded.state.messages.filter((m) => /wired to the security room now/.test(m.text))).toHaveLength(0);
  });

  it('say nothing to a game without a security desk', () => {
    const loaded = fromSaveFile({ version: 131, savedAt: 1, state: structuredClone(base()) as never });
    expect(loaded.state.grace.securityCameras).toBeUndefined();
  });

  it('a game from before cameras gets one grace and the wiring in its message', () => {
    const s = base();
    withDesk(s);
    const loaded = fromSaveFile({ version: 129, savedAt: 1, state: structuredClone(s) as never });
    expect(loaded.state.grace.securityCameras).toBe(s.day + GRACE.days);
    expect(loaded.state.messages.filter((m) => /wire them to the security room/.test(m.text))).toHaveLength(1);
  });
});

// Version 130 (0.25.0, #631).
describe('saves from before switch boards (#631)', () => {
  const piece = (id: string, type: FurnitureType) => ({ id, type, x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
  const rooms = (studioX: number) => [
    { roomId: 'r', name: 'R', type: 'radioStudio' as const, floor: 1, x: studioX, y: 0, w: 3, h: 3, door: { x: studioX, z: 0 }, furniture: [piece('d', 'mixingDesk'), piece('l', 'onAirLight')], cleanliness: 100, issue: null },
    { roomId: 'm', name: 'M', type: 'masterControl' as const, floor: 1, x: 0, y: 0, w: 3, h: 5, door: { x: 0, z: 0 }, furniture: [piece('k', 'mcrDesk'), piece('w', 'monitorWall')], cleanliness: 100, issue: null },
  ];
  const old = (studioX: number) => {
    const s = structuredClone(createInitialState(1)) as unknown as GameState;
    s.rooms = rooms(studioX);
    s.wires = [{ from: 'studio:r', to: 'mcr:m' }, { from: 'mcr:m', to: 'antenna' }];
    return s;
  };

  it('give a game with a studio out of reach of master control the usual time to build a board, and one warning, with its direct line kept', () => {
    const loaded = fromSaveFile({ version: 130, savedAt: 1, state: structuredClone(old(40)) as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.grace.switchBoards).toBe(loaded.state.day + GRACE.days);
    expect(loaded.state.messages.filter((m) => /switch board/.test(m.text))).toHaveLength(1);
    expect(loaded.state.wires).toContainEqual({ from: 'studio:r', to: 'mcr:m' });
    expect(cablesToDraw(loaded.state)).toBe(0);
    // After the grace the direct line stops counting.
    expect(cablesToDraw({ ...loaded.state, day: loaded.state.day + GRACE.days + 1 })).toBe(1);
  });

  it('an older game loads with no delivery van and every clerk on everything (#611)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    const clerk = { ...structuredClone(state.employees[0]!), id: 'c1', role: 'clerk' as const };
    state.employees.push(clerk);
    delete (state as { deliveryVan?: unknown }).deliveryVan;
    delete (clerk as { clerkTask?: unknown }).clerkTask;
    const loaded = fromSaveFile({ version: 135, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.deliveryVan).toBeNull();
    expect(loaded.state.employees.find((e) => e.id === 'c1')!.clerkTask).toBeNull();
  });

  it('an older game loads with no studio titles on their way (#685)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    delete (state.merch.deliveries as { titles?: unknown }).titles;
    const loaded = fromSaveFile({ version: 144, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.merch.deliveries.titles).toEqual([]);
  });

  it('an older game loads with no office party held (#615)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    delete (state as { officeParty?: unknown }).officeParty;
    const loaded = fromSaveFile({ version: 136, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.officeParty).toBeNull();
  });

  it('an older game loads with nobody sent on the executive course yet (#647)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    const loaded = fromSaveFile({ version: 137, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.employees.every((e) => e.executiveOn === undefined)).toBe(true);
  });

  it('an older game loads with an empty sales log (#603)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as Record<string, unknown>;
    delete state.salesLog;
    const loaded = fromSaveFile({ version: 138, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.salesLog).toEqual({ entries: [], units: {} });
  });

  it('an older game loads with every dressing room for everyone (#672)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    state.rooms.push({ roomId: 'dr', name: 'Dressing room', floor: 1, x: 0, y: 0, w: 4, h: 5, door: { side: 'south', offset: 1 }, type: 'dressingRoom', furniture: [], cleanliness: 100, issue: null } as never);
    const loaded = fromSaveFile({ version: 140, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.rooms.every((r) => r.hostId === undefined)).toBe(true);
    // A room set for a host survives a save and a load.
    loaded.state.rooms.find((r) => r.roomId === 'dr')!.hostId = 'someone';
    expect(fromSaveFile(toSaveFile(loaded.state, 1)).state.rooms.find((r) => r.roomId === 'dr')!.hostId).toBe('someone');
  });

  it('an older game loads with nobody holding a parking bay (#673)', () => {
    const state = structuredClone(sensibleBot(createInitialState(1))) as unknown as GameState;
    expect(state.employees.length).toBeGreaterThan(0);
    const loaded = fromSaveFile({ version: 141, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.employees.every((e) => e.parkingBay === undefined)).toBe(true);
    loaded.state.employees[0]!.parkingBay = 3;
    expect(fromSaveFile(toSaveFile(loaded.state, 1)).state.employees[0]!.parkingBay).toBe(3);
  });

  it('an older game loads with no executive helicopter (#674)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    delete (state as { executiveHelicopter?: unknown }).executiveHelicopter;
    const loaded = fromSaveFile({ version: 142, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.executiveHelicopter).toBeNull();
  });

  it('an older game loads with no dilemma, no answers, no lifts and no free licences (#774)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    for (const key of ['dilemma', 'dilemmaLog', 'audienceEffects', 'freeLicences']) delete (state as unknown as Record<string, unknown>)[key];
    const loaded = fromSaveFile({ version: 157, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.dilemma).toBeNull();
    expect(loaded.state.dilemmaLog).toEqual([]);
    expect(loaded.state.audienceEffects).toEqual([]);
    expect(loaded.state.freeLicences).toBe(0);
  });

  it('an older game loads with its researchers on points and no market research done (#666)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    const researcher = { ...structuredClone(state.employees[0]!), id: 'r1', role: 'researcher' as const };
    state.employees.push(researcher);
    delete (state as { marketResearch?: unknown }).marketResearch;
    delete (researcher as { researchTask?: unknown }).researchTask;
    const loaded = fromSaveFile({ version: 139, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.marketResearch).toBe(0);
    expect(loaded.state.employees.find((e) => e.id === 'r1')!.researchTask).toBeNull();
  });

  it('say nothing to a game whose studios are all within reach', () => {
    const loaded = fromSaveFile({ version: 130, savedAt: 1, state: structuredClone(old(6)) as never });
    expect(loaded.state.grace.switchBoards).toBeUndefined();
    expect(loaded.state.messages.filter((m) => /switch board/.test(m.text))).toHaveLength(0);
    expect(cablesToDraw(loaded.state)).toBe(0);
  });

  it('an older game turns the producers of its news, sports and talk shows into journalists (#700)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    const person = (id: string, role: 'production' | 'journalist') => ({ ...structuredClone(state.employees[0]!), id, role });
    const show = (id: string, genre: string, staffIds: string[]) => ({ ...structuredClone(state.shows[0] ?? ({} as Show)), id, genre, staffIds, writerIds: [], editorIds: [] }) as unknown as Show;
    state.employees.push(person('on-news', 'production'), person('on-two', 'production'), person('on-none', 'production'), person('on-music', 'production'));
    state.shows = [show('s-music', 'top40', ['on-two', 'on-music']), show('s-sport', 'sportsCommentary', ['on-two']), show('s-news', 'news', ['on-news', 'on-two'])];
    state.candidates.push({ ...structuredClone(state.candidates[0]!), id: 'cand', role: 'production' as const });
    const loaded = fromSaveFile({ version: 149, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    const find = (id: string) => loaded.state.employees.find((e) => e.id === id)!;
    expect(find('on-news').role).toBe('journalist');
    expect(find('on-news').beat).toBe('news');
    // On two shows with a beat: the beat of the first; the music show is left.
    expect(find('on-two').role).toBe('journalist');
    expect(find('on-two').beat).toBe('sport');
    expect(loaded.state.shows.find((s) => s.id === 's-music')!.staffIds).toEqual(['on-music']);
    expect(loaded.state.shows.find((s) => s.id === 's-news')!.staffIds).toEqual(['on-news', 'on-two']);
    // Producers on no such show, and candidates, stay producers.
    expect(find('on-none').role).toBe('production');
    expect(find('on-music').role).toBe('production');
    expect(loaded.state.candidates.find((c) => c.id === 'cand')!.role).toBe('production');
  });

  it('an older game loads with no beat days on anyone (#702)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    const loaded = fromSaveFile({ version: 150, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.employees.every((e) => e.beatXp === undefined)).toBe(true);
  });

  it('an older game loads with no investigations (#703)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as Record<string, unknown>;
    delete state.investigations;
    const loaded = fromSaveFile({ version: 151, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.investigations).toEqual([]);
  });

  it('an older game gives its news, talk and sports shows default segments, with the staff spread over them (#717)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    const show = (id: string, genre: string, staffIds: string[]) => ({ ...structuredClone(state.shows[0] ?? ({} as Show)), id, genre, staffIds, writerIds: [], editorIds: [] }) as unknown as Show;
    state.shows = [
      show('s-news', 'news', ['a', 'b', 'c', 'd', 'e']),
      show('s-tv', 'tvNews', ['a', 'b']),
      show('s-bare', 'news', []),
      show('s-talk', 'talkShow', ['a', 'b', 'c']),
      show('s-sport', 'sportsCommentary', ['a']),
      show('s-music', 'top40', ['a']),
    ];
    const loaded = fromSaveFile({ version: 152, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    const of = (id: string) => loaded.state.shows.find((s) => s.id === id)!;
    expect(of('s-news').segments).toEqual([
      { genre: 'politics', journalistIds: ['a', 'e'] },
      { genre: 'economy', journalistIds: ['b'] },
      { genre: 'crime', journalistIds: ['c'] },
      { genre: 'investigative', journalistIds: ['d'] },
    ]);
    // Fewer journalists than segments: they sit on several.
    expect(of('s-tv').segments!.map((x) => x.journalistIds)).toEqual([['a'], ['b'], ['a'], ['b']]);
    expect(of('s-bare').segments!.map((x) => x.journalistIds)).toEqual([[], [], [], []]);
    expect(of('s-talk').segments).toEqual([{ genre: 'entertainment', journalistIds: ['a', 'c'] }, { genre: 'culture', journalistIds: ['b'] }]);
    expect(of('s-sport').segments).toEqual([{ genre: 'sports', journalistIds: ['a'] }]);
    expect(of('s-music').segments).toBeUndefined();
    // Their staff and the weather and traffic report stay as they were.
    expect(of('s-news').staffIds).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(of('s-news').weatherOn).toBeUndefined();
    expect(of('s-news').trafficOn).toBeUndefined();
    expect(of('s-news').segmentsChangedOn).toBeUndefined();
  });

  it('an older game keeps its running stories with a genre and no progress, and its break-ins on one channel (#620)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    state.breakingNews = {
      stories: [{ id: 'earthquake', day: 5, until: 8, major: true, light: false, headline: 'Quake' }, { id: 'polling', day: 5, until: 7, major: false, light: false, headline: 'Vote' }],
      told: [],
      breakIns: [{ day: 5, channelId: 'c1', slot: 2, storyId: 'earthquake', storyDay: 5, major: true }],
    } as never;
    const loaded = fromSaveFile({ version: 153, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    const [quake, vote] = loaded.state.breakingNews.stories;
    expect(quake).toMatchObject({ genre: 'crime', progress: 0, journalistIds: [], rivalsOn: {} });
    expect(vote!.genre).toBe('politics');
    expect(loaded.state.breakingNews.breakIns[0]).toMatchObject({ channelIds: ['c1'], slot: 2, lift: 1.3, scale: 1 });
    expect(loaded.state.breakingNews.breakIns[0]).not.toHaveProperty('channelId');
  });

  it('an older game has no podcasts from reports (#621)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    delete (state as Partial<GameState>).publishedReports;
    const loaded = fromSaveFile({ version: 154, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.publishedReports).toEqual([]);
  });

  it('an older game has the break-by-itself switch off (#757)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    const loaded = fromSaveFile({ version: 156, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.breakingNews.autoBreak).toBeUndefined();
  });

  it('an older game has every office open to everyone (#796)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as GameState;
    const loaded = fromSaveFile({ version: 159, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.rooms.every((r) => r.onlyDepartment === undefined)).toBe(true);
  });

  it('an older game plays with no event packs (#782)', () => {
    const state = structuredClone(createInitialState(1)) as unknown as Record<string, unknown>;
    delete state.modEvents;
    const loaded = fromSaveFile({ version: 161, savedAt: 1, state: state as never });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.modEvents).toEqual({ packs: [], stories: [], dilemmas: [] });
  });

  it('a save whose copy of an event pack does not pass the checker is refused with the reason (#782)', () => {
    const state = structuredClone(createInitialState(1));
    state.modEvents = { packs: [{ id: 'bad', name: 'Bad' }], stories: [{ id: 'mod:bad:x', major: true, light: false, genre: 'politics', headline: 'Hello {nobody}.' }], dilemmas: [] };
    expect(() => fromSaveFile({ version: SAVE_VERSION, savedAt: 1, state: state as never })).toThrow(/{nobody}/);
  });
});
