import { describe, expect, it } from 'vitest';
import { AUDIENCE_PER_SEATING, RECEPTION, type FurnitureType, type RoomType } from '../config/office';
import { CHARACTERS, characterFor } from './assets';
import { toCalendarDate, toDay, daysInMonth } from '../sim/calendar';
import { DAY, airtimes, busWalkFor, eventSeat, receptionistName, tripsOf } from './day';
import { DAY_BEATS, audienceBlocks, serviceOf, beatOfHour, hourOfBeat, peopleAt, showsOnAir, slotAt, whereabouts } from './layout';
import { buildRoom, setRoomType, type ActionResult } from '../sim/actions';
import { eventHosts } from '../sim/ownEvents';
import { proposeRoom } from '../sim/rooms';
import { unlockAll } from '../sim/unlocks';
import { addMissingEquipment, autoPlaceFurniture, ownEventFixture, rentRoom } from '../sim/fixtures';
import { sensibleBot } from '../sim/bots';
import { createInitialState } from '../sim/newGame';
import { buildingOf } from '../sim/office';
import type { GameState } from '../sim/state';
import { tick } from '../sim/tick';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}
const rich = (s: GameState): GameState => ({ ...s, money: 5_000_000 });
const rent = (s: GameState, id: string, type: RoomType) => ok(setRoomType(ok(rentRoom(s, id)), id, type));
const place = (s: GameState, id: string, ...types: FurnitureType[]) => types.reduce((next, type) => ok(autoPlaceFurniture(next, id, type)), s);

/** The sensible bot's station after a month, with money to spend and without its canteen, so morale has room to move. */
function station(): GameState {
  let s = createInitialState(1);
  for (let day = 0; day < 30; day++) s = tick(sensibleBot(s));
  return rich({ ...s, rooms: s.rooms.filter((r) => r.type !== 'canteen') });
}

