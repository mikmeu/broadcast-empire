// Simple automated players for the headless balance check (scripts/simulate.ts)
// and the acceptance tests.

import { ACTIVE_REGIONS, ADS, BARE, BOREDOM, BREAKING, CALLS, CONTENT, COOKS, DAYS_PER_YEAR, EVENTS, EXEC_HELICOPTER, FILM_STUDIOS, HELICOPTER, HOST_CONTRACTS, INVESTIGATIONS, LOAN, MAX_PLAYER_CHANNELS, MERCH, MERCH_GROUPS, MERCH_KINDS, NEWS_VAN, OFF_SPECIALTY_SKILL, OWN_EVENTS, POST, PRODUCTION, RECORDS, REVAMP_COST, SEASON, SECURITY, SEGMENTS, SERVERS, TAKEOVER, TALENT, THIRD_TV, TRANSMITTER, WEATHER, WHOLE_TAKEOVER, type MerchGroup, type MerchKind, type OwnEventKind } from '../config/balance';
import { ACTS, FORMATS, STORY_GENRES, getGenre, getStoryGenre, hasFormat, hasHost, hasSwappableSegments, isJournalistShow, lawsuitSource, type Beat, type GenreId, type Segment, type StoryGenre } from '../config/genres';
import { RECEPTION, ROOM_SIZES, SEATS_PER_MEETING_TABLE, TITLES_PER_SHELF, furnitureSpec, type RoomType } from '../config/office';
import { AUDIENCES, SLOTS, type RegionId } from '../config/world';
import {
  acceptOffer,
  assignVan,
  buildRoom,
  buyLicense,
  takeOverLicense,
  upgradeTransmitter,
  takeOverRival,
  closeChannel,
  buyBoxes,
  deleteItem,
  createItem,
  placeItem,
  buyNewsVan,
  buyExecHelicopter,
  buyHelicopter,
  sellExecHelicopter,
  sellHelicopter,
  buyRecords,
  buyRights,
  buyTitle,
  placeRightsBid,
  rightsPrice,
  createChannel,
  createShow,
  deleteShow,
  fire,
  grantRaise,
  renewContract,
  endContract,
  giveParkingBay,
  hire,
  hireTemp,
  poachHost,
  callBrainstorm,
  throwParty,
  setBackupHost,
  hireFlexWorker,
  letFlexWorkerGo,
  updateShow,
  matchPoachOffer,
  setRoomHost,
  openStreaming,
  sendOnTraining,
  sendToTalentProgramme,
  promote,
  promoteGrade,
  coachHost,
  placeBid,
  setStreamingPrice,
  research,
  openDecade,
  upgradeCost,
  upgradeEquipment,
  revampShow,
  rewriteShow,
  swapSegments,
  swapGain,
  nextSwap,
  scheduleShow,
  settleCase,
  sueRival,
  planEvent,
  bookThemeWeek,
  setChannelManager,
  setMonthlyChannelMeeting,
  setMonthlyMeeting,
  setChannelEngineer,
  setCommercials,
  startJinglePack,
  startTvJingle,
  setSalesJob,
  startCampaign,
  openSocialAccount,
  setShowTone,
  setAdMinutes,
  assignToStory,
  breakIn,
  seatTeams,
  answerDilemma,
  type ActionResult,
} from './actions';
import { contractsToRenew, showsLeft } from './hostContracts';
import { roomAdvice } from './roomAdvice';
import { beatFit, bestSlotOf, callInSlots, channelRegions, channelSpecialization, hasCapacity, hostSkill, lacksSenior, segmentFit, showLimit, showLoad, showQuality } from './broadcast';
import { slotAudience } from './insight';
import { campaignStart } from './politics';
import { eventRightsHolder, nextSportsEvent } from './events';
import { isLicensed } from './content';
import { FILM_STUDIO_LIST, type StudioGenre } from '../config/filmStudios';
import { dealBlocker, playerDeals, proposeDeal, studiosFor, titleOptions } from './filmStudios';
import { playerSeasons, proposeSeason, seasonBlocker } from './productions';
import { signStudio } from './commands/filmStudios';
import { signSeason } from './commands/productions';
import { takesVotes, votesWanted, votingOpen } from './calls';
import { buyOut, letStudio, sellShow } from './commands/deals';
import { buyOutCost, buyersFor, estimateSale, letBlocker, saleBlocker, salesAtDesk } from './deals';
import { shiftOf, vanBlocker } from './newsVans';
import { canHire, isUnlocked, tvChannelsOnAir } from './unlocks';
import { weatherStudioOf } from './weather';
import { execHelicopterBlocker, hasRushNews, helicopterBlocker, wantsExecHelicopter } from './helicopter';
import { hasGoodsOnTheWay, onTheWay } from './deliveries';
import { demandFor, kindBlocker, kindsOfShow, ordersBlocker, roomLeft, seasonsAired, sellsMerchandise, shelfPieces, shopHolds } from './merchandise';
import { createBlocker, findItem } from './commands/merch';
import { adAppeal, adLimit, unsoldShare } from './adMinutes';
import { breakInBlocker } from './breakingNewsBooking';
import { investigationOf } from './investigations';
import { startInvestigation } from './commands/investigations';
import { isNewsGenre, leadStory } from './breakingNews';
import { freeMarketer, freeMarketers } from './marketing';
import { isSenior, meetsGrade, salesJobFactor, seniorityBlocker, wantedSeniority } from './grades';
import { onAirtime, onOrders, onTill, promotionBlocker, talentCost, trainingBlocker, trainingCost, workshops } from './staff';
import { mondayOf } from './themeWeeks';
import { themeWeekCost } from './themeWeekBooking';
import { airingsByGenre, hasPostRoom, hasRecords, hasServerRack, libraryCapacity, libraryUsed, playsRecords } from './content';
import { isFirstOfMonth, toCalendarDate } from './calendar';
import { sameSlot, standInFor } from './backup';
import { freeFlexWorkers } from './life';
import { jingleBlocker, tvJingleBlocker } from './jingles';
import { brainstormBlocker, brainstormCost, brainstormShows } from './morale';
import { partyBlocker, partyRooms, planParty } from './party';
import { poachCooldown, poachTargets } from './poaching';
import { dividendReserve, loanPayment, maxLoan } from './economy';
import { repayLoan, takeLoan } from './commands/money';
import { addMissingEquipment, autoPlaceFurniture, withSwitchRooms } from './fixtures';
import { EVENT_SIZE } from '../config/venues';
import { eventHosts, eventKindsFor, eventTeam, firstEventDay, ownEventBlocker, ownEventCost } from './ownEvents';
import { TECHS, type TechId } from '../config/tech';
import { decadeBlocker, nextDecade, outdatedItems, researchBlocker } from './tech';
import { freeLicenses, licensePrice, playerLicenseMonthly, playerLicensePrice, safeRenewalBid } from './licenses';
import { transmitterBlocker, transmitterGain, transmitterPrice } from './transmitters';
import { channelRegionRevenue, keptRegions, takeoversForSale, takeoverTerms, weakestRival, wholeTakeoverTerms } from './takeovers';
import { demandsOf } from './demands';
import { buildingOf, ownDesk, deskOf, deskRoomOf, employeesWithDesk, findFreeSpot, missingFurniture, needsDesk, wearsOut } from './office';
import { licensedChannels, masterControlRoom, withEveryCable } from './control';
import { pcList, rackList } from './servers';
import { candidatePlans, proposeBeside, proposeRoom, roomError } from './rooms';
import { lossChance, settlement, winChance } from './legal';
import { isCoached, unsafeHost } from './conduct';
import { showListeners, sponsorRefusal } from './sales';
import { fairPrice, onDemandTitles, roundPrice, serverRacks } from './streaming';
import { PLAYER, type Employee, type GameState, type Id, type MerchItem, type Person, type Role, type Show } from './state';
import { canteenCoverage, targets, upkeepLoad } from './upkeep';

import { TEAMS, TEAM_IDS, channelMembers, departmentMembers, isAway } from './teams';
import { population } from './world';
import { regionCostFactor } from './difficulty';

export type Bot = (state: GameState) => GameState;

function must(result: ActionResult): GameState & { lastId?: Id } {
  if (!result.ok) throw new Error(`Bot action failed: ${result.error}`);
  return Object.assign(result.state, { lastId: result.id });
}

/** For optional moves: keep the old state if the action fails. */
function attempt(state: GameState, action: (s: GameState) => ActionResult): GameState {
  const result = action(state);
  return result.ok ? result.state : state;
}

function hireBest(state: GameState, role: Role, count: number, prefer?: (p: Person) => number): GameState {
  const picks = state.candidates
    .filter((c) => c.role === role)
    .sort((a, b) => (prefer?.(b) ?? b.skill) - (prefer?.(a) ?? a.skill))
    .slice(0, count);
  return picks.reduce((s, p) => attempt(s, (x) => hire(x, p.id)), state);
}

/** The job that crews a show of a genre: journalists on news, sports and talk shows, production staff on the rest (#700). */
const crewRole = (genre: GenreId): Role => (isJournalistShow(getGenre(genre)) ? 'journalist' : 'production');

/** How much someone is worth on shows of these genres: their skill, weighed by their beat for a journalist. The best fit of the genres counts. */
const crewValue = (genres: readonly GenreId[]) => (p: Person) => p.skill * Math.max(0, ...genres.map((g) => beatFit(p, getGenre(g).beat)));

/**
 * How many journalists and producers a station of a plan hires: the plan's `production` crew, shared by the shows' jobs (#700), so that the number
 * of hires stays what it was. Journalists cover two shows each, and at least as many as the widest show needs; a show left short is filled the next day.
 */
function crewCounts(station: StationPlan): { journalists: number; producers: number } {
  const reporting = station.plan.map((g) => getGenre(g)).filter((g) => g.kind !== 'licensed' && isJournalistShow(g));
  if (reporting.length === 0) return { journalists: 0, producers: station.production };
  const journalists = Math.max(...reporting.map((g) => g.requiredStaff), Math.ceil(reporting.reduce((n, g) => n + g.requiredStaff, 0) / 2));
  return { journalists, producers: Math.max(0, station.production - journalists) };
}

/**
 * Where a bot would build a room of a kind: the place the game proposes, of
 * the usual size for that kind, on the lowest floor that has one. A bot plans
 * its floors the way “Propose a place” does for a player: two rows of rooms
 * along the hall, filled from the stairs and the lifts.
 */
function placeFor(state: GameState, type: RoomType) {
  for (let floor = 1; floor <= state.floorsUnlocked; floor++) {
    const plan = proposeRoom(state, floor, type);
    if (plan) return plan;
  }
  return null;
}

/** A place for a room of a kind of the usual size as far from the stairs as it goes, the first floor first: in the north row, then in the south. */
function farPlaceFor(state: GameState, type: RoomType) {
  for (let floor = 1; floor <= state.floorsUnlocked; floor++) {
    for (const plan of candidatePlans(buildingOf(state), floor, ROOM_SIZES[type], { sideFirst: true, reverse: true })) {
      if (roomError(state, plan) === null) return plan;
    }
  }
  return null;
}

/** Builds a room of a kind where the bot would (see `placeFor`). The id of the room is `lastId`. */
function build(state: GameState, type: RoomType): GameState & { lastId?: Id } {
  const plan = placeFor(state, type);
  if (!plan) throw new Error(`Bot action failed: no floor has a place left for a ${type}.`);
  return must(buildRoom(state, { ...plan, type }));
}

/** Places desks (building rooms as needed) until everyone who works at one has one: manager's desks for the managers, writers' places for the writers, workstations for the rest. */
function ensureDesks(state: GameState): GameState {
  let s = state;
  for (const desk of ['managerDesk', 'writingDesk', 'workstation'] as const) {
    const workers = s.employees.filter((e) => needsDesk(e.role) && deskOf(e) === desk);
    if (workers.length === 0) continue;
    const roomType = deskRoomOf(workers[0]!);
    const placed = () => s.rooms.filter((r) => r.type === roomType).reduce((n, r) => n + r.furniture.filter((f) => f.type === desk).length, 0);
    const needed = () => s.employees.filter((e) => needsDesk(e.role) && deskOf(e) === desk).length - placed();
    while (needed() > 0) {
      const room = s.rooms.find((r) => r.type === roomType && findFreeSpot(s, r, desk));
      if (room) {
        s = must(autoPlaceFurniture(s, room.roomId, desk));
        continue;
      }
      if (!placeFor(s, roomType)) break;
      // A writers' room needs its story board before anyone can work in it.
      s = roomType === 'writersRoom' ? setUpStudio(s, roomType) : build(s, roomType);
    }
  }
  return s;
}

/**
 * Builds a studio, or another room with a checklist, and puts in it what the
 * checklist asks for. A TV studio gets its control room wall to wall with it
 * (0.16.0), with the control desk and the audio mixer in it. The id of the room is `lastId`.
 */
function setUpStudio(state: GameState, type: RoomType): GameState & { lastId?: Id } {
  const built = build(state, type);
  const roomId = built.lastId!;
  return Object.assign(must(addMissingEquipment(built, roomId)), { lastId: roomId });
}

/**
 * What every company needs before it goes on the air (0.16.0): a CEO's office
 * with its desk, and a desk at the reception. A bot puts its office at the far
 * end of the ground floor, out of the way of the rooms it builds from the stairs.
 */
function setUpHeadquarters(state: GameState): GameState {
  let s = state;
  if (!s.rooms.some((r) => r.type === 'ceoOffice')) {
    const plan = farPlaceFor(s, 'ceoOffice');
    if (!plan) throw new Error('Bot action failed: no place for a CEO’s office.');
    const built = must(buildRoom(s, { ...plan, type: 'ceoOffice' }));
    s = must(addMissingEquipment(built, built.lastId!));
  }
  if (!s.rooms.some((r) => r.roomId === RECEPTION.id && r.furniture.some((f) => f.type === 'receptionDesk'))) s = must(autoPlaceFurniture(s, RECEPTION.id, 'receptionDesk'));
  return s;
}

/**
 * The master control room every channel goes out through (0.16.0), with a
 * technician to work its desk. Like the CEO's office it goes at the far end of
 * the floor, out of the way of the rooms the bot builds from the stairs.
 */
function setUpMasterControl(state: GameState): GameState {
  let s = state;
  if (!masterControlRoom(s)) {
    const plan = farPlaceFor(s, 'masterControl');
    if (!plan) return s;
    const built = must(buildRoom(s, { ...plan, type: 'masterControl' }));
    s = must(addMissingEquipment(built, built.lastId!));
  }
  // Skill matters little at the desk: the cheapest will do, as Penny says.
  if (!s.employees.some((e) => e.role === 'technician')) s = hireBest(s, 'technician', 1, (p) => -p.salary);
  return s;
}

/** Slot indexes from most to fewest radio listeners: morning, afternoon, lunch, evening, late night. */
const SLOTS_BY_REACH = [0, 2, 1, 3, 4];

interface StationPlan {
  name: string;
  /** Genre per slot. */
  plan: readonly GenreId[];
  hosts: number;
  production: number;
  /** Writers, for the shows that are written (0.14.0). */
  writers?: number;
  region: (typeof ACTIVE_REGIONS)[number];
}

/**
 * Makes room in a library for `places` more (0.18.0): the post room the titles come through, a library if there is none, and shelving
 * until that much is free; another library when the last is full.
 */
function makeRoomInLibrary(state: GameState, places: number): GameState {
  // Both go in the first gap of the south row, so that the north row keeps room for a canteen.
  const setUpFar = (from: GameState, type: RoomType) => {
    let plan: ReturnType<typeof placeFor> = null;
    for (let floor = 1; floor <= from.floorsUnlocked && !plan; floor++) {
      plan = candidatePlans(buildingOf(from), floor, ROOM_SIZES[type], { sideFirst: true, highFirst: true }).find((candidate) => roomError(from, candidate) === null) ?? null;
    }
    plan ??= placeFor(from, type);
    if (!plan) throw new Error(`Bot action failed: no floor has a place left for a ${type}.`);
    const built = must(buildRoom(from, { ...plan, type }));
    return Object.assign(must(addMissingEquipment(built, built.lastId!)), { lastId: built.lastId! });
  };
  let s = state;
  if (!hasPostRoom(s) && !hasServerRack(s)) s = setUpFar(s, 'postRoom');
  while (libraryCapacity(s) - libraryUsed(s) < places) {
    const room = s.rooms.find((r) => r.type === 'library' && findFreeSpot(s, r, 'shelving'));
    if (room) {
      s = must(autoPlaceFurniture(s, room.roomId, 'shelving'));
      continue;
    }
    const library = setUpFar(s, 'library');
    s = must(autoPlaceFurniture(library, library.lastId!, 'shelving'));
  }
  return s;
}

/** Buys the record collections the shows of a station play, building the library for them first: there is no starter collection (0.18.0). */
function stockRecords(state: GameState, plan: readonly GenreId[]): GameState {
  let s = state;
  for (const genre of new Set(plan.filter((g) => playsRecords(g) && !hasRecords(s, g)))) {
    s = makeRoomInLibrary(s, RECORDS.libraryUnits);
    s = attempt(s, (x) => buyRecords(x, genre));
  }
  return s;
}

/** Creates a channel with its own channel manager, hosts, production staff and a full schedule. `studios` are the rooms its shows are made in, by kind. */
function setUpStation(state: GameState, station: StationPlan, studios: Partial<Record<RoomType, string>>, scheduleShows: boolean, medium: 'radio' | 'tv' = 'radio'): GameState {
  let s = must(createChannel(state, { name: station.name, logo: { shape: 'circle', color: '#6631d2', initials: 'BOT' }, medium }));
  const channelId = s.lastId!;
  s = must(buyLicense(s, channelId, station.region));
  return staffStation(s, channelId, station, studios, scheduleShows, medium);
}

/** Gives a channel that holds its first licence its manager, hosts, production staff and schedule (the rest of `setUpStation`). */
function staffStation(state: GameState, channelId: Id, station: StationPlan, studios: Partial<Record<RoomType, string>>, scheduleShows: boolean, medium: 'radio' | 'tv'): GameState {
  let s: GameState & { lastId?: Id } = state;
  // A host's skill counts in full only in their specialties.
  const hostValue = (p: Person) => p.skill * (p.specialties.some((g) => station.plan.includes(g)) ? 1 : OFF_SPECIALTY_SKILL);
  const before = new Set(s.employees.map((e) => e.id));
  s = hireBest(s, 'channelManager', 1);
  s = hireBest(s, 'host', station.hosts, hostValue);
  // A radio station uses the production capacity the company has free before it hires more (#436): a producer works on two shows.
  const spareOf = (role: Role) => (medium === 'radio' ? s.employees.filter((e) => e.role === role && before.has(e.id) && hasCapacity(s, e.id)) : []);
  const spare = spareOf('production');
  const spareJournalists = spareOf('journalist');
  // News, sports and talk shows take journalists, preferring those of the show's beat; the others take producers (#700).
  const crews = crewCounts(station);
  s = hireBest(s, 'production', Math.max(0, crews.producers - spare.length));
  s = hireBest(
    s,
    'journalist',
    Math.max(0, crews.journalists - spareJournalists.length),
    crewValue(station.plan.filter((g) => crewRole(g) === 'journalist')),
  );
  if (station.writers) s = hireBest(s, 'writer', station.writers);
  s = ensureDesks(s);
  const spareIds = new Set([...spare, ...spareJournalists].map((e) => e.id));
  const team = (role: Role) => s.employees.filter((e) => e.role === role && (!before.has(e.id) || ((role === 'production' || role === 'journalist') && spareIds.has(e.id))));

  const manager = team('channelManager')[0];
  if (manager) s = must(setChannelManager(s, channelId, manager.id));
  if (!scheduleShows) return s;

  // Fill the biggest slots first so they get the best people.
  for (const slot of SLOTS_BY_REACH) {
    const genre = station.plan[slot]!;
    if (getGenre(genre).kind === 'licensed') {
      s = must(createShow(s, { name: `${getGenre(genre).name} ${slot + 1}`, genre, hostId: null, staffIds: [], studioId: null }));
      s = must(scheduleShow(s, channelId, slot, s.lastId!));
      continue;
    }
    const free = (role: Role) => team(role).filter((e) => hasCapacity(s, e.id));
    const host = hasHost(getGenre(genre)) ? free('host').sort((a, b) => hostSkill(b, genre) - hostSkill(a, genre))[0] : undefined;
    const value = crewValue([genre]);
    const staff = free(crewRole(genre))
      .sort((a, b) => value(b) - value(a))
      .slice(0, getGenre(genre).requiredStaff);
    const writers = free('writer')
      .sort((a, b) => b.skill - a.skill)
      .slice(0, getGenre(genre).writers?.needed ?? 0);
    s = must(
      createShow(s, {
        name: `${getGenre(genre).name} ${slot + 1}`,
        genre,
        hostId: host?.id ?? null,
        staffIds: staff.map((e) => e.id),
        writerIds: writers.map((e) => e.id),
        studioId: studios[getGenre(genre).studio] ?? null,
      }),
    );
    s = must(scheduleShow(s, channelId, slot, s.lastId!));
  }
  return s;
}

const FIRST_STATION: StationPlan = {
  name: 'Bot FM',
  // Coaxia is young: music through the day and into the night, with news for its professionals in the evening.
  plan: ['morningShow', 'top40', 'top40', 'news', 'rock'],
  hosts: 5,
  production: 5,
  region: 'capital',
};

/**
 * The first station of a bot that starts at home (#429), by headquarters region: shows for the region's main audiences, from the radio genres
 * that are open in 1970. The Capital's is `FIRST_STATION`.
 */
