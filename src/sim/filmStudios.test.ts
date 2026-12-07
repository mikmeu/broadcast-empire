import { describe, expect, it } from 'vitest';
import { FILM_STUDIOS } from '../config/balance';
import { FILM_STUDIO_LIST } from '../config/filmStudios';
import { endStudio, signStudio, type ActionResult } from './actions';
import { canAir, libraryUsed, pickTitles, updateLibrary } from './content';
import { dealBlocker, endPenalty, monthsToDays, proposeDeal, titleOptions, warnAboutStudios } from './filmStudios';
import { DUE } from './guide';
import { sensibleBot } from './bots';
import { advance } from './tick';
import { payTitles } from './economy';
import { titleSupply } from './insight';
import { fromSaveFile, toSaveFile } from './save';
import { createInitialState } from './newGame';
import type { GameState } from './state';
import { unlockAll } from './unlocks';

function ok(result: ActionResult): GameState & { lastId?: string } {
  if (!result.ok) throw new Error(result.error);
  return Object.assign(result.state, { lastId: result.id });
}
const error = (result: ActionResult) => (result.ok ? 'no error' : result.error);

/** A rich company with a radio channel and a library of server racks, which needs no post room. */
function company(): GameState {
  const s = unlockAll(structuredClone(advance(sensibleBot(createInitialState(1)), 30)));
  s.money = 50_000_000;
  s.rooms.push({ type: 'library', furniture: [{ type: 'serverRack', tier: 2 }] } as unknown as GameState['rooms'][number]);
  return s;
}

