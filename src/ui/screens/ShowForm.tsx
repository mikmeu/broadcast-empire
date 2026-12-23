import { useState, type ReactNode } from 'react';
import { DECOR, DRESSING, EDITORS, ENGINEER_TASKS, EPISODE_COST, SHOW_JINGLES, TV_JINGLES, EXTRA_PRODUCER, FORMAT, HOST_CONTRACTS, INVESTIGATIONS, JOURNALISTS, JURY_FAME_WEIGHT, JURY_SIZE, LEGAL, OFF_SPECIALTY_SKILL, RECORDED, REVAMP_COST, WRITERS, isRecorded } from '../../config/balance';
import { CAN_LOW_DAYS, canSupply, type CanSupply } from '../../sim/recording';
import { SENIORITY_NAMES } from '../../sim/grades';
import { ACTS, BEAT_NAMES, FORMATS, GENRES, crewWord, defaultFormat, getGenre, hasFormat, hasHost, hasSwappableSegments, isJournalistShow, lawsuitSource, segmentsOf, type Format, type Genre, type Segment } from '../../config/genres';
import { staffOfSegments, startSegments } from '../segmentRows';
import { SegmentRows, ShowSegments } from './SegmentRows';
import { ROOM_TYPE_NAMES, inText, type RoomType } from '../../config/office';
import { AUDIENCES, SLOT_NAMES, SLOTS, type Medium } from '../../config/world';
import { createShow, deleteShow, nextRewrite, revampShow, rewriteGain, rewriteShow, sellShow, setShowTone, startShowJingles, startTvJingle, updateShow, type ShowInput } from '../../sim/actions';
import { taskDays } from '../../sim/engineers';
import { showJingleBlocker, showJingleLift, tvJingleBlocker, tvJingleDays, tvJingleLift } from '../../sim/jingles';
import { formatDate } from '../../sim/calendar';
import { showsLeft } from '../../sim/hostContracts';
import { buyersFor, channelName, estimateSale, fightsYou, saleBlocker, saleOf } from '../../sim/deals';
import { isUnlocked } from '../../sim/unlocks';
import { standInFor } from '../../sim/backup';
import { beatFit, bestFreeHost, channelSpecialization, fitsGenre, hostSkill, hostTaken, isEdited, onJury, showLimit, showLoad, showQuality, talksOnly } from '../../sim/broadcast';
import { airingsByGenre, hasRecords, isLicensed, libraryCapacity, recordsOf } from '../../sim/content';
import { royaltyShare } from '../../sim/economy';
import { isStudioReady, roomName } from '../../sim/office';
import { genreAvailable } from '../../sim/tech';
import { unlockingTech } from '../../config/tech';
import { isAway, onStrike } from '../../sim/teams';
import type { Employee, GameState, Show, Tone } from '../../sim/state';
import { Empty, Meter, Panel, PeoplePicker, Tag } from '../components';
import { confirmThen } from '../ConfirmDialog';
import { formatMoney, formatPercent } from '../format';
import { Avatar } from '../Avatar';
import { Icon } from '../Icon';
import { roomPicture } from '../RoomKinds';
import { useGame, useGameStore } from '../store';
import { useOnAir } from '../onAir';
import { useShowForm } from '../showFormView';
import type { ScreenProps } from '../App';
import { onInvestigation } from '../../sim/investigations';
import { ShowAppeal, ShowAudience, ShowCan, ShowEarnings, ShowTitles } from './ShowInsight';

function slotOf(game: GameState, showId: string): string | null {
  for (const channel of game.channels) {
    const slot = channel.schedule.indexOf(showId);
    if (slot >= 0) return `${channel.name} · ${SLOT_NAMES[SLOTS[slot]!]}`;
  }
  return null;
}

const TONES: { id: Tone; label: string }[] = [
  { id: 'careful', label: 'Careful' },
  { id: 'normal', label: 'Normal' },
  { id: 'bold', label: 'Bold' },
];

/**
 * How bold a show is (0.19.0): three buttons that stay on one row, and a line of their own under them
 * on what each risks. Only for the genres that can be sued.
 */
export function ToneChoice({ genre, value, onChange }: { genre: Genre; value: Tone; onChange: (tone: Tone) => void }) {
  const source = lawsuitSource(genre.id);
  if (!source) return null;
  const sued = (tone: Tone) => `${Math.round(LEGAL.chance[source] * LEGAL.tone[tone] * 1000) / 10}%`;
  return (
    <div className="field">
      <span className="field-label">How bold</span>
      <div className="choices tones" role="radiogroup" aria-label="How bold the show is">
        {TONES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={t.id === value} className={t.id === value ? 'choice active' : 'choice'} data-guide={`tone-${t.id}`} onClick={() => onChange(t.id)}>
            <strong>{t.label}</strong>
          </button>
        ))}
      </div>
      <span className="muted small">
        Bold draws {formatPercent(LEGAL.appeal.bold - 1)} more of the audience, careful {formatPercent(1 - LEGAL.appeal.careful)} less. Each month the show is on the air it risks a
        {source === 'libel' ? ' libel' : 'n injury'} lawsuit: {sued('careful')} careful, {sued('normal')} normal, {sued('bold')} bold.
      </span>
    </div>
  );
}

/**
 * The format of a show its writers lead (0.22.0, #260): the five acts, each with the options of its genre. The signature option says how much more
 * it draws. `children` go under the acts (the Rewrite button on a show's card).
 */
export function FormatChoice({ genre, value, onChange, children }: { genre: Genre; value: Format; onChange: (format: Format) => void; children?: ReactNode }) {
  const acts = FORMATS[genre.id];
  if (!acts) return null;
  return (
    <div className="field">
      <span className="field-label">The format</span>
      {ACTS.map((act) => (
        <div key={act.id} className="stack-sm">
          <span className="muted small">{act.name}</span>
          <div className="choices acts" role="radiogroup" aria-label={act.name}>
            {acts[act.id].options.map((o) => (
              <button key={o.id} type="button" role="radio" aria-checked={o.id === value[act.id]} className={o.id === value[act.id] ? 'choice active' : 'choice'} data-guide={`act-${act.id}-${o.id}`} onClick={() => onChange({ ...value, [act.id]: o.id })}>
                <strong>{o.name}</strong>
                {acts[act.id].signature === o.id && <span className="small">draws {formatPercent(FORMAT.signature - 1)} more</span>}
              </button>
            ))}
          </div>
        </div>
      ))}
      {children}
    </div>
  );
}

