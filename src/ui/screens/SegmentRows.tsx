import { useState } from 'react';
import { INVESTIGATIONS } from '../../config/balance';
import { BEAT_NAMES, STORY_GENRES, getStoryGenre, segmentsOf, type GenreId, type Segment } from '../../config/genres';
import { SENIORITY_NAMES } from '../../sim/grades';
import { formatDate } from '../../sim/calendar';
import { beatFit, showLimit, showLoad } from '../../sim/broadcast';
import { onInvestigation } from '../../sim/investigations';
import { nextSwap, setShowSwitches, swapGain, swapSegments } from '../../sim/actions';
import { weatherStudioOf } from '../../sim/weather';
import type { Employee, GameState, Show } from '../../sim/state';
import { PeoplePicker, Tag } from '../components';
import { formatPercent } from '../format';
import { useGameStore } from '../store';
import { genreNote, journalistFull, lacksSeniorInvestigator, setSegmentGenre, startSegments, staffOfSegments, toggleJournalist, topRows } from '../segmentRows';

/** The weather and traffic switches of a news show, as they are on the form and on the card. A missing value is on. */
interface Switches {
  weatherOn?: boolean;
  trafficOn?: boolean;
}

/** The two rows on top of a news show's segments (0.25.0, #718): weather with a weather studio, traffic with the helicopter. Each is a switch, on unless turned off. */
function TopSegments({ game, genreId, studioId, value, onChange }: { game: GameState; genreId: GenreId; studioId: string | null; value: Switches; onChange: (patch: Switches) => void }) {
  const rows = topRows(game, genreId);
  if (!rows.weather && !rows.traffic) return null;
  const paired = studioId !== null && weatherStudioOf(game, studioId) !== undefined;
  return (
    <div className="stack-sm">
      {rows.weather && (
        <label className="checkbox segment-top" data-guide="segment-weather">
          <input type="checkbox" checked={value.weatherOn !== false} onChange={() => onChange({ weatherOn: value.weatherOn === false })} />
          <strong>Weather</strong>
          <span className="muted small">{paired ? 'From the weather studio next to this studio.' : 'Your weather studio is not next to this studio, so it lifts nothing here.'}</span>
        </label>
      )}
      {rows.traffic && (
        <label className="checkbox segment-top" data-guide="segment-traffic">
          <input type="checkbox" checked={value.trafficOn !== false} onChange={() => onChange({ trafficOn: value.trafficOn === false })} />
          <strong>Traffic</strong>
          <span className="muted small">From the helicopter; it lifts the show only in the rush-hour slots.</span>
        </label>
      )}
    </div>
  );
}

/**
 * The segments of a news, sports or talk show (0.25.0, #718): one row each with its story genre and the journalists on it, and on a news show the weather and
 * traffic on top. `fixedGenres` keeps the story genres as they are (a show that is there already swaps them on its card, a sports show only covers sport).
 */
