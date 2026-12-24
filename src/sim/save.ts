import { BREAKING_STORIES } from '../config/breakingNews';
import { checkModEvents } from '../mods/eventsFile';
import { FEATURES, UNLOCKS } from '../config/unlocks';
import { levelOf, xpForLevel } from '../config/levels';
import { catchUpMilestones } from './milestones';
import { wantedSeniority } from './grades';
import { VENUES } from '../config/venues';
import { MILESTONE_LIST } from '../config/milestones';
import { hasPostRoom, hasServerRack, playsRecords, refreshMarket } from './content';
import { createSeries, markStopped } from './productions';
import { PRODUCTION_COMPANIES } from '../config/productionCompanies';
import { defaultFormat, getGenre, hasHost, type GenreId } from '../config/genres';
import { generateRivalChannel, generateRivals, personName } from './generate';
import { initialIssued, staggeredExpiry } from './licenses';
import { campaignForecast } from './marketing';
import { showQuality } from './broadcast';
import { ACTIVE_REGIONS, isRecorded, AUTOMATION, BARE, BOREDOM, CAMPAIGN_MEDIA, DAYS_PER_YEAR, HOST_CONTRACTS, LIFE, MERCH, MORALE, RIVALRY } from '../config/balance';
import { birthAt } from './life';
import type { RegionId } from '../config/world';
import { PERSONALITIES, type Personality } from '../config/rivals';
import { DEFAULT_SETUP, createInitialState } from './newGame';
import { defaultLook, isLook } from '../config/looks';
import { furnitureSpec, BUILDINGS, CONTROL_ROOM_KIT, ONE_DESK_ROOMS, RECEPTION, ROOM_TYPE_NAMES, inText, plotsOf, receptionOf, type FurnitureType, type RoomType } from '../config/office';
import { buildingOf, employeesWithDesk, findFreeSpot, fitError, inGrace, isManager, isTvStudio, newRoom, placementError, tvControlRooms } from './office';
import { cablePlan, headquartersMissing, licensedChannels, masterControlRoom, wireAll } from './control';
import { itemValue, ownedTier } from './tech';
import { serversWarning } from './servers';
import { BUILD_COST_PER_TILE, GRACE } from '../config/balance';
import { TECHS, getTech, techFor, unlockingTech, type TechId } from '../config/tech';
import { formatDate, toCalendarDate } from './calendar';
import { catchUpElections, startingPolitics } from './politics';
import { Rng } from './rng';
import { senderFor } from './inbox';
import { canSupply, CAN_LOW_DAYS } from './recording';
import { addMessage, emptyLedger, newId, PLAYER, type Furniture, type GameState, type Guide, type RentedRoom } from './state';

/**
 * Bump this whenever GameState changes shape, and add a migration from the
 * previous version to MIGRATIONS so older saves keep loading.
 */
export const SAVE_VERSION = 162;

export interface SaveFile {
  version: number;
  /** Real-world timestamp (ms) of when the save was made. */
  savedAt: number;
  state: GameState;
}

type Migration = (state: Record<string, unknown>) => Record<string, unknown>;

/**
 * A room of a save from before version 21 where it stood then: such a room had
 * only its id, and its place was that of the room with that id in the building.
 * A room that has a place of its own keeps it.
 */
function onOldPlan<T extends { roomId: string }>(room: T): T & RentedRoom {
  if (typeof (room as Partial<RentedRoom>).x === 'number') return room as T & RentedRoom;
  // The building had three floors then.
  const plot = [...plotsOf(BUILDINGS.standard).filter((r) => r.floor <= 3), RECEPTION].find((r) => r.id === room.roomId);
  if (!plot) throw new SaveError(`This save has a room the building never had (${room.roomId}).`);
  const { name, floor, x, y, w, h, door, fixed } = newRoom(plot);
  return { name, floor, x, y, w, h, door, ...(fixed && { fixed }), ...room } as T & RentedRoom;
}

