import { describe, expect, it } from 'vitest';
import { GUARD_CANDIDATES, SECURITY } from '../config/balance';
import { HINTS } from '../config/guide';
import { FURNITURE, ROOM_TYPE_NAMES } from '../config/office';
import { TO_RECORD } from '../config/voiceOver';
import { buildRoom, hire, type ActionResult } from './actions';
import { sensibleBot } from './bots';
import { generateCandidates } from './generate';
import { withEveryCable } from './control';
import { addMissingEquipment, autoPlaceFurniture, withSwitchRooms, withTechs } from './fixtures';
import { createInitialState } from './newGame';
import { employeesWithDesk } from './office';
import { Rng } from './rng';
import { proposeRoom } from './rooms';
import { advance } from './tick';
import { camerasCover, guardCapacity, guardedHosts, moraleTarget, runFans, shownCameras, targets } from './upkeep';
import type { Employee, GameState } from './state';
import { unlockAll } from './unlocks';

function ok(result: ActionResult): GameState & { lastId?: string } {
  if (!result.ok) throw new Error(result.error);
  return Object.assign(result.state, { lastId: result.id });
}

/** A radio station from the sensible test player, a month on the air, with everything open and money to spare. */
const station = (): GameState => {
  const s = structuredClone(unlockAll(advance(sensibleBot(createInitialState(1)), 30)));
  s.money = 5_000_000;
  s.floorsUnlocked = Math.max(s.floorsUnlocked, 2);
  return s;
};

/** The station with `fames` for its hosts, and a made-up host for each fame beyond the ones it had. */
function withHosts(fames: number[]): GameState {
  const s = station();
  const base = s.employees.find((e) => e.role === 'host')!;
  s.employees = s.employees.filter((e) => e.role !== 'host');
  fames.forEach((fame, i) => s.employees.push({ ...structuredClone(base), id: `host-${i}`, name: `Host ${i}`, fame, hiredOn: i, morale: 70 }));
  return s;
}

/** The company with every camera wired to the security room (#633), through a switch room where one is out of reach. */
const wired = (s: GameState): GameState => withEveryCable(withSwitchRooms(s));

/** A security room with its desk, `cameras` of them on its walls (#627) wired to it, `walls` of camera monitors (#633), and one guard hired at it. */
function withGuard(state: GameState, skill = 50, cameras = SECURITY.camerasEach, walls = 1, wire = true): GameState {
  const floor = Array.from({ length: state.floorsUnlocked }, (_, i) => i + 1).find((f) => proposeRoom(state, f, 'securityRoom'))!;
  const built = ok(buildRoom(state, { ...proposeRoom(state, floor, 'securityRoom')!, type: 'securityRoom' }));
  let equipped = ok(addMissingEquipment(built, built.lastId!));
  for (let i = 0; i < walls; i++) equipped = ok(autoPlaceFurniture(equipped, built.lastId!, 'securityMonitors'));
  for (let i = 0; i < cameras; i++) equipped = ok(autoPlaceFurniture(equipped, built.lastId!, 'securityCamera'));
  const s = structuredClone(wire ? wired(equipped) : equipped);
  s.candidates.push({ id: 'guard-1', name: 'Test guard', role: 'guard', skill, salary: 500, specialties: [], fame: 0, department: null, foundFor: null });
  return ok(hire(s, 'guard-1'));
}

const host = (s: GameState, id: string): Employee => s.employees.find((e) => e.id === id)!;

