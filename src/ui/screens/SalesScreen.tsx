import { showEarnings } from '../../sim/insight';
import { useState } from 'react';
import { ADS, AUTOMATION, BRANDS, DAYS_PER_YEAR, GRADES, GROUP_NAMES, MERCH, MERCH_GROUPS, MERCH_KINDS, MERCH_NAME_MAX, RELATIONS, SALES, SEASON, SHIRT_FAME, SPONSOR_TERMS, type MerchKind, type MerchSubject } from '../../config/balance';
import { groupOf } from '../../config/names';
import { AUDIENCES } from '../../config/world';
import { commercialBlocker, makerFor, requestOf } from '../../sim/commercials';
import { acceptCommercial, acceptOffer, buyBoxes, buyOut, cancelContract, chooseMakegood, clearShelf, createItem, declineOffer, deleteItem, placeItem, renameItem, renegotiateContract, setAutomation, setBrands, setItemPrice, setRestock, setSalesJob } from '../../sim/actions';
import { automationWaiting, needsRestock, restockBlocker } from '../../sim/automation';
import { formatDate } from '../../sim/calendar';
import { buyOutCost, channelName } from '../../sim/deals';
import { deliveriesStuck, hasGoodsOnTheWay, onTheWay } from '../../sim/deliveries';
import { DeliveriesPanel } from './DeliveriesPanel';
import { buyBlocker, createBlocker, findItem, kindsFor, priceBlocker } from '../../sim/commands/merch';
import { toCalendarDate } from '../../sim/calendar';
import { boxPrice, fairUnitPrice, groupHolds, groupOnShow, highestPrice, inStorage, kindLabel, kindsOfShow, onShow, orderPackers, ordersBlocker, packingBlocker, priceVerdict, shelfPieces, shops, showHype, showOfItem, soldThisWeek, storageHolds, tillStaff, unitPrice, weeklyDemand, type ShelfPiece } from '../../sim/merchandise';
import { busyLine } from '../../sim/busySpells';
import { isUnlocked, lockedReason } from '../../sim/unlocks';
import { employeesWithDesk, type Desks } from '../../sim/office';
import { activeBrands, brandHolder, contractedBrands, hasFreeShow, pointsForLevel, refusedShows, relationOf, renegotiatedMinimum, renegotiationBlocker, showForOffer, showListeners, showsForOffer, sponsorRate, unworkedBrands, workableBrands } from '../../sim/sales';
import { SENIORITY_NAMES, salesJobFactor } from '../../sim/grades';
import { airtimeChannels, brandLimit, dealsPower, onAirtime, onBrands, onDeals, onOrders, onTill, salesGrade, salesJobsOpen } from '../../sim/staff';
import type { GameState, MerchItem, Makegood, SalesJob, ShowSale, SponsorContract, SponsorOffer, StudioLet } from '../../sim/state';
import { Empty, Meter, Panel, Tag } from '../components';
import { confirmThen } from '../ConfirmDialog';
import { formatCount, formatMoney, formatPercent } from '../format';
import { Icon, type IconName } from '../Icon';
import { LOGOS, SponsorLogo } from '../SponsorLogo';
import { useGame, useGameStore } from '../store';
import { SALES_TABS, openSalesTab, salesDots, useSalesTab } from '../salesTabs';
import { useWiki } from '../wiki';
import { SPONSOR_ARTICLES } from '../../wiki/articles';

const audienceName = (id: string | null) => AUDIENCES.find((a) => a.id === id)?.name;
const ratePercent = (multiplier: number) => `+${Math.round((multiplier - 1) * 100)}%`;
const STRINGS_NAMES = { mention: 'A mention in every segment', jingle: 'A jingle', tone: 'A say over the show’s tone' } as const;

export function SalesScreen() {
  const game = useGame();
  const desked = employeesWithDesk(game);
  const salesStaff = game.employees.filter((e) => e.role === 'sales');
  const power = dealsPower(game, desked);
  const onDealsNow = salesStaff.filter(onDeals).length;
  const allTaken = game.shows.length > 0 && !hasFreeShow(game, 'radio') && !hasFreeShow(game, 'tv');
  const tab = openSalesTab(useSalesTab((s) => s.tab));
  const setTab = useSalesTab((s) => s.setTab);
  const dots = salesDots(game);

  return (
    <div className="stack">
      <div className="segmented top-tabs" role="tablist" aria-label="Sales window">
        {SALES_TABS.map((t) => (
          <button key={t.id} role="tab" data-guide={`sales-tab-${t.id}`} aria-selected={t.id === tab} className={t.id === tab ? 'active' : undefined} onClick={() => setTab(t.id)}>
            {t.label}
            {dots[t.id] && <span className="dot" role="img" aria-label={t.dot} />}
          </button>
        ))}
      </div>
      {tab === 'offers' && (
        <Panel title="Sponsor offers" help="sponsors" actions={<span className="muted small">New offers every Monday</span>}>
          <p className="muted small">
            A sponsor pays a higher ad rate on one show. If the show’s average daily listeners over the contract fall
            below the minimum, you pay the penalty.
          </p>
          {isUnlocked(game, 'salesManager') && <SponsorSwitch game={game} />}
          {salesStaff.length === 0 ? (
            <Empty>Hire sales staff on the Staff screen to receive sponsor offers.</Empty>
          ) : (
            <>
              {/* Sponsors only come for a show that has none: say so, or the empty list is a riddle. */}
              {allTaken && <Empty>Every show has a sponsor, so there are no new offers. They come again when a contract ends, or when you make a new show.</Empty>}
              {game.offers.length === 0 && !allTaken && onDealsNow === 0 && <Empty>Nobody is on deals, so no offers come. Set a salesperson’s job on the Team tab.</Empty>}
              {game.offers.length === 0 && !allTaken && onDealsNow > 0 && <Empty>No offers right now. The people on deals bring about {power.toFixed(1)} a week.</Empty>}
              {game.offers.map((offer) => <OfferCard key={offer.id} game={game} offer={offer} />)}
            </>
          )}
        </Panel>
      )}
      {tab === 'contracts' && (
        <>
          {game.makegoods.length > 0 && (
            <Panel title="Make-goods" help="sponsors">
              <p className="muted small">A contract that ended under its minimum is made good with a refund, or with free airtime: days when the show earns no ad money.</p>
              {game.makegoods.map((makegood) => <MakegoodCard key={makegood.id} game={game} makegood={makegood} />)}
            </Panel>
          )}
          <Panel title="Running contracts">
            {game.contracts.length === 0 ? (
              <Empty>No sponsored shows yet.</Empty>
            ) : (
              game.contracts.map((contract) => <ContractCard key={contract.id} game={game} contract={contract} />)
            )}
          </Panel>
        </>
      )}
      {tab === 'merchandise' && <MerchandisePanel game={game} desked={desked} />}
      {tab === 'deals' && <DealsPanel game={game} />}
      {tab === 'sponsors' && <Relations game={game} desked={desked} />}
      {tab === 'team' && <TeamPanel game={game} desked={desked} />}
    </div>
  );
}