export const HOME_STATIONS: Record<(typeof ACTIVE_REGIONS)[number], StationPlan> = {
  capital: FIRST_STATION,
  // Transponder Valley shares Coaxia's students and professionals, and sports commentary earned less there than music did (0.23.0, #429): Coaxia's plan.
  north: { name: 'Bot FM', plan: ['morningShow', 'top40', 'top40', 'news', 'rock'], hosts: 5, production: 5, region: 'north' },
  // Skywave Beach is older and well off: talk and news through the day, classical music for its professionals and seniors.
  coast: { name: 'Bot FM', plan: ['morningShow', 'talk', 'news', 'classical', 'classical'], hosts: 5, production: 5, region: 'coast' },
  // Aerial Fields has teens and workers: pop, rock and sport around a morning show for the families.
  heartland: { name: 'Bot FM', plan: ['morningShow', 'top40', 'top40', 'sportsCommentary', 'rock'], hosts: 5, production: 5, region: 'heartland' },
  // Amplify Hills is families and seniors: talk and news, with classical music in the evening.
  highlands: { name: 'Bot FM', plan: ['morningShow', 'talk', 'news', 'classical', 'talk'], hosts: 5, production: 5, region: 'highlands' },
};

const SECOND_STATION: StationPlan = {
  name: 'Bot Rock',
  // News in the evening too, for the professionals.
  plan: ['morningShow', 'rock', 'top40', 'news', 'rock'],
  hosts: 5,
  production: 4,
  region: 'capital',
};

/** A second station for the people the first one leaves to others (0.13.0): news, talk and classical music for professionals and seniors. */
const TALK_STATION: StationPlan = {
  name: 'Bot Talk',
  plan: ['news', 'talk', 'classical', 'news', 'classical'],
  hosts: 5,
  production: 5,
  region: 'capital',
};

/** Whether the first station is bought in the headquarters region, not the Capital (#428): see `atHome`. */
let firstStationAtHome = false;

/** A bot that buys its first licence in the region of its headquarters, as a player who skips Penny's advice does (#428). */
export const atHome =
  (bot: Bot): Bot =>
  (state) => {
    firstStationAtHome = true;
    try {
      return bot(state);
    } finally {
      firstStationAtHome = false;
    }
  };

const CAPITAL_AND_UP = ['capital', 'growth', 'network', 'nosupport', 'research', 'tv', 'stream'];
const GROWERS = ['growth', 'network', 'research', 'tv', 'stream'];
const WITH_SHOP = ['sensible', 'capital', 'growth', 'network', 'research', 'tv', 'stream'];

/**
 * The features a test player can leave out (#442), each with the bots that play it. `npm run simulate -- --without <feature>`
 * plays the same bot without it, to show what it is worth. A bot that never plays a feature cannot leave it out.
 */
export const LEAVE_OUT = {
  events: { what: 'staging its own events', usedBy: GROWERS },
  themeWeeks: { what: 'booking theme weeks', usedBy: GROWERS },
  helicopter: { what: 'buying the traffic helicopter', usedBy: GROWERS },
  executiveHelicopter: { what: 'buying the executive helicopter', usedBy: GROWERS },
  giftShop: { what: 'the gift shop', usedBy: WITH_SHOP },
  secondStation: { what: 'the second radio station', usedBy: [...GROWERS, 'nosupport'] },
  sponsors: { what: 'accepting sponsor offers (the deal salespeople stay)', usedBy: CAPITAL_AND_UP },
  canteen: { what: 'the canteen', usedBy: ['sensible', 'capital', ...GROWERS] },
  marketing: { what: 'hiring marketing and running campaigns', usedBy: [...GROWERS, 'nosupport'] },
  lawyer: { what: 'hiring a lawyer (cases are still settled)', usedBy: [...GROWERS, 'nosupport'] },
  newsVan: { what: 'the news van', usedBy: GROWERS },
  weather: { what: 'the weather studio', usedBy: GROWERS },
  callCentre: { what: 'the call centre', usedBy: GROWERS },
  security: { what: 'the security room', usedBy: GROWERS },
  scheduling: { what: 'the music scheduling office', usedBy: GROWERS },
  tv: { what: 'the TV channel (launch, auctions and licences)', usedBy: ['tv', 'stream'] },
  streaming: { what: 'the streaming service', usedBy: ['stream'] },
  loans: { what: 'borrowing to launch TV sooner or to buy a rival, and repaying early', usedBy: ['tv', 'stream', 'growth'] },
  deals: { what: 'selling a show to a rival, letting a studio, and buying out', usedBy: GROWERS },
  sportsRights: { what: 'buying sports rights and bidding for the World Cup and the Olympics (the sports show stays)', usedBy: ['tv', 'stream'] },
  training: { what: 'courses, the workshop and the talent programme (weak hosts are still replaced from the hiring pool)', usedBy: GROWERS },
  grades: { what: 'promoting staff to the grade their skill wants (they lose morale and want it)', usedBy: GROWERS },
  mentoring: { what: 'putting a junior journalist on a show with a medior or senior of its beat', usedBy: GROWERS },
  investigations: { what: 'investigative reports led by a senior journalist, with mediors from the smaller shows', usedBy: GROWERS },
  segments: { what: 'aiming segments at the audience and swapping them for elections and sports events (a stale show swaps its last segment along its beat instead)', usedBy: [...GROWERS, 'nosupport'] },
  rotation: { what: 'giving staff new work every two years (they get bored, fall ill and hand in their notice)', usedBy: GROWERS },
  promotions: { what: 'promoting a head of production from inside (one is hired instead)', usedBy: GROWERS },
  coaching: { what: 'a psychologist to coach an unsafe host (the host is let go instead)', usedBy: GROWERS },
  formats: { what: 'documentaries, teleshopping, a game show and reality TV on the TV channel (the plain schedule stays)', usedBy: ['tv', 'stream'] },
  poaching: { what: 'signing a rival’s host for the weakest show of that genre', usedBy: GROWERS },
  brainstorms: { what: 'a consultant’s brainstorm when it is cheaper than the revamps', usedBy: GROWERS },
  officeParty: { what: 'the yearly office party, in the largest canteen or hall, when 100k is left after it', usedBy: GROWERS },
  jinglePacks: { what: 'a jingle pack for every radio station with an audio engineer, once a year', usedBy: GROWERS },
  tvJingles: { what: 'a jingle for the best produced TV show, once every three years', usedBy: ['tv', 'network', 'stream'] },
  commercials: { what: 'the commercials switch on for every audio engineer, so they make what sponsors ask for', usedBy: GROWERS },
  flexWorkers: { what: 'flex workers in place of agency temps', usedBy: GROWERS },
  backupHosts: { what: 'back-up hosts for an ill host (a temp is hired at once instead)', usedBy: GROWERS },
  socialAccounts: { what: 'a social media account for every channel, with a marketer to run it', usedBy: GROWERS },
  tone: { what: 'a bold tone on the shows that can be sued, while a lawyer is at a desk (every show stays normal instead)', usedBy: GROWERS },
  adMinutes: { what: 'the ad minutes dial, kept at what sells (it stays at 5 instead)', usedBy: GROWERS },
  breakingNews: { what: 'breaking in on a story, in the emptiest slot that is not news', usedBy: GROWERS },
  moreStations: { what: 'a third radio station in the Capital', usedBy: GROWERS },
  secondTvChannel: { what: 'a second TV channel with licensed titles only, when it pays back within 8 years', usedBy: ['tv', 'stream'] },
  thirdTvChannel: { what: 'a third TV channel with licensed titles only, on a late TV licence when it pays back within 8 years', usedBy: ['tv', 'stream'] },
  takeovers: { what: 'buying a rival channel’s licence in one region', usedBy: ['growth', 'network'] },
  transmitters: { what: 'a stronger transmitter on a licence when it pays back within 8 years', usedBy: GROWERS },
  wholeTakeover: { what: 'buying the weakest rival outright, with its radio channel and hosts', usedBy: ['growth'] },
} as const satisfies Record<string, { what: string; usedBy: readonly string[] }>;

export type LeftOut = keyof typeof LEAVE_OUT;

/** Why a bot cannot leave a feature out, or null when it can: an unknown name, or a bot that never plays the feature (#442). */
export function leaveOutProblem(feature: string, bot: string): string | null {
  if (!(feature in LEAVE_OUT)) return `Unknown feature "${feature}". Use: ${Object.keys(LEAVE_OUT).join(', ')}`;
  const { what, usedBy } = LEAVE_OUT[feature as LeftOut];
  const users: readonly string[] = usedBy;
  return users.includes(bot) ? null : `The ${bot} bot never plays "${feature}" (${what}), so the game would only repeat the full one. Bots that do: ${users.join(', ')}.`;
}

/** The feature the bot now playing leaves out (#442): see `without`. */
// A set, so wrapped bots nest: `without('a')(without('b')(bot))` leaves out both.
const leftOutFeatures = new Set<LeftOut>();
const leftOut = (feature: LeftOut) => leftOutFeatures.has(feature);

/** A bot that leaves one feature out, to show what the feature is worth (#442). Nothing changes for a bot that is not wrapped. */
export const without =
  (feature: LeftOut) =>
  (bot: Bot): Bot =>
  (state) => {
    const already = leftOutFeatures.has(feature);
    leftOutFeatures.add(feature);
    try {
      return bot(state);
    } finally {
      if (!already) leftOutFeatures.delete(feature);
    }
  };

function setUpFirstStation(state: GameState, scheduleShows: boolean): GameState {
  const withStudio = setUpStudio(state, 'radioStudio');
  const withTalk = setUpStudio(withStudio, 'radioTalkStudio');
  const first = firstStationAtHome ? HOME_STATIONS[state.headquarters as keyof typeof HOME_STATIONS] : FIRST_STATION;
  const station = setUpMasterControl(setUpHeadquarters(setUpStation(withTalk, first, { radioStudio: withStudio.lastId!, radioTalkStudio: withTalk.lastId! }, scheduleShows)));
  // The records come last (0.18.0), so the post room and the library take the floor that is left after the rooms the station is made in.
  return scheduleShows ? stockRecords(station, first.plan) : station;
}

const copySegments = (segments: readonly Segment[]): Segment[] => segments.map((x) => ({ genre: x.genre, journalistIds: [...x.journalistIds] }));

/** The genres an event segment takes the place of, in the order: never politics, sports or investigative. */
const SPARE_SEGMENTS: readonly StoryGenre[] = ['economy', 'culture', 'entertainment', 'crime'];

/** A journalist of a beat (a medior or senior) who works on the show already or has a free hand, the one on the show and then the most skilled first (#719). */
function journalistFor(state: GameState, show: Show, beat: Beat): Id | null {
  const people = state.employees.filter((e) => mentors(e, beat) && (show.staffIds.includes(e.id) || showLoad(state, e.id) < showLimit(e)));
  people.sort((a, b) => Number(show.staffIds.includes(b.id)) - Number(show.staffIds.includes(a.id)) || b.skill - a.skill);
  return people[0]?.id ?? null;
}

/**
 * The segments a news or talk show should have today (0.25.0, #719), or null to keep what it has; the growers swap to them, in this order:
 * 1. An election campaign is on or starts within a cooldown: the show has a politics segment. A talk show turns a spare segment to politics only with a
 *    news journalist on the show or with a free hand (off the beat a journalist works at 0.7, as much as the lift adds on two segments).
 * 2. The same for a World Cup or the Olympics and a sports segment, on radio, or on TV with the rights. It takes the place of a spare segment, never politics
 *    or an investigative one, and a sport journalist with a free hand joins it.
 * 3. An event segment with no event near swaps back.
 * 4. Under 80% the fewest segments whose swap brings the freshness back, each to the story genre of its beat or another that the slot's audience likes most,
 *    never one the show has already, and never the ones steps 1 and 2 protect.
 */
export function planSegments(state: GameState, show: Show): Segment[] | null {
  if (!show.segments || !hasSwappableSegments(show.genre)) return null;
  const again = nextSwap(show);
  if (again !== null && state.day < again) return null;
  const genre = getGenre(show.genre);
  const news = isNewsGenre(genre);
  const soon = state.day + SEGMENTS.cooldownDays;
  const electionSoon = state.day < state.politics.nextElection && campaignStart(state.politics) <= soon;
  const event = nextSportsEvent(state.day);
  const sportsSoon = event.startDay <= soon && (genre.medium === 'radio' || eventRightsHolder(state, event) === PLAYER);
  const person = (id: Id) => state.employees.find((e) => e.id === id);

  // Who is tuned in, once: a show out of the schedule counts every audience alike.
  const channel = state.channels.find((c) => c.schedule.includes(show.id));
  const audience = channel ? slotAudience(state, channel, channel.schedule.indexOf(show.id)) : AUDIENCES.map((a) => ({ audience: a.id, people: 1, value: 1 }));
  const weight = audience.reduce((sum, a) => sum + a.people * a.value, 0);
  const score = (segments: Segment[]) => {
    const fit = segmentFit(genre.fit, segments, show.genre);
    const heard = weight > 0 ? audience.reduce((sum, a) => sum + a.people * a.value * fit[a.audience], 0) / weight : 0;
    const work = segments.reduce((sum, s) => {
      const people = s.journalistIds.map(person).filter((e): e is Employee => e !== undefined);
      const beat = getStoryGenre(s.genre).beat;
      return sum + (people.length ? people.reduce((a, e) => a + beatFit(e, beat), 0) / people.length : 1);
    }, 0) / segments.length;
    return heard * work;
  };
  // A segment turned to a story genre: a journalist of its beat joins it when nobody on it works the beat in full.
  const turned = (segments: Segment[], i: number, to: StoryGenre): Segment[] => {
    const beat = getStoryGenre(to).beat;
    const ids = [...segments[i]!.journalistIds];
    if (!ids.some((id) => { const e = person(id); return e !== undefined && mentors(e, beat); })) {
      const helper = journalistFor(state, show, beat);
      if (helper && !ids.includes(helper)) ids.push(helper);
    }
    return segments.map((s, at) => (at === i ? { genre: to, journalistIds: ids } : s));
  };

  let segments = copySegments(show.segments);
  const locked = new Set<number>();
  // 1 and 2: the segments an event wants.
  const place = (want: StoryGenre) => {
    let at = segments.findIndex((s) => s.genre === want);
    if (at < 0) {
      at = SPARE_SEGMENTS.map((g) => segments.findIndex((s, i) => s.genre === g && !locked.has(i))).find((i) => i >= 0) ?? -1;
      if (at < 0) return;
      if (want === 'politics' && !news && !journalistFor(state, show, getStoryGenre(want).beat)) return;
      segments = turned(segments, at, want);
    }
    locked.add(at);
  };
  if (electionSoon) place('politics');
  if (sportsSoon) place('sports');

  // The story genres the show may take: sports only for a sports event, and politics on a talk show only for an election.
  const allowed = (g: StoryGenre) => (g !== 'sports' || sportsSoon) && (g !== 'politics' || news || electionSoon);
  const bestFor = (i: number): { to: StoryGenre; score: number } | null => {
    const used = new Set(segments.map((s) => s.genre));
    let best: { to: StoryGenre; score: number } | null = null;
    for (const { id } of STORY_GENRES) {
      if (used.has(id) || !allowed(id)) continue;
      const trial = turned(segments, i, id);
      if (id === 'investigative' && !trial[i]!.journalistIds.some((j) => (person(j)?.seniority ?? 'junior') !== 'junior')) continue;
      const value = score(trial);
      if (!best || value > best.score) best = { to: id, score: value };
    }
    return best;
  };

  // 3: an event segment with no event near swaps back.
  segments.forEach((s, i) => {
    const eventSegment = s.genre === 'sports' || (s.genre === 'politics' && !news);
    if (locked.has(i) || !eventSegment || allowed(s.genre)) return;
    const to = bestFor(i);
    if (to) segments = turned(segments, i, to.to);
    locked.add(i);
  });

  // 4: under 80%, the fewest segments that bring the freshness back.
  if (show.freshness < 0.8) {
    const missing = 1 - show.freshness;
    while (swapGain(state, show, segments).gain < missing - 1e-9) {
      let pick: { i: number; to: StoryGenre; score: number } | null = null;
      for (let i = 0; i < segments.length; i++) {
        const to = locked.has(i) ? null : bestFor(i);
        if (to && (!pick || to.score > pick.score)) pick = { i, ...to };
      }
      if (!pick) break;
      segments = turned(segments, pick.i, pick.to);
      locked.add(pick.i);
    }
  }
  return segments.some((s, i) => s.genre !== show.segments![i]?.genre) ? segments : null;
}

/**
 * A news or talk show under 80% swaps its last segment to the next story genre on the same beat (0.25.0, #717): what the phase-1 bots do, and the growers
 * with `without('segments')`. The same beat keeps the journalists of that segment working in full, so it never needs a new hire. The growers plan their
 * segments with `planSegments` instead (0.25.0, #719).
 */
function swapStaleSegments(state: GameState, plan: boolean): GameState {
  return state.shows
    .filter((show) => hasSwappableSegments(show.genre) && show.segments && (plan || show.freshness < 0.8))
    .reduce((s, show) => {
      const here = s.shows.find((x) => x.id === show.id)!;
      let segments: Segment[] | null;
      if (plan) segments = planSegments(s, here);
      else {
        segments = copySegments(here.segments!);
        const last = segments[segments.length - 1]!;
        const sameBeat = STORY_GENRES.filter((g) => g.beat === getStoryGenre(last.genre).beat);
        last.genre = sameBeat[(sameBeat.findIndex((g) => g.id === last.genre) + 1) % sameBeat.length]!.id;
      }
      if (!segments) return s;
      const result = swapSegments(s, show.id, segments);
      return result.ok ? result.state : s;
    }, state);
}

/** The shows its writers lead are rewritten, not revamped (0.22.0, #260): see `rewriteStaleShows`; news and talk shows swap a segment. */
function revampStaleShows(state: GameState, reserve: number, plan = false): GameState {
  const swapped = swapStaleSegments(state, plan && !leftOut('segments'));
  return rewriteStaleShows(
    swapped.shows
      .filter((show) => show.freshness < 0.8 && !hasFormat(show.genre) && !hasSwappableSegments(show.genre))
      .reduce((s, show) => {
        const result = revampShow(s, show.id);
        return result.ok && result.state.money > reserve ? result.state : s;
      }, swapped),
  );
}

/** A show with a format under 80% gets every act but the signature one moved to the next option along, each time the four weeks are up. */
function rewriteStaleShows(state: GameState): GameState {
  return state.shows
    .filter((show) => show.freshness < 0.8 && show.format)
    .reduce((s, show) => {
      const acts = FORMATS[show.genre];
      const format = show.format;
      if (!acts || !format) return s;
      const next = { ...format };
      for (const { id } of ACTS) {
        if (acts[id].signature === format[id]) continue;
        // The next option along, never the signature.
        const options = acts[id].options.filter((o) => o.id !== acts[id].signature);
        next[id] = options[(options.findIndex((o) => o.id === format[id]) + 1) % options.length]!.id;
      }
      const result = rewriteShow(s, show.id, next);
      return result.ok ? result.state : s;
    }, state);
}

/**
 * Hires support staff as the office needs them: cleaners whenever the rooms get
 * dirty faster than they are cleaned, a technician once equipment shows wear
 * and maintenance staff once something in the building has failed.
 */
function staffSupport(state: GameState): GameState {
  let s = state;
  const load = upkeepLoad(s, employeesWithDesk(s));
  const worn = s.rooms.some((r) => r.furniture.some((f) => wearsOut(f.type) && f.condition < 70));
  if (load.cleaning.needed > load.cleaning.capacity) s = hireBest(s, 'cleaner', 1);
  if ((worn && load.repairs.needed > load.repairs.capacity) || load.crew.needed > load.crew.capacity) s = hireBest(s, 'technician', 1);
  if (s.rooms.some((r) => r.issue) && load.maintenance.needed > load.maintenance.capacity) s = hireBest(s, 'maintenance', 1);
  return s;
}

/**
 * Sets up a canteen once the company has `budget` in the bank, with a stove and a cook in it (0.15.0), and adds
 * tables as the staff grows, and a cook for every COOKS.mealsEach of them while there is room for a stove.
 */
function runCanteen(state: GameState, budget: number): GameState {
  if (leftOut('canteen')) return state;
  let s = state;
  if (!s.rooms.some((r) => r.type === 'canteen')) {
    if (!placeFor(s, 'canteen') || s.money < budget) return s;
    s = setUpStudio(s, 'canteen');
  }
  const cooks = () => s.employees.filter((e) => e.role === 'cook').length;
  const stoves = () => s.rooms.filter((r) => r.type === 'canteen').reduce((n, r) => n + r.furniture.filter((f) => f.type === 'stove').length, 0);
  if (cooks() < Math.ceil(s.employees.length / COOKS.mealsEach) && s.candidates.some((c) => c.role === 'cook') && s.money > budget / 2) {
    const kitchen = s.rooms.find((r) => r.type === 'canteen' && findFreeSpot(s, r, 'stove'));
    if (stoves() <= cooks() && kitchen) s = must(autoPlaceFurniture(s, kitchen.roomId, 'stove'));
    if (stoves() > cooks()) s = hireBest(s, 'cook', 1);
  }
  for (const canteen of s.rooms.filter((r) => r.type === 'canteen')) {
    while (canteenCoverage(s) < 1 && findFreeSpot(s, s.rooms.find((r) => r.roomId === canteen.roomId)!, 'canteenTable')) {
      s = must(autoPlaceFurniture(s, canteen.roomId, 'canteenTable'));
    }
  }
  return s;
}

/** The most call agents a bot hires (0.20.0). */
const CALL_AGENTS_MAX = 40;
/** What a bot keeps in hand for a weather studio and its kit (0.22.0): the room, a camera, lights, a green screen and a weather desk. */
const WEATHER_BUDGET = 40_000;
/** What a bot keeps in hand after buying the traffic helicopter (0.22.0, #395). */
const HELICOPTER_RESERVE = 2_000_000;
/** A bot sells the helicopter when its money falls below this. */
const HELICOPTER_SELL_BELOW = 1_500_000;

