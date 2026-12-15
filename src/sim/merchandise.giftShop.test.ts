import { describe, expect, it } from 'vitest';
import { BUSY, MERCH, MERCH_BY_GENRE, MERCH_NAME_MAX, ORDERS, SEASON, SHIRT_FAME, type MerchKind } from '../config/balance';
import type { FurnitureType } from '../config/office';
import { buyBoxes, clearShelf, closeChannel, createItem, deleteItem, deleteShow, moveFurniture, placeItem, renameItem, rotateFurniture, setItemPrice, setSalesJob, storeFurniture } from './actions';
import { blackFriday } from './busySpells';
import { toDay } from './calendar';
import { takeEpisodes } from './recording';
import { ownEventFixture } from './fixtures';
import { tick } from './tick';
import { findItem } from './commands/merch';
import {
  demandFor, fairUnitPrice, groupHolds, growFans, inStorage, kindBlocker, kindDemand, kindTerms, kindsOfShow, merchPriceFactor, merchandiseStuck, onShow, orderPackers, ordersBand, ordersBlocker, ordersDoubled, roomLeft, sellMerchandise, shelfPieces, shopHolds, soldThisWeek, storageNextToShop, tapeEra, tillCapacity, unitPrice, weeklyDemand,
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
const show = (id: string, genre: Show['genre'], fans = 0.8, hype = 0.8): Show => ({ id, name: id, genre, hostId: null, staffIds: [], writerIds: [], editorIds: [], studioId: null, freshness: 1, tone: 'normal', fans, hype, episodesAired: 400 });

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
  s.merch.items = [{ id: 'toy', kind: 'toy', subject: 'kids', season: 1, name: 'Kids: toy', units: 0, paid: 0, sold: [] }];
  for (const f of s.rooms[0]!.furniture.filter((f) => f.type === 'toyShelf')) f.goods = 'toy';
  const seller = { ...structuredClone(s.employees[0]!), id: 'seller', role: 'sales' as const, salesJob: 'till' as const, skill: 100, morale: 100 };
  s.employees = [seller];
  return s;
}

