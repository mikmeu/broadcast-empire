import { lockedReason, regionOpen, tvLicenseBlocker } from '../../sim/unlocks';
import { useState } from 'react';
import { ADS, BREAKING, JINGLES, MAX_PLAYER_CHANNELS, RENEWAL, SPECIALIZATION, TAKEOVER, THEME_WEEKS, WHOLE_TAKEOVER } from '../../config/balance';
import { findRivalChannel, isPublic, takeoverBlocker, takeoverChannels, takeoverPremium, takeoverPrice, takeoverTerms, wholeTakeoverBlocker, wholeTakeoverPrice, wholeTakeoverTerms } from '../../sim/takeovers';
import { isUnlocked } from '../../sim/unlocks';
import { AD_LAW_DAY, adAppeal, adIncome, adLimit, adsIn } from '../../sim/adMinutes';
import { nextThemeWeek } from '../../sim/themeWeekBooking';
import { LOGO_COLORS, LOGO_FONTS, LOGO_SHAPE_LABELS, PLAYER_LOGO_SHAPES } from '../../config/names';
import { PERSONALITIES } from '../../config/rivals';
import { getStoryGenre } from '../../config/genres';
import { adsLost, breakInPlan, storyForecast, storyPace, storyWorks } from '../../sim/breakingNewsBooking';
import { aheadOfRivals, leadStory, rivalRunDays } from '../../sim/breakingNews';
import { investigationOf } from '../../sim/investigations';
import { beatAt, slotAt } from '../../office/layout';
import { clock } from '../useGameLoop';
import { REGIONS, SLOTS, SLOT_NAMES, getRegion, type Medium, type RegionId } from '../../config/world';
import {
  assignToStory,
  breakIn,
  setAutoBreak,
  buyLicense,
  closeChannel,
  createChannel,
  dropLicense,
  placeBid,
  setAdMinutes,
  setChannelManager,
  setChannelEngineer,
  setCommercials,
  startJinglePack,
  takeOverLicense,
  takeOverRival,
  updateChannel,
  withdrawBid,
} from '../../sim/actions';
import { channelOffAirReason, channelSpecialization, scheduledChannels } from '../../sim/broadcast';
import { employeesWithDesk } from '../../sim/office';
import { effectiveSkill } from '../../sim/staff';
import { isLiveShow, liveAppeal, livePairs } from '../../sim/liveRoom';
import { promosPromotion } from '../../sim/marketing';
import { jingleBlocker, jingleDays, jingleLift, jingleTask } from '../../sim/jingles';
import { commercialTask } from '../../sim/commercials';
import { formatDate } from '../../sim/calendar';
import { dailyEpisodeCost, dailyRoyalties } from '../../sim/economy';
import { suggestChannelName } from '../../sim/names';
import { freeLicenses, licenseMonthly, licensePrice, licenseRise, licenseSlots, MEDIUM_NAMES, nextTvLicenseYear, playerAuctionReserve, playerLicenseCost, playerLicenseMonthly, playerLicensePrice, startReputation } from '../../sim/licenses';
import { PLAYER, type Auction, type Channel, type GameState, type Logo,type Rival, type RivalChannel } from '../../sim/state';
import { rivalWants } from '../../sim/auctions';
import { growthLimit } from '../../sim/rivalMoney';
import { moveNote, rivalPurse, rivalStance, rivalValue, rivalryWaits, shareAgainst } from '../../sim/rivals';
import { population } from '../../sim/world';
import { Empty, LogoBadge, Meter, Panel, PeoplePicker, Tag } from '../components';
import { confirmThen } from '../ConfirmDialog';
import { formatCompact, formatCount, formatMoney, formatPercent } from '../format';
import { channelRows, shownChannel, type ChannelRow } from '../channelList';
import { RecordCells, TransmitterRow } from './LicensesScreen';
import { Avatar } from '../Avatar';
import { Icon } from '../Icon';
import { useGame, useGameStore } from '../store';
import { useOnAir, type ChannelTab } from '../onAir';
import { ChannelRatings } from './RatingsScreen';
import { ChannelStaffing } from './StaffingScreen';

export function ChannelScreen() {
  const game = useGame();
  const [creating, setCreating] = useState<Medium | null>(null);
  const canAdd = game.channels.length < MAX_PLAYER_CHANNELS;
  // With radio and TV channels both, a filter shows one kind.
  const [only, setOnly] = useState<Medium | null>(null);
  const both = game.channels.some((c) => c.medium === 'radio') && game.channels.some((c) => c.medium === 'tv');
  const shown = game.channels.filter((c) => !both || !only || c.medium === only);
  // A channel's own page, when one is open; a channel that was closed or lost with another game leaves the list.
  const open = shownChannel(game, useOnAir((s) => s.openChannelId));

  return (
    <div className="two-col">
      <div className="stack">
        {open ? <ChannelPage key={open.id} game={game} channel={open} /> : <>
        <BreakingStrip game={game} />
        {game.channels.length === 0 && !creating && (
          <Panel title="Your channels" help="channels">
            <Empty>You don’t have a channel yet. Radio is the affordable way to start; TV comes later.</Empty>
          </Panel>
        )}
        {/* Starting a channel comes first: in sight however many channels there are, which is where the tutorial points. */}
        {creating ? (
          <NewChannelPanel medium={creating} onDone={() => setCreating(null)} />
        ) : (
          canAdd && (
            <div className="row">
              <button className={game.channels.length === 0 ? 'primary' : 'add-channel'} data-guide="start-radio" onClick={() => setCreating('radio')}>
                + Start a radio channel
              </button>
              <button className="add-channel" data-guide="start-tv" onClick={() => setCreating('tv')}>+ Start a TV channel</button>
            </div>
          )
        )}
        {both && (
          <div className="segmented" role="tablist" aria-label="Show channels">
            {([null, 'radio', 'tv'] as const).map((medium) => (
              <button key={medium ?? 'all'} role="tab" aria-selected={only === medium} className={only === medium ? 'active' : undefined} onClick={() => setOnly(medium)}>
                {medium === null ? 'All channels' : medium === 'tv' ? 'TV' : 'Radio'} ({game.channels.filter((c) => !medium || c.medium === medium).length})
              </button>
            ))}
          </div>
        )}
        {shown.length > 0 && (
          <Panel title="Your channels" help="channels">
            <div className="channel-list">
              {channelRows(game, shown).map((row) => (
                <ChannelRowView key={row.channel.id} row={row} />
              ))}
            </div>
          </Panel>
        )}
        </>}
      </div>
      <div className="stack">
        <AuctionsPanel game={game} />
        <MarketPanel game={game} />
        <RivalsPanel game={game} />
      </div>
    </div>
  );
}

/**
 * While a story breaks (0.20.0, #21; a race since 0.25.0, #620): the headline and its genre, how far the player's journalists have got it,
 * how many rivals have run it, the journalists to put on it, and what would go out on each channel when it is broken.
 */
