import { describe, expect, it } from 'vitest';
import { SALES_ADVICE } from '../config/balance';
import type { FurnitureType } from '../config/office';
import { runAutomation } from './automation';
import { toDay } from './calendar';
import { runDeals } from './deals';
import { MAIL_GROUPS } from './inbox';
import { createInitialState } from './newGame';
import { deskFor, deskRoomFor, employeesWithDesk } from './office';
import { Rng } from './rng';
import { addRelationPoints, settleContract } from './sales';
import { sendSalesReport } from './salesReport';
import { PLAYER, type DayResult, type Department, type Employee, type Furniture, type GameState, type RentedRoom, type Show, type SponsorContract } from './state';
import { advance } from './tick';
import { unlockAll } from './unlocks';

const piece = (id: string, type: FurnitureType, x = 0, y = 0): Furniture => ({ id, type, x, y, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
const room = (roomId: string, type: RentedRoom['type'], x: number, w: number, kit: [string, FurnitureType, number?, number?][]): RentedRoom => ({
  roomId, name: roomId, floor: 1, x, y: 0, w, h: 5, door: { x: x + 1.5, z: 0 }, type, furniture: kit.map(([id, t, px, py]) => piece(id, t, px, py)), cleanliness: 100, issue: null,
});
const show = (id: string): Show => ({ id, name: id, genre: 'kids', hostId: null, staffIds: [], writerIds: [], editorIds: [], studioId: null, freshness: 1, tone: 'normal', fans: 0.8, hype: 0.8, episodesAired: 400 });
const person = (base: Employee, id: string, role: Employee['role'], extra: Partial<Employee> = {}): Employee => ({
  ...structuredClone(base), id, name: id, role, department: null, away: null, trainingUntil: null, leaving: null, salary: 3_000, morale: 100, ...extra,
});

/** A company on the 1st of April 1995 with a gift shop, a storage room, a head of Sales with a desk, and everything open. */
function company(head = true): GameState {
  const s = unlockAll(createInitialState(1));
  s.day = toDay(1995, 4, 1);
  s.money = 1_000_000;
  s.rooms = [
    room('shop', 'giftShop', 0, 6, [['till1', 'till', 4, 4], ['bask', 'shoppingBasket', 2, 4], ['toys1', 'toyShelf', 4, 0], ['toys2', 'toyShelf', 5, 0], ['table', 'clothingTable', 2, 0]]),
    room('store', 'storageRoom', 6, 3, [['truck', 'handTruck'], ['boxes', 'boxStack']]),
    room('mgmt', deskRoomFor('manager'), 9, 6, [['md1', deskFor('manager')]]),
    room('office', 'office', 15, 6, [['ws', 'workstation']]),
  ];
  s.channels = [{ id: 'ch1', name: 'Test', logo: { shape: 'circle', color: '#000000', initials: 'T' }, medium: 'tv', managerId: null, schedule: ['small', 'big'], reputation: {}, lastEvent: null, social: null, adMinutes: 0 } as unknown as GameState['channels'][number]];
  s.shows = [show('small'), show('big')];
  s.merch.items = [{ id: 'toy', kind: 'toy', subject: 'big', season: 1, name: 'Big: toy', units: 10, paid: 0, sold: [] }];
  for (const f of s.rooms[0]!.furniture.filter((f) => f.type === 'toyShelf')) f.goods = 'toy';
  s.messages = [];
  const base = structuredClone(s.employees[0]!);
  s.employees = head ? [person(base, 'head', 'manager', { department: 'sales' as Department, skill: 80 })] : [];
  return s;
}

const base = (s: GameState) => s.employees[0] ?? person(structuredClone(createInitialState(1).employees[0]!), 'x', 'manager');
const reports = (s: GameState) => s.messages.filter((m) => /Sales report/.test(m.text));
const report = (s: GameState) => reports(s)[0]!.text;
const send = (s: GameState) => sendSalesReport(s, employeesWithDesk(s));

const contract = { id: 'k1', sponsor: 'Acme', showId: 'big', minListeners: 1_000, listenerSum: 5_000, daysRun: 1, endDay: 1, penalty: 1_000 } as unknown as SponsorContract;

describe('the monthly report of a head of Sales (#603)', () => {
  describe('the everyday news goes into the log', () => {
    it('keeps a contract that ended well, better terms and the end of a studio let, and sends no e-mail', () => {
      const s = company();
      s.contracts = [{ ...contract }];
      settleContract(s, s.contracts[0]!, undefined, true);
      addRelationPoints(s, 'Acme', 100_000, true);
      s.studioLets.push({ id: 'l1', roomId: 'x', tenant: 'Tenant', monthly: 1, startDay: 0, endDay: s.day + 1, earned: 0 });
      runDeals(s, { channels: [] } as unknown as DayResult, new Rng(1), true);
      expect(s.messages).toHaveLength(0);
      const kinds = s.salesLog.entries.map((e) => e.kind);
      expect(kinds).toContain('contractEnded');
      expect(kinds).toContain('level');
      expect(kinds).toContain('dealEnded');
    });

    it('keeps the free airtime given and the same news still goes by e-mail with no head of Sales', () => {
      const s = company(false);
      s.contracts = [{ ...contract }];
      settleContract(s, s.contracts[0]!);
      addRelationPoints(s, 'Acme', 100_000);
      expect(s.salesLog.entries).toHaveLength(0);
      expect(s.messages.some((m) => /ended successfully/.test(m.text))).toBe(true);
      expect(s.messages.some((m) => /better terms with Acme/.test(m.text))).toBe(true);
    });

    it('logs what the head buys, with its cost, and sends no daily mail', () => {
      const s = company();
      s.merch.items[0]!.units = 5;
      s.merch.items[0]!.restock = { under: 25, boxes: 2 };
      runAutomation(s);
      expect(s.messages.filter((m) => /head of Sales/.test(m.text))).toHaveLength(0);
      expect(s.salesLog.entries.filter((e) => e.kind === 'bought')).toHaveLength(1);
      expect(s.salesLog.entries[0]!.amount).toBeGreaterThan(0);
    });
  });

  describe('the report on the 1st', () => {
    it('is one e-mail with the news and the best sellers, and the log is cleared', () => {
      const s = company();
      s.merch.items.push({ id: 'cap', kind: 'toy', subject: 'big', season: 1, name: 'Big: cap', units: 10, paid: 0, sold: [] });
      s.salesLog = {
        entries: [{ day: s.day - 3, kind: 'bought', text: '2 boxes of “Big: toy” for €400', amount: 400 }, { day: s.day - 2, kind: 'signed', text: 'Acme with “big”' }, { day: s.day - 1, kind: 'contractEnded', text: 'The Acme contract ended successfully.' }],
        units: { toy: 300, cap: 40 },
      };
      send(s);
      expect(reports(s)).toHaveLength(1);
      const mail = reports(s)[0]!;
      expect(mail.text).toMatch(/^March, Sales report from head\./);
      expect(mail.about).toBe('sales');
      expect(mail.text).toMatch(/Best sellers: “Big: toy” 300 units, “Big: cap” 40 units\./);
      expect(mail.text).toMatch(/Bought 2 boxes of “Big: toy” for €400: €400 in all\./);
      expect(mail.text).toMatch(/Signed Acme with “big”\./);
      expect(mail.text).toMatch(/Acme contract ended successfully/);
      expect(s.salesLog).toEqual({ entries: [], units: {} });
    });

    it('names at most the best sellers asked for', () => {
      const s = company();
      s.merch.items = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, kind: 'toy' as const, subject: 'big', season: 1, name: `Item ${id}`, units: 10, paid: 0, sold: [i + 1] }));
      s.salesLog.units = { a: 4, b: 3, c: 2, d: 1 };
      send(s);
      const line = report(s).split('\n').find((l) => l.startsWith('Best sellers'))!;
      expect(line.match(/“/g)).toHaveLength(SALES_ADVICE.bestSellers);
      expect(line).not.toMatch(/Item d/);
    });

    it('gives last month’s figures against the month before', () => {
      const s = company();
      const ledger = { ...structuredClone(s.ledger) };
      s.monthlyReports = [
        { ...ledger, year: 1995, month: 2, net: 0, balance: 0, sponsorRevenue: 10_000, merchandise: 0, merchStock: 0 },
        { ...ledger, year: 1995, month: 3, net: 0, balance: 0, sponsorRevenue: 12_000, merchandise: 3_000, merchStock: 1_000 },
      ];
      send(s);
      expect(report(s)).toMatch(/Sponsors added €12,000, 20% up on the month before\./);
      expect(report(s)).toMatch(/The gift shop sold €3,000, against €1,000 of stock bought\./);
    });

    it('says so when there is nothing to advise', () => {
      const s = company();
      s.merch.items = [];
      send(s);
      expect(report(s)).toMatch(/Nothing needs doing in Sales this month\./);
    });

    it('still goes when the head is away on the 1st but the log has news, without advice', () => {
      const s = company();
      s.employees[0]!.away = { reason: 'sick', from: s.day - 1, until: s.day + 5, temp: null };
      s.salesLog.entries.push({ day: s.day - 2, kind: 'signed', text: 'Acme with “big”' });
      send(s);
      expect(reports(s)).toHaveLength(1);
      expect(report(s)).toMatch(/^March, Sales report\./);
      expect(report(s)).toMatch(/Signed Acme/);
      expect(report(s)).not.toMatch(/What I would do|Nothing needs doing/);
    });

    it('sends nothing with no head of Sales and an empty log, but still clears the units', () => {
      const s = company(false);
      s.salesLog.units = { toy: 5 };
      send(s);
      expect(reports(s)).toHaveLength(0);
      expect(s.salesLog.units).toEqual({});
    });

    it('is sent as a pop-up of one a month, and the group switched off silences it', () => {
      const s = company();
      s.mailOff = ['salesReports'];
      send(s);
      expect(reports(s)).toHaveLength(0);
      expect(MAIL_GROUPS.find((g) => g.id === 'salesReports')!.description).toMatch(/one report a month/);
    });
  });

  describe('the advice', () => {
    const advice = (s: GameState) => {
      send(s);
      return report(s);
    };

    it('says who in the sales team cannot work, and which sponsors nobody works on', () => {
      const s = company();
      s.employees.push(person(base(s), 'stray', 'sales', { salesJob: 'brands', brands: [] }));
      s.rooms[3]!.furniture = [];
      s.contracts = [{ ...contract }];
      const text = advice(s);
      expect(text).toMatch(/cannot work: stray \(no workstation\)/i);
      expect(text).toMatch(/Nobody works on this sponsor.*: Acme/);
    });

    it('says when too many ad minutes found no advertiser', () => {
      const s = company();
      s.channels[0]!.adMinutes = 10;
      s.lastDay = { day: s.day - 1, channels: [{ channelId: 'ch1', name: 'Test', onAir: true, ownerId: PLAYER, isPlayer: true, medium: 'tv', slots: [{ showId: 'big', titleId: null, programName: 'big', quality: 0.9, listeners: 100, share: 0.1, revenue: 0, unsold: 5 }], regionListeners: {}, audienceListeners: {}, revenue: 0 } as unknown as DayResult['channels'][number]] } as DayResult;
      expect(advice(s)).toMatch(/50% of the ad minutes/);
    });

    it('does not say so below the share', () => {
      const s = company();
      s.channels[0]!.adMinutes = 10;
      s.lastDay = { day: s.day - 1, channels: [{ channelId: 'ch1', name: 'Test', onAir: true, ownerId: PLAYER, isPlayer: true, medium: 'tv', slots: [{ showId: 'big', titleId: null, programName: 'big', quality: 0.9, listeners: 100, share: 0.1, revenue: 0, unsold: 1 }], regionListeners: {}, audienceListeners: {}, revenue: 0 } as unknown as DayResult['channels'][number]] } as DayResult;
      expect(advice(s)).not.toMatch(/ad minutes/);
    });

    it('says when an item is priced too high or too low', () => {
      const s = company();
      s.merch.items[0]!.price = 1_000_000;
      expect(advice(s)).toMatch(/Priced too high.*“Big: toy”/);
      const t = company();
      t.merch.items[0]!.price = 1;
      expect(advice(t)).toMatch(/Priced too low.*“Big: toy”/);
    });

    it('says when an item in stock is on no shelf', () => {
      const s = company();
      for (const f of s.rooms[0]!.furniture) delete f.goods;
      expect(advice(s)).toMatch(/on no shelf.*“Big: toy”/);
    });

    it('says when an item that sold last week is sold out with restocking off', () => {
      const s = company();
      s.merch.items[0]!.units = 0;
      s.merch.items[0]!.sold = [0, 4, 3];
      expect(advice(s)).toMatch(/Sold out, and restocking is off.*“Big: toy”/);
      const t = company();
      t.merch.items[0]!.units = 0;
      t.merch.items[0]!.sold = [0, 4, 3];
      t.merch.items[0]!.restock = { under: 25, boxes: 2 };
      expect(advice(t)).not.toMatch(/Sold out/);
    });

    it('says when an item in stock sold nothing all month', () => {
      const s = company();
      expect(advice(s)).toMatch(/sold nothing all month.*“Big: toy”/);
      const t = company();
      t.salesLog.units = { toy: 3 };
      expect(advice(t)).not.toMatch(/sold nothing all month/);
    });

    it('says when every show has a sponsor', () => {
      const s = company();
      s.contracts = [{ ...contract, showId: 'big' }, { ...contract, id: 'k2', showId: 'small' }];
      expect(advice(s)).toMatch(/Every show already has a sponsor/);
    });

    it('cuts a long list to the most it names, with how many more', () => {
      const s = company();
      s.merch.items = Array.from({ length: SALES_ADVICE.maxListed + 3 }, (_, i) => ({ id: `i${i}`, kind: 'toy' as const, subject: 'big', season: 1, name: `Item ${i}`, units: 10, paid: 0, sold: [] }));
      expect(advice(s)).toMatch(/and 3 more/);
    });
  });

  describe('in a game', () => {
    it('keeps the units sold in the log whoever is at the desk, and a month with no head sends no report', () => {
      const s = advance(company(false), 3);
      expect(s.messages.filter((m) => /Sales report/.test(m.text))).toHaveLength(0);
      expect(s.salesLog.entries).toHaveLength(0);
    });
  });
});