export function SegmentRows({
  game,
  genreId,
  segments,
  onChange,
  staff,
  loadElsewhere,
  fixedGenres,
  fixedNote,
  studioId,
  switches,
  onSwitches,
  peopleReadOnly,
}: {
  game: GameState;
  genreId: GenreId;
  segments: Segment[];
  onChange: (segments: Segment[]) => void;
  staff: Employee[];
  loadElsewhere: (id: string) => number;
  fixedGenres: boolean;
  fixedNote?: string;
  studioId: string | null;
  switches: Switches;
  onSwitches: (patch: Switches) => void;
  /** Show the journalists as names, not pickers (the card; they are changed in the show's window, #750). */
  peopleReadOnly?: boolean;
}) {
  const onShow = staffOfSegments(segments);
  const gradeOf = (id: string) => game.employees.find((e) => e.id === id)?.seniority;
  return (
    <fieldset className="stack-sm">
      <legend>
        Segments ({onShow.length} journalist{onShow.length === 1 ? '' : 's'} on {segments.length})
      </legend>
      <TopSegments game={game} genreId={genreId} studioId={studioId} value={switches} onChange={onSwitches} />
      {staff.length === 0 && <span className="muted small">Hire journalists on the Staff screen.</span>}
      {segments.map((segment, index) => {
        const info = getStoryGenre(segment.genre);
        return (
          <div key={index} className="segment-row" data-guide={`segment-${index}`}>
            <div className="segment-pick">
              <span className="muted small">Segment {index + 1}</span>
              {fixedGenres ? (
                <strong>{info.name}</strong>
              ) : (
                <select value={segment.genre} aria-label={`Story genre of segment ${index + 1}`} onChange={(e) => onChange(setSegmentGenre(segments, index, e.target.value as Segment['genre']))}>
                  {STORY_GENRES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              )}
              <span className="muted small">
                {genreNote(segment.genre)}
                {fixedGenres && fixedNote ? ` · ${fixedNote}` : ''}
              </span>
              {lacksSeniorInvestigator(segment, gradeOf) && <Tag tone="warning">Needs a medior or a senior</Tag>}
            </div>
            <div className="stack-sm">
              {peopleReadOnly ? (
                <span>
                  {segment.journalistIds.length === 0
                    ? 'Nobody yet'
                    : segment.journalistIds.map((id) => game.employees.find((e) => e.id === id)?.name ?? 'Gone').join(', ')}
                </span>
              ) : (
              <PeoplePicker
                label={`Journalists of segment ${index + 1}`}
                people={staff.map((p) => {
                  const checked = segment.journalistIds.includes(p.id);
                  const limit = showLimit(p);
                  const fit = beatFit(p, info.beat);
                  const mentor =
                    p.seniority === 'junior' && checked ? staff.find((m) => m.seniority !== 'junior' && m.beat === info.beat && segment.journalistIds.includes(m.id)) : undefined;
                  const full = journalistFull(loadElsewhere(p.id), limit, onShow.includes(p.id));
                  return {
                    id: p.id,
                    name: p.name,
                    full,
                    title: full ? `${p.name} is on ${limit} of ${limit} shows` : undefined,
                    picked: checked,
                    guide: `crew-${p.id}`,
                    lines: [
                      [p.seniority && SENIORITY_NAMES[p.seniority], p.beat && BEAT_NAMES[p.beat]].filter(Boolean).join(' · '),
                      fit < 1 ? <Tag tone="warning">{Math.round(fit * 100)}% here</Tag> : `${Math.round(fit * 100)}% here`,
                      `skill ${p.skill} · ${loadElsewhere(p.id) + (onShow.includes(p.id) ? 1 : 0)}/${limit} shows`,
                      ...(full ? [<Tag tone="warning">full</Tag>] : []),
                      ...(mentor ? [`learns from ${mentor.name}`] : []),
                      ...(onInvestigation(game, p.id) ? [<Tag tone="warning">on an investigation, {Math.round(INVESTIGATIONS.mediorWork * 100)}% here</Tag>] : []),
                    ].filter(Boolean),
                  };
                })}
                onPick={(id) => onChange(toggleJournalist(segments, index, id))}
              />
              )}
            </div>
          </div>
        );
      })}
      <span className="muted small">
        {segmentsOf(genreId)?.fixed
          ? 'A sports show only covers sport.'
          : 'A journalist works a segment in full on their own beat; the story genre sets the beat. Investigative needs a medior or a senior.'}
      </span>
    </fieldset>
  );
}

/** A news or talk show's segments on its card: the story genre picks are a draft until Swap (journalists are changed in the show's window), which brings back freshness once a month and costs nothing; a sports show just shows its one. */
export function ShowSegments({ game, show }: { game: GameState; show: Show }) {
  const run = useGameStore((s) => s.run);
  const current = show.segments ?? startSegments(show.genre) ?? [];
  const [draft, setDraft] = useState<Segment[]>(current);
  // A swap that went through (or segments that changed any other way, as in the form) are the new starting point.
  const key = current.map((s) => `${s.genre}:${s.journalistIds.join(',')}`).join('/');
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setDraft(current);
  }
  const spec = segmentsOf(show.genre);
  if (!spec) return null;
  const swappable = !spec.fixed;
  const staff = game.employees.filter((e) => e.role === 'journalist').sort((a, b) => b.skill - a.skill);
  const loadElsewhere = (id: string) => showLoad(game, id) - (show.staffIds.includes(id) ? 1 : 0);
  const { changed, gain } = swapGain(game, show, draft);
  const next = nextSwap(show);
  const waiting = next !== null && game.day < next;
  const empty = draft.some((s) => s.journalistIds.length === 0);
  return (
    <div className="field">
      <SegmentRows
        game={game}
        genreId={show.genre}
        segments={draft}
        onChange={setDraft}
        staff={staff}
        loadElsewhere={loadElsewhere}
        fixedGenres={!swappable}
        studioId={show.studioId}
        switches={{ weatherOn: show.weatherOn, trafficOn: show.trafficOn }}
        onSwitches={(patch) => run((s) => setShowSwitches(s, show.id, patch))}
        peopleReadOnly
      />
      <span className="muted small">Change who is on each segment with Edit.</span>
      {swappable && (
        <button type="button" disabled={changed === 0 || waiting || empty} title={empty ? 'Every segment needs a journalist' : 'Changes the segments you picked, at no cost'} onClick={() => run((s) => swapSegments(s, show.id, draft))}>
          {waiting ? `Swap again on ${formatDate(next!)}` : changed === 0 ? 'Swap · pick another genre' : `Swap segments · +${formatPercent(gain)} freshness`}
        </button>
      )}
    </div>
  );
}
