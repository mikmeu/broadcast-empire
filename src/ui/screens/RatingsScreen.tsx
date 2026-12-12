import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AUDIENCES, REGIONS, SLOT_NAMES, SLOTS } from '../../config/world';
import { getGenre } from '../../config/genres';
import { listenersByOwner } from '../../sim/broadcast';
import { marketResearchBlocker } from '../../sim/marketResearch';
import { formatDate } from '../../sim/calendar';
import { PLAYER, type Channel, type GameState, type WeeklyReport } from '../../sim/state';
import { channelRatings } from '../channelList';
import { rivalNameOf } from '../../sim/takeovers';
import type { Medium } from '../../config/world';
import { Empty, Meter, Panel, Tag, TOOLTIP_STYLE } from '../components';
import { formatCompact, formatCount, formatMoney, formatPercent } from '../format';
import { useGame } from '../store';

const avgListeners = (slots: { listeners: number }[]) => slots.reduce((s, x) => s + x.listeners, 0) / slots.length;

function ownerName(game: GameState, ownerId: string): string {
  return ownerId === PLAYER ? game.companyName : rivalNameOf(game, ownerId) ?? 'Unknown';
}

export function RatingsScreen() {
  const game = useGame();
  const reports = game.weeklyReports;
  const latest = reports[reports.length - 1];

  if (!latest) {
    return (
      <Panel title="Ratings" help="ratings">
        <Empty>The first weekly ratings arrive on Monday.</Empty>
      </Panel>
    );
  }

  const hasTv = game.channels.some((c) => c.medium === 'tv');
  return (
    <div className="stack">
      <div className={hasTv ? 'two-col' : undefined}>
        <MarketOverview game={game} report={latest} medium="radio" />
        {hasTv && <MarketOverview game={game} report={latest} medium="tv" />}
      </div>
      {reports.length > 1 && <TrendChart game={game} reports={reports} medium="radio" />}
      {reports.length > 1 && hasTv && <TrendChart game={game} reports={reports} medium="tv" />}
      <Breakdown game={game} report={latest} medium="radio" />
      {hasTv && <Breakdown game={game} report={latest} medium="tv" />}
      <WeekTable report={latest} medium="radio" />
      {hasTv && <WeekTable report={latest} medium="tv" />}
      <MarketResearch game={game} report={latest} medium="radio" />
      {hasTv && <MarketResearch game={game} report={latest} medium="tv" />}
      {reports.length > 1 && <History game={game} reports={reports} hasTv={hasTv} />}
    </div>
  );
}

const PEOPLE: Record<Medium, string> = { radio: 'listeners', tv: 'viewers' };

