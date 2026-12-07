// Host contracts (0.24.0, #517 part 1, #550). A host is signed for 90, 180, 365 or 500 shows, a show a day. Fourteen days before the end they
// ask for new terms, most often more pay: you renew at a length you choose, or let it end, and they leave at no cost. An HR manager can renew
// by himself (see automation.ts). The raise is drawn from a stream of its own (`lifeRng`), so the game's main stream does not move.
// "Host contract" everywhere here: `GameState.contracts` is the sponsors'.

import { DEMANDS, HOST_CONTRACTS } from '../config/balance';
import { formatDate } from './calendar';
import { unmetDemands, wantedText } from './demands';
import { salaryFor } from './economy';
import { lifeRng } from './life';
import { removeEmployee } from './staff';
import { addMessage, type Employee, type GameState } from './state';

const formatEuro = (n: number) => `€${Math.round(n).toLocaleString('en-IE')}`;
const round50 = (n: number) => Math.round(n / 50) * 50;

/** How the pay at a length compares with the price of a year: 1 for any length not in the list. */
export const lengthPay = (shows: number) => HOST_CONTRACTS.lengthPay[shows] ?? 1;

/** What a host is paid a month for a contract of this length, when a year's contract costs `yearPay`. */
export const payForLength = (yearPay: number, shows: number) => (lengthPay(shows) === 1 ? yearPay : round50(yearPay * lengthPay(shows)));

/** Shows left on a host's contract, or null for a host without one. */
export const showsLeft = (state: Pick<GameState, 'day'>, host: Employee): number | null => (host.contract ? Math.max(0, host.contract.endsOn - state.day) : null);

/** Whether the host's contract is up for renewal and waiting for you. A host held to the contract is not: they leave on the last day. */
export const upForRenewal = (host: Employee) => host.role === 'host' && host.contract?.ask !== undefined && !host.contract.ending && !host.contract.held;

/** What breaking the contract costs from `fromDay` on (0.24.0, #551): a share of the pay for the shows left, at most `breakMaxMonths` months of pay. 0 without a contract or past its end. */
export function breakFine(host: Employee, fromDay: number): number {
  if (!host.contract) return 0;
  return fineFor(host.salary, Math.max(0, host.contract.endsOn - fromDay));
}

/** `breakFine` from numbers: a monthly salary and the shows left (0.24.0, #553: a rival's claim when you sign its host now). */
export const fineFor = (salary: number, left: number): number => Math.round(Math.min((left * salary * HOST_CONTRACTS.breakShare) / 30, salary * HOST_CONTRACTS.breakMaxMonths));

/** Whether a host fired within their contract holds you to it: one in `holdChance`, and only with `noticeDays` shows or more left. Drawn from the host's own stream. */
export function holds(draft: GameState, host: Employee): boolean {
  if ((showsLeft(draft, host) ?? 0) < HOST_CONTRACTS.noticeDays) return false;
  return lifeRng(draft, host.id, 'held').next() < HOST_CONTRACTS.holdChance;
}

/** The hosts whose contract waits for an answer, the soonest end first. */
export const contractsToRenew = (state: GameState): Employee[] => state.employees.filter(upForRenewal).sort((a, b) => a.contract!.endsOn - b.contract!.endsOn || a.id.localeCompare(b.id));

/** The contract of a host signed today: a show a day from now. */
export const newContract = (state: Pick<GameState, 'day'>, shows: number) => ({ shows, endsOn: state.day + shows });

/** Why a length cannot be signed, or null. */
export function lengthBlocker(shows: number): string | null {
  return HOST_CONTRACTS.lengths.includes(shows) ? null : 'Contracts run 90, 180, 365 or 500 shows.';
}

/** Why a host's contract cannot be renewed at this length now, or null. */
export function renewBlocker(host: Employee | undefined, shows: number): string | null {
  if (!host || host.role !== 'host') return 'That is not a host.';
  if (!host.contract) return `${host.name} has no contract to renew.`;
  if (host.contract.ask === undefined) return `${host.name}’s contract is not up for renewal yet.`;
  return lengthBlocker(shows);
}

/** Renews: the host gets the pay asked for the length, and the new contract starts where the old one ends. Returns what they are paid. */
export function renewHost(host: Employee, shows: number): number {
  const contract = host.contract!;
  host.salary = payForLength(contract.ask!, shows);
  host.contract = { shows, endsOn: contract.endsOn + shows };
  return host.salary;
}

/**
 * The pay a host asks for a year's contract: the higher of what they are paid (as a year's contract would pay it) and the going rate, plus a
 * raise of nothing to HOST_CONTRACTS.maxRaise, or none for one host in four. No higher than the most a host earns, unless they earn more already.
 */
export function askFor(draft: GameState, host: Employee): number {
  const rng = lifeRng(draft, host.id, 'contract');
  const now = host.salary / lengthPay(host.contract?.shows ?? HOST_CONTRACTS.defaultShows);
  const base = Math.max(now, salaryFor('host', host.skill, host.fame, draft));
  const raise = rng.next() < HOST_CONTRACTS.noRaiseChance ? 0 : rng.next() * HOST_CONTRACTS.maxRaise;
  const ceiling = Math.max(now, salaryFor('host', 100, 100, draft));
  return round50(Math.min(base * (1 + raise), ceiling));
}

/** Whether a host with `unmet` demands not met turns down renewal (0.25.0, #671): HOST_CONTRACTS-style, a chance of DEMANDS.refusePerUnmet each, from the host's own stream. */
export const refusesRenewal = (draft: GameState, host: Employee, unmet: number): boolean => unmet > 0 && lifeRng(draft, host.id, 'demands').next() < DEMANDS.refusePerUnmet * unmet;

/** Daily: a host with the notice period left asks for new terms; a host whose contract has run out leaves, at no cost. */
export function runHostContracts(draft: GameState): void {
  for (const host of [...draft.employees]) {
    const contract = host.contract;
    if (!contract || host.role !== 'host' || host.leaving) continue;
    if (contract.endsOn <= draft.day) {
      if (contract.held) {
        removeEmployee(draft, host.id);
        addMessage(draft, 'info', `${host.name}’s contract has run out. You paid them to the end, and they have left.`, undefined, 'staff', undefined, 'staffNews');
        continue;
      }
      const shows = draft.shows.filter((s) => s.hostId === host.id).map((s) => `“${s.name}”`);
      removeEmployee(draft, host.id);
      const left = shows.length > 0 ? ` ${shows.join(' and ')} ${shows.length === 1 ? 'has' : 'have'} no host now.` : '';
      addMessage(draft, 'warning', `${host.name}’s contract has run out and they have left.${left}`, undefined, 'staff', undefined, 'staffNews');
    } else if (contract.ask === undefined && !contract.ending && !contract.held &&contract.endsOn - draft.day <= HOST_CONTRACTS.noticeDays) {
      const unmet = unmetDemands(draft, host);
      if (refusesRenewal(draft, host, unmet)) {
        contract.ending = true;
        addMessage(draft, 'warning', `${host.name}’s contract runs out on ${formatDate(contract.endsOn)}, and they will not renew it: they wanted ${wantedText(draft, host)}.`, undefined, 'staff', undefined, 'staffNews');
        continue;
      }
      contract.ask = askFor(draft, host);
      addMessage(
        draft,
        'warning',
        `${host.name}’s contract runs out on ${formatDate(contract.endsOn)}. They ask ${formatEuro(contract.ask)} a month for a year. Renew it on the Staff screen, or let it run out and they leave at no cost.`,
        undefined,
        'staff',
        undefined,
        'staffNews',
      );
    }
  }
}
