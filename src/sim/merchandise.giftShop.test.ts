import { describe, expect, it } from 'vitest';
import { MERCH, MERCH_BY_GENRE, MERCH_NAME_MAX, ORDERS, SEASON, SHIRT_FAME, type MerchKind } from '../config/balance';
import type { FurnitureType } from '../config/office';
import { buyBoxes, closeChannel, createItem, deleteItem, deleteShow, renameItem, setSalesJob } from './actions';
import { toDay } from './calendar';
import { findItem } from './commands/merch';
import {
  demandFor, growFans, inStorage, kindBlocker, kindDemand, kindTerms, kindsOfShow, onShow, orderPackers, ordersBand, ordersBlocker, ordersDoubled, roomLeft, sellMerchandise, shopHolds, storageNextToShop, tapeEra, tillCapacity,
} from './merchandise';
import { DAY_BEATS, peopleOnFloor } from '../office/layout';
import { createInitialState } from './newGame';
import { employeesWithDesk } from './office';
import { removeEmployee } from './staff';
import { fromSaveFile, SAVE_VERSION, toSaveFile } from './save';
import { PLAYER, type DayResult, type Furniture, type GameState, type MerchItem, type RentedRoom, type Show } from './state';

const piece = (id: string, type: FurnitureType, x = 0, y = 0): Furniture => ({ id, type, x, y, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
const room = (roomId: string, type: RentedRoom['type'], x: number, w: number, kit: [string, FurnitureType, number?, number?][]): RentedRoom => ({
  roomId, name: roomId, floor: 1, x, y: 0, w, h: 5, door: { x: x + 1.5, z: 0 }, type, furniture: kit.map(([id, t, px, py]) => piece(id, t, px, py)), cleanliness: 100, issue: null,
});
const show = (id: string, genre: Show['genre'], fans = 0.8, hype = 0.8): Show => ({ id, name: id, genre, hostId: null, staffIds: [], writerIds: [], editorIds: [], studioId: null, freshness: 1, tone: 'normal', fans, hype, daysAired: 400 });

/** A company in 1995 with a gift shop (till, baskets, a tape shelf, a clothing table, two toy shelves, a mug shelf), a storage room beside it, and a TV kids show with its toys. */
function shopGame(): GameState {
  const s = createInitialState(1);
  s.day = toDay(1995, 3, 1);
  s.unlocked = ['merchandise'];
  s.money = 1_000_000;
  s.rooms = [
    room('shop', 'giftShop', 0, 6, [['till1', 'till', 4, 4], ['bask', 'shoppingBasket', 2, 4], ['tapes', 'tapeShelf', 0, 0], ['table', 'clothingTable', 2, 0], ['toys1', 'toyShelf', 4, 0], ['toys2', 'toyShelf', 5, 0], ['mugs', 'mugShelf', 0, 2]]),
    room('store', 'storageRoom', 6, 3, [['truck', 'handTruck'], ['boxes', 'boxStack']]),
    room('office', 'office', 0, 8, [['ws', 'workstation'], ['ws2', 'workstation']]),
  ];
  s.channels = [{ id: 'ch1', name: 'Test', logo: { shape: 'circle', color: '#000000', initials: 'T' }, medium: 'tv', managerId: null, schedule: [], reputation: {}, lastEvent: null, social: null, adMinutes: 0 } as unknown as GameState['channels'][number]];
  s.shows = [show('kids', 'kids')];
  s.merch.items = [{ id: 'toy', kind: 'toy', subject: 'kids', season: 1, name: 'Kids: toy', units: 0, paid: 0 }];
  const seller = { ...structuredClone(s.employees[0]!), id: 'seller', role: 'sales' as const, salesJob: 'till' as const, skill: 100, morale: 100 };
  s.employees = [seller];
  return s;
}

/** Puts an item in the state without the gates (the gates have their own tests). */
function addItem(s: GameState, kind: MerchKind, subject: string, season = 1, units = 0): MerchItem {
  const item: MerchItem = { id: `${kind}-${subject}-${season}`, kind, subject, season, name: `${kind} ${subject}`, units, paid: units * 2 };
  s.merch.items.push(item);
  return item;
}

/** A day on which the show was on the air with `listeners`. */
function dayOf(state: GameState, showId: string, listeners = 20_000): DayResult {
  return {
    day: state.day,
    channels: [{ channelId: 'ch1', name: 'Test', onAir: true, ownerId: PLAYER, isPlayer: true, medium: 'tv', slots: [{ showId, titleId: null, programName: 'Test', quality: 0.9, listeners, share: 0.1, revenue: 1_000 }], regionListeners: {}, audienceListeners: {}, revenue: 1_000 } as DayResult['channels'][number]],
  };
}

const buy = (s: GameState, id: string, count: number) => {
  const r = buyBoxes(s, id, count);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

const unitsOf = (s: GameState, id: string) => s.merch.items.find((i) => i.id === id)!.units;

describe('the gift shop (0.21.0, #362)', () => {
  it('a cult show with devoted fans outsells a big sitcom nobody cares about', () => {
    const s = shopGame();
    const cult = show('cult', 'kids', 0.9, 0.8);
    const big = show('big', 'sitcom', 0.2, 0.5);
    s.shows.push(cult, big);
    expect(kindDemand(s, 'seasonTape', 'cult', 1995, 5_000)).toBeGreaterThan(kindDemand(s, 'seasonTape', 'big', 1995, 100_000));
  });

  it('listeners count as a square root: ten times the listeners is about three times the buyers', () => {
    const s = shopGame();
    s.shows.push(show('a', 'sitcom'));
    const a = kindDemand(s, 'clothing', 'a', 1995, 10_000);
    const b = kindDemand(s, 'clothing', 'a', 1995, 100_000);
    expect(b / a).toBeCloseTo(Math.sqrt(10), 1);
    // A show off the air still sells a little.
    expect(kindDemand(s, 'clothing', 'a', 1995, 0)).toBeGreaterThan(0);
  });

  it('hype fades, faster off the air, and rises while the show beats its fans', () => {
    const s = shopGame();
    const k = s.shows[0]!;
    k.fans = 0.2;
    k.hype = 0.5;
    growFans(s, dayOf(s, k.id));
    expect(k.hype).toBeGreaterThan(0.5 * (1 - MERCH.hype.fade));
    k.fans = 0.9;
    k.hype = 0.5;
    growFans(s, dayOf(s, k.id));
    expect(k.hype).toBeLessThan(0.5);
    k.hype = 0.5;
    growFans(s, { day: s.day, channels: [] });
    expect(k.hype).toBeCloseTo(0.5 * (1 - MERCH.hype.fadeOffAir));
  });

  it('each piece holds its fixed amount of its group, and a broken one holds nothing', () => {
    const s = shopGame();
    expect(shopHolds(s, 'clothes')).toBe(100);
    expect(shopHolds(s, 'toys')).toBe(100);
    expect(shopHolds(s, 'tapes')).toBe(100);
    expect(shopHolds(s, 'mugs')).toBe(100);
    expect(shopHolds(s, 'posters')).toBe(0);
    s.rooms[0]!.furniture.find((f) => f.id === 'table')!.condition = 0;
    expect(shopHolds(s, 'clothes')).toBe(0);
  });

  it('buys boxes of an item, one or many, with the reasons it cannot', () => {
    const s = shopGame();
    const r = buyBoxes(s, 'toy', 1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.money).toBe(s.money - MERCH.box * 4);
    expect(r.state.ledger.merchStock).toBe(MERCH.box * 4);
    expect(unitsOf(r.state, 'toy')).toBe(MERCH.box);
    // Any whole number of boxes: 3 is 100 on the shelves and 50 in storage.
    expect(unitsOf(buy(s, 'toy', 3), 'toy')).toBe(3 * MERCH.box);
    expect(buyBoxes(s, 'toy', 0).ok).toBe(false);
    expect(buyBoxes(s, 'toy', 1.5).ok).toBe(false);
    // No room: 100 on the shelves, 250 in the boxes next door.
    const full = buyBoxes(buy(s, 'toy', 7), 'toy', 1);
    expect(full.ok).toBe(false);
    const locked = buyBoxes({ ...s, unlocked: [] }, 'toy', 1);
    expect(locked.ok ? '' : locked.error).toMatch(/level 9/);
    const noShop = buyBoxes({ ...s, rooms: [] }, 'toy', 1);
    expect(noShop.ok ? '' : noShop.error).toMatch(/gift shop/);
    const poor = buyBoxes({ ...s, money: 10 }, 'toy', 1);
    expect(poor.ok ? '' : poor.error).toMatch(/Not enough money/);
    const noPiece = shopGame();
    noPiece.rooms[0]!.furniture = noPiece.rooms[0]!.furniture.filter((f) => f.type !== 'toyShelf');
    const none = buyBoxes(noPiece, 'toy', 1);
    expect(none.ok ? '' : none.error).toMatch(/toys and games/);
  });

  it('the goods beyond the pieces wait in storage', () => {
    const s = buy(shopGame(), 'toy', 3);
    expect(onShow(s, 'toys')).toBe(100);
    expect(inStorage(s)).toBe(50);
    expect(roomLeft(s, 'toys')).toBe(200);
  });

  it('follows the era: no TV tapes in 1970, VHS dear in 1980, DVDs in 2000, cheap again in 2015; CDs from 1988', () => {
    const tv = { genre: 'kids' } as const;
    expect(tapeEra(1970, tv)).toBeNull();
    expect(kindTerms('seasonTape', 1970, tv)).toBeNull();
    expect(kindTerms('seasonTape', 1980, tv)).toMatchObject({ price: 60, pay: 30, name: 'VHS tapes' });
    expect(kindTerms('seasonTape', 1990, tv)!.price).toBe(30);
    expect(kindTerms('seasonTape', 1995, tv)!.price).toBe(15);
    expect(kindTerms('seasonTape', 2000, tv)).toMatchObject({ price: 18, name: 'DVDs' });
    expect(kindTerms('seasonTape', 2015, tv)!.price).toBe(10);
    expect(kindTerms('boxSet', 1995, tv)!.price).toBe(15 * MERCH.boxSetPrice);
    expect(kindTerms('mixtape', 1970)).toMatchObject({ price: 8, name: 'mixtapes' });
    expect(kindTerms('mixtape', 1987)!.name).toBe('mixtapes');
    expect(kindTerms('mixtape', 1988)).toMatchObject({ price: 12, name: 'CDs', demand: 1 });
    expect(kindTerms('mixtape', 1998)!.demand).toBe(0.8);
    expect(kindTerms('mixtape', 2010)!.demand).toBe(0.1);
    const s = shopGame();
    s.shows.push(show('k', 'kids'));
    expect(kindDemand(s, 'seasonTape', 'k', 1970, 20_000)).toBe(0);
  });

  it('sells at the till, up to a fifth of what is on show', () => {
    let s = buy(shopGame(), 'toy', 2);
    const sold = (state: GameState) => {
      const result = dayOf(state, 'kids');
      sellMerchandise(state, result, employeesWithDesk(state));
      return result;
    };
    const result = sold(s);
    const units = result.merchUnits!.toy!;
    expect(units).toBeGreaterThan(0);
    expect(units).toBeLessThanOrEqual(100 * MERCH.turnover + 1e-9);
    expect(result.merchandise).toBeCloseTo(units * 10);
    expect(unitsOf(s, 'toy')).toBeCloseTo(100 - units);
    // With less on show, less sells.
    s = buy(shopGame(), 'toy', 1);
    const less = sold(s);
    expect(less.merchUnits!.toy!).toBeLessThan(units);
    // With nobody on the till, nothing sells.
    const nobody = buy(shopGame(), 'toy', 2);
    nobody.employees[0]!.salesJob = 'deals';
    expect(sold(nobody).merchandise).toBeUndefined();
  });

  it('a low grade at the till caps what sells', () => {
    const strong = buy(shopGame(), 'toy', 2);
    const weak = buy(shopGame(), 'toy', 2);
    weak.employees[0]!.skill = 10;
    expect(tillCapacity(weak, employeesWithDesk(weak))).toBeLessThan(tillCapacity(strong, employeesWithDesk(strong)));
    const run = (state: GameState) => {
      const result = dayOf(state, 'kids', 400_000);
      state.shows[0]!.fans = 1;
      sellMerchandise(state, result, employeesWithDesk(state));
      return result.merchUnits?.toy ?? 0;
    };
    expect(run(weak)).toBeLessThan(run(strong));
  });

  it('goods left on a cancelled show clear at a fifth of what they cost, as merchandise income', () => {
    const s = buy(shopGame(), 'toy', 2);
    const cost = 4 * MERCH.box * 2;
    const before = s.money;
    const r = deleteShow(s, 'kids');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.money - before).toBeCloseTo(cost * MERCH.clearance);
    expect(r.state.ledger.merchandise).toBeCloseTo(cost * MERCH.clearance);
    expect(r.state.merch.items).toHaveLength(0);
    expect(MERCH.clearance).toBe(0.2);
  });

  it('a bought title sells nothing', () => {
    const s = shopGame();
    s.shows.push(show('film', 'movies'));
    expect(kindsOfShow(s.shows[1]!)).toEqual([]);
    expect(kindDemand(s, 'clothing', 'film', 1995, 50_000)).toBe(0);
  });
});

describe('items per kind of show (0.24.0, #521)', () => {
  it('each genre sells its own kinds, and news sells nothing', () => {
    const kinds = (genre: Show['genre']) => kindsOfShow(show('x', genre));
    expect(kinds('top40')).toEqual(['mixtape']);
    expect(kinds('rock')).toEqual(['mixtape']);
    expect(kinds('classical')).toEqual(['mixtape']);
    expect(kinds('radioDrama')).toEqual(['seasonTape', 'boxSet']);
    for (const genre of ['soap', 'sitcom', 'reality', 'talentShow'] as const) expect(kinds(genre)).toEqual(['seasonTape', 'boxSet', 'clothing', 'poster']);
    expect(kinds('kids')).toEqual(['seasonTape', 'boxSet', 'toy']);
    expect(kinds('gameShow')).toEqual(['boardGame']);
    for (const genre of ['news', 'tvNews', 'morningShow', 'talk', 'talkShow', 'sportsCommentary', 'podcastTalk', 'tvSports'] as const) expect(kinds(genre)).toEqual([]);
    // Music videos are a bought title: nothing, even if the table had them.
    expect(kinds('musicVideos')).toEqual([]);
    expect(Object.keys(MERCH_BY_GENRE)).not.toContain('news');
  });

  it('mixtapes open with an audio engineer at an audio desk, and stay on sale when he leaves', () => {
    const s = shopGame();
    s.shows.push(show('hits', 'top40'));
    expect(kindBlocker(s, 'mixtape', 'hits', 1)).toMatch(/audio engineer/);
    expect(createItem(s, 'hits', 'mixtape', 1, 'Hits').ok).toBe(false);
    s.rooms.push(room('audio', 'audioRoom', 12, 4, [['adesk', 'audioDesk']]));
    s.employees.push({ ...structuredClone(s.employees[0]!), id: 'eng', role: 'engineer', salesJob: undefined });
    expect(kindBlocker(s, 'mixtape', 'hits', 1)).toBeNull();
    const made = createItem(s, 'hits', 'mixtape', 1, 'Summer Hits ');
    if (!made.ok) throw new Error(made.error);
    const item = made.state.merch.items[made.state.merch.items.length - 1]!;
    expect(item.name).toBe('Summer Hits');
    const stocked = buy(made.state, item.id, 1);
    // The engineer leaves: no more boxes, but what is there still sells.
    stocked.employees = stocked.employees.filter((e) => e.id !== 'eng');
    expect(buyBoxes(stocked, item.id, 1).ok).toBe(false);
    const result = dayOf(stocked, 'hits');
    sellMerchandise(stocked, result, employeesWithDesk(stocked));
    expect(result.merchandise ?? 0).toBeGreaterThan(0);
  });

  it('a season tape opens after 90 days on the air, and a box set after four seasons', () => {
    const s = shopGame();
    const sitcom = show('sit', 'sitcom');
    s.shows.push(sitcom);
    sitcom.daysAired = SEASON.days - 1;
    expect(kindBlocker(s, 'seasonTape', 'sit', 1)).toMatch(/1 days to go/);
    sitcom.daysAired = SEASON.days;
    expect(kindBlocker(s, 'seasonTape', 'sit', 1)).toBeNull();
    expect(kindBlocker(s, 'seasonTape', 'sit', 2)).toMatch(/days to go/);
    expect(kindBlocker(s, 'boxSet', 'sit', 1)).toMatch(/four finished seasons/);
    sitcom.daysAired = SEASON.days * 4;
    expect(kindBlocker(s, 'boxSet', 'sit', 1)).toBeNull();
    expect(kindBlocker(s, 'boxSet', 'sit', 5)).toMatch(/days to go/);
    expect(createItem(s, 'sit', 'boxSet', 2, '').ok).toBe(false);
    // A day on the air counts towards a season, a day off it does not.
    sitcom.daysAired = 0;
    growFans(s, dayOf(s, 'sit'));
    expect(sitcom.daysAired).toBe(1);
    growFans(s, { day: s.day, channels: [] });
    expect(sitcom.daysAired).toBe(1);
    // None before 1978 on TV.
    s.day = toDay(1975, 1, 1);
    sitcom.daysAired = 1000;
    expect(kindBlocker(s, 'seasonTape', 'sit', 1)).toMatch(/1978/);
  });

  it('one item to a subject, kind and season; it is named, renamed and deleted when empty', () => {
    const s = shopGame();
    const made = createItem(s, 'kids', 'seasonTape', 1, '');
    if (!made.ok) throw new Error(made.error);
    expect(made.state.merch.items.find((i) => i.kind === 'seasonTape')!.name).toBe('kids: season 1');
    expect(createItem(made.state, 'kids', 'seasonTape', 1, 'Again').ok).toBe(false);
    expect(createItem(made.state, 'kids', 'seasonTape', 2, 'Second').ok).toBe(true);
    expect(createItem(s, 'kids', 'clothing', 1, 'Shirts').ok).toBe(false);
    const tape = made.state.merch.items.find((i) => i.kind === 'seasonTape')!;
    const renamed = renameItem(made.state, tape.id, '  Captain   Cathode ');
    if (!renamed.ok) throw new Error(renamed.error);
    expect(renamed.state.merch.items.find((i) => i.id === tape.id)!.name).toBe('Captain Cathode');
    expect(renameItem(made.state, tape.id, '   ').ok).toBe(false);
    const long = renameItem(made.state, tape.id, 'x'.repeat(60));
    if (!long.ok) throw new Error(long.error);
    expect(findItem(long.state, 'seasonTape', 'kids', 1)!.name).toHaveLength(MERCH_NAME_MAX);
    const stocked = buy(made.state, tape.id, 1);
    expect(deleteItem(stocked, tape.id).ok).toBe(false);
    expect(deleteItem(made.state, tape.id).ok).toBe(true);
  });

  it('the newest season sells most, and old seasons add choice but no income', () => {
    const s = shopGame();
    s.shows = [show('sit', 'sitcom')];
    s.merch.items = [];
    const one = addItem(s, 'seasonTape', 'sit', 1, 50);
    const alone = demandFor(s, one, 1995, 20_000);
    expect(alone).toBeCloseTo(kindDemand(s, 'seasonTape', 'sit', 1995, 20_000));
    const two = addItem(s, 'seasonTape', 'sit', 2, 50);
    const old = demandFor(s, one, 1995, 20_000);
    const fresh = demandFor(s, two, 1995, 20_000);
    expect(fresh).toBeCloseTo(old * 2);
    expect(old + fresh).toBeCloseTo(alone);
    // A box set is wanted about a third as much as a season tape.
    expect(kindDemand(s, 'boxSet', 'sit', 1995, 20_000) / kindDemand(s, 'seasonTape', 'sit', 1995, 20_000)).toBeCloseTo(0.3);
  });

  it('a host’s shirt sells only above the fame level, on fame', () => {
    const s = shopGame();
    const host = { ...structuredClone(s.employees[0]!), id: 'host1', name: 'Ann', role: 'host' as const, fame: SHIRT_FAME - 1 };
    s.employees.push(host);
    expect(kindBlocker(s, 'shirt', 'host1', 1)).toMatch(/fame/);
    expect(kindDemand(s, 'shirt', 'host1', 1995, 100_000)).toBe(0);
    host.fame = SHIRT_FAME;
    expect(kindBlocker(s, 'shirt', 'host1', 1)).toBeNull();
    const low = kindDemand(s, 'shirt', 'host1', 1995, 100_000);
    host.fame = 80;
    expect(kindDemand(s, 'shirt', 'host1', 1995, 100_000)).toBeGreaterThan(low);
    // A news host has one too: it is the host’s, not the show’s.
    s.shows.push(show('news', 'news'));
    s.shows[1]!.hostId = 'host1';
    expect(kindBlocker(s, 'shirt', 'host1', 1)).toBeNull();
  });

  it('a channel sells a mug on its reputation', () => {
    const s = shopGame();
    const channel = s.channels[0]!;
    channel.reputation = { capital: 0.2 };
    const low = kindDemand(s, 'mug', channel.id, 1995, 50_000);
    channel.reputation = { capital: 0.8 };
    expect(kindDemand(s, 'mug', channel.id, 1995, 50_000)).toBeCloseTo(low * 4);
    expect(kindBlocker(s, 'mug', channel.id, 1)).toBeNull();
  });

  it('goods of a closed channel and of a host who leaves clear at a fifth of their cost', () => {
    const s = shopGame();
    const channel = s.channels[0]!;
    const mug = addItem(s, 'mug', channel.id, 1, 100);
    const closed = closeChannel(s, channel.id);
    if (!closed.ok) throw new Error(closed.error);
    expect(closed.state.merch.items.some((i) => i.id === mug.id)).toBe(false);
    expect(closed.state.money - s.money).toBeCloseTo(mug.paid * MERCH.clearance);
    const withHost = shopGame();
    withHost.employees.push({ ...structuredClone(withHost.employees[0]!), id: 'host1', role: 'host' as const, fame: 60 });
    const shirt = addItem(withHost, 'shirt', 'host1', 1, 50);
    const before = withHost.money;
    removeEmployee(withHost, 'host1');
    expect(withHost.merch.items.some((i) => i.id === shirt.id)).toBe(false);
    expect(withHost.money - before).toBeCloseTo(shirt.paid * MERCH.clearance);
    expect(withHost.ledger.merchandise).toBeCloseTo(shirt.paid * MERCH.clearance);
  });
});

describe('orders (0.21.0, #362)', () => {
  it('handle 100, 200, 300 or 500 a week by grade, and refund 10, 5, 1 or 0 per cent', () => {
    expect(ORDERS.bands.map((b) => [b.perWeek, b.refund])).toEqual([[100, 0.1], [200, 0.05], [300, 0.01], [500, 0]]);
    expect(ordersBand(0).perWeek).toBe(100);
    expect(ordersBand(29).perWeek).toBe(100);
    expect(ordersBand(30).perWeek).toBe(200);
    expect(ordersBand(49).perWeek).toBe(200);
    expect(ordersBand(50).perWeek).toBe(300);
    expect(ordersBand(69).perWeek).toBe(300);
    expect(ordersBand(70).perWeek).toBe(500);
    expect(ordersBand(100).refund).toBe(0);
  });

  /** The shop game with a second salesperson on orders and what orders need. */
  function ordersGame(): GameState {
    const s = buy(shopGame(), 'toy', 2);
    s.techs = [...s.techs, 'phoneIns'];
    s.rooms.push(room('post', 'postRoom', 10, 3, [['case', 'sortingCase']]));
    s.employees.push({ ...structuredClone(s.employees[0]!), id: 'packer', salesJob: 'orders', skill: 100, morale: 100 });
    s.employees[0]!.salesJob = 'deals';
    return s;
  }

  it('open with Phone-in lines, a post room, and a storage room that touches the shop', () => {
    const s = ordersGame();
    expect(ordersBlocker(s)).toBeNull();
    expect(orderPackers(s, employeesWithDesk(s))).toHaveLength(1);
    expect(ordersBlocker({ ...s, techs: s.techs.filter((t) => t !== 'phoneIns') })).toMatch(/Phone-in/);
    expect(ordersBlocker({ ...s, rooms: s.rooms.filter((r) => r.type !== 'postRoom') })).toMatch(/post room/);
    // Move the storage room away from the shop: the orders stop.
    expect(storageNextToShop(s, 'store')).toBe(true);
    s.rooms.find((r) => r.roomId === 'store')!.x = 20;
    expect(storageNextToShop(s, 'store')).toBe(false);
    expect(orderPackers(s, employeesWithDesk(s))).toHaveLength(0);
  });

  it('sell by order, with the refunds taken off the money', () => {
    const s = ordersGame();
    s.employees[1]!.skill = 10;
    s.employees[1]!.morale = 100;
    const grade = ordersBand(0).refund;
    const result = dayOf(s, 'kids', 100_000);
    s.shows[0]!.fans = 1;
    sellMerchandise(s, result, employeesWithDesk(s));
    const units = result.merchUnits?.toy ?? 0;
    expect(units).toBeGreaterThan(0);
    // Nobody is at the till, so all of it went by order.
    expect(result.merchandise!).toBeLessThan(units * 10);
    expect(result.merchandise!).toBeGreaterThan(units * 10 * (1 - Math.max(grade, ordersBand(30).refund) - 1e-9) - 1e-6);
  });

  it('double with the Internet and a working server rack', () => {
    const s = ordersGame();
    const one = orderPackers(s, employeesWithDesk(s))[0]!.units;
    expect(ordersDoubled(s)).toBe(false);
    s.techs = [...s.techs, 'internet'];
    s.rooms.push(room('lib', 'library', 12, 4, [['rack', 'serverRack']]));
    expect(ordersDoubled(s)).toBe(true);
    expect(orderPackers(s, employeesWithDesk(s))[0]!.units).toBeCloseTo(one * ORDERS.internetFactor);
    s.rooms.find((r) => r.roomId === 'lib')!.furniture[0]!.condition = 0;
    expect(ordersDoubled(s)).toBe(false);
  });
});

describe('seating by person (0.21.0, #362)', () => {
  it('a salesperson sits at the till, the hand truck or a workstation by their job, and back', () => {
    const s = shopGame();
    const where = (state: GameState) => employeesWithDesk(state).get('seller')?.roomId;
    expect(where(s)).toBe('shop');
    let r = setSalesJob(s, 'seller', 'orders');
    if (!r.ok) throw new Error(r.error);
    expect(where(r.state)).toBe('store');
    r = setSalesJob(r.state, 'seller', 'deals');
    if (!r.ok) throw new Error(r.error);
    expect(where(r.state)).toBe('office');
    r = setSalesJob(r.state, 'seller', 'till');
    if (!r.ok) throw new Error(r.error);
    expect(where(r.state)).toBe('shop');
  });

  it('puts someone without a till nowhere, and one till takes one person', () => {
    const s = shopGame();
    s.employees.push({ ...structuredClone(s.employees[0]!), id: 'second' });
    expect(employeesWithDesk(s).has('second')).toBe(false);
    s.rooms = s.rooms.filter((r) => r.type !== 'giftShop');
    expect(employeesWithDesk(s).has('seller')).toBe(false);
  });

  it('forgets the place of their own when the job changes the kind of desk', () => {
    const s = shopGame();
    s.employees[0]!.desk = 'till1';
    const r = setSalesJob(s, 'seller', 'deals');
    if (!r.ok) throw new Error(r.error);
    expect(r.state.employees[0]!.desk).toBeNull();
  });
});

describe('shoppers (0.21.0, #362)', () => {
  const shoppers = (state: GameState) => {
    const found = new Set<string>();
    for (let beat = 0; beat < DAY_BEATS; beat++) for (const p of peopleOnFloor(state, 1, beat)) if (p.id.startsWith('visitor-shopper-')) found.add(p.id);
    return found;
  };

  it('stand at the shelves in shop hours, as yesterday’s sales call for, while someone is on the till', () => {
    // (The layout keeps what it worked out for a state, so each question gets a state of its own.)
    expect(shoppers(shopGame()).size).toBe(0);
    const s = shopGame();
    s.lastDay = { day: s.day, channels: [], merchandise: 500, merchUnits: { toy: MERCH.shoppers.unitsPerShopper * 3 } };
    expect(shoppers(structuredClone(s)).size).toBe(3);
    // Nobody on the till: nobody comes.
    s.employees[0]!.salesJob = 'deals';
    expect(shoppers(structuredClone(s)).size).toBe(0);
  });

  it('are at most two to a piece', () => {
    const s = shopGame();
    s.lastDay = { day: s.day, channels: [], merchandise: 5_000, merchUnits: { toy: 100_000 } };
    expect(shoppers(s).size).toBeLessThanOrEqual(5 * MERCH.shoppers.perPiece);
    expect(shoppers(s).size).toBeGreaterThan(3);
  });
});

describe('the save (0.21.0, #362)', () => {
  it('moves a game with merchandise to the gift shop: hype from fans, 30 days of the old share, and closed below level 9', () => {
    const s = shopGame();
    s.level = 5;
    s.shows[0]!.fans = 0.6;
    s.shows[0]!.sells = true;
    const file = JSON.parse(JSON.stringify(toSaveFile(s, 0)));
    delete file.state.shows[0].hype;
    delete file.state.ledger.merchStock;
    const loaded = fromSaveFile({ ...file, version: 78 });
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.state.shows[0]!.hype).toBeCloseTo(0.3);
    expect(loaded.state.ledger.merchStock).toBe(0);
    expect(loaded.state.merchGraceUntil).toBe(s.day + MERCH.graceDays);
    expect(loaded.state.unlocked).not.toContain('merchandise');
    expect(loaded.state.messages.some((m) => /gift shop/.test(m.text))).toBe(true);
  });

  it('keeps merchandise open at level 9, and gives a game without it no grace', () => {
    const s = shopGame();
    s.level = 9;
    const loaded = fromSaveFile({ ...JSON.parse(JSON.stringify(toSaveFile(s, 0))), version: 78 });
    expect(loaded.state.unlocked).toContain('merchandise');
    // Never sold anything: nothing to wait for, and no message.
    expect(loaded.state.merchGraceUntil).toBeUndefined();
    expect(loaded.state.messages.some((m) => /gift shop/.test(m.text))).toBe(false);
    const plain = shopGame();
    plain.unlocked = [];
    expect(fromSaveFile({ ...JSON.parse(JSON.stringify(toSaveFile(plain, 0))), version: 78 }).state.merchGraceUntil).toBeUndefined();
  });
});
