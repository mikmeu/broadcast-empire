// The shows and their place in the schedule.

import { JURY_SIZE, MAX_SHOWS_PER_HOST, REVAMP_COST, WRITERS, EDITORS, FORMAT, RECORDED, SEGMENTS, isRecorded } from '../../config/balance';
import { ACTS, STORY_GENRES, canAirIn, defaultFormat, getGenre, hasFormat, hasHost, hasSwappableSegments, isJournalistShow, segmentsOf, validFormat, type Format, type GenreId, type Segment } from '../../config/genres';
import { ROOM_TYPE_NAMES, inText } from '../../config/office';
import { SLOTS } from '../../config/world';
import { isEdited, onJury, showLimit, showLoad, showQuality } from '../broadcast';
import { toCalendarDate } from '../calendar';
import { isLicensed } from '../content';
import { formatDate } from '../calendar';
import { airings, letRefusal, saleOf, saleRefusal } from '../deals';
import { beginTvJingle, tvJingleBlocker } from '../jingles';
import { settleLawsuit, sueRival as sueRivalCase } from '../legal';
import { freshWork } from '../boredom';
import { brainstormBlocker, holdBrainstorm } from '../morale';
import { clearItemsOf } from '../merchClear';
import { employeesWithDesk, findRoom } from '../office';
import { endMakegoodsOf, exclusivityRefusal, settleContract } from '../sales';
import { heldBlocker } from '../staff';
import { genreAvailable } from '../tech';
import { newId, type Channel, type GameState, type Id, type Seniority, type Show, type Tone } from '../state';
import { type ActionResult, act, fail, pay } from './core';

export interface ShowInput {
  name: string;
  genre: GenreId;
  hostId: Id | null;
  staffIds: Id[];
  /** The writers, for a genre that is written (see `writers` in config/genres.ts); none if left out. */
  writerIds?: Id[];
  /** The video editor, for a produced TV show; none if left out. */
  editorIds?: Id[];
  /** The three hosts on the jury of a talent show (0.23.0, #405); dropped for any other genre. */
  jury?: Id[];
  studioId: string | null;
  /** How bold the show is (0.19.0); normal if left out, and unchanged when a show is edited. */
  tone?: Tone;
  /** The format of a show its writers lead (0.22.0, #260), when it is made; the first option of each act if left out. A show's format changes only through `rewriteShow`. */
  format?: Format;
  /**
   * The segments of a news, sports or talk show (0.25.0, #717): a story genre and the journalists on each. When they are given, the show's staff is all of
   * them together and `staffIds` is ignored. Left out, a new show gets its genre's default segments with the staff spread over them in turn, and an edited
   * show keeps its segments (a genre change resets them), with the staff it has now.
   */
  segments?: Segment[];
  /** The weather and traffic switches of a news show (0.25.0, #718); on if left out, and dropped for any other genre. */
  weatherOn?: boolean;
  trafficOn?: boolean;
}

/** Whether a show has a weather and traffic report on top: only a news show. */
const hasTopSegments = (genre: GenreId) => genre === 'news' || genre === 'tvNews';

/** The story genres a show of a genre starts with, and `staffIds` spread over them in turn: each segment gets one journalist when there are enough, and a journalist sits on several segments when there are fewer. */
export function defaultSegments(genre: GenreId, staffIds: readonly Id[]): Segment[] | undefined {
  const spec = segmentsOf(genre);
  if (!spec) return undefined;
  const segments: Segment[] = spec.defaults.map((g) => ({ genre: g, journalistIds: [] }));
  staffIds.forEach((id, i) => segments[i % segments.length]!.journalistIds.push(id));
  if (staffIds.length > 0 && staffIds.length < segments.length) segments.forEach((s, i) => { if (s.journalistIds.length === 0) s.journalistIds.push(staffIds[i % staffIds.length]!); });
  return segments;
}

/** A show's segments after its staff changed and nothing else was said: the same story genres, without those who left, and with the new people on the thinnest segments. */
function reconcileSegments(segments: readonly Segment[], staffIds: readonly Id[]): Segment[] {
  const next = segments.map((s) => ({ genre: s.genre, journalistIds: s.journalistIds.filter((id) => staffIds.includes(id)) }));
  for (const id of staffIds) {
    if (next.some((s) => s.journalistIds.includes(id))) continue;
    next.reduce((thin, s) => (s.journalistIds.length < thin.journalistIds.length ? s : thin)).journalistIds.push(id);
  }
  return next;
}

