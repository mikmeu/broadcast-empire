// Department managers, effective skill and staff experience.

import { ADS, BRANDS, EXECUTIVE_COURSE, JOURNALISTS, MANAGER, SERVERS, TALENT, TRAINING, WORKSHOP, XP } from '../config/balance';
import { getGenre, type Beat } from '../config/genres';
import { unservedPcs } from './servers';
import { roomBoostAmount } from './boosts';
import { formatDate } from './calendar';
import { goingRate, salesJobFactor } from './grades';
import { leaveInvestigations } from './investigations';
import { clearItemsOf } from './merchClear';
import { employeesWithDesk, findRoom, isFurnished, needsDesk, type Desks } from './office';
import type { Rng } from './rng';
import { isAway, onStrike } from './teams';
import { officeOutput, ownsTech } from './tech';
import { featureOfRole, isUnlocked, lockedReason } from './unlocks';
import { workFactor } from './upkeep';
import { addMessage, type Department, type Employee, type GameState, type Id, type RentedRoom, type Role, type SalesJob } from './state';

/** The sales jobs, in the order of the Team tab (#791). */
const SALES_JOBS: readonly SalesJob[] = ['deals', 'brands', 'airtime', 'till', 'orders'];

/** Roles a department manager leads. HR (0.24.0, #511) and Facilities (0.25.0, #600) have no team: no skill boost, no meetings. */
const DEPARTMENT_ROLE: Record<Exclude<Department, 'hr' | 'facilities'>, Role> = { production: 'production', sales: 'sales', marketing: 'marketing', research: 'researcher' };

export const DEPARTMENT_NAMES: Record<Department, string> = {
  production: 'Production',
  sales: 'Sales',
  marketing: 'Marketing',
  research: 'R&D',
  hr: 'HR',
  facilities: 'Facilities',
};

/** The manager leading a department, if they have a desk. */
export function managerOf(state: GameState, department: Department, desked: Desks): Employee | undefined {
  return state.employees.find((e) => e.role === 'manager' && e.department === department && desked.has(e.id));
}

/**
 * Skill including the department manager's bonus (up to +20%, scaled by the
 * manager's skill, for the department's best `MANAGER.teamSize` members with a
 * desk), times the output of their workstation's tier.
 */
export function effectiveSkill(state: GameState, employee: Employee, desked: Desks): number {
  const desk = desked.get(employee.id);
  if (desk === undefined) return skillAtWork(employee);
  // A PC with no server works like an electric typewriter (0.25.0, #634).
  const tier = unservedPcs(state).has(desk.itemId) ? Math.min(desk.tier, SERVERS.unservedTier) : desk.tier;
  return managedSkill(state, employee, desked) * officeOutput(tier) * decorLift(state, employee, desk.roomId);
}

/** What the decor of their office adds to someone's work: a production calendar for production, a sales chart for sales (0.16.0); the 'skill' boosts for their job (1 = nothing). */
export function decorLift(state: GameState, employee: Employee, roomId: string): number {
  const room = findRoom(state, roomId);
  return 1 + (room ? roomBoostAmount(room, 'skill', (b) => b.role === employee.role) : 0);
}

/** The skill that does someone's work today: their own, or their stand-in's while they are away on a course, or the temp's while they are on leave or ill (0.20.0). */
export const skillAtWork = (person: { skill: number; trainingUntil?: number | null; away?: { temp: unknown } | null }) =>
  person.skill * (person.trainingUntil != null || person.away?.temp ? TRAINING.standIn : 1);

/** The jobs there are courses for, each with the head who arranges one: a host's channel manager, or the manager of the department. */
const TRAINED_BY: Partial<Record<Role, { head: string; department?: Department }>> = {
  host: { head: 'a channel manager' },
  production: { head: 'the head of Production', department: 'production' },
  sales: { head: 'the head of Sales', department: 'sales' },
  marketing: { head: 'the head of Marketing', department: 'marketing' },
  researcher: { head: 'the head of Research', department: 'research' },
  journalist: { head: 'the head of Production', department: 'production' },
  writer: { head: 'the head of Production', department: 'production' },
  editor: { head: 'the head of Production', department: 'production' },
};

/** The managers the executive course is for (0.25.0, #647). */
const EXECUTIVES: Role[] = ['manager', 'channelManager', 'talentManager'];

/** Whether someone is sent on the executive course, not a staff course. */
export const isExecutive = (employee: Pick<Employee, 'role'>) => EXECUTIVES.includes(employee.role);

