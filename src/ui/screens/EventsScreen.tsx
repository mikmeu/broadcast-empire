import { OWN_EVENTS, OWN_EVENT_LIMITS } from '../../config/balance';
import { cancelEvent } from '../../sim/actions';
import { formatDate } from '../../sim/calendar';
import { SENIORITY_NAMES } from '../../sim/grades';
import { TEAM_PLACES, teamDue, isOutside, plannedEvents } from '../../sim/ownEvents';
import { GRADE_NAMES, reviewGrade, reviewOf } from '../../sim/eventReview';
import { isUnlocked } from '../../sim/unlocks';
import type { GameState, OwnEvent } from '../../sim/state';
import { Empty, LockNote, Panel, Tag } from '../components';
import { ReviewLine, gradeTone } from '../EventNeeds';
import { EVENTS_TABS, openEventsTab, useEventsTab } from '../eventsTabs';
import { formatMoney } from '../format';
import { useGame, useGameStore } from '../store';
import type { ScreenProps } from '../App';

/** The Events window (0.26.0, #793): two tabs, the events planned and the events held or called off. Planning one opens a window of its own. */
export function EventsScreen({ onGo }: ScreenProps) {
  const game = useGame();
  const tab = openEventsTab(useEventsTab((s) => s.tab));
  const setTab = useEventsTab((s) => s.setTab);
  if (!isUnlocked(game, 'events')) {
    return (
      <Panel title="Events" help="prestige">
        <LockNote feature="events" />
      </Panel>
    );
  }
  return (
    <div className="stack">
      <div className="segmented top-tabs" role="tablist" aria-label="Events window">
        {EVENTS_TABS.map((t) => (
          <button key={t.id} role="tab" data-guide={`events-tab-${t.id}`} aria-selected={t.id === tab} className={t.id === tab ? 'active' : undefined} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'planned' && <Planned game={game} onGo={onGo} />}
      {tab === 'past' && <Past game={game} />}
    </div>
  );
}

function where(event: OwnEvent) {
  return `${event.channelName} · ${OWN_EVENTS[event.kind].name} at ${event.venueName}${event.broadcastName ? `, broadcast on ${event.broadcastName}` : ''}`;
}

function Planned({ game, onGo }: { game: GameState; onGo: ScreenProps['onGo'] }) {
  const run = useGameStore((s) => s.run);
  const planned = plannedEvents(game);
  return (
    <Panel title="Planned events" help="prestige" actions={<span className="muted small">{game.prestige} prestige so far</span>}>
      <div className="row">
        <button className="primary" data-guide="open-plan-event" onClick={() => onGo('planEvent')}>Plan an event</button>
      </div>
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

/** The team of a planned event: who fills each place, who you chose before it starts, or that it is put together later, or that a place is empty (#568, #793). */
function TeamLine({ game, event }: { game: GameState; event: OwnEvent }) {
  const due = teamDue(event, game.day);
  const picked = TEAM_PLACES.some((p) => event.team![p]);
  return (
    <div className="row muted small">
      {TEAM_PLACES.map((place) => {
        const member = game.employees.find((e) => e.id === event.team![place]);
        return (
          <span key={place}>
            {SENIORITY_NAMES[place]}: {member ? (due ? member.name : `${member.name} (chosen)`) : due ? <Tag tone="warning">nobody yet</Tag> : 'not picked yet'}
          </span>
        );
      })}
      {!due && picked && <span>The team joins on {formatDate(event.day - OWN_EVENT_LIMITS.teamDays)}; the others are picked then.</span>}
      {!due && !picked && <span>The team is picked {OWN_EVENT_LIMITS.teamDays} days before.</span>}
    </div>
  );
}

function Past({ game }: { game: GameState }) {
  const past = game.ownEvents.filter((e) => e.status !== 'planned').sort((a, b) => b.day - a.day);
  return (
    <Panel title="Past events" help="prestige">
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
