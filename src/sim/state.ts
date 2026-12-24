// Game state types and the small helpers that write to a draft state.
// This file imports only types and config, and inbox.ts, which does the same,
// so every sim module can import it without creating an import cycle. New games
// are built in newGame.ts.

import type { Look } from '../config/looks';
import type { CampaignMedium, Difficulty, MerchKind, OwnEventKind, ThemeWeekKind } from '../config/balance';
import type { Beat, Format, GenreId, StoryGenre } from '../config/genres';
import type { MilestoneId } from '../config/milestones';
import type { Flavour, ProductionCompany, SeriesKind } from '../config/productionCompanies';
import type { MapFile } from '../mods/mapFile';
import type { ModEvents } from '../mods/eventsFile';
import type { BuildingId,FurnitureSpec, FurnitureType, RoomShape, RoomType } from '../config/office';
import type { FurnitureAsset } from '../office/assets';
import type { Feature, WindowRef } from '../config/unlocks';
import type { Personality } from '../config/rivals';
import type { TechId } from '../config/tech';
import type { AudienceId, Medium, RegionId } from '../config/world';
import { senderFor, type From, type MailGroup } from './inbox';

export type Id = string;

// --- Office ---

export interface Furniture {
  id: Id;
  type: FurnitureType;
  /** Tile position inside the room. */
  x: number;
  y: number;
  /** Quarter turns, counter-clockwise seen from above (0–3). An odd turn swaps the footprint's width and depth. */
  turn: number;
  /** Technology tier (1 for furniture without tiers). */
  tier: number;
  /** 0–100; at 0 the item is broken. Durable furniture stays at 100. */
  condition: number;
  /** The day it was bought. What it sells for falls with its age (see `resaleValue`). */
  boughtOn: number;
  /** The merchandise item this piece of a gift shop holds (0.24.0, #522): one item to a piece. Missing when the piece is empty. */
  goods?: Id;
}

/** A fault in the building that makes a room unpleasant to work in until maintenance fixes it. */
export interface BuildingIssue {
  kind: 'lighting' | 'heating';
  /** Days of maintenance work still needed. */
  workLeft: number;
}

/**
 * A room the player has: one they rent, or the reception. It carries its own
 * place in the building (its floor, its rectangle and its door), so a room is
 * where the game says it is, not where the building once had it.
 */
/** One cable the player has drawn, between two points of the Cables window (0.24.0, #516). */
export interface Wire {
  from: string;
  to: string;
}

export interface RentedRoom extends RoomShape {
  roomId: string;
  name: string;
  /** Comes with the building: it is not rented and can't be given up. */
  fixed?: true;
  /** A dressing room set for one host (0.25.0, #672): it makes up only them, and fans find them harder to reach. Missing: for everyone. */
  hostId?: Id;
  /** An office or a management office set for one department (0.26.0, #796): only its people work there, and they sit there first. Missing: for everyone. */
  onlyDepartment?: Department;
  type: RoomType | null;
  furniture: Furniture[];
  /** 0–100; drops with use and is restored by cleaners. */
  cleanliness: number;
  issue: BuildingIssue | null;
}

// --- People ---

export type Role =
  | 'host'
  | 'production'
  | 'channelManager'
  | 'sales'
  | 'marketing'
  | 'researcher'
  | 'manager'
  | 'cleaner'
  | 'technician'
  | 'maintenance'
  | 'writer'
  | 'editor'
  | 'engineer'
  | 'scheduler'
  | 'cook'
  | 'clerk'
  | 'talentManager'
  | 'guard'
  | 'recruiter'
  | 'lawyer'
  | 'callAgent'
  | 'reporter'
  | 'journalist'
  | 'meteorologist'
  | 'psychologist';

/**
 * The teams of the company (0.15.0): the people who meet together in a
 * meeting room, and who strike together when their morale is low. Managers
 * belong to none of them. See TEAMS in sim/teams.ts.
 */
export type TeamId = 'hosts' | 'production' | 'sales' | 'marketing' | 'research' | 'support';

/**
 * A consultant's brainstorm for a channel (0.25.0, #601): it runs from `from` to `until`, both days included, one day for each show it covers,
 * and the shows are fresh again on the day after. `shows` are fixed when it starts; `done` is set when they have been made fresh.
 */
export interface Brainstorm {
  from: number;
  until: number;
  shows: Id[];
  done: boolean;
}

/** When a team last met in a meeting room, and whether it meets every month by itself (0.15.0). */
export interface Meeting {
  /** The day of the last meeting, or null if it has not met yet. */
  on: number | null;
  /** The morale it lifts each member by, for MEETINGS.lasts days: less when the room had fewer seats than the team had people. */
  lift: number;
  /** Called again by itself as soon as it may be (see MEETINGS.every). */
  monthly: boolean;
  /** Its leader sends you the minutes after each meeting (0.20.0, #151). */
  minutes: boolean;
  /** The meeting room the last meeting sat in (0.25.0, #638): the office shows the team there on the day. Missing in a meeting held before. */
  room?: Id;
  /** The share of a day's work the team got done on the day of the meeting: less when people stood for want of seats (0.25.0, #602). Missing: MEETINGS.workOnTheDay. */
  work?: number;
  /** The meeting room you chose for its meetings (0.25.0, #602); missing: the largest free one. If it is taken the day they meet, they get the largest free one. */
  roomChoice?: Id;
}

/** The office party last thrown (0.25.0, #615): the day, the room, and the morale it lifts everyone by (fixed on the day, less when the room was too small). */
export interface OfficeParty {
  on: number;
  roomId: Id;
  lift: number;
}

/** A team whose morale is too low (0.15.0; see STRIKES in balance.ts). */
export interface Unrest {
  /** The first day of the spell of low morale. */
  since: number;
  /** The day the team threatened to strike, or null if it has not yet. */
  warnedOn: number | null;
  /** The team is on strike until the start of this day, or null if it is not. */
  strikeUntil: number | null;
}

/** Departments that can have a manager. */
export type Department = 'production' | 'sales' | 'marketing' | 'research' | 'hr' | 'facilities';

export interface Person {
  id: Id;
  name: string;
  role: Role;
  /** 1–100 */
  skill: number;
  /** Per month. */
  salary: number;
  /** Hosts only: genres where their skill counts in full. */
  specialties: GenreId[];
  /** Hosts only: 0–100. */
  fame: number;
  /** Managers only: the department they lead. */
  department: Department | null;
  /**
   * The game day they were born (0.20.0, #174): it can be before the first day of the game, so it can be negative.
   * Their age is worked out from it (`ageOf`, sim/life.ts). Missing for someone who is not part of the life of
   * the company (a test person, say): they never fall ill, retire or die.
   */
  bornOn?: number;
  /**
   * Their grade (0.24.0, #518, #558): junior, medior or senior, for the jobs that have grades (see `gradesFor`, sim/grades.ts).
   * Missing for a job without grades, and for the people of old tests: they ask nothing and want nothing.
   */
  seniority?: Seniority;
  /** Journalists only (0.25.0, #700): what they cover. It counts from medior up; a junior works the same on every beat. */
  beat?: Beat;
  /**
   * The day they started their current work (0.24.0, #518, #560): a new show, station, sales job, campaign or grade starts it again. Boredom
   * counts from it (see sim/boredom.ts). Missing for the people of old tests: they never get bored.
   */
  sameWorkSince?: number;
}

/** A grade of a job (0.24.0, #558). Not to be mixed up with `salesGrade`, the number that sets how many brands a salesperson works on. */
export type Seniority = 'junior' | 'medior' | 'senior';

/** Someone in the hiring pool. */
export interface Candidate extends Person {
  /**
   * A host a recruiter found in the place of one who works out their notice
   * (0.17.0), by the leaving host's id: they stay in the pool past the monthly
   * refresh until they are hired or that host has gone. Unset or null for everyone else.
   */
  foundFor?: Id | null;
  /**
   * A rival that fights you has made this host an offer too (0.23.0, #415): they stay in the pool,
   * asking more, until the game day `on` (the 15th), when they sign with the rival. Unset for everyone else.
   */
  rivalOffer?: { rivalId: Id; on: number } | null;
}

/** What an audio engineer can be set to (0.25.0, #580); more kinds come with the jingles and commercials. */
export type EngineerTaskKind = 'promos' | 'jingles' | 'showJingles' | 'tvJingle' | 'commercial';

/** A task of an audio engineer for one of their station's jobs: it has `daysLeft` days to run from `startedOn`. */
export interface EngineerTask {
  kind: EngineerTaskKind;
  channelId: Id;
  /** The show a `showJingles` or `tvJingle` task is for (0.25.0, #582, #583); for a `tvJingle` the channel is the TV channel it airs on. */
  showId?: Id;
  /** The sponsor a `commercial` task is made for (0.25.0, #584). */
  sponsor?: string;
  startedOn: number;
  daysLeft: number;
}

/** A sponsor that a salesperson on brands works on has asked for a commercial (0.25.0, #584; see COMMERCIALS): an engineer can take it until `expiresOn`. */
export interface CommercialRequest {
  id: Id;
  sponsor: string;
  askedOn: number;
  expiresOn: number;
}

