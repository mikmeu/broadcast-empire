// What the office screen says about the desks, the upkeep and the load.

import { Fragment, useState } from 'react';
import { seatTeams } from '../../../sim/actions';
import { roomAdvice } from '../../../sim/roomAdvice';
import { shortOfStaff } from '../../../sim/facilities';
import { useGameStore } from '../../store';
import { CLEANLINESS } from '../../../config/balance';
import { furnitureSpec } from '../../../config/office';
import { CALLS, COOKS, ENGINEERS, MEETINGS, POST, SCHEDULERS, SECURITY, TRAINING, WORKSHOP } from '../../../config/balance';
import { countOf, inGrace, isFurnished, deskFor, deskOf, deskRoomFor, employeesWithDesk, isBroken, isManager, managerDeskCount, needsDesk, wearsOut, workstationCount } from '../../../sim/office';
import type { Employee, GameState, RentedRoom } from '../../../sim/state';
import { formatDate } from '../../../sim/calendar';
import { parcelsToSort, sortCapacity, unsortedUnits } from '../../../sim/deliveries';
import { wiredCameras } from '../../../sim/control';
import { averageMorale, canteenStatus, camerasCover, guardedHosts, hotMeals, postSorted, shownCameras, targets, technicianTitle, upkeepLoad, watchedCameras, type Workload } from '../../../sim/upkeep';
import { isMusicStation, scheduledChannels } from '../../../sim/broadcast';
import { channelTeamText } from '../../../sim/morale';
import { TEAMS, TEAM_IDS, brainstormOn, notWorking } from '../../../sim/teams';
import { workshops } from '../../../sim/staff';
import { requestAppeal, votingOpen } from '../../../sim/calls';
import { Tag } from '../../components';
import { formatPercent } from '../../format';
import { OTHER_PLACES, ROLE_TITLES } from './people';
import { listOf, plural } from './shared';

export function DeskSummary({ game }: { game: GameState }) {
  const desked = employeesWithDesk(game);
  const deskWorkers = game.employees.filter((e) => needsDesk(e.role));
  const managers = deskWorkers.filter((e) => isManager(e.role));
  const staff = deskWorkers.filter((e) => deskOf(e) === 'workstation');
  // Whoever is on strike, or away with nobody in their place, is at home: they need no desk today.
  const without = (people: Employee[]) => people.filter((e) => !desked.has(e.id) && !notWorking(game, e)).length;
  const broken = game.rooms.flatMap((r) => r.furniture).filter((f) => f.type === 'workstation' && isBroken(f)).length;
  const others = OTHER_PLACES.map((kind) => ({
    ...kind,
    people: deskWorkers.filter((e) => e.role === kind.role),
    places: game.rooms.filter((r) => r.type === deskRoomFor(kind.role)).reduce((n, r) => n + countOf(r.furniture, deskFor(kind.role)), 0),
  }));
  return (
    <p className="muted small">
      {plural(workstationCount(game), 'workstation')}
      {broken > 0 && ` (${broken} broken)`} for {staff.length} office staff.{' '}
      {without(staff) > 0 && <Tag tone="danger">{without(staff)} without a working workstation: they can’t work</Tag>}{' '}
      {plural(managerDeskCount(game), 'manager’s desk')} for {plural(managers.length, 'manager')}.{' '}
      {without(managers) > 0 && <Tag tone="danger">{without(managers)} without a desk in a management office: they can’t work</Tag>}{' '}
      {others.map((kind) => (
        <Fragment key={kind.role}>
          {(kind.people.length > 0 || kind.places > 0) && <>{plural(kind.places, kind.place)} for {plural(kind.people.length, kind.whom)}.{' '}</>}
          {without(kind.people) > 0 && <Tag tone="danger">{without(kind.people)} {kind.without}</Tag>}{' '}
        </Fragment>
      ))}
      {without(deskWorkers) === 0 && 'Hosts and support staff don’t need a desk.'}
    </p>
  );
}

/** What the cooks make, against what the staff eat (0.15.0). */
export function hotMealsText(game: GameState): string {
  const cooks = game.employees.filter((e) => e.role === 'cook').length;
  if (cooks === 0) return `None: with a stove and a cook, everyone who gets a hot meal is happier (+${COOKS.morale} morale).`;
  return `${Math.floor(hotMeals(game, employeesWithDesk(game)))} a day for ${game.employees.length} staff, by ${plural(cooks, 'cook')} (+${COOKS.morale} morale for those who get one)`;
}

