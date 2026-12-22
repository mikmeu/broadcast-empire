// The life of your people (0.20.0, #174): their age, parental leave, sickness, retirement and death. See LIFE in
// config/balance.ts. All of it is drawn from random numbers of its own, made of the game's seed, the day and the
// person, so that the game's main stream does not move and seeded games stay what they were.

import { BOREOUT, DAYS_PER_YEAR, LIFE, MORALE, START_YEAR, STRIKES } from '../config/balance';
import { boreOutShare } from './boredom';
import { formatDate, toCalendarDate } from './calendar';
import { isWoman } from './names';
import { Rng } from './rng';
import { backupBlocker, standInFor, tireBackups } from './backup';
import { removeEmployee } from './staff';
import { addHeadline, addMessage, type Employee, type FlexWorker, type GameState, type Person, type Role, type StaffLogEntry } from './state';
import { TEAMS, isAway } from './teams';

/** A stream of random numbers for one person on one day, apart from the game's own. `what` tells draws apart. */
export function lifeRng(state: Pick<GameState, 'seed' | 'day'>, id: string, what = ''): Rng {
  let hash = 2166136261;
  for (const c of `${state.seed}|${state.day}|${id}|${what}`) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  const rng = new Rng(hash);
  rng.next();
  return rng;
}

/** Someone's age in whole years today, or null for a person who has no birthday (a test person). */
export function ageOf(state: Pick<GameState, 'day'>, person: Pick<Person, 'bornOn'>): number | null {
  return person.bornOn === undefined ? null : Math.floor((state.day - person.bornOn) / DAYS_PER_YEAR);
}

/** The day someone retires: their 65th birthday. */
export const retiresOn = (bornOn: number) => Math.ceil(bornOn + LIFE.retireAt * DAYS_PER_YEAR);

/**
 * The birthday of someone new, drawn from a hash of their id (not the game's stream). In the first
 * `LIFE.youngYears` years of the game everyone is `startAges`; later, up to `laterMaxAge`, most of them young.
 * A role with a `LIFE.minAge` (a manager, 0.25.1, #749) is never younger: a younger draw is raised to it with a spread.
 */
export function birthFor(state: Pick<GameState, 'seed' | 'day'>, id: string, role?: Role): number {
  const rng = lifeRng(state, id, 'born');
  const { min, max } = LIFE.startAges;
  const young = toCalendarDate(state.day).year - START_YEAR < LIFE.youngYears;
  let age = young ? rng.int(min, max) : min + Math.floor(rng.next() ** 3 * (LIFE.laterMaxAge - min + 1));
  const floor = role ? LIFE.minAge[role] : undefined;
  if (floor !== undefined && age < floor) age = Math.min(LIFE.laterMaxAge, floor + rng.int(0, LIFE.minAgeSpread));
  return state.day - Math.floor(age * DAYS_PER_YEAR) - rng.int(0, 364);
}

/** A birthday for a given age in years (a rival's host who signs with you): the age is drawn from the id between `min` and `max`. */
export function birthAt(state: Pick<GameState, 'seed' | 'day'>, id: string, min: number, max: number): number {
  const rng = lifeRng(state, id, 'born');
  return state.day - Math.floor(rng.int(min, max) * DAYS_PER_YEAR) - rng.int(0, 364);
}

/** What the agency charges a month for a temp for this person (see LIFE.temp). */
export const tempPrice = (employee: Pick<Employee, 'salary'>) => Math.round((employee.salary * LIFE.temp.agency) / 50) * 50;

/** Why a temp can't be taken on for someone today, or null if one can. */
export function tempBlocker(state: GameState, employee: Employee): string | null {
  if (!isAway(state, employee)) return employee.away ? `${employee.name} is not away yet: ${formatDate(employee.away.from)}.` : `${employee.name} is at work.`;
  if (employee.away!.temp) return `${employee.away!.temp.name} stands in for ${employee.name} already.`;
  return null;
}

/** The jobs whose absence stops a show or an office: these hear of it with a pop-up. */
const matters = (role: Role) => role === 'channelManager' || TEAMS.hosts.roles.includes(role) || TEAMS.production.roles.includes(role);

const firstName = (name: string) => name.split(' ')[0] ?? name;

/** How much more often someone falls ill at this morale: 1 at the neutral level, up to LIFE.sick.lowMorale at a strike's. */
export function sicknessFactor(morale: number, bored = 0): number {
  const share = Math.min(1, Math.max(0, (MORALE.neutral - morale) / (MORALE.neutral - STRIKES.below)));
  // Bore-out (0.24.0, #561): up to BOREOUT.sick times as often at full boredom (`bored` is 0 to 1), on top of low morale's.
  return (1 + (LIFE.sick.lowMorale - 1) * share) * (1 + (BOREOUT.sick - 1) * bored);
}

