import { describe, expect, it } from 'vitest';
import { HOST_CONTRACTS, LEGAL, POACH, RIVALRY } from '../config/balance';
import { getGenre } from '../config/genres';
import { assignDesk, agreeRivalHost, declinePoachOffer, hire, matchPoachOffer, poachHost, takeOverRival, type ActionResult } from './actions';
import { refreshRivalShows } from './rivals';
import { sensibleBot } from './bots';
import { toDay } from './calendar';
import { createInitialState } from './newGame';
import { unlockAll } from './unlocks';
import { DUE } from './guide';
import { unmetDemands } from './demands';
import { ownDesk, workplacesIn } from './office';
import { pickWeighted, hostGivesNotice, hostLeaves, poachCooldown, poachTargets, resolvePoachOffers, resolvePoolOffers, rivalContractEnds, rivalHostSkill, runAgreedHosts, rivalManagerOffer, rivalPoachAttempt, rivalPoolOffer } from './poaching';
import type { GameState } from './state';
import { advance, tick } from './tick';
import { withoutContracts, withoutRecordRooms } from './fixtures';
import { Rng } from './rng';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}
const error = (result: ActionResult) => (result.ok ? 'no error' : result.error);

/** The sensible bot's station, moved to a date, with money to spend. */
function station(year = 1970, month = 1, dayOfMonth = 1): GameState {
  const s = withoutContracts(structuredClone(unlockAll(sensibleBot(createInitialState(1)))));
  s.day = toDay(year, month, dayOfMonth);
  s.money = 1_000_000;
  return s;
}

describe('host poaching', () => {
  /** A station with one famous host, played until a rival makes them an offer. */
  function withOffer(): GameState {
    let s = station();
    const star = s.employees.find((e) => e.role === 'host')!.id;
    for (let i = 0; i < 3_000 && s.poachOffers.length === 0; i++) {
      for (const e of s.employees) if (e.role === 'host') e.fame = e.id === star ? 90 : 0;
      s = tick(s);
    }
    return s;
  }

  it('rivals make famous hosts an offer the player can match', () => {
    const s = withOffer();
    const offer = s.poachOffers[0]!;
    const host = s.employees.find((e) => e.id === offer.hostId)!;
    expect(host.fame).toBeGreaterThanOrEqual(POACH.minFame);
    expect(offer.salary).toBeGreaterThan(host.salary);
    expect(offer.expiresOn).toBe(s.day + POACH.answerDays);
    expect(s.messages.some((m) => m.kind === 'danger' && m.text.includes(host.name))).toBe(true);

    const kept = ok(matchPoachOffer(s, offer.id));
    expect(kept.poachOffers).toHaveLength(0);
    expect(kept.employees.find((e) => e.id === host.id)!.salary).toBe(offer.salary);
    expect(advance(kept, POACH.answerDays + 1).employees.some((e) => e.id === host.id)).toBe(true);
  });

  it('a host whose offer isn’t matched works out a month’s notice, then leaves for the rival', () => {
    const s = withOffer();
    const offer = s.poachOffers[0]!;
    const host = s.employees.find((e) => e.id === offer.hostId)!;
    const hosted = s.shows.filter((x) => x.hostId === host.id).map((x) => x.id);
    expect(hosted.length).toBeGreaterThan(0);
    expect(advance(s, POACH.answerDays - 1).employees.some((e) => e.id === host.id)).toBe(true);

    for (const signed of [advance(s, POACH.answerDays), ok(declinePoachOffer(s, offer.id))]) {
      // Signed, and still presenting until the notice is over (0.14.0).
      expect(signed.poachOffers).toHaveLength(0);
      const leaving = signed.employees.find((e) => e.id === host.id)!;
      expect(leaving.leaving).toEqual({ on: expect.any(Number), rivalId: offer.rivalId });
      expect(leaving.leaving!.on - signed.day).toBeGreaterThanOrEqual(POACH.noticeDays - 1);
      expect(signed.shows.filter((x) => hosted.includes(x.id)).every((x) => x.hostId === host.id)).toBe(true);
      expect(signed.messages.some((m) => m.text.includes('works out the month'))).toBe(true);
      expect(advance(signed, POACH.noticeDays - 2).employees.some((e) => e.id === host.id)).toBe(true);

      const gone = advance(signed, POACH.noticeDays);
      expect(gone.employees.some((e) => e.id === host.id)).toBe(false);
      expect(gone.poachOffers).toHaveLength(0);
      expect(gone.shows.filter((x) => hosted.includes(x.id)).every((x) => x.hostId === null)).toBe(true);
      const rival = gone.rivals.find((r) => r.id === offer.rivalId)!;
      expect(rival.channels.flatMap((c) => c.schedule).some((x) => x.hostName === host.name)).toBe(true);
    }
  });

  it('the player can sign a rival host for a fee, once a season', () => {
    const s = station();
    const targets = poachTargets(s);
    expect(targets.length).toBeGreaterThan(10);
    expect(targets.every((t) => getGenre(t.show.genre).kind === 'produced' && t.show.hostName !== '')).toBe(true);
    const target = targets[0]!;
    expect(target.skill).toBe(rivalHostSkill(target.show, s));
    expect(target.fee).toBe(target.salary * POACH.signingMonths);

    const signed = ok(poachHost(s, target.channel.id, target.slot));
    const host = signed.employees.at(-1)!;
    expect(host).toMatchObject({ name: target.show.hostName, role: 'host', skill: target.skill, fame: target.show.hostFame, salary: target.salary, specialties: [target.show.genre] });
    expect(s.money - signed.money).toBe(target.fee);
    const left = signed.rivals.find((r) => r.id === target.rival.id)!.channels.find((c) => c.id === target.channel.id)!.schedule[target.slot]!;
    expect(left.hostName).not.toBe(target.show.hostName);
    expect(left.quality).toBeCloseTo(target.show.quality * POACH.rivalLoss);

    const other = poachTargets(signed)[0]!;
    expect(poachCooldown(signed)).toBe(POACH.cooldownDays);
    expect(error(poachHost(signed, other.channel.id, other.slot))).toMatch(/Word gets around/);
    const later = { ...signed, day: signed.day + POACH.cooldownDays };
    expect(poachHost(later, other.channel.id, other.slot).ok).toBe(true);
    expect(error(poachHost({ ...s, money: 0 }, target.channel.id, target.slot))).toMatch(/Not enough money/);
  });
});