/** Which teams meet today (0.15.0), and which channels' production teams (0.17.0). */
export function meetingsToday(game: GameState): string {
  const met = [
    ...TEAM_IDS.filter((team) => game.meetings[team]?.on === game.day).map((team) => TEAMS[team].inText),
    ...game.channels.filter((c) => game.channelMeetings[c.id]?.on === game.day).map(channelTeamText),
    ...game.channels.filter((c) => brainstormOn(game, c.id)).map((c) => `a brainstorm for ${c.name}`),
  ];
  return met.length > 0 ? `A meeting of ${met.join(' and ')}.` : `No meeting. A team is called from the Staff window: +${MEETINGS.morale} morale for ${MEETINGS.lasts} days.`;
}

/** Whose post is sorted, and what fan mail does (0.15.0). */
export function postText(game: GameState): string {
  const desked = employeesWithDesk(game);
  const sorted = postSorted(game, desked);
  // Goods of the gift shop wait here too (0.24.0, #523).
  const waiting = unsortedUnits(game) + parcelsToSort(game);
  const goods = waiting > 0 ? ` ${Math.round(waiting)} units of goods and parcels wait to be sorted: the clerks sort them with the time the letters leave over (${Math.round(sortCapacity(game, desked, game.lastDay?.calls))} a day).` : '';
  // The hit list's requests that came by letter, answered with what the staff's post leaves (0.25.0, #585).
  const requests = game.lastDay?.calls?.requests;
  const asked = requests ? ` Requests for the hit list: ${Math.round(requests.answered).toLocaleString('en-IE')} of ${Math.round(requests.wanted).toLocaleString('en-IE')} answered in all (+${Math.round((requestAppeal(requests.answered / requests.wanted) - 1) * 100)}% appeal), ${Math.round(requests.letters).toLocaleString('en-IE')} of them by letter.` : '';
  if (sorted === 0) return `Nobody sorts it: a clerk at a sorting case sorts the post of ${POST.staffEach} staff (+${POST.morale} morale), and fan mail makes the hosts famous faster.${goods}${asked}`;
  return `Sorted for ${Math.min(game.employees.length, Math.floor(sorted))} of ${game.employees.length} staff (+${POST.morale} morale). Fan mail makes the hosts famous ${POST.fameGrowth} times as fast.${goods}${asked}`;
}

/** The calls the agents took yesterday: call-ins, votes and mail orders (0.20.0). */
export function callsText(game: GameState): string {
  const calls = game.lastDay?.calls;
  const open = votingOpen(game);
  if (!calls) {
    const how = `a call agent at a call desk answers about ${CALLS.each} calls a day: listeners phoning in to radio talk shows${open ? ', viewers paying to vote on game shows, talent shows and reality TV' : ''}, then, with what is left, more orders for the gift shop.`;
    return game.employees.some((e) => e.role === 'callAgent') ? `No calls were taken yesterday: ${how}` : `Nobody takes the calls: ${how}`;
  }
  const count = (n: number) => Math.round(n).toLocaleString('en-IE');
  const parts = [
    calls.callIns.wanted > 0 ? `call-ins ${count(calls.callIns.answered)} of ${count(calls.callIns.wanted)} answered` : 'no talk show on the air to phone in to',
    ...(calls.requests ? [`hit list requests ${count(calls.requests.answered - calls.requests.letters)} of ${count(calls.requests.wanted)} answered by phone`] : []),
    open ? (calls.votes.wanted > 0 ? `votes ${count(calls.votes.answered)} of ${count(calls.votes.wanted)} answered` : 'no votes: no game show or reality show on the air') : 'paid votes come with “Premium-rate lines”',
    `${count(calls.orders)} mail orders`,
  ];
  return `Yesterday ${count(calls.capacity)} calls could be taken: ${parts.join(', ')}.`;
}