/**
 * Looks after morale beyond the canteen (0.15.0), once the company has `budget` in the bank: a post room with a
 * clerk for every POST.staffEach staff, and a meeting room where every team that has a manager meets each month,
 * and the production team of every channel that has a channel manager (0.17.0).
 */
function lookAfterStaff(state: GameState, budget: number): GameState {
  let s = state;
  if (s.money < budget || s.employees.length < 12) return s;
  const room = (type: RoomType) => s.rooms.find((r) => r.type === type);
  if (!room('postRoom') && placeFor(s, 'postRoom')) s = setUpStudio(s, 'postRoom');
  const post = room('postRoom');
  const clerks = () => s.employees.filter((e) => e.role === 'clerk').length;
  if (post && clerks() < Math.ceil(s.employees.length / POST.staffEach) && s.candidates.some((c) => c.role === 'clerk')) {
    const cases = post.furniture.filter((f) => f.type === 'sortingCase').length;
    if (cases <= clerks() && findFreeSpot(s, post, 'sortingCase')) s = must(autoPlaceFurniture(s, post.roomId, 'sortingCase'));
    s = hireBest(s, 'clerk', 1);
  }
  // Once a host is famous (0.18.0): a security room, with a guard for every SECURITY.hostsEach of them.
  const famous = targets(s).length;
  if (famous > 0 && !leftOut('security') && !room('securityRoom') && placeFor(s, 'securityRoom')) s = setUpStudio(s, 'securityRoom');
  const security = room('securityRoom');
  const guards = () => s.employees.filter((e) => e.role === 'guard').length;
  if (security && guards() < Math.ceil(famous / SECURITY.hostsEach) && s.candidates.some((c) => c.role === 'guard')) {
    const desks = security.furniture.filter((f) => f.type === 'securityDesk').length;
    if (desks <= guards() && findFreeSpot(s, security, 'securityDesk')) s = must(autoPlaceFurniture(s, security.roomId, 'securityDesk'));
    s = hireBest(s, 'guard', 1);
  }
  // A wall of camera monitors for each guard (0.25.0, #633): it shows four cameras. When the walls are full, the guard has to do with fewer.
  const monitors = () => room('securityRoom')?.furniture.filter((f) => f.type === 'securityMonitors').length ?? 0;
  while (security && monitors() < guards() && findFreeSpot(s, room('securityRoom')!, 'securityMonitors')) s = must(autoPlaceFurniture(s, security.roomId, 'securityMonitors'));
  // Cameras (0.25.0, #627): a guard watches SECURITY.camerasEach of them, hung in the security room, or when its walls are full in the studios of the famous hosts.
  const cameraCount = () => s.rooms.reduce((n, r) => n + r.furniture.filter((f) => f.type === 'securityCamera' || f.type === 'domeCamera').length, 0);
  const camerasWanted = Math.min(guards() * SECURITY.camerasEach, famous);
  while (security && cameraCount() < camerasWanted) {
    const studios = s.shows.filter((x) => targets(s).some((h) => h.id === x.hostId)).map((x) => x.studioId);
    const spot = [security.roomId, ...studios].map((id) => s.rooms.find((r) => r.roomId === id)).find((r) => r && findFreeSpot(s, r, 'securityCamera'));
    if (!spot) break;
    s = must(autoPlaceFurniture(s, spot.roomId, 'securityCamera'));
  }
  // Phone lines (0.20.0): a call centre with an agent for each CALLS.each calls a talk show or a vote on a game show wants.
  const desked = employeesWithDesk(s);
  const voters = (s.lastDay?.channels ?? []).filter((c) => c.isPlayer).flatMap((c) => c.slots).filter((slot) => slot.showId && !slot.titleId && takesVotes(s.shows.find((x) => x.id === slot.showId)?.genre ?? ''));
  const wanted = callInSlots(s, desked) * CALLS.callIn + (votingOpen(s) ? voters.reduce((sum, slot) => sum + votesWanted(slot.listeners), 0) : 0);
  const agents = () => s.employees.filter((e) => e.role === 'callAgent').length;
  if (wanted > 0 && !leftOut('callCentre') && canHire(s, 'callAgent') && !room('callCentre') && placeFor(s, 'callCentre')) s = setUpStudio(s, 'callCentre');
  // Up to six a month, so the agents keep up with the votes of a game show.
  for (let hired = 0; hired < 6 && room('callCentre') && agents() < Math.min(CALL_AGENTS_MAX, Math.ceil(wanted / CALLS.each)) && s.candidates.some((c) => c.role === 'callAgent'); hired++) {
    const centres = () => s.rooms.filter((r) => r.type === 'callCentre');
    const callDesks = () => centres().reduce((n, r) => n + r.furniture.filter((f) => f.type === 'callDesk').length, 0);
    if (callDesks() <= agents()) {
      // A call centre holds a few desks: when the last one is full the next goes in a call centre of its own (#456, a game show's votes need many agents).
      const open = centres().find((r) => findFreeSpot(s, r, 'callDesk'));
      if (open) s = must(autoPlaceFurniture(s, open.roomId, 'callDesk'));
      else if (placeFor(s, 'callCentre')) s = setUpStudio(s, 'callCentre');
    }
    s = hireBest(s, 'callAgent', 1);
  }
  // News vans (0.20.0): once there is a news show on the air, one van and one reporter, for the shift with more news shows.
  const newsIn = (shift: 'day' | 'evening') =>
    s.channels.reduce((n, c) => n + c.schedule.filter((id, slot) => shiftOf(slot) === shift && (NEWS_VAN.newsGenres as readonly string[]).includes(s.shows.find((x) => x.id === id)?.genre ?? '')).length, 0);
  const newsShift = newsIn('evening') >= newsIn('day') ? 'evening' : 'day';
  if (!leftOut('newsVan') && s.vans.length === 0 && vanBlocker(s) === null && newsIn(newsShift) > 0 && s.money >= budget + NEWS_VAN.price) {
    const bought = attempt(s, buyNewsVan);
    if (bought.vans.length > 0) s = attempt(bought, (x) => assignVan(x, x.vans[0]!.id, newsShift));
  }
  if (s.vans.length > 0 && !s.employees.some((e) => e.role === 'reporter') && s.candidates.some((c) => c.role === 'reporter')) s = seat(hireBest(s, 'reporter', 1));
  // The weather studio (0.22.0): once there is a news show on the air, one weather studio wall to wall with the studio it is made in, and a meteorologist.
  const newsStudios = [...new Set(s.channels.flatMap((c) => c.schedule).map((id) => s.shows.find((x) => x.id === id)).filter((show) => show && (WEATHER.newsGenres as readonly string[]).includes(show.genre) && show.studioId).map((show) => show!.studioId!))];
  if (!leftOut('weather') && !room('weatherStudio') && isUnlocked(s, 'weather') && s.money >= budget + WEATHER_BUDGET && newsStudios.some((id) => !weatherStudioOf(s, id) && proposeBeside(s, id, 'weatherStudio'))) {
    const studio = newsStudios.find((id) => proposeBeside(s, id, 'weatherStudio'))!;
    const plan = proposeBeside(s, studio, 'weatherStudio')!;
    const built = must(buildRoom(s, { ...plan, type: 'weatherStudio' }));
    s = must(addMissingEquipment(built, built.lastId!));
  }
  const weatherRoom = room('weatherStudio');
  if (weatherRoom && !s.employees.some((e) => e.role === 'meteorologist') && canHire(s, 'meteorologist') && s.candidates.some((c) => c.role === 'meteorologist')) s = seat(hireBest(s, 'meteorologist', 1));
  // The traffic helicopter (0.22.0, #395): once it is open and a news show is on in a rush slot, with its price and a reserve in hand.
  // It costs up to about €182,000 a year in flights (#435: €500 a day, lift ×1.12), and a bot's news draws only a little more for it: a bot buys only when rich and sheds it when cash runs low.
  if (s.helicopter && s.money < HELICOPTER_SELL_BELOW) s = attempt(s, sellHelicopter);
  else if (!leftOut('helicopter') && helicopterBlocker(s) === null && hasRushNews(s) && s.money >= budget + HELICOPTER.price + HELICOPTER_RESERVE) s = attempt(s, buyHelicopter);
  // The executive helicopter (0.25.0, #674): only once a manager above skill 90 wants one, with the same reserve; sold when cash runs low, like the traffic one.
  if (s.executiveHelicopter && s.money < HELICOPTER_SELL_BELOW) s = attempt(s, sellExecHelicopter);
  else if (!leftOut('executiveHelicopter') && s.money >= budget + EXEC_HELICOPTER.price + HELICOPTER_RESERVE && execHelicopterBlocker(s) === null && wantsExecHelicopter(s).length > 0) s = attempt(s, buyExecHelicopter);
  if (!room('meetingRoom') && placeFor(s, 'meetingRoom')) s = setUpStudio(s, 'meetingRoom');
  // A table for every 8 people of the largest team, as far as they fit (#602): people who stand cost morale and work.
  const meeting = room('meetingRoom');
  if (meeting) {
    const biggest = Math.max(0, ...TEAM_IDS.filter((team) => TEAMS[team].ledBy).map((team) => departmentMembers(s, team).length), ...s.channels.map((c) => channelMembers(s, c.id).length));
    const tables = () => room('meetingRoom')!.furniture.filter((f) => f.type === 'meetingTable').length;
    while (tables() * SEATS_PER_MEETING_TABLE < biggest && findFreeSpot(s, room('meetingRoom')!, 'meetingTable')) s = must(autoPlaceFurniture(s, meeting.roomId, 'meetingTable'));
  }
  for (const team of TEAM_IDS) {
    if (TEAMS[team].ledBy && !s.meetings[team]?.monthly) s = attempt(s, (x) => setMonthlyMeeting(x, team, true));
  }
  for (const channel of s.channels) {
    if (channel.managerId && !s.channelMeetings[channel.id]?.monthly) s = attempt(s, (x) => setMonthlyChannelMeeting(x, channel.id, true));
  }
  return s;
}

/** Desks for whoever was just taken on, as far as the money goes: a bot that cannot pay for one leaves them without. */
function seat(state: GameState): GameState {
  try {
    return ensureDesks(state);
  } catch {
    return state;
  }
}

/**
 * Looks after the people who are away (0.20.0): a temp for anyone who is on leave or ill,
 * and someone new, from the pool, for a channel manager, host or production person who retired or died, given the
 * work they left (hosts and production staff of a show, and the writers of a show that has them).
 */
function coverStaff(state: GameState): GameState {
  let s = state;
  for (const e of s.employees) {
    // An ill host whose back-up stands in gets no temp: the back-up saves the fee. Once the days of cover run out, the temp comes (#457).
    if (isAway(s, e) && !e.away!.temp && !(e.role === 'host' && !leftOut('backupHosts') && standInFor(s, e))) s = attempt(s, (x) => hireTemp(x, e.id));
  }
  for (const channel of s.channels) {
    if (channel.managerId && s.employees.some((e) => e.id === channel.managerId)) continue;
    const before = new Set(s.employees.map((e) => e.id));
    const hired = hireBest(s, 'channelManager', 1);
    const manager = hired.employees.find((e) => !before.has(e.id));
    if (manager) s = seat(attempt(hired, (x) => setChannelManager(x, channel.id, manager.id)));
  }
  for (const show of s.shows) {
    const genre = getGenre(show.genre);
    if (genre.kind === 'licensed') continue;
    // All or nothing: people hired for a show that cannot be changed would be hired again the next day.
    const untouched = s;
    const wanted =(role: Role, have: readonly Id[], needed: number, prefer?: (p: Person) => number) => {
      let ids = have.filter((id) => s.employees.some((e) => e.id === id));
      while (ids.length < needed) {
        const before = new Set(s.employees.map((e) => e.id));
        s = hireBest(s, role, 1, prefer);
        const person = s.employees.find((e) => e.role === role && !before.has(e.id));
        if (!person) break;
        ids = [...ids, person.id];
      }
      return ids;
    };
    const hostless = hasHost(genre) && !show.hostId;
    // A missing crew member is a journalist on a news, sports or talk show, a producer on the rest (#700).
    const staff = wanted(crewRole(show.genre), show.staffIds, genre.requiredStaff, crewValue([show.genre]));
    const writers = wanted('writer', show.writerIds, genre.writers?.needed ?? 0);
    let hostId = show.hostId;
    if (hostless) {
      const before = new Set(s.employees.map((e) => e.id));
      s = hireBest(s, 'host', 1, (p) => hostSkill(p, show.genre));
      hostId = s.employees.find((e) => e.role === 'host' && !before.has(e.id))?.id ?? null;
    }
    if (hostId === show.hostId && staff.length === show.staffIds.length && writers.length === show.writerIds.length) continue;
    const seated = seat(s);
    const updated = updateShow(seated, show.id, { name: show.name, genre: show.genre, hostId, staffIds: staff, writerIds: writers, editorIds: show.editorIds, studioId: show.studioId });
    s = updated.ok ? updated.state : untouched;
  }
  return s;
}

/**
 * Keeps what the company has: matches offers rivals make to its hosts, pays a
 * host who won an award what they ask, and in a renewal round bids enough that
 * no challenger can take the license (the most a challenger bids, less the
 * holder's advantage) when it has the money.
 */
function keepHosts(state: GameState): GameState {
  const covered = dressHosts(furnishManagers(coverStaff(state)));
  let s = covered.poachOffers.reduce((x, offer) => attempt(x, (y) => matchPoachOffer(y, offer.id)), covered);
  s = s.awards.raises.reduce((x, request) => attempt(x, (y) => grantRaise(y, request.id)), s);
  // A host who presents a show is renewed for a year; an idle one is let go at the end of the contract (#550).
  for (const host of contractsToRenew(s)) {
    const presents = s.shows.some((show) => show.hostId === host.id);
    s = attempt(s, (y) => (presents ? renewContract(y, host.id, HOST_CONTRACTS.defaultShows) : endContract(y, host.id)));
  }
  for (const auction of s.auctions) {
    const holder = auction.holder;
    if (holder?.ownerId !== PLAYER || auction.bid || auction.interested === 0) continue;
    const amount = Math.max(auction.reserve, Math.min(safeRenewalBid(s, auction), Math.floor(s.money / 1000) * 1000));
    if (amount > auction.reserve) s = attempt(s, (x) => placeBid(x, auction.id, holder.channelId, amount));
  }
  return s;
}

/**
 * Hires the marketers an event's team lacks (#568): for each place nobody free can fill, the most skilled marketing candidate whose skill asks for
 * that grade or higher, then desks. Stops at a place no candidate fits.
 */
function hireEventTeam(state: GameState): GameState {
  let s = state;
  for (let round = 0; round < 3; round++) {
    const { missing } = eventTeam(freeMarketers(s, employeesWithDesk(s)));
    const place = missing[0];
    if (!place) break;
    const pick = s.candidates.filter((c) => c.role === 'marketing' && meetsGrade({ seniority: wantedSeniority(c) }, place)).sort((a, b) => b.skill - a.skill)[0];
    if (!pick) break;
    s = ensureDesks(attempt(s, (x) => hire(x, pick.id)));
  }
  return s;
}

/** A concert goes ahead only when the spare cash is this many times its cost (#434). */
const EVENT_SPARE_MULTIPLE = 10;

/**
 * Once a year per channel, plans the cheapest event it can hold (a concert on most) for the first date that can be booked (a week ahead) when the cash above its dividend
 * reserve is ten times its cost. Events pay in prestige, not profit (#434):
 * the biggest ones cost €82 to €124 million a game and earned next to nothing,
 * so the test players only take the cheap prestige.
 */
function stageEvents(state: GameState): GameState {
  if (leftOut('events')) return state;
  let s = state;
  for (const channel of s.channels) {
    // The cheapest kind the channel can hold, never a debate (it needs a campaign); they don't broadcast on a second channel (#536).
    const kind: OwnEventKind | undefined = eventKindsFor(s, channel).filter((k) => k !== 'debate').sort((a, b) => OWN_EVENTS[a].costPerRegion - OWN_EVENTS[b].costPerRegion)[0];
    if (!kind) continue;
    const spare = s.money - dividendReserve(s);
    // They hold it at the outside venue that fits the kind, with their most famous host (0.22.0, #404).
    const hostId = eventHosts(s, channel)[0]?.id ?? null;
    const cost = ownEventCost(s, channel, kind, EVENT_SIZE[kind], hostId).total;
    const day = firstEventDay(s);
    // At most one a year, as before the limit was two: none planned or held in the last 365 days.
    if (s.ownEvents.some((e) => e.channelId === channel.id && e.status !== 'calledOff' && e.day > s.day - DAYS_PER_YEAR)) continue;
    // The marketing team is hired only when the cash already covers the event (#568); with no candidate that fits, no event this month.
    if (cost * EVENT_SPARE_MULTIPLE > spare) continue;
    // Only when the team is all that stops it.
    if (ownEventBlocker(s, channel, kind, EVENT_SIZE[kind], hostId, day)?.startsWith('An event needs a senior')) s = hireEventTeam(s);
    if (!ownEventBlocker(s, channel, kind, EVENT_SIZE[kind], hostId, day)) s = attempt(s, (x) => planEvent(x, { channelId: channel.id, name: `${channel.name} ${OWN_EVENTS[kind].name}`, kind, venue: EVENT_SIZE[kind], hostId, day }));
  }
  return s;
}

/**
 * Twice a year per radio channel, books a hit list (a listener game on a channel that is not about music) for a
 * Monday five weeks ahead, when the cash above the dividend reserve covers it and no other week is near.
 */
function bookThemeWeeks(state: GameState): GameState {
  if (leftOut('themeWeeks')) return state;
  let s = state;
  for (const channel of s.channels.filter((c) => c.medium === 'radio')) {
    const startDay = mondayOf(s.day) + 35;
    const kind = channelSpecialization(s, channel) === 'Music' ? 'hitList' : 'game';
    const spare = s.money - dividendReserve(s);
    if (themeWeekCost(s, channel.id, kind) > spare || s.themeWeeks.some((w) => w.channelId === channel.id && Math.abs(w.startDay - startDay) < 150)) continue;
    s = attempt(s, (x) => bookThemeWeek(x, channel.id, kind, startDay));
  }
  return s;
}

/** Phase 1 strategy: one channel in the Capital, revamps stale shows each month, never grows. */
const sensibleBotMoves = (state: GameState): GameState => {
  // The crew a show still lacks (a music slot of the first station, with its journalists hired) is hired after the canteen, so that its price
  // does not decide whether there is money for the canteen (#700).
  if (state.day === 0) return coverStaff(runCanteen(staffSupport(setUpFirstStation(state, true)), 60_000));
  const s = keepHosts(state);
  if (!isFirstOfMonth(s.day)) return s;
  return revampStaleShows(runCanteen(staffSupport(s), 60_000), 20_000);
};

/**
 * With a second salesperson, and a tenth of the ad minutes unsold yesterday, the newest goes on airtime to find buyers (0.21.0, #363); the
 * first stays on deals. A player who reads the line under the dial does the same. One salesperson looks after `ADS.sellers.channelsEach`
 * channels, so a company with more channels puts one more on airtime for each (#436); one still stays on deals.
 */
function putOnAirtime(state: GameState): GameState {
  const sellersOf = (s: GameState) => s.employees.filter((e) => e.role === 'sales' && !onTill(e) && !onOrders(e));
  const needed = Math.ceil(state.channels.length / ADS.sellers.channelsEach);
  if (sellersOf(state).filter(onAirtime).length >= needed || unsoldShare(state, state.lastDay) < 0.1) return state;
  let s = state;
  // A third channel needs a second salesperson on airtime: hire one for it, when there is cash to spare and a first is on airtime already.
  if (sellersOf(s).filter((e) => !onAirtime(e)).length < 2 && sellersOf(s).some(onAirtime) && s.money > 150_000) s = ensureDesks(hireBest(s, 'sales', 1));
  const open = sellersOf(s).filter((e) => !onAirtime(e));
  if (open.length < 2) return s;
  // Airtime asks for a senior (#559): the highest grade of those free goes on it, the first on deals staying where they are.
  const rank = (e: Employee) => (e.seniority ? ['junior', 'medior', 'senior'].indexOf(e.seniority) : 2);
  const [, ...rest] = open;
  const pick = rest.reduce((best, e) => (rank(e) >= rank(best) ? e : best), rest[rest.length - 1]!);
  return attempt(s, (x) => setSalesJob(x, pick.id, 'airtime'));
}

/**
 * Whether a salesperson works on sponsor deals (a missing job counts as deals). The gift shop's people on the till and on orders have the
 * role `sales` too, so the bots hire for deals by this, not by the role (#426).
 */
const onDeals = (e: Employee) => e.role === 'sales' && (e.salesJob ?? 'deals') === 'deals';

// --- Deals: selling a show, letting a studio, buying out (#453) ---

/** Cash a bot wants before it makes a deal, the same as the gift shop's. */
const DEALS_MONEY = 150_000;
/** A sale has to bring in this many times the monthly salary of the host hired for it. */
const SALE_OVER_SALARY = 1.5;
/** Cash above which a bot buys a tenant out to have the studio back, the same as for a second station's licence. */
const BUY_OUT_RESERVE = 200_000;

/** Whether a bot can make a deal today: Selling shows is open, a salesperson on deals has a desk, and the cash is there (#453). */
const dealsOpen = (s: GameState) => !leftOut('deals') && isUnlocked(s, 'showSales') && salesAtDesk(s) && s.money > DEALS_MONEY;

/** The radio shows the bot has records for, that it makes to sell: they come in the genre its studios are for. */
const SALE_GENRES: readonly GenreId[] = ['top40', 'rock'];

/**
 * Sells a show to the rival channel that pays most, one sale at a time. A produced show that is off the schedule (one that is back
 * from last year's sale) goes first. Otherwise the bot hires the cheapest host and makes a show to sell, when the sale is worth
 * 1.5 times the host's salary. It plays the whole try on a copy and keeps it only when the sale goes through, so a failed try costs nothing.
 */