describe('who is in the office besides the staff', () => {
  /** Everyone who is in the building at a beat. */
  const everyone = (s: GameState, beat: number) => [...peopleAt(s, beat).values()];

  it('a receptionist sits at the reception desk', () => {
    // The test player has a reception desk from the first day (0.16.0): this is the station without it.
    const s = { ...station(), rooms: station().rooms.filter((r) => r.roomId !== RECEPTION.id) };
    expect(everyone(s, 0).some((p) => p.role === 'visitor')).toBe(false);
    const withDesk = place(s, RECEPTION.id, 'receptionDesk');
    const receptionist = everyone(withDesk, 0).filter((p) => p.roomId === RECEPTION.id && p.role !== 'ceo');
    // All day, from the first minute to the last.
    expect(everyone(withDesk, DAY_BEATS - 1).some((p) => p.id === receptionist[0]?.id)).toBe(true);
    expect(receptionist).toHaveLength(1);
    expect(receptionist[0]).toMatchObject({ role: 'visitor', activity: 'sit', floor: 1, name: 'Elien Brasser' });
    // The same in every game, with a female body.
    expect(receptionistName()).toBe('Elien Brasser');
    expect(CHARACTERS.female).toContain(characterFor(receptionistName()));
    expect(whereabouts(withDesk, receptionist[0]!)).toBe('The receptionist, at the reception desk.');
    // Inside the hall, which lies west of the corridor.
    expect(receptionist[0]!.x).toBeLessThan(0);
  });

  it('an audience of ten fills a block of seating from before a show in that studio until after it', () => {
    let s = station();
    const studio = s.shows.find((show) => show.studioId)!.studioId!;
    // Seating does not belong in a radio studio, so give the room the kind that takes it.
    s = { ...s, rooms: s.rooms.map((r) => (r.roomId === studio ? { ...r, type: 'tvKidsStudio' as const, furniture: [] } : r)) };
    s = place(s, studio, 'audienceSeating');
    let withShow = 0;
    for (let beat = 0; beat < DAY_BEATS; beat++) {
      const audience = everyone(s, beat).filter((p) => p.id.startsWith('visitor-audience'));
      const hour = hourOfBeat(beat);
      const live = s.shows.some((show) => show.studioId === studio && airtimes(s, show).some(([from, to]) => hour >= from - DAY.audienceBefore && hour < to + DAY.audienceAfter));
      // They are in their seats whenever a show is on.
      if (showsOnAir(s, slotAt(beat)).some((show) => show.studioId === studio)) expect(live).toBe(true);
      expect(audience.length, `beat ${beat}`).toBe(live ? AUDIENCE_PER_SEATING : 0);
      for (const p of audience) expect(p).toMatchObject({ roomId: studio, activity: 'sit', role: 'visitor' });
      // The rows are steps: the back rows sit higher.
      if (live) expect(new Set(audience.map((p) => p.y)).size).toBe(3);
      withShow += live ? 1 : 0;
    }
    expect(withShow).toBeGreaterThan(0);
  });

  it('everyone in the audience has a name, the same all the time and the same as on the bus (#72)', () => {
    let s = station();
    const studio = s.shows.find((show) => show.studioId)!.studioId!;
    s = { ...s, rooms: s.rooms.map((r) => (r.roomId === studio ? { ...r, type: 'tvKidsStudio' as const, furniture: [] } : r)) };
    s = place(s, studio, 'audienceSeating');
    const names = new Map<string, string>();
    for (let beat = 0; beat < DAY_BEATS; beat++) {
      const audience = everyone(s, beat).filter((p) => p.id.startsWith('visitor-audience'));
      if (audience.length === 0) continue;
      // Real names, all different, not a label.
      expect(audience.every((p) => /^[A-Z][a-z]+ [A-Z]/.test(p.name) && !p.name.startsWith('Audience'))).toBe(true);
      expect(new Set(audience.map((p) => p.name)).size).toBe(audience.length);
      for (const p of audience) {
        const show = s.shows.find((x) => x.name === p.show)!;
        const key = `${show.id}:${p.id}`;
        expect(names.get(key) ?? p.name, key).toBe(p.name);
        names.set(key, p.name);
        expect(whereabouts(s, p)).toBe(`In the audience of “${p.show}”.`);
      }
    }
    expect(names.size).toBeGreaterThan(0);
    // The people who come by bus have the names of those in the seats.
    const riders = new Set(tripsOf(s, 0, audienceBlocks(s)).filter((t) => t.id.startsWith('audience-')).map((t) => t.name));
    expect(riders).toEqual(new Set(names.values()));
  });

  it('with toilets on the floor people go there; without, they go down the stairs', () => {
    const s = station();
    const away = (state: GameState) => Array.from({ length: DAY_BEATS }, (_, beat) => everyone(state, beat).filter((p) => p.status === 'away')).flat();
    expect(away(s).length).toBeGreaterThan(0);
    expect(away(s).every((p) => p.roomId === 'stairs' && p.away && p.x === serviceOf(buildingOf(s)).stairs.at.x)).toBe(true);

    const withToilets = ok(addMissingEquipment(rent(s, 'G', 'toilets'), 'G'));
    const onFloor = away(withToilets).filter((p) => p.floor === 1);
    expect(onFloor.length).toBeGreaterThan(0);
    expect(onFloor.every((p) => p.roomId === 'G' && !p.away)).toBe(true);
    // Whoever gets a toilet sits; nobody shares one at the same moment.
    expect(onFloor.some((p) => p.activity === 'sit')).toBe(true);
    for (let beat = 0; beat < DAY_BEATS; beat++) {
      const seated = everyone(withToilets, beat).filter((p) => p.status === 'away' && p.activity === 'sit');
      expect(new Set(seated.map((p) => `${p.x}:${p.z}`)).size).toBe(seated.length);
    }
  });

  it('support staff with nothing to do wait in their own rooms by the entrance', () => {
    const s = station();
    const idle = everyone(s, beatOfHour(10)).filter((p) => p.roomId === 'technician' || p.roomId === 'cleaners');
    for (const p of idle) {
      expect(p.x).toBeLessThan(0);
      expect(p.role === 'cleaner' ? p.roomId : 'technician').toBe(p.roomId);
    }
  });

});