describe('film studios (#683)', () => {
  it('nine studios, three of each tier, each with a catalogue that fits its tier', () => {
    expect(FILM_STUDIO_LIST).toHaveLength(9);
    for (const tier of ['big', 'medium', 'small'] as const) expect(FILM_STUDIO_LIST.filter((s) => s.tier === tier)).toHaveLength(3);
    for (const studio of FILM_STUDIO_LIST) expect(titleOptions(studio).length).toBeGreaterThan(0);
    expect(FILM_STUDIO_LIST.some((s) => !s.genres.includes('movies'))).toBe(true);
    expect(FILM_STUDIO_LIST.some((s) => s.genres.length === 2)).toBe(true);
  });

  it('proposes the tier price, cheaper for more titles', () => {
    const s = company();
    expect(proposeDeal(s, 'gmg', 50).perAiring).toBe(Math.round(FILM_STUDIOS.pricePerAiring.big * 1));
    expect(proposeDeal(s, 'gmg', 200).perAiring).toBeLessThan(proposeDeal(s, 'gmg', 50).perAiring);
    expect(proposeDeal(s, 'miramaxi', 10).perAiring).toBe(FILM_STUDIOS.pricePerAiring.small);
    const terms = proposeDeal(s, 'paramountain', 100);
    expect(terms.total).toBe(terms.perAiring * 100);
    expect(terms.upfront).toBe(Math.round(terms.total * FILM_STUDIOS.upfrontShare));
  });

  it('says what stands in the way of a contract', () => {
    const s = company();
    expect(dealBlocker(s, 'miramaxi', 10, 12)).toBeNull();
    expect(dealBlocker(s, 'miramaxi', 15, 12)).toMatch(/titles/);
    expect(dealBlocker(s, 'miramaxi', 10, 5)).toMatch(/3, 6 or 12/);
    expect(dealBlocker({ ...s, rooms: s.rooms.filter((r) => r.type !== 'library') }, 'miramaxi', 10, 12)).toMatch(/post room|library/);
    expect(dealBlocker({ ...s, money: -1 }, 'miramaxi', 10, 12)).toMatch(/red/);
    expect(dealBlocker({ ...s, money: 100 }, 'miramaxi', 10, 12)).toMatch(/Not enough money/);
    expect(dealBlocker({ ...s, unlocked: [] }, 'miramaxi', 10, 12)).toMatch(/level/);
    const held = ok(signStudio(s, 'miramaxi', 10, 12));
    expect(dealBlocker(held, 'miramaxi', 10, 12)).toMatch(/under contract/);
    // 400 titles are all the racks hold.
    expect(dealBlocker(ok(signStudio(s, 'sheep17', 300, 12)), 'gmg', 300, 12)).toMatch(/no room/);
  });

  it('signing pays the upfront part and puts the titles in the library', () => {
    const s = company();
    const terms = proposeDeal(s, 'paramountain', 60);
    const signed = ok(signStudio(s, 'paramountain', 60, 6));
    expect(signed.money).toBe(s.money - terms.upfront);
    expect(signed.studioDeals).toHaveLength(1);
    const deal = signed.studioDeals[0]!;
    expect(deal).toMatchObject({ studioId: 'paramountain', ownerId: 'player', titles: 60, perAiring: terms.perAiring, months: 6 });
    expect(deal.endDay - deal.startDay).toBe(monthsToDays(6));
    expect(signed.library).toHaveLength(60);
    expect(libraryUsed(signed)).toBe(libraryUsed(s) + 60);
    for (const t of signed.library) expect(t).toMatchObject({ dealId: deal.id, perAiring: terms.perAiring, freshness: 1, genre: 'movies' });
    expect(new Set(signed.library.map((t) => t.name)).size).toBe(60);
  });

  it('signing leaves the main stream of chance as it was', () => {
    const s = company();
    const signed = ok(signStudio(s, 'a2447', 20, 3));
    expect(signed.rngState).toBe(s.rngState);
  });

  it('a documentary studio delivers documentaries, and one that makes both delivers both', () => {
    const s = company();
    const docs = ok(signStudio(s, 'discovelry', 40, 12));
    expect(docs.library.every((t) => t.genre === 'documentary')).toBe(true);
    const both = ok(signStudio(s, 'univershal', 120, 12));
    expect(new Set(both.library.map((t) => t.genre))).toEqual(new Set(['movies', 'documentary']));
  });

  it('a title of a contract has no airings cap, and is paid at the contract price', () => {
    const s = ok(signStudio(company(), 'miramaxi', 10, 12));
    const t = s.library[0]!;
    expect(t.airingsLeft).toBe(0);
    expect(canAir(t)).toBe(true);
    const aired = structuredClone(s);
    for (let i = 0; i < 100; i++) updateLibrary(aired, new Set([t.id]));
    expect(aired.library).toHaveLength(10);
    expect(aired.library.find((x) => x.id === t.id)!.airingsLeft).toBe(0);
    expect(aired.library.find((x) => x.id === t.id)!.freshness).toBeLessThan(1);
    const paid = structuredClone(s);
    payTitles(paid, new Set([t.id]));
    expect(s.money - paid.money).toBe(t.perAiring);
  });

  it('the supply of a genre counts the days of the contract', () => {
    const s = ok(signStudio(company(), 'miramaxi', 10, 12));
    const show = { id: 'film-show', name: 'Films', genre: 'movies' as const, hostId: null, staffIds: [], writerIds: [], editorIds: [], studioId: null, freshness: 1, tone: 'normal' as const };
    s.shows.push(show);
    s.channels[0]!.schedule[3] = show.id;
    const supply = titleSupply(s).find((x) => x.genre === 'movies')!;
    expect(supply.days).toBeGreaterThan(300);
    expect(supply.titles).toBe(10);
  });

  it('a contract ends with its length, and its titles leave the library', () => {
    const s = ok(signStudio(company(), 'miramaxi', 10, 3));
    const deal = s.studioDeals[0]!;
    const ending = structuredClone(s);
    ending.day = deal.endDay - 2;
    updateLibrary(ending, new Set());
    expect(ending.library).toHaveLength(10);
    ending.day = deal.endDay - 1;
    updateLibrary(ending, new Set());
    expect(ending.library).toHaveLength(0);
    expect(ending.studioDeals).toHaveLength(0);
    expect(ending.messages.some((m) => /Miramaxi has ended|contract with Miramaxi has ended/.test(m.text))).toBe(true);
  });

  it('ending early costs half of the rest of the contract', () => {
    const s = ok(signStudio(company(), 'paramountain', 60, 12));
    const deal = s.studioDeals[0]!;
    // At once: half of titles × price.
    expect(endPenalty(s, deal)).toBe(Math.round(60 * deal.perAiring * 0.5));
    // Half through: a quarter.
    const half = { ...s, day: deal.startDay + Math.round((deal.endDay - deal.startDay) / 2) };
    expect(Math.abs(endPenalty(half, deal) - 60 * deal.perAiring * 0.25)).toBeLessThan(30);
    const ended = ok(endStudio(half, deal.id));
    expect(ended.money).toBe(half.money - endPenalty(half, deal));
    expect(ended.studioDeals).toHaveLength(0);
    expect(ended.library).toHaveLength(0);
    // The studio can be signed again.
    expect(dealBlocker(ended, 'paramountain', 60, 12)).toBeNull();
    expect(error(endStudio(ended, deal.id))).toMatch(/doesn’t exist/);
  });

  it('a program of films airs a contract title', () => {
    const s = ok(signStudio(company(), 'miramaxi', 10, 12));
    const show = { id: 'film-show', name: 'Films', genre: 'movies' as const, hostId: null, staffIds: [], writerIds: [], editorIds: [], studioId: null, freshness: 1, tone: 'normal' as const };
    s.shows.push(show);
    const channel = s.channels[0]!;
    channel.schedule[3] = show.id;
    const picked = pickTitles(s).get(`${channel.id}:3`);
    expect(picked?.dealId).toBe(s.studioDeals[0]!.id);
  });
});