function BreakingStrip({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const story = leadStory(game);
  const [picked, setPicked] = useState<number>(-1);
  if (!story || game.channels.length === 0) return null;
  const left = story.until - game.day;
  const percent = Math.floor(story.progress * 100);
  const rivals = rivalRunDays(game, story, game.day);
  const desked = employeesWithDesk(game);
  const works = storyWorks(game, desked);
  const forecast = storyForecast(game, story, desked);
  const toBreakAt = Math.round(BREAKING.breakAt * 100);
  const genre = getStoryGenre(story.genre);
  // The slot of the office clock when the button is pressed, unless one is picked.
  const clockSlot = () => slotAt(beatAt(game.day, clock.dayProgress));
  const shownSlot = picked >= 0 ? picked : clockSlot() >= 0 ? clockSlot() : SLOTS.findIndex((_, slot) => game.channels.some((c) => c.schedule[slot]));
  const plan = breakInPlan(game, Math.max(0, shownSlot));
  const done = story.brokeOn !== undefined;
  const auto = game.breakingNews.autoBreak;
  const nothing = !done && story.progress >= BREAKING.breakAt && aheadOfRivals(story, game.day) <= 0;
  const journalists = game.employees.filter((e) => e.role === 'journalist');
  const toggle = (id: string, on: boolean) => run((s) => assignToStory(s, on ? [...story.journalistIds, id] : story.journalistIds.filter((x) => x !== id)));
  return (
    <Panel title="Breaking news" help="breaking-news" actions={<Tag tone="danger">{left} {left === 1 ? 'day' : 'days'} left</Tag>}>
      <p className="breaking-headline" data-guide="breaking">{story.headline} <Tag>{genre.name}</Tag></p>
      <div className="breaking-progress" title={`${percent}% done. You can break it from ${Math.round(BREAKING.breakAt * 100)}%.`}>
        <Meter value={story.progress} />
        <span className="breaking-mark" style={{ left: `${BREAKING.breakAt * 100}%` }} aria-hidden />
      </div>
      <p className="muted small">{percent}% done. News shows draw more on a channel that has run the story.</p>
      {!done && story.progress < BREAKING.breakAt && (
        <p className="small breaking-forecast">
          {forecast.perDay === 0
            ? `Pick journalists to see when you could break it.`
            : forecast.breakDay === null
              ? `Too slow: this team won’t reach ${toBreakAt}% before the story closes.`
              : `At this pace you reach ${toBreakAt}% on ${formatDate(forecast.breakDay)}, ${forecast.breakDay - game.day} ${forecast.breakDay - game.day === 1 ? 'day' : 'days'} from now. ${forecast.ahead} of ${rivals.length} ${rivals.length === 1 ? 'rival' : 'rivals'} will not have run it by then.`}
        </p>
      )}
      {rivals.length === 0 ? (
        <p className="muted small">No rival has a news show to race you.</p>
      ) : (
        rivals.map((r) => (
          <p key={r.id} className="small breaking-rival">
            <strong>{r.name}</strong> {r.ran ? `ran it on ${formatDate(r.day)}` : `runs it on ${formatDate(r.day)}`}
          </p>
        ))
      )}
      {done ? (
        <p className="small">You broke it: a bulletin goes out in the {SLOT_NAMES[SLOTS[game.breakingNews.breakIns.find((b) => b.storyId === story.id && b.storyDay === story.day)?.slot ?? 0]!].toLowerCase()} slot.</p>
      ) : (
        <>
          <p className="small"><strong>Journalists on it</strong> (they work at {Math.round(BREAKING.storyWork * 100)}% on their shows meanwhile; an investigation is paused)</p>
          {journalists.length === 0 && <p className="muted small">You have no journalists. Hire some in Staff.</p>}
          <div className="breaking-crew">
            {/* The story has no limit on shows, so free here is not on an investigation. */}
            <PeoplePicker
              label="Journalists on the story"
              people={journalists.map((j) => {
                const match = j.seniority !== 'junior' && j.beat === genre.beat;
                const busy = investigationOf(game, j.id);
                return {
                  id: j.id,
                  name: j.name,
                  full: !!busy,
                  disabled: false,
                  picked: story.journalistIds.includes(j.id),
                  guide: `crew-${j.id}`,
                  lines: [
                    <Tag>{j.seniority ?? 'junior'} · {j.beat ?? 'news'}</Tag>,
                    ...(match ? [<Tag tone="good">knows {genre.name.toLowerCase()}</Tag>] : []),
                    ...(works(j) ? [<Tag>+{Math.round(storyPace(j, story) * 100)}% a day</Tag>] : []),
                    ...(busy ? [<Tag tone="warning">on an investigation</Tag>] : []),
                  ],
                };
              })}
              onPick={(id) => toggle(id, !story.journalistIds.includes(id))}
            />
          </div>
          <p className="small">
            <strong>Break it in the </strong>
            <select aria-label="Slot to break the story in" value={picked} onChange={(e) => setPicked(Number(e.target.value))}>
              <option value={-1}>the slot on the clock</option>
              {SLOTS.map((name, slot) => (
                <option key={slot} value={slot}>{SLOT_NAMES[name]}</option>
              ))}
            </select>
          </p>
          {plan.lines.map((line) => (
            <div key={line.channelId} className="breaking-row">
              <strong>{line.name}</strong>
              <span className="small">
                {line.kind === 'news' ? `${line.showName} carries it` : line.kind === 'bulletin' ? `a bulletin gives way to ${line.showName}, with ${100 - adsLost()}% of its ads` : line.why ?? ''}
              </span>
            </div>
          ))}
          {plan.hostId && plan.studioId && (
            <p className="muted small">The bulletin is read by {game.employees.find((e) => e.id === plan.hostId)?.name} from a free studio.</p>
          )}
          {nothing && <p className="small"><Tag tone="warning">Too late</Tag> Every rival has run it: a break now brings nothing extra.</p>}
          <button className="primary" disabled={plan.blocker !== null} title={plan.blocker ?? undefined} onClick={() => run((s) => breakIn(s, clockSlotOr(picked, game)))}>Break</button>
          {plan.blocker && <span className="muted small"> {plan.blocker}</span>}
          <p className="small breaking-auto">
            <label>
              <input
                type="checkbox"
                checked={auto !== undefined}
                onChange={(e) => run((s) => setAutoBreak(s, e.target.checked ? { at: 0.9, slot: SLOTS.indexOf('evening') } : null))}
              />{' '}
              Break it by itself at{' '}
            </label>
            <select aria-label="Percentage to break the story at" disabled={!auto} value={auto?.at ?? 0.9} onChange={(e) => auto && run((s) => setAutoBreak(s, { ...auto, at: Number(e.target.value) }))}>
              {[80, 85, 90, 95, 100].map((p) => (
                <option key={p} value={p / 100}>{p}%</option>
              ))}
            </select>{' '}
            in the{' '}
            <select aria-label="Slot to break the story in by itself" disabled={!auto} value={auto?.slot ?? SLOTS.indexOf('evening')} onChange={(e) => auto && run((s) => setAutoBreak(s, { ...auto, slot: Number(e.target.value) }))}>
              {SLOTS.map((name, slot) => (
                <option key={slot} value={slot}>{SLOT_NAMES[name]}</option>
              ))}
            </select>{' '}
            slot
          </p>
          {auto && <p className="muted small">It goes out by itself in the {SLOT_NAMES[SLOTS[auto.slot]!].toLowerCase()} slot the day after it reaches {Math.round(auto.at * 100)}%, and in another slot if that one can’t carry it. It leaves a story every rival has run.</p>}
        </>
      )}
    </Panel>
  );
}

/** The slot a break goes out in: the one picked, or the one on the office clock now, or the first slot with a show. */
function clockSlotOr(picked: number, game: GameState): number {
  if (picked >= 0) return picked;
  const now = slotAt(beatAt(game.day, clock.dayProgress));
  return now >= 0 ? now : Math.max(0, SLOTS.findIndex((_, slot) => game.channels.some((c) => c.schedule[slot])));
}

/** A radio station's jingle pack (0.25.0, #581): none yet, being made, or when it was made and how fresh it keeps the shows, with the button to make one. */
function JinglePackField({ game, channel }: { game: GameState; channel: Channel }) {
  const run = useGameStore((s) => s.run);
  const engineer = game.employees.find((e) => e.id === channel.engineerId && e.role === 'engineer');
  if (!engineer) return null;
  const task = jingleTask(engineer);
  const lift = jingleLift(game, channel);
  const blocker = jingleBlocker(game, channel.id);
  let status = 'None yet';
  if (task) status = `Being made, ${task.daysLeft} working ${task.daysLeft === 1 ? 'day' : 'days'} left`;
  else if (channel.jinglesOn != null) {
    const left = JINGLES.fade - (game.day - channel.jinglesOn);
    status = `Made ${formatDate(channel.jinglesOn)}${lift > 0 ? ` · +${Math.round(lift * 100)}% fresh for ${left} more ${left === 1 ? 'day' : 'days'}` : ''} · next from ${formatDate(channel.jinglesOn + JINGLES.every)}`;
  }
  return (
    <div className="field">
      <span className="field-label">Jingle pack</span>
      <div className="row wrap">
        <span className="small">{status}</span>
        <button
          disabled={blocker !== null}
          title={blocker ?? `${engineer.name} makes it in ${jingleDays(engineer.skill)} working days: every show on ${channel.name} sounds fresher for a while`}
          onClick={() => run((s) => startJinglePack(s, channel.id))}
        >
          Make a jingle pack
        </button>
      </div>
    </div>
  );
}

/** The commercials of the station's engineer (0.25.0, #584): the switch that has them take what sponsors ask for by themselves, and the one being made. */
function CommercialsField({ game, channel }: { game: GameState; channel: Channel }) {
  const run = useGameStore((s) => s.run);
  const engineer = game.employees.find((e) => e.id === channel.engineerId && e.role === 'engineer');
  if (!engineer) return null;
  const task = commercialTask(engineer);
  const on = engineer.commercials === true;
  return (
    <div className="field">
      <span className="field-label">Commercials for sponsors</span>
      <div className="row wrap">
        <button
          aria-pressed={on}
          title={`${on ? `${engineer.name} makes the commercials sponsors ask for by themselves. Click to stop` : `Click to have ${engineer.name} make the commercials sponsors ask for by themselves`}. You can accept one by hand in Sales either way.`}
          onClick={() => run((s) => setCommercials(s, engineer.id, !on))}
        >
          {on ? 'On' : 'Off'}
        </button>
        <span className="small">
          {task ? `Making one for ${task.sponsor}, ${task.daysLeft} working ${task.daysLeft === 1 ? 'day' : 'days'} left` : on ? 'Ready for the next request' : 'Not taking requests by themselves'}
        </span>
      </div>
    </div>
  );
}

function LogoEditor({ logo, onChange }: { logo: Logo; onChange: (logo: Logo) => void }) {
  return (
    <div className="logo-editor">
      <LogoBadge logo={logo} size={64} />
      <div className="stack-sm">
        <label>
          Initials
          <input value={logo.initials} maxLength={3} onChange={(e) => onChange({ ...logo, initials: e.target.value.toUpperCase() })} />
        </label>
        <div className="row" role="radiogroup" aria-label="Shape">
          {PLAYER_LOGO_SHAPES.map((shape) => (
            <button
              key={shape}
              type="button"
              role="radio"
              aria-checked={logo.shape === shape}
              aria-label={LOGO_SHAPE_LABELS[shape]}
              title={LOGO_SHAPE_LABELS[shape]}
              className={logo.shape === shape ? 'swatch active' : 'swatch'}
              onClick={() => onChange({ ...logo, shape })}
            >
              <LogoBadge logo={{ ...logo, shape, initials: '' }} size={20} />
            </button>
          ))}
        </div>
        <div className="row" role="radiogroup" aria-label="Font">
          {LOGO_FONTS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={logo.font === id}
              aria-label={label}
              title={label}
              className={logo.font === id ? 'swatch active' : 'swatch'}
              onClick={() => onChange({ ...logo, font: id })}
            >
              <span className={`logo-font-sample logo-font-${id}`}>Ab</span>
            </button>
          ))}
        </div>
        <div className="row" role="radiogroup" aria-label="Color">
          {LOGO_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              role="radio"
              aria-checked={logo.color === color}
              aria-label={`Color ${color}`}
              className={logo.color === color ? 'swatch active' : 'swatch'}
              onClick={() => onChange({ ...logo, color })}
            >
              <span className="color-dot" style={{ background: color }} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function NewChannelPanel({ medium, onDone }: { medium: Medium; onDone: () => void }) {
  const run = useGameStore((s) => s.run);
  const game = useGame();
  const [name, setName] = useState('');
  const [example] = useState(() => suggestChannelName(medium));
  const [logo, setLogo] = useState<Logo>({ shape: 'circle', font: 'display', color: LOGO_COLORS[0]!, initials: '' });
  const initials = logo.initials || name.split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 3).toUpperCase();

  return (
    <Panel title={`Start a ${MEDIUM_NAMES[medium]} channel`} help={medium === 'tv' ? 'television' : 'channels'}>
      <form
        className="stack-sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (run((s) => createChannel(s, { name, logo: { ...logo, initials }, medium }))) {
            onDone();
            // The new channel's page opens on Settings, where its manager is picked.
            const made = useGameStore.getState().game?.channels.at(-1);
            if (made) useOnAir.getState().open(made.id);
          }
        }}
      >
        <label>
          Channel name
          <span className="row">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={`e.g. ${example}`} />
            <button type="button" aria-label="Suggest a name" title="Suggest a name" onClick={() => setName(suggestChannelName(medium))}>🎲</button>
          </span>
        </label>
        <LogoEditor logo={{ ...logo, initials }} onChange={setLogo} />
        {medium === 'tv' ? (
          <p className="muted small">
            TV is a big step: a {getRegion('capital').name} license costs {formatMoney(licensePrice('tv', 'capital', game))} plus{' '}
            {formatMoney(licenseMonthly('tv', 'capital', game))} a month, TV studios cost €50,000–75,000 to equip, and
            produced TV shows have an episode budget every day they air. Movies, series and documentaries come from the
            content market and need a library.
          </p>
        ) : (
          <p className="muted small">After creating it, buy a license in at least one region and give it a channel manager.</p>
        )}
        <div className="row">
          <button className="primary" type="submit" data-guide="create-channel">Create channel</button>
          <button type="button" onClick={onDone}>Cancel</button>
        </div>
      </form>
    </Panel>
  );
}