describe('an event plays out in the hall for the whole office day (#537)', () => {
  const everyone = (s: GameState, hour: number) => [...peopleAt(s, beatOfHour(hour)).values()];

  /** The station with an event hall (two blocks of seating, a control room), and the planned event of its host for the 25th of the month `s.day` is in. */
  function hallWithEvent(withToilets = false) {
    let s = unlockAll(station());
    const plan = proposeRoom(s, 1, 'eventHall')!;
    const built = buildRoom(s, { ...plan, type: 'eventHall' });
    if (!built.ok) throw new Error(built.error);
    const hall = built.id!;
    s = ok(addMissingEquipment(built.state, hall));
    if (withToilets) {
      const toilets = buildRoom(s, { ...proposeRoom(s, 1, 'toilets')!, type: 'toilets' });
      if (!toilets.ok) throw new Error(toilets.error);
      s = ok(addMissingEquipment(toilets.state, toilets.id!));
    }
    const channel = s.channels[0]!;
    const host = eventHosts(s, channel)[0]!;
    const { year, month } = toCalendarDate(s.day);
    const first = toDay(year, month, 1);
    const event = ownEventFixture({ day: first + 24, status: 'planned', channelId: channel.id, venue: hall, venueName: 'the hall', hostId: host.id, name: 'Spring Gala' });
    const base: GameState = { ...s, day: first, ownEvents: [event] };
    return { s: base, hall, host, first, event, channel };
  }
  const audienceOf = (s: GameState, hall: string, hour: number) => everyone(s, hour).filter((p) => p.id.startsWith('visitor-audience') && p.roomId === hall);

  it('is seen on every day of its month, from the first to the last, and not in the month before or after', () => {
    const { s, hall, first } = hallWithEvent();
    const last = first + daysInMonth(first) - 1;
    const full = 2 * AUDIENCE_PER_SEATING;
    for (const day of [first, first + 10, first + 24, last]) expect(audienceOf({ ...s, day }, hall, 12), `day ${day}`).toHaveLength(full);
    for (const day of [first - 1, last + 1]) expect(audienceOf({ ...s, day }, hall, 12), `day ${day}`).toHaveLength(0);
    // Held or planned makes no difference to the picture, and a visit says the name the player gave.
    const held = { ...s, ownEvents: s.ownEvents.map((e) => ({ ...e, status: 'held' as const })) };
    expect(audienceOf(held, hall, 12)).toHaveLength(full);
    const p = audienceOf(s, hall, 12)[0]!;
    expect(whereabouts(s, p)).toBe('In the audience of “Spring Gala”.');
  });

  it('the audience comes on three morning buses, sits through the acts, and leaves in groups after the last', () => {
    const { s, hall } = hallWithEvent();
    const full = 2 * AUDIENCE_PER_SEATING;
    const count = (hour: number) => audienceOf(s, hall, hour).length;
    expect(count(8)).toBe(0);
    // They fill the seats bus by bus: more at every bus, all of them by the first act.
    const filling = [8.5, 9.5, 10.5, 11.5].map(count);
    expect(filling[0]).toBe(0);
    expect(filling.slice(1).every((n, i) => n >= filling[i]!)).toBe(true);
    expect(filling.some((n) => n > 0 && n < full)).toBe(true);
    for (const hour of [12, 15, 19, 20.25]) {
      const audience = audienceOf(s, hall, hour);
      expect(audience, String(hour)).toHaveLength(full);
      for (const v of audience) expect(v).toMatchObject({ activity: 'sit', role: 'visitor', status: 'visiting' });
      expect(new Set(audience.map((v) => v.name)).size).toBe(full);
    }
    // They go in groups over several beats, and all are out by 21:30.
    const leaving = [20.25, 20.5, 20.75, 21, 21.25, 21.5].map(count);
    expect(leaving[0]).toBe(full);
    expect(leaving.every((n, i) => i === 0 || n <= leaving[i - 1]!)).toBe(true);
    expect(leaving.filter((n) => n < full && n > 0).length).toBeGreaterThanOrEqual(2);
    expect(leaving.at(-1)).toBe(0);
  });

  it('the trips by bus match the seats: in at the arrival of the seat, out when it empties, with the names of those in the seats', () => {
    const { s, hall } = hallWithEvent();
    const trips = tripsOf(s, 0, audienceBlocks(s)).filter((t) => t.id.startsWith(`audience-${hall}-event`));
    expect(trips.filter((t) => t.way === 'in')).toHaveLength(2 * AUDIENCE_PER_SEATING);
    expect(trips.filter((t) => t.way === 'out')).toHaveLength(2 * AUDIENCE_PER_SEATING);
    expect(trips.every((t) => t.travel === 'bus')).toBe(true);
    const walk = busWalkFor(s);
    for (const t of trips) {
      const n = Number(t.id.split('-').at(-1));
      const seat = eventSeat(n, walk);
      expect(t.at).toBe(t.way === 'in' ? seat.in : seat.out);
      expect(t.at).toBeLessThan(21.75);
    }
    expect(new Set(trips.map((t) => t.name))).toEqual(new Set(audienceOf(s, hall, 12).map((v) => v.name)));
    expect(tripsOf({ ...s, day: s.day - 1 }, 0, audienceBlocks(s)).filter((t) => t.id.startsWith(`audience-${hall}`))).toHaveLength(0);
  });

  it('in a break part of the audience gets up for a while and comes back, to a free place in the hall', () => {
    const { s, hall } = hallWithEvent();
    const full = 2 * AUDIENCE_PER_SEATING;
    const upAt = (hour: number) => audienceOf(s, hall, hour).filter((v) => v.status === 'away');
    expect(upAt(12)).toHaveLength(0);
    const up = upAt(13.25);
    expect(up.length).toBeGreaterThan(0);
    expect(up.length).toBeLessThan(full);
    expect(audienceOf(s, hall, 13.25)).toHaveLength(full);
    // With no toilets they stand on free tiles of the hall, never on top of each other.
    expect(new Set(up.map((v) => `${v.x}:${v.z}`)).size).toBe(up.length);
    for (const v of up) expect(whereabouts(s, v)).toBe('Taking a break from “Spring Gala”.');
    expect(upAt(14.25)).toHaveLength(0);
    expect(upAt(17.25).length).toBeGreaterThan(0);
    expect(upAt(18.25)).toHaveLength(0);
  });

  it('visitors on their break take only toilets that staff leave free', () => {
    const { s, hall } = hallWithEvent(true);
    for (let beat = 0; beat < DAY_BEATS; beat++) {
      const places = [...peopleAt(s, beat).values()].filter((p) => p.status === 'away' && p.activity === 'sit');
      expect(new Set(places.map((p) => `${p.roomId}:${p.x}:${p.z}`)).size, `beat ${beat}`).toBe(places.length);
    }
    const toilets = [13.25, 13.5, 17.25].flatMap((hour) => everyone(s, hour)).filter((v) => v.id.startsWith('visitor-audience') && v.status === 'away');
    expect(toilets.length).toBeGreaterThan(0);
    // Some of them go to the toilets on the floor, the rest to the hall.
    expect(toilets.some((v) => v.roomId !== hall)).toBe(true);
  });

  it('the host is on the stage in an act and resting in a break, and a technician is at the control desk in an act', () => {
    const { s, hall, host } = hallWithEvent();
    const at = (hour: number, id: string) => peopleAt(s, beatOfHour(hour)).get(id);
    const tech = s.employees.find((e) => e.role === 'technician')!;
    expect(at(10.25, host.id)?.event).toBeUndefined();
    for (const hour of [11.5, 15, 19]) {
      expect(at(hour, host.id), String(hour)).toMatchObject({ roomId: hall, status: 'onAir', event: true });
      const desk = at(hour, tech.id)!;
      expect(desk).toMatchObject({ status: 'onAir', event: true });
      expect(desk.roomId).not.toBe(hall);
      expect(whereabouts(s, at(hour, host.id)!)).toMatch(/^On the stage in .*, hosting “Spring Gala”\.$/);
      expect(whereabouts(s, desk)).toMatch(/^At the controls in .* for the event “Spring Gala”\.$/);
    }
    for (const hour of [13.5, 17.5]) {
      expect(at(hour, host.id)?.status, String(hour)).not.toBe('onAir');
      expect(at(hour, tech.id)?.event, String(hour)).toBeUndefined();
    }
    // At work for the whole programme, and home after it.
    expect(at(10.5, host.id)).toBeDefined();
    expect(at(21.5, host.id)).toBeUndefined();
  });

  it('a called-off event, one in another hall and a hall that is let out show nothing', () => {
    const { s, hall } = hallWithEvent();
    const full = 2 * AUDIENCE_PER_SEATING;
    const off = { ...s, ownEvents: s.ownEvents.map((e) => ({ ...e, status: 'calledOff' as const })) };
    expect(audienceOf(off, hall, 12)).toHaveLength(0);
    const elsewhere = { ...s, ownEvents: s.ownEvents.map((e) => ({ ...e, venue: 'small' })) };
    expect(audienceOf(elsewhere, hall, 12)).toHaveLength(0);
    const let_ = { ...s, studioLets: [{ id: 'l1', roomId: hall, tenant: 'a podcaster', monthly: 1000, startDay: s.day - 1, endDay: s.day + 40, earned: 0 }] };
    expect(audienceOf(let_, hall, 12)).toHaveLength(0);
    // Once the let is gone, the event shows again.
    expect(audienceOf({ ...let_, studioLets: [] }, hall, 12)).toHaveLength(full);
  });

  it('a host with a show of their own on the air is at that show, and a talent show in the hall has the stage for its slot with the audience seated', () => {
    const { s, hall, host, channel } = hallWithEvent();
    const full = 2 * AUDIENCE_PER_SEATING;
    // The talent show of the channel's first show, in the lunch slot (11:30 to 14): through the first act and the first break.
    const show = s.shows.find((x) => x.id === channel.schedule.find(Boolean))!;
    const talent = { ...show, name: 'Stars of Tomorrow', genre: 'talentShow' as const, studioId: hall };
    const withTalent: GameState = { ...s, shows: s.shows.map((x) => (x.id === show.id ? talent : x)), channels: s.channels.map((c) => (c.id === channel.id ? { ...c, schedule: c.schedule.map((id, slot) => (slot === 1 ? show.id : id === show.id ? null : id)) } : c)) };
    const audience = audienceOf(withTalent, hall, 13.25);
    expect(audience).toHaveLength(full);
    // Nobody gets up while the talent show is on, and they watch it.
    expect(audience.every((v) => v.status === 'visiting' && v.show === 'Stars of Tomorrow')).toBe(true);
    const stage = [...peopleAt(withTalent, beatOfHour(12)).values()].filter((p) => p.roomId === hall && p.status === 'onAir');
    expect(stage.filter((p) => p.event)).toHaveLength(0);
    // The break after it is the event's again.
    expect(audienceOf(withTalent, hall, 17.25).some((v) => v.status === 'away')).toBe(true);
    expect(host.id).toBeTruthy();
  });
});
