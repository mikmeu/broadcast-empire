import { useState } from 'react';
import { OWN_EVENTS, OWN_EVENT_LIMITS, type OwnEventKind } from '../../config/balance';
import { AUDIENCE_PER_SEATING } from '../../config/office';
import { VENUES, VENUE_SIZES } from '../../config/venues';
import { planEvent } from '../../sim/actions';
import { formatDate, toCalendarDate, toDay } from '../../sim/calendar';
import { channelSpecialization } from '../../sim/broadcast';
import { SENIORITY_NAMES, meetsGrade } from '../../sim/grades';
import { TEAM_PLACES, broadcastChoices, debateWindow, eventHalls, eventHosts, eventKindsFor, eventPickBlocker, eventStaff, firstEventDay, hallLabel, hallSeating, hostFee, isOutside, kindsLine, lastEventDay, ownEventBlocker, ownEventCost, ownEventPrestige, ownEventsIn } from '../../sim/ownEvents';
import { reviewOf, rewardShare, scaledPrestige } from '../../sim/eventReview';
import { shops } from '../../sim/merchandise';
import { isUnlocked } from '../../sim/unlocks';
import type { Employee, EventTeam, GameState, Seniority } from '../../sim/state';
import { Empty, Panel } from '../components';
import { ReviewLine } from '../EventNeeds';
import { formatMoney } from '../format';
import { useGame, useGameStore } from '../store';
import type { ScreenProps } from '../App';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

const GRADE_ORDER = ['junior', 'medior', 'senior'] as const;
const NO_TEAM: EventTeam = { senior: null, medior: null, junior: null };

/** What a marketer is doing now, for the team list: a campaign, an account, the team of an event, or nothing. */
function doingNow(game: GameState, e: Employee): string {
  const campaign = game.campaigns.find((c) => c.team.includes(e.id));
  if (campaign) return `runs “${campaign.name}”`;
  if (game.channels.some((c) => c.social?.marketerId === e.id)) return 'runs a social media account';
  const event = game.ownEvents.find((o) => o.status === 'planned' && o.team && Object.values(o.team).includes(e.id));
  if (event) return `on the team of “${event.name}”`;
  return 'free';
}

/** The window for planning an event (0.26.0, #793): a channel, a name, a kind, a venue, a host, a team and a date; what it costs and brings; then plan it. It closes once an event is planned. */
export function PlanEventScreen({ onClose }: ScreenProps) {
  const game = useGame();
  if (!isUnlocked(game, 'events')) return null;
  return <PlanEvent game={game} onClose={onClose} />;
}

