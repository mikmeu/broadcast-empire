import { describe, expect, it } from 'vitest';
import { EVENT_COSTS, OWN_EVENTS, OWN_EVENT_LIMITS, STUDIO_LETS } from '../config/balance';
import { HINTS } from '../config/guide';
import { ROOM_TYPE_NAMES, STUDIO_REQUIREMENTS, SET_TYPES, furnitureSpec, isStudioType, type FurnitureType } from '../config/office';
import { TO_RECORD } from '../config/voiceOver';
import { VENUES, hallSize, venueFits } from '../config/venues';
import { buildRoom, cancelEvent, closeChannel, planEvent, type ActionResult } from './actions';
import { toCalendarDate, toDay } from './calendar';
import { letBlocker } from './deals';
import { addMissingEquipment, autoPlaceFurniture, ownEventFixture } from './fixtures';
import { DUE } from './guide';
import { isTvStudio } from './office';
import { kindError, proposeRoom } from './rooms';
import { channelRegions } from './broadcast';
import { growthBot, sensibleBot } from './bots';
import { hasMilestone } from './milestones';
import { createInitialState } from './newGame';
import { lockedReason, unlockAll } from './unlocks';
import { eventAt, eventHalls, eventHosts, firstEventDay, hallBlocker, lastEventDay, ownEventBlocker, ownEventCost, ownEventsIn, venueSize } from './ownEvents';
import type { GameState } from './state';
import { advance, tick } from './tick';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}
const error = (result: ActionResult) => (result.ok ? 'no error' : result.error);

/** The sensible bot's station in Coaxia after a week on the air, with money to spend. */
function station(): GameState {
  const s = structuredClone(advance(unlockAll(sensibleBot(createInitialState(1))), 8));
  s.money = 2_000_000;
  return s;
}

/** A concert at a small venue for a channel, a fortnight from now unless the day is given. */
const concert = (s: GameState, over: Partial<Parameters<typeof planEvent>[1]> = {}): ActionResult =>
  planEvent(s, { channelId: s.channels[0]!.id, name: 'Test Concert', kind: 'concert', venue: 'small', hostId: null, day: s.day + 14, ...over });

