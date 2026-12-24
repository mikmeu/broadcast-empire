import { ACTIVE_REGIONS, AUTOMATION, START_YEAR, type Difficulty } from '../config/balance';
import { startingMoney } from './difficulty';
import { cleanLook, defaultLook, isLook, type Look } from '../config/looks';
import { buildingFor } from '../config/office';
import type { MapFile } from '../mods/mapFile';
import { NO_MOD_EVENTS, type ModEvents } from '../mods/eventsFile';
import type { RegionId } from '../config/world';
import { refreshMarket } from './content';
import { PRODUCTION_COMPANIES } from '../config/productionCompanies';
import { createSeries } from './productions';
import { generateCandidates, generateRivals } from './generate';
import { initialIssued } from './licenses';
import { startingPolitics } from './politics';
import { Rng } from './rng';
import { emptyLedger, type GameState } from './state';

/** What the player decides when a game starts, besides the difficulty. */
export interface Setup {
  playerName: string;
  companyName: string;
  headquarters: RegionId;
  /** The character the player made for themselves. Left out, they get one by their name. */
  look?: Look;
  /** A custom map to play on, instead of the region's own town (0.21.0, #290). The caller has set it up with `useMapFor` (src/mods/playMap.ts). */
  customMap?: MapFile | null;
  /** The event packs the game plays with (0.26.0, #782), as `modEventsOf` makes them. Left out: none. */
  modEvents?: ModEvents;
}

/** For games that start without the form: tests, and saves from before the form existed. */
export const DEFAULT_SETUP: Setup = { playerName: 'The founder', companyName: 'Your company', headquarters: 'capital' };

/** The longest a name can be, in characters. */
export const NAME_LENGTH = 32;

/** A name as it is kept: without spaces around it or runs of them inside it, and not too long. */
export const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, NAME_LENGTH).trim();

/** Why a game can't start with this setup, or null if it can. */
export function setupError(setup: Setup): string | null {
  if (!cleanName(setup.playerName)) return 'Fill in your name.';
  if (!cleanName(setup.companyName)) return 'Give your company a name.';
  if (!ACTIVE_REGIONS.includes(setup.headquarters)) return 'Pick a region for your headquarters.';
  if (setup.look !== undefined && !isLook(setup.look)) return 'Choose a character.';
  return null;
}

export function createInitialState(seed: number, difficulty: Difficulty = 'normal', setup: Setup = DEFAULT_SETUP): GameState {
  const error = setupError(setup);
  if (error) throw new Error(error);
  const state: GameState = {
    day: 0,
    seed,
    rngState: seed >>> 0,
    difficulty,
    playerName: cleanName(setup.playerName),
    look: setup.look ? cleanLook(setup.look) : defaultLook(cleanName(setup.playerName)),
    companyName: cleanName(setup.companyName),
    headquarters: setup.headquarters,
    building: setup.customMap ? 'map' : buildingFor(setup.headquarters).id,
    nextId: 1,
    money: startingMoney(difficulty),
    dividendsPaid: 0,
    prestige: 0,
    listeners: 0,
    viewers: 0,
    researchPoints: 0,
    techs: [],
    decadeReached: 1970,
    reputation: 0,
    rooms: [],
    wires: [],
    employees: [],
    candidates: [],
    licenses: [],
    channels: [],
    shows: [],
    rivals: [],
    offers: [],
    commercialRequests: [],
    contracts: [],
    makegoods: [],
    showSales: [],
    studioLets: [],
    campaigns: [],
    campaignProposals: [],
    promotion: {},
    campaignHistory: [],
    record: { merchSold: 0, lawsuitsSettled: 0, eventsHeld: 0, campaignMedia: [], managersHired: [], suedRival: false, coachings: 0, gradeUps: [] },
    loan: null,
    floorsUnlocked: 1,
    licensesIssued: initialIssued(0),
    auctions: [],
    licenseBars: [],
    library: [],
    records: [],
    market: { titles: [], rights: [] },
    relations: {},
    sportsRights: [],
    studioDeals: [],
    companies: PRODUCTION_COMPANIES.map((c) => structuredClone(c)),
    series: createSeries(seed),
    seasonDeals: [],
    productionOrders: [],
    rightsAuctions: [],
    eventRights: [],
    themeWeeks: [],
    ownEvents: [],
    vans: [],
    deliveryVan: null,
    officeParty: null,
    helicopter: null,
    executiveHelicopter: null,
    breakingNews: { stories: [], told: [], breakIns: [] },
    investigations: [],
    publishedReports: [],
    poachOffers: [],
    awards: { nominations: null, past: [], raises: [] },
    lastPoachDay: null,
    headlines: [],
    // Filled in below, once the people of the game have names.
    politics: { nextElection: 0, snap: false, president: { name: '', terms: 0 }, vicePresident: { name: '', terms: 0 }, history: [] },
    milestones: [],
    unlocked: [],
    xp: 0,
    level: 0,
    lastDay: null,
    weekAgo: {},
    week: [],
    ledger: emptyLedger(),
    weeklyReports: [],
    monthlyReports: [],
    messages: [],
    nextMessageId: 1,
    mailOff: [],
    todos: [],
    nextTodoId: 1,
    merch: { items: [], deliveries: { ordered: [], unsorted: [], parcels: [], titles: [] } },
    negativeMonths: 0,
    bailedOut: false,
    bankrupt: false,
    // Every new game starts with Uncle Tabby's welcome and Penny's offer.
    guide: { stage: 'welcome', seen: [], quiet: 0 },
    meetings: {},
    channelMeetings: {},
    brainstorms: {},
    unrest: {},
    offAir: {},
    shortOfProducers: [],
    storage: [],
    grace: {},
    streaming: null,
    lawsuits: [],
    contractClaims: [],
    agreedHosts: [],
    levelUps: { count: 0, raise: 0, name: null },
    complaints: [],
    flexWorkers: [],
    staffLog: [],
    salesLog: { entries: [], units: {} },
    marketResearch: 0,
    automation: { sponsors: false, temps: false, contracts: false, promotions: false, campaigns: false, campaignBudget: AUTOMATION.campaignBudget, licenses: false, contentDeals: false, ended: [] },
    dilemma: null,
    dilemmaLog: [],
    audienceEffects: [],
    freeLicences: 0,
    modFurniture: {},
    // The game's own copy of its event packs, as of the map below.
    modEvents: setup.modEvents ? structuredClone(setup.modEvents) : NO_MOD_EVENTS(),
    // The game's own copy: nothing that happens to the map in the folder (or to the list the form holds) reaches it.
    customMap: setup.customMap ? structuredClone(setup.customMap) : null,
  };

  const rng = new Rng(state.rngState);
  state.candidates = generateCandidates(state, rng, START_YEAR, true);
  state.rivals = generateRivals(state, rng);
  refreshMarket(state, rng);
  state.rngState = rng.state;
  // Drawn apart from the main stream, after everyone else has a name.
  state.politics = startingPolitics(state);
  return state;
}
