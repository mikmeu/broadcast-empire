import { EXEC_HELICOPTER, HELICOPTER, NEWS_VAN } from '../../config/balance';
import { getGenre } from '../../config/genres';
import { SLOTS } from '../../config/world';
import { assignVan, buyExecHelicopter, buyHelicopter, buyNewsVan, sellExecHelicopter, sellHelicopter, sellNewsVan } from '../../sim/actions';
import { execHelicopterBlocker, helicopterBlocker, helicopterValue, rushShowNames, wantsExecHelicopter } from '../../sim/helicopter';
import { formatDate } from '../../sim/calendar';
import { eventContext } from '../../sim/events';
import { SHIFT_NAMES, VAN_SHIFTS, vanBlocker, crewRates, shiftOf, shiftSlots, vanAppeal, vanCovers, vanCrews, vanValue } from '../../sim/newsVans';
import { employeesWithDesk } from '../../sim/office';
import type { GameState, VanShift } from '../../sim/state';
import { Empty, Panel, Tag } from '../components';
import { formatMoney } from '../format';
import { useGame, useGameStore } from '../store';

const SLOT_NAMES: Record<(typeof SLOTS)[number], string> = { morning: 'morning', lunch: 'lunch', afternoon: 'afternoon', evening: 'evening', lateNight: 'late night' };

/** The news shows (and on a big day the sports shows) on the air in a shift: what a van on that shift lifts. */
function coveredShows(game: GameState, shift: VanShift): string[] {
  const events = eventContext(game);
  const names: string[] = [];
  for (const channel of game.channels) {
    channel.schedule.forEach((id, slot) => {
      const show = game.shows.find((s) => s.id === id);
      if (show && shiftOf(slot) === shift && vanCovers(getGenre(show.genre), events)) names.push(show.name);
    });
  }
  return names;
}

