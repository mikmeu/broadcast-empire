// The staff: hiring, training, meetings, desks, poaching and pay.

import { EXECUTIVE_COURSE, HOST_CONTRACTS, LEGAL, LIFE, MORALE, POACH, SEVERANCE_MONTHS, TALENT, TRAINING } from '../../config/balance';
import type { Beat } from '../../config/genres';
import { beginCommercial, commercialBlocker, freeEngineers } from '../commercials';
import { coachBlocker, isUnsafe, startCoaching } from '../conduct';
import { personName } from '../generate';
import { assignFlex, flexBlocker, lifeRng, tempBlocker, tempPrice } from '../life';
import { furnitureSpec, ROOM_TYPE_NAMES, inText, type FurnitureType } from '../../config/office';
import { salaryFor, spend } from '../economy';
import { refuseRaise } from '../awards';
import { formatDate } from '../calendar';
import { fileRivalCase, maybeSued } from '../legal';
import { breakFine, holds, lengthBlocker, newContract, payForLength, renewBlocker, renewHost } from '../hostContracts';
import { workableBrands } from '../sales';
import { companyCarBays } from '../../office/day';
import { lotOf, walkFrom } from '../../office/parking';
import { siteOfGame } from '../../office/sites';
import { layoutOf } from '../../office/townLayout';
import { buildingOf, deskOf, deskRoomOf, employeesWithDesk, findRoom, isWorkplace, needsDesk, ownDesk, ownerOf, workplacesIn, worksIn } from '../office';
import { seatingPlan, splitTeams } from '../seating';
import { freshWork, takeBackNotice } from '../boredom';
import { goingRate, nextSeniority, seniorityBlocker } from '../grades';
import { hireBlocker } from '../unlocks';
import { hostGivesNotice, poachCooldown, poachTargets, replaceRivalHost, rivalHostEmployee } from '../poaching';
import { Rng } from '../rng';
import { DEPARTMENT_NAMES, isExecutive, brandLimit, heldBlocker, inHouseCourse, onBrands, onDeals, salesGrade, promotionBlocker, promotionDepartment, removeEmployee, talentBlocker, talentCost, trainingBlocker, trainingCost, unassign } from '../staff';
import { addHeadline, addMessage, newId, type Automation, type ClerkTask, type Employee, type FlexFocus, type GameState, type Id, type Meeting, type Role, type SalesJob, type TeamId } from '../state';
import { channelMeetingBlocker, holdChannelMeeting, holdMeeting, meetingBlocker, meetingRooms, payStrikeBonus } from '../morale';
import { holdParty, partyBlocker } from '../party';
import { TEAMS } from '../teams';
import { type ActionResult, act, fail, formatEuro } from './core';

/** Takes on a candidate. A host is signed for `shows` shows, a show a day (0.24.0, #550); the pay goes by the length (see HOST_CONTRACTS.lengthPay). */
export function hire(state: GameState, candidateId: Id, shows: number = HOST_CONTRACTS.defaultShows): ActionResult {
  return act(state, (draft) => {
    const candidate = draft.candidates.find((c) => c.id === candidateId);
    if (!candidate) return fail('That candidate is no longer available.');
    if (candidate.role === 'host') {
      const wrong = lengthBlocker(shows);
      if (wrong) return fail(wrong);
    }
    const blocked = hireBlocker(draft, candidate.role, candidate.department);
    if (blocked) return fail(blocked);
    const department = candidate.department;
    if (department && draft.employees.some((e) => e.role === 'manager' && e.department === department)) {
      return fail(`You already have a ${DEPARTMENT_NAMES[department].toLowerCase()} manager.`);
    }
    draft.candidates = draft.candidates.filter((c) => c !== candidate);
    const { foundFor: _, rivalOffer, ...person } = candidate;
    const rival = rivalOffer && draft.rivals.find((r) => r.id === rivalOffer.rivalId);
    if (rival) addHeadline(draft, `${candidate.name} turns down ${rival.name} for you.`);
    // A new salesperson goes to the job with fewer people, deals on a tie (0.21.0, #360).
    const salesJob = candidate.role === 'sales' ? (draft.employees.filter(onBrands).length < draft.employees.filter(onDeals).length ? 'brands' : 'deals') : undefined;
    const host = candidate.role === 'host';
    if (candidate.role === 'manager' && department && !draft.record.managersHired.includes(department)) draft.record.managersHired.push(department);
    draft.employees.push({
      ...person,
      ...(salesJob && { salesJob }),
      ...(host && { salary: payForLength(person.salary, shows), contract: newContract(draft, shows) }),
      hiredOn: draft.day,
      sameWorkSince: draft.day,
      xp: 0,
      level: 1,
      morale: MORALE.neutral,
      location: null,
      desk: null,
      trainingUntil: null,
      courseIn: null,
      leaving: null,
      talentUntil: null,
      away: null,
    });
    return candidate.id;
  });
}