describe('Security room and guards (0.18.0, #41)', () => {
  it('has a room, a desk and a job of its own', () => {
    expect(ROOM_TYPE_NAMES.securityRoom).toBe('Security room');
    expect(FURNITURE.securityDesk.rooms).toEqual(['securityRoom']);
  });

  it('never touches a host below the fame threshold', () => {
    const s = withHosts([SECURITY.minFame - 1]);
    expect(targets(s)).toHaveLength(0);
    const guarded = withGuard(s);
    const desked = employeesWithDesk(s);
    expect(moraleTarget(s, host(s, 'host-0'), desked)).toBe(moraleTarget(guarded, host(guarded, 'host-0'), employeesWithDesk(guarded)));
    const draft = structuredClone(s);
    const before = draft.messages.length;
    for (let seed = 0; seed < 500; seed++) runFans(draft, new Rng(seed), desked);
    expect(draft.messages.length).toBe(before);
    expect(host(draft, 'host-0').morale).toBe(70);
  });

  it('lowers the morale goal of an unguarded target by the penalty', () => {
    const s = withHosts([SECURITY.minFame + 10]);
    const guarded = withGuard(s);
    expect(guardedHosts(guarded, employeesWithDesk(guarded)).has('host-0')).toBe(true);
    const bare = moraleTarget(s, host(s, 'host-0'), employeesWithDesk(s));
    const safe = moraleTarget(guarded, host(guarded, 'host-0'), employeesWithDesk(guarded));
    expect(safe - bare).toBeCloseTo(SECURITY.penalty, 5);
  });

  it('puts the most famous hosts under guard first', () => {
    const fames = [90, 60, 80, 70, 55, 52, 40];
    const s = withGuard(withHosts(fames));
    const desked = employeesWithDesk(s);
    const capacity = guardCapacity(s, desked);
    expect(capacity).toBeGreaterThan(0);
    expect(capacity).toBeLessThanOrEqual(SECURITY.hostsEach);
    const guarded = guardedHosts(s, desked);
    const byFame = targets(s).map((e) => e.id);
    expect(byFame).toHaveLength(6);
    expect([...guarded].sort()).toEqual(byFame.slice(0, capacity).sort());
    expect(guarded.has('host-6')).toBe(false);
  });

  it('counts a guard without a desk for nothing', () => {
    const s = withHosts([80]);
    s.candidates.push({ id: 'guard-1', name: 'Test guard', role: 'guard', skill: 50, salary: 500, specialties: [], fame: 0, department: null, foundFor: null });
    const hired = ok(hire(s, 'guard-1'));
    expect(guardCapacity(hired, employeesWithDesk(hired))).toBe(0);
  });

  it('lets a fan in only to hosts nobody guards', () => {
    const fames = [90, 80, 70, 60, 55, 52];
    const s = withGuard(withHosts(fames));
    const desked = employeesWithDesk(s);
    const guarded = guardedHosts(s, desked);
    const hurt = new Set<string>();
    const draft = structuredClone(s);
    for (let seed = 0; seed < 3_000; seed++) {
      for (const e of draft.employees) e.morale = 70;
      draft.messages.length = 0;
      runFans(draft, new Rng(seed), desked);
      for (const e of draft.employees.filter((x) => x.role === 'host' && x.morale < 70)) {
        expect(e.morale).toBe(70 - SECURITY.incidentMorale);
        hurt.add(e.id);
      }
    }
    expect(hurt.size).toBeGreaterThan(0);
    for (const id of hurt) expect(guarded.has(id)).toBe(false);
  });

  it('is repeatable, and does not move the main random numbers', () => {
    const s = withHosts([90, 80]);
    const a = structuredClone(s);
    const b = structuredClone(s);
    const ra = new Rng(42);
    const rb = new Rng(42);
    runFans(a, ra, employeesWithDesk(a));
    runFans(b, rb, employeesWithDesk(b));
    expect(a.employees.map((e) => e.morale)).toEqual(b.employees.map((e) => e.morale));
    expect(ra.state).toBe(new Rng(42).state);
  });

  it('draws the guards last in the hiring pool, before the lawyers of 0.19.0', () => {
    const s = station();
    const pool = generateCandidates(s, new Rng(7), 1972);
    expect(pool.filter((c) => c.role === 'guard')).toHaveLength(GUARD_CANDIDATES);
    // (The head of HR of 0.24.0 comes last of all.)
    const withoutLawyers = pool.filter((c) => c.department !== 'hr' && c.department !== 'facilities' && c.role !== 'lawyer' && c.role !== 'callAgent' && c.role !== 'reporter' && c.role !== 'meteorologist' && c.role !== 'psychologist');
    expect(withoutLawyers.slice(-GUARD_CANDIDATES).every((c) => c.role === 'guard')).toBe(true);
  });

  it('has Penny speak of it once a host is famous and no guard is at a desk, and records it', () => {
    const line = HINTS.find((h) => h.id === 'security')!;
    expect(line.say).toContain('security room');
    expect(line.say).toContain('cameras');
    expect(TO_RECORD.security).toBe('changed');
  });
});

