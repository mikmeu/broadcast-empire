// What a show's card says beyond how it is made (0.13.0): what it earns and
// what its sponsor adds, why it draws the audience it draws compared with a
// week ago, and for a programme of bought titles, how long they last and how
// fresh they stay.

import { Fragment, useMemo } from 'react';
import { DAYS_PER_YEAR, GRADES, RECORDED } from '../../config/balance';
import { CAN_LOW_DAYS, canSupply } from '../../sim/recording';
import { crewWord, getGenre, hasFormat, hasSwappableSegments } from '../../config/genres';
import { AUDIENCES, type AudienceId } from '../../config/world';
import { slotFactors } from '../../sim/broadcast';
import { audienceMatch, changesSince, drawnAudience, describeChange, settledFreshness, showEarnings, snapshotOf, titleSupply, TITLES_FOR_FULL_FRESHNESS, TITLES_LOW_DAYS } from '../../sim/insight';
import type { GameState, Show, SlotFactors } from '../../sim/state';
import { Meter, Tag } from '../components';
import { formatMoney, formatPercent } from '../format';

/** The channel and slot a show is in, if it is in one. */
function placeOf(game: GameState, show: Show): { channelId: string; slot: number } | null {
  for (const channel of game.channels) {
    const slot = channel.schedule.indexOf(show.id);
    if (slot >= 0) return { channelId: channel.id, slot };
  }
  return null;
}

/** What the show earned yesterday, and what its sponsor added. */
export function ShowEarnings({ game, show }: { game: GameState; show: Show }) {
  const earned = showEarnings(game, show.id);
  if (!earned || earned.revenue <= 0) return null;
  const month = (n: number) => formatMoney(Math.round((n * DAYS_PER_YEAR) / 12 / 100) * 100);
  return (
    <p className="small show-earnings">
      Earns <strong>{formatMoney(Math.round(earned.revenue))}</strong> a day, about {month(earned.revenue)} a month
      {earned.fee > 0 ? ': a teleshopping fee, whoever watches.' : earned.sponsor > 0 ? <>, of which {formatMoney(Math.round(earned.sponsor))} a day is what its sponsor adds to the ads.</> : '. A sponsor would add to that (Sales).'}
      {earned.unsold > 0 && ` Advertisers did not buy ${Math.round(earned.unsold * 10) / 10} of the ad minutes an hour here: that is money, not listeners.`}
    </p>
  );
}

const getAudience = (id: AudienceId) => AUDIENCES.find((a) => a.id === id)!;

type Row = { label: string; value: number; shown: string; before?: number; tone?: 'green' | 'yellow'; title: string };