/** The people on a set of segments, each once, in order. */
const segmentStaff = (segments: readonly Segment[]): Id[] => [...new Set(segments.flatMap((s) => s.journalistIds))];

/** Whether the segments are the right number, with story genres the show's genre allows (a sports show only covers sport). */
function segmentsShapeError(genre: GenreId, segments: readonly Segment[]): string | null {
  const spec = segmentsOf(genre);
  if (!spec) return 'This kind of show has no segments.';
  if (segments.length !== spec.count) return `A ${getGenre(genre).name.toLowerCase()} has ${spec.count} ${spec.count === 1 ? 'segment' : 'segments'}.`;
  if (segments.some((s) => !STORY_GENRES.some((g) => g.id === s.genre))) return 'Pick a story genre for each segment.';
  if (spec.fixed && segments.some((s) => !spec.defaults.includes(s.genre))) return 'A sports show only covers sport.';
  if (segments.some((s) => new Set(s.journalistIds).size !== s.journalistIds.length)) return 'The same journalist is listed twice on a segment.';
  return null;
}

/** Whether the investigative segments that are new or changed (against the show's segments now) each have a medior or a senior. */
function investigativeError(draft: GameState, segments: readonly Segment[], before: readonly Segment[] | undefined): string | null {
  const needs = GRADES_ORDER.indexOf(SEGMENTS.investigativeNeeds);
  for (const segment of segments) {
    if (segment.genre !== 'investigative') continue;
    // An investigative segment that was there with the same people is not new, wherever it stood (a reorder, #754).
    if (before?.some((old) => old.genre === 'investigative' && old.journalistIds.length === segment.journalistIds.length && old.journalistIds.every((id) => segment.journalistIds.includes(id)))) continue;
    const people = segment.journalistIds.map((id) => draft.employees.find((e) => e.id === id));
    if (!people.some((p) => p && GRADES_ORDER.indexOf(p.seniority ?? 'junior') >= needs)) return 'An investigative segment needs a medior or a senior journalist.';
  }
  return null;
}

const GRADES_ORDER: readonly Seniority[] = ['junior', 'medior', 'senior'];

/**
 * Licensed programs air library titles: they have no host, staff, writers,
 * editor or studio. A show its writers lead has no host, a genre nobody writes
 * no writers, and only a produced TV show an editor.
 */
function normalize(input: ShowInput): Required<Omit<ShowInput, 'tone' | 'format' | 'jury' | 'segments' | 'weatherOn' | 'trafficOn'>> & Pick<ShowInput, 'tone' | 'format' | 'jury' | 'segments' | 'weatherOn' | 'trafficOn'> {
  const { jury, weatherOn, trafficOn, ...rest } = input;
  if (isLicensed(input.genre)) return { ...rest, hostId: null, staffIds: [], writerIds: [], editorIds: [], studioId: null, segments: undefined };
  const genre = getGenre(input.genre);
  if (hasTopSegments(genre.id)) Object.assign(rest, { ...(weatherOn !== undefined && { weatherOn }), ...(trafficOn !== undefined && { trafficOn }) });
  // A genre without segments has none, and given segments are the show's staff.
  const segments = segmentsOf(genre.id) ? input.segments : undefined;
  return { ...rest, segments, staffIds: segments ? segmentStaff(segments) : input.staffIds, ...(genre.id === 'talentShow' && { jury: jury ?? [] }), hostId: hasHost(genre) ? input.hostId : null, writerIds: genre.writers ? (input.writerIds ?? []) : [], editorIds: isEdited(genre) ? (input.editorIds ?? []) : [] };
}

