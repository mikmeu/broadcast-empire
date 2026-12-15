import { describe, expect, it, vi } from 'vitest';
import { SLOTS, SLOT_HOURS } from '../config/world';
import { AUDIENCE_PER_SEATING, RECEPTION, type FurnitureType, type RoomType } from '../config/office';
import { CHARACTERS, characterFor } from './assets';
import { toCalendarDate, toDay, daysInMonth } from '../sim/calendar';
import { DAY, studioHours, busWalkFor, eventSeat, eventServer, receptionistName, tripsOf } from './day';
import { DAY_BEATS, audienceBlocks, serviceOf, beatOfHour, hourOfBeat, peopleAt, showsInStudio, slotAt, whereabouts } from './layout';
import { BRAINSTORM } from '../config/balance';
import { buildRoom, callBrainstorm, callChannelMeeting, callMeeting, hire, setRoomType, throwParty, type ActionResult } from '../sim/actions';
import { TEAMS, channelMembers, departmentMembers } from '../sim/teams';
import { channelMeetingBlocker, channelMeetingLeader, meetingLeader, meetingRoomsToday } from '../sim/morale';
import { SEATS_PER_MEETING_TABLE } from '../config/office';
import { eventHosts } from '../sim/ownEvents';
import { proposeBeside, proposeRoom } from '../sim/rooms';
import { unlockAll } from '../sim/unlocks';
import { addMissingEquipment, autoPlaceFurniture, ownEventFixture, rentRoom, stockHall } from '../sim/fixtures';
import { sensibleBot } from '../sim/bots';
import { createInitialState } from '../sim/newGame';
import { buildingOf, employeesWithDesk, footprint } from '../sim/office';
import { runVisits } from '../sim/conduct';
import { xpForLevel } from '../config/levels';
import type { GameState } from '../sim/state';
import { tick } from '../sim/tick';