describe('rival hosts’ contracts: sign now or wait (#553)', () => {
  /** A target with at least `min` shows left on its contract, and not the first. */
  function targetWith(s: GameState, min: number) {
    return poachTargets(s).find((t) => t.showsLeft >= min)!;
  }

  it('a rival host’s contract end is the same at every call, the next end from today, and one of the lengths', () => {
    const s = station();
    const t = poachTargets(s)[0]!;
    expect(rivalContractEnds(s, t.rival.id, t.show.hostName)).toBe(t.endsOn);
    expect(rivalContractEnds(s, t.rival.id, t.show.hostName)).toBe(t.endsOn);
    expect(t.showsLeft).toBeGreaterThan(0);
    expect(t.showsLeft).toBeLessThanOrEqual(Math.max(...HOST_CONTRACTS.lengths));
    // The rival renews it: the end stays the same until it comes, and then the next one is a length on.
    for (let day = s.day; day < s.day + 1_200; day++) {
      const ends = rivalContractEnds({ seed: s.seed, day }, t.rival.id, t.show.hostName);
      expect(ends).toBeGreaterThan(day);
      expect(ends - day).toBeLessThanOrEqual(Math.max(...HOST_CONTRACTS.lengths));
      const next = rivalContractEnds({ seed: s.seed, day: day + 1 }, t.rival.id, t.show.hostName);
      if (day + 1 < ends) expect(next).toBe(ends);
      else expect(next).toBeGreaterThan(ends);
    }
  });

  it('a target says what the rival could claim: nothing with fewer than the notice days left', () => {
    const s = station();
    const targets = poachTargets(s);
    for (const t of targets) {
      expect(t.endsOn - s.day).toBe(t.showsLeft);
      if (t.showsLeft < HOST_CONTRACTS.noticeDays) expect(t.claim).toBe(0);
      else expect(t.claim).toBeGreaterThan(0);
    }
  });

  it('signing now files a case against you with the chance, for the claim', () => {
    const s = station();
    const t = targetWith(s, HOST_CONTRACTS.noticeDays);
    const sure = LEGAL.contract.rivalSueChance;
    try {
      LEGAL.contract.rivalSueChance = 1;
      const sued = ok(poachHost(s, t.channel.id, t.slot));
      expect(sued.lawsuits).toHaveLength(1);
      expect(sued.lawsuits[0]).toMatchObject({ rivalId: t.rival.id, claim: t.claim, showName: t.show.hostName, source: 'contract' });
      LEGAL.contract.rivalSueChance = 0;
      expect(ok(poachHost(s, t.channel.id, t.slot)).lawsuits).toHaveLength(0);
    } finally {
      LEGAL.contract.rivalSueChance = sure;
    }
  });

  it('the claim is half the new pay for the shows left, at most six months, to €1,000', () => {
    const s = station();
    const t = targetWith(s, HOST_CONTRACTS.noticeDays);
    const uncapped = (t.showsLeft * t.salary * HOST_CONTRACTS.breakShare) / 30;
    expect(t.claim).toBe(Math.round(Math.min(uncapped, t.salary * HOST_CONTRACTS.breakMaxMonths) / 1000) * 1000);
  });

  it('signing a host with few shows left risks no claim', () => {
    const s = station();
    const t = poachTargets(s).find((x) => x.showsLeft < HOST_CONTRACTS.noticeDays);
    if (!t) return;
    const sure = LEGAL.contract.rivalSueChance;
    try {
      LEGAL.contract.rivalSueChance = 1;
      expect(ok(poachHost(s, t.channel.id, t.slot)).lawsuits).toHaveLength(0);
    } finally {
      LEGAL.contract.rivalSueChance = sure;
    }
  });

  describe('agreeing to wait', () => {
    function agreed() {
      const s = station();
      const t = poachTargets(s)[0]!;
      const after = ok(agreeRivalHost(s, t.channel.id, t.slot));
      return { s, t, after };
    }

    it('costs half the fee now, fixes the pay, counts as a signing and leaves the host out of the targets', () => {
      const { s, t, after } = agreed();
      expect(s.money - after.money).toBe(Math.round(t.fee * POACH.waitFeeShare));
      expect(after.agreedHosts).toEqual([{ id: expect.any(String), name: t.show.hostName, fame: t.show.hostFame, genre: t.show.genre, skill: t.skill, salary: t.salary, rivalId: t.rival.id, rivalName: t.rival.name, on: t.endsOn }]);
      expect(after.lastPoachDay).toBe(s.day);
      expect(poachTargets(after).some((x) => x.show.hostName === t.show.hostName && x.rival.id === t.rival.id)).toBe(false);
      expect(error(agreeRivalHost(after, t.channel.id, t.slot))).toMatch(/Word gets around|can’t be signed/);
      expect(after.employees.some((e) => e.name === t.show.hostName)).toBe(false);
      expect(error(agreeRivalHost({ ...s, money: 0 }, t.channel.id, t.slot))).toMatch(/Not enough money/);
    });

    it('joins on the day, at the pay agreed, and the rival’s show loses them then, with no claim', () => {
      const { t, after } = agreed();
      const before = advance(after, t.showsLeft - 1);
      expect(before.employees.some((e) => e.name === t.show.hostName)).toBe(false);
      expect(before.rivals.flatMap((r) => r.channels).flatMap((c) => c.schedule).some((x) => x.hostName === t.show.hostName)).toBe(true);
      const joined = advance(after, t.showsLeft);
      const host = joined.employees.find((e) => e.name === t.show.hostName)!;
      expect(host).toMatchObject({ role: 'host', salary: t.salary, skill: t.skill, fame: t.show.hostFame });
      expect(joined.agreedHosts).toEqual([]);
      expect(joined.lawsuits.some((l) => l.rivalId)).toBe(false);
      expect(joined.rivals.flatMap((r) => r.channels).flatMap((c) => c.schedule).some((x) => x.hostName === t.show.hostName)).toBe(false);
    });

    it('still joins when the rival is gone', () => {
      const { t, after } = agreed();
      after.rivals = after.rivals.filter((r) => r.id !== t.rival.id);
      after.day = t.endsOn;
      runAgreedHosts(after);
      expect(after.employees.some((e) => e.name === t.show.hostName)).toBe(true);
      expect(after.agreedHosts).toEqual([]);
    });

    it('stays on the rival’s new show at a season change, even a low-fame host on the weakest show', () => {
      const { t, after } = agreed();
      const show = after.rivals.find((r) => r.id === t.rival.id)!.channels.find((c) => c.id === t.channel.id)!.schedule[t.slot]!;
      show.hostFame = 0;
      show.quality = 0;
      refreshRivalShows(after, new Rng(5));
      const now = after.rivals.find((r) => r.id === t.rival.id)!.channels.find((c) => c.id === t.channel.id)!.schedule[t.slot]!;
      expect(now.name).not.toBe(show.name);
      expect(now.hostName).toBe(t.show.hostName);
    });

    it('is not taken by a host who joins the rival, and comes with a whole takeover at the agreed pay', () => {
      const { t, after } = agreed();
      const rival = after.rivals.find((r) => r.id === t.rival.id)!;
      // Another host joins that rival, and the agreed host's show is the weakest of its medium: it is not the one they take.
      rival.channels.flatMap((c) => c.schedule).find((x) => x.hostName === t.show.hostName)!.quality = 0;
      const leaver = after.employees.find((e) => e.role === 'host')!;
      leaver.specialties = [t.show.genre];
      leaver.leaving = { on: after.day, rivalId: rival.id };
      hostLeaves(after, leaver.id);
      const hosts = rival.channels.flatMap((c) => c.schedule).map((x) => x.hostName);
      expect(hosts).toContain(t.show.hostName);
      expect(hosts).toContain(leaver.name);
    });

    it('comes with a whole takeover at the agreed pay, once, and the agreement is closed', () => {
      const { t, after } = agreed();
      const big = unlockAll(after);
      big.money = 1e12;
      const result = takeOverRival(big, t.rival.id, []);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const joined = result.state.employees.filter((e) => e.name === t.show.hostName);
      expect(joined).toHaveLength(1);
      expect(joined[0]!.salary).toBe(t.salary);
      expect(result.state.agreedHosts).toEqual([]);
    });
  });
});

