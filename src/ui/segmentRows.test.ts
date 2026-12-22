import { describe, expect, it } from 'vitest';
import { STORY_GENRES, type Segment } from '../config/genres';
import { STORY_GENRE_ICONS, audiencesPreferring, moveSegment, genreNote, journalistFull, lacksSeniorInvestigator, segmentsLine, segmentsWorked, setSegmentGenre, startSegments, staffOfSegments, toggleJournalist, topRows } from './segmentRows';

const seg = (genre: Segment['genre'], ...journalistIds: string[]): Segment => ({ genre, journalistIds });

describe('a journalist with no room left (#752)', () => {
  it('is full at the limit on other shows, not below it, and never for a show they are already on', () => {
    expect(journalistFull(2, 2, false)).toBe(true);
    expect(journalistFull(2, 3, false)).toBe(false);
    expect(journalistFull(2, 2, true)).toBe(false);
  });
});

describe('dragging a segment to another place (#754)', () => {
  const base = [seg('politics', 'a', 'b'), seg('economy', 'c'), seg('crime', 'd'), seg('culture', 'e')];

  it('takes its genre and journalists along', () => {
    const next = moveSegment(base, 0, 2);
    expect(next.map((s) => s.genre)).toEqual(['economy', 'crime', 'politics', 'culture']);
    expect(next.map((s) => s.journalistIds)).toEqual([['c'], ['d'], ['a', 'b'], ['e']]);
    expect(base[0]!.genre).toBe('politics');
  });

  it('changes nothing when moved to its own place or out of range', () => {
    expect(moveSegment(base, 1, 1)).toEqual(base);
    expect(moveSegment(base, 1, 9)).toEqual(base);
  });

  it('has an icon for every story genre', () => {
    for (const g of STORY_GENRES) expect(STORY_GENRE_ICONS[g.id]).toBe(`story-${g.id}`);
  });
});

describe('a swap built from the card (#750)', () => {
  it('changes only the story genre and keeps each segment’s journalists', () => {
    const base = [seg('politics', 'a', 'b'), seg('economy', 'c')];
    const next = setSegmentGenre(base, 1, 'crime');
    expect(next.map((s) => s.genre)).toEqual(['politics', 'crime']);
    expect(next.map((s) => s.journalistIds)).toEqual([['a', 'b'], ['c']]);
  });
});

describe('the segment rows of the show form (#718)', () => {
  it('start on the genre’s default segments with nobody on them, or on the show’s own', () => {
    expect(startSegments('news')!.map((s) => s.genre)).toEqual(['politics', 'economy', 'crime', 'investigative']);
    expect(startSegments('news')!.every((s) => s.journalistIds.length === 0)).toBe(true);
    expect(startSegments('sportsCommentary')!.map((s) => s.genre)).toEqual(['sports']);
    expect(startSegments('top40')).toBeUndefined();
    const own = { genre: 'talk' as const, segments: [seg('sports', 'a'), seg('culture')] };
    const copy = startSegments('talk', own)!;
    expect(copy).toEqual(own.segments);
    copy[0]!.journalistIds.push('b');
    expect(own.segments[0]!.journalistIds).toEqual(['a']);
    // Another genre than the show's starts over.
    expect(startSegments('news', own)!.map((s) => s.genre)).toEqual(['politics', 'economy', 'crime', 'investigative']);
  });

  it('tick and untick a journalist on one segment, leaving the rest as they were', () => {
    const base = [seg('politics', 'a'), seg('economy')];
    const on = toggleJournalist(base, 1, 'a');
    expect(on.map((s) => s.journalistIds)).toEqual([['a'], ['a']]);
    expect(base[1]!.journalistIds).toEqual([]);
    expect(toggleJournalist(on, 0, 'a').map((s) => s.journalistIds)).toEqual([[], ['a']]);
  });

  it('make a story genre and give the staff: everyone on any segment, once', () => {
    const base = [seg('politics', 'a', 'b'), seg('economy', 'b', 'c')];
    expect(setSegmentGenre(base, 1, 'crime').map((s) => s.genre)).toEqual(['politics', 'crime']);
    expect(base[1]!.genre).toBe('economy');
    expect(staffOfSegments(base)).toEqual(['a', 'b', 'c']);
  });

  it('name who prefers a story genre, and say when everyone likes it', () => {
    expect(audiencesPreferring('sports')).toEqual(['Teens', 'Workers']);
    expect(genreNote('sports')).toBe('Teens and Workers prefer it');
    expect(genreNote('economy')).toBe('Professionals prefer it');
    expect(genreNote('crime')).toBe('everyone likes it');
  });

  it('warn about an investigative segment with no medior or senior', () => {
    const grades: Record<string, string> = { a: 'junior', b: 'senior' };
    expect(lacksSeniorInvestigator(seg('investigative', 'a'), (id) => grades[id])).toBe(true);
    expect(lacksSeniorInvestigator(seg('investigative', 'a', 'b'), (id) => grades[id])).toBe(false);
    expect(lacksSeniorInvestigator(seg('crime', 'a'), (id) => grades[id])).toBe(false);
  });

  it('put the weather and the traffic on top of a news show only, when there is a studio or the helicopter', () => {
    const none = { rooms: [], helicopter: null };
    expect(topRows(none, 'news')).toEqual({ weather: false, traffic: false });
    const both = { rooms: [{ type: 'weatherStudio' }], helicopter: {} } as never;
    expect(topRows(both, 'tvNews')).toEqual({ weather: true, traffic: true });
    expect(topRows(both, 'talk')).toEqual({ weather: false, traffic: false });
    expect(topRows({ rooms: [], helicopter: {} } as never, 'news')).toEqual({ weather: false, traffic: true });
  });

  it('tell the Staff screen the segments a journalist works, or how many when there are more than two', () => {
    const shows = [
      { name: 'The Evening News', segments: [seg('politics', 'a'), seg('crime', 'a', 'b'), seg('economy', 'b')] },
      { name: 'Talk', segments: [seg('culture', 'a')] },
      { name: 'Old', segments: undefined },
    ];
    expect(segmentsLine(segmentsWorked(shows, 'b'))).toBe('Crime, Economy on “The Evening News”');
    expect(segmentsLine(segmentsWorked(shows, 'a'))).toBe('3 segments');
    expect(segmentsLine(segmentsWorked(shows, 'z'))).toBeNull();
  });
});
