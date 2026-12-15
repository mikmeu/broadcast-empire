// The tutorial's logic: which of Penny Cash's lines (config/guide.ts) is due.
//
// A step is done when the game says so, not when a button in the tutorial was
// pressed, so the player can do things in their own order and Penny picks up
// wherever the company stands. Hints wait until her steps are finished, except
// the one about being in the red. Her chapter on television carries on after
// any hint that cuts into it.

import type { Feature } from '../config/unlocks';
import { isUnlocked, tvChannelsOnAir } from './unlocks';
import { takeoversForSale, takeoverPrice } from './takeovers';
import { transmitterBlocker, transmitterPrice } from './transmitters';
import { unsafeHost } from './conduct';
import { contractsToRenew } from './hostContracts';
import { demandsOf, unmetDemands } from './demands';
import { hasRushNews, helicopterBlocker } from './helicopter';
import { daysLeft, playerDeals } from './filmStudios';
import { playerSeasons, seasonDaysLeft } from './productions';
import { ACTIVE_REGIONS, FILM_STUDIOS, MAX_PLAYER_CHANNELS, NEWS_VAN, PARTY, PRODUCTION, RECORDS, RIVALRY, WEATHER } from '../config/balance';
import { HINTS, OFFER, STEPS, TV_STEPS, WELCOME, type Line } from '../config/guide';
import { SLOTS } from '../config/world';
import { AD_LAW_NEWS_DAY } from './adMinutes';
import { toCalendarDate } from './calendar';
import { hasPostRoom, hasServerRack, libraryCapacity, libraryUsed } from './content';
import { dividendDue, dividendReserve, runningResult } from './economy';
import { isNewsGenre, storiesRunning } from './breakingNews';
import { electionOn, eventRightsHolder, recessionIn, sportsEventOn } from './events';
import { freeLicenses, licensePrice, playerLicensePrice } from './licenses';
import { sortBlocker, titlesToSort } from './deliveries';
import { buildingOf, employeesWithDesk, isFurnished, isManager, isStudioReady, needsDesk, wearsOut } from './office';
import { getGenre, hasFormat, hasSwappableSegments } from '../config/genres';
import { channelOffAirReason, channelRegions, isMusicStation, talksOnly } from './broadcast';
import { eventHosts, firstEventDay, isOutside, ownEventBlocker, ownEventCost } from './ownEvents';
import { titleSupply, TITLES_LOW_DAYS } from './insight';
import { canSupply, CAN_LOW_DAYS } from './recording';
import { partyHeldThisYear, partyRooms } from './party';
import { averageMorale, canteenCoverage, guardCapacity, targets } from './upkeep';
import { PLAYER, type GameState, type Role } from './state';
import { ANTENNA_CABLE_PROBLEM, SERVER_PROBLEM, cablePlan, cablesToDraw, headquartersMissing, isDrawn, licensedChannels, masterControlProblem, masterControlRoom, studioConnected } from './control';
import { serversRequired, unservedPcs } from './servers';
import { notWorking } from './teams';
import { vanBlocker } from './newsVans';
import { takesVotes, votingOpen } from './calls';

/** What Penny's opening asks for: a host for each of five shows, and producers who make two shows each. */
export const GUIDE_TEAM = { hosts: 5, production: 3 };

const count = (state: GameState, role: Role) => state.employees.filter((e) => e.role === role).length;
/** The first team that needs desks: the managers and the people in production. Whoever is hired later gets a desk in a step of their own. */
const deskWorkers = (state: GameState) => state.employees.filter((e) => needsDesk(e.role) && (e.role === 'production' || isManager(e.role)) && !notWorking(state, e));
const desked = (state: GameState) => deskWorkers(state).filter((e) => employeesWithDesk(state).has(e.id)).length;
/** Whether someone in a job is hired and has a desk to work at. */
const atDesk = (state: GameState, role: Role) => state.employees.some((e) => e.role === role && employeesWithDesk(state).has(e.id));
/** The most slots any channel has filled. */
const slotsFilled = (state: GameState) => Math.max(0, ...state.channels.map((c) => c.schedule.filter(Boolean).length));
const seen = (state: GameState, id: string) => state.guide.seen.includes(id);

