// Host poaching (prompt.md section 10): rivals now and then make one of the
// player's famous hosts an offer, and the player can sign a rival's host.

import { DEMANDS, HOST_CONTRACTS, MORALE, POACH, PRESTIGE } from '../config/balance';
import { unmetDemands } from './demands';
import { breakFine, fineFor, newContract } from './hostContracts';
import { getGenre, hasHost, type GenreId } from '../config/genres';
import { formatDate } from './calendar';
import { channelRegions } from './broadcast';
import { prestigePull, salaryFor } from './economy';
import { personName, rivalStrength } from './generate';
import { birthAt, lifeRng } from './life';
import { chargeRival } from './rivalMoney';
import { openClaim, seedOf } from './legal';
import { canAfford, rivalStance } from './rivals';
import type { Rng } from './rng';
import { DEPARTMENT_NAMES, removeEmployee } from './staff';
import { addHeadline, addMessage, newId, type Employee, type GameState, type Id, type PoachOffer, type Rival, type RivalChannel, type RivalShow } from './state';

const formatEuro = (n: number) => `€${Math.round(n).toLocaleString('en-IE')}`;
const round50 = (n: number) => Math.round(n / 50) * 50;

/** One draw picks among `items` by weight (0.25.0, #671). With equal weights it picks the very item `rng.pick` would: the same draw, the same index. */
export function pickWeighted<T>(rng: Rng, items: readonly T[], weight: (item: T) => number): T {
  const total = items.reduce((sum, item) => sum + weight(item), 0);
  let r = rng.next() * total;
  for (const item of items) {
    r -= weight(item);
    if (r < 0) return item;
  }
  return items[items.length - 1]!;
}

/** The medium a host works in (hosts specialize in genres of one medium). */
const hostMedium = (specialties: readonly GenreId[]) => (specialties[0] ? getGenre(specialties[0]).medium : 'radio');

// --- Rivals poaching the player's hosts ---

/**
 * The listeners a host's shows take from this rival in the last weekly report:
 * the slots they hold on your channels of a medium where it has a channel in a
 * region you share. `top` is the show that takes most.
 */
function listenersTakenFrom(draft: GameState, rival: Rival, hostId: string): { heard: number; top: string } {
  const report = draft.weeklyReports[draft.weeklyReports.length - 1];
  let heard = 0;
  let top = { heard: 0, name: '' };
  if (!report) return { heard, top: '' };
  for (const channel of draft.channels) {
    const regions = channelRegions(draft, channel.id);
    if (!rival.channels.some((c) => c.medium === channel.medium && c.regionIds.some((r) => regions.includes(r)))) continue;
    const day = report.channels.find((c) => c.channelId === channel.id);
    channel.schedule.forEach((showId, slot) => {
      const show = showId ? draft.shows.find((s) => s.id === showId) : undefined;
      if (!show || show.hostId !== hostId) return;
      const listeners = day?.slots[slot]?.listeners ?? 0;
      heard += listeners;
      if (listeners > top.heard) top = { heard: listeners, name: show.name };
    });
  }
  return { heard, top: top.name };
}

/**
 * Monthly: a rival may offer one of the player's famous hosts more money. One offer at a time.
 * A rival that watches you and can pay the fee (0.23.0, #413) aims at the host whose shows take
 * most of its listeners, offers the top premium plus a signing fee, and tries up to twice as often.
 * Aimed offers draw no random numbers; the first draw is always the roll.
 */