/** Puts an item in the state without the gates (the gates have their own tests). */
function addItem(s: GameState, kind: MerchKind, subject: string, season = 1, units = 0): MerchItem {
  const item: MerchItem = { id: `${kind}-${subject}-${season}`, kind, subject, season, name: `${kind} ${subject}`, units, paid: units * 2, sold: [] };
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

/** Brings everything that was bought into the stock at once: the vans and the post room have their own tests (deliveries.test.ts). */
const arrive = (s: GameState) => {
  for (const lot of s.merch.deliveries.ordered) {
    const item = s.merch.items.find((i) => i.id === lot.item)!;
    item.units += lot.units;
    item.paid += lot.paid;
  }
  s.merch.deliveries.ordered = [];
  return s;
};

const buy = (s: GameState, id: string, count: number) => {
  const r = buyBoxes(s, id, count);
  if (!r.ok) throw new Error(r.error);
  return arrive(r.state);
};

const ok = (r: ReturnType<typeof placeItem>) => {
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
    expect(groupHolds(s, 'clothes')).toBe(100);
    expect(groupHolds(s, 'toys')).toBe(100);
    expect(groupHolds(s, 'tapes')).toBe(100);
    expect(groupHolds(s, 'mugs')).toBe(100);
    expect(groupHolds(s, 'posters')).toBe(0);
    expect(shopHolds(s, s.merch.items[0]!)).toBe(100);
    s.rooms[0]!.furniture.find((f) => f.id === 'table')!.condition = 0;
    expect(groupHolds(s, 'clothes')).toBe(0);
    s.rooms[0]!.furniture.find((f) => f.id === 'toys1')!.condition = 0;
    expect(shopHolds(s, s.merch.items[0]!)).toBe(50);
  });

  it('buys boxes of an item, one or many, with the reasons it cannot', () => {
    const s = shopGame();
    const r = buyBoxes(s, 'toy', 1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.money).toBe(s.money - MERCH.box * 4);
    expect(r.state.ledger.merchStock).toBe(MERCH.box * 4);
    // The boxes are on their way: a van brings them the next day.
    expect(unitsOf(r.state, 'toy')).toBe(0);
    expect(r.state.merch.deliveries.ordered).toEqual([{ item: 'toy', units: MERCH.box, paid: MERCH.box * 4, day: s.day }]);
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
    const toy = s.merch.items[0]!;
    expect(onShow(s, toy)).toBe(100);
    expect(inStorage(s)).toBe(50);
    expect(roomLeft(s, toy)).toBe(200);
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
    expect(kinds('hitList')).toEqual(['mixtape']); // #586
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
    const stocked = buy(ok(placeItem(made.state, item.id, 'tapes')), item.id, 1);
    // The engineer leaves: no more boxes, but what is there still sells.
    stocked.employees = stocked.employees.filter((e) => e.id !== 'eng');
    expect(buyBoxes(stocked, item.id, 1).ok).toBe(false);
    const result = dayOf(stocked, 'hits');
    sellMerchandise(stocked, result, employeesWithDesk(stocked));
    expect(result.merchandise ?? 0).toBeGreaterThan(0);
  });

  it('a hit list sells mixtapes on the same rules as top 40 (#586)', () => {
    const s = shopGame();
    s.shows.push(show('chart', 'hitList'));
    expect(kindBlocker(s, 'mixtape', 'chart', 1)).toMatch(/audio engineer/);
    expect(createItem(s, 'chart', 'mixtape', 1, 'Chart Hits').ok).toBe(false);
    s.rooms.push(room('audio', 'audioRoom', 12, 4, [['adesk', 'audioDesk']]));
    s.employees.push({ ...structuredClone(s.employees[0]!), id: 'eng', role: 'engineer', salesJob: undefined });
    expect(kindBlocker(s, 'mixtape', 'chart', 1)).toBeNull();
    const made = createItem(s, 'chart', 'mixtape', 1, 'Chart Hits');
    if (!made.ok) throw new Error(made.error);
    const item = made.state.merch.items[made.state.merch.items.length - 1]!;
    const stocked = buy(ok(placeItem(made.state, item.id, 'tapes')), item.id, 1);
    const result = dayOf(stocked, 'chart');
    sellMerchandise(stocked, result, employeesWithDesk(stocked));
    expect(result.merchandise ?? 0).toBeGreaterThan(0);
  });

  it('a season tape opens after 65 new episodes, and a box set after four seasons (#592)', () => {
    const s = shopGame();
    const sitcom = show('sit', 'sitcom');
    s.shows.push(sitcom);
    sitcom.episodesAired = SEASON.episodes - 1;
    expect(kindBlocker(s, 'seasonTape', 'sit', 1)).toMatch(/1 new episodes to go/);
    sitcom.episodesAired = SEASON.episodes;
    expect(kindBlocker(s, 'seasonTape', 'sit', 1)).toBeNull();
    expect(kindBlocker(s, 'seasonTape', 'sit', 2)).toMatch(/new episodes to go/);
    expect(kindBlocker(s, 'boxSet', 'sit', 1)).toMatch(/four finished seasons/);
    sitcom.episodesAired = SEASON.episodes * 4;
    expect(kindBlocker(s, 'boxSet', 'sit', 1)).toBeNull();
    expect(kindBlocker(s, 'boxSet', 'sit', 5)).toMatch(/new episodes to go/);
    expect(createItem(s, 'sit', 'boxSet', 2, '').ok).toBe(false);
    // A recorded show counts a new episode out of the can, not a day on the air and not a rerun.
    sitcom.episodesAired = 0;
    sitcom.canned = { episodes: 5, quality: 0.8 };
    growFans(s, dayOf(s, 'sit'));
    expect(sitcom.episodesAired).toBe(0);
    takeEpisodes(s, dayOf(s, 'sit'));
    expect(sitcom.episodesAired).toBe(1);
    const rerun = dayOf(s, 'sit');
    rerun.channels[0]!.slots[0]!.rerun = true;
    takeEpisodes(s, rerun);
    expect(sitcom.episodesAired).toBe(1);
    // A live show counts a day on the air, a day off it does not.
    const talent = show('tal', 'talentShow');
    s.shows.push(talent);
    talent.episodesAired = 0;
    growFans(s, dayOf(s, 'tal'));
    expect(talent.episodesAired).toBe(1);
    growFans(s, { day: s.day, channels: [] });
    expect(talent.episodesAired).toBe(1);
    // None before 1978 on TV.
    s.day = toDay(1975, 1, 1);
    sitcom.episodesAired = 1000;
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

describe('shelves and prices (0.24.0, #522)', () => {  const piecesOf = (s: GameState, id: string) => shelfPieces(s).filter((p) => p.piece.goods === id).map((p) => p.piece.id);

  it('places an item on a piece of its group; a piece holds one item and an item can stand on several', () => {
    const s = shopGame();
    const game = addItem(s, 'boardGame', 'quiz', 1, 0);
    s.shows.push(show('quiz', 'gameShow'));
    expect(piecesOf(s, 'toy')).toEqual(['toys1', 'toys2']);
    const placed = ok(placeItem(s, game.id, 'toys1'));
    expect(piecesOf(placed, game.id)).toEqual(['toys1']);
    // What stood on the piece is replaced, and stays on the other one.
    expect(piecesOf(placed, 'toy')).toEqual(['toys2']);
    expect(ok(placeItem(placed, game.id, 'toys2')).rooms[0]!.furniture.filter((f) => f.goods === game.id)).toHaveLength(2);
    expect(ok(clearShelf(placed, 'toys1')).rooms[0]!.furniture.find((f) => f.id === 'toys1')!.goods).toBeUndefined();
  });

  it('refuses a piece of another group, a piece outside a gift shop, and an item that is not there', () => {
    const s = shopGame();
    const tape = addItem(s, 'seasonTape', 'kids', 1, 0);
    const wrong = placeItem(s, tape.id, 'toys1');
    expect(wrong.ok ? '' : wrong.error).toMatch(/Toy and game shelf 1 holds toys and games, not tapes/);
    expect(placeItem(s, tape.id, 'tapes').ok).toBe(true);
    expect(placeItem(s, tape.id, 'ws').ok).toBe(false);
    expect(placeItem(s, 'nothing', 'tapes').ok).toBe(false);
    expect(clearShelf(s, 'ws').ok).toBe(false);
  });

  it('numbers the pieces by their type, in the order of the shop', () => {
    expect(shelfPieces(shopGame()).map((p) => p.label)).toEqual(['Tape shelf 1', 'Clothing table 1', 'Toy and game shelf 1', 'Toy and game shelf 2', 'Mug shelf 1']);
  });

  it('a piece forgets its item when it is put away, but keeps it moved, turned or sent to another gift shop', () => {
    const s = shopGame();
    s.rooms.push(room('shop2', 'giftShop', 20, 6, []));
    const there = ok(moveFurniture(s, 'shop', 'toys1', { roomId: 'shop2', x: 0, y: 2 }));
    expect(there.rooms.find((r) => r.roomId === 'shop2')!.furniture[0]!.goods).toBe('toy');
    const stored = ok(storeFurniture(s, 'shop', 'toys2'));
    expect(stored.storage[0]!.goods).toBeUndefined();
    expect(ok(rotateFurniture(s, 'shop', 'toys1')).rooms[0]!.furniture.find((f) => f.id === 'toys1')!.goods).toBe('toy');
  });

  it('a deleted item and a cleared subject leave their pieces empty', () => {
    const s = shopGame();
    expect(piecesOf(ok(deleteItem(s, 'toy')), 'toy')).toEqual([]);
    expect(ok(deleteItem(s, 'toy')).rooms[0]!.furniture.some((f) => f.goods)).toBe(false);
    const gone = buy(s, 'toy', 1);
    expect(ok(deleteShow(gone, 'kids')).rooms[0]!.furniture.some((f) => f.goods)).toBe(false);
  });

  it('shows each item what its own pieces hold, and what does not fit waits in storage', () => {
    const s = buy(shopGame(), 'toy', 2);
    const toy = s.merch.items[0]!;
    const off = ok(clearShelf(ok(clearShelf(s, 'toys1')), 'toys2'));
    expect(onShow(off, off.merch.items[0]!)).toBe(0);
    expect(inStorage(off)).toBe(100);
    expect(onShow(s, toy)).toBe(100);
    const wrong = buyBoxes(off, 'toy', 8);
    expect(wrong.ok ? '' : wrong.error).toMatch(/no shelf|room/);
  });

  it('an item on no shelf says to put it on one when the storage is full', () => {
    const s = shopGame();
    s.rooms = s.rooms.filter((r) => r.type !== 'storageRoom');
    const off = ok(clearShelf(ok(clearShelf(s, 'toys1')), 'toys2'));
    const r = buyBoxes(off, 'toy', 1);
    expect(r.ok ? '' : r.error).toMatch(/put it on a shelf/);
  });

  it('an item on no shelf sells nothing at the till, but still sells by order', () => {
    const s = buy(shopGame(), 'toy', 2);
    const off = ok(clearShelf(ok(clearShelf(s, 'toys1')), 'toys2'));
    const result = dayOf(off, 'kids', 100_000);
    sellMerchandise(off, result, employeesWithDesk(off));
    expect(result.merchandise).toBeUndefined();
    // With packers (Phone-in lines, a post room, a person on orders) the same goods sell.
    off.techs = [...off.techs, 'phoneIns'];
    off.rooms.push(room('post', 'postRoom', 10, 3, [['case', 'sortingCase']]));
    off.employees.push({ ...structuredClone(off.employees[0]!), id: 'packer', salesJob: 'orders', skill: 100, morale: 100 });
    const ordered = dayOf(off, 'kids', 100_000);
    sellMerchandise(off, ordered, employeesWithDesk(off));
    // The order is packed as a parcel: the money comes when the afternoon van takes it.
    expect(ordered.merchUnits?.toy).toBeGreaterThan(0);
    expect(off.merch.deliveries.parcels[0]!.money).toBeGreaterThan(0);
  });

  it('cuts every item by the same share when the till cannot ring up everything', () => {
    const s = shopGame();
    s.shows.push(show('quiz', 'gameShow', 0.9, 0.9));
    const game = addItem(s, 'boardGame', 'quiz', 1, 500);
    s.rooms[0]!.furniture.push(piece('bg', 'toyShelf', 3, 3));
    s.rooms[0]!.furniture.find((f) => f.id === 'bg')!.goods = game.id;
    s.merch.items[0]!.units = 100;
    s.employees[0]!.skill = 5;
    const result: DayResult = { day: s.day, channels: [{ ...dayOf(s, 'kids', 200_000).channels[0]!, slots: [{ showId: 'kids', titleId: null, programName: 'T', quality: 0.9, listeners: 200_000, share: 0.1, revenue: 1 }, { showId: 'quiz', titleId: null, programName: 'T', quality: 0.9, listeners: 200_000, share: 0.1, revenue: 1 }] }] };
    const wanted = (item: MerchItem) => Math.min(demandFor(s, item, 1995, 200_000) * MERCH.walkIn, onShow(s, item) * MERCH.turnover);
    const before = s.merch.items.map((i) => ({ i, want: wanted(i) }));
    expect(tillCapacity(s, employeesWithDesk(s))).toBeLessThan(before[0]!.want + before[1]!.want);
    sellMerchandise(s, result, employeesWithDesk(s));
    const shares = before.map(({ i, want }) => result.merchUnits![i.id]! / want);
    expect(shares[0]).toBeGreaterThan(0);
    expect(shares[0]).toBeCloseTo(shares[1]!, 6);
  });

  it('keeps the units sold on each of the last 7 days', () => {
    const s = buy(shopGame(), 'toy', 2);
    for (let day = 0; day < 9; day++) sellMerchandise(s, dayOf(s, 'kids', 100_000), employeesWithDesk(s));
    expect(s.merch.items[0]!.sold).toHaveLength(7);
    const week = soldThisWeek(s.merch.items[0]!);
    expect(week).toBeGreaterThan(0);
    expect(week).toBeLessThanOrEqual(100 - s.merch.items[0]!.units + 1e-9);
  });

  it('the price keeps the whole demand at the fair price and none at half as much again, above or below', () => {
    expect(merchPriceFactor(10, 10)).toBe(1);
    expect(merchPriceFactor(12.5, 10)).toBeCloseTo(0.5);
    expect(merchPriceFactor(7.5, 10)).toBeCloseTo(0.5);
    expect(merchPriceFactor(15, 10)).toBe(0);
    expect(merchPriceFactor(5, 10)).toBe(0);
    expect(merchPriceFactor(30, 10)).toBe(0);
  });

  it('sets a price in steps of 50 cent up to three times the fair price, and null goes back to the fair one', () => {
    const s = shopGame();
    const toy = s.merch.items[0]!;
    expect(fairUnitPrice(s, toy)).toBe(10);
    expect(unitPrice(s, toy)).toBe(10);
    const set = ok(setItemPrice(s, 'toy', 12.5));
    expect(unitPrice(set, set.merch.items[0]!)).toBe(12.5);
    expect(setItemPrice(s, 'toy', 12.3).ok).toBe(false);
    expect(setItemPrice(s, 'toy', 0).ok).toBe(false);
    expect(setItemPrice(s, 'toy', 30.5).ok).toBe(false);
    expect(setItemPrice(s, 'toy', 30).ok).toBe(true);
    const back = ok(setItemPrice(set, 'toy', null));
    expect(back.merch.items[0]!.price).toBeUndefined();
    // A saved price stays when the fair price drops with the era.
    set.day = toDay(2015, 3, 1);
    expect(unitPrice(set, set.merch.items[0]!)).toBe(12.5);
  });

  it('a price off the fair one cuts what is wanted, at the till and by order', () => {
    const s = shopGame();
    const toy = s.merch.items[0]!;
    const fair = demandFor(s, toy, 1995, 50_000);
    toy.price = 12.5;
    expect(demandFor(s, toy, 1995, 50_000)).toBeCloseTo(fair * 0.5);
    toy.price = 15;
    expect(demandFor(s, toy, 1995, 50_000)).toBe(0);
  });

  it('profit peaks at the fair price for every kind, with normal demand', () => {
    const kinds: [MerchKind, Show['genre']][] = [['mixtape', 'top40'], ['seasonTape', 'kids'], ['boxSet', 'kids'], ['clothing', 'sitcom'], ['poster', 'sitcom'], ['toy', 'kids'], ['boardGame', 'gameShow'], ['mug', 'kids'], ['shirt', 'kids']];
    for (const [kind, genre] of kinds) {
      for (const year of [1980, 1995, 2005, 2015]) {
        const terms = kindTerms(kind, year, { genre });
        if (!terms) continue;
        const profit = (price: number) => (price - terms.pay) * merchPriceFactor(price, terms.price);
        for (let price = MERCH.price.min; price <= terms.price * MERCH.price.maxTimes; price += MERCH.price.step) expect(profit(terms.price)).toBeGreaterThanOrEqual(profit(price) - 1e-9);
      }
    }
  });

  it('the tab’s dot shows for goods on no shelf, and for a price nobody will pay', () => {
    const s = buy(shopGame(), 'toy', 1);
    expect(merchandiseStuck(s, employeesWithDesk(s))).toBe(false);
    const off = ok(clearShelf(ok(clearShelf(s, 'toys1')), 'toys2'));
    expect(merchandiseStuck(off, employeesWithDesk(off))).toBe(true);
    s.merch.items[0]!.price = 15;
    expect(merchandiseStuck(s, employeesWithDesk(s))).toBe(true);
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
    // Nobody is at the till, so all of it went by order: packed, and paid when the van takes it.
    const money = s.merch.deliveries.parcels.reduce((n, p) => n + p.money, 0);
    expect(result.merchandise).toBeUndefined();
    expect(money).toBeLessThan(units * 10);
    expect(money).toBeGreaterThan(units * 10 * (1 - Math.max(grade, ordersBand(30).refund) - 1e-9) - 1e-6);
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
  /** Goods on every piece that holds some, so the shoppers have the whole shop to walk in. */
  function stocked(): GameState {
    const s = shopGame();
    s.merch.items[0]!.units = 100;
    for (const [kind, id] of [['seasonTape', 'tapes'], ['clothing', 'table'], ['mug', 'mugs']] as const) {
      const item = addItem(s, kind, kind === 'mug' ? 'ch1' : 'kids', 1, 50);
      s.rooms[0]!.furniture.find((f) => f.id === id)!.goods = item.id;
    }
    return s;
  }

  const shoppers = (state: GameState) => {
    const found = new Set<string>();
    for (let beat = 0; beat < DAY_BEATS; beat++) for (const p of peopleOnFloor(state, 1, beat)) if (p.id.startsWith('visitor-shopper-')) found.add(p.id);
    return found;
  };

  it('stand at the shelves in shop hours, as yesterday’s sales call for, while someone is on the till', () => {
    // (The layout keeps what it worked out for a state, so each question gets a state of its own.)
    expect(shoppers(shopGame()).size).toBe(0);
    const s = stocked();
    s.lastDay = { day: s.day, channels: [], merchandise: 500, merchUnits: { toy: MERCH.shoppers.unitsPerShopper * 3 } };
    expect(shoppers(structuredClone(s)).size).toBe(3);
    // Nothing stands on the pieces: nobody comes to look at them (0.24.0, #522).
    const bare = structuredClone(s);
    for (const item of bare.merch.items) item.units = 0;
    expect(shoppers(bare).size).toBe(0);
    // Nobody on the till: nobody comes.
    s.employees[0]!.salesJob = 'deals';
    expect(shoppers(structuredClone(s)).size).toBe(0);
  });

  it('are at most two to a piece', () => {
    const s = stocked();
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

describe('busy spells in the gift shop (#524)', () => {
  /** Units of the toy that sold at the till on a day, for few listeners so no limit holds the sales back. */
  const sellOn = (s: GameState, day: number, listeners = 5_000) => {
    s.day = day;
    const result = dayOf(s, 'kids', listeners);
    sellMerchandise(s, result, employeesWithDesk(s));
    return result.merchUnits?.toy ?? 0;
  };
  const withHallEvent = (s: GameState, eventDay: number) => {
    s.rooms.push(room('hall', 'eventHall', 12, 4, []));
    s.ownEvents = [ownEventFixture({ day: eventDay, venue: 'hall', channelId: s.channels[0]!.id })];
    return s;
  };
  const normalDay = toDay(1995, 3, 1);
  const christmasDay = blackFriday(1995) + 5;

  it('fans want twice as much at the till from Black Friday to Christmas Day', () => {
    const normal = sellOn(buy(shopGame(), 'toy', 2), normalDay);
    expect(normal).toBeGreaterThan(0);
    expect(sellOn(buy(shopGame(), 'toy', 2), christmasDay)).toBeCloseTo(normal * BUSY.christmas, 6);
    expect(sellOn(buy(shopGame(), 'toy', 2), blackFriday(1995))).toBeCloseTo(normal * BUSY.christmas, 6);
  });

  it('an event in your own hall lifts the walk-ins for the day and the day after, not the day after that', () => {
    const normal = sellOn(buy(shopGame(), 'toy', 2), normalDay);
    expect(sellOn(withHallEvent(buy(shopGame(), 'toy', 2), normalDay), normalDay)).toBeCloseTo(normal * BUSY.event, 6);
    expect(sellOn(withHallEvent(buy(shopGame(), 'toy', 2), normalDay), normalDay + 1)).toBeCloseTo(normal * BUSY.event, 6);
    expect(sellOn(withHallEvent(buy(shopGame(), 'toy', 2), normalDay), normalDay + 2)).toBeCloseTo(normal, 6);
  });

  it('an event at an outside venue changes nothing', () => {
    const s = buy(shopGame(), 'toy', 2);
    s.ownEvents = [ownEventFixture({ day: normalDay, venue: 'large', channelId: s.channels[0]!.id })];
    expect(sellOn(s, normalDay)).toBeCloseTo(sellOn(buy(shopGame(), 'toy', 2), normalDay), 6);
  });

  it('the event leaves orders alone, and Christmas doubles them', () => {
    const packed = (s: GameState, day: number) => {
      s.techs = [...s.techs, 'phoneIns'];
      s.rooms.push(room('post', 'postRoom', 20, 3, [['case', 'sortingCase']]));
      s.employees.push({ ...structuredClone(s.employees[0]!), id: 'packer', salesJob: 'orders', skill: 100, morale: 100 });
      for (const f of s.rooms[0]!.furniture) delete f.goods;
      s.day = day;
      const result = dayOf(s, 'kids', 5_000);
      sellMerchandise(s, result, employeesWithDesk(s));
      return result.merchUnits?.toy ?? 0;
    };
    const normal = packed(buy(shopGame(), 'toy', 2), normalDay);
    expect(normal).toBeGreaterThan(0);
    expect(packed(withHallEvent(buy(shopGame(), 'toy', 2), normalDay), normalDay)).toBeCloseTo(normal, 6);
    expect(packed(buy(shopGame(), 'toy', 2), christmasDay)).toBeCloseTo(normal * BUSY.christmas, 6);
  });

  it('the shelf still limits what sells, and the demand the tab shows follows the coming week', () => {
    const s = buy(shopGame(), 'toy', 2);
    expect(sellOn(s, christmasDay, 400_000)).toBeLessThanOrEqual(100 * MERCH.turnover + 1e-9);
    const item = s.merch.items[0]!;
    s.lastDay = dayOf(s, 'kids', 20_000);
    s.day = blackFriday(1995) - 8;
    const before = weeklyDemand(s, item);
    s.day = blackFriday(1995) - 3;
    expect(weeklyDemand(s, item)).toBeGreaterThan(before);
    s.day = blackFriday(1995) + 3;
    expect(weeklyDemand(s, item)).toBeCloseTo(before * BUSY.christmas, 6);
  });

  it('mails come a week before Black Friday and on the day, with a gift shop that works', () => {
    const mails = (s: GameState, day: number) => {
      s.day = day;
      return tick(s).messages.filter((m) => /Black Friday/.test(m.text)).map((m) => m.text);
    };
    const bf = blackFriday(1995);
    expect(mails(shopGame(), bf - 8)).toEqual([expect.stringMatching(/Black Friday is in a week/)]);
    expect(mails(shopGame(), bf - 1)).toEqual([expect.stringMatching(/It is Black Friday/)]);
    expect(mails(shopGame(), bf - 5)).toEqual([]);
    const noShop = shopGame();
    noShop.rooms = noShop.rooms.filter((r) => r.type !== 'giftShop');
    expect(mails(noShop, bf - 8)).toEqual([]);
    const locked = shopGame();
    locked.unlocked = [];
    expect(mails(locked, bf - 1)).toEqual([]);
  });
});