describe('planning your own events (#535)', () => {
  it('is paid when planned, and on the day the channel gets its reputation, the host his fame and the company its prestige', () => {
    const s = station();
    const channel = s.channels[0]!;
    const host = eventHosts(s, channel)[0]!;
    const regions = channelRegions(s, channel.id);
    expect(ownEventCost(s, channel, 'gala', 'medium', host.id).total).toBe(OWN_EVENTS.gala.costPerRegion * regions.length + host.salary);

    const day = s.day + 10;
    const planned = ok(planEvent(s, { channelId: channel.id, name: ' Gala Night ', kind: 'gala', venue: 'medium', hostId: host.id, day }));
    expect(s.money - planned.money).toBe(OWN_EVENTS.gala.costPerRegion + host.salary);
    expect(planned.ledger.events).toBe(OWN_EVENTS.gala.costPerRegion + host.salary);
    expect(planned.ownEvents).toHaveLength(1);
    expect(planned.ownEvents[0]).toMatchObject({ name: 'Gala Night', kind: 'gala', channelId: channel.id, venue: 'medium', hostId: host.id, day, status: 'planned', result: null });
    // Nothing is given yet.
    expect(planned.prestige).toBe(0);
    expect(planned.headlines.some((h) => /Gala Night/.test(h.text))).toBe(false);
    expect(hasMilestone(tick(planned), 'firstEvent')).toBe(false);

    const control = advance(s, 10);
    const held = advance(planned, 10);
    expect(held.day).toBe(day);
    expect(held.ownEvents[0]!.status).toBe('held');
    expect(held.prestige).toBe(OWN_EVENTS.gala.prestigePerRegion * regions.length);
    expect(held.channels[0]!.reputation.capital!).toBeGreaterThan(control.channels[0]!.reputation.capital! + OWN_EVENTS.gala.reputation - 0.01);
    expect(held.employees.find((e) => e.id === host.id)!.fame).toBeGreaterThan(control.employees.find((e) => e.id === host.id)!.fame + OWN_EVENTS.gala.fame - 1);
    expect(held.headlines.at(-1)!.text).toMatch(/holds “Gala Night”, a gala at Aerial Fields Assembly Hall, presented by /);
    expect(held.messages.some((m) => /“Gala Night” at .* was a success/.test(m.text))).toBe(true);
    expect(hasMilestone(held, 'firstEvent')).toBe(true);
    // And only once.
    expect(advance(held, 3).prestige).toBe(held.prestige);
  });

  it('needs a name, a date a week to a year ahead, and the money, and the channel on the air', () => {
    const s = station();
    expect(error(concert(s, { name: '   ' }))).toMatch(/name/);
    expect(error(concert(s, { name: 'x'.repeat(OWN_EVENT_LIMITS.nameLength + 1) }))).toMatch(/up to 40 letters/);
    expect(concert(s, { name: 'x'.repeat(OWN_EVENT_LIMITS.nameLength) }).ok).toBe(true);
    expect(error(concert(s, { day: s.day + OWN_EVENT_LIMITS.noticeDays - 1 }))).toMatch(/at least 7 days/);
    expect(concert(s, { day: firstEventDay(s) }).ok).toBe(true);
    expect(concert(s, { day: lastEventDay(s) }).ok).toBe(true);
    expect(error(concert(s, { day: lastEventDay(s) + 1 }))).toMatch(/12 months ahead/);
    expect(error(planEvent({ ...s, money: 1_000 }, { channelId: s.channels[0]!.id, name: 'Big', kind: 'telethon', venue: 'large', hostId: null, day: s.day + 14 }))).toMatch(/Not enough money/);
    expect(error(concert({ ...s, licenses: [] }))).toMatch(/off the air/);
    expect(error(concert(s, { channelId: 'nope' }))).toMatch(/doesn’t exist/);
  });

  it('is limited to two a year per channel: called-off and cancelled ones do not count, and another year or another channel is free', () => {
    const s = station();
    const id = s.channels[0]!.id;
    const year = toCalendarDate(s.day).year;
    const on = (month: number, dayOfMonth: number, yr = year) => toDay(yr, month, dayOfMonth);
    let g = ok(concert(s, { day: on(3, 1) }));
    g = ok(concert(g, { day: on(6, 1) }));
    expect(ownEventsIn(g, id, year)).toHaveLength(OWN_EVENT_LIMITS.perYear);
    expect(error(concert(g, { day: on(9, 1) }))).toMatch(/2 events in \d+ already/);
    // The next calendar year has its own two, and so has another channel.
    expect(concert(g, { day: on(1, 5, year + 1) }).ok).toBe(true);
    // Cancelling one, or one called off, frees the place.
    const cancelled = ok(cancelEvent(g, g.ownEvents[0]!.id));
    expect(concert(cancelled, { day: on(9, 1) }).ok).toBe(true);
    const calledOff = { ...g, ownEvents: g.ownEvents.map((e, i) => (i === 0 ? { ...e, status: 'calledOff' as const } : e)) };
    expect(concert(calledOff, { day: on(9, 1) }).ok).toBe(true);
    // A held one counts for its year.
    const held = { ...g, ownEvents: g.ownEvents.map((e) => ({ ...e, status: 'held' as const })) };
    expect(error(concert(held, { day: on(9, 1) }))).toMatch(/already/);
  });

  it('is one a day per channel, and one a day for a host', () => {
    const s = station();
    const channel = s.channels[0]!;
    const host = eventHosts(s, channel)[0]!;
    const g = ok(concert(s, { hostId: host.id }));
    const day = g.ownEvents[0]!.day;
    expect(error(concert(g, { day }))).toMatch(/has an event on .* already/);
    expect(error(concert(g, { day, hostId: host.id }))).toMatch(/already/);
    expect(concert(g, { day: day + 1, hostId: host.id }).ok).toBe(true);
  });

  it('can be cancelled for the whole price until the day before', () => {
    const s = station();
    const g = ok(concert(s, { venue: 'medium', kind: 'gala' }));
    const back = ok(cancelEvent(g, g.ownEvents[0]!.id));
    expect(back.money).toBe(s.money);
    expect(back.ledger.events).toBe(s.ledger.events);
    expect(back.ownEvents).toEqual([]);
    expect(error(cancelEvent(g, 'nope'))).toMatch(/isn’t planned/);
    // The day itself: the run of the day has taken it, so there is nothing to cancel any more.
    const held = advance(g, 14);
    expect(error(cancelEvent(held, held.ownEvents[0]!.id))).toMatch(/isn’t planned/);
    expect(error(cancelEvent({ ...g, day: g.ownEvents[0]!.day }, g.ownEvents[0]!.id))).toMatch(/today/);
  });

  it('the lift fades again, the prestige stays', () => {
    const s = station();
    const before = advance(s, 300).channels[0]!.reputation.capital!;
    const planned = ok(planEvent(s, { channelId: s.channels[0]!.id, name: 'Marathon', kind: 'telethon', venue: 'large', hostId: null, day: s.day + 8 }));
    const held = advance(planned, 8);
    const after = advance(held, 300);
    expect(held.channels[0]!.reputation.capital!).toBeGreaterThan(advance(s, 8).channels[0]!.reputation.capital! + 0.15);
    expect(after.channels[0]!.reputation.capital! - before).toBeLessThan(0.04);
    expect(after.prestige).toBe(OWN_EVENTS.telethon.prestigePerRegion);
  });

  it('is called off and refunded in full when the channel is off the air on the day, with a warning a week before', () => {
    const s = station();
    const g = ok(concert(s, { day: s.day + 20 }));
    const paid = s.money - g.money;
    const off = { ...g, licenses: [] };
    const warned = advance(off, 13);
    expect(warned.messages.some((m) => /“Test Concert” is a week away .* off the air/.test(m.text))).toBe(true);
    const done = advance(warned, 7);
    expect(done.ownEvents[0]).toMatchObject({ status: 'calledOff' });
    expect(done.ownEvents[0]!.result).toMatch(/off the air/);
    expect(done.prestige).toBe(0);
    expect(done.messages.some((m) => /“Test Concert” on .* is called off/.test(m.text))).toBe(true);
    // The whole price is back: the same days without any event leave the same money.
    expect(paid).toBeGreaterThan(0);
    expect(done.money).toBeCloseTo(advance({ ...s, licenses: [] }, 20).money, 2);
    expect(done.ledger.events).toBe(s.ledger.events);
  });

  it('goes ahead without its host when the host has left, and the fee is paid back', () => {
    const s = station();
    const channel = s.channels[0]!;
    const host = eventHosts(s, channel)[0]!;
    const g = ok(concert(s, { hostId: host.id, day: s.day + 9 }));
    const gone = { ...g, employees: g.employees.filter((e) => e.id !== host.id) };
    const held = advance(gone, 9);
    expect(held.ownEvents[0]).toMatchObject({ status: 'held' });
    expect(held.ownEvents[0]!.cost.host).toBe(0);
    expect(held.ownEvents[0]!.cost.total).toBe(g.ownEvents[0]!.cost.total - host.salary);
    expect(held.prestige).toBe(OWN_EVENTS.concert.prestigePerRegion);
    expect(held.messages.some((m) => /host could not come/.test(m.text))).toBe(true);
    expect(held.ledger.events).toBe(s.ledger.events + g.ownEvents[0]!.cost.total - host.salary);
  });

  it('the rewards count only in the regions that were paid for and the channel still has', () => {
    const s = station();
    const g = ok(concert(s, { day: s.day + 8 }));
    expect(g.ownEvents[0]!.regions).toEqual(channelRegions(s, s.channels[0]!.id));
    const none = { ...g, ownEvents: g.ownEvents.map((e) => ({ ...e, regions: [] })) };
    expect(advance(none, 8).prestige).toBe(0);
  });

  it('closing a channel calls off its planned events and gives the money back, and leaves the held ones', () => {
    const s = station();
    const first = ok(concert(s, { day: s.day + 8 }));
    const held = advance(first, 8);
    const planned = ok(concert(held, { day: held.day + 20 }));
    const closed = ok(closeChannel(planned, planned.channels[0]!.id));
    expect(closed.ownEvents.map((e) => e.status)).toEqual(['held', 'calledOff']);
    expect(closed.ownEvents[1]!.result).toMatch(/closed/);
    expect(closed.money).toBe(held.money);
  });

  it('keeps past events for ten years', () => {
    const s = station();
    const old = { ...s, ownEvents: [ownEventFixture({ id: 'old', day: toDay(toCalendarDate(s.day).year - OWN_EVENT_LIMITS.keepYears - 1, 6, 1) }), ownEventFixture({ id: 'recent', day: s.day - 400 })] };
    expect(tick(old).ownEvents.map((e) => e.id)).toEqual(['recent']);
  });
});