export interface Employee extends Person {
  hiredOn: number;
  /**
   * Journalists (0.25.0, #702): the days they worked on a show of each beat that aired (see `gainBeatExperience`, sim/staff.ts). A junior's fit
   * grows with the days on the show's beat. Missing: none yet. The days stay when they leave a show.
   */
  beatXp?: Partial<Record<Beat, number>>;
  /** XP towards the next level. */
  xp: number;
  level: number;
  /** 0–100; see MORALE in balance.ts. */
  morale: number;
  /** Support staff only: the room they worked in today, if any. */
  location: string | null;
  /**
   * The workstation or manager's desk they were given as their own, by its
   * id, or null: then they take whatever is free (see `employeesWithDesk`).
   */
  desk: Id | null;
  /** Away on a course until this day, with a stand-in at their work, or null (see TRAINING). */
  trainingUntil: number | null;
  /** The workshop they sit their course in, by its room id, or null for a course outside or none (0.18.0; see WORKSHOP). */
  courseIn: string | null;
  /** The day a manager was sent on the executive course, for one a year each (0.25.0, #647; see EXECUTIVE_COURSE); missing if never. */
  executiveOn?: number;
  /** The id of the car park bay (src/office/parking.ts) that is this manager's own (0.25.0, #673): their car parks there, for rent (DEMANDS.parking). Missing: none. */
  parkingBay?: number;
  /**
   * A host who has signed with a rival and works out their notice: they leave at the start of `on` (see POACH.noticeDays), or null.
   * `found` once a recruiter has found someone in their place (0.17.0; see RECRUITING).
   */
  leaving: { on: number; rivalId: Id; found?: true } | null;
  /** Someone bored who has handed in their notice (0.24.0, #561; see BOREOUT): they leave at the start of `on`, unless new work or a promotion takes it back. Missing or null when not. */
  quitting?: { on: number } | null;
  /** The day this person last saw the psychologist (0.25.0, #613; see PSYCHOLOGY): they are less bored for PSYCHOLOGY.visitDays. Missing when never. */
  visitedOn?: number;
  /** The day you last matched a rival's offer for this host (0.23.0, #413): rivals leave them alone for POACH.restDays. Missing or null when never. */
  courtedOn?: number | null;
  /** A host in the talent programme until this day, presenting nothing meanwhile (see TALENT), or null. */
  talentUntil: number | null;
  /** Away on leave or ill, or told they will be (0.20.0, #174; see LIFE). Missing or null when not. */
  away?: Away | null;
  /** The host who presents this host's shows too while they are ill (0.21.0, #352; see LIFE.backup). Missing or null for none. */
  backupId?: Id | null;
  /** What a salesperson works on (0.21.0, #360): deals (offers, selling shows, letting studios) or brands (relationships). Missing counts as deals. */
  salesJob?: SalesJob;
  /** What a post room clerk works on (0.25.0, #611). Missing or null means everything. */
  clerkTask?: ClerkTask | null;
  /** What a researcher works on (0.25.0, #666): research points, or market research for the Ratings window. Missing or null means points. Market research needs a head of R&D at work. */
  researchTask?: ResearchTask | null;
  /** The sponsors a salesperson on brands works on, by name; the last ones pause when their grade falls under what it takes (see BRANDS). */
  brands?: string[];
  /** An audio engineer's task (0.25.0, #580); missing or null means promos and moods for their station. See sim/engineers.ts. */
  task?: EngineerTask | null;
  /** An audio engineer takes the commercials sponsors ask for by themselves (0.25.0, #584). Missing counts as off; you can still accept one by hand. */
  commercials?: boolean;
  /**
   * A host who is unsafe to work with (0.22.0, #259; see PSYCHOLOGY). `since` is the day it began; `coachedUntil` the day a
   * psychologist's coaching ends, or null; `reported` once the press has heard; `cleared` once coached (never again).
   * Missing or null when not.
   */
  conduct?: Conduct | null;
  /**
   * A host's contract (0.24.0, #517, #550): `shows` is its length, `endsOn` the day it runs out (a show a day), `ask` the monthly pay the
   * host asks for a year's contract once it comes up for renewal (see HOST_CONTRACTS.noticeDays), `ending` set once you said no.
   * Missing for managers and for the people of old tests: no end. Not to be mixed up with `GameState.contracts`, the sponsors'.
   */
  contract?: HostContract;
}

/** What a host is held to (see `Employee.contract`). */
export interface HostContract {
  shows: number;
  endsOn: number;
  ask?: number;
  ending?: true;
  /** Set when you fired the host within the contract and they held you to it (0.24.0, #551): paid to `endsOn`, presenting nothing. */
  held?: true;
}

/** The state of a host who is unsafe to work with, or was (see `Employee.conduct`). */
export interface Conduct {
  since: number;
  coachedUntil: number | null;
  /** The psychologist who coaches them. */
  coachId?: Id;
  reported?: true;
  cleared?: true;
}

/** What a salesperson works on (0.21.0): deals, brands, the till of a gift shop or the orders of a storage room. */
export type SalesJob = 'deals' | 'brands' | 'airtime' | 'till' | 'orders';

/**
 * A spell away from work. It is told ahead of time (`from` is still to come) for a leave, and the person is
 * away from the start of `from` up to the start of `until`. A temp does their work meanwhile, or nobody does.
 */
export interface Away {
  reason: 'leave' | 'sick';
  from: number;
  until: number;
  /** The temp the agency sent, with the monthly price of them (the agency's mark-up included), or null. */
  temp: { name: string; salary: number; /** Set when a flex worker stands in: they are paid on the payroll, so `salary` is 0. */ flexId?: Id } | null;
  /** Set when the player sent the stand-in away: no flex worker steps in again for this spell. */
  noFlex?: true;
}

/** One piece of staff news kept for the HR report (0.25.0, #599). `by` is who stands in; `until` and `long` are for an illness or leave; `cause` is why someone fell ill. */
export interface StaffLogEntry {
  day: number;
  kind: 'ill' | 'leave' | 'back' | 'standIn' | 'temp' | 'backupOver';
  name: string;
  role: Role;
  until?: number;
  long?: boolean;
  cause?: 'morale' | 'bored' | 'age';
  by?: string;
}

/** One piece of sales news kept for the head of Sales's report (0.25.0, #603). `text` is the line as it would have been mailed; `amount` is what restocking cost. */
export interface SalesLogEntry {
  day: number;
  kind: 'bought' | 'signed' | 'level' | 'contractEnded' | 'airtimeGiven' | 'dealEnded' | 'merchSelling';
  text: string;
  amount?: number;
}

/** The sales news of a month and the units each item sold in it (0.25.0, #603); cleared by the report on the 1st. */
export interface SalesLog {
  entries: SalesLogEntry[];
  units: Record<Id, number>;
}

/** A person on the payroll who stands in for whoever is away (0.20.2, #265; see LIFE.flex). Not an employee: no desk, no morale, never ill. */
export interface FlexWorker {
  id: Id;
  name: string;
  /** The monthly pay. */
  salary: number;
  hiredOn: number;
  /** A standing choice (0.23.1, #499): the only people this flex worker stands in for by themselves. Missing: anyone but a host. */
  focus?: FlexFocus;
}

/** Whom a flex worker covers by themselves: only channel managers, or only the production team. */
export type FlexFocus = 'channelManager' | 'production';

// --- Broadcasting ---

export interface License {
  id: Id;
  regionId: RegionId;
  medium: Medium;
  channelId: Id;
  /** What was paid for it (counts towards company value). */
  price: number;
  /** The license returns to auction on this day (see RENEWAL in balance.ts). */
  expiresOn: number;
  /** The day a radio license was bought after the start: its listeners build up from then (0.23.0, #430; see `licenseRamp`). Missing: established. */
  since?: number;
  /** Bought from a rival (0.23.0, #476): who held it, what was paid (the list price is in `price`) and the day. */
  takenOver?: { from: Id; paid: number; on: number };
  /** The licence's transmitter (0.23.0, #478): its tier, and everything spent on it. Missing: tier 0. Lost with the licence. */
  transmitter?: { tier: 1 | 2 | 3; paid: number };
  /** What the broadcasting authority has on this license this term (0.19.0). Missing in a license made before; see `recordOf` in sim/regulator.ts. */
  record?: LicenseRecord;
}

/** A license's record this term: complaints upheld (0.19.0). */
export interface LicenseRecord {
  upheld: number;
}

/** The rules of the broadcasting authority (0.19.0). See REGULATOR in config/balance.ts. */
export type Rule = 'adult' | 'teleshopping' | 'news' | 'votes' | 'ads';

/** A complaint to the broadcasting authority about one of the player's channels (0.19.0). See sim/regulator.ts. */
export interface Complaint {
  id: Id;
  rule: Rule;
  channelId: Id;
  /** The region whose license it counts against. */
  regionId: RegionId;
  /** What it said when it came in, for the Licenses window. */
  text: string;
  filedOn: number;
  /** The day it is decided. */
  decideOn: number;
  /** What the fine would be, in euros. */
  fine: number;
  /** null while open; then whether the complaint was upheld. */
  upheld: boolean | null;
}

export type LogoShape = 'circle' | 'square' | 'diamond' | 'shield' | 'hexagon' | 'star' | 'tv' | 'banner';

/** The font of a logo's initials (#735). */
export type LogoFont = 'display' | 'body' | 'serif' | 'mono';

export interface Logo {
  shape: LogoShape;
  font: LogoFont;
  color: string;
  initials: string;
}

export interface Channel {
  id: Id;
  name: string;
  logo: Logo;
  medium: Medium;
  managerId: Id | null;
  /** The audio engineer put on this radio station (0.24.0, #512); none if missing. */
  engineerId?: Id | null;
  /** Show per slot, in SLOTS order. */
  schedule: (Id | null)[];
  /** 0–1 per region. */
  reputation: Partial<Record<RegionId, number>>;
  /** What the station's promos and moods are worth, 0–1 (0.25.0, #580): the engineer builds it, it fades without one. Missing counts as 0. */
  promos?: number;
  /** The day the engineer finished the station's last jingle pack (0.25.0, #581; see sim/jingles.ts), or null / missing for none yet. */
  jinglesOn?: number | null;
  /** The social media account (0.18.0): its marketer and its following, 0–1. Null while there is none. */
  social: { marketerId: Id | null; following: number } | null;
  /** Minutes of ads an hour (0.21.0): the dial, ADS.min to ADS.max. See sim/adMinutes.ts. */
  adMinutes: number;
}

/**
 * A produced show (host, staff, studio) or, for licensed genres, a program slot
 * that airs a title from the library each day (no host, staff or studio).
 */