/** Renews a host's contract once it is up for renewal (0.24.0, #550): they are paid what they asked for this length, and the new contract starts where the old one ends. */
export function renewContract(state: GameState, hostId: Id, shows: number): ActionResult {
  return act(state, (draft) => {
    const host = draft.employees.find((e) => e.id === hostId);
    const blocked = renewBlocker(host, shows);
    if (blocked) return fail(blocked);
    renewHost(host!, shows);
  });
}

/** Lets a host's contract run out (0.24.0, #550): they stay until its last day and leave at no cost. Renewing it later still works. */
export function endContract(state: GameState, hostId: Id): ActionResult {
  return act(state, (draft) => {
    const host = draft.employees.find((e) => e.id === hostId);
    if (!host?.contract || host.role !== 'host') return fail('That host has no contract to end.');
    host.contract.ending = true;
  });
}

/** Who can be given a bay of their own: a channel manager or head of department (0.25.0, #673). */
const canHaveBay = (e: Employee) => e.role === 'channelManager' || e.role === 'manager';

/** The open car bays nobody holds yet, nearest the door first: the way a car's driver walks from the bay to the corner of the lot, by its length. */
export function freeBays(state: GameState) {
  const lot = lotOf(buildingOf(state), layoutOf(siteOfGame(state)));
  const held = new Set(state.employees.flatMap((e) => (e.parkingBay != null ? [e.parkingBay] : [])));
  const walk = (bay: ReturnType<typeof companyCarBays>[number]) => walkFrom(lot, bay).reduce((sum, p, n, way) => (n === 0 ? 0 : sum + Math.hypot(p[0] - way[n - 1]![0], p[1] - way[n - 1]![1])), 0);
  return companyCarBays(state).filter((b) => !held.has(b.id)).map((bay) => ({ bay, walk: walk(bay) })).sort((a, b) => a.walk - b.walk || a.bay.id - b.bay.id).map((x) => x.bay);
}

/** Gives a manager a parking bay of their own, the free one with the shortest walk to the door; it costs rent every month (0.25.0, #673). */
export function giveParkingBay(state: GameState, employeeId: Id): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee || !canHaveBay(employee)) return fail('Only a channel manager or a head of department can have a parking space.');
    if (employee.parkingBay != null) return fail(`${employee.name} has a parking space already.`);
    const bay = freeBays(draft)[0];
    if (!bay) return fail('There is no free bay in the car park.');
    employee.parkingBay = bay.id;
  });
}

/** Takes a manager's parking bay back, and its rent with it. */
export function takeParkingBay(state: GameState, employeeId: Id): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee || employee.parkingBay == null) return fail('That person has no parking space.');
    delete employee.parkingBay;
  });
}

/** Sets what a salesperson works on (0.21.0, #360). Moving to deals frees their brands. */
export function setSalesJob(state: GameState, employeeId: Id, job: SalesJob): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee || employee.role !== 'sales') return fail('Only a salesperson has a job to set.');
    // A different kind of desk: the place they were given as their own is not theirs any more.
    if (deskOf({ role: 'sales', salesJob: job }) !== deskOf(employee)) employee.desk = null;
    if ((employee.salesJob ?? 'deals') !== job) freshWork(draft, [employee.id]);
    employee.salesJob = job;
    if (job === 'brands') employee.brands ??= [];
    else delete employee.brands;
  });
}

/** Sets what a post room clerk works on (0.25.0, #611): the van, the letters, the packages, or null for everything. One driver at most: a second one takes over, and the first goes back to everything. */
export function setClerkTask(state: GameState, employeeId: Id, task: ClerkTask | null): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee || employee.role !== 'clerk') return fail('Only a post room clerk has a task to set.');
    if (task === 'driver') for (const other of draft.employees) if (other.id !== employee.id && other.role === 'clerk' && other.clerkTask === 'driver') other.clerkTask = null;
    employee.clerkTask = task;
  });
}

/** Lets an audio engineer take the commercials sponsors ask for by themselves, or not (0.25.0, #584). One already being made goes on. */
export function setCommercials(state: GameState, engineerId: Id, on: boolean): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === engineerId);
    if (!employee || employee.role !== 'engineer') return fail('Only an audio engineer makes commercials.');
    employee.commercials = on;
  });
}