export function rivalPoachAttempt(draft: GameState, rng: Rng): void {
  const roll = rng.next();
  const cut = 1 - PRESTIGE.poachCut * prestigePull(draft);
  if (draft.poachOffers.length > 0 || roll >= POACH.monthlyChance * 2 * cut) return;
  // A host whose offer you matched is left alone for a while, by every rival.
  const targets = draft.employees.filter((e) => e.role === 'host' && e.fame >= POACH.minFame && !e.leaving && !e.contract?.held && (e.courtedOn == null || e.courtedOn + POACH.restDays <= draft.day));
  if (targets.length === 0) return;
  const aiming = draft.rivals
    .filter((r) => rivalStance(r) !== 'ignores' && canAfford(r, 0))
    .sort((a, b) => b.rivalry - a.rivalry || a.id.localeCompare(b.id));
  for (const rival of aiming) {
    if (roll >= POACH.monthlyChance * (1 + rival.rivalry) * cut) continue;
    let best: { host: (typeof targets)[number]; heard: number; top: string } | null = null;
    for (const host of targets) {
      const { heard, top } = listenersTakenFrom(draft, rival, host.id);
      if (heard > 0 && (!best || heard > best.heard)) best = { host, heard, top };
    }
    if (!best) continue;
    const { host, top } = best;
    const salary = round50(salaryFor('host', host.skill, host.fame, draft) * POACH.premium.max);
    const fee = salary * POACH.rivalFeeMonths;
    if (salary < host.salary * (1 + POACH.minRaise) || !canAfford(rival, fee)) continue;
    const reason = `Their “${top}” takes more of its listeners than any other show of yours.`;
    const offer: PoachOffer = { id: newId(draft, 'po'), hostId: host.id, rivalId: rival.id, salary, expiresOn: draft.day + POACH.answerDays, fee, reason };
    draft.poachOffers.push(offer);
    addHeadline(draft, `Rumour has it that ${rival.name} is courting ${host.name}.`);
    addMessage(
      draft,
      'danger',
      `${rival.name} has offered ${host.name} ${formatEuro(salary)} a month and a ${formatEuro(fee)} signing fee. ${reason} Match it on the Staff screen within ${POACH.answerDays} days, or they leave.`,
      undefined,
      'staff',
    );
    return;
  }
  if (roll >= POACH.monthlyChance * cut) return;
  const host = pickWeighted(rng, targets, (e) => 1 + unmetDemands(draft, e));
  const rivals = draft.rivals.filter((r) => r.channels.some((c) => c.medium === hostMedium(host.specialties)));
  if (rivals.length === 0) return;
  const rival = rng.pick(rivals);
  const premium = POACH.premium.min + rng.next() * (POACH.premium.max - POACH.premium.min);
  const salary = round50(salaryFor('host', host.skill, host.fame, draft) * premium);
  // A host who is already paid well above the going rate isn't worth the rival's trouble.
  if (salary < host.salary * (1 + POACH.minRaise)) return;
  const offer: PoachOffer = { id: newId(draft, 'po'), hostId: host.id, rivalId: rival.id, salary, expiresOn: draft.day + POACH.answerDays };
  draft.poachOffers.push(offer);
  addHeadline(draft, `Rumour has it that ${rival.name} is courting ${host.name}.`);
  addMessage(
    draft,
    'danger',
    `${rival.name} has offered ${host.name} ${formatEuro(offer.salary)} a month. Match it on the Staff screen within ${POACH.answerDays} days, or they leave.`,
    undefined,
    'staff',
  );
}

// --- Rivals poaching the player's managers (0.24.0, #511) ---

/** Whether someone is a manager a rival can poach: a channel manager or the head of a department. Talent managers have a different job and are left alone. */
export const isPoachableManager = (e: Pick<Employee, 'role'>) => e.role === 'channelManager' || e.role === 'manager';

/** What a manager is called in a message: "channel manager", "head of Sales". */
const jobOf = (e: Pick<Employee, 'role' | 'department'>) => (e.role === 'manager' && e.department ? `head of ${DEPARTMENT_NAMES[e.department]}` : 'channel manager');

