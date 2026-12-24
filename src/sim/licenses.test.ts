import { describe, expect, it } from 'vitest';
import { ACTIVE_REGIONS, DIFFICULTIES, HOME_REGION, LICENSE_RAMP, LICENSE_RISE, RENEWAL, RIVALRY, SISTER_REPUTATION, STARTING_MONEY } from '../config/balance';
import { toDay } from './calendar';
import { startReputation, licenseMonthly, licenseSlots, nextTvLicenseYear, freeLicenses, licensePrice, licenseRamp, LIST_PRICES, playerAuctionReserve, playerLicenseCost, playerLicenseMonthly, playerLicensePrice, safeRenewalBid } from './licenses';
import { createInitialState } from './newGame';
import { unlockAll } from './unlocks';
import { furnitureSpec, STUDIO_REQUIREMENTS, type FurnitureType, type RoomType } from '../config/office';
import { buyLicense, createChannel, hire, setChannelManager, setRoomType, type ActionResult } from './actions';
import { addMissingEquipment, autoPlaceFurniture, rentRoom, setUpMasterControl, setUpPostRoom } from './fixtures';
import { sensibleBot } from './bots';
import { isManager } from './office';
import { monthlyCosts } from './economy';
import type { GameState, Person } from './state';

describe('when the next TV license comes (#136)', () => {
  it('names the next listed year, and none after the last', () => {
    expect(nextTvLicenseYear('north', toDay(1970, 1, 1))).toBe(1971);
    expect(nextTvLicenseYear('north', toDay(1972, 6, 1))).toBe(1977);
    expect(nextTvLicenseYear('highlands', toDay(1979, 1, 1))).toBeUndefined();
  });

  it('gives every region a second TV license by the end of 1972, and the Capital a third', () => {
    const day = toDay(1972, 12, 31);
    for (const region of ACTIVE_REGIONS) expect(licenseSlots('tv', region, day)).toBeGreaterThanOrEqual(region === 'capital' ? 3 : 2);
  });
});

// From phase2.
describe('licenses', () => {
  it('leaves at least one license free in every region at the start', () => {
    const s = unlockAll(createInitialState(1));
    for (const region of ACTIVE_REGIONS) expect(freeLicenses(s, 'radio', region)).toBeGreaterThanOrEqual(1);
  });

  it('adds licenses as regions grow', () => {
    expect(licenseSlots('radio', 'capital', 30 * 365)).toBeGreaterThan(licenseSlots('radio', 'capital', 0));
  });
});

// From phase3.
function ok(result: ActionResult): GameState & { lastId?: string } {
  if (!result.ok) throw new Error(result.error);
  return Object.assign(result.state, { lastId: result.id });
}
const error = (result: ActionResult) => (result.ok ? 'no error' : result.error);
const logo = { shape: 'square' as const, color: '#000', initials: 'TV' };

/** Hires a made-up person and gives them a desk in office L (floor 2). */
function hireWithDesk(state: GameState, person: Partial<Person> & Pick<Person, 'role'>): GameState & { lastId?: string } {
  let s = structuredClone(state);
  const id = `p-tv-${s.nextId++}`;
  s.candidates.push({ id, name: 'Test Person', skill: 80, salary: 2_000, specialties: [], fame: 0, department: null, ...person });
  s = ok(hire(s, id));
  if (!s.rooms.some((r) => r.roomId === 'L')) s = ok(setRoomType(ok(rentRoom(s, 'L')), 'L', 'office'));
  // A manager's desk goes in the management office the station already has.
  if (isManager(person.role)) s = ok(autoPlaceFurniture(s, s.rooms.find((r) => r.type === 'managementOffice')!.roomId, 'managerDesk'));
  else if (person.role !== 'host') s = ok(autoPlaceFurniture(s, 'L', 'workstation'));
  return Object.assign(s, { lastId: id });
}