/** A show's format on its card: the picks are a draft until Rewrite, which brings back freshness once in a while and costs nothing. */
function ShowFormat({ game, show }: { game: GameState; show: Show }) {
  const run = useGameStore((s) => s.run);
  const genre = getGenre(show.genre);
  const current = show.format ?? defaultFormat(show.genre)!;
  const [draft, setDraft] = useState<Format>(current);
  // A rewrite that went through (or a format that changed any other way) is the new starting point.
  const key = ACTS.map((a) => current[a.id]).join('/');
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setDraft(current);
  }
  const { changed, gain } = rewriteGain(game, show, draft);
  const next = nextRewrite(show);
  const waiting = next !== null && game.day < next;
  return (
    <FormatChoice genre={genre} value={draft} onChange={setDraft}>
      <button type="button" disabled={changed === 0 || waiting} title="Changes the acts you picked, at no cost" onClick={() => run((s) => rewriteShow(s, show.id, draft))}>
        {waiting ? `Rewrite again on ${formatDate(next!)}` : changed === 0 ? 'Rewrite · pick another option' : `Rewrite · +${formatPercent(gain)} freshness`}
      </button>
    </FormatChoice>
  );
}

/** The can of a show made in advance in one line: episodes, scripts, the pace of the writers against the airings, and a tag when it runs low (0.25.0, #590). */
function CanLine({ supply }: { supply: CanSupply }) {
  const week = (n: number) => Math.round(n * 10) / 10;
  const empty = supply.episodes <= 0 && supply.airsPerWeek > 0;
  const low = !empty && supply.days <= CAN_LOW_DAYS && supply.airsPerWeek > 0;
  return (
    <div className="small">
      <span className="muted">
        In the can: {supply.episodes} episode{supply.episodes === 1 ? '' : 's'} at {formatPercent(supply.quality)} · {Math.floor(supply.scripts)} script{Math.floor(supply.scripts) === 1 ? '' : 's'} · writes {week(supply.scriptsPerWeek)} a week
        {supply.airsPerWeek > 0 ? `, airs ${supply.airsPerWeek}` : ''}
      </span>{' '}
      {empty && <Tag tone="danger">Can empty: airs its own rerun</Tag>}
      {low && <Tag tone="warning">Can lasts {supply.days} more day{supply.days === 1 ? '' : 's'}</Tag>}
    </div>
  );
}

/** A show in full: what it is made of, how good it is, and the buttons to change, revamp or cancel it. */
/** Jingles for one radio show (0.25.0, #582): the engineer of its station makes them in a day or so; the show airs fresher for a couple of weeks. */
function ShowJingles({ game, show }: { game: GameState; show: Show }) {
  const run = useGameStore((s) => s.run);
  const channel = game.channels.find((c) => c.medium === 'radio' && c.schedule.includes(show.id));
  if (!channel || !channel.engineerId || getGenre(show.genre).medium !== 'radio' || isLicensed(show.genre)) return null;
  const engineer = game.employees.find((e) => e.id === channel.engineerId);
  const blocker = showJingleBlocker(game, show.id, channel.id);
  const lift = showJingleLift(game, show, channel);
  const days = engineer ? taskDays('showJingles', engineer.skill) : ENGINEER_TASKS.days.showJingles;
  const size = channelSpecialization(game, channel) === 'Music' ? SHOW_JINGLES.musicLift : SHOW_JINGLES.lift;
  const working = engineer?.task?.kind === 'showJingles' && engineer.task.showId === show.id ? engineer.task.daysLeft : null;
  const left = show.jingleOn != null ? SHOW_JINGLES.fade - (game.day - show.jingleOn) : 0;
  const status =
    working !== null
      ? `Being made, ${working} working ${working === 1 ? 'day' : 'days'} left`
      : lift > 0
        ? `+${Math.round(lift * 100)}% fresh for ${left} more ${left === 1 ? 'day' : 'days'}`
        : 'No jingles on air';
  return (
    <div className="row show-jingles">
      <span className="muted">{status}</span>
      <button onClick={() => run((s) => startShowJingles(s, channel.id, show.id))} disabled={blocker !== null} title={blocker ?? `${days} working ${days === 1 ? 'day' : 'days'}, free: up to +${Math.round(size * 100)}% fresh, fading over ${SHOW_JINGLES.fade} days`}>
        Show jingles
      </button>
    </div>
  );
}

/** A jingle for a TV show (0.25.0, #583): any audio engineer at a desk makes it, in days; the show airs fresher for three years, fading, and a new one can be made after that. */
function TvJingle({ game, show }: { game: GameState; show: Show }) {
  const run = useGameStore((s) => s.run);
  const engineers = game.employees.filter((e) => e.role === 'engineer').sort((a, b) => b.skill - a.skill);
  const [picked, setPicked] = useState<string>('');
  if (getGenre(show.genre).medium !== 'tv' || isLicensed(show.genre) || engineers.length === 0) return null;
  const maker = game.employees.find((e) => e.task?.kind === 'tvJingle' && e.task.showId === show.id);
  const chosen = engineers.find((e) => e.id === picked) ?? engineers.find((e) => tvJingleBlocker(game, show.id, e.id) === null) ?? engineers[0]!;
  const blocker = tvJingleBlocker(game, show.id, chosen.id);
  const days = tvJingleDays(chosen.skill);
  const lift = tvJingleLift(game, show);
  const status = maker?.task
    ? `Being made by ${maker.name}, ${maker.task.daysLeft} working ${maker.task.daysLeft === 1 ? 'day' : 'days'} left`
    : show.jingleOn != null
      ? `Made ${formatDate(show.jingleOn)}${lift > 0 ? `, +${Math.round(lift * 100)}% fresh` : ''}, next from ${formatDate(show.jingleOn + TV_JINGLES.every)}`
      : 'No jingle yet';
  return (
    <div className="row show-jingles">
      <span className="muted">Jingle: {status}</span>
      <select value={chosen.id} onChange={(e) => setPicked(e.target.value)} aria-label="Audio engineer">
        {engineers.map((e) => {
          const why = tvJingleBlocker(game, show.id, e.id);
          return (
            <option key={e.id} value={e.id}>
              {e.name} · skill {Math.round(e.skill)}
              {why && e.id !== chosen.id ? ' · busy' : ''}
            </option>
          );
        })}
      </select>
      <button onClick={() => run((s) => startTvJingle(s, show.id, chosen.id))} disabled={blocker !== null} title={blocker ?? `${days} working ${days === 1 ? 'day' : 'days'}, free: +${Math.round(TV_JINGLES.lift * 100)}% fresh, fading over three years`}>
        Make a jingle
      </button>
    </div>
  );
}

