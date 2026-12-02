import { describe, expect, it } from 'vitest';
import { BUSY } from '../config/balance';
import { blackFriday, busyLine, christmasDay, christmasSpell, hallEvent, hallEventAge, orderFactor, walkInFactor, weekChristmasFactor } from './busySpells';
import { toCalendarDate, toDay } from './calendar';
import { createInitialState } from './newGame';
import type { GameState, RentedRoom } from './state';

const date = (day: number) => {
  const d = toCalendarDate(day);
  return `${d.year}-${d.month}-${d.dayOfMonth}`;
};

/** A company on a day, with an event in `venue` on `eventDay`, and an event hall `hall` if given. */
function withEvent(day: number, eventDay: number, venue: string, hall?: string): GameState {
  const s = createInitialState(1);
  s.day = day;
  s.channels = [{ id: 'ch1', name: 'Test', lastEvent: { day: eventDay, kind: 'concert', venue, hostId: null } } as unknown as GameState['channels'][number]];
  if (hall) s.rooms = [...s.rooms, { roomId: hall, name: 'Hall', type: 'eventHall', furniture: [] } as unknown as RentedRoom];
  return s;
}

describe('busy spells of the gift shop (#524)', () => {
  it('Black Friday is the day after the fourth Thursday of November', () => {
    expect(date(blackFriday(2023))).toBe('2023-11-24');
    expect(date(blackFriday(2022))).toBe('2022-11-25');
    expect(date(blackFriday(1995))).toBe('1995-11-24');
    // 1 November is a Friday: the fourth Thursday is the 28th.
    expect(toCalendarDate(toDay(2024, 11, 1)).weekday).toBe(5);
    expect(date(blackFriday(2024))).toBe('2024-11-29');
    // 1 November is a Thursday: the fourth Thursday is the 22nd, and Black Friday the 23rd.
    expect(date(blackFriday(2018))).toBe('2018-11-23');
    for (let year = 1970; year <= 2030; year++) {
      const { dayOfMonth, weekday, month } = toCalendarDate(blackFriday(year));
      expect(weekday).toBe(5);
      expect(month).toBe(11);
      expect(dayOfMonth).toBeGreaterThanOrEqual(23);
      expect(dayOfMonth).toBeLessThanOrEqual(29);
      const days = christmasDay(year) - blackFriday(year) + 1;
      expect(days).toBeGreaterThanOrEqual(27);
      expect(days).toBeLessThanOrEqual(33);
    }
  });

  it('the Christmas spell runs from Black Friday to Christmas Day, both included', () => {
    const bf = blackFriday(2024);
    expect(christmasSpell(bf - 1)).toBe(false);
    expect(christmasSpell(bf)).toBe(true);
    expect(christmasSpell(toDay(2024, 12, 25))).toBe(true);
    expect(christmasSpell(toDay(2024, 12, 26))).toBe(false);
    expect(christmasSpell(toDay(2024, 7, 1))).toBe(false);
    expect(christmasSpell(toDay(2024, 11, 15))).toBe(false);
  });

  it('an event in your own hall counts on its day and the day after, not two days after', () => {
    const day = toDay(1995, 3, 10);
    expect(hallEventAge(withEvent(day, day, 'hall', 'hall'))).toBe(0);
    expect(hallEventAge(withEvent(day + 1, day, 'hall', 'hall'))).toBe(1);
    expect(hallEvent(withEvent(day + 2, day, 'hall', 'hall'))).toBe(false);
    expect(hallEvent(withEvent(day - 1, day, 'hall', 'hall'))).toBe(false);
  });

  it('an outside venue and a hall you no longer have do not count', () => {
    const day = toDay(1995, 3, 10);
    expect(hallEvent(withEvent(day, day, 'large'))).toBe(false);
    expect(hallEvent(withEvent(day, day, 'hall'))).toBe(false);
  });

  it('the walk-ins follow both spells, the orders only Christmas, and the higher factor counts', () => {
    const day = toDay(1995, 3, 10);
    const normal = withEvent(day, day - 30, 'hall', 'hall');
    expect([walkInFactor(normal), orderFactor(normal)]).toEqual([1, 1]);
    const event = withEvent(day, day, 'hall', 'hall');
    expect([walkInFactor(event), orderFactor(event)]).toEqual([BUSY.event, 1]);
    const christmas = withEvent(blackFriday(1995) + 3, blackFriday(1995) + 3, 'hall', 'hall');
    expect([walkInFactor(christmas), orderFactor(christmas)]).toEqual([BUSY.christmas, BUSY.christmas]);
  });

  it('a week wanted rises before Black Friday and falls before Christmas Day', () => {
    const bf = blackFriday(1995);
    expect(weekChristmasFactor(bf - 8)).toBe(1);
    expect(weekChristmasFactor(bf - 3)).toBeGreaterThan(1);
    expect(weekChristmasFactor(bf + 5)).toBe(BUSY.christmas);
    expect(weekChristmasFactor(christmasDay(1995) - 3)).toBeLessThan(BUSY.christmas);
  });

  it('the tab says so while a spell runs and in the week before Black Friday', () => {
    const bf = blackFriday(1995);
    const at = (day: number) => withEvent(day, 0, 'small');
    expect(busyLine(at(bf - 8))).toBeNull();
    expect(busyLine(at(bf - 7))).toMatch(/Black Friday is in 7 days/);
    expect(busyLine(at(bf - 1))).toMatch(/in 1 day:/);
    expect(busyLine(at(bf))).toBe('Busy until Christmas Day: about twice as much is wanted');
    const day = toDay(1995, 3, 10);
    expect(busyLine(withEvent(day, day, 'hall', 'hall'))).toBe('Busy until tomorrow: an event in your event hall');
    expect(busyLine(withEvent(day + 1, day, 'hall', 'hall'))).toMatch(/Busy until tonight/);
    expect(busyLine(at(day))).toBeNull();
  });
});