// A plan of shoots for a test to set (#591): the station has no studio that a recorded show can really shoot in.
const shoots = vi.hoisted(() => ({ plan: null as Map<string, number[]> | null }));
vi.mock('../sim/recording', async (original) => {
  const real = await original<typeof import('../sim/recording')>();
  return { ...real, shootsTomorrow: (state: GameState) => shoots.plan ?? real.shootsTomorrow(state) };
});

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

  it('a band plays in the live room next to a radio studio while a music show is on (#614)', () => {
    let s = structuredClone(station());
    const show = s.shows.find((x) => x.studioId && s.channels[0]!.schedule.includes(x.id))!;
    show.genre = 'rock';
    const slot = s.channels[0]!.schedule.indexOf(show.id);
    s.channels[0]!.schedule = s.channels[0]!.schedule.map((id) => (id === show.id ? id : null));
    // A radio studio of its own for the show, with room beside it.
    s.floorsUnlocked = 2;
    s.techs = [...s.techs, 'multitrack'];
    const made = buildRoom(s, { ...proposeRoom(s, 2, 'radioStudio')!, type: 'radioStudio' });
    if (!made.ok) throw new Error(made.error);
    const studio = made.id!;
    s = ok(addMissingEquipment(made.state, studio));
    s.shows.find((x) => x.id === show.id)!.studioId = studio;
    const plan = proposeBeside(s, studio, 'liveRoom')!;
    const built = ok(buildRoom(s, { ...plan, type: 'liveRoom' }));
    const live = built.rooms.find((r) => r.type === 'liveRoom')!;
    const furnished = ok(addMissingEquipment(built, live.roomId));
    const band = (state: GameState, at: number) => everyone(state, at).filter((p) => p.id.startsWith('visitor-band-'));
    const during = beatOfHour(SLOT_HOURS[SLOTS[slot]!][0] + 0.25);
    const players = band(furnished, during);
    expect(players).toHaveLength(3);
    for (const p of players) expect(p).toMatchObject({ role: 'visitor', roomId: live.roomId, show: show.name });
    expect(new Set(players.map((p) => p.name)).size).toBe(3);
    expect(whereabouts(furnished, players[0]!)).toBe(`Playing live in ${live.name}, for “${show.name}”.`);
    // Not when the show is off the air, nor before there is a live room with its instruments, nor for a talk show.
    expect(band(furnished, beatOfHour(SLOT_HOURS[SLOTS[(slot + 2) % SLOTS.length]!][0] + 0.25))).toHaveLength(0);
    expect(band(s, during)).toHaveLength(0);
    expect(band(built, during)).toHaveLength(0);
    const talking = { ...furnished, shows: furnished.shows.map((x) => (x.id === show.id ? { ...x, genre: 'talkShow' as const } : x)) };
    expect(band(talking, during)).toHaveLength(0);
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
      const live = s.shows.some((show) => show.studioId === studio && studioHours(s, show).some(([from, to]) => hour >= from - DAY.audienceBefore && hour < to + DAY.audienceAfter));
      // They are in their seats whenever a show is on.
      if (showsInStudio(s, slotAt(beat)).some((x) => x.show.studioId === studio)) expect(live).toBe(true);
      expect(audience.length, `beat ${beat}`).toBe(live ? AUDIENCE_PER_SEATING : 0);
      for (const p of audience) expect(p).toMatchObject({ roomId: studio, activity: 'sit', role: 'visitor' });
      // The rows are steps: the back rows sit higher.
      if (live) expect(new Set(audience.map((p) => p.y)).size).toBe(3);
      withShow += live ? 1 : 0;
    }
    expect(withShow).toBeGreaterThan(0);
  });

  it('the audience of a recorded show sits down for the shoot and not for the airing (#591)', () => {
    let s = structuredClone(station());
    const show = s.shows.find((x) => x.studioId)!;
    show.genre = 'kids';
    s.shows = [show];
    const airs = 1;
    s.channels = s.channels.map((c) => ({ ...c, schedule: c.schedule.map((_, slot) => (slot === airs ? show.id : null)) }));
    s = { ...s, rooms: s.rooms.map((r) => (r.roomId === show.studioId ? { ...r, type: 'tvKidsStudio' as const, furniture: [] } : r)) };
    s = place(s, show.studioId!, 'audienceSeating');
    const audienceAt = (state: GameState, slot: number) => [...peopleAt(state, beatOfHour(SLOT_HOURS[SLOTS[slot]!][0] + 0.25)).values()].filter((p) => p.id.startsWith('visitor-audience'));
    const shot = 3;
    shoots.plan = new Map([[show.id, [shot]]]);
    try {
      const sitting = audienceAt(s, shot);
      expect(sitting).toHaveLength(AUDIENCE_PER_SEATING);
      expect(sitting.every((p) => p.shooting)).toBe(true);
      expect(whereabouts(s, sitting[0]!)).toBe(`In the audience of a recording of “${show.name}”.`);
      expect(audienceAt(s, airs)).toEqual([]);
    } finally {
      shoots.plan = null;
    }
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

describe('bars, food stalls and queues in the event hall (#538)', () => {
  const everyone = (s: GameState, hour: number) => [...peopleAt(s, beatOfHour(hour)).values()];
  /** The audience of the hall's event, wherever they are: in their seats, at a bar or a stall, in the toilets or on a free tile. (No other studio has one here.) */
  const audienceOf = (s: GameState, _hall: string, hour: number) => everyone(s, hour).filter((p) => p.id.startsWith('visitor-audience'));

  /** The station with an event hall of `extra` more blocks of seating than two, stocked as asked, and an event planned for the 25th of its month. */
  function hallWith(stock: { bars?: number; stalls?: number; toilets?: number }, extra = 0) {
    let s = unlockAll(station());
    s = { ...s, rooms: s.rooms.filter((r) => r.type !== 'toilets') };
    const built = buildRoom(s, { ...proposeRoom(s, 1, 'eventHall')!, type: 'eventHall' });
    if (!built.ok) throw new Error(built.error);
    const hall = built.id!;
    s = ok(addMissingEquipment(built.state, hall));
    for (let n = 0; n < extra; n++) s = ok(autoPlaceFurniture(s, hall, 'audienceSeating'));
    s = stockHall(s, hall, stock);
    // The default hall is five tiles deep, so a queue is a tile long at most. This one is nine deep, with the bars and the stalls in a row of their own in front of the stage,
    // each with room for a full queue of three straight out from its front.
    s = structuredClone(s);
    const room = s.rooms.find((r) => r.roomId === hall)!;
    room.h = 9;
    room.door = { ...room.door, z: room.y + 9 };
    const row: Record<string, [number, number][]> = { eventBar: [[3, 4], [8, 4]], foodStall: [[6, 4], [5, 6]] };
    for (const type of ['eventBar', 'foodStall']) room.furniture.filter((f) => f.type === type).forEach((f, i) => Object.assign(f, { x: row[type]![i]![0], y: row[type]![i]![1], turn: 0 }));
    const channel = s.channels[0]!;
    const { year, month } = toCalendarDate(s.day);
    const first = toDay(year, month, 1);
    const event = ownEventFixture({ day: first + 24, status: 'planned', channelId: channel.id, venue: hall, venueName: 'the hall', hostId: eventHosts(s, channel)[0]!.id, name: 'Spring Gala' });
    return { s: { ...s, day: first, ownEvents: [event] } as GameState, hall };
  }
  const piece = (s: GameState, hall: string, type: FurnitureType) => s.rooms.find((r) => r.roomId === hall)!.furniture.filter((f) => f.type === type);

  it('in a break the audience queues at the bars and the food stalls, at most three at a piece, straight out from the front', () => {
    const { s, hall } = hallWith({ bars: 2, stalls: 1, toilets: 2 }, 2);
    const queuing = [13.25, 13.5, 17.25].flatMap((hour) => audienceOf(s, hall, hour).filter((v) => v.stand));
    expect(queuing.length).toBeGreaterThan(0);
    expect(queuing.some((v) => v.stand === 'bar')).toBe(true);
    expect(queuing.some((v) => v.stand === 'stall')).toBe(true);
    for (const hour of [13.25, 13.5, 17.25]) {
      const room = s.rooms.find((r) => r.roomId === hall)!;
      const at = audienceOf(s, hall, hour).filter((v) => v.stand);
      for (const v of at) {
        expect(v).toMatchObject({ status: 'away', event: true });
        expect(whereabouts(s, v)).toMatch(/^Queuing at the (bar|food stall) in .*, in a break from “Spring Gala”\.$/);
      }
      // Each piece has at most three in its queue: the tiles in the line out from its front.
      for (const type of ['eventBar', 'foodStall'] as const) {
        const pieces = piece(s, hall, type);
        const queue = at.filter((v) => v.stand === (type === 'eventBar' ? 'bar' : 'stall'));
        expect(queue.length, `${hour} ${type}`).toBeLessThanOrEqual(3 * pieces.length);
        for (const v of queue) {
          const tx = Math.floor(v.x - room.x);
          const ty = Math.floor(v.z - room.y);
          // Beside a piece's footprint, in the line out from it: the same column of tiles, within three of its edge.
          expect(pieces.some((p) => {
            const w = type === 'eventBar' ? 3 : 2;
            const turn = p.turn % 2 === 0;
            const [cols, rows] = turn ? [w, 1] : [1, w];
            const near = turn ? tx >= p.x && tx < p.x + cols && (ty >= p.y + rows && ty < p.y + rows + 3 || ty < p.y && ty >= p.y - 3) : ty >= p.y && ty < p.y + rows && (tx >= p.x + cols && tx < p.x + cols + 3 || tx < p.x && tx >= p.x - 3);
            return near;
          }), `${hour} ${type} queue at ${tx},${ty}`).toBe(true);
        }
      }
    }
  });

  it('nobody stands on anyone, or on a piece of furniture, or in a doorway', () => {
    const { s, hall } = hallWith({ bars: 2, stalls: 2, toilets: 4 }, 2);
    const room = s.rooms.find((r) => r.roomId === hall)!;
    for (const hour of [13.25, 13.5, 14, 17.25, 17.5]) {
      const people = audienceOf(s, hall, hour).filter((v) => v.status === 'away' && v.roomId === hall);
      expect(new Set(people.map((v) => `${v.x}:${v.z}`)).size, String(hour)).toBe(people.length);
      for (const v of people) {
        const tx = Math.floor(v.x - room.x);
        const ty = Math.floor(v.z - room.y);
        const covered = room.furniture.some((f) => {
          const size = footprint(f.type, f.turn);
          return tx >= f.x && tx < f.x + size.w && ty >= f.y && ty < f.y + size.h;
        });
        expect(covered, `${hour} at ${tx},${ty}`).toBe(false);
      }
    }
  });

  it('shares the audience over the bars, the stalls and the toilets, and moves on to the others when a queue is full', () => {
    const { s, hall } = hallWith({ bars: 1, stalls: 1, toilets: 2 }, 2);
    // 40 seats, half get up in a break at a time (20, in two staggered groups of 10 at most): everyone ends up at one of the three, or on a free tile.
    const up = [13.0, 13.25].flatMap((hour) => audienceOf(s, hall, hour).filter((v) => v.status === 'away'));
    expect(up.some((v) => v.stand === 'bar')).toBe(true);
    expect(up.some((v) => v.stand === 'stall')).toBe(true);
    expect(up.some((v) => v.roomId !== hall)).toBe(true);
    // One bar and one stall hold three each however many want to go, and a queue does fill.
    expect(Math.max(...[13.0, 13.25].map((hour) => audienceOf(s, hall, hour).filter((v) => v.stand === 'bar').length))).toBe(3);
    for (const hour of [13.0, 13.25]) {
      const at = audienceOf(s, hall, hour);
      expect(at.filter((v) => v.stand === 'bar').length).toBeLessThanOrEqual(3);
      expect(at.filter((v) => v.stand === 'stall').length).toBeLessThanOrEqual(3);
      expect(at).toHaveLength(40);
    }
  });

  it('a hall with neither piece sends them to the toilets or a free tile, as before', () => {
    const { s, hall } = hallWith({ toilets: 2 });
    const up = audienceOf(s, hall, 13.25).filter((v) => v.status === 'away');
    expect(up.length).toBeGreaterThan(0);
    expect(up.some((v) => v.stand)).toBe(false);
    for (const v of up) expect(whereabouts(s, v)).toMatch(/^Taking a break from “Spring Gala”\.$/);
    expect(audienceOf(s, hall, 13.25)).toHaveLength(2 * AUDIENCE_PER_SEATING);
  });

  it('a broken bar has no queue and no one behind it', () => {
    const { s, hall } = hallWith({ bars: 1 });
    const worn = structuredClone(s);
    for (const f of worn.rooms.find((r) => r.roomId === hall)!.furniture) if (f.type === 'eventBar') f.condition = 0;
    for (const hour of [13.25, 13.5, 14, 17.25]) expect(audienceOf(worn, hall, hour).some((v) => v.stand), String(hour)).toBe(false);
    expect(everyone(worn, 12).some((p) => p.id.startsWith('visitor-server-'))).toBe(false);
    expect(everyone(s, 12).filter((p) => p.id.startsWith('visitor-server-'))).toHaveLength(1);
  });

  it('uses every toilet room on the floor, for the audience too', () => {
    const one = hallWith({ toilets: 2 }, 2);
    const two = { ...one, s: stockHall(one.s, one.hall, { toilets: 2 }) };
    expect(two.s.rooms.filter((r) => r.type === 'toilets')).toHaveLength(2);
    const toiletsAt = (st: GameState) => audienceOf(st, one.hall, 13.25).filter((v) => v.roomId !== one.hall);
    // More toilets, more visitors in them (the hall takes the rest); and in both rooms.
    const rooms = new Set(toiletsAt(two.s).map((v) => v.roomId));
    expect(toiletsAt(two.s).length).toBeGreaterThanOrEqual(toiletsAt(one.s).length);
    expect(rooms.size).toBeGreaterThanOrEqual(1);
    for (const v of toiletsAt(two.s)) expect(two.s.rooms.find((r) => r.roomId === v.roomId)!.type).toBe('toilets');
    // Everyone is in a place of their own, in both.
    for (const beat of [beatOfHour(13.25), beatOfHour(13.5), beatOfHour(17.25)]) {
      const sitting = [...peopleAt(two.s, beat).values()].filter((p) => p.status === 'away' && p.activity === 'sit');
      expect(new Set(sitting.map((p) => `${p.roomId}:${p.x}:${p.z}`)).size).toBe(sitting.length);
    }
  });

  it('one person serves behind each bar and stall from the second bus to the end of the last act, by a name made up', () => {
    const { s, hall } = hallWith({ bars: 2, stalls: 1, toilets: 2 }, 1);
    const servers = (hour: number) => everyone(s, hour).filter((p) => p.id.startsWith('visitor-server-'));
    expect(servers(8)).toHaveLength(0);
    expect(servers(12)).toHaveLength(3);
    expect(servers(19)).toHaveLength(3);
    expect(servers(21.25)).toHaveLength(0);
    const room = s.rooms.find((r) => r.roomId === hall)!;
    const now = servers(12);
    expect(new Set(now.map((p) => p.name)).size).toBe(3);
    expect(now.filter((p) => p.stand === 'bar')).toHaveLength(2);
    for (const p of now) {
      expect(p).toMatchObject({ role: 'visitor', roomId: hall, status: 'visiting', event: true, activity: 'work' });
      expect(whereabouts(s, p)).toMatch(/^Serving at the (bar|food stall) in .*, for “Spring Gala”\.$/);
      const tx = Math.floor(p.x - room.x);
      const ty = Math.floor(p.z - room.y);
      expect(room.furniture.some((f) => f.id === p.id.replace('visitor-server-', '') && tx >= f.x && ty >= f.y)).toBe(true);
    }
    // Not staff: they are not on the pay roll, and a day without an event brings none.
    expect(s.employees.some((e) => now.some((p) => p.name === e.name))).toBe(false);
    expect(everyone({ ...s, day: s.day - 1 }, 12).some((p) => p.id.startsWith('visitor-server-'))).toBe(false);
  });

  it('the servers come and go by bus: a trip in and a trip out for each, at the hours they are in the office', () => {
    const { s, hall } = hallWith({ bars: 2, stalls: 1, toilets: 2 }, 1);
    const trips = tripsOf(s, 0, audienceBlocks(s)).filter((t) => t.id.startsWith(`server-${hall}-`));
    expect(trips.filter((t) => t.way === 'in')).toHaveLength(3);
    expect(trips.filter((t) => t.way === 'out')).toHaveLength(3);
    expect(trips.every((t) => t.travel === 'bus')).toBe(true);
    const server = eventServer(busWalkFor(s));
    for (const t of trips) expect(t.at).toBe(t.way === 'in' ? server.in : server.out);
    expect(server.out).toBeLessThan(21.75);
    // Their names are the ones of the people behind the pieces.
    const names = new Set(everyone(s, 12).filter((p) => p.id.startsWith('visitor-server-')).map((p) => p.name));
    expect(new Set(trips.map((t) => t.name))).toEqual(names);
    // None the day before the month of the event.
    expect(tripsOf({ ...s, day: s.day - 1 }, 0, audienceBlocks(s)).some((t) => t.id.startsWith(`server-${hall}-`))).toBe(false);
  });
});

describe('a brainstorm in the meeting room (#601)', () => {
  /** The station with a meeting room and a brainstorm that is on today for its first channel. */
  function brainstorming() {
    let s = unlockAll(station());
    s = { ...s, floorsUnlocked: 2 };
    const floor = [1, 2].find((f) => proposeRoom(s, f, 'meetingRoom'))!;
    s = ok(buildRoom(s, { ...proposeRoom(s, floor, 'meetingRoom')!, type: 'meetingRoom' }));
    const meeting = s.rooms.find((r) => r.type === 'meetingRoom')!;
    s = place(s, meeting.roomId, 'meetingTable', 'meetingTable');
    const channel = s.channels[0]!;
    for (const id of channel.schedule) {
      const show = s.shows.find((x) => x.id === id);
      if (show) show.freshness = 0.5;
    }
    s = ok(callBrainstorm(s, channel.id));
    return { s, channel, meeting: s.rooms.find((r) => r.roomId === meeting.roomId)! };
  }
  const at = (hour: number) => beatOfHour(hour);

  it('has the consultant at the table and the crew in the room in the session, and nobody outside it', () => {
    const { s, channel, meeting } = brainstorming();
    expect(channelMembers(s, channel.id).length).toBeGreaterThan(0);
    const during = peopleAt(s, at(11));
    const consultant = [...during.values()].find((p) => p.id === `visitor-consultant-${channel.id}`)!;
    expect(consultant).toMatchObject({ role: 'visitor', roomId: meeting.roomId, status: 'visiting' });
    expect(whereabouts(s, consultant)).toMatch(/consultant of a brainstorm for /);
    const crew = [...during.values()].filter((p) => p.status === 'meeting');
    expect(crew.length).toBeGreaterThan(0);
    for (const p of crew) {
      expect(p.roomId).toBe(meeting.roomId);
      expect(whereabouts(s, p)).toMatch(/^In a brainstorm for .*, in /);
      expect(p.x !== consultant.x || p.z !== consultant.z).toBe(true);
    }
    // Nobody is seen in the room before or after the session, nor the day after the brainstorm.
    const seen = (state: GameState, hour: number) => [...peopleAt(state, at(hour)).values()].some((p) => p.status === 'meeting' || p.id.startsWith('visitor-consultant-'));
    expect(seen(s, 9)).toBe(false);
    expect(seen(s, 15)).toBe(false);
    expect(seen({ ...s, day: s.brainstorms[channel.id]!.until + 1 }, 11)).toBe(false);
  });

  it('brings the consultant by taxi and takes them home by taxi', () => {
    const { s, channel } = brainstorming();
    const trips = tripsOf(s, s.day).filter((t) => t.id === `visitor-consultant-${channel.id}`);
    expect(trips.map((t) => [t.way, t.travel])).toEqual([['in', 'taxi'], ['out', 'taxi']]);
    expect(trips[0]!.at).toBeLessThan(BRAINSTORM.from);
    expect(trips[1]!.at).toBeGreaterThan(BRAINSTORM.to);
    expect(tripsOf({ ...s, day: s.brainstorms[channel.id]!.until + 1 }, s.day + 9).some((t) => t.id.startsWith('visitor-consultant-'))).toBe(false);
  });
});

describe('meetings in the meeting room (#638)', () => {
  /** The station with `rooms` meeting rooms of `tables` tables each. */
  function withRooms(rooms: number, tables = 2) {
    let s = unlockAll(station());
    s = { ...s, floorsUnlocked: 2 };
    for (let i = 0; i < rooms; i++) {
      const floor = [1, 2].find((f) => proposeRoom(s, f, 'meetingRoom'))!;
      s = ok(buildRoom(s, { ...proposeRoom(s, floor, 'meetingRoom')!, type: 'meetingRoom' }));
      const room = s.rooms.filter((r) => r.type === 'meetingRoom')[i]!;
      for (let t = 0; t < tables; t++) s = place(s, room.roomId, 'meetingTable');
    }
    return s;
  }
  /** The station with a sales manager at a desk and two salespeople: the sales team can meet. */
  function withSales(state: GameState): GameState {
    let s = state;
    for (const person of [{ role: 'manager', department: 'sales' }, { role: 'sales' }, { role: 'sales' }] as const) {
      s = structuredClone(s);
      const id = `p-${s.nextId++}`;
      s.candidates.push({ id, name: `Test ${person.role} ${id}`, skill: 50, salary: 2_000, specialties: [], fame: 0, department: null, ...person });
      s = ok(hire(s, id));
    }
    return ok(autoPlaceFurniture(s, s.rooms.find((r) => r.type === 'managementOffice')!.roomId, 'managerDesk'));
  }
  const meetingOf = (s: GameState, hour: number) => [...peopleAt(s, beatOfHour(hour)).values()].filter((p) => p.status === 'meeting');
  const channelOf = (s: GameState) => s.channels.find((c) => channelMeetingBlocker(s, c.id) === null)!;

  it('seats a channel’s crew and its manager at the table from 14:00 to 16:00, the manager in the first chair', () => {
    const s0 = withRooms(1);
    const channel = channelOf(s0);
    const s = ok(callChannelMeeting(s0, channel.id));
    const room = s.rooms.find((r) => r.type === 'meetingRoom')!;
    const crew = new Set(channelMembers(s, channel.id).map((e) => e.id));
    const leader = channelMeetingLeader(s, channel.id)!;
    const seated = meetingOf(s, 15);
    expect(seated.length).toBeGreaterThan(0);
    for (const p of seated) {
      expect(p.roomId).toBe(room.roomId);
      expect(crew.has(p.id) || p.id === leader.id).toBe(true);
      expect(whereabouts(s, p)).toMatch(p.id === leader.id ? /^Leading a meeting of the production team of .*, in / : /^In a meeting of the production team of .*, in /);
    }
    // The manager has the first chair, and nobody shares a chair.
    const chairs = seated.map((p) => `${p.x},${p.z}`);
    expect(new Set(chairs).size).toBe(chairs.length);
    const first = seated.find((p) => p.id === leader.id);
    if (first) expect(chairs.indexOf(`${first.x},${first.z}`)).toBe(seated.indexOf(first));
    // Nobody is there before or after the session, nor on another day.
    expect(meetingOf(s, 12)).toHaveLength(0);
    expect(meetingOf(s, 16.5)).toHaveLength(0);
    expect(meetingOf({ ...s, day: s.day + 1 }, 15)).toHaveLength(0);
  });

  it('seats a team and its manager in the room that holds its meeting', () => {
    const s0 = withSales(withRooms(1));
    const team = 'sales';
    const s = ok(callMeeting(s0, team));
    const members = new Set(departmentMembers(s, team).map((e) => e.id));
    const seated = meetingOf(s, 15);
    expect(seated.length).toBeGreaterThan(0);
    for (const p of seated) expect(members.has(p.id) || p.id === meetingLeader(s, team)!.id).toBe(true);
    expect(seated.some((p) => whereabouts(s, p).includes(`a meeting of ${TEAMS[team].inText}`))).toBe(true);
  });

  it('puts a team meeting and a brainstorm in the rooms the sim gives them, with no chair twice', () => {
    const s0 = withSales(withRooms(2));
    const team = 'sales';
    const channel = s0.channels[0]!;
    for (const id of channel.schedule) {
      const show = s0.shows.find((x) => x.id === id);
      if (show) show.freshness = 0.5;
    }
    const s = ok(callBrainstorm(ok(callMeeting(s0, team)), channel.id));
    const [held, brainstorm] = meetingRoomsToday(s);
    expect(held!.room!.roomId).not.toBe(brainstorm!.room!.roomId);
    expect(held!.room!.roomId).toBe(s.meetings[team]!.room);
    for (const hour of [11, 15]) {
      const seen = [...peopleAt(s, beatOfHour(hour)).values()].filter((p) => p.status === 'meeting' || p.id.startsWith('visitor-consultant-'));
      const spots = seen.map((p) => `${p.roomId}:${p.x},${p.z}`);
      expect(new Set(spots).size).toBe(spots.length);
    }
    expect(meetingOf(s, 15).every((p) => p.roomId === held!.room!.roomId)).toBe(true);
  });

  it('keeps the room the meeting was held in, even when meetings are called out of the usual order', () => {
    const s0 = withSales(withRooms(2, 1));
    const channel = channelOf(s0);
    const team = 'sales';
    const s = ok(callMeeting(ok(callChannelMeeting(s0, channel.id)), team));
    const rooms = meetingRoomsToday(s);
    expect(rooms.find((m) => m.kind === 'channel')!.room!.roomId).toBe(s.channelMeetings[channel.id]!.room);
    expect(rooms.find((m) => m.kind === 'team')!.room!.roomId).toBe(s.meetings[team]!.room);
    expect(rooms[0]!.room!.roomId).not.toBe(rooms[1]!.room!.roomId);
  });

  it('stands those without a chair about the room (#602)', () => {
    let s0 = withSales(withRooms(1, 1));
    for (let n = 0; n < 8; n++) {
      s0 = structuredClone(s0);
      const id = `p-${s0.nextId++}`;
      s0.candidates.push({ id, name: `Test sales ${id}`, skill: 50, salary: 2_000, specialties: [], fame: 0, department: null, role: 'sales' });
      s0 = ok(hire(s0, id));
    }
    const s = ok(callMeeting(s0, 'sales'));
    const room = s.rooms.find((r) => r.type === 'meetingRoom')!;
    const at = meetingOf(s, 15);
    const standing = at.filter((p) => p.standing);
    const sitting = at.filter((p) => !p.standing);
    expect(sitting.length).toBeLessThanOrEqual(SEATS_PER_MEETING_TABLE);
    expect(standing.length).toBe(departmentMembers(s, 'sales').length + 1 - SEATS_PER_MEETING_TABLE);
    expect(standing.length).toBeGreaterThan(0);
    for (const p of standing) {
      expect(p.roomId).toBe(room.roomId);
      expect(whereabouts(s, p)).toMatch(/^Standing in a meeting of .*: there are not enough chairs\.$/);
    }
    // Nobody shares a place, and nobody stands in the leader's chair.
    const spots = at.map((p) => `${p.x},${p.z}`);
    expect(new Set(spots).size).toBe(spots.length);
    expect(at.find((p) => p.leading)).toBeDefined();
    // They stand only for the hour of the meeting.
    expect(meetingOf(s, 12).length).toBe(0);
  });
});

describe('a visit to the psychologist (#613)', () => {
  /** The station with a psychologist in a furnished room of their own, and a production person who has done the same work for five years. */
  function withVisit() {
    let s: GameState = { ...unlockAll(station()), floorsUnlocked: 2, xp: xpForLevel(6) };
    s = ok(buildRoom(s, { ...proposeRoom(s, 1, 'psychologistRoom')!, type: 'psychologistRoom' }));
    const room = s.rooms.find((r) => r.type === 'psychologistRoom')!;
    s = ok(addMissingEquipment(s, room.roomId));
    s.candidates.push({ id: 'c-psy', name: 'Dr Psy', role: 'psychologist', skill: 50, salary: 2_000, specialties: [], fame: 0, department: null, foundFor: null });
    s = ok(hire(s, 'c-psy'));
    const bored = s.employees.find((e) => e.role === 'production')!;
    bored.sameWorkSince = s.day - 5 * 365;
    runVisits(s, employeesWithDesk(s));
    return { s, room, bored };
  }
  const at = (s: GameState, id: string, hour: number) => peopleAt(s, beatOfHour(hour)).get(id);

  it('has the person who was seen lie on the couch from 10:00 to 11:00, and the psychologist sit in their chair', () => {
    const { s, room, bored } = withVisit();
    expect(bored.visitedOn).toBe(s.day);
    const psychologist = s.employees.find((e) => e.role === 'psychologist')!;
    const seen = at(s, bored.id, 10.5)!;
    expect(seen).toMatchObject({ status: 'meeting', roomId: room.roomId });
    expect(whereabouts(s, seen)).toMatch(/^In a talk with Dr Psy, in /);
    expect(at(s, psychologist.id, 10.5)).toMatchObject({ roomId: room.roomId, status: 'post', activity: 'sit' });
    expect(at(s, bored.id, 9)?.roomId).not.toBe(room.roomId);
    expect(at(s, bored.id, 11.5)?.roomId).not.toBe(room.roomId);
  });

  it('has nobody on the couch on a day nobody is seen', () => {
    const { s, room, bored } = withVisit();
    bored.visitedOn = undefined;
    expect(at(s, bored.id, 10.5)?.roomId).not.toBe(room.roomId);
  });
});

describe('the office party in the canteen (#615)', () => {
  function party() {
    let s = rent(station(), 'G', 'canteen');
    s = place(s, 'G', 'fridge', 'counter', 'counter', 'coffeeMachine', 'canteenTable', 'canteenTable', 'canteenTable');
    return ok(throwParty(s, 'G'));
  }
  const partying = (s: GameState, hour: number) => [...peopleAt(s, beatOfHour(hour)).values()].filter((p) => p.status === 'meeting' && p.meeting === 'the office party');

  it('has the staff at work stand in the room from 16:00 to 18:00, and nobody before or after', () => {
    const s = party();
    const guests = partying(s, 16.5);
    expect(guests.length).toBeGreaterThan(0);
    for (const p of guests) {
      expect(p.roomId).toBe('G');
      expect(whereabouts(s, p)).toMatch(/^In the office party, in /);
    }
    expect(partying(s, 12)).toHaveLength(0);
    expect(partying(s, 18.5)).toHaveLength(0);
  });

  it('has nobody there on another day', () => {
    const s = party();
    expect(partying({ ...s, day: s.day + 1 }, 16.5)).toHaveLength(0);
  });
});