const listOf = (names: string[]) => (names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** The channels a channel manager runs, by name. */
const channelsRunBy = (draft: GameState, e: Pick<Employee, 'id' | 'role'>) => (e.role === 'channelManager' ? draft.channels.filter((c) => c.managerId === e.id).map((c) => c.name) : []);

/**
 * Monthly, after the hosts' attempt: a rival may offer one of your managers more money, with the same premium, answer time, notice and rest as for a host. Channel
 * managers and heads of departments of skill above POACH.managerSkill are the ones they want. One offer at a time, hosts and managers together. The numbers come
 * from a stream of chance of its own, so the game's main stream does not move.
 */
export function rivalManagerOffer(draft: GameState): void {
  const rng = lifeRng(draft, 'managers', 'poach');
  const roll = rng.next();
  const cut = 1 - PRESTIGE.poachCut * prestigePull(draft);
  if (draft.poachOffers.length > 0 || draft.rivals.length === 0) return;
  const targets = draft.employees.filter((e) => isPoachableManager(e) && e.skill > POACH.managerSkill && !e.leaving && (e.courtedOn == null || e.courtedOn + POACH.restDays <= draft.day));
  if (targets.length === 0) return;
  // Every demand not met makes the offer likelier (0.25.0, #671): by the manager who wants most.
  const wanting = Math.max(...targets.map((e) => unmetDemands(draft, e)));
  if (roll >= POACH.monthlyChance * cut * (1 + DEMANDS.poachPerUnmet * wanting)) return;
  const manager = pickWeighted(rng, targets, (e) => 1 + unmetDemands(draft, e));
  const rival = rng.pick(draft.rivals);
  const premium = POACH.premium.min + rng.next() * (POACH.premium.max - POACH.premium.min);
  const salary = round50(salaryFor(manager.role, manager.skill, manager.fame, draft) * premium);
  if (salary < manager.salary * (1 + POACH.minRaise)) return;
  draft.poachOffers.push({ id: newId(draft, 'po'), hostId: manager.id, rivalId: rival.id, salary, expiresOn: draft.day + POACH.answerDays });
  addHeadline(draft, `Rumour has it that ${rival.name} is courting ${manager.name}.`);
  const off = channelsRunBy(draft, manager);
  addMessage(
    draft,
    'danger',
    `${rival.name} has offered ${manager.name}, your ${jobOf(manager)}, ${formatEuro(salary)} a month. Match it on the Staff screen within ${POACH.answerDays} days, or they leave.${off.length > 0 ? ` ${listOf(off)} goes off the air without them.` : ''}`,
    undefined,
    'staff',
  );
}

/**
 * The host takes the rival's offer and works out their notice (0.14.0): they
 * present their shows as before until POACH.noticeDays have gone by, which
 * gives the player that long to find someone in their place.
 */
export function hostGivesNotice(draft: GameState, offer: PoachOffer): void {
  draft.poachOffers = draft.poachOffers.filter((o) => o.id !== offer.id);
  const host = draft.employees.find((e) => e.id === offer.hostId);
  const rival = draft.rivals.find((r) => r.id === offer.rivalId);
  if (!host || !rival) return;
  host.leaving = { on: draft.day + POACH.noticeDays, rivalId: rival.id };
  // An aimed offer carries a signing fee, which the rival pays from its own money.
  if (offer.fee) rival.money = Math.max(0, rival.money - offer.fee);
  const until = formatDate(host.leaving.on - 1);
  addHeadline(draft, `${host.name} signs with ${rival.name}.`);
  if (isPoachableManager(host)) {
    const off = channelsRunBy(draft, host);
    addMessage(
      draft,
      'danger',
      `${host.name}, your ${jobOf(host)}, has signed with ${rival.name} and works out the month: they are with you until ${until}. Hire someone in their place before then.${off.length > 0 ? ` ${listOf(off)} goes off the air without a channel manager.` : ''}`,
      undefined,
      'staff',
    );
    return;
  }
  const shows = draft.shows.filter((s) => s.hostId === host.id).map((s) => `“${s.name}”`);
  addMessage(
    draft,
    'danger',
    `${host.name} has signed with ${rival.name} and works out the month: ${shows.length > 0 ? `they present ${shows.join(' and ')} until ${until}` : `they are with you until ${until}`}. Hire a new host and give them the show before then.`,
    undefined,
    'staff',
  );
}

/** The names of the hosts of this rival you agreed to sign (0.24.0, #553). */
export const agreedNames = (state: Pick<GameState, 'agreedHosts'>, rivalId: Id): Set<string> => new Set(state.agreedHosts.filter((a) => a.rivalId === rivalId).map((a) => a.name));

/** A host joins a rival: its weakest show of that medium with a host gets them, and gains rivalGain. Returns that show. */
function joinRival(draft: GameState, rival: Rival, name: string, fame: number, medium: string): RivalShow | undefined {
  // A host you agreed to sign keeps their show until the day (0.24.0, #553).
  const agreed = agreedNames(draft, rival.id);
  const shows = rival.channels.filter((c) => c.medium === medium).flatMap((c) => c.schedule).filter((s) => hasHost(getGenre(s.genre)) && !agreed.has(s.hostName));
  const show = shows.sort((a, b) => a.quality - b.quality)[0];
  if (show) {
    show.hostName = name;
    show.hostFame = Math.max(show.hostFame, Math.round(fame));
    show.quality = Math.min(1, show.quality * POACH.rivalGain);
  }
  return show;
}

/** The host's notice is over: they leave, and the rival's weakest show of that medium with a host gets them. */
export function hostLeaves(draft: GameState, hostId: string): void {
  const host = draft.employees.find((e) => e.id === hostId);
  const rival = host?.leaving ? draft.rivals.find((r) => r.id === host.leaving!.rivalId) : undefined;
  if (!host) return;
  // A channel manager's channels go off the air with them (0.24.0, #511).
  const off = isPoachableManager(host) ? channelsRunBy(draft, host) : [];
  removeEmployee(draft, host.id);
  if (isPoachableManager(host)) {
    // A rival gains no show from a manager.
    addMessage(draft, 'danger', `${host.name} has left for ${rival?.name ?? 'a rival'}.${off.length > 0 ? ` ${listOf(off)} is off the air until you have a new channel manager.` : ` Your ${jobOf(host)} is missing.`}`, undefined, undefined, 'staff');
    return;
  }
  if (!rival) return;
  const show = joinRival(draft, rival, host.name, host.fame, hostMedium(host.specialties));
  // A host who leaves within their contract pays you for the shows left on it (0.24.0, #551). The rival's money is not touched.
  const fine = breakFine(host, draft.day);
  if (fine > 0) {
    draft.money += fine;
    draft.ledger.contractFines += fine;
  }
  // The rival that lured them away can be sued for the same (0.24.0, #552).
  const claim = fine > 0 ? openClaim(draft, host.name, rival.id, fine) : null;
  const paid = fine > 0 ? ` They broke their contract and pay you ${formatEuro(fine)}.${claim ? ` With a lawyer at a desk you can sue ${rival.name} on the Finance screen.` : ''}` : '';
  addMessage(draft, 'danger', `${host.name} has left for ${rival.name}${show ? ` and now presents “${show.name}”` : ''}.${paid}${draft.shows.some((s) => s.hostId === null && hasHost(getGenre(s.genre))) ? ' A show of yours has no host now.' : ''}`, undefined, undefined, 'staff');
}

/** Daily: hosts whose offer wasn't matched in time give notice, and those whose notice is over leave. */
export function resolvePoachOffers(draft: GameState): void {
  for (const offer of draft.poachOffers.filter((o) => o.expiresOn <= draft.day)) hostGivesNotice(draft, offer);
  for (const host of draft.employees.filter((e) => e.leaving && e.leaving.on <= draft.day)) hostLeaves(draft, host.id);
}

// --- A rival's second offer in the hiring pool (0.23.0, #415) ---

/** Does this rival have a channel of the medium in a region one of your channels of that medium reaches? */
function meetsInMedium(draft: GameState, rival: Rival, medium: string): boolean {
  return draft.channels.some((channel) => {
    if (channel.medium !== medium) return false;
    const regions = channelRegions(draft, channel.id);
    return rival.channels.some((c) => c.medium === medium && c.regionIds.some((r) => regions.includes(r)));
  });
}

/**
 * Monthly, after the pool is fresh: a rival that fights you makes an offer to the best-known host in
 * your hiring pool. They stay there until the 15th, asking POACH.poolRaise times their salary; the
 * rival must be able to pay the signing fee. One offer a month, no random numbers.
 */
export function rivalPoolOffer(draft: GameState): void {
  if (draft.candidates.some((c) => c.rivalOffer)) return;
  const rivals = draft.rivals.filter((r) => rivalStance(r) === 'fights').sort((a, b) => b.rivalry - a.rivalry || a.id.localeCompare(b.id));
  const hosts = draft.candidates
    .filter((c) => c.role === 'host' && c.fame >= POACH.poolFame && !c.foundFor && !c.rivalOffer)
    .sort((a, b) => b.fame - a.fame || b.skill - a.skill || a.id.localeCompare(b.id));
  for (const rival of rivals) {
    const host = hosts.find((h) => meetsInMedium(draft, rival, hostMedium(h.specialties)));
    if (!host) continue;
    const salary = round50(host.salary * POACH.poolRaise);
    if (!canAfford(rival, salary * POACH.rivalFeeMonths)) continue;
    const on = draft.day + POACH.poolDay - 1;
    host.salary = salary;
    host.rivalOffer = { rivalId: rival.id, on };
    addHeadline(draft, `${rival.name} has made ${host.name} an offer too.`);
    addMessage(
      draft,
      'warning',
      `${rival.name} has made ${host.name} an offer too. They are still in your hiring pool, now asking ${formatEuro(salary)} a month. Hire them by ${formatDate(on - 1)}, or they sign with ${rival.name} on the ${POACH.poolDay}th.`,
      undefined,
      'staff',
      'penny',
      'rivals',
    );
    return;
  }
}

/** Daily: a host in the pool whose rival's day has come leaves it, and signs with the rival if it still has a channel of that medium. */
export function resolvePoolOffers(draft: GameState): void {
  for (const host of draft.candidates.filter((c) => c.rivalOffer && c.rivalOffer.on <= draft.day)) {
    const rival = draft.rivals.find((r) => r.id === host.rivalOffer!.rivalId);
    draft.candidates = draft.candidates.filter((c) => c !== host);
    const medium = hostMedium(host.specialties);
    if (!rival || !rival.channels.some((c) => c.medium === medium)) continue;
    chargeRival(rival, host.salary * POACH.rivalFeeMonths);
    const show = joinRival(draft, rival, host.name, host.fame, medium);
    addHeadline(draft, `${host.name} signs with ${rival.name}.`);
    addMessage(draft, 'info', `${host.name} was not hired in time and has signed with ${rival.name}${show ? `, where they now present “${show.name}”` : ''}.`, undefined, 'staff', undefined, 'rivals');
  }
}

// --- The player poaching rival hosts ---

/** A rival host's skill, read off the quality of their show. */
export function rivalHostSkill(show: RivalShow, state: Pick<GameState, 'difficulty' | 'day'>): number {
  const skill = (100 * show.quality) / rivalStrength(state);
  return Math.round(Math.max(POACH.skill.min, Math.min(POACH.skill.max, skill)));
}

export interface PoachTarget {
  rival: Rival;
  channel: RivalChannel;
  slot: number;
  show: RivalShow;
  skill: number;
  /** Monthly salary they ask for, and the one-off signing fee. */
  salary: number;
  fee: number;
  /** The shows left on their contract with the rival, and the day it ends (0.24.0, #553). */
  showsLeft: number;
  endsOn: number;
  /** What the rival could claim if you sign them now: 0 when fewer than HOST_CONTRACTS.noticeDays shows are left. */
  claim: number;
}

/**
 * The day a rival host's contract ends (0.24.0, #553). Worked out from the game's seed, the rival and the host's name, so nothing is saved
 * and no chance stream moves: the length is one of HOST_CONTRACTS.lengths, and the rival renews it again and again, so this is always the
 * next end from today (at least tomorrow). A star host who moves to a new show at a season change keeps it.
 */
export function rivalContractEnds(state: Pick<GameState, 'seed' | 'day'>, rivalId: Id, hostName: string): number {
  const h = seedOf(`${state.seed}:${rivalId}:${hostName}:contract`);
  const lengths = HOST_CONTRACTS.lengths;
  const length = lengths[h % lengths.length]!;
  const phase = Math.floor(h / lengths.length) % length;
  const left = (((phase - state.day) % length) + length) % length;
  return state.day + (left === 0 ? length : left);
}

/** Every rival host the player could sign, most famous first. A host you agreed to sign is left out. */
export function poachTargets(state: GameState): PoachTarget[] {
  return state.rivals
    .flatMap((rival) =>
      rival.channels.flatMap((channel) =>
        channel.schedule.map((show, slot): PoachTarget => {
          const skill = rivalHostSkill(show, state);
          const salary = round50(salaryFor('host', skill, show.hostFame, state) * POACH.salaryPremium);
          const endsOn = show.hostName === '' ? state.day : rivalContractEnds(state, rival.id, show.hostName);
          const left = endsOn - state.day;
          const claim = left >= HOST_CONTRACTS.noticeDays ? Math.round(fineFor(salary, left) / 1000) * 1000 : 0;
          return { rival, channel, slot, show, skill, salary, fee: salary * POACH.signingMonths, showsLeft: left, endsOn, claim };
        }),
      ),
    )
    .filter((t) => t.show.hostName !== '' && !state.agreedHosts.some((a) => a.rivalId === t.rival.id && a.name === t.show.hostName))
    .sort((a, b) => b.show.hostFame - a.show.hostFame || b.skill - a.skill);
}

/** A rival's host as your employee, with their fame, on the salary given (0.23.0, #477: `poachHost` and a whole takeover both make one). Returns their id. */
export function rivalHostEmployee(draft: GameState, name: string, fame: number, genre: GenreId, skill: number, salary: number): Id {
  const id = newId(draft, 'p');
  draft.employees.push({
    id,
    name,
    role: 'host',
    skill,
    salary,
    specialties: [genre],
    fame,
    department: null,
    // A rival's host has no age until they sign with you (0.20.0): between 25 and 45.
    bornOn: birthAt(draft, id, 25, 45),
    hiredOn: draft.day,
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
    contract: newContract(draft, HOST_CONTRACTS.defaultShows),
  });
  return id;
}

/** Days until the player may sign another rival host (0 = now). */
export function poachCooldown(state: GameState): number {
  return state.lastPoachDay === null ? 0 : Math.max(0, state.lastPoachDay + POACH.cooldownDays - state.day);
}

/**
 * Daily (0.24.0, #553): a host you agreed to sign joins on the day their contract with the rival ends, at the salary agreed. Their show at the
 * rival, if it still has them, gets an unknown in their place, from a stream of chance of its own. No claim and no fine. If the rival is gone they still join.
 */
export function runAgreedHosts(draft: GameState): void {
  for (const agreed of draft.agreedHosts.filter((a) => a.on <= draft.day)) {
    draft.agreedHosts = draft.agreedHosts.filter((a) => a.id !== agreed.id);
    rivalHostEmployee(draft, agreed.name, agreed.fame, agreed.genre, agreed.skill, agreed.salary);
    const rival = draft.rivals.find((r) => r.id === agreed.rivalId);
    const show = rival?.channels.flatMap((c) => c.schedule).find((s) => s.hostName === agreed.name);
    if (show) replaceRivalHost(show, lifeRng(draft, agreed.id, 'agreed'));
    addHeadline(draft, `${agreed.name} leaves ${agreed.rivalName} to join your channels.`);
    addMessage(draft, 'good', `${agreed.name}’s contract with ${agreed.rivalName} has ended, and they have joined you as agreed, on ${formatEuro(agreed.salary)} a month.`, undefined, 'staff');
  }
}

/** The rival promotes an unknown to replace a host the player signed. */
export function replaceRivalHost(show: RivalShow, rng: Rng): void {
  show.hostName = personName(rng);
  show.hostFame = rng.int(0, 15);
  show.quality *= POACH.rivalLoss;
}