function PlanEvent({ game, onClose }: { game: GameState; onClose: () => void }) {
  const run = useGameStore((s) => s.run);
  const first = toCalendarDate(firstEventDay(game));
  const [chosen, setChannelId] = useState(game.channels[0]?.id ?? '');
  const [chosenKind, setKind] = useState<OwnEventKind>('concert');
  const [chosenSecond, setSecond] = useState<string>('');
  const [chosenHost, setHostId] = useState<string>('');
  const [chosenVenue, setVenue] = useState<string>('small');
  const [typed, setName] = useState<string | null>(null);
  const [picks, setPicks] = useState<EventTeam>(NO_TEAM);
  const [year, setYear] = useState(first.year);
  const [month, setMonth] = useState(first.month);
  const [dayOfMonth, setDayOfMonth] = useState(first.dayOfMonth);
  const channel = game.channels.find((c) => c.id === chosen) ?? game.channels[0];
  if (!channel) {
    return (
      <Panel title="Plan an event" help="prestige">
        <Empty>Start a channel to plan an event on it.</Empty>
      </Panel>
    );
  }
  const hosts = eventHosts(game, channel);
  // The host nobody picked is the most famous one; a venue that is gone (a hall sold) is the small one outside.
  const host = hosts.find((h) => h.id === chosenHost) ?? hosts[0];
  const halls = eventHalls(game);
  const venue = isOutside(chosenVenue) || halls.some((h) => h.roomId === chosenVenue) ? chosenVenue : 'small';
  // What the channel can hold decides the kinds; a kind it can no longer hold, after changing channel, is the first it can (#536).
  const kinds = eventKindsFor(game, channel);
  const kind = kinds.includes(chosenKind) ? chosenKind : kinds[0]!;
  const group = channelSpecialization(game, channel);
  const mayBroadcast = group === 'Music' || group === 'News & Talk';
  const seconds = broadcastChoices(game, channel);
  const second = seconds.find((c) => c.id === chosenSecond) ?? null;
  const name = typed ?? `${channel.name} ${OWN_EVENTS[kind].name}`;
  const day = toDay(year, month, Math.min(dayOfMonth, daysIn(year, month)));
  const hostId = host?.id ?? null;
  // A marketer who has left, or was let go, is no pick any more.
  const staff = eventStaff(game);
  const team: EventTeam = { senior: null, medior: null, junior: null };
  for (const place of TEAM_PLACES) team[place] = staff.some((e) => e.id === picks[place]) ? picks[place] : null;
  const blocker = ownEventBlocker(game, channel, kind, venue, hostId, day, second?.id ?? null, team);
  const cost = ownEventCost(game, channel, kind, venue, hostId, second);
  const campaign = debateWindow(game);
  const campaignNear = campaign.start <= lastEventDay(game);
  const spec = OWN_EVENTS[kind];
  const years = [...new Set([first.year, toCalendarDate(lastEventDay(game)).year])];
  const thisYear = toCalendarDate(day).year;
  // In your own hall the rewards follow what it has for its audience (#538): what it would give now, with the full figure beside it when that is less.
  const hall = isOutside(venue) ? undefined : halls.find((h) => h.roomId === venue);
  const review = hall ? reviewOf(game, hall) : null;
  const share = review ? rewardShare(review.score) : 1;
  const fullPrestige = ownEventPrestige(game, channel, kind);

  /** Why a marketer can't fill a place now, or null: not already in another place, and the rule of the sim. */
  const unavailable = (place: Seniority, e: Employee): string | null => {
    if (TEAM_PLACES.some((p) => p !== place && team[p] === e.id)) return 'Already picked for another place.';
    return eventPickBlocker(game, { ...NO_TEAM, [place]: e.id }, day);
  };

  return (
    <Panel title="Plan an event" help="prestige" actions={<span className="muted small">{game.prestige} prestige so far</span>}>
      <p className="muted small">
        An event lifts the channel’s reputation in every region it broadcasts in and makes the host you pick more famous. Both fade again over the following months; the prestige stays, and makes hosts want to work for you.
        A channel can hold {OWN_EVENT_LIMITS.perYear} a calendar year, planned {OWN_EVENT_LIMITS.noticeDays} days to {OWN_EVENT_LIMITS.monthsAhead} months ahead. You pay when you plan it, and get it all back if you cancel before the day.
        The rewards come on the day. An event needs a senior, a medior and a junior marketer with a desk. In its last {OWN_EVENT_LIMITS.teamDays / 7} weeks they run no campaign or account, and a free marketer takes the place of one who leaves; with nobody to take it, the event is called off and refunded. A more skilled team brings more.
        You can pick the three yourself: those you pick take no campaign or account that runs into the last {OWN_EVENT_LIMITS.teamDays / 7} weeks, and the Marketing manager leaves them out of his proposals. To change the team, cancel the event and plan it again.
        An outside venue charges rent. In your own event hall there is none, and the catering is cheaper, but a technician must be on the staff, and it holds one event a month.
      </p>
      <form
        className="stack-sm"
        onSubmit={(e) => {
          e.preventDefault();
          const before = useGameStore.getState().game?.ownEvents.length ?? 0;
          run((s) => planEvent(s, { channelId: channel.id, name, kind, venue, hostId, day, broadcastOn: second?.id ?? null, team }));
          // A refused plan leaves the form filled in.
          if ((useGameStore.getState().game?.ownEvents.length ?? 0) > before) onClose();
        }}
      >
        <label>
          Name
          <input type="text" value={name} maxLength={OWN_EVENT_LIMITS.nameLength} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Channel
          <select value={channel.id} onChange={(e) => setChannelId(e.target.value)}>
            {game.channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>
          Kind
          <select value={kind} onChange={(e) => setKind(e.target.value as OwnEventKind)}>
            {kinds.map((k) => <option key={k} value={k}>{OWN_EVENTS[k].name} ({formatMoney(ownEventCost(game, channel, k, venue, hostId).total)})</option>)}
          </select>
        </label>
        <p className="muted small">
          {kindsLine(game, channel)}.
          {kind === 'debate' && (campaignNear ? ` The election campaign is from ${formatDate(campaign.start)} to ${formatDate(campaign.end - 1)}; polling day is ${formatDate(campaign.end)}.` : ' No election campaign is near: a political debate can be held only in the month before polling day, up to a year ahead.')}
        </p>
        <label>
          Venue
          <select value={venue} onChange={(e) => setVenue(e.target.value)}>
            {VENUE_SIZES.map((size) => <option key={size} value={size}>{VENUES[size].name} ({size}, outside)</option>)}
            {halls.map((h) => <option key={h.roomId} value={h.roomId}>{hallLabel(h)}, {hallSeating(h) * AUDIENCE_PER_SEATING} seats</option>)}
          </select>
        </label>
        <label>
          Host
          <select value={host?.id ?? ''} onChange={(e) => setHostId(e.target.value)} disabled={hosts.length === 0}>
            {hosts.length === 0 && <option value="">No host</option>}
            {hosts.map((h) => <option key={h.id} value={h.id}>{h.name} (fame {Math.round(h.fame)}, fee {formatMoney(hostFee(h))})</option>)}
          </select>
        </label>
        {mayBroadcast && (
          <label>
            Broadcast on
            <select value={second?.id ?? ''} onChange={(e) => setSecond(e.target.value)} disabled={seconds.length === 0}>
              <option value="">{seconds.length === 0 ? (group === 'Music' ? 'You have no other TV channel' : `You have no ${channel.medium === 'radio' ? 'TV' : 'radio'} channel`) : 'Not broadcast'}</option>
              {seconds.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.medium === 'tv' ? 'TV' : 'radio'}, fee {formatMoney(ownEventCost(game, channel, kind, venue, hostId, c).broadcast)})</option>)}
            </select>
          </label>
        )}
        <fieldset className="stack-sm">
          <legend className="muted small">Team</legend>
          {TEAM_PLACES.map((place) => {
            const fits = staff
              .filter((e) => meetsGrade(e, place))
              .sort((a, b) => GRADE_ORDER.indexOf(a.seniority ?? 'senior') - GRADE_ORDER.indexOf(b.seniority ?? 'senior') || b.skill - a.skill || a.id.localeCompare(b.id));
            return (
              <label key={place}>
                {SENIORITY_NAMES[place]}
                <select value={team[place] ?? ''} data-guide={`event-team-${place}`} onChange={(e) => setPicks({ ...picks, [place]: e.target.value || null })}>
                  <option value="">Pick for me</option>
                  {fits.map((e) => {
                    const reason = unavailable(place, e);
                    return (
                      <option key={e.id} value={e.id} disabled={!!reason && team[place] !== e.id} title={reason ?? undefined}>
                        {e.name} ({e.seniority ? SENIORITY_NAMES[e.seniority].toLowerCase() : 'marketer'}, skill {Math.round(e.skill)}, {doingNow(game, e)}){reason ? ` – ${reason}` : ''}
                      </option>
                    );
                  })}
                </select>
              </label>
            );
          })}
        </fieldset>
        <fieldset className="row">
          <legend className="muted small">Date</legend>
          <select aria-label="Day" value={Math.min(dayOfMonth, daysIn(year, month))} onChange={(e) => setDayOfMonth(Number(e.target.value))}>
            {Array.from({ length: daysIn(year, month) }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <select aria-label="Month" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
          <select aria-label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </fieldset>
        <p className="muted small">
          {isOutside(venue) ? VENUES[venue].about : 'Your own hall: no rent to pay.'}
          {!isOutside(venue) && ' You see it in the hall all that month.'}
          {!isOutside(venue) && isUnlocked(game, 'merchandise') && shops(game).length > 0 && ' The gift shop will be busier for two days.'}
          {host ? '' : ' No host on this channel’s schedule, so nobody gains fame and there is no fee.'}
          {` ${channel.name} has ${Math.max(0, OWN_EVENT_LIMITS.perYear - ownEventsIn(game, channel.id, thisYear).length)} of ${OWN_EVENT_LIMITS.perYear} events left in ${thisYear}.`}
        </p>
        <article className="deal-card">
          <header>
            <h3>{spec.name} on {formatDate(day)}</h3>
            <span>{formatMoney(cost.total)}</span>
          </header>
          <div className="row muted small">
            <span>Rent {formatMoney(cost.rent)}</span>·<span>Catering {formatMoney(cost.catering)}</span>·<span>Host {formatMoney(cost.host)}</span>{mayBroadcast && <>·<span>Broadcast {formatMoney(cost.broadcast)}</span></>}
          </div>
          <div className="row muted small">
            <span>Reputation +{figure(spec.reputation * 100, share)}</span>·<span>Host fame +{figure(spec.fame, share)}</span>·
            <span>{review ? figure(fullPrestige, share, scaledPrestige(fullPrestige, review.score)) : fullPrestige} prestige</span>
          </div>
          {review && hall && <ReviewLine review={review} />}
        </article>
        {blocker && <p className="muted small">{blocker}</p>}
        <button className="primary" type="submit" data-guide="plan-event" disabled={blocker !== null || !name.trim()} title={blocker ?? undefined}>
          Plan the {spec.name.toLowerCase()} and pay {formatMoney(cost.total)}
        </button>
      </form>
    </Panel>
  );
}

/** A figure scaled by the review's share, with the full one beside it when it is less: “3 (of 5)”. */
function figure(full: number, share: number, scaled?: number): string {
  const now = scaled ?? Math.round(full * share * 10) / 10;
  const whole = Math.round(full * 10) / 10;
  return now < whole ? `${now} (of ${whole})` : `${whole}`;
}