describe('a host who leaves for a rival pays a contract fine (#551)', () => {
  /** A station whose first host has given notice to the first rival, with `left` shows left on a contract at the day they go. */
  function leaving(left: number | null) {
    const s = station();
    const host = s.employees.find((e) => e.role === 'host')!;
    host.salary = 3_000;
    host.leaving = { on: s.day, rivalId: s.rivals[0]!.id };
    if (left === null) delete host.contract;
    else host.contract = { shows: 365, endsOn: s.day + left };
    return { s, host };
  }

  it('pays you for the shows left, booked apart from revenue, with a message naming the amount', () => {
    const { s, host } = leaving(60);
    const rivalMoney = s.rivals[0]!.money;
    const money = s.money;
    hostLeaves(s, host.id);
    expect(s.money - money).toBe(3_000);
    expect(s.ledger.contractFines).toBe(3_000);
    expect(s.ledger.revenue).toBe(0);
    expect(s.rivals[0]!.money).toBe(rivalMoney);
    expect(s.messages.some((m) => m.text.includes('pay you €3,000'))).toBe(true);
  });

  it('is capped at six months of pay, and nothing is paid without a contract or past its end', () => {
    const capped = leaving(400);
    hostLeaves(capped.s, capped.host.id);
    expect(capped.s.ledger.contractFines).toBe(3_000 * 6);
    for (const left of [null, 0]) {
      const { s, host } = leaving(left);
      hostLeaves(s, host.id);
      expect(s.ledger.contractFines).toBe(0);
      expect(s.messages.some((m) => m.text.includes('pay you'))).toBe(false);
    }
  });
});