/** Every company's listeners (or viewers), as a share of the whole market. */
function MarketOverview({ game, report, medium }: { game: GameState; report: WeeklyReport; medium: Medium }) {
  const totals = [...listenersByOwner(report, medium)].sort((a, b) => b[1] - a[1]);
  const all = totals.reduce((sum, [, n]) => sum + n, 0);
  const leader = totals[0]?.[0];
  return (
    <Panel
      title={`${medium === 'tv' ? 'TV' : 'Radio'} market · week of ${formatDate(report.fromDay)}`}
      help="ratings"
      actions={leader === PLAYER ? <Tag tone="good">You lead the market</Tag> : undefined}
    >
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Company</th>
            <th scope="col" className="num">{medium === 'tv' ? 'Viewers' : 'Listeners'} per slot</th>
            <th scope="col">Market share</th>
          </tr>
        </thead>
        <tbody>
          {totals.map(([owner, listeners], i) => (
            <tr key={owner} className={owner === PLAYER ? 'ours-row' : undefined}>
              <td>{i + 1}</td>
              <th scope="row">{ownerName(game, owner)}</th>
              <td className="num">{formatCount(listeners)}</td>
              <td>
                <span className="stat">
                  <Meter value={all > 0 ? listeners / all : 0} tone={owner === PLAYER ? 'accent' : 'green'} /> {formatPercent(all > 0 ? listeners / all : 0)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">Average {PEOPLE[medium]} per slot over the week, all channels and regions together.</p>
    </Panel>
  );
}

const LINE_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];

/** Each company's listeners per slot over the last weeks. */
function TrendChart({ game, reports, medium }: { game: GameState; reports: WeeklyReport[]; medium: Medium }) {
  const owners = [...new Set(reports.flatMap((r) => [...listenersByOwner(r, medium).keys()]))].sort((a, b) => Number(b === PLAYER) - Number(a === PLAYER));
  const data = reports.map((r) => {
    const totals = listenersByOwner(r, medium);
    return { week: formatDate(r.fromDay).slice(4, -5), ...Object.fromEntries(owners.map((o) => [o, Math.round(totals.get(o) ?? 0)])) };
  });
  return (
    <Panel title={`${medium === 'tv' ? 'TV viewers' : 'Radio listeners'} per slot, last ${reports.length} weeks`}>
      <div className="chart">
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="week" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} stroke="var(--border)" />
            <YAxis tickFormatter={(v: number) => formatCompact(v)} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} stroke="var(--border)" width={48} />
            <Tooltip
              formatter={(value, name) => [formatCount(Number(value)), ownerName(game, String(name))]}
              contentStyle={TOOLTIP_STYLE}
            />
            <Legend formatter={(value) => ownerName(game, String(value))} />
            {owners.map((owner, i) => (
              <Line
                key={owner}
                dataKey={owner}
                stroke={owner === PLAYER ? 'var(--accent)' : LINE_COLORS[(i - 1 + LINE_COLORS.length) % LINE_COLORS.length]}
                strokeWidth={owner === PLAYER ? 3 : 1.5}
                dot={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

/** Each company's share of the listening in every region and among every audience. */
function Breakdown({ game, report, medium }: { game: GameState; report: WeeklyReport; medium: Medium }) {
  const channels = report.channels.filter((c) => c.medium === medium);
  const owners = [...listenersByOwner(report, medium)].sort((a, b) => b[1] - a[1]).map(([owner]) => owner);
  const table = <K extends string>(title: string, columns: readonly { id: K; name: string }[], pick: (c: (typeof channels)[number]) => Partial<Record<K, number>>) => {
    const total = (id: K, owner?: string) => channels.filter((c) => !owner || c.ownerId === owner).reduce((sum, c) => sum + (pick(c)[id] ?? 0), 0);
    return (
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">{title}</th>
              {columns.map((col) => <th key={col.id} scope="col" className="num">{col.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {owners.map((owner) => (
              <tr key={owner} className={owner === PLAYER ? 'ours-row' : undefined}>
                <th scope="row">{ownerName(game, owner)}</th>
                {columns.map((col) => {
                  const all = total(col.id);
                  const own = total(col.id, owner);
                  return (
                    <td key={col.id} className="num">
                      {all > 0 ? formatPercent(own / all) : '–'}
                      <div className="muted small">{formatCompact(own)}</div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };
  return (
    <Panel title={`${medium === 'tv' ? 'TV' : 'Radio'} by region and audience`}>
      {table('By region', REGIONS, (c) => c.regionListeners)}
      {table('By audience', AUDIENCES, (c) => c.audienceListeners)}
      <p className="muted small">
        Each company’s share of everyone tuned in to a broadcaster, with its average {PEOPLE[medium]} per slot underneath.
      </p>
    </Panel>
  );
}

/** Every channel by slot; with a channel id, only that channel's row, with each slot's program under its heading (0.25.0, #734). */
function WeekTable({ report, medium, channelId }: { report: WeeklyReport; medium: Medium; channelId?: string }) {
  const channels = report.channels
    .filter((c) => c.medium === medium && (!channelId || c.channelId === channelId))
    .sort((a, b) => Number(b.isPlayer) - Number(a.isPlayer) || avgListeners(b.slots) - avgListeners(a.slots));
  return (
    <Panel title={channelId ? 'Slots' : `${medium === 'tv' ? 'TV' : 'Radio'} channels by slot`}>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Channel</th>
              {SLOTS.map((slot, i) => (
                <th key={slot} scope="col" className="num">
                  {SLOT_NAMES[slot]}
                  {channelId && <div className="muted small">{channels[0]?.slots[i]?.programName}</div>}
                </th>
              ))}
              <th scope="col" className="num">Average</th>
            </tr>
          </thead>
          <tbody>
            {channels.map((c) => (
              <tr key={c.channelId} className={c.isPlayer ? 'ours-row' : undefined}>
                <th scope="row">{c.name}</th>
                {c.slots.map((slot, i) => (
                  <td key={i} className="num" title={slot.programName}>
                    {formatCount(slot.listeners)}
                    <div className="muted small">{formatPercent(slot.share)}</div>
                  </td>
                ))}
                <td className="num"><strong>{formatCount(avgListeners(c.slots))}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        Average daily {PEOPLE[medium]}, with each channel’s share of everyone {medium === 'tv' ? 'watching TV' : 'listening to the radio'} in its
        regions. {channelId ? '' : 'Hover a number to see the program.'}
      </p>
    </Panel>
  );
}

const ORDINALS = ['1st', '2nd', '3rd'];

/** One channel's week: its figures, its trend and its slots, for the Ratings tab of its page (0.25.0, #734). */
export function ChannelRatings({ game, channel }: { game: GameState; channel: Channel }) {
  const reports = game.weeklyReports;
  const latest = reports[reports.length - 1];
  const facts = channelRatings(game, channel.id);
  if (!latest) return <Empty>The first weekly ratings arrive on Monday.</Empty>;
  if (!facts) return <Empty>This channel isn’t in a weekly report yet: its first comes on Monday.</Empty>;
  const medium = channel.medium;
  const data = facts.trend.map((p) => ({ week: formatDate(p.fromDay).slice(4, -5), audience: Math.round(p.audience) }));
  return (
    <div className="stack-sm">
      <p>
        <strong>{formatCount(facts.average)}</strong> {PEOPLE[medium]} per slot · <strong>{ORDINALS[facts.rank - 1] ?? `${facts.rank}th`}</strong> of {facts.of}{' '}
        {medium === 'tv' ? 'TV' : 'radio'} {facts.of === 1 ? 'channel' : 'channels'} · {formatPercent(facts.share)} of the {medium === 'tv' ? 'viewing' : 'listening'}
      </p>
      <p className="muted small">
        Ad revenue in the week of {formatDate(latest.fromDay)}: {formatMoney(facts.revenue)}
        {facts.unsold !== null && ` · ${formatPercent(facts.unsold)} of the ad minutes unsold`}
      </p>
      {data.length > 1 && (
        <div className="chart">
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="week" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} stroke="var(--border)" />
              <YAxis tickFormatter={(v: number) => formatCompact(v)} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} stroke="var(--border)" width={48} />
              <Tooltip formatter={(value) => [formatCount(Number(value)), `${medium === 'tv' ? 'Viewers' : 'Listeners'} per slot`]} contentStyle={TOOLTIP_STYLE} />
              <Line dataKey="audience" stroke="var(--accent)" strokeWidth={3} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <WeekTable report={latest} medium={medium} channelId={channel.id} />
    </div>
  );
}

const LEVEL_NAMES = ['', 'Quality and audiences', 'Genres', 'Why your slots draw what they draw', 'A forecast'];

/**
 * What the researchers on market research found out about last week (0.25.0, #666): the more they did, the more levels the report has. Every channel
 * gets quality, audiences and genre, rivals’ too; the reasons are for your own slots; the forecast says what to expect next week.
 */
function MarketResearch({ game, report, medium }: { game: GameState; report: WeeklyReport; medium: Medium }) {
  const level = report.research ?? 0;
  const title = `${medium === 'tv' ? 'TV' : 'Radio'} market research`;
  if (level === 0) {
    if (medium === 'tv') return null;
    const waiting = marketResearchBlocker(game);
    return (
      <Panel title="Market research">
        <p className="muted small">
          No market research was done last week. Set researchers to market research on the Staff screen: the more they do, the more this shows about every channel.{' '}
          {waiting ?? ''}
        </p>
      </Panel>
    );
  }
  const channels = report.channels
    .filter((c) => c.medium === medium)
    .sort((a, b) => Number(b.isPlayer) - Number(a.isPlayer) || avgListeners(b.slots) - avgListeners(a.slots));
  if (channels.length === 0) return null;
  const audienceName = (id: string) => AUDIENCES.find((a) => a.id === id)?.name ?? id;
  return (
    <Panel title={title} actions={<Tag>Level {level} of {LEVEL_NAMES.length - 1}</Tag>}>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Channel</th>
              {SLOTS.map((slot) => <th key={slot} scope="col">{SLOT_NAMES[slot]}</th>)}
            </tr>
          </thead>
          <tbody>
            {channels.map((c) => (
              <tr key={c.channelId} className={c.isPlayer ? 'ours-row' : undefined}>
                <th scope="row">{c.name}</th>
                {c.slots.map((slot, i) => {
                  const d = slot.detail;
                  if (!d) return <td key={i} className="muted">–</td>;
                  const total = Object.values(d.audiences).reduce((sum, n) => sum + (n ?? 0), 0);
                  const top = Object.entries(d.audiences).sort((a, b) => b[1]! - a[1]!).slice(0, 2);
                  return (
                    <td key={i} title={slot.programName}>
                      <div>Quality {formatPercent(d.quality)}</div>
                      {d.genre && <div>{getGenre(d.genre).name}</div>}
                      {top.map(([id, n]) => <div key={id} className="muted small">{audienceName(id)} {formatPercent(total > 0 ? n! / total : 0)}</div>)}
                      {d.forecast !== undefined && <div className="small">Next week ≈ {formatCount(d.forecast)}</div>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {level >= 3 && <WhyTable channels={channels.filter((c) => c.isPlayer)} />}
      <p className="muted small">
        Last week’s market research, level {level}: {LEVEL_NAMES.slice(1, level + 1).join(', ').toLowerCase()}. More researchers on market research, or better ones, reach the next level
        {level < LEVEL_NAMES.length - 1 ? `: ${LEVEL_NAMES[level + 1]!.toLowerCase()}` : ''}. Hover a cell to see the program.
      </p>
    </Panel>
  );
}

/** Why your own slots draw what they draw: how well the genre suits the audience, freshness, reputation and promotion, and the rival to beat. */
function WhyTable({ channels }: { channels: WeeklyReport['channels'] }) {
  const rows = channels.flatMap((c) => c.slots.flatMap((slot, i) => (slot.detail?.why ? [{ c, slot, why: slot.detail.why, i }] : [])));
  if (rows.length === 0) return null;
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">Your slot</th>
            <th scope="col" className="num">Genre fit</th>
            <th scope="col" className="num">Freshness</th>
            <th scope="col" className="num">Reputation</th>
            <th scope="col" className="num">Promotion</th>
            <th scope="col">Strongest rival</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ c, slot, why, i }) => (
            <tr key={`${c.channelId}-${i}`} className="ours-row">
              <th scope="row">{c.name} · {SLOT_NAMES[SLOTS[i]!]} · {slot.programName}</th>
              <td className="num">{formatPercent(why.fit)}</td>
              <td className="num">{formatPercent(why.freshness)}</td>
              <td className="num">{formatPercent(why.reputation)}</td>
              <td className="num">+{formatPercent(why.promotion)}</td>
              <td>{why.rival ? `${why.rival.program} on ${why.rival.channel}` : 'None'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function History({ game, reports, hasTv }: { game: GameState; reports: WeeklyReport[]; hasTv: boolean }) {
  return (
    <Panel title="Previous weeks">
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Week of</th>
              <th scope="col" className="num">Your listeners</th>
              <th scope="col">Biggest radio rival</th>
              {hasTv && <th scope="col" className="num">Your viewers</th>}
              {hasTv && <th scope="col">Biggest TV rival</th>}
              <th scope="col" className="num">Your ad revenue</th>
            </tr>
          </thead>
          <tbody>
            {[...reports].reverse().map((r) => {
              const market = (medium: Medium) => {
                const totals = listenersByOwner(r, medium);
                const [rivalId, rival] = [...totals].filter(([id]) => id !== PLAYER).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
                return { you: totals.get(PLAYER) ?? 0, rivalId, rival };
              };
              const radio = market('radio');
              const tv = market('tv');
              return (
                <tr key={r.fromDay}>
                  <th scope="row">{formatDate(r.fromDay)}</th>
                  <td className="num">{formatCount(radio.you)} {radio.you > radio.rival && <Tag tone="good">#1</Tag>}</td>
                  <td>{ownerName(game, radio.rivalId)} · {formatCount(radio.rival)}</td>
                  {hasTv && <td className="num">{formatCount(tv.you)} {tv.you > tv.rival && <Tag tone="good">#1</Tag>}</td>}
                  {hasTv && <td>{ownerName(game, tv.rivalId)} · {formatCount(tv.rival)}</td>}
                  <td className="num">{formatMoney(r.channels.filter((c) => c.isPlayer).reduce((s, c) => s + c.revenue, 0))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