/** The sensible bot's radio station plus a rich company with a TV channel in the Capital and a library. */
function tvStation(): GameState & { tvId: string } {
  let s: GameState & { lastId?: string } = structuredClone(unlockAll(sensibleBot(createInitialState(1))));
  s.money = 5_000_000;
  s.floorsUnlocked = 2;
  s = ok(createChannel(s, { name: 'Test TV', logo, medium: 'tv' }));
  const tvId = s.lastId!;
  s = ok(buyLicense(s, tvId, 'capital'));
  s = hireWithDesk(s, { role: 'channelManager' });
  s = ok(setChannelManager(s, tvId, s.lastId!));
  // The titles come by post (0.17.0).
  s = ok(addMissingEquipment(ok(setRoomType(ok(setUpPostRoom(ok(rentRoom(s, 'K')))), 'K', 'library')), 'K'));
  // A second channel goes out through a master control room (0.16.0).
  s = ok(setUpMasterControl(s));
  return Object.assign(s, { tvId });
}

describe('TV licenses', () => {
  it('cost eight times a radio license, with one free in the Capital at the start', () => {
    const s = unlockAll(createInitialState(1));
    expect(licensePrice('tv', 'capital', LIST_PRICES)).toBe(8 * licensePrice('radio', 'capital', LIST_PRICES));
    expect(freeLicenses(s, 'tv', 'capital')).toBe(1);
    for (const region of ['north', 'coast', 'heartland', 'highlands'] as const) expect(freeLicenses(s, 'tv', region)).toBe(0);
  });

  it('the public broadcaster runs a national TV channel from the start', () => {
    const s = unlockAll(createInitialState(1));
    const tv = s.rivals.flatMap((r) => r.channels).filter((c) => c.medium === 'tv');
    expect(tv).toHaveLength(1);
    expect(tv[0]!.regionIds).toHaveLength(5);
  });

  it('can be bought once; a TV channel only takes TV licenses', () => {
    const s = tvStation();
    expect(s.licenses.find((l) => l.channelId === s.tvId)!.medium).toBe('tv');
    const second = ok(createChannel(s, { name: 'Second TV', logo, medium: 'tv' }));
    expect(error(buyLicense(second, second.lastId!, 'capital'))).toMatch(/All TV licenses in Coaxia are taken/);
  });
});

// --- Phase 3 acceptance (prompt.md section 14) ---

describe('Phase 3 acceptance', () => {
  it('starting TV costs more than the company starts with, and many times a radio station', () => {
    const cost = (type: RoomType) =>
      (Object.entries(STUDIO_REQUIREMENTS[type]!) as [FurnitureType, number][]).reduce((sum, [f, n]) => sum + furnitureSpec(f).cost * n, 0);
    const cheapestStudio = Math.min(cost('tvTalkStudio'), cost('tvNewsStudio'), cost('tvKidsStudio'));
    const tv = licensePrice('tv', 'capital', LIST_PRICES) + cheapestStudio + cost('library');
    const radio = licensePrice('radio', 'capital', LIST_PRICES) + cost('radioStudio');
    // On easy a company starts with enough for it (0.12.0): the user wanted to be able to build studios early.
    for (const difficulty of DIFFICULTIES.filter((d) => d !== 'easy')) {
      expect(licensePrice('tv', 'capital', { day: 0, difficulty }) + cheapestStudio + cost('library')).toBeGreaterThan(STARTING_MONEY[difficulty]);
    }
    expect(tv).toBeGreaterThan(5 * radio);
  });

  // (The ten-year game, TV against radio, is a long test now: bots.tv.long.test.ts.)
});