export function ShowCard({ game, show, onEdit }: { game: GameState; show: Show; onEdit: () => void }) {
  const run = useGameStore((s) => s.run);
  const q = showQuality(game, show);
  const host = game.employees.find((e) => e.id === show.hostId);
  const slot = slotOf(game, show.id);
  const studio = show.studioId ? roomName(game, show.studioId) : 'none';
  const sponsor = game.contracts.find((c) => c.showId === show.id);
  const sale = saleOf(game, show.id);
  const owed = game.makegoods.find((m) => m.showId === show.id);
  const genre = getGenre(show.genre);
  const licensed = isLicensed(show.genre);
  const episode = EPISODE_COST[show.genre];
  const supply = isRecorded(show.genre) ? canSupply(game).find((c) => c.show.id === show.id) : undefined;
  const hosted = hasHost(genre);
  const writers = show.writerIds.length;
  const people = hosted ? `host ${host?.name ?? 'none'}` : `${writers === 0 ? 'no' : writers} writer${writers === 1 ? '' : 's'}`;

  return (
    <article className="show-card">
      <header>
        <div>
          <h3>
            {show.name} <Tag>{genre.medium === 'tv' ? 'TV' : 'Radio'}</Tag>
          </h3>
          <div className="muted small">
            {licensed
              ? `${genre.name} from the library · ${airingsByGenre(game).get(show.genre) ?? 0} airings left`
              : `${genre.name} · ${people} · ${show.staffIds.length} staff · studio ${studio}`}
            {episode ? ` · ${formatMoney(episode)} per ${supply ? 'new ' : ''}episode` : ''}
          </div>
        </div>
        <div className="tags">
          {sponsor && <Tag tone="good">Sponsored by {sponsor.sponsor}</Tag>}
          {owed && (
            <Tag tone="warning">
              {owed.daysLeft === undefined ? `Owes ${owed.sponsor} a make-good: choose in Sales` : `Free airtime for ${owed.sponsor}: no ad money for ${owed.daysLeft} more day${owed.daysLeft === 1 ? '' : 's'} on air`}
            </Tag>
          )}
          {talksOnly(game, genre) && <Tag tone="warning">No sports rights: buy them on Content</Tag>}
          {sale && <Tag tone="good">Sold to {channelName(game, sale)} until {formatDate(sale.endDay)}</Tag>}
          {slot ? <Tag>{slot}</Tag> : !sale && <Tag tone="warning">Not scheduled</Tag>}
        </div>
      </header>
      <div className="row show-actions">
        <button onClick={onEdit}><Icon name="edit" size={13} /> Edit</button>
        {!licensed && !hasFormat(show.genre) && !hasSwappableSegments(show.genre) && (
          <button
            onClick={() => run((s) => revampShow(s, show.id))}
            disabled={show.freshness >= 1}
            title="Resets freshness to 100%"
          >
            Revamp · {formatMoney(REVAMP_COST)}
          </button>
        )}
      </div>
      <ShowJingles game={game} show={show} />
      <TvJingle game={game} show={show} />
      {supply && <CanLine supply={supply} />}
      {q.problems.length > 0 ? (
        <div className="tags">{q.problems.map((p) => <Tag key={p} tone="danger">{supply ? `Can’t shoot: ${p}` : p}</Tag>)}</div>
      ) : licensed ? (
        <div className="quality-grid">
          <span>Best title</span>
          <Meter value={q.quality} label={`Quality ${formatPercent(q.quality)}`} />
          <span>{formatPercent(q.quality)}</span>
        </div>
      ) : (
        <div className="quality-grid">
          <span>{supply ? 'New episodes' : 'Quality'}</span>
          <Meter value={q.quality} label={`${supply ? 'New episodes' : 'Quality'} ${formatPercent(q.quality)}`} />
          <span>{formatPercent(q.quality)}</span>
          {supply && (
            <>
              <span title="What airs: the quality of the episodes in the can, fixed on the day they were shot">In the can</span>
              <Meter value={supply.quality} label={`In the can ${formatPercent(supply.quality)}`} />
              <span>{formatPercent(supply.quality)}</span>
            </>
          )}
          <span className="muted" title={hosted ? undefined : 'A show its writers make has no host: their writing counts in its place'}>{hosted ? 'Host' : 'Writers'}</span>
          <Meter value={q.host} tone="green" />
          <span className="muted">{formatPercent(q.host)}</span>
          <span className="muted">Production</span>
          <Meter value={q.production} tone="green" />
          <span className="muted">{formatPercent(q.production)}</span>
          <span className="muted" title="How up to date the studio's equipment is; halved while any of it is broken, and lower for a TV studio whose control room no technician works">Studio</span>
          <Meter value={q.studio} tone="green" />
          <span className="muted">{formatPercent(q.studio)}</span>
          <span className="muted">Freshness</span>
          <Meter value={show.freshness} tone="yellow" />
          <span className="muted">{formatPercent(show.freshness)}</span>
          <span className="muted" title="A clean studio and the morale of the host and staff">Conditions</span>
          <Meter value={q.conditions} tone="yellow" />
          <span className="muted">{formatPercent(q.conditions)}</span>
          {genre.writers && !genre.writers.lead && (
            <>
              <span className="muted" title={`Its writers make it up to ${formatPercent(WRITERS.bonus)} better, by how good they are`}>Writers</span>
              <Meter value={q.writing} tone="green" />
              <span className="muted">+{formatPercent(q.writers - 1)}</span>
            </>
          )}
          {isEdited(genre) && (
            <>
              <span className="muted" title={`Its video editor makes it up to ${formatPercent(EDITORS.bonus)} better, by how good they are`}>Editing</span>
              <Meter value={(q.edited - 1) / EDITORS.bonus} tone="green" />
              <span className="muted">+{formatPercent(q.edited - 1)}</span>
            </>
          )}
          {q.madeUp > 1 && (
            <>
              <span className="muted" title="The host is made up in a dressing room before the show">Make-up</span>
              <Meter value={1} tone="green" />
              <span className="muted">+{formatPercent(q.madeUp - 1)}</span>
            </>
          )}
          {q.recorded > 1 && (
            <>
              <span className="muted" title="Its audio engineer records jingles and promos for it in a recording booth">Jingles</span>
              <Meter value={1} tone="green" />
              <span className="muted">+{formatPercent(q.recorded - 1)}</span>
            </>
          )}
          {q.records > 1 && (
            <>
              <span className="muted" title="Record shelves in its studio give the host the records to choose from">Records</span>
              <Meter value={1} tone="green" />
              <span className="muted">+{formatPercent(q.records - 1)}</span>
            </>
          )}
          {q.audience > 1 && (
            <>
              <span className="muted" title="Audience seating in the studio lifts a sitcom, a kids' show or a game show">Studio audience</span>
              <Meter value={(q.audience - 1) * 10} tone="green" />
              <span className="muted">+{formatPercent(q.audience - 1)}</span>
            </>
          )}
        </div>
      )}
      <ShowEarnings game={game} show={show} />
      <ToneChoice genre={genre} value={show.tone} onChange={(tone) => run((s) => setShowTone(s, show.id, tone))} />
      {hasFormat(show.genre) && <ShowFormat game={game} show={show} />}
      {segmentsOf(show.genre) && <ShowSegments game={game} show={show} />}
      {licensed && <ShowTitles game={game} show={show} />}
      {supply && <ShowCan game={game} show={show} />}
      <ShowAppeal game={game} show={show} />
      <ShowAudience game={game} show={show} />
      <SellShow game={game} show={show} />
      <footer className="row">
        <button
          className="link danger"
          onClick={() => {
            const penalty = sponsor ? ` ${sponsor.sponsor} will charge the ${formatMoney(sponsor.penalty)} penalty.` : owed ? ` ${owed.sponsor} will charge ${owed.daysLeft === undefined ? 'the refund' : 'the rest of the penalty'}.` : '';
            confirmThen({ title: `Cancel “${show.name}”?`, text: penalty.trim() || undefined, confirm: 'Cancel it', danger: true }, () => run((s) => deleteShow(s, show.id)));
          }}
        >
          Cancel show
        </button>
      </footer>
    </article>
  );
}

