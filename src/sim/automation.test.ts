import { describe, expect, it } from 'vitest';
import { AUTOMATION, CAMPAIGN_MEDIA, MARKETING, MERCH, OWN_EVENT_LIMITS, PRODUCTION, TRAINING } from '../config/balance';
import type { FurnitureType } from '../config/office';
import { AUDIENCES } from '../config/world';
import { acceptProposal, declineProposal, setAutomation, setCampaignBudget, setRestock, signStudio } from './actions';
import { FILM_STUDIO_LIST } from '../config/filmStudios';
import { PRODUCTION_COMPANIES } from '../config/productionCompanies';
import { updateLibrary } from './content';
import { safeRenewalBid } from './licenses';
import { weeklyCost } from './economy';
import { mayLead } from './grades';
import { automatingChannelManager, automatingManager, channelAutomationWaiting, automationReserve, automationWaiting, runAutomation } from './automation';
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
const show = (id: string, genre: Show['genre'] = 'kids'): Show => ({ id, name: id, genre, hostId: null, staffIds: [], writerIds: [], editorIds: [], studioId: null, freshness: 1, tone: 'normal', fans: 0.8, hype: 0.8, episodesAired: 400 });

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

    it('has a head of Facilities too (#600): his level is 5, and a department with no head says to hire one', () => {
      const s = company('facilities', 70);
      expect(automatingManager(s, 'facilities', employeesWithDesk(s))?.id).toBe('head');
      expect(automationWaiting(s, 'facilities')).toBeNull();
      s.unlocked = s.unlocked.filter((f) => f !== 'facilityManager');
      expect(automationWaiting(s, 'facilities')).toMatch(/open at level 5/);
      s.employees = [];
      s.unlocked.push('facilityManager');
      expect(automationWaiting(s, 'facilities')).toBe('Waiting for a facilities manager: hire one.');
    });

    it('needs a desk', () => {
      const s = company('sales', 90);
      s.rooms = s.rooms.filter((r) => r.roomId !== 'mgmt');
      expect(automatingManager(s, 'sales', employeesWithDesk(s))).toBeUndefined();
      expect(automationWaiting(s, 'sales', employeesWithDesk(s))).toMatch(/no desk/);
    });

    it('waits while the head is on the executive course, with no stand-in, and works again the day they are back (#647)', () => {
      const s = company('sales', 80);
      const head = s.employees[0]!;
      head.trainingUntil = s.day + 7;
      expect(automatingManager(s, 'sales', employeesWithDesk(s))).toBeUndefined();
      expect(automationWaiting(s, 'sales')).toMatch(/is on a course until/);
      head.trainingUntil = null;
      expect(automatingManager(s, 'sales', employeesWithDesk(s))?.id).toBe('head');
      expect(automationWaiting(s, 'sales')).toBeNull();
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

    it('buys the boxes when an item is under its level, through the same van as the button, and logs it for the monthly report (#603)', () => {
      const s = lowStock();
      const money = s.money;
      runAutomation(s);
      expect(ordered(s)).toBe(2 * MERCH.box);
      expect(s.money).toBeLessThan(money);
      expect(mails(s).filter((t) => /head of Sales: Bought/.test(t))).toHaveLength(0);
      expect(s.salesLog.entries).toHaveLength(1);
      expect(s.salesLog.entries[0]).toMatchObject({ kind: 'bought', amount: money - s.money });
      expect(s.salesLog.entries[0]!.text).toMatch(/2 boxes of “Big: toy”/);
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

    it('signs an offer the best show can take, which had at least the minimum yesterday, and logs it for the monthly report (#603)', () => {
      const s = withOffers(offer('a'));
      runAutomation(s);
      expect(s.offers).toEqual([]);
      expect(s.contracts.map((c) => [c.sponsor, c.showId])).toEqual([['Brand a', 'big']]);
      expect(mails(s).filter((t) => /Signed/.test(t))).toHaveLength(0);
      expect(s.salesLog.entries.filter((e) => e.kind === 'signed' && /Brand a with “big”/.test(e.text))).toHaveLength(1);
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
      expect(s.salesLog.entries.find((e) => e.kind === 'signed')!.text).toMatch(/Brand high with “big” \(exclusive, strings: jingle\)/);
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
      expect(r.state.automation).toEqual({ sponsors: true, temps: false, contracts: false, promotions: false, campaigns: false, campaignBudget: AUTOMATION.campaignBudget, licenses: false, contentDeals: false, ended: [] });
    });
  });

  describe('the HR manager takes on temps', () => {
    const awayStaff = () => {
      const s = company('hr', 80);
      s.automation.temps = true;
      s.employees.push(person(structuredClone(s.employees[0]!), 'ill', 'cleaner', { away: { reason: 'sick', from: s.day - 1, until: s.day + 6, temp: null } }));
      return s;
    };

    it('gives everyone who is away with nobody in their place an agency temp, at the agency’s price, and logs it for the HR report instead of a mail (#599)', () => {
      const s = awayStaff();
      runAutomation(s);
      const ill = s.employees.find((e) => e.id === 'ill')!;
      expect(ill.away!.temp?.salary).toBe(tempPrice(ill));
      expect(mails(s).filter((t) => /took on/.test(t))).toHaveLength(0);
      expect(s.staffLog).toEqual([expect.objectContaining({ kind: 'temp', name: ill.name, by: ill.away!.temp!.name })]);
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

describe('the Marketing manager proposes campaigns, you accept them (#567, #597)', () => {
  const regions = ['capital', 'north'] as const;
  /** A Marketing head, two channel regions, listeners yesterday (the channel more than the show) and these marketers, each with a desk. */
  function marketing(...grades: [Employee['seniority'], number][]): GameState {
    const s = company('marketing', 80);
    s.licenses = regions.map((regionId, i) => ({ id: `l${i}`, regionId, medium: 'tv', channelId: 'ch1', price: 0, expiresOn: s.day + 3_000 }));
    const office = s.rooms.find((r) => r.roomId === 'office')!;
    const base = createInitialState(1).employees[0]!;
    grades.forEach(([seniority, skill], i) => {
      office.furniture.push(piece(`ws${i + 2}`, 'workstation', i + 1, 0));
      s.employees.push(person(base, `m${i}`, 'marketing', { seniority, skill, salary: 1_000 }));
    });
    s.lastDay = {
      day: s.day - 1,
      channels: [{
        channelId: 'ch1', name: 'Test', onAir: true, ownerId: PLAYER, isPlayer: true, medium: 'tv', revenue: 1_000, audienceListeners: {}, regionListeners: { capital: 20_000, north: 10_000 },
        slots: [{ showId: 'small', listeners: 1_000 }, { showId: 'big', listeners: 5_000 }].map((x) => ({ ...x, titleId: null, programName: x.showId, quality: 0.9, share: 0.1, revenue: 1_000 })),
      } as unknown as DayResult['channels'][number]],
    } as DayResult;
    s.automation.campaigns = true;
    return s;
  }
  const proposed = (s: GameState) => s.campaignProposals.map((p) => p.input);
  const open = (s: GameState) => s.campaignProposals.filter((p) => !p.declined);

  it('proposes a campaign for the target with the most need, in all its regions, starts and spends nothing, and sends one mail', () => {
    const s = marketing(['senior', 80], ['medior', 70], ['junior', 60]);
    const money = s.money;
    runAutomation(s);
    expect(s.campaigns).toEqual([]);
    expect(s.money).toBe(money);
    const [first] = proposed(s);
    expect(first!.targetId).toBe('ch1');
    expect(first!.regions).toEqual([...regions]);
    expect(first!.weeks).toBe(AUTOMATION.campaignWeeks);
    expect(first!.name.length).toBeLessThanOrEqual(MARKETING.nameLength);
    const lead = s.employees.find((e) => e.id === first!.team[0])!;
    expect(mayLead(lead, first!.medium)).toBe(true);
    expect(s.campaignProposals[0]!.expiresOn).toBe(s.day + AUTOMATION.proposalDays);
    expect(mails(s).filter((m) => /head of Marketing, proposes/.test(m))).toHaveLength(1);
  });

  it('leads with the lowest grade who may and adds free juniors as helpers', () => {
    const s = marketing(['senior', 90], ['medior', 70], ['junior', 60], ['junior', 55]);
    runAutomation(s);
    const { team, medium } = proposed(s)[0]!;
    const grades = team.map((id) => s.employees.find((e) => e.id === id)!.seniority);
    expect(grades[0]).toBe(CAMPAIGN_MEDIA[medium].grade);
    expect(grades.slice(1).every((g) => g === 'junior')).toBe(true);
    expect(team.length).toBeLessThanOrEqual(MARKETING.teamSize);
  });

  it('takes another medium than the one the target saw lately', () => {
    const first = marketing(['senior', 80], ['junior', 60]);
    runAutomation(first);
    const medium = proposed(first)[0]!.medium;
    const again = marketing(['senior', 80], ['junior', 60]);
    again.campaignHistory.push({ targetId: 'ch1', medium, endDay: again.day - 1 });
    runAutomation(again);
    expect(proposed(again)[0]!.medium).not.toBe(medium);
  });

  it('leaves out a marketer chosen for an event that starts before the run ends, and uses him for a run that ends first (#793)', () => {
    const event = (day: number, team: string) => ({ id: 'ev1', name: 'Gala', status: 'planned', day, team: { senior: team, medior: null, junior: null } }) as never;
    const crossing = marketing(['senior', 80]);
    crossing.ownEvents.push(event(crossing.day + AUTOMATION.campaignWeeks * 7, 'm0'));
    runAutomation(crossing);
    expect(proposed(crossing).flatMap((p) => p.team)).not.toContain('m0');

    // The event's last weeks start after the run has ended: he is free for it.
    const before = marketing(['senior', 80]);
    before.ownEvents.push(event(before.day + AUTOMATION.campaignWeeks * 7 + OWN_EVENT_LIMITS.teamDays + 1, 'm0'));
    runAutomation(before);
    expect(proposed(before).flatMap((p) => p.team)).toContain('m0');
  });

  it('accepting starts the campaign as the button does, and takes the proposal off the list', () => {
    const s = marketing(['senior', 80], ['junior', 60]);
    runAutomation(s);
    const p = s.campaignProposals[0]!;
    const r = acceptProposal(s, p.id);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.campaigns).toHaveLength(1);
    expect(r.state.campaigns[0]).toMatchObject({ targetId: p.input.targetId, medium: p.input.medium, team: p.input.team, dailyBudget: p.input.dailyBudget, weeks: p.input.weeks });
    expect(r.state.money).toBeLessThan(s.money + 1);
    expect(r.state.campaignProposals).toEqual([]);
  });

  it('refuses to accept when the team is busy now, and drops the proposal the next day; he proposes again', () => {
    const s = marketing(['senior', 80], ['senior', 70]);
    runAutomation(s);
    const p = s.campaignProposals[0]!;
    s.campaigns.push({ id: 'x', name: 'x', targetId: 'small', medium: p.input.medium, regions: ['capital'], team: [p.input.team[0]!], dailyBudget: 100, startDay: s.day, endDay: s.day + 28, weeks: 4, expected: { low: 0, high: 0 }, result: 1 });
    const r = acceptProposal(s, p.id);
    expect(r.ok).toBe(false);
    s.day += 1;
    runAutomation(s);
    expect(s.campaignProposals.some((x) => x.id === p.id)).toBe(false);
    expect(open(s).every((x) => !x.input.team.includes(p.input.team[0]!))).toBe(true);
  });

  it('holds a declined target back for the decline days, then proposes again', () => {
    const s = marketing(['senior', 80], ['senior', 70]);
    runAutomation(s);
    const p = s.campaignProposals[0]!;
    const r = declineProposal(s, p.id);
    if (!r.ok) throw new Error(r.error);
    const d = r.state;
    d.day += 1;
    runAutomation(d);
    expect(d.campaigns).toEqual([]);
    expect(open(d).every((x) => x.input.targetId !== p.input.targetId)).toBe(true);
    d.day = s.day + AUTOMATION.declineDays;
    runAutomation(d);
    expect(open(d).some((x) => x.input.targetId === p.input.targetId)).toBe(true);
  });

  it('lets a proposal lapse, and may propose again', () => {
    const s = marketing(['senior', 80]);
    runAutomation(s);
    const first = s.campaignProposals[0]!.id;
    s.day += 3;
    runAutomation(s);
    expect(s.campaignProposals.map((p) => p.id)).toEqual([first]);
    s.day += AUTOMATION.proposalDays;
    runAutomation(s);
    expect(s.campaignProposals.some((p) => p.id === first)).toBe(false);
    expect(open(s)).toHaveLength(1);
  });

  it('puts a marketer in one proposal at most', () => {
    const s = marketing(['senior', 80], ['senior', 75], ['junior', 60]);
    runAutomation(s);
    const team = open(s).flatMap((p) => p.input.team);
    expect(new Set(team).size).toBe(team.length);
    expect(open(s).length).toBeGreaterThan(1);
  });

  it('takes the proposal for a target off the list when a campaign for it was started by hand', () => {
    const s = marketing(['senior', 80], ['senior', 70]);
    runAutomation(s);
    const p = s.campaignProposals[0]!;
    s.campaigns.push({ id: 'x', name: 'x', targetId: p.input.targetId, medium: 'newspaperSmall', regions: ['capital'], team: ['head'], dailyBudget: 100, startDay: s.day, endDay: s.day + 28, weeks: 4, expected: { low: 0, high: 0 }, result: 1 });
    s.day += 1;
    runAutomation(s);
    expect(s.campaignProposals.some((x) => x.id === p.id)).toBe(false);
    expect(s.campaignProposals.some((x) => x.input.targetId === p.input.targetId)).toBe(false);
  });

  it('switching off clears the proposals', () => {
    const s = marketing(['senior', 80]);
    runAutomation(s);
    expect(s.campaignProposals.length).toBeGreaterThan(0);
    const r = setAutomation(s, 'campaigns', false);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.campaignProposals).toEqual([]);
  });

  it('leaves a target whose promotion is still high', () => {
    const s = marketing(['senior', 80]);
    const high = Object.fromEntries(AUDIENCES.map((a) => [a.id, 0.3]));
    for (const id of ['ch1', 'small', 'big']) s.promotion[id] = { capital: { ...high }, north: { ...high } };
    runAutomation(s);
    expect(s.campaignProposals).toEqual([]);
  });

  it('lowers the budget rather than leave less than the reserve, and starts nothing if even the lowest does not fit', () => {
    const run = (extra: number) => {
      const s = marketing(['senior', 80]);
      s.automation.campaignBudget = 3_000;
      s.money = automationReserve(s) + extra;
      runAutomation(s);
      return s;
    };
    const full = run(10_000_000);
    expect(proposed(full)[0]!.dailyBudget).toBeGreaterThan(MARKETING.dailyBudget.min);
    const lowest = weeklyCost(full, MARKETING.dailyBudget.min) * 7 * AUTOMATION.campaignWeeks;
    const tight = run(lowest + 1);
    expect(proposed(tight)[0]!.dailyBudget).toBe(MARKETING.dailyBudget.min);
    expect(run(lowest - 1).campaignProposals).toEqual([]);
  });

  it('proposes no more a day than the dial says', () => {
    const s = marketing(['senior', 80]);
    s.automation.campaignBudget = 100;
    runAutomation(s);
    expect(proposed(s)[0]!.dailyBudget).toBeLessThanOrEqual(100);
  });

  it('does nothing with the switch off, without a manager or without a free marketer, and the switch keeps its setting', () => {
    const off = marketing(['senior', 80]);
    off.automation.campaigns = false;
    runAutomation(off);
    expect(off.campaignProposals).toEqual([]);

    const nobody = marketing(['senior', 80]);
    nobody.employees = nobody.employees.filter((e) => e.role !== 'manager');
    runAutomation(nobody);
    expect(nobody.campaignProposals).toEqual([]);
    expect(nobody.automation.campaigns).toBe(true);

    const none = marketing();
    runAutomation(none);
    expect(none.campaignProposals).toEqual([]);
    expect(mails(none).some((m) => /head of Marketing/.test(m))).toBe(false);
  });

  it('leaves alone a medium whose grade no free marketer has', () => {
    const s = marketing(['junior', 60], ['junior', 55]);
    runAutomation(s);
    expect(proposed(s).map((p) => p.targetId)).toContain('ch1');
    expect(CAMPAIGN_MEDIA[proposed(s)[0]!.medium].grade).toBe('junior');
  });

  it('is switched by the player, with a budget in the range', () => {
    const s = company('marketing');
    const r = setCampaignBudget(s, 400);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.automation.campaignBudget).toBe(400);
    expect(setCampaignBudget(s, 25).ok).toBe(false);
    expect(setCampaignBudget(s, 120).ok).toBe(false);
  });
});

describe('a channel manager renews licences and signs deals again (#679)', () => {
  /** A TV channel with a channel manager at a desk, a library with a server rack, and money. */
  function managed(skill = 80): GameState {
    const s = company(null);
    const library = room('lib', 'library', 21, 6, []);
    library.furniture.push({ ...piece('rack', 'serverRack'), tier: 2 });
    s.rooms.push(library);
    const base = structuredClone(unlockAll(createInitialState(1)).employees[0]!);
    s.employees.push(person(base, 'cm', 'channelManager', { skill }));
    s.channels[0]!.managerId = 'cm';
    s.money = 50_000_000;
    return s;
  }
  const quick = FILM_STUDIO_LIST.find((x) => x.tier === 'small' && x.genres.includes('movies'))!;
  const aSeries = (s: GameState) => s.series.find((x) => !x.stopped && PRODUCTION_COMPANIES.find((c) => c.id === x.companyId)!.tier === 'small')!;
  const sign = (s: GameState) => {
    const r = signStudio(s, quick.id, 10, 3);
    if (!r.ok) throw new Error(r.error);
    return r.state;
  };

  describe('who works', () => {
    it('is a channel manager with a desk, at a skill above 50', () => {
      const s = managed();
      expect(automatingChannelManager(s, s.channels[0]!, employeesWithDesk(s))?.id).toBe('cm');
      expect(channelAutomationWaiting(s, s.channels)).toBeNull();
      const weak = managed(AUTOMATION.skillAbove);
      expect(automatingChannelManager(weak, weak.channels[0]!, employeesWithDesk(weak))).toBeUndefined();
      expect(channelAutomationWaiting(weak, weak.channels)).toMatch(/needs a skill above/);
      const deskless = managed();
      deskless.rooms = deskless.rooms.filter((r) => r.type !== 'managementOffice');
      expect(automatingChannelManager(deskless, deskless.channels[0]!, employeesWithDesk(deskless))).toBeUndefined();
      expect(channelAutomationWaiting(deskless, deskless.channels)).toMatch(/no desk/);
      const none = managed();
      none.channels[0]!.managerId = null;
      expect(channelAutomationWaiting(none, none.channels)).toMatch(/hire one/);
    });
  });

  describe('a renewal round', () => {
    /** The channel's licence in a renewal round with a rival interested and rich. */
    function round(): GameState {
      const s = managed();
      s.automation.licenses = true;
      for (const r of s.rivals) r.money = 100_000_000;
      s.auctions.push({ id: 'a1', medium: 'tv', regionId: 'capital', reserve: 50_000, endsOn: s.day + 20, interested: 1, bid: null, holder: { ownerId: PLAYER, channelId: 'ch1', value: 1_000_000 } });
      return s;
    }
    const bidOf = (s: GameState) => s.auctions[0]!.bid;

    it('the manager bids what no rival can beat, and says so', () => {
      const s = round();
      const safe = safeRenewalBid(s, s.auctions[0]!);
      expect(safe).toBeGreaterThan(s.auctions[0]!.reserve);
      expect(automationReserve(s)).toBeGreaterThan(0);
      runAutomation(s);
      expect(bidOf(s)?.amount).toBe(safe);
      expect(mails(s).some((m) => /cm bid .* to keep Test’s licence in/.test(m))).toBe(true);
    });

    it('does nothing with the switch off, below the skill bar, without a desk, or with no rival interested', () => {
      const off = round();
      off.automation.licenses = false;
      runAutomation(off);
      expect(bidOf(off)).toBeNull();
      const weak = round();
      weak.employees.find((e) => e.id === 'cm')!.skill = AUTOMATION.skillAbove;
      runAutomation(weak);
      expect(bidOf(weak)).toBeNull();
      const deskless = round();
      deskless.rooms = deskless.rooms.filter((r) => r.type !== 'managementOffice');
      runAutomation(deskless);
      expect(bidOf(deskless)).toBeNull();
      const quiet = round();
      quiet.auctions[0]!.interested = 0;
      runAutomation(quiet);
      expect(bidOf(quiet)).toBeNull();
    });

    it('does not bid when it would break the reserve', () => {
      const s = round();
      s.money = safeRenewalBid(s, s.auctions[0]!) + automationReserve(s) - 1;
      runAutomation(s);
      expect(bidOf(s)).toBeNull();
    });

    it('leaves a bid you made', () => {
      const s = round();
      s.auctions[0]!.bid = { amount: 60_000, channelId: 'ch1' } as never;
      runAutomation(s);
      expect(bidOf(s)?.amount).toBe(60_000);
    });
  });

  describe('contracts and seasons', () => {
    const contentOn = (s: GameState) => {
      s.automation.contentDeals = true;
      return s;
    };

    it('a studio contract that ends is signed again with the same titles and months', () => {
      const s = sign(contentOn(managed()));
      s.day = s.studioDeals[0]!.endDay - 1;
      updateLibrary(s, new Set());
      expect(s.studioDeals).toHaveLength(0);
      expect(s.automation.ended).toHaveLength(1);
      const money = s.money;
      runAutomation(s);
      expect(s.studioDeals).toHaveLength(1);
      expect(s.studioDeals[0]).toMatchObject({ studioId: quick.id, titles: 10, months: 3 });
      expect(s.money).toBeLessThan(money);
      expect(s.automation.ended).toEqual([]);
      expect(mails(s).some((m) => /cm signed .* again: 10 titles for 3 months/.test(m))).toBe(true);
    });

    it('a studio a rival took first is not signed, and the mail says so', () => {
      const s = contentOn(managed());
      s.automation.ended = [{ kind: 'studio', studioId: quick.id, titles: 10, months: 3 }];
      s.studioDeals.push({ id: 'sd-r', studioId: quick.id, ownerId: 'rival', titles: 10, perAiring: 100, upfront: 0, startDay: s.day, endDay: s.day + 90, months: 3 });
      runAutomation(s);
      expect(s.studioDeals.filter((d) => d.ownerId === PLAYER)).toHaveLength(0);
      expect(mails(s).some((m) => /did not sign .* again/.test(m))).toBe(true);
    });

    it('a season that ends is followed by the next, for a series that drew enough', () => {
      const s = contentOn(managed());
      const series = aSeries(s);
      series.popularity = PRODUCTION.popularity.reference;
      s.automation.ended = [{ kind: 'season', seriesId: series.id }];
      runAutomation(s);
      expect(s.seasonDeals).toHaveLength(1);
      expect(s.seasonDeals[0]).toMatchObject({ seriesId: series.id, season: series.season + 1 });
      expect(mails(s).some((m) => /cm signed season .* again/.test(m))).toBe(true);
    });

    it('a series that drew less than the reference, or a stopped one, is not signed', () => {
      const s = contentOn(managed());
      const series = aSeries(s);
      series.popularity = PRODUCTION.popularity.reference - 0.01;
      s.automation.ended = [{ kind: 'season', seriesId: series.id }];
      runAutomation(s);
      expect(s.seasonDeals).toHaveLength(0);
      series.popularity = PRODUCTION.popularity.reference;
      series.stopped = true;
      s.automation.ended = [{ kind: 'season', seriesId: series.id }];
      runAutomation(s);
      expect(s.seasonDeals).toHaveLength(0);
    });

    it('nothing is signed with the switch off, or without a channel manager who works', () => {
      const off = managed();
      off.automation.ended = [{ kind: 'studio', studioId: quick.id, titles: 10, months: 3 }];
      runAutomation(off);
      expect(off.studioDeals).toHaveLength(0);
      const weak = contentOn(managed(AUTOMATION.skillAbove));
      weak.automation.ended = [{ kind: 'studio', studioId: quick.id, titles: 10, months: 3 }];
      runAutomation(weak);
      expect(weak.studioDeals).toHaveLength(0);
      expect(weak.automation.ended).toEqual([]);
    });

    it('does not sign when it would break the reserve', () => {
      const s = contentOn(managed());
      s.automation.ended = [{ kind: 'studio', studioId: quick.id, titles: 10, months: 3 }];
      s.money = automationReserve(s) + 1;
      runAutomation(s);
      expect(s.studioDeals).toHaveLength(0);
      expect(mails(s).some((m) => /did not sign .* days of running costs/.test(m))).toBe(true);
    });

    it('an ended deal is not noted with the switch off, and switching off clears the notes', () => {
      const off = sign(managed());
      off.day = off.studioDeals[0]!.endDay - 1;
      updateLibrary(off, new Set());
      expect(off.automation.ended).toEqual([]);
      const on = contentOn(managed());
      on.automation.ended = [{ kind: 'season', seriesId: 'x' }];
      const cleared = setAutomation(on, 'contentDeals', false);
      if (!cleared.ok) throw new Error(cleared.error);
      expect(cleared.state.automation.ended).toEqual([]);
    });
  });
});