/** How many of the hosts fans come after are guarded (0.18.0). */
export function securityText(game: GameState): string {
  const need = targets(game).length;
  const desked = employeesWithDesk(game);
  const guarded = guardedHosts(game, desked).size;
  const cameras = game.rooms.flatMap((r) => r.furniture).filter((f) => f.type === 'securityCamera' || f.type === 'domeCamera').length;
  if (need === 0) return `No host is famous enough yet (fame ${SECURITY.minFame}). A guard at a security desk looks after ${SECURITY.hostsEach} hosts, the most famous first, on up to ${SECURITY.camerasEach} cameras.`;
  const until = game.grace?.securityCameras;
  const waiting = inGrace(game, 'securityCameras') && until !== undefined ? ` Cameras are not needed until ${formatDate(until)}.` : ` ${plural(cameras, 'camera')} hung, ${wiredCameras(game).length} wired, monitors for ${shownCameras(game)}; up to ${camerasCover(game, desked)} hosts watched.`;
  if (guarded >= need) return `All ${plural(need, 'famous host')} guarded.${waiting}`;
  return `${guarded} of ${need} famous hosts guarded. The rest are on edge (−${SECURITY.penalty} morale), and now and then a fan gets in. A guard looks after ${SECURITY.hostsEach} and watches ${SECURITY.camerasEach} cameras; a wall camera keeps one host safe, once it is wired to a wall of monitors that shows ${SECURITY.camerasPerWall}.${waiting}`;
}

/** Whether a guard watches a camera in a studio with audience seating, for the thieves in the audience (0.25.0, #609); empty for any other room. */
export function studioWatch(game: GameState, room: RentedRoom): string {
  if (!room.furniture.some((f) => f.type === 'audienceSeating') || !room.furniture.some((f) => furnitureSpec(f.type).stealable)) return '';
  if (inGrace(game, 'securityCameras')) return '';
  const watched = new Set(watchedCameras(game, employeesWithDesk(game)).map((f) => f.id));
  return room.furniture.some((f) => watched.has(f.id)) ? 'Watched by a camera' : 'Not watched: thieves in the audience';
}