/** The ad dial (0.21.0): minutes of ads an hour, with the law's limit and what the minutes do. */
function AdDial({ game, channel }: { game: GameState; channel: Channel }) {
  const run = useGameStore((s) => s.run);
  const minutes = channel.adMinutes;
  const limit = adLimit(game.day);
  const over = minutes > limit;
  const money = Math.round((adIncome(minutes) - 1) * 100);
  const appeal = Math.round((adAppeal(minutes) - 1) * 100);
  const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  // What advertisers bought on average over the slots that aired yesterday (0.21.0, #363); null before there is a day to read.
  const aired = game.lastDay?.channels.find((c) => c.channelId === channel.id)?.slots.filter((s) => s.listeners > 0) ?? [];
  const bought = aired.length > 0 ? Math.max(0, minutes - aired.reduce((sum, s) => sum + (s.unsold ?? 0), 0) / aired.length) : null;
  const lawChanges = game.day < AD_LAW_DAY ? ` From ${formatDate(AD_LAW_DAY)} it is ${ADS.lawLimit}.` : '';
  return (
    <div className="field" data-guide={`ad-dial-${channel.id}`}>
      <label className="field-label" htmlFor={`ad-minutes-${channel.id}`}>
        Ads: {minutes} min an hour ({adsIn(minutes)} ads)
      </label>
      <input
        id={`ad-minutes-${channel.id}`}
        type="range"
        style={{ width: '100%' }}
        min={ADS.min}
        max={ADS.max}
        step={ADS.step}
        value={minutes}
        onChange={(e) => run((s) => setAdMinutes(s, channel.id, Number(e.target.value)))}
      />
      {bought !== null && (
        <>
          <div aria-hidden style={{ position: 'relative', height: 6 }}>
            <span style={{ position: 'absolute', left: `${((Math.max(ADS.min, bought) - ADS.min) / (ADS.max - ADS.min)) * 100}%`, top: 0, width: 2, height: 6, background: 'currentColor' }} />
          </div>
          <span className="small">
            Advertisers bought {Math.round(bought * 10) / 10} of your {minutes} minutes yesterday.
            {bought < minutes - 0.05 && ' Shorter breaks cost no money they would not have bought anyway; a salesperson on airtime finds buyers for the rest.'}
          </span>
        </>
      )}
      <span className="muted small">
        The law allows {limit} minutes an hour.{lawChanges} Against {ADS.neutral} minutes: {signed(money)}% ad money now, {signed(appeal)}% appeal, and a reputation that drifts {minutes > ADS.neutral ? 'down' : minutes < ADS.neutral ? 'up' : 'nowhere'}. A sponsor’s minimum audience can be missed if listeners leave.
      </span>
      {over && <Tag tone="danger">Over the limit: viewers may complain, and the authority fines</Tag>}
    </div>
  );
}