/** Checks a show's host, staff and studio. `showId` is the show being edited, if any. */
function staffingError(draft: GameState, input: ShowInput, showId: Id | null): string | null {
  const genre = getGenre(input.genre);
  const year = toCalendarDate(draft.day).year;
  if (!genreAvailable(draft, genre.id)) {
    return genre.unlockYear > year ? `${genre.name} shows don’t exist until ${genre.unlockYear}.` : `Research the ${genre.name.toLowerCase()} format first.`;
  }
  if (genre.kind === 'licensed') return null;
  const load = (personId: Id) => showLoad(draft, personId) - (showId && isOnShow(draft, showId, personId) ? 1 : 0);

  if (input.hostId) {
    const host = draft.employees.find((e) => e.id === input.hostId);
    if (host?.role !== 'host') return 'Pick a host for the show.';
    // A host who presents more than one show since before the rule keeps them; only a new pairing is checked.
    const keeps = showId !== undefined && draft.shows.some((s) => s.id === showId && s.hostId === host.id);
    if (!keeps && load(host.id) >= MAX_SHOWS_PER_HOST) return `${host.name} already presents a show: a host is on the air once a day.`;
    if (host.talentUntil != null) return `${host.name} is in the talent programme until ${formatDate(host.talentUntil)}.`;
    const held = heldBlocker(host);
    if (held) return held;
  }
  if (genre.id === 'talentShow') {
    const jury = input.jury ?? [];
    if (jury.length !== JURY_SIZE || new Set(jury).size !== JURY_SIZE) return 'The jury is three different hosts.';
    for (const jurorId of jury) {
      const juror = draft.employees.find((e) => e.id === jurorId);
      if (juror?.role !== 'host') return 'Only hosts can sit on the jury.';
      if (jurorId === input.hostId) return `${juror.name} presents the show: pick another host for the jury.`;
      if (juror.talentUntil != null) return `${juror.name} is in the talent programme until ${formatDate(juror.talentUntil)}.`;
      const heldJuror = heldBlocker(juror);
      if (heldJuror) return heldJuror;
      if (load(juror.id) >= MAX_SHOWS_PER_HOST) return `${juror.name} already has a show: a host is on the air once a day.`;
    }
  }
  if (new Set(input.staffIds).size !== input.staffIds.length) return 'The same person is listed twice.';
  for (const staffId of input.staffIds) {
    const staff = draft.employees.find((e) => e.id === staffId);
    if (isJournalistShow(genre)) {
      if (staff?.role !== 'journalist') return 'Only journalists can work on a news, sports or talk show.';
    } else if (staff?.role !== 'production') return 'Only production staff can produce a show.';
    const limit = showLimit(staff);
    if (load(staff.id) >= limit) return `${staff.name} already works on ${limit} shows.`;
  }
  const writerIds = input.writerIds ?? [];
  if (new Set(writerIds).size !== writerIds.length) return 'The same writer is listed twice.';
  for (const writerId of writerIds) {
    const writer = draft.employees.find((e) => e.id === writerId);
    if (writer?.role !== 'writer') return 'Only writers can write a show.';
    if (load(writer.id) >= WRITERS.showsEach) return `${writer.name} already writes ${WRITERS.showsEach} shows.`;
  }
  const editorIds = input.editorIds ?? [];
  if (editorIds.length > 1) return 'A show has one editor.';
  for (const editorId of editorIds) {
    const editor = draft.employees.find((e) => e.id === editorId);
    if (editor?.role !== 'editor') return 'Only a video editor can edit a show.';
    if (load(editor.id) >= EDITORS.showsEach) return `${editor.name} already edits ${EDITORS.showsEach} shows.`;
  }
  if (input.studioId) {
    const room = findRoom(draft, input.studioId);
    if (!room) return 'You don’t have that room.';
    if (room.type !== genre.studio) return `${genre.name} needs a ${inText(ROOM_TYPE_NAMES[genre.studio])}.`;
    // A studio let to a tenant is not the show's to use until the deal ends (0.20.0).
    if (showId === null || draft.shows.find((s) => s.id === showId)?.studioId !== room.roomId) {
      const refusal = letRefusal(draft, room.roomId);
      if (refusal) return refusal;
    }
  }
  return null;
}

function isOnShow(draft: GameState, showId: Id, personId: Id): boolean {
  const show = draft.shows.find((s) => s.id === showId);
  return show !== undefined && (show.hostId === personId || onJury(show, personId) || show.staffIds.includes(personId) || show.writerIds.includes(personId) || show.editorIds.includes(personId));
}