export interface Show {
  id: Id;
  name: string;
  genre: GenreId;
  hostId: Id | null;
  staffIds: Id[];
  /** The writers who write it (0.14.0): see `writers` in config/genres.ts. */
  writerIds: Id[];
  /** The video editor who edits it, for a produced TV show (0.14.0): none or one. */
  editorIds: Id[];
  /** The three hosts on the jury of a talent show (0.23.0, #405); only a talent show has one. */
  jury?: Id[];
  /** Room id of the studio. */
  studioId: string | null;
  /** 0.6–1 */
  freshness: number;
  /** How bold the show is (0.19.0): it matters only in the genres that can be sued (see `lawsuitSource` in config/genres.ts). */
  tone: Tone;
  /** The show's format (0.22.0, #260): an option in each of five acts, only for the shows their writers lead (see FORMATS in config/genres.ts). */
  format?: Format;
  /** The day the format was last rewritten (a new show: the day it was made); null for a show that can rewrite at once. */
  formatChangedOn?: number | null;
  /** The show's own following, 0–1 (0.20.0): it builds while the show airs and fades off the air. Merchandise sells on it; see sim/merchandise.ts. */
  fans?: number;
  /** How much the show is the talk of the day, 0–1 (0.21.0): it fades, and awards, a good run and a campaign lift it. Merchandise sells on it. */
  hype?: number;
  /** New episodes aired (0.25.0, #592): 65 make a season (SEASON in config/balance.ts). A recorded show counts the new episodes out of the can (not reruns), a live show its days on the air. The merchandise of its seasons follows. */
  episodesAired?: number;
  /** Set once the show's merchandise has first sold, so the player is told only once. */
  sells?: boolean;
  /** For a show made in advance (0.25.0, #589; see sim/recording.ts): the scripts its writers have turned in and nobody has shot yet; fractional, so the pace adds up. */
  scripts?: number;
  /** The episodes in the can: how many, and their mean quality, fixed on the days they were shot. */
  canned?: { episodes: number; quality: number };
  /** The quality of the last new episode that aired: its rerun is made from it. */
  lastEpisode?: number;
  /** The news said about its can (0.25.0, #590), once: it has a week left ('low') or none ('dry'). Cleared when the can lasts 14 days again. */
  bufferNews?: 'low' | 'dry';
  /** The day the engineer last finished jingles for this show (0.25.0, #582); null before the first. See sim/jingles.ts. */
  jingleOn?: number | null;
  /** The segments of a news, sports or talk show (0.25.0, #717; see `segmentsOf` in config/genres.ts): a story genre and the journalists on it. `staffIds` is all of them together. */
  segments?: { genre: StoryGenre; journalistIds: Id[] }[];
  /** The day the segments were last swapped (a new show: the day it was made). */
  segmentsChangedOn?: number;
  /** The weather and the traffic report on a news show (0.25.0, #717): on if missing. The weather studio and the helicopter lift the show only while they are on. */
  weatherOn?: boolean;
  trafficOn?: boolean;
}

/**
 * An item of merchandise (0.24.0, #521): one kind of goods for one subject (a show, a channel or a host), with a name the player gives it,
 * the units left in the shop and storage, and what they cost (for clearing them at a loss). One item to a subject, kind and season.
 */
export interface MerchItem {
  id: Id;
  kind: MerchKind;
  /** The id of the show, the channel or the host it is made for. */
  subject: Id;
  /** A season tape's season; a box set's first season; else 1. */
  season: number;
  name: string;
  units: number;
  paid: number;
  /** The price a unit sells for, as the player set it (0.24.0, #522); missing: the fair price of the era. */
  price?: number;
  /** Units sold on each of the last 7 days, the newest last. */
  sold: number[];
  /** The Sales manager buys boxes again (0.24.0, #511): when what is in the house and on its way is under `under` units, `boxes` of them. Missing: off. */
  restock?: { under: number; boxes: number };
}

/** Boxes bought and not yet at the door (0.24.0, #523): they come on the vans of a later day than `day`. Merged per item and day. */
export interface OrderedGoods { item: Id; units: number; paid: number; day: number }

/** Goods the van brought, waiting in the post room to be sorted into storage. An afternoon load (`pm`) waits until the next day. Merged per item, day and van. */
export interface UnsortedGoods { item: Id; units: number; paid: number; arrived: number; pm?: boolean }

/** A packed order: its units are sold already, and the money comes when the afternoon van takes it. `money` is what it pays, after the refunds. Merged per item and sorting. */
export interface Parcel { item: Id; name: string; units: number; money: number; sorted: boolean }

/**
 * The titles of a studio contract on their way (0.25.0, #685). Without `arrived` the lot waits for a van; with it, the lot is in the
 * post room (`pm`: the afternoon van brought it, so it waits until the next day). The titles are drawn in full when the contract is signed.
 */
export interface TitleLot { dealId: Id; titles: Title[]; signed: number; arrived?: number; pm?: boolean }

/** Goods on their way (0.24.0, #523). Their units are not in `MerchItem.units`, which is what the house holds and can sell. */
export interface Deliveries {
  ordered: OrderedGoods[];
  unsorted: UnsortedGoods[];
  parcels: Parcel[];
  /** Studio titles on their way (0.25.0, #685). */
  titles: TitleLot[];
  /** Production has said that titles wait with no clerk to sort them (0.25.0, #685). Cleared when none wait. */
  titlesWarned?: boolean;
}

/** What went through the deliveries on a day (0.24.0, #523), in units. */
export interface DeliveriesDay {
  /** Brought by the vans. */
  arrived: number;
  /** Sorted from the post room into storage. */
  sortedIn: number;
  /** Packed as parcels. */
  packed: number;
  /** Parcels sorted for the afternoon van. */
  sortedOut: number;
  /** Taken away by the afternoon van. */
  sent: number;
  /** Trips the van or the courier made, and what they cost (0.25.0, #611). Missing on older days. */
  trips?: number;
  tripCost?: number;
}

/** The merchandise the company has made (0.24.0, #521). */
export interface Merchandise {
  items: MerchItem[];
  /** Goods on their way (0.24.0, #523). */
  deliveries: Deliveries;
}

/** A claim on a rival whose offer took a host away within their contract (0.24.0, #552). With a lawyer at a desk it can be sued for until `until`. */
export interface ContractClaim {
  id: Id;
  hostName: string;
  rivalId: Id;
  claim: number;
  until: number;
}

/** A rival's host you agreed to sign once their contract ends (0.24.0, #553): half the fee is paid, and the pay is fixed on the day you agreed. */
export interface AgreedHost {
  id: Id;
  name: string;
  fame: number;
  genre: GenreId;
  skill: number;
  salary: number;
  rivalId: Id;
  rivalName: string;
  /** The day the host joins. */
  on: number;
}

/** careful: fewer lawsuits and a smaller audience; bold: more of both. See LEGAL in config/balance.ts. */
export type Tone = 'careful' | 'normal' | 'bold';

/** What a lawsuit is about (0.19.0). Music copyright and the regulator's fines add theirs here. */
export type LawsuitSource = 'libel' | 'injury' | 'contract';

/** A lawsuit against one of the player's shows (0.19.0), or over a host's contract (0.24.0, #552). See sim/legal.ts. */
export interface Lawsuit {
  id: Id;
  /** The show that is sued; null for a contract case. */
  showId: Id | null;
  /** The show's name as it was when it was sued: the show may be gone by the court day. For a contract case, the host's name. */
  showName: string;
  /** A case the player brought, against a rival (0.24.0, #552). Missing: a case against the player. */
  side?: 'by';
  /** The rival a case by the player is against; or, with no `side`, the rival that sues the player over a host signed within their contract (0.24.0, #553). */
  rivalId?: Id;
  source: LawsuitSource;
  /** What is claimed, in euros. */
  claim: number;
  filedOn: number;
  /** The day the case is heard, if it is not settled before. */
  courtOn: number;
  /** The channel whose reputation a lost case hurts. */
  channelId: Id | null;
}

// --- Content (licensed titles) and sports rights ---

/** A licensed title the player owns. */
export interface Title {
  id: Id;
  name: string;
  genre: GenreId;
  /** 0–1 */
  quality: number;
  airingsLeft: number;
  /** CONTENT.minFreshness–1; drops each airing and recovers off air. */
  freshness: number;
  /** Teleshopping only: paid per airing instead of ad revenue. */
  fee: number;
  /** What each airing costs: a title is paid an airing at a time, on the days it airs. */
  perAiring: number;
  /** A film for adults (0.19.0): the broadcasting authority lets it air only in the late-night slot. */
  adult?: boolean;
  /** The studio contract this title comes with (0.25.0, #683): it has no airings cap, and leaves the library when the contract ends. */
  dealId?: Id;
  /** A season of a series (0.25.0, #693): the series, the season's number, its flavour (it bends the audiences' fit) and the new episodes it has left, which keep its freshness. */
  seriesId?: Id;
  season?: number;
  flavour?: Flavour;
  newEpisodes?: number;
}

/** A series or cartoon of a production company (0.25.0, #693). */
export interface Series {
  id: Id;
  companyId: string;
  name: string;
  kind: SeriesKind;
  flavour: Flavour;
  /** 0–1, before the lowest quality of the year lifts it and the season's appeal lowers it. */
  quality: number;
  /** The last season made. */
  season: number;
  /** The average share of the audience its last season drew. */
  popularity: number;
  /** The company has stopped it: its next season can be ordered, not signed (0.25.0, #695). */
  stopped?: boolean;
  /** A custom show: who ordered it, and the only one who can sign or order its later seasons (0.25.0, #695). */
  orderedBy?: Id;
}

/** A season or a custom show ordered from a production company and still in production (0.25.0, #695). */
export interface ProductionOrder {
  id: Id;
  ownerId: Id;
  companyId: string;
  /** The stopped series whose next season it is; none for a custom show, whose series is made when it is delivered. */
  seriesId?: Id;
  kind: SeriesKind;
  flavour: Flavour;
  /** The name of the series, drawn when it is ordered. */
  name: string;
  quality: number;
  /** The season it makes: 1 for a custom show. */
  season: number;
  episodes: number;
  perAiring: number;
  /** Paid when it was ordered; not refunded if it is cancelled. */
  upfront: number;
  orderedDay: number;
  readyDay: number;
}

/** An exclusive deal for one season of a series (0.25.0, #693). */
export interface SeasonDeal {
  id: Id;
  seriesId: Id;
  /** Who holds the deal: PLAYER (rivals hold none yet). */
  ownerId: Id;
  /** The season's number. */
  season: number;
  episodes: number;
  /** What each airing costs: the price the company proposed when it was signed. */
  perAiring: number;
  /** What was paid when it was signed. */
  upfront: number;
  startDay: number;
  endDay: number;
  /** Airings so far and the sum of their shares of the audience: the average is the season's popularity. */
  aired: number;
  shareTotal: number;
}