/** One row of the list: the channel's logo and name, whether it is on air, its manager, last week's audience and licences. Clicking it opens its page. */
function ChannelRowView({ row }: { row: ChannelRow }) {
  const { channel, offAir, manager, audience, licenses } = row;
  const people = channel.medium === 'tv' ? 'viewers' : 'listeners';
  return (
    <div className="channel-row" data-guide={`channel-row-${channel.id}`}>
      <button type="button" className="channel-row-open" onClick={() => useOnAir.getState().open(channel.id)} title={`Open ${channel.name}`}>
        <span className="channel-title">
          <LogoBadge logo={channel.logo} size={32} /> <strong>{channel.name}</strong> <Tag>{channel.medium === 'tv' ? 'TV' : 'Radio'}</Tag>
        </span>
        <span className="channel-row-facts small">
          {offAir ? <Tag tone="danger">Off air: {offAir}</Tag> : <Tag tone="good">On air</Tag>}
          <span className={manager ? undefined : 'muted'}>{manager ?? 'No manager'}</span>
          <span title={`Average ${people} per slot in the latest weekly report`}>{audience === null ? '–' : formatCount(Math.round(audience))} {people}</span>
          <span>{licenses} {licenses === 1 ? 'license' : 'licenses'}</span>
        </span>
      </button>
      <button type="button" data-guide={`open-schedule-${channel.id}`} onClick={() => useOnAir.getState().show('schedule', channel.id)}>
        <Icon name="schedule" size={16} /> Schedule
      </button>
    </div>
  );
}

const CHANNEL_TABS: { id: ChannelTab; label: string }[] = [
  { id: 'settings', label: 'Settings' },
  { id: 'licences', label: 'Licences' },
  { id: 'staffing', label: 'Staffing' },
  { id: 'ratings', label: 'Ratings' },
];

/** A channel's own page: back to the list, its header and Schedule button, and the tabs Settings and Licences. */
function ChannelPage({ game, channel }: { game: GameState; channel: Channel }) {
  const tab = useOnAir((s) => s.channelTab);
  const offAir = channelOffAirReason(game, channel);
  return (
    <div className="stack">
      <div className="schedule-bar">
        <button type="button" onClick={() => useOnAir.getState().closeChannel()}>‹ All channels</button>
      </div>
      <Panel
        title={
          <span className="channel-title">
            <LogoBadge logo={channel.logo} size={36} /> {channel.name} <Tag>{channel.medium === 'tv' ? 'TV' : 'Radio'}</Tag>
          </span>
        }
        help="channels"
        actions={offAir ? <Tag tone="danger">Off air: {offAir}</Tag> : <Tag tone="good">On air</Tag>}
      >
        <div className="channel-schedule-row">
          <button className="primary" data-guide={`open-schedule-${channel.id}`} onClick={() => useOnAir.getState().show('schedule', channel.id)}>
            <Icon name="schedule" size={18} /> Schedule
          </button>
          <span className="muted small">
            {channel.schedule.filter(Boolean).length} of {SLOTS.length} slots have a show of their own. Shows are made, changed and put in a slot there.
          </span>
        </div>
        <div className="segmented" role="tablist" aria-label={`${channel.name} page`}>
          {CHANNEL_TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              className={tab === t.id ? 'active' : undefined}
              data-guide={`channel-tab-${t.id}-${channel.id}`}
              onClick={() => useOnAir.setState({ channelTab: t.id })}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'settings' && <ChannelSettings game={game} channel={channel} />}
        {tab === 'licences' && <ChannelLicenses game={game} channel={channel} />}
        {tab === 'staffing' && <ChannelStaffing game={game} channel={channel} />}
        {tab === 'ratings' && <ChannelRatings game={game} channel={channel} />}
      </Panel>
    </div>
  );
}