function sellAShow(state: GameState): GameState {
  if (!dealsOpen(state) || state.showSales.length > 0) return state;
  const bestBuyer = (s: GameState, show: GameState['shows'][number], atLeast: number) =>
    buyersFor(s, show)
      .map((b) => ({ ...b, estimate: estimateSale(s, b.channel.id, b.slot) }))
      .filter((b) => b.estimate >= atLeast)
      .sort((a, b) => b.estimate - a.estimate);
  const spare = state.shows.find((show) => saleBlocker(state, show) === null && getGenre(show.genre).medium === 'radio');
  if (spare) {
    for (const buyer of bestBuyer(state, spare, 0)) {
      const sold = attempt(state, (x) => sellShow(x, spare.id, buyer.channel.id));
      if (sold !== state) return sold;
    }
    return state;
  }
  const genre = SALE_GENRES.find((g) => hasRecords(state, g));
  const host = state.candidates.filter((c) => c.role === 'host').sort((a, b) => a.salary - b.salary)[0];
  if (!genre || !host) return state;
  const hired = attempt(state, (x) => hire(x, host.id));
  if (hired === state) return state;
  const hostId = hired.employees.find((e) => !state.employees.some((o) => o.id === e.id) && e.role === 'host')?.id;
  const crew = hired.employees
    .filter((e) => e.role === 'production' && hasCapacity(hired, e.id))
    .sort((a, b) => b.skill - a.skill)
    .slice(0, getGenre(genre).requiredStaff);
  if (!hostId || crew.length < getGenre(genre).requiredStaff) return state;
  for (const studio of hired.rooms.filter((r) => r.type === 'radioStudio')) {
    const made = attempt(hired, (x) => createShow(x, { name: `Sold ${getGenre(genre).name} ${hired.shows.length + 1}`, genre, hostId, staffIds: crew.map((e) => e.id), studioId: studio.roomId }));
    const show = made.shows.find((sh) => !hired.shows.some((o) => o.id === sh.id));
    if (!show) continue;
    for (const buyer of bestBuyer(made, show, host.salary * SALE_OVER_SALARY)) {
      const sold = attempt(made, (x) => sellShow(x, show.id, buyer.channel.id));
      if (sold !== made) return sold;
    }
  }
  return state;
}

/**
 * Lets one studio no show uses, one letting at a time. When there is none it builds a bare radio studio (no equipment) to let, as long
 * as a place is left for the next one the bot will want.
 */
function letAStudio(state: GameState): GameState {
  if (!dealsOpen(state) || state.studioLets.length > 0) return state;
  const unused = state.rooms.find((r) => letBlocker(state, r) === null);
  if (unused) return attempt(state, (x) => letStudio(x, unused.roomId));
  if (!placeFor(state, 'radioStudio')) return state;
  const built = build(state, 'radioStudio');
  if (!placeFor(built, 'radioStudio')) return state;
  const let_ = attempt(built, (x) => letStudio(x, built.lastId!));
  return let_ === built ? state : let_;
}

/** Whether a studio of a kind is let out to a tenant. */
const hasLetStudio = (state: GameState, type: RoomType) => state.studioLets.some((l) => state.rooms.some((r) => r.roomId === l.roomId && r.type === type));

/**
 * Buys the tenant out of a let studio of a kind the bot is about to build, when the cash above its reserve covers it, and puts in
 * the equipment it lacks. Null when there is no such studio or it costs too much. The id of the room is `lastId`.
 */
function buyOutToUse(state: GameState, type: RoomType): (GameState & { lastId?: Id }) | null {
  const deal = state.studioLets.find((l) => state.rooms.some((r) => r.roomId === l.roomId && r.type === type));
  if (!deal || state.money - buyOutCost(state, deal) < BUY_OUT_RESERVE) return null;
  const bought = attempt(state, (x) => buyOut(x, deal.id));
  if (bought === state) return null;
  const equipped = attempt(bought, (x) => addMissingEquipment(x, deal.roomId));
  return Object.assign(equipped, { lastId: deal.roomId });
}

/** Sells a show and lets a studio, once a month (#453). */
const makeDeals = (state: GameState): GameState => letAStudio(sellAShow(state));

/**
 * One well-run channel that stays in the Capital: like the sensible bot, plus
 * sponsors, a production manager and one researcher to keep the studios up to
 * date. The case Penny warns about (#431).
 */
const capitalBotMoves = (state: GameState): GameState => {
  if (state.day === 0) return sensibleBotMoves(state);
  let s = acceptGoodOffers(sensibleBotMoves(state));
  if (!isFirstOfMonth(s.day)) return s;
  const has = (role: Role) => s.employees.some((e) => e.role === role);
  if (!s.employees.some(onDeals)) s = ensureDesks(hireBest(s, 'sales', 2));
  s = putOnAirtime(s);
  s = makeDeals(s);
  if (!has('manager') && s.money > 100_000) {
    const manager = s.candidates.find((c) => c.role === 'manager' && c.department === 'production');
    if (manager) s = ensureDesks(attempt(s, (x) => hire(x, manager.id)));
  }
  return keepUp(s, 1, 0, 40_000);
};

/** Spends the same money on rooms and staff but never puts a show on the schedule. */
const neglectfulBotMoves = (state: GameState): GameState => (state.day === 0 ? setUpFirstStation(state, false) : state);

// --- Growth bot ---

/** Attaches open offers to unsponsored shows that comfortably beat the minimum. */
function acceptGoodOffers(state: GameState): GameState {
  if (leftOut('sponsors') || state.offers.length === 0 || !state.lastDay) return state;
  let s = state;
  const listeners = showListeners(state.lastDay);
  for (const offer of [...s.offers].sort((a, b) => b.cpmMultiplier - a.cpmMultiplier)) {
    const show = s.shows
      .filter(
        (sh) => sponsorRefusal(s, offer, sh) === null && (listeners.get(sh.id) ?? 0) >= offer.minListeners * 1.15,
      )
      .sort((a, b) => (listeners.get(b.id) ?? 0) - (listeners.get(a.id) ?? 0))[0];
    if (show) s = attempt(s, (x) => acceptOffer(x, offer.id, show.id));
  }
  return s;
}

/** Buys a license in the most populous region a channel doesn't cover yet. */
function expandChannel(state: GameState, channelId: Id): GameState {
  const covered = new Set(state.licenses.filter((l) => l.channelId === channelId).map((l) => l.regionId));
  const region = ACTIVE_REGIONS.filter((r) => !covered.has(r) && freeLicenses(state, 'radio', r) > 0).sort(
    (a, b) => population(b, state.day) - population(a, state.day),
  )[0];
  if (!region || state.money - playerLicensePrice(state, 'radio', region) < RESERVE) return state;
  return attempt(state, (s) => buyLicense(s, channelId, region));
}

/** Cash the growth bot keeps after buying a license. */
const RESERVE = 50_000;

/**
 * Starts like the sensible bot, then grows: expands into a new region whenever
 * cash allows, hires sales staff for sponsors from month 1, adds a production
 * manager and marketing once it can afford them, and opens a second channel
 * once the first covers every region it can.
 */
const growthBotMoves = (state: GameState): GameState => {
  if (state.day === 0) return staffSupport(setUpFirstStation(state, true));
  const s = breakInOnStories(staffMoves(acceptGoodOffers(keepHosts(state))));
  return isFirstOfMonth(s.day) ? takeOverRivalWhenItPays(takeOverWhenItPays(growRadio(repayEarly(s)))) : s;
};

/** Cash a bot keeps above the dividend reserve after a takeover (#476). */
const TAKEOVER_BUFFER = 1_500_000;

/**
 * Once a month the growers buy the rival licence that pays back best (#476): of those whose price is within `paybackYears` of what the rival
 * earns there less the yearly fee on its own side, the one with the lowest price for each euro of that gain. Cash after the purchase must stay
 * above the dividend reserve and a buffer. At most one a month.
 */
export function takeOverWhenItPays(state: GameState): GameState {
  if (leftOut('takeovers') || !isUnlocked(state, 'takeovers')) return state;
  let best: { rival: string; region: RegionId; mine: Id; price: number; ratio: number } | null = null;
  for (const { rival, channel, regionId, mine } of takeoversForSale(state)) {
    const { price, revenue, fee } = takeoverTerms(state, rival, channel, regionId);
    const gain = revenue - fee;
    if (gain <= 0 || price > TAKEOVER.paybackYears * gain || state.money - price < dividendReserve(state) + TAKEOVER_BUFFER) continue;
    if (!best || price / gain < best.ratio) best = { rival: channel.id, region: regionId, mine, price, ratio: price / gain };
  }
  const chosen = best;
  return chosen ? attempt(state, (x) => takeOverLicense(x, chosen.rival, chosen.region, chosen.mine)) : state;
}

/** How long the growth bot's loan for a rival runs: the longer term, so the instalment fits the gain (#482). */
const TAKEOVER_LOAN_MONTHS = 48;

/**
 * Once a month the growth bot buys the weakest rival it can carry (#477): it keeps the radio channel if there is room and closes the rest, and
 * buys when the price, less the rival's money that comes with it, is within `paybackYears` of what the kept channel earns less its fees and the
 * hosts' pay. Cash after the purchase must stay above the dividend reserve and a buffer. The kept channel then gets studios and crews, or is
 * closed when there is no room to build them.
 */
export function takeOverRivalWhenItPays(state: GameState): GameState {
  if (leftOut('wholeTakeover') || !isUnlocked(state, 'wholeTakeover')) return state;
  const rival = weakestRival(state);
  if (!rival) return state;
  const radio = rival.channels.find((c) => c.medium === 'radio' && keptRegions(state, c).length > 0);
  const keep = radio && state.channels.length < MAX_PLAYER_CHANNELS ? [radio.id] : [];
  const terms = wholeTakeoverTerms(state, rival, keep);
  const gain = terms.revenue - terms.fees - terms.salaries;
  const net = terms.price - terms.money;
  if (gain <= 0 || net > WHOLE_TAKEOVER.paybackYears * gain) return state;
  const shortfall = net - (state.money - dividendReserve(state) - TAKEOVER_BUFFER);
  let bought: GameState;
  if (shortfall <= 0) {
    bought = attempt(state, (x) => takeOverRival(x, rival.id, keep));
  } else {
    // The gap is borrowed (#482): one loan over 48 months, when its interest still pays back and the instalment fits the gain.
    if (leftOut('loans') || state.loan) return state;
    const amount = Math.max(LOAN.minAmount, Math.ceil(shortfall / 10_000) * 10_000);
    const instalment = loanPayment(amount, TAKEOVER_LOAN_MONTHS);
    const interest = instalment * TAKEOVER_LOAN_MONTHS - amount;
    if (amount > maxLoan(state) || net + interest > WHOLE_TAKEOVER.paybackYears * gain || instalment > gain / 12) return state;
    bought = attempt(state, (x) => {
      const loan = takeLoan(x, amount, TAKEOVER_LOAN_MONTHS);
      return loan.ok ? takeOverRival(loan.state, rival.id, keep) : loan;
    });
  }
  return bought !== state && radio ? staffTakenOver(bought, radio.name) : bought;
}

/**
 * Once a month the growers take a licence's transmitter up a step when it pays back (#478): of the steps whose price is within `paybackYears` of
 * what they add a year (the channel's revenue in the region times the rise in reach and appeal), the one with the lowest price for each euro of
 * that gain. Cash after the purchase must stay above the dividend reserve and a buffer. At most one a month.
 */
export function upgradeTransmitterWhenItPays(state: GameState): GameState {
  if (leftOut('transmitters') || !isFirstOfMonth(state.day) || !isUnlocked(state, 'transmitters')) return state;
  let best: { id: Id; ratio: number } | null = null;
  for (const license of state.licenses) {
    if (transmitterBlocker(state, license.id) !== null) continue;
    const price = transmitterPrice(state, license);
    const gain = transmitterGain(state, license);
    if (gain <= 0 || price > TRANSMITTER.paybackYears * gain || state.money - price < dividendReserve(state) + TAKEOVER_BUFFER) continue;
    if (!best || price / gain < best.ratio) best = { id: license.id, ratio: price / gain };
  }
  const chosen = best;
  return chosen ? attempt(state, (x) => upgradeTransmitter(x, chosen.id)) : state;
}

/** Gives a channel taken over with a rival its studios, a manager and crews for the shows it came with; closes it when the building has no room for the studios (#477). */
function staffTakenOver(state: GameState, name: string): GameState {
  let s = setUpMasterControl(state);
  const channel = s.channels.find((c) => c.name === name);
  if (!channel) return s;
  const shows = SLOTS_BY_REACH.map((slot) => s.shows.find((x) => x.id === channel.schedule[slot])).filter((x): x is NonNullable<typeof x> => !!x && getGenre(x.genre).kind !== 'licensed');
  const kinds = [...new Set(shows.map((x) => getGenre(x.genre).studio))];
  if (!masterControlRoom(s) || !kinds.every((type) => placeFor(s, type) || hasLetStudio(s, type))) return attempt(s, (x) => closeChannel(x, channel.id));
  const studios: Partial<Record<RoomType, string>> = {};
  for (const type of kinds) {
    const built = buyOutToUse(s, type) ?? setUpStudio(s, type);
    studios[type] = built.lastId!;
    s = built;
  }
  // Journalists for its news, sports and talk shows, producers for the rest (#700).
  for (const role of ['production', 'journalist'] as const) {
    const mine = shows.filter((x) => crewRole(x.genre) === role);
    const spare = s.employees.filter((e) => e.role === role && hasCapacity(s, e.id)).length;
    s = hireBest(s, role, Math.max(0, mine.reduce((n, x) => n + getGenre(x.genre).requiredStaff, 0) - spare), crewValue(mine.map((x) => x.genre)));
  }
  const writers = shows.reduce((n, x) => n + (getGenre(x.genre).writers?.needed ?? 0), 0);
  if (writers > 0) s = hireBest(s, 'writer', writers);
  const before = new Set(state.employees.map((e) => e.id));
  s = hireBest(s, 'channelManager', 1);
  s = ensureDesks(s);
  const manager = s.employees.find((e) => e.role === 'channelManager' && !before.has(e.id));
  if (manager) s = attempt(s, (x) => setChannelManager(x, channel.id, manager.id));
  for (const show of shows) {
    const genre = getGenre(show.genre);
    const value = crewValue([show.genre]);
    const staff = s.employees.filter((e) => e.role === crewRole(show.genre) && hasCapacity(s, e.id)).sort((a, b) => value(b) - value(a)).slice(0, genre.requiredStaff);
    const writing = s.employees.filter((e) => e.role === 'writer' && hasCapacity(s, e.id)).sort((a, b) => b.skill - a.skill).slice(0, genre.writers?.needed ?? 0);
    s = attempt(s, (x) => updateShow(x, show.id, { name: show.name, genre: show.genre, hostId: show.hostId, staffIds: staff.map((e) => e.id), writerIds: writing.map((e) => e.id), studioId: studios[genre.studio] ?? null }));
  }
  return stockRecords(s, shows.map((x) => x.genre));
}

/** Grows like the growth bot, but its second station is aimed at other audiences than its first: the way to grow the wiki's article “Growing” describes. */
const networkBotMoves = (state: GameState): GameState => {
  if (state.day === 0) return staffSupport(setUpFirstStation(state, true));
  const s = breakInOnStories(staffMoves(acceptGoodOffers(keepHosts(state))));
  return isFirstOfMonth(s.day) ? takeOverWhenItPays(growRadio(s, true, TALK_STATION)) : s;
};

/** Grows like the growth bot but never hires support staff or builds a canteen. */
const noSupportBotMoves = (state: GameState): GameState => {
  if (state.day === 0) return setUpFirstStation(state, true);
  const s = acceptGoodOffers(keepHosts(state));
  return isFirstOfMonth(s.day) ? growRadio(s, false) : s;
};

/**
 * Keeps up with technology: hires researchers, researches each tech once it is
 * possible (`yearsEarly` before its historical year), and upgrades outdated equipment.
 */
function keepUp(state: GameState, researchers: number, yearsEarly: number, reserve = 100_000, saveFor: readonly TechId[] = []): GameState {
  let s = state;
  const month = Math.round(s.day / 30.44);
  const have = s.employees.filter((e) => e.role === 'researcher').length;
  if (month >= 3 && have < researchers && s.money > reserve) s = ensureDesks(hireBest(s, 'researcher', researchers - have));
  const year = toCalendarDate(s.day).year;
  // A bot that researches early opens the next decade as soon as it can; one that waits for the years never needs to.
  const next = nextDecade(s);
  if (yearsEarly > 0 && next !== null && next - yearsEarly <= year && !decadeBlocker(s, next)) s = attempt(s, (x) => openDecade(x, next));
  // A bot that is saving for techs (the TV bot, for the formats of its first shows) spends nothing else until it has them.
  for (const tech of saveFor) if (!s.techs.includes(tech)) s = attempt(s, (x) => research(x, tech));
  for (const tech of TECHS.filter((t) => t.year - yearsEarly <= year && saveFor.every((id) => s.techs.includes(id)))) {
    if (!researchBlocker(s, tech)) s = attempt(s, (x) => research(x, tech.id));
  }
  for (const room of s.rooms.filter((r) => outdatedItems(s, r).length > 0)) {
    if (s.money - upgradeCost(s, room.roomId) > reserve) s = attempt(s, (x) => upgradeEquipment(x, room.roomId));
  }
  return s;
}

/** Once the company has two channels and `budget` in the bank, a music scheduling office with one scheduler in it (0.18.0), the way the post room gets its clerk. */
function runScheduling(state: GameState, budget: number): GameState {
  let s = state;
  if (leftOut('scheduling') || s.channels.length < 2 || s.money < budget) return s;
  if (!canHire(s, 'scheduler')) return s;
  if (!s.rooms.some((r) => r.type === 'musicSchedulingOffice')) {
    if (!placeFor(s, 'musicSchedulingOffice')) return s;
    s = setUpStudio(s, 'musicSchedulingOffice');
  }
  if (!s.employees.some((e) => e.role === 'scheduler') && s.candidates.some((c) => c.role === 'scheduler')) s = hireBest(s, 'scheduler', 1);
  return s;
}

/**
 * Lawsuits (0.19.0): with three or more shows that can be sued on the air, a lawyer at a workstation; and a case is settled when
 * the chance of losing it is above a half and the money is there. The growers set the tone of those shows in `setTones` (#458);
 * every other bot leaves every show on the normal tone.
 */
function defendShows(state: GameState): GameState {
  let s = state;
  const sueable = s.shows.filter((show) => lawsuitSource(show.genre) !== null && s.channels.some((c) => c.schedule.includes(show.id)));
  if (!leftOut('lawyer') && sueable.length >= 3 && !s.employees.some((e) => e.role === 'lawyer') && s.candidates.some((c) => c.role === 'lawyer') && s.money > 100_000) {
    s = ensureDesks(hireBest(s, 'lawyer', 1));
  }
  const desked = employeesWithDesk(s);
  for (const lawsuit of s.lawsuits) {
    if (lawsuit.side === 'by') continue; // a case it brought goes to court
    if (lossChance(s, desked) > 0.5 && s.money > settlement(s, desked, lawsuit) * 2) s = attempt(s, (x) => settleCase(x, lawsuit.id));
  }
  // It sues the rival that lured a host away while its chance of winning is above a half (#552).
  if (winChance(s, desked) > 0.5) for (const claim of s.contractClaims) s = attempt(s, (x) => sueRival(x, claim.id));
  return s;
}

// --- Social accounts, tone, the ad dial and breaking news (#458) ---

/** Cash a bot wants in hand before it opens social media accounts (#458). */
const SOCIAL_MONEY = 200_000;

/** A social media account for every channel once Social media is researched and 200k is in hand, with a marketer hired for each that has none free (#458). Never closed again. */
function openSocialAccounts(state: GameState): GameState {
  if (leftOut('socialAccounts') || !state.techs.includes('socialMedia') || state.money < SOCIAL_MONEY) return state;
  return state.channels
    .filter((c) => !c.social)
    .reduce((s, channel) => {
      const free = freeMarketer(s, employeesWithDesk(s)) ? s : ensureDesks(hireBest(s, 'marketing', 1));
      return attempt(free, (x) => openSocialAccount(x, channel.id));
    }, state);
}

/**
 * The tone of the shows that can be sued (#458): bold while a lawyer is at a desk and no case is pending against the show, normal
 * while one is, and normal everywhere without a lawyer. It only changes a show whose tone is not what it should be.
 */
function setTones(state: GameState): GameState {
  if (leftOut('tone')) return state;
  const lawyer = state.employees.some((e) => e.role === 'lawyer' && employeesWithDesk(state).has(e.id));
  return state.shows
    .filter((show) => lawsuitSource(show.genre) !== null)
    .reduce((s, show) => {
      const tone = lawyer && !s.lawsuits.some((l) => l.showId === show.id) ? 'bold' : 'normal';
      return show.tone === tone ? s : attempt(s, (x) => setShowTone(x, show.id, tone));
    }, state);
}

/**
 * The ad minutes dial (#458): a step a month towards what sold best yesterday. Each slot's demand is the dial less what went unsold; a
 * slot with nothing unsold would take more. A minute earns what sells at it, times how much listeners like the breaks at that dial, over
 * the slot's listeners. Never above 5, the limit from 1972, so the bot never breaks the law.
 */