/** Whether there are courses for a job at all. */
export const hasCourses = (role: Role) => TRAINED_BY[role] !== undefined || EXECUTIVES.includes(role);

/** A workshop where courses are given, with its talent manager and its seats (0.18.0). */
export interface Workshop {
  room: RentedRoom;
  teacher: Employee;
  seats: number;
  /** Who sits a course there now. */
  pupils: Employee[];
}

/**
 * The workshops that give courses today (0.18.0): those that have all they
 * need, with a talent manager at work at the trainer's desk.
 */
export function workshops(state: GameState, desked: Desks = employeesWithDesk(state)): Workshop[] {
  return state.rooms.flatMap((room) => {
    if (room.type !== 'workshop' || !isFurnished(room)) return [];
    const teacher = state.employees.find((e) => e.role === 'talentManager' && e.trainingUntil == null && desked.get(e.id)?.roomId === room.roomId);
    if (!teacher) return [];
    const seats = room.furniture.filter((f) => f.type === 'trainingSeat').length * WORKSHOP.seatsPerPiece;
    return [{ room, teacher, seats, pupils: state.employees.filter((e) => e.trainingUntil != null && e.courseIn === room.roomId) }];
  });
}

/** The workshop with a free seat where the next course is given, the emptiest first, or undefined: then a course is outside. */
export const inHouseCourse = (state: GameState): Workshop | undefined =>
  workshops(state)
    .filter((w) => w.pupils.length < w.seats)
    .sort((a, b) => b.seats - b.pupils.length - (a.seats - a.pupils.length))[0];

/** What a course for someone costs: the course and their stand-in, or in a workshop the stand-in alone. */
export const trainingCost = (state: GameState, employee: Employee) =>
  Math.round((employee.salary * (isExecutive(employee) ? EXECUTIVE_COURSE.salaryMonths : inHouseCourse(state) ? WORKSHOP.salaryMonths : TRAINING.salaryMonths)) / 100) * 100;

/** Why a host held to their contract (0.24.0, #551) can do nothing else, or null: paid until the last day, presenting nothing. */
export const heldBlocker = (employee: Pick<Employee, 'name' | 'contract'>): string | null =>
  employee.contract?.held ? `${employee.name} is held to their contract until ${formatDate(employee.contract.endsOn)}.` : null;

/**
 * Why someone can't be sent on a course today, or null if they can. In a
 * workshop with a free seat the talent manager arranges it (0.18.0); outside,
 * the head of the department does, for one of each job at a time.
 */
export function trainingBlocker(state: GameState, employee: Employee): string | null {
  const course = TRAINED_BY[employee.role];
  if (!course && !isExecutive(employee)) return 'There are no courses for this job.';
  const held = heldBlocker(employee);
  if (held) return held;
  if (employee.trainingUntil != null) return `${employee.name} is on a course already, until ${formatDate(employee.trainingUntil)}.`;
  if (!course) return executiveBlocker(state, employee);
  // The talent programme is a course of its own: no second one meanwhile (#143).
  if (employee.talentUntil != null) return `${employee.name} is in the talent programme until ${formatDate(employee.talentUntil)}.`;
  if (employee.skill >= XP.maxSkill) return `${employee.name} has nothing left to learn.`;
  const desked = employeesWithDesk(state);
  if (inHouseCourse(state)) return null;
  const full = workshops(state, desked).length > 0 ? 'Every training seat is taken. ' : '';
  // A head who is away on a course themselves arranges nothing meanwhile (0.25.0, #647).
  const head = course.department ? managerOf(state, course.department, desked) : state.employees.find((e) => e.role === 'channelManager' && desked.has(e.id));
  if (head?.trainingUntil != null) return `${full}${head.name}, ${course.head}, is on a course until ${formatDate(head.trainingUntil)}: a course outside waits for them.`;
  if (!head) return `${full}A course outside is arranged by ${course.head}, at a desk: hire one first, or a talent manager for a workshop.`;
  const away = state.employees.find((e) => e.role === employee.role && e.trainingUntil != null && e.courseIn == null);
  if (away) return `${full}${away.name} is on a course outside until ${formatDate(away.trainingUntil!)}: one at a time.`;
  return null;
}

/**
 * Why a manager can't go on the executive course today, or null (0.25.0, #647): nobody arranges it but you, it takes no workshop seat, one
 * manager is away at a time, each goes once a year, and only below EXECUTIVE_COURSE.maxSkill.
 */