/** A studio or host can't be in two places at once: checks every slot this show is scheduled in. */
export function slotConflict(draft: GameState, show: Show): string | null {
  // Every slot the show is on the air in: on your channels, or sold to another (0.20.0).
  const all = airings(draft);
  for (const here of all.filter((a) => a.showId === show.id)) {
    for (const other of all.filter((a) => a.slot === here.slot && a.key !== here.key)) {
      const otherShow = draft.shows.find((s) => s.id === other.showId);
      if (!otherShow) continue;
      // A show made in advance airs from its buffer, so its studio and host are free (0.25.0, #589): two of them can air together.
      if (isRecorded(show.genre) && isRecorded(otherShow.genre)) continue;
      if (show.studioId && otherShow.studioId === show.studioId) {
        return `The studio is already in use by “${otherShow.name}” in that slot.`;
      }
      if (show.hostId && otherShow.hostId === show.hostId) {
        return `The host is already on air in “${otherShow.name}” in that slot.`;
      }
      const juror = show.jury?.find((id) => otherShow.hostId === id || onJury(otherShow, id));
      if (juror) return `A juror is already on air in “${otherShow.name}” in that slot.`;
    }
  }
  return null;
}

/** A channel airs one show of a genre that allows only one (0.25.0, #585): refuses `show` on `channel` while another show of its genre is scheduled there. */
export function genreLimitConflict(draft: GameState, channel: Channel, show: Show): string | null {
  const genre = getGenre(show.genre);
  if (!genre.onePerChannel) return null;
  const other = channel.schedule.map((id) => draft.shows.find((s) => s.id === id)).find((s) => s && s.id !== show.id && s.genre === show.genre);
  return other ? `This station already has a ${genre.name.toLowerCase()}: “${other.name}”.` : null;
}

export function createShow(state: GameState, showInput: ShowInput): ActionResult {
  const input = normalize(showInput);
  return act(state, (draft) => {
    const name = input.name.trim();
    if (!name) return fail('Give the show a name.');
    const error = staffingError(draft, input, null);
    if (error) return fail(error);
    const { format, segments: given, ...rest } = input;
    if (format && !validFormat(input.genre, format)) return fail('Pick one option for each act of the format.');
    if (given) {
      const bad = segmentsShapeError(input.genre, given) ?? investigativeError(draft, given, undefined);
      if (bad) return fail(bad);
    }
    // A news, sports or talk show starts on its genre's default segments, with its staff spread over them (0.25.0, #717).
    const segments = given ?? defaultSegments(input.genre, input.staffIds);
    const id = newId(draft, 's');
    // A new show is fresh, so its format starts on the cooldown.
    const written = hasFormat(input.genre) ? { format: format ?? defaultFormat(input.genre), formatChangedOn: draft.day } : {};
    // A show made in advance starts with some scripts, so it can shoot on its first day (0.25.0, #589).
    const recorded = isRecorded(input.genre) ? { scripts: RECORDED.startScripts, canned: { episodes: 0, quality: 0 } } : {};
    draft.shows.push({ id, ...rest, ...written, ...recorded, ...(segments && { segments }), name, freshness: 1, tone: input.tone ?? 'normal', fans: 0 });
    freshWork(draft, [...input.staffIds, ...input.writerIds, ...input.editorIds]);
    return id;
  });
}