function setAdDials(state: GameState): GameState {
  const day = state.lastDay;
  if (leftOut('adMinutes') || !day) return state;
  return state.channels.reduce((s, channel) => {
    const slots = day.channels.find((c) => c.channelId === channel.id && c.isPlayer)?.slots.filter((slot) => slot.listeners > 0) ?? [];
    if (slots.length === 0) return s;
    const score = (dial: number) => slots.reduce((sum, slot) => sum + slot.listeners * Math.min(dial, slot.unsold ? channel.adMinutes - slot.unsold : Infinity) * adAppeal(dial), 0);
    const top = Math.min(ADS.neutral, adLimit(s.day));
    let best = channel.adMinutes;
    for (let dial = ADS.min; dial <= top; dial += ADS.step) if (score(dial) > score(best) + 1e-9) best = dial;
    const next = channel.adMinutes + Math.sign(best - channel.adMinutes) * ADS.step;
    return next === channel.adMinutes ? s : attempt(s, (x) => setAdMinutes(x, channel.id, next));
  }, state);
}

/** Cash a bot has before it puts journalists on a story: they work at half strength on their shows meanwhile (#620). */
const STORY_RESERVE = 150_000;

/**
 * Plays the race for a story that is breaking (#458, #620): puts up to two journalists on it, best skill first (a beat that matches its genre
 * first), those with no investigation to pause. Then breaks it in the slot that had the fewest listeners yesterday, on all channels, without a
 * sponsor contract where it can: at full progress, or from 80% when a rival is to run it within a day, or when the race is nearly over.
 */
function breakInOnStories(state: GameState): GameState {
  const story = leadStory(state);
  if (leftOut('breakingNews') || !story || story.brokeOn !== undefined) return state;
  let s = state;
  if (story.journalistIds.length === 0 && story.progress < 1 && s.money >= STORY_RESERVE) {
    const beat = getStoryGenre(story.genre).beat;
    const crew = s.employees
      .filter((e) => e.role === 'journalist' && !investigationOf(s, e.id))
      .sort((a, b) => Number(b.beat === beat && b.seniority !== 'junior') - Number(a.beat === beat && a.seniority !== 'junior') || b.skill - a.skill)
      .slice(0, 2)
      .map((e) => e.id);
    if (crew.length > 0) s = attempt(s, (x) => assignToStory(x, crew));
  }
  const now = leadStory(s)!;
  const due = Object.values(now.rivalsOn).some((day) => day > s.day - 1 && day <= s.day + 1);
  const late = s.day + 2 >= now.until;
  if (now.progress < BREAKING.breakAt || (now.progress < 1 && !due && !late)) return s;
  const listeners = (slot: number) => s.channels.reduce((sum, channel) => sum + (s.lastDay?.channels.find((c) => c.channelId === channel.id)?.slots[slot]?.listeners ?? 0), 0);
  const contracted = (slot: number) => s.channels.some((channel) => s.contracts.some((c) => c.showId === channel.schedule[slot]));
  const pick = SLOTS.map((_, slot) => slot)
    .filter((slot) => breakInBlocker(s, slot) === null)
    .sort((a, b) => Number(contracted(a)) - Number(contracted(b)) || listeners(a) - listeners(b))[0];
  return pick === undefined ? s : attempt(s, (x) => breakIn(x, pick));
}

// --- Training, the talent programme, promotions and coaching (#455) ---

/** Staff the company has before a bot builds a workshop (#455). */
const WORKSHOP_STAFF = 20;
/** Cash a bot keeps after a course, a workshop or the talent programme (#455). */
const TRAINING_RESERVE = 150_000;
/** Staff at or above this skill are not sent on a course (#455). */
const COURSE_BELOW = 70;
/** Points of host skill a candidate must have over the weakest host on air to take their place (#455). */
const CANDIDATE_GAP = 15;
/** Points a talent programme graduate must have over the weakest host on air to take their place (#455). */
const GRADUATE_GAP = 5;
/** Days after the programme a graduate who is not needed waits before they are let go (#455): three months. */
const GRADUATE_WAIT = 90;
/** Points a head of production from inside may be behind the best candidate (#455). */
const PROMOTE_WITHIN = 5;
/** Cash a bot wants in hand to hire a psychologist (#455). */
const COACHING_MONEY = 100_000;

const onSchedule = (state: GameState, showId: Id) => state.channels.some((c) => c.schedule.includes(showId));
/** A host who presents no show, is not away on the talent programme or a course, has not given notice, and is not held to their contract or let go at its end (#551). */
const freeHosts = (state: GameState) =>
  state.employees.filter((e) => e.role === 'host' && !e.leaving && !e.contract?.held && !e.contract?.ending && e.talentUntil == null && e.trainingUntil == null && !state.shows.some((x) => x.hostId === e.id));

/** Shows left on a contract at or under which a bot lets the contract run out instead of firing and paying a fine (#551). */
const LET_RUN_OUT = 30;

/** Lets a host go: when their contract has 30 shows or fewer left it is ended and runs out, otherwise they are fired, for the fine and severance (#551). */
function letHostGo(state: GameState, host: Employee): GameState {
  const left = showsLeft(state, host);
  return left !== null && left <= LET_RUN_OUT ? attempt(state, (x) => endContract(x, host.id)) : attempt(state, (x) => fire(x, host.id));
}

/** Builds a workshop and hires its talent manager at 20 staff and 150k; the TV bots wait for their TV channel, so the workshop never takes the place of the kids' studio (#455). */
function runWorkshop(state: GameState, waitingForTv: boolean): GameState {
  if (leftOut('training') || waitingForTv || state.employees.length < WORKSHOP_STAFF || state.money < TRAINING_RESERVE) return state;
  try {
    let s = state;
    if (!s.rooms.some((r) => r.type === 'workshop')) {
      if (!placeFor(s, 'workshop')) return state;
      s = setUpStudio(s, 'workshop');
    }
    if (!s.employees.some((e) => e.role === 'talentManager')) s = seat(hireBest(s, 'talentManager', 1));
    return s;
  } catch {
    return state;
  }
}

/** Sends whoever works on a scheduled show and has a skill under 70 on a course, the weakest first, while 150k is left after each one (#455). */
function trainStaff(state: GameState): GameState {
  if (leftOut('training')) return state;
  const shows = state.shows.filter((x) => onSchedule(state, x.id));
  const working = new Set<Id>(shows.flatMap((x) => [...(x.hostId ? [x.hostId] : []), ...x.staffIds, ...x.writerIds]));
  return state.employees
    .filter((e) => working.has(e.id) && e.skill < COURSE_BELOW)
    .sort((a, b) => a.skill - b.skill)
    .reduce((s, e) => {
      const now = s.employees.find((x) => x.id === e.id)!;
      return trainingBlocker(s, now) === null && s.money - trainingCost(s, now) >= TRAINING_RESERVE ? attempt(s, (x) => sendOnTraining(x, e.id)) : s;
    }, state);
}

/**
 * Puts a weak host through the talent programme: with a workshop, and nobody in it or waiting free, it hires the cheapest host of skill 40
 * or less with a specialty in a genre of the bot's shows and sends them. Every host a bot has presents a show, so none would qualify otherwise.
 * The try is played on a copy and kept only when the programme takes them, so a failed one costs nothing (#455).
 */
function useTalentProgramme(state: GameState): GameState {
  if (leftOut('training') || workshops(state).length === 0 || state.employees.some((e) => e.talentUntil != null) || freeHosts(state).length > 0) return state;
  const genres = new Set(state.shows.map((x) => x.genre));
  const host = state.candidates
    .filter((c) => c.role === 'host' && c.skill <= TALENT.maxSkill && c.specialties.some((g) => genres.has(g)))
    .sort((a, b) => a.salary - b.salary)[0];
  if (!host) return state;
  const hired = attempt(state, (x) => hire(x, host.id));
  const newcomer = hired.employees.find((e) => e.role === 'host' && !state.employees.some((o) => o.id === e.id));
  if (hired === state || !newcomer || hired.money - talentCost(newcomer) < TRAINING_RESERVE) return state;
  const hostId = newcomer.id;
  const sent = attempt(hired, (x) => sendToTalentProgramme(x, hostId));
  return sent === hired ? state : sent;
}

/**
 * Lets the weakest host on air go for a better one, once a month: a free host (a talent programme graduate) first, who must have 5 points
 * more, otherwise a candidate with 15 more. The show gets the new host, then the old one is let go with severance. A free host nobody needs
 * three months after the programme is let go too, so nobody is paid to sit idle (#455).
 */
function replaceWeakHost(state: GameState): GameState {
  let s = state;
  const onAir = s.shows.filter((x) => x.hostId && hasHost(getGenre(x.genre)) && onSchedule(s, x.id));
  const weakest = onAir
    .map((show) => ({ show, host: s.employees.find((e) => e.id === show.hostId) }))
    .filter((x): x is { show: GameState['shows'][number]; host: Employee } => !!x.host && !x.host.leaving && x.host.trainingUntil == null)
    .sort((a, b) => hostSkill(a.host, a.show.genre) - hostSkill(b.host, b.show.genre))[0];
  if (weakest) {
    const { show, host } = weakest;
    const have = hostSkill(host, show.genre) * 100;
    const free = freeHosts(s).sort((a, b) => hostSkill(b, show.genre) - hostSkill(a, show.genre))[0];
    const candidate = s.candidates.filter((c) => c.role === 'host').sort((a, b) => hostSkill(b, show.genre) - hostSkill(a, show.genre))[0];
    let nextId: Id | null = null;
    let hired = s;
    if (free && hostSkill(free, show.genre) * 100 >= have + GRADUATE_GAP) nextId = free.id;
    else if (candidate && hostSkill(candidate, show.genre) * 100 >= have + CANDIDATE_GAP && s.money > TRAINING_RESERVE) {
      hired = attempt(s, (x) => hire(x, candidate.id));
      nextId = hired === s ? null : (hired.employees.find((e) => e.role === 'host' && !s.employees.some((o) => o.id === e.id))?.id ?? null);
    }
    if (nextId) {
      const swapped = attempt(seat(hired), (x) => updateShow(x, show.id, { name: show.name, genre: show.genre, hostId: nextId, staffIds: show.staffIds, writerIds: show.writerIds, editorIds: show.editorIds, jury: show.jury, studioId: show.studioId }));
      if (swapped.shows.find((x) => x.id === show.id)?.hostId === nextId) {
        // The old host may present another show: then they stay.
        s = swapped.shows.some((x) => x.hostId === host.id) ? swapped : letHostGo(swapped, host);
      }
    }
  }
  const idle = freeHosts(s).find((e) => s.day > e.hiredOn + TALENT.days + GRADUATE_WAIT);
  return idle ? letHostGo(s, idle) : s;
}

/**
 * The head of production: a production person or writer is promoted from inside when they are within 5 points of the best candidate,
 * and the show they led is covered the next day. Otherwise the best candidate is hired, as before (#455).
 */
function promoteOrHire(state: GameState): GameState {
  const manager = state.candidates.filter((c) => c.role === 'manager' && c.department === 'production').sort((a, b) => b.skill - a.skill)[0];
  if (!manager) return state;
  const inside = leftOut('promotions')
    ? undefined
    : state.employees
        .filter((e) => (e.role === 'production' || e.role === 'journalist' || e.role === 'writer') && promotionBlocker(state, e) === null)
        .sort((a, b) => b.skill - a.skill)[0];
  if (inside && inside.skill >= manager.skill - PROMOTE_WITHIN) {
    const promoted = attempt(state, (x) => promote(x, inside.id));
    if (promoted !== state) return seat(promoted);
  }
  return ensureDesks(attempt(state, (x) => hire(x, manager.id)));
}

/** The pieces a bot hangs or stands in a manager's office to meet their demand for something nice, the dearest first (0.25.0, #671). */
const OFFICE_PIECES = ['oilPainting', 'aquarium', 'dresser'] as const;

/**
 * Monthly (0.25.0, #671): a manager who wants something nice to look at gets the dearest piece that fits, while 150k stays in the bank. The bots
 * don't move rooms or make them bigger, so the size and floor demands stay unmet.
 */
function furnishManagers(state: GameState): GameState {
  if (!isFirstOfMonth(state.day) || state.money < TRAINING_RESERVE) return state;
  let s = state;
  for (const e of state.employees) {
    for (let round = 0; round < OFFICE_PIECES.length; round++) {
      const worth = demandsOf(s, e).find((d) => d.kind === 'worth');
      const room = ownDesk(s, e)?.room;
      if (!worth || worth.met || !room || s.money < TRAINING_RESERVE) break;
      let next: GameState | null = null;
      for (const type of OFFICE_PIECES) {
        const result = autoPlaceFurniture(s, room.roomId, type);
        if (result.ok) {
          next = result.state;
          break;
        }
      }
      if (!next) break;
      s = next;
    }
    // A manager who wants a parking space of their own gets one (#673); a lot with no free bay just waits.
    if (s.money >= TRAINING_RESERVE && demandsOf(s, e).some((d) => d.kind === 'parking' && !d.met)) s = attempt(s, (x) => giveParkingBay(x, e.id));
  }
  return s;
}

/** The pieces a bot hangs or stands in a host's dressing room to meet their demand for a better one, the dearest first (0.25.0, #672). */
const DRESSING_PIECES = ['oilPainting', 'flatScreen', 'dresser', 'couch'] as const;

/**
 * Monthly (0.25.0, #672): the most famous host who wants a dressing room of their own gets one, furnished and set for them, while 150k stays in
 * the bank. A host who wants it better gets pieces in it, and above fame 80 toilets beside it. The bots never make a room bigger, and a floor
 * with no place left just waits.
 */
function dressHosts(state: GameState): GameState {
  if (!isFirstOfMonth(state.day) || state.money < TRAINING_RESERVE) return state;
  let s = state;
  const hosts = state.employees.filter((e) => e.role === 'host').sort((a, b) => b.fame - a.fame || a.hiredOn - b.hiredOn);
  const unmet = (id: Id, kind: string) => {
    const host = s.employees.find((e) => e.id === id);
    return !!host && demandsOf(s, host).some((d) => d.kind === kind && !d.met);
  };
  const host = hosts.find((e) => unmet(e.id, 'room'));
  if (host) {
    try {
      // A room set for them that lacks something is finished before another is built.
      let roomId = s.rooms.find((r) => r.type === 'dressingRoom' && r.hostId === host.id)?.roomId;
      if (!roomId) {
        const plan = placeFor(s, 'dressingRoom');
        if (!plan) return s;
        const built = must(buildRoom(s, { ...plan, type: 'dressingRoom' }));
        roomId = built.lastId!;
        s = must(setRoomHost(built, roomId, host.id));
      }
      s = must(addMissingEquipment(s, roomId));
    } catch {
      // No money or no place today: try again next month.
      return s;
    }
  }
  for (const e of hosts) {
    const room = s.rooms.find((r) => r.type === 'dressingRoom' && r.hostId === e.id);
    if (!room) continue;
    for (let round = 0; round < DRESSING_PIECES.length && unmet(e.id, 'size') && s.money >= TRAINING_RESERVE; round++) {
      const next = DRESSING_PIECES.map((type) => autoPlaceFurniture(s, room.roomId, type)).find((r) => r.ok);
      if (!next?.ok) break;
      s = next.state;
    }
    if (unmet(e.id, 'toilet') && s.money >= TRAINING_RESERVE) {
      const plan = proposeBeside(s, room.roomId, 'toilets');
      if (!plan) continue;
      try {
        const built = must(buildRoom(s, { ...plan, type: 'toilets' }));
        s = must(addMissingEquipment(built, built.lastId!));
      } catch {
        // Try again next month.
      }
    }
  }
  return s;
}

/** Promotes everyone whose skill is past their grade, one grade each time, while 150k stays in the bank (0.24.0, #558). */
function promoteGrades(state: GameState): GameState {
  if (leftOut('grades') || state.money < TRAINING_RESERVE) return state;
  let s = state;
  for (const e of state.employees) {
    if (seniorityBlocker(e) === null && s.money >= TRAINING_RESERVE) s = attempt(s, (x) => promoteGrade(x, e.id));
  }
  return s;
}

/**
 * Monthly: when a channel's best-slot show has no senior producer and another show has one, one producer of each swap places (#559), the
 * way a player would on the show's page. Kept only when both shows still stand; `leftOut('grades')` turns it off.
 */
export function seniorsToBestSlot(state: GameState): GameState {
  if (leftOut('grades') || !isFirstOfMonth(state.day)) return state;
  let s = state;
  const staffOf = (st: GameState, show: Show) => st.employees.filter((e) => show.staffIds.includes(e.id));
  for (const channel of state.channels) {
    const bestId = s.channels.find((c) => c.id === channel.id)?.schedule[bestSlotOf(s, channel)];
    const best = s.shows.find((x) => x.id === bestId);
    if (!best || isLicensed(best.genre) || !lacksSenior(s, best)) continue;
    // One job only (#704): a journalist show swaps journalists, any other show producers, as updateShow allows nothing else.
    const job = crewRole(best.genre);
    const beat = getGenre(best.genre).beat;
    const crew = (st: GameState, show: Show) => staffOf(st, show).filter((e) => e.role === job);
    const donor = s.shows.find((x) => x.id !== best.id && !isLicensed(x.genre) && crew(s, x).some((e) => e.seniority === 'senior') && crew(s, x).some((e) => !isSenior(e)));
    if (!donor) continue;
    // A senior journalist of the show's beat comes first.
    const seniors = crew(s, donor).filter((e) => e.seniority === 'senior');
    const senior = seniors.find((e) => e.beat === beat) ?? seniors[0]!;
    const junior = crew(s, best).find((e) => !isSenior(e));
    if (!junior) continue;
    if (best.staffIds.includes(senior.id) || donor.staffIds.includes(junior.id)) continue;
    const swap = (x: GameState, show: Show, out: Id, into: Id) => updateShow(x, show.id, { name: show.name, genre: show.genre, hostId: show.hostId, staffIds: show.staffIds.map((id) => (id === out ? into : id)), writerIds: show.writerIds, editorIds: show.editorIds, jury: show.jury, studioId: show.studioId });
    const first = attempt(s, (x) => swap(x, best, junior.id, senior.id));
    if (first === s) continue;
    const second = attempt(first, (x) => swap(x, first.shows.find((y) => y.id === donor.id)!, senior.id, junior.id));
    if (second !== first) s = second;
  }
  return s;
}

/** Whether a journalist is a mentor on a show: a medior or senior of the show's beat (#702). */
const mentors = (e: Employee, beat: ReturnType<typeof getGenre>['beat']) => e.role === 'journalist' && e.seniority !== 'junior' && e.beat === beat;

/**
 * Monthly (#704): a junior journalist on a show with no medior or senior of its beat swaps places with a mentor of another show of the same
 * beat that has two, so the junior learns twice as fast (#702) and the other show still has one. Kept only when both shows still stand.
 * `leftOut('mentoring')` turns it off.
 */
export function pairJuniors(state: GameState): GameState {
  if (leftOut('mentoring') || !isFirstOfMonth(state.day)) return state;
  let s = state;
  const edit = (x: GameState, show: Show, out: Id, into: Id) =>
    updateShow(x, show.id, { name: show.name, genre: show.genre, hostId: show.hostId, staffIds: show.staffIds.map((id) => (id === out ? into : id)), writerIds: show.writerIds, editorIds: show.editorIds, jury: show.jury, studioId: show.studioId });
  const crew = (st: GameState, show: Show) => st.employees.filter((e) => e.role === 'journalist' && show.staffIds.includes(e.id));
  for (const show of state.shows) {
    const beat = getGenre(show.genre).beat;
    if (!beat || isLicensed(show.genre)) continue;
    const here = s.shows.find((x) => x.id === show.id)!;
    const junior = crew(s, here).find((e) => e.seniority === 'junior');
    if (!junior || crew(s, here).some((e) => mentors(e, beat))) continue;
    const other = s.shows.find((x) => x.id !== here.id && !isLicensed(x.genre) && getGenre(x.genre).beat === beat && !x.staffIds.includes(junior.id) && crew(s, x).filter((e) => mentors(e, beat)).length >= 2);
    if (!other) continue;
    const mentor = crew(s, other).find((e) => mentors(e, beat) && !here.staffIds.includes(e.id));
    if (!mentor) continue;
    const first = attempt(s, (x) => edit(x, here, junior.id, mentor.id));
    if (first === s) continue;
    const second = attempt(first, (x) => edit(x, first.shows.find((y) => y.id === other.id)!, mentor.id, junior.id));
    if (second !== first) s = second;
  }
  return s;
}

/**
 * Monthly (#704): each senior journalist who leads no report starts one on the player's news show with the most listeners yesterday that has no report open, with up to
 * INVESTIGATIONS.mediorsMax mediors from shows outside a channel's best slot, so the half strength falls on the smaller shows. Needs 150k in hand.
 * `leftOut('investigations')` turns it off.
 */
export function startInvestigations(state: GameState): GameState {
  if (leftOut('investigations') || !isFirstOfMonth(state.day) || state.money < TRAINING_RESERVE) return state;
  const listeners = new Map<Id, number>();
  for (const channel of state.lastDay?.channels ?? []) {
    if (!channel.isPlayer) continue;
    for (const slot of channel.slots) if (slot.showId) listeners.set(slot.showId, (listeners.get(slot.showId) ?? 0) + slot.listeners);
  }
  const news = state.shows
    .filter((x) => isNewsGenre(getGenre(x.genre)) && state.channels.some((c) => c.schedule.includes(x.id)))
    .sort((a, b) => (listeners.get(b.id) ?? 0) - (listeners.get(a.id) ?? 0));
  const bestShows = new Set(state.channels.map((c) => c.schedule[bestSlotOf(state, c)]));
  let s = state;
  for (const lead of state.employees.filter((e) => e.role === 'journalist' && e.seniority === 'senior')) {
    if (investigationOf(s, lead.id)) continue;
    // One report a show at a time: a second one for the same show would air the same day and take its place in vain.
    const target = news.find((x) => !s.investigations.some((i) => i.showId === x.id));
    if (!target) break;
    const spare = s.employees.filter(
      (e) => e.role === 'journalist' && e.seniority === 'medior' && !investigationOf(s, e.id) && !s.shows.some((x) => bestShows.has(x.id) && x.staffIds.includes(e.id)),
    );
    const next = attempt(s, (x) => startInvestigation(x, lead.id, spare.slice(0, INVESTIGATIONS.mediorsMax).map((e) => e.id), target.id));
    if (next !== s) s = next;
  }
  return s;
}