function executiveBlocker(state: GameState, employee: Employee): string | null {
  if (employee.leaving) return `${employee.name} is leaving.`;
  if (employee.talentUntil != null) return `${employee.name} is in the talent programme until ${formatDate(employee.talentUntil)}.`;
  if (employee.skill >= EXECUTIVE_COURSE.maxSkill) return `${employee.name} has outgrown the executive course.`;
  if (employee.executiveOn != null && state.day < employee.executiveOn + EXECUTIVE_COURSE.everyDays) {
    return `${employee.name} went on the executive course on ${formatDate(employee.executiveOn)}: once a year.`;
  }
  const away = state.employees.find((e) => isExecutive(e) && e.trainingUntil != null);
  if (away) return `${away.name} is on the executive course until ${formatDate(away.trainingUntil!)}: one at a time.`;
  return null;
}

/** The department someone can be made head of, by their job (0.17.0): engineers are on the production team, so Production. */
const PROMOTED_TO: Partial<Record<Role, Department>> = {
  production: 'production',
  journalist: 'production',
  writer: 'production',
  editor: 'production',
  engineer: 'production',
  scheduler: 'production',
  sales: 'sales',
  marketing: 'marketing',
  researcher: 'research',
};

/** The department someone in this job can be made head of, or null. */
export const promotionDepartment = (role: Role): Department | null => PROMOTED_TO[role] ?? null;

/** Why someone can't be made head of their department today, or null if they can (0.17.0). */
export function promotionBlocker(state: GameState, employee: Employee): string | null {
  const department = promotionDepartment(employee.role);
  if (!department) return 'Only production, sales, marketing and R&D staff can be made head of a department.';
  const locked = featureOfRole('manager', department);
  if (locked && !isUnlocked(state, locked)) return lockedReason(locked);
  if (state.employees.some((e) => e.role === 'manager' && e.department === department)) return `You already have a ${DEPARTMENT_NAMES[department].toLowerCase()} manager.`;
  const held = heldBlocker(employee);
  if (held) return held;
  if (employee.trainingUntil != null) return `${employee.name} is on a course until ${formatDate(employee.trainingUntil)}.`;
  if (onStrike(state, employee)) return `${employee.name} is on strike.`;
  if (employee.leaving) return `${employee.name} is leaving.`;
  return null;
}

/** What the talent programme costs for a host: months of their salary. */
export const talentCost = (employee: Employee) => Math.round((employee.salary * TALENT.salaryMonths) / 100) * 100;

/** Why a host can't go into the talent programme today, or null if they can (0.14.0). */
export function talentBlocker(state: GameState, employee: Employee): string | null {
  if (employee.role !== 'host') return 'The talent programme is for hosts.';
  const held = heldBlocker(employee);
  if (held) return held;
  if (employee.talentUntil != null) return `${employee.name} is in the talent programme already, until ${formatDate(employee.talentUntil)}.`;
  if (employee.skill > TALENT.maxSkill) return `The talent programme is for hosts of skill ${TALENT.maxSkill} or less; ${employee.name} has ${employee.skill}.`;
  if (employee.trainingUntil != null) return `${employee.name} is on a course until ${formatDate(employee.trainingUntil)}.`;
  if (employee.leaving) return `${employee.name} is leaving.`;
  const show = state.shows.find((s) => s.hostId === employee.id);
  if (show) return `${employee.name} presents “${show.name}”: give the show another host first.`;
  // A talent manager at the trainer's desk of a workshop arranges it (0.18.0); a channel manager did before.
  if (workshops(state).length === 0) return 'The talent programme is arranged by a talent manager, at a trainer’s desk in a workshop that has all it needs: build one and hire one first.';
  const away = state.employees.find((e) => e.talentUntil != null);
  if (away) return `${away.name} is in the talent programme until ${formatDate(away.talentUntil!)}: one at a time.`;
  return null;
}

