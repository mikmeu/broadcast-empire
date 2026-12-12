// The ratings model (prompt.md section 7).

import {
  ACTIVE_REGIONS,
  BASELINE_APPEAL,
  BREAKING,
  CALLS,
  EXTRA_PRODUCER,
  FAME_APPEAL,
  JURY_FAME_WEIGHT,
  INVESTIGATIONS,
  JOURNALISTS,
  JURY_SIZE,
  MAX_SHOWS_PER_HOST,
  MAX_SHOWS_PER_PERSON,
  OFF_SPECIALTY_SKILL,
  CPM,
  EVENTS,
  QUALITY_WEIGHTS,
  RERUN,
  RIVAL_QUALITY_CAP,
  RIVALRY,
  SALES,
  SHARE_EXPONENT,
  SPECIALIZATION,
  VOTES,
  SPEAKERS,
  STUDIO_AUDIENCE,
  SPORTS_RIGHTS,
  WEAR,
  WRITERS,
  EDITORS,
  ENGINEERS,
  SCHEDULERS,
  DRESSING,
  CONTROL_ROOM,
  STREAMING,
  LEGAL,
  FORMAT,
  SHOW_SALES,
  SPONSOR_TERMS,
  GRADES,
  RECORDED,
  SEGMENTS,
  isRecorded,
} from '../config/balance';
import { getGenre, getStoryGenre, hasHost, hasSignature, lawsuitSource, segmentsOf, type Beat, type Genre, type GenreGroup, type GenreId, type StoryGenre } from '../config/genres';
import { furnitureSpec, type FurnitureType } from '../config/office';
import { roomBoostAmount } from './boosts';
import { AUDIENCES, SLOTS, type AudienceId, type Medium, type RegionId } from '../config/world';
import { flavourFit } from '../config/productionCompanies';
import { activeRights, canAir, hasRecords, isLicensed, libraryCapacity, pickTitles, recordsOf, titleQuality } from './content';
import { jingleLift, showJingleLift, tvJingleLift } from './jingles';
import { promotionFor } from './marketing';
import { adAppeal, adDemand, adIncome, adSold, averageReputation } from './adMinutes';
import { toCalendarDate } from './calendar';
import { adRateFactor, eventAppeal, eventContext, playerEvent, type EventContext } from './events';
import { themeWeekAppeal } from './themeWeeks';
import { breakInLift, breakInOn, isNewsGenre, onStory } from './breakingNews';
import { onInvestigation, reportFor } from './investigations';
import { eventBroadcastLift } from './eventBroadcast';
import { crewRates, shiftOf, vanAppeal } from './newsVans';
import { weatherAppeal, weatherPairs } from './weather';
import { liveAppeal, livePairs } from './liveRoom';
import { helicopterAppeal } from './helicopter';
import { callCapacity, callInAppeal, callInShare, dayCalls, letterRoom, requestAppeal, requestShare, takesCallIns, takesVotes, votesWanted, votingOpen } from './calls';
import { rivalStrength } from './generate';
import { equipmentLevel, techMultiplier } from './tech';
import { borrowedDesks, controlRoomOf, employeesWithDesk, findRoom, isBroken, isFurnished, isStudioReady, isTvStudio, studioKit, type Desks } from './office';
import { crewing, headquartersProblem, masterControlProblem, studioConnected, studioOnBrokenBoard } from './control';
import { airtimeChannels, effectiveSkill, skillAtWork } from './staff';
import { soldIn } from './deals';
import { presenterOf } from './backup';
import { privateRoomOf } from './demands';
import { PLAYER, type Channel, type ChannelDay, type DayResult, type Employee, type GameState, type Id, type Person, type RivalShow, type Show, type ShowSale, type SlotFactors, type Title } from './state';
import { cleanlinessFactor, moraleFactor } from './upkeep';
import { awayWithoutTemp, isAway, isStriking, meetingFactor, onStrike } from './teams';
import { licenseReach, licenseSignal } from './transmitters';
import { countryPopulation, reach } from './world';
import { isSenior } from './grades';

// --- Quality ---

export function hostSkill(host: Pick<Employee, 'skill' | 'specialties' | 'away'> & { trainingUntil?: number | null }, genre: GenreId): number {
  return (skillAtWork(host) / 100) * (fitsGenre(host, genre) ? 1 : OFF_SPECIALTY_SKILL);
}

/** Whether a genre is one of a host's specialties; a game show specialist counts in full on a talent show (0.23.0, #405), a Top 40 specialist on a hit list (#585). */
export const fitsGenre = (host: Pick<Employee, 'specialties'>, genre: GenreId): boolean =>
  host.specialties.includes(genre) || (genre === 'talentShow' && host.specialties.includes('gameShow')) || (genre === 'hitList' && host.specialties.includes('top40'));

/** Whether a person sits on a show's jury (0.23.0, #405). */
export const onJury = (show: Pick<Show, 'jury'>, personId: Id): boolean => show.jury?.includes(personId) ?? false;

/**
 * The fame a show draws on (0.23.0, #405): the presenter's, and for a talent show half of each juror's on top, up to 100.
 * A juror who is away, ill or on strike adds nothing today; a temp at the microphone brings no fame.
 */
export function showFame(state: GameState, show: Show): number {
  const host = presenterOf(state, show);
  const own = host && !host.away?.temp ? host.fame : 0;
  if (!show.jury?.length) return own;
  const jurors = show.jury.map((id) => state.employees.find((e) => e.id === id)).filter((e): e is Employee => e !== undefined && !onStrike(state, e) && !isAway(state, e));
  return Math.min(100, own + jurors.reduce((sum, e) => sum + e.fame * JURY_FAME_WEIGHT, 0));
}

/**
 * Whether a host cannot take a show: they present as many others as a host can
 * already, or are in the talent programme. The show `showId` (the one being
 * changed) does not count against them.
 */
export function hostTaken(state: Pick<GameState, 'shows'>, host: Pick<Employee, 'id' | 'talentUntil' | 'contract'>, showId?: Id | null): boolean {
  if (host.talentUntil != null || host.contract?.held) return true;
  const on = (s: Show) => s.hostId === host.id || onJury(s, host.id) || s.staffIds.includes(host.id) || s.writerIds.includes(host.id) || s.editorIds.includes(host.id);
  return state.shows.filter((s) => s.id !== showId && on(s)).length >= MAX_SHOWS_PER_HOST;
}

/** The free host who would present a genre best, or null if no host is free (0.17.0: named on the genre in the show form). */
export function bestFreeHost(state: Pick<GameState, 'shows' | 'employees'>, genre: GenreId, showId?: Id | null): Employee | null {
  let best: Employee | null = null;
  for (const host of state.employees) {
    if (host.role !== 'host' || hostTaken(state, host, showId)) continue;
    if (!best || hostSkill(host, genre) > hostSkill(best, genre)) best = host;
  }
  return best;
}

/**
 * How well a journalist fits a show (0.25.0, #700): a junior works at JOURNALISTS.fit.junior on every beat, a medior or senior in full on the beat
 * of the show and at JOURNALISTS.fit.offBeat on another. 1 for anyone else, and for a show without a beat.
 * A junior's fit grows from JOURNALISTS.fit.junior to JOURNALISTS.experience.juniorMax with their days on the beat (0.25.0, #702).
 */
export function beatFit(person: Pick<Employee, 'role' | 'seniority' | 'beat'> & { beatXp?: Employee['beatXp'] }, beat: Beat | undefined): number {
  if (person.role !== 'journalist' || !beat) return 1;
  if (person.seniority === 'junior') {
    // A junior grows with the days they worked on this beat (0.25.0, #702).
    const { fullDays, juniorMax } = JOURNALISTS.experience;
    const grown = Math.min(1, (person.beatXp?.[beat] ?? 0) / fullDays);
    return JOURNALISTS.fit.junior + (juniorMax - JOURNALISTS.fit.junior) * grown;
  }
  return person.beat === beat ? JOURNALISTS.fit.inBeat : JOURNALISTS.fit.offBeat;
}

