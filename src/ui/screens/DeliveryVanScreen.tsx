import { DELIVERY, DELIVERY_VAN } from '../../config/balance';
import { buyDeliveryVan, sellDeliveryVan, setDeliveryRuns } from '../../sim/actions';
import { formatDate } from '../../sim/calendar';
import { RUN_HOURS, deliveryVanBlocker, deliveryVanValue, driverOf } from '../../sim/deliveryVan';
import { employeesWithDesk } from '../../sim/office';
import { Panel, Tag } from '../components';
import { formatMoney } from '../format';
import { useGame, useGameStore } from '../store';

const hourName = (h: number) => `${h}:00`;

/** Your own delivery van (0.25.0, #611): buy it, set the hours of its trips, and see who drives. The trips wrap as rows on a small screen. */
export function DeliveryVanScreen() {
  const game = useGame();
  const run = useGameStore((s) => s.run);
  const van = game.deliveryVan;
  const blocked = deliveryVanBlocker(game);
  const driver = driverOf(game, employeesWithDesk(game));
  const clerks = game.employees.filter((e) => e.role === 'clerk').length;
  const set = (runs: number[]) => run((s) => setDeliveryRuns(s, runs));
  const noPm = van !== null && !van.runs.some((h) => h >= DELIVERY_VAN.noon);
  return (
    <Panel title="Delivery van" actions={van && <span className="muted small">Bought {formatDate(van.boughtOn)} · worth {formatMoney(deliveryVanValue(van, game.day))}</span>}>
      <p className="muted small">
        Boxes you buy come by the hired courier at {hourName(DELIVERY.morning)} and {hourName(DELIVERY.afternoon)}, for {formatMoney(DELIVERY_VAN.courierRun)} a trip that carries something. Your own van
        costs {formatMoney(DELIVERY_VAN.run)} a trip, and drives the hours you set, up to {DELIVERY_VAN.maxRuns} a day. A post room clerk on the task Drive the van, at a sorting case, drives it and sorts
        nothing. A trip before {hourName(DELIVERY_VAN.noon)} brings goods that are sorted the same day; a trip from {hourName(DELIVERY_VAN.noon)} on also takes the sorted parcels out, and its goods wait until the next day.
      </p>
      {van ? (
        <>
          <div className="trip-list" role="group" aria-label="Trips of the delivery van">
            {van.runs.map((hour, i) => (
              <label key={i} className="trip-row">
                <span className="small">Trip {i + 1}</span>
                <select
                  value={hour}
                  aria-label={`Hour of trip ${i + 1}`}
                  onChange={(e) => set(van.runs.map((h, j) => (j === i ? Number(e.target.value) : h)))}
                >
                  {RUN_HOURS.map((h) => (
                    <option key={h} value={h} disabled={h !== hour && van.runs.includes(h)}>
                      {hourName(h)}
                    </option>
                  ))}
                </select>
                <button disabled={van.runs.length <= 1} onClick={() => set(van.runs.filter((_, j) => j !== i))}>
                  Remove
                </button>
              </label>
            ))}
            <button
              disabled={van.runs.length >= DELIVERY_VAN.maxRuns}
              onClick={() => set([...van.runs, RUN_HOURS.find((h) => !van.runs.includes(h)) ?? DELIVERY.afternoon])}
            >
              Add a trip
            </button>
          </div>
          <p className="small">
            {driver ? (
              <>
                Driven by <strong>{driver.name}</strong>.
              </>
            ) : (
              <Tag tone="warning">{clerks === 0 ? 'No driver: hire a post room clerk' : 'No driver at a sorting case: give a clerk the task Drive the van in Staff'}. The courier comes meanwhile.</Tag>
            )}
          </p>
          {noPm && <p className="small"><Tag tone="warning">No trip from {hourName(DELIVERY_VAN.noon)} on: sorted parcels stay in the post room.</Tag></p>}
          <button onClick={() => run((s) => sellDeliveryVan(s))}>Sell for {formatMoney(deliveryVanValue(van, game.day))}</button>
        </>
      ) : (
        <>
          <button className="primary" disabled={blocked !== null} title={blocked ?? undefined} onClick={() => run((s) => buyDeliveryVan(s))}>
            Buy a delivery van ({formatMoney(DELIVERY_VAN.price)})
          </button>
          {blocked && <p className="muted small">{blocked}</p>}
        </>
      )}
    </Panel>
  );
}