/** Brings back whoever's course ends today: better at their job, and paid for it. */
export function finishTraining(draft: GameState, rng: Rng): void {
  for (const e of draft.employees) {
    // The day that is ending is the last one away: tomorrow they are back at work.
    if (e.trainingUntil == null || e.trainingUntil > draft.day + 1) continue;
    e.trainingUntil = null;
    e.courseIn = null;
    // A manager's gain is flat and draws no random number, so seeded games keep theirs (0.25.0, #647).
    e.skill = Math.min(XP.maxSkill, e.skill + (isExecutive(e) ? EXECUTIVE_COURSE.skillGain : rng.int(TRAINING.skillGain.min, TRAINING.skillGain.max)));
    const oldSalary = e.salary;
    e.salary = Math.max(e.salary, goingRate(e, draft));
    const raise = e.salary > oldSalary ? ` Their salary goes up to €${e.salary.toLocaleString('en-IE')}.` : '';
    addMessage(draft, 'good', `${e.name} is back from the course, with skill ${e.skill}.${raise}`, undefined, undefined, 'staff');
  }
  for (const e of draft.employees) {
    if (e.talentUntil == null || e.talentUntil > draft.day + 1) continue;
    e.talentUntil = null;
    e.skill = Math.min(XP.maxSkill, e.skill + rng.int(TALENT.skillGain.min, TALENT.skillGain.max));
    const oldSalary = e.salary;
    e.salary = Math.max(e.salary, goingRate(e, draft));
    const raise = e.salary > oldSalary ? ` Their salary goes up to €${e.salary.toLocaleString('en-IE')}.` : '';
    addMessage(draft, 'good', `${e.name} is through the talent programme, with skill ${e.skill}, and ready to present a show.${raise}`, undefined, 'staff');
  }
}

function managedSkill(state: GameState, employee: Employee, desked: Desks): number {
  const department = (Object.keys(DEPARTMENT_ROLE) as Exclude<Department, 'hr' | 'facilities'>[]).find((d) => DEPARTMENT_ROLE[d] === employee.role);
  const manager = department && managerOf(state, department, desked);
  if (!manager) return skillAtWork(employee);
  const team = state.employees
    .filter((e) => e.role === employee.role && desked.has(e.id))
    .sort((a, b) => b.skill - a.skill)
    .slice(0, MANAGER.teamSize);
  if (!team.some((e) => e.id === employee.id)) return skillAtWork(employee);
  return Math.min(100, skillAtWork(employee) * (1 + (MANAGER.maxBonus * manager.skill) / 100));
}

/**
 * Sum of effective skill / 100 over a department's staff with a desk (research:
 * points per day), less what a dirty office and low morale cost them.
 */
export function departmentPower(state: GameState, role: 'sales' | 'marketing' | 'researcher', desked: Desks, counts: (e: Employee) => boolean = () => true): number {
  return state.employees
    .filter((e) => e.role === role && desked.has(e.id) && counts(e))
    .reduce((sum, e) => sum + (effectiveSkill(state, e, desked) / 100) * workFactor(state, e, desked), 0);
}

/** Whether a salesperson works on deals (0.21.0, #360): a missing job counts as deals. */
export const onDeals = (e: Employee) => e.role === 'sales' && (e.salesJob ?? 'deals') === 'deals';

/** Whether a salesperson works on brands. */
export const onBrands = (e: Employee) => e.role === 'sales' && e.salesJob === 'brands';

/** Whether a salesperson sells the ad minutes nobody bought (0.21.0, #363). */
export const onAirtime = (e: Employee) => e.role === 'sales' && e.salesJob === 'airtime';

/** Whether a salesperson works the till of a gift shop (0.21.0, #362). */
export const onTill = (e: Employee) => e.role === 'sales' && e.salesJob === 'till';

/** Whether a salesperson packs the orders in a storage room (0.21.0, #362). */
export const onOrders = (e: Employee) => e.role === 'sales' && e.salesJob === 'orders';

/** The sales jobs the Team tab offers (#791), in its order: till once the gift shop is open, orders once phone lines are researched. A job someone already holds always shows. The rules do not refuse a locked job. */
export function salesJobsOpen(state: GameState, held: readonly (SalesJob | undefined)[] = []): SalesJob[] {
  return SALES_JOBS.filter((job) => held.includes(job) || (job === 'till' ? isUnlocked(state, 'merchandise') : job === 'orders' ? ownsTech(state, 'phoneIns') : true));
}

/** A salesperson's grade, "Working at 62": effective skill × how well they work today, rounded. Without a desk, 0. */
export function salesGrade(state: GameState, employee: Employee, desked: Desks): number {
  if (!desked.has(employee.id)) return 0;
  return Math.round(effectiveSkill(state, employee, desked) * workFactor(state, employee, desked) * salesJobFactor(employee));
}

/** How many brands a grade can work on (see BRANDS). */
export const brandLimit = (grade: number) => BRANDS.bands.reduce((limit, band) => (grade >= band.from ? Math.max(limit, band.brands) : limit), BRANDS.base);