/** When each step counts as done. A step without an entry is only talk: it is done once the player has answered it. */
const DONE: Record<string, (state: GameState) => boolean> = {
  // The company itself comes first (0.16.0): nothing goes on the air without the CEO's office and the reception desk.
  'ceo-office': (s) => !headquartersMissing(s).includes('ceoOffice'),
  // Every channel goes out through a master control room (0.16.0), and a technician works its desk.
  mcr: (s) => masterControlRoom(s) !== undefined,
  // The first cables (0.24.0, #516): a radio studio connected to master control, and master control to the antenna.
  cables: (s) => {
    const mcr = masterControlRoom(s);
    return mcr !== undefined && isDrawn(s, `mcr:${mcr.roomId}`, 'antenna') && s.rooms.some((r) => r.type === 'radioStudio' && studioConnected(s, r));
  },
  'technician-hire': (s) => count(s, 'technician') > 0,
  reception: (s) => !headquartersMissing(s).includes('receptionDesk'),
  studio: (s) => s.rooms.some((r) => r.type === 'radioStudio'),
  equipment: (s) => s.rooms.some((r) => r.type === 'radioStudio' && isStudioReady(s, r)),
  office: (s) => s.rooms.some((r) => r.type === 'office'),
  management: (s) => s.rooms.some((r) => r.type === 'managementOffice' && isFurnished(r)),
  manager: (s) => count(s, 'channelManager') > 0,
  hosts: (s) => count(s, 'host') >= GUIDE_TEAM.hosts,
  production: (s) => count(s, 'production') >= GUIDE_TEAM.production,
  desks: (s) => deskWorkers(s).length > 0 && desked(s) === deskWorkers(s).length,
  // The records for the music (0.18.0): the library they stand in, with a shelf for each of the two collections of the first shows.
  'music-post': (s) => hasPostRoom(s) || hasServerRack(s),
  'music-library': (s) => s.rooms.some((r) => r.type === 'library' && isFurnished(r)) && libraryCapacity(s) >= 2 * RECORDS.libraryUnits,
  'music-records': (s) => s.records.includes('top40') && s.records.includes('rock'),
  channel: (s) => s.channels.length > 0,
  'in-charge': (s) => s.channels.some((c) => c.managerId !== null),
  license: (s) => s.licenses.length > 0,
  // Five shows first, then the schedule: a show is made before there is a slot to talk about.
  show: (s) => s.shows.length > 0,
  'full-day': (s) => s.shows.length >= SLOTS.length,
  schedule: (s) => slotsFilled(s) === SLOTS.length,
  cleaner: (s) => count(s, 'cleaner') > 0,
  play: (s) => s.day > 0,
  'first-month': (s) => s.monthlyReports.length > 0,
  // A month that paid its own way, as the monthly report counts it: the running result, without what was
  // bought once. It is also what opens Sales, which the next step needs. A January that did so is a step done.
  black: (s) => earning(s) && isUnlocked(s, 'sales'),
  sales: (s) => atDesk(s, 'sales'),
  // The first contract opens Marketing, which the next step needs.
  sponsor: (s) => (s.contracts.length > 0 || s.milestones.some((m) => m.id === 'firstSponsor')) && isUnlocked(s, 'marketing'),
  marketing: (s) => atDesk(s, 'marketing'),
  campaign: (s) => s.campaigns.length > 0 || Object.keys(s.promotion).length > 0,
  // Television, the small way (TV_STEPS).
  'tv-channel': (s) => tvChannel(s) !== undefined,
  'tv-manager': (s) => {
    const managerId = tvChannel(s)?.managerId;
    return managerId != null && employeesWithDesk(s).has(managerId);
  },
  'tv-license': (s) => s.licenses.some((l) => l.channelId === tvChannel(s)?.id),
  'tv-post': (s) => hasPostRoom(s) || hasServerRack(s),
  // With room on the shelves: the records of the music shows (0.18.0) may have taken them all.
  'tv-library': (s) => s.rooms.some((r) => r.type === 'library' && isFurnished(r)) && libraryCapacity(s) > libraryUsed(s),
  'tv-titles': (s) => seriesEpisodes(s) >= TV_EPISODES || tvOnAir(s),
  'tv-show': (s) => tvOnAir(s),
};