export function updateShow(state: GameState, showId: Id, showInput: ShowInput): ActionResult {
  const input = normalize(showInput);
  return act(state, (draft) => {
    const show = draft.shows.find((s) => s.id === showId);
    if (!show) return fail('That show doesn’t exist.');
    const name = input.name.trim();
    if (!name) return fail('Give the show a name.');
    // A sold show stays the kind of show the buyer took (0.20.0).
    if (input.genre !== show.genre && saleOf(draft, showId)) return fail(saleRefusal(draft, showId)!);
    const error = staffingError(draft, input, showId);
    if (error) return fail(error);
    const wasGenre = show.genre;
    // Changing the kind of show makes it a new show for the audience.
    const { format: _format, segments: given, ...rest } = input;
    if (given) {
      const bad = segmentsShapeError(input.genre, given) ?? investigativeError(draft, given, input.genre === show.genre ? show.segments : undefined);
      if (bad) return fail(bad);
      // The story genres of a show change only through a swap, with its cooldown (0.25.0, #718).
      if (input.genre === show.genre && show.segments && given.some((s, i) => s.genre !== show.segments![i]?.genre)) return fail('Swap segments on the show’s card.');
    }
    // The segments follow the staff (0.25.0, #717): those given, the same ones with the staff as it is now, or a changed genre's defaults.
    const segments = given ?? (input.genre !== show.genre ? defaultSegments(input.genre, input.staffIds) : show.segments && segmentsOf(input.genre) ? reconcileSegments(show.segments, input.staffIds) : defaultSegments(input.genre, input.staffIds));
    // Whoever is new on the show has new work; so has everyone on it when its genre changes.
    const before = new Set([...show.staffIds, ...show.writerIds, ...show.editorIds]);
    freshWork(draft, [...input.staffIds, ...input.writerIds, ...input.editorIds].filter((id) => input.genre !== show.genre || !before.has(id)));
    if (input.genre !== show.genre) {
      show.freshness = 1;
      // A show that becomes one its writers lead gets that genre's first format, and one that stops being such a show loses it.
      show.format = defaultFormat(input.genre);
      show.formatChangedOn = hasFormat(input.genre) ? draft.day : undefined;
      if (!show.format) delete show.format;
      if (show.formatChangedOn === undefined) delete show.formatChangedOn;
      // A new kind of show has no episodes in the can: one made in advance starts over (0.25.0, #589).
      delete show.canned;
      delete show.scripts;
      delete show.lastEpisode;
      if (isRecorded(input.genre)) {
        show.scripts = RECORDED.startScripts;
        show.canned = { episodes: 0, quality: 0 };
      }
    }
    // A show that stops being a talent show loses its jury.
    if (!rest.jury) delete show.jury;
    if (!segments || input.genre !== wasGenre) {
      delete show.segmentsChangedOn;
      delete show.weatherOn;
      delete show.trafficOn;
    }
    Object.assign(show, { ...rest, name, tone: input.tone ?? show.tone });
    if (segments) show.segments = segments;
    else delete show.segments;
    const conflict = slotConflict(draft, show);
    if (conflict) return fail(conflict);
    // A show that becomes a hit list may not join another one on its station.
    if (input.genre !== wasGenre) {
      for (const channel of draft.channels.filter((c) => c.schedule.includes(showId))) {
        const limit = genreLimitConflict(draft, channel, show);
        if (limit) return fail(limit);
      }
    }
  });
}

/** Changes how bold a show is, at any time (0.19.0). It costs nothing and counts from the next airing and the next 1st of the month. */
export function setShowTone(state: GameState, showId: Id, tone: Tone): ActionResult {
  return act(state, (draft) => {
    const show = draft.shows.find((s) => s.id === showId);
    if (!show) return fail('That show doesn’t exist.');
    show.tone = tone;
  });
}

/** Sues the rival that lured a host away within their contract (0.24.0, #552): needs a lawyer at a desk. */
export function sueRival(state: GameState, claimId: Id): ActionResult {
  return act(state, (draft) => sueRivalCase(draft, claimId, employeesWithDesk(draft)) ?? undefined);
}

/** Settles a lawsuit for its price (0.19.0). */
export function settleCase(state: GameState, lawsuitId: Id): ActionResult {
  return act(state, (draft) => settleLawsuit(draft, lawsuitId, employeesWithDesk(draft)) ?? undefined);
}

export function deleteShow(state: GameState, showId: Id): ActionResult {
  return act(state, (draft) => {
    const show = draft.shows.find((s) => s.id === showId);
    if (!show) return fail('That show doesn’t exist.');
    if (saleOf(draft, showId)) return fail(saleRefusal(draft, showId)!);
    const contract = draft.contracts.find((c) => c.showId === showId);
    if (contract) settleContract(draft, contract, `“${show.name}” was cancelled`);
    endMakegoodsOf(draft, showId);
    // Boxes left on a cancelled show clear at a fifth of what they cost (0.21.0, #362).
    clearItemsOf(draft, showId, `“${show.name}”`);
    draft.shows = draft.shows.filter((s) => s.id !== showId);
    draft.campaigns = draft.campaigns.filter((c) => c.targetId !== showId);
    delete draft.promotion[showId];
    // An engineer making jingles for it stops (0.25.0, #582).
    for (const e of draft.employees) if (e.task?.showId === showId) e.task = null;
    for (const channel of draft.channels) {
      channel.schedule = channel.schedule.map((id) => (id === showId ? null : id));
    }
  });
}

/** An audio engineer starts a jingle for a TV show (0.25.0, #583): ten days or so of work, no money; see sim/jingles.ts. */
export function startTvJingle(state: GameState, showId: Id, engineerId: Id): ActionResult {
  return act(state, (draft) => {
    const blocked = tvJingleBlocker(draft, showId, engineerId);
    if (blocked) return fail(blocked);
    beginTvJingle(draft, showId, engineerId);
  });
}