/** The Licences tab: where the channel broadcasts and could, and the record of each licence it holds. */
function ChannelLicenses({ game, channel }: { game: GameState; channel: Channel }) {
  const own = game.licenses.filter((l) => l.channelId === channel.id);
  return (
    <>
      <RegionTable game={game} channel={channel} />
      {own.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">License</th>
                <th scope="col">Transmitter</th>
                <th scope="col">Upheld this term</th>
                <th scope="col">Advantage at renewal</th>
              </tr>
            </thead>
            <tbody>
              {own.map((license) => (
                <tr key={license.id}>
                  <th scope="row">
                    {getRegion(license.regionId).name}
                    <div className="muted small">until {formatDate(license.expiresOn).slice(4)}</div>
                  </th>
                  <td>{isUnlocked(game, 'transmitters') ? <TransmitterRow game={game} license={license} /> : <span className="muted small">Not yet</span>}</td>
                  <RecordCells license={license} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">Switching licenses to renew by themselves, and the broadcasting authority’s rules and complaints, are under Licenses.</p>
    </>
  );
}

function ChannelSettings({ game, channel }: { game: GameState; channel: Channel }) {
  const run = useGameStore((s) => s.run);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(channel.name);
  const [logo, setLogo] = useState(channel.logo);
  const specialization = channelSpecialization(game, channel);
  const scheduler = scheduledChannels(game, employeesWithDesk(game)).get(channel.id);
  const episodes = dailyEpisodeCost(game, channel.schedule);
  const royalties = Math.round(dailyRoyalties(game, channel.schedule));
  const managers = game.employees.filter((e) => e.role === 'channelManager');
  const engineers = game.employees.filter((e) => e.role === 'engineer');
  const desked = employeesWithDesk(game);
  // A live room next to a radio studio of a music show on this station (0.25.0, #614).
  const livePaired = livePairs(game);
  const liveShow = channel.medium === 'radio' ? game.shows.find((s) => channel.schedule.includes(s.id) && s.studioId && livePaired.has(s.studioId) && isLiveShow(s)) : undefined;
  const liveEngineer = channel.engineerId && desked.has(channel.engineerId) ? engineers.find((e) => e.id === channel.engineerId) : undefined;
  const liveLift = liveShow ? liveAppeal(liveShow, liveEngineer ? effectiveSkill(game, liveEngineer, desked) : 0, false, livePaired) - 1 : 0;
  const nextWeek = nextThemeWeek(game, channel.id);

  return (
    <>
      <div className="field">
        <span className="field-label">Channel manager</span>
        {managers.length === 0 ? (
          <span className="muted small">Hire a channel manager in the Staff window.</span>
        ) : (
          <div className="choices hosts" role="radiogroup" aria-label={`Channel manager for ${channel.name}`} data-guide={game.channels[0]?.id === channel.id ? 'channel-manager' : `channel-manager-${channel.id}`}>
            {managers.map((m) => {
              // A manager runs one channel; the one they run already is named.
              const other = game.channels.find((c) => c.id !== channel.id && c.managerId === m.id);
              const chosen = channel.managerId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={chosen}
                  className={chosen ? 'choice active' : 'choice'}
                  disabled={other !== undefined}
                  title={other ? `Runs ${other.name}` : chosen ? 'Press again to take them off this channel' : undefined}
                  onClick={() => run((s) => setChannelManager(s, channel.id, chosen ? null : m.id))}
                >
                  <Avatar name={m.name} />
                  <strong>{m.name}</strong>
                  <span className="small">skill {m.skill} · {other ? `runs ${other.name}` : chosen ? 'runs this one' : 'free'}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      {channel.medium === 'radio' && (engineers.length > 0 || game.techs.includes('multitrack')) && (
        <div className="field">
          <span className="field-label">Audio engineer</span>
          {engineers.length === 0 ? (
            <span className="muted small">Hire an audio engineer in the Staff window. They give every produced show on this station its bump, and make promos and moods for it.</span>
          ) : (
            <div className="choices hosts" role="radiogroup" aria-label={`Audio engineer for ${channel.name}`}>
              {engineers.map((m) => {
                // An engineer works for one station; the one they work for already is named.
                const other = game.channels.find((c) => c.id !== channel.id && c.engineerId === m.id);
                const chosen = channel.engineerId === m.id;
                const desk = desked.has(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={chosen}
                    className={chosen ? 'choice active' : 'choice'}
                    disabled={other !== undefined}
                    title={other ? `Works for ${other.name}` : chosen ? 'Press again to take them off this station' : !desk ? 'They have no audio desk yet, so they do nothing' : undefined}
                    onClick={() => run((s) => setChannelEngineer(s, channel.id, chosen ? null : m.id))}
                  >
                    <Avatar name={m.name} />
                    <strong>{m.name}</strong>
                    <span className="small">skill {m.skill} · {other ? `works for ${other.name}` : !desk ? 'no audio desk' : chosen ? 'works here' : 'free'}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      {channel.medium === 'radio' && <JinglePackField game={game} channel={channel} />}
      {channel.medium === 'radio' && <CommercialsField game={game} channel={channel} />}
      <AdDial game={game} channel={channel} />
      <dl className="facts">
        <dt>Specialization</dt>
        <dd>
          {specialization ? (
            <>
              <Tag tone="good">{specialization} · +{Math.round((SPECIALIZATION.bonus - 1) * 100)}% appeal</Tag>
              {scheduler && <Tag tone="good">Music scheduler · +{Math.round(scheduler.bonus * 100)}% appeal on its music shows</Tag>}
            </>
          ) : (
            <span className="muted small">None: schedule {SPECIALIZATION.minSlots}+ shows from one genre group</span>
          )}
        </dd>
        {channel.medium === 'radio' && (channel.engineerId || (channel.promos ?? 0) > 0.005) && (
          <>
            <dt>Promos and moods</dt>
            <dd>
              {formatPercent(channel.promos ?? 0)} · +{Math.round(promosPromotion(game, channel.id) * 100)}% appeal
              {!(channel.engineerId && desked.has(channel.engineerId)) && <span className="muted small"> · fading, no audio engineer at work</span>}
            </dd>
          </>
        )}
        {liveShow && (
          <>
            <dt>Live room</dt>
            <dd>
              <Tag tone={liveLift > 0 ? 'good' : undefined}>+{Math.round(liveLift * 100)}% appeal on music shows</Tag>
              {!liveEngineer && <span className="muted small"> · needs an audio engineer at work</span>}
            </dd>
          </>
        )}
        {channel.medium === 'radio' && (
          <>
            <dt>Theme week</dt>
            <dd>
              {nextWeek ? (
                <>Next theme week: {THEME_WEEKS[nextWeek.kind].name.toLowerCase()}, {formatDate(nextWeek.startDay)}</>
              ) : (
                <span className="muted small">None planned.</span>
              )}{' '}
              <button className="link" onClick={() => useOnAir.getState().show('planner', channel.id)}>Year planner</button>
            </dd>
          </>
        )}
        {episodes > 0 && (
          <>
            <dt>Episode budgets</dt>
            <dd>{formatMoney(episodes)} a day for the produced shows on the schedule</dd>
          </>
        )}
        {royalties > 0 && (
          <>
            <dt>Music royalties</dt>
            <dd>About {formatMoney(royalties)} a day, after what the music shows earned yesterday</dd>
          </>
        )}
      </dl>

      {editing ? (
        <form
          className="stack-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (run((s) => updateChannel(s, channel.id, { name, logo }))) setEditing(false);
          }}
        >
          <label>
            Channel name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <LogoEditor logo={logo} onChange={setLogo} />
          <div className="row">
            <button className="primary" type="submit">Save</button>
            <button type="button" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="row">
          <button onClick={() => setEditing(true)}><Icon name="edit" size={13} /> Edit name and logo</button>
          <button
            className="link danger"
            onClick={() =>
              confirmThen({ title: `Close ${channel.name}?`, text: 'Its licenses are given back without a refund. Its shows stay.', confirm: 'Close it', danger: true }, () => run((s) => closeChannel(s, channel.id)))
            }
          >
            Close channel
          </button>
        </div>
      )}
    </>
  );
}

/** Where a channel broadcasts, and where it could. */
function RegionTable({ game, channel }: { game: GameState; channel: Channel }) {
  const run = useGameStore((s) => s.run);
  return (
    <div className="table-scroll">
      <table className="data-table region-table">
        <thead>
          <tr>
            <th scope="col">Region</th>
            <th scope="col">Reputation</th>
            <th scope="col" className="num">Fee / month</th>
            <th scope="col" />
          </tr>
        </thead>
        <tbody>
          {REGIONS.map((region) => {
            const license = game.licenses.find((l) => l.channelId === channel.id && l.regionId === region.id);
            const rep = channel.reputation[region.id];
            const free = freeLicenses(game, channel.medium, region.id);
            const auction = game.auctions.find((a) => a.medium === channel.medium && a.regionId === region.id);
            const nextYear = nextTvLicenseYear(region.id, game.day);
            return (
              <tr key={region.id}>
                <th scope="row">
                  {region.name}
                  <div className="muted small">
                    {formatCompact(population(region.id, game.day))} people
                    {license && ` · license until ${formatDate(license.expiresOn).slice(4)}`}
                  </div>
                </th>
                <td>
                  {license && rep !== undefined ? (
                    <span className="stat">
                      <Meter value={rep} tone="green" label={`Reputation ${Math.round(rep * 100)}`} /> {Math.round(rep * 100)}
                    </span>
                  ) : (
                    <span className="muted small">
                      {free} of {licenseSlots(channel.medium, region.id, game.day)} {MEDIUM_NAMES[channel.medium]} licenses free
                    </span>
                  )}
                </td>
                <td className="num">{formatMoney(playerLicenseMonthly(game, channel.medium, region.id, license ? 0 : 1))}</td>
                <td className="num">
                  {license ? (
                    <button
                      className="link danger"
                      onClick={() =>
                        confirmThen(
                          {
                            title: `Stop broadcasting ${channel.name} in ${region.name}?`,
                            text: `The license is given back without a refund, and you can’t buy another ${MEDIUM_NAMES[channel.medium]} license there for ${RENEWAL.barYears} years.`,
                            confirm: 'Drop it',
                            danger: true,
                          },
                          () => run((s) => dropLicense(s, license.id)),
                        )
                      }
                    >
                      Drop
                    </button>
                  ) : free === 0 && auction ? (
                    <span className="muted small">Up for auction</span>
                  ) : !regionOpen(game, region.id) ? (
                    <span className="muted small" title={lockedReason('regions')}>
                      <Icon name="locked" size={13} /> Not yet
                    </span>
                  ) : (
                    <button
                      className="primary"
                      data-guide={channel.medium === 'tv' ? `buy-tv-license-${region.id}` : `buy-license-${region.id}`}
                      disabled={free === 0}
                      title={free === 0 && channel.medium === 'tv' ? (nextYear ? `The broadcasting authority issues the next TV license here in ${nextYear}. It will be auctioned.` : 'No more TV licenses are planned here.') : undefined}
                      onClick={() => run((s) => buyLicense(s, channel.id, region.id))}
                    >
                      {free === 0 ? (channel.medium === 'tv' && nextYear ? `Next in ${nextYear}` : 'All taken') : `Buy · ${playerLicenseCost(game, channel.medium, region.id) === 0 ? 'no cost' : formatMoney(playerLicensePrice(game, channel.medium, region.id))}`}
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Licenses per region and medium: who holds them and how many are left. */
function MarketPanel({ game }: { game: GameState }) {
  const count = (medium: Medium, regionId: RegionId) => ({
    mine: game.licenses.filter((l) => l.medium === medium && l.regionId === regionId).length,
    rivals: game.rivals.flatMap((r) => r.channels).filter((c) => c.medium === medium && c.regionIds.includes(regionId)).length,
  });
  return (
    <Panel title="Licenses" help="licenses">
      <p className="muted small">
        Radio licenses grow with the population; rivals expand into free ones but never take the last one. TV licenses
        are issued a few at a time: a second in every region by 1972, then more over the years. Every new license is auctioned for a week first.
      </p>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col" rowSpan={2}>Region</th>
              <th scope="colgroup" colSpan={3} className="center">Radio</th>
              <th scope="colgroup" colSpan={3} className="center">TV</th>
            </tr>
            <tr>
              <th scope="col" className="num">You</th>
              <th scope="col" className="num">Rivals</th>
              <th scope="col" className="num">Free</th>
              <th scope="col" className="num">You</th>
              <th scope="col" className="num">Rivals</th>
              <th scope="col" className="num">Free</th>
            </tr>
          </thead>
          <tbody>
            {REGIONS.map((region) => {
              const radio = count('radio', region.id);
              const tv = count('tv', region.id);
              return (
                <tr key={region.id}>
                  <th scope="row">{region.name}</th>
                  <td className="num">{radio.mine}</td>
                  <td className="num">{radio.rivals}</td>
                  <td className="num">{freeLicenses(game, 'radio', region.id)}</td>
                  <td className="num">{tv.mine}</td>
                  <td className="num">{tv.rivals}</td>
                  <td className="num">{freeLicenses(game, 'tv', region.id)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** Open license auctions, with the player's sealed bid. */
export function AuctionsPanel({ game }: { game: GameState }) {
  // A rival's renewal round only matters if one of the player's channels could take the license over.
  const auctions = game.auctions.filter(
    (a) =>
      !a.holder ||
      a.holder.ownerId === PLAYER ||
      game.channels.some((c) => c.medium === a.medium && !game.licenses.some((l) => l.channelId === c.id && l.regionId === a.regionId)),
  );
  if (auctions.length === 0) return null;
  return (
    <Panel title="License auctions" help="auctions">
      <p className="muted small">
        Sealed bids: the highest bid wins when the auction closes, and you only pay if you win. Rivals that want the license
        bid above the reserve. Every license also returns here for a renewal round at the end of its {RENEWAL.termYears}-year
        term: the holder keeps it unless someone bids more than {Math.round((1 + RENEWAL.holderAdvantage) * 100)}% of the holder’s bid.
      </p>
      {auctions.map((a) => (
        <AuctionRow key={a.id} game={game} auction={a} />
      ))}
    </Panel>
  );
}

/** "Radio Nova", "Radio Nova and Telestar", "A, B and C". */
const nameList = (names: string[]) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

function AuctionRow({ game, auction }: { game: GameState; auction: Auction }) {
  const run = useGameStore((s) => s.run);
  const holder = auction.holder;
  const own = holder?.ownerId === PLAYER;
  const holderName = holder && (own ? game.channels : game.rivals.flatMap((r) => r.channels)).find((c) => c.id === holder.channelId)?.name;
  // Only the channel that holds a license can renew it; anything else is open to every channel that isn't in the region yet.
  const channels = game.channels.filter((c) =>
    own ? c.id === holder.channelId : c.medium === auction.medium && !game.licenses.some((l) => l.channelId === c.id && l.regionId === auction.regionId),
  );
  const [chosen, setChannelId] = useState(auction.bid?.channelId ?? '');
  // Channels can be created after this form first rendered.
  const channelId = channels.some((c) => c.id === chosen) ? chosen : (channels[0]?.id ?? '');
  const least = playerAuctionReserve(game, auction);
  // Why the chosen channel could not take a TV licence (#479).
  const tvBlocker = !holder && auction.medium === 'tv' && channelId ? tvLicenseBlocker(game, channelId) : null;
  const [amount, setAmount] = useState(String(auction.bid?.amount ?? least));
  const region = getRegion(auction.regionId).name;
  const license = `${auction.medium === 'tv' ? 'TV' : 'Radio'} license · ${region}`;
  // The rivals that want it and can reach the reserve now (#414), worked out live; nothing is saved.
  const wantedBy = game.rivals
    .filter((r) => rivalWants(game, r, auction.medium, auction.regionId) && (own ? r.money : growthLimit(r)) >= auction.reserve)
    .map((r) => r.name);
  const label = !holder ? license : own ? `Renewal · ${license} · ${holderName}` : `Take over · ${license} · held by ${holderName}`;

  return (
    <article className="deal-card">
      <header>
        <h3>{label}</h3>
        <span className="muted small">Closes {formatDate(auction.endsOn)}</span>
      </header>
      <div className="row muted small">
        <span>Reserve {formatMoney(auction.reserve)}{least > auction.reserve && `, ${formatMoney(least)} for you`}</span>·<span>{formatMoney(playerLicenseMonthly(game, auction.medium, auction.regionId, holder ? 0 : 1))}/month</span>·
        <span>
          {holder && !own
            ? 'The holder’s bid is secret'
            : wantedBy.length === 0
              ? 'No rival interest yet'
              : `${nameList(wantedBy)} want${wantedBy.length === 1 ? 's' : ''} it`}
        </span>
      </div>
      {own && !auction.bid && <p className="muted small">If you don’t bid, the reserve is paid for you. Bid more if rivals are interested.</p>}
      {auction.bid && (
        <div className="row">
          <Tag tone="good">Your bid: {formatMoney(auction.bid.amount)} for {game.channels.find((c) => c.id === auction.bid!.channelId)?.name}</Tag>
          <button className="link danger" onClick={() => run((s) => withdrawBid(s, auction.id))}>Withdraw</button>
        </div>
      )}
      {channels.length === 0 ? (
        <span className="muted small">Start a {MEDIUM_NAMES[auction.medium]} channel to bid.</span>
      ) : (
        <form
          className="row bid-form"
          onSubmit={(e) => {
            e.preventDefault();
            run((s) => placeBid(s, auction.id, channelId, Number(amount)));
          }}
        >
          <label>
            Channel
            <select value={channelId} onChange={(e) => setChannelId(e.target.value)}>
              {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label>
            Bid (€)
            <input type="number" min={least} step={1000} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <button className="primary" type="submit">{auction.bid ? 'Change bid' : 'Place bid'}</button>
        </form>
      )}
      {tvBlocker && (
        <p className="muted small" title={tvBlocker}>
          <Icon name="locked" size={13} /> {tvBlocker}
        </p>
      )}
    </article>
  );
}

const STANCE_WORDS = { ignores: 'Ignores you', watches: 'Watches you', fights: 'Fights you' } as const;
const STANCE_TONES = { ignores: undefined, watches: 'warning', fights: 'danger' } as const;
const PURSE_WORDS = { short: 'Short of money', comfortable: 'Comfortable', flush: 'Flush' } as const;

/** How a rival regards you, how much it has to spend, and what it is worth. */
function RivalRegard({ game, rival }: { game: GameState; rival: Rival }) {
  const stance = rivalStance(rival);
  const waits = rivalryWaits(game);
  const share = shareAgainst(game, rival);
  return (
    <>
      <Tag tone={STANCE_TONES[stance]}>{STANCE_WORDS[stance]}{waits ? ` ${waits}` : ''}</Tag>
      {!waits && share > 0 && <span className="muted small">you have {Math.round(share * 100)}% of the listeners you share</span>}
      <Tag>{PURSE_WORDS[rivalPurse(rival)]}</Tag>
      <span className="muted small">
        Worth {formatMoney(rivalValue(game, rival))}
        {rival.personality === 'highbrow' ? ', not for sale' : ''}
      </span>
    </>
  );
}

/** The card for buying a rival channel's licence in one region (#476): the price and what comes with it, and the channel that takes it. */
function TakeoverCard({ game, rival, channel, regionId, onDone }: { game: GameState; rival: Rival; channel: RivalChannel; regionId: RegionId; onDone: () => void }) {
  const run = useGameStore((s) => s.run);
  const channels = takeoverChannels(game, channel, regionId);
  const [chosen, setChosen] = useState('');
  const channelId = channels.some((c) => c.id === chosen) ? chosen : (channels[0]?.id ?? '');
  const { price } = takeoverTerms(game, rival, channel, regionId);
  const fee = playerLicenseMonthly(game, channel.medium, regionId, 1);
  const blocker = takeoverBlocker(game, channel.id, regionId, channelId || undefined);
  const reputation = Math.max(startReputation(game, regionId), TAKEOVER.reputation * (channel.reputation[regionId] ?? 0));
  const rise = channel.medium === 'radio' ? licenseRise(game, 1) / licenseRise(game, 0) - 1 : 0;
  return (
    <article className="deal-card">
      <header>
        <h3>Buy {channel.name}’s licence · {getRegion(regionId).name}</h3>
        <button className="link" onClick={onDone}>Close</button>
      </header>
      <div className="row muted small">
        <span>{formatMoney(price)}</span>·<span>{takeoverPremium(rival).toFixed(1)}× its value, for its rivalry and money</span>·
        <span>{formatMoney(fee)}/month in fees{rise > 0 ? `, and your radio fees rise by ${formatPercent(rise)}` : ''}</span>
      </div>
      <p className="muted small">
        You start with {Math.round(reputation * 100)} reputation there and {Math.round(TAKEOVER.listeners * 100)}% of its people at first. {rival.name} keeps the money.
      </p>
      {channels.length === 0 ? (
        <span className="muted small">{blocker}</span>
      ) : (
        <form
          className="row bid-form"
          onSubmit={(e) => {
            e.preventDefault();
            run((s) => takeOverLicense(s, channel.id, regionId, channelId));
            onDone();
          }}
        >
          <label>
            Channel
            <select value={channelId} onChange={(e) => setChosen(e.target.value)}>
              {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <button className="primary" type="submit" disabled={blocker !== null} title={blocker ?? undefined}>Buy</button>
          {blocker && <span className="muted small">{blocker}</span>}
        </form>
      )}
    </article>
  );
}

/** The card for buying a whole rival (#477): which channels to keep, the hosts who join, and what you pay and get back. */
function WholeTakeoverCard({ game, rival, onDone }: { game: GameState; rival: Rival; onDone: () => void }) {
  const run = useGameStore((s) => s.run);
  const room = Math.max(0, MAX_PLAYER_CHANNELS - game.channels.length);
  // Kept by default while there is room, the first channels first.
  const [closed, setClosed] = useState<string[] | null>(null);
  const keep = rival.channels.filter((c, i) => (closed ? !closed.includes(c.id) : i < room)).map((c) => c.id);
  const toggle = (id: string) => setClosed(rival.channels.filter((c) => (keep.includes(c.id) ? c.id === id : c.id !== id)).map((c) => c.id));
  const terms = wholeTakeoverTerms(game, rival, keep);
  const blocker = wholeTakeoverBlocker(game, rival.id, keep);
  const gain = terms.revenue - terms.fees - terms.salaries;
  return (
    <article className="deal-card">
      <header>
        <h3>Buy {rival.name} outright</h3>
        <button className="link" onClick={onDone}>Close</button>
      </header>
      <div className="row muted small">
        <span>You pay {formatMoney(terms.price)}</span>·<span>and get its {formatMoney(terms.money)} back</span>·
        <span>{takeoverPremium(rival).toFixed(1)}× + {WHOLE_TAKEOVER.extraPremium} its value</span>
      </div>
      <div className="column">
        {rival.channels.map((c) => (
          <label key={c.id} className="row small">
            <input type="checkbox" checked={keep.includes(c.id)} onChange={() => toggle(c.id)} />
            {keep.includes(c.id) ? 'Keep' : 'Close'} {c.name}{c.medium === 'tv' ? ' (TV)' : ''}, {c.regionIds.length} region{c.regionIds.length === 1 ? '' : 's'}
          </label>
        ))}
      </div>
      <p className="muted small">
        A closed channel’s licences go free. A kept one comes with its shows and hosts, but without studios or crews: give it some before it airs.
        Kept channels earn about {formatMoney(terms.revenue)} a year and cost {formatMoney(terms.fees)} a year in licence fees (your radio fees rise); the hosts cost {formatMoney(terms.salaries)} a year. That is {gain >= 0 ? '' : '−'}{formatMoney(Math.abs(gain))} a year.
      </p>
      <div className="small">
        <strong>Hosts who join:</strong>{' '}
        {terms.hosts.length === 0 ? 'none' : terms.hosts.map((h) => `${h.name} (fame ${Math.round(h.fame)}, ${formatMoney(h.salary)}/month)`).join(', ')}
      </div>
      <div className="row bid-form">
        <button className="primary" disabled={blocker !== null} title={blocker ?? undefined} onClick={() => { run((s) => takeOverRival(s, rival.id, keep)); onDone(); }}>
          Buy {rival.name}
        </button>
        {blocker && <span className="muted small">{blocker}</span>}
      </div>
    </article>
  );
}

function RivalsPanel({ game }: { game: GameState }) {
  const regionName = (id: string) => REGIONS.find((r) => r.id === id)?.name ?? id;
  const open = isUnlocked(game, 'takeovers');
  const wholeOpen = isUnlocked(game, 'wholeTakeover');
  const [buying, setBuying] = useState<{ channelId: string; regionId: RegionId } | null>(null);
  const [buyingRival, setBuyingRival] = useState<string | null>(null);
  const card = buying && findRivalChannel(game, buying.channelId);
  const wholeCard = game.rivals.find((r) => r.id === buyingRival);
  return (
    <Panel title="Competition" help="rivals">
      {card && buying && <TakeoverCard game={game} rival={card.rival} channel={card.channel} regionId={buying.regionId} onDone={() => setBuying(null)} />}
      {wholeCard && <WholeTakeoverCard game={game} rival={wholeCard} onDone={() => setBuyingRival(null)} />}
      {game.rivals.map((rival) => (
        <div key={rival.id} className="rival-block">
          <div className="rival-head">
            <strong>{rival.name}</strong> <Tag>{PERSONALITIES[rival.personality].label}</Tag>
            {wholeOpen && !isPublic(rival) && <button className="link" onClick={() => setBuyingRival(rival.id)}>Buy outright {formatMoney(wholeTakeoverPrice(game, rival))}</button>}
          </div>
          <div className="rival-head">
            <RivalRegard game={game} rival={rival} />
          </div>
          {moveNote(rival, false, game.day) && <div className="muted small">{moveNote(rival, false, game.day)}</div>}
          {rival.channels.map((rc) => {
            const reps = Object.values(rc.reputation);
            const avg = reps.reduce((a, b) => a + (b ?? 0), 0) / Math.max(1, reps.length);
            return (
              <div key={rc.id} className="rival">
                <LogoBadge logo={rc.logo} size={28} />
                <div>
                  <div>
                    {rc.name} {rc.medium === 'tv' && <Tag>TV</Tag>}
                  </div>
                  <div className="muted small">
                    {rc.regionIds.map((r, i) => {
                      const blocker = open ? takeoverBlocker(game, rc.id, r) : 'locked';
                      // A licence that can be bought gets a link, even when the money is short (the card says so); the rest give their reason.
                      const buyable = blocker === null || blocker.startsWith('Not enough money');
                      return (
                        <span key={r}>
                          {i > 0 && ', '}
                          {regionName(r)}
                          {buyable ? (
                            <>
                              {' '}
                              <button className="link" onClick={() => setBuying({ channelId: rc.id, regionId: r })}>Buy {formatMoney(takeoverPrice(game, rival, rc, r))}</button>
                            </>
                          ) : (
                            open && blocker.includes('last region') && <span title={blocker}> (last region)</span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <span className="stat">
                  <Meter value={avg} tone="green" label={`Reputation ${Math.round(avg * 100)}`} /> {Math.round(avg * 100)}
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </Panel>
  );
}