/** A journalist's fit on a show (0.25.0, #717): the average of `beatFit` over the beats of the segments they are on; on no segment, the show's own beat. */
export function showBeatFit(person: Pick<Employee, 'id' | 'role' | 'seniority' | 'beat'> & { beatXp?: Employee['beatXp'] }, show: Pick<Show, 'segments'>, genre: Genre): number {
  const own = (show.segments ?? []).filter((s) => s.journalistIds.includes(person.id));
  if (own.length === 0) return beatFit(person, genre.beat);
  return own.reduce((sum, s) => sum + beatFit(person, getStoryGenre(s.genre).beat), 0) / own.length;
}

/**
 * The fit of a show with its segments (0.25.0, #717): each audience's fit is lifted by SEGMENTS.preferred times the share of segments in the
 * story genre it prefers, and SEGMENTS.everyone times the share in the genres everyone likes, divided by the same lift of the genre's default
 * segments. A show on its defaults, and a genre without segments, keeps `fit` as it is.
 */
export function segmentFit(fit: Record<AudienceId, number>, segments: Show['segments'], genreId: GenreId): Record<AudienceId, number> {
  const spec = segmentsOf(genreId);
  if (!spec || !segments || segments.length === 0) return fit;
  const lift = (genres: readonly StoryGenre[], audience: AudienceId) => {
    const prefers = AUDIENCES.find((a) => a.id === audience)!.prefers;
    const share = (test: (g: StoryGenre) => boolean) => genres.filter(test).length / genres.length;
    return 1 + SEGMENTS.preferred * share((g) => g === prefers) + SEGMENTS.everyone * share((g) => getStoryGenre(g).everyone);
  };
  const genres = segments.map((s) => s.genre);
  return Object.fromEntries(Object.entries(fit).map(([audience, value]) => [audience, value * (lift(genres, audience as AudienceId) / lift(spec.defaults, audience as AudienceId))])) as Record<AudienceId, number>;
}

/**
 * The show's production staff who count for it: those with a desk, best first,
 * with the skill they work at today. The ratings and the staffing report
 * (sim/staffing.ts) both count by it, so they never disagree (0.17.0).
 */
export function producersAtWork(state: GameState, show: Show, desked: Desks): { employee: Employee; skill: number }[] {
  const genre = getGenre(show.genre);
  return show.staffIds
    .map((id) => state.employees.find((e) => e.id === id))
    .filter((e): e is Employee => e !== undefined && desked.has(e.id))
    // A medior on an investigation works at half strength on their shows (0.25.0, #703); so does a journalist on a breaking story (#620).
    .map((e) => ({ employee: e, skill: effectiveSkill(state, e, desked) * meetingFactor(state, e) * showBeatFit(e, show, genre) * Math.min(onInvestigation(state, e.id) ? INVESTIGATIONS.mediorWork : 1, onStory(state, e.id) ? BREAKING.storyWork : 1) }))
    .sort((a, b) => b.skill - a.skill);
}

/**
 * The work of the show's staff who have a desk. The best ones count, as many
 * as the genre needs: their average effective skill, scaled down if the show
 * is understaffed. Everyone beyond that adds a little, so that an extra pair
 * of hands never makes a show worse (see EXTRA_PRODUCER).
 */
export function productionSkill(state: GameState, show: Show, desked: Desks): number {
  const skills = producersAtWork(state, show, desked).map((p) => p.skill);
  if (skills.length === 0) return 0;
  const needed = Math.max(1, getGenre(show.genre).requiredStaff);
  const core = skills.slice(0, needed);
  const avgSkill = core.reduce((sum, skill) => sum + skill, 0) / core.length / 100;
  const extra = 1 + EXTRA_PRODUCER.bonus * Math.min(EXTRA_PRODUCER.max, skills.length - core.length);
  return Math.min(1, avgSkill * Math.min(1, core.length / needed) * extra) * techMultiplier(state, 'productionSkill');
}

/**
 * The work of the show's writers who have a place in a writers' room: their
 * average effective skill, the best as many as the genre needs, scaled down
 * when there are fewer of them. 0 for a show nobody writes.
 */
export function writingSkill(state: GameState, show: Show, desked: Desks): number {
  const needed = getGenre(show.genre).writers?.needed;
  return needed ? crewSkill(state, show.writerIds, needed, desked) : 0;
}

/** The work of people at a desk on a show: the average effective skill of the best `needed` of them, 0–1, scaled down when there are fewer. */
function crewSkill(state: GameState, ids: readonly Id[], needed: number, desked: Desks): number {
  const skills = ids
    .map((id) => state.employees.find((e) => e.id === id))
    .filter((e): e is Employee => e !== undefined && desked.has(e.id))
    .map((e) => effectiveSkill(state, e, desked) * meetingFactor(state, e))
    .sort((a, b) => b - a)
    .slice(0, needed);
  if (skills.length === 0) return 0;
  const avgSkill = skills.reduce((sum, skill) => sum + skill, 0) / skills.length / 100;
  return Math.min(1, avgSkill * (skills.length / needed));
}

/** What writing adds to a show it does not lead: up to WRITERS.bonus for the best (1 = nothing). */
export const writersLift = (genre: Genre, writing: number) => (genre.writers && !genre.writers.lead ? 1 + WRITERS.bonus * writing : 1);

/** Whether a show is one a video editor can edit: a produced TV show (0.14.0). */
export const isEdited = (genre: Genre) => genre.medium === 'tv' && genre.kind === 'produced';

/** What its editor adds to a produced TV show: up to EDITORS.bonus with the best editing (1 = nothing). */
export function editingLift(state: GameState, show: Show, desked: Desks): number {
  return isEdited(getGenre(show.genre)) ? 1 + EDITORS.bonus * crewSkill(state, show.editorIds, 1, desked) : 1;
}

/** Whether a show is one an audio engineer looks after: a produced radio show (0.15.0). */
export const isEngineered = (genre: Genre) => genre.medium === 'radio' && genre.kind === 'produced';

/**
 * The audio engineer who looks after each produced radio show, by the show's
 * id, with how much more slowly the show loses its freshness for it (0.15.0):
 * ENGINEERS.slower for the best engineering. The engineer you put on a radio
 * station, if at an audio desk, looks after every produced show on its schedule
 * (0.24.0, #512). A meeting does not change who
 * looks after what (see `engineerRota`), only how well that day.
 */
export function engineeredShows(state: GameState, desked: Desks): Map<Id, { engineerId: Id; slower: number; booth: number }> {
  const looked = new Map<Id, { engineerId: Id; slower: number; booth: number }>();
  for (const [showId, { engineer, skill, booth }] of engineerRota(state, desked)) {
    looked.set(showId, { engineerId: engineer.id, slower: ENGINEERS.slower * Math.min(1, (skill * meetingFactor(state, engineer)) / 100), booth });
  }
  return looked;
}

/**
 * Which engineer looks after each produced radio show on the air, by the
 * show's id, with their effective skill and whether they have a recording
 * booth: the engineer of the station it is on, the better one if on two.
 * It leaves meetings out, because who meets with whom goes by it (0.17.0).
 */