/** Has the most skilled free audio engineer make the commercial a sponsor asked for (0.25.0, #584). */
export function acceptCommercial(state: GameState, requestId: Id): ActionResult {
  return act(state, (draft) => {
    const blocked = commercialBlocker(draft, requestId);
    if (blocked) return fail(blocked);
    beginCommercial(draft, draft.commercialRequests.find((r) => r.id === requestId)!, freeEngineers(draft)[0]!);
  });
}

/**
 * Names the brands a salesperson on brands works on: contracted sponsors only, as many as their grade allows. A brand someone
 * else held moves to them.
 */
export function setBrands(state: GameState, employeeId: Id, brands: string[]): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee || !onBrands(employee)) return fail('Only a salesperson on brands works on brands.');
    const names = [...new Set(brands)];
    const open = workableBrands(draft);
    const unknown = names.find((b) => !open.includes(b));
    if (unknown) return fail(`${unknown} has no contract with you, or is as close as it gets already.`);
    const limit = brandLimit(salesGrade(draft, employee, employeesWithDesk(draft)));
    if (names.length > limit) return fail(`${employee.name} can work on ${limit} brand${limit === 1 ? '' : 's'} at a grade of ${salesGrade(draft, employee, employeesWithDesk(draft))}.`);
    for (const other of draft.employees) if (other.id !== employee.id && other.brands) other.brands = other.brands.filter((b) => !names.includes(b));
    // A brand they did not work on before is new work.
    if (names.some((b) => !employee.brands?.includes(b))) freshWork(draft, [employee.id]);
    employee.brands = names;
  });
}

/** Takes on a temp from an agency for someone who is on leave or ill: they do three quarters of the work until the person is back (see LIFE). */
export function hireTemp(state: GameState, employeeId: Id): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee) return fail('That person doesn’t work here.');
    const blocked = engageTemp(draft, employee);
    if (blocked) return fail(blocked);
  });
}

/** Puts an agency temp on someone who is away (0.24.0, #511: the HR manager does it through this too). Returns why not, or null. */
export function engageTemp(draft: GameState, employee: Employee): string | null {
  const blocked = tempBlocker(draft, employee);
  if (blocked) return blocked;
  employee.away!.temp = { name: personName(lifeRng(draft, employee.id, 'temp')), salary: tempPrice(employee) };
  return null;
}

/** Sets what the managers do by themselves (0.24.0, #511). The switch keeps its setting while its manager is missing. */
export function setAutomation(state: GameState, which: Exclude<keyof Automation, 'campaignBudget' | 'ended'>, on: boolean): ActionResult {
  return act(state, (draft) => {
    draft.automation[which] = on;
    if (which === 'contentDeals' && !on) draft.automation.ended = [];
    if (which === 'campaigns' && !on) draft.campaignProposals = [];
  });
}

/** Sends the temp away: the work waits for the person to be back. */
export function endTemp(state: GameState, employeeId: Id): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee?.away?.temp) return fail('There is no temp to send away.');
    employee.away.temp = null;
    // Sent away on purpose: no flex worker steps in again for this spell (0.20.2).
    employee.away.noFlex = true;
  });
}

/** Names another host as a host's back-up, or none (0.21.0, #352): they present the host's shows too while the host is ill (see LIFE.backup). */
export function setBackupHost(state: GameState, hostId: Id, backupId: Id | null): ActionResult {
  return act(state, (draft) => {
    const host = draft.employees.find((e) => e.id === hostId);
    if (!host || host.role !== 'host') return fail('Only a host has a back-up.');
    if (backupId !== null) {
      const backup = draft.employees.find((e) => e.id === backupId);
      if (!backup || backup.role !== 'host') return fail('A back-up has to be a host.');
      if (backup.id === host.id) return fail('A host cannot be their own back-up.');
      if (backup.contract?.held) return fail(`${backup.name} is held to their contract and presents nothing.`);
    }
    host.backupId = backupId;
  });
}

/** Takes on a flex worker (0.20.2, #265): paid every month, and stands in for whoever is away (see LIFE.flex). */
export function hireFlexWorker(state: GameState): ActionResult {
  return act(state, (draft) => {
    const id = newId(draft, 'flex');
    draft.flexWorkers.push({ id, name: personName(lifeRng(draft, id, 'flex')), salary: LIFE.flex.salary, hiredOn: draft.day });
    return id;
  });
}