/** An exclusive contract with a film studio (0.25.0, #683). */
export interface StudioDeal {
  id: Id;
  studioId: string;
  /** Who holds the contract: PLAYER, or a rival (#686). */
  ownerId: Id;
  /** Titles in the contract. */
  titles: number;
  /** What each airing costs: the price the studio proposed when it was signed. */
  perAiring: number;
  /** What was paid when it was signed. */
  upfront: number;
  startDay: number;
  endDay: number;
  months: number;
}

export interface TitleOffer {
  id: Id;
  name: string;
  genre: GenreId;
  quality: number;
  airings: number;
  price: number;
  fee: number;
  adult?: boolean;
}

export interface RightsOffer {
  id: Id;
  name: string;
  /** Multiplies the appeal of sports shows. */
  prestige: number;
  months: number;
  price: number;
}

export interface SportsRights {
  id: Id;
  name: string;
  prestige: number;
  /** First day the rights no longer apply. */
  endDay: number;
}

/** A newly issued license, sold by sealed bid. */
export interface Auction {
  id: Id;
  medium: Medium;
  regionId: RegionId;
  /** Minimum bid: the license's list price. */
  reserve: number;
  /** Bids close at the start of this day. */
  endsOn: number;
  /** Rivals that want this license (shown to the player as a hint). */
  interested: number;
  bid: { channelId: Id; amount: number } | null;
  /**
   * Null for a newly issued license. For a renewal round: who holds the license
   * now (PLAYER or a rival's id), on which channel, and what it earns a year.
   */
  holder: { ownerId: Id; channelId: Id; value: number } | null;
}

export interface RivalShow {
  name: string;
  genre: GenreId;
  quality: number;
  hostFame: number;
  /** The show's host; empty for licensed programs. */
  hostName: string;
}

export interface RivalChannel {
  id: Id;
  name: string;
  logo: Logo;
  medium: Medium;
  regionIds: RegionId[];
  schedule: RivalShow[];
  reputation: Partial<Record<RegionId, number>>;
  /** The day each of its regional licenses returns to auction. */
  licenseExpiry: Partial<Record<RegionId, number>>;
}

export interface Rival {
  id: Id;
  name: string;
  personality: Personality;
  channels: RivalChannel[];
  /** What it can spend on answering you, on auctions and on renewals. Never below 0 (0.23.0, #409). */
  money: number;
  /** How closely it watches you, 0 to 1. Under RIVALRY.watch it plays exactly as it did before. */
  rivalry: number;
  /** The change it has announced for next season, or the budget that runs this season. One at a time. Always null for now. */
  move?: RivalMove | null;
}

export interface RivalMove {
  kind: 'move' | 'copy' | 'spend';
  /** Its own channel and slot. */
  channelId: Id;
  slot: number;
  /** What it is aimed at, kept as text so the news reads the same after you change your schedule. */
  against: { channelId: Id; show: string };
  /** 'move': the slot its show comes from. 'copy': the genre it will make. */
  from?: number;
  genre?: GenreId;
  /** The season start it begins on. 'spend' runs until `until`, the next season start. */
  on: number;
  until?: number;
}

// --- Sales, marketing and loans ---

export interface SponsorOffer {
  id: Id;
  sponsor: string;
  /** Radio offers fit radio shows, TV offers fit TV shows. */
  medium: Medium;
  /** Multiplies the baseline ad rate. */
  cpmMultiplier: number;
  /** Ad revenue from this audience is multiplied by SALES.preferredAudienceBonus. */
  preferredAudience: AudienceId | null;
  /** Average daily listeners the show must reach over the contract. */
  minListeners: number;
  weeks: number;
  penalty: number;
  /** Last day the offer can be accepted. */
  expiresOn: number;
  // The terms of 0.21.0 (#361): a missing one means none, so an offer or a contract from before is as it was.
  /** Pays more, and blocks the rival brands of its group on the channel. */
  exclusive?: boolean;
  /** Pays more; costs the show appeal and its host morale. */
  strings?: ContentStrings;
  /** Short pays less and can be renegotiated; long pays more and is locked. Set from the weeks. */
  length?: ContractLength;
}

export type ContentStrings = 'mention' | 'jingle' | 'tone';
export type ContractLength = 'short' | 'long';

export interface SponsorContract extends Omit<SponsorOffer, 'expiresOn'> {
  showId: Id;
  startDay: number;
  endDay: number;
  /** Sum of the show's daily listeners so far; days it doesn't air count as 0. */
  listenerSum: number;
  daysRun: number;
  /** The show's listeners on the day it was signed (0.21.0, #361): a short contract can be renegotiated when the show has grown past it. */
  signedListeners?: number;
  /** A short contract renegotiated once: it pays its premium, and its minimum went up. */
  renegotiated?: boolean;
}

/**
 * A contract that ended under its minimum (0.21.0, #361): for `SPONSOR_TERMS.makegood.decideDays` the player can choose a refund
 * (the penalty, and the brand drops a level) or free airtime (`days` of the show earning no ad money). With no choice it is a refund.
 */
export interface Makegood {
  id: Id;
  showId: Id;
  sponsor: string;
  /** What a refund costs. */
  penalty: number;
  /** Days of free airtime the other choice means. */
  days: number;
  /** The refund is taken on this day if nothing was chosen. */
  decideBy: number;
  /** Days of free airtime still to give, once airtime is chosen. Missing while the choice waits. */
  daysLeft?: number;
}

/** A show of the player's sold to a rival channel (0.20.0, #148): it airs in `slot` there until `endDay`. See sim/deals.ts. */
export interface ShowSale {
  id: Id;
  showId: Id;
  rivalId: Id;
  /** The rival's channel. */
  channelId: Id;
  slot: number;
  startDay: number;
  endDay: number;
  /** What the sale has brought in so far. */
  earned: number;
}

/** A studio of the player's let to an outside tenant (0.20.0, #148). See sim/deals.ts. */
export interface StudioLet {
  id: Id;
  roomId: string;
  /** Who rents it, as in “a podcaster”. */
  tenant: string;
  /** What the tenant pays a month. */
  monthly: number;
  startDay: number;
  endDay: number;
  earned: number;
}

/** How well the company knows a sponsor (see RELATIONS in balance.ts). */
export interface Relation {
  /** 1 and up. */
  level: number;
  /** Points towards the next level. */
  points: number;
  /** The day an engineer last finished a commercial for this sponsor (0.25.0, #584); it doesn't ask again for COMMERCIALS.every days. Missing or null when never. */
  commercialOn?: number | null;
}

/** A campaign you put together (0.24.0, #566): a medium, the regions, a team and a daily budget, for a number of weeks. */
export interface Campaign {
  id: Id;
  name: string;
  /** A channel or a show. */
  targetId: Id;
  medium: CampaignMedium;
  regions: RegionId[];
  /** The marketers who run it, 1 to 3. */
  team: Id[];
  dailyBudget: number;
  startDay: number;
  endDay: number;
  weeks: number;
  /** The extra listeners it should bring, low to high, worked out when it started. */
  expected: { low: number; high: number };
  /** What really came of it, as a factor on the forecast: drawn once when it started, within the medium's spread. */
  result: number;
}

/** A campaign the Marketing manager proposes (0.25.0, #597): nothing starts or is spent until you accept. It does not reserve its team. */
export interface CampaignProposal {
  id: Id;
  /** What `launchCampaign` is given when it is accepted. */
  input: Pick<Campaign, 'name' | 'targetId' | 'medium' | 'regions' | 'team' | 'dailyBudget' | 'weeks'>;
  proposedOn: number;
  /** The proposal lapses on this day; a declined one holds its target back until then. */
  expiresOn: number;
  declined?: true;
}

/** What the company has done in all, for the milestones (0.24.0, #520): things the game forgets elsewhere (settled cases are removed, held events are kept for ten years). */
export interface CompanyRecord {
  /** Units of merchandise sold, at the till and by post. */
  merchSold: number;
  lawsuitsSettled: number;
  /** Events of your own held. */
  eventsHeld: number;
  /** The media a campaign has run in. */
  campaignMedia: CampaignMedium[];
  /** The departments you have had a head of. */
  managersHired: Department[];
  /** Whether you have sued a rival. */
  suedRival: boolean;
  /** Times a psychologist has coached a host. */
  coachings: number;
  /** The grades someone has been promoted to: the staff you start with already have theirs. */
  gradeUps: Seniority[];
}

/** A campaign that ended, kept for two years: the same medium for the same target works less well while it is remembered. */
export interface CampaignRecord {
  targetId: Id;
  medium: CampaignMedium;
  endDay: number;
}

export interface Loan {
  amount: number;
  /** Principal still owed. */
  balance: number;
  monthlyPayment: number;
  monthsLeft: number;
}

// --- Events and poaching ---

/** A line of news, shown in The Media Times. */
export interface Headline {
  day: number;
  text: string;
  /** A breaking story (0.20.0): the paper puts a red label over it. */
  breaking?: true;
}

/** A story that broke (0.20.0, #21; see sim/breakingNews.ts). It runs from `day` until the day `until`, which is the first day without it. */
export interface BreakingStory {
  /** The id of its StorySpec, or "snap", "polling" or "sports" for what comes with the calendar. */
  id: string;
  day: number;
  until: number;
  major: boolean;
  light: boolean;
  headline: string;
  /** What it is about (0.25.0, #620). */
  genre: StoryGenre;
  /** How far the player's journalists have got it, 0 to 1. */
  progress: number;
  /** The journalists the player has put on it. */
  journalistIds: Id[];
  /** The day each rival with a news show runs it, by rival id. */
  rivalsOn: Record<Id, number>;
  /** The day the player broke it, if they did. */
  brokeOn?: number;
  /** The switch could not break it and said so (0.25.1, #757): it says so once. */
  autoNoted?: true;
}