/** The player's first TV channel, if there is one. */
const tvChannel = (state: GameState) => state.channels.find((c) => c.medium === 'tv');
/** Whether that channel has a program on its schedule. */
const tvOnAir = (state: GameState) => tvChannel(state)?.schedule.some(Boolean) ?? false;
/** Episodes of series in the library that can still be aired, and the new episodes of a season on its way (0.25.0, #693). */
const seriesEpisodes = (state: GameState) =>
  [...state.library, ...state.merch.deliveries.titles.flatMap((l) => l.titles)].filter((t) => t.genre === 'series').reduce((sum, t) => sum + t.airingsLeft + (t.newEpisodes ?? 0), 0);
/** What Penny has the player buy before a first evening of television: about three weeks of series. */
export const TV_EPISODES = 20;

/**
 * Where the chapter on television stands: the first of its steps not done, or -1 once they all are. A TV channel
 * that is on the air has what the chapter is for, so only her last word is left; that is also where a chapter
 * started again from the Settings goes for a company that has one.
 */
function tvStep(state: GameState): number {
  const last = TV_STEPS.length - 1;
  if (tvOnAir(state)) return stepDone(state, TV_STEPS[last]!.id) ? -1 : last;
  return TV_STEPS.findIndex((line) => !stepDone(state, line.id));
}

/** How far along a step with a count is, for the steps that have one. */
const PROGRESS: Record<string, (state: GameState) => { have: number; need: number; of: string }> = {
  hosts: (s) => ({ have: count(s, 'host'), need: GUIDE_TEAM.hosts, of: 'hosts hired' }),
  production: (s) => ({ have: count(s, 'production'), need: GUIDE_TEAM.production, of: 'producers hired' }),
  desks: (s) => ({ have: desked(s), need: deskWorkers(s).length, of: 'desk workers have a desk' }),
  'full-day': (s) => ({ have: s.shows.length, need: SLOTS.length, of: 'shows made' }),
  schedule: (s) => ({ have: slotsFilled(s), need: SLOTS.length, of: 'slots filled' }),
  'tv-titles': (s) => ({ have: seriesEpisodes(s), need: TV_EPISODES, of: 'episodes of series bought' }),
};

export const stepDone = (state: GameState, id: string) => (DONE[id] ? DONE[id](state) : seen(state, id));

/** Whether Penny's first weeks are behind the player: from then on she only drops hints. */
export const guideFinished = (state: GameState) => seen(state, STEPS[STEPS.length - 1]!.id);

/** A month in which the company paid its own way: the point of the first weeks. Furniture, a license and the like are left out, as on the monthly report. */
function earning(state: GameState): boolean {
  return state.monthlyReports.some((r) => runningResult(r) > 0);
}
const year = (state: GameState) => toCalendarDate(state.day).year;
/** Cash the company could spend without touching its reserve: a year of running costs. */
const spare = (state: GameState) => state.money - dividendReserve(state);

/** A region the player's first channel doesn't broadcast in yet, that still has a license for sale, cheapest first. */
function nextRegion(state: GameState) {
  const channel = state.channels[0];
  if (!channel) return undefined;
  const covered = new Set(state.licenses.filter((l) => l.channelId === channel.id).map((l) => l.regionId));
  return ACTIVE_REGIONS.filter((r) => !covered.has(r) && freeLicenses(state, channel.medium, r) > 0)
    .map((r) => playerLicensePrice(state, channel.medium, r))
    .sort((a, b) => a - b)[0];
}

/** How steady the company is before Penny offers television: this many monthly reports, the last few of them in the black. */
export const TV_OFFER = { reports: 6, black: 3 };
/** Whether the company has paid its way for a while, as `TV_OFFER` counts it. */
const steady = (state: GameState) =>
  state.monthlyReports.length >= TV_OFFER.reports && state.monthlyReports.slice(-TV_OFFER.black).every((r) => runningResult(r) > 0);

/** Cash to have left after a purchase Penny suggests. */
const CUSHION = 30_000;
/**
 * What television costs to start the small way, on top of its cheapest license: a library, a desk, and a few months
 * of series and the license fee while the channel gets known, when it earns little more than it costs.
 */
