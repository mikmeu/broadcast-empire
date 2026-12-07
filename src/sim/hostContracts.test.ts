import { describe, expect, it } from 'vitest';
import { DEMANDS, HOST_CONTRACTS, SEVERANCE_MONTHS } from '../config/balance';
import { endContract, fire, hire, promote, renewContract, setBackupHost, updateShow, type ActionResult } from './actions';
import { backupBlocker } from './backup';
import { sensibleBot } from './bots';
import { hostTaken } from './broadcast';
import { askFor, breakFine, contractsToRenew, holds, payForLength, refusesRenewal, runHostContracts, showsLeft } from './hostContracts';
import { createInitialState } from './newGame';
import { rivalPoachAttempt } from './poaching';
import { Rng } from './rng';
import { freeHands } from './staffing';
import { talentBlocker, trainingBlocker } from './staff';
import { thoughtsOf } from './thoughts';
import type { GameState } from './state';
import { getGenre, hasHost } from '../config/genres';
import { advance, tick } from './tick';
import { unlockAll } from './unlocks';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

const station = () => structuredClone(unlockAll(sensibleBot(createInitialState(1))));
const hostOf = (s: GameState) => s.employees.find((e) => e.role === 'host')!;

describe('host contracts (#550)', () => {
  it('a hired host is signed for a year unless the length is chosen, and a longer contract costs more', () => {
    const base = station();
    const [a, b] = base.candidates.filter((c) => c.role === 'host');
    const year = ok(hire(base, a!.id));
    const hired = year.employees.find((e) => e.id === a!.id)!;
    expect(hired.contract).toEqual({ shows: 365, endsOn: base.day + 365 });
    expect(hired.salary).toBe(a!.salary);
    const long = ok(hire(base, b!.id, 500)).employees.find((e) => e.id === b!.id)!;
    expect(long.contract!.endsOn).toBe(base.day + 500);
    expect(long.salary).toBe(payForLength(b!.salary, 500));
    expect(long.salary).toBeGreaterThan(b!.salary);
    const short = ok(hire(base, b!.id, 90)).employees.find((e) => e.id === b!.id)!;
    expect(short.salary).toBeLessThan(b!.salary);
    expect(hire(base, a!.id, 100).ok).toBe(false);
  });

  it('people who are not hosts have no contract', () => {
    const base = station();
    const other = base.candidates.find((c) => c.role !== 'host')!;
    expect(ok(hire(base, other.id)).employees.find((e) => e.id === other.id)!.contract).toBeUndefined();
  });

  it('with 14 days left the host asks for new terms, once, and a mail says so', () => {
    const s = station();
    const host = hostOf(s);
    host.contract = { shows: 365, endsOn: s.day + HOST_CONTRACTS.noticeDays + 1 };
    runHostContracts(s);
    expect(host.contract.ask).toBeUndefined();
    s.day += 1;
    runHostContracts(s);
    expect(host.contract.ask).toBeGreaterThan(0);
    expect(s.messages.filter((m) => m.text.includes(`${host.name}’s contract runs out`))).toHaveLength(1);
    runHostContracts(s);
    expect(s.messages.filter((m) => m.text.includes(`${host.name}’s contract runs out`))).toHaveLength(1);
    expect(contractsToRenew(s)).toContain(host);
  });

  it('a host with demands not met may turn down renewal, by a chance for each (#671); one with none never does', () => {
    const s = station();
    const host = hostOf(s);
    expect(refusesRenewal(s, host, 0)).toBe(false);
    expect(refusesRenewal(s, host, 7)).toBe(true);
    // The same host, the same answer; and over many hosts about DEMANDS.refusePerUnmet each.
    expect(refusesRenewal(s, host, 2)).toBe(refusesRenewal(s, host, 2));
    let refused = 0;
    for (let i = 0; i < 400; i++) if (refusesRenewal(s, { ...host, id: `h${i}` }, 2)) refused++;
    expect(refused / 400).toBeGreaterThan(DEMANDS.refusePerUnmet * 2 - 0.1);
    expect(refused / 400).toBeLessThan(DEMANDS.refusePerUnmet * 2 + 0.1);
  });

  it('a host who has no demands asks as before (#671: hosts get theirs in part 2)', () => {
    const s = station();
    const host = hostOf(s);
    host.contract = { shows: 365, endsOn: s.day + HOST_CONTRACTS.noticeDays };
    runHostContracts(s);
    expect(host.contract.ending).toBeUndefined();
    expect(host.contract.ask).toBeGreaterThan(0);
  });

  it('the ask is never under what they are paid, is at most 10% over the higher of that and the going rate, and is the same each time asked', () => {
    const s = station();
    const host = hostOf(s);
    host.contract = { shows: 365, endsOn: s.day + 10 };
    const ask = askFor(s, host);
    expect(ask).toBeGreaterThanOrEqual(host.salary);
    expect(ask).toBeLessThanOrEqual(Math.round((Math.max(host.salary, 6_000) * 1.1) / 50) * 50);
    expect(askFor(s, host)).toBe(ask);
    // No random raise on top since #577 (HOST_CONTRACTS.maxRaise is 0): a host paid under the going rate asks for the going rate, one paid over it for no more.
    const asks = Array.from({ length: 40 }, (_, i) => askFor(s, { ...host, id: `h${i}`, salary: 2_000, skill: 90, fame: 40 }));
    expect(new Set(asks).size).toBe(1);
    expect(asks[0]!).toBeGreaterThan(2_000);
    expect(askFor(s, { ...host, id: 'rich', salary: 20_000, skill: 10, fame: 0 })).toBe(20_000);
  });

  it('renewing pays what was asked for the length, and the new contract starts where the old one ends', () => {
    const s = station();
    const host = hostOf(s);
    host.contract = { shows: 365, endsOn: s.day + 10, ask: 4_000 };
    const done = ok(renewContract(s, host.id, 500)).employees.find((e) => e.id === host.id)!;
    expect(done.salary).toBe(payForLength(4_000, 500));
    expect(done.contract).toEqual({ shows: 500, endsOn: s.day + 10 + 500 });
    expect(showsLeft(s, done)).toBe(510);
  });

  it('cannot be renewed before it is up for renewal, or at a length that is not offered', () => {
    const s = station();
    const host = hostOf(s);
    host.contract = { shows: 365, endsOn: s.day + 100 };
    expect(renewContract(s, host.id, 365).ok).toBe(false);
    host.contract.ask = 3_000;
    expect(renewContract(s, host.id, 123).ok).toBe(false);
  });

  it('a host whose contract runs out without an answer leaves at no cost, and so does one you let go', () => {
    for (const let_go of [false, true]) {
      let s = station();
      const host = hostOf(s);
      host.contract = { shows: 365, endsOn: s.day + 5 };
      if (let_go) {
        s = advance(s, 1);
        const same = s.employees.find((e) => e.id === host.id)!;
        same.contract!.endsOn = s.day + 3;
        same.contract!.ask = 3_000;
        s = ok(endContract(s, host.id));
        expect(contractsToRenew(s)).toHaveLength(0);
      }
      const money = s.money;
      const until = host.contract.endsOn;
      s = advance(s, until - s.day + 1);
      expect(s.employees.some((e) => e.id === host.id)).toBe(false);
      expect(s.ledger.severance).toBe(0);
      expect(s.messages.some((m) => m.text.includes(`${host.name}’s contract has run out`))).toBe(true);
      expect(money).toBeGreaterThan(0);
    }
  });

  it('a host promoted to manager loses the contract', () => {
    const s = station();
    const host = s.employees.find((e) => e.role === 'host')!;
    const result = promote(s, host.id);
    if (result.ok) expect(result.state.employees.find((e) => e.id === host.id)!.contract).toBeUndefined();
  });

  it('the test players renew their hosts: every show on the air still has its host after day 500, and the hosts have been renewed', () => {
    let s = createInitialState(1);
    while (s.day < 520 && !s.bankrupt) s = tick(sensibleBot(s));
    expect(s.bankrupt).toBe(false);
    const onAir = new Set(s.channels.flatMap((c) => c.schedule));
    for (const show of s.shows.filter((x) => onAir.has(x.id) && hasHost(getGenre(x.genre)))) expect(show.hostId).not.toBeNull();
    for (const host of s.employees.filter((e) => e.role === 'host' && s.shows.some((x) => x.hostId === e.id))) expect(host.contract!.endsOn).toBeGreaterThan(s.day);
  });

  it('a new game starts with the HR switch off', () => {
    expect(createInitialState(1).automation.contracts).toBe(false);
  });
});

