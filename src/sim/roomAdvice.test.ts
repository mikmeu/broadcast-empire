import { describe, expect, it } from 'vitest';
import { BARE } from '../config/balance';
import { furnitureSpec, registerFurniture, unregisterFurniture, type FurnitureType } from '../config/office';
import { sensibleBot } from './bots';
import { autoPlaceFurniture, withStaff } from './fixtures';
import { createInitialState } from './newGame';
import { employeesWithDesk } from './office';
import { roomAdvice } from './roomAdvice';
import type { Employee, GameState } from './state';
import { unlockAll } from './unlocks';

/** The sensible bot's station on its first day, padded to BARE.from staff (20 since #577), and no bin or plants anywhere. */
function station(): GameState {
  const s = structuredClone(withStaff(unlockAll(sensibleBot(createInitialState(1))), BARE.from));
  s.money = 5_000_000;
  for (const room of s.rooms) room.furniture = room.furniture.filter((f) => f.type !== 'bin' && f.type !== 'planter');
  return s;
}

const officeOf = (s: GameState, role: Employee['role']) => employeesWithDesk(s).get(s.employees.find((e) => e.role === role)!.id)!.roomId;
const place = (s: GameState, roomId: string, type: FurnitureType): GameState => {
  const result = autoPlaceFurniture(s, roomId, type);
  if (!result.ok) throw new Error(result.error);
  return result.state;
};

describe('recommendations for the rooms (#515)', () => {
  it('names the bin and the plants a bare room lacks, with their price and what they give back', () => {
    const s = station();
    const office = officeOf(s, 'production');
    const { rows, tags } = roomAdvice(s);
    const bin = rows.find((r) => r.roomId === office && r.kind === 'bin')!;
    const plants = rows.find((r) => r.roomId === office && r.kind === 'comfort')!;
    expect(bin.piece).toBe('bin');
    expect(bin.price).toBe(furnitureSpec('bin').cost);
    expect(plants.piece).toBe('planter');
    expect(plants.count).toBe(BARE.comfort);
    expect(plants.price).toBe(BARE.comfort * furnitureSpec('planter').cost);
    expect(plants.gives).toMatch(/^\+4 morale/);
    expect(tags.get(office)).toBe('Dreadful');
  });

  it('puts the worst first, and says less once the room is furnished', () => {
    const s = station();
    const office = officeOf(s, 'production');
    const first = roomAdvice(s).rows;
    for (let i = 1; i < first.length; i++) expect(first[i - 1]!.weight).toBeGreaterThanOrEqual(first[i]!.weight);
    let furnished = place(s, office, 'bin');
    expect(roomAdvice(furnished).tags.get(office)).toBe('Bare');
    furnished = place(place(furnished, office, 'planter'), office, 'planter');
    const after = roomAdvice(furnished);
    expect(after.tags.has(office)).toBe(false);
    expect(after.rows.filter((r) => r.roomId === office && (r.kind === 'bin' || r.kind === 'comfort'))).toHaveLength(0);
  });

  it('says nothing about bare rooms in a company under 10', () => {
    const s = station();
    s.employees = s.employees.slice(0, 5);
    const { rows, tags } = roomAdvice(s);
    expect(rows.filter((r) => r.kind === 'bin' || r.kind === 'comfort')).toHaveLength(0);
    expect(tags.size).toBe(0);
  });

  it('recommends the sales chart and the calendar only where those people sit, and not twice', () => {
    const s = station();
    const production = officeOf(s, 'production');
    const calendar = roomAdvice(s).rows.filter((r) => r.piece === 'calendar');
    expect(calendar.map((r) => r.roomId)).toEqual([production]);
    expect(roomAdvice(s).rows.some((r) => r.piece === 'salesChart' && r.roomId === production)).toBe(false);
    const withCalendar = place(s, production, 'calendar');
    expect(roomAdvice(withCalendar).rows.some((r) => r.piece === 'calendar')).toBe(false);
  });

  it('recommends the campaign board and the research whiteboard where marketing and research staff sit, and not elsewhere (#546)', () => {
    const s = station();
    const production = officeOf(s, 'production');
    for (const [role, piece] of [['marketing', 'campaignBoard'], ['researcher', 'researchBoard']] as const) {
      expect(roomAdvice(s).rows.some((r) => r.piece === piece)).toBe(false);
      const t = structuredClone(s);
      t.employees.find((e) => e.role === 'production')!.role = role;
      const where = officeOf(t, role);
      expect(roomAdvice(t).rows.filter((r) => r.piece === piece).map((r) => r.roomId)).toEqual([where]);
      expect(roomAdvice(place(t, where, piece)).rows.some((r) => r.piece === piece)).toBe(false);
    }
    expect(production).toBeTruthy();
  });

  it('reads the boosts, so a piece from a mod counts, and never names a retired or a locked one', () => {
    const s = station();
    const production = officeOf(s, 'production');
    const mod = 'mod:test-planner' as const;
    registerFurniture(mod, { ...furnitureSpec('calendar'), name: 'Test planner', cost: 10, note: 'Production +9%', boosts: [{ kind: 'skill', role: 'production', amount: 0.09 }] });
    try {
      expect(roomAdvice(s).rows.find((r) => r.kind === 'skill' && r.roomId === production)?.piece).toBe(mod);
      unregisterFurniture(mod);
      registerFurniture(mod, { ...furnitureSpec('calendar'), name: 'Test planner', cost: 10, retired: true, boosts: [{ kind: 'skill', role: 'production', amount: 0.09 }] });
      expect(roomAdvice(s).rows.find((r) => r.kind === 'skill' && r.roomId === production)?.piece).toBe('calendar');
    } finally {
      unregisterFurniture(mod);
    }
  });

  it('says when there is no free spot for the piece', () => {
    const s = station();
    const office = officeOf(s, 'production');
    const room = s.rooms.find((r) => r.roomId === office)!;
    expect(roomAdvice(s).rows.find((r) => r.roomId === office && r.kind === 'bin')!.noSpot).toBe(false);
    // Workstations everywhere, then flip charts in the gaps: nothing else fits.
    for (const type of ['workstation', 'flipChart'] as const) {
      for (let n = 0; n < 200; n++) {
        const next = autoPlaceFurniture(s, office, type);
        if (!next.ok) break;
        room.furniture = next.state.rooms.find((r) => r.roomId === office)!.furniture;
      }
    }
    expect(roomAdvice(s).rows.find((r) => r.roomId === office && r.kind === 'bin')!.noSpot).toBe(true);
  });

  it('has nothing to say about a room in good order', () => {
    const s = station();
    for (const room of s.rooms) for (const type of ['bin', 'planter', 'planter'] as const) room.furniture.push({ id: `f-${room.roomId}-${room.furniture.length}`, type, x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
    const { rows, tags } = roomAdvice(s);
    expect(tags.size).toBe(0);
    expect(rows.filter((r) => r.kind === 'bin' || r.kind === 'comfort')).toHaveLength(0);
  });
});