/**
 * Monthly (0.24.0, #561): whoever has done the same work for two years (BOREDOM.after) gets new work, the way a player would. Producers, writers
 * and editors swap shows with someone of their role on another show; engineers swap stations; salespeople swap jobs when both have the grade for
 * the new one. Marketers are left alone (their campaigns run on). A station with one show cannot rotate. `leftOut('rotation')` turns it off.
 */
function rotateStaff(state: GameState): GameState {
  if (leftOut('rotation') || !isFirstOfMonth(state.day)) return state;
  let s = state;
  const stale = (e: Employee) => e.sameWorkSince !== undefined && state.day - e.sameWorkSince >= BOREDOM.after;
  const field = { production: 'staffIds', journalist: 'staffIds', writer: 'writerIds', editor: 'editorIds' } as const;
  const edit = (x: GameState, show: Show, key: (typeof field)[keyof typeof field], out: Id, into: Id) =>
    updateShow(x, show.id, { name: show.name, genre: show.genre, hostId: show.hostId, staffIds: show.staffIds, writerIds: show.writerIds, editorIds: show.editorIds, jury: show.jury, studioId: show.studioId, [key]: show[key].map((id) => (id === out ? into : id)) });
  for (const e of state.employees.filter(stale)) {
    const now = s.employees.find((x) => x.id === e.id);
    if (!now || !stale(now)) continue;
    if (e.role === 'production' || e.role === 'journalist' || e.role === 'writer' || e.role === 'editor') {
      const key = field[e.role];
      const mine = s.shows.find((x) => !isLicensed(x.genre) && x[key].includes(e.id));
      // A journalist swaps with a journalist, a producer with a producer (#700).
      const other = s.shows.find((x) => x.id !== mine?.id && !isLicensed(x.genre) && !x[key].includes(e.id) && x[key].length > 0 && s.employees.some((p) => p.role === e.role && x[key].includes(p.id) && !mine?.[key].includes(p.id)));
      if (!mine || !other) continue;
      const partner = s.employees.find((p) => p.role === e.role && other[key].includes(p.id) && !mine[key].includes(p.id));
      if (!partner) continue;
      const first = attempt(s, (x) => edit(x, mine, key, e.id, partner.id));
      if (first === s) continue;
      const second = attempt(first, (x) => edit(x, first.shows.find((y) => y.id === other.id)!, key, partner.id, e.id));
      if (second !== first) s = second;
    } else if (e.role === 'engineer') {
      const mine = s.channels.find((c) => c.engineerId === e.id);
      const other = s.channels.find((c) => c.id !== mine?.id && c.engineerId && c.engineerId !== e.id);
      if (!mine || !other) continue;
      const partnerId = other.engineerId!;
      let swapped = attempt(s, (x) => setChannelEngineer(x, mine.id, null));
      swapped = attempt(swapped, (x) => setChannelEngineer(x, other.id, null));
      swapped = attempt(swapped, (x) => setChannelEngineer(x, mine.id, partnerId));
      swapped = attempt(swapped, (x) => setChannelEngineer(x, other.id, e.id));
      if (swapped.channels.find((c) => c.id === mine.id)?.engineerId === partnerId && swapped.channels.find((c) => c.id === other.id)?.engineerId === e.id) s = swapped;
    } else if (e.role === 'sales') {
      const job = e.salesJob ?? 'deals';
      const partner = s.employees.find((p) => p.id !== e.id && p.role === 'sales' && (p.salesJob ?? 'deals') !== job && !p.leaving);
      if (!partner) continue;
      const partnerJob = partner.salesJob ?? 'deals';
      if (salesJobFactor({ ...e, salesJob: partnerJob }) < 1 || salesJobFactor({ ...partner, salesJob: job }) < 1) continue;
      const first = attempt(s, (x) => setSalesJob(x, e.id, partnerJob));
      const second = attempt(first, (x) => setSalesJob(x, partner.id, job));
      if (first !== s && second !== first) s = second;
    }
  }
  return s;
}

/**
 * A host who is unsafe to work with (0.22.0, #259) is coached by a psychologist: one at a desk is used, or one is hired and given a desk
 * when 100k is in hand, all on a copy kept only when the coaching starts. Without one the host is let go at once. The psychologist is
 * let go, with severance, once nobody needs them: a host turns unsafe about once a decade (#455).
 */
function coachUnsafeHost(state: GameState): GameState {
  /** The psychologist works in a room of their own (0.25.0, #613): built, with its chair and couch, when there is none. */
  const psychologistRoom = (s: GameState): GameState => {
    if (s.rooms.some((r) => r.type === 'psychologistRoom') || !placeFor(s, 'psychologistRoom')) return s;
    try {
      return setUpStudio(s, 'psychologistRoom');
    } catch {
      return s;
    }
  };
  if (leftOut('coaching')) return letUnsafeHostGo(state);
  const unsafe = unsafeHost(state);
  if (!unsafe) {
    const psychologist = state.employees.find((e) => e.role === 'psychologist');
    return psychologist ? attempt(state, (x) => fire(x, psychologist.id)) : state;
  }
  if (isCoached(unsafe)) return state;
  const coach = (s: GameState) => attempt(s, (x) => coachHost(x, unsafe.id));
  // A psychologist the bot has: at a desk already, or given one now.
  if (state.employees.some((e) => e.role === 'psychologist')) {
    const seated = psychologistRoom(seat(state));
    const coached = coach(seated);
    return coached !== seated ? coached : letUnsafeHostGo(state);
  }
  const pick = state.candidates.find((c) => c.role === 'psychologist');
  if (!state.employees.some((e) => e.role === 'psychologist') && pick && state.money >= COACHING_MONEY) {
    const hired = attempt(state, (x) => hire(x, pick.id));
    if (hired !== state) {
      const started = coach(psychologistRoom(seat(hired)));
      if (started !== hired) return started;
    }
  }
  return letUnsafeHostGo(state);
}

// --- Poaching, brainstorms, flex workers and back-up hosts (#457) ---

/** Cash a bot keeps after the signing fee of a rival's host (#457): the margin `bidOnAuctions` keeps. */
const POACH_RESERVE = 300_000;
/** A bot has one flex worker for every this many staff other than hosts (#457). */
const FLEX_STAFF = 30;
/** Cash a bot wants in hand to take on a flex worker (#457). */
const FLEX_MONEY = 150_000;

/**
 * Signs the host of a rival's show for the weakest host on air in that genre (#457), once a month when the cooldown is over: the most famous
 * rival host whose genre a show of the bot's is on the air in, 15 points better than that show's host, with 300k left after the fee. The show
 * gets the new host, then the old one is let go with severance unless they present another show.
 */
function poachRivalHost(state: GameState): GameState {
  if (leftOut('poaching') || poachCooldown(state) > 0) return state;
  const onAir = state.shows.filter((x) => x.hostId && hasHost(getGenre(x.genre)) && onSchedule(state, x.id));
  const weakOf = (genre: GenreId) =>
    onAir
      .filter((x) => x.genre === genre)
      .map((show) => ({ show, host: state.employees.find((e) => e.id === show.hostId) }))
      .filter((x): x is { show: GameState['shows'][number]; host: Employee } => !!x.host && !x.host.leaving && x.host.trainingUntil == null)
      .sort((a, b) => hostSkill(a.host, genre) - hostSkill(b.host, genre))[0];
  for (const target of poachTargets(state)) {
    const weak = weakOf(target.show.genre);
    if (!weak || target.skill < hostSkill(weak.host, weak.show.genre) * 100 + CANDIDATE_GAP || state.money - target.fee < POACH_RESERVE) continue;
    const signed = attempt(state, (x) => poachHost(x, target.channel.id, target.slot));
    const newcomer = signed.employees.find((e) => !state.employees.some((o) => o.id === e.id));
    if (signed === state || !newcomer) return state;
    const { show, host } = weak;
    const swapped = attempt(seat(signed), (x) => updateShow(x, show.id, { name: show.name, genre: show.genre, hostId: newcomer.id, staffIds: show.staffIds, writerIds: show.writerIds, editorIds: show.editorIds, jury: show.jury, studioId: show.studioId }));
    if (swapped.shows.find((x) => x.id === show.id)?.hostId !== newcomer.id) return signed;
    return swapped.shows.some((x) => x.hostId === host.id) ? swapped : letHostGo(swapped, host);
  }
  return state;
}

/**
 * A consultant's brainstorm for a channel (#457), on the 15th, away from the monthly meetings that take the meeting room on the 1st: when it
 * costs no more than the revamps of the shows `revampStaleShows` would revamp there, and 40k is left after it.
 */
function holdBrainstorms(state: GameState): GameState {
  if (leftOut('brainstorms') || toCalendarDate(state.day).dayOfMonth !== 15) return state;
  return state.channels.reduce((s, channel) => {
    if (brainstormBlocker(s, channel.id) !== null) return s;
    const stale = brainstormShows(s, channel.id).filter((x) => x.freshness < 0.8 && !hasFormat(x.genre)).length;
    const cost = brainstormCost(s, channel.id);
    return cost <= REVAMP_COST * stale && s.money - cost > 40_000 ? attempt(s, (x) => callBrainstorm(x, channel.id)) : s;
  }, state);
}

/** A jingle pack for each radio station whose engineer can make one (#581), on the 15th: it costs only the engineer's time. */
function makeJinglePacks(state: GameState): GameState {
  if (leftOut('jinglePacks') || toCalendarDate(state.day).dayOfMonth !== 15) return state;
  return state.channels.reduce((s, channel) => (jingleBlocker(s, channel.id) === null ? attempt(s, (x) => startJinglePack(x, channel.id)) : s), state);
}

/** The yearly office party (#615), on 15 December in the largest room for it, when 100k is left after it is paid. */
function holdOfficeParty(state: GameState): GameState {
  const date = toCalendarDate(state.day);
  if (leftOut('officeParty') || date.month !== 12) return state;
  const room = partyRooms(state)[0];
  const plan = planParty(state, room?.roomId);
  return room && plan && partyBlocker(state, room.roomId) === null && state.money - plan.cost > 100_000 ? attempt(state, (x) => throwParty(x, room.roomId)) : state;
}

/** The commercials switch on for each audio engineer (#584), on the 15th: sponsors ask, and the engineer makes the commercial by themselves. */
function allowCommercials(state: GameState): GameState {
  if (leftOut('commercials')) return state;
  return state.employees.reduce((s, e) => (e.role === 'engineer' && !e.commercials ? attempt(s, (x) => setCommercials(x, e.id, true)) : s), state);
}

/**
 * A jingle for the best produced TV show (#583), on the 15th after the packs: one audio engineer whose station is not due a pack (or who has none) makes it
 * when the show may have one. It costs only the engineer's time.
 */
function makeTvJingle(state: GameState): GameState {
  if (leftOut('tvJingles') || toCalendarDate(state.day).dayOfMonth !== 15) return state;
  const show = state.shows
    .filter((x) => getGenre(x.genre).medium === 'tv' && !isLicensed(x.genre) && onSchedule(state, x.id))
    .sort((a, b) => showQuality(state, b).quality - showQuality(state, a).quality)
    .find((x) => state.employees.some((e) => e.role === 'engineer' && tvJingleBlocker(state, x.id, e.id) === null));
  if (!show) return state;
  const engineer = state.employees.find((e) => {
    if (e.role !== 'engineer' || tvJingleBlocker(state, show.id, e.id) !== null) return false;
    const station = state.channels.find((c) => c.engineerId === e.id);
    return !station || jingleBlocker(state, station.id) !== null;
  });
  return engineer ? attempt(state, (x) => startTvJingle(x, show.id, engineer.id)) : state;
}

/**
 * Flex workers in place of agency temps (#457): one is hired when someone other than a host is away with an agency temp, none is free, there
 * are fewer than one for every 30 staff other than hosts and 150k is in hand. A free one goes, with severance, when there are more than that.
 */
function hireFlexWorkers(state: GameState): GameState {
  if (leftOut('flexWorkers')) return state;
  const cap = Math.floor(state.employees.filter((e) => e.role !== 'host').length / FLEX_STAFF);
  const free = freeFlexWorkers(state);
  if (state.flexWorkers.length > cap) return free[0] ? attempt(state, (x) => letFlexWorkerGo(x, free[0]!.id)) : state;
  const agencyTemp = state.employees.some((e) => e.role !== 'host' && isAway(state, e) && e.away!.temp && e.away!.temp.flexId === undefined);
  return agencyTemp && free.length === 0 && state.flexWorkers.length < cap && state.money >= FLEX_MONEY ? attempt(state, hireFlexWorker) : state;
}

/** Names a back-up for every host on the air who has none (#457): another host who is never on in the same slot, the best fit for the host's genre first, and one who backs nobody up yet before one who does. */
function nameBackups(state: GameState): GameState {
  if (leftOut('backupHosts')) return state;
  return state.employees
    .filter((h) => h.role === 'host' && !h.backupId && state.shows.some((x) => x.hostId === h.id && onSchedule(state, x.id)))
    .reduce((s, host) => {
      const genre = s.shows.find((x) => x.hostId === host.id && onSchedule(s, x.id))!.genre;
      const backs = (e: Employee) => s.employees.filter((o) => o.backupId === e.id).length;
      const pick = s.employees
        .filter((e) => e.role === 'host' && e.id !== host.id && !e.leaving && s.shows.some((x) => x.hostId === e.id && onSchedule(s, x.id)) && !sameSlot(s, host, e))
        .sort((a, b) => backs(a) - backs(b) || hostSkill(b, genre) - hostSkill(a, genre))[0];
      return pick ? attempt(s, (x) => setBackupHost(x, host.id, pick.id)) : s;
    }, state);
}

/** The staff moves of the growers (#457): poaching, flex workers and back-ups on the 1st of the month, brainstorms on the 15th. */
function staffMoves(state: GameState): GameState {
  const day = toCalendarDate(state.day).dayOfMonth;
  if (day === 15) return allowCommercials(makeTvJingle(makeJinglePacks(holdBrainstorms(holdOfficeParty(state)))));
  return day === 1 ? nameBackups(hireFlexWorkers(poachRivalHost(state))) : state;
}

function growRadio(state: GameState, support = true, second: StationPlan = SECOND_STATION, saveFor: readonly TechId[] = []): GameState {
  let s = defendShows(keepUp(state, 2, 0, 100_000, saveFor));
  if (support) s = runScheduling(bookThemeWeeks(stageEvents(lookAfterStaff(runCanteen(staffSupport(s), 100_000), 150_000))), 150_000);
  // The TV bots wait for their TV channel before they build a workshop (saveFor is empty once it is on the air, or left out).
  if (support) s = trainStaff(useTalentProgramme(replaceWeakHost(runWorkshop(s, saveFor.length > 0))));
  if (support) s = setTones(openSocialAccounts(s));
  s = startInvestigations(pairJuniors(rotateStaff(seniorsToBestSlot(promoteGrades(s)))));

  const month = Math.round(s.day / 30.44);
  s = revampStaleShows(s, 40_000 * regionCostFactor(s), true);
  const has = (role: Role, department?: string) =>
    s.employees.some((e) => e.role === role && (!department || e.department === department));

  // Licenses pay back fastest, so expansion comes first.
  for (const channel of s.channels.filter((c) => c.medium === 'radio')) s = expandChannel(s, channel.id);

  if (month >= 1 && !s.employees.some(onDeals)) s = ensureDesks(hireBest(s, 'sales', 2));
  s = putOnAirtime(s);
  if (support) s = setAdDials(s);
  s = makeDeals(s);
  if (month >= 6 && s.money > 150_000 && !has('manager', 'production')) {
    // The growers promote a head of production from inside when someone is good enough (#455); the others hire one.
    if (support) s = promoteOrHire(s);
    else {
      const manager = s.candidates.find((c) => c.role === 'manager' && c.department === 'production');
      if (manager) s = ensureDesks(attempt(s, (x) => hire(x, manager.id)));
    }
  }
  if (!leftOut('marketing') && month >= 6 && s.money > 150_000 && !has('marketing')) s = ensureDesks(hireBest(s, 'marketing', 1));
  if (!leftOut('marketing') && has('marketing') && s.campaigns.length === 0 && s.money > 200_000) {
    // A small newspaper ad in all of the first channel's regions, led by the best free marketer: about what the old €2,500 a week was.
    const marketer = freeMarketer(s, employeesWithDesk(s), 'newspaperSmall');
    const target = s.channels[0]!;
    if (marketer) s = attempt(s, (x) => startCampaign(x, { name: 'Bot campaign', targetId: target.id, medium: 'newspaperSmall', regions: channelRegions(x, target.id), team: [marketer.id], dailyBudget: 350, weeks: 8 }));
  }

  const first = s.channels[0]!;
  const firstDone = ACTIVE_REGIONS.every(
    (r) => s.licenses.some((l) => l.channelId === first.id && l.regionId === r) || freeLicenses(s, 'radio', r) === 0,
  );
  // The second station's license is dearer with every license held (#430), so its price comes on top of the cash the bot wants.
  const secondRegion = stationRegion(s, 'radio', second.region);
  if (!leftOut('secondStation') && firstDone && secondRegion && !s.channels.some((c) => c.name === second.name) && s.money > 200_000 + playerLicensePrice(s, 'radio', secondRegion)) {
    return openStation(s, second);
  }
  return support && saveFor.length === 0 ? moreStations(s, second) : s;
}

/**
 * Where a new station's licence is bought (#429): the region the plan wants when it has a free licence, else the most populous region that
 * has one, else null and the bot waits. A start at home can find the Capital full, or its own region, so the plans cannot be fixed to one.
 */
function stationRegion(state: GameState, medium: 'radio' | 'tv', wanted: (typeof ACTIVE_REGIONS)[number]): (typeof ACTIVE_REGIONS)[number] | null {
  if (freeLicenses(state, medium, wanted) > 0) return wanted;
  return ACTIVE_REGIONS.filter((r) => freeLicenses(state, medium, r) > 0).sort((a, b) => population(b, state.day) - population(a, state.day))[0] ?? null;
}

/** Opens a radio station: its studios (bought back from a tenant first, #453), its channel and its records. It waits for a master control room and a place for every studio. */
function openStation(state: GameState, wanted: StationPlan): GameState {
  const region = stationRegion(state, 'radio', wanted.region);
  if (!region) return state;
  const station = { ...wanted, region };
  let s = setUpMasterControl(state);
  // A studio of every kind its plan needs, once there is a master control room for it and a place for each.
  const kinds = [...new Set(station.plan.map((genre) => getGenre(genre).studio))];
  if (!masterControlRoom(s) || !kinds.every((type) => placeFor(s, type) || hasLetStudio(s, type))) return s;
  const studios: Partial<Record<RoomType, string>> = {};
  for (const type of kinds) {
    // A studio the bot let out is bought back before it builds another of the kind (#453).
    const built = buyOutToUse(s, type) ?? setUpStudio(s, type);
    studios[type] = built.lastId!;
    s = built;
  }
  return stockRecords(setUpStation(s, station, studios, true), station.plan);
}

/** Cash a bot wants in hand besides the licence before it opens a third station (#458). */
const MORE_STATIONS_MONEY = 1_000_000;

/**
 * A third radio station, in the Capital (#458): when the newest station covers every region it can, a licence in the Capital is free, there
 * is room for another channel, and 1M is in hand besides the licence. It is dearer than the last (#430). It is Talk (Rock for the network
 * bot, whose second is Talk). A fourth (Gold) sent the growth bot bankrupt in 2004 on seed 2, so the bots stop at three.
 */
function moreStations(state: GameState, second: StationPlan): GameState {
  if (leftOut('moreStations') || state.channels.length >= MAX_PLAYER_CHANNELS || !state.channels.some((c) => c.name === second.name)) return state;
  const next = [second === TALK_STATION ? SECOND_STATION : TALK_STATION].find((plan) => !state.channels.some((c) => c.name === plan.name));
  const newest = [...state.channels].reverse().find((c) => c.medium === 'radio');
  const region = next && stationRegion(state, 'radio', next.region);
  if (!next || !newest || !region) return state;
  const covered = ACTIVE_REGIONS.every((r) => state.licenses.some((l) => l.channelId === newest.id && l.regionId === r) || freeLicenses(state, 'radio', r) === 0);
  return covered && state.money >= MORE_STATIONS_MONEY + playerLicensePrice(state, 'radio', region) ? openStation(state, next) : state;
}

// --- TV bot ---

/** Money the TV bot wants before it launches: license, studio, post room, library, first titles and a buffer. */
export const TV_LAUNCH_MONEY = 650_000;

const TV_STATION: StationPlan = {
  name: 'Bot TV',
  // The kids' show and the soap in studios of their own, the soap written by two writers and the kids' show by one; licensed programs from the library.
  // Only the kids' show has a host.
  plan: ['kids', 'series', 'soap', 'movies', 'series'],
  hosts: 1,
  production: 6,
  writers: 3,
  region: 'capital',
};

/** Days before a contract ends when the bot signs the next one, so the van and the post room have it sorted by the day the old titles leave (#687). */
const STUDIO_RENEW_DAYS = 14;

/** The titles of a genre the bot holds under a contract with more than STUDIO_RENEW_DAYS left, in the library or on their way (#687). */
function titlesUnderContract(state: GameState, genre: GenreId): number {
  const live = new Set(playerDeals(state).filter((d) => d.endDay - state.day > STUDIO_RENEW_DAYS).map((d) => d.id));
  const inLibrary = state.library.filter((t) => t.genre === genre && t.dealId !== undefined && live.has(t.dealId)).length;
  const onTheWay = state.merch.deliveries.titles.filter((l) => live.has(l.dealId)).reduce((n, l) => n + l.titles.filter((t) => t.genre === genre).length, 0);
  return inLibrary + onTheWay;
}