describe('film studios: the warning before the end (#684)', () => {
  it('an e-mail goes out once, 30 days before the contract ends', () => {
    const s = ok(signStudio(company(), 'miramaxi', 10, 3));
    const deal = s.studioDeals[0]!;
    const texts = (state: GameState) => state.messages.filter((m) => /Miramaxi ends on/.test(m.text));
    const before = structuredClone(s);
    before.day = deal.endDay - FILM_STUDIOS.warnDays - 1;
    warnAboutStudios(before);
    expect(texts(before)).toHaveLength(0);
    const on = structuredClone(s);
    on.day = deal.endDay - FILM_STUDIOS.warnDays;
    warnAboutStudios(on);
    expect(texts(on)).toHaveLength(1);
    on.day += 1;
    warnAboutStudios(on);
    expect(texts(on)).toHaveLength(1);
  });

  it('Penny’s hint is due in the last month of a contract, and not before', () => {
    const s = ok(signStudio(company(), 'miramaxi', 10, 3));
    const deal = s.studioDeals[0]!;
    expect(DUE['studio-ending']!(s)).toBe(false);
    s.day = deal.endDay - FILM_STUDIOS.warnDays;
    expect(DUE['studio-ending']!(s)).toBe(true);
  });
});

describe('film studios: the save (#683)', () => {
  it('a save of version 143 loads with no contracts, and keeps its films with their airings', () => {
    const s = createInitialState(1);
    s.library.push({ id: 'old', name: 'Old Film', genre: 'movies', quality: 0.6, airingsLeft: 7, freshness: 1, fee: 0, perAiring: 500 });
    const file = JSON.parse(JSON.stringify(toSaveFile(s, 0)));
    delete file.state.studioDeals;
    file.version = 143;
    const loaded = fromSaveFile(file).state;
    expect(loaded.studioDeals).toEqual([]);
    expect(loaded.library.find((t) => t.id === 'old')).toMatchObject({ airingsLeft: 7 });
    expect(canAir(loaded.library.find((t) => t.id === 'old')!)).toBe(true);
  });
});
