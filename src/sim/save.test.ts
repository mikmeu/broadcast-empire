import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, SaveError, fromSaveFile, toSaveFile } from './save';
import { createInitialState } from './newGame';
import { wantedSeniority } from './grades';
import { advance } from './tick';

describe('save files', () => {
  it('round-trips a game state through JSON', () => {
    const state = advance(createInitialState(123), 45);
    const restored = fromSaveFile(JSON.parse(JSON.stringify(toSaveFile(state, 1000))));
    expect(restored).toEqual({ version: SAVE_VERSION, savedAt: 1000, state });
  });

  it.each([null, 42, 'save', [], {}, { version: 1, savedAt: 0 }])('rejects garbage: %j', (data) => {
    expect(() => fromSaveFile(data)).toThrow(SaveError);
  });

  it('rejects saves with missing or invalid fields', () => {
    const save = toSaveFile(createInitialState(1), 0);
    expect(() => fromSaveFile({ ...save, state: { ...save.state, money: 'lots' } })).toThrow(SaveError);
    expect(() => fromSaveFile({ ...save, state: { ...save.state, day: Number.NaN } })).toThrow(SaveError);
  });

  it('rejects saves from a newer version', () => {
    const save = toSaveFile(createInitialState(1), 0);
    expect(() => fromSaveFile({ ...save, version: SAVE_VERSION + 1 })).toThrow(/newer version/);
  });
});

describe('save migrations', () => {
  it('upgrades a Phase 0 save to a fresh company on the same day', () => {
    const v1 = { version: 1, savedAt: 5, state: { day: 40, seed: 7, rngState: 7, money: 150_000, listeners: 0, researchPoints: 0, reputation: 0 } };
    const { state } = fromSaveFile(v1);
    expect(state.day).toBe(40);
    expect(state.seed).toBe(7);
    expect(state.candidates.length).toBeGreaterThan(0);
  });

  it('loads a version 106 save with no agreed hosts (#553)', () => {
    const { agreedHosts: _gone, ...old } = createInitialState(1);
    const { state } = fromSaveFile({ version: 106, savedAt: 5, state: old });
    expect(state.agreedHosts).toEqual([]);
  });

  it('gives everyone the grade their skill wants, at the pay they have, from version 107 (#558)', () => {
    const old = createInitialState(1);
    // A game as old as that has no journalists (#700): migration 118 would rename them to reporters.
    old.candidates = old.candidates.filter((c) => c.role !== 'journalist');
    for (const e of old.employees) delete e.seniority;
    for (const c of old.candidates) delete c.seniority;
    const { automation, ...rest } = old;
    const before = old.employees.map((e) => e.salary);
    const { state } = fromSaveFile({ version: 107, savedAt: 5, state: { ...rest, automation: { sponsors: false, temps: false, contracts: false } } });
    expect(state.automation.promotions).toBe(false);
    expect(state.employees.map((e) => e.salary)).toEqual(before);
    for (const p of [...state.employees, ...state.candidates]) expect(p.seniority).toBe(wantedSeniority(p));
    expect(state.candidates.some((c) => c.seniority)).toBe(true);
    expect(automation).toBeDefined();
  });

  it('loads an older game with both channel manager switches off, from version 149 (#679)', () => {
    const old = createInitialState(1);
    const { licenses: _l, contentDeals: _c, ended: _e, ...automation } = old.automation;
    const { state } = fromSaveFile({ version: 148, savedAt: 5, state: { ...old, automation } });
    expect(state.automation).toMatchObject({ licenses: false, contentDeals: false, ended: [] });
  });

  it('starts everyone with changing work counting from a year ago, or their hiring day, from version 108 (#560)', () => {
    const old = { ...createInitialState(1), day: 2_000 };
    const base = { ...old.candidates[0]!, xp: 0, level: 1, morale: 60, location: null, desk: null, trainingUntil: null, courseIn: null, leaving: null, talentUntil: null, away: null };
    old.employees = [
      { ...base, id: 'a', role: 'production', hiredOn: 100 },
      { ...base, id: 'b', role: 'production', hiredOn: 1_900 },
      { ...base, id: 'c', role: 'cleaner', hiredOn: 100 },
    ];
    const { state } = fromSaveFile({ version: 108, savedAt: 5, state: old });
    expect(state.employees.map((e) => e.sameWorkSince)).toEqual([1_635, 1_900, undefined]);
    expect(state.messages.some((m) => m.text.includes('get bored'))).toBe(true);
  });

  it('gives everyone no notice from version 109 (#561)', () => {
    const old = createInitialState(1);
    const base = { ...old.candidates[0]!, xp: 0, level: 1, morale: 60, location: null, desk: null, trainingUntil: null, courseIn: null, leaving: null, talentUntil: null };
    old.employees = [{ ...base, id: 'a', role: 'production', hiredOn: 100 }];
    const { state } = fromSaveFile({ version: 109, savedAt: 5, state: old });
    expect(state.employees[0]!.quitting).toBeNull();
  });

  it('gives every logo the display font from version 155 (#735)', () => {
    const old = createInitialState(1);
    old.channels = [{ id: 'ch1', name: 'Radio One', logo: { shape: 'circle', font: 'display', color: '#000', initials: 'R1' }, medium: 'radio', managerId: null, schedule: [], reputation: {}, social: null, adMinutes: 5 }];
    for (const c of old.channels) delete (c.logo as any).font;
    for (const r of old.rivals) for (const c of r.channels) delete (c.logo as any).font;
    const { state } = fromSaveFile({ version: 155, savedAt: 5, state: old });
    expect(state.channels.length).toBeGreaterThan(0);
    expect(state.rivals.some((r) => r.channels.length > 0)).toBe(true);
    for (const c of state.channels) expect(c.logo.font).toBe('display');
    for (const r of state.rivals) for (const c of r.channels) expect(c.logo.font).toBe('display');
  });

  it('keeps the same rival logos in a seeded game, all in the display font (#735)', () => {
    const a = createInitialState(7);
    const b = createInitialState(7);
    const logos = a.rivals.flatMap((r) => r.channels.map((c) => c.logo));
    expect(logos).toEqual(b.rivals.flatMap((r) => r.channels.map((c) => c.logo)));
    for (const l of logos) {
      expect(['circle', 'square', 'diamond', 'shield']).toContain(l.shape);
      expect(l.font).toBe('display');
    }
  });
});