/** The shows sold to other channels and the studios let out (0.20.0): what each has brought in, when it ends, and what it costs to end early. */
function DealsPanel({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const deals: (ShowSale | StudioLet)[] = [...game.showSales, ...game.studioLets];
  return (
    <Panel title="Sold and let out" help="deals">
      <p className="muted small">
        Sell a show to another channel from its form, or let a studio you don’t use from its room. A deal runs a year; ending it early costs what is still to come, plus a quarter.
      </p>
      {deals.length === 0 ? (
        <Empty>Nothing sold or let out yet.</Empty>
      ) : (
        deals.map((deal) => {
          const sale = 'showId' in deal ? deal : null;
          const show = sale ? game.shows.find((s) => s.id === sale.showId) : null;
          const room = sale ? null : game.rooms.find((r) => r.roomId === (deal as StudioLet).roomId);
          const cost = buyOutCost(game, deal);
          return (
            <article key={deal.id} className="deal-card">
              <header>
                <h3>{sale ? `${show?.name ?? 'A show'} ` : `${room?.name ?? 'A studio'} `}<span className="muted">· {sale ? `sold to ${channelName(game, sale)}` : `let to ${(deal as StudioLet).tenant}`}</span></h3>
                <span className="muted small">until {formatDate(deal.endDay)}</span>
              </header>
              <div className="small">
                {sale ? 'You get a share of its ads.' : `${formatMoney((deal as StudioLet).monthly)} a month.`} Brought in <strong>{formatMoney(Math.round(deal.earned))}</strong> so far.
              </div>
              <button
                className="link danger"
                onClick={() => confirmThen({ title: 'End this deal now?', text: `It costs ${formatMoney(cost)}.`, confirm: 'End it', danger: true }, () => run((s) => buyOut(s, deal.id)))}
              >
                Buy out {formatMoney(cost)}
              </button>
            </article>
          );
        })
      )}
    </Panel>
  );
}

/** The next season of a tape kind that has no item yet (a box set: the first season of the next set). */
function nextSeason(game: GameState, kind: MerchKind, subjectId: string): number {
  const step = kind === 'boxSet' ? SEASON.boxSet : 1;
  let season = 1;
  while (findItem(game, kind, subjectId, season)) season += step;
  return season;
}

/** One item of the shop: its name (you can change it), what is left, what a box costs and what it sells for, and boxes to buy. */
function ItemRow({ game, item }: { game: GameState; item: MerchItem }) {
  const run = useGameStore((s) => s.run);
  const [name, setName] = useState(item.name);
  const [boxes, setBoxes] = useState(1);
  const year = toCalendarDate(game.day).year;
  const show = showOfItem(game, item);
  const reason = buyBlocker(game, item.id, boxes);
  const price = unitPrice(game, item);
  const commitName = () => {
    if (name.trim() && name.trim() !== item.name) run((s) => renameItem(s, item.id, name));
    else setName(item.name);
  };
  const group = MERCH_KINDS[item.kind].group;
  const pieces = shelfPieces(game).filter((p) => p.group === group);
  const onPieces = pieces.filter((p) => p.piece.goods === item.id);
  const free = pieces.filter((p) => p.piece.goods !== item.id);
  const holdsText = (piece: ShelfPiece) => {
    const there = game.merch.items.find((i) => i.id === piece.piece.goods);
    return `${piece.label} · ${there ? there.name : 'empty'}`;
  };
  return (
    <div className="merch-item small">
      <div className="merch-line">
        <span className="merch-label">Item</span>
        <input type="text" value={name} maxLength={MERCH_NAME_MAX} aria-label="Item name" onChange={(e) => setName(e.target.value)} onBlur={commitName} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        <span className="muted">{kindLabel(item.kind, year, show)}</span>
        {item.units <= 0 && !hasGoodsOnTheWay(game, item) && <button className="link danger" onClick={() => run((s) => deleteItem(s, item.id))}>Delete</button>}
      </div>
      <div className="merch-line">
        <span className="merch-label">Shelf</span>
        {onPieces.length === 0 && <Tag tone="warning">On no shelf: it sells by order only</Tag>}
        {onPieces.map((p) => (
          <span key={p.piece.id}>
            {p.label} <button className="link" aria-label={`Take ${item.name} off ${p.label}`} onClick={() => run((s) => clearShelf(s, p.piece.id))}>take off</button>
          </span>
        ))}
        {pieces.length === 0 ? (
          <span className="muted">The shop has no piece for it yet.</span>
        ) : free.length > 0 && (
          <select value="" aria-label={`Put ${item.name} on a shelf`} onChange={(e) => e.target.value && run((s) => placeItem(s, item.id, e.target.value))}>
            <option value="">{onPieces.length === 0 ? 'Put on a shelf…' : 'Add another shelf…'}</option>
            {free.map((p) => <option key={p.piece.id} value={p.piece.id}>{holdsText(p)}</option>)}
          </select>
        )}
      </div>
      <div className="merch-line">
        <span className="merch-label">Price</span>
        {price === null ? <span className="muted">no tapes yet</span> : <ItemPrice game={game} item={item} price={price} />}
      </div>
      <div className="merch-line">
        <span className="merch-label">Stock</span>
        <span>{Math.round(onShow(game, item))} on show · {Math.round(item.units - onShow(game, item))} in storage{onTheWay(game, item.id) > 0 && ` · ${Math.round(onTheWay(game, item.id))} on the way`}</span>
      </div>
      <div className="merch-line">
        <span className="merch-label">Sales</span>
        <span>{formatCount(Math.round(soldThisWeek(item)))} sold this week · about {formatCount(Math.round(weeklyDemand(game, item)))} a week wanted</span>
      </div>
      <div className="merch-line">
        <span className="merch-label">Buy</span>
        <input type="number" min={1} step={1} value={boxes} aria-label="Boxes to buy" style={{ width: '4.5rem' }} onChange={(e) => setBoxes(Math.max(1, Math.floor(Number(e.target.value) || 1)))} />
        <button className="link" disabled={reason !== null} title={reason ?? undefined} onClick={() => run((s) => buyBoxes(s, item.id, boxes))}>
          Buy {boxes === 1 ? '1 box' : `${boxes} boxes`}
        </button>
        <span className="muted">a box is {formatMoney(Math.round(boxPrice(game, item) ?? 0))}</span>
      </div>
      {isUnlocked(game, 'salesManager') && <RestockLine game={game} item={item} />}
    </div>
  );
}

/** When the Sales manager buys boxes of an item again (0.24.0, #511): under a number of units, in the house and on the way together, a number of boxes. */
function RestockLine({ game, item }: { game: GameState; item: MerchItem }) {
  const run = useGameStore((s) => s.run);
  const waiting = automationWaiting(game, 'sales') ?? (item.restock && needsRestock(game, item) ? restockBlocker(game, item) : null);
  const set = (restock: { under: number; boxes: number } | null) => run((s) => setRestock(s, item.id, restock));
  const whole = (value: string) => Math.max(1, Math.floor(Number(value) || 1));
  return (
    <div className="merch-line">
      <span className="merch-label">Restock</span>
      <label>
        <input type="checkbox" checked={!!item.restock} aria-label={`Buy ${item.name} again by itself`} onChange={(e) => set(e.target.checked ? { under: AUTOMATION.restockUnder, boxes: AUTOMATION.restockBoxes } : null)} /> Buy again when under
      </label>
      <input type="number" min={1} step={1} disabled={!item.restock} value={item.restock?.under ?? AUTOMATION.restockUnder} aria-label="Units to buy again under" style={{ width: '4.5rem' }} onChange={(e) => item.restock && set({ ...item.restock, under: whole(e.target.value) })} />
      <span className="muted">units, then</span>
      <input type="number" min={1} step={1} disabled={!item.restock} value={item.restock?.boxes ?? AUTOMATION.restockBoxes} aria-label="Boxes to buy again" style={{ width: '4.5rem' }} onChange={(e) => item.restock && set({ ...item.restock, boxes: whole(e.target.value) })} />
      <span className="muted">boxes</span>
      {item.restock && waiting && <span className="muted">· waiting: {waiting}</span>}
    </div>
  );
}

/** The price of an item: − and + with a typed value, advice when it is far from what sells, and a way back to the fair price (which is not shown). */
function ItemPrice({ game, item, price }: { game: GameState; item: MerchItem; price: number }) {
  const run = useGameStore((s) => s.run);
  const [typed, setTyped] = useState<string | null>(null);
  const fair = fairUnitPrice(game, item) ?? price;
  const { min, step } = MERCH.price;
  const max = highestPrice(fair);
  const set = (value: number) => {
    setTyped(null);
    run((s) => setItemPrice(s, item.id, Math.min(max, Math.max(min, Math.round(value / step) * step))));
  };
  const verdict = priceVerdict(price, fair);
  return (
    <>
      <span className="row price-field">
        <button type="button" aria-label="Lower the price" disabled={price <= min} onClick={() => set(price - step)}>−</button>
        <input
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={typed ?? String(price)}
          aria-label={`Price of ${item.name}`}
          onChange={(e) => {
            setTyped(e.target.value);
            const value = Number(e.target.value);
            if (e.target.value !== '' && priceBlocker(game, item.id, value) === null) run((s) => setItemPrice(s, item.id, value));
          }}
          onBlur={() => setTyped(null)}
        />
        <button type="button" aria-label="Raise the price" disabled={price >= max} onClick={() => set(price + step)}>+</button>
        <span className="muted">euros</span>
      </span>
      {verdict === 'dear' && <Tag tone="warning">Too dear: few will buy</Tag>}
      {verdict === 'cheap' && <Tag tone="warning">Too cheap: it looks poor</Tag>}
      {item.price !== undefined && <button className="link" onClick={() => run((s) => setItemPrice(s, item.id, null))}>Use the fair price</button>}
    </>
  );
}

/** The items of one show, channel or host, and the kinds it can still make an item of (a closed one says why). */
function SubjectCard({ game, type, id, title, note }: { game: GameState; type: MerchSubject; id: string; title: string; note?: React.ReactNode }) {
  const run = useGameStore((s) => s.run);
  const year = toCalendarDate(game.day).year;
  const items = game.merch.items.filter((i) => i.subject === id && MERCH_KINDS[i.kind].subject === type);
  const show = type === 'show' ? game.shows.find((s) => s.id === id) : undefined;
  const makeable = kindsFor(game, type, id).map((kind) => ({ kind, season: nextSeason(game, kind, id) })).filter(({ kind, season }) => kind === 'seasonTape' || kind === 'boxSet' || !findItem(game, kind, id, season));
  return (
    <article className="deal-card">
      <header>
        <h3>{title}</h3>
        {note}
      </header>
      {show && (
        <div className="row">
          <span className="small">Fans</span> <Meter value={show.fans ?? 0} tone="yellow" label={`${Math.round((show.fans ?? 0) * 100)}% of the fans it can have`} />
          <span className="small">Hype</span> <Meter value={showHype(show)} tone="yellow" label={`${Math.round(showHype(show) * 100)}% hype`} />
        </div>
      )}
      {items.map((item) => <ItemRow key={item.id} game={game} item={item} />)}
      {makeable.map(({ kind, season }) => {
        const reason = createBlocker(game, kind, id, season);
        const label = kind === 'seasonTape' ? `season ${season} tape` : kind === 'boxSet' ? `box set of seasons ${season}–${season + SEASON.boxSet - 1}` : kindLabel(kind, year, show).toLowerCase();
        return (
          <div key={kind} className="row small">
            <button className="link" disabled={reason !== null} title={reason ?? undefined} onClick={() => run((s) => createItem(s, id, kind, season, ''))}>New {label}</button>
            {reason && <span className="muted">{reason}</span>}
          </div>
        );
      })}
    </article>
  );
}

/** The gift shop (0.21.0, #362; items 0.24.0, #521): what the pieces hold, and the items of your shows, channels and hosts, with the boxes to buy. */
function MerchandisePanel({ game, desked }: { game: GameState; desked: Desks }) {
  const shows = game.shows.filter((s) => kindsOfShow(s).length > 0);
  const hosts = game.employees.filter((e) => e.role === 'host');
  const shop = shops(game).length > 0;
  const tills = tillStaff(game, desked).length;
  const packers = orderPackers(game, desked).length;
  const blocker = ordersBlocker(game);
  const [view, setView] = useState<'items' | 'deliveries'>('items');
  const stuck = deliveriesStuck(game);
  const busy = busyLine(game);
  return (
    <Panel title="Merchandise" help="money">
      {isUnlocked(game, 'merchandise') && shop && (
        <div className="segmented" role="tablist" aria-label="Merchandise view">
          <button type="button" role="tab" aria-selected={view === 'items'} className={view === 'items' ? 'active' : ''} onClick={() => setView('items')}>Items</button>
          <button type="button" role="tab" aria-selected={view === 'deliveries'} className={view === 'deliveries' ? 'active' : ''} onClick={() => setView('deliveries')}>
            Deliveries{stuck && <span className="dot" title="Goods wait in the post room, or the parcel pile is full" />}
          </button>
        </div>
      )}
      {view === 'deliveries' && isUnlocked(game, 'merchandise') && shop ? <DeliveriesPanel game={game} /> : <>
      <p className="muted small">
        What the shows of your own sell depends on the genre: mixtapes and CDs, season tapes and box sets, clothing, posters, toys and board games. Each channel sells a mug, and a host above fame {SHIRT_FAME} a T-shirt. News sells nothing of its own. You make an item, give it a name and buy it in boxes of {MERCH.box} up front; what sells follows the fans and the hype, so a cult show can outsell a big one nobody cares about. Goods left when a show, channel or host goes clear at {formatPercent(MERCH.clearance)} of what they cost.
      </p>
      {!isUnlocked(game, 'merchandise') ? (
        <Empty>{lockedReason('merchandise')}</Empty>
      ) : !shop ? (
        <Empty>Build a gift shop on the ground floor, with a till, baskets and a piece for each kind of goods, on the Office screen.</Empty>
      ) : (
        <>
          <div className="small">
            {MERCH_GROUPS.map((group) => `${GROUP_NAMES[group]}: ${Math.round(groupOnShow(game, group))} of ${groupHolds(game, group)} on show`).join(' · ')} · {Math.round(inStorage(game))} in storage (room for {storageHolds(game)})
          </div>
          <div className="small">
            {tills === 0 ? <Tag tone="warning">Nobody is on the till</Tag> : `${tills} on the till`} · {packers > 0 ? `${packers} on orders` : (blocker ?? 'Nobody is on orders')}
          </div>
          {busy && <div className="small">{busy}</div>}
        </>
      )}
      {isUnlocked(game, 'merchandise') && (
        <>
          {shows.map((show) => <SubjectCard key={show.id} game={game} type="show" id={show.id} title={show.name} />)}
          {game.channels.map((channel) => <SubjectCard key={channel.id} game={game} type="channel" id={channel.id} title={`${channel.name}: the channel`} />)}
          {hosts.map((host) => (
            <SubjectCard key={host.id} game={game} type="host" id={host.id} title={`${host.name}: host`} note={<span className="muted small">fame {Math.round(host.fame)}</span>} />
          ))}
          {shows.length === 0 && game.channels.length === 0 && hosts.length === 0 && <Empty>No show of your own yet.</Empty>}
        </>
      )}
      </>}
    </Panel>
  );
}

/** How well the company knows a sponsor: its level, and how far along it is to the next. */
function RelationMeter({ game, sponsor }: { game: GameState; sponsor: string }) {
  const { level, points } = relationOf(game, sponsor);
  const top = level >= RELATIONS.levels;
  return (
    <div className="stat" title="Salespeople on brands work on this while a contract with the sponsor runs">
      Relationship · level {level}{' '}
      <Meter value={top ? 1 : points / pointsForLevel(level)} tone="yellow" label={top ? 'The highest level' : `${Math.floor(points)} of ${pointsForLevel(level)} points to level ${level + 1}`} />{' '}
      <span className="muted small">{top ? 'the highest level' : `level ${level + 1} pays ${ratePercent(sponsorRate(level + 1))}`}</span>
    </div>
  );
}

/** A sponsor's name, as a link to its page in the wiki when it has one. */
function SponsorName({ sponsor }: { sponsor: string }) {
  const article = SPONSOR_ARTICLES[sponsor];
  if (!article) return <>{sponsor}</>;
  return (
    <button type="button" className="link" data-sound="tab" onClick={() => useWiki.getState().open(article)} title={`Wiki: ${sponsor}`}>
      {sponsor}
    </button>
  );
}

/** A sponsor that asked for a commercial (0.25.0, #584), with the button to have an audio engineer make it; or the one being made. */
function CommercialAsk({ game, sponsor }: { game: GameState; sponsor: string }) {
  const run = useGameStore((s) => s.run);
  const maker = makerFor(game, sponsor);
  if (maker) return <Tag tone="good">Commercial being made · {maker.task!.daysLeft} working {maker.task!.daysLeft === 1 ? 'day' : 'days'} left</Tag>;
  const request = requestOf(game, sponsor);
  if (!request) return null;
  const blocker = commercialBlocker(game, request.id);
  const auto = game.employees.some((e) => e.role === 'engineer' && e.commercials);
  return (
    <span className="row wrap">
      <span title={auto ? undefined : 'No audio engineer has the commercials switch on: accept it here, or switch it on in Channels.'}>
        <Tag tone="warning">Asks for a commercial · until {formatDate(request.expiresOn)}</Tag>
      </span>
      <button disabled={blocker !== null} title={blocker ?? 'The most skilled free audio engineer makes it: the sponsor thinks better of you'} onClick={() => run((s) => acceptCommercial(s, request.id))}>
        Make it
      </button>
    </span>
  );
}

/** Every sponsor the company has worked with, and how well it knows each. */
function Relations({ game, desked }: { game: GameState; desked: Desks }) {
  const known = Object.keys(game.relations).sort((a, b) => game.relations[b]!.level - game.relations[a]!.level || a.localeCompare(b));
  const busy = new Set(game.contracts.map((c) => c.sponsor));
  const workedBy = (sponsor: string) => {
    const holder = brandHolder(game, sponsor);
    return holder && desked.has(holder.id) && activeBrands(holder, salesGrade(game, holder, desked)).includes(sponsor) ? holder : undefined;
  };
  return (
    <Panel title="Sponsors you know" help="sponsors">
      <p className="muted small">
        Salespeople on brands look after the sponsors under contract. A sponsor you know better pays more: {ratePercent(sponsorRate(1))} on the normal ad rate at level 1, up to {ratePercent(sponsorRate(RELATIONS.levels))} at
        level {RELATIONS.levels}. A brand with nobody working on it earns no points.
      </p>
      {known.length === 0 ? (
        <Empty>Nobody yet. It starts with a first contract.</Empty>
      ) : (
        known.map((sponsor) => (
          <div key={sponsor} className="relation">
            <span className="sponsor-title">
              <SponsorLogo sponsor={sponsor} />
              <SponsorName sponsor={sponsor} /> {busy.has(sponsor) ? <Tag tone="good">Under contract</Tag> : <Tag>No contract now</Tag>}
            </span>
            <RelationMeter game={game} sponsor={sponsor} />
            {busy.has(sponsor) && relationOf(game, sponsor).level < RELATIONS.levels && (
              <span className="muted small">{workedBy(sponsor) ? `Worked on by ${workedBy(sponsor)!.name}` : 'Nobody works on it'}</span>
            )}
            <CommercialAsk game={game} sponsor={sponsor} />

          </div>
        ))
      )}
    </Panel>
  );
}

/** The five sales jobs on the Team tab (#791): the icon, the name and what each asks. */
const JOBS: Record<SalesJob, { icon: IconName; name: string; about: string }> = {
  deals: { icon: 'contract', name: 'Deals', about: `brings the offers, sells shows and lets studios. Asks for a ${GRADES.work.salesJob.deals}.` },
  brands: { icon: 'brands', name: 'Brands', about: `works on the sponsors under contract. Asks for a ${GRADES.work.salesJob.brands}.` },
  airtime: { icon: 'airtime', name: 'Airtime', about: `sells the ad minutes nobody bought. Asks for a ${GRADES.work.salesJob.airtime}.` },
  till: { icon: 'store', name: 'On the till', about: 'serves the customers of a gift shop.' },
  orders: { icon: 'inventory', name: 'On orders', about: 'packs the orders of the merchandise in a storage room.' },
};

const WORKS_AT_TIP = 'Their skill, the desk and workstation, morale, a clean room and a job that fits their grade, out of 100. No desk, low morale, a dirty room, a team meeting or a job above their grade pull it down.';

/** The sales staff: what each works on, with their grade, and the brands of those on brands (0.21.0, #360). */
function TeamPanel({ game, desked }: { game: GameState; desked: Desks }) {
  const run = useGameStore((s) => s.run);
  const staff = game.employees.filter((e) => e.role === 'sales');
  const open = workableBrands(game);
  const unworked = unworkedBrands(game, desked);
  const topBrands = contractedBrands(game).filter((b) => !open.includes(b));
  // The channels each person on airtime sells for (0.21.0, #363), by name.
  const looked = new Map<string, string[]>();
  for (const [channelId, { sellerId }] of airtimeChannels(game, desked)) looked.set(sellerId, [...(looked.get(sellerId) ?? []), game.channels.find((c) => c.id === channelId)?.name ?? channelId]);
  return (
    <Panel title="Sales team" help="sponsors">
      <p className="muted small">
        People on deals bring the offers, sell shows and let studios. People on airtime find buyers for the ad minutes that go unsold on {ADS.sellers.channelsEach} channels each, the biggest first. People on brands work on the sponsors under contract: the number of brands someone can hold follows their “works at” figure: one brand under {BRANDS.bands[0]!.from}, {BRANDS.bands[0]!.brands} from {BRANDS.bands[0]!.from}, {BRANDS.bands[1]!.brands} from{' '}
        {BRANDS.bands[1]!.from}. A free person on brands takes a brand by themselves. Deals ask for a {GRADES.work.salesJob.deals}, brands for a {GRADES.work.salesJob.brands}, airtime for a {GRADES.work.salesJob.airtime}: someone a grade short works at {formatPercent(GRADES.work.shortFactor)} for each.
      </p>
      {unworked.length > 0 && <Tag tone="warning">Nobody works on {unworked.join(', ')}</Tag>}
      {staff.length === 0 ? (
        <Empty>Hire sales staff on the Staff screen.</Empty>
      ) : (
        staff.map((e) => {
          const grade = salesGrade(game, e, desked);
          const limit = brandLimit(grade);
          const brands = e.brands ?? [];
          const job = e.salesJob ?? 'deals';
          return (
            <article key={e.id} className="deal-card">
              <header>
                <h3>{e.name}</h3>
                {e.seniority && <Tag>{SENIORITY_NAMES[e.seniority]}</Tag>}
                <span className="muted small" title={WORKS_AT_TIP}>
                  {desked.has(e.id) ? `Works at ${grade} of 100 today` : 'No desk'}
                </span>
              </header>
              <div className="row job-icons" role="group" aria-label={`Job of ${e.name}`}>
                {salesJobsOpen(game, [job]).map((j) => (
                  <button key={j} className="icon-button job-icon" aria-pressed={j === job} aria-label={JOBS[j].name} title={`${JOBS[j].name}: ${JOBS[j].about}`} onClick={() => run((s) => setSalesJob(s, e.id, j))}>
                    <Icon name={JOBS[j].icon} size={20} />
                  </button>
                ))}
              </div>
              <div className="muted small">{JOBS[job].name}</div>
              {salesJobFactor(e) < 1 && (
                <Tag tone="warning">
                  A {e.seniority} on {e.salesJob ?? 'deals'} works at {formatPercent(salesJobFactor(e))}
                </Tag>
              )}
              {onAirtime(e) && (
                <div className="small">
                  {looked.has(e.id) ? `Sells the ad minutes of ${looked.get(e.id)!.join(', ')}.` : desked.has(e.id) ? 'No channel to sell for.' : 'Needs a workstation.'}
                </div>
              )}
              {onTill(e) && !desked.has(e.id) && <Tag tone="warning">No till in a gift shop</Tag>}
              {onOrders(e) && packingBlocker(game, e.id, desked) && <Tag tone="warning">{packingBlocker(game, e.id, desked)}</Tag>}
              {onBrands(e) && (
                <div className="small">
                  {brands.length === 0 ? 'No brands yet.' : brands.map((b, n) => `${b}${n >= limit ? ' (paused)' : ''}`).join(', ')} <span className="muted">· room for {limit}</span>
                  <div className="row brand-logos">
                    {open.map((b) => {
                      const mine = brands.includes(b);
                      const holder = mine ? undefined : brandHolder(game, b);
                      const full = !mine && brands.length >= limit;
                      const paused = mine && brands.indexOf(b) >= limit;
                      const title = mine
                        ? `Stop working on ${b}${paused ? ' (paused: no room at this level)' : ''}`
                        : holder
                          ? `Worked on by ${holder.name}: click to move it to ${e.name}${full ? '. No room: room for ' + limit + ' brands at ' + grade : ''}`
                          : full
                            ? `${b}: room for ${limit} brands at ${grade}`
                            : `Work on ${b}`;
                      return (
                        <button key={b} className={`brand-logo${paused ? ' paused' : ''}`} aria-pressed={mine} aria-label={title} title={title} disabled={full} onClick={() => run((s) => setBrands(s, e.id, mine ? brands.filter((x) => x !== b) : [...brands, b]))}>
                          {LOGOS[b] ? <SponsorLogo sponsor={b} size={32} /> : <span className="small">{b}</span>}
                        </button>
                      );
                    })}
                    {topBrands.map((b) => (
                      <button key={b} className="brand-logo" disabled aria-label={`${b}: as close as it gets, needs nobody`} title={`${b}: as close as it gets: needs nobody`}>
                        {LOGOS[b] ? <SponsorLogo sponsor={b} size={32} /> : <span className="small">{b}</span>}
                      </button>
                    ))}
                  </div>
                  <div className="muted small">Only sponsors under contract below level {RELATIONS.levels} need work.</div>
                </div>
              )}
            </article>
          );
        })
      )}
    </Panel>
  );
}

function Terms({ offer }: { offer: SponsorOffer | SponsorContract }) {
  return (
    <dl className="terms">
      <div>
        <dt>Ad rate</dt>
        <dd>{ratePercent(offer.cpmMultiplier)}</dd>
      </div>
      {offer.preferredAudience && (
        <div>
          <dt>Bonus audience</dt>
          <dd>
            {audienceName(offer.preferredAudience)} ×{SALES.preferredAudienceBonus}
          </dd>
        </div>
      )}
      <div>
        <dt>Minimum</dt>
        <dd>{formatCount(offer.minListeners)} {offer.medium === 'tv' ? 'viewers' : 'listeners'}/day</dd>
      </div>
      <div>
        <dt>Length</dt>
        <dd>
          {offer.weeks} weeks
          {offer.length === 'short' && !('renegotiated' in offer && offer.renegotiated) && ` · short: pays ${Math.round((1 - SPONSOR_TERMS.length.shortPay) * 100)}% less, can be renegotiated`}
          {offer.length === 'short' && 'renegotiated' in offer && offer.renegotiated && ' · renegotiated: pays more'}
          {offer.length === 'long' && ` · long: pays ${Math.round((SPONSOR_TERMS.length.longPay - 1) * 100)}% more, locked, the premium only on up to ${SPONSOR_TERMS.length.premiumCap}× the minimum`}
        </dd>
      </div>
      {offer.exclusive && (
        <div>
          <dt>Exclusive</dt>
          <dd>Pays {Math.round((SPONSOR_TERMS.exclusive.pay - 1) * 100)}% more; no rival brand ({groupOf(offer.sponsor)?.toLowerCase()}) on its channel</dd>
        </div>
      )}
      {offer.strings && (
        <div>
          <dt>Strings</dt>
          <dd>
            {STRINGS_NAMES[offer.strings]}: pays {Math.round((SPONSOR_TERMS.strings.kinds[offer.strings].pay - 1) * 100)}% more, show appeal −{Math.round(SPONSOR_TERMS.strings.kinds[offer.strings].appeal * 100)}%, host morale −{SPONSOR_TERMS.strings.kinds[offer.strings].morale}
          </dd>
        </div>
      )}
      <div>
        <dt>Penalty</dt>
        <dd>{formatMoney(offer.penalty)}</dd>
      </div>
    </dl>
  );
}

/** The Sales manager signs offers by themselves (0.24.0, #511). */
function SponsorSwitch({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const waiting = automationWaiting(game, 'sales');
  return (
    <label className="settings-row">
      <input type="checkbox" checked={game.automation.sponsors} onChange={(e) => run((s) => setAutomation(s, 'sponsors', e.target.checked))} />
      <span>
        Sign offers by themselves
        <span className="muted small">
          {' '}
          · your Sales manager signs each offer a show can take that had at least the minimum yesterday, best rate first, on the show with the most listeners. That includes exclusive offers and offers with strings: strings cost the show appeal and its host morale.
          {waiting ? ` ${waiting}` : ''}
        </span>
      </span>
    </label>
  );
}

function OfferCard({ game, offer }: { game: GameState; offer: SponsorOffer }) {
  const run = useGameStore((s) => s.run);
  const listeners = game.lastDay ? showListeners(game.lastDay) : new Map<string, number>();
  // Only shows in the sponsor's medium, without a sponsor yet. A show that was picked here and has since
  // gone to another sponsor makes way for the best one that is still free.
  const free = showsForOffer(game, offer);
  // Shows that are free but that this offer can't go to (a rival brand is on their channel, a family brand and an edgy show) say why.
  const refused = refusedShows(game, offer);
  const [picked, setShowId] = useState<string | null>(null);
  const showId = showForOffer(game, offer, picked) ?? '';
  const chosen = listeners.get(showId) ?? 0;

  return (
    <article className="deal-card">
      <header>
        <h3 className="sponsor-title">
          <SponsorLogo sponsor={offer.sponsor} />
          {offer.sponsor} <Tag>{offer.medium === 'tv' ? 'TV' : 'Radio'}</Tag>
          {game.relations[offer.sponsor] && <Tag tone="good">You know them · level {relationOf(game, offer.sponsor).level}</Tag>}
        </h3>
        <span className="muted small">expires in {offer.expiresOn - game.day} days</span>
      </header>
      <Terms offer={offer} />
      {free.length === 0 ? (
        <div className="row">
          <Tag tone="warning">{refused.length > 0 ? 'No show can take this offer' : `Every ${offer.medium === 'tv' ? 'TV' : 'radio'} show has a sponsor already: this offer has no show to go to`}</Tag>
          <button className="link" onClick={() => run((s) => declineOffer(s, offer.id))}>Decline</button>
        </div>
      ) : (
        <div className="row">
          <select value={showId} onChange={(e) => setShowId(e.target.value)} aria-label={`Show for ${offer.sponsor}`}>
            <option value="" disabled>Choose a show…</option>
            {free.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {formatCount(listeners.get(s.id) ?? 0)} yesterday
              </option>
            ))}
          </select>
          <button className="primary" data-guide="accept-offer" disabled={!showId} onClick={() => run((s) => acceptOffer(s, offer.id, showId))}>
            Accept
          </button>
          <button className="link" onClick={() => run((s) => declineOffer(s, offer.id))}>Decline</button>
        </div>
      )}
      {showId && chosen < offer.minListeners && (
        <Tag tone="warning">This show had {formatCount(chosen)} {offer.medium === 'tv' ? 'viewers' : 'listeners'} yesterday, below the minimum</Tag>
      )}
      {showId && chosen >= offer.minListeners && (
        <div className="muted small">This show had {formatCount(chosen)} yesterday: {Math.round((chosen / offer.minListeners - 1) * 100)}% above the minimum.</div>
      )}
      {refused.map(({ show, reason }) => (
        <div key={show.id} className="muted small">“{show.name}” is out: {reason}</div>
      ))}
    </article>
  );
}