/** The traffic helicopter (0.22.0, #395): buy it, sell it, and see which rush-hour shows it lifts. */
function HelicopterPanel({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const blocked = helicopterBlocker(game);
  const heli = game.helicopter;
  const names = [...new Set(rushShowNames(game).map((a) => `${a.show} (${SLOT_NAMES[SLOTS[a.slot]!]})`))];
  return (
    <Panel title="Traffic helicopter" help="helicopter" actions={heli && <span className="muted small">Bought {formatDate(heli.boughtOn)} · worth {formatMoney(helicopterValue(heli, game.day))}</span>}>
      <p className="muted small">
        It stands on the helipad on your roof and needs no crew. On a day with your own radio or TV news on the air in the morning or the evening it flies over the town: those news
        shows draw {Math.round((HELICOPTER.lift - 1) * 100)}% more, and the day costs {formatMoney(HELICOPTER.flight)}. Sports shows never gain.
      </p>
      {heli ? (
        <>
          <p className="small">{names.length > 0 ? `It flies for: ${names.join(', ')}.` : 'No news in the rush hours: it stays on the pad.'}</p>
          <button onClick={() => run((s) => sellHelicopter(s))}>Sell for {formatMoney(helicopterValue(heli, game.day))}</button>
        </>
      ) : (
        <>
          <p className="small">{names.length > 0 ? `It would lift: ${names.join(', ')}.` : 'No news show in the morning or evening: it would have nothing to lift.'}</p>
          <button className="primary" data-guide="helicopter-buy" disabled={blocked !== null} title={blocked ?? undefined} onClick={() => run((s) => buyHelicopter(s))}>
            Buy a helicopter ({formatMoney(HELICOPTER.price)})
          </button>
          {blocked && <p className="muted small">{blocked}</p>}
        </>
      )}
    </Panel>
  );
}

/** The executive helicopter (0.25.0, #674): buy it, sell it, and see which managers want it. */
function ExecHelicopterPanel({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const blocked = execHelicopterBlocker(game);
  const heli = game.executiveHelicopter;
  const wanting = wantsExecHelicopter(game);
  return (
    <Panel title="Executive helicopter" help="helicopter" actions={heli && <span className="muted small">Bought {formatDate(heli.boughtOn)} · worth {formatMoney(helicopterValue(heli, game.day))}</span>}>
      <p className="muted small">
        A second machine on a pad of its own. It flies your managers over the town at lunch on each day one of them wants a company helicopter, and the day costs {formatMoney(EXEC_HELICOPTER.flight)}.
        It does nothing for the shows.
      </p>
      <p className="small">{wanting.length > 0 ? `Wanted by: ${wanting.map((e) => e.name).join(', ')}.` : 'Nobody wants it yet: it stays on the pad.'}</p>
      {heli ? (
        <button onClick={() => run((s) => sellExecHelicopter(s))}>Sell for {formatMoney(helicopterValue(heli, game.day))}</button>
      ) : (
        <>
          <button className="primary" disabled={blocked !== null} title={blocked ?? undefined} onClick={() => run((s) => buyExecHelicopter(s))}>
            Buy an executive helicopter ({formatMoney(EXEC_HELICOPTER.price)})
          </button>
          {blocked && <p className="muted small">{blocked}</p>}
        </>
      )}
    </Panel>
  );
}

/** The news vans (0.20.0, #20): buy one, send it out on a shift, and see what it lifts. One column on a small screen. */
export function VansScreen() {
  const game = useGame();
  const run = useGameStore((s) => s.run);
  const desked = employeesWithDesk(game);
  const crews = vanCrews(game, desked);
  const rates = crewRates(game, desked);
  const events = eventContext(game);
  const blocked = vanBlocker(game);
  const reporters = game.employees.filter((e) => e.role === 'reporter').length;
  return (
    <div className="two-col">
      <div className="stack">
        <Panel title="Your news vans" help="news-van">
          <p className="muted small">
            A van goes out with a reporter on a shift, the day (morning, lunch and afternoon) or the evening (evening and late night), and every radio and TV
            news show on the air then draws about {Math.round((NEWS_VAN.lift - 1) * 100)}% more ({Math.round((NEWS_VAN.uplinkLift - 1) * 100)}% with a satellite uplink). Sports shows gain on days with a sports
            event on, and in an election campaign. A trip costs {formatMoney(NEWS_VAN.trip)} on each day the van goes out. Each van needs a reporter at a workstation.
          </p>
          <p className="muted small">
            A shift gets one trip a day, however many vans are on it: a second van on the same shift adds nothing, so put each van on a different shift. A van only
            goes out, and only costs its trip, on a day a news show is on the air in its shift: a good shift is one where your news shows are.
          </p>
          <button className="primary" disabled={blocked !== null} title={blocked ?? undefined} onClick={() => run((s) => buyNewsVan(s))}>
            Buy a news van ({formatMoney(NEWS_VAN.price)})
          </button>
          {blocked && <p className="muted small">{blocked}</p>}
          {reporters < game.vans.length && <p className="muted small">You have more vans than reporters: hire one in Staff.</p>}
        </Panel>
        <HelicopterPanel game={game} />
        <ExecHelicopterPanel game={game} />
        {game.vans.length === 0 ? (
          <Empty>No news van yet.</Empty>
        ) : (
          game.vans.map((van, i) => {
            const crew = crews.get(van.id);
            return (
              <Panel key={van.id} title={`News van ${i + 1}`} actions={<span className="muted small">Bought {formatDate(van.boughtOn)} · worth {formatMoney(vanValue(van, game.day))}</span>}>
                <div className="segmented" role="group" aria-label={`Shift of news van ${i + 1}`}>
                  <button aria-pressed={van.shift === null} className={van.shift === null ? 'active' : undefined} onClick={() => run((s) => assignVan(s, van.id, null))}>
                    Parked
                  </button>
                  {VAN_SHIFTS.map((shift) => (
                    <button key={shift} aria-pressed={van.shift === shift} className={van.shift === shift ? 'active' : undefined} onClick={() => run((s) => assignVan(s, van.id, shift))}>
                      {SHIFT_NAMES[shift]}
                    </button>
                  ))}
                </div>
                <p className="small">
                  {van.shift === null ? 'Parked in the lot.' : crew ? <>Crewed by <strong>{crew.name}</strong>.</> : <Tag tone="warning">No reporter at a desk</Tag>}
                </p>
                <button onClick={() => run((s) => sellNewsVan(s, van.id))}>Sell for {formatMoney(vanValue(van, game.day))}</button>
              </Panel>
            );
          })
        )}
      </div>
      <Panel title="The shifts">
        {VAN_SHIFTS.map((shift) => {
          const shows = coveredShows(game, shift);
          const lift = rates[shift] > 0 ? vanAppeal(game, rates, getGenre('tvNews'), NEWS_VAN.shifts[shift][0]!, events) : 1;
          return (
            <div key={shift} className="stack">
              <h4>
                {SHIFT_NAMES[shift]} <span className="muted small">({shiftSlots(shift).map((s) => SLOT_NAMES[s]).join(', ')})</span>
              </h4>
              <p className="small">
                {rates[shift] === 0 ? 'No van goes out.' : `A crewed van goes out: news shows draw ${Math.round((lift - 1) * 100)}% more.`}{' '}
                {shows.length === 0 ? 'No news show on the air in these slots.' : `On the air: ${shows.join(', ')}.`}
              </p>
              <p className="muted small">
                {rates[shift] > 0 && shows.length > 0
                  ? 'Worth it today.'
                  : rates[shift] === 0 && shows.length === 0
                    ? 'Not worth it today: no crewed van and no news show here.'
                    : rates[shift] === 0
                      ? 'Not worth it today: no reporter at a desk, or no van on this shift.'
                      : 'Not worth it today: nothing on the air to lift, so the van stays in. Put a news show in these slots.'}
              </p>
            </div>
          );
        })}
      </Panel>
    </div>
  );
}
