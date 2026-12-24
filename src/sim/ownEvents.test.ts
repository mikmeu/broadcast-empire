import { describe, expect, it } from 'vitest';
import { EVENT_BROADCAST, EVENT_COSTS, EVENT_KINDS, EVENT_NEEDS, OWN_EVENTS, OWN_EVENT_LIMITS, STUDIO_LETS } from '../config/balance';
import { HINTS } from '../config/guide';
import { ROOM_TYPE_NAMES, STUDIO_REQUIREMENTS, SET_TYPES, furnitureSpec, isStudioType, type FurnitureType } from '../config/office';
import { TO_RECORD } from '../config/voiceOver';
import { VENUES, hallSize, venueFits } from '../config/venues';
import { buildRoom, cancelEvent, closeChannel, fire, planEvent, startCampaign, type ActionResult } from './actions';
import { busyMarketers, freeMarketers } from './marketing';
import { toCalendarDate, toDay } from './calendar';
import { letBlocker } from './deals';
import { addMissingEquipment, autoPlaceFurniture, ownEventFixture, stockHall, withEventTeam } from './fixtures';
import { DUE } from './guide';
import { employeesWithDesk, isTvStudio } from './office';
import { kindError, proposeRoom } from './rooms';
import { channelRegions } from './broadcast';
import { growthBot, sensibleBot } from './bots';
import { hasMilestone } from './milestones';
import { createInitialState } from './newGame';
import { lockedReason, unlockAll } from './unlocks';
import { broadcastChoices, debateWindow, eventAt, eventHalls, eventHosts, eventTeam, eventKindsFor, firstEventDay, hallBlocker, kindsLine, lastEventDay, ownEventBlocker, ownEventCost, ownEventsIn, venueSize } from './ownEvents';
import type { GameState } from './state';
import { advance, tick } from './tick';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}
const error = (result: ActionResult) => (result.ok ? 'no error' : result.error);

/** The sensible bot's station in Coaxia after a week on the air, with money to spend. */
function station(): GameState {
  const s = structuredClone(advance(withEventTeam(unlockAll(sensibleBot(createInitialState(1)))), 8));
  s.money = 2_000_000;
  return s;
}

/** The channel with shows of five groups, and on TV: it specialises in nothing, so it holds a concert, a gala or a charity event (#536). */
function tvStation(): GameState {
  const g = station();
  const genres = ['top40', 'news', 'sportsCommentary', 'documentary', 'radioDrama'] as const;
  g.channels[0]!.medium = 'tv';
  g.channels[0]!.schedule.forEach((id, i) => {
    const show = g.shows.find((x) => x.id === id);
    if (show) show.genre = genres[i]!;
  });
  return g;
}

/** A concert at a small venue for a channel, a fortnight from now unless the day is given. */
const concert = (s: GameState, over: Partial<Parameters<typeof planEvent>[1]> = {}): ActionResult =>
  planEvent(s, { channelId: s.channels[0]!.id, name: 'Test Concert', kind: 'concert', venue: 'small', hostId: null, day: s.day + 14, ...over });