export function engineerRota(state: GameState, desked: Desks): Map<Id, { engineer: Employee; skill: number; booth: number }> {
  const produced = new Map(state.shows.filter((s) => isEngineered(getGenre(s.genre))).map((s) => [s.id, s]));
  // An engineer with a recording booth in their audio room records jingles and promos for their shows too (0.16.0).
  const booth = (id: Id) => {
    const room = findRoom(state, desked.get(id)?.roomId ?? '');
    return room ? roomBoostAmount(room, 'recorded') : 0;
  };
  const rota = new Map<Id, { engineer: Employee; skill: number; booth: number }>();
  for (const channel of state.channels) {
    if (channel.medium !== 'radio' || !channel.engineerId || !desked.has(channel.engineerId)) continue;
    const engineer = state.employees.find((e) => e.id === channel.engineerId && e.role === 'engineer');
    if (!engineer) continue;
    const mine = { engineer, skill: effectiveSkill(state, engineer, desked), booth: booth(engineer.id) };
    for (const showId of new Set(channel.schedule)) {
      if (!showId || !produced.has(showId)) continue;
      // A show on two stations gets the better engineer, the first station on a tie.
      const had = rota.get(showId);
      if (!had || Math.min(1, mine.skill / 100) > Math.min(1, had.skill / 100)) rota.set(showId, mine);
    }
  }
  return rota;
}

/** Whether a channel is one a music scheduler can look after: a radio channel that specialises in music (0.18.0). */
export const isMusicStation = (state: GameState, channel: Channel) => channel.medium === 'radio' && channelSpecialization(state, channel) === 'Music';

/**
 * The music scheduler who looks after each music station, by the channel's id,
 * with how much more appealing its music shows are for it (0.18.0): up to
 * SCHEDULERS.bonus for the best scheduling. Each scheduler at a scheduling
 * desk looks after SCHEDULERS.channelsEach stations, the best schedulers taking
 * the stations with the most listeners yesterday.
 */
export function scheduledChannels(state: GameState, desked: Desks): Map<Id, { schedulerId: Id; bonus: number }> {
  const listened = new Map<Id, number>();
  for (const day of (state.lastDay?.channels ?? []).filter((c) => c.isPlayer)) listened.set(day.channelId, day.slots.reduce((sum, slot) => sum + slot.listeners, 0));
  const stations = state.channels.filter((c) => isMusicStation(state, c)).sort((a, b) => (listened.get(b.id) ?? 0) - (listened.get(a.id) ?? 0));
  const schedulers = state.employees
    .filter((e) => e.role === 'scheduler' && desked.has(e.id))
    .map((e) => ({ scheduler: e, skill: (effectiveSkill(state, e, desked) * meetingFactor(state, e)) / 100 }))
    .sort((a, b) => Math.min(1, b.skill) - Math.min(1, a.skill));
  const looked = new Map<Id, { schedulerId: Id; bonus: number }>();
  stations.slice(0, schedulers.length * SCHEDULERS.channelsEach).forEach((channel, i) => {
    const { scheduler, skill } = schedulers[Math.floor(i / SCHEDULERS.channelsEach)]!;
    looked.set(channel.id, { schedulerId: scheduler.id, bonus: SCHEDULERS.bonus * Math.min(1, skill) });
  });
  return looked;
}

/**
 * The hosts of TV shows who are made up in a dressing room before they go on
 * (0.14.0): two for every make-up table in a dressing room that has all it
 * needs, the most famous first. A dressing room set for one host (0.25.0, #672) makes up only them, and its tables
 * are not shared.
 */
export function madeUpHosts(state: GameState): Set<Id> {
  const hosts = new Set(state.shows.filter((s) => s.hostId && getGenre(s.genre).medium === 'tv').map((s) => s.hostId!));
  const own = new Set(state.employees.filter((e) => e.role === 'host' && privateRoomOf(state, e.id)).map((e) => e.id));
  const shared = state.rooms.filter((r) => r.type === 'dressingRoom' && isFurnished(r) && !(r.hostId && own.has(r.hostId)));
  const tables = shared.reduce((n, r) => n + r.furniture.filter((f) => f.type === 'makeupTable').length, 0);
  const ready = [...own].filter((id) => hosts.has(id));
  if (tables === 0) return new Set(ready);
  return new Set([
    ...ready,
    ...state.employees
      .filter((e) => hosts.has(e.id) && !own.has(e.id))
      .sort((a, b) => b.fame - a.fame || a.hiredOn - b.hiredOn)
      .slice(0, tables * DRESSING.hostsPerTable)
      .map((e) => e.id),
  ]);
}

/**
 * The set a show needs that does not stand in its studio, if any: a soap opera
 * is made on the soap opera decor, a game show on the game show decor and a
 * talk show on the talk show set.
 */
export function missingSet(state: GameState, show: Show): FurnitureType | null {
  const set = getGenre(show.genre).set;
  const room = show.studioId ? findRoom(state, show.studioId) : undefined;
  return set && room && !room.furniture.some((f) => f.type === set) ? set : null;
}

/**
 * 0 without a complete studio; otherwise how up to date its equipment is
 * (1 = current for the year), halved while any of it is broken, a little
 * higher for a radio studio whose desk stands in a control room next door, and
 * lower for a TV studio whose control room no technician works (0.16.0).
 */
export function studioLevel(state: GameState, show: Show): number {
  const room = show.studioId ? findRoom(state, show.studioId) : undefined;
  if (!room || room.type !== getGenre(show.genre).studio || !isStudioReady(state, room) || missingSet(state, show)) return 0;
  // A studio whose cables to master control are not drawn makes nothing that can go out (0.24.0, #516).
  if (!studioConnected(state, room)) return 0;
  const broken = studioKit(state, room).some(isBroken) ? WEAR.brokenStudioLevel : 1;
  const apart = borrowedDesks(state).has(room.roomId) ? CONTROL_ROOM.studioLevel : 1;
  return equipmentLevel(state, room, toCalendarDate(state.day).year) * broken * apart * crewFactor(state, room.roomId);
}

/** Whether a show's studio has all its equipment and still makes nothing, because its cables are not drawn (0.24.0, #516). */
function studioUnplugged(state: GameState, show: Show): boolean {
  const room = show.studioId ? findRoom(state, show.studioId) : undefined;
  return !!room && room.type === getGenre(show.genre).studio && isStudioReady(state, room) && !studioConnected(state, room);
}

/** What the crew in its control room does for a TV studio (0.16.0): 1 while a technician works it, or while it has no control room yet in a game that waits for the rule. */
export function crewFactor(state: GameState, studioId: string): number {
  const room = findRoom(state, studioId);
  if (!room || !isTvStudio(room.type) || !controlRoomOf(state, studioId)) return 1;
  return crewing(state).posts.has(studioId) ? 1 : CONTROL_ROOM.unmanned;
}

/** What jingles and promos from a recording booth add to a radio show (1 = nothing): see `engineeredShows`. */
export const recordedLift = (state: GameState, show: Show, desked: Desks) => 1 + (engineeredShows(state, desked).get(show.id)?.booth ?? 0);

/** What record shelves in its studio add to a music show that pays royalties (1 = nothing, 0.18.0); one set counts. */
export function recordsLift(state: GameState, show: Show): number {
  if (!show.studioId) return 1;
  const studio = findRoom(state, show.studioId);
  return 1 + (studio ? roomBoostAmount(studio, 'genreQuality', (b) => b.genres.includes(show.genre)) : 0);
}

/** Conditions: the studio's CleanlinessFactor × the MoraleFactor of the host, the production staff and the writers at work. */
export function showConditions(state: GameState, show: Show, desked: Desks): number {
  const team = [presenterOf(state, show)?.id ?? show.hostId, ...[...show.staffIds, ...show.writerIds, ...show.editorIds].filter((id) => desked.has(id))]
    .map((id) => state.employees.find((e) => e.id === id))
    .filter((e): e is Employee => e !== undefined);
  const morale = team.length > 0 ? moraleFactor(team.reduce((sum, e) => sum + e.morale, 0) / team.length) : 1;
  return cleanlinessFactor(show.studioId ? findRoom(state, show.studioId) : undefined) * morale;
}