/** Who sits a course in a workshop, and until when (0.18.0). */
export function WorkshopCourses({ game, room }: { game: GameState; room: RentedRoom }) {
  const workshop = workshops(game).find((w) => w.room.roomId === room.roomId);
  const seats = countOf(room.furniture, 'trainingSeat') * WORKSHOP.seatsPerPiece;
  const pupils = game.employees.filter((e) => e.trainingUntil != null && e.courseIn === room.roomId);
  if (!workshop) {
    const why = isFurnished(room) ? 'no talent manager works at the trainer’s desk' : 'it lacks something on its checklist';
    return <>None given: {why}.{pupils.length > 0 && ` Those on a course here finish it.`}</>;
  }
  return (
    <>
      {workshop.teacher.name} teaches. {pupils.length} of {plural(seats, 'seat')} taken. A course here costs {WORKSHOP.salaryMonths} month of the salary of whoever goes, against {TRAINING.salaryMonths} outside: send someone from the Staff window.
      {pupils.length > 0 && (
        <ul className="small">
          {pupils.map((e) => (
            <li key={e.id}>{e.name} · {ROLE_TITLES[e.role]} · until {formatDate(e.trainingUntil!)}</li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The radio stations the audio engineers work for (0.15.0, by station since 0.24.0). */
export function engineeringText(game: GameState): string {
  const radio = game.channels.filter((c) => c.medium === 'radio');
  const desked = employeesWithDesk(game);
  const worked = radio.filter((c) => c.engineerId && desked.has(c.engineerId) && game.employees.some((e) => e.id === c.engineerId && e.role === 'engineer')).length;
  const promoted = radio.filter((c) => (c.promos ?? 0) > 0.005).length;
  return `${worked} of ${plural(radio.length, 'radio station')} ${worked === 1 ? 'has' : 'have'} a working audio engineer. Every produced show on such a station loses up to ${Math.round(ENGINEERS.slower * 100)}% less of its freshness.${promoted > 0 ? ` ${plural(promoted, 'station')} ${promoted === 1 ? 'is' : 'are'} getting promos and moods.` : ''}`;
}

/** The music stations the music schedulers look after (0.18.0). */
export function schedulingText(game: GameState): string {
  const stations = game.channels.filter((c) => isMusicStation(game, c)).length;
  const looked = scheduledChannels(game, employeesWithDesk(game)).size;
  return `${looked} of ${plural(stations, 'music station')}. Each scheduler looks after ${SCHEDULERS.channelsEach}; its music shows are up to ${Math.round(SCHEDULERS.bonus * 100)}% more appealing.`;
}

/** Whether the support staff keep up with the office, and how the staff feel about it. */
export function UpkeepSummary({ game }: { game: GameState }) {
  const load = upkeepLoad(game, employeesWithDesk(game));
  const staff = (role: string, one: string, many = `${one}s`) => {
    const n = game.employees.filter((e) => e.role === role).length;
    return `${n} ${n === 1 ? one : many}`;
  };
  const items = game.rooms.flatMap((r) => r.furniture);
  const worst = Math.min(100, ...items.filter((f) => wearsOut(f.type)).map((f) => f.condition));
  const dirtiest = Math.min(100, ...game.rooms.map((r) => r.cleanliness));
  const issues = game.rooms.filter((r) => r.issue).length;
  const morale = averageMorale(game);
  const canteen = canteenStatus(game);
  const technician = technicianTitle(game).toLowerCase();

  return (
    <dl className="upkeep small">
      <div>
        <dt>Cleaning</dt>
        <dd className="muted">{staff('cleaner', 'cleaner')} · dirtiest room {Math.round(dirtiest)}%</dd>
        <dd><LoadTag load={load.cleaning} bad={dirtiest < CLEANLINESS.cleanEnough} hire="cleaners" /></dd>
      </div>
      <div>
        <dt>Repairs</dt>
        <dd className="muted">{staff('technician', technician)} · worst item {Math.round(worst)}%</dd>
        <dd><LoadTag load={load.repairs} bad={worst < 50} hire={`${technician}s`} /></dd>
      </div>
      <div>
        <dt>Building</dt>
        <dd className="muted">{staff('maintenance', 'maintenance worker')} · {issues} open fault{issues === 1 ? '' : 's'}</dd>
        <dd><LoadTag load={load.maintenance} bad={issues > 0} hire="maintenance staff" /></dd>
      </div>
      <div>
        <dt>Morale</dt>
        <dd className="muted">Average {Math.round(morale)} of 100</dd>
        <dd>
          {game.employees.length === 0 ? null : canteen.kind === 'none' ? (
            <Tag>A canteen would raise it</Tag>
          ) : canteen.kind === 'incomplete' ? (
            <Tag tone="warning">The canteen still needs {listOf(canteen.missing.map(([type, n]) => plural(n, furnitureSpec(type).name.toLowerCase())))}</Tag>
          ) : canteen.kind === 'filthy' ? (
            <Tag tone="danger">The canteen is too dirty to eat in</Tag>
          ) : canteen.coverage < 1 ? (
            <Tag tone="warning">The canteen serves {formatPercent(canteen.coverage)} of staff</Tag>
          ) : (
            <Tag tone="good">The canteen serves everyone</Tag>
          )}
        </dd>
      </div>
    </dl>
  );
}

/** How many recommendations the Office window shows before “Show all”. */
const ADVICE_SHOWN = 5;

/** What to do about the rooms (0.24.0, #515): the worst first, a row each, and a button when a team sits apart. */
export function AdviceList({ game, onOpen }: { game: GameState; onOpen: (roomId: string, type: RentedRoom['type']) => void }) {
  const run = useGameStore((s) => s.run);
  const [all, setAll] = useState(false);
  const { rows, split } = roomAdvice(game);
  if (rows.length === 0) return <p className="muted small">Your rooms are in good order.</p>;
  const shown = all ? rows : rows.slice(0, ADVICE_SHOWN);
  return (
    <>
      <ul className="advice">
        {shown.map((row, n) => (
          <li key={`${row.kind}-${row.roomId}-${row.piece ?? n}`}>
            <button onClick={() => onOpen(row.roomId, game.rooms.find((r) => r.roomId === row.roomId)?.type ?? null)}>
              <strong>{row.roomName}</strong>
              <span className="small">{row.text}</span>
              <span className="muted small">
                {row.gives}
                {row.noSpot && ' · No free spot there: rebuild the room or move something out.'}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {rows.length > ADVICE_SHOWN && (
        <button className="link small" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
      {split.length > 0 && (
        <div className="row">
          <button onClick={() => run((s) => seatTeams(s))} title="Gives everyone without a place of their own a workstation, each team in as few offices as it can. Places you gave yourself stay.">
            Seat teams together
          </button>
        </div>
      )}
    </>
  );
}

/** Whether the support staff can do the daily work, and whether something is already in a bad state (`bad`). */
function LoadTag({ load, bad, hire }: { load: Workload; bad: boolean; hire: string }) {
  if (load.needed === 0) return null;
  if (!shortOfStaff(load)) return bad ? <Tag>Catching up</Tag> : <Tag tone="good">Keeping up</Tag>;
  return <Tag tone={bad ? 'danger' : 'warning'}>{load.capacity === 0 ? `No ${hire}` : `Not enough ${hire}`}</Tag>;
}