describe('a sister station starts with part of your name (#436)', () => {
  const rich = () => {
    const s = unlockAll(createInitialState(1));
    s.money = 50_000_000;
    return ok(createChannel(s, { name: 'First', logo: { shape: 'circle', color: '#6631d2', initials: 'FIR' }, medium: 'radio' }));
  };

  it('starts a channel with half the best reputation your other channels have in the region', () => {
    const s = rich();
    s.channels[0]!.reputation.north = 0.4;
    s.channels.push({ ...s.channels[0]!, id: 'c-other', reputation: { north: 0.6 } });
    expect(startReputation(s, 'north')).toBeCloseTo(0.6 * SISTER_REPUTATION);
  });

  it('never starts lower than today: the home head start, or nothing', () => {
    const s = rich();
    s.channels[0]!.reputation[s.headquarters] = 0.1;
    expect(startReputation(s, s.headquarters)).toBe(HOME_REGION.startReputation);
    expect(startReputation(s, 'north')).toBe(0);
  });

  it('gives a new licence its starting reputation when it is bought', () => {
    const s = rich();
    s.channels[0]!.reputation.north = 0.5;
    const made = ok(createChannel(s, { name: 'Sister', logo: { shape: 'circle', color: '#6631d2', initials: 'SIS' }, medium: 'radio' }));
    const id = made.lastId!;
    const bought = ok(buyLicense(made, id, 'north'));
    expect(bought.channels.find((c) => c.id === id)!.reputation.north).toBeCloseTo(0.5 * SISTER_REPUTATION);
  });

  it('leaves a one-channel game alone', () => {
    expect(startReputation(createInitialState(1), 'north')).toBe(0);
  });
});

describe('a license given at no cost (#777)', () => {
  it('costs nothing while a gift is left, and the list price after', () => {
    const s = createInitialState(1);
    expect(playerLicenseCost(s, 'radio', 'north')).toBe(playerLicensePrice(s, 'radio', 'north'));
    s.freeLicences = 2;
    expect(playerLicenseCost(s, 'radio', 'north')).toBe(0);
    expect(playerLicenseCost(s, 'tv', 'capital')).toBe(0);
    s.freeLicences = 0;
    expect(playerLicenseCost(s, 'tv', 'capital')).toBe(playerLicensePrice(s, 'tv', 'capital'));
  });
});