export interface QualityBreakdown {
  /** The host's skill; on a show its writers lead, which has no host, their writing. */
  host: number;
  /** The writers' work, 0–1 (0 for a show nobody writes). */
  writing: number;
  /** What writing adds to a show it does not lead (1 = nothing): see `writersLift`. */
  writers: number;
  /** What its video editor adds to a produced TV show (1 = nothing): see `editingLift`. */
  edited: number;
  /** What a host made up in a dressing room adds (1 = nothing): see `madeUpHosts`. */
  madeUp: number;
  /** What jingles and promos from a recording booth add to a radio show (1 = nothing): see `recordedLift`. */
  recorded: number;
  /** What record shelves in its studio add to a music show (1 = nothing): see `recordsLift`. */
  records: number;
  production: number;
  studio: number;
  /** Cleanliness × morale; 1 for licensed programs. */
  conditions: number;
  /** What a studio audience adds (1 = nothing): see STUDIO_AUDIENCE. */
  audience: number;
  quality: number;
  /** Reasons the show can't go on air; empty if it can. */
  problems: string[];
}

export { titleQuality };

/** Quality of the best title a licensed program can air today. */
function licensedQuality(state: GameState, show: Show): QualityBreakdown {
  const problems: string[] = [];
  const titles = state.library.filter((t) => t.genre === show.genre && canAir(t));
  if (libraryCapacity(state) === 0) problems.push('No library with shelving');
  else if (titles.length === 0) problems.push(`No ${getGenre(show.genre).name.toLowerCase()} left in the library: buy more on the content market`);
  const best = problems.length > 0 ? 0 : titleQuality(state, Math.max(...titles.map((t) => t.quality)));
  return { host: 0, writing: 0, writers: 1, edited: 1, madeUp: 1, recorded: 1, records: 1, production: 0, studio: best > 0 ? 1 : 0, conditions: 1, audience: 1, quality: best, problems };
}

/** Whether a show that could show the games has no rights to any today, so that it only talks about sport. */
export const talksOnly = (state: GameState, genre: Genre) => genre.usesRights === true && !activeRights(state) && !playerEvent(state);

/**
 * What sports rights do for a show's appeal: with rights for the season it
 * shows the games, and draws by their prestige; during an event the player
 * holds it shows that; without either it can only talk about sport.
 */
export function rightsBonus(state: GameState, genre: Genre): number {
  if (!genre.usesRights) return 1;
  return activeRights(state)?.prestige ?? (playerEvent(state) ? 1 : SPORTS_RIGHTS.talkOnly);
}

/** What the audience seating in a show's studio adds to its quality: 1 for none, or for a genre that has no use for an audience. */
export function studioAudience(state: GameState, show: Show): number {
  if (!STUDIO_AUDIENCE.genres.includes(show.genre) || !show.studioId) return 1;
  const room = findRoom(state, show.studioId);
  const seated = room?.furniture.filter((f) => f.type === 'audienceSeating').length ?? 0;
  // A speaker covers two blocks (0.25.0, #625); a block without one is heard badly and counts for less.
  const speakers = room?.furniture.filter((f) => f.type === 'speaker').length ?? 0;
  const heard = Math.min(seated, speakers * SPEAKERS.blocksEach);
  const blocks = heard + (seated - heard) * SPEAKERS.unheard;
  // The strongest audience boost (0.21.0) is one more block; the total stays within what seating gives.
  const extra = room ? roomBoostAmount(room, 'audience') : 0;
  return 1 + Math.min(STUDIO_AUDIENCE.maxBlocks * STUDIO_AUDIENCE.perBlock, STUDIO_AUDIENCE.perBlock * blocks + extra);
}

export function showQuality(state: GameState, show: Show, desked = employeesWithDesk(state)): QualityBreakdown {
  if (isLicensed(show.genre)) return licensedQuality(state, show);
  const genre = getGenre(show.genre);
  const hosted = hasHost(genre);
  // The back-up of an ill host presents instead (0.21.0, #352).
  const host = hosted ? presenterOf(state, show) : undefined;
  const writing = writingSkill(state, show, desked);
  const breakdown = {
    // A show its writers lead has no host: their work counts in the host's place.
    host: hosted ? (host ? hostSkill(host, show.genre) * meetingFactor(state, host) : 0) : writing,
    writing,
    writers: writersLift(genre, writing),
    edited: editingLift(state, show, desked),
    madeUp: host && genre.medium === 'tv' && madeUpHosts(state).has(host.id) ? 1 + DRESSING.bonus : 1,
    recorded: recordedLift(state, show, desked),
    records: recordsLift(state, show),
    production: productionSkill(state, show, desked),
    studio: studioLevel(state, show),
    conditions: showConditions(state, show, desked),
    audience: studioAudience(state, show),
  };
  const problems: string[] = [];
  // Production staff, writers and editors are one team: when it strikes, nothing is made (0.15.0).
  const strike = isStriking(state, 'production');
  if (show.genre === 'talentShow' && (show.jury?.length ?? 0) < JURY_SIZE) problems.push('The jury needs three hosts');
  else if (hosted && !host) problems.push('No host');
  else if (host && onStrike(state, host)) problems.push('The host is on strike');
  else if (host && awayWithoutTemp(state, host)) problems.push('The host is away');
  if (!hosted && show.writerIds.length === 0) problems.push('No writers');
  else if (!hosted && writing === 0 && !strike) problems.push('Writers have no place in a writers’ room');
  if (show.staffIds.length === 0) problems.push('No production staff');
  else if (strike) problems.push('The production team is on strike');
  else if (breakdown.production === 0) problems.push('Production staff have no workstation');
  if (!show.studioId) problems.push('No studio');
  else if (missingSet(state, show)) problems.push(`Its studio has no ${furnitureSpec(missingSet(state, show)!).name.toLowerCase()}`);
  else if (breakdown.studio === 0) problems.push(studioUnplugged(state, show) ? (studioOnBrokenBoard(state, state.rooms.find((r) => r.roomId === show.studioId)!) ? 'Its switch board is broken: a technician will repair it' : 'Its studio is not connected to master control: draw the cables in Cables') : 'Studio is missing equipment');
  // A music show plays records: without that genre's collection in the library it has nothing to play (0.18.0).
  const records = recordsOf(show.genre);
  if (records && !hasRecords(state, records)) problems.push(`No ${getGenre(records).name} records in the library`);
  // A hit list needs someone to take its requests: an agent at a call desk, or a clerk at a sorting case (0.25.0, #585).
  if (show.genre === 'hitList' && !state.employees.some((e) => (e.role === 'callAgent' || e.role === 'clerk') && desked.has(e.id))) {
    problems.push('No one takes the requests: put a clerk in a post room or an agent in a call centre');
  }

  const quality =
    problems.length > 0
      ? 0
      : breakdown.host ** QUALITY_WEIGHTS.host *
        breakdown.production ** QUALITY_WEIGHTS.production *
        breakdown.studio ** QUALITY_WEIGHTS.studio *
        breakdown.conditions *
        breakdown.audience *
        breakdown.writers *
        breakdown.edited *
        breakdown.madeUp *
        breakdown.recorded *
        breakdown.records;
  return { ...breakdown, quality, problems };
}

/** Why a channel is off air, or null if it broadcasts. */
export function channelOffAirReason(state: GameState, channel: Channel, desked = employeesWithDesk(state)): string | null {
  if (!state.licenses.some((l) => l.channelId === channel.id)) return 'No license';
  const headquarters = headquartersProblem(state);
  if (headquarters) return headquarters;
  if (!channel.managerId) return 'No channel manager';
  if (!desked.has(channel.managerId)) return 'Channel manager has no desk in a management office';
  return masterControlProblem(state, channel);
}