/** A bulletin the player broke in with, on every channel they own, in one slot of the day `day` (0.20.0; all channels since 0.25.0, #620). */
export interface BreakIn {
  day: number;
  /** The channels that carry it. */
  channelIds: Id[];
  slot: number;
  /** The story, by its `day` and `id`. */
  storyId: string;
  storyDay: number;
  major: boolean;
  /** The switch broke it, not the button (0.25.1, #757). */
  auto?: true;
  /** How much more appealing the slot is with it. */
  lift: number;
  /** How developed the story was and how many rivals were still behind, 0 to 1: the reputation rise is scaled by it. */
  scale: number;
  /** Who reads the bulletin on channels that have no news show in the slot, and from which studio. */
  hostId?: Id;
  studioId?: Id;
}

/** The switch that breaks the lead story by itself (0.25.1, #757): on the first day it is at `at` (0 to 1), in this slot or the nearest that works. */
export interface AutoBreak {
  at: number;
  slot: number;
}

export interface BreakingNews {
  /** The switch, kept for the stories after; missing when it is off. */
  autoBreak?: AutoBreak;
  /** The stories running and recent ones, oldest first. */
  stories: BreakingStory[];
  /** The ids of the stories of their time that were told: each comes once per game. */
  told: string[];
  breakIns: BreakIn[];
}

/**
 * An investigative report (0.25.0, #703; see sim/investigations.ts): a senior journalist leads, up to two mediors join. It is done after
 * `INVESTIGATIONS.days` working days of the lead, then airs on `showId` on the day `airsOn`.
 */
export interface Investigation {
  id: Id;
  leadId: Id;
  mediorIds: Id[];
  /** The news show it airs on, or null when the show is gone. */
  showId: Id | null;
  topic: string;
  startedOn: number;
  daysDone: number;
  /** Fixed on the day it is ready. */
  quality?: number;
  /** The day it airs, once ready and a show is on a schedule. */
  airsOn?: number;
  /** Ready, but no show of it is on a schedule; the day it began to wait. */
  waitingSince?: number;
  /** Where it goes once it has aired (0.25.0, #621): a documentary in the library, a podcast in the streaming catalogue, or both. Changeable until it airs. */
  publish?: PublishKind[];
}

export type PublishKind = 'documentary' | 'podcast';

/** A report put out as a podcast (0.25.0, #621): in the streaming catalogue for 24 months, less fresh as it ages. */
export interface PublishedReport {
  id: Id;
  topic: string;
  /** The report's quality. */
  quality: number;
  publishedOn: number;
}

/** Someone in office (0.18.0): made up per game, for reading only. */
export interface Politician {
  name: string;
  /** Terms won as president, this one included; 0 for a vice-president who has never been president. */
  terms: number;
}

/** A general election that has been held. */
export interface Election {
  /** Polling day. */
  day: number;
  president: string;
  vicePresident: string;
  /** Called early because the government fell. */
  snap: boolean;
}

/** Who governs the country, and when it votes next (sim/politics.ts). */
export interface Politics {
  /** Polling day of the next election. */
  nextElection: number;
  /** The government will fall before its term is over: the next election is a snap one, announced ELECTIONS.noticeMonths ahead. */
  snap: boolean;
  president: Politician;
  vicePresident: Politician;
  /** Every election so far, oldest first; the first was before the game began. */
  history: Election[];
}

/** The TV rights to a World Cup or Olympics, sold by sealed bid before the event. */
export interface RightsAuction {
  id: Id;
  /** See SportsEvent in events.ts. */
  eventId: string;
  name: string;
  reserve: number;
  /** Bids close at the start of this day. */
  endsOn: number;
  /** Rivals with a TV channel (shown to the player as a hint). */
  interested: number;
  /** The player's sealed bid. */
  bid: number | null;
}

/** Who won an event's TV rights: PLAYER or a rival's id. Dropped once the event is over. */
export interface EventRights {
  eventId: string;
  holderId: Id;
}

/** The two shifts a news van goes out on: the day (morning, lunch, afternoon) or the evening (evening, late night). */
export type VanShift = 'day' | 'evening';

/** A news van (0.20.0). It goes out on its shift, when a reporter at a desk crews it; see sim/newsVans.ts. */
export interface NewsVan {
  id: Id;
  boughtOn: number;
  /** What it cost: it sells for a share of this (see `vanValue`). */
  price: number;
  /** Null while it stands parked. */
  shift: VanShift | null;
}

/** What a post room clerk works on (0.25.0, #611): drive the delivery van, the staff's letters, or the packages. Missing or null is everything, as clerks always worked. */
export type ClerkTask = 'driver' | 'letters' | 'packages';

/** What a researcher works on (0.25.0, #666). */
export type ResearchTask = 'points' | 'market';

/** The company's own delivery van (0.25.0, #611): at most one; a clerk on the driver task drives it at the hours of `runs`. See sim/deliveryVan.ts. */
export interface DeliveryVan {
  boughtOn: number;
  /** What it cost: it sells for a share of this. */
  price: number;
  /** The hours of its trips on the office clock, whole hours, in order. */
  runs: number[];
}

/** The traffic helicopter (0.22.0, #395): the company owns at most one, and it needs no crew; see sim/helicopter.ts. */
export interface Helicopter {
  boughtOn: number;
  /** What it cost: it sells for a share of this (see `helicopterValue`). */
  price: number;
}

/** A seven-day theme week the player booked on a radio channel, from a Monday (0.20.0). */
export interface ThemeWeek {
  id: Id;
  channelId: Id;
  kind: ThemeWeekKind;
  startDay: number;
  /** What was paid for it, refunded if it is cancelled before it starts. */
  paid: number;
}

/** What an event cost, in its parts, as paid when it was planned. */
export interface OwnEventCost {
  rent: number;
  catering: number;
  host: number;
  /** The fee of the second channel it is broadcast on (#536); 0 without one. */
  broadcast: number;
  total: number;
}

/**
 * An event the player planned (0.24.0, #535): paid when it is planned, held on its day, when the rewards come. Cancelled before the day, it is
 * refunded and gone; called off on the day (the channel, the hall or the technician failed), it stays in the list, refunded, with the reason.
 */
export interface OwnEvent {
  id: Id;
  /** The name the player gave it. */
  name: string;
  kind: OwnEventKind;
  channelId: Id;
  /** The channel's name when it was planned, for the list if the channel is closed. */
  channelName: string;
  /** 'small', 'medium', 'large' or the room id of the event hall. */
  venue: string;
  venueName: string;
  hostId: Id | null;
  /** The second channel it is broadcast on (#536), or null. It is dropped, with its fee back, if that channel is closed or off the air on the day. */
  broadcastOn: Id | null;
  /** That channel's name when it was planned. */
  broadcastName: string | null;
  /** The game day it is held on. */
  day: number;
  /** The regions that were paid for: the rewards count in those the channel still has. */
  regions: RegionId[];
  cost: OwnEventCost;
  status: 'planned' | 'held' | 'calledOff';
  /** Once held: what it brought; once called off: why. Null while planned. */
  result: string | null;
  /** Once held in your own hall (#538): how the event was reviewed, by what the hall had against what its seats called for. Null while planned, outside and for an event held before the rule. */
  review: EventReview | null;
  /**
   * The marketers who run it (#568): a senior, a medior and a junior, busy from OWN_EVENT_LIMITS.teamDays before the day until it. Before then a place
   * holds the marketer you chose when you planned it (#793), or null for “pick for me”, which is filled at that time. A place is also null when its
   * marketer has left. Null for the whole team: planned before the rule, it needs none.
   */
  team: EventTeam | null;
}

/** The three places of an event's team. */
export interface EventTeam {
  senior: Id | null;
  medior: Id | null;
  junior: Id | null;
}

/** What a hall had and what its seats called for, of each of the three needs of an event. */
export interface EventNeed {
  have: number;
  need: number;
}

/** The review of an event in your own hall: a score from 0 to 1 and the needs it was worked out from. */
export interface EventReview {
  score: number;
  needs: { bars: EventNeed; stalls: EventNeed; toilets: EventNeed; speakers: EventNeed };
}

/** A rival's offer to one of the player's hosts; the host leaves unless the player matches it in time. */
export interface PoachOffer {
  id: Id;
  hostId: Id;
  rivalId: Id;
  /** Monthly salary offered. */
  salary: number;
  /** The host leaves at the start of this day. */
  expiresOn: number;
  /** A rival that aims its offer (0.23.0, #413) pays this signing fee from its money when the host signs, and says why. Missing on a random offer. */
  fee?: number;
  reason?: string;
}

// --- Radio and TV awards (0.18.0) ---

/** Best radio show, best TV show, best radio host and best TV host. */
export type AwardCategory = 'radioShow' | 'tvShow' | 'radioHost' | 'tvHost';

/** A show or a host up for an award, the player's or a rival's, with what the jury made of it. */
export interface Nominee {
  category: AwardCategory;
  channelId: Id;
  channelName: string;
  /** PLAYER or the rival's id. */
  ownerId: Id;
  showName: string;
  /** The player's show, or null for a rival's. */
  showId: Id | null;
  /** For a host award: who presents the show. */
  hostName: string | null;
  /** The player's host, or null. */
  hostId: Id | null;
  /** Audience × quality, and for a host × fame (see `AWARDS`). */
  score: number;
  /** Set on the night, on the winner of the category. */
  won?: boolean;
}

export interface AwardNight {
  year: number;
  nominees: Nominee[];
}

/** A host of the player's who won an award and asks for the going rate at their new fame. */
export interface RaiseRequest {
  id: Id;
  hostId: Id;
  /** Monthly salary asked. */
  salary: number;
  /** Unanswered by the start of this day, it counts as turned down. */
  expiresOn: number;
}

export interface Awards {
  /** This year's nominees, from 1 October until the night on 1 November; null the rest of the time. */
  nominations: Nominee[] | null;
  /** The nights held so far, oldest first. */
  past: AwardNight[];
  raises: RaiseRequest[];
}

// --- Results & reports ---