/**
 * Signs a film studio for a year (0.25.0, #683, #687) when the contracts it holds give fewer than `most` titles of a genre:
 * for the titles it lacks, as many as the library has room for, and while the money lasts.
 * A studio that makes only that genre first, the cheapest first: a mixed studio's titles are a third documentaries, and the bot wants films.
 * The contract itself is counted, not only the library: its titles are on their way for a while (#685), and the last two weeks of a contract do not count.
 */
export function signStudioFor(state: GameState, genre: GenreId, most: number): GameState {
  const lacking = most - titlesUnderContract(state, genre);
  if (lacking < 10) return state;
  const price = (s: { tier: 'big' | 'medium' | 'small'; priceFactor?: number }) => FILM_STUDIOS.pricePerAiring[s.tier] * (s.priceFactor ?? 1);
  const studios = studiosFor(genre as StudioGenre, FILM_STUDIO_LIST).sort((a, b) => a.genres.length - b.genres.length || price(a) - price(b));
  const months = Math.max(...FILM_STUDIOS.months);
  for (const studio of studios) {
    for (const titles of titleOptions(studio).filter((n) => n <= lacking).reverse()) {
      if (dealBlocker(state, studio.id, titles, months) || state.money - proposeDeal(state, studio.id, titles).upfront < 100_000) continue;
      return attempt(state, (x) => signStudio(x, studio.id, titles, months));
    }
  }
  return state;
}

/** The slots of the bot's TV channels that show a genre. */
export const tvSlotsOf = (state: GameState, genre: GenreId): number =>
  state.channels.filter((c) => c.medium === 'tv').reduce((n, c) => n + c.schedule.filter((id) => id && state.shows.find((x) => x.id === id)?.genre === genre).length, 0);

/**
 * How many seasons the bot holds for each series or cartoon slot, and how many days before one ends it signs the next (#697).
 * A season has 26 new episodes, then airs reruns that wear its freshness down to the floor within about a week: with two seasons,
 * `pickTitles` airs the fresher one, so the new episodes of one cover the reruns of the other. (A variable so the measuring scripts can change it.)
 */
export const SEASON_RULE = { perSlot: 2, aheadDays: 14 };

/**
 * Keeps SEASON_RULE.perSlot running seasons for each series or cartoon slot on air (0.25.0, #693, #697). A series that drew at least the reference share
 * and is under season 8 comes first, then the cheapest; the series must be of quality PRODUCTION.botQuality, and the bot keeps 100,000 in hand.
 * A season that has been signed but is on its way by van counts as running.
 */
export function signSeasonsFor(state: GameState, genre: GenreId, slots: number): GameState {
  let s = state;
  const kindOf = (seriesId: Id) => s.series.find((x) => x.id === seriesId)?.kind;
  // A season with SEASON_RULE.aheadDays or fewer left no longer counts (#697): its successor comes by van and post room in time.
  const running = () => playerSeasons(s).filter((d) => kindOf(d.seriesId) === genre && d.endDay - s.day > SEASON_RULE.aheadDays).length;
  while (running() < slots * SEASON_RULE.perSlot) {
    // The studios' titles fill the shelves first, and a season is one more title: a shelf for it, while the money lasts (#697).
    if (libraryCapacity(s) - libraryUsed(s) < 1 && s.money > 400_000) {
      try {
        s = makeRoomInLibrary(s, TITLES_PER_SHELF);
      } catch {
        // No floor has a place left: the bot goes without.
        break;
      }
    }
    const candidates = s.series
      .filter((x) => x.kind === genre && x.quality >= PRODUCTION.botQuality && !seasonBlocker(s, x.id))
      .map((x) => ({ x, price: proposeSeason(s, x.id), strong: x.popularity >= PRODUCTION.popularity.reference && x.season < 8 }))
      .filter((c) => s.money - c.price.upfront >= 100_000)
      .sort((a, b) => Number(b.strong) - Number(a.strong) || a.price.perAiring - b.price.perAiring);
    const pick = candidates[0];
    if (!pick) break;
    const next = attempt(s, (y) => signSeason(y, pick.x.id));
    if (next === s) break;
    s = next;
  }
  return s;
}

/** Keeps enough titles in the library for the licensed programs, buying the best value first. */
function stockLibrary(state: GameState): GameState {
  let s = state;
  // A second TV channel airs titles as much again (#458), once it is on air: one that waits on an auction does not (#485).
  const tvChannels = tvChannelsOnAir(s);
  const wanted: Partial<Record<string, number>> = { movies: 45 * Math.max(1, tvChannels) };
  if (tvChannels > 1) wanted.documentary = 30;
  // Documentaries while they are on the air, and teleshopping once it is researched (#456).
  if (!leftOut('formats')) {
    if (tvSlotGenre(s, LATE_SLOT) === 'documentary') wanted.documentary = 30;
    if (s.techs.includes('teleshoppingFormat')) wanted.teleshopping = 40;
  }
  // Films and documentaries come from a studio's contract, not the market.
  // Nine titles keep a daily programme at full freshness (TITLES_FOR_FULL_FRESHNESS), but 30% of a studio's films are for adults and don't air before late night:
  // twenty films a channel leave about fourteen for the evening. Ten documentaries are enough for the late slot (#687).
  for (const genre of CONTENT.studioGenres) {
    if ((wanted[genre] ?? 0) > 0) s = signStudioFor(s, genre, genre === 'movies' ? 20 * Math.max(1, tvChannels) : 10);
  }
  // Series and cartoons come from a production company's season deal (0.25.0, #693): one running season for each slot on air.
  for (const genre of CONTENT.seasonGenres) s = signSeasonsFor(s, genre, tvSlotsOf(s, genre));
  // The studios' titles fill the shelves: teleshopping needs a shelf of its own (#687).
  if ((wanted.teleshopping ?? 0) > 0 && s.money > 1_000_000 && libraryCapacity(s) - libraryUsed(s) < 20) {
    try {
      s = makeRoomInLibrary(s, 20);
    } catch {
      // No floor has a place left: the bot goes without.
    }
  }
  const offers = [...s.market.titles].sort((a, b) => b.quality ** 2 / Math.max(1, b.price / b.airings) - a.quality ** 2 / Math.max(1, a.price / a.airings));
  for (const offer of offers) {
    const have = airingsByGenre(s).get(offer.genre) ?? 0;
    // The bot keeps the broadcasting authority's rules: no film for adults (0.19.0).
    // Teleshopping is capped at 0.3 quality and pays a fee per airing instead of costing one, so the floor does not apply to it (#456).
    if (have >= (wanted[offer.genre] ?? 0) || (offer.quality < 0.45 && offer.genre !== 'teleshopping') || offer.adult) continue;
    if (libraryUsed(s) >= libraryCapacity(s) || s.money - offer.price < 100_000) continue;
    s = attempt(s, (x) => buyTitle(x, offer.id));
  }
  return s;
}

/** Bids on TV auctions where its channel doesn't broadcast yet, if it can afford to. */
function bidOnAuctions(state: GameState): GameState {
  const tv = state.channels.find((c) => c.medium === 'tv');
  if (!tv || leftOut('tv')) return state;
  return state.auctions
    .filter((a) => !a.holder && a.medium === 'tv' && !a.bid && !state.licenses.some((l) => l.channelId === tv.id && l.regionId === a.regionId))
    .reduce((s, a) => {
      const amount = Math.round((a.reserve * 2) / 1000) * 1000;
      return s.money - amount > 300_000 ? attempt(s, (x) => placeBid(x, a.id, tv.id, amount)) : s;
    }, state);
}

/** Buys free TV licenses (left over from auctions nobody won) for its channel. */
function expandTv(state: GameState): GameState {
  if (leftOut('tv')) return state;
  // Bot TV first, then Bot TV 2 (#458).
  const first = state.channels.find((c) => c.medium === 'tv');
  for (const tv of state.channels.filter((c) => c.medium === 'tv')) {
    const region = tvRegionWithout(state, tv.id);
    if (!region || state.money - licensePrice('tv', region, state) < 250_000) continue;
    // Every other TV channel adds a region only when it pays back within 8 years, like Bot TV 3 (#485).
    if (tv !== first) {
      const price = playerLicensePrice(state, 'tv', region);
      if (price > THIRD_TV.paybackYears * lateTvGain(state, region) || state.money - price < dividendReserve(state) + TAKEOVER_BUFFER) continue;
    }
    return attempt(state, (s) => buyLicense(s, tv.id, region));
  }
  return state;
}

/** The most populous region with a free TV licence that a channel does not cover yet. */
function tvRegionWithout(state: GameState, channelId: Id) {
  const covered = new Set(state.licenses.filter((l) => l.channelId === channelId).map((l) => l.regionId));
  return ACTIVE_REGIONS.filter((r) => !covered.has(r) && freeLicenses(state, 'tv', r) > 0).sort((a, b) => population(b, state.day) - population(a, state.day))[0];
}

const SECOND_TV_STATION: StationPlan = {
  name: 'Bot TV 2',
  // Licensed titles only: no studio, no host, no production staff.
  plan: ['cartoons', 'series', 'movies', 'movies', 'documentary'],
  hosts: 0,
  production: 0,
  region: 'capital',
};

/**
 * A second TV channel with licensed titles only (#458): once a second TV licence is unlocked and Bot TV covers every region it can, on a free
 * TV licence or a new-licence auction, when it pays back within 8 years (#479, #485): the channel is made empty for a bid, and is staffed when it wins.
 */
function secondTvChannel(state: GameState): GameState {
  const tv = state.channels.find((c) => c.medium === 'tv');
  if (leftOut('secondTvChannel') || !tv || !isUnlocked(state, 'secondTvLicense')) return state;
  if (state.channels.some((c) => c.name === SECOND_TV_STATION.name)) return lateTvChannel(state, SECOND_TV_STATION, 1, true);
  if (state.channels.length >= MAX_PLAYER_CHANNELS) return state;
  return lateTvChannel(state, SECOND_TV_STATION, 1, tvRegionWithout(state, tv.id) !== undefined);
}

const THIRD_TV_STATION: StationPlan = {
  name: 'Bot TV 3',
  // Licensed titles only, like the second: no studio, no host, no production staff.
  plan: ['series', 'movies', 'movies', 'documentary', 'cartoons'],
  hosts: 0,
  production: 0,
  region: 'capital',
};

/** A third TV channel with licensed titles only (#479): once it is unlocked and two TV channels are on air, on a late licence that pays back. */
function thirdTvChannel(state: GameState): GameState {
  if (leftOut('thirdTvChannel') || !isUnlocked(state, 'thirdTvChannel')) return state;
  return lateTvChannel(state, THIRD_TV_STATION, 2, false);
}

/**
 * What a channel of licensed titles brings a year on a late TV licence in a region (#479): `THIRD_TV.share` of what the weakest of the bot's
 * TV channels there earns, less the yearly fee and the library it needs. 0 when none of its TV channels broadcasts there to show it.
 */
function lateTvGain(state: GameState, regionId: RegionId): number {
  const there = state.channels.filter((c) => c.medium === 'tv' && state.licenses.some((l) => l.channelId === c.id && l.regionId === regionId));
  if (there.length === 0) return 0;
  const weakest = Math.min(...there.map((c) => channelRegionRevenue(state, c.id, regionId)));
  return THIRD_TV.share * weakest - 12 * playerLicenseMonthly(state, 'tv', regionId) - THIRD_TV.library;
}

/**
 * Opens a TV channel of licensed titles on a TV licence that pays back within `paybackYears` (#479), when exactly `onAir` TV channels are on
 * air. The licence is a free one (unless `auctionsOnly`) or a new-licence auction nobody has bid in, bid at twice the reserve. The channel is made
 * empty for a bid, waits when it loses, and is staffed with its five titles on the day it wins. Cash after paying must stay above the dividend reserve and a buffer.
 */
function lateTvChannel(state: GameState, station: StationPlan, onAir: number, auctionsOnly: boolean): GameState {
  const existing = state.channels.find((c) => c.name === station.name);
  const held = existing && state.licenses.some((l) => l.channelId === existing.id);
  if (existing && held) {
    if (existing.schedule.some((id) => id)) return state;
    try {
      return staffStation(state, existing.id, station, {}, true, 'tv');
    } catch {
      return state;
    }
  }
  if (tvChannelsOnAir(state) !== onAir || (!existing && state.channels.length >= MAX_PLAYER_CHANNELS)) return state;
  if (existing && state.auctions.some((a) => a.bid?.channelId === existing.id)) return state;
  const options: { region: RegionId; price: number; auction?: Id; ratio: number }[] = [];
  const consider = (region: RegionId, price: number, auction?: Id) => {
    const gain = lateTvGain(state, region);
    if (gain <= 0 || price > THIRD_TV.paybackYears * gain || state.money - price < dividendReserve(state) + TAKEOVER_BUFFER) return;
    options.push({ region, price, auction, ratio: price / gain });
  };
  if (!auctionsOnly) for (const r of ACTIVE_REGIONS) if (freeLicenses(state, 'tv', r) > 0) consider(r, playerLicensePrice(state, 'tv', r));
  for (const a of state.auctions) if (!a.holder && a.medium === 'tv' && !a.bid) consider(a.regionId, Math.round((a.reserve * 2) / 1000) * 1000, a.id);
  for (const option of options.sort((a, b) => a.ratio - b.ratio)) {
    try {
      let s: GameState & { lastId?: Id } = state;
      let channelId = existing?.id;
      if (!channelId) {
        s = must(createChannel(s, { name: station.name, logo: { shape: 'circle', color: '#6631d2', initials: 'BOT' }, medium: 'tv' }));
        channelId = s.lastId!;
      }
      if (option.auction) return must(placeBid(s, option.auction, channelId, option.price));
      s = must(buyLicense(s, channelId, option.region));
      return staffStation(s, channelId, station, {}, true, 'tv');
    } catch {
      // The next option, or none.
    }
  }
  return state;
}

/** Cash the bot keeps after paying a loan off early, the same reserve `expandTv` keeps (#452). */
const LOAN_REPAY_RESERVE = 250_000;

/** Borrows what is still missing for the TV launch, once everything else is ready: floors, formats and a place for the kids' studio (#452). One loan, 24 months, never to cover a loss. */
function borrowForTv(state: GameState): GameState {
  if (leftOut('loans') || state.loan || state.channels.some((c) => c.medium === 'tv') || state.money >= TV_LAUNCH_MONEY) return state;
  if (state.floorsUnlocked < 2 || !state.techs.includes('kidsFormat') || !state.techs.includes('soapOperaFormat') || !placeFor(state, 'tvKidsStudio')) return state;
  const amount = Math.max(LOAN.minAmount, Math.ceil((TV_LAUNCH_MONEY - state.money) / 10_000) * 10_000);
  return amount > maxLoan(state) ? state : attempt(state, (x) => takeLoan(x, amount, 24));
}

/** Pays the loan off on the 1st of the month once cash after paying would still be 250k (#452). */
function repayEarly(state: GameState): GameState {
  if (leftOut('loans') || !state.loan || state.money - state.loan.balance < LOAN_REPAY_RESERVE) return state;
  return attempt(state, repayLoan);
}

/** Cash the bot wants before it sets up a sports show: the studio, a host and four staff (#454). */
const SPORTS_MONEY = 400_000;
/** Cash left over after season rights, the same reserve `expandTv` keeps (#454). */
const RIGHTS_RESERVE = 250_000;
/** The TV slot the sports show takes: the evening, in place of the films (#454). */
const SPORTS_SLOT = 3;

const sportsShow = (state: GameState) => state.shows.find((x) => x.genre === 'tvSports');
const sportsOnAir = (state: GameState) => {
  const show = sportsShow(state);
  return !!show && state.channels.some((c) => c.medium === 'tv' && c.schedule.includes(show.id));
};

/** Builds a TV news studio, hires a host and four staff, and airs a TV sports show in the evening in place of the films (#454). Once, when sports rights are unlocked. */
function setUpSports(state: GameState): GameState {
  const tv = state.channels.find((c) => c.medium === 'tv');
  if (!tv || sportsShow(state) || !isUnlocked(state, 'sportsRights') || state.money < SPORTS_MONEY || !placeFor(state, 'tvNewsStudio')) return state;
  const genre = getGenre('tvSports');
  const built = setUpStudio(state, 'tvNewsStudio');
  const before = new Set(built.employees.map((e) => e.id));
  let s = hireBest(built, 'host', 1, (p) => hostSkill(p, 'tvSports'));
  s = hireBest(s, 'journalist', genre.requiredStaff, crewValue(['tvSports']));
  s = ensureDesks(s);
  const hired = (role: Role) => s.employees.filter((e) => e.role === role && !before.has(e.id) && hasCapacity(s, e.id));
  const host = hired('host')[0];
  const staff = hired('journalist').slice(0, genre.requiredStaff);
  if (!host || staff.length < genre.requiredStaff) return state;
  const made = attempt(s, (x) => createShow(x, { name: 'TV sports 1', genre: 'tvSports', hostId: host.id, staffIds: staff.map((e) => e.id), studioId: built.lastId! }));
  const show = sportsShow(made);
  if (!show) return state;
  const aired = attempt(made, (x) => scheduleShow(x, tv.id, SPORTS_SLOT, show.id));
  return aired === made ? state : aired;
}

/** Buys season rights while the sports show is on the air: when it holds none, or all end within 31 days, the offer with the most prestige that leaves 250k (#454). */
function keepSportsRights(state: GameState): GameState {
  if (leftOut('sportsRights') || !sportsOnAir(state) || !isUnlocked(state, 'sportsRights')) return state;
  if (state.sportsRights.some((r) => r.endDay > state.day + 31)) return state;
  const offer = state.market.rights.filter((r) => state.money - rightsPrice(state, r.price) >= RIGHTS_RESERVE).sort((a, b) => b.prestige - a.prestige)[0];
  return offer ? attempt(state, (x) => buyRights(x, offer.id)) : state;
}

/** Bids 2.5 times the reserve in every open event rights auction it has not bid in, while the sports show is on the air (#454). Beats every rival that does not watch the player. */
function bidForEvents(state: GameState): GameState {
  if (leftOut('sportsRights') || !sportsOnAir(state) || !isUnlocked(state, 'sportsRights')) return state;
  return state.rightsAuctions
    .filter((a) => a.bid == null)
    .reduce((s, a) => {
      const amount = Math.round((a.reserve * (1 + EVENTS.aggression.max)) / 1000) * 1000;
      return s.money - amount > 300_000 ? attempt(s, (x) => placeRightsBid(x, a.id, amount)) : s;
    }, state);
}

/** Cash the bot wants before it builds a game or reality studio and hires for it (#456). Below `SPORTS_MONEY`: a game studio costs less than a news studio and rights. */
const FORMATS_MONEY = 300_000;
/** The TV slots the formats take: lunch for the game show, the afternoon for reality TV, late at night for documentaries and teleshopping (#456). */
const GAME_SLOT = 1;
const REALITY_SLOT = 2;
const LATE_SLOT = 4;

/** The genre of the show in a slot of the bot's TV channel, if any (#456). */
function tvSlotGenre(state: GameState, slot: number): GenreId | null {
  const id = state.channels.find((c) => c.medium === 'tv')?.schedule[slot];
  return state.shows.find((x) => x.id === id)?.genre ?? null;
}

/** Puts a show in a slot of the TV channel and takes the show that was there off the books if nothing else airs it (#456). */
function replaceInSlot(state: GameState, channelId: Id, slot: number, showId: Id): GameState | null {
  const old = state.channels.find((c) => c.id === channelId)?.schedule[slot] ?? null;
  const aired = attempt(state, (x) => scheduleShow(x, channelId, slot, showId));
  if (aired === state) return null;
  return old && old !== showId && !aired.channels.some((c) => c.schedule.includes(old)) ? attempt(aired, (x) => deleteShow(x, old)) : aired;
}

/** Hires what is missing of `count` free people in a role, and returns the free ones (#456). */
function crewOf(state: GameState, role: Role, count: number, prefer?: (p: Person) => number): { state: GameState; people: Employee[] } {
  const free = (x: GameState) => x.employees.filter((e) => e.role === role && hasCapacity(x, e.id));
  const missing = count - free(state).length;
  const s = missing > 0 ? ensureDesks(hireBest(state, role, missing, prefer)) : state;
  return { state: s, people: free(s).sort((a, b) => b.skill - a.skill).slice(0, count) };
}

/** Airs documentaries late at night from the start, and teleshopping in their place once it is researched and titles are in the library (#456). Licensed, so no studio and no host. */
function airLateNight(state: GameState): GameState {
  const tv = state.channels.find((c) => c.medium === 'tv');
  if (!tv) return state;
  const now = tvSlotGenre(state, LATE_SLOT);
  const shopping = state.techs.includes('teleshoppingFormat') && (airingsByGenre(state).get('teleshopping') ?? 0) > 0;
  const genre = shopping ? 'teleshopping' : 'documentary';
  if (now === genre || now === 'teleshopping') return state;
  const made = attempt(state, (x) => createShow(x, { name: `${getGenre(genre).name} 5`, genre, hostId: null, staffIds: [], studioId: null }));
  const show = made.shows.find((x) => x.genre === genre && !made.channels.some((c) => c.schedule.includes(x.id)));
  return (show && replaceInSlot(made, tv.id, LATE_SLOT, show.id)) || state;
}