/** As `departmentPower` for sales, counting only the people on deals: the offers they bring. */
export function dealsPower(state: GameState, desked: Desks): number {
  return state.employees
    .filter((e) => onDeals(e) && desked.has(e.id))
    .reduce((sum, e) => sum + (effectiveSkill(state, e, desked) / 100) * workFactor(state, e, desked) * salesJobFactor(e), 0);
}

/**
 * The minutes an hour that salespeople on airtime add to advertisers' demand on each channel, by the channel's id (0.21.0, #363).
 * Each at a desk looks after ADS.sellers.channelsEach channels, the best grade taking the channels with the most listeners yesterday;
 * every slot of such a channel gets ADS.sellers.minutes at a grade of 100.
 */
export function airtimeChannels(state: GameState, desked: Desks): Map<Id, { sellerId: Id; minutes: number }> {
  const listened = new Map<Id, number>();
  for (const day of (state.lastDay?.channels ?? []).filter((c) => c.isPlayer)) listened.set(day.channelId, day.slots.reduce((sum, slot) => sum + slot.listeners, 0));
  const channels = [...state.channels].sort((a, b) => (listened.get(b.id) ?? 0) - (listened.get(a.id) ?? 0));
  const sellers = state.employees
    .filter((e) => onAirtime(e) && desked.has(e.id))
    .map((e) => ({ seller: e, grade: salesGrade(state, e, desked) }))
    .sort((a, b) => b.grade - a.grade);
  const sold = new Map<Id, { sellerId: Id; minutes: number }>();
  channels.slice(0, sellers.length * ADS.sellers.channelsEach).forEach((channel, i) => {
    const { seller, grade } = sellers[Math.floor(i / ADS.sellers.channelsEach)]!;
    sold.set(channel.id, { sellerId: seller.id, minutes: (ADS.sellers.minutes * Math.min(100, grade)) / 100 });
  });
  return sold;
}

/** Takes someone off the payroll and out of every show, channel and campaign they worked on. */
export function removeEmployee(draft: GameState, employeeId: Id): void {
  const leaving = draft.employees.find((e) => e.id === employeeId);
  if (leaving) clearItemsOf(draft, employeeId, `the shirts of ${leaving.name}`);
  unassign(draft, employeeId);
  draft.employees = draft.employees.filter((e) => e.id !== employeeId);
  draft.poachOffers = draft.poachOffers.filter((o) => o.hostId !== employeeId);
  draft.awards.raises = draft.awards.raises.filter((r) => r.hostId !== employeeId);
  // Whoever a recruiter found in their place goes with the next month's pool (0.17.0).
  for (const candidate of draft.candidates) if (candidate.foundFor === employeeId) candidate.foundFor = null;
}

/** Takes someone out of every show, channel and campaign they work on; their campaign ends (shared by firing and promotion, 0.17.0). */
export function unassign(draft: GameState, employeeId: Id): void {
  // Nobody who leaves or is promoted stays anyone's back-up, and they have none of their own (0.21.0, #352).
  for (const e of draft.employees) if (e.backupId === employeeId || e.id === employeeId) e.backupId = null;
  for (const show of draft.shows) {
    if (show.hostId === employeeId) show.hostId = null;
    show.staffIds = show.staffIds.filter((id) => id !== employeeId);
    show.writerIds = show.writerIds.filter((id) => id !== employeeId);
    show.editorIds = show.editorIds.filter((id) => id !== employeeId);
    if (show.jury) show.jury = show.jury.filter((id) => id !== employeeId);
  }
  for (const channel of draft.channels) {
    if (channel.managerId === employeeId) channel.managerId = null;
    if (channel.engineerId === employeeId) channel.engineerId = null;
  }
  // A medior who leaves is off the investigation; a lead who leaves ends it (0.25.0, #703).
  leaveInvestigations(draft, employeeId);
  const leaver = draft.employees.find((e) => e.id === employeeId);
  if (leaver) leaver.task = null;
  // A dressing room set for someone who leaves or is promoted is for everyone again (0.25.0, #672).
  for (const room of draft.rooms) if (room.hostId === employeeId) delete room.hostId;
  // A marketer who leaves a team goes on without them; a campaign with nobody left ends (0.24.0, #566).
  for (const campaign of draft.campaigns) {
    if (!campaign.team.includes(employeeId)) continue;
    campaign.team = campaign.team.filter((id) => id !== employeeId);
    if (campaign.team.length === 0) draft.campaignHistory.push({ targetId: campaign.targetId, medium: campaign.medium, endDay: draft.day });
  }
  draft.campaigns = draft.campaigns.filter((c) => c.team.length > 0);
  // A marketer who leaves the team of a planned event empties their place; a free marketer of the grade takes it in the next tick (#568).
  for (const event of draft.ownEvents) {
    if (event.status !== 'planned' || !event.team) continue;
    for (const place of ['senior', 'medior', 'junior'] as const) {
      if (event.team[place] !== employeeId) continue;
      event.team[place] = null;
      const name = draft.employees.find((e) => e.id === employeeId)?.name ?? 'A marketer';
      addMessage(draft, 'warning', `${name} has left the team of “${event.name}”. A free ${place} marketer takes the place, or the event is called off on its day.`, undefined, 'marketing');
    }
  }
  const seller = draft.employees.find((e) => e.id === employeeId);
  if (seller?.brands?.length) addMessage(draft, 'warning', `${seller.name} no longer works on ${seller.brands.join(', ')}. Nobody does until a salesperson on brands takes over.`, undefined, 'sales');
  if (seller) {
    delete seller.salesJob;
    delete seller.brands;
  }
  for (const channel of draft.channels) {
    if (channel.social?.marketerId !== employeeId) continue;
    channel.social.marketerId = null;
    addMessage(draft, 'warning', `${channel.name}’s social media account has no marketer now, and its following will fade until a free marketer with a desk takes it over.`, undefined, 'marketing');
  }
}