export interface SlotResult {
  /** Show id, or null for a rerun / off air. */
  showId: Id | null;
  /** The library title that aired, for licensed programs. */
  titleId: Id | null;
  programName: string;
  /** The show aired its own rerun, because its buffer was empty (0.25.0, #589): it costs nothing. */
  rerun?: true;
  /** Quality of what aired (0 when off air). */
  quality: number;
  listeners: number;
  /** Listeners as a share of everyone tuned in to this medium in this slot. */
  share: number;
  /** Everything the slot earned: ads, what a sponsor adds to them, and a teleshopping fee. */
  revenue: number;
  /** Of the revenue, what the show's sponsor added to the ad rate (0.13.0; missing in older results). */
  sponsorRevenue?: number;
  /** Of the revenue, a teleshopping fee (0.13.0; missing in older results). */
  fee?: number;
  /** Ad minutes an hour that advertisers did not buy in the slot, of the channel's dial (0.21.0, #363; missing in older results and on rivals' channels). */
  unsold?: number;
  /** The slot's listeners by audience; they add up to `listeners` (0.21.0; missing in older results). */
  audiences?: Partial<Record<AudienceId, number>>;
  /** What the show's merchandise sold for on the day, apart from the revenue (0.20.0). */
  merchandise?: number;
  /** Of the revenue, what viewers paid to vote (0.20.0; see sim/calls.ts). */
  votes?: number;
  /** The votes viewers tried to cast in the slot, and how many the call agents answered (0.20.0). */
  voteCalls?: { wanted: number; answered: number };
}

/** The phone calls of a day in the call centre (0.20.0): what the agents could take, and what came in. See sim/calls.ts. */
export interface CallsDay {
  /** Calls the agents at their desks can answer in a day. */
  capacity: number;
  callIns: { wanted: number; answered: number };
  votes: { wanted: number; answered: number };
  /** Mail orders the spare agents took; they lift merchandise sales. */
  orders: number;
  /** The hit lists' requests on the day (0.25.0, #585), and how many of those answered came by letter, from the clerks' time; absent without a hit list on the air. */
  requests?: { wanted: number; answered: number; letters: number };
}

/**
 * What a program's appeal is made of in one slot, averaged over the audiences
 * tuned in where its channel broadcasts, each counted by its people and what
 * advertisers pay for them: the figures the share formula multiplies, and the
 * strongest rival program in the same slot, measured the same way.
 */
export interface SlotFactors {
  quality: number;
  /** How well the genre suits the audiences tuned in (0.25–1). */
  fit: number;
  freshness: number;
  reputation: number;
  /** The host's fame, 0–100. */
  fame: number;
  /** Lift from marketing (0 = none). */
  promotion: number;
  /** Specialization, sports rights and events together (1 = none). */
  bonus: number;
  appeal: number;
  /** The rival program with the most appeal in this slot, where it competes. */
  rival: { channel: string; program: string; appeal: number } | null;
  /** Everyone tuned in to this medium where the channel broadcasts. */
  tunedIn: number;
  /** The best slot of the channel, made without a senior producer: its quality is a little lower (0.24.0, #559). */
  noSenior?: true;
}

/** The figures of a slot at the start of a week, with what it drew then (0.13.0). */
export interface SlotSnapshot extends SlotFactors {
  showId: Id;
  listeners: number;
}

/** Owner id of everything the player runs. */
export const PLAYER = 'player';

export interface ChannelDay {
  channelId: Id;
  name: string;
  /** PLAYER or a rival's id. */
  ownerId: Id;
  isPlayer: boolean;
  medium: Medium;
  onAir: boolean;
  slots: SlotResult[];
  /** Listeners per region, summed over the day's slots. */
  regionListeners: Partial<Record<RegionId, number>>;
  /** Listeners per audience, summed over the day's slots. */
  audienceListeners: Partial<Record<AudienceId, number>>;
}

export interface DayResult {
  day: number;
  channels: ChannelDay[];
  /** What the shows sold to rival channels brought in today, by sale (0.20.0); missing without a sale and in older results. */
  sold?: { saleId: Id; showId: Id; amount: number; listeners: number }[];
  /** The phone calls of the day (0.20.0); missing without a call centre and in older results. */
  calls?: CallsDay;
  /** What the gift shop sold for today, after refunds (0.21.0); a show off the air can sell too. Missing when nothing sold. */
  merchandise?: number;
  /** Units sold today by item (0.24.0; by show before), for the shoppers in the shop and the tab. */
  merchUnits?: Record<Id, number>;
  /** What the vans, the post room and the packers moved today (0.24.0, #523); missing when nothing moved. */
  deliveries?: DeliveriesDay;
}

/**
 * What market research found out about one slot of a week (0.25.0, #666). Each level of research adds to the last:
 * 1 the quality and the audiences, 2 the genre, 3 why your own slot draws what it draws, 4 what the next week should bring.
 */
export interface SlotDetail {
  /** Average quality of what aired. */
  quality: number;
  /** Average listeners per audience. */
  audiences: Partial<Record<AudienceId, number>>;
  genre?: GenreId;
  /** The parts of the appeal, and the strongest rival, at the start of the next week; your own channels only. */
  why?: { fit: number; freshness: number; reputation: number; promotion: number; rival: { channel: string; program: string } | null };
  /** Listeners to expect next week. */
  forecast?: number;
}

export interface WeeklyReport {
  /** First day covered by the report. */
  fromDay: number;
  days: number;
  /** The level of market research behind the report, 1 to 4; missing when none was done (0.25.0, #666). */
  research?: number;
  channels: {
    channelId: Id;
    name: string;
    ownerId: Id;
    isPlayer: boolean;
    medium: Medium;
    slots: { programName: string; listeners: number; share: number; /** What market research found out about the slot (0.25.0, #666). */ detail?: SlotDetail }[];
    /** Average listeners per slot, by region and by audience. */
    regionListeners: Partial<Record<RegionId, number>>;
    audienceListeners: Partial<Record<AudienceId, number>>;
    revenue: number;
    /** Of the ad minutes the channel ran in the week, the share advertisers did not buy, 0 to 1 (0.21.0, #363; the player's channels only, missing in older reports). */
    unsold?: number;
  }[];
}

export interface Ledger {
  /** Everything earned on the air; the two below are part of it. */
  revenue: number;
  /** Of the revenue, what sponsors added to the ad rate of their shows. */
  sponsorRevenue: number;
  /** Of the revenue, teleshopping fees. */
  fees: number;
  /** Of the revenue, what subscribers paid for the streaming service (0.18.0). */
  subscriptions: number;
  /** Of the revenue, what merchandise sold for: toys, tapes, shirts and the like (0.20.0). */
  merchandise: number;
  /** Boxes of stock bought for the gift shop (0.21.0). */
  merchStock: number;
  /** Of the revenue, what viewers paid to vote on game shows and reality TV (0.20.0). */
  votes: number;
  /** Of the revenue, the share of the ads that shows sold to rival channels earned there (0.20.0). */
  showSales: number;
  /** Of the revenue, what tenants paid for studios let out (0.20.0). */
  studioLets: number;
  salaries: number;
  rent: number;
  licenseFees: number;
  purchases: number;
  /** Severance, and signing fees for hosts hired away from rivals. */
  severance: number;
  revamps: number;
  marketing: number;
  /** Sports rights. */
  content: number;
  /** Licensed titles, paid an airing at a time. */
  titles: number;
  /** Episode budgets of produced TV shows. */
  production: number;
  /** Music royalties: a share of what the music shows earn (0.18.0). */
  royalties: number;
  sponsorPenalties: number;
  /** Loan repayments (interest and principal). */
  loanPayments: number;
  /** Money borrowed this month; not counted as revenue. */
  loanProceeds: number;
  /** The player's own concerts, galas and other events. */
  events: number;
  /** Licenses kept or taken over in renewal rounds. */
  renewals: number;
  /** Courses staff were sent on. */
  training: number;
  /** Lawsuits lost or settled, and the lawyers' costs (0.19.0). */
  legal: number;
  /** Fines of the broadcasting authority (0.19.0). */
  fines: number;
  /** What the streaming service costs to run: its subscribers and the titles it offers (0.18.0). */
  streaming: number;
  /** What the trips of the news vans cost: each day a van goes out (0.20.0). */
  newsVans: number;
  /** What the traffic helicopter costs: each day it flies (0.22.0). */
  helicopter: number;
  /** Paid to the owners on 1 January; a share of the cash, not a cost, so not part of the month's result. */
  dividends: number;
  /** What Uncle Tabby sent for milestones: not income from the business, but it is money in. */
  gifts: number;
  /** What hosts paid you for leaving for a rival within their contract (0.24.0, #551): money in, but not revenue. */
  contractFines: number;
  /** What the insurer paid for pieces stolen from a studio (0.25.0, #609): money in, but not revenue. */
  insurance: number;
}

export interface MonthlyReport extends Ledger {
  year: number;
  /** 1–12 */
  month: number;
  net: number;
  balance: number;
}

export type MessageKind = 'info' | 'good' | 'warning' | 'danger';

/**
 * What a message is about, for the few kinds the game treats apart from their
 * tone: a milestone, the start of something in the country (a sports event, an
 * election, a recession), and routine good news (the monthly report, a sponsor
 * contract that ran its course), which comes too often to make a fuss about.
 */
export type MessageTopic = 'milestone' | 'event' | 'routine';

/** The window a message is about, for news the player will want to act on: a pop-up names it and its menu icon gets a dot. */
export type MessageAbout = WindowRef;

/**
 * Who sent an e-mail (0.17.0): a copy of their name and title as they were that
 * day, so that it reads the same after they leave. Uncle Tabby and Penny Cash
 * are not on the staff. See sim/inbox.ts.
 */
export interface Sender {
  name: string;
  title: string;
  kind: 'staff' | 'tabby' | 'penny';
}

/** A line on the player's to-do list (#500): `day` is the game date it was written. */
export interface Todo {
  id: number;
  text: string;
  done: boolean;
  day: number;
}

/** A message from the simulation: a toast or a pop-up when it comes, and an e-mail in the inbox (0.17.0) after. */
export interface Message {
  id: number;
  day: number;
  kind: MessageKind;
  text: string;
  topic?: MessageTopic;
  about?: MessageAbout;
  from: Sender;
  /** Whether the player has opened it in the inbox. A notice is always read. */
  read: boolean;
  /** A notice (#783): news that needs no action. It sits in the Notices folder, already read, and adds nothing to the unread number. */
  notice?: true;
}

// --- The guide ---