describe('the test players and events (#434, #535)', () => {
  it('plan a concert at most, a year apart, and nothing when the cash is thin', () => {
    let s = unlockAll(createInitialState(1));
    const kinds = new Set<string>();
    while (s.day < 400 && !s.bankrupt) {
      s = tick(growthBot({ ...s, money: Math.max(s.money, 5_000_000) }));
      for (const e of s.ownEvents) kinds.add(e.kind);
    }
    expect(kinds.size).toBeGreaterThan(0);
    expect([...kinds].every((k) => k === 'concert')).toBe(true);
    for (const c of s.channels) {
      const days = s.ownEvents.filter((e) => e.channelId === c.id).map((e) => e.day).sort((a, b) => a - b);
      for (let i = 1; i < days.length; i++) expect(days[i]! - days[i - 1]!).toBeGreaterThan(300);
    }

    const poor = structuredClone(station());
    poor.money = 100_000;
    expect(growthBot(poor).ownEvents).toEqual([]);
  }, 60_000);
});

/** The station with an event hall built on the ground floor and everything on its checklist, with its control room. */
function withHall(s: GameState, extraSeating = 0): { s: GameState; hall: string } {
  const plan = proposeRoom(s, 1, 'eventHall');
  if (!plan) throw new Error('no place for the event hall');
  const built = buildRoom(s, { ...plan, type: 'eventHall' });
  if (!built.ok) throw new Error(built.error);
  let next = ok(addMissingEquipment(built.state, built.id!));
  for (let n = 0; n < extraSeating; n++) next = ok(autoPlaceFurniture(next, built.id!, 'audienceSeating'));
  return { s: next, hall: built.id! };
}