const TV_START = 100_000;
/** What a second radio station costs to start, on top of its license: a talk studio, a desk, and a few months of its people. */
const TALK_START = 40_000;

/** Days between two hints, so a company that qualifies for several hears them one at a time. */
export const HINT_PAUSE = 7;
/** Hints about something with a deadline, or that is costing money now: these don't wait their turn. */
const URGENT = ['red', 'bailout', 'maintenance', 'auction', 'renewal', 'poaching', 'notice', 'bore-out', 'rights', 'titles-low', 'strike', 'master-control', 'cable-loose', 'awards', 'lawsuit', 'contract-case', 'unsafe-host', 'host-contract', 'regulator', 'ad-law', 'studio-ending', 'season-ending', 'studio-clerk'];
/**
 * Urgent hints that the TV channel itself sets off: a license or rights auction for the new medium, and titles
 * running low while she says to keep the library stocked. These wait until the chapter on television is done.
 */
const TV_WAITS = ['auction', 'rights', 'titles-low'];

/** Hints that also break into the first weeks, the most pressing first: the uncle's rescue, then being in the red. */
const INTERRUPTS = ['bailout', 'red'];

/** What has to be open before a hint makes sense: Penny never points at a window with a lock on it. */
export const HINT_NEEDS: Record<string, Feature> = {
  'second-region': 'regions',
  research: 'research',
  auction: 'regions',
  rights: 'content',
  'studio-ending': 'content',
  'season-ending': 'content',
  'studio-clerk': 'content',
  'sports-rights': 'content',
  'own-event': 'events',
  'event-hall': 'events',
};