export function revampShow(state: GameState, showId: Id): ActionResult {
  return act(state, (draft) => {
    const show = draft.shows.find((s) => s.id === showId);
    if (!show) return fail('That show doesn’t exist.');
    if (hasFormat(show.genre)) return fail('Its writers make this show: change its format instead.');
    if (hasSwappableSegments(show.genre)) return fail('Swap a segment instead.');
    if (show.freshness >= 1) return fail('This show is already fresh.');
    const paid = pay(draft, REVAMP_COST, 'revamps');
    if (paid) return paid;
    show.freshness = 1;
  });
}

/** How many acts the format changes, and what a rewrite of them brings back: `perAct` each, half to all of it by the writing (0.22.0, #260). */
export function rewriteGain(state: GameState, show: Show, format: Format): { changed: number; gain: number } {
  const old = show.format ?? defaultFormat(show.genre);
  const changed = old ? ACTS.filter((a) => old[a.id] !== format[a.id]).length : 0;
  const gain = Math.min(changed * FORMAT.perAct * (0.5 + 0.5 * showQuality(state, show).writing), 1 - show.freshness);
  return { changed, gain: Math.max(0, gain) };
}

/** The day a show's format can be rewritten again, or null if it can be now. */
export function nextRewrite(show: Show): number | null {
  return show.formatChangedOn == null ? null : show.formatChangedOn + FORMAT.cooldownDays;
}

/** Rewrites a show's acts (0.22.0, #260): the freshness comes back by what changed and how good the writing is, at most every `cooldownDays`. It costs no money. */
export function rewriteShow(state: GameState, showId: Id, format: Format): ActionResult {
  return act(state, (draft) => {
    const show = draft.shows.find((s) => s.id === showId);
    if (!show) return fail('That show doesn’t exist.');
    if (!hasFormat(show.genre)) return fail('This show has no format: revamp it instead.');
    if (!validFormat(show.genre, format)) return fail('Pick one option of this show’s own for each act.');
    const { changed, gain } = rewriteGain(draft, show, format);
    if (changed === 0) return fail('Change at least one act first.');
    const next = nextRewrite(show);
    if (next !== null && draft.day < next) return fail(`You can rewrite it again on ${formatDate(next)}.`);
    show.freshness = Math.min(1, show.freshness + gain);
    show.format = { ...format };
    show.formatChangedOn = draft.day;
  });
}

/** How many segments change story genre, and what swapping them brings back: `changed / count` of SEGMENTS.swapFull, half to all of it by the skill of the journalists on them (0.25.0, #717). */
export function swapGain(state: GameState, show: Show, segments: readonly Segment[]): { changed: number; gain: number } {
  const spec = segmentsOf(show.genre);
  const old = show.segments ?? defaultSegments(show.genre, []) ?? [];
  if (!spec) return { changed: 0, gain: 0 };
  const swapped = segments.filter((s, i) => old[i]?.genre !== s.genre);
  const skills = swapped.flatMap((s) => s.journalistIds).map((id) => (state.employees.find((e) => e.id === id)?.skill ?? 0) / 100);
  const skill = skills.length ? skills.reduce((a, b) => a + b, 0) / skills.length : 0;
  const gain = Math.min((swapped.length / spec.count) * SEGMENTS.swapFull * (0.5 + 0.5 * skill), 1 - show.freshness);
  return { changed: swapped.length, gain: Math.max(0, gain) };
}

/** The day a show's segments can be swapped again, or null if it can be now. */
export function nextSwap(show: Pick<Show, 'segmentsChangedOn'>): number | null {
  return show.segmentsChangedOn == null ? null : show.segmentsChangedOn + SEGMENTS.cooldownDays;
}

/**
 * Swaps the segments of a news or talk show (0.25.0, #717): the story genre of each and the journalists on it. It costs no money; freshness comes back by what
 * changed (see `swapGain`), at most every `cooldownDays`. Each segment needs a journalist who works on the show already or has a free hand, and an investigative one
 * a medior or a senior. The show's staff becomes the journalists on the segments.
 */