describe('each radio license costs more than the last (#430)', () => {
  /** A company that holds `n` radio licenses (made up, in the Capital) on one channel. */
  function holding(n: number): GameState {
    const s = unlockAll(createInitialState(1));
    s.licenses = Array.from({ length: n }, (_, i) => ({ id: `l-t${i}`, regionId: 'capital' as const, medium: 'radio' as const, channelId: 'c-1', price: 0, expiresOn: 99_999 }));
    return s;
  }

  it('adds the rise to the price of the next radio license for each one held', () => {
    const list = licensePrice('radio', 'north', LIST_PRICES);
    expect(playerLicensePrice(holding(0), 'radio', 'north')).toBe(list);
    expect(playerLicensePrice(holding(3), 'radio', 'north')).toBeCloseTo(list * (1 + 3 * LICENSE_RISE.price), -3);
    expect(playerLicensePrice(holding(3), 'radio', 'north')).toBeGreaterThan(playerLicensePrice(holding(1), 'radio', 'north'));
  });

  it('leaves TV and the list price alone', () => {
    const s = holding(5);
    expect(playerLicensePrice(s, 'tv', 'capital')).toBe(licensePrice('tv', 'capital', s));
    expect(licensePrice('radio', 'capital', s)).toBe(licensePrice('radio', 'capital', LIST_PRICES));
  });

  it('multiplies every radio fee from the second license on', () => {
    const base = playerLicenseMonthly(holding(1), 'radio', 'capital');
    expect(base).toBe(licenseMonthly('radio', 'capital', LIST_PRICES));
    expect(playerLicenseMonthly(holding(3), 'radio', 'capital')).toBeCloseTo(base * (1 + 2 * LICENSE_RISE.monthly), -2);
    // The rise stops at maxMonthly, so a big company is not bled dry for decades.
    expect(playerLicenseMonthly(holding(12), 'radio', 'capital')).toBeCloseTo(base * LICENSE_RISE.maxMonthly, -2);
    expect(playerLicenseMonthly(holding(1), 'radio', 'capital', 1)).toBeGreaterThan(base);
    expect(playerLicenseMonthly(holding(5), 'tv', 'capital')).toBe(licenseMonthly('tv', 'capital', LIST_PRICES));
  });

  it('charges the monthly costs with the rise', () => {
    const one = monthlyCosts(holding(1)).licenseFees;
    const four = monthlyCosts(holding(4)).licenseFees;
    expect(four).toBeGreaterThan(4 * one);
  });

  it('charges a purchase the player price, and the price of a first license is the list price', () => {
    const first = unlockAll(createInitialState(1));
    first.money = 10_000_000;
    const channel = ok(createChannel(first, { name: 'R', logo }));
    const bought = ok(buyLicense(channel, channel.lastId!, 'capital'));
    expect(first.money - bought.money).toBe(licensePrice('radio', 'capital', LIST_PRICES));
    expect(bought.licenses[0]!.since).toBeUndefined();
    const second = ok(buyLicense(bought, channel.lastId!, 'north'));
    expect(bought.money - second.money).toBe(playerLicensePrice(bought, 'radio', 'north'));
    expect(second.licenses[1]!.since).toBe(second.day);
  });

  it('asks the player for the rise at an auction of a new license, not at a renewal', () => {
    const s = holding(2);
    const fresh = { reserve: 20_000, medium: 'radio' as const, holder: undefined } as unknown as GameState['auctions'][number];
    const renewal = { ...fresh, holder: { ownerId: 'player', channelId: 'c-1', value: 0 } } as unknown as GameState['auctions'][number];
    expect(playerAuctionReserve(s, fresh)).toBe(20_000 * (1 + 2 * LICENSE_RISE.price));
    expect(playerAuctionReserve(s, renewal)).toBe(20_000);
  });

  it('builds the listeners of a new license up in a straight line, and a saved license is established', () => {
    expect(licenseRamp({ since: 100 }, 100)).toBeCloseTo(LICENSE_RAMP.start);
    expect(licenseRamp({ since: 100 }, 100 + LICENSE_RAMP.days / 2)).toBeGreaterThan(LICENSE_RAMP.start);
    expect(licenseRamp({ since: 100 }, 100 + LICENSE_RAMP.days)).toBe(1);
    expect(licenseRamp({}, 100)).toBe(1);
  });
});

describe('the bid no rival can beat (#679)', () => {
  /** The sum the test players worked out inline before it moved into safeRenewalBid. */
  const inline = (s: GameState, value: number) => {
    const push = s.rivals.some((r) => r.rivalry >= RIVALRY.watch) ? 1 + RIVALRY.bidPush : 1;
    const safe = Math.ceil((value * RENEWAL.challengeYears.max * push) / (1 + RENEWAL.holderAdvantage) / 1000) * 1000;
    const richest = Math.max(0, ...s.rivals.map((r) => r.money));
    return Math.min(safe, Math.ceil(richest / (1 + RENEWAL.holderAdvantage) / 1000) * 1000);
  };
  const auction = (value: number): GameState['auctions'][number] => ({ id: 'a1', medium: 'tv', regionId: 'capital', reserve: 1_000, endsOn: 10, interested: 1, bid: null, holder: { ownerId: 'player', channelId: 'c', value } });

  it('gives the same amounts as the inline sum, with and without rivalry and with poor rivals', () => {
    for (const rivalry of [0, RIVALRY.watch]) {
      for (const money of [0, 300_000, 900_000_000]) {
        for (const value of [120_000, 1_234_567]) {
          const s = createInitialState(1);
          for (const r of s.rivals) {
            r.rivalry = rivalry;
            r.money = money;
          }
          expect(safeRenewalBid(s, auction(value))).toBe(inline(s, value));
        }
      }
    }
  });

  it('is nothing for a licence that is not yours', () => {
    expect(safeRenewalBid(createInitialState(1), { ...auction(1), holder: null })).toBe(0);
  });
});