/** When each hint is due. Each is said once. */
export const DUE: Record<string, (state: GameState) => boolean> = {
  red: (s) => s.negativeMonths > 0 || s.money < 0,
  bailout: (s) => s.bailedOut,
  // A news or talk show is not revamped but gets a segment swapped (0.25.0, #717).
  stale: (s) => s.shows.some((show) => show.freshness < 0.8 && !hasFormat(show.genre) && !hasSwappableSegments(show.genre)),
  'stale-format': (s) => s.shows.some((show) => show.freshness < 0.8 && hasFormat(show.genre)),
  // A news or talk show that is going stale gets a segment swapped (0.25.0, #718).
  'stale-segments': (s) => s.shows.some((show) => show.freshness < 0.8 && hasSwappableSegments(show.genre)),
  // An election or a sports event is on, and a news or talk show of yours has no segment it would lift (0.25.0, #718). A sports event on TV counts only with the rights.
  'event-segments': (s) => {
    const sports = sportsEventOn(s.day);
    const election = electionOn(s);
    return s.shows.some((show) => {
      if (!hasSwappableSegments(show.genre) || !show.segments) return false;
      const covers = (genre: string) => show.segments!.some((g) => g.genre === genre);
      const sportsLifts = sports !== null && (getGenre(show.genre).medium === 'radio' || eventRightsHolder(s, sports) === PLAYER);
      return (election && !covers('politics')) || (sportsLifts && !covers('sports'));
    });
  },
  'titles-low': (s) => titleSupply(s).some((x) => x.perDay > 0 && x.left > 0 && x.days <= TITLES_LOW_DAYS),
  'canned-low': (s) => canSupply(s).some((x) => x.airsPerWeek > 0 && x.days <= CAN_LOW_DAYS),
  'stale-titles': (s) =>
    (s.lastDay?.channels ?? []).some((c) => c.isPlayer && c.slots.some((slot) => (s.library.find((t) => t.id === slot.titleId)?.freshness ?? 1) < 0.5)),
  // A contract with a film studio has a month or less to run (0.25.0, #684).
  'studio-ending': (s) => playerDeals(s).some((d) => daysLeft(s, d) <= FILM_STUDIOS.warnDays),
  // A season of one of your series has a month or less to run (0.25.0, #694).
  'season-ending': (s) => playerSeasons(s).some((d) => seasonDaysLeft(s, d) <= PRODUCTION.warnDays),
  // Titles of a film studio wait in the post room and nobody sorts them (0.25.0, #685).
  'studio-clerk': (s) => titlesToSort(s) > 0 && sortBlocker(s, employeesWithDesk(s)) !== null,
  audiences: (s) => guideFinished(s) && s.monthlyReports.length >= 4 && earning(s),
  'second-region': (s) => {
    const price = nextRegion(s);
    return earning(s) && price !== undefined && s.money >= price + CUSHION;
  },
  'talk-station': (s) => {
    const price = Math.min(...ACTIVE_REGIONS.filter((r) => freeLicenses(s, 'radio', r) > 0).map((r) => playerLicensePrice(s, 'radio', r)));
    return earning(s) && s.channels.length === 1 && s.channels[0]!.medium === 'radio' && s.money >= price + TALK_START;
  },
  technician: (s) => count(s, 'technician') === 0 && s.rooms.some((r) => r.furniture.some((f) => wearsOut(f.type) && f.condition < 70)),
  'master-control': (s) => !inTvChapter(s) && s.channels.some((c) => { const problem = masterControlProblem(s, c); return problem !== null && problem !== ANTENNA_CABLE_PROBLEM && problem !== SERVER_PROBLEM; }),
  // New equipment starts unconnected (0.24.0, #516): once a show has gone out, a cable left to draw is worth a word.
  'cable-loose': (s) => cablesToDraw(s) > 0 && s.shows.some((show) => (show.episodesAired ?? 0) > 0),
  // A mixer or radio studio that master control and every switch board are too far from (0.25.0, #631).
  switchboard: (s) => cablePlan(s).far.some((u) => !u.owner.startsWith('servers:')),
  // A channel or a PC with no server, once the time to put one in is over (0.25.0, #634).
  servers: (s) => serversRequired(s) && (licensedChannels(s).some((c) => masterControlProblem(s, c) === SERVER_PROBLEM) || unservedPcs(s).size > 0),
  // The insurer has paid for a stolen piece (0.25.0, #609).
  robbery: (s) => s.ledger.insurance > 0 || s.monthlyReports.some((r) => (r.insurance ?? 0) > 0),
  maintenance: (s) => count(s, 'maintenance') === 0 && s.rooms.some((r) => r.issue),
  canteen: (s) => s.employees.length >= 10 && !s.rooms.some((r) => r.type === 'canteen') && s.money >= CUSHION * 2,
  cook: (s) => s.employees.length >= 15 && count(s, 'cook') === 0 && canteenCoverage(s) > 0 && s.money >= CUSHION * 2,
  // A tired staff, a room for a party and none thrown this year (0.25.0, #615).
  demands: (s) => s.employees.some((e) => e.role !== 'host' && unmetDemands(s, e) > 0),
  // A host who wants a dressing room of their own and has none (0.25.0, #672).
  'dressing-room': (s) => s.employees.some((e) => demandsOf(s, e).some((d) => d.kind === 'room' && !d.met)),
  party: (s) => s.employees.length > 0 && averageMorale(s) < PARTY.hintBelow && !partyHeldThisYear(s) && partyRooms(s).length > 0,
  strike: (s) => Object.values(s.unrest).some((unrest) => unrest?.warnedOn != null || unrest?.strikeUntil != null),
  research: (s) => count(s, 'researcher') === 0 && s.monthlyReports.length >= 4 && s.money >= CUSHION * 2,
  television: (s) => {
    // The cheapest TV license that can be bought today; in some regions there is none for years.
    const price = Math.min(...ACTIVE_REGIONS.filter((r) => freeLicenses(s, 'tv', r) > 0).map((r) => licensePrice('tv', r, s)));
    return steady(s) && !s.channels.some((c) => c.medium === 'tv') && s.money >= price + TV_START;
  },
  auction: (s) => s.auctions.some((a) => a.holder === null && s.channels.some((c) => c.medium === a.medium)),
  renewal: (s) => s.auctions.some((a) => a.holder?.ownerId === PLAYER),
  // Penny's lines say "hosts", so a rival's offer for a manager (0.24.0, #511) does not set them off.
  poaching: (s) => s.poachOffers.some((o) => s.employees.find((e) => e.id === o.hostId)?.role === 'host'),
  notice: (s) => s.employees.some((e) => e.leaving && e.role === 'host'),
  'bore-out': (s) => s.employees.some((e) => e.quitting),
  away: (s) => s.employees.some((e) => e.away),
  writers: (s) =>
    count(s, 'writer') === 0 &&
    (s.rooms.some((r) => r.type === 'tvSitcomStudio' || r.type === 'tvSoapStudio' || r.type === 'tvRealityStudio') || s.shows.some((show) => getGenre(show.genre).writers?.lead)),
  event: (s) => sportsEventOn(s.day) !== null || electionOn(s) || recessionIn(year(s)) !== undefined,
  rights: (s) => s.rightsAuctions.length > 0 && s.channels.some((c) => c.medium === 'tv'),
  'sports-rights': (s) => s.shows.some((show) => talksOnly(s, getGenre(show.genre))),
  streaming: (s) => s.techs.includes('streaming') && s.channels.some((c) => c.medium === 'tv') && !s.streaming,
  'own-event': (s) =>
    s.channels.some((c) => {
      const host = eventHosts(s, c)[0]?.id ?? null;
      return !ownEventBlocker(s, c, 'concert', 'small', host, firstEventDay(s)) && spare(s) >= ownEventCost(s, c, 'concert', 'small', host).total;
    }),
  // An event was held outside, and there is no hall to hold the next at home (0.22.0, #404).
  'event-hall': (s) => !s.rooms.some((r) => r.type === 'eventHall') && s.ownEvents.some((e) => e.status === 'held' && isOutside(e.venue)),
  // Talent shows are researched and no event hall has a jury table (0.23.0, #405).
  'talent-show': (s) => s.techs.includes('talentShowFormat') && !s.rooms.some((r) => r.type === 'eventHall' && r.furniture.some((f) => f.type === 'juryTable')),
  'theme-week': (s) => s.monthlyReports.length >= 12 && s.channels.some((c) => c.medium === 'radio' && channelOffAirReason(s, c) === null) && !s.themeWeeks.some((w) => w.startDay + 7 > s.day),
  'news-van': (s) => s.vans.length === 0 && vanBlocker(s) === null && s.candidates.some((c) => c.role === 'reporter') && s.channels.some((c) => c.schedule.some((id) => (NEWS_VAN.newsGenres as readonly string[]).includes(s.shows.find((x) => x.id === id)?.genre ?? ''))),
  'weather-studio': (s) => isUnlocked(s, 'weather') && !s.rooms.some((r) => r.type === 'weatherStudio') && s.channels.some((c) => c.schedule.some((id) => (WEATHER.newsGenres as readonly string[]).includes(s.shows.find((x) => x.id === id)?.genre ?? ''))),
  // A music station has an audio engineer and the company has no live room (0.25.0, #614).
  'live-room': (s) => !s.rooms.some((r) => r.type === 'liveRoom') && s.channels.some((c) => isMusicStation(s, c) && !!c.engineerId && s.employees.some((e) => e.id === c.engineerId && e.role === 'engineer')),
  'traffic-helicopter': (s) => helicopterBlocker(s) === null && hasRushNews(s),
  breaking: (s) => s.channels.length > 0 && storiesRunning(s).length > 0,
  // A senior journalist and a news show (0.25.0, #703).
  investigation: (s) => s.employees.some((e) => e.role === 'journalist' && e.seniority === 'senior') && s.shows.some((show) => isNewsGenre(getGenre(show.genre))),
  awards: (s) => s.awards.nominations?.some((n) => n.ownerId === PLAYER) ?? false,
  security: (s) => targets(s).length > 0 && guardCapacity(s, employeesWithDesk(s)) === 0,
  calls: (s) => votingOpen(s) && s.channels.some((c) => c.schedule.some((id) => takesVotes(s.shows.find((x) => x.id === id)?.genre ?? ''))),
  lawsuit: (s) => s.lawsuits.some((l) => l.source !== 'contract'),
  'contract-case': (s) => s.lawsuits.some((l) => l.source === 'contract') || s.contractClaims.length > 0,
  'unsafe-host': (s) => unsafeHost(s) !== undefined,
  'host-contract': (s) => contractsToRenew(s).length > 0,
  regulator: (s) => s.complaints.length > 0,
  'ad-minutes': (s) => s.channels.length > 0 && s.monthlyReports.length >= 2,
  'ad-law': (s) => s.channels.length > 0 && s.day >= AD_LAW_NEWS_DAY,
  // A week with a fifth of a channel's ad minutes unsold (0.21.0, #363).
  'unsold-airtime': (s) => guideFinished(s) && (s.weeklyReports[s.weeklyReports.length - 1]?.channels ?? []).some((c) => c.isPlayer && (c.unsold ?? 0) >= 0.2),
  'social-media': (s) => s.techs.includes('socialMedia') && s.employees.some((e) => e.role === 'marketing'),
  dividend: (s) => toCalendarDate(s.day).month === 12 && dividendDue(s) > 0,
  'second-floor': (s) => s.floorsUnlocked > 1,
  'top-floor': (s) => s.floorsUnlocked > 2 && s.floorsUnlocked >= buildingOf(s).floors,
  places: (s) => s.rooms.filter((r) => r.type === 'office').length > 1,
  // Still one channel in one region after six monthly reports: on any difficulty (0.23.0, #431).
  'one-station': (s) => guideFinished(s) && s.monthlyReports.length >= 6 && s.channels.length === 1 && channelRegions(s, s.channels[0]!.id).length <= 1,
  // A rival has started to watch you (0.23.0, #410).
  rivalry: (s) => s.rivals.some((r) => r.rivalry >= RIVALRY.watch),
  // A rival has a region for sale and the company has the price over the dividend reserve (0.23.0, #476).
  takeovers: (s) => takeoversForSale(s).some(({ rival, channel, regionId }) => s.money - dividendReserve(s) >= takeoverPrice(s, rival, channel, regionId)),
  // Transmitters are open, tier 1 is researched and a licence's next step is within reach of the cash over the dividend reserve (0.23.0, #478).
  // A third TV channel is open, two are on air and a TV licence is free or at auction (0.23.0, #479).
  'third-tv': (s) => isUnlocked(s, 'thirdTvChannel') && tvChannelsOnAir(s) === 2 && s.channels.length < MAX_PLAYER_CHANNELS && ACTIVE_REGIONS.some((r) => freeLicenses(s, 'tv', r) > 0 || s.auctions.some((a) => !a.holder && a.medium === 'tv' && a.regionId === r)),
  transmitters: (s) => isUnlocked(s, 'transmitters') && s.techs.includes('solidStateTransmitters') && s.licenses.some((l) => transmitterBlocker(s, l.id) === null && s.money - dividendReserve(s) >= transmitterPrice(s, l)),
};

