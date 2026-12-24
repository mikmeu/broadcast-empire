// All balance and tuning numbers live here (see prompt.md, "How to use this document").

import type { SportsEventKind } from './events';
import type { GenreGroup, GenreId } from './genres';
import type { AudienceId, Medium, RegionId } from './world';
import type { Personality } from './rivals';

// --- Time ---

/** Real-time milliseconds per in-game day at 1× speed: 16 seconds since 0.16.0 (it was 4), so 1970 to 2030 takes about 97 hours. */
export const MS_PER_DAY = 16_000;

/**
 * How long a day lasted when the town and the street were laid out (0.16.0:
 * it was 4 seconds then). The buses, the taxis and the walks to the door keep
 * the pace in real seconds that they had, whatever a day lasts now: their
 * durations are written in hours of that clock (see `townHours` in office/traffic.ts).
 */
export const TOWN_MS_PER_DAY = 4_000;

/** Available game speeds. 0 = paused. */
export const SPEEDS = [0, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

/** Never simulate more than this many days in one animation frame (e.g. after the tab was hidden). */
export const MAX_DAYS_PER_FRAME = 4;

export const START_YEAR = 1970;
/** Audience shares move from their 1970 to their 2030 level over this many years. */
export const AUDIENCE_SHIFT_YEARS = 60;
/**
 * A region's main audiences count this much more than their national share and
 * the others this much less; the mix is then scaled back to 100%. So a main
 * audience is twice as common in its regions as where it isn't one.
 */
export const REGIONAL_AUDIENCES = { main: 1.5, other: 0.75 };
export const DAYS_PER_YEAR = 365.25;

// --- Phase limits ---

/** Regions in play. */
export const ACTIVE_REGIONS: readonly RegionId[] = ['capital', 'north', 'coast', 'heartland', 'highlands'];
export const MAX_PLAYER_CHANNELS = 6;

// --- Money ---

/** What Uncle Tabby puts up for a new company, by the difficulty chosen. */
export const STARTING_MONEY: Record<Difficulty, number> = { easy: 250_000, normal: 150_000, hard: 125_000 };
/**
 * What things cost, by the difficulty: rent, salaries, license prices and fees,
 * and titles and sports rights on the content market are multiplied by this.
 */
export const DIFFICULTY_COSTS: Record<Difficulty, number> = { easy: 0.75, normal: 1, hard: 1.05 };
/**
 * The region the company's headquarters are in: people there know the name, so
 * a channel that starts broadcasting there begins with some reputation (0–1)
 * instead of none. Rivals start a channel at RIVAL_START_REPUTATION.
 */
export const HOME_REGION = { startReputation: 0.15 };

/** A new channel starts in a region with this share of the best reputation your other channels have there, when that is more than it would start with (0.23.0, #436). */
export const SISTER_REPUTATION = 0.5;
/**
 * Wages and rent follow the region of the headquarters (#428): a company pays
 * its region's share of the Capital's people (in 1970), raised to `power`, of
 * what the Capital pays, and never less than `floor` of it. The Capital pays in
 * full. (A smaller region earns less per person too: 43% of the Capital's
 * revenue for 72% of its people in Transponder Valley.)
 */
export const REGION_COSTS = { floor: 0.2, power: 1.5 };
export const RENT_PER_TILE = 30;
/** What building a room costs, once, per tile of its floor; a room that is made larger pays it for the tiles it gains. */
export const BUILD_COST_PER_TILE = 50;
/**
 * What furniture is worth when it is sold, as a share of its price. For
 * `graceDays` after it was placed it gives its whole price back, so a piece
 * bought by mistake costs nothing. After that it is second-hand: worth
 * `used`, falling in a straight line to `floor` over `years`.
 */
export const FURNITURE_WORTH = { graceDays: 7, used: 0.75, floor: 0.25, years: 5 };

/**
 * License prices scale with the region's population; the Capital (basePopulation)
 * pays the base price. A TV license costs eight times as much as one for radio, and four times as much a month.
 */
export const LICENSE: Record<Medium, { basePrice: number; baseMonthly: number; minPrice: number; minMonthly: number }> = {
  radio: { basePrice: 20_000, baseMonthly: 2_000, minPrice: 5_000, minMonthly: 500 },
  tv: { basePrice: 160_000, baseMonthly: 8_000, minPrice: 40_000, minMonthly: 2_150 },
};
export const LICENSE_BASE_POPULATION = 2_500_000;
/**
 * Each radio license the company already holds makes the next one dearer (0.23.0, #430), for the player only:
 * `price` is added to the one-off price per license held, and `monthly` to the multiplier of every radio fee per
 * license held beyond the first, up to `maxMonthly`, so a big company is not bled dry for decades. This also holds
 * for a new license won at auction.
 */
export const LICENSE_RISE = { price: 1, monthly: 0.15, maxMonthly: 1.3 };
/**
 * A radio license bought after the start needs time to bring its listeners (0.23.0, #430): in its first days in a
 * region the channel reaches `start` of the people there, and the share climbs in a straight line to 1 over `days`.
 */
export const LICENSE_RAMP = { start: 0.5, days: 180 };
/** Radio licenses per region = base + floor(population / peoplePerSlot), so they grow with the population. */
export const RADIO_LICENSE_SLOTS = { base: 3, peoplePerSlot: 500_000 };
/**
 * TV licenses are issued by the broadcasting authority: one per listed year. The
 * public broadcaster holds the first one in every region; the second Capital
 * license is free at the start.
 */
export const TV_LICENSE_YEARS: Record<RegionId, readonly number[]> = {
  capital: [1970, 1970, 1972, 1974, 1979, 1987, 1996],
  north: [1970, 1971, 1972, 1977, 1990],
  coast: [1970, 1971, 1973, 1981, 1999],
  heartland: [1970, 1972, 1976, 1993],
  highlands: [1970, 1972, 1979],
};

/** Licenses issued after the start are auctioned for a week (sealed bids). */
export const AUCTION = {
  days: 7,
  /** A rival that wants a license bids reserve × (1 + aggression), with aggression drawn from this range. */
  aggression: { radio: { min: 0.1, max: 0.7 }, tv: { min: 0.2, max: 1.2 } } as Record<Medium, { min: number; max: number }>,
};

/** Ad revenue per 1000 listeners or viewers (baseline spot ads, no sponsor). */
export const CPM: Record<Medium, number> = { radio: 1.9, tv: 3 };
export const REVAMP_COST = 3_000;
/**
 * Formats (0.22.0, #260): the shows their writers lead are not revamped but rewritten. Each act changed brings back `perAct` of freshness
 * (scaled by the writing), at most once in `cooldownDays`. The genre's signature option draws `signature` times the audience, always.
 */
export const FORMAT = { perAct: 0.06, cooldownDays: 28, signature: 1.05 };
/**
 * Segments (0.25.0, #717): the story genres of a news, sports or talk show. An audience's fit is lifted by `preferred` times the share of
 * segments in the genre it prefers, and by `everyone` times the share in the genres every audience likes, measured against the genre's
 * default segments (so a show on its defaults airs as it always did). Swapping segments is free and brings back `swapFull` of freshness when
 * every segment changes (scaled by the journalists' skill), at most every `cooldownDays`. An investigative segment needs a journalist of
 * grade `investigativeNeeds` or above.
 */
export const SEGMENTS = { preferred: 0.2, everyone: 0.08, swapFull: 1, cooldownDays: FORMAT.cooldownDays, investigativeNeeds: 'medior' as const };
/**
 * A consultant's brainstorm for a whole channel (0.21.0, #252): a fee, and a price for each of the channel's shows it makes fresh.
 * Since 0.25.0 (#601) it takes a day for each show, `maxDays` at most, in a meeting room from `from` to `to` o'clock, and a channel has one every `every` days.
 */
export const BRAINSTORM = { consultant: 2_500, perShow: 2_000, every: 30, maxDays: 7, from: 10, to: 13 };
/** Months of salary paid when firing someone. */
export const SEVERANCE_MONTHS = 1;
/** Month-ends below €0 in a row before the company goes bankrupt. */
export const BANKRUPTCY_MONTHS = 3;
/** What Uncle Tabby pays in, once, when the bank would otherwise close the company down. */
export const BAILOUT = { amount: 50_000 };

// --- Staff ---

/** Most shows someone in production can work on. */
export const MAX_SHOWS_PER_PERSON = 2;
/** Production staff beyond what a genre needs: each one makes the show a little better, however good they are, up to `max` of them. */
export const EXTRA_PRODUCER = { bonus: 0.05, max: 2 };
/** A host presents one show, which is one slot a day: nobody is on the air morning and night. */
export const MAX_SHOWS_PER_HOST = 1;
/** A host's skill counts at this rate outside their specialties. */
export const OFF_SPECIALTY_SKILL = 0.7;
/** Candidates per role each month; `host` are radio hosts, plus TV_HOST_CANDIDATES TV hosts. */
export const CANDIDATE_POOL = { host: 5, production: 8, channelManager: 2, sales: 4, marketing: 4, researcher: 3, manager: 3, cleaner: 2, technician: 2, maintenance: 2 };
export const TV_HOST_CANDIDATES = 3;
/** Writers in the hiring pool each month (0.14.0): drawn after everyone else, so the rest of a seeded pool stays as it was. */
export const WRITER_CANDIDATES = 3;
/**
 * Writers (0.14.0). A writer works on up to `showsEach` shows. A show the
 * writers lead (a sitcom, reality TV) takes their work where a host's skill
 * would count; on a show they only help, writing as good as it gets adds `bonus`.
 */
export const WRITERS = { showsEach: 2, bonus: 0.1 };
/** Video editors in the hiring pool each month (0.14.0), drawn with the writers. */
export const EDITOR_CANDIDATES = 3;
/** Video editors (0.14.0): one edits up to `showsEach` produced TV shows, and the best editing makes a show `bonus` better. */
export const EDITORS = { showsEach: 2, bonus: 0.1 };
/** Audio engineers, cooks and post room clerks in the hiring pool each month (0.15.0), drawn after the editors. */
export const ENGINEER_CANDIDATES = 2;
export const COOK_CANDIDATES = 2;
export const CLERK_CANDIDATES = 2;
/** Talent managers in the hiring pool each month (0.18.0), drawn after the clerks. */
export const TALENT_MANAGER_CANDIDATES = 1;
/** Recruiters in the hiring pool each month (0.17.0), drawn after the talent managers. */
export const RECRUITER_CANDIDATES = 2;
/**
 * Recruiters (0.17.0), at a workstation in an office. Each one at a desk
 * brings `extraEach` more candidates into the monthly pool (fewer for a weak
 * or unhappy one, as cooks and clerks work), up to `max` recruiters; each
 * extra candidate's skill is drawn twice and the better draw kept. On day
 * `replaceDays` of a host's notice a recruiter finds someone in their place:
 * a host of the same medium and specialties, within `skillSpread` of their skill.
 */
export const RECRUITING = { extraEach: 4, max: 2, replaceDays: 7, skillSpread: 10 };
/** Lawyers in the hiring pool each month (0.19.0), drawn last of all. */
export const LAWYER_CANDIDATES = 2;
/** Call agents in the hiring pool each month (0.20.0), drawn after the lawyers. */
export const CALL_AGENT_CANDIDATES = 2;
/** Reporters in the hiring pool each month (0.20.0), drawn after the call agents. */
export const REPORTER_CANDIDATES = 2;
/** Journalists in the hiring pool each month (0.25.0, #700), drawn after the head of Facilities. */
export const JOURNALIST_CANDIDATES = 6;
/**
 * Journalists (0.25.0, #700) staff news, sports and talk shows in the place of production staff. `showsEach`: the shows one can be on, by grade.
 * `fit`: the share of their skill they work at: a junior at `junior` on every beat; a medior or senior at `inBeat` on the beat of the show and at
 * `offBeat` on another. `juniorLibel`: what the chance of a libel case is multiplied by when a junior is on a talk show.
 * `experience` (#702): a journalist counts a day on a beat for each day a show of it airs with them on it. A junior's fit grows from `fit.junior`
 * to `juniorMax` over `fullDays` such days; with a medior or senior of the beat on the same show a day counts `mentorFactor` times.
 */
export const JOURNALISTS = {
  showsEach: { junior: 2, medior: 3, senior: 3 },
  fit: { junior: 0.85, inBeat: 1, offBeat: 0.7 },
  juniorLibel: 2,
  experience: { fullDays: 360, juniorMax: 0.95, mentorFactor: 2 },
};
/**
 * Investigative reports (0.25.0, #703): a senior journalist leads, up to `mediorsMax` mediors join. After `days` days of the lead's work the report
 * airs on a news show, in place of it for one day: its quality is the lead's skill, `mediorLift` better for each medior; its audience `appeal` times
 * the usual; the show gains `hype`. Meanwhile a medior works at `mediorWork` of their skill on their shows, and each day on the report is worth
 * `mediorXp` more days of experience, and a day in their own beat. A ready report with no news show on a schedule waits `waitDays`, then is dropped.
 */
export const INVESTIGATIONS = {
  days: 30,
  mediorsMax: 2,
  mediorWork: 0.5,
  mediorLift: 0.1,
  mediorXp: 1,
  appeal: 1.8,
  hype: 0.2,
  waitDays: 30,
  /**
   * A report that has aired can also go out as a documentary and a podcast (0.25.0, #621). A documentary is priced as a custom show from a small
   * production company (`PRODUCTION.order`) of `episodes` episodes: half up front, the rest an airing at a time, and it is a title in the library
   * (so it is on the streaming service too). A podcast is free with an audio engineer at an audio desk, otherwise it costs `podcastFee` (in 1970
   * money, after technology and difficulty). It is in the streaming catalogue for `keepMonths` months, going from fresh to `CONTENT.minFreshness` over the first `freshMonths`.
   */
  publish: { episodes: 13, podcastFee: 500, freshMonths: 12, keepMonths: 24 },
};
/** Meteorologists in the hiring pool each month (0.22.0), drawn after the reporters. */
export const METEOROLOGIST_CANDIDATES = 2;
/** Psychologists in the hiring pool each month (0.22.0, #259), drawn after the meteorologists. */
export const PSYCHOLOGIST_CANDIDATES = 1;
/** The heads of HR in the hiring pool each month (0.24.0, #511). */
export const HR_CANDIDATES = 1;
/** The heads of Facilities in the hiring pool each month (0.25.0, #600), drawn after the head of HR. */
export const FACILITY_CANDIDATES = 1;
/**
 * Psychologists and the host who is unsafe to work with (0.22.0, #259). A psychologist at a desk cuts the chance a reality
 * show is sued for an injury by `injuryCut` (the best one counts, less for a weak or unhappy one). Once in `everyYears`
 * years, for the company, one host becomes unsafe (never one who has been coached); the hosts and the production team
 * lose `moralePenalty` morale, and the host's own reality show is sued `suedFactor` times as often. Coaching by a
 * psychologist takes `coachDays` and halves the penalty meanwhile. Not coached, after `reportDays` the press hears of
 * it, once. A psychologist who is free (in a room of their own, 0.25.0, #613) sees one bored person a day, the most
 * bored first, who is then `visitRelief` less bored for `visitDays` and not seen again until those days are over.
 */
export const PSYCHOLOGY = { injuryCut: 0.5, everyYears: 10, moralePenalty: 12, suedFactor: 2, coachDays: 90, reportDays: 180, visitRelief: 0.5, visitDays: 90, visitFrom: 10, visitTo: 11 };
/**
 * Lawsuits (0.19.0). Each month a show on the air in a genre that can be sued (`lawsuitSource` in config/genres.ts)
 * is sued with chance `chance` of its source, times `tone` for how bold it is. A case is heard `courtDays` after it
 * is filed. The claim is `perRegion` for every region the channel reaches, in 1970 money, rising by `growth` a year.
 * Lost, the company pays the claim, `costs` of it more in legal costs, and the channel loses `reputation`;
 * won, only the legal costs. `loss` is the chance of losing, less `lawyerCut` for each lawyer at a desk (up to
 * `lawyers` of them count; a weak or unhappy one cuts less), and never below `minLoss`. Before the court day
 * the company can settle for `settle` of the claim: `alone` without a lawyer, `lawyer` with one.
 * A show's `appeal` multiplier comes with its tone, in the genres that can be sued.
 */
export const LEGAL = {
  chance: { libel: 0.015, injury: 0.02 },
  tone: { careful: 0.5, normal: 1, bold: 2.5 },
  appeal: { careful: 0.95, normal: 1, bold: 1.08 },
  perRegion: { libel: 15_000, injury: 25_000 },
  growth: 0.03,
  courtDays: 60,
  loss: 0.6,
  lawyerCut: 0.15,
  lawyers: 2,
  minLoss: 0.1,
  costs: 0.1,
  reputation: 0.03,
  settle: { alone: 0.5, lawyer: 0.35 },
  /** Host contracts (0.24.0, #552): a fired host sues with `sueChance`; you can sue the rival that lured a host away for `claimDays` days. */
  contract: { sueChance: 0.25, claimDays: 90, rivalSueChance: 0.5 },
};
/**
 * The broadcasting authority (0.19.0). Three rules: no film for adults (`adultShare` of the films on the market)
 * outside the late-night slot, and no more than `teleshoppingSlots` slots of teleshopping a day on a channel; a
 * breach opens a complaint the same day. (The votes rule of 0.20.0 has its own numbers, VOTES. The news rule was
 * dropped in 0.20.1.) A complaint is decided `decideDays` later, and is upheld with
 * `upheld`, less LEGAL.lawyerCut for each lawyer at a desk (never below LEGAL.minLoss). The fine is `fine.min`
 * or `fine.adDays` days of the channel's ad income, whichever is more, doubled for a repeat of the rule within
 * `repeatDays`. At renewal the holder's advantage falls by `upheldCut` for each upheld complaint this term;
 * never below nothing.
 */
export const REGULATOR = {
  adultShare: 0.3,
  teleshoppingSlots: 1,
  decideDays: 14,
  upheld: 0.9,
  fine: { min: 5_000, adDays: 10 },
  repeatDays: 365,
  upheldCut: 0.05,
  /** Decided complaints are kept in the books this long. */
  keepDays: 365,
};
/**
 * Ad minutes an hour (0.21.0, #358): a dial on each of the player's channels. `neutral` earns what the game earned
 * before the dial; each minute above or below it moves the ad money in proportion, the audience's appeal by
 * `appeal` at once, and the channel's reputation target by `reputation`, which the reputation follows slowly.
 * The law limits the minutes: `limit` until `lawYear`, then `lawLimit`. Over the limit, each minute over is a
 * `complaint` chance a day of a complaint to the authority (see REGULATOR). One ad is `adMinutes` long.
 */
export const ADS = {
  min: 2,
  max: 6,
  neutral: 5,
  step: 0.5,
  adMinutes: 0.5,
  limit: 6,
  lawLimit: 5,
  lawYear: 1972,
  appeal: 0.05,
  reputation: 0.1,
  complaint: 0.01,
  /**
   * What advertisers want (0.21.0, #363): minutes an hour in a slot, from `floor` up to `full`, and `ADS.max` with salespeople. It grows with the slot's
   * listeners (full at `fullAt` for the medium) and with the channel's reputation (`reputationShare` of the audience part at 0, all of it at 100).
   */
  demand: { floor: 2, full: 6, fullAt: { radio: 50_000, tv: 100_000 }, reputationShare: 0.3 },
  /** Salespeople on airtime: each looks after `channelsEach` channels, and finds `minutes` more demand at a grade of 100. */
  sellers: { channelsEach: 2, minutes: 1.5 },
};
/**
 * Audio engineers (0.15.0). The one you put on a radio station looks after
 * all its produced shows (0.24.0); the best engineering makes a show lose
 * `slower` less of its freshness each day it airs.
 */
export const ENGINEERS = { slower: 0.5 };
/** What an audio engineer's tasks take (0.25.0, #580): `days` at skill 50 for each kind; the days halve at skill 100 and double at skill 25 or less, never under one. */
export const ENGINEER_TASKS = {
  days: { promos: 1, jingles: 8, showJingles: 1, tvJingle: 10, commercial: 7 },
  /** Skill under which a task takes the longest, and the skill the base days are for. */
  slowestSkill: 25,
  baseSkill: 50,
} as const;
/**
 * Promos and moods (0.25.0, #580): what an engineer with no other task makes for their radio station. `maxPromotion` is the appeal at full value, in
 * the same units as MARKETING.maxPromotion; the value moves towards the engineer's skill at `buildRate` a day, and fades at `fadeRate` without one.
 */
export const PROMOS = { maxPromotion: 0.08, buildRate: 0.05, fadeRate: 0.02 };
/**
 * A jingle pack for a radio station (0.25.0, #581): the engineer's task (`ENGINEER_TASKS.days.jingles`). When it is done every programme of the
 * station airs `lift` fresher (points of freshness, at most 1 in all), fading in a straight line to nothing over `fade` days. A new pack can be
 * made `every` days after the last was finished.
 */
export const JINGLES = { lift: 0.1, fade: 180, every: 365 };
/**
 * Jingles for one show (0.25.0, #582): the engineer's task (`ENGINEER_TASKS.days.showJingles`). Done, the show airs `lift` fresher (`musicLift` on a station
 * that specialises in music), fading in a straight line to nothing over `fade` days. The same show can have a new set `every` days after the last.
 */
export const SHOW_JINGLES = { lift: 0.08, musicLift: 0.16, fade: 14, every: 30 };
/**
 * A jingle for a TV show (0.25.0, #583): the engineer's task (`ENGINEER_TASKS.days.tvJingle`), for any audio engineer at a desk, with or without a station. Done, the
 * show airs `lift` fresher, fading in a straight line to nothing over `fade` days; a new one can be made `every` days after the last.
 */
export const TV_JINGLES = { lift: 0.1, fade: 1095, every: 1095 };
/**
 * Commercials for sponsors (0.25.0, #584): each Monday a sponsor that a salesperson on brands works on asks for one with chance `askChance`, not
 * more often than every `every` days. It waits `waitDays` for an engineer (one with the switch on takes it by itself; or you accept it). The
 * engineer's task (`ENGINEER_TASKS.days.commercial`, a week at skill 50) gives the sponsor's relationship `points`.
 */
export const COMMERCIALS = { askChance: 0.15, every: 120, waitDays: 14, points: 15 };
/** Music schedulers in the hiring pool each month (0.18.0), drawn after the recruiters. */
export const SCHEDULER_CANDIDATES = 2;
/** Guards in the hiring pool each month (0.18.0), drawn after the music schedulers. */
export const GUARD_CANDIDATES = 2;
/**
 * Music schedulers (0.18.0). Each looks after `channelsEach` radio channels that specialise in music, the one
 * with the most listeners first; the best scheduling makes that channel's music shows `bonus` more appealing.
 */
export const SCHEDULERS = { channelsEach: 1, bonus: 0.05 };
/**
 * A dressing room (0.14.0): every make-up table there gets `hostsPerTable`
 * TV hosts ready, and a host who is made up makes their show `bonus` better.
 */
export const DRESSING = { hostsPerTable: 2, bonus: 0.05 };
/**
 * The talent programme (0.14.0): a year away for a host of at most `maxSkill`,
 * for `salaryMonths` of their salary, in which they present nothing; they come
 * back `skillGain` points better. A talent manager at their desk in a workshop
 * arranges it (a channel manager did until 0.18.0), one host at a time.
 */
export const TALENT = { days: 365, maxSkill: 40, salaryMonths: 6, skillGain: { min: 20, max: 30 } };
/** The five shows Penny has a new company make (config/guide.ts). The radio hosts of a new game's first hiring pool have one of these each as a specialty, so that her plan can always be followed. */
export const OPENING_SHOWS: readonly GenreId[] = ['morningShow', 'top40', 'top40', 'top40', 'rock'];
export const SKILL_RANGE = { min: 15, max: 85 };

export const SALARY = {
  production: { min: 800, max: 2_500 },
  channelManager: { min: 2_000, max: 4_000 },
  sales: { min: 900, max: 2_700 },
  marketing: { min: 900, max: 2_700 },
  researcher: { min: 1_000, max: 3_000 },
  manager: { min: 2_500, max: 4_500 },
  cleaner: { min: 500, max: 1_000 },
  technician: { min: 800, max: 1_800 },
  maintenance: { min: 700, max: 1_500 },
  writer: { min: 900, max: 2_700 },
  editor: { min: 900, max: 2_700 },
  engineer: { min: 900, max: 2_500 },
  scheduler: { min: 900, max: 2_500 },
  cook: { min: 700, max: 1_600 },
  clerk: { min: 500, max: 1_100 },
  guard: { min: 500, max: 1_000 },
  talentManager: { min: 1_800, max: 3_200 },
  recruiter: { min: 1_000, max: 2_600 },
  lawyer: { min: 1_800, max: 4_000 },
  callAgent: { min: 400, max: 800 },
  reporter: { min: 900, max: 2_500 },
  journalist: { min: 850, max: 2_600 },
  meteorologist: { min: 800, max: 2_000 },
  psychologist: { min: 1_600, max: 3_600 },
  /**
   * Host salary = min + skill share + fame share, capped at max. A host is
   * paid for one show a day (MAX_SHOWS_PER_HOST), so five hosts for a full
   * day cost about what three cost when a host presented two shows.
   */
  host: { min: 600, skill: 2_100, fame: 1_500, max: 5_000 },
};

/** A department manager boosts the effective skill of up to `teamSize` team members. */
export const MANAGER = { maxBonus: 0.2, teamSize: 8 };

/** Working days earn XP; level n → n + 1 takes perLevel × n XP and adds a few skill points. */
export const XP = {
  perDay: 1,
  perLevel: 150,
  skillGain: { min: 2, max: 4 },
  maxSkill: 100,
  /** Every level-up comes with at least this raise, so long-serving staff get expensive. */
  raisePerLevel: 0.06,
};

/**
 * A course someone is sent on. A stand-in does their work meanwhile, less well;
 * the price is what the stand-in and the course cost, in months of the salary
 * of whoever goes. The head of their department arranges it, one at a time.
 */
export const TRAINING = {
  days: 30,
  salaryMonths: 2,
  skillGain: { min: 5, max: 8 },
  /** The stand-in's skill, as a share of the skill of the one who is away. */
  standIn: 0.75,
};

/**
 * A course in the house (0.18.0): with a talent manager at the trainer's desk
 * of a workshop that has all it needs, they arrange it instead of the head of
 * the department. It costs `salaryMonths` (the stand-in; there is no course
 * fee), and as many go at once as there are training seats, `seatsPerPiece`
 * to a seat, from any job. Whoever finds every seat taken can still go outside.
 */
export const WORKSHOP = { salaryMonths: 1, seatsPerPiece: 1 };

/**
 * The executive course (0.25.0, #647) for department heads, channel managers and talent managers: a week away, a flat gain, no stand-in
 * (a head's automation waits). Each manager goes once in `everyDays`, and only below `maxSkill`.
 */
export const EXECUTIVE_COURSE = { days: 7, salaryMonths: 1, skillGain: 10, maxSkill: 80, everyDays: 365 };

// --- Sales (sponsor contracts) ---

export const SALES = {
  /** New offers each Monday ≈ total effective sales skill / 100. */
  maxOpenOffers: 6,
  preferredAudienceChance: 0.5,
  preferredAudienceBonus: 1.25,
  /** Minimum listeners = a current show's listeners × a factor in this range. */
  minListeners: { min: 0.6, max: 1.1 },
  durationWeeks: { min: 8, max: 26 },
  offerLifetimeDays: 14,
  /** Penalty = this many weeks of the contract's minimum revenue. */
  penaltyWeeks: 2,
};

/**
 * How well the company knows a sponsor: a level per sponsor, which the sales
 * staff work on while a contract with that sponsor runs. A sponsor pays the
 * normal ad rate plus a share that goes by its level: 20% at level 1, 70% at
 * level 6.
 */
export const RELATIONS = {
  levels: 6,
  firstBonus: 0.2,
  bonusPerLevel: 0.1,
  /** Points from level n to n + 1: this × n. The sales staff earn their effective skill / 100 in points a day, shared among the sponsors under contract. */
  pointsPerLevel: 30,
  /** The chance that an offer comes from a sponsor the company has worked with before. */
  returnChance: 0.5,
  /** Levels a sponsor drops when a contract with it ends in a penalty. */
  lostOnPenalty: 1,
};

/**
 * What a sponsor's terms do to a deal (0.21.0, #361). Pay factors multiply the sponsor's rate; the chances are drawn from a stream
 * of their own (see `TERMS_STREAM` in sim/sales.ts), so the rest of a seeded game goes as it did.
 */
export const SPONSOR_TERMS = {
  /** A contract that ends under its minimum: days to choose between a refund and free airtime; with no choice it is a refund. */
  makegood: { decideDays: 7, maxAirtimeDays: 28 },
  /** Exclusive offers: the chance of one, and what it pays over the rate. The rival brands of its group stay off the channel. */
  exclusive: { chance: 0.25, pay: 1.15 },
  /** Content strings: the chance that an offer carries one, how likely each is (of the offers that do), what it pays, and what it costs the show's appeal and its host's morale. */
  strings: {
    chance: 0.3,
    kinds: {
      mention: { weight: 15, pay: 1.1, appeal: 0.02, morale: 1 },
      jingle: { weight: 10, pay: 1.15, appeal: 0.03, morale: 1 },
      tone: { weight: 5, pay: 1.25, appeal: 0.05, morale: 3 },
    },
  },
  /** Contract length in weeks: up to `shortWeeks` pays less and can be renegotiated; from `longWeeks` pays more, is locked (no rise with the level) and the premium is paid on listeners up to `premiumCap` times the minimum. */
  length: { shortWeeks: 12, longWeeks: 21, shortPay: 0.9, longPay: 1.1, premiumCap: 1.5 },
  /** Renegotiating a short contract: after `minDays` in, with `minDaysLeft` still to run, when the average since signing is `rise` times the listeners at signing. The minimum goes up to `newMinimum` of that average. */
  renegotiate: { minDays: 14, minDaysLeft: 14, rise: 1.25, newMinimum: 0.85 },
};

/**
 * How many brands a salesperson on brands can work on (0.21.0, #360), by their grade (effective skill × how well they work, rounded):
 * the highest band they reach, or `base` under all of them.
 */
export const BRANDS = {
  base: 1,
  bands: [
    { from: 50, brands: 2 },
    { from: 70, brands: 3 },
  ],
};

/**
 * A show sold to a rival channel (0.20.0, #148): it airs in one of their slots and you get `share` of the ad money the slot
 * earns, each day. Ending the deal early costs the money still to come, times `buyOut`.
 */
export const SHOW_SALES = {
  share: 0.4,
  months: 12,
  buyOut: 1.25,
};

/** A studio let to a tenant (0.20.0, #148): `rentTimes` its rent a month, for `months`; ending it early costs the rent still to come, times `buyOut`. At most `max` at once. */
export const STUDIO_LETS = {
  rentTimes: { radio: 2, tv: 3 } as Record<'radio' | 'tv', number>,
  months: 12,
  buyOut: 1.25,
  max: 2,
};

// --- Marketing ---

/** How a campaign reaches people (0.24.0, #519, #566). */
export type CampaignMedium = 'newspaperSmall' | 'newspaperPage' | 'billboards' | 'busShelters' | 'onlineAds' | 'virals' | 'conferences' | 'popUp' | 'guerrilla';

export interface CampaignMediumSpec {
  name: string;
  /** The lowest grade of marketer who may lead it. */
  grade: 'junior' | 'medior' | 'senior';
  /** What it costs against the plain price: a higher factor needs more money for the same strength. */
  cost: number;
  /** How many people it reaches, 1 at most: the share of the strength it builds. */
  reach: number;
  /** How far the real result may stray from the forecast, as a share (the result is drawn within ± this). */
  spread: number;
  /** The audiences it speaks to best; the others get `MARKETING.offLean` of the strength. */
  leans: readonly AudienceId[];
  /** What it needs: the Internet tech, or the target's merchandise in storage. */
  needs?: 'internet' | 'merchandise';
  about: string;
}

const EVERYONE: readonly AudienceId[] = ['teens', 'students', 'professionals', 'workers', 'families', 'seniors'];

export const CAMPAIGN_MEDIA: Record<CampaignMedium, CampaignMediumSpec> = {
  newspaperSmall: { name: 'Newspaper, small ad', grade: 'junior', cost: 0.5, reach: 0.5, spread: 0.15, leans: ['seniors', 'professionals'], about: 'Cheap and sure, and few see it.' },
  newspaperPage: { name: 'Newspaper, full page', grade: 'junior', cost: 1.2, reach: 0.9, spread: 0.15, leans: ['seniors', 'professionals'], about: 'Dull but sure.' },
  billboards: { name: 'Billboards', grade: 'medior', cost: 1.5, reach: 1, spread: 0.25, leans: EVERYONE, about: 'Everyone passes them.' },
  busShelters: { name: 'Bus shelters', grade: 'medior', cost: 0.8, reach: 0.7, spread: 0.25, leans: ['students', 'workers'], about: 'People who wait for a bus.' },
  onlineAds: { name: 'Online ads', grade: 'junior', cost: 0.7, reach: 0.8, spread: 0.2, leans: ['teens', 'students', 'professionals'], needs: 'internet', about: 'Needs the Internet.' },
  virals: { name: 'Virals', grade: 'medior', cost: 0.6, reach: 1, spread: 0.5, leans: ['teens', 'students'], needs: 'internet', about: 'Cheap, and it may go either way. Needs the Internet.' },
  conferences: { name: 'Conferences', grade: 'junior', cost: 0.9, reach: 0.5, spread: 0.2, leans: ['professionals'], about: 'A few of the right people.' },
  popUp: { name: 'Pop-up store', grade: 'senior', cost: 1.3, reach: 0.9, spread: 0.3, leans: ['families', 'teens'], needs: 'merchandise', about: 'Needs merchandise of the target in storage.' },
  guerrilla: { name: 'Guerrilla', grade: 'senior', cost: 0.6, reach: 1, spread: 0.5, leans: ['teens', 'students'], about: 'Cheap, and it may go either way.' },
};

export const CAMPAIGN_MEDIUM_IDS = Object.keys(CAMPAIGN_MEDIA) as CampaignMedium[];

export const MARKETING = {
  /** Highest promotion one campaign can reach (on top of 1 in the appeal formula). */
  maxPromotion: 0.5,
  /** What a campaign spends a day: the lowest, the highest and the step. */
  dailyBudget: { min: 50, max: 3_000, step: 50 },
  /** How long a campaign runs, in weeks. */
  runtime: { min: 1, max: 16 },
  /** A day's budget for full strength in one region, before the medium's cost factor; strength grows with the square root of the budget. */
  regionCost: 300,
  /** The longest name of a campaign. */
  nameLength: 40,
  /** The most marketers in a team. */
  teamSize: 3,
  /** Each marketer after the best adds this share of their own skill. */
  helperRate: 0.2,
  /** A team never works above this, however many help. */
  teamCap: 1.3,
  /** A campaign is at its strongest until this week; after it people get used to it: the strength falls by `wearOut` a week, to `wornFloor` at the lowest. */
  peakWeek: 6,
  wearOut: 0.08,
  wornFloor: 0.4,
  /** The same medium for the same target within `days` works at `factor` on the day it ends, and recovers in a straight line to 1. */
  seenBefore: { days: 730, factor: 0.5 },
  /** A medium gives the audiences it does not lean to this share of its strength. */
  offLean: 0.5,
  /** How much of the lift on appeal turns into listeners: the rest goes to the other channels' shares. */
  listenerShare: 0.6,
  /** Daily rate at which promotion moves toward its target, and fades afterwards. */
  buildRate: 0.1,
  fadeRate: 0.03,
};

/** Social media accounts (0.18.0, #22): slow, cheap and lasting, next to the campaigns. */
export const SOCIAL = {
  /** Highest promotion a full following adds (it shares the MARKETING.maxPromotion cap with campaigns). */
  maxPromotion: 0.2,
  /** Weekly fee for one account, the same on every difficulty. */
  weeklyCost: 1_000,
  /** Daily rate at which the following moves towards what the marketer can build, and fades without one. */
  buildRate: 0.01,
  fadeRate: 0.005,
  /** How far a following reaches each audience. */
  reach: { teens: 1, students: 1, professionals: 0.6, workers: 0.5, families: 0.5, seniors: 0.2 },
};

// --- Content market (licensed TV titles) and sports rights ---

export const CONTENT = {
  /** New titles on the market each month, per genre. */
  titlesPerMonth: { movies: 10, series: 8, documentary: 5, musicVideos: 4, teleshopping: 2, cartoons: 4 } as Partial<Record<GenreId, number>>,
  /** Genres that come from a film studio's contract and not from the market (0.25.0, #683; FILM_STUDIOS). */
  studioGenres: ['movies', 'documentary'] as readonly GenreId[],
  /** Genres that come from a production company's season deal and not from the market (0.25.0, #693; PRODUCTION). */
  seasonGenres: ['series', 'cartoons'] as readonly GenreId[],
  /** Airings included in a title. */
  airings: {
    movies: [10, 20],
    series: [24, 52],
    documentary: [8, 16],
    musicVideos: [20, 40],
    teleshopping: [20, 40],
    cartoons: [26, 52],
  } as Partial<Record<GenreId, readonly [number, number]>>,
  /**
   * Price per airing at quality 1; scales with quality^1.5. A title is paid an
   * airing at a time, on the days it airs.
   */
  pricePerAiring: { movies: 1_250, series: 600, documentary: 400, musicVideos: 300, teleshopping: 0, cartoons: 350 } as Partial<Record<GenreId, number>>,
  quality: { min: 0.35, max: 0.95 },
  /**
   * Titles get better with the years (#437), as the rivals' shows do: the lowest
   * quality on the market rises `perYear` a year from 1970, up to `maxMin`
   * (0.6 by 2020). The best stays `quality.max`. The price follows the quality
   * drawn without the lift, so a better title costs what an older one of the
   * same draw did.
   */
  era: { perYear: 0.005, maxMin: 0.6 },
  /** Teleshopping pays a fixed fee per airing instead of ad revenue, and its quality is capped. */
  teleshopping: { maxQuality: 0.3, feePerAiring: { min: 800, max: 2_000 } },
  /** A title's freshness is multiplied by this each time it airs, and recovers daily off air. */
  freshnessPerAiring: 0.85,
  freshnessRecovery: 0.02,
  minFreshness: 0.3,
};

/**
 * Film studios (0.25.0, #683; the studios themselves are in config/filmStudios.ts). Films and documentaries come from a
 * studio's exclusive contract and no longer from the monthly market. A contract has a number of titles (in steps of
 * `titles.step`, from the tier's fewest to the studio's catalogue), a length, a price per airing by tier, and a
 * share of titles × price paid when it is signed. Each airing is then paid at the full price. Ending early costs
 * `endShare` of the rest of the contract.
 */
export const FILM_STUDIOS = {
  /** Price per airing, by tier, before the discount and the technology and difficulty multipliers. */
  pricePerAiring: { big: 750, medium: 400, small: 200 },
  /** Titles a contract holds: the fewest by tier, and the step. */
  titles: { min: { big: 50, medium: 30, small: 10 }, step: 10 },
  /** More titles are cheaper: `perStep` off the price for each `step` titles above `from`, at most `max`. */
  discount: { from: 50, step: 50, perStep: 0.05, max: 0.2 },
  /** The share of titles × price per airing paid when the contract is signed. */
  upfrontShare: 0.25,
  /** The share of the rest of the contract paid for ending it early. */
  endShare: 0.5,
  /** Days before a contract ends that an e-mail says so (0.25.0, #684). */
  warnDays: 30,
  /** Units of van room and of sorting time one title takes (0.25.0, #685): a van carries 200 titles, a clerk with a full day free sorts about 40. */
  titleUnits: 5,
  /** Lengths of a contract, in months, and the days they last. */
  months: [3, 6, 12] as readonly number[],
  daysPerMonth: 30.44,
  /**
   * Rival TV channels that air films or documentaries hold one studio at a time (0.25.0, #686), a year at a time. A rival
   * signs on a day drawn from the year's first `withinDays` days (a hash, so the main random stream does not move),
   * from its `tiers` first and then from any other free studio. It pays nothing.
   */
  rivals: {
    withinDays: 90,
    months: 12,
    tiers: {
      highbrow: ['big', 'medium'],
      youth: ['big', 'medium'],
      cheap: ['small', 'medium'],
      news: ['medium', 'small'],
    } as Record<string, readonly ('big' | 'medium' | 'small')[]>,
  },
};

/**
 * Production companies (0.25.0, #693; the companies are in config/productionCompanies.ts). Series and cartoons come from a
 * season deal and no longer from the monthly market. You sign one series for one season, exclusively: `episodesPerSeason`
 * new episodes in `seasonMonths` months, each airing paid at the deal price, `upfrontShare` of episodes × price when it
 * is signed. The price rises with the last season's popularity (its average share of the audience) and with each season.
 * A series has at most `maxSeasons` seasons, and its appeal falls after `peakSeasons`.
 */
export const PRODUCTION = {
  /** Price per airing, by tier, before the popularity and season multipliers and the technology and difficulty multipliers. */
  pricePerEpisode: { big: 500, medium: 300, small: 150 },
  /** A cartoon costs this much of a series' price. */
  cartoons: 0.6,
  /** The share of episodes × price paid when the season is signed. */
  upfrontShare: 0.25,
  /** The share of the rest of the season paid for ending it early. */
  endShare: 0.5,
  /** A season lasts this many months, in the days a month has. */
  seasonMonths: 3,
  daysPerMonth: 30.44,
  /** New episodes a season brings, one a day while they last; then the title airs reruns, and loses freshness as any title does. */
  episodesPerSeason: 26,
  /** Series each company makes, by tier. */
  seriesPerCompany: { big: 6, medium: 4, small: 3 },
  /** A series at the start of a game has made this many seasons (from, to) and has this popularity (from, to). */
  start: { seasons: [1, 6] as readonly [number, number], popularity: [0.08, 0.24] as readonly [number, number] },
  /**
   * Popularity is the average share of the audience the last season's airings drew. The price is multiplied by
   * 1 + `weight` × (popularity − `reference`) / `reference`, kept between `floor` and `cap`.
   */
  popularity: { reference: 0.15, weight: 0.6, floor: 0.8, cap: 1.6 },
  /** Each season after the first adds this share to the price. */
  perSeason: 0.05,
  /** A series has at most this many seasons. */
  maxSeasons: 10,
  /** Up to this season the appeal is whole; each later season takes `falloff` off it. */
  peakSeasons: 7,
  falloff: 0.12,
  /** The lowest quality of a series that a test player will sign. */
  botQuality: 0.45,
  /** An e-mail goes out this many days before a season ends. */
  warnDays: 30,
  /**
   * Ordering (0.25.0, #695). A season that ends under `stopBelow` of the audience stops its series; `startStopped` of the series are stopped at the
   * start. The next season of a stopped series is ordered at `seasonMarkup` × its price; a custom show costs `customMarkup` × the tier price per
   * airing. `upfrontShare` of the whole is paid at once. It is ready after `seasonDays` / `showDays`; a custom show has one of `episodes`.
   */
  order: {
    stopBelow: 0.08,
    startStopped: 0.15,
    seasonMarkup: 1.25,
    customMarkup: 1.5,
    upfrontShare: 0.5,
    seasonDays: 30,
    showDays: 60,
    episodes: [13, 26, 39, 52] as readonly number[],
  },
  /**
   * Companies come and go (0.25.0, #696). On the 1st of a month an open company starts failing with `failChance` (× `smallFactor` for a
   * small one, × `stoppedFactor` when half of its series are stopped); not in the first `graceMonths` of a game. It is for sale for
   * `forSaleDays`, then closes. A new one opens with `openChance` while fewer than `maxOpen` are open, and always while fewer than
   * `minOpen`. Its library costs `buyShare` of what its seasons cost new. `newcomerSmall` of the newcomers are small, the rest medium.
   */
  turnover: {
    failChance: 0.004,
    smallFactor: 2,
    stoppedFactor: 2,
    graceMonths: 12,
    forSaleDays: 90,
    openChance: 0.1,
    maxOpen: 15,
    minOpen: 12,
    buyShare: 0.35,
    newcomerSmall: 2 / 3,
    /** An e-mail goes out this many days before the sale ends. */
    warnDays: 30,
  },
};

/** Produced TV shows cost this much per episode (sets, costumes, crew) on each day they air. */
export const EPISODE_COST: Partial<Record<GenreId, number>> = {
  kids: 300,
  talkShow: 500,
  gameShow: 700,
  soap: 800,
  sitcom: 1_000,
  tvNews: 900,
  tvSports: 600,
  reality: 800,
  talentShow: 900,
};

/**
 * Shows made in advance (0.25.0, #589): their writers turn in scripts, the show's producers shoot them in the studio's free slots,
 * and each airing takes an episode from the buffer. With none left the show airs its own rerun, free. The talent show stays live.
 */
export const RECORDED = {
  genres: ['kids', 'soap', 'sitcom', 'reality'] as readonly GenreId[],
  /** Scripts a day from as many writers as the genre needs, at skill 50: 5 a week. */
  perDay: 5 / 7,
  /** The pace of a show whose writers do not lead it and that has none at work (its host and producers write), as a share of `perDay`. */
  unwritten: 0.5,
  /** Scripts waiting to be shot, and episodes in the can, at most. */
  maxScripts: 20,
  maxCanned: 65,
  /** A rerun airs at this share of the quality of the last new episode. */
  rerun: 0.7,
  /** A new show starts with this many scripts. */
  startScripts: 5,
  /** Shoots in a day: one in each slot. */
  perDayMax: 5,
};

/** Whether a genre is made in advance. */
export const isRecorded = (genre: string): boolean => RECORDED.genres.includes(genre as GenreId);

/** The jury of a talent show (0.23.0, #405): three of your own hosts, each adding half their fame to the show's (the total is capped at 100). */
export const JURY_SIZE = 3;
export const JURY_FAME_WEIGHT = 0.5;

/** Sports broadcast rights, bought by the season on the content market. */
export const SPORTS_RIGHTS = {
  offersPerMonth: 2,
  months: [6, 12] as readonly number[],
  /** Multiplies a sports show's appeal while the rights are held: it shows the games. */
  prestige: { min: 0.8, max: 1.25 },
  /** The same without any rights: the show can only talk about sport. */
  talkOnly: 0.6,
  /** Price per month of rights at prestige 1; scales with prestige². */
  pricePerMonth: 12_000,
};

// --- The streaming service (0.18.0; sim/streaming.ts) ---

/** A service of streaming that a rival opens on 1 January of a fixed year, like the calendar of the world. */
export interface RivalService {
  name: string;
  /** The headline on the day it opens. */
  news: string;
  opens: number;
  /** Its appeal against yours (see `streamingAppeal`) in the year it opens… */
  appeal: number;
  /** …and what it gains every year after that. */
  growth: number;
}

export const STREAMING = {
  /** What it takes to open a service: server racks in the libraries, and shows and titles to offer. */
  minRacks: 2,
  minCatalogue: 10,
  /** Subscribers one server rack serves, by its tier (it holds its titles as well). */
  subscribersPerRack: [2_500, 8_000] as readonly number[],
  /** The monthly price, in euros, that the player sets, in steps of `step`; a new service starts at `start`. */
  price: { min: 2, max: 20, start: 8, step: 0.5 },
  /** The price people find fair: `base` in `fromYear`, and `perYear` more every year after. */
  fairPrice: { base: 8, fromYear: 2012, perYear: 0.2 },
  /** Every euro above the fair price takes this share off the service's appeal (down to `floor`); every euro below adds this much. */
  dearer: 0.12,
  cheaper: 0.05,
  floor: 0.05,
  /** The share of the people in the country who pay for streaming at all: from the first year to the last, evenly, and the last after that. */
  market: { from: { year: 2012, share: 0.0008 }, to: { year: 2030, share: 0.0045 } },
  /** A catalogue's size counts in full up to this many shows and titles; beyond it, each one adds `beyond` as much, up to `maxSize` in all. */
  fullCatalogue: 60,
  beyond: 0.25,
  maxSize: 1.5,
  /** The appeal of not paying for any service, against which the services share their market (like BASELINE_APPEAL for a slot). */
  baseline: 0.2,
  /** Subscribers move this share of the way to the target each day. */
  drift: 0.05,
  /** What a subscriber costs a month: servers, traffic, support. */
  costPerSubscriber: 0.6,
  /** A title on the service costs its price for one airing every month (the airing is not used up). */
  titleMonths: 1,
  /**
   * Your own TV channels lose viewers to your service: this many times the share of the country's people who
   * subscribe to it (6 is 0.6% of the viewers for every one in a thousand people). Few people pay for streaming
   * (`market`), but they are the ones who watched most.
   */
  takesFromTv: 6,
  /** The service's subscribers are full when the racks are; the warning comes again only once there is this much room. */
  roomAgain: 0.9,
  rivals: [
    { name: 'EPB+', news: 'EPB opens EPB+: the public broadcaster’s programmes on demand, for a monthly price.', opens: 2014, appeal: 0.25, growth: 0 },
    { name: 'Nimbus', news: 'Nimbus, the streaming giant from abroad, comes to Etheria with films and series from all over the world.', opens: 2017, appeal: 0.35, growth: 0.03 },
  ] as readonly RivalService[],
};

// --- R&D and equipment tiers (techs are in config/tech.ts) ---

export const RESEARCH = {
  /** A tech can be researched this many years before its historical year… */
  maxYearsEarly: 5,
  /** …at cost × (1 + earlyCostPerYear × years early). */
  earlyCostPerYear: 0.3,
  /** Opening the 1980s, to research a tech of the decade before its years: this many points… */
  decadeCost: 500,
  /** …and each decade after costs this many times the one before. */
  decadeCostGrowth: 2,
};

export const TIERS = {
  /** Equipment price = base × (1 + costPerTier × (tier − 1)). */
  costPerTier: 0.5,
  /** Output of staff by the tier of their workstation (typewriter, electric, PC, laptop). */
  officeOutput: [1, 1.1, 1.25, 1.35] as readonly number[],
  /**
   * StudioLevel = (average equipment tier / tier current for the year) ^ exponent,
   * capped: old equipment hurts, equipment ahead of its time helps a little.
   */
  studioLevelExponent: 0.5,
  studioLevelCap: 1.2,
};

/** Rival show quality grows by this much per year since 1970, up to the maximum multiplier. */
export const RIVAL_ERA = { perYear: 0.012, max: 1.6 };

// --- Living office: cleanliness, equipment condition, building issues and morale ---

/** Support staff do their daily work × (skillBase + skill / 100), so skill 50 does exactly the listed amount. */
export const SUPPORT = { skillBase: 0.5 };

/** Rooms are 0–100 clean and get dirtier with use. */
export const CLEANLINESS = {
  /** Points lost per day for each person with a desk in an office… */
  perWorker: 0.1,
  /** …each scheduled show made in a studio… */
  perShow: 0.2,
  /** …and each member of staff a canteen serves. */
  perDiner: 0.02,
  /** At or above this a room is clean enough: no effect on work or morale. */
  cleanEnough: 80,
  /** Work and show quality in a filthy room (cleanliness 0); rises to 1 at cleanEnough. */
  minFactor: 0.7,
  /** Points one cleaner restores per day. */
  cleanerPerDay: 3,
  /** The player is warned when a room drops below this. */
  warnBelow: 50,
};

/** Workstations and studio equipment are in 0–100 condition; at 0 they are broken. */
export const WEAR = {
  perDay: 0.2,
  /** Points one technician repairs per day. */
  technicianPerDay: 10,
  /** A switch board at this condition or less is repaired before anything else (0.25.0, #632): one board can take a floor off the air. */
  boardFirstBelow: 30,
  /** A studio with a broken item works at this share of its level. */
  brokenStudioLevel: 0.5,
};

/**
 * Control rooms. A radio studio whose mixing desk stands in a control room next
 * door works a little better: the sound and the light of the control room stay
 * out of the show. A TV studio has a control room of its own (0.16.0), where a
 * technician works the control desk and the audio mixer while its shows are on
 * the schedule: that takes `crew` of a technician's day, which is then not
 * spent on repairs. A studio nobody runs the desks of works at `unmanned` of
 * its level.
 */
export const CONTROL_ROOM = {
  /** Multiplier on a radio studio's level. */
  studioLevel: 1.05,
  /** Share of a technician's day that one control room in use takes. */
  crew: 0.5,
  /** A TV studio's level while nobody works its control room. */
  unmanned: 0.75,
};

/**
 * The master control room (0.16.0). Every channel goes out through it, with a
 * technician at its desk for `crew` of their day.
 */
export const MASTER_CONTROL = { crew: 0.5 };

/**
 * Days a game from before 0.16.0 gets to put right what the new rules ask for:
 * a CEO's office and a reception desk before anything goes on the air, a
 * master control room for every channel, a control room for every TV studio.
 * A big game needs a quarter: it has to build the rooms before it can lay
 * them out (#110). The post room of 0.17.0 shares the days.
 */
export const GRACE = { days: 90 };

/** A channel or a show that has been off the air for `days` days in a row gets a warning, once, until it is back (0.16.0). */
export const OFF_AIR_WARNING = { days: 7 };

/**
 * What the pieces for an office do (0.16.0); one piece of a kind counts per
 * room. A production calendar makes the production staff in its office get
 * `calendar` more done and a sales chart the sales staff `salesChart`, a campaign board the marketing
 * staff `campaignBoard` and a research whiteboard the researchers
 * `researchBoard`; a
 * printer in any office takes `printer` off the cost of every campaign; a bin
 * slows the dirt of its room by `bin` and a dishwasher a canteen's by
 * `dishwasher`; a flip chart in a meeting room makes its meetings lift morale
 * `flipChart` more; a recording booth makes the shows of its room's audio
 * engineer `recordingBooth` better; record shelves in a radio studio make the
 * music shows made there `recordShelves` better (0.18.0). The paintings (#624) are morale
 * points for the people who work in the room: `printSmall`, `oilPainting` and `oldMaster`; they add up.
 */
export const DECOR = { calendar: 0.05, salesChart: 0.05, campaignBoard: 0.05, researchBoard: 0.05, printer: 0.1, bin: 0.2, dishwasher: 0.5, flipChart: 0.25, recordingBooth: 0.05, recordShelves: 0.05, printSmall: 1, oilPainting: 2, oldMaster: 3, flatScreen: 2 };

/**
 * Mods (0.21.0): what a furniture file made by a player may hold (src/mods/furnitureFile.ts). `fileBytes` and
 * `modelBytes` are also in electron/mods.cjs, which the desktop app checks them with (a test holds both equal).
 * A model may have `triangles`; a piece fits `maxTiles` × `maxTiles` tiles with at most `parts` parts (nested ones
 * count) and `spots` places for people, and costs `price.min` to `price.max`. What its boosts may give is in `BOOSTS`.
 */
export const MODS = {
  fileBytes: 8_000_000,
  /** The most a map can be to be played (0.21.0, #290): a game keeps a copy of it and clones the copy every day. The five maps are about 3 kB. */
  mapBytes: 200_000,
  modelBytes: 5_000_000,
  triangles: 20_000,
  maxTiles: 4,
  parts: 200,
  spots: 16,
  price: { min: 1, max: 50_000 },
  /**
   * An event pack (0.26.0, #782): stories and dilemmas written by a player. A game keeps a copy of its packs and clones it every day, so a pack
   * is small. The effects stay inside what the game's own dilemmas do, a little wider.
   */
  events: {
    bytes: 500_000,
    stories: 200,
    dilemmas: 100,
    title: 300,
    text: 800,
    money: 10,
    prestige: 25,
    morale: 25,
    fame: 20,
    audiencePercent: 30,
    audienceDays: 60,
    freeLicences: 3,
  },
};

/**
 * What a boost on a piece of furniture may give, and what it costs at the most (0.21.0). For each kind (dirt has
 * two lines: any room, and one type of room): `max`, the most a piece may give, and `minCost`, the lowest price
 * of a piece that gives the `max`. A piece with several boosts costs at least the sum of `minCost × amount / max`.
 * The kinds the game's own pieces have keep the strength and price of the piece that has them (the numbers come
 * from `DECOR`), so every one of them sits exactly on its floor. The others are set so that a bot given the
 * strongest pieces stays within a margin of the plain one (boosts.test.ts). `audience` counts as one
 * more block of audience seating (`STUDIO_AUDIENCE`), the studio total staying capped. Morale is in points.
 * A genre boost may name `genres` genres at the most, as many as the record shelves do: for every genre the
 * sensible bot's money after 3 years was more than doubled by it (a quality lift is the strongest thing there
 * is), and for the three it makes best, the same as the shelves already give.
 */
export const BOOSTS = {
  skill: { max: DECOR.calendar, minCost: 100 },
  campaignCost: { max: DECOR.printer, minCost: 3_500 },
  dirt: { max: DECOR.bin, minCost: 30 },
  dirtRoom: { max: DECOR.dishwasher, minCost: 1_400 },
  meetingMorale: { max: DECOR.flipChart, minCost: 150 },
  recorded: { max: DECOR.recordingBooth, minCost: 4_000 },
  genreQuality: { max: DECOR.recordShelves, minCost: 2_500, genres: 3 },
  // 3 points since the old master (#624): 900 keeps the price of 2 points at 600, so no mod file that loads today is turned away.
  moraleRoom: { max: 3, minCost: 900 },
  moraleFloor: { max: 1, minCost: 2_000 },
  wear: { max: 0.25, minCost: 2_000 },
  audience: { max: 0.05, minCost: 3_000 },
};
export type BoostLimit = keyof typeof BOOSTS;

/**
 * Music royalties (0.18.0): a radio show that plays records pays `share` of
 * what each of its slots earns, sponsor money included, every day, times the
 * difficulty's cost factor. The genres that pay are `genres`; the morning show
 * is mostly talk, and music videos on TV pay for their music in their price.
 * At 6% the sensible test player's first January ran €154 short of its costs,
 * and Penny's "Into the black" slipped to March (guide.television.test.ts): 4% kept it,
 * and Mike asked for it lower still. Merged with the streaming service, 3% still
 * tipped the Capital radio guard (bots.oneChannel.long.test.ts, seed 1, ten years): each
 * point of share is about €30k there, so it is 1.5%.
 */
export const ROYALTIES = {
  share: 0.015,
  genres: ['top40', 'rock', 'classical'] as readonly string[],
  /** Shows of these genres play another genre's records, and pay its royalties: the hit list plays the charts (0.25.0, #585). */
  plays: { hitList: 'top40' } as Readonly<Record<string, GenreId>>,
};

/**
 * Phone lines (0.20.0). Call agents at call desks in a call centre each answer `each` calls a day (× SUPPORT,
 * like a clerk). Listeners phone in to the radio shows of `callInGenres`, `callIn` calls a day each; a show whose
 * calls are answered is `callInBonus` times as appealing (in proportion to the share answered). These are free;
 * the agents come with "Phone-in lines" (phoneIns). With "Premium-rate lines" (premiumLines) viewers of a game show or reality show vote:
 * `share` of the viewers call, each call paying `price`. Calls are taken in that order: call-ins, requests (see REQUESTS), votes, mail.
 * Only the votes answered pay. A day on which more than `overload` of the votes go unanswered, the authority may
 * get a complaint of the rule "votes", with chance `scandalChance`. Mail orders: the agents left over take
 * orders for the merchandise, which sells `lift` more for every `each` calls of spare capacity, up to `max`.
 */
export const CALLS = { each: 300, callIn: 100, callInBonus: 1.08, callInGenres: ['talk', 'sportsCommentary', 'morningShow'] as readonly GenreId[] };
export const VOTES = { share: 0.002, price: 0.5, overload: 0.5, scandalChance: 0.02, genres: ['gameShow', 'talentShow', 'reality'] as readonly GenreId[] };
export const MAIL = { lift: 0.05, max: 0.25 };
/**
 * Requests (0.25.0, #585). Each hit list on the air brings `perShow` requests a day, by phone or by letter. Agents answer them after
 * the call-ins and before the votes; the clerks of the post room, with the time the staff's letters leave over and before the goods,
 * answer the rest, `perStaff` requests for each person's worth of that time (a clerk about as many as an agent). A hit list with all its
 * requests answered is `bonus` times as appealing and its fans grow `fans` times as fast, in proportion to the share answered.
 */
export const REQUESTS = { perShow: 100, bonus: 1.15, fans: 1.5, perStaff: 7.5 };

/**
 * News vans (0.20.0). A van costs `price` once and is sent out on a shift: the day (the morning, lunch and afternoon
 * slots, by index in SLOTS) or the evening (the evening and late-night slots). With a reporter at a desk to crew it,
 * it goes out on every day it has something to report, and each radio and TV news show on the air in its shift
 * is `lift` times as appealing (`uplinkLift` with "Satellite uplink": the dish sends live), scaled by the
 * reporter's skill and morale as call agents are (at most `maxCrew`). Sports shows gain only on a day with a
 * sports event on, or in an election campaign. Each trip costs `trip`, paid on days the van goes out.
 */
export const NEWS_VAN = {
  price: 30_000,
  trip: 250,
  lift: 1.1,
  uplinkLift: 1.15,
  maxCrew: 1.25,
  shifts: { day: [0, 1, 2], evening: [3, 4] } as Readonly<Record<'day' | 'evening', readonly number[]>>,
  newsGenres: ['news', 'tvNews'] as readonly GenreId[],
  sportsGenres: ['sportsCommentary', 'tvSports'] as readonly GenreId[],
};

/**
 * The weather studio (0.22.0). A weather studio that shares a wall with a TV news studio or a radio talk studio, with
 * a meteorologist at its weather desk, makes the news shows made in that studio `lift` times as appealing, scaled by
 * the meteorologist's skill and morale as the news van's crew is (at most `maxCrew`). Sports shows never gain, and
 * nor do talk shows. It stacks with the van and with breaking news.
 */
export const WEATHER = {
  lift: 1.08,
  maxCrew: 1.25,
  newsGenres: ['news', 'tvNews'] as readonly GenreId[],
};

/**
 * The live room (0.25.0, #614). A live room that shares a wall with a radio studio makes the music shows made in that
 * studio `lift` times as appealing, scaled by the skill of the audio engineer of the station (at most `maxCrew`; none
 * without an engineer at a desk). Talk shows and bought titles never gain. It stacks with the music scheduler. While
 * such a show is on, a band plays in the room (for looking at only): `members` of them.
 */
export const LIVE_ROOM = { lift: 1.06, maxCrew: 1.25, members: 3 };

/**
 * The traffic helicopter (0.22.0). Bought at level 10 for `price` and needing no crew. On a day when one of the
 * company's own radio or TV news shows is on the air in a rush slot (`slots`: the morning and the evening) it flies,
 * costs `flight` for the day, and makes the news shows of those slots `lift` times as appealing. Sports shows never
 * gain. It stacks with the news van, the weather studio and breaking news.
 */
export const HELICOPTER = {
  price: 250_000,
  flight: 500,
  lift: 1.12,
  slots: [0, 3] as readonly number[],
  newsGenres: ['news', 'tvNews'] as readonly GenreId[],
};

/**
 * The executive helicopter (0.25.0, #674, part 4 of #612). A second machine, bought at the same level for `price`, with a pad of its own on the roof.
 * It only meets the demand of a manager of skill above `DEMANDS.helicopter.above`. On a day when you employ someone who wants it, it flies
 * (in the lunch hours) and costs `flight`; with nobody wanting it, it stays on its pad and costs nothing. It gives the shows nothing.
 */
export const EXEC_HELICOPTER = { price: 300_000, flight: 300 };

/**
 * The kinds of merchandise item (0.24.0, #521): what a show, a channel or a host can sell. The three lines of 0.21.0 (tapes,
 * clothes, gifts) are gone: each kind belongs to a shelf group, the pieces of the gift shop that hold it.
 */
export type MerchKind = 'mixtape' | 'seasonTape' | 'boxSet' | 'clothing' | 'poster' | 'toy' | 'boardGame' | 'mug' | 'shirt';
export const MERCH_KIND_LIST: readonly MerchKind[] = ['mixtape', 'seasonTape', 'boxSet', 'clothing', 'poster', 'toy', 'boardGame', 'mug', 'shirt'];

/** What a piece of the shop holds: tapes, clothes, posters, toys and games, mugs. */
export type MerchGroup = 'tapes' | 'clothes' | 'posters' | 'toys' | 'mugs';
export const MERCH_GROUPS: readonly MerchGroup[] = ['tapes', 'clothes', 'posters', 'toys', 'mugs'];
export const GROUP_NAMES: Readonly<Record<MerchGroup, string>> = { tapes: 'Tapes', clothes: 'Clothes', posters: 'Posters', toys: 'Toys and games', mugs: 'Mugs' };

/** Whose an item is: a show's, the channel's (its logo) or a host's (their face). */
export type MerchSubject = 'show' | 'channel' | 'host';

/**
 * The kinds of item. `pay` and `price` are what a unit costs you and sells for (the tapes follow MERCH_ERAS and
 * MIXTAPE_ERAS instead); `fit` is how well it suits the genres that sell it (default 1, `kids` its own).
 */
export const MERCH_KINDS: Readonly<Record<MerchKind, { name: string; group: MerchGroup; subject: MerchSubject; pay: number; price: number; fit: number; kidsFit?: number }>> = {
  mixtape: { name: 'Mixtape', group: 'tapes', subject: 'show', pay: 0, price: 0, fit: 1 },
  seasonTape: { name: 'Season tape', group: 'tapes', subject: 'show', pay: 0, price: 0, fit: 1, kidsFit: 0.8 },
  boxSet: { name: 'Box set', group: 'tapes', subject: 'show', pay: 0, price: 0, fit: 0.3 },
  clothing: { name: 'Clothing', group: 'clothes', subject: 'show', pay: 6, price: 15, fit: 0.8 },
  poster: { name: 'Poster', group: 'posters', subject: 'show', pay: 2, price: 6, fit: 1 },
  toy: { name: 'Toy', group: 'toys', subject: 'show', pay: 4, price: 10, fit: 1.6 },
  boardGame: { name: 'Board game', group: 'toys', subject: 'show', pay: 8, price: 20, fit: 1.2 },
  mug: { name: 'Mug', group: 'mugs', subject: 'channel', pay: 3, price: 8, fit: 1 },
  shirt: { name: 'T-shirt', group: 'clothes', subject: 'host', pay: 6, price: 15, fit: 1 },
};

/** What each genre's shows sell (the channel's mug and the host's T-shirt are not here). A genre not listed, and any bought title, sells nothing of its own. */
export const MERCH_BY_GENRE: Readonly<Partial<Record<GenreId, readonly MerchKind[]>>> = {
  top40: ['mixtape'],
  hitList: ['mixtape'],
  rock: ['mixtape'],
  classical: ['mixtape'],
  radioDrama: ['seasonTape', 'boxSet'],
  soap: ['seasonTape', 'boxSet', 'clothing', 'poster'],
  sitcom: ['seasonTape', 'boxSet', 'clothing', 'poster'],
  reality: ['seasonTape', 'boxSet', 'clothing', 'poster'],
  talentShow: ['seasonTape', 'boxSet', 'clothing', 'poster'],
  kids: ['seasonTape', 'boxSet', 'toy'],
  gameShow: ['boardGame'],
};

/** New episodes aired that make a season (#592): a recorded show counts the new episodes that leave the can, not its reruns; a live show counts each day on the air. And the seasons in a box set. */
export const SEASON = { episodes: 65, boxSet: 4 };

/** A host's T-shirt sells once their fame reaches this (about 167,000 listeners). */
export const SHIRT_FAME = 40;

/** The longest name an item can be given. */
export const MERCH_NAME_MAX = 40;

/**
 * Merchandise (0.20.0, a gift shop from 0.21.0). A show the station makes itself sells goods you buy up front,
 * in boxes of `box` units per show and line, at the till of a gift shop and by order (see ORDERS). A bought
 * title sells nothing: the rights are not yours. Not scaled by difficulty, as ad income is not.
 *
 * What a show sells a day, per line, is `base` × its fans × the devotion of its genre × (0.5 + hype) × the
 * square root of its listeners (taken at `listeners.cap`, at least `listeners.floor`, over `listeners.per`)
 * × how well the line fits the show × (for tapes) the demand of the era (MERCH_ERAS). So a cult show with
 * devoted fans sells more than a big passive one. A show gone from the air still sells a little.
 */
export const MERCH = {
  /** Units in a box. */
  box: 50,
  /** A box set sells for this many times a season tape, and is wanted this part as much as one (see MERCH_KINDS.boxSet.fit). */
  boxSetPrice: 2.5,
  /** Of a show's season tapes, the newest counts fully and each older one this part of the next. */
  olderSeason: 0.5,
  /** A mug sells to the channel's average reputation in place of fans, with this devotion and neutral hype. A host's shirt sells to fame / 100 in place of fans. */
  mugDevotion: 0.3,
  neutralHype: 0.5,
  /** Units a day for one show at fans 1, devotion 1, hype 0.5 and `listeners.per` listeners. */
  base: 16,
  listeners: { per: 20_000, cap: 400_000, floor: 0.15 },
  /** How devoted the fans of a genre are, so how much they buy; else `devotionOther`. */
  devotion: { kids: 1.2, sitcom: 1, soap: 1, rock: 1, talk: 0.7, top40: 0.4, hitList: 0.5, morningShow: 0.3, news: 0.2, tvNews: 0.2 } as Readonly<Record<string, number>>,
  devotionOther: 0.5,
  /** A day on air moves the fans this part of the way to the quality; a day off air loses `fade`. */
  grow: 1 / 120,
  fade: 1 / 240,
  /** Fans an award brings the show. */
  awardFans: { nomination: 0.1, win: 0.25 },
  hype: {
    /** Where a new show starts. */
    start: 0.6,
    /** On the air the hype drifts, a day at a time by this share of the way, towards `rest` × the show's quality; off the air it loses `fadeOffAir` of itself a day. */
    fade: 0.015,
    rest: 0.5,
    fadeOffAir: 0.03,
    /** Gained a day, as a part of how far quality stands above the fans. */
    gain: 0.05,
    /** What an award adds. */
    award: { nomination: 0.1, win: 0.3 },
    /** A running campaign for the show adds this a day. */
    campaign: 0.01,
  },
  /** At most this part of the goods on show sells in a day. */
  turnover: 0.2,
  /** What a till sells at grade 100, in units a day; scaled by grade. */
  tillUnits: 45,
  /** Of the demand, the part that walks in; the rest orders. Each block of audience seating adds `seatingWalkIn`, up to `maxSeating`. */
  walkIn: 0.6,
  seatingWalkIn: 0.05,
  maxSeating: 5,
  /** Boxes left on a cancelled show clear at this part of what they cost. */
  clearance: 0.2,
  /** A game from before the shop keeps the old daily share for this many days. */
  graceDays: 30,
  /** The old daily share, for a game in its days of grace: of a slot's revenue at full fans and quality 1. */
  oldShare: { genre: { kids: 0.2, sitcom: 0.12, soap: 0.08 } as Readonly<Record<string, number>>, medium: { tv: 0.05, radio: 0.04 } as Readonly<Record<string, number>>, minQuality: 0.4 },
  /**
   * The price of an item (0.24.0, #522): you set it in steps of `step`, from `min` up to `maxTimes` the fair price. The demand is full at the fair
   * price and falls in a straight line to nothing at `spread` (a share of the fair price) above and below it. A price that far off, or past
   * `warn`, gets a tag.
   */
  price: { step: 0.5, min: 0.5, maxTimes: 3, spread: 0.5, warn: 0.25 },
  /** Shoppers at a display piece: at most `perPiece`, as sales yesterday allow (one per `unitsPerShopper`). */
  shoppers: { perPiece: 2, unitsPerShopper: 40, hours: [10, 17] as readonly [number, number] },
};

/**
 * Busy spells of the gift shop (0.24.0, #524). From Black Friday to Christmas Day the fans want `christmas` times as much, till and orders
 * alike. On the day of an event in your own event hall and the day after, the walk-ins want `event` times as much (orders by post do not
 * change). The two do not add up: the higher factor counts. The mail ahead goes out `warnDays` days before Black Friday.
 */
export const BUSY = { christmas: 2, event: 1.5, eventDays: 2, warnDays: 7 };

/**
 * Deliveries (0.24.0, #523). Boxes you buy come on the vans of the next day: a morning van and an afternoon van, each with at most
 * `vanBoxes` boxes. The clerks of the post room sort them into storage with the time their letters leave over (each person's worth of
 * spare letter time sorts `unitsPerPerson` units), the parcels of orders first. A parcel pile holds `pile` units; the afternoon van takes
 * the sorted parcels out and the money comes then. The office clock shows the vans at `morning` and `afternoon` o'clock, staying `stay` hours.
 * Goods that wait in the post room longer than `stuckDays` days light the dot on the Merchandise tab.
 */
export const DELIVERY = { vanBoxes: 20, unitsPerPerson: 5, pile: 500, stuckDays: 3, morning: 9, afternoon: 14, stay: 0.5 };

/**
 * Your own delivery van (0.25.0, #611). It costs `price`; each trip it makes costs `run` (a running cost, with the news vans'). It drives the
 * hours you set, at most `maxRuns` a day; a trip before `noon` brings goods that are sorted the same day, one from `noon` on also takes the
 * sorted parcels out. With no van, or no driver at work, the hired courier comes at DELIVERY.morning and DELIVERY.afternoon and charges
 * `courierRun` a trip (only a trip that carries something).
 */
export const DELIVERY_VAN = { price: 20_000, run: 40, courierRun: 60, maxRuns: 3, noon: 12, defaultRuns: [9, 14] as readonly number[] };

/**
 * Tapes by era and medium (0.21.0): from the year on, what a tape sells for, and how much is wanted (1 = a normal
 * demand). TV starts with no tapes at all; VHS is dear and niche in the 1970s, cheap and everywhere in the 1990s,
 * and DVD takes over by 2010. Radio sells cassettes throughout. You pay half the price.
 */
export const MERCH_ERAS: readonly { from: number; radio: { name: string; price: number; demand: number }; tv: { name: string; price: number; demand: number } | null }[] = [
  { from: 1970, radio: { name: 'cassettes', price: 8, demand: 0.6 }, tv: null },
  { from: 1978, radio: { name: 'cassettes', price: 8, demand: 0.8 }, tv: { name: 'VHS tapes', price: 60, demand: 0.2 } },
  { from: 1985, radio: { name: 'cassettes', price: 8, demand: 1 }, tv: { name: 'VHS tapes', price: 30, demand: 0.6 } },
  { from: 1992, radio: { name: 'cassettes', price: 8, demand: 1 }, tv: { name: 'VHS tapes', price: 15, demand: 1 } },
  { from: 1998, radio: { name: 'cassettes', price: 6, demand: 0.4 }, tv: { name: 'DVDs', price: 18, demand: 1.2 } },
  { from: 2010, radio: { name: 'cassettes', price: 4, demand: 0.1 }, tv: { name: 'DVDs', price: 10, demand: 0.6 } },
];

/** Mixtapes (0.24.0, #521): cassettes at first, CDs from 1988. What they sell for, and how much is wanted (1 = a normal demand). */
export const MIXTAPE_ERAS: readonly { from: number; name: string; price: number; demand: number }[] = [
  { from: 1970, name: 'mixtapes', price: 8, demand: 0.6 },
  { from: 1978, name: 'mixtapes', price: 8, demand: 0.8 },
  { from: 1985, name: 'mixtapes', price: 8, demand: 1 },
  { from: 1988, name: 'CDs', price: 12, demand: 1 },
  { from: 1998, name: 'CDs', price: 12, demand: 0.8 },
  { from: 2010, name: 'CDs', price: 12, demand: 0.1 },
];

/** What a tape costs you against what it sells for. */
export const TAPE_PAY = 0.5;

/**
 * The till and the orders (0.21.0). A person on the till sells `MERCH.tillUnits` a day scaled by their grade (effective
 * skill × work factor, 0–100), one person to a till. A person on orders handles so many orders a week by grade
 * (the band starts at its lower number), and a share of the money comes back as refunds; with the Internet and a
 * working server rack the orders double.
 */
export const ORDERS = {
  bands: [
    { from: 0, perWeek: 100, refund: 0.1 },
    { from: 30, perWeek: 200, refund: 0.05 },
    { from: 50, perWeek: 300, refund: 0.01 },
    { from: 70, perWeek: 500, refund: 0 },
  ] as readonly { from: number; perWeek: number; refund: number }[],
  /** Units in one order, so a person's orders a week × this are the units they pack. Under 1, as the shop earned 2 to 3 times the old share with orders (#380). */
  units: 0.6,
  /** Orders open with Phone-in lines (`phoneIns`) and a furnished post room; the Internet and a working server rack double them. */
  internetFactor: 2,
};

/**
 * Records in the library (0.18.0): a music show needs a collection of its
 * genre's records on the shelves, bought once from the record market on the
 * Content screen. A collection takes `libraryUnits` places, one shelf, and
 * never runs out. There is no starter collection: the first station builds a
 * library too.
 */
export const RECORDS = { libraryUnits: 20, price: { top40: 6_000, rock: 6_000, classical: 8_000 } as Record<string, number> };

/** The lighting or heating fails now and then; it stays broken until maintenance staff fix it. */
export const ISSUES = {
  dailyChancePerRoom: 0.004,
  /** Days of work for one maintenance worker to fix one. */
  work: 3,
};

/** Staff morale is 0–100 and drifts toward a target set by their workplace. */
/**
 * Things that make the office nicer. Each comfort piece (a planter, a couch,
 * a TV screen, a radio) adds a little to the morale people drift toward: in a
 * workroom for those who work there, in a canteen for everyone it has a seat
 * for. Toilets on a floor do the same for everyone who works on that floor.
 */
export const COMFORT = {
  /** Morale points per comfort piece. */
  perPiece: 1,
  /** Pieces that count per room; more are only for looks. */
  maxPieces: 4,
  /** Morale points for working on a floor with complete toilets. */
  toilets: 2,
};

/**
 * A bare room (0.24.0, #515): a workroom should have `comfort` comfort points and a bin. Each one missing
 * costs `perMissing` morale, so a room with none of the three costs 3 × `perMissing`. Nothing before the
 * company has `from` staff, so a first station is left alone. `from` was 10 until #577: a first station of
 * one or two channels (11 to 19 staff) paid it and the test players on hard went under in their second year.
 */
export const BARE = { from: 20, comfort: 2, perMissing: 2 };

/**
 * A team scattered over rooms (0.24.0, #515): someone at a workstation who has fewer than `mates` of their
 * team in the room (or fewer than all of them, when the team has fewer at workstations) loses `penalty` morale.
 * Nothing before the company has `from` staff (10 until #577, see `BARE`).
 */
export const TOGETHER = { from: 20, mates: 3, penalty: 3 };

/**
 * Grades (0.24.0, #518, #558). Production, sales and marketing have three: junior under skill `three.medior`, medior from there, senior from
 * `three.senior`. The other specialist jobs have two: junior under `two.senior`, senior from there. `raise` is what a grade's pay is of the going rate.
 * Someone below the grade their skill wants loses `ambition` morale for each grade they are short.
 * #577: the raises were 10% and 25% (three grades) and 15% (two): a small station's pay bill with them, with the host raises, put the sensible
 * player under in 1972 and one radio channel under in its third year. A medior is paid the going rate, a senior 10% (5%) over it.
 */
export const GRADES = {
  three: { medior: 60, senior: 80 },
  two: { senior: 75 },
  raise: {
    three: { junior: 1, medior: 1, senior: 1.1 },
    two: { junior: 1, senior: 1.05 },
  },
  ambition: 4,
  /** Work by grade (0.24.0, #518, #559). */
  work: {
    /** The grade a sales job asks for. */
    salesJob: { till: 'junior', orders: 'junior', deals: 'junior', brands: 'medior', airtime: 'senior' } as Record<'till' | 'orders' | 'deals' | 'brands' | 'airtime', 'junior' | 'medior' | 'senior'>,
    /** The factor on someone's work for each grade they are short for their sales job. */
    shortFactor: 0.9,
    /** The share of quality lost in a channel's best slot without a senior producer (5% broke six early-game guards of the test players, 2.5% four, 1% two; 1% still took the one radio channel on seed 1 under 122 days sooner, so it is 0 since #577 and the slot only shows in the Ratings window when it is set). */
    bestSlot: 0,
  },
};

/**
 * Boredom (0.24.0, #518, #560). Someone who does the same work for `after` days, and up to `spread` more (drawn for each person), gets bored: it
 * costs morale points that grow evenly to `max` over `grows` days. A TV screen or radio bought for a canteen less than `reliefDays` ago takes
 * `relief` of it off, as far as the canteen serves the staff. Only these `roles` have work to change.
 */
export const BOREDOM = {
  after: 730,
  spread: 365,
  grows: 365,
  max: 8,
  reliefDays: 90,
  relief: 0.5,
  roles: ['production', 'journalist', 'writer', 'editor', 'engineer', 'sales', 'marketing'] as readonly string[],
};

/**
 * What managers want (0.25.0, #671, part 1 of #612). A channel manager or head of department of skill above `office.above` wants a management office of
 * `office.tiles` tiles or more, with pieces worth `office.worth` € in it (catalogue price, the manager's desk left out). Above `floor.above` the office must
 * also be on the highest floor you have. Each demand not met makes a rival's offer likelier (`poachPerUnmet`: +50% on the monthly chance each), makes a host
 * refuse to renew (`refusePerUnmet`, a chance each) and costs `moralePerUnmet` morale points. Nothing is saved: it is all worked out from the building.
 * Hosts (#672): above fame `host.room` a dressing room of their own, above `host.size` one of `host.tiles` tiles or with `host.worth` € of extra pieces
 * in it, above `host.toilet` toilets that share a wall with it. A host with a private room is cornered by fans `privateRoomCut` as often.
 * Parking (#673): a manager above `parking.above` wants a bay of their own. It costs the rent of `parking.tiles` tiles a month.
 * Helicopter (#674): a manager above `helicopter.above` wants a company helicopter: the executive one (`EXEC_HELICOPTER`) meets it, the traffic one does not.
 */
export const DEMANDS = {
  office: { above: 70, tiles: 20, worth: 2_500 },
  floor: { above: 80 },
  parking: { above: 85, tiles: 6 },
  helicopter: { above: 90 },
  host: { room: 60, size: 70, toilet: 80, tiles: 25, worth: 2_000 },
  privateRoomCut: 0.5,
  poachPerUnmet: 0.5,
  refusePerUnmet: 0.15,
  moralePerUnmet: 3,
};

/**
 * Bore-out (0.24.0, #518, #561). Boredom makes people ill: up to `sick` times as often at full boredom, on top of low morale's factor. Once boredom
 * has lasted `after` days (half a year, Mike's answer) and morale is under `below`, someone hands in notice with a chance of `perYear` a year, drawn
 * daily, and leaves `noticeDays` later unless they get new work or a promotion.
 */
export const BOREOUT = {
  sick: 1.5,
  after: 183,
  below: 45,
  perYear: 2,
  noticeDays: 30,
};

export const MORALE = {
  /** Morale in a clean office without a canteen; at this level work is unaffected. */
  neutral: 60,
  /** Lost in a filthy room (scaled by how dirty it is). */
  dirtPenalty: 30,
  /** Lost while the lighting or heating is broken in their room. */
  issuePenalty: 20,
  /** Gained when a clean canteen serves everyone (40 before 0.15.0: the cook, meetings and the post make up the rest). */
  canteenBonus: 20,
  /** Share of the gap to the target closed each day. */
  rate: 0.05,
  /** Work and show quality at morale 0, and at morale 100. */
  minFactor: 0.8,
  maxFactor: 1.1,
};

/**
 * A cook (0.15.0) works at a stove in a canteen that has all it needs, and
 * cooks hot meals for `mealsEach` staff a day (× SUPPORT: skill 50 cooks
 * exactly that many). Everyone the canteen serves a hot meal gains `morale`.
 */
export const COOKS = { mealsEach: 30, morale: 8 };

/**
 * A post room (0.15.0): a clerk at a sorting case there sorts the post of
 * `staffEach` staff (× SUPPORT). Letters lift the morale of everyone whose
 * post is sorted by `morale`, and while fan mail reaches the hosts their fame
 * grows `fameGrowth` times as fast.
 */
export const POST = { staffEach: 40, morale: 4, fameGrowth: 1.5 };

/**
 * Switch boards (0.25.0, #631). Master control, or a switch board, takes the lines of the mixers and radio studios within
 * `reach` tiles of it (Manhattan distance, centre to centre) on its own floor. A board goes to master control from any floor.
 */
export const SWITCH_BOARD = { reach: 15 };

/**
 * Servers (0.25.0, #634). From the PC era (the research Personal computer, plus the usual grace) every licensed channel
 * needs a server rack in a library with a line to master control, one channel to each. A rack also serves up to
 * `pcsPerRack` PCs (workstations and writer's places of tier 3 or more), wired to it within `SWITCH_BOARD.reach` or through
 * a switch board. A PC with no server works like one of tier `unservedTier`.
 */
export const SERVERS = { pcsPerRack: 15, channelsPerRack: 1, unservedTier: 2 };

/**
 * Fans (0.18.0). A host of fame `minFame` or more is a target. A guard at a
 * security desk looks after `hostsEach` targets (× SUPPORT), the most famous
 * first. A target nobody looks after has `penalty` less morale to aim for, and
 * each day a fan gets in with chance `incidentChance`, which costs the host
 * `incidentMorale` morale at once. A guard also needs cameras (0.25.0): they watch
 * `camerasEach` cameras, the dome cameras first. A wall camera keeps one target
 * safe, a dome camera (after research) `domeHosts`. A camera counts only when it is
 * wired to the security room (#633), where the guard's desk shows it.
 */
export const SECURITY = { minFame: 50, hostsEach: 4, penalty: 6, incidentChance: 0.01, incidentMorale: 15, camerasEach: 4, domeHosts: 2 };

/**
 * Robberies (0.25.0, #609). A studio with audience seating draws visitors, and some have bad habits: each day a show
 * was shot there, a thief takes the dearest stealable piece with chance `perBlock` for each block of seating, unless a
 * camera a guard watches is in the studio. The insurer pays `insured` of the price of what was taken.
 */
export const ROBBERY = { perBlock: 0.002, insured: 0.5 };

/**
 * Team meetings in a meeting room (0.15.0). A manager calls one for their
 * department, a channel manager for the production staff of their channel
 * (0.17.0; the hosts have none since). It lifts the team's morale by
 * `morale` for `lasts` days for each person with a seat (see
 * SEATS_PER_MEETING_TABLE); each person left standing costs `standing` morale
 * (the lift stops at nothing) and `standingWork` of a day's work, shared over
 * the team (#602). While it sits, the team gets `workOnTheDay` of its work
 * done that day. A team meets once every `every`
 * days at most, and a meeting room holds one meeting a day. In the office the
 * team is seen at the table from `from` to `to` o'clock (#638).
 */
export const MEETINGS = { morale: 8, lasts: 30, every: 30, workOnTheDay: 0.5, from: 14, to: 16, standing: 4, standingWork: 0.25 };

/**
 * The yearly office party (0.25.0, #615): once a calendar year you can throw one, in a canteen or in your own event hall. It costs
 * `perGuest` for each person on the staff and lifts everyone's morale by `morale` for `lasts` days (less when the room is too small for
 * the whole staff), and `boredRelief` of boredom is taken off for `boredDays`. The hall has music on its stage: it lifts more and costs
 * more. The office shows the party from `from` to `to` on its day.
 */
export const PARTY = {
  canteen: { morale: 10, perGuest: 100 },
  hall: { morale: 14, perGuest: 175 },
  lasts: 45,
  boredRelief: 0.5,
  boredDays: 90,
  from: 16,
  to: 18,
  /** Penny's hint: the staff's average morale is under this and no party was held this year. */
  hintBelow: 55,
};

/**
 * Strikes (0.15.0). A team whose average morale stays under `below` for
 * `warnAfter` days threatens to strike; if it is still under `below`
 * `strikeAfter` days later, it walks out for `days` days. Morale back at
 * `recover` or more calls it off. Paying a bonus of `bonusMonths` of each
 * striker's salary ends a strike at once. Either way a strike that ends
 * leaves the team `moraleAfter` points happier: they were heard.
 */
export const STRIKES = { below: 35, recover: 40, warnAfter: 14, strikeAfter: 14, days: 7, bonusMonths: 0.5, moraleAfter: 15 };

/**
 * What staff say (0.20.0, #154): a part of someone's morale counts as a thought
 * from `threshold` points either way; `max` thoughts show at most; with nothing
 * else to say, morale from `happy` up or under `unhappy` is said on its own.
 */
export const THOUGHTS = { threshold: 5, max: 3, happy: 70, unhappy: 45 };

// --- Age, leave, sickness, retirement and death (0.20.0, #174) ---

/**
 * The life of your people. Staff are 18 to 26 when they come in the first two
 * game years, up to 55 after (mostly young). Between `leave.from` and
 * `leave.to` a person has `leave.children` children on average: a mother is away
 * `leave.womanDays` (16 weeks, paid by the state, so not by you), a father
 * `leave.manDays` (2 weeks), told `leave.womanNotice` and `leave.manNotice` days
 * ahead. Sickness comes `sick.perYear` times a year at neutral morale, `sick.lowMorale` times
 * as often from the morale of a strike (STRIKES.below) down, `sick.older` times
 * as often from `sick.olderFrom`; a spell lasts `sick.days`, one in `sick.longOneIn` lasts `sick.longDays`.
 * They retire at `retireAt`, told `retireNotice` days ahead. The yearly chance of dying is `death`
 * from the age on the left. A temp works at TRAINING.standIn of the skill of
 * the one they replace and costs `temp.agency` times their salary.
 */
export const LIFE = {
  startAges: { min: 18, max: 26 },
  /** The oldest anyone in the pool is after `youngYears` game years. */
  laterMaxAge: 55,
  youngYears: 2,
  /** The youngest a candidate of a senior role is (0.25.1, #749): younger draws are raised to this, with a spread of `minAgeSpread` years. */
  minAge: { manager: 28, channelManager: 28, talentManager: 28 } as Partial<Record<string, number>>,
  minAgeSpread: 8,
  leave: { from: 25, to: 35, children: 1.5, womanDays: 112, manDays: 14, womanNotice: 60, manNotice: 14 },
  /** `robust` (0.25.0, #599): the share of people who never fall ill, chosen by a hash of their id. */
  sick: { perYear: 1, lowMorale: 2, older: 1.5, olderFrom: 55, days: { min: 2, max: 10 }, longOneIn: 20, longDays: { min: 30, max: 90 }, robust: 0.3, causeFrom: 1.25 },
  retireAt: 65,
  retireNotice: 60,
  death: [
    { from: 0, perYear: 0.0005 },
    { from: 40, perYear: 0.0015 },
    { from: 55, perYear: 0.005 },
  ],
  temp: { agency: 1.25 },
  /** A flex worker (0.20.2, #265): on the payroll for `salary` a month, stands in at TRAINING.standIn for anyone away but the roles in `notFor`. */
  flex: { salary: 2_500, notFor: ['host'] as readonly string[] },
  /** A host's back-up (0.21.0, #352): stands in for an ill host for up to `maxDays` days of the spell, at a cost of `morale` per day of cover. */
  backup: { maxDays: 10, morale: 1 },
  /** A host this famous (or more) who dies makes the news. */
  famousHost: 40,
};

// --- Dividends ---

/**
 * Each 1 January the owners take `payout` of the cash above a reserve of
 * `reserveMonths` of running costs (salaries, rent, license fees). Money that
 * isn't reinvested leaves the company, and the total paid is the company's score.
 */
export const DIVIDEND = { payout: 0.3, reserveMonths: 12 };

// --- Loans ---

export const LOAN = {
  /** Up to this share of company value. */
  maxShare: 0.5,
  monthlyRate: 0.01,
  terms: [24, 48],
  minAmount: 10_000,
  /** Company value counts this many months of average revenue (last 3 months). */
  revenueMonths: 6,
};

/** Company level (config/levels.ts) at which each floor above the ground floor becomes available to build on. */
export const FLOOR_LEVEL: Record<number, number> = { 2: 4, 3: 6, 4: 8, 5: 10, 6: 12 };

// --- Ratings model (prompt.md section 7) ---

export const QUALITY_WEIGHTS = { host: 0.4, production: 0.3, studio: 0.3 };
export const FAME_APPEAL = 0.5;
/** Exponent k in the share formula. */
export const SHARE_EXPONENT = 2;
/** Appeal of "doing something else / switched off". */
export const BASELINE_APPEAL = 0.3;

/**
 * A show loses this much freshness every day it airs, down to FRESHNESS_MIN.
 * After a year on the air it is just under half as fresh as it was.
 */
export const FRESHNESS_DECAY = 0.0014;
export const FRESHNESS_MIN = 0.4;

/** The monthly advice of a channel manager (0.25.0, #598): a show is called stale below `staleBelow` freshness, and a list names at most `maxListed` shows or people. */
export const CHANNEL_ADVICE = { staleBelow: 0.75, maxListed: 5 };

/**
 * The monthly report and advice of a head of Sales (0.25.0, #603): ad minutes are worth a word when more than `unsoldAbove` of them went unsold,
 * a list names at most `maxListed` items or people, and the report names the `bestSellers` best-selling items of the month.
 */
export const SALES_ADVICE = { unsoldAbove: 0.2, maxListed: 5, bestSellers: 3 };

/** What a channel manager airs in an empty slot. */
export const RERUN = { quality: 0.2, fit: 0.5 };

export const REPUTATION_RATE = 0.01;

/** Appeal bonus for shows in a channel's specialization (3+ slots of one genre group). */
export const SPECIALIZATION = { minSlots: 3, bonus: 1.1 };
/** A studio audience lifts the quality of these shows by `perBlock` for each block of audience seating in their studio, up to `maxBlocks` (0.13.0). */
export const STUDIO_AUDIENCE = { genres: ['sitcom', 'kids', 'gameShow', 'talentShow'] as readonly GenreId[], perBlock: 0.05, maxBlocks: 2 };

/**
 * Speakers on the wall of a stage (0.25.0, #625): each covers `blocksEach` blocks of audience seating, and a block that
 * no speaker covers counts for `unheard` of a block, in a studio audience and in the review of an event hall.
 */
export const SPEAKERS = { blocksEach: 2, unheard: 0.5 };

/** Host fame moves toward 100 × L / (L + FAME_HALF_LISTENERS), where L is their best show's listeners. */
export const FAME_HALF_LISTENERS = 250_000;
export const FAME_GROWTH_RATE = 0.01;
export const FAME_DECAY_RATE = 0.002;

// --- Rivals (personalities are in config/rivals.ts) ---

export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
/** Multiplies every rival show's quality; chosen when a game starts. */
export const RIVAL_DIFFICULTY: Record<Difficulty, number> = { easy: 0.6, normal: 0.7, hard: 0.75 };
/** Rival shows can get this good at most. */
export const RIVAL_QUALITY_CAP = 1.1;
export const RIVAL_START_REPUTATION = 0.3;
/** Monthly chance that a rival expands into another region. */
export const RIVAL_EXPANSION_CHANCE = 0.05;
/** Rivals don't expand before this year, so a new company has time to find its feet. */
export const RIVAL_EXPANSION_FROM_YEAR = 1971;
/** Rivals only expand where at least this many licenses are free, so the player is never locked out. */
export const RIVAL_MIN_FREE_SLOTS = 2;
/** Rival TV channels start with this reputation in a region they win. */
export const RIVAL_TV_START_REPUTATION = 0.2;

/** Rival money and rivalry (0.23.0, #409). First guesses, not tried in the game yet. */
export const RIVALRY = {
  /** What each rival starts with, and what an old save gets if it has no weekly report. */
  startMoney: { news: 150_000, cheap: 100_000, highbrow: 300_000, youth: 120_000 } as Record<Personality, number>,
  /** The share of its ad money a rival keeps each day. */
  keptShare: 0.15,
  /** A rival's money stops growing at this many times its start money. */
  ceilingTimesStart: 3,
  /** EPB lives on public money: this much a day in 1970, times rivalEraQuality. */
  grantPerDay: 400,
  /** The first year rivals can watch you, by difficulty, and then only once you have led a market. */
  fromYear: { easy: 1975, normal: 1973, hard: 1972 } as Record<Difficulty, number>,
  /** Your share of the listeners where you meet a rival (yours / yours + its) at which it starts to watch you, and to fight you. */
  watchShare: 0.3,
  fightShare: 0.5,
  /** Under this, a rival plays as it did before; at or over it, it watches you. */
  watch: 0.35,
  /** At or over this, it fights you. The target is this much at fightShare, and 1 at most. */
  fight: 0.7,
  /** Each month rivalry moves this share of the way to its target, up and down. */
  rise: 0.25,
  fall: 0.1,
  /** A rival with less than this many times its start money is short of money; with this many or more it is flush (#410). */
  shortBelow: 0.5,
  flushFrom: 2,
  /** A rival that fights you can copy your genre with a new show in your slot, or spend on its own show there for a season (#412). Both in 1970 money, times rivalEraQuality. */
  copyCost: 40_000,
  spendCost: 30_000,
  /** A show with a budget behind it is this much better for the season, up to RIVAL_QUALITY_CAP. */
  spendLift: 1.25,
  /** A rival that watches you bids and challenges with (1 + bidPush × rivalry) times its usual aggression, at auctions and renewals (#414). */
  bidPush: 0.5,
};

/**
 * Buying a rival channel's licence in one region (0.23.0, #476). The price is the region's value (the licence's list price and
 * `revenueMonths` of what the channel earns there) times a premium: base, plus `rivalry` times its rivalry, plus `purse` times its money as a share of its ceiling.
 */
export const TAKEOVER = {
  revenueMonths: 12,
  /** A licence earns much more in your hands than the rival's revenue there shows: the first sweep (#476) paid back in 0.2 years at 1, so a region's value is this many times its list price and revenue. Tuned to land in 5 to 8 years. */
  worth: 20,
  premium: { base: 1.5, rivalry: 1.0, purse: 0.5 },
  /** Your channel starts with this share of the rival's reputation there (or what it would start with, if more), and reaches this share of the region at first (a new licence starts at LICENSE_RAMP.start). */
  reputation: 0.5,
  listeners: 0.75,
  /** The test players buy when the price pays back within this many years. */
  paybackYears: 8,
};

/**
 * Buying a whole rival (0.23.0, #477). The price is what its regions are worth to you (as in TAKEOVER) plus its money, times the
 * takeover premium plus `extraPremium`: more than its regions bought one at a time.
 */
export const WHOLE_TAKEOVER = {
  extraPremium: 0.5,
  /** The test players buy when the price, less the rival's money that comes with it, pays back within this many years. */
  paybackYears: 8,
};

/**
 * A third TV channel (0.23.0, #479), for the TV licences the authority issues late. The test players open it on a licence (free or at
 * auction) when its price pays back within `paybackYears` of what a channel of licensed titles earns there. The second channel's licence
 * and its extra regions pass the same test (#485).
 */
export const THIRD_TV = {
  /**
   * A channel of licensed titles only earns this share of what the bot's weakest TV channel earns in the region. The first sweep (#479) played
   * 0.5 and the extra channels lost 30 to 45 million a game: Bot TV 2 and 3 earned 3 to 6% of what Bot TV did.
   */
  share: 0.05,
  /** What the library for another channel costs a year: titles, shelves and their upkeep. */
  library: 300_000,
  /** The test players open it when the price pays back within this many years. */
  paybackYears: 8,
};

/**
 * Transmitters (0.23.0, #478): each licence can take up to three steps, each opened by a tech. A step adds reach (a share of the region's people
 * on top of the licence's ramp) and a little appeal there. Indexed by tier, 0 to 3. No running cost until failures come.
 */
export const TRANSMITTER = {
  reach: [0, 0.1, 0.2, 0.3] as readonly number[],
  appeal: [1, 1.02, 1.04, 1.06] as readonly number[],
  /** The price of the step from tier N to N+1 (index N) at LICENSE_BASE_POPULATION people, when its tech comes out. */
  // Tuned on the growth bot (#478): the first prices (150k, 300k, 500k radio) paid back in 4.7 to 5.0 years, so they are a third dearer to land near 6.
  price: { radio: [200_000, 400_000, 650_000], tv: [520_000, 1_040_000, 1_700_000] } as Record<'radio' | 'tv', readonly number[]>,
  /** A small region pays at least this share of the step's price at LICENSE_BASE_POPULATION. */
  minShare: 0.4,
  /** A step is this much cheaper for each year after its tech's year, down to `floor` of the price. */
  ageing: { perYear: 0.04, floor: 0.5 },
  /** The test players buy when the price pays back within this many years. */
  paybackYears: 8,
};

// --- Events (the calendar is in config/events.ts) ---

export const EVENTS = {
  /**
   * Appeal of sports shows during a World Cup or the Olympics: on radio for
   * everyone, on TV for whoever holds the event's broadcast rights.
   */
  sportsAppeal: 1.5,
  /** Appeal of news shows during an election campaign. */
  electionNewsAppeal: 1.3,
  /** Ad rates during a recession. */
  recessionAdRate: 0.8,
  /** An event's TV rights go to auction this many days before it starts (for AUCTION.days days). */
  auctionLeadDays: 60,
  /** Reserve price in 1970; it rises by `reserveGrowth` a year. */
  reserve: { worldCup: 80_000, olympics: 50_000 } as Record<SportsEventKind, number>,
  reserveGrowth: 0.03,
  /** Each rival with a TV channel bids with this chance, at reserve × (1 + aggression). */
  rivalInterest: 0.7,
  aggression: { min: 0.1, max: 1.5 },
  /** A rival that wins the rights airs the event in this slot (evening), at this quality before RIVAL_DIFFICULTY and the era. */
  rivalSlot: 3,
  rivalCoverageQuality: 0.9,
};

/**
 * "Something's come up" (0.26.0, #774; the list is in config/dilemmas.ts): from company level `fromLevel`, when `gapDays` have passed since the last
 * one, a dilemma comes on a day with a chance of `chance`, unless `perYear` have come in the last 365 days. A money effect is `days` of what the
 * channels earned yesterday, at least `minDay` a day.
 */
export const DILEMMAS = {
  fromLevel: 11,
  gapDays: 120,
  chance: 0.02,
  perYear: 2,
  minDay: 1000,
};

/**
 * Breaking news (0.20.0, #21): a story that breaks on a few days a year, and at some moments of the elections and sports
 * events. A major story runs `majorDays` days and lifts every news show (the player's, the rivals' and the ones sold)
 * by `majorLift`, a minor one `minorDays` and `minorLift`. A news show with a crewed van gets `vanLift` more (scaled by
 * the crew, as the van's own lift is). The player can break in on a channel once per story, into one slot that is not a
 * news show: the slot is `breakInLift` times as appealing (`breakInVanLift` more with a crewed van in its shift), keeps
 * `adsKept` of its ads, counts as a day missed for its sponsor and, afterwards, lifts the channel's reputation.
 * A random story comes on a day with chance `chance`, at least `gapDays` after the last one.
 *
 * Since 0.25.0 (#620) a story is a race. It stays open `raceDays` days (major, minor). The player's journalists on it add `progressPerDay`
 * a day at skill 100 (`inGenreFit` times that for a beat that matches its genre); from `breakAt` the player may break it, on every
 * channel at once. A break draws `1 + (breakInLift - 1) × developed × ahead`: `developed` runs from `at80` at `breakAt` to 1 at full
 * progress, `ahead` is the share of rivals that have not run the story yet. Each rival with a news show runs it on a day drawn
 * from `rivalDays` (from the second day to the last of the race; stronger rivals sooner). A journalist on a story works at
 * `storyWork` of their skill on their own shows. The general lift of `majorLift` and `minorLift` on news shows comes only to a channel
 * that has run the story, and lasts `majorDays` or `minorDays` from that day.
 */
export const BREAKING = {
  chance: 1 / 60,
  gapDays: 20,
  majorDays: 3,
  minorDays: 2,
  majorLift: 1.4,
  minorLift: 1.15,
  vanLift: 1.25,
  breakInLift: { major: 1.3, minor: 1.1 },
  breakInVanLift: 1.15,
  adsKept: 0.6,
  reputation: { major: 0.02, minor: 0.01 },
  /** Stories are kept this many days after they end, for the paper and the wiki. */
  keepDays: 60,
  /** A drama in a World Cup or the Olympics breaks this many days after it starts. */
  sportsDramaDay: 8,
  raceDays: { major: 8, minor: 6 },
  /** The first day a rival may run a story; its last is the last day of the race. */
  rivalFirstDay: 2,
  breakAt: 0.8,
  at80: 0.6,
  progressPerDay: 0.25,
  inGenreFit: 1.5,
  storyWork: 0.5,
};

// --- The player's own events ---

export type OwnEventKind = 'concert' | 'awardShow' | 'gala' | 'charity' | 'qa' | 'symposium' | 'debate' | 'ceremony';

/**
 * Events the player stages on a channel. Cost and prestige are per region the
 * channel broadcasts in; reputation (0–1) and the host's fame (0–100) get a
 * one-off lift that fades again as they drift back to what the channel earns.
 */
/**
 * What prestige does: hosts would rather work for a company people talk about.
 * Rivals court your hosts less often, and hosts in the hiring pool ask less.
 * Both grow in proportion with prestige, to their full size at `full`.
 */
export const PRESTIGE = { full: 200, poachCut: 0.6, hostDiscount: 0.1 };

export const OWN_EVENTS: Record<OwnEventKind, { name: string; costPerRegion: number; reputation: number; fame: number; prestigePerRegion: number }> = {
  concert: { name: 'Concert', costPerRegion: 30_000, reputation: 0.05, fame: 5, prestigePerRegion: 1 },
  qa: { name: 'Q&A', costPerRegion: 30_000, reputation: 0.05, fame: 5, prestigePerRegion: 1 },
  symposium: { name: 'Symposium', costPerRegion: 60_000, reputation: 0.07, fame: 7, prestigePerRegion: 2 },
  ceremony: { name: 'Ceremony', costPerRegion: 80_000, reputation: 0.09, fame: 9, prestigePerRegion: 3 },
  gala: { name: 'Gala', costPerRegion: 100_000, reputation: 0.1, fame: 10, prestigePerRegion: 4 },
  debate: { name: 'Political debate', costPerRegion: 120_000, reputation: 0.12, fame: 12, prestigePerRegion: 5 },
  awardShow: { name: 'Award show', costPerRegion: 150_000, reputation: 0.12, fame: 12, prestigePerRegion: 6 },
  charity: { name: 'Charity event', costPerRegion: 300_000, reputation: 0.18, fame: 18, prestigePerRegion: 15 },
};

/**
 * Which events a channel can hold (0.24.0, #536), by what it specialises in (3 of its 5 slots in one group of genres) and its medium.
 * A channel that specialises in nothing holds the 'none' kinds of its medium. The specialisation counts when you plan: a schedule that
 * changes later does not stop an event that is planned.
 */
export const EVENT_KINDS: { specialization: Partial<Record<GenreGroup, OwnEventKind[]>>; none: Record<'radio' | 'tv', OwnEventKind[]> } = {
  specialization: {
    Music: ['concert', 'awardShow'],
    'News & Talk': ['qa', 'symposium', 'debate'],
    Entertainment: ['gala', 'awardShow'],
    Fiction: ['gala'],
    Factual: ['gala'],
    Sports: ['ceremony'],
  },
  none: { tv: ['concert', 'gala', 'charity'], radio: ['concert'] },
};

/**
 * An event can be broadcast on a second channel of the player's (#536): a Music channel on another TV channel, a News & Talk channel on one
 * of the other medium. The second channel pays `feePerRegion` per region of its own, and its evening slot draws `lift` times the appeal that
 * day, if a real show is on in it. That is all it gets: no reputation, fame or prestige, and no use of its events of the year.
 */
export const EVENT_BROADCAST = { feePerRegion: 5_000, lift: 1.25, slot: 3 };
/**
 * What an event costs (0.22.0, #404), per region the channel broadcasts in: the venue's rent and the catering add up to
 * the `costPerRegion` of the event. In your own event hall there is no rent, and the catering is `homeCatering` of
 * what it is outside: the hall saves the rest. The host's fee, one month of their salary, comes on top, wherever it is.
 */
export const EVENT_COSTS = { rentShare: 0.4, homeCatering: 0.6, hostMonths: 1 };

/**
 * A channel can plan `perYear` events in a calendar year (#535), from `noticeDays` days to `monthsAhead` months ahead;
 * a name is up to `nameLength` letters, a past event is kept `keepYears` years, and an e-mail a week before
 * (`warnDays`) says what would stop an event. An event can't lift reputation above the cap.
 */
// The team (0.24.0, #568): a senior, a medior and a junior marketer, put together `teamDays` before the day and busy until it. `teamShare` is what the team's
// average skill (0 to 100) does to the rewards: from `low` times the standard at skill 0 to `high` times at skill 100.
export const OWN_EVENT_LIMITS = {
  perYear: 2, noticeDays: 7, monthsAhead: 12, nameLength: 40, keepYears: 10, warnDays: 7, maxReputation: 1.5,
  teamDays: 28, team: ['senior', 'medior', 'junior'] as const, teamShare: { low: 0.8, high: 1.2 },
};

/**
 * What an event in your own hall needs (0.24.0, #538), by its seats: one bar for every `seatsPerBar` seats, one food stall for every
 * `seatsPerStall` and one working toilet on the hall's floor for every `seatsPerToilet`, rounded up. With none of it the rewards are `floor`
 * of the full ones; they rise with the share of the needs that are met. A review below `mixed` is poor, and nothing short is good.
 */
export const EVENT_NEEDS = { seatsPerBar: 20, seatsPerStall: 30, seatsPerToilet: 10, floor: 0.5, mixed: 0.5, queuePerPiece: 3 };

// --- Theme weeks (0.20.0) ---

export type ThemeWeekKind = 'hitList' | 'game' | 'special';

/**
 * A radio channel books a theme week: for seven days (Monday to Sunday) the shows it names draw `lift` times the
 * listeners, and the channel's reputation in each region goes up by `reputation`, then drifts back as usual.
 * The cost is per region, as for events. A channel gets `perYear` theme weeks a calendar year, booked up to
 * `monthsAhead` months ahead; the rivals' radio channels run as many, announced `noticeDays` ahead.
 */
export const THEME_WEEKS: Record<ThemeWeekKind, { name: string; lift: number; costPerRegion: number; reputation: number; shows: string }> = {
  hitList: { name: 'Hit list', lift: 1.25, costPerRegion: 8_000, reputation: 0.03, shows: 'Music shows' },
  game: { name: 'Listener game', lift: 1.15, costPerRegion: 12_000, reputation: 0.02, shows: 'every show' },
  special: { name: 'Event special', lift: 1.3, costPerRegion: 10_000, reputation: 0.03, shows: 'News & Talk shows in an election campaign, Sports shows in a World Cup or Olympics' },
};
export const THEME_WEEK_LIMITS = { perYear: 2, monthsAhead: 12, days: 7, noticeDays: 7 };

// --- Radio and TV awards (0.18.0) ---

/**
 * Every `everyYears` from `firstYear` the country holds a radio and TV awards
 * night: the nominations come out on the 1st of `nominationMonth`, the
 * winners on the 1st of `nightMonth`. Four awards (best show and best host,
 * of radio and of TV), with `nominees` up for each. A show's score is its
 * average audience over the weekly reports × (`qualityBase` + quality); a
 * host's is their best show's × (`fameBase` + fame / 100). On the night the
 * jury's taste multiplies each score by 1 ± up to `luck`.
 *
 * A nomination of the player's brings prestige, and the host fame; a win
 * brings more, `reputation` (0–1) in every region of the channel, and a
 * `morale` lift for whoever made it. A host who wins asks for the going rate
 * at their new fame: turned down, or left unanswered for `answerDays`, their
 * morale drops by `refusedMorale`. A rival's host gains the same fame.
 */
export const AWARDS = {
  firstYear: 1972,
  everyYears: 2,
  nominationMonth: 10,
  nightMonth: 11,
  nominees: 4,
  qualityBase: 0.5,
  fameBase: 0.5,
  luck: 0.15,
  prestige: { nomination: 5, win: 20 },
  fame: { nomination: 5, win: 15 },
  reputation: 0.05,
  morale: 15,
  answerDays: 14,
  refusedMorale: 40,
};

// --- License renewal rounds ---

export const RENEWAL = {
  /** A license runs this long, then goes back to auction. */
  termYears: 8,
  /** Licenses that exist when a game starts expire after between these many years, so they don't all come up at once. */
  firstTermYears: { min: 5, max: 8 },
  /** The holder is warned this many days ahead, and the auction runs for the last `auctionDays`. */
  warnDays: 365,
  auctionDays: 30,
  /** Reserve = this many years of what the license earns in ads (never below the list price). */
  reserveYears: 0.25,
  /** A challenger bids between these many years of what the license earns. */
  challengeYears: { min: 0.3, max: 0.7 },
  /** The holder's bid counts for this much more. */
  holderAdvantage: 0.25,
  /** A company that gives a license up, or loses one, can't buy one for that medium in that region for this long. */
  barYears: 5,
};

// --- Host poaching ---

export const POACH = {
  /** Rivals go after hosts at least this famous… */
  minFame: 35,
  /** …with this chance each month, one offer at a time. */
  monthlyChance: 0.12,
  /**
   * They offer the going rate for the host's skill and fame × a premium in this
   * range, and only bother if that beats the host's current salary by minRaise.
   */
  premium: { min: 1.2, max: 1.5 },
  minRaise: 0.05,
  /** Days the player has to match the offer. */
  answerDays: 14,
  /** A host who goes works out this many days first, presenting as before (0.14.0). */
  noticeDays: 30,
  /** A rival show's quality when it gains one of the player's hosts, and when it loses its host to the player. */
  rivalGain: 1.1,
  rivalLoss: 0.9,
  /** A poached rival host is paid the normal salary × this premium, plus this many months of it as a signing fee. */
  salaryPremium: 1.25,
  signingMonths: 12,
  /** The player can sign one rival host per this many days. */
  cooldownDays: 90,
  /** Skill range of rival hosts (from their show's quality). */
  skill: { min: 40, max: 95 },
  /** Rivals leave a host alone this many days after you matched an offer for them (0.23.0, #413). */
  restDays: 180,
  /** A rival that watches you pays this many months of the offered salary as a signing fee. */
  rivalFeeMonths: 6,
  /** A rival host this famous stays when their show is replaced at the season start. */
  starFame: 60,
  /** A rival that fights you makes an offer to a host in your hiring pool this famous (pool hosts top out near 28)… */
  poolFame: 20,
  /** …who then asks this many times their salary… */
  poolRaise: 1.15,
  /** …and signs with the rival on this day of the month if you haven't hired them (0.23.0, #415). */
  poolDay: 15,
  /** Rivals go after a manager (a channel manager, or the head of a department but Talent) whose skill is above this (0.24.0, #511). */
  managerSkill: 70,
  /** Agreeing to sign a rival host when their contract ends costs this share of the signing fee, paid at once (0.24.0, #553). */
  waitFeeShare: 0.5,
};

// --- Managers who automate (0.24.0, #511) ---

export const AUTOMATION = {
  /** A manager automates their part of the work when their skill at work is above this. */
  skillAbove: 50,
  /** The Sales manager buys nothing if it would leave less cash than this many days of running costs. */
  reserveDays: 7,
  /** What an item restocks at, until the player says otherwise: under this many units, buy this many boxes. */
  restockUnder: 25,
  restockBoxes: 1,
  /** The Marketing manager runs a campaign this many weeks: the peak week, so it ends before it wears out (0.24.0, #567). */
  campaignWeeks: 6,
  /** He starts a campaign only for a target whose promotion has faded below this, on average over its regions and audiences. */
  promotedBelow: 0.1,
  /** The most he spends a day on one campaign until the player says otherwise (the dial on the Marketing screen). */
  campaignBudget: 1_000,
  /** A campaign he proposes lapses after this many days (0.25.0, #597)… */
  proposalDays: 7,
  /** …and a target whose proposal you declined gets no new one for this many days. */
  declineDays: 28,
};

// --- Market research (0.25.0, #666) ---

export const MARKET_RESEARCH = {
  /**
   * The market research done in a week (a researcher's skill / 100 a day, so one of skill 50 does 3.5) that each level of the weekly report asks for:
   * 1 quality and audiences, 2 genres, 3 why your slots draw what they draw, 4 a forecast. Each level has the ones before it.
   */
  levels: [1.5, 3.5, 6, 9] as readonly number[],
  /** The forecast follows this share of the change since the week before. */
  trend: 0.5,
};

// --- Host contracts (0.24.0, #517 part 1, #550) ---

export const HOST_CONTRACTS = {
  /** The lengths a host can be signed for, in shows (one a day). */
  lengths: [90, 180, 365, 500] as readonly number[],
  /** The length when none is chosen: the tutorial, rival hosts, and games from before contracts. */
  defaultShows: 365,
  /** Days before the end the host asks for new terms. */
  noticeDays: 14,
  /** What a host is paid at each length, against the price of a year: a longer contract costs more. */
  lengthPay: { 90: 0.9, 180: 0.95, 365: 1, 500: 1.1 } as Record<number, number>,
  /** The raise a host asks for is drawn between nothing and this share of the higher of their pay and the going rate… */
  maxRaise: 0, // 0.1 until #577: with the grades' raises it put the sensible player under in 1972 (and a mod piece 20.8% over the record shelves)
  /** …except that this share of hosts ask for no more than they have now. */
  noRaiseChance: 0.25,
  /** A game from before contracts: every host has at least this many shows left, and at most a year. */
  migrationMinLeft: 30,
  /** Breaking a contract costs this share of the pay for the shows left (0.24.0, #551)… */
  breakShare: 0.5,
  /** …at most this many months of pay. */
  breakMaxMonths: 6,
  /** The chance a host you fire within their contract holds you to it: paid to the end, presenting nothing. Only with `noticeDays` shows or more left. */
  holdChance: 0.2,
};

// --- Milestones (the list is in config/milestones.ts) ---

export const MILESTONES = {
  /** Days on the air for "One month on the air". */
  firstMonthDays: 30,
  /** Radio listeners for "A million listeners". */
  listeners: 1_000_000,
  /** Host fame for "A household name". */
  hostFame: 80,
  /** Staff and average morale for "A great place to work". */
  happyStaff: 20,
  happyMorale: 90,
  /** Prestige for "Talk of the town". */
  prestige: 100,
  /** Dividends paid for the three dividend milestones. */
  dividends: [1_000_000, 10_000_000, 100_000_000] as const,
  // --- Added in 0.24.0 (#520) ---
  /** TV viewers for "A million viewers"; listeners and viewers together for the two and three million. */
  viewers: 1_000_000,
  audience: [2_000_000, 3_000_000] as const,
  /** Units of merchandise sold, for the six merchandise milestones. */
  merch: [1_000, 5_000, 25_000, 150_000, 500_000, 2_000_000] as const,
  /** Mediors, seniors, and the two sizes of "mediors or seniors". */
  grades: { few: 5, many: 25, most: 50 },
  /** The show contract that is the longest (HOST_CONTRACTS.lengths), and the fewest hosts for "every host on it". */
  longContract: 500,
  longContractHosts: 3,
  /** Average morale and the staff it takes, for "good spirits" and "high spirits" (the 90 is `happyMorale`). */
  morale: [{ staff: 10, morale: 70 }, { staff: 20, morale: 80 }] as const,
  /** Events held, and lawsuits settled. */
  events: [5, 10, 25] as const,
  lawsuits: [1, 5, 25] as const,
  /** What the company is worth (`companyValue`). */
  value: [5_000_000, 10_000_000, 25_000_000, 50_000_000, 100_000_000] as const,
  /**
   * What Uncle Tabby sends for a level (XP.levelPay) is multiplied by this. Hard got 0.5 when the gift was €20,000 a
   * level; at €5,000 (#432) half was too little to get through the second year, so hard gets the full gift (#474).
   */
  rewardScale: { easy: 1.5, normal: 1, hard: 1 } as Record<Difficulty, number>,
};

// --- Company levels (0.20.0; the levels are in config/levels.ts) ---

export const COMPANY_XP = {
  /** Company XP in total at which levels 1 to 10 are reached (index 0 is level 1). */
  totals: [30, 40, 70, 110, 140, 250, 350, 550, 1000, 1400] as readonly number[],
  /** Past level 10 each step is this much bigger than the one before. Levels 8 to 10 and this were slowed in 0.24.0 (#520): the new milestones add XP, and a game should reach level 11 around 1978 and level 13 around 1985. */
  growth: 1.15,
  // #577: level 5 comes at 140 XP (it was 170) and level 8 at 550 (700 after #520, 480 before), so Uncle Tabby's €25,000 and €40,000 come earlier in a small station's years.
  /** XP for a month that ends in the black (after the first profit, which is a milestone of its own). */
  blackMonth: 5,
  /** XP for each award the company wins. */
  award: 20,
  /** One XP for each this much paid out in dividends. */
  perDividend: 100_000,
  /** What Uncle Tabby sends for reaching a level is this times the level, on normal. Levels 1 to 7 come in the first year, so the first three years' gifts stay near the starting money (#432). */
  levelPay: 5_000,
};

// --- Level crossings (0.21.0, #288) ---

/**
 * Where a road crosses a railway on the ground (src/office/levelCrossing.ts): its barrier closes `before` seconds before the front of the
 * train reaches the crossing and opens `after` seconds after its tail has left it. Vehicles and people wait at the barrier until it opens.
 */
export const RAILWAY = { closed: { before: 6, after: 2 } };

// --- History ---

export const MAX_HEADLINES = 12;
/** The e-mails the inbox keeps (0.17.0): the newest, which is years of play. */
export const MAX_MESSAGES = 300;
/** The notices the inbox keeps (#783), apart from the e-mails, so they cannot push an e-mail out. */
export const MAX_NOTICES = 100;
/** The lines on the to-do list in the inbox (#500), and the letters in each. */
export const MAX_TODOS = 50;
export const TODO_LENGTH = 120;
export const MAX_WEEKLY_REPORTS = 12;