/** The parts of the show's appeal where it airs, each against a week ago, and the strongest rival in its slot. */
export function ShowAppeal({ game, show }: { game: GameState; show: Show }) {
  const place = placeOf(game, show);
  const now = useMemo(() => (place ? slotFactors(game, place.channelId)[place.slot] : null), [game, place?.channelId, place?.slot]);
  if (!place || !now) return null;
  const snap = snapshotOf(game, place.channelId, place.slot);
  const before: SlotFactors | undefined = snap && snap.showId === show.id ? snap : undefined;
  const licensed = getGenre(show.genre).kind === 'licensed';
  const rows: Row[] = [
    { label: 'Quality', value: now.quality, shown: formatPercent(now.quality), before: before?.quality, tone: 'green', title: 'Host or writers, producers, studio and conditions; for bought titles the title that airs' },
    { label: 'Suits who is tuned in', value: now.fit, shown: formatPercent(now.fit), before: before?.fit, tone: 'green', title: 'How much the audiences tuned in to this slot like the genre, counted by what advertisers pay for them' },
    { label: licensed ? 'Freshness of the title' : 'Freshness', value: now.freshness, shown: formatPercent(now.freshness), before: before?.freshness, tone: 'yellow', title: licensed ? 'A title loses freshness with each airing and gains some back while it rests' : hasFormat(show.genre) ? 'Falls a little every day; rewriting its format brings it back' : hasSwappableSegments(show.genre) ? 'Falls a little every day; swapping a segment brings it back' : 'Falls a little every day; a revamp makes the show new' },
    { label: 'Channel reputation', value: now.reputation, shown: formatPercent(now.reputation), before: before?.reputation, tone: 'yellow', title: 'Moves towards the average quality of all five slots: reruns and weak shows pull it down' },
  ];
  if (now.fame > 0 || (before?.fame ?? 0) > 0) rows.push({ label: show.jury ? 'Fame (host and jury)' : 'Host’s fame', value: now.fame / 100, shown: String(Math.round(now.fame)), before: before && before.fame / 100, tone: 'yellow', title: 'Fame makes a show more appealing; it grows while the host is on the air' });
  if (now.promotion > 0.005 || (before?.promotion ?? 0) > 0.005) rows.push({ label: 'Marketing', value: now.promotion * 2, shown: `+${formatPercent(now.promotion)}`, before: before && before.promotion * 2, tone: 'green', title: 'What campaigns and social media add; a campaign fades after it ends' });
  if (Math.abs(now.bonus - 1) > 0.001) rows.push({ label: 'Bonus', value: Math.min(1, now.bonus - 0.5), shown: `${now.bonus > 1 ? '+' : '−'}${formatPercent(Math.abs(now.bonus - 1))}`, title: 'Specialization of the channel, sports rights, big sports events and breaking news' });

  const rerun = game.lastDay?.channels.find((c) => c.channelId === place.channelId)?.slots[place.slot]?.rerun === true;
  const changes = before ? changesSince(before, now).slice(0, 2) : [];
  const against = now.rival ? now.appeal / Math.max(0.0001, now.rival.appeal) : null;
  return (
    <section className="show-appeal">
      <h4>Why it draws what it draws</h4>
      <div className="quality-grid">
        {rows.map((r) => (
          <AppealRow key={r.label} row={r} />
        ))}
      </div>
      {rerun && (
        <p className="small">
          <Tag tone="danger">Own rerun yesterday: the can was empty, quality ×{Math.round(RECORDED.rerun * 100)}%</Tag>
        </p>
      )}
      {now.noSenior && (
        <p className="small">
          <Tag tone="warning">No senior {crewWord(getGenre(show.genre))} in the best slot: −{formatPercent(GRADES.work.bestSlot)} quality</Tag>
        </p>
      )}
      {now.rival && against !== null && (
        <p className="small">
          Strongest rival here: “{now.rival.program}” on {now.rival.channel}.{' '}
          {against >= 1.05 ? <Tag tone="good">You are ahead</Tag> : against >= 0.95 ? <Tag tone="warning">Level</Tag> : <Tag tone="danger">It draws more</Tag>}
        </p>
      )}
      <p className="muted small">
        {!before
          ? 'Arrows compare with a week ago, from the next week on.'
          : changes.length === 0
            ? 'Nothing much changed since a week ago.'
            : `Since a week ago: ${changes.map((c) => describeChange(c, before, now, licensed, rerun)).join('; ')}.`}
      </p>
    </section>
  );
}

/** Who the show drew yesterday against who was tuned in, and the audiences its genre is made for. */
export function ShowAudience({ game, show }: { game: GameState; show: Show }) {
  const place = placeOf(game, show);
  if (!place) return null;
  const rows = drawnAudience(game, place.channelId, place.slot, show.id, show.genre);
  const match = audienceMatch(rows);
  return (
    <section className="show-audience">
      <h4>Who it draws</h4>
      {rows.length === 0 ? (
        <p className="muted small">From tomorrow.</p>
      ) : (
        <>
          <div className="quality-grid">
            {rows.map((r) => (
              <Fragment key={r.audience}>
                <span className="muted" title={r.own ? 'The genre is made for this audience' : undefined}>
                  {getAudience(r.audience).name}
                  {r.own ? ' ★' : ''}
                </span>
                <Meter value={Math.min(1, r.drawn)} tone={r.own ? 'green' : 'yellow'} label={`${getAudience(r.audience).name}: ${formatPercent(r.drawn)} of the show’s audience`} />
                <span className="muted" title="Share of the show’s audience, then share of everyone tuned in">
                  {formatPercent(r.drawn)} <span className="small">({formatPercent(r.tunedIn)} tuned in)</span>
                </span>
              </Fragment>
            ))}
          </div>
          {match && (
            <p className="small">
              {match === 'own' ? <Tag tone="good">Draws its audience</Tag> : match === 'mix' ? <Tag tone="warning">Draws a mix</Tag> : <Tag tone="danger">Draws mostly others</Tag>}
            </p>
          )}
          <p className="muted small">★ marks the audiences this genre is made for. Yesterday’s listeners, against everyone tuned in to the slot.</p>
        </>
      )}
    </section>
  );
}

function AppealRow({ row }: { row: Row }) {
  const moved = row.before === undefined ? 0 : row.value - row.before;
  const arrow = Math.abs(moved) < 0.005 ? '' : moved > 0 ? '▲' : '▼';
  return (
    <>
      <span className="muted" title={row.title}>{row.label}</span>
      <Meter value={Math.max(0, Math.min(1, row.value))} tone={row.tone} />
      <span className="muted">
        {row.shown}
        {arrow && <span className={moved > 0 ? 'trend-up' : 'trend-down'} aria-label={moved > 0 ? 'up since a week ago' : 'down since a week ago'}> {arrow}</span>}
      </span>
    </>
  );
}