export function channelRegions(state: GameState, channelId: Id): RegionId[] {
  return state.licenses.filter((l) => l.channelId === channelId && ACTIVE_REGIONS.includes(l.regionId)).map((l) => l.regionId);
}

/** Number of shows a person is assigned to (as host, production staff, writer or editor). Audio engineers are not assigned: see `engineeredShows`. */
export function showLoad(state: GameState, personId: Id): number {
  return state.shows.filter((s) => s.hostId === personId || onJury(s, personId) || s.staffIds.includes(personId) || s.writerIds.includes(personId) || s.editorIds.includes(personId)).length;
}

/** How many shows someone can be on: one for a host, more for production staff, writers and editors, and by grade for a journalist (0.25.0, #700; one without a grade counts as a junior). */
export const showLimit = (person: Pick<Person, 'role' | 'seniority'>) =>
  person.role === 'host'
    ? MAX_SHOWS_PER_HOST
    : person.role === 'writer'
      ? WRITERS.showsEach
      : person.role === 'editor'
        ? EDITORS.showsEach
        : person.role === 'journalist'
          ? JOURNALISTS.showsEach[person.seniority ?? 'junior']
          : MAX_SHOWS_PER_PERSON;

export const hasCapacity = (state: GameState, personId: Id) => {
  const person = state.employees.find((e) => e.id === personId);
  return person !== undefined && showLoad(state, personId) < showLimit(person);
};