describe('a host who leaves for a rival opens a claim on it (#552)', () => {
  it('opens a claim for the fine, open for 90 days, and the mail says where to sue', () => {
    const s = station();
    const host = s.employees.find((e) => e.role === 'host')!;
    host.salary = 3_000;
    host.leaving = { on: s.day, rivalId: s.rivals[0]!.id };
    host.contract = { shows: 365, endsOn: s.day + 60 };
    hostLeaves(s, host.id);
    expect(s.contractClaims).toEqual([{ id: expect.any(String), hostName: host.name, rivalId: s.rivals[0]!.id, claim: 3_000, until: s.day + 90 }]);
    expect(s.messages.some((m) => m.text.includes('you can sue'))).toBe(true);
  });

  it('opens none for a host without a contract', () => {
    const s = station();
    const host = s.employees.find((e) => e.role === 'host')!;
    host.leaving = { on: s.day, rivalId: s.rivals[0]!.id };
    delete host.contract;
    hostLeaves(s, host.id);
    expect(s.contractClaims).toEqual([]);
  });
});

describe('rivals poach on purpose (#413)', () => {
  /** A radio channel of yours with two famous hosts (one on a quiet show, one on a big one), a weekly report, and every rival's radio channel meeting it. */
  function aimed(roll = 0) {
    const s = station(1980, 2, 1);
    const first = s.employees.find((e) => e.role === 'host')!;
    const second = { ...structuredClone(first), id: 'host-b', name: 'Bea Big' };
    s.employees.push(second);
    for (const h of [first, second]) Object.assign(h, { fame: 90, salary: 100, leaving: null, courtedOn: null });
    s.channels = [{ id: 'me', name: 'My Radio', medium: 'radio', managerId: null, schedule: ['a', 'b', null, null, null], reputation: {}, social: null, adMinutes: 10 } as never];
    s.shows = [
      { id: 'a', name: 'Quiet Hour', genre: 'top40', hostId: first.id, staffIds: [], writerIds: [], editorIds: [], studioId: null, quality: 0.8 },
      { id: 'b', name: 'Big Show', genre: 'top40', hostId: second.id, staffIds: [], writerIds: [], editorIds: [], studioId: null, quality: 0.8 },
    ] as never;
    s.licenses = [{ id: 'l', regionId: 'north', medium: 'radio', channelId: 'me', price: 0, expiresOn: 99999 } as never];
    for (const r of s.rivals) {
      r.rivalry = 0;
      for (const c of r.channels.filter((c) => c.medium === 'radio')) c.regionIds = ['north'];
    }
    const slot = (listeners: number) => ({ programName: 'x', listeners, share: 0 });
    s.weeklyReports = [
      { fromDay: s.day - 7, days: 7, channels: [{ channelId: 'me', name: 'My Radio', ownerId: 'player', isPlayer: true, medium: 'radio', slots: [slot(100), slot(900), slot(0), slot(0), slot(0)], regionListeners: {}, audienceListeners: {}, revenue: 0 }] as never },
    ];
    s.poachOffers = [];
    s.messages = [];
    const news = s.rivals.find((r) => r.personality === 'news')!;
    news.rivalry = 1;
    news.money = RIVALRY.startMoney.news * 2;
    let draws = 0;
    const rng = { next: () => (draws++, roll), int: (min: number) => min, pick: <T>(items: readonly T[]) => items[0]! } as unknown as Rng;
    return { s, news, first, second, rng, draws: () => draws };
  }

  it('an aimed offer picks the host whose shows take the most listeners, and draws only the roll', () => {
    const { s, news, second, rng, draws } = aimed();
    rivalPoachAttempt(s, rng);
    const offer = s.poachOffers[0]!;
    expect(offer).toMatchObject({ hostId: second.id, rivalId: news.id });
    expect(offer.fee).toBe(offer.salary * POACH.rivalFeeMonths);
    expect(draws()).toBe(1);
    const text = s.messages.at(-1)!.text;
    expect(text).toContain('signing fee');
    expect(text).toContain('Big Show');
  });

  it('the rival pays the fee from its money when the host gives notice', () => {
    const { s, news, rng } = aimed();
    rivalPoachAttempt(s, rng);
    const offer = s.poachOffers[0]!;
    const before = news.money;
    hostGivesNotice(s, offer);
    expect(news.money).toBe(before - offer.fee!);
    news.money = 10;
    const again = { ...offer, id: 'po-x' };
    s.poachOffers.push(again);
    hostGivesNotice(s, again);
    expect(news.money).toBe(0);
  });

  it('a rival that cannot pay makes no aimed offer', () => {
    const { s, news, rng } = aimed(0.2);
    news.money = 0;
    rivalPoachAttempt(s, rng);
    expect(s.poachOffers).toEqual([]);
  });

  it('a watching rival tries up to twice as often', () => {
    const roll = POACH.monthlyChance * 1.5;
    const full = aimed(roll);
    rivalPoachAttempt(full.s, full.rng);
    expect(full.s.poachOffers).toHaveLength(1);
    const half = aimed(roll);
    half.news.rivalry = RIVALRY.watch + 0.01;
    rivalPoachAttempt(half.s, half.rng);
    expect(half.s.poachOffers).toEqual([]);
  });

  it('a host whose offer you matched is left alone by every rival for restDays', () => {
    const { s, first, second, rng } = aimed();
    first.courtedOn = s.day - 10;
    second.courtedOn = s.day - 10;
    rivalPoachAttempt(s, rng);
    expect(s.poachOffers).toEqual([]);
    second.courtedOn = s.day - POACH.restDays;
    rivalPoachAttempt(s, rng);
    expect(s.poachOffers[0]!.hostId).toBe(second.id);
  });

  it('matching an offer starts the rest', () => {
    const { s, second, rng } = aimed();
    rivalPoachAttempt(s, rng);
    const kept = ok(matchPoachOffer(s, s.poachOffers[0]!.id));
    expect(kept.employees.find((e) => e.id === second.id)!.courtedOn).toBe(s.day);
  });

  it('a rival that ignores you keeps the old path, with its draws and no fee', () => {
    const { s, news, rng, draws } = aimed();
    news.rivalry = 0;
    rivalPoachAttempt(s, rng);
    expect(s.poachOffers).toHaveLength(1);
    expect(s.poachOffers[0]!.fee).toBeUndefined();
    // The roll, the host pick (one `next`, as `rng.pick` makes in a real stream; this fake's `pick` draws nothing) and the premium.
    expect(draws()).toBe(3);
  });
});