/**
 * Puts a flex worker on someone who is away today (0.23.1, #499). Whoever they stood in for loses their cover (but may get another
 * free flex worker the same day); an agency temp on the person goes, and a flex worker on them is freed. The choice beats the
 * flex worker's standing choice and a temp sent away earlier.
 */
export function placeFlexWorker(state: GameState, flexId: Id, employeeId: Id): ActionResult {
  return act(state, (draft) => {
    const flex = draft.flexWorkers.find((f) => f.id === flexId);
    if (!flex) return fail('That flex worker is gone already.');
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee) return fail('That person doesn’t work here.');
    const blocked = flexBlocker(draft, employee);
    if (blocked) return fail(blocked);
    if (employee.away!.temp?.flexId === flexId) return fail(`${flex.name} stands in for ${employee.name} already.`);
    for (const e of draft.employees) if (e.away?.temp?.flexId === flexId) e.away.temp = null;
    delete employee.away!.noFlex;
    employee.away!.temp = { name: flex.name, salary: 0, flexId };
    assignFlex(draft);
  });
}

/** Sets whom a flex worker stands in for by themselves from now on, or anyone but a host (0.23.1, #499). Where they stand in today stays as it is. */
export function setFlexFocus(state: GameState, flexId: Id, focus: FlexFocus | null): ActionResult {
  return act(state, (draft) => {
    const flex = draft.flexWorkers.find((f) => f.id === flexId);
    if (!flex) return fail('That flex worker is gone already.');
    if (focus) flex.focus = focus;
    else delete flex.focus;
    assignFlex(draft);
  });
}

/** Lets a flex worker go, for severance. Whoever they stood in for has nobody then. */
export function letFlexWorkerGo(state: GameState, flexId: Id): ActionResult {
  return act(state, (draft) => {
    const flex = draft.flexWorkers.find((f) => f.id === flexId);
    if (!flex) return fail('That flex worker is gone already.');
    spend(draft, flex.salary * SEVERANCE_MONTHS, 'severance');
    for (const e of draft.employees) if (e.away?.temp?.flexId === flexId) e.away.temp = null;
    draft.flexWorkers = draft.flexWorkers.filter((f) => f !== flex);
  });
}

/** Sends someone on a course: they come back better, and a stand-in does their work until then (see TRAINING). */
export function sendOnTraining(state: GameState, employeeId: Id): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee) return fail('That person doesn’t work here.');
    const blocked = trainingBlocker(draft, employee);
    if (blocked) return fail(blocked);
    const cost = trainingCost(draft, employee);
    if (draft.money < cost) return fail(`Not enough money (${formatEuro(cost)} needed).`);
    // In a workshop with a free seat if there is one (0.18.0), outside if not.
    // A manager's executive course (0.25.0, #647) is never in a workshop, and is noted for the once a year.
    const workshop = isExecutive(employee) ? undefined : inHouseCourse(draft);
    spend(draft, cost, 'training');
    employee.trainingUntil = draft.day + (isExecutive(employee) ? EXECUTIVE_COURSE.days : TRAINING.days);
    employee.courseIn = workshop?.room.roomId ?? null;
    if (isExecutive(employee)) employee.executiveOn = draft.day;
  });
}

/** Sends a weak host into the talent programme: a year away, presenting nothing, for TALENT.salaryMonths of their salary (0.14.0). */
export function sendToTalentProgramme(state: GameState, employeeId: Id): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee) return fail('That person doesn’t work here.');
    const blocked = talentBlocker(draft, employee);
    if (blocked) return fail(blocked);
    const cost = talentCost(employee);
    if (draft.money < cost) return fail(`Not enough money (${formatEuro(cost)} needed).`);
    spend(draft, cost, 'training');
    employee.talentUntil = draft.day + TALENT.days;
  });
}

/**
 * Makes someone head of their department (0.17.0): they leave their shows, their
 * campaign and their workstation, and are paid at least a manager's salary.
 */
export function promote(state: GameState, employeeId: Id): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee) return fail('That person doesn’t work here.');
    const blocked = promotionBlocker(draft, employee);
    if (blocked) return fail(blocked);
    const department = promotionDepartment(employee.role)!;
    unassign(draft, employee.id);
    takeBackNotice(draft, employee); // a promotion keeps a bored person (0.24.0, #561)
    employee.role = 'manager';
    delete employee.contract; // managers have none
    delete employee.seniority; // nor grades
    employee.department = department;
    if (!draft.record.managersHired.includes(department)) draft.record.managersHired.push(department);
    employee.desk = null;
    employee.location = null;
    employee.salary = Math.max(employee.salary, salaryFor('manager', employee.skill, employee.fame, draft));
    addMessage(draft, 'good', `${employee.name} is the head of ${DEPARTMENT_NAMES[department]} now.`, undefined, 'staff');
  });
}