/** The daily chance that someone of this age, morale and boredom (0 to 1) falls ill. */
export const sickChance = (age: number, morale: number, bored = 0) =>
  ((LIFE.sick.perYear * sicknessFactor(morale, bored) * (age >= LIFE.sick.olderFrom ? LIFE.sick.older : 1)) / DAYS_PER_YEAR);

/** The daily chance that someone of this age dies. */
export function deathChance(age: number): number {
  const bracket = [...LIFE.death].reverse().find((b) => age >= b.from) ?? LIFE.death[0]!;
  return bracket.perYear / DAYS_PER_YEAR;
}

/** The daily chance that someone of this age announces a leave, so that they have LIFE.leave.children over the years. */
export const leaveChance = (age: number) => (age >= LIFE.leave.from && age < LIFE.leave.to ? LIFE.leave.children / ((LIFE.leave.to - LIFE.leave.from) * DAYS_PER_YEAR) : 0);

/** Whether someone is one of the people who never fall ill (LIFE.sick.robust, 0.25.0, #599): chosen once, from a hash of their id. */
export const isRobust = (state: Pick<GameState, 'seed'>, id: string) => lifeRng({ seed: state.seed, day: 0 }, id, 'robust').next() < LIFE.sick.robust;

/** Why someone fell ill: the biggest of low morale (from LIFE.sick.causeFrom), boredom and age, or undefined when none raised the chance. No random draw. */
export function illnessCause(state: GameState, e: Employee, age: number): StaffLogEntry['cause'] {
  const factors: [NonNullable<StaffLogEntry['cause']>, number][] = [
    ['morale', sicknessFactor(e.morale) >= LIFE.sick.causeFrom ? sicknessFactor(e.morale) : 1],
    ['bored', 1 + (BOREOUT.sick - 1) * boreOutShare(state, e)],
    ['age', age >= LIFE.sick.olderFrom ? LIFE.sick.older : 1],
  ];
  let best: (typeof factors)[number] | undefined;
  for (const f of factors) if (f[1] > 1 && (!best || f[1] > best[1])) best = f;
  return best?.[0];
}

/** Keeps a piece of staff news for the head of HR's report on the 1st (0.25.0, #599). */
export function logStaff(draft: GameState, entry: Omit<StaffLogEntry, 'day'>): void {
  draft.staffLog.push({ day: draft.day, ...entry });
}

/**
 * Daily, once the day has turned: people come back, retire, die, fall ill and go on leave. With `digest` (a head of HR works for you today,
 * 0.25.0, #599) the news of illness, leave and stand-ins goes to the staff log instead of the mailbox; see warnUncovered for what still comes at once.
 */
export function lifeEvents(draft: GameState, digest = false): void {
  const hostsWithBackup: Employee[] = [];
  // Without a head of HR: the e-mail of each illness, to lose its pop-up when a flex worker covers the person.
  const told = new Map<string, number>();
  for (const e of [...draft.employees]) {
    const age = ageOf(draft, e);
    if (age === null) continue;
    const important = matters(e.role);
    const rng = lifeRng(draft, e.id);

    if (e.away && draft.day >= e.away.until) {
      e.away = null;
      if (digest) logStaff(draft, { kind: 'back', name: e.name, role: e.role });
      else if (important) addMessage(draft, 'good', `${e.name} is back at work.`, undefined, undefined, 'staff', 'staffNews');
    }

    const retireOn = retiresOn(e.bornOn!);
    if (draft.day >= retireOn) {
      retire(draft, e);
      continue;
    }
    if (draft.day === retireOn - LIFE.retireNotice) {
      addMessage(draft, 'warning', `${e.name} retires on ${formatDate(retireOn)}, at ${LIFE.retireAt}. Find someone for their work before then.`, undefined, 'staff', undefined, 'staffNews');
    }

    if (rng.next() < deathChance(age)) {
      die(draft, e, age);
      continue;
    }

    // The day a back-up's cover runs out: the host is still ill, and the show goes to reruns unless you hire a temp.
    if (e.away?.reason === 'sick' && e.backupId && !e.away.temp && draft.day - e.away.from === LIFE.backup.maxDays && draft.day < e.away.until) {
      if (digest) logStaff(draft, { kind: 'backupOver', name: e.name, role: e.role, until: e.away.until });
      else addMessage(draft, 'warning', `${e.name} is still ill until ${formatDate(e.away.until - 1)}. Their back-up can only stand in for ${LIFE.backup.maxDays} days, and that is over. Take on a temp, or hire someone else.`, undefined, 'staff', undefined, 'staffNews');
    }
    if (e.away) continue;
    // All three are drawn together, so that one's outcome does not move the others.
    const ill = rng.next();
    const expecting = rng.next();
    const spell = rng.next();
    if (ill < sickChance(age, e.morale, boreOutShare(draft, e)) && !isRobust(draft, e.id)) {
      fallIll(draft, e, spell, rng, important, hostsWithBackup, digest, age, told);
    } else if (expecting < leaveChance(age)) goOnLeave(draft, e, important, digest);
  }
  assignFlex(draft, digest);
  // A flex worker who covers someone the same day: the e-mail stays, the pop-up does not (#599).
  for (const [id, messageId] of told) {
    const covered = draft.employees.find((x) => x.id === id)?.away?.temp?.flexId !== undefined;
    const message = draft.messages.find((m) => m.id === messageId);
    if (covered && message) delete message.about;
  }
  // The hosts with a back-up are told once all of the day's illnesses are known, so that the message can say who stands in.
  for (const e of hostsWithBackup) tellOfIllness(draft, e, digest);
  tireBackups(draft);
}