/** What the tutorial has to say right now, if anything. */
export type GuideView =
  | { kind: 'welcome'; line: Line; page: number; pages: number }
  | { kind: 'offer'; line: Line }
  | { kind: 'step'; line: Line; index: number; total: number; progress?: { have: number; need: number; of: string }; /** The name of what she walks through, for the steps that come after the first weeks. */ chapter?: string }
  | { kind: 'hint'; line: Line; /** The chapter she goes back to after this hint, and its step. */ resumes?: { chapter: string; index: number; total: number } };

export function guideView(state: GameState): GuideView | null {
  const { stage } = state.guide;
  if (stage === 'off') return null;
  if (stage === 'welcome') {
    const page = WELCOME.findIndex((line) => !seen(state, line.id));
    if (page >= 0) return { kind: 'welcome', line: WELCOME[page]!, page, pages: WELCOME.length };
  }
  if (stage === 'welcome' || stage === 'offer') return { kind: 'offer', line: OFFER };

  // Money trouble comes before everything else: it can't wait for the first weeks to be over.
  const trouble = INTERRUPTS.flatMap((id) => HINTS.filter((line) => line.id === id)).find((line) => !seen(state, line.id) && DUE[line.id]!(state));
  if (trouble) return cutIn(state, trouble);

  if (!guideFinished(state)) {
    const index = STEPS.findIndex((line) => !stepDone(state, line.id));
    if (index < 0) return null;
    const line = STEPS[index]!;
    return { kind: 'step', line, index, total: STEPS.length, progress: PROGRESS[line.id]?.(state) };
  }
  const quiet = state.day < state.guide.quiet;
  const open = (id: string) => HINT_NEEDS[id] === undefined || isUnlocked(state, HINT_NEEDS[id]);
  const due = (line: Line) => !seen(state, line.id) && open(line.id) && DUE[line.id]?.(state);
  // What has a deadline comes first, also while she is walking the player through television; but what the TV
  // channel itself sets off waits until she is done with it.
  const chapter = inTvChapter(state);
  const urgent = HINTS.find((line) => URGENT.includes(line.id) && !(chapter && TV_WAITS.includes(line.id)) && due(line));
  if (urgent) return cutIn(state, urgent);
  if (chapter) {
    const index = tvStep(state);
    const line = TV_STEPS[index]!;
    return { kind: 'step', line, index, total: TV_STEPS.length, progress: PROGRESS[line.id]?.(state), chapter: 'television' };
  }
  const hint = quiet ? undefined : HINTS.find(due);
  return hint ? { kind: 'hint', line: hint } : null;
}