/**
 * Promotes someone one grade (0.24.0, #558): junior to medior, or to senior, never past the grade their skill wants. They are paid at
 * least the going rate of the new grade. There is no way down. The HR manager promotes through this too (see automation.ts).
 */
export function promoteGrade(state: GameState, employeeId: Id): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee) return fail('That person doesn’t work here.');
    const blocked = raiseGrade(draft, employee);
    if (blocked) return fail(blocked);
    const onBeat = employee.role === 'journalist' && employee.beat ? `, on the ${employee.beat} beat` : '';
    addMessage(draft, 'good', `${employee.name} is promoted to ${employee.seniority}, at ${formatEuro(employee.salary)}/mo${onBeat}.`, undefined, 'staff');
  });
}

/** Moves someone up a grade and pays them for it, without a message (the HR manager does it through this too). Returns why not, or null. */
export function raiseGrade(draft: GameState, employee: Employee): string | null {
  const blocked = seniorityBlocker(employee);
  if (blocked) return blocked;
  const wasJunior = employee.seniority === 'junior';
  employee.seniority = nextSeniority(employee)!;
  // A junior journalist who becomes a medior takes the beat they have the most days on, if more than on their own (0.25.0, #702).
  if (wasJunior && employee.role === 'journalist' && employee.beatXp) {
    const days = employee.beatXp;
    const own = employee.beat ? (days[employee.beat] ?? 0) : 0;
    let best = employee.beat;
    let most = own;
    for (const [beat, n] of Object.entries(days) as [Beat, number][]) {
      if (n > most) {
        best = beat;
        most = n;
      }
    }
    employee.beat = best;
  }
  if (!draft.record.gradeUps.includes(employee.seniority)) draft.record.gradeUps.push(employee.seniority);
  freshWork(draft, [employee.id]);
  employee.salary = Math.max(employee.salary, goingRate(employee, draft));
  return null;
}

export function fire(state: GameState, employeeId: Id): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee) return fail('That person doesn’t work here.');
    const held = heldBlocker(employee);
    if (held) return fail(`${held} You cannot fire them: they leave on that day.`);
    // A host who is unsafe to work with is let go for cause: no fine, no severance, no hold (0.22.0, #259).
    if (!isUnsafe(employee)) {
      // Within the contract (0.24.0, #551): one host in five holds you to it, paid to the end and presenting nothing; the rest are let go for a fine and a month's severance.
      if (employee.role === 'host' && !employee.leaving && holds(draft, employee)) {
        unassign(draft, employee.id);
        draft.poachOffers = draft.poachOffers.filter((o) => o.hostId !== employee.id);
        draft.awards.raises = draft.awards.raises.filter((r) => r.hostId !== employee.id);
        delete employee.contract!.ask;
        delete employee.contract!.ending;
        employee.contract!.held = true;
        addMessage(draft, 'warning', `${employee.name} holds you to their contract. You pay them until ${formatDate(employee.contract!.endsOn)} and they present nothing.`, undefined, 'staff');
        return;
      }
      const fine = breakFine(employee, draft.day);
      spend(draft, fine + employee.salary * SEVERANCE_MONTHS, 'severance');
      // A host fired within the contract may sue for the same again (0.24.0, #552).
      if (employee.role === 'host') maybeSued(draft, employee);
    }
    removeEmployee(draft, employeeId);
  });
}

/** Has a psychologist coach a host who is unsafe to work with (0.22.0, #259): it takes PSYCHOLOGY.coachDays, and the host stays on the air. */
export function coachHost(state: GameState, hostId: Id): ActionResult {
  return act(state, (draft) => {
    const host = draft.employees.find((e) => e.id === hostId);
    if (!host) return fail('That person doesn’t work here.');
    const desked = employeesWithDesk(draft);
    const blocked = coachBlocker(draft, host, desked);
    if (blocked) return fail(blocked);
    startCoaching(draft, host, desked);
  });
}

/** Calls a team to a meeting in the meeting room: happier for a month, less done today (see MEETINGS). */
export function callMeeting(state: GameState, team: TeamId): ActionResult {
  return act(state, (draft) => {
    const blocked = meetingBlocker(draft, team);
    if (blocked) return fail(blocked);
    holdMeeting(draft, team);
  });
}