/**
 * The end of the day, with a head of HR (0.25.0, #599): whoever in a job that stops a show or an office fell ill today and nobody covers
 * (no temp, no flex worker, no back-up) is still told at once. Run after runAutomation, so a temp the HR manager took on counts.
 */
export function warnUncovered(draft: GameState): void {
  for (const e of draft.employees) {
    if (e.away?.reason !== 'sick' || e.away.from !== draft.day || e.away.temp || !matters(e.role)) continue;
    if (e.role === 'host' && standInFor(draft, e)) continue;
    addMessage(draft, 'warning', `${e.name} is ill until ${formatDate(e.away.until - 1)}. They are paid; nobody does their work meanwhile. ${whatNext(draft, e.role)}`, undefined, 'staff', undefined, 'staffNews');
  }
}

/** The message of an ill host who has a back-up: who stands in, or why nobody can. With `digest` the stand-in goes to the staff log, and nobody to stand in is left to warnUncovered. */
export function tellOfIllness(draft: GameState, e: Employee, digest = false): void {
  const until = formatDate(e.away!.until - 1);
  const backup = standInFor(draft, e);
  if (digest) {
    if (backup) logStaff(draft, { kind: 'standIn', name: e.name, role: e.role, by: backup.name });
    return;
  }
  const hosts = draft.shows.some((s) => s.hostId === e.id);
  let text: string;
  if (backup) text = `${e.name} is ill until ${until}. They are paid. Their back-up ${backup.name} presents their shows as well as their own, for up to ${LIFE.backup.maxDays} days.`;
  else {
    const named = draft.employees.find((x) => x.id === e.backupId);
    const why = hosts ? (backupBlocker(draft, e) ?? `${named?.name} stands in for another host`) : null;
    const reason = why ? ` Their back-up cannot stand in: ${why}.` : '';
    text = `${e.name} is ill until ${until}. They are paid; nobody does their work meanwhile.${reason} ${whatNext(draft, e.role)}`;
  }
  addMessage(draft, 'warning', text, undefined, 'staff', undefined, 'staffNews');
}

/** The flex workers who stand in for nobody today. */
export function freeFlexWorkers(state: Pick<GameState, 'flexWorkers' | 'employees'>) {
  const busy = new Set(state.employees.flatMap((e) => e.away?.temp?.flexId ?? []));
  return state.flexWorkers.filter((f) => !busy.has(f.id));
}

/** Whether a flex worker may stand in for this role. */
export const flexCovers = (role: Role) => !LIFE.flex.notFor.includes(role);

/** Whether a flex worker's standing choice (0.23.1, #499) lets them stand in for this role by themselves. */
export const flexSuits = (flex: Pick<FlexWorker, 'focus'>, role: Role) =>
  flexCovers(role) && (!flex.focus || (flex.focus === 'channelManager' ? role === 'channelManager' : TEAMS.production.roles.includes(role)));

/** Why a flex worker cannot be put on this person by hand, or null (0.23.1, #499). The standing choice does not count: a choice you make today beats it. */
export function flexBlocker(state: GameState, employee: Employee): string | null {
  if (!isAway(state, employee)) return `${employee.name} is not away today.`;
  if (!flexCovers(employee.role)) return 'A flex worker does not stand in for a host.';
  return null;
}