describe('planning your own events (#535)', () => {
  it('is paid when planned, and on the day the channel gets its reputation, the host his fame and the company its prestige', () => {
    const s = tvStation();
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
    const s = tvStation();
    expect(error(concert(s, { name: '   ' }))).toMatch(/name/);
    expect(error(concert(s, { name: 'x'.repeat(OWN_EVENT_LIMITS.nameLength + 1) }))).toMatch(/up to 40 letters/);
    expect(concert(s, { name: 'x'.repeat(OWN_EVENT_LIMITS.nameLength) }).ok).toBe(true);
    expect(error(concert(s, { day: s.day + OWN_EVENT_LIMITS.noticeDays - 1 }))).toMatch(/at least 7 days/);
    expect(concert(s, { day: firstEventDay(s) }).ok).toBe(true);
    expect(concert(s, { day: lastEventDay(s) }).ok).toBe(true);
    expect(error(concert(s, { day: lastEventDay(s) + 1 }))).toMatch(/12 months ahead/);
    expect(error(planEvent({ ...s, money: 1_000 }, { channelId: s.channels[0]!.id, name: 'Big', kind: 'charity', venue: 'large', hostId: null, day: s.day + 14 }))).toMatch(/Not enough money/);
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
    // The first event's team is busy, so the next one needs a team of its own (#568).
    expect(concert(withEventTeam(g), { day: day + 1, hostId: host.id }).ok).toBe(true);
  });

  it('can be cancelled for the whole price until the day before', () => {
    const s = tvStation();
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
    const s = tvStation();
    const before = advance(s, 300).channels[0]!.reputation.capital!;
    const planned = ok(planEvent(s, { channelId: s.channels[0]!.id, name: 'Marathon', kind: 'charity', venue: 'large', hostId: null, day: s.day + 8 }));
    const held = advance(planned, 8);
    const after = advance(held, 300);
    expect(held.channels[0]!.reputation.capital!).toBeGreaterThan(advance(s, 8).channels[0]!.reputation.capital! + 0.15);
    expect(after.channels[0]!.reputation.capital! - before).toBeLessThan(0.04);
    // The team's skill (#568) moves it a little from the standard.
    expect(held.prestige).toBeGreaterThanOrEqual(OWN_EVENTS.charity.prestigePerRegion);
    expect(after.prestige).toBe(held.prestige);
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
    // The cheapest kind a channel can hold, never a debate (#536).
    expect(kinds.has('debate')).toBe(false);
    expect(kinds.has('concert')).toBe(true);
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
    expect(STUDIO_REQUIREMENTS.eventHall).toEqual({ camera: 2, studioLights: 2, ceilingMic: 2, stage: 1, audienceSeating: 2, controlDesk: 1, audioMixer: 1 });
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
    expect([venueFits('small', 'concert'), venueFits('small', 'gala'), venueFits('medium', 'gala'), venueFits('medium', 'charity'), venueFits('large', 'charity'), venueFits('large', 'concert')]).toEqual([true, false, true, false, true, true]);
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
    const { s, hall } = withHall(withTechnician(tvStation()), 2);
    const channel = s.channels[0]!;
    const host = eventHosts(s, channel)[0]!;
    const full = OWN_EVENTS.charity.costPerRegion * channelRegions(s, channel.id).length;
    const outside = ownEventCost(s, channel, 'charity', 'large', host.id);
    expect(outside.rent + outside.catering).toBe(full);
    expect(outside.rent).toBe(Math.round(full * EVENT_COSTS.rentShare));
    expect(outside.host).toBe(host.salary);
    expect(outside.total).toBe(full + host.salary);
    const home = ownEventCost(s, channel, 'charity', hall, host.id);
    expect(home).toMatchObject({ rent: 0, catering: Math.round(full * 0.6), host: host.salary });
    expect(full - home.catering).toBe(Math.round(full * 0.4));
    // Nobody to front it: no fee.
    expect(ownEventCost(s, channel, 'charity', hall, null).host).toBe(0);

    const day = s.day + 10;
    const planned = ok(planEvent(s, { channelId: channel.id, name: 'Marathon', kind: 'charity', venue: hall, hostId: host.id, day }));
    expect(s.money - planned.money).toBe(home.total);
    expect(planned.ownEvents[0]).toMatchObject({ venue: hall, venueName: s.rooms.find((r) => r.roomId === hall)!.name, status: 'planned' });
    const held = advance(planned, 10);
    expect(held.headlines.at(-1)!.text).toContain(s.rooms.find((r) => r.roomId === hall)!.name);
    expect(eventAt(held, hall)).toMatchObject({ kind: 'charity', hostId: host.id, name: 'Marathon' });
  });

  it('the hall plays an event out in the whole calendar month of its date, planned or held (#537)', () => {
    const { s, hall } = withHall(withTechnician(tvStation()), 2);
    const channel = s.channels[0]!;
    const host = eventHosts(s, channel)[0]!;
    const { year, month } = toCalendarDate(s.day);
    const first = toDay(year, month + 2, 1);
    const day = first + 19;
    const last = toDay(year, month + 3, 1) - 1;
    const planned: GameState = { ...s, ownEvents: [ownEventFixture({ id: 'a', name: 'Marathon', kind: 'charity', status: 'planned', day, channelId: channel.id, venue: hall, hostId: host.id })] };
    const at = (state: GameState, d: number) => eventAt({ ...state, day: d }, hall);
    // From the first day of its month to the last, but not the day before or the day after.
    for (const d of [first, first + 5, day, last]) expect(at(planned, d), `day ${d}`).toMatchObject({ kind: 'charity', hostId: host.id, name: 'Marathon' });
    expect(at(planned, first - 1)).toBeNull();
    expect(at(planned, last + 1)).toBeNull();
    // Held is the same, and a channel that is closed since does not take it away: the host does not front it any more.
    const held: GameState = { ...planned, ownEvents: planned.ownEvents.map((e) => ({ ...e, status: 'held' as const })) };
    expect(at(held, first)).toMatchObject({ name: 'Marathon' });
    expect(at({ ...held, channels: [] }, first)).toMatchObject({ name: 'Marathon', hostId: null });
    // Called off, in another hall, and while the hall is let out: nothing. Let out only until the let ends.
    expect(at({ ...planned, ownEvents: planned.ownEvents.map((e) => ({ ...e, status: 'calledOff' as const })) }, first)).toBeNull();
    expect(eventAt({ ...planned, day: first }, 'another')).toBeNull();
    const let_ = { id: 'l', roomId: hall, tenant: 'a podcaster', monthly: 1, startDay: first - 5, endDay: first + 4, earned: 0 };
    expect(at({ ...planned, studioLets: [let_] }, first)).toBeNull();
    expect(at({ ...planned, studioLets: [] }, first + 4)).toMatchObject({ name: 'Marathon' });
    // An old save with two events in one hall in a month: the earlier counts.
    const twice: GameState = { ...planned, ownEvents: [...planned.ownEvents, ownEventFixture({ id: 'b', name: 'Sooner', kind: 'concert', status: 'planned', day: first + 3, channelId: channel.id, venue: hall })] };
    expect(at(twice, first)).toMatchObject({ name: 'Sooner' });
  });

  it('is refused for a venue too small, a hall that is not ready, let out or without a technician, and a host of another channel', () => {
    const base = withHall(withTechnician(tvStation()));
    const { s, hall } = base;
    const channel = s.channels[0]!;
    const host = eventHosts(s, channel)[0]!;
    const day = firstEventDay(s);
    expect(ownEventBlocker(s, channel, 'gala', 'small', host.id, day)).toMatch(/too small for a gala/);
    expect(ownEventBlocker(s, channel, 'charity', hall, host.id, day)).toMatch(/too small for a charity event/);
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
    // (A hall with no bar, stall or toilets gets a review instead of a success: the mail is found by the name of the event.)
    const success = (state: GameState) => state.messages.find((m) => /“Test Concert” at/.test(m.text))?.text ?? '';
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

/** The station with the news and talk shows of a News & Talk channel: three of its five slots. */
function newsStation(): GameState {
  const g = station();
  const genres = ['news', 'talk', 'podcastTalk', 'top40', 'rock'] as const;
  g.channels[0]!.schedule.forEach((id, i) => {
    const show = g.shows.find((x) => x.id === id);
    if (show) show.genre = genres[i]!;
  });
  return g;
}

/** A second channel of the player's on the air, a copy of the first with a medium of its own. */
function withSecond(s: GameState, medium: 'radio' | 'tv'): GameState {
  const g = structuredClone(s);
  const base = g.channels[0]!;
  g.channels.push({ ...structuredClone(base), id: 'ch-second', name: 'Second Channel', medium });
  g.licenses.push({ ...structuredClone(g.licenses.find((l) => l.channelId === base.id)!), id: 'lic-second', channelId: 'ch-second', medium });
  return g;
}

/** The first election is on 1 June 1970 and the last was in 1966, so the campaign is May 1970. */
function electionYear(s: GameState): GameState {
  const history = [{ day: toDay(1966, 6, 1), president: 'A', vicePresident: 'B', snap: false }];
  return { ...s, politics: { ...s.politics, nextElection: toDay(1970, 6, 1), snap: false, history } };
}

describe('events by kind of channel (#536)', () => {
  it('a channel holds what its specialisation and medium say', () => {
    const music = station();
    expect(eventKindsFor(music, music.channels[0]!)).toEqual(['concert', 'awardShow']);
    const news = newsStation();
    expect(eventKindsFor(news, news.channels[0]!)).toEqual(['qa', 'symposium', 'debate']);
    const tv = tvStation();
    expect(eventKindsFor(tv, tv.channels[0]!)).toEqual(['concert', 'gala', 'charity']);
    const radio = tvStation();
    radio.channels[0]!.medium = 'radio';
    expect(eventKindsFor(radio, radio.channels[0]!)).toEqual(['concert']);
    expect(EVENT_KINDS.specialization.Entertainment).toEqual(['gala', 'awardShow']);
    expect(EVENT_KINDS.specialization.Fiction).toEqual(['gala']);
    expect(EVENT_KINDS.specialization.Factual).toEqual(['gala']);
    expect(EVENT_KINDS.specialization.Sports).toEqual(['ceremony']);
  });

  it('refuses a kind the channel can’t hold and says what it can', () => {
    const s = station();
    const message = error(planEvent(s, { channelId: s.channels[0]!.id, name: 'Gala', kind: 'gala', venue: 'medium', hostId: null, day: s.day + 14 }));
    expect(message).toMatch(/can’t hold a gala: Music channel: concert, award show\./);
    const tv = tvStation();
    expect(kindsLine(tv, tv.channels[0]!)).toBe('TV channel with no specialisation: concert, gala, charity event');
  });

  it('holds an event planned for a kind the schedule has since lost', () => {
    const s = station();
    const planned = ok(planEvent(s, { channelId: s.channels[0]!.id, name: 'Awards', kind: 'awardShow', venue: 'medium', hostId: null, day: s.day + 10 }));
    const swapped = structuredClone(planned);
    for (const id of swapped.channels[0]!.schedule) {
      const show = swapped.shows.find((x) => x.id === id);
      if (show) show.genre = 'news';
    }
    const held = advance(swapped, 10);
    expect(held.ownEvents[0]!.status).toBe('held');
    expect(held.prestige).toBe(OWN_EVENTS.awardShow.prestigePerRegion * channelRegions(s, s.channels[0]!.id).length);
  });

  describe('a political debate', () => {
    const plan = (s: GameState, day: number) => planEvent(s, { channelId: s.channels[0]!.id, name: 'The Debate', kind: 'debate', venue: 'medium', hostId: null, day });

    it('falls in the month before polling day, polling day itself left out', () => {
      const s = electionYear(newsStation());
      expect(plan(s, toDay(1970, 5, 1)).ok).toBe(true);
      expect(plan(s, toDay(1970, 5, 31)).ok).toBe(true);
      expect(error(plan(s, toDay(1970, 6, 1)))).toMatch(/election campaign: .* to /);
      expect(error(plan(s, toDay(1970, 4, 30)))).toMatch(/election campaign/);
      expect(debateWindow(s)).toEqual({ start: toDay(1970, 5, 1), end: toDay(1970, 6, 1) });
    });

    it('a snap election that is not announced yet is not given away, and counts once it is', () => {
      const unannounced = electionYear(newsStation());
      unannounced.politics = { ...unannounced.politics, snap: true, nextElection: toDay(1970, 9, 1) };
      // The player knows of the regular election only: May.
      expect(plan(unannounced, toDay(1970, 5, 15)).ok).toBe(true);
      expect(error(plan(unannounced, toDay(1970, 8, 15)))).toMatch(/election campaign/);
      const announced = { ...unannounced, day: toDay(1970, 7, 2) };
      expect(plan(announced, toDay(1970, 8, 15)).ok).toBe(true);
      expect(error(plan(announced, toDay(1970, 5, 15)))).toMatch(/election campaign|notice/);
    });

    it('is held in its campaign, and called off and refunded when a snap election moves polling day', () => {
      const s = electionYear(newsStation());
      const day = toDay(1970, 5, 20);
      const planned = ok(plan(s, day));
      const held = advance(planned, day - planned.day);
      expect(held.ownEvents[0]).toMatchObject({ status: 'held', kind: 'debate' });
      expect(held.prestige).toBe(OWN_EVENTS.debate.prestigePerRegion * channelRegions(s, s.channels[0]!.id).length);

      // The government falls: polling day is now September. It is announced only on 1 July, so a week ahead nothing warns.
      const moved = structuredClone(planned);
      moved.politics = { ...moved.politics, snap: true, nextElection: toDay(1970, 9, 1) };
      const week = advance(moved, day - 7 - moved.day);
      expect(week.messages.some((m) => /“The Debate” is a week away/.test(m.text))).toBe(false);
      const done = advance(week, 7);
      expect(done.ownEvents[0]).toMatchObject({ status: 'calledOff' });
      expect(done.ownEvents[0]!.result).toMatch(/polling day has moved/);
      expect(done.prestige).toBe(0);
      expect(done.messages.some((m) => /“The Debate” on .* is called off/.test(m.text))).toBe(true);
      expect(done.money).toBeCloseTo(advance({ ...s, politics: moved.politics }, done.day - s.day).money, 2);
    });
  });

  describe('broadcast on a second channel', () => {
    const musicWithTv = () => withSecond(station(), 'tv');
    const award = (s: GameState, over: Partial<Parameters<typeof planEvent>[1]> = {}) =>
      planEvent(s, { channelId: s.channels[0]!.id, name: 'Awards', kind: 'awardShow', venue: 'medium', hostId: null, day: s.day + 14, broadcastOn: 'ch-second', ...over });

    it('a Music channel picks another TV channel, a News & Talk channel one of the other medium, the rest none', () => {
      const m = musicWithTv();
      expect(broadcastChoices(m, m.channels[0]!).map((c) => c.id)).toEqual(['ch-second']);
      const radioSecond = withSecond(station(), 'radio');
      expect(broadcastChoices(radioSecond, radioSecond.channels[0]!)).toEqual([]);
      const n = withSecond(newsStation(), 'tv');
      expect(broadcastChoices(n, n.channels[0]!).map((c) => c.id)).toEqual(['ch-second']);
      const sameMedium = withSecond(newsStation(), 'radio');
      expect(broadcastChoices(sameMedium, sameMedium.channels[0]!)).toEqual([]);
      const t = withSecond(tvStation(), 'radio');
      expect(broadcastChoices(t, t.channels[0]!)).toEqual([]);
      expect(error(planEvent(t, { channelId: t.channels[0]!.id, name: 'Gala', kind: 'gala', venue: 'medium', hostId: null, day: t.day + 14, broadcastOn: 'ch-second' }))).toMatch(/can’t broadcast an event on that channel/);
    });

    it('costs €5,000 a region of the second channel, and is named in the event', () => {
      const s = musicWithTv();
      const regions = channelRegions(s, 'ch-second').length;
      const channel = s.channels[0]!;
      const without = ownEventCost(s, channel, 'awardShow', 'medium', null);
      const withIt = ownEventCost(s, channel, 'awardShow', 'medium', null, s.channels[1]!);
      expect(withIt.broadcast).toBe(EVENT_BROADCAST.feePerRegion * regions);
      expect(withIt.total - without.total).toBe(withIt.broadcast);
      const planned = ok(award(s));
      expect(s.money - planned.money).toBe(withIt.total);
      expect(planned.ownEvents[0]).toMatchObject({ broadcastOn: 'ch-second', broadcastName: 'Second Channel' });
      const held = advance(planned, 14);
      expect(held.headlines.at(-1)!.text).toMatch(/broadcast on Second Channel/);
      expect(held.ownEvents[0]!.result).toMatch(/Broadcast on Second Channel/);
      // The second channel gets only the lift: the prestige is the main channel's alone.
      expect(held.prestige).toBe(OWN_EVENTS.awardShow.prestigePerRegion * channelRegions(s, channel.id).length);
    });

    it('a channel carries one event a day, and can’t carry one on a day it holds one of its own, either way', () => {
      const s = musicWithTv();
      const day = s.day + 14;
      const first = ok(award(s));
      // The channel it is carried on can't hold an event of its own that day.
      expect(error(planEvent(first, { channelId: 'ch-second', name: 'Own', kind: 'concert', venue: 'small', hostId: null, day }))).toMatch(/carries another channel’s event/);
      // And a channel with an event of its own that day can't carry one.
      const own = ok(planEvent(s, { channelId: 'ch-second', name: 'Own', kind: 'concert', venue: 'small', hostId: null, day }));
      expect(error(award(own, { day }))).toMatch(/Second Channel has an event of its own/);
      // Another event the same day on another channel can't use the same second channel.
      const other = withSecond(first, 'tv');
      other.channels[2]!.id = 'ch-third';
      other.channels[2]!.name = 'Third Channel';
      other.licenses[other.licenses.length - 1]!.channelId = 'ch-third';
      other.licenses[other.licenses.length - 1]!.id = 'lic-third';
      expect(other.channels.map((c) => c.id)).toEqual([s.channels[0]!.id, 'ch-second', 'ch-third']);
      expect(error(planEvent(other, { channelId: 'ch-third', name: 'Third', kind: 'awardShow', venue: 'medium', hostId: null, day, broadcastOn: 'ch-second' }))).toMatch(/carries another event|carries another channel|can’t broadcast/);
    });

    it('goes ahead without the second channel when it is off the air, and the fee is back', () => {
      const s = musicWithTv();
      const planned = ok(award(s));
      const fee = planned.ownEvents[0]!.cost.broadcast;
      expect(fee).toBeGreaterThan(0);
      const off = { ...planned, licenses: planned.licenses.filter((l) => l.channelId !== 'ch-second') };
      const warned = advance(off, 7);
      expect(warned.messages.some((m) => /“Awards” is a week away .* Second Channel is off the air/.test(m.text))).toBe(true);
      const held = advance(warned, 7);
      expect(held.ownEvents[0]).toMatchObject({ status: 'held', broadcastOn: null });
      expect(held.ownEvents[0]!.cost.broadcast).toBe(0);
      expect(held.ownEvents[0]!.result).toMatch(/Not broadcast on Second Channel/);
      expect(held.messages.some((m) => /was a success/.test(m.text) && /It was not broadcast: Second Channel is off the air/.test(m.text))).toBe(true);
      expect(held.ledger.events).toBe(s.ledger.events + planned.ownEvents[0]!.cost.total - fee);
    });

    it('closing the second channel drops it from a planned event and gives the fee back', () => {
      const s = musicWithTv();
      const planned = ok(award(s));
      const fee = planned.ownEvents[0]!.cost.broadcast;
      const closed = ok(closeChannel(planned, 'ch-second'));
      expect(closed.ownEvents[0]).toMatchObject({ status: 'planned', broadcastOn: null });
      expect(closed.ownEvents[0]!.cost.broadcast).toBe(0);
      expect(closed.money).toBe(planned.money + fee);
      expect(closed.messages.some((m) => /will not be broadcast on Second Channel/.test(m.text))).toBe(true);
      // Called off, the whole price, the fee too, comes back.
      const called = ok(closeChannel(planned, planned.channels[0]!.id));
      expect(called.money).toBe(s.money);
    });
  });
});

describe('the review of an event in your own hall (#538)', () => {
  /** A medium hall (30 seats: it needs 2 bars, 1 food stall, 3 toilets and 2 speakers) on a TV station with a technician and no toilets of its own, stocked as asked. */
  function medium(stock: { bars?: number; stalls?: number; toilets?: number; speakers?: number } = {}) {
    const base = withHall(withTechnician(tvStation()), 1);
    const stocked = stockHall({ ...base.s, rooms: base.s.rooms.filter((r) => r.type !== 'toilets') }, base.hall, stock);
    const channel = stocked.channels[0]!;
    const host = eventHosts(stocked, channel)[0]!;
    return { s: stocked, hall: base.hall, channel, host, regions: channelRegions(stocked, channel.id).length };
  }
  const gala = (s: GameState, venue: string, hostId: string, day = s.day + 14) => ok(planEvent(s, { channelId: s.channels[0]!.id, name: 'Test Gala', kind: 'gala', venue, hostId, day }));
  const eventMail = (s: GameState) => s.messages.find((m) => /“Test Gala” at/.test(m.text));

  it('with nothing in the hall gives half of the rewards, a poor review and a warning', () => {
    const { s, hall, host, regions } = medium();
    const day = s.day + 14;
    const control = advance(s, 14);
    const held = advance(gala(s, hall, host.id, day), 14);
    const event = held.ownEvents[0]!;
    expect(event.status).toBe('held');
    expect(event.review).toMatchObject({ score: 0, needs: { bars: { have: 0, need: 2 }, stalls: { have: 0, need: 1 }, toilets: { have: 0, need: 3 } } });
    expect(held.prestige).toBe(Math.round(OWN_EVENTS.gala.prestigePerRegion * regions * EVENT_NEEDS.floor));
    const rep = (g: GameState) => g.channels[0]!.reputation.capital!;
    expect(rep(held) - rep(control)).toBeCloseTo(OWN_EVENTS.gala.reputation * EVENT_NEEDS.floor, 1);
    expect(held.employees.find((e) => e.id === host.id)!.fame - control.employees.find((e) => e.id === host.id)!.fame).toBeCloseTo(OWN_EVENTS.gala.fame * EVENT_NEEDS.floor, 0);
    expect(event.result).toMatch(/^Poor review\./);
    const mail = eventMail(held)!;
    expect(mail.kind).toBe('warning');
    expect(mail.text).toMatch(/got a poor review/);
    expect(mail.text).toContain('The Media Times');
    expect(mail.text).toMatch(/short of 2 more bars, 1 more food stall, 3 more toilets on its floor/);
    expect(mail.text).toContain(`you earned ${held.prestige} prestige`);
    expect(mail.text).not.toMatch(/was a success/);
  });

  it('with everything in the hall gives all of the rewards, a good review and a success', () => {
    const { s, hall, host, regions } = medium({ bars: 2, stalls: 1, toilets: 3, speakers: 2 });
    const held = advance(gala(s, hall, host.id), 14);
    expect(held.ownEvents[0]!.review!.score).toBe(1);
    expect(held.prestige).toBe(OWN_EVENTS.gala.prestigePerRegion * regions);
    expect(held.ownEvents[0]!.result).toMatch(/^Good review\./);
    const mail = eventMail(held)!;
    expect(mail.kind).toBe('good');
    expect(mail.text).toMatch(/was a success/);
    expect(mail.text).toMatch(/good review/);
  });

  it('with part of it gives a share of the rewards in between, and a mixed review', () => {
    const { s, hall, host, regions } = medium({ bars: 2, stalls: 1 });
    const held = advance(gala(s, hall, host.id), 14);
    const review = held.ownEvents[0]!.review!;
    expect(review.score).toBeCloseTo(1 / 2);
    const full = OWN_EVENTS.gala.prestigePerRegion * regions;
    expect(held.prestige).toBeGreaterThan(Math.round(full * EVENT_NEEDS.floor));
    expect(held.prestige).toBeLessThan(full);
    const mail = eventMail(held)!;
    expect(mail.kind).toBe('good');
    expect(mail.text).toMatch(/went ahead to a mixed review/);
    expect(mail.text).toMatch(/short of 3 more toilets on its floor/);
  });

  it('is not given outside: the rewards are whole, there is no review and the mail says it was a success', () => {
    const { s, host, regions } = medium();
    const held = advance(gala(s, 'medium', host.id), 14);
    expect(held.ownEvents[0]!.review).toBeNull();
    expect(held.prestige).toBe(OWN_EVENTS.gala.prestigePerRegion * regions);
    expect(held.ownEvents[0]!.result).not.toMatch(/review/i);
    expect(eventMail(held)!.text).toMatch(/was a success/);
    expect(eventMail(held)!.text).not.toContain('Media Times');
  });

  it('gives at least 1 prestige where there would have been any, and the cap on reputation holds', () => {
    const { s, hall, host } = medium();
    const held = advance(ok(planEvent(s, { channelId: s.channels[0]!.id, name: 'Test Gala', kind: 'concert', venue: hall, hostId: host.id, day: s.day + 14 })), 14);
    expect(held.prestige).toBeGreaterThanOrEqual(1);
    const capped = structuredClone(s);
    capped.channels[0]!.reputation.capital = OWN_EVENT_LIMITS.maxReputation;
    const after = advance(gala(capped, hall, host.id), 14);
    expect(after.channels[0]!.reputation.capital!).toBeLessThanOrEqual(OWN_EVENT_LIMITS.maxReputation);
  });

  it('the hall’s checklist is unchanged: a hall with no bar, stall or toilets still holds events, and a shortage never calls one off', () => {
    const { s, hall, host } = medium();
    expect(hallBlocker(s, eventHalls(s)[0]!)).toBeNull();
    expect(STUDIO_REQUIREMENTS.eventHall).toEqual({ camera: 2, studioLights: 2, ceilingMic: 2, stage: 1, audienceSeating: 2, controlDesk: 1, audioMixer: 1 });
    expect(ownEventBlocker(s, s.channels[0]!, 'gala', hall, host.id, firstEventDay(s))).toBeNull();
    const held = advance(gala(s, hall, host.id), 14);
    expect(held.ownEvents[0]!.status).toBe('held');
  });

  it('a week ahead a mail of its own says what the hall is short of, and nothing when it has all', () => {
    const { s, hall, host } = medium();
    const warned = advance(gala(s, hall, host.id, s.day + 14), 7);
    const mails = warned.messages.filter((m) => /“Test Gala” is a week away/.test(m.text));
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toMatch(/is short of 2 more bars, 1 more food stall, 3 more toilets on its floor, 2 more speakers for its audience/);
    expect(mails[0]!.text).toMatch(/still goes ahead/);
    expect(warned.ownEvents[0]!.status).toBe('planned');

    // It is a mail of its own: a host who can't come has a mail too.
    const noHost = structuredClone(s);
    const planned = gala(noHost, hall, host.id, noHost.day + 14);
    planned.employees = planned.employees.filter((e) => e.id !== host.id);
    expect(advance(planned, 7).messages.filter((m) => /“Test Gala” is a week away/.test(m.text)).length).toBeGreaterThanOrEqual(1);

    const full = medium({ bars: 2, stalls: 1, toilets: 3, speakers: 2 });
    const fine = advance(gala(full.s, full.hall, full.host.id, full.s.day + 14), 7);
    expect(fine.messages.some((m) => /“Test Gala” is a week away/.test(m.text))).toBe(false);
  });

  it('reads the hall on the day itself: bars added after planning count', () => {
    const { s, hall, host } = medium();
    const planned = gala(s, hall, host.id);
    const stocked = stockHall(planned, hall, { bars: 2, stalls: 1, toilets: 3, speakers: 2 });
    expect(advance(stocked, 14).ownEvents[0]!.review!.score).toBe(1);
  });
});

// Events need a marketing team (0.24.0, #568).
describe('the marketing team of an event (#568)', () => {
  /** A station whose marketers are not there yet: only the team the test hires. */
  const bare = (): GameState => {
    const s = structuredClone(advance(unlockAll(sensibleBot(createInitialState(1))), 8));
    s.money = 2_000_000;
    return s;
  };
  const teamOf = (s: GameState) => s.ownEvents[0]!.team!;
  const person = (id: string, seniority: 'junior' | 'medior' | 'senior', skill: number) => ({ id, name: id, role: 'marketing' as const, seniority, skill, salary: 1_000, fame: 0, specialties: [], department: null }) as never;

  it('refuses an event without a senior, a medior and a junior with a desk, and says which', () => {
    const none = bare();
    expect(error(concert(none))).toMatch(/needs a senior, a medior and a junior marketer with a desk and free of other work\. You have no free senior or free medior or free junior\. Promote or hire one on the Staff screen\./);
    const only = withEventTeam(none);
    only.employees = only.employees.filter((e) => e.seniority !== 'medior');
    expect(error(concert(only))).toMatch(/You have no free medior\./);
  });

  it('picks the lowest grade that fits each place, and a senior may fill the medior place', () => {
    const { team, missing } = eventTeam([person('a', 'senior', 90), person('b', 'senior', 85), person('c', 'junior', 40), person('d', 'junior', 50)]);
    expect(missing).toEqual([]);
    expect(team).toEqual({ senior: 'a', medior: 'b', junior: 'd' });
    const normal = eventTeam([person('a', 'senior', 90), person('m', 'medior', 70), person('j', 'junior', 40), person('s', 'senior', 99)]);
    expect(normal.team).toEqual({ senior: 's', medior: 'm', junior: 'j' });
    expect(eventTeam([person('a', 'medior', 60), person('b', 'junior', 40)]).missing).toEqual(['senior']);
  });

  it('is put together in the last four weeks, and the marketers are free until then', () => {
    const s = station();
    const planned = ok(concert(s, { day: s.day + 60 }));
    expect(teamOf(planned)).toEqual({ senior: null, medior: null, junior: null });
    expect(busyMarketers(planned).size).toBe(0);
    const marketer = planned.employees.find((e) => e.seniority === 'senior' && e.role === 'marketing')!;
    expect(freeMarketers(planned, employeesWithDesk(planned)).some((e) => e.id === marketer.id)).toBe(true);
    const near = advance(planned, 60 - OWN_EVENT_LIMITS.teamDays - 2);
    expect(Object.values(teamOf(near)).every((id) => id === null)).toBe(true);
    const due = advance(near, 3);
    expect(Object.values(teamOf(due)).every((id) => id !== null)).toBe(true);
    expect(busyMarketers(due).has(marketer.id)).toBe(true);
    expect(due.messages.some((m) => /join the team of “Test Concert”/.test(m.text))).toBe(true);
  });

  it('keeps the team from a campaign until the day, and frees it after the day or a cancel', () => {
    const s = station();
    const planned = ok(concert(s));
    const ids = Object.values(teamOf(planned)) as string[];
    expect(new Set(ids).size).toBe(3);
    const campaign = { name: 'X', targetId: s.channels[0]!.id, medium: 'newspaperSmall' as const, regions: channelRegions(s, s.channels[0]!.id), team: [ids[2]!], dailyBudget: 350, weeks: 4 };
    expect(startCampaign(planned, campaign).ok).toBe(false);
    expect(freeMarketers(planned, employeesWithDesk(planned)).some((e) => ids.includes(e.id))).toBe(false);
    expect(startCampaign(ok(cancelEvent(planned, planned.ownEvents[0]!.id)), campaign).ok).toBe(true);
    const held = advance(planned, 14);
    expect(held.ownEvents[0]!.status).toBe('held');
    expect(busyMarketers(held).size).toBe(0);
  });

  it('picks a stand-in of the grade when one of the team is fired, and says so', () => {
    const s = withEventTeam(station());
    const planned = ok(concert(s));
    const junior = planned.employees.find((e) => e.id === teamOf(planned).junior)!;
    const fired = ok(fire(planned, junior.id));
    expect(teamOf(fired).junior).toBeNull();
    expect(fired.messages.some((m) => m.text.includes(`${junior.name} has left the team of “Test Concert”`))).toBe(true);
    const next = tick(fired);
    expect(teamOf(next).junior).not.toBeNull();
    expect(teamOf(next).junior).not.toBe(junior.id);
    expect(advance(next, 13).ownEvents[0]!.status).toBe('held');
  });

  it('is called off and refunded when a place stays empty, with a warning a week ahead', () => {
    const planned = ok(concert(station()));
    const fired = ok(fire(planned, teamOf(planned).junior!));
    const money = fired.money;
    const warned = advance(fired, 7);
    expect(warned.messages.some((m) => /“Test Concert” is a week away.*team is short of a junior marketer/.test(m.text))).toBe(true);
    const day = advance(warned, 7);
    expect(day.ownEvents[0]!.status).toBe('calledOff');
    expect(day.ownEvents[0]!.result).toMatch(/team is short of a junior marketer/);
    expect(day.money).toBeGreaterThan(money);
    expect(day.prestige).toBe(0);
  });

  it('lets an event planned before the rule go ahead with no team', () => {
    const s = bare();
    s.ownEvents.push(ownEventFixture({ status: 'planned', channelId: s.channels[0]!.id, channelName: s.channels[0]!.name, day: s.day + 3, team: null }));
    expect(advance(s, 3).ownEvents[0]!.status).toBe('held');
  });

  it('brings more with a more skilled team', () => {
    const run = (skills: { senior: number; medior: number; junior: number }) => {
      const s = withEventTeam(bare(), skills);
      return advance(ok(concert(s, { day: s.day + 8 })), 8);
    };
    const weak = run({ senior: 80, medior: 40, junior: 10 });
    const strong = run({ senior: 100, medior: 95, junior: 90 });
    expect(strong.channels[0]!.reputation.capital!).toBeGreaterThan(weak.channels[0]!.reputation.capital!);
    expect(strong.prestige).toBeGreaterThanOrEqual(weak.prestige);
  });
});

// Choosing the team of an event (0.26.0, #793).
describe('choosing the marketers of an event (#793)', () => {
  /** A station with a second team of three, skills 70, 50 and 30, so that there is a choice. */
  const choice = () => {
    const s = withEventTeam(station(), { senior: 70, medior: 50, junior: 30 });
    const of = (grade: 'senior' | 'medior' | 'junior', skill: number) => s.employees.find((e) => e.role === 'marketing' && e.seniority === grade && e.skill === skill)!.id;
    return { s, mine: { senior: of('senior', 70), medior: of('medior', 50), junior: of('junior', 30) } };
  };
  const teamOf = (s: GameState) => s.ownEvents[0]!.team!;
  const campaignFor = (s: GameState, id: string, weeks: number) => ({ name: 'X', targetId: s.channels[0]!.id, medium: 'newspaperSmall' as const, regions: channelRegions(s, s.channels[0]!.id), team: [id], dailyBudget: 350, weeks });

  it('keeps the team you chose when its last weeks start, and fills only the places left empty', () => {
    const { s, mine } = choice();
    const planned = ok(concert(s, { day: s.day + 60, team: mine }));
    expect(teamOf(planned)).toEqual(mine);
    const due = advance(planned, 60 - OWN_EVENT_LIMITS.teamDays + 1);
    expect(teamOf(due)).toEqual(mine);
    expect(busyMarketers(due).has(mine.senior)).toBe(true);

    const half = ok(concert(s, { day: s.day + 60, team: { senior: mine.senior, medior: null, junior: null } }));
    const halfDue = advance(half, 60 - OWN_EVENT_LIMITS.teamDays + 1);
    expect(teamOf(halfDue).senior).toBe(mine.senior);
    expect(teamOf(halfDue).medior).not.toBeNull();
    expect(teamOf(halfDue).junior).not.toBeNull();
  });

  it('keeps them free until then, for work that ends before, and refuses work that runs into it, naming the event', () => {
    const { s, mine } = choice();
    const planned = ok(concert(s, { day: s.day + 60, team: mine }));
    expect(busyMarketers(planned).has(mine.junior)).toBe(false);
    expect(freeMarketers(planned, employeesWithDesk(planned)).some((e) => e.id === mine.junior)).toBe(true);
    expect(freeMarketers(planned, employeesWithDesk(planned), undefined, planned.day + 59).some((e) => e.id === mine.junior)).toBe(false);
    // 4 weeks end before the 28 days start (day 32); 8 weeks run into them.
    expect(startCampaign(planned, campaignFor(planned, mine.junior, 4)).ok).toBe(true);
    expect(error(startCampaign(planned, campaignFor(planned, mine.junior, 8)))).toMatch(/is on the team of “Test Concert” from .*this campaign would run into it/);
    // Someone not chosen is not held back.
    const other = planned.employees.find((e) => e.role === 'marketing' && e.skill === 35)!;
    expect(startCampaign(planned, campaignFor(planned, other.id, 8)).ok).toBe(true);
  });

  it('takes no social media account until the event, and not at all if cancelled', () => {
    const { s, mine } = choice();
    const planned = ok(concert(s, { day: s.day + 60, team: mine }));
    const free = freeMarketers(planned, employeesWithDesk(planned), undefined, Infinity).map((e) => e.id);
    for (const id of Object.values(mine)) expect(free).not.toContain(id);
    const cancelled = ok(cancelEvent(planned, planned.ownEvents[0]!.id));
    expect(freeMarketers(cancelled, employeesWithDesk(cancelled), undefined, Infinity).some((e) => e.id === mine.senior)).toBe(true);
  });

  it('refuses a pick that does not fit: the wrong grade, a twin, someone on a campaign that runs into it, someone chosen for an overlapping event', () => {
    const { s, mine } = choice();
    expect(error(concert(s, { day: s.day + 60, team: { senior: mine.junior, medior: null, junior: null } }))).toMatch(/not a senior marketer or better/);
    expect(error(concert(s, { day: s.day + 60, team: { senior: mine.senior, medior: mine.senior, junior: null } }))).toMatch(/can’t fill two places/);
    // A senior may fill the junior place.
    expect(concert(s, { day: s.day + 60, team: { senior: null, medior: null, junior: mine.medior } }).ok).toBe(true);

    const busy = ok(startCampaign(s, campaignFor(s, mine.junior, 12)));
    expect(error(concert(busy, { day: busy.day + 60, team: { senior: null, medior: null, junior: mine.junior } }))).toMatch(/runs the campaign “X”/);
    // A campaign that ends before the 28 days start is no obstacle.
    const short = ok(startCampaign(s, campaignFor(s, mine.junior, 2)));
    expect(concert(short, { day: short.day + 60, team: { senior: null, medior: null, junior: mine.junior } }).ok).toBe(true);

    const first = ok(concert(s, { day: s.day + 60, team: mine }));
    expect(error(concert(first, { name: 'Second', day: first.day + 70, team: { senior: mine.senior, medior: null, junior: null } }))).toMatch(/is on the team of “Test Concert”/);
    // Events whose last weeks do not overlap share the person.
    expect(concert(first, { name: 'Second', day: first.day + 60 + OWN_EVENT_LIMITS.teamDays + 5, team: { senior: mine.senior, medior: null, junior: null } }).ok).toBe(true);
  });

  it('puts a stand-in in the place of a chosen marketer who leaves, and says so', () => {
    const { s, mine } = choice();
    const planned = ok(concert(s, { day: s.day + 60, team: mine }));
    const fired = ok(fire(planned, mine.junior));
    expect(teamOf(fired).junior).toBeNull();
    expect(fired.messages.some((m) => m.text.includes('has left the team of “Test Concert”'))).toBe(true);
    const due = advance(fired, 60 - OWN_EVENT_LIMITS.teamDays + 1);
    expect(teamOf(due).junior).not.toBeNull();
    expect(teamOf(due).junior).not.toBe(mine.junior);
    expect(due.messages.some((m) => /joins the team of “Test Concert”/.test(m.text))).toBe(true);
  });

  it('leaves the old way as it was: with no pick, “Pick for me” fills the team in the last weeks', () => {
    const { s } = choice();
    const planned = ok(concert(s, { day: s.day + 60 }));
    expect(Object.values(teamOf(planned)).every((id) => id === null)).toBe(true);
    expect(busyMarketers(planned).size).toBe(0);
    expect(Object.values(teamOf(advance(planned, 60 - OWN_EVENT_LIMITS.teamDays + 1))).every((id) => id !== null)).toBe(true);
  });
});
