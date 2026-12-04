import { describe, expect, it } from 'vitest';
import { AUTOMATION, MERCH, TRAINING } from '../config/balance';
import type { FurnitureType } from '../config/office';
import { setAutomation, setRestock } from './actions';
import { automatingManager, automationReserve, automationWaiting, runAutomation } from './automation';
import { toDay } from './calendar';
import { createInitialState } from './newGame';
import { deskFor, deskRoomFor, employeesWithDesk } from './office';
import { tempPrice } from './life';
import { PLAYER, type DayResult, type Department, type Employee, type Furniture, type GameState, type RentedRoom, type Show, type SponsorOffer } from './state';
import { unlockAll } from './unlocks';

const piece = (id: string, type: FurnitureType, x = 0, y = 0): Furniture => ({ id, type, x, y, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
const room = (roomId: string, type: RentedRoom['type'], x: number, w: number, kit: [string, FurnitureType, number?, number?][]): RentedRoom => ({
  roomId, name: roomId, floor: 1, x, y: 0, w, h: 5, door: { x: x + 1.5, z: 0 }, type, furniture: kit.map(([id, t, px, py]) => piece(id, t, px, py)), cleanliness: 100, issue: null,
});
const show = (id: string, genre: Show['genre'] = 'kids'): Show => ({ id, name: id, genre, hostId: null, staffIds: [], writerIds: [], editorIds: [], studioId: null, freshness: 1, tone: 'normal', fans: 0.8, hype: 0.8, daysAired: 400 });

/** A company in 1995 with a gift shop, a storage room, a head's desk, a TV channel with two kids shows, and everything open. */
function company(department: Department | null = 'sales', skill = 80): GameState {
  const s = unlockAll(createInitialState(1));
  s.day = toDay(1995, 3, 1);
  s.money = 1_000_000;
  s.rooms = [
    room('shop', 'giftShop', 0, 6, [['till1', 'till', 4, 4], ['bask', 'shoppingBasket', 2, 4], ['toys1', 'toyShelf', 4, 0], ['toys2', 'toyShelf', 5, 0], ['table', 'clothingTable', 2, 0]]),
    room('store', 'storageRoom', 6, 3, [['truck', 'handTruck'], ['boxes', 'boxStack']]),
    room('mgmt', deskRoomFor('manager'), 9, 6, [['md1', deskFor('manager')], ['md2', deskFor('manager')], ['md3', deskFor('manager')]]),
    room('office', 'office', 15, 6, [['ws', 'workstation']]),
  ];
  s.channels = [{ id: 'ch1', name: 'Test', logo: { shape: 'circle', color: '#000000', initials: 'T' }, medium: 'tv', managerId: null, schedule: ['small', 'big'], reputation: {}, lastEvent: null, social: null, adMinutes: 0 } as unknown as GameState['channels'][number]];
  s.shows = [show('small'), show('big')];
  s.merch.items = [{ id: 'toy', kind: 'toy', subject: 'big', season: 1, name: 'Big: toy', units: 0, paid: 0, sold: [] }];
  for (const f of s.rooms[0]!.furniture.filter((f) => f.type === 'toyShelf')) f.goods = 'toy';
  const base = structuredClone(s.employees[0]!);
  s.employees = [];
  if (department) s.employees.push(person(base, 'head', 'manager', { department, skill }));
  return s;
}

const person = (base: Employee, id: string, role: Employee['role'], extra: Partial<Employee> = {}): Employee => ({
  ...structuredClone(base), id, name: id, role, department: null, away: null, trainingUntil: null, leaving: null, salary: 3_000, morale: 100, ...extra,
});

/** A day on which the shows were on the air with these listeners. */
function withListeners(s: GameState, listeners: Record<string, number>): void {
  s.lastDay = {
    day: s.day - 1,
    channels: [{ channelId: 'ch1', name: 'Test', onAir: true, ownerId: PLAYER, isPlayer: true, medium: 'tv', slots: Object.entries(listeners).map(([showId, n]) => ({ showId, titleId: null, programName: showId, quality: 0.9, listeners: n, share: 0.1, revenue: 1_000 })), regionListeners: {}, audienceListeners: {}, revenue: 1_000 } as DayResult['channels'][number]],
  } as DayResult;
}

const offer = (id: string, extra: Partial<SponsorOffer> = {}): SponsorOffer => ({ id, sponsor: `Brand ${id}`, medium: 'tv', cpmMultiplier: 1.2, preferredAudience: null, minListeners: 10_000, weeks: 8, penalty: 1_000, expiresOn: toDay(1995, 3, 1) + 7, ...extra });

const mails = (s: GameState) => s.messages.map((m) => m.text);

describe('the managers who take work over (#511)', () => {
  describe('who automates', () => {
    it('is a head with a desk, at a skill above 50, once their level is open', () => {
      const s = company('sales', 51);
      const desked = employeesWithDesk(s);
      expect(desked.has('head')).toBe(true);
      expect(automatingManager(s, 'sales', desked)?.id).toBe('head');
      // The other departments have no head.
      expect(automatingManager(s, 'hr', desked)).toBeUndefined();
      expect(automationWaiting(s, 'hr', desked)).toMatch(/hire one/);
      // 50 is not above 50.
      s.employees[0]!.skill = AUTOMATION.skillAbove;
      expect(automatingManager(s, 'sales', desked)).toBeUndefined();
      expect(automationWaiting(s, 'sales', desked)).toMatch(/skill above 50/);
      // Nor is the level, while it is closed.
      s.employees[0]!.skill = 90;
      s.unlocked = s.unlocked.filter((f) => f !== 'salesManager');
      expect(automatingManager(s, 'sales', desked)).toBeUndefined();
      expect(automationWaiting(s, 'sales', desked)).toMatch(/open at level 6/);
    });

    it('needs a desk', () => {
      const s = company('sales', 90);
      s.rooms = s.rooms.filter((r) => r.roomId !== 'mgmt');
      expect(automatingManager(s, 'sales', employeesWithDesk(s))).toBeUndefined();
      expect(automationWaiting(s, 'sales', employeesWithDesk(s))).toMatch(/no desk/);
    });

    it('stops while the head is away, unless a stand-in is still good enough: the stand-in’s skill counts', () => {
      const s = company('hr', 80);
      const head = s.employees[0]!;
      head.away = { reason: 'sick', from: s.day - 1, until: s.day + 5, temp: null };
      expect(automatingManager(s, 'hr', employeesWithDesk(s))).toBeUndefined();
      expect(automationWaiting(s, 'hr')).toMatch(/is away/);
      head.away.temp = { name: 'Temp', salary: 100 };
      expect(80 * TRAINING.standIn).toBeGreaterThan(AUTOMATION.skillAbove);
      expect(automatingManager(s, 'hr', employeesWithDesk(s))).toBeDefined();
      head.skill = 60;
      expect(60 * TRAINING.standIn).toBeLessThanOrEqual(AUTOMATION.skillAbove);
      expect(automatingManager(s, 'hr', employeesWithDesk(s))).toBeUndefined();
    });
  });

  describe('the Sales manager buys merchandise again', () => {
    const lowStock = (units = 10) => {
      const s = company();
      s.merch.items[0]!.units = units;
      s.merch.items[0]!.restock = { under: 25, boxes: 2 };
      return s;
    };
    const ordered = (s: GameState) => s.merch.deliveries.ordered.reduce((n, l) => n + l.units, 0);

    it('buys the boxes when an item is under its level, through the same van as the button, and writes one mail', () => {
      const s = lowStock();
      const money = s.money;
      runAutomation(s);
      expect(ordered(s)).toBe(2 * MERCH.box);
      expect(s.money).toBeLessThan(money);
      expect(mails(s).filter((t) => /head, head of Sales: Bought 2 boxes of “Big: toy”/.test(t))).toHaveLength(1);
    });

    it('counts what is on its way, so that it does not order again every day until the van has come', () => {
      const s = lowStock(0);
      runAutomation(s);
      runAutomation(s);
      runAutomation(s);
      expect(ordered(s)).toBe(2 * MERCH.box);
    });

    it('leaves an item alone that has enough, is switched off, or has no head to buy it', () => {
      const enough = lowStock(25);
      runAutomation(enough);
      expect(ordered(enough)).toBe(0);
      const off = lowStock();
      delete off.merch.items[0]!.restock;
      runAutomation(off);
      expect(ordered(off)).toBe(0);
      const nobody = lowStock();
      nobody.employees = [];
      runAutomation(nobody);
      expect(ordered(nobody)).toBe(0);
      // The setting stays while the head is missing.
      expect(nobody.merch.items[0]!.restock).toEqual({ under: 25, boxes: 2 });
    });

    it('buys nothing that would leave less than a week of running costs', () => {
      const s = lowStock();
      s.money = 1_000;
      expect(automationReserve(s)).toBeGreaterThan(0);
      runAutomation(s);
      expect(ordered(s)).toBe(0);
      expect(s.money).toBe(1_000);
    });

    it('is set by the player: a number of units and of boxes, or off', () => {
      let s = company();
      const set = (restock: { under: number; boxes: number } | null) => {
        const r = setRestock(s, 'toy', restock);
        if (!r.ok) throw new Error(r.error);
        s = r.state;
      };
      set({ under: 40, boxes: 3 });
      expect(s.merch.items[0]!.restock).toEqual({ under: 40, boxes: 3 });
      expect(setRestock(s, 'toy', { under: 0, boxes: 1 }).ok).toBe(false);
      expect(setRestock(s, 'toy', { under: 5, boxes: 1.5 }).ok).toBe(false);
      set(null);
      expect(s.merch.items[0]!.restock).toBeUndefined();
    });
  });

  describe('the Sales manager signs sponsors', () => {
    const withOffers = (...offers: SponsorOffer[]) => {
      const s = company();
      s.automation.sponsors = true;
      s.offers = offers;
      withListeners(s, { small: 12_000, big: 30_000 });
      return s;
    };

    it('signs an offer the best show can take, which had at least the minimum yesterday, and says so', () => {
      const s = withOffers(offer('a'));
      runAutomation(s);
      expect(s.offers).toEqual([]);
      expect(s.contracts.map((c) => [c.sponsor, c.showId])).toEqual([['Brand a', 'big']]);
      expect(mails(s).filter((t) => /Signed Brand a with “big”/.test(t))).toHaveLength(1);
    });

    it('leaves an offer the shows fell short of, and does nothing with the switch off', () => {
      const short = withOffers(offer('a', { minListeners: 40_000 }));
      runAutomation(short);
      expect(short.contracts).toEqual([]);
      expect(short.offers).toHaveLength(1);
      const off = withOffers(offer('a'));
      off.automation.sponsors = false;
      runAutomation(off);
      expect(off.contracts).toEqual([]);
    });

    it('takes the best rate first, each offer to the best show left, and exclusive offers and offers with strings too', () => {
      const s = withOffers(offer('low', { cpmMultiplier: 1.1 }), offer('high', { cpmMultiplier: 1.4, exclusive: true, strings: 'jingle' }));
      runAutomation(s);
      expect(s.contracts.map((c) => [c.sponsor, c.showId])).toEqual([['Brand high', 'big'], ['Brand low', 'small']]);
      expect(mails(s).find((t) => /Signed/.test(t))).toMatch(/Brand high with “big” \(exclusive, strings: jingle\)/);
    });

    it('waits without a head, and keeps the switch on', () => {
      const s = withOffers(offer('a'));
      s.employees = [];
      runAutomation(s);
      expect(s.contracts).toEqual([]);
      expect(s.automation.sponsors).toBe(true);
    });

    it('is switched by the player', () => {
      const r = setAutomation(company(), 'sponsors', true);
      if (!r.ok) throw new Error(r.error);
      expect(r.state.automation).toEqual({ sponsors: true, temps: false, contracts: false, promotions: false });
    });
  });

  describe('the HR manager takes on temps', () => {
    const awayStaff = () => {
      const s = company('hr', 80);
      s.automation.temps = true;
      s.employees.push(person(structuredClone(s.employees[0]!), 'ill', 'cleaner', { away: { reason: 'sick', from: s.day - 1, until: s.day + 6, temp: null } }));
      return s;
    };

    it('gives everyone who is away with nobody in their place an agency temp, at the agency’s price, and writes one mail', () => {
      const s = awayStaff();
      runAutomation(s);
      const ill = s.employees.find((e) => e.id === 'ill')!;
      expect(ill.away!.temp?.salary).toBe(tempPrice(ill));
      expect(mails(s).filter((t) => /head, head of HR, took on .* for ill from the agency/.test(t))).toHaveLength(1);
    });

    it('leaves someone whose temp you sent away, and does nothing with the switch off or without a head', () => {
      const sent = awayStaff();
      sent.employees.find((e) => e.id === 'ill')!.away!.noFlex = true;
      runAutomation(sent);
      expect(sent.employees.find((e) => e.id === 'ill')!.away!.temp).toBeNull();
      const off = awayStaff();
      off.automation.temps = false;
      runAutomation(off);
      expect(off.employees.find((e) => e.id === 'ill')!.away!.temp).toBeNull();
      const nobody = awayStaff();
      nobody.employees = nobody.employees.filter((e) => e.id !== 'head');
      runAutomation(nobody);
      expect(nobody.employees[0]!.away!.temp).toBeNull();
      expect(nobody.automation.temps).toBe(true);
    });

    it('does not cover a host whose back-up stands in', () => {
      const s = awayStaff();
      const base = s.employees[0]!;
      s.employees.push(person(base, 'backup', 'host', { specialties: [] }), person(base, 'star', 'host', { backupId: 'backup', away: { reason: 'sick', from: s.day - 1, until: s.day + 6, temp: null } }));
      s.shows[0]!.hostId = 'star';
      runAutomation(s);
      expect(s.employees.find((e) => e.id === 'star')!.away!.temp).toBeNull();
      // Everybody else who is away still gets one.
      expect(s.employees.find((e) => e.id === 'ill')!.away!.temp).not.toBeNull();
    });
  });

  describe('the HR manager renews host contracts (#550)', () => {
    const upForRenewal = () => {
      const s = company('hr', 80);
      s.automation.contracts = true;
      const base = s.employees[0]!;
      const contract = { shows: 180, endsOn: s.day + 10, ask: 3_300 };
      s.employees.push(person(base, 'busy', 'host', { salary: 3_000, contract: { ...contract } }), person(base, 'idle', 'host', { salary: 3_000, contract: { ...contract } }));
      s.shows[0]!.hostId = 'busy';
      return s;
    };

    it('renews a host who presents a show, at the pay asked and the length they had, and leaves an idle one, with one mail', () => {
      const s = upForRenewal();
      runAutomation(s);
      const busy = s.employees.find((e) => e.id === 'busy')!;
      expect(busy.contract).toEqual({ shows: 180, endsOn: s.day + 10 + 180 });
      expect(busy.salary).toBe(3_150);
      expect(s.employees.find((e) => e.id === 'idle')!.contract!.ask).toBe(3_300);
      expect(mails(s).filter((t) => /head, head of HR, renewed busy for 180 shows/.test(t))).toHaveLength(1);
    });

    it('does nothing with the switch off or without a head, and keeps the switch', () => {
      const off = upForRenewal();
      off.automation.contracts = false;
      runAutomation(off);
      expect(off.employees.find((e) => e.id === 'busy')!.contract!.ask).toBe(3_300);
      const nobody = upForRenewal();
      nobody.employees = nobody.employees.filter((e) => e.id !== 'head');
      runAutomation(nobody);
      expect(nobody.employees.find((e) => e.id === 'busy')!.contract!.ask).toBe(3_300);
      expect(nobody.automation.contracts).toBe(true);
    });
  });

  describe('promoting staff (#558)', () => {
    const withJunior = () => {
      const s = company('hr', 80);
      s.employees.push(person(createInitialState(1).employees[0]!, 'junior1', 'production', { skill: 85, seniority: 'junior', salary: 1_000 }));
      return s;
    };

    it('promotes one grade a day, when the switch is on and the HR manager works', () => {
      const s = withJunior();
      runAutomation(s);
      expect(s.employees.find((e) => e.id === 'junior1')!.seniority).toBe('junior');
      s.automation.promotions = true;
      runAutomation(s);
      expect(s.employees.find((e) => e.id === 'junior1')!.seniority).toBe('medior');
      expect(mails(s).some((m) => m.includes('promoted junior1 to medior'))).toBe(true);
      runAutomation(s);
      expect(s.employees.find((e) => e.id === 'junior1')!.seniority).toBe('senior');
    });

    it('leaves it when the bank is short', () => {
      const s = withJunior();
      s.automation.promotions = true;
      s.money = 0;
      runAutomation(s);
      expect(s.employees.find((e) => e.id === 'junior1')!.seniority).toBe('junior');
    });
  });
});