/** Who a flex worker covers first: channel managers, then production, then the rest by highest salary. */
const flexRank = (e: Employee) => (e.role === 'channelManager' ? 0 : TEAMS.production.roles.includes(e.role) ? 1 : 2);

/**
 * Daily (0.20.2, #265): a free flex worker stands in for the next person who is away with nobody (see LIFE.flex). With nobody
 * left uncovered, a free flex worker takes the place of the dearest agency temp, and that temp goes. Hosts are left out.
 */
export function assignFlex(draft: GameState, digest = false): void {
  const free = freeFlexWorkers(draft);
  if (free.length === 0) return;
  const away = draft.employees.filter((e) => isAway(draft, e) && flexCovers(e.role));
  const byPay = (a: Employee, b: Employee) => b.salary - a.salary;
  const uncovered = away.filter((e) => !e.away!.temp && !e.away!.noFlex).sort((a, b) => flexRank(a) - flexRank(b) || byPay(a, b));
  const agency = away.filter((e) => e.away!.temp && e.away!.temp.flexId === undefined && !e.away!.noFlex).sort((a, b) => b.away!.temp!.salary - a.away!.temp!.salary);
  // The first free flex worker whose standing choice fits the person.
  const next = (e: Employee) => {
    const at = free.findIndex((f) => flexSuits(f, e.role));
    return at < 0 ? undefined : free.splice(at, 1)[0];
  };
  for (const e of uncovered) {
    const flex = next(e);
    if (!flex) continue;
    e.away!.temp = { name: flex.name, salary: 0, flexId: flex.id };
    if (digest) logStaff(draft, { kind: 'standIn', name: e.name, role: e.role, by: flex.name });
    else if (matters(e.role)) addMessage(draft, 'info', `${flex.name}, your flex worker, stands in for ${e.name}.`, undefined, undefined, undefined, 'staffNews');
  }
  for (const e of agency) {
    const flex = next(e);
    if (!flex) continue;
    const was = e.away!.temp!.name;
    e.away!.temp = { name: flex.name, salary: 0, flexId: flex.id };
    if (digest) logStaff(draft, { kind: 'standIn', name: e.name, role: e.role, by: flex.name });
    else addMessage(draft, 'info', `${flex.name}, your flex worker, takes over from the agency temp ${was} for ${e.name}. The agency stops charging you.`, undefined, undefined, undefined, 'staffNews');
  }
}

/** What the message of an absence says to do about it: a flex worker is on the way, or take on a temp. */
const whatNext = (state: Pick<GameState, 'flexWorkers'>, role: Role) =>
  state.flexWorkers.length > 0 && flexCovers(role) ? 'A flex worker stands in if one is free; if not, take on a temp, or hire someone else.' : 'Take on a temp, or hire someone else.';

function fallIll(draft: GameState, e: Employee, spell: number, rng: Rng, important: boolean, hostsWithBackup: Employee[], digest: boolean, age: number, told: Map<string, number>): void {
  const long = spell < 1 / LIFE.sick.longOneIn;
  const days = long ? rng.int(LIFE.sick.longDays.min, LIFE.sick.longDays.max) : rng.int(LIFE.sick.days.min, LIFE.sick.days.max);
  e.away = { reason: 'sick', from: draft.day, until: draft.day + days, temp: null };
  if (digest) {
    logStaff(draft, { kind: 'ill', name: e.name, role: e.role, until: e.away.until, long, cause: illnessCause(draft, e, age) });
    if (e.role === 'host' && e.backupId) hostsWithBackup.push(e);
    return;
  }
  if (e.role === 'host' && e.backupId) hostsWithBackup.push(e);
  else if (important || long) {
    const id = draft.nextMessageId;
    addMessage(draft, 'warning', `${e.name} is ill until ${formatDate(e.away.until - 1)}. They are paid; nobody does their work meanwhile. ${whatNext(draft, e.role)}`, undefined, important ? 'staff' : undefined, undefined, 'staffNews');
    if (draft.nextMessageId > id) told.set(e.id, id);
  }
}

function goOnLeave(draft: GameState, e: Employee, important: boolean, digest: boolean): void {
  const woman = isWoman(e.name);
  const notice = woman ? LIFE.leave.womanNotice : LIFE.leave.manNotice;
  const from = draft.day + notice;
  const until = from + (woman ? LIFE.leave.womanDays : LIFE.leave.manDays);
  e.away = { reason: 'leave', from, until, temp: null };
  if (digest) return logStaff(draft, { kind: 'leave', name: e.name, role: e.role, until });
  const why = woman ? `${firstName(e.name)} is expecting a baby` : `${firstName(e.name)} is about to become a father`;
  const text = `${why} and is on parental leave from ${formatDate(from)} to ${formatDate(until - 1)}. The government pays them, not you. Nobody does their work meanwhile. ${whatNext(draft, e.role)}`;
  addMessage(draft, important ? 'warning' : 'info', text, undefined, important ? 'staff' : undefined, undefined, 'staffNews');
}