// From version014.
{
  /** A radio station from the sensible test player, a month on the air, with everything open, money to spare and two floors. */
  const station = (days = 30): GameState => {
    // Without the library and post room the bot keeps its records in (0.18.0): the tests below build rooms where the game proposes them.
    const s = structuredClone(withoutRecordRooms(unlockAll(advance(sensibleBot(createInitialState(1)), days))));
    s.money = 5_000_000;
    s.floorsUnlocked = 2;
    return s;
  };

  describe('version 0.14.0', () => {
    describe('a month’s notice (R107)', () => {
      it('a host who is leaving is not courted again', () => {
        const s = structuredClone(station());
        for (const host of s.employees.filter((e) => e.role === 'host')) {
          host.fame = 90;
          host.leaving = { on: s.day + POACH.noticeDays, rivalId: s.rivals[0]!.id };
        }
        // A roll that always says yes.
        const yes = { next: () => 0, int: (min: number) => min, pick: <T>(items: readonly T[]) => items[0]! } as unknown as Rng;
        rivalPoachAttempt(s, yes);
        expect(s.poachOffers).toEqual([]);
      });
    });
  });
}

describe('a rival’s offer in the hiring pool (#415)', () => {
  /** A radio channel of yours, a pool with two hosts (fame 22 and 25) and a rival that fights you with money. */
  function pooled() {
    const s = station(1980, 3, 1);
    const base = s.employees.find((e) => e.role === 'host')!;
    const person = (id: string, fame: number) => ({ ...structuredClone(base), id, name: `Host ${id}`, fame, skill: 60, salary: 1000, foundFor: null, rivalOffer: null }) as never as GameState['candidates'][number];
    s.candidates = [person('c1', 22), person('c2', 25)];
    s.channels = [{ id: 'me', name: 'My Radio', medium: 'radio', managerId: null, schedule: [null, null, null, null, null], reputation: {}, social: null, adMinutes: 10 } as never];
    s.licenses = [{ id: 'l', regionId: 'north', medium: 'radio', channelId: 'me', price: 0, expiresOn: 99999 } as never];
    for (const r of s.rivals) {
      r.rivalry = 0;
      for (const c of r.channels.filter((c) => c.medium === 'radio')) c.regionIds = ['north'];
    }
    const news = s.rivals.find((r) => r.personality === 'news')!;
    news.rivalry = 1;
    news.money = RIVALRY.startMoney.news * 2;
    s.messages = [];
    s.headlines = [];
    return { s, news };
  }
  const noOffer = (s: GameState) => s.candidates.every((c) => !c.rivalOffer);

  it('only a rival that fights you makes an offer', () => {
    const { s, news } = pooled();
    news.rivalry = RIVALRY.watch + 0.01;
    rivalPoolOffer(s);
    expect(noOffer(s)).toBe(true);
  });

  it('it picks the most famous host, raises the salary and sets the 15th', () => {
    const { s, news } = pooled();
    rivalPoolOffer(s);
    expect(s.candidates.find((c) => c.id === 'c1')!.rivalOffer).toBeFalsy();
    const host = s.candidates.find((c) => c.id === 'c2')!;
    expect(host.rivalOffer).toEqual({ rivalId: news.id, on: toDay(1980, 3, POACH.poolDay) });
    expect(host.salary).toBe(Math.round((1000 * POACH.poolRaise) / 50) * 50);
    expect(s.messages.at(-1)!.text).toContain('14 Mar 1980');
  });

  it('there is one offer a month', () => {
    const { s } = pooled();
    rivalPoolOffer(s);
    rivalPoolOffer(s);
    expect(s.candidates.filter((c) => c.rivalOffer)).toHaveLength(1);
  });

  it('a host who is not famous enough, or whom a recruiter found, gets no offer', () => {
    const { s } = pooled();
    s.candidates[1]!.foundFor = 'e1';
    s.candidates[0]!.fame = POACH.poolFame - 1;
    rivalPoolOffer(s);
    expect(noOffer(s)).toBe(true);
  });

  it('no offer in a medium you do not share with the rival', () => {
    const { s } = pooled();
    for (const r of s.rivals) for (const c of r.channels) c.regionIds = ['coast'];
    rivalPoolOffer(s);
    expect(noOffer(s)).toBe(true);
  });

  it('no offer from a rival that is short of money', () => {
    const { s, news } = pooled();
    news.money = 0;
    rivalPoolOffer(s);
    expect(noOffer(s)).toBe(true);
  });

  it('on the 15th the host joins the rival’s weakest show and the rival pays the fee', () => {
    const { s, news } = pooled();
    rivalPoolOffer(s);
    const host = s.candidates.find((c) => c.rivalOffer)!;
    const before = news.money;
    s.day = toDay(1980, 3, POACH.poolDay - 1);
    resolvePoolOffers(s);
    expect(s.candidates).toContain(host);
    s.day += 1;
    resolvePoolOffers(s);
    expect(s.candidates).not.toContain(host);
    expect(news.money).toBe(before - host.salary * POACH.rivalFeeMonths);
    expect(news.channels.flatMap((c) => c.schedule).some((show) => show.hostName === host.name)).toBe(true);
    expect(s.headlines.at(-1)!.text).toContain(`${host.name} signs with`);
  });

  it('hiring the host first keeps them from the rival, at the raised salary', () => {
    const { s, news } = pooled();
    s.employees = s.employees.filter((e) => e.role !== 'host');
    rivalPoolOffer(s);
    const host = s.candidates.find((c) => c.rivalOffer)!;
    const hired = ok(hire(s, host.id));
    const employee = hired.employees.find((e) => e.id === host.id)!;
    expect(employee.salary).toBe(host.salary);
    expect('rivalOffer' in employee).toBe(false);
    expect(hired.headlines.at(-1)!.text).toContain(`turns down ${news.name}`);
  });

  it('draws no random numbers', () => {
    const a = pooled().s;
    const before = a.rngState;
    rivalPoolOffer(a);
    expect(a.rngState).toBe(before);
  });
});

