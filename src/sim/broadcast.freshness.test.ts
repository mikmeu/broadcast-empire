import { describe, expect, it } from 'vitest';
import { FRESHNESS_DECAY, FRESHNESS_MIN, JINGLES, SHOW_JINGLES, TV_JINGLES } from '../config/balance';
import { slotFactors } from './broadcast';
import { sensibleBot } from './bots';
import { createInitialState } from './newGame';
import type { GameState } from './state';
import { tick } from './tick';

/** The sensible bot's station on its first day: five radio shows on the air. */
const station = () => sensibleBot(createInitialState(1));

describe('freshness (Phase 12d)', () => {
  it('wears a show down slowly: nine tenths after two months, just under half after a year', () => {
    let s = station();
    const show = s.shows.find((x) => x.hostId !== null)!;
    const fresh = (state: GameState) => state.shows.find((x) => x.id === show.id)!.freshness;
    expect(fresh(s)).toBe(1);
    // No bot from here on, so nobody revamps the show.
    const at: Record<number, number> = {};
    for (let day = 1; day <= 365; day++) {
      // Rivals' offers to its host are turned down, so the show keeps its host all year.
      // Nobody is ill or on leave (0.20.0), so the show airs every day.
      s = { ...tick({ ...s, employees: s.employees.map((e) => ({ ...e, away: null })) }), poachOffers: [] };
      at[day] = fresh(s);
    }
    expect(at[60]).toBeGreaterThan(0.9);
    expect(at[60]).toBeCloseTo(1 - 60 * FRESHNESS_DECAY, 6);
    expect(at[365]).toBeLessThan(0.5);
    expect(at[365]).toBeGreaterThan(0.47);
    // It never rises by itself, and falls a little every day it is on the air.
    for (let day = 2; day <= 365; day++) expect(at[day]).toBeLessThan(at[day - 1]!);
  });

  it('stops at a floor well under half, more than a year in', () => {
    expect(FRESHNESS_MIN).toBeLessThan(0.45);
    expect((1 - FRESHNESS_MIN) / FRESHNESS_DECAY).toBeGreaterThan(365);
    let s = station();
    s = { ...s, shows: s.shows.map((show) => ({ ...show, freshness: FRESHNESS_MIN + FRESHNESS_DECAY / 2 })) };
    s = tick(tick(s));
    for (const show of s.shows.filter((x) => x.hostId !== null)) expect(show.freshness).toBe(FRESHNESS_MIN);
  });

  it('airs fresher on a station with a jingle pack, and the show itself is not touched (#581)', () => {
    const s = station();
    const channel = s.channels[0]!;
    for (const show of s.shows) show.freshness = 0.6;
    const aired = () => slotFactors(s, channel.id).filter((f) => f !== null).map((f) => f!.freshness);
    expect(aired().length).toBeGreaterThan(0);
    for (const freshness of aired()) expect(freshness).toBeCloseTo(0.6, 6);
    channel.jinglesOn = s.day;
    for (const freshness of aired()) expect(freshness).toBeCloseTo(0.6 + JINGLES.lift, 6);
    // It never goes over 1.
    for (const show of s.shows) show.freshness = 0.98;
    for (const freshness of aired()) expect(freshness).toBe(1);
    expect(s.shows[0]!.freshness).toBe(0.98);
  });

  it('airs a show fresher with its own jingles on top of the station pack, never over 1 (#582)', () => {
    const s = station();
    const channel = s.channels[0]!;
    for (const show of s.shows) show.freshness = 0.6;
    const slot = channel.schedule.findIndex((id) => id !== null);
    const show = s.shows.find((x) => x.id === channel.schedule[slot])!;
    const aired = () => slotFactors(s, channel.id)[slot]!.freshness;
    const plain = aired();
    expect(plain).toBeCloseTo(0.6, 6);
    show.jingleOn = s.day;
    const gain = aired() - plain;
    expect(gain).toBeGreaterThan(0);
    expect(gain).toBeLessThanOrEqual(SHOW_JINGLES.musicLift + 1e-9);
    channel.jinglesOn = s.day;
    expect(aired()).toBeCloseTo(plain + gain + JINGLES.lift, 6);
    show.freshness = 0.99;
    expect(aired()).toBe(1);
  });

  it('does not give a radio show the lift of a TV jingle on top of its own (#583)', () => {
    const s = station();
    const channel = s.channels[0]!;
    const slot = channel.schedule.findIndex((id) => id !== null);
    const show = s.shows.find((x) => x.id === channel.schedule[slot])!;
    show.freshness = 0.6;
    const aired = () => slotFactors(s, channel.id)[slot]!.freshness;
    const plain = aired();
    show.jingleOn = s.day;
    // Only the radio lift, never that of three years (a TV show's lift is for TV: see jingles.test.ts).
    expect(aired() - plain).toBeLessThanOrEqual(SHOW_JINGLES.musicLift + 1e-9);
    expect(aired() - plain).toBeLessThan(SHOW_JINGLES.musicLift + TV_JINGLES.lift);
  });
});