/** A contract that ended under its minimum: the two ways to make it good, with what each costs, and how long is left to choose. */
function MakegoodCard({ game, makegood }: { game: GameState; makegood: Makegood }) {
  const run = useGameStore((s) => s.run);
  const show = game.shows.find((s) => s.id === makegood.showId);
  const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
  return (
    <article className="deal-card">
      <header>
        <h3 className="sponsor-title">
          <SponsorLogo sponsor={makegood.sponsor} />
          {makegood.sponsor} <span className="muted">· {show?.name}</span>
        </h3>
        <span className="muted small">{makegood.daysLeft === undefined ? `${days(Math.max(0, makegood.decideBy - game.day))} to choose` : 'free airtime'}</span>
      </header>
      {makegood.daysLeft === undefined ? (
        <>
          <div className="small">
            <strong>Refund:</strong> you pay {formatMoney(makegood.penalty)} and {makegood.sponsor} drops a level. <strong>Free airtime:</strong> the show earns no ad money for {days(makegood.days)} it airs, and nothing else is paid. With no choice it is a refund.
          </div>
          <div className="row">
            <button className="primary" onClick={() => run((s) => chooseMakegood(s, makegood.id, 'airtime'))}>Free airtime ({days(makegood.days)})</button>
            <button onClick={() => run((s) => chooseMakegood(s, makegood.id, 'refund'))}>Refund {formatMoney(makegood.penalty)}</button>
          </div>
        </>
      ) : (
        <div className="small">
          “{show?.name}” earns no ad money for {days(makegood.daysLeft)} more on the air. Days off the air, and days a bulletin takes over, don’t count.
        </div>
      )}
    </article>
  );
}

