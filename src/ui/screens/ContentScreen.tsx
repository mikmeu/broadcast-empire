import { useState } from 'react';
import { GENRES, getGenre, type GenreId } from '../../config/genres';
import { AUTOMATION, EVENTS, FILM_STUDIOS, PRODUCTION, RECORDS, SPORTS_RIGHTS } from '../../config/balance';
import { FILM_STUDIO_LIST, getFilmStudio, type FilmStudio } from '../../config/filmStudios';
import { getCompany, getFlavour, openCompanies, type ProductionCompany, type SeriesKind } from '../../config/productionCompanies';
import { airingPrice, buyCompany, buyRecords, buyRights, buyTitle, cancelOrder, endSeason, endStudio, orderSeason, orderShow, signSeason, recordsPrice, discardTitle, placeRightsBid, rightsPrice, signStudio, titlePrice, withdrawRightsBid, setAutomation } from '../../sim/actions';
import { channelAutomationWaiting } from '../../sim/automation';
import { sortBlocker } from '../../sim/deliveries';
import { employeesWithDesk } from '../../sim/office';
import { dealBlocker, dealWhere, daysLeft, endPenalty, playerDeals, proposeDeal, titleOptions } from '../../sim/filmStudios';
import { buyBlocker, dealEndDay, dealOfSeries, getSeries, libraryAirings, libraryTitleCount, salePrice,orderBlocker, orderOfSeries, orderSeasonTerms, orderShowBlocker, orderShowTerms, playerSeasons, proposeSeason, seasonAppeal, seasonBlocker, seasonDaysLeft, seasonPenalty, seasonRenewNote, showFlavours } from '../../sim/productions';
import { settledFreshness } from '../../sim/insight';
import { formatDate } from '../../sim/calendar';
import { hasRecords, libraryCapacity, libraryUsed, playsRecords, postRoomNeeded, recordsBlocker } from '../../sim/content';
import { genreAvailable } from '../../sim/tech';
import { isUnlocked, lockedReason } from '../../sim/unlocks';
import { eventRightsHolder, nextSportsEvent } from '../../sim/events';
import { PLAYER, type GameState, type RightsAuction, type StudioDeal } from '../../sim/state';
import { Empty, Meter, Panel, Tag } from '../components';
import { confirmThen } from '../ConfirmDialog';
import { formatMoney, formatPercent } from '../format';
import { useGame, useGameStore } from '../store';
import { shownContentTab, useOnAir, type ContentTab } from '../onAir';

/** Licensed TV genres that have titles on the market this month. */
const LICENSED = GENRES.filter((g) => g.kind === 'licensed');

export function ContentScreen() {
  const game = useGame();
  // The market and the sports rights are for television; the records and the library are open to a company with a library (0.18.0).
  const open = isUnlocked(game, 'content');
  const chosen = useOnAir((s) => s.contentTab);
  const tab = shownContentTab(chosen, open);
  const locked = (title: string) => <Panel title={title}><Empty>{lockedReason('content')}</Empty></Panel>;
  return (
    <div className="stack">
      <div className="segmented" role="tablist" aria-label="Content">
        {CONTENT_TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'active' : undefined}
            data-guide={`content-${t.id}`}
            onClick={() => useOnAir.setState({ contentTab: t.id })}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'series' && (open ? <ProductionPanel game={game} /> : locked('Production companies'))}
      {tab === 'films' && (open ? <FilmStudiosPanel game={game} /> : locked('Film studios'))}
      {tab === 'market' &&
        (open ? (
          <div className="two-col">
            <div className="stack">
              <MarketPanel game={game} />
            </div>
            <div className="stack">
              <EventRightsPanel game={game} />
              <SportsPanel game={game} />
            </div>
          </div>
        ) : (
          locked('Content market')
        ))}
      {tab === 'library' && (
        <div className="two-col">
          <div className="stack">
            <LibraryPanel game={game} />
          </div>
          <div className="stack">
            <RecordsPanel game={game} />
          </div>
        </div>
      )}
    </div>
  );
}

const CONTENT_TABS: { id: ContentTab; label: string }[] = [
  { id: 'series', label: 'Series' },
  { id: 'films', label: 'Films' },
  { id: 'market', label: 'Market' },
  { id: 'library', label: 'Library' },
];