export function swapSegments(state: GameState, showId: Id, segments: Segment[]): ActionResult {
  return act(state, (draft) => {
    const show = draft.shows.find((s) => s.id === showId);
    if (!show) return fail('That show doesn’t exist.');
    const spec = segmentsOf(show.genre);
    if (!spec) return fail('This show has no segments.');
    if (spec.fixed) return fail('A sports show only covers sport.');
    const bad = segmentsShapeError(show.genre, segments);
    if (bad) return fail(bad);
    const { changed, gain } = swapGain(draft, show, segments);
    if (changed === 0) return fail('Change the story genre of at least one segment first.');
    const next = nextSwap(show);
    if (next !== null && draft.day < next) return fail(`You can swap again on ${formatDate(next)}.`);
    for (const segment of segments) {
      if (segment.journalistIds.length === 0) return fail('Every segment needs a journalist.');
      for (const id of segment.journalistIds) {
        const person = draft.employees.find((e) => e.id === id);
        if (person?.role !== 'journalist') return fail('Only journalists can work on a segment.');
        const limit = showLimit(person);
        if (!show.staffIds.includes(id) && showLoad(draft, id) >= limit) return fail(`${person.name} already works on ${limit} shows.`);
      }
    }
    const investigative = investigativeError(draft, segments, show.segments);
    if (investigative) return fail(investigative);
    const staffIds = segmentStaff(segments);
    freshWork(draft, staffIds.filter((id) => !show.staffIds.includes(id)));
    show.segments = segments.map((s) => ({ genre: s.genre, journalistIds: [...s.journalistIds] }));
    show.staffIds = staffIds;
    show.freshness = Math.min(1, show.freshness + gain);
    show.segmentsChangedOn = draft.day;
  });
}

/** Turns the weather and the traffic report of a news show on or off (0.25.0, #717). It costs nothing. */
export function setShowSwitches(state: GameState, showId: Id, switches: { weatherOn?: boolean; trafficOn?: boolean }): ActionResult {
  return act(state, (draft) => {
    const show = draft.shows.find((s) => s.id === showId);
    if (!show) return fail('That show doesn’t exist.');
    if (show.genre !== 'news' && show.genre !== 'tvNews') return fail('Only a news show has a weather and traffic report.');
    if (switches.weatherOn !== undefined) show.weatherOn = switches.weatherOn;
    if (switches.trafficOn !== undefined) show.trafficOn = switches.trafficOn;
  });
}

/** A consultant runs a brainstorm for a channel (0.21.0, #252): every show of yours in its slots is fresh again, for less than revamping them one by one. */
export function callBrainstorm(state: GameState, channelId: Id): ActionResult {
  return act(state, (draft) => {
    const blocked = brainstormBlocker(draft, channelId);
    if (blocked) return fail(blocked);
    holdBrainstorm(draft, channelId);
  });
}

/** Puts a show in a slot (moving it if it was scheduled elsewhere), or clears the slot with null. */
export function scheduleShow(state: GameState, channelId: Id, slot: number, showId: Id | null): ActionResult {
  return act(state, (draft) => {
    const channel = draft.channels.find((c) => c.id === channelId);
    if (!channel) return fail('That channel doesn’t exist.');
    if (slot < 0 || slot >= SLOTS.length) return fail('That time slot doesn’t exist.');
    if (showId === null) {
      channel.schedule[slot] = null;
      return;
    }
    const show = draft.shows.find((s) => s.id === showId);
    if (!show) return fail('That show doesn’t exist.');
    if (getGenre(show.genre).medium !== channel.medium) return fail('That show is for a different medium.');
    if (saleOf(draft, showId)) return fail(saleRefusal(draft, showId)!);
    if (!canAirIn(getGenre(show.genre), slot)) return fail(`The ${getGenre(show.genre).name.toLowerCase()} can only go in the morning slot.`);
    const limit = genreLimitConflict(draft, channel, show);
    if (limit) return fail(limit);
    // A sponsor that is exclusive, or has an exclusive rival, can't be moved onto that rival's channel (0.21.0, #361).
    const contract = draft.contracts.find((c) => c.showId === showId);
    const rival = contract && exclusivityRefusal(draft, contract.sponsor, contract.exclusive, showId, channel);
    if (rival) return fail(rival);
    for (const c of draft.channels) c.schedule = c.schedule.map((id) => (id === showId ? null : id));
    channel.schedule[slot] = showId;
    const conflict = slotConflict(draft, show);
    if (conflict) return fail(conflict);
  });
}