function ContractCard({ game, contract }: { game: GameState; contract: SponsorContract }) {
  const run = useGameStore((s) => s.run);
  const show = game.shows.find((s) => s.id === contract.showId);
  const average = contract.daysRun > 0 ? contract.listenerSum / contract.daysRun : 0;
  const onTrack = average >= contract.minListeners;
  const earned = showEarnings(game, contract.showId);

  return (
    <article className="deal-card">
      <header>
        <h3 className="sponsor-title">
          <SponsorLogo sponsor={contract.sponsor} />
          {contract.sponsor} <span className="muted">· {show?.name}</span>
        </h3>
        <span className="muted small">{contract.endDay - game.day} days left</span>
      </header>
      <Terms offer={contract} />
      <RelationMeter game={game} sponsor={contract.sponsor} />
      {earned && earned.sponsor > 0 && (
        <div className="small">
          Brings about <strong>{formatMoney(Math.round((earned.sponsor * DAYS_PER_YEAR) / 12 / 100) * 100)}</strong> a month on top of the ads: “{show?.name}” earns {formatMoney(Math.round(earned.revenue))} a day with it.
        </div>
      )}
      <div className="stat">
        Average so far <Meter value={Math.min(1, average / contract.minListeners)} tone={onTrack ? 'green' : 'accent'} />{' '}
        {formatCount(average)} of {formatCount(contract.minListeners)}
        {contract.daysRun > 0 && (onTrack ? <Tag tone="good">On track</Tag> : <Tag tone="danger">Below minimum</Tag>)}
      </div>
      {contract.length === 'short' && !contract.renegotiated && (
        <div className="row small">
          {renegotiationBlocker(game, contract) === null ? (
            <button
              onClick={() =>
                confirmThen(
                  {
                    title: 'Renegotiate?',
                    text: `It pays ${Math.round((SPONSOR_TERMS.length.longPay - 1) * 100)}% extra instead of ${Math.round((1 - SPONSOR_TERMS.length.shortPay) * 100)}% less, but the minimum goes up to ${formatCount(renegotiatedMinimum(contract))} and the average starts again.`,
                    confirm: 'Renegotiate',
                  },
                  () => run((s) => renegotiateContract(s, contract.id)),
                )
              }
            >
              Renegotiate
            </button>
          ) : (
            <span className="muted">Renegotiate: {renegotiationBlocker(game, contract)}</span>
          )}
        </div>
      )}
      <button
        className="link danger"
        onClick={() =>
          confirmThen({ title: `Cancel the ${contract.sponsor} contract?`, text: `You pay the ${formatMoney(contract.penalty)} penalty.`, confirm: 'Cancel it', danger: true }, () => run((s) => cancelContract(s, contract.id)))
        }
      >
        Cancel contract
      </button>
    </article>
  );
}
