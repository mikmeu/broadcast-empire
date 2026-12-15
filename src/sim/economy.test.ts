import { describe, expect, it } from 'vitest';
import { BANKRUPTCY_MONTHS, DEMANDS } from '../config/balance';
import { hire } from './actions';
import { bayRent, bills, monthlyCosts } from './economy';
import { rentPerTile } from './office';
import { createInitialState } from './newGame';
import type { GameState } from './state';
import { advance } from './tick';

function withEmployee(): GameState {
  const state = createInitialState(1);
  const result = hire(state, state.candidates[0]!.id);
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

describe('monthly bills', () => {
  it('pays costs every day, so nothing falls due on the 1st (0.12.0)', () => {
    const state = withEmployee();
    const salary = monthlyCosts(state).salaries;
    const lastDayOfJanuary = advance(state, 30);
    expect(bills(lastDayOfJanuary.ledger)).toBeGreaterThan(0);
    expect(lastDayOfJanuary.money).toBeCloseTo(state.money - bills(lastDayOfJanuary.ledger));

    const february = advance(lastDayOfJanuary, 1);
    const report = february.monthlyReports[0]!;
    expect(report).toMatchObject({ year: 1970, month: 1 });
    // 31 days of a monthly salary is a little more than one month.
    expect(report.salaries).toBeCloseTo((salary * 12 * 31) / 365.25);
    expect(february.money).toBeCloseTo(state.money - report.salaries);
    // The 1st itself takes no more than any other day.
    expect(lastDayOfJanuary.money - february.money).toBeCloseTo((salary * 12) / 365.25);
    expect(bills(february.ledger)).toBe(0);
  });

  it('charges the rent of 6 tiles a month for every manager’s parking bay, on top of the rooms (#673)', () => {
    const state = withEmployee();
    const base = monthlyCosts(state).rent;
    state.employees[0]!.parkingBay = 2;
    expect(bayRent(state)).toBe(Math.round((DEMANDS.parking.tiles * rentPerTile(state)) / 10) * 10);
    expect(monthlyCosts(state).rent).toBe(base + bayRent(state));
    state.employees.push({ ...structuredClone(state.employees[0]!), id: 'second', parkingBay: 3 });
    expect(monthlyCosts(state).rent).toBe(base + 2 * bayRent(state));
    const hard = { ...state, difficulty: 'hard' as const };
    expect(bayRent(hard)).not.toBe(bayRent({ ...state, difficulty: 'easy' as const }));
  });

  it(`goes bankrupt after ${BANKRUPTCY_MONTHS} month-ends in the red, and stops the clock`, () => {
    // A company that has had its one rescue (version 0.9.0) already.
    const broke = { ...withEmployee(), money: -1, bailedOut: true };
    const after2 = advance(broke, 31 + 28);
    expect(after2.negativeMonths).toBe(2);
    expect(after2.bankrupt).toBe(false);

    const after3 = advance(after2, 31);
    expect(after3.bankrupt).toBe(true);
    expect(advance(after3, 10).day).toBe(after3.day);
  });

  it('resets the warning count after a month back in the black', () => {
    const recovered = { ...advance({ ...withEmployee(), money: -1 }, 31), money: 1_000_000 };
    expect(recovered.negativeMonths).toBe(1);
    expect(advance(recovered, 28).negativeMonths).toBe(0);
  });
});