describe('security cameras: four per guard (#627)', () => {
  const fames = [90, 80, 70, 60, 55, 52];
  const hostsGuarded = (s: GameState) => guardedHosts(s, employeesWithDesk(s)).size;
  const hangIn = (s: GameState, type: 'securityCamera' | 'domeCamera', n: number, roomType: string = 'securityRoom'): GameState => {
    let r = s;
    for (let i = 0; i < n; i++) r = ok(autoPlaceFurniture(r, r.rooms.find((x) => x.type === roomType)!.roomId, type));
    return wired(r);
  };

  it('has a guard with no camera guard nobody', () => {
    const s = withGuard(withHosts(fames), 50, 0);
    expect(guardCapacity(s, employeesWithDesk(s))).toBeGreaterThan(0);
    expect(hostsGuarded(s)).toBe(0);
  });

  it('keeps one host safe with each camera, the most famous first', () => {
    const s = withGuard(withHosts(fames), 50, 2);
    expect([...guardedHosts(s, employeesWithDesk(s))].sort()).toEqual(['host-0', 'host-1']);
  });

  it('stops at what a guard watches', () => {
    const s = hangIn(withGuard(withHosts(fames), 50, 3), 'securityCamera', 3);
    expect(guardCapacity(s, employeesWithDesk(s))).toBe(SECURITY.hostsEach);
    expect(hostsGuarded(s)).toBe(SECURITY.hostsEach);
  });

  it('counts a camera in any room', () => {
    const s = withGuard(withHosts(fames), 50, 0);
    const office = s.rooms.find((r) => r.type === 'office')!;
    const hung = wired(ok(autoPlaceFurniture(s, office.roomId, 'securityCamera')));
    expect(hostsGuarded(hung)).toBe(1);
  });

  it('lets a dome camera keep two hosts safe, and a guard watches the domes first', () => {
    const s = hangIn(withTechs(withGuard(withHosts(fames), 50, 4), 'domeCameras'), 'domeCamera', 1);
    expect(camerasCover(s, employeesWithDesk(s))).toBe(SECURITY.domeHosts + 3);
    expect(hostsGuarded(s)).toBe(SECURITY.hostsEach);
  });

  it('needs the Dome cameras research for the dome', () => {
    expect(FURNITURE.domeCamera.unlock).toBe('domeCameras');
    expect(FURNITURE.securityCamera.unlock).toBeUndefined();
  });

  it('lets a guard work with no cameras while the grace runs', () => {
    const s = withGuard(withHosts(fames), 50, 0);
    s.grace = { securityCameras: s.day + 10 };
    expect(hostsGuarded(s)).toBe(SECURITY.hostsEach);
    s.day += 10;
    expect(hostsGuarded(s)).toBe(0);
  });

  it('says what was missing when a fan gets in past a guard with no camera', () => {
    const s = withGuard(withHosts([90]), 50, 0);
    const draft = structuredClone(s);
    for (let seed = 0; seed < 3_000 && !draft.messages.some((m) => /No camera was on/.test(m.text)); seed++) runFans(draft, new Rng(seed), employeesWithDesk(draft));
    expect(draft.messages.some((m) => /No camera was on Host 0: a guard watches up to 4/.test(m.text))).toBe(true);
  });
});

describe('wired cameras and walls of monitors (#633)', () => {
  const fames = [90, 80, 70, 60, 55, 52];
  const desked = (s: GameState) => employeesWithDesk(s);
  const hostsGuarded = (s: GameState) => guardedHosts(s, desked(s)).size;
  const fanMessage = (s: GameState, pattern: RegExp) => {
    const draft = structuredClone(s);
    for (let seed = 0; seed < 3_000 && !draft.messages.some((m) => pattern.test(m.text)); seed++) runFans(draft, new Rng(seed), desked(draft));
    return draft.messages.some((m) => pattern.test(m.text));
  };

  it('counts a camera only when it is wired to the security room', () => {
    const s = withGuard(withHosts(fames), 50, 4, 1, false);
    expect(hostsGuarded(s)).toBe(0);
    expect(hostsGuarded(wired(s))).toBe(SECURITY.hostsEach);
  });

  it('shows four cameras on a wall of monitors, and none without one', () => {
    const none = withGuard(withHosts(fames), 50, 4, 0);
    expect(shownCameras(none)).toBe(0);
    expect(hostsGuarded(none)).toBe(0);
    const one = withGuard(withHosts(fames), 50, 4, 1);
    expect(shownCameras(one)).toBe(SECURITY.camerasPerWall);
    expect(camerasCover(one, desked(one))).toBe(SECURITY.camerasPerWall);
  });

  it('counts the walls in every security room, and a second wall lets a second guard watch', () => {
    const s = withGuard(withHosts(fames), 50, 4, 2);
    expect(shownCameras(s)).toBe(2 * SECURITY.camerasPerWall);
    // One guard still watches four.
    expect(camerasCover(s, desked(s))).toBe(SECURITY.camerasEach);
  });

  it('says to wire the cameras when they are hung and not wired', () => {
    const s = withGuard(withHosts([90]), 50, 2, 1, false);
    expect(fanMessage(s, /No camera was on Host 0: wire the cameras to the security room in Cables/)).toBe(true);
  });

  it('says what a wall shows when the cameras are wired and the monitors are too few', () => {
    const s = withGuard(withHosts([90]), 50, 2, 0);
    expect(fanMessage(s, /No camera was on Host 0: a wall of monitors shows 4/)).toBe(true);
  });

  it('needs no wiring while the grace runs', () => {
    const s = withGuard(withHosts(fames), 50, 0, 0, false);
    s.grace = { securityCameras: s.day + 10 };
    expect(hostsGuarded(s)).toBe(SECURITY.hostsEach);
  });

  it('has a piece for the camera monitors in the security room only, on the wall', () => {
    expect(FURNITURE.securityMonitors.rooms).toEqual(['securityRoom']);
    expect(FURNITURE.securityMonitors.mount).toBe('wall');
    expect(FURNITURE.securityMonitors.w).toBe(2);
  });
});