/** Throws the yearly office party today in a canteen or an event hall (#615): everyone is happier and less bored for a while. */
export function throwParty(state: GameState, roomId: Id): ActionResult {
  return act(state, (draft) => {
    const blocked = partyBlocker(draft, roomId);
    if (blocked) return fail(blocked);
    holdParty(draft, roomId);
  });
}

/** Has a team meet every month by itself, as soon as it may and a meeting room is free, or stops it. */
export function setMonthlyMeeting(state: GameState, team: TeamId, monthly: boolean): ActionResult {
  return act(state, (draft) => {
    if (TEAMS[team].ledBy === null) return fail(`There are no meetings for ${TEAMS[team].inText}.`);
    draft.meetings[team] = { ...(draft.meetings[team] ?? NO_MEETING), monthly };
  });
}

/** A meeting that has not been held, with what a team may choose before it is. */
const NO_MEETING: Meeting = { on: null, lift: 0, monthly: false, minutes: true };

/** Chooses the meeting room a team meets in, or null for the largest free one (#602). A choice that is taken the day they meet falls back to the largest free room. */
export function setMeetingRoom(state: GameState, team: TeamId, roomId: Id | null): ActionResult {
  return act(state, (draft) => {
    if (TEAMS[team].ledBy === null) return fail(`There are no meetings for ${TEAMS[team].inText}.`);
    const wrong = roomChoiceBlocker(draft, roomId);
    if (wrong) return fail(wrong);
    draft.meetings[team] = withRoomChoice(draft.meetings[team] ?? NO_MEETING, roomId);
  });
}

/** As `setMeetingRoom`, for a channel's production team. */
export function setChannelMeetingRoom(state: GameState, channelId: Id, roomId: Id | null): ActionResult {
  return act(state, (draft) => {
    if (!draft.channels.some((c) => c.id === channelId)) return fail('That channel doesn’t exist.');
    const wrong = roomChoiceBlocker(draft, roomId);
    if (wrong) return fail(wrong);
    draft.channelMeetings[channelId] = withRoomChoice(draft.channelMeetings[channelId] ?? NO_MEETING, roomId);
  });
}

const roomChoiceBlocker = (state: GameState, roomId: Id | null): string | null =>
  roomId === null || meetingRooms(state).some((r) => r.roomId === roomId) ? null : 'That is not a meeting room with a table.';

function withRoomChoice(meeting: Meeting, roomId: Id | null): Meeting {
  const { roomChoice: _before, ...rest } = meeting;
  return roomId === null ? rest : { ...rest, roomChoice: roomId };
}

/** Has the leader of a team send the minutes of its meetings, or stops it (0.20.0, #151). */
export function setMeetingMinutes(state: GameState, team: TeamId, minutes: boolean): ActionResult {
  return act(state, (draft) => {
    if (TEAMS[team].ledBy === null) return fail(`There are no meetings for ${TEAMS[team].inText}.`);
    draft.meetings[team] = { ...(draft.meetings[team] ?? NO_MEETING), minutes };
  });
}

/** A channel manager calls the production staff of their channel to a meeting (0.17.0): as `callMeeting`. */
export function callChannelMeeting(state: GameState, channelId: Id): ActionResult {
  return act(state, (draft) => {
    const blocked = channelMeetingBlocker(draft, channelId);
    if (blocked) return fail(blocked);
    holdChannelMeeting(draft, channelId);
  });
}

/** Has a channel's production team meet every month by itself, as soon as it may and a meeting room is free, or stops it. */
export function setMonthlyChannelMeeting(state: GameState, channelId: Id, monthly: boolean): ActionResult {
  return act(state, (draft) => {
    if (!draft.channels.some((c) => c.id === channelId)) return fail('That channel doesn’t exist.');
    draft.channelMeetings[channelId] = { ...(draft.channelMeetings[channelId] ?? NO_MEETING), monthly };
  });
}

/** As `setMeetingMinutes`, for a channel's production team. */
export function setChannelMeetingMinutes(state: GameState, channelId: Id, minutes: boolean): ActionResult {
  return act(state, (draft) => {
    if (!draft.channels.some((c) => c.id === channelId)) return fail('That channel doesn’t exist.');
    draft.channelMeetings[channelId] = { ...(draft.channelMeetings[channelId] ?? NO_MEETING), minutes };
  });
}