export const xpForNextLevel = (level: number) => XP.perLevel * level;

/**
 * Everyone who worked today earns XP: desk workers with a desk, hosts whose
 * show aired, and support staff. A level-up adds skill and raises the salary to match.
 */
/**
 * Journalists' days on a beat (0.25.0, #702). A journalist who works today (the rule of `gainExperience`) gets a day for each beat that has one of
 * their shows on the air: two news shows are one news day. A junior gets `JOURNALISTS.experience.mentorFactor` days when a show of that beat has a
 * medior or senior of the beat on it who works today too. No random numbers.
 */
export function gainBeatExperience(draft: GameState, desked: Desks, aired: ReadonlyMap<Id, number>): void {
  const works = (e: Employee) => e.trainingUntil == null && !isAway(draft, e) && desked.has(e.id);
  const { mentorFactor } = JOURNALISTS.experience;
  const onAir = draft.shows.filter((s) => (aired.get(s.id) ?? 0) > 0 && getGenre(s.genre).beat !== undefined);
  for (const e of draft.employees) {
    if (e.role !== 'journalist' || !works(e)) continue;
    const days = new Map<Beat, number>();
    for (const show of onAir) {
      if (!show.staffIds.includes(e.id)) continue;
      const beat = getGenre(show.genre).beat!;
      const mentored =
        e.seniority === 'junior' &&
        show.staffIds.some((id) => {
          const m = draft.employees.find((x) => x.id === id);
          return m !== undefined && m.role === 'journalist' && m.seniority !== 'junior' && m.beat === beat && works(m);
        });
      days.set(beat, Math.max(days.get(beat) ?? 0, mentored ? mentorFactor : 1));
    }
    if (days.size === 0) continue;
    e.beatXp ??= {};
    for (const [beat, n] of days) e.beatXp[beat] = (e.beatXp[beat] ?? 0) + n;
  }
}

export function gainExperience(draft: GameState, rng: Rng, desked: Desks, hostsOnAir: ReadonlySet<Id>): void {
  for (const e of draft.employees) {
    // Whoever is away on a course learns there: the days of the stand-in are not theirs.
    // Nor does whoever is on leave or ill: a temp does the work, and learns nothing that stays.
    const worked = e.trainingUntil == null && !isAway(draft, e) && (e.role === 'host' ? hostsOnAir.has(e.id) : !needsDesk(e.role) || desked.has(e.id));
    if (!worked) continue;
    e.xp += XP.perDay;
    if (e.xp < xpForNextLevel(e.level)) continue;

    e.xp -= xpForNextLevel(e.level);
    e.level += 1;
    const gain = rng.int(XP.skillGain.min, XP.skillGain.max);
    e.skill = Math.min(XP.maxSkill, e.skill + gain);
    const oldSalary = e.salary;
    e.salary = Math.max(Math.round((e.salary * (1 + XP.raisePerLevel)) / 50) * 50, goingRate(e, draft));
    // No e-mail of its own: the monthly report tells it (settleMonth).
    draft.levelUps.count += 1;
    draft.levelUps.raise += e.salary - oldSalary;
    draft.levelUps.name = e.name;
  }
}