/** A channel specializes in a genre group when at least SPECIALIZATION.minSlots slots belong to it. */
export function specializationOf(genres: readonly (GenreId | null)[]): GenreGroup | null {
  const counts = new Map<GenreGroup, number>();
  for (const genre of genres) {
    if (!genre) continue;
    const group = getGenre(genre).group;
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  for (const [group, count] of counts) if (count >= SPECIALIZATION.minSlots) return group;
  return null;
}

export function channelSpecialization(state: GameState, channel: Channel): GenreGroup | null {
  return specializationOf(channel.schedule.map((id) => state.shows.find((s) => s.id === id)?.genre ?? null));
}

// --- Appeal & share ---

/** Everything the share formula needs to know about one program in one slot. */
interface Program {
  showId: Id | null;
  titleId: Id | null;
  name: string;
  quality: number;
  fit: Record<AudienceId, number>;
  fame: number;
  freshness: number;
  /** Specialization bonus (1 or SPECIALIZATION.bonus). */
  bonus: number;
  /** Channel and show ids whose marketing promotion applies. */
  promotedIds: Id[];
  cpmMultiplier: number;
  /** The listeners a long contract pays its premium on (0.21.0, #361); missing for a contract that has no cap. */
  premiumCap?: number;
  preferredAudience: AudienceId | null;
  /** Teleshopping: paid per airing instead of ad revenue. */
  fixedFee: number;
  /** Multiplies listeners (cable TV) and ad revenue (streaming) from technology. */
  reachBoost: number;
  revenueBoost: number;
  /** A slot of the player's: the channel's ad dial, and whether a sponsor buys its breaks, so they all sell (0.21.0, #363). Missing on rivals' channels, which sell all they run. */
  ads?: { dial: number; sponsored: boolean };
  /** A show of the player's sold to a rival channel airs here (0.20.0): the sale. */
  saleId?: Id;
  /** A made show in the channel's best slot with no senior producer (0.24.0, #559). */
  noSenior?: true;
  /** A recorded show with an empty buffer airs its own rerun (0.25.0, #589). */
  rerun?: true;
}

/**
 * What a show made in advance airs today (0.25.0, #589): the quality fixed when its episodes were shot while there are some in
 * the can; else its own rerun, at RECORDED.rerun of the last new episode; else 0 (the channel's generic rerun).
 */
export function cannedAir(show: Show): { quality: number; rerun: boolean } {
  if ((show.canned?.episodes ?? 0) > 0) return { quality: show.canned!.quality, rerun: false };
  return { quality: (show.lastEpisode ?? 0) * RECORDED.rerun, rerun: true };
}

const RERUN_FIT = Object.fromEntries(AUDIENCES.map((a) => [a.id, RERUN.fit])) as Record<AudienceId, number>;

export function appeal(
  quality: number,
  fit: number,
  hostFame: number,
  freshness: number,
  reputation: number,
  promotion = 0,
  bonus = 1,
): number {
  return quality * fit * (1 + promotion) * (1 + (FAME_APPEAL * hostFame) / 100) * freshness * (0.5 + reputation) * bonus;
}

/** Share of the audience for each appeal, given the "switched off" baseline. */
export function shares(appeals: readonly number[]): number[] {
  const powered = appeals.map((a) => a ** SHARE_EXPONENT);
  const total = powered.reduce((sum, p) => sum + p, 0) + BASELINE_APPEAL ** SHARE_EXPONENT;
  return powered.map((p) => p / total);
}

// --- One day of broadcasting ---

interface BroadcastingChannel {
  id: Id;
  name: string;
  ownerId: Id;
  medium: Medium;
  regionIds: RegionId[];
  reputation: Partial<Record<RegionId, number>>;
  /** The share of a region's people a new radio license reaches yet (0.23.0, #430; see `licenseRamp`). Missing: all of them. */
  ramp?: Partial<Record<RegionId, number>>;
  /** What a transmitter does to the channel's appeal in a region (0.23.0, #478; see `licenseSignal`). Missing: 1. */
  signal?: Partial<Record<RegionId, number>>;
  /** Null when off air. */
  programs: (Program | null)[];
  /** The minutes an hour that salespeople on airtime add to what advertisers want here (0.21.0, #363). */
  adSellers?: number;
}

/**
 * What is left of your own TV channels' viewers beside your streaming service
 * (0.18.0): whoever watches your shows on demand does not watch them on the
 * air (see STREAMING.takesFromTv). 1 without a service, so a game without one
 * draws what it did. Rivals' channels lose nothing.
 */
export function watchedOnDemand(state: GameState): number {
  if (!state.streaming) return 1;
  return Math.max(0, 1 - (STREAMING.takesFromTv * state.streaming.subscribers) / countryPopulation(state.day));
}

/** How bold a show is makes it more or less appealing, in the genres that can be sued (0.19.0; see LEGAL). */
const toneAppeal = (show: Show) => (lawsuitSource(show.genre) ? LEGAL.appeal[show.tone ?? 'normal'] : 1);
/** The signature option of a show's format draws a little more, however long the show runs (0.22.0, #260). */
export const formatAppeal = (show: Show) => (hasSignature(show.genre, show.format) ? FORMAT.signature : 1);

/** How many radio shows with call-ins are on the air today across the player's channels (0.20.0). */
export function callInSlots(state: GameState, desked: Desks): number {
  return state.channels
    .filter((c) => c.medium === 'radio' && channelOffAirReason(state, c, desked) === null)
    .reduce((sum, c) => sum + c.schedule.filter((id) => takesCallIns(state.shows.find((s) => s.id === id)?.genre ?? '')).length, 0);
}

/** How many hit lists are on the air today across the player's radio channels (0.25.0, #585). */
export function requestSlots(state: GameState, desked: Desks): number {
  return state.channels
    .filter((c) => c.medium === 'radio' && channelOffAirReason(state, c, desked) === null)
    .reduce((sum, c) => sum + c.schedule.filter((id) => state.shows.find((s) => s.id === id)?.genre === 'hitList').length, 0);
}

/** The slot of a channel with the most people tuned in across its regions, the earliest on a tie (0.24.0, #518, #559). */
export function bestSlotOf(state: GameState, channel: Channel): number {
  const regionIds = channelRegions(state, channel.id);
  let best = 0;
  let most = -1;
  SLOTS.forEach((_, slot) => {
    let people = 0;
    for (const regionId of regionIds) for (const audience of AUDIENCES) people += reach(regionId, channel.medium, slot, audience.id, state.day);
    if (people > most) {
      most = people;
      best = slot;
    }
  });
  return best;
}

/** Whether a made show in a channel's best slot has no senior producer: it loses GRADES.work.bestSlot of its quality. */
export const lacksSenior = (state: GameState, show: Show): boolean => {
  const staff = state.employees.filter((e) => show.staffIds.includes(e.id));
  return staff.length > 0 && !staff.some(isSenior);
};

function playerChannel(state: GameState, channel: Channel, desked: Desks, titles: Map<string, Title>, events: EventContext): BroadcastingChannel {
  const offAir = channelOffAirReason(state, channel, desked) !== null;
  const bestSlot = offAir ? -1 : bestSlotOf(state, channel);
  const specialization = channelSpecialization(state, channel);
  const reachBoost = channel.medium === 'tv' ? techMultiplier(state, 'tvReach') * watchedOnDemand(state) : 1;
  const licensedRevenue = techMultiplier(state, 'licensedRevenue');
  // A music scheduler makes the music shows of the station they look after a little more appealing (0.18.0).
  const scheduled = specialization === 'Music' && channel.medium === 'radio' ? 1 + (scheduledChannels(state, desked).get(channel.id)?.bonus ?? 0) : 1;
  // Listeners who get through to a call agent make a talk show better (0.20.0; see sim/calls.ts).
  const callIns = callInAppeal(callInShare(callCapacity(state, desked), callInSlots(state, desked)));
  // A hit list is more appealing the more of its requests are answered: agents with what the call-ins leave, and clerks with what the letters leave (0.25.0, #585).
  const requests = requestAppeal(requestShare(Math.max(0, callCapacity(state, desked) - callInSlots(state, desked) * CALLS.callIn) + letterRoom(state, desked), requestSlots(state, desked)));
  // A news van with a reporter makes the news shows of its shift more appealing (0.20.0; see sim/newsVans.ts).
  const vans = crewRates(state, desked);
  // A weather studio next to a news studio, with a meteorologist at its desk, lifts the news made there (0.22.0; see sim/weather.ts).
  const weather = weatherPairs(state);
  // A live room next to a radio studio lifts the music made there, more with a good audio engineer on the station (0.25.0, #614; see sim/liveRoom.ts).
  const live = livePairs(state);
  const engineer = channel.engineerId && desked.has(channel.engineerId) ? state.employees.find((e) => e.id === channel.engineerId && e.role === 'engineer') : undefined;
  const engineerSkill = engineer ? effectiveSkill(state, engineer, desked) : 0;
  // The channel's ad breaks (0.21.0, #358): more minutes put listeners off, and sell more ads, as many as advertisers want
  // (see simulateDay, #363). The appeal is 1 at 5 minutes.
  const adLiking = adAppeal(channel.adMinutes);
  return {
    id: channel.id,
    name: channel.name,
    ownerId: PLAYER,
    medium: channel.medium,
    regionIds: channelRegions(state, channel.id),
    reputation: channel.reputation,
    ramp: Object.fromEntries(state.licenses.filter((l) => l.channelId === channel.id).map((l) => [l.regionId, licenseReach(l, state.day)])),
    signal: Object.fromEntries(state.licenses.filter((l) => l.channelId === channel.id && l.transmitter).map((l) => [l.regionId, licenseSignal(l)])),
    adSellers: airtimeChannels(state, desked).get(channel.id)?.minutes ?? 0,
    programs: channel.schedule.map((showId, slot): Program | null => {
      if (offAir) return null;
      const show = state.shows.find((s) => s.id === showId);
      const title = titles.get(`${channel.id}:${slot}`);
      const canned = show && !title && isRecorded(show.genre) ? cannedAir(show) : null;
      // An investigative report airs in place of its news show for the day (0.25.0, #703).
      const report = show && !title ? reportFor(state, show.id) : undefined;
      const made = !show ? 0 : report ? report.quality! : title ? titleQuality(state, title.quality) : isLicensed(show.genre) ? 0 : canned ? canned.quality : showQuality(state, show, desked).quality;
      // A made show in the channel's best slot with no senior producer loses a little quality (0.24.0, #559).
      const noSenior = !!show && !title && !report && made > 0 && slot === bestSlot && lacksSenior(state, show);
      const quality = noSenior ? made * (1 - GRADES.work.bestSlot) : made;
      if (!show || quality === 0) {
        return {
          showId: null,
          titleId: null,
          name: 'Rerun',
          quality: RERUN.quality,
          fit: RERUN_FIT,
          fame: 0,
          freshness: 1,
          bonus: adLiking,
          promotedIds: [channel.id],
          cpmMultiplier: 1,
          preferredAudience: null,
          fixedFee: 0,
          reachBoost,
          revenueBoost: 1,
          ads: { dial: channel.adMinutes, sponsored: false },
        };
      }
      const genre = getGenre(show.genre);
      const contract = state.contracts.find((c) => c.showId === show.id);
      const prestige = rightsBonus(state, genre);
      // A bulletin the player broke in with (0.20.0, #21): more listeners, fewer ads.
      const bulletin = breakInOn(state, channel.id, slot);
      const bulletinLift = bulletin ? breakInLift(bulletin, vans[shiftOf(slot)] > 0) : 1;
      // A sponsor's strings cost appeal (0.21.0, #361); free airtime owed to a sponsor means no ad money and no fee for now.
      const stringsLift = contract?.strings ? 1 - SPONSOR_TERMS.strings.kinds[contract.strings].appeal : 1;
      const owesAirtime = state.makegoods.some((m) => m.showId === show.id && m.daysLeft !== undefined);
      return {
        showId: show.id,
        titleId: title?.id ?? null,
        name: title ? `${show.name}: ${title.name}` : report ? `${show.name}: ${report.topic}` : canned?.rerun ? `${show.name} (rerun)` : show.name,
        quality,
        // A season's flavour bends the audiences' fit (0.25.0, #693).
        // The story genres of a news, sports or talk show's segments bend it too (0.25.0, #717).
        fit: segmentFit(title?.flavour ? flavourFit(genre.fit, title.flavour) : genre.fit, show.segments, show.genre),
        // A temp at the microphone brings no fame (0.20.0).
        fame: showFame(state, show),
        // The station's jingle pack makes everything on it sound fresher, bought titles too (0.25.0, #581).
        // The jingles made for the show itself come on top (0.25.0, #582), and a TV show's jingle (#583).
        freshness: report ? 1 : Math.min(1, (title ? title.freshness : show.freshness) + jingleLift(state, channel) + showJingleLift(state, show, channel) + tvJingleLift(state, show)),
        bonus: (genre.group === specialization ? SPECIALIZATION.bonus : 1) * (genre.group === 'Music' ? scheduled : 1) * (takesCallIns(show.genre) ? callIns : 1) * (show.genre === 'hitList' ? requests : 1) * prestige * eventAppeal(events, genre, PLAYER, show.segments) * themeWeekAppeal(state, channel.id, genre) * vanAppeal(state, vans, genre, slot, events) * weatherAppeal(state, desked, show, weather) * liveAppeal(show, engineerSkill, !!title, live) * helicopterAppeal(state, show.genre, slot, !title && show.trafficOn !== false) * toneAppeal(show) * formatAppeal(show) * bulletinLift * (report ? INVESTIGATIONS.appeal : 1) * adLiking * stringsLift * eventBroadcastLift(state, channel.id, slot),
        promotedIds: [channel.id, show.id],
        cpmMultiplier: contract?.cpmMultiplier ?? 1,
        ...(contract?.length === 'long' && { premiumCap: contract.minListeners * SPONSOR_TERMS.length.premiumCap }),
        preferredAudience: contract?.preferredAudience ?? null,
        fixedFee: owesAirtime ? 0 : title?.fee ?? 0,
        reachBoost,
        revenueBoost: owesAirtime ? 0 : (title ? licensedRevenue : 1) * (bulletin && !isNewsGenre(genre) ? BREAKING.adsKept : 1),
        ads: { dial: channel.adMinutes, sponsored: contract !== undefined },
        ...(noSenior && { noSenior: true }),
        ...(canned?.rerun && { rerun: true as const }),
      };
    }),
  };
}

/** A rival that holds the TV rights to today's sports event shows it live instead of its usual evening program. */
function eventCoverage(state: GameState, events: EventContext): RivalShow | null {
  if (!events.sports) return null;
  const quality = Math.min(RIVAL_QUALITY_CAP, EVENTS.rivalCoverageQuality * rivalStrength(state));
  return { name: `${events.sports.name} Live`, genre: 'tvSports', quality, hostFame: 0, hostName: '' };
}

/**
 * What airs in a slot of a rival channel that bought one of your shows (0.20.0, #148): your show as it is made today, with
 * its real quality, freshness and host. When it can't be made (no host, a strike, a missing studio) the buyer airs a rerun.
 */
function soldProgram(state: GameState, sale: ShowSale, desked: Desks, events: EventContext): Program {
  const show = state.shows.find((s) => s.id === sale.showId);
  const canned = show && isRecorded(show.genre) ? cannedAir(show) : null;
  const quality = !show ? 0 : canned ? canned.quality : showQuality(state, show, desked).quality;
  if (!show || quality === 0) {
    return { showId: null, titleId: null, name: 'Rerun', quality: RERUN.quality, fit: RERUN_FIT, fame: 0, freshness: 1, bonus: 1, promotedIds: [], cpmMultiplier: 1, preferredAudience: null, fixedFee: 0, reachBoost: 1, revenueBoost: 1 };
  }
  const genre = getGenre(show.genre);
  return {
    showId: null,
    titleId: null,
    name: canned?.rerun ? `${show.name} (rerun)` : show.name,
    quality,
    fit: segmentFit(genre.fit, show.segments, show.genre),
    fame: showFame(state, show),
    freshness: show.freshness,
    bonus: rightsBonus(state, genre) * eventAppeal(events, genre, PLAYER, show.segments) * toneAppeal(show) * formatAppeal(show),
    promotedIds: [show.id],
    cpmMultiplier: 1,
    preferredAudience: null,
    fixedFee: 0,
    reachBoost: 1,
    revenueBoost: 1,
    saleId: sale.id,
    ...(canned?.rerun && { rerun: true as const }),
  };
}

function rivalChannels(state: GameState, events: EventContext, desked: Desks): BroadcastingChannel[] {
  const coverage = eventCoverage(state, events);
  return state.rivals.flatMap((rival) =>
    rival.channels.map((rc) => {
      const live = coverage && events.holderId === rival.id && rc.medium === 'tv';
      const schedule = live ? rc.schedule.map((s, slot) => (slot === EVENTS.rivalSlot ? coverage : s)) : rc.schedule;
      const specialization = specializationOf(rc.schedule.map((s) => s.genre));
      const sold = soldIn(state, rc.id);
      // A rival that spends on its show in a slot for a season (#412) makes it better, up to the cap.
      const move = rival.move;
      const spendSlot = move?.kind === 'spend' && move.channelId === rc.id && state.day >= move.on && (move.until === undefined || state.day < move.until) ? move.slot : -1;
      return {
        id: rc.id,
        name: rc.name,
        ownerId: rival.id,
        medium: rc.medium,
        regionIds: rc.regionIds.filter((r) => ACTIVE_REGIONS.includes(r)),
        reputation: rc.reputation,
        programs: schedule.map(
          (s, slot): Program => sold.has(slot) ? soldProgram(state, sold.get(slot)!, desked, events) : ({
            showId: null,
            titleId: null,
            name: s.name,
            quality: slot === spendSlot ? Math.min(RIVAL_QUALITY_CAP, s.quality * RIVALRY.spendLift) : s.quality,
            fit: getGenre(s.genre).fit,
            fame: s.hostFame,
            freshness: 1,
            bonus: (getGenre(s.genre).group === specialization ? SPECIALIZATION.bonus : 1) * eventAppeal(events, getGenre(s.genre), rival.id) * themeWeekAppeal(state, rc.id, getGenre(s.genre)),
            promotedIds: [],
            cpmMultiplier: 1,
            preferredAudience: null,
            fixedFee: 0,
            reachBoost: 1,
            revenueBoost: 1,
          }),
        ),
      };
    }),
  );
}

/** Computes everyone's listeners and revenue for today. Does not change the state. */
export function simulateDay(state: GameState): DayResult {
  const desked = employeesWithDesk(state);
  const titles = pickTitles(state);
  const events = eventContext(state);
  const adRate = adRateFactor(state.day);
  const channels = [...state.channels.map((c) => playerChannel(state, c, desked, titles, events)), ...rivalChannels(state, events, desked)];

  const results: ChannelDay[] = channels.map((c) => ({
    channelId: c.id,
    name: c.name,
    ownerId: c.ownerId,
    isPlayer: c.ownerId === PLAYER,
    medium: c.medium,
    onAir: c.programs.some((p) => p !== null),
    slots: SLOTS.map((_, slot) => ({
      showId: c.programs[slot]?.showId ?? null,
      titleId: c.programs[slot]?.titleId ?? null,
      programName: c.programs[slot]?.name ?? 'Off air',
      ...(c.programs[slot]?.rerun && { rerun: true as const }),
      quality: c.programs[slot]?.quality ?? 0,
      listeners: 0,
      share: 0,
      revenue: 0,
      sponsorRevenue: 0,
      fee: 0,
    })),
    regionListeners: {},
    audienceListeners: {},
  }));

  // Everyone tuned in where each channel broadcasts, per slot, for its share.
  const audienceReached = results.map(() => SLOTS.map(() => 0));

  for (const regionId of ACTIVE_REGIONS) {
    for (const medium of ['radio', 'tv'] as const) {
      SLOTS.forEach((_, slot) => {
        const competing = channels
          .map((channel, i) => ({ channel, index: i, result: results[i]!, program: channel.programs[slot] }))
          .filter(
            (x): x is typeof x & { program: Program } =>
              x.channel.medium === medium && x.channel.regionIds.includes(regionId) && x.program != null,
          );
        if (competing.length === 0) return;

        let tunedIn = 0;
        for (const audience of AUDIENCES) {
          const people = reach(regionId, medium, slot, audience.id, state.day);
          tunedIn += people;
          const audienceShares = shares(
            competing.map(
              ({ channel, program }) =>
                appeal(
                  program.quality,
                  program.fit[audience.id],
                  program.fame,
                  program.freshness,
                  channel.reputation[regionId] ?? 0,
                  promotionFor(state, program.promotedIds, regionId, audience.id),
                  program.bonus,
                ) * (channel.signal?.[regionId] ?? 1),
            ),
          );
          competing.forEach(({ channel, result, program }, i) => {
            const listeners = people * audienceShares[i]! * program.reachBoost * (channel.ramp?.[regionId] ?? 1);
            const preferred = program.preferredAudience === audience.id ? SALES.preferredAudienceBonus : 1;
            const slotResult = result.slots[slot]!;
            slotResult.listeners += listeners;
            slotResult.audiences = { ...slotResult.audiences, [audience.id]: (slotResult.audiences?.[audience.id] ?? 0) + listeners };
            result.regionListeners[regionId] = (result.regionListeners[regionId] ?? 0) + listeners;
            result.audienceListeners[audience.id] = (result.audienceListeners[audience.id] ?? 0) + listeners;
            if (program.fixedFee === 0) {
              // Ads at the plain rate, and what a sponsor adds on top of it.
              const ads = (listeners / 1000) * CPM[medium] * adRate * audience.sponsorValue * program.revenueBoost;
              slotResult.revenue += ads * program.cpmMultiplier * preferred;
              slotResult.sponsorRevenue! += ads * (program.cpmMultiplier * preferred - 1);
            }
          });
        }
        for (const { index } of competing) audienceReached[index]![slot]! += tunedIn;
      });
    }
  }

  results.forEach((result, i) =>
    result.slots.forEach((slotResult, slot) => {
      const reached = audienceReached[i]![slot]!;
      slotResult.share = reached > 0 ? slotResult.listeners / reached : 0;
      // The ad money goes by the minutes that sold (0.21.0, #363): the dial, or what advertisers want of this slot if that is less.
      // A sponsor buys all the breaks of its show. Listeners hear the break either way.
      const ads = channels[i]!.programs[slot]?.ads;
      if (ads) {
        const channel = channels[i]!;
        const demand = ads.sponsored ? ads.dial : adDemand(slotResult.listeners, averageReputation(channel.reputation, channel.regionIds), channel.adSellers ?? 0, channel.medium);
        const sold = adSold(ads.dial, demand);
        const factor = adIncome(sold);
        slotResult.revenue *= factor;
        slotResult.sponsorRevenue! *= factor;
        if (sold < ads.dial) slotResult.unsold = ads.dial - sold;
      }
      // A long contract pays its premium on listeners up to a cap (0.21.0, #361); the ones above it earn the plain rate.
      const cap = channels[i]!.programs[slot]?.premiumCap;
      if (cap !== undefined && slotResult.listeners > cap) {
        const lost = slotResult.sponsorRevenue! * (1 - cap / slotResult.listeners);
        slotResult.sponsorRevenue! -= lost;
        slotResult.revenue -= lost;
      }
      // Teleshopping pays its fee once per airing, however many regions it reaches.
      const fee = channels[i]!.programs[slot]?.fixedFee ?? 0;
      if (fee > 0 && reached > 0) slotResult.revenue = slotResult.fee = fee;
    }),
  );

  // Phone calls (0.20.0): call-ins were answered first, then viewers' votes on game shows and reality TV, which pay;
  // the agents who are left take mail orders. Only votes that are answered pay (see sim/calls.ts).
  const capacity = callCapacity(state, desked);
  const voting = capacity > 0 && votingOpen(state) ? results.flatMap((r) => (r.isPlayer ? r.slots : [])).filter((s) => s.showId && !s.titleId && takesVotes(state.shows.find((x) => x.id === s.showId)?.genre ?? '')) : [];
  const wanted = voting.map((s) => votesWanted(s.listeners));
  const calls = dayCalls(capacity, callInSlots(state, desked), wanted, requestSlots(state, desked), letterRoom(state, desked));
  if (calls && calls.votes.wanted > 0) {
    const answered = calls.votes.answered / calls.votes.wanted;
    voting.forEach((slot, i) => {
      slot.voteCalls = { wanted: wanted[i]!, answered: wanted[i]! * answered };
      slot.votes = slot.voteCalls.answered * VOTES.price;
      slot.revenue += slot.votes;
    });
  }
  // Shows sold to rival channels (0.20.0): the share of the ads the slot earned, if the show aired.
  const sold = state.showSales.flatMap((sale) => {
    const i = channels.findIndex((c) => c.id === sale.channelId);
    const slot = i < 0 || channels[i]!.programs[sale.slot]?.saleId !== sale.id ? undefined : results[i]!.slots[sale.slot];
    return slot ? [{ saleId: sale.id, showId: sale.showId, amount: slot.revenue * SHOW_SALES.share, listeners: slot.listeners }] : [];
  });
  return { day: state.day, channels: results, ...(calls ? { calls } : {}), ...(sold.length > 0 ? { sold } : {}) };
}

// --- Why a slot draws what it draws ---

/** The parts of each slot's appeal on one of the player's channels, as it would air today; null for a slot off the air or in reruns. */
export function slotFactors(state: GameState, channelId: Id, desked = employeesWithDesk(state)): (SlotFactors | null)[] {
  const channel = state.channels.find((c) => c.id === channelId);
  if (!channel) return SLOTS.map(() => null);
  const events = eventContext(state);
  const ours = playerChannel(state, channel, desked, pickTitles(state), events);
  const rivals = rivalChannels(state, events, desked).filter((rc) => rc.medium === channel.medium);
  return SLOTS.map((_, slot) => {
    const program = ours.programs[slot];
    if (!program || !program.showId) return null;
    let weight = 0;
    let tunedIn = 0;
    const sum = { fit: 0, reputation: 0, promotion: 0, signal: 0 };
    const rivalSums = new Map<BroadcastingChannel, number>();
    let rivalWeight = 0;
    for (const regionId of ours.regionIds) {
      for (const audience of AUDIENCES) {
        const people = reach(regionId, channel.medium, slot, audience.id, state.day);
        const w = people * audience.sponsorValue;
        tunedIn += people;
        weight += w;
        sum.fit += w * program.fit[audience.id];
        sum.reputation += w * (ours.reputation[regionId] ?? 0);
        sum.promotion += w * promotionFor(state, program.promotedIds, regionId, audience.id);
        sum.signal += w * (ours.signal?.[regionId] ?? 1);
        for (const rc of rivals.filter((r) => r.regionIds.includes(regionId))) {
          const p = rc.programs[slot];
          if (!p) continue;
          rivalSums.set(rc, (rivalSums.get(rc) ?? 0) + w * appeal(p.quality, p.fit[audience.id], p.fame, p.freshness, rc.reputation[regionId] ?? 0, 0, p.bonus));
        }
        rivalWeight += w;
      }
    }
    if (weight === 0) return null;
    const fit = sum.fit / weight;
    const reputation = sum.reputation / weight;
    const promotion = sum.promotion / weight;
    const best = [...rivalSums].sort((x, y) => y[1] - x[1])[0];
    return {
      quality: program.quality,
      fit,
      freshness: program.freshness,
      reputation,
      fame: program.fame,
      promotion,
      bonus: program.bonus,
      // A transmitter lifts the appeal in its region (0.23.0, #478).
      appeal: appeal(program.quality, fit, program.fame, program.freshness, reputation, promotion, program.bonus) * (sum.signal / weight),
      rival: best ? { channel: best[0].name, program: best[0].programs[slot]!.name, appeal: best[1] / rivalWeight } : null,
      tunedIn,
      ...(program.noSenior && { noSenior: true as const }),
    };
  });
}

type MarketResult = { channels: readonly { ownerId: Id; medium: Medium; slots: readonly { listeners: number }[] }[] };

/** Average listeners (or viewers) per slot in one medium, summed over each owner's channels. */
export function listenersByOwner(result: MarketResult, medium: Medium): Map<Id, number> {
  const totals = new Map<Id, number>();
  for (const c of result.channels.filter((x) => x.medium === medium)) {
    const avg = c.slots.reduce((sum, s) => sum + s.listeners, 0) / Math.max(1, c.slots.length);
    totals.set(c.ownerId, (totals.get(c.ownerId) ?? 0) + avg);
  }
  return totals;
}

/** True when the player has more listeners (or viewers) in this medium than every rival. */
export function isMarketLeader(result: MarketResult, medium: Medium): boolean {
  const totals = listenersByOwner(result, medium);
  const player = totals.get(PLAYER) ?? 0;
  return player > 0 && [...totals].every(([owner, n]) => owner === PLAYER || n < player);
}