/** Ends a strike at once by paying everyone on it a bonus (see STRIKES.bonusMonths). */
export function endStrike(state: GameState, team: TeamId): ActionResult {
  return act(state, (draft) => {
    const error = payStrikeBonus(draft, team);
    if (error) return fail(error);
  });
}

/**
 * Gives someone a workplace of their own: a workstation in an office, or for
 * a manager a manager's desk in a management office. Whoever had that place
 * goes back to taking what is free. With null the person does so themselves.
 */
export function assignDesk(state: GameState, employeeId: Id, furnitureId: Id | null): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee) return fail('That person doesn’t work here.');
    if (furnitureId === null) {
      employee.desk = null;
      return;
    }
    if (!needsDesk(employee.role)) return fail(`${employee.name} doesn’t work at a desk.`);
    const room = draft.rooms.find((r) => r.furniture.some((f) => f.id === furnitureId));
    const item = room?.furniture.find((f) => f.id === furnitureId);
    if (!room || !item || !isWorkplace(room, item)) return fail('That is no place to work at.');
    if (item.type !== deskOf(employee)) {
      const room = inText(ROOM_TYPE_NAMES[deskRoomOf(employee)]);
      return fail(`${employee.name} works at a ${inText(furnitureSpec(deskOf(employee)).name)}, in ${/^[aeiou]/.test(room) ? 'an' : 'a'} ${room}.`);
    }
    if (!worksIn(room, employee)) return fail(`This ${inText(ROOM_TYPE_NAMES[room.type!])} is for ${DEPARTMENT_NAMES[room.onlyDepartment!]} only.`);
    for (const other of draft.employees) if (other.desk === furnitureId) other.desk = null;
    employee.desk = furnitureId;
  });
}

/**
 * Gives the people of one job the workplaces of a room that are nobody's own
 * yet, as far as they go: so that a department has an office to itself. Those
 * who have a place of their own keep it.
 */
export function seatGroup(state: GameState, roomId: string, role: Role): ActionResult {
  return act(state, (draft) => {
    const room = findRoom(draft, roomId);
    if (!room) return fail('You don’t have this room.');
    if (!needsDesk(role)) return fail('They don’t work at a desk.');
    // A salesperson's desk goes by their job (0.21.0): the pieces of this room are for the people whose desk is of that kind.
    const mine = (item: { type: FurnitureType }) => draft.employees.some((e) => e.role === role && deskOf(e) === item.type);
    if (room.onlyDepartment && !draft.employees.some((e) => e.role === role && worksIn(room, e))) return fail(`This ${inText(ROOM_TYPE_NAMES[room.type!])} is for ${DEPARTMENT_NAMES[room.onlyDepartment]} only.`);
    const places = workplacesIn(room).filter((item) => mine(item) && !ownerOf(draft, item.id));
    if (places.length === 0) return fail(workplacesIn(room).some(mine) ? 'Every workplace in this room is somebody’s own already.' : 'There is no workplace for them in this room.');
    const kind = places[0]!.type;
    const people = draft.employees.filter((e) => e.role === role && deskOf(e) === kind && worksIn(room, e) && !ownDesk(draft, e)).sort((a, b) => a.hiredOn - b.hiredOn);
    if (people.length === 0) return fail('Everyone in that job has a place of their own already.');
    // The newest desks first, as when nobody chooses.
    places.sort((a, b) => b.tier - a.tier);
    people.slice(0, places.length).forEach((employee, n) => (employee.desk = places[n]!.id));
  });
}

/**
 * Seats the departments together (0.24.0, #515): everyone at a workstation who has no place of their own gets one,
 * each team in as few offices as there are places for. Places you gave yourself stay.
 */
export function seatTeams(state: GameState): ActionResult {
  return act(state, (draft) => {
    if (splitTeams(draft, employeesWithDesk(draft)).length === 0) return fail('Your teams sit together already.');
    const plan = seatingPlan(draft);
    if (plan.size === 0) return fail('There are no free workstations to move anyone to.');
    for (const e of draft.employees) {
      const desk = plan.get(e.id);
      if (desk) e.desk = desk;
    }
  });
}

/** Keeps a host a rival wants by paying them what the rival offered. */
export function matchPoachOffer(state: GameState, offerId: Id): ActionResult {
  return act(state, (draft) => {
    const offer = draft.poachOffers.find((o) => o.id === offerId);
    const host = offer && draft.employees.find((e) => e.id === offer.hostId);
    if (!offer || !host) return fail('That offer is no longer open.');
    host.salary = Math.max(host.salary, offer.salary);
    host.courtedOn = draft.day;
    draft.poachOffers = draft.poachOffers.filter((o) => o !== offer);
    addMessage(draft, 'good', `${host.name} stays, now on ${formatEuro(host.salary)} a month.`, undefined, undefined, 'staff');
  });
}

