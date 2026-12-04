import { useState } from 'react';
import { OWN_EVENTS, OWN_EVENT_LIMITS, type OwnEventKind } from '../../config/balance';
import { AUDIENCE_PER_SEATING } from '../../config/office';
import { VENUES, VENUE_SIZES } from '../../config/venues';
import { cancelEvent, planEvent } from '../../sim/actions';
import { formatDate, toCalendarDate, toDay } from '../../sim/calendar';
import { channelSpecialization } from '../../sim/broadcast';
import { SENIORITY_NAMES } from '../../sim/grades';
import { TEAM_PLACES, broadcastChoices, debateWindow, teamDue, eventHalls, eventHosts, eventKindsFor, firstEventDay, hallLabel, hallSeating, hostFee, isOutside, kindsLine, lastEventDay, ownEventBlocker, ownEventCost, ownEventPrestige, ownEventsIn, plannedEvents } from '../../sim/ownEvents';
import { GRADE_NAMES, reviewGrade, reviewOf, rewardShare, scaledPrestige } from '../../sim/eventReview';
import { shops } from '../../sim/merchandise';
import { isUnlocked } from '../../sim/unlocks';
import type { GameState, OwnEvent } from '../../sim/state';
import { Empty, LockNote, Panel, Tag } from '../components';
import { ReviewLine, gradeTone } from '../EventNeeds';
import { formatMoney } from '../format';
import { useGame, useGameStore } from '../store';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The Events window: plan an event for a date, see what is planned, and what was held. */
export function EventsScreen() {
  const game = useGame();
  if (!isUnlocked(game, 'events')) {
    return (
      <Panel title="Events" help="prestige">
        <LockNote feature="events" />
      </Panel>
    );
  }
  return (
    <div className="two-col">
      <div className="stack">
        <PlanEvent game={game} />
      </div>
      <div className="stack">
        <Planned game={game} />
        <Past game={game} />
      </div>
    </div>
  );
}

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** A channel, a name, a kind, a venue, a host and a date; what it costs and brings; then plan it. */
function PlanEvent({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const first = toCalendarDate(firstEventDay(game));
  const [chosen, setChannelId] = useState(game.channels[0]?.id ?? '');
  const [chosenKind, setKind] = useState<OwnEventKind>('concert');
  const [chosenSecond, setSecond] = useState<string>('');
  const [chosenHost, setHostId] = useState<string>('');
  const [chosenVenue, setVenue] = useState<string>('small');
  const [typed, setName] = useState<string | null>(null);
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
  const blocker = ownEventBlocker(game, channel, kind, venue, hostId, day, second?.id ?? null);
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

  return (
    <Panel title="Plan an event" help="prestige" actions={<span className="muted small">{game.prestige} prestige so far</span>}>
      <p className="muted small">
        An event lifts the channel’s reputation in every region it broadcasts in and makes the host you pick more famous. Both fade again over the following months; the prestige stays, and makes hosts want to work for you.
        A channel can hold {OWN_EVENT_LIMITS.perYear} a calendar year, planned {OWN_EVENT_LIMITS.noticeDays} days to {OWN_EVENT_LIMITS.monthsAhead} months ahead. You pay when you plan it, and get it all back if you cancel before the day.
        The rewards come on the day. An event needs a senior, a medior and a junior marketer with a desk. In its last {OWN_EVENT_LIMITS.teamDays / 7} weeks they run no campaign or account, and a free marketer takes the place of one who leaves; with nobody to take it, the event is called off and refunded. A more skilled team brings more.
        An outside venue charges rent. In your own event hall there is none, and the catering is cheaper, but a technician must be on the staff, and it holds one event a month.
      </p>
      <form
        className="stack-sm"
        onSubmit={(e) => {
          e.preventDefault();
          run((s) => planEvent(s, { channelId: channel.id, name, kind, venue, hostId, day, broadcastOn: second?.id ?? null }));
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

function where(event: OwnEvent) {
  return `${event.channelName} · ${OWN_EVENTS[event.kind].name} at ${event.venueName}${event.broadcastName ? `, broadcast on ${event.broadcastName}` : ''}`;
}

function Planned({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const planned = plannedEvents(game);
  return (
    <Panel title="Planned events">
      {planned.length === 0 ? (
        <Empty>No events planned.</Empty>
      ) : (
        planned.map((event) => {
          const host = game.employees.find((e) => e.id === event.hostId);
          const hall = isOutside(event.venue) ? undefined : game.rooms.find((r) => r.roomId === event.venue);
          return (
            <article className="deal-card" key={event.id}>
              <header>
                <h3>{event.name}</h3>
                <span className="muted small">{formatDate(event.day)}</span>
              </header>
              <div className="row muted small">
                <span>{where(event)}</span>·<span>{host ? `host ${host.name}` : 'no host'}</span>·<span>paid {formatMoney(event.cost.total)}</span>
              </div>
              {hall && <ReviewLine review={reviewOf(game, hall)} />}
              {event.team && <TeamLine game={game} event={event} />}
              <button onClick={() => run((s) => cancelEvent(s, event.id))} disabled={event.day <= game.day}>
                Cancel it and get {formatMoney(event.cost.total)} back
              </button>
            </article>
          );
        })
      )}
    </Panel>
  );
}

/** The team of a planned event: who fills each place, or that it is put together later, or that a place is empty (#568). */
function TeamLine({ game, event }: { game: GameState; event: OwnEvent }) {
  const due = teamDue(event, game.day);
  return (
    <div className="row muted small">
      {TEAM_PLACES.map((place) => {
        const member = game.employees.find((e) => e.id === event.team![place]);
        return (
          <span key={place}>
            {SENIORITY_NAMES[place]}: {member ? member.name : due ? <Tag tone="warning">nobody yet</Tag> : 'not picked yet'}
          </span>
        );
      })}
      {!due && <span>The team is picked {OWN_EVENT_LIMITS.teamDays} days before.</span>}
    </div>
  );
}

function Past({ game }: { game: GameState }) {
  const past = game.ownEvents.filter((e) => e.status !== 'planned').sort((a, b) => b.day - a.day);
  return (
    <Panel title="Past events">
      {past.length === 0 ? (
        <Empty>Nothing held yet.</Empty>
      ) : (
        past.map((event) => (
          <article className="deal-card" key={event.id}>
            <header>
              <h3>{event.name}</h3>
              <span className="muted small">{formatDate(event.day)}</span>
            </header>
            <div className="row muted small">
              <span>{where(event)}</span>·{event.status === 'held' ? <Tag tone="good">Held</Tag> : <Tag tone="warning">Called off</Tag>}
              {event.review && <>·<Tag tone={gradeTone(reviewGrade(event.review))}>{GRADE_NAMES[reviewGrade(event.review)]}</Tag></>}
            </div>
            {event.result && <p className="muted small">{event.result}</p>}
          </article>
        ))
      )}
    </Panel>
  );
}