function retire(draft: GameState, e: Employee): void {
  removeEmployee(draft, e.id);
  addMessage(draft, 'info', `${e.name} has retired, at ${LIFE.retireAt}. Thank you for all the years.`, undefined, matters(e.role) ? 'staff' : undefined, undefined, 'staffNews');
  if (e.role === 'host' && e.fame >= LIFE.famousHost) addHeadline(draft, `The host ${e.name} retires, after a long career.`);
}

function die(draft: GameState, e: Employee, age: number): void {
  removeEmployee(draft, e.id);
  addMessage(draft, 'warning', `${e.name} has died, aged ${age}. We are very sorry. Their work needs someone new.`, undefined, 'staff', undefined, 'staffNews');
  if (e.role === 'host' && e.fame >= LIFE.famousHost) addHeadline(draft, `The host ${e.name} has died, aged ${age}.`);
}

const CAUSES: Record<NonNullable<StaffLogEntry['cause']>, string> = { morale: 'low morale', bored: 'bored of their work', age: `over ${LIFE.sick.olderFrom - 1}` };

/** A list of names for the report: the names when there are few of them, otherwise only how many. */
const listed = (items: string[], noun: string) => (items.length <= 12 ? items.join(', ') : `${items.length} ${noun}`);

/**
 * On the 1st (0.25.0, #599): the head of HR's one e-mail of last month's staff news (illness and why, leave, stand-ins, who came back), then the log is
 * cleared. A month with no news sends nothing. One pop-up a month, from the HR desk.
 */
export function sendStaffReport(draft: GameState): void {
  const log = draft.staffLog;
  draft.staffLog = [];
  if (log.length === 0) return;
  const { year, month } = toCalendarDate(draft.day - 1);
  const monthName = new Date(Date.UTC(year, month - 1)).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
  const of = (kind: StaffLogEntry['kind']) => log.filter((x) => x.kind === kind);
  const ill = of('ill');
  const parts: string[] = [];
  if (ill.length > 0) {
    const usual = Math.round((draft.employees.length * LIFE.sick.perYear * (1 - LIFE.sick.robust)) / 12);
    const causes = (Object.keys(CAUSES) as (keyof typeof CAUSES)[]).flatMap((c) => {
      const n = ill.filter((x) => x.cause === c).length;
      return n > 0 ? [`${n} ${CAUSES[c]}`] : [];
    });
    const sum = `${ill.length} of ${draft.employees.length} people fell ill (about ${usual} is usual at neutral morale)${causes.length > 0 ? `: ${causes.join(', ')}` : ''}.`;
    const names = ill.length <= 12 ? ` Ill: ${ill.map((x) => `${x.name} until ${formatDate(x.until! - 1)}${x.long ? ' (a long illness)' : ''}`).join(', ')}.` : '';
    parts.push(sum + names);
  }
  const leave = of('leave');
  if (leave.length > 0) parts.push(`On parental leave: ${listed(leave.map((x) => `${x.name} until ${formatDate(x.until! - 1)}`), 'people')}.`);
  const standIns = of('standIn');
  if (standIns.length > 0) parts.push(`Stood in: ${listed(standIns.map((x) => `${x.by} for ${x.name}`), 'stand-ins')}.`);
  const temps = of('temp');
  if (temps.length > 0) parts.push(`Agency temps: ${listed(temps.map((x) => `${x.by} for ${x.name}`), 'temps')}.`);
  const over = of('backupOver');
  if (over.length > 0) parts.push(`A back-up's cover ran out for ${listed(over.map((x) => x.name), 'hosts')}.`);
  const back = of('back');
  if (back.length > 0) parts.push(`Back at work: ${listed(back.map((x) => x.name), 'people')}.`);
  const away = draft.employees.filter((e) => e.away && e.away.from <= draft.day && e.away.until > draft.day);
  if (away.length > 0) parts.push(`Still away: ${listed(away.map((e) => `${e.name} until ${formatDate(e.away!.until - 1)}`), 'people')}.`);
  addMessage(draft, 'info', `${monthName}, HR report. ${parts.join(' ')}`, 'routine', 'staff', undefined, 'staffNews');
}