/** A hint, with the step of the chapter on television she goes back to after it, if she is walking the player through it. */
function cutIn(state: GameState, line: Line): GuideView {
  if (!inTvChapter(state)) return { kind: 'hint', line };
  return { kind: 'hint', line, resumes: { chapter: 'television', index: tvStep(state), total: TV_STEPS.length } };
}

/** What marks an offer of Penny's as turned down: the id of the hint that made it, with this after it. */
const LATER = '-later';

/** Whether Penny is walking the player through television: they said yes to her hint, and its steps are not all done. */
export const inTvChapter = (state: GameState) => seen(state, 'television') && !seen(state, `television${LATER}`) && tvStep(state) >= 0;

/** Whether the Settings can start the chapter on television: not during Penny's first weeks, nor while she is in the chapter already. */
export const canStartTvChapter = (state: GameState) => state.guide.stage === 'off' || (state.guide.stage === 'on' && guideFinished(state) && !inTvChapter(state));

// --- What the player answers ---

function change(state: GameState, fn: (guide: GameState['guide']) => void): GameState {
  const guide = structuredClone(state.guide);
  fn(guide);
  return { ...state, guide };
}

const remember = (guide: GameState['guide'], id: string) => {
  if (!guide.seen.includes(id)) guide.seen.push(id);
};