/** MIGRATIONS[n] upgrades a version-n state to version n + 1. */
const MIGRATIONS: Record<number, Migration> = {
  // Phase 0 saves only had a date and money: start a fresh company on the same day and seed.
  1: (old) => ({ ...createInitialState(Number(old.seed)), day: old.day }) as unknown as Record<string, unknown>,
  // Phase 1 → 2: staff levels, sponsors, marketing, loans, floors and four rivals.
  // Written to skip anything already present, because migration 1 produces a current-shape state.
  2: (old) => migrateToPhase2(old),
  // Phase 2 → 3: TV. The public broadcaster gets its TV channel; licenses issued so far count as issued.
  3: (old) => migrateToPhase3(old),
  // Phase 3 → 4a: R&D. Existing furniture is tier 1; no techs researched yet.
  4: (old) => {
    const s = structuredClone(old) as any;
    s.techs ??= [];
    for (const room of s.rooms) room.furniture = room.furniture.map((f: object) => ({ tier: 1, ...f }));
    return s;
  },
  // Phase 4a → 4b: the living office. Everything starts clean, in good repair and in a normal mood.
  5: (old) => {
    const s = structuredClone(old) as any;
    s.employees = s.employees.map((e: object) => ({ morale: MORALE.neutral, location: null, ...e }));
    s.rooms = s.rooms.map((room: { furniture: object[] }) => ({
      cleanliness: 100,
      issue: null,
      ...room,
      furniture: room.furniture.map((f) => ({ condition: 100, ...f })),
    }));
    return s;
  },
  // Phase 4b → 4c: events and poaching. Rival hosts get names; no auctions, offers or headlines yet.
  6: (old) => {
    const s = structuredClone(old) as any;
    const rng = new Rng(s.rngState);
    for (const show of s.rivals.flatMap((r: any) => r.channels).flatMap((c: any) => c.schedule)) {
      show.hostName ??= getGenre(show.genre).kind === 'produced' ? personName(rng) : '';
    }
    s.rngState = rng.state;
    s.rightsAuctions ??= [];
    s.eventRights ??= [];
    s.poachOffers ??= [];
    s.lastPoachDay ??= null;
    s.headlines ??= [];
    return s;
  },
  // Phase 4c → 5a: difficulty. Older games were all played at what is now normal.
  7: (old) => {
    const s = structuredClone(old) as any;
    s.difficulty ??= 'normal';
    s.dividendsPaid ??= 0;
    s.ledger = { ...emptyLedger(), ...s.ledger };
    s.monthlyReports = s.monthlyReports.map((r: object) => ({ dividends: 0, ...r }));
    return s;
  },
  // Phase 5a → 5b: milestones start empty and are picked up on the next day; daily results gain listeners per region.
  8: (old) => {
    const s = structuredClone(old) as any;
    s.milestones ??= [];
    const withRegions = (day: { channels: object[] }) => ({ ...day, channels: day.channels.map((c) => ({ regionListeners: {}, ...c })) });
    s.lastDay = s.lastDay && withRegions(s.lastDay);
    s.week = s.week.map(withRegions);
    return s;
  },
  // Lore: the public broadcaster is EPB, with EPB Radio 1, EPB Radio 2 and EPB-TV.
  9: (old) => {
    const s = structuredClone(old) as any;
    const spec = PERSONALITIES.highbrow;
    for (const rival of s.rivals.filter((r: { personality: string }) => r.personality === 'highbrow')) {
      rival.name = spec.company;
      const radio = rival.channels.filter((c: { medium: string }) => c.medium === 'radio');
      const rename = (channel: any, to: { name?: string; initials?: string } | undefined) => {
        if (!channel || !to?.name) return;
        channel.name = to.name;
        channel.logo = { ...channel.logo, initials: to.initials ?? channel.logo.initials };
      };
      radio.forEach((channel: object, i: number) => rename(channel, spec.channels[i]));
      rename(rival.channels.find((c: { medium: string }) => c.medium === 'tv'), spec.tv);
    }
    return s;
  },
  // Phase 5c: ratings by audience, and weekly reports by region and audience. Older reports show none.
  10: (old) => {
    const s = structuredClone(old) as any;
    const withAudiences = (day: { channels: object[] }) => ({ ...day, channels: day.channels.map((c) => ({ audienceListeners: {}, ...c })) });
    s.lastDay = s.lastDay && withAudiences(s.lastDay);
    s.week = s.week.map(withAudiences);
    s.weeklyReports = s.weeklyReports.map((r: { channels: object[] }) => ({
      ...r,
      channels: r.channels.map((c) => ({ regionListeners: {}, audienceListeners: {}, ...c })),
    }));
    return s;
  },
  // Phase 5d: events and renewal rounds. Existing licenses get a staggered first expiry, five to eight years from now.
  11: (old) => {
    const s = structuredClone(old) as any;
    s.prestige ??= 0;
    s.licenseBars ??= [];
    s.ledger = { ...emptyLedger(), ...s.ledger };
    s.monthlyReports = s.monthlyReports.map((r: object) => ({ events: 0, renewals: 0, ...r }));
    s.channels = s.channels.map((c: object) => ({ lastEventDay: null, ...c }));
    s.auctions = s.auctions.map((a: object) => ({ holder: null, ...a }));
    let index = 0;
    s.licenses = s.licenses.map((l: object) => ({ expiresOn: staggeredExpiry(s.day, index++), ...l }));
    for (const channel of s.rivals.flatMap((r: any) => r.channels)) {
      channel.licenseExpiry ??= Object.fromEntries(channel.regionIds.map((r: string) => [r, staggeredExpiry(s.day, index++)]));
    }
    return s;
  },
  // Phase 5g: furniture can be turned. Everything placed before stands the way it did.
  12: (old) => {
    const s = structuredClone(old) as any;
    for (const room of s.rooms) room.furniture = room.furniture.map((f: object) => ({ turn: 0, ...f }));
    return s;
  },
  // Phase 8b: the player and the company have a name, and the headquarters a region. Older games get
  // stand-in names, which can be changed in the settings, and were all played from Coaxia.
  13: (old) => ({ ...DEFAULT_SETUP, ...structuredClone(old) }),
  // More furniture: a canteen now needs a fridge and two counters. Canteens that worked get them for
  // nothing, where there is room, so nobody loses their lunch over an update.
  14: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const room of s.rooms.filter((r) => r.type === 'canteen' && r.furniture.some((f) => f.type === 'canteenTable') && r.furniture.some((f) => f.type === 'coffeeMachine'))) {
      for (const type of ['fridge', 'counter', 'counter'] as const) {
        const spot = firstFit(onOldPlan(room), type);
        if (spot) room.furniture.push({ id: `f${s.nextId++}`, type, ...spot, turn: 0, tier: 1, condition: 100, boughtOn: s.day });
      }
    }
    return s as unknown as Record<string, unknown>;
  },
  // The tutorial: a company that is on the air doesn't get Penny Cash at the door (Settings calls her in);
  // one that has yet to start is asked whether it wants her.
  15: (old) => ({ ...structuredClone(old), guide: { stage: Array.isArray(old.licenses) && old.licenses.length > 0 ? 'off' : 'offer', seen: [], quiet: 0 } }),
  // Managers now work at a manager's desk in a management office. A company that already has managers gets
  // such an office with a desk for each of them for nothing, in the first rooms that stand empty, so its
  // channels stay on the air; it pays the rent from then on. Without an empty room it is told what to do.
  16: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    let waiting = s.employees.filter((e) => isManager(e.role)).length;
    if (waiting === 0) return s as unknown as Record<string, unknown>;
    const rooms: string[] = [];
    for (const layout of plotsOf(BUILDINGS.standard)) {
      if (waiting === 0) break;
      if (layout.floor > s.floorsUnlocked || s.rooms.some((r) => r.roomId === layout.id)) continue;
      const room: RentedRoom = { ...newRoom(layout), type: 'managementOffice' };
      for (let spot = firstFit(room, 'managerDesk'); spot && waiting > 0; spot = firstFit(room, 'managerDesk'), waiting--) {
        room.furniture.push({ id: `f${s.nextId++}`, type: 'managerDesk', ...spot, turn: 0, tier: 1, condition: 100, boughtOn: s.day });
      }
      s.rooms.push(room);
      rooms.push(layout.name);
    }
    const where = rooms.length > 0 ? `${rooms.join(' and ')} ${rooms.length === 1 ? 'is' : 'are'} now a management office, with a desk for each of them and no charge but the rent.` : '';
    const short = waiting > 0 ? ` ${rooms.length > 0 ? `${waiting} of them still have` : 'They have'} no desk: build a room, make it a management office and put manager’s desks in it. A channel whose manager has no desk is off the air.` : '';
    addMessage(s, waiting > 0 ? 'danger' : 'info', `Managers now work in a management office of their own. ${where}${short}`.trim());
    return s as unknown as Record<string, unknown>;
  },
  // The player has a character of their own: in older saves, one picked by their name.
  17: (old) => ({ ...structuredClone(old), look: defaultLook(String(old.playerName ?? '')) }),
  // A host presents one show a day from here on. Hosts who present more keep their shows, at the salary
  // they were hired at; the rule holds for every show that is made or given another host.
  18: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    const busy = s.employees.filter((e) => e.role === 'host' && s.shows.filter((show) => show.hostId === e.id).length > 1);
    if (busy.length > 0) {
      const names = busy.length <= 3 ? busy.map((e) => e.name).join(busy.length === 2 ? ' and ' : ', ') : `${busy.length} of your hosts`;
      const text = `A host now presents one show a day. ${names} ${busy.length === 1 ? 'keeps' : 'keep'} the shows they have, but a show you make or give another host needs someone who has none. Hosts you hire from now on cost less.`;
      addMessage(s, 'info', text);
    }
    return s as unknown as Record<string, unknown>;
  },
  // A new company opens sales, marketing, research and the rest one at a time. A game from before that keeps everything open.
  19: (old) => ({ ...structuredClone(old), unlocked: [...FEATURES] }),
  // A room carries its own place from here on: its name, its floor, its rectangle and its door. The rooms of an
  // older game get the place they had in the building, so they stay where they are.
  20: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.rooms = s.rooms.map(onOldPlan);
    return s as unknown as Record<string, unknown>;
  },
  // A company is in a building of its own kind from here on: the long one of two floors in the countryside for
  // a new company there. A game from before stays in the building it has, with three floors, wherever it is.
  21: (old) => ({ ...structuredClone(old), building: 'standard' }),
  // Furniture is worth less as it gets older, so every piece knows the day it was bought. Nobody knows that of
  // the pieces of an older game: they are taken to be as old as what they sold for until now says, half their
  // price, and go on from there.
  22: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const room of s.rooms) for (const item of room.furniture) item.boughtOn = s.day - AGE_AT_HALF_PRICE;
    return s as unknown as Record<string, unknown>;
  },
  // Staff can be given a workplace of their own. Nobody in an older game has one: they go on taking what is free.
  23: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const employee of s.employees) employee.desk = null;
    return s as unknown as Record<string, unknown>;
  },
  // Uncle Tabby saves a company from bankruptcy once. A game from before still has that coming, unless it is over already.
  24: (old) => ({ ...old, bailedOut: false }),
  // A game show and a soap opera have a studio of their own kind, and each of the three sets stands only in
  // the studio of its show. A studio that made nothing but game shows or soaps becomes that kind of studio,
  // furniture and all. Where one studio made both kinds of show, the game shows or soaps lose it and say so.
  25: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const { genre, was, now, decor } of OWN_STUDIOS) {
      for (const room of s.rooms.filter((r) => r.type === was.type && r.furniture.some((f) => f.type === decor))) {
        const made = s.shows.filter((show) => show.studioId === room.roomId);
        // The talk show set says that a talk show studio is one, whatever is on the air.
        const stays = made.some((show) => show.genre !== genre) || (was.type === 'tvTalkStudio' && room.furniture.some((f) => f.type === 'set'));
        if (stays) {
          for (const show of made.filter((sh) => sh.genre === genre)) {
            show.studioId = null;
            addMessage(s, 'warning', `“${show.name}” needs a ${now.name} now: ${room.name} is for other shows. Build one, or it stays off the air.`);
          }
          continue;
        }
        // A room that was called after its kind is called after its new one, with the first number that is free.
        const named = new RegExp(`^${was.name}( \\d+)?$`).test(room.name);
        room.type = now.type;
        if (named) for (let n = 1; ; n++) if (!s.rooms.some((r) => r.name === `${now.name} ${n}`)) { room.name = `${now.name} ${n}`; break; }
      }
    }
    return s as unknown as Record<string, unknown>;
  },
  // Staff can be sent on a course, which is booked on a line of its own; the company gets to know its
  // sponsors; and Penny has a chapter about television. In an older game nobody is on a course, and every
  // sponsor under contract is known at level 1.
  26: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const employee of s.employees) employee.trainingUntil = null;
    s.ledger.training = 0;
    for (const report of s.monthlyReports) report.training = 0;
    s.relations = Object.fromEntries(s.contracts.map((c) => [c.sponsor, { level: 1, points: 0 }]));
    // Penny's word about television is an offer to walk the player through it now. Whoever heard the old one is not taken by the hand unasked.
    if (s.guide.seen.includes('television')) s.guide.seen.push('television-later');
    return s as unknown as Record<string, unknown>;
  },
  // 0.12.0: salaries, rent and license fees are paid every day instead of on the 1st, so what had built up this
  // month is paid now. A title is paid by the airing: the titles in the library were paid for when they were bought.
  // Milestones bring money, and the ledger keeps the airings and the gifts apart.
  27: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.money -= s.ledger.salaries + s.ledger.rent + s.ledger.licenseFees;
    for (const title of s.library) title.perAiring = 0;
    s.ledger.titles ??= 0;
    s.ledger.gifts ??= 0;
    for (const report of s.monthlyReports) {
      report.titles ??= 0;
      report.gifts ??= 0;
    }
    return s as unknown as Record<string, unknown>;
  },
  // 0.13.0: the books keep what sponsors added and teleshopping fees apart (as part of the revenue, from now on);
  // the week's figures per slot start with the next week; a campaign knows how long it runs and whether it repeats.
  28: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.ledger.sponsorRevenue ??= 0;
    s.ledger.fees ??= 0;
    for (const report of s.monthlyReports) {
      report.sponsorRevenue ??= 0;
      report.fees ??= 0;
    }
    s.weekAgo ??= {};
    for (const campaign of s.campaigns as unknown as { weeks?: number; endDay: number; repeat?: boolean }[]) {
      campaign.weeks ??= Math.max(1, Math.ceil((campaign.endDay - s.day) / 7));
      campaign.repeat ??= false;
    }
    return s as unknown as Record<string, unknown>;
  },
  // 0.14.0: writers write shows, and a sitcom, a soap and reality TV have no host: a cast plays them. The production
  // studio makes way for a studio of each kind (see `fromProductionStudio`). Video editors edit TV shows; a host who
  // goes works out a notice first, and a weak one can go into the talent programme.
  29: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const employee of s.employees) {
      employee.leaving ??= null;
      employee.talentUntil ??= null;
    }
    for (const show of s.shows) {
      show.writerIds ??= [];
      show.editorIds ??= [];
    }
    for (const show of s.rivals.flatMap((r) => r.channels).flatMap((c) => c.schedule)) if (!hasHost(getGenre(show.genre))) show.hostName = '';
    for (const show of s.shows) {
      const genre = getGenre(show.genre);
      if (genre.kind !== 'produced' || hasHost(genre)) continue;
      const host = s.employees.find((e) => e.id === show.hostId);
      show.hostId = null;
      addMessage(s, 'warning', `A ${genre.name.toLowerCase()} has no host any more: its writers make it and a cast plays it. “${show.name}” needs writers now: build a writers’ room and hire them.${host ? ` ${host.name} is free for another show.` : ''}`, undefined, 'staff');
    }
    for (const room of s.rooms.filter((r) => (r.type as string) === 'tvProductionStudio')) fromProductionStudio(s, room);
    return s as unknown as Record<string, unknown>;
  },
  // 0.15.0: teams meet in a meeting room, and a team whose morale stays low threatens to strike. The canteen gives
  // less morale than before (the cook, the meetings and the post make up the rest): morale drifts there by itself.
  30: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.meetings ??= {};
    s.unrest ??= {};
    return s as unknown as Record<string, unknown>;
  },
  // 0.16.0: one manager, editor or audio engineer to a room (the extra desks are sold back); a CEO's office and a
  // reception desk before anything goes on the air; a master control room for every channel; a control room of
  // its own for every TV studio. A game that lacks one of the last three gets a month to put it right.
  31: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.offAir ??= {};
    s.grace ??= {};
    sellExtraDesks(s);
    const until = (days: number) => s.day + days;
    // A company that is not on the air yet will hear of it when it gets there.
    if (licensedChannels(s).length > 0 && headquartersMissing(s).length > 0) {
      s.grace.headquarters = until(GRACE.days);
      const what = headquartersMissing(s).map((m) => (m === 'ceoOffice' ? 'a CEO’s office with your desk in it' : 'a desk at the reception')).join(' and ');
      addMessage(s, 'warning', `A company needs ${what} before anything goes on the air. Your channels go on until ${formatDate(s.grace.headquarters)}: put ${headquartersMissing(s).length === 1 ? 'it' : 'them'} in before then.`);
    }
    if (licensedChannels(s).length > 0 && !masterControlRoom(s)) {
      s.grace.masterControl = until(GRACE.days);
      addMessage(s, 'warning', `Every channel goes out through a master control room now, with a technician at its desk. Build one before ${formatDate(s.grace.masterControl)}, or your channels go off the air.`, undefined, 'broadcast:channels');
    }
    const paired = tvControlRooms(s);
    const waiting = s.rooms.filter((r) => isTvStudio(r.type) && !CONTROL_ROOM_KIT.every((type) => paired.get(r.roomId)?.furniture.some((f) => f.type === type)));
    if (waiting.length > 0) {
      s.grace.controlRooms = until(GRACE.days);
      const names = waiting.map((r) => r.name);
      addMessage(s, 'warning', `Every TV studio has a control room of its own now, next door, with a control desk and an audio mixer that a technician works. ${names.join(', ')} ${names.length === 1 ? 'has' : 'have'} none yet: build ${names.length === 1 ? 'it' : 'them'} before ${formatDate(s.grace.controlRooms)}. A control desk that stands in a studio can be moved there.`);
    }
    return s as unknown as Record<string, unknown>;
  },
  // 0.17.0: a channel manager calls the meetings of their channel's production staff, and the hosts have none any
  // more. Their "Every month" goes, and a lift they still had ends.
  32: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.channelMeetings ??= {};
    delete s.meetings.hosts;
    return s as unknown as Record<string, unknown>;
  },
  // 0.17.0: recruiters. Nobody in the hiring pool was found by one yet.
  33: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const candidate of s.candidates) candidate.foundFor ??= null;
    return s as unknown as Record<string, unknown>;
  },
  // 0.17.0: titles come by post, so a library and the titles bought for it need a post room with a sorting case,
  // until a library has a server rack. A game that has a library without either gets a month to build one.
  34: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.grace ??= {};
    if (s.rooms.some((r) => r.type === 'library') && !hasPostRoom(s) && !hasServerRack(s)) {
      s.grace.postRoom = s.day + GRACE.days;
      addMessage(s, 'warning', `Titles come by post now. Build a post room with a sorting case before ${formatDate(s.grace.postRoom)} to keep buying titles. Your library goes on airing what it has.`);
    }
    return s as unknown as Record<string, unknown>;
  },
  // 0.17.0: the inbox. Every message is an e-mail now, from whoever works at the desk it is about today, or from
  // Penny; the old ones count as read.
  35: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const message of s.messages) {
      message.from ??= senderFor(s, message);
      message.read ??= true;
    }
    return s as unknown as Record<string, unknown>;
  },
  // 0.17.0: the player hears when a show on the air falls short of producers. A show that is short already is told
  // about on the first day.
  36: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.shortOfProducers ??= [];
    return s as unknown as Record<string, unknown>;
  },
  // 0.18.0: elections elect a president and a vice-president, and the government can fall. A game gets the
  // history a new game with its seed would have had, from the president it started with up to today.
  37: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.politics = startingPolitics(s);
    catchUpElections(s);
    return s as unknown as Record<string, unknown>;
  },
  // 0.18.0: a workshop, where a talent manager gives courses in the house. A course that is running is one outside;
  // a host in the talent programme finishes it, though a talent manager arranges it from now on.
  38: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const employee of s.employees) employee.courseIn ??= null;
    return s as unknown as Record<string, unknown>;
  },
  // 0.18.0: radio and TV awards every five years. A game loaded between the nominations and the night waits for the
  // next awards night.
  39: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.awards ??= { nominations: null, past: [], raises: [] };
    return s as unknown as Record<string, unknown>;
  },
  // 0.18.0: a streaming service. No game from before has one; the books get a line for what subscribers pay
  // (part of the revenue) and one for what the service costs.
  40: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.streaming = null;
    s.ledger.subscriptions = 0;
    s.ledger.streaming = 0;
    for (const report of s.monthlyReports) {
      report.subscriptions = 0;
      report.streaming = 0;
    }
    return s as unknown as Record<string, unknown>;
  },
  // 0.18.0: music shows pay royalties, kept on a ledger line of their own.
  41: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.ledger.royalties ??= 0;
    for (const report of s.monthlyReports) report.royalties ??= 0;
    return s as unknown as Record<string, unknown>;
  },
  // 0.18.0: music shows need their records in the library. A station that already plays music keeps its
  // records for free, so none goes silent on load; they take no room from the library it may not have.
  42: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.records ??= [...new Set(s.shows.map((show) => show.genre).filter(playsRecords))];
    return s as unknown as Record<string, unknown>;
  },
  // 0.18.0: furniture can be put in storage. No game from before has any there.
  43: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.storage ??= [];
    return s as unknown as Record<string, unknown>;
  },
  // 0.18.0: a channel can have a social media account. None has one yet.
  44: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const channel of s.channels) channel.social ??= null;
    return s as unknown as Record<string, unknown>;
  },
  // 0.18.0: the rooms of 0.16.0 cost an old game too much (#110). A game that was given time for them is paid what
  // the rooms built for them cost to build, once (a migration runs once), and gets time again for what is still missing.
  45: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.grace ??= {};
    const until = s.day + GRACE.days;
    // A rule that was given its time today (a save that comes through step 31 or 34 on the way) has built nothing
    // for it yet, and is not told again.
    const due = (rule: keyof typeof s.grace) => (s.grace[rule] ?? until) < until;
    const built = (rooms: RentedRoom[]) => rooms.reduce((sum, r) => sum + r.w * r.h * BUILD_COST_PER_TILE, 0);
    const paired = tvControlRooms(s);
    const controlRooms = due('controlRooms') ? [...paired.values()] : [];
    const master = due('masterControl') ? masterControlRoom(s) : undefined;
    const ceo = due('headquarters') ? s.rooms.filter((r) => r.type === 'ceoOffice').slice(0, 1) : [];
    const refund = built(controlRooms) + built(master ? [master] : []) + built(ceo);
    if (refund > 0) {
      s.money += refund;
      s.ledger.purchases -= refund;
      addMessage(s, 'good', `The new rules cost you rooms. I give back what the control rooms, the master control room and the CEO’s office cost to build: €${Math.round(refund).toLocaleString('en-IE')}.`, undefined, 'finance', 'tabby');
    }
    const renew = (rule: keyof typeof s.grace) => {
      s.grace[rule] = until;
      return formatDate(until);
    };
    if (due('headquarters') && licensedChannels(s).length > 0 && headquartersMissing(s).length > 0) {
      addMessage(s, 'warning', `Your company still lacks ${headquartersMissing(s).map((m) => (m === 'ceoOffice' ? 'a CEO’s office with your desk in it' : 'a desk at the reception')).join(' and ')}. Your channels go on until ${renew('headquarters')}.`);
    }
    if (due('masterControl') && licensedChannels(s).length > 0 && !masterControlRoom(s)) {
      addMessage(s, 'warning', `You still need a master control room. Your channels go on until ${renew('masterControl')}.`, undefined, 'broadcast:channels');
    }
    const waiting = s.rooms.filter((r) => isTvStudio(r.type) && !CONTROL_ROOM_KIT.every((type) => paired.get(r.roomId)?.furniture.some((f) => f.type === type)));
    if (due('controlRooms') && waiting.length > 0) {
      addMessage(s, 'warning', `${waiting.map((r) => r.name).join(', ')} still ${waiting.length === 1 ? 'has' : 'have'} no control room with a control desk and an audio mixer. You have until ${renew('controlRooms')}.`);
    }
    if (due('postRoom') && s.rooms.some((r) => r.type === 'library') && !hasPostRoom(s) && !hasServerRack(s)) {
      addMessage(s, 'warning', `Your library still needs a post room with a sorting case. You have until ${renew('postRoom')}.`);
    }
    return s as unknown as Record<string, unknown>;
  },
  // 0.19.0: two rooms can be joined into one (RentedRoom.parts). No saved room has parts: a room without them is its box.
  46: (old) => structuredClone(old),
  // 0.19.0: lawsuits. Every show is of normal tone, nobody has been sued, and the books get a line for the legal costs.
  47: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const show of s.shows) show.tone ??= 'normal';
    s.lawsuits ??= [];
    s.ledger.legal ??= 0;
    for (const report of s.monthlyReports) report.legal ??= 0;
    return s as unknown as Record<string, unknown>;
  },
  // 0.19.0: level-ups are told in the monthly report, so the month's count is kept. Nobody has levelled up yet.
  48: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.levelUps ??= { count: 0, raise: 0, name: null };
    return s as unknown as Record<string, unknown>;
  },
  // 0.19.0: a control room beside a radio studio holds an audio mixer, not a mixing desk (#137). A mixing desk in a
  // control room becomes an audio mixer in the same place (both are 2×1), at no cost, with its condition kept.
  49: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    const owned = ownedTier(s, 'tv');
    let swapped = 0;
    for (const room of s.rooms) {
      if (room.type !== 'controlRoom') continue;
      for (const f of room.furniture) {
        if (f.type !== 'mixingDesk') continue;
        f.type = 'audioMixer';
        f.tier = Math.max(1, Math.min(f.tier, owned));
        swapped++;
      }
    }
    if (swapped > 0) {
      addMessage(s, 'info', `A radio control room holds an audio mixer now, not a mixing desk: the mixing desk is for presenters who run their own. I swapped ${swapped === 1 ? 'the one' : `the ${swapped}`} in your control ${swapped === 1 ? 'room' : 'rooms'} for ${swapped === 1 ? 'an audio mixer' : 'audio mixers'}, at no cost.`, undefined, undefined, 'tabby');
    }
    return s as unknown as Record<string, unknown>;
  },
  // 0.19.0: the broadcasting authority. Nobody has complained; every license starts with a clean record, counted from the day
  // the game is loaded; the books get a line for fines. A title already bought is not for adults.
  50: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.complaints ??= [];
    for (const license of s.licenses) license.record ??= { upheld: 0, newsSlots: 0, slots: 0 } as never; // step 67 → 68 drops the news counts
    s.ledger.fines ??= 0;
    for (const report of s.monthlyReports) report.fines ??= 0;
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: age, leave, sickness, retirement and death (#174). Everyone, on the staff and in the pool, is 18 to 26 on the day
  // the game is loaded (drawn from a hash of their id), so an old game has no wave of retirements; nobody is away.
  51: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const person of [...s.employees, ...s.candidates]) person.bornOn ??= birthAt(s, person.id, LIFE.startAges.min, LIFE.startAges.max);
    for (const employee of s.employees) employee.away ??= null;
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: the leader of a team e-mails the minutes of a meeting (#151). Every team and channel that meets starts with them on.
  52: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const meeting of [...Object.values(s.meetings), ...Object.values(s.channelMeetings)]) if (meeting) meeting.minutes ??= true;
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: merchandise (#32). A show on the air starts with half its last quality as fans, so an established show does not
  // start from nothing; the rest start with none. The books get a line for what merchandise sold for.
  53: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    const quality = new Map<string, number>();
    for (const slot of (s.lastDay?.channels ?? []).filter((c) => c.isPlayer).flatMap((c) => c.slots)) if (slot.showId && !slot.titleId) quality.set(slot.showId, Math.min(1, slot.quality));
    for (const show of s.shows) show.fans ??= (quality.get(show.id) ?? 0) / 2;
    s.ledger.merchandise ??= 0;
    for (const report of s.monthlyReports) report.merchandise ??= 0;
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: theme weeks (#180). No radio channel has booked one.
  54: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.themeWeeks ??= [];
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: phone lines (#31). The books get a line for what viewers paid to vote. The call agent, the call centre and the
  // rule "votes" are only new values.
  55: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.ledger.votes ??= 0;
    for (const report of s.monthlyReports) report.votes ??= 0;
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: shows sold to rival channels and studios let out (#148). None runs; the books get a line for each.
  56: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.showSales ??= [];
    s.studioLets ??= [];
    s.ledger.showSales ??= 0;
    s.ledger.studioLets ??= 0;
    for (const report of s.monthlyReports) {
      report.showSales ??= 0;
      report.studioLets ??= 0;
    }
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: news vans (#20). The company owns none, and the books get a line for their trips. The journalist is only a new value.
  57: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.vans ??= [];
    s.ledger.newsVans ??= 0;
    for (const report of s.monthlyReports) report.newsVans ??= 0;
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: breaking news (#21). No story has been told and the player has broken in nowhere.
  58: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.breakingNews ??= { stories: [], told: [], breakIns: [] };
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: a U-shaped office for Coax City (#193). A company in the capital moves from the standard building to the courtyard
  // one. Its rooms stay where they are (the north wing is where the standard building stood); the reception, if it has an
  // entry of its own for the desk, moves with the core to the middle of the west wing, and its furniture with it.
  59: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    if (s.building !== 'standard' || s.headquarters !== 'capital') return s as unknown as Record<string, unknown>;
    s.building = 'courtyard';
    const { x: dx, y: dy } = BUILDINGS.courtyard.core;
    for (const room of s.rooms) {
      if (room.roomId !== RECEPTION.id) continue;
      room.x += dx;
      room.y += dy;
      room.door = { x: room.door.x + dx, z: room.door.z + dy };
    }
    addMessage(s, 'info', 'Your building in Coax City has grown: each floor is now a U around a courtyard, with the stairs and the reception in the west wing. Your rooms are where they were.');
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: company levels (#205). The XP is that of the milestones reached; the level is what it comes to, and Uncle Tabby
  // pays nothing back. Everything stays open: every feature, and every floor of the building.
  60: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.xp ??= s.milestones.reduce((sum, m) => sum + (MILESTONE_LIST.find((l) => l.id === m.id)?.xp ?? 0), 0);
    s.level ??= levelOf(s.xp);
    s.unlocked = [...FEATURES];
    s.floorsUnlocked = buildingOf(s).floors;
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: research by decade (#206). The decades up to the current year are open, and that of the newest technology
  // already researched: a game in 1977 that has Music video format keeps the 1980s.
  61: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    const decadeOf = (year: number) => Math.floor(year / 10) * 10;
    const newest = Math.max(1970, ...TECHS.filter((t) => s.techs.includes(t.id)).map((t) => decadeOf(t.year)));
    s.decadeReached ??= Math.max(newest, decadeOf(toCalendarDate(s.day).year));
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: jobs and genres are researched (#207). A game that already hires audio engineers, video editors, music schedulers or
  // call agents, makes talk shows, sitcoms or kids' shows, has one of their desks or sets or has a van, gets the technology.
  62: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    const needed = new Set<TechId>();
    for (const e of s.employees) {
      const tech = techFor(e.role);
      if (tech) needed.add(tech.id);
    }
    for (const show of s.shows) {
      const tech = unlockingTech(show.genre);
      if (tech) needed.add(tech.id);
    }
    for (const room of s.rooms) {
      for (const f of room.furniture) {
        const unlock = furnitureSpec(f.type)?.unlock;
        if (unlock) needed.add(unlock);
      }
    }
    if (s.vans.length > 0) needed.add('newsGathering');
    for (const id of needed) if (!s.techs.includes(id)) s.techs.push(id);
    // A technology of a later decade keeps that decade open, as in version 61.
    s.decadeReached = Math.max(s.decadeReached, ...[...needed].map((id) => Math.floor(getTech(id).year / 10) * 10));
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: Transponder Valley's building from its drawing (#223). A company in Transponder Valley moves from the standard building
  // to the valley one, 37 by 21 tiles a floor. The standard building stands in its north-west corner, so its rooms stay where they
  // are; the core moves to the south-east corner, facing south: the reception, if it has an entry of its own for the desk, is the
  // new hall, and its furniture is put down again in it (the hall is 5 wide and 4 deep now, not 4 by 5).
  63: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    if (s.building !== 'standard' || s.headquarters !== 'north') return s as unknown as Record<string, unknown>;
    s.building = 'valley';
    const hall = s.rooms.find((r) => r.roomId === RECEPTION.id);
    const left: string[] = [];
    if (hall) {
      const want = receptionOf(BUILDINGS.valley);
      const pieces = hall.furniture;
      Object.assign(hall, { x: want.x, y: want.y, w: want.w, h: want.h, door: { ...want.door } });
      hall.furniture = [];
      for (const piece of pieces) {
        const spot = placeAgain(s, hall, piece);
        if (spot) hall.furniture.push({ ...piece, ...spot });
        else {
          // No room for it: put away, as it was, where it can be placed again or sold.
          s.storage.push(piece);
          left.push(furnitureSpec(piece.type).name.toLowerCase());
        }
      }
    }
    addMessage(s, 'info', 'Your building in Transponder Valley has grown: it is now the whole block of your drawing, with the stairs and the reception in its south-east corner and the entrance on the street to the south. Your rooms are where they were.');
    if (left.length > 0) addMessage(s, 'warning', `The new reception is a little smaller than the old one, and there was no room for the ${left.join(', the ')}. ${left.length > 1 ? 'They are' : 'It is'} in storage: place ${left.length > 1 ? 'them' : 'it'} again, or sell ${left.length > 1 ? 'them' : 'it'}.`);
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: Skywave Beach's building from its drawing (#224). A company in Skywave Beach moves from the standard building to the beach
  // one, 63 by 21 tiles a floor. The standard building stands in its east wing, so its rooms stay where they are; the core moves to the
  // north of the hall between the wings, facing north: the reception is the new hall, and its furniture is put down again in it.
  64: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    if (s.building !== 'standard' || s.headquarters !== 'coast') return s as unknown as Record<string, unknown>;
    s.building = 'beach';
    const hall = s.rooms.find((r) => r.roomId === RECEPTION.id);
    const left: string[] = [];
    if (hall) {
      const want = receptionOf(BUILDINGS.beach);
      const pieces = hall.furniture;
      Object.assign(hall, { x: want.x, y: want.y, w: want.w, h: want.h, door: { ...want.door } });
      hall.furniture = [];
      for (const piece of pieces) {
        const spot = placeAgain(s, hall, piece);
        if (spot) hall.furniture.push({ ...piece, ...spot });
        else {
          s.storage.push(piece);
          left.push(furnitureSpec(piece.type).name.toLowerCase());
        }
      }
    }
    addMessage(s, 'info', 'Your building in Skywave Beach has grown: it is now the whole block of your drawing, two wings with the stairs and the reception between them and the entrance on the street to the north, by the bus stop. Your rooms are where they were.');
    if (left.length > 0) addMessage(s, 'warning', `The new reception is a little smaller than the old one, and there was no room for the ${left.join(', the ')}. ${left.length > 1 ? 'They are' : 'It is'} in storage: place ${left.length > 1 ? 'them' : 'it'} again, or sell ${left.length > 1 ? 'them' : 'it'}.`);
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: Aerial Fields' building from its drawing (#225). A company in Aerial Fields moves from the long building to the fields
  // one, 101 by 36 tiles a floor. The long building's floor is the north half of the east wing, so its rooms stay where they are;
  // the core moves to the south of the box between the wings, facing south into the U: the reception is the new hall, and its
  // furniture is put down again in it.
  65: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    if (s.building !== 'long' || s.headquarters !== 'heartland') return s as unknown as Record<string, unknown>;
    s.building = 'fields';
    const hall = s.rooms.find((r) => r.roomId === RECEPTION.id);
    const left: string[] = [];
    if (hall) {
      const want = receptionOf(BUILDINGS.fields);
      const pieces = hall.furniture;
      Object.assign(hall, { x: want.x, y: want.y, w: want.w, h: want.h, door: { ...want.door } });
      hall.furniture = [];
      for (const piece of pieces) {
        const spot = placeAgain(s, hall, piece);
        if (spot) hall.furniture.push({ ...piece, ...spot });
        else {
          s.storage.push(piece);
          left.push(furnitureSpec(piece.type).name.toLowerCase());
        }
      }
    }
    addMessage(s, 'info', 'Your building in Aerial Fields has grown: it is now the whole U of your drawing, two long wings with the stairs and the reception between them, and two wings reaching south round the parking lot. The entrance faces south, into the U. Your rooms are where they were.');
    if (left.length > 0) addMessage(s, 'warning', `The new reception is a little smaller than the old one, and there was no room for the ${left.join(', the ')}. ${left.length > 1 ? 'They are' : 'It is'} in storage: place ${left.length > 1 ? 'them' : 'it'} again, or sell ${left.length > 1 ? 'them' : 'it'}.`);
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.0: Amplify Hills' building from its drawing (#226). A company in Amplify Hills moves from the long building to the hills one,
  // 91 by 47 tiles a floor. Its legs reach north of the spine, so the floor is drawn from the north end of the legs and the spine is 26
  // rows down: every room is moved 26 south on the grid, and stands where it did in the east end of the spine (furniture is measured
  // from the room's corner, so it does not move). The core is south of the spine, facing south onto the road: the reception is the new
  // hall, and its furniture is put down again in it.
  66: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    if (s.building !== 'long' || s.headquarters !== 'highlands') return s as unknown as Record<string, unknown>;
    s.building = 'hills';
    for (const room of s.rooms) {
      if (room.roomId === RECEPTION.id) continue;
      room.y += 26;
      room.door.z += 26;
      for (const part of room.parts ?? []) part.y += 26;
    }
    const hall = s.rooms.find((r) => r.roomId === RECEPTION.id);
    const left: string[] = [];
    if (hall) {
      const want = receptionOf(BUILDINGS.hills);
      const pieces = hall.furniture;
      Object.assign(hall, { x: want.x, y: want.y, w: want.w, h: want.h, door: { ...want.door } });
      hall.furniture = [];
      for (const piece of pieces) {
        const spot = placeAgain(s, hall, piece);
        if (spot) hall.furniture.push({ ...piece, ...spot });
        else {
          s.storage.push(piece);
          left.push(furnitureSpec(piece.type).name.toLowerCase());
        }
      }
    }
    addMessage(s, 'info', 'Your building in Amplify Hills has grown: it is now the whole of your drawing, a long wing with two wings reaching north round the lake, and the reception on the road to the south. Your rooms are where they were in the long wing.');
    if (left.length > 0) addMessage(s, 'warning', `The new reception is a little smaller than the old one, and there was no room for the ${left.join(', the ')}. ${left.length > 1 ? 'They are' : 'It is'} in storage: place ${left.length > 1 ? 'them' : 'it'} again, or sell ${left.length > 1 ? 'them' : 'it'}.`);
    return s as unknown as Record<string, unknown>;
  },
  // 0.20.1: the news rule is dropped (#254). A license's record keeps only its upheld complaints; a news complaint still open is
  // dropped (its fine was never charged), and one already decided stays in the books.
  67: (old) => {
    const s = structuredClone(old) as any;
    for (const license of s.licenses ?? []) {
      if (!license.record) continue;
      delete license.record.newsSlots;
      delete license.record.slots;
    }
    s.complaints = (s.complaints ?? []).filter((c: { rule: string; upheld: boolean | null }) => !(c.rule === 'news' && c.upheld === null));
    return s;
  },
  // 0.20.2: flex workers (#265). Nobody has one yet.
  68: (old) => {
    const s = structuredClone(old) as any;
    s.flexWorkers ??= [];
    return s;
  },
  // Mod furniture (0.21.0, #275): a game keeps a copy of the mod pieces it uses. None could be bought before.
  69: (old) => {
    const s = structuredClone(old) as any;
    s.modFurniture ??= {};
    return s;
  },
  // Custom maps (0.21.0, #290): a game may be played on a map from the mods folder. Every game before is on its region's own town.
  70: (old) => {
    const s = structuredClone(old) as any;
    s.customMap ??= null;
    return s;
  },
  // Map format 2 (0.21.0, #327): the saved shape did not change. It once converted a format 1 `customMap`; #331 removed the converter, as no released game had one. A save with a format 1 map still loads, and playing on it is refused with the reason (`useMapFor`).
  71: (old) => structuredClone(old),
  // Basic furniture by the designer (0.21.0, #345): the mixing desk is 2 by 3 tiles now (it was 2 by 1) and the news desk 3 by 2
  // (it was 3 by 1). A placed desk that still fits stays where it is; one that does not is put down again in its room, and in
  // storage if it fits nowhere there. Whoever had it as their own desk loses it then.
  72: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    const moved: string[] = [];
    const stored: string[] = [];
    for (const room of s.rooms) {
      for (const piece of [...room.furniture]) {
        if (piece.type !== 'mixingDesk' && piece.type !== 'newsDesk') continue;
        if (placementError(s, room, piece.type, piece.x, piece.y, piece.turn, piece.id) === null) continue;
        room.furniture = room.furniture.filter((f) => f !== piece);
        const spot = placeAgain(s, room, piece);
        const name = furnitureSpec(piece.type).name.toLowerCase();
        if (spot) {
          room.furniture.push({ ...piece, ...spot });
          moved.push(`the ${name} in ${room.name}`);
        } else {
          s.storage.push(piece);
          for (const e of s.employees) if (e.desk === piece.id) e.desk = null;
          stored.push(`${room.name} lost its ${name}`);
        }
      }
    }
    if (moved.length > 0) addMessage(s, 'info', `The mixing desk and the news desk are bigger now, and some did not fit where they stood. They were moved: ${moved.join(', ')}.`);
    if (stored.length > 0) addMessage(s, 'warning', `The mixing desk and the news desk are bigger now, and there was no room for one: ${stored.join(', ')}. It is in storage: place it again, or the studio stays off the air.`, undefined, 'staff');
    return s as unknown as Record<string, unknown>;
  },
  // E-mail filters (0.21.0, #349): which groups of e-mail you switched off. An existing game keeps every group on, as it was.
  73: (old) => {
    const s = structuredClone(old) as any;
    s.mailOff ??= [];
    return s;
  },
  // A host's back-up (0.21.0, #352): `backupId` is optional, and missing means none, so nobody has one in a game from before.
  74: (old) => structuredClone(old),
  // Ad minutes an hour (0.21.0, #358): every channel in a game from before runs 5, which earns what it earned.
  75: (old) => {
    const s = structuredClone(old) as any;
    for (const channel of s.channels) channel.adMinutes ??= 5;
    return s;
  },
  // Sales jobs (0.21.0, #360): the sales staff, best first, go alternately to deals and brands. Free people take brands on the first day.
  76: (old) => {
    const s = structuredClone(old) as any;
    const sales = s.employees.filter((e: { role: string }) => e.role === 'sales').sort((a: { skill: number }, b: { skill: number }) => b.skill - a.skill);
    sales.forEach((e: { salesJob?: string; brands?: string[] }, n: number) => {
      e.salesJob = n % 2 === 0 ? 'deals' : 'brands';
      if (n % 2 === 1) e.brands = [];
    });
    if (sales.length > 0) {
      addMessage(s, 'info', 'Sales staff now have jobs: deals (offers, selling shows, letting studios) or brands (the sponsors). Set them on the Team tab in Sales.', undefined, 'sales');
    }
    return s;
  },
  // Sponsor terms (0.21.0, #361): offers and contracts keep the terms they had (a missing exclusive, strings or length means none), and no contract has ended short yet.
  77: (old) => {
    const s = structuredClone(old) as any;
    s.makegoods ??= [];
    return s;
  },
  // The gift shop (0.21.0, #362): merchandise is goods now. A show starts with half its fans as hype, the books get a line for stock,
  // and a game that sold merchandise keeps the old daily share for MERCH.graceDays days. Below level 9 merchandise is closed again until the level.
  78: (old) => {
    const s = structuredClone(old) as any;
    for (const show of s.shows) show.hype ??= (show.fans ?? 0) / 2;
    s.ledger.merchStock ??= 0;
    for (const report of s.monthlyReports) report.merchStock ??= 0;
    // Only a game that has sold merchandise gets the days of grace and the message; the rest just waits for the level.
    const had = s.unlocked.includes('merchandise') && (s.shows.some((show: { sells?: boolean }) => show.sells) || s.ledger.merchandise > 0 || s.monthlyReports.some((r: { merchandise?: number }) => (r.merchandise ?? 0) > 0));
    if (had) {
      s.merchGraceUntil = s.day + MERCH.graceDays;
      const level = UNLOCKS.merchandise.level;
      addMessage(s, 'warning', `Merchandise needs a gift shop now: tapes, clothes and gifts on shelves, a till and a storage room, with boxes bought for each show. The old daily share keeps paying until ${formatDate(s.merchGraceUntil)}. ${(s.level ?? 1) < level ? `Shops open at level ${level}.` : 'Build the shop on the ground floor.'}`, undefined, 'sales');
    }
    if ((s.level ?? 1) < UNLOCKS.merchandise.level) s.unlocked = s.unlocked.filter((f: string) => f !== 'merchandise');
    return s;
  },
  // Brainstorms (0.21.0, #252): no channel has had one. The feature itself opens at level 6 through the daily milestones check.
  79: (old) => {
    const s = structuredClone(old) as any;
    s.brainstorms ??= {};
    return s;
  },
  // Formats (0.22.0, #260): every sitcom, soap and reality show gets its genre's first format (the soap's cliffhanger with it),
  // and can be rewritten at once.
  80: (old) => {
    const s = structuredClone(old) as any;
    for (const show of s.shows) {
      const format = defaultFormat(show.genre);
      if (!format) continue;
      show.format ??= format;
      show.formatChangedOn ??= null;
    }
    return s;
  },
  // The traffic helicopter (0.22.0, #395): the company owns none, and the books get a line for its flights.
  81: (old) => {
    const s = structuredClone(old) as any;
    s.helicopter ??= null;
    s.ledger.helicopter ??= 0;
    for (const report of s.monthlyReports) report.helicopter ??= 0;
    return s;
  },
  // The psychologist and the host who is unsafe to work with (0.22.0, #259): nobody is, to start with.
  82: (old) => {
    const s = structuredClone(old) as any;
    for (const e of s.employees) e.conduct ??= null;
    return s;
  },
  // Events are held at a venue, and a host is picked (0.22.0, #404): the day of the last one becomes the event itself. An older one was a concert at a small venue, and nobody was picked.
  83: (old) => {
    const s = structuredClone(old) as any;
    for (const c of s.channels) {
      c.lastEvent ??= typeof c.lastEventDay === 'number' ? { day: c.lastEventDay, kind: 'concert', venue: 'small', hostId: null } : null;
      delete c.lastEventDay;
    }
    return s;
  },
  // A talent show has a jury of three hosts (0.23.0, #405): `Show.jury` is only on a talent show, and no saved game has one.
  84: (old) => structuredClone(old),
  // Rivals have money, a rivalry and a move (0.23.0, #409): money is a year of what the rival kept from the ad money of its last weekly report, up to its ceiling, or its start money without one; it watches nobody yet.
  85: (old) => {
    const s = structuredClone(old) as any;
    const report = s.weeklyReports?.[s.weeklyReports.length - 1];
    for (const rival of s.rivals) {
      const start = RIVALRY.startMoney[rival.personality as Personality] ?? RIVALRY.startMoney.news;
      const channels = (report?.channels ?? []).filter((c: { ownerId: string }) => c.ownerId === rival.id);
      const revenue = channels.reduce((sum: number, c: { revenue?: number }) => sum + (c.revenue ?? 0), 0);
      const kept = report && revenue > 0 ? (revenue / Math.max(1, report.days)) * RIVALRY.keptShare * DAYS_PER_YEAR : start;
      rival.money ??= Math.min(start * RIVALRY.ceilingTimesStart, kept);
      rival.rivalry ??= 0;
      rival.move ??= null;
    }
    return s;
  },
  // Rivals poach on purpose (0.23.0, #413): `Employee.courtedOn` and `PoachOffer.fee` are optional, and no saved game has either.
  86: (old) => structuredClone(old),
  // A rival's second offer in the hiring pool (0.23.0, #415): `Candidate.rivalOffer` is optional, and no saved game has one.
  87: (old) => structuredClone(old),
  // A new radio license's listeners build up (0.23.0, #430): `License.since` is optional, and a saved license has none: it is established.
  88: (old) => structuredClone(old),
  // Taking over a rival's license (0.23.0, #476): `License.takenOver` is optional, and no saved game has one. The `takeovers` unlock opens in a loaded game by level.
  89: (old) => structuredClone(old),
  // Buying a whole rival (0.23.0, #477): `GameState.boughtRivals` is optional, and no saved game has bought one. The `wholeTakeover` unlock opens in a loaded game by level.
  90: (old) => structuredClone(old),
  // Transmitters (0.23.0, #478): `License.transmitter` and `TownMap.mast` are optional; no saved licence has a transmitter, and a saved custom map has no mast. The `transmitters` unlock opens in a loaded game by level.
  91: (old) => structuredClone(old),
  // A to-do list (0.23.1, #500): a game from before has none.
  92: (old) => {
    const s = structuredClone(old) as any;
    s.todos ??= [];
    s.nextTodoId ??= 1;
    return s;
  },
  // A flex worker's standing choice (0.23.1, #499): `FlexWorker.focus` is optional, and a flex worker without one stands in for anyone but a host, as before.
  93: (old) => structuredClone(old),
  // Merchandise items (0.24.0, #521): the three lines become items you name. The shelf pieces get new names; each show's stock of a line becomes an
  // item of a kind its genre still sells, and what it no longer sells (news, talk, clothes of a kids' show, all gifts) becomes mugs of the channel
  // that airs the show, else of the first channel, else it is paid back at cost. Stock that lands on one item adds its units and cost. `daysAired`
  // was never saved: a show with fans of 0.4 or more, or with tapes, has had its first seasons. The old ids and genre lists are frozen here.
  94: (old) => {
    const s = structuredClone(old) as any;
    const renamed: Record<string, string> = { shelfBags: 'mugShelf', displayCans: 'posterStand', displayFlowers: 'toyShelf' };
    for (const room of s.rooms) for (const f of room.furniture) f.type = renamed[f.type] ?? f.type;
    for (const f of s.storage ?? []) f.type = renamed[f.type] ?? f.type;
    const tapeKind: Record<string, string> = { top40: 'mixtape', rock: 'mixtape', classical: 'mixtape', radioDrama: 'seasonTape', soap: 'seasonTape', sitcom: 'seasonTape', reality: 'seasonTape', talentShow: 'seasonTape', kids: 'seasonTape' };
    const clothingGenres = ['soap', 'sitcom', 'reality', 'talentShow'];
    const items: any[] = [];
    const add = (kind: string, subject: string, season: number, name: string, units: number, paid: number) => {
      const found = items.find((i) => i.kind === kind && i.subject === subject && i.season === season);
      if (found) {
        found.units += units;
        found.paid += paid;
      } else items.push({ id: newId(s, 'mi'), kind, subject, season, name, units, paid });
    };
    for (const show of s.shows) {
      const stock = show.stock ?? {};
      const hadTapes = (stock.tapes?.units ?? 0) > 0;
      show.daysAired = (show.fans ?? 0) >= 0.4 || hadTapes ? 90 : 0;
      const channel = s.channels.find((c: any) => c.schedule.includes(show.id)) ?? s.channels[0];
      const toMug = (units: number, paid: number) => {
        if (channel) add('mug', channel.id, 1, `${channel.name}: mug`, units, paid);
        else s.money += paid;
      };
      for (const line of ['tapes', 'clothes', 'gifts'] as const) {
        const { units = 0, paid = 0 } = stock[line] ?? {};
        if (units <= 0) continue;
        if (line === 'tapes' && tapeKind[show.genre]) {
          const kind = tapeKind[show.genre]!;
          add(kind, show.id, 1, `${show.name}: ${kind === 'mixtape' ? 'mixtape' : 'season 1'}`, units, paid);
        } else if (line === 'clothes' && clothingGenres.includes(show.genre)) add('clothing', show.id, 1, `${show.name}: clothing`, units, paid);
        else toMug(units, paid);
      }
      delete show.stock;
    }
    s.merch = { items };
    return s;
  },
  // Shelves and prices (0.24.0, #522): each piece of the gift shop holds one item you pick, and an item has a price you set and a week of sales.
  // The pieces are filled as the shop was: per shelf group, each piece takes the item of its group with the most units not yet on a shelf, up to what
  // the pieces before it held. Nobody has set a price, so everything sells at the fair price as before. Goods left with no shelf are said in a message.
  // The groups, the capacities and the kinds are frozen here.
  95: (old) => {
    const s = structuredClone(old) as any;
    const groupOfKind: Record<string, string> = { mixtape: 'tapes', seasonTape: 'tapes', boxSet: 'tapes', clothing: 'clothes', shirt: 'clothes', poster: 'posters', toy: 'toys', boardGame: 'toys', mug: 'mugs' };
    const pieces: Record<string, { group: string; units: number }> = {
      clothingRack: { group: 'clothes', units: 50 }, clothingTable: { group: 'clothes', units: 100 }, mugShelf: { group: 'mugs', units: 100 },
      posterStand: { group: 'posters', units: 50 }, toyShelf: { group: 'toys', units: 50 }, tapeShelf: { group: 'tapes', units: 100 },
    };
    for (const item of s.merch.items) item.sold = [];
    const unplaced = new Map<string, number>(s.merch.items.map((i: any) => [i.id, i.units]));
    for (const room of s.rooms.filter((r: any) => r.type === 'giftShop')) {
      for (const piece of room.furniture) {
        const holds = pieces[piece.type];
        if (!holds) continue;
        const best = s.merch.items.filter((i: any) => groupOfKind[i.kind] === holds.group && (unplaced.get(i.id) ?? 0) > 0).sort((a: any, b: any) => unplaced.get(b.id)! - unplaced.get(a.id)!)[0];
        if (!best) continue;
        piece.goods = best.id;
        unplaced.set(best.id, Math.max(0, unplaced.get(best.id)! - holds.units));
      }
    }
    const off = s.merch.items.filter((i: any) => i.units > 0 && !s.rooms.some((r: any) => r.type === 'giftShop' && r.furniture.some((f: any) => f.goods === i.id)));
    if (off.length > 0) {
      addMessage(s, 'warning', `Each piece of the gift shop now holds one item you pick. These stand on no shelf and sell only by order: ${off.map((i: any) => i.name).join(', ')}. Put them on a shelf in the Merchandise tab.`, undefined, undefined, undefined, 'salesReports');
    }
    return s;
  },
  // Deliveries (0.24.0, #523): boxes come on vans and the post room sorts them into storage; orders go through the post room and the afternoon
  // van. Nothing is on its way yet, and all stock stays where it is. A game with a gift shop is told where the goods go now.
  96: (old) => {
    const s = structuredClone(old) as any;
    s.merch.deliveries = { ordered: [], unsorted: [], parcels: [], titles: [] };
    if (s.rooms.some((r: any) => r.type === 'giftShop')) {
      addMessage(s, 'warning', 'Boxes you buy now come on a delivery van the next day, and the clerks of the post room sort them into storage with the time their letters leave over: a post room with a clerk is needed. Orders go out through the post room and the afternoon van. The Deliveries tab in Merchandise shows the flow and where it is stuck.', undefined, undefined, undefined, 'salesReports');
    }
    return s;
  },
  // One audio engineer per radio station (0.24.0, #512): the engineers were set over shows by listeners. Now each is put on a station, once, here: the
  // most skilled on the station with the most listeners on the last day, then the next; the stations go in their own order without a last day.
  97: (old) => {
    const s = structuredClone(old) as any;
    const heard = (c: any) => (s.lastDay?.channels ?? []).filter((d: any) => d.isPlayer && d.channelId === c.id).reduce((sum: number, d: any) => sum + d.slots.reduce((x: number, slot: any) => x + (slot.listeners ?? 0), 0), 0);
    const stations = s.channels.filter((c: any) => c.medium === 'radio').map((c: any, i: number) => ({ c, i, heard: heard(c) }));
    stations.sort((a: any, b: any) => b.heard - a.heard || a.i - b.i);
    const engineers = s.employees.filter((e: any) => e.role === 'engineer').sort((a: any, b: any) => (b.skill ?? 0) - (a.skill ?? 0));
    stations.forEach(({ c }: any, i: number) => {
      if (engineers[i]) c.engineerId = engineers[i].id;
    });
    if (engineers.length > stations.length) {
      addMessage(s, 'warning', 'An audio engineer now works for one radio station, which you choose in its channel screen. Some of your engineers have no station and do nothing until you give them one.');
    }
    return s;
  },
  // Events get a list of their own (0.24.0, #535): `Channel.lastEvent` becomes a held event named after its kind, with nothing paid, and is deleted.
  98: (old) => {
    const s = structuredClone(old) as any;
    const kinds: Record<string, string> = { concert: 'Concert', gala: 'Gala', telethon: 'Telethon' };
    s.ownEvents = [];
    for (const c of s.channels) {
      const last = c.lastEvent;
      delete c.lastEvent;
      if (!last) continue;
      const room = s.rooms.find((r: any) => r.roomId === last.venue);
      s.ownEvents.push({
        id: `ev${s.nextId++}`, name: `${c.name} ${kinds[last.kind] ?? 'Event'}`, kind: last.kind, channelId: c.id, channelName: c.name, venue: last.venue,
        venueName: room?.name ?? (VENUES as Record<string, { name: string }>)[last.venue]?.name ?? 'an event hall', hostId: last.hostId ?? null, day: last.day,
        regions: s.licenses.filter((l: any) => l.channelId === c.id).map((l: any) => l.regionId).filter((r: string, i: number, all: string[]) => all.indexOf(r) === i),
        cost: { rent: 0, catering: 0, host: 0, total: 0 }, status: 'held', result: null,
      });
    }
    s.ownEvents.sort((a: any, b: any) => a.day - b.day);
    return s;
  },
  // Kinds by channel and a second channel to broadcast on (0.24.0, #536): the telethon is the charity event; no event is broadcast elsewhere yet, so no fee was paid.
  // Names the player gave stay, and so do planned events of a kind their channel can no longer hold.
  99: (old) => {
    const s = structuredClone(old) as any;
    for (const e of s.ownEvents ?? []) {
      if (e.kind === 'telethon') e.kind = 'charity';
      e.broadcastOn = null;
      e.broadcastName = null;
      e.cost = { ...e.cost, broadcast: 0 };
    }
    return s;
  },
  // Bars, food stalls and toilets for an event in your own hall (0.24.0, #538): an event gets a review once it is held. Events already planned in your own hall
  // count under the new rule, and one mail says so.
  100: (old) => {
    const s = structuredClone(old) as any;
    for (const e of s.ownEvents ?? []) e.review = null;
    const own = (s.ownEvents ?? []).filter((e: any) => e.status === 'planned' && !['small', 'medium', 'large'].includes(e.venue));
    if (own.length > 0) {
      addMessage(s, 'warning', `A new rule for events in your own hall: its audience needs bars, food stalls and toilets on the hall’s floor, one bar for every 20 seats, one stall for every 30 and one toilet for every 10. Without them the review is worse, and the event brings less reputation, fame and prestige. It counts for ${own.length === 1 ? 'the event you have planned' : 'the events you have planned'} there too. The Events window shows what each hall has; cancelling is still refunded in full.`, undefined, undefined, 'marketing');
    }
    return s;
  },
  // Managers who take work over (0.24.0, #511): the switches start off, no item restocks, and a campaign that repeats keeps repeating until it is stopped, with or
  // without a Marketing manager. The heads of Marketing, Sales and HR open by the company's level; managers already hired stay.
  101: (old) => {
    const s = structuredClone(old) as any;
    s.automation = { sponsors: false, temps: false };
    for (const c of s.campaigns ?? []) if (c.repeat) c.keepsRepeating = true;
    const level = levelOf(s.xp ?? 0);
    for (const feature of ['marketingManager', 'salesManager', 'hrManager'] as const) {
      if (level >= UNLOCKS[feature].level && !s.unlocked.includes(feature)) s.unlocked.push(feature);
    }
    return s;
  },
  // Cables you draw yourself (0.24.0, #516): every cable the building needs is drawn in an older game, so loading takes nobody off the air, and one mail says
  // the cables are yours from now on. A company already at level 13 gets the button that connects a studio.
  102: (old) => {
    const s = structuredClone(old) as any;
    s.wires = [];
    wireAll(s);
    if (levelOf(s.xp ?? 0) >= UNLOCKS.connectStudio.level && !s.unlocked.includes('connectStudio')) s.unlocked.push('connectStudio');
    if (s.wires.length > 0) {
      addMessage(s, 'info', 'Cables are yours to draw now. The Cables window is a drawing board: drag a line from every camera to its control room, from there to master control, and from there up to the antenna. A studio or a channel that is not connected cannot go out. The cables your building has are drawn already, so nothing changes today; new equipment starts unconnected.', undefined, 'cables');
    }
    return s;
  },
  // Host contracts (0.24.0, #550): every host gets a contract of 365 shows with 30 to 365 left, spread by their id so that no pile of renewals
  // comes on the day the game loads. The HR manager's switch for renewing starts off, and one mail says what a contract is.
  103: (old) => {
    const s = structuredClone(old) as any;
    s.automation = { sponsors: false, temps: false, ...s.automation, contracts: false };
    const hosts = (s.employees ?? []).filter((e: any) => e.role === 'host');
    for (const e of hosts) {
      let hash = 2166136261;
      for (const c of String(e.id)) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
      const span = HOST_CONTRACTS.defaultShows - HOST_CONTRACTS.migrationMinLeft + 1;
      e.contract = { shows: HOST_CONTRACTS.defaultShows, endsOn: s.day + HOST_CONTRACTS.migrationMinLeft + (hash % span) };
    }
    if (hosts.length > 0) {
      addMessage(s, 'info', 'Hosts have contracts now: 90, 180, 365 or 500 shows, a show a day. Fourteen days before one ends, the host asks for new terms, most often more pay. Renew it on the Staff screen, or let it run out and they leave at no cost. Yours have been given a year at most, their ends spread over it. An HR manager can renew them for you.', undefined, 'staff');
    }
    return s;
  },
  // Breaking a host's contract (0.24.0, #551): a ledger line for the fines hosts pay you. No host is held to a contract in an old game.
  104: (old) => {
    const s = structuredClone(old) as any;
    s.ledger.contractFines ??= 0;
    for (const report of s.monthlyReports ?? []) report.contractFines ??= 0;
    return s;
  },
  // 0.24.0 (#552): contract cases. Every case so far is a show's, and there are no claims on rivals yet.
  105: (old) => {
    const s = structuredClone(old) as any;
    s.contractClaims ??= [];
    return s;
  },
  // 0.24.0 (#553): rival hosts you agreed to sign when their contract ends. There are none yet.
  106: (old) => {
    const s = structuredClone(old) as any;
    s.agreedHosts ??= [];
    return s;
  },
  // Grades (0.24.0, #558): everyone in a job with grades gets the grade their skill wants, at the pay they have. The HR manager's switch for promoting starts off.
  107: (old) => {
    const s = structuredClone(old) as any;
    s.automation = { sponsors: false, temps: false, contracts: false, ...s.automation, promotions: false };
    let graded = 0;
    for (const person of [...(s.employees ?? []), ...(s.candidates ?? [])]) {
      const wanted = wantedSeniority(person);
      if (wanted) person.seniority = wanted;
    }
    for (const e of s.employees ?? []) if (e.seniority) graded++;
    if (graded > 0) {
      addMessage(s, 'info', 'Your staff now have grades: junior, medior and senior. Anyone whose skill grows past their grade wants a promotion, and is paid more for it. Promote them on the Staff screen.', undefined, 'staff');
    }
    return s;
  },
  // Boredom (0.24.0, #560): everyone in a job with changing work starts counting from a year ago, or from the day they were hired if that is later, so nobody loses morale on the day the game loads.
  108: (old) => {
    const s = structuredClone(old) as any;
    let counted = 0;
    for (const e of s.employees ?? []) {
      if (!BOREDOM.roles.includes(e.role)) continue;
      e.sameWorkSince = Math.max(e.hiredOn ?? s.day, s.day - 365);
      counted++;
    }
    if (counted > 0) {
      addMessage(s, 'info', 'Staff who do the same work for years get bored now. Give them a new show, job or campaign, or promote them. A new TV or radio in the canteen helps for a while.', undefined, 'staff');
    }
    return s;
  },
  // Bore-out (0.24.0, #561): nobody has handed in a notice yet.
  109: (old) => {
    const s = structuredClone(old) as any;
    for (const e of s.employees ?? []) e.quitting ??= null;
    return s;
  },
  // Campaigns by medium, region and team (0.24.0, #566): a campaign that runs becomes a small newspaper ad in the regions of its target, led by its marketer, at a
  // seventh of its weekly budget a day. It does not start again. Promotion is kept per region: what a target has is copied to each region it broadcasts in.
  110: (old) => {
    const s = structuredClone(old) as any;
    const regionsOf = (targetId: string): RegionId[] => {
      const channels = (s.channels ?? []).some((c: any) => c.id === targetId) ? [targetId] : (s.channels ?? []).map((c: any) => c.id);
      const held = [...new Set<RegionId>((s.licenses ?? []).filter((l: any) => channels.includes(l.channelId) && ACTIVE_REGIONS.includes(l.regionId)).map((l: any) => l.regionId))];
      return held.length > 0 ? held : [...ACTIVE_REGIONS];
    };
    s.campaignHistory = [];
    for (const [id, levels] of Object.entries<any>(s.promotion ?? {})) {
      s.promotion[id] = Object.fromEntries(regionsOf(id).map((region) => [region, { ...levels }]));
    }
    const old_ = s.campaigns ?? [];
    s.campaigns = [];
    for (const c of old_) {
      const target = (s.channels ?? []).find((x: any) => x.id === c.targetId) ?? (s.shows ?? []).find((x: any) => x.id === c.targetId);
      const campaign = {
        id: c.id, name: `Campaign for ${target?.name ?? 'a cancelled show'}`, targetId: c.targetId, medium: 'newspaperSmall' as const, regions: regionsOf(c.targetId), team: [c.marketerId],
        dailyBudget: Math.round(c.weeklyBudget / 7), startDay: c.endDay - c.weeks * 7, endDay: c.endDay, weeks: c.weeks, expected: { low: 0, high: 0 }, result: 1,
      };
      const mid = campaignForecast(s as GameState, { ...campaign, medium: 'newspaperSmall' }, employeesWithDesk(s as GameState)).mid;
      campaign.expected = { low: Math.round(mid * (1 - CAMPAIGN_MEDIA.newspaperSmall.spread)), high: Math.round(mid * (1 + CAMPAIGN_MEDIA.newspaperSmall.spread)) };
      s.campaigns.push(campaign);
    }
    if (s.campaigns.length > 0) {
      addMessage(s, 'info', 'Campaigns are put together by medium now: a medium, the regions, a team and a daily budget. Campaigns that were running go on to their end as small newspaper ads in the regions of their target. A campaign no longer starts again by itself, and runs for a time from one to sixteen weeks: the same medium for the same target works less well within two years.', undefined, 'marketing');
    }
    return s;
  },
  // The Marketing manager starts campaigns (0.24.0, #567): the switch starts off, and he spends up to AUTOMATION.campaignBudget a day on one.
  111: (old) => {
    const s = structuredClone(old) as any;
    s.automation = { sponsors: false, temps: false, contracts: false, promotions: false, ...s.automation, campaigns: false, campaignBudget: AUTOMATION.campaignBudget };
    return s;
  },
  // Events need a marketing team (0.24.0, #568): an event planned before needs none.
  112: (old) => {
    const s = structuredClone(old) as any;
    for (const e of s.ownEvents ?? []) e.team = null;
    return s;
  },
  // Way more milestones (0.24.0, #520): the game now counts what it forgot (units of merchandise sold, cases settled, events held, campaign media, managers
  // hired). What the old game still shows is counted from it; the rest starts at 0. The new milestones a game has already met are given quietly, with their XP,
  // and no company drops a level when the levels after 7 get slower: its XP is raised to what its level takes on the new scale.
  113: (old) => {
    const s = structuredClone(old) as any;
    const hosts = (s.employees ?? []).filter((e: any) => e.role === 'host');
    s.record = {
      merchSold: 0,
      lawsuitsSettled: 0,
      eventsHeld: (s.ownEvents ?? []).filter((e: any) => e.status === 'held').length,
      campaignMedia: [...new Set<string>([...(s.campaigns ?? []).map((c: any) => c.medium), ...(s.campaignHistory ?? []).map((h: any) => h.medium)])],
      managersHired: [...new Set<string>((s.employees ?? []).filter((e: any) => e.role === 'manager' && e.department).map((e: any) => e.department))],
      suedRival: (s.lawsuits ?? []).some((l: any) => l.side === 'by'),
      gradeUps: [],
      coachings: hosts.some((e: any) => e.conduct && (e.conduct.cleared || e.conduct.coachedUntil !== null)) ? 1 : 0,
    };
    catchUpMilestones(s as GameState);
    s.xp = Math.max(s.xp ?? 0, xpForLevel(s.level ?? 0));
    return s;
  },
  // Episodes in the can (0.25.0, #589): a kids', soap, sitcom or reality show gets 14 episodes at the quality it is made at today, so nothing drops on
  // loading; a show that can't be made today has none. Its writers start from no scripts.
  114: (old) => {
    const s = structuredClone(old) as any;
    const desked = employeesWithDesk(s as GameState);
    for (const show of s.shows ?? []) {
      if (!isRecorded(show.genre)) continue;
      const quality = showQuality(s as GameState, show, desked).quality;
      show.scripts = 0;
      show.canned = { episodes: quality > 0 ? 14 : 0, quality };
      if (quality > 0) show.lastEpisode = quality;
    }
    return s;
  },
  // News about a can running low or dry (0.25.0, #590): a show whose can is already low or empty is marked, so an old game does not open with a burst of news.
  115: (old) => {
    const s = structuredClone(old) as any;
    for (const supply of canSupply(s as GameState)) {
      if (supply.airsPerWeek <= 0) continue;
      const show = (s.shows as any[]).find((x) => x.id === supply.show.id);
      if (supply.episodes <= 0) show.bufferNews = 'dry';
      else if (supply.days <= CAN_LOW_DAYS) show.bufferNews = 'low';
    }
    return s;
  },
  // The Marketing manager proposes campaigns, you accept (0.25.0, #597): the list of proposals starts empty; the switch keeps its setting and now means "propose".
  116: (old) => {
    const s = structuredClone(old) as any;
    s.campaignProposals = [];
    return s;
  },
  // A season counted in new episodes (0.25.0, #592): `daysAired` becomes `episodesAired`, scaled from 90 days a season to 65 episodes, so each show keeps
  // the seasons it had finished and no tape that was open closes again. The old season length is frozen here.
  117: (old) => {
    const s = structuredClone(old) as any;
    for (const show of s.shows ?? []) {
      if (show.daysAired !== undefined) show.episodesAired = Math.round((show.daysAired * 65) / 90);
      delete show.daysAired;
    }
    return s;
  },
  // The journalist becomes the reporter (0.25.0, #617): the job that crews a news van gets its new name, and "journalist" is free for another job.
  // Every person with that role (employees, candidates, anyone kept in another list) changes, and so does the title on mail the journalist wrote.
  118: (old) => {
    const s = structuredClone(old) as any;
    const rename = (node: any): void => {
      if (Array.isArray(node)) return node.forEach(rename);
      if (node === null || typeof node !== 'object') return;
      if (node.role === 'journalist') node.role = 'reporter';
      if (node.kind === 'staff' && node.title === 'Journalist') node.title = 'Reporter';
      for (const value of Object.values(node)) rename(value);
    };
    rename(s);
    return s;
  },
  // Tasks for the audio engineer (0.25.0, #580): every station has promos (none yet) and every engineer a task slot (empty: promos and moods).
  119: (old) => {
    const s = structuredClone(old) as any;
    for (const channel of s.channels ?? []) channel.promos = 0;
    for (const employee of s.employees ?? []) employee.task = null;
    return s;
  },
  // A jingle pack for a radio station (0.25.0, #581): no station has had one yet.
  120: (old) => {
    const s = structuredClone(old) as any;
    for (const channel of s.channels ?? []) channel.jinglesOn = null;
    return s;
  },
  // The HR report (0.25.0, #599): the staff news of a month, kept for the head of HR's report on the 1st. An older game has none yet.
  121: (old) => {
    const s = structuredClone(old) as any;
    s.staffLog = [];
    return s;
  },
  // The head of Facilities (0.25.0, #600): the Office window's desks, upkeep and recommendations come from him. A company at level 5 or higher has him unlocked;
  // one with as many staff as the room advice starts at has to hire him to see them again, and one mail from Penny says so.
  122: (old) => {
    const s = structuredClone(old) as any;
    if (levelOf(s.xp ?? 0) >= UNLOCKS.facilityManager.level && !s.unlocked.includes('facilityManager')) s.unlocked.push('facilityManager');
    if (s.unlocked.includes('facilityManager') && (s.employees ?? []).length >= BARE.from) {
      addMessage(s, 'info', 'The Office window’s desks, upkeep and recommendations now come from a head of Facilities. Hire one from the Staff window, and give them a desk in a management office, and they are back. They also write to you on the 1st of each month about what the office needs.', undefined, undefined, 'penny');
    }
    return s;
  },
  // Brainstorms take days (0.25.0, #601): the day of a channel's last brainstorm becomes a finished one that ran on that day alone, so the month still counts from it.
  123: (old) => {
    const s = structuredClone(old) as any;
    for (const [id, day] of Object.entries(s.brainstorms ?? {})) {
      if (typeof day === 'number') s.brainstorms[id] = { from: day, until: day, shows: [], done: true };
    }
    return s;
  },
  // Pieces that hang on walls (0.25.0, #623): the production calendar, the research whiteboard and the campaign board leave the floor.
  // Each hangs on a free wall edge of the tile it stood on if it can, otherwise on the first free wall in its room, otherwise it goes to storage.
  124: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    for (const room of s.rooms ?? []) {
      for (const piece of (room.furniture ?? []).filter((f) => (['calendar', 'campaignBoard', 'researchBoard'] as string[]).includes(f.type))) {
        room.furniture = room.furniture.filter((f) => f !== piece);
        const turn = [0, 1, 2, 3].find((t) => placementError(s, room, piece.type, piece.x, piece.y, t) === null);
        const spot = turn !== undefined ? { x: piece.x, y: piece.y, turn } : placeAgain(s, room, piece);
        if (spot) {
          Object.assign(piece, spot);
          room.furniture.push(piece);
        } else {
          s.storage ??= [];
          s.storage.push(piece);
        }
      }
    }
    return s as unknown as Record<string, unknown>;
  },
  // Meetings are seen in the meeting room (0.25.0, #638): a meeting remembers the room it sat in. One held before has none, and the office puts it in the next free room.
  125: (old) => structuredClone(old) as Record<string, unknown>,
  // Ceiling microphones and speakers (0.25.0, #625): every TV studio needs ceiling microphones, cabled to the audio mixer of its control room, and a game that has
  // a studio gets the usual time to fit them. A review of an event that was held has no speakers to count: its score stays as it was.
  126: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.grace ??= {};
    const studios = (s.rooms ?? []).filter((r) => isTvStudio(r.type));
    if (studios.length > 0) {
      s.grace.ceilingMics = s.day + GRACE.days;
      addMessage(s, 'warning', `Every TV studio needs a ceiling microphone now (two in a soap, a sitcom, reality or an event hall), cabled to the audio mixer in its control room. Fit them before ${formatDate(s.grace.ceilingMics)}, or ${studios.length === 1 ? 'the studio stops' : 'the studios stop'} working. Audience seating also wants a speaker on the wall for every two blocks.`);
    }
    for (const event of s.ownEvents ?? []) if (event.review) event.review.needs.speakers ??= { have: 0, need: 0 };
    return s as unknown as Record<string, unknown>;
  },
  // Jingles for one show (0.25.0, #582): no show has had any yet.
  127: (old) => {
    const s = structuredClone(old) as any;
    for (const show of s.shows ?? []) show.jingleOn = null;
    return s;
  },
  // Commercials for sponsors (0.25.0, #584): nobody has asked yet, and every engineer's switch starts off.
  128: (old) => {
    const s = structuredClone(old) as any;
    s.commercialRequests = [];
    return s;
  },
  // Security cameras (0.25.0, #627): a guard watches up to four cameras, and a game that has a security desk gets the usual time to hang them.
  129: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.grace ??= {};
    if ((s.rooms ?? []).some((r) => (r.furniture ?? []).some((f) => f.type === 'securityDesk'))) {
      s.grace.securityCameras = s.day + GRACE.days;
      addMessage(s, 'warning', `A guard needs cameras now: each keeps one famous host safe, and a guard watches up to four. Hang them in any room, wire them to the security room in Cables (through a switch board if it is more than 15 tiles away). Do it before ${formatDate(s.grace.securityCameras)}, or the guards stop keeping the fans away.`);
    }
    return s as unknown as Record<string, unknown>;
  },
  // Switch boards (0.25.0, #631): a mixer or radio studio more than 15 tiles from master control, or on another floor, goes to a switch board. A game that has such a line gets the usual time to build one, with its direct lines still working.
  130: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.grace ??= {};
    s.wires ??= [];
    const far = cablePlan(s).far;
    if (far.length > 0) {
      s.grace.switchBoards = s.day + GRACE.days;
      addMessage(s, 'warning', `A mixer or radio studio that is more than 15 tiles from master control, or on another floor, goes to a switch board now: a small room within 15 tiles on its own floor, with one cable on to master control. Build one and draw the cables before ${formatDate(s.grace.switchBoards)}, or ${far.length === 1 ? 'that studio goes' : 'those studios go'} quiet.`);
    }
    return s as unknown as Record<string, unknown>;
  },
  // Wired cameras and walls of monitors (0.25.0, #633): a camera counts only when it is wired to the security room, which shows four to a wall. A game from the build before has no time yet to do it, if it has a security desk. Nothing about the shape of the save changes.
  131: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.grace ??= {};
    if (!inGrace(s, 'securityCameras') && (s.rooms ?? []).some((r) => (r.furniture ?? []).some((f) => f.type === 'securityDesk'))) {
      s.grace.securityCameras = s.day + GRACE.days;
      addMessage(s, 'warning', `A guard's cameras are wired to the security room now. Wire them in Cables before ${formatDate(s.grace.securityCameras)}, or the guards stop keeping the fans away.`);
    }
    return s as unknown as Record<string, unknown>;
  },
  // Servers (0.25.0, #634): from the PC era every channel needs a server rack drawn to master control, and every 15 PCs share one. A game that has the research has no time yet to do it. Nothing about the shape of the save changes.
  132: (old) => {
    const s = structuredClone(old) as unknown as GameState;
    s.grace ??= {};
    if (!inGrace(s, 'servers') && (s.techs ?? []).includes('personalComputer')) {
      s.grace.servers = s.day + GRACE.days;
      addMessage(s, 'warning', serversWarning(s.grace.servers));
    }
    return s as unknown as Record<string, unknown>;
  },
  // Robberies (0.25.0, #609): the insurer's payments get a line of their own in the books.
  133: (old) => {
    const s = structuredClone(old) as any;
    s.ledger.insurance ??= 0;
    for (const report of s.monthlyReports ?? []) report.insurance ??= 0;
    return s;
  },
  // The psychologist's room (0.25.0, #613): a psychologist works in a room of their own, with a couch, and sees someone bored each day. A company at level 6 or higher has it unlocked;
  // a game that has a psychologist gets the usual time to build the room, with the psychologist at a workstation meanwhile. Nobody has visited yet: `visitedOn` is missing.
  134: (old) => {
    const s = structuredClone(old) as any;
    s.unlocked ??= [];
    if (levelOf(s.xp ?? 0) >= UNLOCKS.psychologistRoom.level && !s.unlocked.includes('psychologistRoom')) s.unlocked.push('psychologistRoom');
    if ((s.employees ?? []).some((e: { role: string }) => e.role === 'psychologist')) {
      s.grace ??= {};
      s.grace.psychologistRoom = s.day + GRACE.days;
      addMessage(s, 'warning', `A psychologist works in a room of their own now, with a couch and an armchair. Build one before ${formatDate(s.grace.psychologistRoom)}, or they stop working.`, undefined, 'staff');
    }
    return s;
  },
  // Your own delivery van and clerk tasks (0.25.0, #611): no van yet; every clerk works on everything, as before (`clerkTask` null).
  135: (old) => {
    const s = structuredClone(old) as any;
    s.deliveryVan ??= null;
    for (const e of s.employees ?? []) if (e.role === 'clerk') e.clerkTask ??= null;
    return s;
  },
  // The yearly office party (0.25.0, #615): none held yet.
  136: (old) => {
    const s = structuredClone(old) as any;
    s.officeParty ??= null;
    return s;
  },
  // The executive course (0.25.0, #647): no manager has been on one yet, so `executiveOn` stays missing on everyone.
  137: (old) => structuredClone(old),
  // The sales report (0.25.0, #603): the sales news of a month, kept for the head of Sales's report on the 1st. An older game has none yet.
  138: (old) => {
    const s = structuredClone(old) as any;
    s.salesLog = { entries: [], units: {} };
    return s;
  },
  // Market research (0.25.0, #666): every researcher works on points, as before; none has been done yet, and old reports keep no detail.
  139: (old) => {
    const s = structuredClone(old) as any;
    s.marketResearch ??= 0;
    for (const e of s.employees ?? []) if (e.role === 'researcher') e.researchTask ??= null;
    return s;
  },
  // Private dressing rooms (0.25.0, #672): a dressing room is for everyone until it is set for one host (`hostId`, missing on every room).
  140: (old) => structuredClone(old),
  // A manager's own parking space (0.25.0, #673): `Employee.parkingBay`, the id of a bay of the car park; missing on everyone.
  141: (old) => structuredClone(old),
  // The executive helicopter (0.25.0, #674): the company owns none yet.
  142: (old) => {
    const s = structuredClone(old) as any;
    s.executiveHelicopter ??= null;
    return s;
  },
  // Film studios (0.25.0, #683): no contracts yet; films and documentaries already in the library keep their airings until they run out.
  143: (old) => {
    const s = structuredClone(old) as any;
    s.studioDeals ??= [];
    return s;
  },
  // Studio titles come by van (0.25.0, #685): none on their way in an older save.
  144: (old) => {
    const s = structuredClone(old) as any;
    if (s.merch?.deliveries) s.merch.deliveries.titles ??= [];
    return s;
  },
  // Production companies (0.25.0, #693): their series are drawn from the seed, none is under a season deal; series and cartoons in a library keep their airings.
  145: (old) => {
    const s = structuredClone(old) as any;
    s.series ??= createSeries(s.seed ?? 0);
    s.seasonDeals ??= [];
    return s;
  },
  // Ordering seasons and custom shows (0.25.0, #695): nothing is in production; the series that start stopped are marked from the seed.
  146: (old) => {
    const s = structuredClone(old) as any;
    s.productionOrders ??= [];
    if (Array.isArray(s.series)) {
      markStopped(s.series, s.seed ?? 0);
      // A series under a deal is on the air, not stopped.
      for (const x of s.series) if ((s.seasonDeals ?? []).some((d: any) => d.seriesId === x.id)) delete x.stopped;
    }
    return s;
  },
  // Companies come and go (0.25.0, #696): the fifteen of the start, all open, are in the save; series, deals and orders keep their ids.
  147: (old) => {
    const s = structuredClone(old) as any;
    s.companies ??= PRODUCTION_COMPANIES.map((c) => structuredClone(c));
    return s;
  },
  // Channel managers renew licences and sign deals again (0.25.0, #679): both switches off, nothing ended.
  148: (old) => {
    const s = structuredClone(old) as any;
    s.automation = { ...s.automation, licenses: false, contentDeals: false, ended: [] };
    return s;
  },
  // Journalists (0.25.0, #700): news, sports and talk shows are staffed by journalists, not producers. A producer on one of them becomes a journalist,
  // with the beat of the first such show; grade, skill and pay stay. If they were on a show without a beat too, they leave it. The beats are frozen here.
  149: (old) => {
    const s = structuredClone(old) as any;
    const beats: Record<string, string> = { news: 'news', tvNews: 'news', sportsCommentary: 'sport', tvSports: 'sport', talk: 'entertainment', talkShow: 'entertainment' };
    for (const employee of s.employees ?? []) {
      if (employee.role !== 'production') continue;
      const first = (s.shows ?? []).find((show: any) => beats[show.genre] && (show.staffIds ?? []).includes(employee.id));
      if (!first) continue;
      employee.role = 'journalist';
      employee.beat = beats[first.genre];
      for (const show of s.shows) if (!beats[show.genre]) show.staffIds = (show.staffIds ?? []).filter((id: string) => id !== employee.id);
    }
    return s;
  },
  // Beat experience (0.25.0, #702): `Employee.beatXp`, the days on each beat; missing on everyone, so every junior starts at the base fit.
  150: (old) => structuredClone(old),
  // Investigative reports (0.25.0, #703): `GameState.investigations`.
  151: (old) => {
    const s = structuredClone(old) as any;
    s.investigations ??= [];
    return s;
  },
  // Segments (0.25.0, #717): a news, talk or sports show gets its genre's default segments, with its staff spread over them in turn (each segment one
  // journalist when there are enough, and a journalist on several when there are fewer). The weather and the traffic report stay on (missing). Frozen here.
  152: (old) => {
    const s = structuredClone(old) as any;
    const defaults: Record<string, string[]> = {
      news: ['politics', 'economy', 'crime', 'investigative'],
      tvNews: ['politics', 'economy', 'crime', 'investigative'],
      talk: ['entertainment', 'culture'],
      talkShow: ['entertainment', 'culture'],
      sportsCommentary: ['sports'],
      tvSports: ['sports'],
    };
    for (const show of s.shows ?? []) {
      const genres = defaults[show.genre];
      if (!genres || show.segments) continue;
      const staff: string[] = show.staffIds ?? [];
      show.segments = genres.map((genre) => ({ genre, journalistIds: [] as string[] }));
      staff.forEach((id, i) => show.segments[i % genres.length].journalistIds.push(id));
      if (staff.length > 0 && staff.length < genres.length) show.segments.forEach((seg: any, i: number) => { if (seg.journalistIds.length === 0) seg.journalistIds.push(staff[i % staff.length]); });
    }
    return s;
  },
  // Breaking news as a race (0.25.0, #620): a running story gets its genre (from its spec; the calendar's own by id), no progress, no journalists and no
  // rival days (no rival takes part in a story that began before). A break-in on one channel becomes a break on that channel, with the lift it had. Frozen here.
  153: (old) => {
    const s = structuredClone(old) as any;
    const genres: Record<string, string> = { snap: 'politics', polling: 'politics', sports: 'sports', ...Object.fromEntries(BREAKING_STORIES.map((b) => [b.id, b.genre])) };
    for (const story of s.breakingNews?.stories ?? []) {
      story.genre ??= genres[story.id] ?? 'politics';
      story.progress ??= 0;
      story.journalistIds ??= [];
      story.rivalsOn ??= {};
    }
    for (const breakIn of s.breakingNews?.breakIns ?? []) {
      if (breakIn.channelIds) continue;
      breakIn.channelIds = [breakIn.channelId];
      delete breakIn.channelId;
      breakIn.lift ??= breakIn.major ? 1.3 : 1.1;
      breakIn.scale ??= 1;
    }
    return s;
  },
  // Reports as documentaries and podcasts (0.25.0, #621): `GameState.publishedReports`; `Investigation.publish` is optional.
  154: (old) => {
    const s = structuredClone(old) as any;
    s.publishedReports ??= [];
    return s;
  },
  // Logos get a font (0.25.0, #735): every logo, the player's and the rivals', keeps the display font it was drawn in.
  155: (old) => {
    const s = structuredClone(old) as any;
    for (const channel of s.channels ?? []) if (channel.logo) channel.logo.font ??= 'display';
    for (const rival of s.rivals ?? []) {
      for (const channel of rival.channels ?? []) if (channel.logo) channel.logo.font ??= 'display';
      if (rival.logo) rival.logo.font ??= 'display';
    }
    return s;
  },
  // Break by itself (0.25.1, #757): `BreakingNews.autoBreak`, `BreakingStory.autoNoted` and `BreakIn.auto` are optional and missing on old saves (the switch is off).
  156: (old) => structuredClone(old),
  // "Something's come up" (0.26.0, #774): no dilemma has come, none waits, and no lift or free licence is running.
  157: (old) => {
    const s = structuredClone(old) as any;
    s.dilemma ??= null;
    s.dilemmaLog ??= [];
    s.audienceEffects ??= [];
    s.freeLicences ??= 0;
    return s;
  },
  // No camera monitors (0.26.0, #799): the security desk's own monitors show the cameras. The pieces, in a room or in storage, are bought back at their full price (€2,500 each; the piece is gone from the game, so the price is written here).
  158: (old) => {
    const s = structuredClone(old) as any;
    let gone = 0;
    for (const room of s.rooms ?? []) {
      const before = (room.furniture ?? []).length;
      room.furniture = (room.furniture ?? []).filter((f: { type: string }) => f.type !== 'securityMonitors');
      gone += before - room.furniture.length;
    }
    const stored = (s.storage ?? []).length;
    s.storage = (s.storage ?? []).filter((f: { type: string }) => f.type !== 'securityMonitors');
    gone += stored - s.storage.length;
    if (gone > 0) {
      const refund = gone * 2_500;
      s.money += refund;
      if (s.ledger) s.ledger.purchases -= refund;
      addMessage(s, 'warning', `The camera monitors are gone: a guard watches the cameras on the security desk now. Yours were bought back at their full price, €${refund.toLocaleString('en-IE')}.`);
    }
    return s;
  },
  // An office set for one department (0.26.0, #796): `RentedRoom.onlyDepartment` is optional and missing on old rooms (the room is for everyone).
  159: (old) => structuredClone(old),
  // Fewer e-mails (0.26.0, #783): `Message.notice` is optional. Old plain news (info or good, about no window) becomes a read notice; the rest stays an e-mail.
  160: (old) => {
    const s = structuredClone(old) as any;
    for (const m of s.messages ?? []) {
      if ((m.kind === 'info' || m.kind === 'good') && m.about === undefined) {
        m.notice = true;
        m.read = true;
      }
    }
    return s;
  },
  // Event packs (0.26.0, #782): `modEvents` is the game's copy of its packs; an old game has none.
  161: (old) => {
    const s = structuredClone(old) as any;
    s.modEvents ??= { packs: [], stories: [], dilemmas: [] };
    return s;
  },
};

/** Where a piece of furniture goes in a room it is put down in again, in the turn it had if it fits that way, from the wall across from the door; null if it fits nowhere. */
function placeAgain(s: GameState, room: RentedRoom, piece: Furniture): { x: number; y: number; turn: number } | null {
  const rows = [...Array(room.h).keys()];
  const columns = [...Array(room.w).keys()];
  if (room.door.z === room.y) rows.reverse();
  if (room.door.x === room.x) columns.reverse();
  for (const turn of new Set([piece.turn, 0, 1, 2, 3])) {
    for (const y of rows) for (const x of columns) if (placementError(s, room, piece.type, x, y, turn) === null) return { x, y, turn };
  }
  return null;
}

/**
 * The desks beyond the first in a room that holds one (0.16.0) are sold back
 * at their full price (#110; first it was what they were worth). The desk a channel manager has as their own is
 * kept before anyone else's, then any desk that is someone's own, then the
 * first; whoever had a desk that went looks for a free one.
 */
function sellExtraDesks(s: GameState): void {
  let refund = 0;
  const kinds = new Set<RoomType>();
  for (const room of s.rooms) {
    const type = room.type ? ONE_DESK_ROOMS[room.type] : undefined;
    if (!type) continue;
    const desks = room.furniture.filter((f) => f.type === type);
    if (desks.length <= 1) continue;
    const ownerOf = (id: string) => s.employees.find((e) => e.desk === id);
    const keep = desks.find((d) => ownerOf(d.id)?.role === 'channelManager') ?? desks.find((d) => ownerOf(d.id)) ?? desks[0]!;
    for (const desk of desks.filter((d) => d !== keep)) {
      refund += itemValue(desk);
      for (const e of s.employees) if (e.desk === desk.id) e.desk = null;
    }
    room.furniture = room.furniture.filter((f) => f.type !== type || f === keep);
    kinds.add(room.type!);
  }
  if (kinds.size === 0) return;
  s.money += refund;
  s.ledger.purchases -= refund;
  const rooms = [...kinds].map((k) => inText(ROOM_TYPE_NAMES[k])).join(', ');
  addMessage(s, 'danger', `One desk to a room now: every manager, video editor and audio engineer works in a room of their own. The extra desks in your ${rooms} were bought back at their full price, €${Math.round(refund).toLocaleString('en-IE')}. Whoever lost their desk needs a room of their own: a channel whose manager has no desk is off the air.`, undefined, 'staff');
}

/** What became of the production studio in 0.14.0: a studio for each of the shows that were made in it, with the decor it now needs. */
const NEW_STUDIOS: readonly { genre: GenreId; type: RoomType; name: string; decor: readonly FurnitureType[] }[] = [
  { genre: 'sitcom', type: 'tvSitcomStudio', name: 'TV sitcom studio', decor: ['sitcomSet'] },
  { genre: 'kids', type: 'tvKidsStudio', name: 'TV kids’ studio', decor: ['kidsSet'] },
  { genre: 'reality', type: 'tvRealityStudio', name: 'TV reality studio', decor: ['realitySet', 'confessionBooth'] },
];

/**
 * A production studio from before 0.14.0 becomes the studio of the kind most of
 * its shows are (a sitcom studio if it made none), and gets the decor of that
 * kind for free, where it fits: it was bought as a studio that needed none.
 * The shows of the other kinds made there need a studio of their own.
 */
function fromProductionStudio(s: GameState, room: RentedRoom): void {
  const made = s.shows.filter((show) => show.studioId === room.roomId);
  const kind = [...NEW_STUDIOS].sort((a, b) => made.filter((m) => m.genre === b.genre).length - made.filter((m) => m.genre === a.genre).length)[0]!;
  const named = /^TV production studio( \d+)?$/.test(room.name);
  room.type = kind.type;
  if (named) for (let n = 1; ; n++) if (!s.rooms.some((r) => r.name === `${kind.name} ${n}`)) { room.name = `${kind.name} ${n}`; break; }
  for (const show of made.filter((m) => m.genre !== kind.genre)) {
    show.studioId = null;
    const other = NEW_STUDIOS.find((k) => k.genre === show.genre);
    addMessage(s, 'warning', `“${show.name}” needs a ${other?.name ?? 'studio of its own'} now: ${room.name} is for ${getGenre(kind.genre).name.toLowerCase()}s. Build one, or it stays off the air.`);
  }
  const placed: string[] = [];
  for (const type of kind.decor) {
    const spot = findFreeSpot(s, room, type);
    if (!spot) {
      addMessage(s, 'warning', `${room.name} needs a ${furnitureSpec(type).name.toLowerCase()}, and there was no room for one: make room and buy it in the furniture catalog.`);
      continue;
    }
    room.furniture.push({ id: newId(s, 'f'), type, ...spot, turn: 0, tier: 1, condition: 100, boughtOn: s.day });
    placed.push(furnitureSpec(type).name.toLowerCase());
  }
  if (placed.length > 0) addMessage(s, 'good', `${room.name} was a production studio. It got a ${placed.join(' and a ')} for free: the studio of each kind of show has a decor of its own now.`);
}

/** The shows that got a studio of their own kind in step 25, with the names of the kinds as they were then: frozen with the step. */
const OWN_STUDIOS = [
  { genre: 'gameShow', decor: 'gameShowSet', was: { type: 'tvTalkStudio', name: 'TV talk show studio' }, now: { type: 'tvGameStudio', name: 'TV game show studio' } },
  { genre: 'soap', decor: 'soapSet', was: { type: 'tvProductionStudio', name: 'TV production studio' }, now: { type: 'tvSoapStudio', name: 'TV soap opera studio' } },
] as const;

/** The age in days at which a piece is worth half its price, as the game counted when pieces first got an age. */
const AGE_AT_HALF_PRICE = 920;

/** The first place in a room where a piece fits, row by row: how the older migrations put furniture down. */
function firstFit(room: RentedRoom, type: FurnitureType): { x: number; y: number } | null {
  for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) if (fitError(room, type, x, y, 0, undefined, false) === null) return { x, y };
  return null;
}

/** Phase 2 saves → Phase 3. Skips saves that already have TV fields (from migration 1). */
function migrateToPhase3(old: Record<string, unknown>): Record<string, unknown> {
  const s = structuredClone(old) as any;
  if (s.licensesIssued) return s;
  const rng = new Rng(s.rngState);
  s.viewers = 0;
  s.auctions = [];
  s.library = [];
  s.sportsRights = [];
  s.ledger = { ...emptyLedger(), ...s.ledger };
  s.offers = s.offers.map((o: object) => ({ medium: 'radio', ...o }));
  s.contracts = s.contracts.map((c: object) => ({ medium: 'radio', ...c }));
  s.weeklyReports = s.weeklyReports.map((r: { channels: object[] }) => ({
    ...r,
    channels: r.channels.map((c) => ({ medium: 'radio', ...c })),
  }));
  s.lastDay = null;
  s.week = [];

  const publicBroadcaster = s.rivals.find((r: { personality: string }) => r.personality === 'highbrow');
  if (publicBroadcaster && !publicBroadcaster.channels.some((c: { medium: string }) => c.medium === 'tv')) {
    const spec = PERSONALITIES.highbrow;
    const owner = { ...publicBroadcaster, logo: publicBroadcaster.channels[0].logo };
    publicBroadcaster.channels.push(generateRivalChannel(s, rng, owner, spec.tv, 'tv', spec.regions));
  }
  // Licenses that exist today were issued before TV arrived; only later ones are auctioned.
  s.licensesIssued = initialIssued(s.day);
  s.market = { titles: [], rights: [] };
  refreshMarket(s, rng);
  s.rngState = rng.state;
  return s;
}

/** Phase 1 saves → Phase 2. Old saves are untyped, hence the loose types here. */
function migrateToPhase2(old: Record<string, unknown>): Record<string, unknown> {
  const s = structuredClone(old) as any;
  if (s.offers) return s;
  const rng = new Rng(s.rngState);

  s.employees = s.employees.map((e: object) => ({ department: null, xp: 0, level: 1, ...e }));
  s.candidates = s.candidates.map((c: object) => ({ department: null, ...c }));
  // Phase 1 licenses cost €20,000; one bought but never given to a channel is refunded.
  for (const license of s.licenses.filter((l: { channelId: string | null }) => l.channelId === null)) {
    s.money += 20_000;
    s.licenses = s.licenses.filter((l: object) => l !== license);
  }
  s.licenses = s.licenses.map((l: object) => ({ price: 20_000, ...l }));
  s.ledger = { ...emptyLedger(), ...s.ledger };
  s.offers = [];
  s.contracts = [];
  s.campaigns = [];
  s.promotion = {};
  s.loan = null;
  s.floorsUnlocked = 1;

  // The Phase 1 rival becomes the youth station; the other three personalities join.
  for (const rival of s.rivals) rival.personality ??= 'youth';
  s.rivals = [...s.rivals, ...generateRivals(s, rng, ['news', 'cheap', 'highbrow'])];
  const rivalId: string | undefined = s.rivals[0]?.id;
  s.weeklyReports = s.weeklyReports.map((r: { channels: { isPlayer: boolean }[] }) => ({
    ...r,
    channels: r.channels.map((c) => ({ ownerId: c.isPlayer ? PLAYER : rivalId, ...c })),
  }));
  // Daily results are rebuilt by the next broadcast.
  s.lastDay = null;
  s.week = [];
  s.rngState = rng.state;
  return s;
}

export function toSaveFile(state: GameState, savedAt: number): SaveFile {
  // A copy of a mod piece that no room and no storage uses any more is not worth keeping.
  const used = new Set([...state.rooms.flatMap((r) => r.furniture), ...state.storage].map((f) => f.type));
  const kept = Object.entries(state.modFurniture ?? {}).filter(([id]) => used.has(`mod:${id}`));
  if (kept.length === Object.keys(state.modFurniture ?? {}).length) return { version: SAVE_VERSION, savedAt, state };
  return { version: SAVE_VERSION, savedAt, state: { ...state, modFurniture: Object.fromEntries(kept) } };
}

export class SaveError extends Error {}

/** Validates and migrates an untrusted save (e.g. read from IndexedDB). */
export function fromSaveFile(data: unknown): SaveFile {
  if (!isRecord(data) || typeof data.version !== 'number' || typeof data.savedAt !== 'number' || !isRecord(data.state)) {
    throw new SaveError('Not a Broadcast Empire save file.');
  }
  if (data.version > SAVE_VERSION) {
    throw new SaveError(`This save is from a newer version of the game (v${data.version}).`);
  }

  let state = data.state;
  for (let v = data.version; v < SAVE_VERSION; v++) {
    const migrate = MIGRATIONS[v];
    if (!migrate) throw new SaveError(`No migration from save version ${v}.`);
    state = migrate(state);
  }

  if (!isGameState(state)) throw new SaveError('Save file is corrupted.');
  // The game's copy of its event packs goes through the checker, as mod furniture does (0.26.0, #782).
  const packs = checkModEvents(state.modEvents);
  if (!packs.ok) throw new SaveError(`This save holds an event pack that can’t be used: ${packs.reason}`);
  return { version: SAVE_VERSION, savedAt: data.savedAt, state };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const NUMBER_FIELDS = [
  'day', 'seed', 'rngState', 'nextId', 'money', 'dividendsPaid', 'prestige', 'listeners', 'viewers', 'researchPoints', 'reputation', 'nextMessageId', 'negativeMonths',
  'floorsUnlocked', 'xp', 'level', 'decadeReached',
] as const;
const ARRAY_FIELDS = [
  'rooms', 'employees', 'candidates', 'licenses', 'channels', 'shows', 'rivals', 'week', 'weeklyReports', 'monthlyReports', 'messages',
  'offers', 'contracts', 'makegoods', 'campaigns', 'auctions', 'library', 'sportsRights', 'techs', 'rightsAuctions', 'eventRights', 'poachOffers', 'headlines', 'milestones', 'licenseBars', 'lawsuits', 'complaints', 'flexWorkers', 'staffLog',
] as const;

const GUIDE_STAGES: readonly Guide['stage'][] = ['welcome', 'offer', 'on', 'off'];

/** A shallow shape check; enough to catch saves that are corrupted or from another app. */
function isGameState(value: Record<string, unknown>): value is Record<string, unknown> & GameState {
  return (
    NUMBER_FIELDS.every((key) => typeof value[key] === 'number' && Number.isFinite(value[key])) &&
    ARRAY_FIELDS.every((key) => Array.isArray(value[key])) &&
    isRecord(value.ledger) &&
    isRecord(value.modFurniture) &&
    isRecord(value.promotion) &&
    isRecord(value.relations) &&
    isRecord(value.licensesIssued) &&
    isRecord(value.market) &&
    isRecord(value.politics) &&
    typeof value.politics.nextElection === 'number' &&
    Array.isArray(value.politics.history) &&
    isRecord(value.awards) &&
    Array.isArray(value.awards.past) &&
    Array.isArray(value.awards.raises) &&
    typeof value.difficulty === 'string' &&
    typeof value.playerName === 'string' &&
    isLook(value.look) &&
    typeof value.companyName === 'string' &&
    ACTIVE_REGIONS.includes(value.headquarters as RegionId) &&
    typeof value.building === 'string' &&
    (value.building === 'map' ? isRecord(value.customMap) : value.building in BUILDINGS && value.customMap === null) &&
    typeof value.bailedOut === 'boolean' &&
    typeof value.bankrupt === 'boolean' &&
    isRecord(value.guide) &&
    GUIDE_STAGES.includes(value.guide.stage as Guide['stage']) &&
    Array.isArray(value.guide.seen) &&
    typeof value.guide.quiet === 'number'
  );
}