describe('rivals poach managers (#511)', () => {
  /** A station whose channel manager has the given skill, and with a head of Sales of the given skill if there is one (a head needs no desk to be courted). */
  function managed(skill: number, headSkill = 0): GameState {
    const s = station();
    for (const e of s.employees) if (e.role === 'channelManager') e.skill = skill;
    if (headSkill > 0) {
      s.employees.push({ ...structuredClone(s.employees[0]!), id: 'head', name: 'Head', role: 'manager', department: 'sales', skill: headSkill, desk: null, away: null, trainingUntil: null, leaving: null });
    }
    for (const e of s.employees) e.salary = 100;
    return s;
  }

  /** Runs the monthly attempt on each day of a few years until it makes an offer. */
  function until(s: GameState, days = 1_500): GameState {
    for (let i = 0; i < days && s.poachOffers.length === 0; i++) {
      s.day += 1;
      rivalManagerOffer(s);
    }
    return s;
  }

  it('offers a channel manager above skill 70 more money, with the same answer time as for a host', () => {
    const s = until(managed(90));
    const offer = s.poachOffers[0]!;
    const manager = s.employees.find((e) => e.id === offer.hostId)!;
    expect(manager.role).toBe('channelManager');
    expect(offer.salary).toBeGreaterThan(manager.salary);
    expect(offer.expiresOn).toBe(s.day + POACH.answerDays);
    const channel = s.channels.find((c) => c.managerId === manager.id)!;
    expect(s.messages.at(-1)!.text).toContain(`${manager.name}, your channel manager`);
    expect(s.messages.at(-1)!.text).toContain(`${channel.name} goes off the air without them`);
  });

  it('also offers a head of a department, but never anyone at skill 70 or less, nor a talent manager', () => {
    expect(until(managed(70), 3_000).poachOffers).toEqual([]);
    const head = until(managed(60, 95));
    expect(head.employees.find((e) => e.id === head.poachOffers[0]!.hostId)!.department).toBe('sales');
    const talent = managed(60);
    talent.employees.push({ ...structuredClone(talent.employees[0]!), id: 'talent', role: 'talentManager', skill: 99, salary: 100, away: null, leaving: null });
    expect(until(talent, 3_000).poachOffers).toEqual([]);
  });

  it('courts a head of Facilities like any other head (#600)', () => {
    const s = managed(60, 95);
    s.employees.find((e) => e.id === 'head')!.department = 'facilities';
    const offered = until(s);
    const head = offered.employees.find((e) => e.id === offered.poachOffers[0]!.hostId)!;
    expect(head.department).toBe('facilities');
    expect(offered.messages.at(-1)!.text).toContain('head of Facilities');
  });

  it('makes one offer at a time, and leaves one you matched alone for a while', () => {
    const s = managed(90);
    s.poachOffers.push({ id: 'po-x', hostId: 'nobody', rivalId: s.rivals[0]!.id, salary: 1, expiresOn: s.day + 99 });
    until(s, 1_500);
    expect(s.poachOffers).toHaveLength(1);
    const matched = managed(90);
    for (const e of matched.employees) if (e.role === 'channelManager') e.courtedOn = matched.day + 5_000;
    expect(until(matched, 1_500).poachOffers).toEqual([]);
  });

  it('draws no random numbers from the game’s own stream, and the same day gives the same answer', () => {
    const a = managed(90);
    const before = a.rngState;
    until(a);
    expect(a.rngState).toBe(before);
    expect(until(managed(90)).poachOffers).toEqual(a.poachOffers);
  });

  describe('demands not met (#671)', () => {
    /** Offers made in `days` days of rolls, each cleared at once. The manager has a desk and an office that meets every demand, or none. */
    function offersIn(met: boolean, days = 3_000): number {
      let s = managed(90);
      if (met) {
        const manager = s.employees.find((e) => e.role === 'channelManager')!;
        s = ok(assignDesk(s, manager.id, s.rooms.filter((r) => r.type === 'managementOffice').flatMap(workplacesIn)[0]!.id));
        const room = ownDesk(s, s.employees.find((e) => e.id === manager.id)!)!.room;
        room.parts = undefined;
        room.w = 6;
        room.h = 4;
        s.floorsUnlocked = room.floor;
        room.furniture.push({ id: 'art', type: 'oilPainting', x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: s.day });
        // Above 85 they want a parking space of their own too (#673).
        s.employees.find((e) => e.id === manager.id)!.parkingBay = 0;
        expect(unmetDemands(s, s.employees.find((e) => e.id === manager.id)!)).toBe(0);
      }
      let offers = 0;
      for (let i = 0; i < days; i++) {
        s.day += 1;
        rivalManagerOffer(s);
        offers += s.poachOffers.length;
        s.poachOffers = [];
      }
      return offers;
    }

    it('make an offer likelier', () => {
      const met = offersIn(true);
      const unmet = offersIn(false);
      expect(met).toBeGreaterThan(0);
      expect(unmet).toBeGreaterThan(met * 1.5);
    });

    it('pick the very same index as rng.pick when every weight is equal, so the game’s main stream does not move', () => {
      const items = ['a', 'b', 'c', 'd', 'e'];
      for (let seed = 1; seed <= 200; seed++) {
        expect(pickWeighted(new Rng(seed), items, () => 1)).toBe(new Rng(seed).pick(items));
      }
      const a = new Rng(7);
      const b = new Rng(7);
      pickWeighted(a, items, () => 1);
      b.pick(items);
      expect(a.next()).toBe(b.next());
    });

    it('weigh a pick toward whoever has more unmet', () => {
      const items = ['wants', 'content'];
      let wants = 0;
      for (let seed = 1; seed <= 400; seed++) if (pickWeighted(new Rng(seed), items, (i) => (i === 'wants' ? 4 : 1)) === 'wants') wants++;
      expect(wants).toBeGreaterThan(260);
    });
  });

  it('a manager whose offer you let go works out the notice, then leaves: the channel is off the air, the rival gains no show', () => {
    const s = until(managed(90));
    const offer = s.poachOffers[0]!;
    const manager = s.employees.find((e) => e.id === offer.hostId)!;
    const channel = s.channels.find((c) => c.managerId === manager.id)!;
    const shows = JSON.stringify(s.rivals.find((r) => r.id === offer.rivalId)!.channels.map((c) => c.schedule));
    const signed = ok(declinePoachOffer(s, offer.id));
    expect(signed.employees.find((e) => e.id === manager.id)!.leaving).toEqual({ on: signed.day + POACH.noticeDays, rivalId: offer.rivalId });
    expect(signed.messages.at(-1)!.text).toContain(`${manager.name}, your channel manager, has signed with`);
    expect(signed.messages.at(-1)!.text).toContain(`${channel.name} goes off the air`);
    signed.day += POACH.noticeDays;
    resolvePoachOffers(signed);
    expect(signed.employees.some((e) => e.id === manager.id)).toBe(false);
    expect(signed.channels.find((c) => c.id === channel.id)!.managerId).toBeNull();
    expect(signed.messages.at(-1)!.text).toContain(`${channel.name} is off the air`);
    expect(JSON.stringify(signed.rivals.find((r) => r.id === offer.rivalId)!.channels.map((c) => c.schedule))).toBe(shows);
  });

  it('matching the offer keeps them on the new salary', () => {
    const s = until(managed(90));
    const offer = s.poachOffers[0]!;
    const kept = ok(matchPoachOffer(s, offer.id));
    expect(kept.employees.find((e) => e.id === offer.hostId)!.salary).toBe(offer.salary);
    expect(kept.employees.find((e) => e.id === offer.hostId)!.courtedOn).toBe(kept.day);
  });

  it('Penny’s hints about hosts do not fire for a manager, and still do for a host', () => {
    const s = until(managed(90));
    expect(DUE.poaching!(s)).toBe(false);
    const signed = ok(declinePoachOffer(s, s.poachOffers[0]!.id));
    expect(DUE.notice!(signed)).toBe(false);
    const host = withHostOffer();
    expect(DUE.poaching!(host)).toBe(true);
    expect(DUE.notice!(ok(declinePoachOffer(host, host.poachOffers[0]!.id)))).toBe(true);
  });

  /** A host with an offer from a rival, made by hand. */
  function withHostOffer(): GameState {
    const s = station();
    const star = s.employees.find((e) => e.role === 'host')!;
    s.poachOffers.push({ id: 'po-h', hostId: star.id, rivalId: s.rivals[0]!.id, salary: star.salary * 2, expiresOn: s.day + POACH.answerDays });
    return s;
  }
});