/** Takes away a line that is only talk: a page of the welcome, the last step, or a hint. */
export function acknowledge(state: GameState, id: string): GameState {
  return change(state, (guide) => {
    remember(guide, id);
    if (guide.stage === 'on') guide.quiet = state.day + HINT_PAUSE;
    if (guide.stage === 'welcome' && WELCOME.every((line) => guide.seen.includes(line.id))) guide.stage = 'offer';
  });
}

/** Says no to an offer of Penny's to walk the player through something: the hint is taken away and its steps never start. */
export function postpone(state: GameState, id: string): GameState {
  return change(acknowledge(state, id), (guide) => remember(guide, `${id}${LATER}`));
}

/** Goes from Uncle Tabby's welcome straight to Penny's question. */
export function skipWelcome(state: GameState): GameState {
  return change(state, (guide) => {
    if (guide.stage === 'welcome') guide.stage = 'offer';
  });
}

/**
 * Starts the chapter on television again, from the Settings: after “Not now”, after it was done, or with Penny sent
 * away; she is called back in. Steps the game counts as done are skipped. A player who sent her away during her
 * first weeks has been playing without her, so those count as behind them.
 */
export function startTvChapter(state: GameState): GameState {
  if (!canStartTvChapter(state)) return state;
  return change(state, (guide) => {
    guide.seen = guide.seen.filter((id) => id !== `television${LATER}` && id !== TV_STEPS[TV_STEPS.length - 1]!.id);
    remember(guide, 'television');
    remember(guide, STEPS[STEPS.length - 1]!.id);
    guide.stage = 'on';
  });
}

/** Calls Penny in or sends her away: the answer to her offer, and the switch in the Settings. */
export function setGuide(state: GameState, on: boolean): GameState {
  return change(state, (guide) => {
    guide.stage = on ? 'on' : 'off';
  });
}