/** Builds a game show studio, hires a host and three staff, and airs a game show at lunch in place of the series. Once, when the format is researched (#456). */
function setUpGameShow(state: GameState): GameState {
  const tv = state.channels.find((c) => c.medium === 'tv');
  if (!tv || state.shows.some((x) => x.genre === 'gameShow') || !state.techs.includes('gameShowFormat') || state.money < FORMATS_MONEY || !placeFor(state, 'tvGameStudio')) return state;
  const genre = getGenre('gameShow');
  const built = setUpStudio(state, 'tvGameStudio');
  // A new host: the free ones may be in the talent programme (#455).
  const before = new Set(built.employees.map((e) => e.id));
  const hired = hireBest(built, 'host', 1, (p) => hostSkill(p, 'gameShow'));
  const host = hired.employees.find((e) => e.role === 'host' && !before.has(e.id) && hasCapacity(hired, e.id));
  const staff = crewOf(hired, 'production', genre.requiredStaff);
  if (!host || staff.people.length < genre.requiredStaff) return state;
  const made = attempt(staff.state, (x) => createShow(x, { name: 'Game show 2', genre: 'gameShow', hostId: host.id, staffIds: staff.people.map((e) => e.id), studioId: built.lastId! }));
  const show = made.shows.find((x) => x.genre === 'gameShow');
  return (show && replaceInSlot(made, tv.id, GAME_SLOT, show.id)) || state;
}

/** Builds a reality studio and airs reality TV in the afternoon, from 2000, in place of the soap (or what stands in for it). The soap's writers and staff move over (#456). */
function setUpReality(state: GameState): GameState {
  const tv = state.channels.find((c) => c.medium === 'tv');
  if (!tv || state.shows.some((x) => x.genre === 'reality') || !state.techs.includes('realityFormat') || state.money < FORMATS_MONEY || !placeFor(state, 'tvRealityStudio')) return state;
  const genre = getGenre('reality');
  const old = state.shows.find((x) => x.id === tv.schedule[REALITY_SLOT]);
  // The old show goes first, so its people are free for the new one; if the new one fails, the state before is kept.
  let s = old ? attempt(state, (x) => deleteShow(x, old.id)) : state;
  if (old && s === state) return state;
  const built = setUpStudio(s, 'tvRealityStudio');
  const staff = crewOf(built, 'production', genre.requiredStaff);
  const writers = crewOf(staff.state, 'writer', genre.writers!.needed);
  if (staff.people.length < genre.requiredStaff || writers.people.length < genre.writers!.needed) return state;
  s = attempt(writers.state, (x) =>
    createShow(x, { name: 'Reality TV 3', genre: 'reality', hostId: null, staffIds: staff.people.map((e) => e.id), writerIds: writers.people.map((e) => e.id), studioId: built.lastId! }),
  );
  const show = s.shows.find((x) => x.genre === 'reality');
  if (!show) return state;
  const aired = attempt(s, (x) => scheduleShow(x, tv.id, REALITY_SLOT, show.id));
  return aired === s ? state : aired;
}

/** The formats of the TV channel besides kids and sports, once each (#456): documentaries and teleshopping late at night, a game show at lunch, reality TV in the afternoon. */
function airFormats(state: GameState): GameState {
  if (leftOut('formats') || !state.channels.some((c) => c.medium === 'tv')) return state;
  return setUpReality(setUpGameShow(airLateNight(state)));
}

/** Grows like the growth bot, but with a bigger R&D team that researches every tech as early as it can. */
const researchBotMoves = (state: GameState): GameState => {
  if (state.day === 0) return staffSupport(setUpFirstStation(state, true));
  const s = breakInOnStories(staffMoves(acceptGoodOffers(keepHosts(state))));
  return isFirstOfMonth(s.day) ? growRadio(keepUp(s, 5, 5)) : s;
};

/** Grows radio like the growth bot, then launches a TV channel in the Capital once it has the money. */
const tvBotMoves = (state: GameState): GameState => {
  if (state.day === 0) return staffSupport(setUpFirstStation(state, true));
  let s = breakInOnStories(staffMoves(bidForEvents(bidOnAuctions(acceptGoodOffers(keepHosts(state))))));
  if (!isFirstOfMonth(s.day)) return s;
  s = growRadio(s, true, SECOND_STATION, leftOut('tv') || s.channels.some((c) => c.medium === 'tv') ? [] : ['kidsFormat', 'soapOperaFormat']);
  // Without the TV channel the bot plays radio only (#442).
  if (leftOut('tv')) return s;

  s = repayEarly(s);
  s = borrowForTv(s);
  const hasTv = s.channels.some((c) => c.medium === 'tv');
  if (!hasTv && s.money >= TV_LAUNCH_MONEY && s.floorsUnlocked >= 2) s = setUpMasterControl(s);
  // The kids' show is a format of the 1970s that has to be researched first (#207): the bot waits a month if it cannot yet.
  const tvRegion = hasTv ? null : stationRegion(s, 'tv', TV_STATION.region);
  if (tvRegion && s.money >= TV_LAUNCH_MONEY && s.floorsUnlocked >= 2 && s.techs.includes('kidsFormat') && s.techs.includes('soapOperaFormat') && masterControlRoom(s) && placeFor(s, 'tvKidsStudio')) {
    const built = setUpStudio(s, 'tvKidsStudio');
    const studios: Partial<Record<RoomType, string>> = { tvKidsStudio: built.lastId! };
    s = built;
    // A soap opera is made around a decor that has to be researched too; without it the bot makes a sitcom, another format to research,
    // and without that a film in its place. Each has a studio of its own.
    for (const tech of ['soapOperaFormat', 'sitcomFormat'] as const) if (!s.techs.includes('soapOperaFormat') && !s.techs.includes(tech)) s = attempt(s, (x) => research(x, tech));
    const second = s.techs.includes('soapOperaFormat') ? 'tvSoapStudio' : s.techs.includes('sitcomFormat') ? 'tvSitcomStudio' : null;
    if (second && placeFor(s, second)) {
      const studio = setUpStudio(s, second);
      studios[second] = studio.lastId!;
      s = studio;
    }
    const soap = studios.tvSoapStudio !== undefined;
    const sitcom = studios.tvSitcomStudio !== undefined;
    // The titles come by post (0.17.0): a post room with its sorting case before the library. A shelf of its own beside the records.
    s = makeRoomInLibrary(s, TITLES_PER_SHELF);
    s = stockLibrary(s);
    s = setUpStation(s, { ...TV_STATION, region: tvRegion, plan: TV_STATION.plan.map((genre) => (genre !== 'soap' || soap ? genre : sitcom ? 'sitcom' : 'movies')) }, studios, true, 'tv');
  }
  if (s.channels.some((c) => c.medium === 'tv')) s = expandTv(stockLibrary(s));
  s = keepSportsRights(setUpSports(s));
  s = airFormats(s);
  s = secondTvChannel(s);
  s = thirdTvChannel(s);
  return s;
};

// --- Streaming bot (0.18.0) ---

/** Server racks the streaming bot opens its service with; it adds one whenever the service is full. */
const STREAM_RACKS = 4;
/** Titles the streaming bot keeps on its service, besides its shows. */
const STREAM_TITLES = 40;

/** Buys the best titles on the market (no teleshopping) until the service has enough: they cost nothing until they air, and an airing's price a month on the service. */
function stockCatalogue(state: GameState): GameState {
  // The TV channel has signed for its own films already: a second studio tops the service up to STREAM_TITLES (#687).
  let s = signStudioFor(state, 'movies', STREAM_TITLES);
  const offers = s.market.titles.filter((o) => o.genre !== 'teleshopping' && o.quality >= 0.5).sort((a, b) => b.quality - a.quality);
  for (const offer of offers) {
    if (onDemandTitles(s).length >= STREAM_TITLES || libraryUsed(s) >= libraryCapacity(s)) break;
    s = attempt(s, (x) => buyTitle(x, offer.id));
  }
  return s;
}

/** Puts server racks in a library until it has `wanted`, building another library when the first is full, while the money lasts. */
function addRacks(state: GameState, wanted: number): GameState {
  let s = state;
  while (serverRacks(s).length < wanted && s.money > 150_000) {
    const library = s.rooms.find((r) => r.type === 'library' && findFreeSpot(s, r, 'serverRack'));
    if (!library) {
      if (!placeFor(s, 'library')) break;
      s = setUpStudio(s, 'library');
      continue;
    }
    const placed = autoPlaceFurniture(s, library.roomId, 'serverRack');
    if (!placed.ok) break;
    s = placed.state;
  }
  return s;
}

/**
 * Plays like the TV bot and, once Streaming is researched, opens a service:
 * server racks in its library, titles to offer besides its shows, and a rack
 * more whenever the service is full. Its price is the fair price of the year.
 */
const streamBotMoves = (state: GameState): GameState => {
  let s = tvBotMoves(state);
  if (leftOut('streaming') || !isFirstOfMonth(s.day) || !s.techs.includes('streaming') || !s.rooms.some((r) => r.type === 'library')) return s;
  s = addRacks(s, s.streaming?.capped ? serverRacks(s).length + 1 : STREAM_RACKS);
  s = stockCatalogue(s);
  const price = roundPrice(fairPrice(toCalendarDate(s.day).year));
  if (!s.streaming) return attempt(s, (x) => openStreaming(x, price));
  return s.streaming.price === price ? s : attempt(s, (x) => setStreamingPrice(x, price));
};

/**
 * The gift shop (0.21.0), for the bots that look after their staff: from level 9, a shop on the ground floor with a till and a piece for each
 * line, a salesperson on the till; a storage room beside it and a salesperson on orders once orders can open; and boxes for every show of
 * their own that the shelves have room for. Daily, as the stock sells in days. The neglectful and the no-support bot never do this.
 */
function runGiftShop(state: GameState): GameState {
  let s = state;
  if (leftOut('giftShop') || !isUnlocked(s, 'merchandise') || s.money < 150_000) return s;
  const find = (type: RoomType) => s.rooms.find((r) => r.type === type);
  const newestSeller = () => [...s.employees].reverse().find((e) => e.role === 'sales' && !onTill(e) && !onOrders(e));
  if (!find('giftShop')) {
    if (!isFirstOfMonth(s.day)) return s;
    const plan = proposeRoom(s, 1, 'giftShop');
    if (!plan) return s;
    try {
      const built = must(buildRoom(s, { ...plan, type: 'giftShop' }));
      s = must(addMissingEquipment(built, built.lastId!));
    } catch {
      return state;
    }
  }
  const shop = find('giftShop')!;
  // Items: one of each kind that is open, for the shows with fans, the channels and the hosts with fame; the newest season of the tapes.
  const year = toCalendarDate(s.day).year;
  const make = (subject: Id, kind: MerchKind, season: number) => {
    if (!findItem(s, kind, subject, season) && createBlocker(s, kind, subject, season) === null) s = attempt(s, (x) => createItem(x, subject, kind, season, ''));
  };
  for (const show of s.shows) {
    if (!sellsMerchandise(show) || (show.fans ?? 0) < 0.1) continue;
    for (const kind of kindsOfShow(show)) {
      if (kind === 'seasonTape') make(show.id, kind, Math.max(1, seasonsAired(show)));
      else if (kind === 'boxSet') make(show.id, kind, Math.max(0, Math.floor((seasonsAired(show) - SEASON.boxSet) / SEASON.boxSet)) * SEASON.boxSet + 1);
      else make(show.id, kind, 1);
    }
  }
  // An older season with no goods left is let go, so the list of items stays short (the shop is checked item by item every day).
  const newest = (item: MerchItem) => !s.merch.items.some((i) => i.subject === item.subject && i.kind === item.kind && i.season > item.season);
  const shelved = new Set(shelfPieces(s).map((p) => p.piece.goods));
  for (const item of s.merch.items.filter((i) => i.units <= 0 && !newest(i) && !shelved.has(i.id) && !hasGoodsOnTheWay(s, i))) {
    s = attempt(s, (x) => deleteItem(x, item.id));
  }
  for (const channel of s.channels) make(channel.id, 'mug', 1);
  for (const host of s.employees.filter((e) => e.role === 'host')) make(host.id, 'shirt', 1);
  // One piece for each shelf group an item needs, and a second one for tapes and clothes where two items are wanted and there is a free spot.
  const pieceFor: Record<MerchGroup, 'tapeShelf' | 'clothingTable' | 'posterStand' | 'toyShelf' | 'mugShelf'> = { tapes: 'tapeShelf', clothes: 'clothingTable', posters: 'posterStand', toys: 'toyShelf', mugs: 'mugShelf' };
  const wantedIn = (group: MerchGroup) => {
    const score = (item: MerchItem) => demandFor(s, item, year, 100_000);
    return s.merch.items.filter((i) => MERCH_KINDS[i.kind].group === group && kindBlocker(s, i.kind, i.subject, i.season) === null && score(i) > 0).sort((a, b) => score(b) - score(a));
  };
  for (const group of MERCH_GROUPS) {
    const type = pieceFor[group];
    const now = find('giftShop')!;
    const have = now.furniture.filter((f) => f.type === type).length;
    const wanted = wantedIn(group).length;
    const want = Math.min(Math.max(wanted, s.merch.items.some((i) => MERCH_KINDS[i.kind].group === group) ? 1 : 0), group === 'tapes' || group === 'clothes' ? 4 : 2);
    if (have < want && findFreeSpot(s, now, type)) s = must(autoPlaceFurniture(s, now.roomId, type));
  }
  // Each piece holds the item the fans want the most that is not on a piece yet; one that has sold out, with no more on its way, gives way to another that is wanted.
  for (const group of MERCH_GROUPS) {
    const wanted = wantedIn(group);
    for (const { piece } of shelfPieces(s).filter((p) => p.group === group)) {
      const taken = new Set(shelfPieces(s).filter((p) => p.group === group).map((p) => p.piece.goods));
      const current = s.merch.items.find((i) => i.id === piece.goods);
      const next = wanted.find((i) => !taken.has(i.id));
      if (next && (!current || !wanted.includes(current) || (current.units <= 0 && onTheWay(s, current.id) <= 0))) s = attempt(s, (x) => placeItem(x, next.id, piece.id));
    }
  }
  if (!s.employees.some(onTill) && s.candidates.some((c) => c.role === 'sales')) {
    s = hireBest(s, 'sales', 1);
    const seller = newestSeller();
    if (seller) s = attempt(s, (x) => setSalesJob(x, seller.id, 'till'));
  }
  // Orders: a storage room next door, when the post room and the phone lines are there.
  if (isFirstOfMonth(s.day) && ordersBlocker(s) === null && !find('storageRoom')) {
    const plan = proposeBeside(s, shop.roomId, 'storageRoom');
    if (plan) {
      try {
        const built = must(buildRoom(s, { ...plan, type: 'storageRoom' }));
        s = must(addMissingEquipment(built, built.lastId!));
      } catch {
        // No money for it today: try again next month.
      }
    }
  }
  if (find('storageRoom') && !s.employees.some(onOrders) && s.candidates.some((c) => c.role === 'sales')) {
    s = hireBest(s, 'sales', 1);
    const seller = newestSeller();
    if (seller) s = attempt(s, (x) => setSalesJob(x, seller.id, 'orders'));
  }
  // Deliveries (0.24.0, #523): goods that wait in the post room for more than 2 days want another clerk, with a sorting case, since the clerks sort goods with the time their letters leave over.
  if (!find('postRoom') && s.merch.deliveries.ordered.length > 0 && placeFor(s, 'postRoom')) s = setUpStudio(s, 'postRoom');
  // Studio titles wait in the post room too (#685).
  const waiting = s.merch.deliveries.unsorted.some((l) => s.day - l.arrived > 2) || s.merch.deliveries.titles.some((l) => l.arrived !== undefined && s.day - l.arrived > 2);
  // Only with a case to work at: a clerk without one sorts nothing and gets letters of their own, so the goods waited longer and the bot hired on (about 100 clerks by 2006).
  if (find('postRoom') && waiting && s.candidates.some((c) => c.role === 'clerk')) {
    const posts = () => s.rooms.filter((r) => r.type === 'postRoom');
    const cases = () => posts().reduce((n, r) => n + r.furniture.filter((f) => f.type === 'sortingCase').length, 0);
    const clerks = s.employees.filter((e) => e.role === 'clerk').length;
    if (cases() <= clerks) {
      const roomy = posts().find((r) => findFreeSpot(s, r, 'sortingCase'));
      if (roomy) s = must(autoPlaceFurniture(s, roomy.roomId, 'sortingCase'));
      else if (isFirstOfMonth(s.day) && placeFor(s, 'postRoom')) s = setUpStudio(s, 'postRoom');
    }
    if (cases() > clerks) s = hireBest(s, 'clerk', 1);
  }
  // Boxes: fill the pieces of each item that stands on one, at the fair price (the bots set none).
  for (const item of s.merch.items.filter((i) => shopHolds(s, i) > 0 && kindBlocker(s, i.kind, i.subject, i.season) === null)) {
    const now = s.merch.items.find((i) => i.id === item.id)!;
    const missing = shopHolds(s, now) - now.units - onTheWay(s, now.id);
    const boxes = Math.min(Math.floor(missing / MERCH.box), Math.floor(roomLeft(s, now) / MERCH.box));
    if (boxes >= 1 && s.money > 150_000) s = attempt(s, (x) => buyBoxes(x, item.id, boxes));
  }
  return s;
}

/**
 * Servers (0.25.0, #634): once the company has Personal computer, every bot buys server racks in a library until it has one for each
 * channel and one for every 15 PCs; a rack serves both at once, and the streaming service too. The cables to them are drawn by `played`.
 */
function keepServers(state: GameState): GameState {
  if (!state.techs.includes('personalComputer')) return state;
  const wanted = Math.max(licensedChannels(state).length, Math.ceil(pcList(state).length / SERVERS.pcsPerRack));
  return rackList(state).length >= wanted ? state : addRacks(state, wanted);
}

/**
 * Robberies (0.25.0, #609): a piece a thief took from a studio with audience seating is bought again at once, so a stolen TV camera
 * does not keep the show off the air. Only a piece the studio's checklist asks for and the insurer paid for is bought; the bots'
 * own plans are left as they are.
 */
function buyStolenBack(state: GameState): GameState {
  if (state.ledger.insurance <= 0 && state.monthlyReports.every((r) => !(r.insurance > 0))) return state;
  let s = state;
  for (const room of state.rooms) {
    if (!room.furniture.some((f) => f.type === 'audienceSeating')) continue;
    for (const [type, n] of missingFurniture(s, room)) {
      if (!furnitureSpec(type).stealable) continue;
      for (let i = 0; i < n; i++) s = attempt(s, (x) => autoPlaceFurniture(x, room.roomId, type));
    }
  }
  return s;
}

/** What a bot hands back to the game: the state it played, without the id of what it built last, which is the bot's own business. */
function played(state: GameState): GameState {
  // The test players draw every cable the building needs, as soon as there is one to draw (0.24.0, #516).
  // A studio out of reach of master control gets a switch room near it first (0.25.0, #631).
  // Every test player declines a dilemma (0.26.0, #774), so the economy they guard stays what it was.
  const asked = state.dilemma ? attempt(state, (x) => answerDilemma(x, 'decline')) : state;
  const wired = withEveryCable(withSwitchRooms(keepServers(buyStolenBack(asked))));
  if (!('lastId' in wired)) return wired;
  const { lastId: _, ...game } = wired as GameState & { lastId?: Id };
  return game;
}

/** A host who is unsafe to work with (0.22.0, #259) is let go at once. The sensible and the capital bot hire no psychologist; the growers do (`coachUnsafeHost`, #455). */
function letUnsafeHostGo(state: GameState): GameState {
  const unsafe = unsafeHost(state);
  return unsafe ? attempt(state, (x) => fire(x, unsafe.id)) : state;
}

/**
 * Furnishes the rooms people work in (0.24.0, #515), once a week and from `BARE.from` staff, with money in hand:
 * a bin and the plants a room lacks, where there is a free spot, and the teams seated together. A planter
 * never takes the last free workstation spot of an office. The neglectful bot and the one without support leave it out.
 */
function furnishRooms(state: GameState): GameState {
  if (state.day % 7 !== 0 || state.employees.length < BARE.from || state.money < 100_000) return state;
  let s = state;
  for (const row of roomAdvice(s).rows) {
    if ((row.kind !== 'bin' && row.kind !== 'comfort') || row.noSpot || !row.piece) continue;
    const room = s.rooms.find((r) => r.roomId === row.roomId);
    let next = s;
    for (let n = 0; n < row.count; n++) next = attempt(next, (x) => autoPlaceFurniture(x, row.roomId, row.piece!));
    const after = next.rooms.find((r) => r.roomId === row.roomId);
    if (room?.type === 'office' && after && !findFreeSpot(next, after, 'workstation')) continue;
    s = next;
  }
  return attempt(s, seatTeams);
}

// The test players, as the game and the tests know them.
export const sensibleBot: Bot = (state) => played(furnishRooms(runGiftShop(sensibleBotMoves(letUnsafeHostGo(state)))));
export const capitalBot: Bot = (state) => played(furnishRooms(runGiftShop(capitalBotMoves(letUnsafeHostGo(state)))));
export const neglectfulBot: Bot = (state) => played(neglectfulBotMoves(state));
export const growthBot: Bot = (state) => played(furnishRooms(upgradeTransmitterWhenItPays(runGiftShop(growthBotMoves(coachUnsafeHost(state))))));
export const networkBot: Bot = (state) => played(furnishRooms(upgradeTransmitterWhenItPays(runGiftShop(networkBotMoves(coachUnsafeHost(state))))));
export const noSupportBot: Bot = (state) => played(noSupportBotMoves(state));
export const researchBot: Bot = (state) => played(furnishRooms(upgradeTransmitterWhenItPays(runGiftShop(researchBotMoves(coachUnsafeHost(state))))));
export const tvBot: Bot = (state) => played(furnishRooms(upgradeTransmitterWhenItPays(runGiftShop(tvBotMoves(coachUnsafeHost(state))))));
export const streamBot: Bot = (state) => played(furnishRooms(upgradeTransmitterWhenItPays(runGiftShop(streamBotMoves(coachUnsafeHost(state))))));
