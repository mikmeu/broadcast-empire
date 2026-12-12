import { useState } from 'react';
import { DELIVERY, DELIVERY_VAN } from '../../config/balance';
import { tripHours } from '../../sim/deliveryVan';
import { deliveryProblem, incomingUnits, parcelsToSort, pileUnits, sortCapacity, staffFor, titlesAtTheDoor, titlesToSort, unsortedUnits, vanUnits } from '../../sim/deliveries';
import { groupOnShow, inStorage, orderPackers, ordersBlocker, storageHolds } from '../../sim/merchandise';
import { MERCH_GROUPS } from '../../config/balance';
import { employeesWithDesk } from '../../sim/office';
import type { GameState } from '../../sim/state';
import { Tag } from '../components';
import { formatCount, formatMoney } from '../format';

const units = (n: number) => `${formatCount(Math.round(n))} units`;

/** One stage of the flow: what waits there, what went through yesterday, what it can do a day, and a tag with a sentence when it holds the goods back. */
function Stage({ title, waiting, yesterday, perDay, problem }: { title: string; waiting: string; yesterday: string; perDay: string | null; problem?: string | null }) {
  return (
    <div className={`flow-stage${problem ? ' stuck' : ''}`}>
      <strong>{title}</strong>
      <span className="small">{waiting}</span>
      <span className="muted small">{yesterday}</span>
      {perDay && <span className="muted small">{perDay}</span>}
      {problem && <><Tag tone="warning">Stuck</Tag><span className="small">{problem}</span></>}
    </div>
  );
}

/** The flow of goods (0.24.0, #523): from the van through the post room and storage to the shop, and the orders back out through the post room and the afternoon van. */
export function DeliveriesPanel({ game }: { game: GameState }) {
  const desked = employeesWithDesk(game);
  const [perWeek, setPerWeek] = useState(700);
  const day = game.lastDay?.deliveries;
  const packers = orderPackers(game, desked);
  const packCan = packers.reduce((n, p) => n + p.units, 0);
  const sorting = sortCapacity(game, desked, game.lastDay?.calls);
  const problem = deliveryProblem(game, desked);
  const ordersStop = ordersBlocker(game);
  const waitingIn = unsortedUnits(game);
  const toSort = parcelsToSort(game);
  const atTheDoor = titlesAtTheDoor(game);
  const titlesIn = titlesToSort(game);
  const onShow = MERCH_GROUPS.reduce((n, group) => n + groupOnShow(game, group), 0);
  const sold = Object.values(game.lastDay?.merchUnits ?? {}).reduce((a, b) => a + b, 0);
  const hint = staffFor(game, desked, perWeek, packers.length > 0 ? packCan / packers.length : undefined);
  const postProblem = problem?.stage === 'post' ? problem.text : null;
  // Your own van's trips (0.25.0, #611), or the hired courier's two.
  const { hours, own } = tripHours(game, desked);
  const before = hours.filter((h) => h < DELIVERY_VAN.noon);
  const after = hours.filter((h) => h >= DELIVERY_VAN.noon);
  const clock = (list: number[]) => (list.length === 0 ? 'no trip' : list.map((h) => `${h}:00`).join(', '));
  return (
    <>
      <p className="muted small">
        Boxes you buy come on the delivery van the next day, {own ? `on your own van’s trips (${clock(hours)})` : 'a morning van and an afternoon van, from the hired courier'}, each with up to {formatCount(vanUnits())} units. The clerks of the post room on packages or everything sort them into storage, so a clerk at a sorting case is needed; a clerk on letters never sorts goods. What a trip from {DELIVERY_VAN.noon}:00 on brings waits until the next day. Orders go the other way: packers make parcels, the post room sorts them, and the afternoon van takes them out. The money for an order comes then.
      </p>
      <h3 className="small">Goods in</h3>
      <div className="flow" aria-label="Goods in">
        <Stage title="Van in" waiting={`${units(game.merch.deliveries.ordered.reduce((n, l) => n + l.units, 0))} ordered${atTheDoor > 0 ? ` · ${atTheDoor} titles` : ''}`} yesterday={`Yesterday: ${units(day?.arrived ?? 0)} came`} perDay={`${own ? 'Your van' : 'The courier'}: ${clock(before)} · up to ${formatCount(hours.length * vanUnits())} units a day`} />
        <span className="flow-arrow" aria-hidden="true" />
        <Stage title="Post room" waiting={`${units(waitingIn)} waiting${titlesIn > 0 ? ` · ${titlesIn} titles waiting` : ''}`} yesterday={`Yesterday: ${units(day?.sortedIn ?? 0)} sorted in`} perDay={`Can sort ${units(sorting)} a day`} problem={postProblem} />
        <span className="flow-arrow" aria-hidden="true" />
        <Stage title="Storage" waiting={`${units(inStorage(game))} of ${formatCount(storageHolds(game))}`} yesterday={`${units(incomingUnits(game))} on their way`} perDay={null} />
        <span className="flow-arrow" aria-hidden="true" />
        <Stage title="Shop" waiting={`${units(onShow)} on show`} yesterday={`Yesterday: ${units(Math.max(0, sold - (day?.packed ?? 0)))} at the till`} perDay={null} />
      </div>
      <h3 className="small">Orders out</h3>
      <div className="flow" aria-label="Orders out">
        <Stage title="Packers" waiting={`${packers.length} on orders`} yesterday={`Yesterday: ${units(day?.packed ?? 0)} packed`} perDay={`Can pack ${units(packCan)} a day`} problem={packers.length === 0 ? (ordersStop ?? 'Nobody is on orders.') : null} />
        <span className="flow-arrow" aria-hidden="true" />
        <Stage title="Post room" waiting={`${units(toSort)} of parcels waiting`} yesterday={`Yesterday: ${units(day?.sortedOut ?? 0)} sorted out`} perDay={`Parcels first, then titles, then goods`} problem={postProblem} />
        <span className="flow-arrow" aria-hidden="true" />
        <Stage title="Parcel pile" waiting={`${units(pileUnits(game))} of ${formatCount(DELIVERY.pile)}`} yesterday={'Packers stop when it is full'} perDay={null} problem={problem?.stage === 'parcels' ? problem.text : null} />
        <span className="flow-arrow" aria-hidden="true" />
        <Stage title="Afternoon van" waiting="Takes the sorted parcels" yesterday={`Yesterday: ${units(day?.sent ?? 0)} sent`} perDay={`${clock(after)}${day?.tripCost ? ` · trips cost ${formatMoney(day.tripCost)}` : ''}`} problem={own && after.length === 0 ? 'Your van makes no trip from noon on, so parcels stay.' : null} />
      </div>
      <h3 className="small">How many people</h3>
      <div className="merch-line small">
        <label htmlFor="deliveries-per-week">To send out</label>
        <input id="deliveries-per-week" type="number" min={0} step={100} value={perWeek} style={{ width: '5.5rem' }} onChange={(e) => setPerWeek(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
        <span>units a week</span>
      </div>
      <p className="small">
        That needs <strong>{hint.packers}</strong> {hint.packers === 1 ? 'packer' : 'packers'} on orders (you have {hint.packersHave}) and <strong>{hint.clerks}</strong> {hint.clerks === 1 ? 'clerk' : 'clerks'} in the post room (you have {hint.clerksHave}). The clerks also sort the letters of all {game.employees.length} staff and the same number of units coming in. {hint.clerksHave > 0 ? 'The figures use the average of your own clerks' : 'With no clerk yet, the figures use a clerk of skill 50'}{packers.length > 0 ? ' and packers.' : ', and a packer of skill 50.'}
      </p>
    </>
  );
}