/**
 * Where the player stands with Penny Cash, the business consultant who shows a
 * new company the ropes (config/guide.ts has her lines, sim/guide.ts her logic).
 * Nothing in the simulation depends on it.
 */
export interface Guide {
  /**
   * `welcome`: Uncle Tabby is talking. `offer`: Penny has asked whether she is
   * wanted. `on`: she guides, and drops a hint when something new comes up.
   * `off`: the player sent her away.
   */
  stage: 'welcome' | 'offer' | 'on' | 'off';
  /** Lines the player has been through and won't hear again: the welcome, steps that are only talk, and hints. */
  seen: string[];
  /** No new hint before this day, so they don't come all at once; a hint about something that can't wait ignores it. */
  quiet: number;
}

// --- Game ---

export interface GameState {
  /** Days since 1 January 1970. */
  day: number;
  /** The seed this game started with (for bug reports and replays). */
  seed: number;
  /** Current state of the seeded RNG; see Rng. */
  rngState: number;
  /** How strong the rivals are; fixed when the game starts. */
  difficulty: Difficulty;
  /** The player, who runs the company as its CEO. */
  playerName: string;
  /** What the player looks like: the CEO in the office (config/looks.ts). */
  look: Look;
  companyName: string;
  /** The region the office is in; fixed when the game starts. See HOME_REGION in balance.ts. */
  headquarters: RegionId;
  /** The office building the company is in: how many floors it has and how large they are (BUILDINGS in config/office.ts). */
  building: BuildingId | 'map';
  nextId: number;

  money: number;
  /** Everything paid to the owners so far: the company's score. */
  dividendsPaid: number;
  /** Earned by staging events: a second score. */
  prestige: number;
  /** Sum over the player's radio channels of the average listeners across their slots. */
  listeners: number;
  /** The same for TV channels. */
  viewers: number;
  /** Research points available to spend. */
  researchPoints: number;
  /** Techs the player has researched. */
  techs: TechId[];
  /** The last decade opened with research points (1970, 1980…). A decade the calendar has reached is open anyway. */
  decadeReached: number;
  /** Average channel reputation, 0–100. */
  reputation: number;

  rooms: RentedRoom[];
  /** The cables the player has drawn (0.24.0, #516), by the ids of the points of the Cables window (see `cableChain`). A line not drawn carries nothing. */
  wires: Wire[];
  employees: Employee[];
  candidates: Candidate[];
  licenses: License[];
  channels: Channel[];
  shows: Show[];
  rivals: Rival[];
  /** Rivals the company bought outright (0.23.0, #477): what was paid and the day. Old reports and licences can still name them. Missing: none. */
  boughtRivals?: { id: Id; name: string; on: number; price: number }[];
  offers: SponsorOffer[];
  /** The commercials sponsors have asked for and nobody has taken yet (0.25.0, #584). */
  commercialRequests: CommercialRequest[];
  contracts: SponsorContract[];
  /** Contracts that ended under their minimum, and what the player must settle or give (0.21.0, #361). */
  makegoods: Makegood[];
  /** Shows sold to rival channels and studios let out (0.20.0, #148): the deals that run. */
  showSales: ShowSale[];
  studioLets: StudioLet[];
  /** The sponsors the company has had a contract with, by name. */
  relations: Record<string, Relation>;
  campaigns: Campaign[];
  /** What the Marketing manager proposes, and the player accepts or declines (0.25.0, #597). A declined one stays until `expiresOn`, so he does not propose it again at once. */
  campaignProposals: CampaignProposal[];
  /** Promotion level per channel or show id, per region, per audience (0–MARKETING.maxPromotion). Kept per region since 0.24.0 (#566). */
  promotion: Record<Id, Partial<Record<RegionId, Partial<Record<AudienceId, number>>>>>;
  /** The campaigns that ended in the last two years (0.24.0, #566). */
  campaignHistory: CampaignRecord[];
  /** Lifetime counts for the milestones (0.24.0, #520). */
  record: CompanyRecord;
  loan: Loan | null;
  /** Highest office floor the player can rent on. */
  floorsUnlocked: number;
  /** Licenses issued so far per medium and region; newer ones go to auction. */
  licensesIssued: Record<Medium, Partial<Record<RegionId, number>>>;
  auctions: Auction[];
  /** Regions where the authority won't sell the player a license of a medium until a day. */
  licenseBars: { medium: Medium; regionId: RegionId; until: number }[];
  /** Titles owned by the player. */
  library: Title[];
  /** The genres whose record collections the library holds: music shows need them (0.18.0). */
  records: GenreId[];
  /** This month's content market. */
  market: { titles: TitleOffer[]; rights: RightsOffer[] };
  sportsRights: SportsRights[];
  /** The exclusive contracts with film studios (0.25.0, #683). */
  studioDeals: StudioDeal[];
  /** The production companies, open, for sale or closed (0.25.0, #696). */
  companies: ProductionCompany[];
  /** The series and cartoons of the production companies (0.25.0, #693). */
  series: Series[];
  /** The season deals the player holds (0.25.0, #693). */
  seasonDeals: SeasonDeal[];
  /** Seasons and custom shows in production for the player (0.25.0, #695). */
  productionOrders: ProductionOrder[];
  rightsAuctions: RightsAuction[];
  eventRights: EventRights[];
  /** Theme weeks the player booked on radio channels: those of this and last calendar year are kept, for the count of two a year (0.20.0). */
  themeWeeks: ThemeWeek[];
  /** The events the player planned and held, in the order they were planned (0.24.0, #535); those of the last ten years are kept. Replaces `Channel.lastEvent`. */
  ownEvents: OwnEvent[];
  /** The news vans the company owns (0.20.0), in the order they were bought: reporters at their desks crew them in that order. */
  vans: NewsVan[];
  /** The company's own delivery van, if it has bought one (0.25.0, #611). */
  deliveryVan: DeliveryVan | null;
  /** The last office party (0.25.0, #615), or null if there has not been one. See sim/party.ts. */
  officeParty: OfficeParty | null;
  /** The traffic helicopter the company owns, if it has bought one (0.22.0). */
  helicopter: Helicopter | null;
  /** The executive helicopter, if the company has bought one (0.25.0, #674): it flies managers who want it. See sim/helicopter.ts. */
  executiveHelicopter: Helicopter | null;
  /** Breaking news (0.20.0): the stories running and recent, the ones told, and the player's break-ins. */
  breakingNews: BreakingNews;
  /** Investigative reports under way or waiting to air (0.25.0, #703). */
  investigations: Investigation[];
  /** Reports put out as podcasts (0.25.0, #621). */
  publishedReports: PublishedReport[];
  poachOffers: PoachOffer[];
  /** The radio and TV awards, every five years (0.18.0). */
  awards: Awards;
  /** The last day the player signed a rival's host, or null. */
  lastPoachDay: number | null;
  /** Headlines, oldest first. */
  headlines: Headline[];
  /** The president, the vice-president and the elections (0.18.0). */
  politics: Politics;
  /** Milestones reached, with the day, in the order they were reached. */
  milestones: { id: MilestoneId; day: number }[];
  /** What the company can do beyond the basics; see config/unlocks.ts. */
  unlocked: Feature[];
  /** Company XP (0.20.0): milestones, months in the black, awards and dividends. See config/levels.ts. */
  xp: number;
  /** The last company level Uncle Tabby paid for; the level the XP has reached is levelOf(xp). */
  level: number;

  /** Yesterday's broadcast, for the schedule screen. */
  lastDay: DayResult | null;
  /** Each slot of the player's channels as it stood at the start of the week, to say why its audience moved (0.13.0). */
  weekAgo: Record<string, SlotSnapshot>;
  /** Days since the last weekly report, for the next one. */
  week: DayResult[];
  /** What came in and went out this month; filed as a report on the 1st. */
  ledger: Ledger;
  weeklyReports: WeeklyReport[];
  monthlyReports: MonthlyReport[];
  messages: Message[];
  nextMessageId: number;
  /** The groups of e-mail you have switched off (0.21.0, #349): they are not sent. Trouble always is. */
  mailOff: MailGroup[];
  /** The player's own to-do list (#500), kept with the company. The simulation never reads it. */
  todos: Todo[];
  nextTodoId: number;

  /** Month-ends in a row with negative money. */
  negativeMonths: number;
  /** Uncle Tabby has saved the company from bankruptcy. He does that once. */
  bailedOut: boolean;
  bankrupt: boolean;

  /** The tutorial: see Guide. */
  guide: Guide;

  /** Team meetings (0.15.0), by team. */
  meetings: Partial<Record<TeamId, Meeting>>;
  /** The meetings a channel manager calls for the production staff of their channel (0.17.0), by the channel's id. */
  channelMeetings: Partial<Record<Id, Meeting>>;
  /** The last brainstorm a consultant ran for a channel's shows (0.21.0, #252; it takes days since 0.25.0, #601), by the channel's id. */
  brainstorms: Partial<Record<Id, Brainstorm>>;
  /** Teams that threaten to strike or are on strike (0.15.0), by team. */
  unrest: Partial<Record<TeamId, Unrest>>;