describe('breaking a host contract (#551)', () => {
  /** A station whose first host has `left` shows left and a pay of 3,000, on a day where the hold chance comes out as asked. */
  function withHost(left: number, held: boolean) {
    for (let i = 0; i < 200; i++) {
      const s = station();
      s.day += i;
      s.money = 1_000_000;
      const host = hostOf(s);
      host.salary = 3_000;
      host.leaving = null;
      host.contract = { shows: 365, endsOn: s.day + left };
      if (holds(s, host) === held) return { s, host };
    }
    throw new Error('no such day');
  }

  it('the fine is half the pay for the shows left, at most six months of pay, and nothing without a contract or past its end', () => {
    const s = station();
    const host = hostOf(s);
    host.salary = 3_000;
    host.contract = { shows: 365, endsOn: s.day + 60 };
    expect(breakFine(host, s.day)).toBe(3_000);
    expect(breakFine(host, s.day + 30)).toBe(1_500);
    host.contract.endsOn = s.day + 400;
    expect(breakFine(host, s.day)).toBe(3_000 * HOST_CONTRACTS.breakMaxMonths);
    expect(breakFine(host, s.day + 400)).toBe(0);
    expect(breakFine(host, s.day + 500)).toBe(0);
    delete host.contract;
    expect(breakFine(host, s.day)).toBe(0);
  });

  it('a host with fewer shows left than the notice period never holds you to the contract', () => {
    const s = station();
    const host = hostOf(s);
    host.contract = { shows: 365, endsOn: s.day + HOST_CONTRACTS.noticeDays - 1 };
    for (let i = 0; i < 100; i++, s.day++, host.contract.endsOn++) expect(holds(s, host)).toBe(false);
  });

  it('about one host in five holds you to the contract', () => {
    const s = station();
    const host = hostOf(s);
    host.contract = { shows: 365, endsOn: s.day + 500 };
    let held = 0;
    for (let i = 0; i < 1_000; i++, s.day++, host.contract.endsOn++) if (holds(s, host)) held++;
    expect(held).toBeGreaterThan(150);
    expect(held).toBeLessThan(250);
  });

  it('firing within the contract costs the fine and a month of severance, booked as severance', () => {
    const { s, host } = withHost(60, false);
    const fired = ok(fire(s, host.id));
    expect(fired.employees.some((e) => e.id === host.id)).toBe(false);
    expect(s.money - fired.money).toBe(3_000 + 3_000 * SEVERANCE_MONTHS);
    expect(fired.ledger.severance).toBe(3_000 + 3_000 * SEVERANCE_MONTHS);
  });

  it('a host who holds you to it comes off their shows, is paid to the end, presents nothing, and cannot be fired', () => {
    const { s, host } = withHost(60, true);
    expect(s.shows.some((x) => x.hostId === host.id)).toBe(true);
    const held = ok(fire(s, host.id));
    const same = held.employees.find((e) => e.id === host.id)!;
    expect(same.contract!.held).toBe(true);
    expect(held.money).toBe(s.money);
    expect(held.shows.some((x) => x.hostId === host.id)).toBe(false);
    expect(held.messages.some((m) => m.text.includes('holds you to their contract'))).toBe(true);
    expect(fire(held, host.id).ok).toBe(false);
    expect(contractsToRenew({ ...held, employees: [{ ...same, contract: { ...same.contract!, ask: 3_000 } }] } as GameState)).toHaveLength(0);
    // Paid until the last day, then gone, with no renewal asked.
    const later = advance(held, 59);
    expect(later.employees.some((e) => e.id === host.id)).toBe(true);
    expect(later.employees.find((e) => e.id === host.id)!.contract!.ask).toBeUndefined();
    const over = advance(held, 61);
    expect(over.employees.some((e) => e.id === host.id)).toBe(false);
  });

  it('a host with a contract nearly over cannot hold you to it; one for cause costs no fine; one without a contract costs severance only', () => {
    const { s, host } = withHost(5, false);
    const near = ok(fire(s, host.id));
    expect(s.money - near.money).toBe(Math.round(3_000 * 5 * 0.5 / 30) + 3_000 * SEVERANCE_MONTHS);
    const loose = structuredClone(s);
    delete loose.employees.find((e) => e.id === host.id)!.contract;
    expect(loose.money - ok(fire(loose, host.id)).money).toBe(3_000 * SEVERANCE_MONTHS);
  });

  describe('a held host does nothing else', () => {
    const held = () => {
      const { s, host } = withHost(100, true);
      const done = ok(fire(s, host.id));
      return { s: done, host: done.employees.find((e) => e.id === host.id)! };
    };

    it('cannot present a show or sit on a jury, be a back-up, or go on a course, into the talent programme or be promoted', () => {
      const { s, host } = held();
      const show = s.shows.find((x) => x.hostId === null)!;
      const result = updateShow(s, show.id, { name: show.name, genre: show.genre, hostId: host.id, staffIds: show.staffIds, writerIds: show.writerIds, editorIds: show.editorIds, studioId: show.studioId });
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error).toMatch(/held to their contract/);
      expect(hostTaken(s, host)).toBe(true);
      const other = s.employees.find((e) => e.role === 'host' && e.id !== host.id);
      if (other) {
        expect(setBackupHost(s, other.id, host.id).ok).toBe(false);
        other.backupId = host.id;
        expect(backupBlocker(s, other)).toMatch(/held to their contract/);
      }
      for (const blocker of [trainingBlocker(s, host), talentBlocker(s, host)]) expect(blocker).toMatch(/held to their contract/);
      expect(freeHands(s).some((f) => f.employee.id === host.id)).toBe(false);
    });

    it('is not poached and has a thought of their own', () => {
      const { s, host } = held();
      host.fame = 90;
      host.courtedOn = null;
      for (let i = 0; i < 30; i++) {
        s.poachOffers = [];
        rivalPoachAttempt(s, new Rng(i));
        expect(s.poachOffers.some((o) => o.hostId === host.id)).toBe(false);
      }
      expect(thoughtsOf(s, host).some((t) => t.kind === 'held')).toBe(true);
      expect(thoughtsOf(s, host).some((t) => t.kind === 'noShow')).toBe(false);
    });
  });
});
