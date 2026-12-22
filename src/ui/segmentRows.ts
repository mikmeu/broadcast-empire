// The segment rows of the show form (0.25.0, #718): which segments a form starts with, what ticking a journalist does to them, the staff they make
// up, and which rows go on top (weather and traffic). Kept apart from the form so it can be tested; like salesTabs.ts it holds no React.

import { getStoryGenre, segmentsOf, type GenreId, type Segment, type StoryGenre } from '../config/genres';
import { AUDIENCES } from '../config/world';
import type { GameState, Show } from '../sim/state';
import type { IconName } from './Icon';

/** The segments a form starts with: the show's own when its genre is the one it has, else the genre's defaults with nobody on them. None for a genre without segments. */
export function startSegments(genre: GenreId, show?: Pick<Show, 'genre' | 'segments'> | null): Segment[] | undefined {
  const spec = segmentsOf(genre);
  if (!spec) return undefined;
  if (show && show.genre === genre && show.segments) return show.segments.map((s) => ({ genre: s.genre, journalistIds: [...s.journalistIds] }));
  return spec.defaults.map((g) => ({ genre: g, journalistIds: [] }));
}

/** The segments with a journalist ticked or unticked on one of them. */
export function toggleJournalist(segments: readonly Segment[], index: number, id: string): Segment[] {
  return segments.map((s, i) => {
    if (i !== index) return { genre: s.genre, journalistIds: [...s.journalistIds] };
    return { genre: s.genre, journalistIds: s.journalistIds.includes(id) ? s.journalistIds.filter((x) => x !== id) : [...s.journalistIds, id] };
  });
}

/** The segments with one given another story genre. */
export const setSegmentGenre = (segments: readonly Segment[], index: number, genre: StoryGenre): Segment[] =>
  segments.map((s, i) => ({ genre: i === index ? genre : s.genre, journalistIds: [...s.journalistIds] }));

/** The segments with one moved to another place (#754): it takes its story genre and its journalists with it. */
export function moveSegment(segments: readonly Segment[], from: number, to: number): Segment[] {
  const copy = segments.map((s) => ({ genre: s.genre, journalistIds: [...s.journalistIds] }));
  if (from === to || from < 0 || to < 0 || from >= copy.length || to >= copy.length) return copy;
  copy.splice(to, 0, ...copy.splice(from, 1));
  return copy;
}

/** The icon of each story genre on the card's buttons (#754). */
export const STORY_GENRE_ICONS: Record<StoryGenre, IconName> = {
  economy: 'story-economy',
  politics: 'story-politics',
  sports: 'story-sports',
  culture: 'story-culture',
  entertainment: 'story-entertainment',
  crime: 'story-crime',
  investigative: 'story-investigative',
};

/** Whether a journalist has no room for this show: on as many other shows as their grade allows, and not on this one already. */
export const journalistFull = (loadElsewhere: number, limit: number, onThisShow: boolean): boolean => loadElsewhere >= limit && !onThisShow;

/** The people on the segments, each once, in order: the show's staff. */
export const staffOfSegments = (segments: readonly Segment[]): string[] => [...new Set(segments.flatMap((s) => s.journalistIds))];

/** How many segments a journalist is on. */
export const segmentsOnCount = (segments: readonly Segment[], id: string): number => segments.filter((s) => s.journalistIds.includes(id)).length;

/** The names of the audiences that prefer a story genre, or an empty list; a genre everyone likes names nobody in particular. */
export const audiencesPreferring = (genre: StoryGenre): string[] => AUDIENCES.filter((a) => a.prefers === genre).map((a) => a.name);

/** What is said beside a story genre in the picker: who it is for. */
export function genreNote(genre: StoryGenre): string {
  if (getStoryGenre(genre).everyone) return 'everyone likes it';
  const names = audiencesPreferring(genre);
  return names.length > 0 ? `${names.join(' and ')} prefer it` : '';
}

/** Whether a segment is investigative with nobody on it who is a medior or a senior (the form warns; the game refuses). */
export function lacksSeniorInvestigator(segment: Segment, gradeOf: (id: string) => string | undefined): boolean {
  return segment.genre === 'investigative' && !segment.journalistIds.some((id) => gradeOf(id) === 'medior' || gradeOf(id) === 'senior');
}

/** The segments a journalist works, by show: the story genres on each show's segments they are on. Shows without segments are left out. */
export function segmentsWorked(shows: readonly Pick<Show, 'name' | 'segments'>[], id: string): { show: string; genres: StoryGenre[] }[] {
  return shows
    .map((s) => ({ show: s.name, genres: (s.segments ?? []).filter((g) => g.journalistIds.includes(id)).map((g) => g.genre) }))
    .filter((w) => w.genres.length > 0);
}

/** What the Staff screen says of the segments a journalist works: the genres and the show for up to two, else a count ("Politics, Crime on “The Evening News”", "5 segments"). */
export function segmentsLine(worked: readonly { show: string; genres: StoryGenre[] }[]): string | null {
  const total = worked.reduce((n, w) => n + w.genres.length, 0);
  if (total === 0) return null;
  if (total > 2) return `${total} segments`;
  return worked.map((w) => `${w.genres.map((g) => getStoryGenre(g).name).join(', ')} on “${w.show}”`).join('; ');
}

/** The rows that go on top of a news show's segments: the weather when the company has a weather studio, the traffic when it has the helicopter. None for any other show. */
export function topRows(game: Pick<GameState, 'rooms' | 'helicopter'>, genre: GenreId): { weather: boolean; traffic: boolean } {
  const news = genre === 'news' || genre === 'tvNews';
  return { weather: news && game.rooms.some((r) => r.type === 'weatherStudio'), traffic: news && game.helicopter !== null };
}