  /** Channels and shows of the player that are off the air (0.16.0), by id: since when, and whether the player was warned. */
  offAir: Record<Id, OffAir>;
  /** The player's shows on the air that were short of producers yesterday (0.17.0): see `watchCrews` in sim/staffing.ts. */
  shortOfProducers: Id[];
  /** Furniture put away (0.18.0), as it was: it is in no room, wears no more, and can be placed in any room that takes it or sold. */
  storage: Furniture[];
  /** Rules of 0.16.0 and later that a game from before waits for, until this day (see `inGrace` in sim/office.ts). */
  grace: Partial<Record<GraceRule, number>>;
  /** The company's streaming service (0.18.0), or null while it has none. See sim/streaming.ts. */
  streaming: Streaming | null;
  /** The lawsuits that are open (0.19.0): settle them, or they are heard on the court day. See sim/legal.ts. */
  lawsuits: Lawsuit[];
  /** The rivals you can still sue for luring a host away within their contract (0.24.0, #552): the host, the rival, the claim, and the last day. */
  contractClaims: ContractClaim[];
  /** The rival hosts you agreed to sign when their contract ends (0.24.0, #553). They join on `on`, at the salary agreed. */
  agreedHosts: AgreedHost[];
  /** The level-ups so far this month (0.19.0), told in the monthly report: how many, the added wages a month, and the last name. */
  levelUps: { count: number; raise: number; name: string | null };
  /** Complaints to the broadcasting authority (0.19.0): the open ones, and the decided ones of the last year. See sim/regulator.ts. */
  complaints: Complaint[];
  /** The flex workers on the payroll (0.20.2, #265). See sim/life.ts. */
  flexWorkers: FlexWorker[];
  /** This month's staff news, kept for the head of HR's report on the 1st (0.25.0, #599): written only while a head of HR works for you. See sim/life.ts. */
  staffLog: StaffLogEntry[];
  /** This month's sales news and each item's units sold, kept for the head of Sales's report on the 1st (0.25.0, #603). See sim/salesReport.ts. */
  salesLog: SalesLog;
  /** The market research the researchers have done since the last weekly report (0.25.0, #666): it sets how much the next report tells. See sim/marketResearch.ts. */
  marketResearch: number;
  /**
   * The numbers and parts of every mod piece the game uses (0.21.0, #275), by the piece's id without `mod:`: bought pieces
   * keep working, and can be sold, when the mod is gone. A piece with a model of its own is a box without it (the model is not kept).
   */
  modFurniture: Record<string, { spec: FurnitureSpec; asset: FurnitureAsset }>;
  /**
   * The custom map the game is played on (0.21.0, #290), or null: the file holds the id, so this is both the id and the copy. The game
   * plays on its own copy; the folder's map can change or go. Then `building` is `map`. See src/mods/playMap.ts.
   */
  customMap: MapFile | null;
  /**
   * A game from before the gift shop (0.21.0, #362) that sold merchandise keeps the old daily share until this day, so the
   * player has time to build a shop. Missing: no grace.
   */
  merchGraceUntil?: number;
  /** The items of merchandise the company sells (0.24.0, #521). See sim/merchandise.ts. */
  merch: Merchandise;
  /** What the managers do by themselves (0.24.0, #511): the Sales manager signs sponsor offers, the HR manager takes on temps. See sim/automation.ts. */
  automation: Automation;
  /** The dilemma that waits for an answer (0.26.0, #774), or null. See sim/dilemmas.ts. */
  dilemma: PendingDilemma | null;
  /** The dilemmas answered so far, oldest first: for the gap, the two a year and the ones that come once. */
  dilemmaLog: DilemmaAnswer[];
  /** Factors on what the player's channels draw, from dilemmas, until a day. */
  audienceEffects: AudienceEffect[];
  /** How many of the next licences bought at the fixed price cost nothing (a dilemma's gift). */
  freeLicences: number;
  /**
   * The event packs this game plays with (0.26.0, #782): the game's own copy of the stories and dilemmas of the packs chosen at the start, with
   * ids of the form `mod:<pack>:<id>`. The folder can change or lose a pack; the game does not look again. See src/mods/eventsFile.ts.
   */
  modEvents: ModEvents;
}

/** A dilemma that has come (0.26.0, #774): who asks, and the words as they were filled in that day. Its effects are in the spec by `id`. */
export interface PendingDilemma {
  id: string;
  day: number;
  sender: Sender;
  /** The employee who asks, or null for Penny and Uncle Tabby. */
  personId: Id | null;
  title: string;
  text: string;
  choices: [{ label: string }, { label: string }];
}

export interface DilemmaAnswer {
  id: string;
  day: number;
  choice: 0 | 1 | 'decline';
}

/** A lift or a drop on what the player's channels draw, until the day `until` (not including it). */
export interface AudienceEffect {
  scope: 'all' | 'radio' | 'tv' | 'news';
  /** 1.25 for a quarter more. */
  factor: number;
  until: number;
}

/** The switches the player sets for the managers. A switch keeps its setting while its manager is missing; the work waits. */
export interface Automation {
  /** The Sales manager signs the sponsor offers a show can take. */
  sponsors: boolean;
  /** The HR manager takes on an agency temp for everyone who is away with nobody in their place. */
  temps: boolean;
  /** The HR manager renews the contracts of the hosts who present a show (0.24.0, #550). */
  contracts: boolean;
  /** The HR manager promotes everyone whose skill is past their grade, while the company can pay for it (0.24.0, #558). */
  promotions: boolean;
  /** The Marketing manager starts campaigns for the channels and shows that need them most (0.24.0, #567). */
  campaigns: boolean;
  /** The most he spends a day on one campaign. */
  campaignBudget: number;
  /** A channel manager defends the channel's licences in a renewal round (0.25.0, #679). */
  licenses: boolean;
  /** A channel manager signs film studio contracts and the next season of a series again when they end (0.25.0, #679). */
  contentDeals: boolean;
  /** Contracts and seasons that ended today with `contentDeals` on, for the manager to sign again; emptied every day. */
  ended: EndedDeal[];
}

/** A film studio contract or a season of a series that has just ended (0.25.0, #679): what a channel manager signs again. */
export type EndedDeal = { kind: 'studio'; studioId: string; titles: number; months: number } | { kind: 'season'; seriesId: Id };

/** A streaming service of the player's: every show and title on demand, for a monthly price (0.18.0). */
export interface Streaming {
  /** The day it opened. */
  since: number;
  /** What a subscriber pays a month, in euros. */
  price: number;
  subscribers: number;
  /** The subscribers at the start of the week, for the arrow beside them. */
  weekAgo: number;
  /** Whether more people want it than the server racks can serve; the player is told once each time it fills up. */
  capped: boolean;
}

/** A channel or a show that has not gone out (0.16.0). */
export interface OffAir {
  /** The first day it did not go out. */
  since: number;
  /** Whether the player has been told, after a week. */
  warned: boolean;
}

/**
 * The rules a game from before 0.16.0 got time for: a master control room for a second channel, a CEO's office and a
 * reception desk, and a control room for every TV studio; and from before 0.17.0, a post room before buying titles.
 */
export type GraceRule = 'masterControl' | 'headquarters' | 'controlRooms' | 'postRoom' | 'ceilingMics' | 'securityCameras' | 'switchBoards' | 'servers' | 'psychologistRoom';

export const emptyLedger = (): Ledger => ({
  revenue: 0,
  sponsorRevenue: 0,
  fees: 0,
  subscriptions: 0,
  merchandise: 0,
  merchStock: 0,
  votes: 0,
  showSales: 0,
  studioLets: 0,
  salaries: 0,
  rent: 0,
  licenseFees: 0,
  purchases: 0,
  severance: 0,
  revamps: 0,
  marketing: 0,
  content: 0,
  titles: 0,
  production: 0,
  royalties: 0,
  sponsorPenalties: 0,
  loanPayments: 0,
  loanProceeds: 0,
  events: 0,
  renewals: 0,
  training: 0,
  legal: 0,
  fines: 0,
  streaming: 0,
  newsVans: 0,
  helicopter: 0,
  dividends: 0,
  gifts: 0,
  contractFines: 0,
  insurance: 0,
});

/** Returns a fresh id and advances the counter. Only call on a draft state. */
export function newId(draft: GameState, prefix: string): Id {
  return `${prefix}${draft.nextId++}`;
}

export function addHeadline(draft: GameState, text: string, breaking = false): void {
  draft.headlines.push({ day: draft.day, text, ...(breaking && { breaking: true as const }) });
}

/** How much a message matters against the others of the same day. */
function weight(message: Message): number {
  if (message.topic === 'milestone') return 2.5;
  if (message.kind === 'good') return message.topic === 'routine' ? 0.5 : 1;
  return { danger: 3, warning: 2, info: 0 }[message.kind];
}

/**
 * The message the player should hear about first, of those added between two
 * states of the same game: trouble before a milestone, a milestone before a
 * warning, then good news, then the rest.
 */
export function topMessage(before: GameState, after: GameState): Message | undefined {
  return after.messages.filter((m) => m.id >= before.nextMessageId).sort((a, b) => weight(b) - weight(a))[0];
}

/** The messages added between two states of the same game that are about a window: each gets a pop-up of its own. */
export function newAlerts(before: GameState, after: GameState): Message[] {
  return after.messages.filter((m) => m.id >= before.nextMessageId && m.about !== undefined);
}

/**
 * The windows where something is waiting for an answer: sponsor offers, a rival's offer to one of your hosts or an award winner's pay,
 * a renewal round for one of your licenses. A loaded game shows its dots from this, since dots are not saved.
 */
export function waitingFor(state: GameState): MessageAbout[] {
  return [
    ...(state.offers.length > 0 || state.makegoods.some((m) => m.daysLeft === undefined) ? (['sales'] as const) : []),
    ...(state.poachOffers.length > 0 || state.awards.raises.length > 0 ? (['staff'] as const) : []),
    ...(state.auctions.some((auction) => auction.holder?.ownerId === PLAYER) ? (['licenses'] as const) : []),
  ];
}

/** With a head of Sales at work, a piece of sales news goes into the month's log for his report instead of its own e-mail (0.25.0, #603). */
export function logSale(draft: GameState, kind: SalesLogEntry['kind'], text: string, amount?: number): void {
  draft.salesLog.entries.push({ day: draft.day, kind, text, ...(amount !== undefined && { amount }) });
}

/**
 * Adds a message, which is also an e-mail to the player. `from` names the desk it comes from when its topic
 * and window don't say (see `deskOf` in sim/inbox.ts); the person at that desk today sends it.
 * `group` is the filter it belongs to (0.21.0, #349): when you switched that group off, nothing is sent, unless it is trouble.
 */
export function addMessage(draft: GameState, kind: MessageKind, text: string, topic?: MessageTopic, about?: MessageAbout, from?: From, group?: MailGroup, act?: true): void {
  if (group && kind !== 'danger' && draft.mailOff.includes(group)) return;
  const sender = senderFor(draft, { topic, about }, from);
  // An e-mail only when it is trouble or asks for a decision (#783); the rest is a notice, already read.
  const notice = (kind === 'info' || kind === 'good') && !act;
  draft.messages.push({ id: draft.nextMessageId++, day: draft.day, kind, text, ...(topic && { topic }), ...(about && { about }), from: sender, read: notice, ...(notice && { notice: true as const }) });
}