/**
 * Sell a show that is on none of your channels to a rival channel (0.20.0, #148): each buyer with the slot they would give it and
 * about what you would get a month, taken from yesterday’s ads in that slot.
 */
function SellShow({ game, show }: { game: GameState; show: Show }) {
  const run = useGameStore((s) => s.run);
  const [open, setOpen] = useState(false);
  if (!isUnlocked(game, 'sales') || saleBlocker(game, show) !== null) return null;
  const buyers = buyersFor(game, show);
  return (
    <div className="stack-sm">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>Sell to another channel</button>
      {open && (
        <>
          <p className="muted small">
            A rival channel airs it in its weakest slot for a year, and you get a share of the ads it earns there. It needs someone in Sales at a desk.
          </p>
          {buyers.length === 0 && <Empty>No rival channel of this medium has a slot to give.</Empty>}
          {game.rivals.some(fightsYou) && (
            <p className="muted small">Fights you, and buys none of your shows: {game.rivals.filter(fightsYou).map((r) => r.name).join(', ')}.</p>
          )}
          {buyers.map((b) => (
            <div key={b.channel.id} className="row">
              <span>
                {b.channel.name} <span className="muted small">({b.rival}) · {SLOT_NAMES[SLOTS[b.slot]!]}, about {formatMoney(Math.round(estimateSale(game, b.channel.id, b.slot) / 10) * 10)} a month</span>
              </span>
              <button type="button" className="primary" onClick={() => run((s) => sellShow(s, show.id, b.channel.id))}>Sell</button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export type SortId = 'radio' | 'talk' | 'tv' | 'library';

/**
 * The sorts of show, each made in its own kind of place. A channel's schedule
 * has a button to add each sort of its medium (`add` is its label there).
 */
export const SORTS: { id: SortId; medium: Medium; label: string; add: string; note: string; picture: RoomType; has: (g: Genre) => boolean }[] = [
  { id: 'radio', medium: 'radio', label: 'Live radio', add: 'Radio show', note: 'Music and a morning show, from a radio studio', picture: 'radioStudio', has: (g) => g.studio === 'radioStudio' },
  { id: 'talk', medium: 'radio', label: 'Talk radio', add: 'Radio talk show', note: 'News, call-ins and sport, from a radio talk studio', picture: 'radioTalkStudio', has: (g) => g.studio === 'radioTalkStudio' },
  { id: 'tv', medium: 'tv', label: 'Produced TV', add: 'Produced TV show', note: 'Your own shows, each from its kind of TV studio', picture: 'tvSitcomStudio', has: (g) => g.medium === 'tv' && g.kind === 'produced' },
  { id: 'library', medium: 'tv', label: 'TV from the library', add: 'From the library', note: 'Series, films and other titles you bought', picture: 'library', has: (g) => g.kind === 'licensed' },
];
const sortOf = (genre: Genre) => SORTS.find((sort) => sort.has(genre))!;
const NEW_TITLES: Record<SortId, string> = { radio: 'New radio show', talk: 'New radio talk show', tv: 'New TV show', library: 'New program from the library' };

/** Why a genre can't be made today, or null if it can: it has yet to be invented or researched, or the place it is made in is not there. */
function genreBlocker(game: GameState, genre: Genre): string | null {
  if (!genreAvailable(game, genre.id)) {
    const tech = unlockingTech(genre.id);
    return tech ? `research ${tech.name}` : `from ${genre.unlockYear}`;
  }
  if (genre.kind === 'licensed') return libraryCapacity(game) > 0 ? null : 'build a library with shelving';
  if (!game.rooms.some((r) => r.type === genre.studio)) return `build a ${inText(ROOM_TYPE_NAMES[genre.studio])}`;
  const records = recordsOf(genre.id);
  return records && !hasRecords(game, records) ? `no ${getGenre(records).name} records in the library: buy them on the Content screen` : null;
}

/**
 * A new show of one sort (`sort`), or a show that is there being changed: then
 * any sort of its medium can be chosen. `onDone` gets the id of a new show, and
 * whether the form was saved (Cancel gives neither).
 */
export function ShowForm({ game, show, sort: only, onDone }: { game: GameState; show: Show | null; sort?: SortId; onDone: (created?: string, saved?: boolean) => void }) {
  const run = useGameStore((s) => s.run);
  /** The studio a show of a genre gets when nothing was chosen: the one there is, if there is only one. */
  const onlyStudio = (genre: Genre) => {
    const rooms = game.rooms.filter((r) => r.type === genre.studio);
    return genre.kind === 'produced' && rooms.length === 1 ? rooms[0]!.roomId : null;
  };
  /** The sorts on offer: the one asked for, or every sort of the show's medium. */
  const sorts = show ? SORTS.filter((x) => x.medium === getGenre(show.genre).medium) : SORTS.filter((x) => x.id === (only ?? 'radio'));
  const [input, setInput] = useState<ShowInput>(() => {
    if (show) return { name: show.name, genre: show.genre, hostId: show.hostId, staffIds: show.staffIds, writerIds: show.writerIds, editorIds: show.editorIds, jury: show.jury, studioId: show.studioId, tone: show.tone, segments: startSegments(show.genre, show), weatherOn: show.weatherOn, trafficOn: show.trafficOn };
    // A new show starts on the first genre of its sort that can be made today.
    const inSort = GENRES.filter(sorts[0]!.has);
    const first = inSort.find((g) => genreBlocker(game, g) === null) ?? inSort[0]!;
    return { name: '', genre: first.id, hostId: null, staffIds: [], writerIds: [], editorIds: [], studioId: onlyStudio(first), tone: 'normal', segments: startSegments(first.id) };
  });
  const genre = getGenre(input.genre);
  const [sortId, setSortId] = useState(() => sortOf(genre).id);
  const sort = SORTS.find((x) => x.id === sortId)!;
  const set = (patch: Partial<ShowInput>) => setInput((prev) => ({ ...prev, ...patch }));
  const pickGenre = (next: Genre) =>
    // The studio stays only if it suits the new genre; a host, staff or writers the new genre has no use for go.
    set({
      genre: next.id,
      studioId: next.studio === genre.studio && input.studioId ? input.studioId : onlyStudio(next),
      ...(next.kind === 'licensed' ? { hostId: null, staffIds: [] } : {}),
      ...(isJournalistShow(next) !== isJournalistShow(genre) ? { staffIds: [] } : {}),
      ...(!hasHost(next) ? { hostId: null } : {}),
      ...(!next.writers ? { writerIds: [] } : {}),
      ...(!isEdited(next) ? { editorIds: [] } : {}),
      jury: next.id === 'talentShow' ? (input.jury ?? []) : undefined,
      // Each genre has its own options, so the format starts again.
      format: defaultFormat(next.id),
      // Each genre has its own segments (0.25.0, #718), and the staff is the journalists on them.
      segments: startSegments(next.id, show),
      ...(segmentsOf(next.id) ? { staffIds: staffOfSegments(startSegments(next.id, show) ?? []) } : {}),
    });
  const setSegments = (segments: Segment[]) => set({ segments, staffIds: staffOfSegments(segments) });

  const inSort = GENRES.filter(sort.has);
  const offered = inSort.filter((g) => genreBlocker(game, g) === null);
  const waiting = inSort.filter((g) => genreBlocker(game, g) !== null);
  /** The genre is one of the sort that is open, and can be made: otherwise there is nothing to create yet. */
  const chosen = offered.includes(genre);

  // Load excluding this show, so people already on it don't count against it.
  const loadElsewhere = (id: string) =>
    showLoad(game, id) - (show && (show.hostId === id || onJury(show, id) || show.staffIds.includes(id) || show.writerIds.includes(id) || show.editorIds.includes(id)) ? 1 : 0);
  // Those who are free first, and among them the best for this genre. A host in the talent programme presents nothing.
  const busy = (host: Employee) => hostTaken(game, host, show?.id);
  const hosts = game.employees.filter((e) => e.role === 'host').sort((a, b) => Number(busy(a)) - Number(busy(b)) || hostSkill(b, input.genre) - hostSkill(a, input.genre));
  /** The free host who would present a genre best, said on its tile. */
  const bestHost = (g: Genre) => {
    if (!hasHost(g) || hosts.length === 0) return '';
    const best = bestFreeHost(game, g.id, show?.id);
    return best ? ` · Best host: ${best.name} ${formatPercent(hostSkill(best, g.id))}` : ' · no host free';
  };
  // News, sports and talk shows are staffed by journalists, the others by production staff (0.25.0, #700).
  const journalists = isJournalistShow(genre);
  // Journalists are sorted by skill times fit, as the test players pick them; production staff by skill.
  const crewValue = (e: Employee) => (journalists ? e.skill * beatFit(e, genre.beat) : e.skill);
  const staff = game.employees.filter((e) => e.role === (journalists ? 'journalist' : 'production')).sort((a, b) => crewValue(b) - crewValue(a));
  // The medior or senior of the show's beat, picked too, who a picked junior learns from (0.25.0, #702).
  const mentorOf = (p: Employee) =>
    journalists && p.seniority === 'junior' && input.staffIds.includes(p.id)
      ? staff.find((m) => m.seniority !== 'junior' && m.beat === genre.beat && input.staffIds.includes(m.id))
      : undefined;
  const writerPool = game.employees.filter((e) => e.role === 'writer').sort((a, b) => b.skill - a.skill);
  const writerIds = input.writerIds ?? [];
  const editorPool = game.employees.filter((e) => e.role === 'editor').sort((a, b) => b.skill - a.skill);
  const editorIds = input.editorIds ?? [];
  const studios = game.rooms.filter((r) => r.type === genre.studio);
  const jury = input.jury ?? [];
  const setJuror = (seat: number, id: string) => {
    const next = [...jury];
    next[seat] = id;
    // An empty seat stays in its place until a host is picked for it; the game refuses a jury that is not three hosts.
    set({ jury: Array.from({ length: JURY_SIZE }, (_, i) => next[i] ?? '') });
  };

  const preview = showQuality(game, { id: show?.id ?? 'preview', freshness: show?.freshness ?? 1, ...input, tone: input.tone ?? 'normal', hostId: hasHost(genre) ? input.hostId : null, writerIds, editorIds, ...(genre.id === 'talentShow' && { jury }) });

  return (
    <Panel title={show ? `Edit “${show.name}”` : NEW_TITLES[sorts[0]!.id]} help="shows">
      <form
        className="stack-sm show-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!chosen) return;
          const ok = run((s) => (show ? updateShow(s, show.id, input) : createShow(s, input)));
          if (ok) onDone(!show && typeof ok === 'string' ? ok : undefined, true);
        }}
      >
        <div className="show-form-main stack-sm">
        <label>
          Name
          <input value={input.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. The Breakfast Club" />
        </label>

        {sorts.length > 1 && (
          <div className="field">
            <span className="field-label">What sort of show</span>
            <div className="choices sorts" role="radiogroup" aria-label="Sort of show">
              {sorts.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="radio"
                  aria-checked={x.id === sortId}
                  className={x.id === sortId ? 'choice active' : 'choice'}
                  data-guide={`sort-${x.id}`}
                  title={x.note}
                  onClick={() => {
                    setSortId(x.id);
                    // The first genre of the sort that can be made is chosen with it.
                    const first = GENRES.filter(x.has).find((g) => genreBlocker(game, g) === null);
                    if (first && !x.has(genre)) pickGenre(first);
                  }}
                >
                  {roomPicture(x.picture) && <img src={roomPicture(x.picture)} alt="" width={56} height={42} />}
                  <span>{x.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="field">
          <span className="field-label">The genre</span>
          {offered.length > 0 ? (
            <div className="choices genres" role="radiogroup" aria-label="Genre">
              {offered.map((g) => (
                <button key={g.id} type="button" role="radio" aria-checked={chosen && g.id === genre.id} className={chosen && g.id === genre.id ? 'choice active' : 'choice'} data-guide={`genre-${g.id}`} onClick={() => pickGenre(g)}>
                  <strong>{g.name}</strong>
                  <span className="small">{g.kind === 'licensed' ? `${airingsByGenre(game).get(g.id) ?? 0} airings in the library` : `${g.writers?.lead ? `No host · ${g.writers.needed} writers · ` : ''}${g.requiredStaff} ${crewWord(g)}${g.requiredStaff === 1 ? '' : 's'} · ${ROOM_TYPE_NAMES[g.studio]}${bestHost(g)}`}</span>
                </button>
              ))}
            </div>
          ) : (
            <Empty>Nothing of this sort can be made yet.</Empty>
          )}
          {waiting.length > 0 && (
            <span className="muted small">
              Not yet: {waiting.map((g) => `${g.name} (${genreBlocker(game, g)})`).join(', ')}.
            </span>
          )}
          {chosen && (
            <span className="muted small">
              {genre.kind === 'licensed' ? `Airs a ${genre.name.toLowerCase()} title from your library every day. Buy titles on the Content screen.` : ''}
              {genre.usesRights ? ' With sports broadcast rights it shows the games; without them it can only talk about sport, and fewer people watch. Buy rights on the Content screen.' : ''}
              {isRecorded(genre.id)
                ? ` Made in advance: its writers write about ${Math.round(RECORDED.perDay * 7)} episodes a week, and its producers shoot them in the studio’s free slots. Each new episode costs ${formatMoney(EPISODE_COST[genre.id] ?? 0)} when it airs; when none are left it airs its own rerun, free.`
                : EPISODE_COST[genre.id]
                  ? ` Costs ${formatMoney(EPISODE_COST[genre.id]!)} per episode.`
                  : ''}
              {royaltyShare(game, genre.id) > 0 ? ` Pays ${Math.round(royaltyShare(game, genre.id) * 1000) / 10}% of what it earns in music royalties; record shelves in its studio make it ${formatPercent(DECOR.recordShelves)} better.` : ''}
            </span>
          )}
        </div>

        {chosen && genre.kind === 'produced' && (
          <>
            {hasHost(genre) && (
              <div className="field">
                <span className="field-label">The host</span>
                {hosts.length === 0 && <span className="muted small">Hire a host on the Staff screen.</span>}
                <div className="choices hosts" role="radiogroup" aria-label="Host">
                  {hosts.map((h) => {
                    // A host presents one show a day; the show they are on already is named.
                    const other = game.shows.find((x) => x.hostId === h.id && x.id !== show?.id);
                    const taken = busy(h);
                    const best = genresIn(h, genre.medium);
                    const star = fitsGenre(h, input.genre);
                    return (
                      <button
                        key={h.id}
                        type="button"
                        role="radio"
                        aria-checked={h.id === input.hostId}
                        className={h.id === input.hostId ? 'choice active' : 'choice'}
                        data-guide={`host-${h.id}`}
                        data-star={star || undefined}
                        disabled={taken}
                        title={`Skill ${h.skill} · ${other ? `Presents “${other.name}”` : star ? `${genre.name} is their genre` : `Not their genre: they are at ${formatPercent(OFF_SPECIALTY_SKILL)} of their skill`}`}
                        onClick={() => set({ hostId: h.id === input.hostId ? null : h.id })}
                      >
                        <Avatar name={h.name} />
                        <strong>{h.name}</strong>
                        <span className="small">
                          {formatPercent(hostSkill(h, input.genre))}
                          {star ? ' ★' : ''} · {other ? `on “${other.name}”` : 'free'}
                        </span>
                        {best && <span className="small muted">{best}</span>}
                        {h.contract && h.contract.endsOn - game.day <= HOST_CONTRACTS.noticeDays && <span className="small muted">{showsLeft(game, h)} shows left</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {genre.id === 'talentShow' && (
              <fieldset className="stack-sm">
                <legend>Jury ({jury.filter(Boolean).length} of {JURY_SIZE})</legend>
                {Array.from({ length: JURY_SIZE }, (_, seat) => (
                  <label key={seat}>
                    Jury
                    <select value={jury[seat] ?? ''} onChange={(e) => setJuror(seat, e.target.value)}>
                      <option value="">Pick a host</option>
                      {hosts
                        .filter((h) => h.id === jury[seat] || (!busy(h) && h.id !== input.hostId && !jury.includes(h.id)))
                        .map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name} · fame {Math.round(h.fame)}
                          </option>
                        ))}
                    </select>
                  </label>
                ))}
                <span className="muted small">Three of your hosts with no show of their own. Each adds {formatPercent(JURY_FAME_WEIGHT)} of their fame to the show’s, and gains fame as it airs.</span>
              </fieldset>
            )}
            {genre.writers && (
              <fieldset>
                <legend>
                  Writers ({writerIds.length} of the {genre.writers.needed} {genre.writers.lead ? 'it needs' : 'it can use'})
                </legend>
                {writerPool.length === 0 && <span className="muted small">Hire writers on the Staff screen, and give them places in a writers’ room.</span>}
                <PeoplePicker
                  label="Writers"
                  people={writerPool.map((w) => ({
                    id: w.id,
                    name: w.name,
                    full: loadElsewhere(w.id) >= WRITERS.showsEach,
                    picked: writerIds.includes(w.id),
                    guide: `writer-${w.id}`,
                    lines: [`skill ${w.skill}`, `${loadElsewhere(w.id)}/${WRITERS.showsEach} shows`],
                  }))}
                  onPick={(id) => set({ writerIds: writerIds.includes(id) ? writerIds.filter((x) => x !== id) : [...writerIds, id] })}
                />
                <span className="muted small">
                  {genre.writers.lead
                    ? `A ${genre.name.toLowerCase()} has no host: a cast plays it, and its writers count where a host would.`
                    : `Without writers it goes on the air all the same; good ones make it up to ${formatPercent(WRITERS.bonus)} better.`}
                </span>
              </fieldset>
            )}
            {isEdited(genre) && (
              <fieldset>
                <legend>Video editor ({editorIds.length === 0 ? 'none' : 'one'})</legend>
                {editorPool.length === 0 && <span className="muted small">Hire a video editor on the Staff screen, and give them an editing desk in an editing room.</span>}
                <PeoplePicker
                  label="Video editor"
                  one
                  people={editorPool.map((ed) => ({
                    id: ed.id,
                    name: ed.name,
                    full: loadElsewhere(ed.id) >= EDITORS.showsEach,
                    picked: editorIds.includes(ed.id),
                    guide: `editor-${ed.id}`,
                    lines: [`skill ${ed.skill}`, `${loadElsewhere(ed.id)}/${EDITORS.showsEach} shows`],
                  }))}
                  onPick={(id) => set({ editorIds: editorIds.includes(id) ? [] : [id] })}
                />
                <span className="muted small">Without one it goes on the air all the same; a good editor makes it up to {formatPercent(EDITORS.bonus)} better.{hasHost(genre) ? ` A host made up in a dressing room adds ${formatPercent(DRESSING.bonus)}.` : ''}</span>
              </fieldset>
            )}
            {input.segments && segmentsOf(genre.id) ? (
              <SegmentRows
                game={game}
                genreId={genre.id}
                segments={input.segments}
                onChange={setSegments}
                staff={staff}
                loadElsewhere={loadElsewhere}
                fixedGenres={show !== null && show.genre === genre.id ? true : segmentsOf(genre.id)!.fixed}
                fixedNote={show !== null && show.genre === genre.id && hasSwappableSegments(genre.id) ? 'swap it on the show’s card' : undefined}
                studioId={input.studioId}
                switches={{ weatherOn: input.weatherOn, trafficOn: input.trafficOn }}
                onSwitches={(patch) => set(patch)}
              />
            ) : (
            <fieldset>
              <legend>{journalists ? 'Journalists' : 'Production staff'} ({input.staffIds.length} of the {genre.requiredStaff} it needs)</legend>
              {staff.length === 0 && <span className="muted small">Hire {journalists ? 'journalists' : 'production staff'} on the Staff screen.</span>}
              <PeoplePicker
                label={journalists ? 'Journalists' : 'Production staff'}
                people={staff.map((p) => {
                  const limit = showLimit(p);
                  const fit = beatFit(p, genre.beat);
                  const mentor = mentorOf(p);
                  return {
                    id: p.id,
                    name: p.name,
                    full: loadElsewhere(p.id) >= limit,
                    picked: input.staffIds.includes(p.id),
                    guide: `crew-${p.id}`,
                    lines: [
                      ...(journalists && (p.seniority || p.beat) ? [[p.seniority && SENIORITY_NAMES[p.seniority], p.beat && BEAT_NAMES[p.beat]].filter(Boolean).join(' · ')] : []),
                      ...(journalists ? [fit < 1 ? <Tag tone="warning">{Math.round(fit * 100)}% here</Tag> : `${Math.round(fit * 100)}% here`] : []),
                      `skill ${p.skill} · ${loadElsewhere(p.id)}/${limit} shows`,
                      ...(mentor ? [`learns from ${mentor.name}`] : []),
                      ...(journalists && onInvestigation(game, p.id) ? [<Tag tone="warning">on an investigation, {Math.round(INVESTIGATIONS.mediorWork * 100)}% here</Tag>] : []),
                    ],
                  };
                })}
                onPick={(id) => set({ staffIds: input.staffIds.includes(id) ? input.staffIds.filter((x) => x !== id) : [...input.staffIds, id] })}
              />
              {journalists && (
                <span className="muted small">
                  A junior works at {Math.round(JOURNALISTS.fit.junior * 100)}% on every beat; a medior or senior in full on their own beat, {Math.round(JOURNALISTS.fit.offBeat * 100)}% on another. A junior grows towards {Math.round(JOURNALISTS.experience.juniorMax * 100)}% on a beat with practice, {JOURNALISTS.experience.mentorFactor === 2 ? 'twice' : `${JOURNALISTS.experience.mentorFactor} times`} as fast with a medior or senior of the beat on the show.
                </span>
              )}
              <span className="muted small">Every one beyond the {genre.requiredStaff} makes the show a little better, up to {EXTRA_PRODUCER.max} more.</span>
            </fieldset>
            )}
            <ToneChoice genre={genre} value={input.tone ?? 'normal'} onChange={(tone) => set({ tone })} />
            {/* A show's format is picked when it is made; after that it is rewritten on its card. */}
            {!show && hasFormat(genre.id) && <FormatChoice genre={genre} value={input.format ?? defaultFormat(genre.id)!} onChange={(format) => set({ format })} />}
            <div className="field">
              <span className="field-label">The studio</span>
              <div className="choices studios" role="radiogroup" aria-label="Studio">
                {studios.map((r) => (
                  <button key={r.roomId} type="button" role="radio" aria-checked={r.roomId === input.studioId} className={r.roomId === input.studioId ? 'choice active' : 'choice'} data-guide={`studio-${r.roomId}`} onClick={() => set({ studioId: r.roomId === input.studioId ? null : r.roomId })}>
                    {roomPicture(genre.studio) && <img src={roomPicture(genre.studio)} alt="" width={56} height={42} />}
                    <strong>{r.name}</strong>
                    {!isStudioReady(game, r) && <span className="small">not ready yet</span>}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
        </div>

        {/* What the show will be and the button that makes it stay in sight, however long the form is. In a wide window it stands in a column of its own (0.25.0, #736). */}
        <div className="form-actions">
        <div className="preview">
          {!chosen ? (
            <span className="muted small">Choose a genre first.</span>
          ) : preview.problems.length > 0 ? (
            <span className="muted small">Still needed: {preview.problems.join(', ').toLowerCase()}.</span>
          ) : (
            <span className="stat">
              Expected quality <Meter value={preview.quality} /> {formatPercent(preview.quality)}
            </span>
          )}
        </div>

        <div className="row">
          <button className="primary" type="submit" disabled={!chosen} data-guide={show ? undefined : 'create-show'}>{show ? 'Save show' : 'Create show'}</button>
          <button type="button" onClick={() => onDone()}>Cancel</button>
        </div>
        </div>
      </form>
    </Panel>
  );
}

/**
 * The Show window (0.25.0, #736): the form of a new show or of a show that is
 * there, asked for by the schedule or Staffing. Create and Save bring the
 * schedule of the channel to the front; a show just made is pressed there.
 */
export function ShowFormScreen({ onClose, onGo }: ScreenProps) {
  const game = useGame();
  const request = useShowForm((s) => s.request);
  const asked = useShowForm((s) => s.asked);
  if (!request) return <Panel title="Show" help="shows"><Empty>Press “+ Radio show” or “Edit” on a show to open its form here.</Empty></Panel>;
  const show = request.showId === undefined ? null : (game.shows.find((s) => s.id === request.showId) ?? null);
  if (request.showId !== undefined && !show) return <Panel title="Show" help="shows"><Empty>This show is gone.</Empty></Panel>;
  return (
    <ShowForm
      key={asked}
      game={game}
      show={show}
      sort={request.sort}
      onDone={(created, saved) => {
        if (saved && request.from !== 'staffing') {
          // Create and Save: On air comes to the front on the schedule, where a new show is pressed.
          // From Staffing, On air stays where it is (#788).
          useOnAir.getState().show('schedule', request.channelId);
          onGo('broadcast:schedule');
        }
        useShowForm.getState().done(created);
        onClose();
      }}
    />
  );
}

/** The genres of a medium a host is best at, as a line of text ("Top 40, rock"), or '' if none. */
export function genresIn(host: Pick<Employee, 'specialties'>, medium: Medium): string {
  const names = host.specialties.map(getGenre).filter((g) => g.medium === medium).map((g) => g.name);
  return names.map((name, i) => (i === 0 ? name : name.charAt(0).toLowerCase() + name.slice(1))).join(', ');
}

/** Why a host is not at their best today, said after their name, or null. */
function hostStatus(game: GameState, host: Employee): string | null {
  if (onStrike(game, host)) return 'on strike';
  if (isAway(game, host)) {
    const standIn = standInFor(game, host);
    return host.away!.temp ? `${host.away!.reason === 'leave' ? 'on leave' : 'ill'}, a temp stands in` : standIn ? `ill, ${standIn.name.split(' ')[0]} stands in` : host.away!.reason === 'leave' ? 'on leave' : 'ill';
  }
  if (host.leaving) {
    const days = Math.max(0, host.leaving.on - game.day);
    return `leaving in ${days} day${days === 1 ? '' : 's'}`;
  }
  if (host.contract?.held) return `held to their contract until ${formatDate(host.contract.endsOn)}`;
  if (host.talentUntil != null) return 'in the talent programme';
  if (host.trainingUntil != null) return 'on a course';
  return null;
}

/**
 * The hosts beside a channel's schedule (0.17.0): their skill, the genres of
 * its medium they are best at, and the show they present. For reading only.
 * A host with no genre of the medium is left out unless they present a show
 * of it; with hosts but none for the medium, the panel is not there.
 */
export function HostGuide({ game, medium }: { game: GameState; medium: Medium }) {
  const all = game.employees.filter((e) => e.role === 'host');
  const showOf = (host: Employee) => game.shows.find((s) => s.hostId === host.id);
  const hosts = all
    .filter((h) => {
      const on = showOf(h);
      return genresIn(h, medium) !== '' || (on !== undefined && getGenre(on.genre).medium === medium);
    })
    .sort((a, b) => Number(hostTaken(game, a)) - Number(hostTaken(game, b)) || b.skill - a.skill);
  if (all.length > 0 && hosts.length === 0) return null;
  return (
    <Panel title="Your hosts" help="hosts">
      {hosts.length === 0 ? (
        <p className="muted small">Hire a host on the Staff screen.</p>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Host</th>
                <th scope="col">Skill</th>
                <th scope="col">Best at</th>
                <th scope="col">Presents</th>
              </tr>
            </thead>
            <tbody>
              {hosts.map((h) => {
                const status = hostStatus(game, h);
                const on = showOf(h);
                return (
                  <tr key={h.id}>
                    <th scope="row">
                      {h.name}
                      {status && <span className="muted small"> · {status}</span>}
                    </th>
                    <td>
                      <span className="stat"><Meter value={h.skill / 100} label={`Skill ${h.skill}`} /> {h.skill}</span>
                    </td>
                    <td>{genresIn(h, medium) || <span className="muted">none</span>}</td>
                    <td>{on ? on.name : <span className="muted">free</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

const FIT_LABEL = (fit: number) => (fit >= 1 ? 'High' : fit >= 0.6 ? 'Mid' : 'Low');

/** How much each audience likes each genre of a medium. */
export function GenreGuide({ medium }: { medium: Medium }) {
  return (
    <Panel title={medium === 'tv' ? 'Who watches what' : 'Who listens to what'} help="genres">
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Genre</th>
              {AUDIENCES.map((a) => <th key={a.id} scope="col">{a.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {GENRES.filter((g) => g.medium === medium).map((g) => (
              <tr key={g.id}>
                <th scope="row">{g.name}</th>
                {AUDIENCES.map((a) => (
                  <td key={a.id} className={`fit fit-${FIT_LABEL(g.fit[a.id]).toLowerCase()}`}>{FIT_LABEL(g.fit[a.id])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        {medium === 'tv'
          ? 'TV is all about the evening: more than half of every audience watches then.'
          : 'Morning has the most radio listeners, especially workers and families. Late night belongs to students and teens.'}
      </p>
    </Panel>
  );
}