/** Lets a host go to the rival that made them an offer, without waiting for it to run out: they work out their notice and leave. */
export function declinePoachOffer(state: GameState, offerId: Id): ActionResult {
  return act(state, (draft) => {
    const offer = draft.poachOffers.find((o) => o.id === offerId);
    if (!offer) return fail('That offer is no longer open.');
    hostGivesNotice(draft, offer);
  });
}

/** Gives a host who won an award the salary they ask for. */
export function grantRaise(state: GameState, requestId: Id): ActionResult {
  return act(state, (draft) => {
    const request = draft.awards.raises.find((r) => r.id === requestId);
    const host = request && draft.employees.find((e) => e.id === request.hostId);
    if (!request || !host) return fail('That request is no longer open.');
    host.salary = Math.max(host.salary, request.salary);
    draft.awards.raises = draft.awards.raises.filter((r) => r !== request);
    addMessage(draft, 'good', `${host.name} is now on ${formatEuro(host.salary)} a month.`);
  });
}

/** Turns down a host who won an award and asks for more: they stay on their salary, and their morale drops. */
export function declineRaise(state: GameState, requestId: Id): ActionResult {
  return act(state, (draft) => {
    if (!draft.awards.raises.some((r) => r.id === requestId)) return fail('That request is no longer open.');
    refuseRaise(draft, requestId);
  });
}

/** Signs the host of a rival's show: a signing fee now and a premium salary. The rival's show suffers. */
export function poachHost(state: GameState, rivalChannelId: Id, slot: number): ActionResult {
  return act(state, (draft) => {
    const target = poachTargets(draft).find((t) => t.channel.id === rivalChannelId && t.slot === slot);
    if (!target) return fail('That host can’t be signed.');
    const wait = poachCooldown(draft);
    if (wait > 0) return fail(`Word gets around: wait ${wait} more day${wait === 1 ? '' : 's'} before approaching another rival host.`);
    if (draft.money < target.fee) return fail(`Not enough money (${formatEuro(target.fee)} signing fee).`);
    spend(draft, target.fee, 'severance');
    const { show, rival } = target;
    const hostName = show.hostName;
    const id = rivalHostEmployee(draft, show.hostName, show.hostFame, show.genre, target.skill, target.salary);
    draft.lastPoachDay = draft.day;
    addHeadline(draft, `${show.hostName} leaves ${rival.name} to join your channels.`);
    const rng = new Rng(draft.rngState);
    replaceRivalHost(show, rng);
    draft.rngState = rng.state;
    // Signed within their contract with the rival (0.24.0, #553): the rival may sue. Drawn from the new host's own stream.
    if (target.claim > 0 && lifeRng(draft, id, 'rival-sues').next() < LEGAL.contract.rivalSueChance) fileRivalCase(draft, rival, hostName, target.claim);
    return id;
  });
}

/**
 * Agrees to sign a rival's host when their contract with the rival ends (0.24.0, #553). You pay half the signing fee now, which cannot be
 * called off, and the pay is fixed today. They keep presenting for the rival until then. It counts as a signing for the cooldown.
 */
export function agreeRivalHost(state: GameState, rivalChannelId: Id, slot: number): ActionResult {
  return act(state, (draft) => {
    const target = poachTargets(draft).find((t) => t.channel.id === rivalChannelId && t.slot === slot);
    if (!target) return fail('That host can’t be signed.');
    const wait = poachCooldown(draft);
    if (wait > 0) return fail(`Word gets around: wait ${wait} more day${wait === 1 ? '' : 's'} before approaching another rival host.`);
    const fee = Math.round(target.fee * POACH.waitFeeShare);
    if (draft.money < fee) return fail(`Not enough money (${formatEuro(fee)} for the agreement).`);
    spend(draft, fee, 'severance');
    const { show, rival } = target;
    const id = newId(draft, 'ag');
    draft.agreedHosts.push({ id, name: show.hostName, fame: show.hostFame, genre: show.genre, skill: target.skill, salary: target.salary, rivalId: rival.id, rivalName: rival.name, on: target.endsOn });
    draft.lastPoachDay = draft.day;
    addMessage(draft, 'info', `${show.hostName} will join you on ${formatDate(target.endsOn)}, when their contract with ${rival.name} ends, on ${formatEuro(target.salary)} a month.`, undefined, 'staff');
    return id;
  });
}