/** The station with a technician on the staff. */
function withTechnician(s: GameState): GameState {
  if (s.employees.some((e) => e.role === 'technician')) return s;
  const tech = { ...structuredClone(s.employees[0]!), id: 'tech-1', name: 'Tess Nician', role: 'technician' as const, location: null, deskId: undefined };
  return { ...s, employees: [...s.employees, tech] };
}

describe('venues and the event hall (#404)', () => {
  it('the event hall is a TV studio that no show is made in, with a stage, audience seating and a control room', () => {
    expect(ROOM_TYPE_NAMES.eventHall).toBe('Event hall');
    expect(STUDIO_REQUIREMENTS.eventHall).toEqual({ camera: 2, studioLights: 2, stage: 1, audienceSeating: 2, controlDesk: 1, audioMixer: 1 });
    expect(isStudioType('eventHall') && isTvStudio('eventHall')).toBe(true);
    expect(furnitureSpec('stage').rooms).toEqual(['eventHall']);
    expect(furnitureSpec('audienceSeating').rooms).toContain('eventHall');
    expect(SET_TYPES).toContain('stage');
  });

  it('is built once events are open, and holds the whole checklist', () => {
    expect(kindError(createInitialState(1), 'eventHall')).toBe(lockedReason('events'));
    expect(kindError(station(), 'eventHall')).toBeNull();
    const { s, hall } = withHall(station());
    expect(eventHalls(s).map((r) => r.roomId)).toEqual([hall]);
    expect(hallBlocker(withTechnician(s), eventHalls(s)[0]!)).toBeNull();
  });

  it('a venue takes its own kind and every smaller one, and a hall is small, medium or large by its seating', () => {
    expect([venueFits('small', 'concert'), venueFits('small', 'gala'), venueFits('medium', 'gala'), venueFits('medium', 'telethon'), venueFits('large', 'telethon'), venueFits('large', 'concert')]).toEqual([true, false, true, false, true, true]);
    expect([hallSize(2), hallSize(3), hallSize(4), hallSize(6)]).toEqual(['small', 'medium', 'large', 'large']);
    expect(Object.values(VENUES).map((v) => v.id)).toEqual(['small', 'medium', 'large']);
    const { s, hall } = withHall(station());
    expect(venueSize(s, hall)).toBe('small');
    expect(venueSize(withHall(station(), 1).s, withHall(station(), 1).hall)).toBe('medium');
    const big = withHall(station(), 2);
    expect(venueSize(big.s, big.hall)).toBe('large');
    expect(venueSize(s, 'no-such-room')).toBeNull();
  });

  it('costs rent, catering and a month of the host’s salary outside, and only 60% catering and the fee at home', () => {
    const { s, hall } = withHall(withTechnician(station()), 2);
    const channel = s.channels[0]!;
    const host = eventHosts(s, channel)[0]!;
    const full = OWN_EVENTS.telethon.costPerRegion * channelRegions(s, channel.id).length;
    const outside = ownEventCost(s, channel, 'telethon', 'large', host.id);
    expect(outside.rent + outside.catering).toBe(full);
    expect(outside.rent).toBe(Math.round(full * EVENT_COSTS.rentShare));
    expect(outside.host).toBe(host.salary);
    expect(outside.total).toBe(full + host.salary);
    const home = ownEventCost(s, channel, 'telethon', hall, host.id);
    expect(home).toMatchObject({ rent: 0, catering: Math.round(full * 0.6), host: host.salary });
    expect(full - home.catering).toBe(Math.round(full * 0.4));
    // Nobody to front it: no fee.
    expect(ownEventCost(s, channel, 'telethon', hall, null).host).toBe(0);

    const day = s.day + 10;
    const planned = ok(planEvent(s, { channelId: channel.id, name: 'Marathon', kind: 'telethon', venue: hall, hostId: host.id, day }));
    expect(s.money - planned.money).toBe(home.total);
    expect(planned.ownEvents[0]).toMatchObject({ venue: hall, venueName: s.rooms.find((r) => r.roomId === hall)!.name, status: 'planned' });
    expect(eventAt(planned, hall)).toBeNull();
    const held = advance(planned, 10);
    expect(held.headlines.at(-1)!.text).toContain(s.rooms.find((r) => r.roomId === hall)!.name);
    expect(eventAt(held, hall)).toMatchObject({ kind: 'telethon', hostId: host.id, name: 'Marathon' });
    expect(eventAt({ ...held, day: held.day + 1 }, hall)).toBeNull();
    expect(eventAt({ ...held, day: held.day - 1 }, hall)).toBeNull();
  });

  it('is refused for a venue too small, a hall that is not ready, let out or without a technician, and a host of another channel', () => {
    const base = withHall(withTechnician(station()));
    const { s, hall } = base;
    const channel = s.channels[0]!;
    const host = eventHosts(s, channel)[0]!;
    const day = firstEventDay(s);
    expect(ownEventBlocker(s, channel, 'gala', 'small', host.id, day)).toMatch(/too small for a gala/);
    expect(ownEventBlocker(s, channel, 'telethon', hall, host.id, day)).toMatch(/too small for a telethon/);
    expect(ownEventBlocker(s, channel, 'concert', hall, host.id, day)).toBeNull();
    expect(ownEventBlocker(s, channel, 'concert', 'nowhere', host.id, day)).toMatch(/doesn’t exist/);
    expect(ownEventBlocker(s, channel, 'concert', 'small', 'nobody', day)).toMatch(/no show on/);

    const unfinished = { ...s, rooms: s.rooms.map((r) => (r.roomId === hall ? { ...r, furniture: r.furniture.filter((f) => f.type !== 'stage') } : r)) };
    expect(error(concert(unfinished, { venue: hall, hostId: host.id }))).toMatch(/isn’t ready/);
    const noTech = { ...s, employees: s.employees.filter((e) => e.role !== 'technician') };
    // (A company with no technician at all is off the air, so the hall's own check is read here.)
    expect(hallBlocker(noTech, noTech.rooms.find((r) => r.roomId === hall)!)).toMatch(/needs a technician/);
    const let_ = { ...s, studioLets: [{ id: 'l1', roomId: hall, tenant: 'X', monthly: 1, startDay: s.day, endDay: s.day + 90, earned: 0 }] };
    expect(error(concert(let_, { venue: hall, hostId: host.id }))).toMatch(/let out until/);
    // A hall that is let now can be booked for after the let ends.
    const endsSoon = { ...s, studioLets: [{ ...let_.studioLets[0]!, endDay: s.day + 10 }] };
    expect(concert(endsSoon, { venue: hall, hostId: host.id, day: s.day + 14 }).ok).toBe(true);
    expect(error(concert(endsSoon, { venue: hall, hostId: host.id, day: s.day + 9 }))).toMatch(/let out until/);
  });

  it('your own hall holds one event a calendar month, and outside venues are not limited', () => {
    const { s, hall } = withHall(withTechnician(station()));
    const first = ok(concert(s, { venue: hall, day: toDay(1970, 3, 5) }));
    expect(error(concert(first, { venue: hall, day: toDay(1970, 3, 20) }))).toMatch(/event in that month already/);
    expect(concert(first, { venue: hall, day: toDay(1970, 4, 20) }).ok).toBe(true);
    expect(concert(first, { venue: 'small', day: toDay(1970, 3, 20) }).ok).toBe(true);
    expect(concert(ok(concert(s, { venue: 'small', day: toDay(1970, 3, 5) })), { venue: 'small', day: toDay(1970, 3, 20) }).ok).toBe(true);
    // A called-off event frees the month.
    const off = { ...first, ownEvents: first.ownEvents.map((e) => ({ ...e, status: 'calledOff' as const })) };
    expect(concert(off, { venue: hall, day: toDay(1970, 3, 20) }).ok).toBe(true);
  });

  it('a studio can’t be let over a planned event, and an event is called off when its hall is gone', () => {
    const { s, hall } = withHall(withTechnician(station()));
    const day = s.day + 20;
    const planned = ok(concert(s, { venue: hall, day, name: 'Hall Night' }));
    const room = planned.rooms.find((r) => r.roomId === hall)!;
    expect(letBlocker(planned, room)).toMatch(/An event is planned in .* on /);
    expect(letBlocker({ ...planned, day: day + 1 }, room) ?? '').not.toMatch(/event is planned/);
    // A held one is behind it, and a let long before the date would run over it.
    expect(letBlocker({ ...planned, ownEvents: planned.ownEvents.map((e) => ({ ...e, status: 'held' as const })) }, room) ?? '').not.toMatch(/event is planned/);
    expect(letBlocker({ ...planned, day: day - Math.round(STUDIO_LETS.months * 30) - 5 }, room) ?? '').not.toMatch(/event is planned/);

    const sold = { ...planned, rooms: planned.rooms.filter((r) => r.roomId !== hall) };
    const done = advance(sold, 20);
    expect(done.ownEvents[0]).toMatchObject({ status: 'calledOff' });
    expect(done.ownEvents[0]!.result).toMatch(/no longer there/);
    expect(done.prestige).toBe(0);
  });

  it('the success mail says the gift shop is busier for an event in your own hall with a shop that works (#524), and not otherwise', () => {
    const { s, hall } = withHall(withTechnician(station()));
    const shop = (id: string, type: FurnitureType) => ({ id, type, x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
    const withShop: GameState = {
      ...s,
      unlocked: [...s.unlocked, 'merchandise'],
      rooms: [...s.rooms, { roomId: 'shop', name: 'shop', floor: 1, x: 20, y: 0, w: 6, h: 5, door: { x: 21.5, z: 0 }, type: 'giftShop', cleanliness: 100, issue: null,
        furniture: [shop('t', 'till'), shop('b', 'shoppingBasket'), shop('a', 'tapeShelf'), shop('c', 'clothingTable'), shop('d', 'posterStand'), shop('e', 'toyShelf'), shop('f', 'mugShelf')] }],
    };
    const success = (state: GameState) => state.messages.find((m) => /was a success/.test(m.text))?.text ?? '';
    const held = (state: GameState, venue: string) => advance(ok(concert(state, { venue, day: state.day + 8 })), 8);
    expect(success(held(withShop, hall))).toContain('The gift shop is busier today and tomorrow.');
    expect(success(held(withShop, 'small'))).toMatch(/was a success/);
    expect(success(held(withShop, 'small'))).not.toContain('gift shop');
    expect(success(held(s, hall))).not.toContain('gift shop');
  });

  it('the host who is picked gets the fame, and nobody does when there is no host', () => {
    const s = station();
    const channel = s.channels[0]!;
    const host = eventHosts(s, channel)[0]!;
    const control = advance(s, 8).employees.find((e) => e.id === host.id)!.fame;
    const picked = advance(ok(concert(s, { hostId: host.id, day: s.day + 8 })), 8);
    expect(picked.employees.find((e) => e.id === host.id)!.fame).toBeGreaterThan(control + OWN_EVENTS.concert.fame - 1);
    const none = ok(concert(s, { hostId: null, day: s.day + 8 }));
    expect(advance(none, 8).employees.find((e) => e.id === host.id)!.fame).toBeCloseTo(control);
    expect(s.money - none.money).toBe(ownEventCost(s, channel, 'concert', 'small', null).total);
  });

  it('Penny points at an event hall once an event was held outside and there is none, and a planned one does not count', () => {
    const hint = HINTS.find((h) => h.id === 'event-hall')!;
    expect(hint.speaker).toBe('penny');
    expect(TO_RECORD['event-hall']).toBeUndefined();
    const s = station();
    expect(DUE['event-hall']!(s)).toBe(false);
    const planned = ok(concert(s, { day: s.day + 8 }));
    expect(DUE['event-hall']!(planned)).toBe(false);
    const held = advance(planned, 8);
    expect(DUE['event-hall']!(held)).toBe(true);
    expect(DUE['event-hall']!(withHall(held).s)).toBe(false);
  });

  it('the “own event” hint looks at the first date that can be booked', () => {
    const s = station();
    expect(DUE['own-event']!(s)).toBe(true);
    expect(DUE['own-event']!({ ...s, licenses: [] })).toBe(false);
  });
});