/** One switch on the Studios and the Production companies panels (0.25.0, #679): a TV channel manager signs ended contracts and seasons again. */
function ContentDealsSwitch({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  if (!game.employees.some((e) => e.role === 'channelManager')) return null;
  const waiting = channelAutomationWaiting(game, game.channels.filter((c) => c.medium === 'tv'));
  return (
    <label className="settings-row">
      <input type="checkbox" checked={game.automation.contentDeals} onChange={(e) => run((s) => setAutomation(s, 'contentDeals', e.target.checked))} />
      <span>
        Sign contracts and seasons again by themselves
        <span className="muted small">
          {' '}
          · your best TV channel manager signs a studio contract again on the day it ends, for the same titles and months, and the next season of a series whose last season drew at least {formatPercent(PRODUCTION.popularity.reference)} of the audience. Not if it would leave less than {AUTOMATION.reserveDays} days of running costs in the bank. New orders are always yours.
          {waiting ? ` ${waiting}` : ''}
        </span>
      </span>
    </label>
  );
}

/** Who holds a film studio, as the card says it. */
function holderLabel(game: GameState, deal: StudioDeal | undefined): string {
  if (!deal) return 'Free';
  if (deal.ownerId === PLAYER) return `Yours, until ${formatDate(deal.endDay)}`;
  return `${game.rivals.find((r) => r.id === deal.ownerId)?.name ?? 'A rival'}, until ${formatDate(deal.endDay)}`;
}

const TIER_NAMES = { big: 'Big', medium: 'Medium', small: 'Small' } as const;
const makes = (studio: FilmStudio) => studio.genres.map((g) => (g === 'movies' ? 'films' : 'documentaries')).join(' and ');

/** The film studios (0.25.0, #684): a card for each, a form for the deal, and your contracts. */
function FilmStudiosPanel({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const mine = playerDeals(game);
  return (
    <Panel title="Film studios" help="film-studios">
      <p className="muted small">
        Films and documentaries come from the studios, on an exclusive contract: its titles are in your library until it ends,
        and each airing is paid on the day it airs. Part of the contract is paid when you sign.
      </p>
      <ContentDealsSwitch game={game} />
      {mine.length > 0 && (
        <div>
          <h3 className="small">Your contracts</h3>
          {mine.map((deal) => {
            const studio = getFilmStudio(deal.studioId);
            const penalty = endPenalty(game, deal);
            const where = dealWhere(game, deal.id);
            const way = where.van + where.post;
            const stuck = where.post > 0 ? sortBlocker(game, employeesWithDesk(game)) : null;
            return (
              <div key={deal.id}>
                <div className="row">
                  <strong>{studio.name}</strong>
                  <span className="muted small">
                    {deal.titles} titles · {formatMoney(deal.perAiring)} an airing · {daysLeft(game, deal)} days left, until {formatDate(deal.endDay)}
                  </span>
                  <button
                    className="link danger"
                    onClick={() =>
                      confirmThen({ title: 'End the deal now?', text: `Ending it now costs ${formatMoney(penalty)}, half of what is left of it. Its titles leave the library.`, confirm: 'End it', danger: true }, () => run((s) => endStudio(s, deal.id)))
                    }
                  >
                    End early
                  </button>
                </div>
                <div className="muted small deal-where">
                  {where.library} in the library{where.van > 0 && ` · ${where.van} on the van`}{where.post > 0 && ` · ${where.post} in the post room`}
                  {way > 0 && stuck && <> · {stuck}</>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="studio-cards">
        {FILM_STUDIO_LIST.map((studio) => (
          <StudioCard key={studio.id} game={game} studio={studio} />
        ))}
      </div>
    </Panel>
  );
}

function StudioCard({ game, studio }: { game: GameState; studio: FilmStudio }) {
  const run = useGameStore((s) => s.run);
  const options = titleOptions(studio);
  const [open, setOpen] = useState(false);
  const [titles, setTitles] = useState(options[0]!);
  const [months, setMonths] = useState(FILM_STUDIOS.months[FILM_STUDIOS.months.length - 1]!);
  const deal = game.studioDeals.find((d) => d.studioId === studio.id);
  const terms = proposeDeal(game, studio.id, titles);
  const blocker = dealBlocker(game, studio.id, titles, months);
  const makesNothing = !studio.genres.some((g) => genreAvailable(game, g));
  return (
    <article className="deal-card">
      <header>
        <h3>{studio.name}</h3>
        <Tag>{TIER_NAMES[studio.tier]}</Tag>
      </header>
      <div className="muted small">
        Makes {makes(studio)} · up to {studio.catalogue} titles
      </div>
      <span className="stat small">
        <Meter value={studio.quality[1]} label={`Best quality ${formatPercent(studio.quality[1])}`} /> quality {formatPercent(studio.quality[0])}–{formatPercent(studio.quality[1])}
      </span>
      <div className="small">{holderLabel(game, deal)}</div>
      {makesNothing ? (
        <p className="muted small">{blocker}</p>
      ) : deal ? (
        deal.ownerId !== PLAYER && blocker && <p className="muted small">{blocker}</p>
      ) : !open ? (
        <button className="primary" onClick={() => setOpen(true)}>Make an offer</button>
      ) : (
        <div className="studio-form">
          <label className="small">
            Titles{' '}
            <select value={titles} onChange={(e) => setTitles(Number(e.target.value))}>
              {options.map((n) => (
                <option key={n} value={n}>{n} titles</option>
              ))}
            </select>
          </label>
          <div className="segmented" role="group" aria-label="Length">
            {FILM_STUDIOS.months.map((m) => (
              <button key={m} aria-pressed={m === months} className={m === months ? 'active' : undefined} onClick={() => setMonths(m)}>
                {m} months
              </button>
            ))}
          </div>
          <div className="small">
            The studio asks {formatMoney(terms.perAiring)} an airing, {formatMoney(terms.upfront)} up front, {formatMoney(terms.total)} if every title airs once.
          </div>
          <div className="muted small">
            One airing a day, the titles stay {formatPercent(settledFreshness(titles))} fresh.
          </div>
          <div className="row">
            <button className="primary" disabled={blocker !== null} onClick={() => run((s) => signStudio(s, studio.id, titles, months))}>Sign</button>
            <button className="link" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          {blocker && <p className="muted small">{blocker}</p>}
        </div>
      )}
    </article>
  );
}

const KIND_NAMES = { series: 'Series', cartoons: 'Cartoons' } as const;

/** The production companies (0.25.0, #694): a card for each company with its series, and your seasons on the air. */
function ProductionPanel({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const [kind, setKind] = useState<SeriesKind>('series');
  const mine = playerSeasons(game);
  const trading = openCompanies(game);
  const ofKind = game.series.filter((s) => s.kind === kind && trading.some((c) => c.id === s.companyId));
  const companies = trading.filter((c) => ofKind.some((s) => s.companyId === c.id));
  const forSale = game.companies.filter((c) => c.status === 'forSale');
  // A kind you can't air yet shows why, from the first of its series.
  const lead = ofKind.find((s) => getCompany(game, s.companyId).status === 'open');
  const notYet = lead && !genreAvailable(game, kind) ? seasonBlocker(game, lead.id) : null;
  return (
    <Panel title="Production companies" help="production-companies">
      <p className="muted small">
        Series and cartoons come from production companies, one season at a time. A season brings {PRODUCTION.episodesPerSeason} new episodes, then
        reruns, and leaves the library after {PRODUCTION.seasonMonths} months. Part of it is paid when you sign; each airing is paid on the day it airs.
      </p>
      <ContentDealsSwitch game={game} />
      {game.productionOrders.length > 0 && (
        <div>
          <h3 className="small">In production</h3>
          {game.productionOrders.map((order) => (
            <div key={order.id} className="series-row">
              <div className="row">
                <strong>{order.name}, season {order.season}</strong>
                <span className="muted small">{getCompany(game, order.companyId).name} · ready on {formatDate(order.readyDay)}</span>
                <button
                  className="link danger"
                  onClick={() => confirmThen({ title: 'Cancel the order?', text: `The upfront ${formatMoney(order.upfront)} is not refunded.`, confirm: 'Cancel it', danger: true }, () => run((s) => cancelOrder(s, order.id)))}
                >
                  Cancel
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {mine.length > 0 && (
        <div>
          <h3 className="small">Your seasons</h3>
          {mine.map((deal) => {
            const series = getSeries(game, deal.seriesId)!;
            const penalty = seasonPenalty(game, deal);
            const where = dealWhere(game, deal.id);
            const way = where.van + where.post;
            const stuck = where.post > 0 ? sortBlocker(game, employeesWithDesk(game)) : null;
            const left = [...game.library, ...game.merch.deliveries.titles.flatMap((l) => l.titles)].filter((t) => t.dealId === deal.id).reduce((sum, t) => sum + (t.newEpisodes ?? 0), 0);
            return (
              <div key={deal.id} className="series-row">
                <div className="row">
                  <strong>{series.name}, season {deal.season}</strong>
                  <span className="muted small">{getCompany(game, series.companyId).name} · {formatMoney(deal.perAiring)} an airing</span>
                  <button
                    className="link danger"
                    onClick={() =>
                      confirmThen({ title: 'End the deal now?', text: `Ending it now costs ${formatMoney(penalty)}, half of what is left of it. Its episodes leave the library, and the season counts as made.`, confirm: 'End it', danger: true }, () => run((s) => endSeason(s, deal.id)))
                    }
                  >
                    End early
                  </button>
                </div>
                <div className="muted small series-figures">
                  <span>{left} new episodes left</span>
                  <span>{seasonDaysLeft(game, deal)} days left, until {formatDate(deal.endDay)}</span>
                  <span>{deal.aired > 0 ? `${formatPercent(deal.shareTotal / deal.aired)} of the audience so far` : 'Not aired yet'}</span>
                  <span>{seasonRenewNote(game, deal)}</span>
                </div>
                <div className="muted small deal-where">
                  {where.library} in the library{where.van > 0 && ` · ${where.van} on the van`}{where.post > 0 && ` · ${where.post} in the post room`}
                  {way > 0 && stuck && <> · {stuck}</>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {forSale.length > 0 && (
        <div>
          <h3 className="small">For sale</h3>
          <div className="studio-cards">
            {forSale.map((company) => (
              <SaleCard key={company.id} game={game} company={company} />
            ))}
          </div>
        </div>
      )}
      <div className="segmented" role="tablist" aria-label="Kind">
        {(['series', 'cartoons'] as const).map((k) => (
          <button key={k} role="tab" data-guide={`companies-${k}`} aria-selected={k === kind} className={k === kind ? 'active' : undefined} onClick={() => setKind(k)}>
            {KIND_NAMES[k]}
          </button>
        ))}
      </div>
      {notYet && <p className="muted small">{notYet}</p>}
      <div className="studio-cards">
        {companies.map((company) => (
          <CompanyCard key={company.id} game={game} company={company} kind={kind} />
        ))}
      </div>
    </Panel>
  );
}

/** A company going under (0.25.0, #696): its price, what its library brings, and a Buy button. */
function SaleCard({ game, company }: { game: GameState; company: ProductionCompany }) {
  const run = useGameStore((s) => s.run);
  const price = salePrice(game, company);
  const titles = libraryTitleCount(game, company);
  const blocker = buyBlocker(game, company.id);
  return (
    <article className="deal-card">
      <header>
        <h3>{company.name}</h3>
        <Tag>{TIER_NAMES[company.tier]}</Tag>
      </header>
      <div className="small">For sale until {formatDate(company.forSaleUntil ?? game.day)}</div>
      <div className="small">{formatMoney(price)}</div>
      <div className="muted small">
        Its library: {titles} titles, {libraryAirings(game, company)} airings, no cost per airing
      </div>
      <div className="row">
        <button
          className="primary"
          data-guide="buy-company"
          disabled={blocker !== null}
          onClick={() => confirmThen({ title: `Buy ${company.name}?`, text: `It costs ${formatMoney(price)}. Its ${titles} titles come into your library.`, confirm: 'Buy' }, () => run((s) => buyCompany(s, company.id)))}
        >
          Buy
        </button>
      </div>
      {blocker && <p className="muted small">{blocker}</p>}
    </article>
  );
}

function CompanyCard({ game, company, kind }: { game: GameState; company: ProductionCompany; kind: SeriesKind }) {
  const run = useGameStore((s) => s.run);
  const list = game.series.filter((s) => s.companyId === company.id && s.kind === kind);
  const flavours = [...new Set(list.map((s) => getFlavour(s.flavour).name))].join(', ');
  return (
    <article className="deal-card">
      <header>
        <h3>{company.name}</h3>
        <Tag>{TIER_NAMES[company.tier]}</Tag>
        {company.status === 'forSale' && <Tag>Going under</Tag>}
      </header>
      <div className="muted small">Makes {flavours.toLowerCase()}</div>
      <span className="stat small">
        <Meter value={company.quality[1]} label={`Best quality ${formatPercent(company.quality[1])}`} /> quality {formatPercent(company.quality[0])}–{formatPercent(company.quality[1])}
      </span>
      {list.map((series) => {
        const deal = dealOfSeries(game, series.id);
        const order = orderOfSeries(game, series.id);
        const stopped = series.stopped === true && !deal && !order;
        const blocker = deal || stopped ? null : seasonBlocker(game, series.id);
        const terms = stopped ? orderSeasonTerms(game, series.id) : proposeSeason(game, series.id);
        const orderBlock = stopped ? orderBlocker(game, series.id) : null;
        const over = series.season >= PRODUCTION.maxSeasons;
        return (
          <div key={series.id} className="series-row">
            <div className="row">
              <strong>{series.name}</strong>
              <span className="muted small">{getFlavour(series.flavour).name}</span>
            </div>
            <div className="muted small series-figures">
              <span>{over ? `Ended after ${PRODUCTION.maxSeasons} seasons` : stopped ? `Stopped after season ${series.season}` : `Season ${series.season + 1} next`}</span>
              {series.orderedBy === PLAYER && <span>Made for you</span>}
              <span>{formatPercent(series.popularity)} of the audience</span>
              <span>Quality {formatPercent(series.quality)}</span>
              {seasonAppeal(series.season + 1) < 1 && !over && <span>Past its best</span>}
            </div>
            {!over && (
              <div className="small">
                {formatMoney(terms.perAiring)} an airing · {formatMoney(terms.upfront)} up front · {formatMoney(terms.total)} if every episode airs once
              </div>
            )}
            {deal ? (
              <div className="small">{deal.ownerId === PLAYER ? `Yours, season ${deal.season} until ${formatDate(deal.endDay)}${over ? '' : '. Next season can be signed once it has ended'}` : `Held until ${formatDate(deal.endDay)}`}</div>
            ) : order ? (
              <div className="small">Season {order.season} ready on {formatDate(order.readyDay)}</div>
            ) : stopped && !over ? (
              <div>
                <button className="primary" data-guide="order-season" disabled={orderBlock !== null} onClick={() => run((s) => orderSeason(s, series.id))}>
                  Order season {series.season + 1}
                </button>
                <span className="muted small"> ready in {PRODUCTION.order.seasonDays} days</span>
                {orderBlock && <p className="muted small">{orderBlock}</p>}
              </div>
            ) : !over ? (
              <div>
                <button className="primary" data-guide={`sign-${kind}`} disabled={blocker !== null} onClick={() => run((s) => signSeason(s, series.id))}>
                  Sign
                </button>
                {blocker && <p className="muted small">{blocker}</p>}
              </div>
            ) : null}
          </div>
        );
      })}
      <OrderShowForm game={game} company={company} kind={kind} />
    </article>
  );
}

/** A custom show (0.25.0, #695): the flavour and the episodes are chosen; the company names it and sets its quality. */
function OrderShowForm({ game, company, kind: tabKind }: { game: GameState; company: ProductionCompany; kind: SeriesKind }) {
  const run = useGameStore((s) => s.run);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<SeriesKind>(company.kinds.includes(tabKind) ? tabKind : company.kinds[0]!);
  const flavours = showFlavours(company, kind);
  const [chosen, setChosen] = useState(flavours[0]!);
  const [episodes, setEpisodes] = useState<number>(PRODUCTION.order.episodes[1]!);
  if (!open) return <button className="link" onClick={() => setOpen(true)}>Order a show</button>;
  const flavour = flavours.includes(chosen) ? chosen : flavours[0]!;
  const terms = orderShowTerms(game, company.id, kind, episodes);
  const blocker = orderShowBlocker(game, company.id, kind, flavour, episodes);
  return (
    <div className="studio-form">
      {company.kinds.length > 1 && (
        <div className="segmented" role="group" aria-label="Kind">
          {company.kinds.map((k) => (
            <button key={k} aria-pressed={k === kind} className={k === kind ? 'active' : undefined} onClick={() => setKind(k)}>{KIND_NAMES[k]}</button>
          ))}
        </div>
      )}
      <label className="small">
        Flavour{' '}
        <select value={flavour} onChange={(e) => setChosen(e.target.value as typeof flavour)}>
          {flavours.map((f) => (
            <option key={f} value={f}>{getFlavour(f).name}</option>
          ))}
        </select>
      </label>
      <label className="small">
        Episodes{' '}
        <select value={episodes} onChange={(e) => setEpisodes(Number(e.target.value))}>
          {PRODUCTION.order.episodes.map((n) => (
            <option key={n} value={n}>{n} episodes</option>
          ))}
        </select>
      </label>
      <div className="small">
        {formatMoney(terms.perAiring)} an airing, {formatMoney(terms.upfront)} up front, ready in {terms.days} days (on {formatDate(game.day + terms.days)}).
      </div>
      <div className="row">
        <button className="primary" data-guide="order-show" disabled={blocker !== null} onClick={() => run((s) => orderShow(s, company.id, kind, flavour, episodes))}>Order</button>
        <button className="link" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {blocker && <p className="muted small">{blocker}</p>}
    </div>
  );
}

function MarketPanel({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const genres = LICENSED.filter((g) => game.market.titles.some((t) => t.genre === g.id));
  const [genre, setGenre] = useState<GenreId>(genres[0]?.id ?? 'series');
  const titles = game.market.titles.filter((t) => t.genre === genre).sort((a, b) => b.quality - a.quality);
  const capacity = libraryCapacity(game);
  const noPost = postRoomNeeded(game);

  return (
    <Panel title="Content market" help="content-market">
      <p className="muted small">
        Other titles for TV (series and cartoons come from the production companies, films and documentaries from the film studios): each comes with a number of airings. A library program on your schedule airs one title a
        day, and a title gets stale if it airs too often. Nothing is paid when you buy: each airing is paid on the day it
        airs. New titles arrive on the 1st of every month; what you don’t buy goes to other broadcasters.
      </p>
      {noPost ? (
        <Empty>The titles come by post: set up a post room with a sorting case on the Office screen before buying titles.</Empty>
      ) : (
        capacity === 0 && <Empty>Set up a library with shelving on the Office screen before buying titles.</Empty>
      )}
      {genres.length > 1 && (
        <div className="segmented" role="tablist" aria-label="Genre">
          {genres.map((g) => (
            <button key={g.id} role="tab" data-guide={`market-${g.id}`} aria-selected={g.id === genre} className={g.id === genre ? 'active' : undefined} onClick={() => setGenre(g.id)}>
              {g.name}
            </button>
          ))}
        </div>
      )}
      {titles.length === 0 ? (
        <Empty>Nothing left this month.</Empty>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Quality</th>
                <th scope="col" className="num">Airings</th>
                <th scope="col" className="num">Per airing</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {titles.map((t) => (
                <tr key={t.id}>
                  <th scope="row">
                    {t.name}
                    {t.adult && <> <Tag tone="warning">18</Tag></>}
                    {t.fee > 0 &&<div className="muted small">Pays {formatMoney(t.fee)} per airing</div>}
                  </th>
                  <td>
                    <span className="stat">
                      <Meter value={t.quality} label={`Quality ${formatPercent(t.quality)}`} /> {formatPercent(t.quality)}
                    </span>
                  </td>
                  <td className="num">{t.airings}</td>
                  <td className="num">
                    {t.price > 0 ? formatMoney(airingPrice(game, t)) : 'Free'}
                    {t.price > 0 && <div className="muted small">{formatMoney(titlePrice(game, t.price))} in all</div>}
                  </td>
                  <td className="num">
                    <button className="primary" data-guide={`buy-${t.genre}`} disabled={noPost || capacity === 0} onClick={() => run((s) => buyTitle(s, t.id))}>
                      Buy
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/** The record collections of the music genres: bought once, kept on the shelves for good (0.18.0). */
function RecordsPanel({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const genres = GENRES.filter((g) => playsRecords(g.id) && genreAvailable(game, g.id));
  return (
    <Panel title="Records">
      <p className="muted small">
        A music show plays records from your library. Buy a genre’s collection once: it takes {RECORDS.libraryUnits} places, a
        shelf’s worth, and never runs out. Without it, the show has nothing to play.
      </p>
      {genres.map((g) => {
        const held = hasRecords(game, g.id);
        const blocked = held ? null : recordsBlocker(game, g.id);
        return (
          <div key={g.id} className="row">
            <strong>{g.name}</strong>
            {held ? (
              <Tag tone="good">In the library</Tag>
            ) : (
              <>
                <span className="muted small">{formatMoney(recordsPrice(game, g.id))}</span>
                <button className="primary" data-guide={`records-${g.id}`} disabled={blocked !== null || game.money < recordsPrice(game, g.id)} title={blocked ?? undefined} onClick={() => run((s) => buyRecords(s, g.id))}>
                  Buy
                </button>
                {blocked && <span className="muted small">{blocked}</span>}
              </>
            )}
          </div>
        );
      })}
    </Panel>
  );
}

function LibraryPanel({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const capacity = libraryCapacity(game);
  const titles = [...game.library].sort((a, b) => a.genre.localeCompare(b.genre) || b.quality - a.quality);
  return (
    <Panel title="Your library" actions={<span className="muted small">{libraryUsed(game)} of {capacity} shelf places</span>}>
      {game.records.length > 0 && (
        <p className="small">
          <strong>Records:</strong> {game.records.map((g) => getGenre(g).name).join(', ')} ({RECORDS.libraryUnits} places each)
        </p>
      )}
      {titles.length === 0 ? (
        <Empty>No titles yet.</Empty>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Freshness</th>
                <th scope="col" className="num">Airings</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {titles.map((t) => (
                <tr key={t.id}>
                  <th scope="row">
                    {t.name}
                    {t.adult && <> <Tag tone="warning" >18</Tag></>}
                    <div className="muted small">
                      {getGenre(t.genre).name} · quality {formatPercent(t.quality)}
                      {t.perAiring > 0 && ` · ${formatMoney(t.perAiring)} an airing`}
                    </div>
                  </th>
                  <td>
                    <span className="stat">
                      <Meter value={t.freshness} tone="yellow" label={`Freshness ${formatPercent(t.freshness)}`} /> {formatPercent(t.freshness)}
                    </span>
                  </td>
                  <td className="num">{t.dealId === undefined ? t.airingsLeft : `Under contract until ${formatDate(dealEndDay(game, t.dealId) ?? game.day)}`}</td>
                  <td className="num">
                    {t.dealId === undefined && (
                      <button
                        className="link danger"
                        onClick={() => confirmThen({ title: `Throw “${t.name}” out of the library?`, text: 'Its airings that are left go back to the distributor.', confirm: 'Discard', danger: true }, () => run((s) => discardTitle(s, t.id)))}
                      >
                        Discard
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">Titles recover freshness on the days they don’t air. Used-up titles leave the library.</p>
    </Panel>
  );
}

/** The next World Cup or Olympics: who has its TV rights, and the sealed-bid auction for them. */
function EventRightsPanel({ game }: { game: GameState }) {
  const event = nextSportsEvent(game.day);
  const holder = eventRightsHolder(game, event);
  const auction = game.rightsAuctions.find((a) => a.eventId === event.id);
  const boost = Math.round((EVENTS.sportsAppeal - 1) * 100);
  const hasSportsShow = game.shows.some((s) => s.genre === 'tvSports' && game.channels.some((c) => c.schedule.includes(s.id)));
  const auctionOpens = event.startDay - EVENTS.auctionLeadDays;

  return (
    <Panel title="Event rights" help="sports-rights" actions={<span className="muted small">{event.name} · {formatDate(event.startDay).slice(4)} – {formatDate(event.endDay - 1).slice(4)}</span>}>
      <p className="muted small">
        During a World Cup or the Olympics, sports shows are {boost}% more appealing: on radio for everyone, on TV only for
        the broadcaster that wins the event’s rights. A rival that wins shows the event live in the evening.
      </p>
      {holder === PLAYER ? (
        <div className="row">
          <Tag tone="good">You hold the TV rights</Tag>
          {hasSportsShow ? (
            <span className="muted small">Your TV sports shows show the event while it is on.</span>
          ) : (
            <Tag tone="warning">Schedule a TV sports show to use them</Tag>
          )}
        </div>
      ) : holder ? (
        <Tag tone="warning">{game.rivals.find((r) => r.id === holder)?.name ?? 'A rival'} holds the TV rights</Tag>
      ) : auction ? (
        <RightsAuctionRow key={auction.id} game={game} auction={auction} />
      ) : game.day < auctionOpens ? (
        <Empty>The TV rights go to auction on {formatDate(auctionOpens)}.</Empty>
      ) : (
        <Empty>Nobody holds the TV rights to this event.</Empty>
      )}
    </Panel>
  );
}

function RightsAuctionRow({ game, auction }: { game: GameState; auction: RightsAuction }) {
  const run = useGameStore((s) => s.run);
  const [amount, setAmount] = useState(String(auction.bid ?? auction.reserve));
  return (
    <article className="deal-card">
      <header>
        <h3>TV rights · {auction.name}</h3>
        <span className="muted small">Closes {formatDate(auction.endsOn)}</span>
      </header>
      <div className="row muted small">
        <span>Reserve {formatMoney(auction.reserve)}</span>·
        <span>{auction.interested === 0 ? 'No rival has a TV channel yet' : `${auction.interested} rival${auction.interested === 1 ? '' : 's'} may bid`}</span>·
        <span>Sealed bids: you only pay if you win</span>
      </div>
      {auction.bid !== null && (
        <div className="row">
          <Tag tone="good">Your bid: {formatMoney(auction.bid)}</Tag>
          <button className="link danger" onClick={() => run((s) => withdrawRightsBid(s, auction.id))}>Withdraw</button>
        </div>
      )}
      {!game.channels.some((c) => c.medium === 'tv') && <p className="muted small">You have no TV channel to show the event on.</p>}
      <form
        className="row bid-form"
        onSubmit={(e) => {
          e.preventDefault();
          run((s) => placeRightsBid(s, auction.id, Number(amount)));
        }}
      >
        <label>
          Bid €{' '}
          <input type="number" min={auction.reserve} step={1000} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <button className="primary" type="submit">{auction.bid !== null ? 'Change bid' : 'Place bid'}</button>
      </form>
    </article>
  );
}

function SportsPanel({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const held = game.sportsRights.filter((r) => r.endDay > game.day);
  return (
    <Panel title="Sports rights" help="sports-rights">
      <p className="muted small">
        With broadcast rights a TV sports show shows the games. Without any it can only talk about sport (×{SPORTS_RIGHTS.talkOnly.toFixed(2)} appeal). Better competitions draw more.
      </p>
      {held.map((r) => (
        <div key={r.id} className="row">
          <Tag tone="good">{r.name}</Tag>
          <span className="muted small">
            ×{r.prestige.toFixed(2)} appeal · until {formatDate(r.endDay)}
          </span>
        </div>
      ))}
      {game.market.rights.length === 0 ? (
        <Empty>No rights for sale this month.</Empty>
      ) : (
        game.market.rights.map((r) => (
          <article key={r.id} className="deal-card">
            <header>
              <h3>{r.name}</h3>
              <span className="muted small">{r.months} months</span>
            </header>
            <div className="row muted small">
              <span>×{r.prestige.toFixed(2)} appeal for sports shows</span>·<span>{formatMoney(rightsPrice(game, r.price))}</span>
            </div>
            <button className="primary" onClick={() => run((s) => buyRights(s, r.id))}>Buy rights</button>
          </article>
        ))
      )}
    </Panel>
  );
}