/** For a programme of bought titles: the titles, how fresh each is, how long they last, and how many keep it fresh. */
export function ShowTitles({ game, show }: { game: GameState; show: Show }) {
  const titles = game.library.filter((t) => t.genre === show.genre).sort((a, b) => b.freshness * b.quality - a.freshness * a.quality);
  const supply = titleSupply(game).find((s) => s.genre === show.genre);
  const name = getGenre(show.genre).name.toLowerCase();
  // Programmes of one genre share its titles: each title comes round once in so many days.
  const programmes = Math.max(1, supply?.perDay ?? 1);
  const every = titles.length / programmes;
  const settles = settledFreshness(every);
  return (
    <section className="show-titles">
      <h4>The {name} in the library</h4>
      {supply && supply.perDay > 0 && (
        <p className="small">
          {supply.left === 0 ? (
            <Tag tone="danger">None left: reruns until you buy more</Tag>
          ) : supply.days <= TITLES_LOW_DAYS ? (
            <Tag tone="warning">Enough for {supply.days} more day{supply.days === 1 ? '' : 's'}</Tag>
          ) : (
            <>Enough for {supply.days} more days.</>
          )}
        </p>
      )}
      {titles.length > 0 && (
        <div className="quality-grid">
          {titles.slice(0, 8).map((t) => (
            <TitleRow key={t.id} name={t.name} freshness={t.freshness} left={t.dealId === undefined ? `${t.airingsLeft} left` : 'under contract'} />
          ))}
        </div>
      )}
      <p className="muted small">
        A title loses freshness with every airing and gains a little back each day it rests; a stale title draws fewer viewers.{' '}
        {titles.length > 0 && every < TITLES_FOR_FULL_FRESHNESS
          ? `${titles.length} title${titles.length === 1 ? '' : 's'}${programmes > 1 ? ` for ${programmes} programmes` : ''}: each airs about every ${Math.max(1, Math.round(every))} day${Math.round(every) <= 1 ? '' : 's'} and settles at about ${formatPercent(settles)} freshness. About ${TITLES_FOR_FULL_FRESHNESS} per programme keep it fresh.`
          : titles.length > 0
            ? `${titles.length} titles taking turns keep ${programmes > 1 ? 'these programmes' : 'a daily programme'} fresh.`
            : ''}
      </p>
      {settles < 0.6 && titles.length > 0 && <Tag tone="warning">Stale titles: buy more so each one can rest</Tag>}
    </section>
  );
}

/** For a show made in advance: the can, the scripts, the pace of the writers against the airings, and how long the can lasts (0.25.0, #590). */
export function ShowCan({ game, show }: { game: GameState; show: Show }) {
  const supply = canSupply(game).find((c) => c.show.id === show.id);
  if (!supply) return null;
  const week = (n: number) => Math.round(n * 10) / 10;
  return (
    <section className="show-titles">
      <h4>Episodes in the can</h4>
      <p className="small">
        {supply.episodes <= 0 && supply.airsPerWeek > 0 ? (
          <Tag tone="danger">None left: it airs its own rerun until new ones are shot</Tag>
        ) : supply.airsPerWeek > 0 && supply.days <= CAN_LOW_DAYS ? (
          <Tag tone="warning">Enough for {supply.days} more day{supply.days === 1 ? '' : 's'}</Tag>
        ) : supply.days === Infinity ? (
          <>The writers keep up with the airings.</>
        ) : (
          <>Enough for {supply.days} more days.</>
        )}
      </p>
      <p className="small">
        {supply.episodes} episode{supply.episodes === 1 ? '' : 's'} at {formatPercent(supply.quality)} quality, {Math.floor(supply.scripts)} script{Math.floor(supply.scripts) === 1 ? '' : 's'} waiting to be shot. Its writers turn in {week(supply.scriptsPerWeek)} a week
        {supply.airsPerWeek > 0 ? ` and it airs ${supply.airsPerWeek}` : ''}.
      </p>
      <p className="muted small">
        Each new episode aired takes one from the can and costs its price; its own rerun is free, at {Math.round(RECORDED.rerun * 100)}% of the last new episode’s quality. More writers write faster, and free slots in its studio let its producers shoot more.
      </p>
    </section>
  );
}

function TitleRow({ name, freshness, left }: { name: string; freshness: number; left: string }) {
  return (
    <>
      <span className="muted">{name}</span>
      <Meter value={freshness} tone="yellow" label={`Freshness ${formatPercent(freshness)}`} />
      <span className="muted">
        {formatPercent(freshness)} · {left}
      </span>
    </>
  );
}
