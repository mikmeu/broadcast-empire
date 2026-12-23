import { describe, expect, it } from 'vitest';
import { SERVERS } from '../config/balance';
import type { FurnitureType, RoomType } from '../config/office';
import { sensibleBot } from './bots';
import { SERVER_PROBLEM, cableCheck, cableDebt, cablePlan, cables, licensedChannels, masterControlProblem, withEveryCable } from './control';
import { createInitialState } from './newGame';
import { channelServers, servedPcs, serversRequired, streamingRacks, unservedPcs } from './servers';
import { effectiveSkill } from './staff';
import { streamingCapacity } from './streaming';
import type { Furniture, GameState, RentedRoom } from './state';
import { employeesWithDesk } from './office';
import { unlockAll } from './unlocks';

let n = 0;
const item = (type: FurnitureType, tier = 1): Furniture => ({ id: `s${++n}`, type, x: 0, y: 0, turn: 0, tier, condition: 100, boughtOn: 0 });
const room = (id: string, type: RoomType, floor: number, x: number, w: number, kit: Furniture[]): RentedRoom => ({ roomId: id, name: id, type, floor, x, y: 0, w, h: 3, door: { x, z: 0 }, furniture: kit, cleanliness: 100, issue: null });
const pcs = (count: number, tier = 3) => Array.from({ length: count }, () => item('workstation', tier));
const racks = (count: number) => Array.from({ length: count }, () => item('serverRack'));
const game = (rooms: RentedRoom[], extra: Partial<GameState> = {}): GameState => ({ ...structuredClone(createInitialState(1)), rooms, techs: ['personalComputer'], ...extra });
const draw = (s: GameState, ...pairs: [string, string][]): GameState => ({ ...s, wires: [...(s.wires ?? []), ...pairs.map(([from, to]) => ({ from, to }))] });
const pc = (s: GameState, roomId: string, nth = 0) => `pc:${s.rooms.find((r) => r.roomId === roomId)!.furniture[nth]!.id}`;
const rack = (s: GameState, roomId: string, nth = 0) => `server:${s.rooms.find((r) => r.roomId === roomId)!.furniture[nth]!.id}`;

describe('servers for PCs, channels and streaming (#634)', () => {
  it('are required once Personal computer is researched and its grace is over', () => {
    const s = game([]);
    expect(serversRequired(s)).toBe(true);
    expect(serversRequired({ ...s, grace: { servers: s.day + 5 } })).toBe(false);
    expect(serversRequired({ ...s, techs: [] })).toBe(false);
  });

  it('serve a PC that is drawn to a rack in reach', () => {
    const s = game([room('off', 'office', 1, 0, 6, pcs(2)), room('lib', 'library', 1, 8, 4, racks(1))]);
    expect(servedPcs(s).size).toBe(0);
    expect(servedPcs(draw(s, [pc(s, 'off', 1), rack(s, 'lib')]))).toEqual(new Set([s.rooms[0]!.furniture[1]!.id]));
  });

  it('give a rack 15 places, taken in the order of the building', () => {
    let s = game([room('off', 'office', 1, 0, 6, pcs(16)), room('lib', 'library', 1, 8, 4, racks(1))]);
    s = draw(s, ...s.rooms[0]!.furniture.map((f): [string, string] => [`pc:${f.id}`, rack(s, 'lib')]));
    const served = servedPcs(s);
    expect(served.size).toBe(SERVERS.pcsPerRack);
    expect(served.has(s.rooms[0]!.furniture[15]!.id)).toBe(false);
    expect(unservedPcs(s).size).toBe(1);
  });

  it('give the PC that is left over to a second rack', () => {
    let s = game([room('off', 'office', 1, 0, 6, pcs(16)), room('lib', 'library', 1, 8, 4, racks(2))]);
    s = draw(s, ...s.rooms[0]!.furniture.flatMap((f): [string, string][] => [[`pc:${f.id}`, rack(s, 'lib', 0)], [`pc:${f.id}`, rack(s, 'lib', 1)]]));
    expect(unservedPcs(s).size).toBe(0);
  });

  it('leave a PC without a line, a PC out of reach, a PC of tier 2 and a broken rack unserved or not counted', () => {
    let s = game([room('off', 'office', 1, 0, 6, [...pcs(1), item('workstation', 2)]), room('far', 'office', 1, 40, 6, pcs(1)), room('lib', 'library', 1, 8, 4, racks(1))]);
    expect(unservedPcs(s).size).toBe(2);
    s = draw(s, [pc(s, 'off'), rack(s, 'lib')], [pc(s, 'far'), rack(s, 'lib')]);
    expect(servedPcs(s).size).toBe(1);
    const broken = structuredClone(s);
    broken.rooms.find((r) => r.roomId === 'lib')!.furniture[0]!.condition = 0;
    expect(servedPcs(broken).size).toBe(0);
  });

  it('serve a PC through a switch board that has its line to a rack', () => {
    let s = game([room('off', 'office', 1, 0, 6, pcs(1)), room('sw', 'switchRoom', 1, 7, 1, [item('switchBoard')]), room('lib', 'library', 1, 30, 4, racks(1))]);
    s = draw(s, [pc(s, 'off'), 'board:sw']);
    expect(servedPcs(s).size).toBe(0);
    s = draw(s, ['board:sw', rack(s, 'lib')]);
    expect(servedPcs(s).size).toBe(1);
    s.rooms.find((r) => r.roomId === 'sw')!.furniture[0]!.condition = 0;
    expect(servedPcs({ ...s })).toEqual(new Set());
  });

  it('count nothing before the rule is in force', () => {
    const s = game([room('off', 'office', 1, 0, 6, pcs(2))], { grace: { servers: 10_000 } });
    expect(unservedPcs(s).size).toBe(0);
  });

  it('make an unserved PC work like an electric typewriter', () => {
    const s = game([room('off', 'office', 1, 0, 6, pcs(1)), room('lib', 'library', 1, 8, 4, racks(1))]);
    const worker = { ...sensibleBot(createInitialState(1)).employees[0]!, id: 'w', role: 'sales' as const, desk: s.rooms[0]!.furniture[0]!.id, skill: 50, trainingUntil: null, away: null, department: null };
    const withPeople = { ...s, employees: [worker] };
    const desked = employeesWithDesk(withPeople);
    const bare = effectiveSkill(withPeople, worker, desked);
    const wired = draw(withPeople, [pc(s, 'off'), rack(s, 'lib')]);
    const served = effectiveSkill(wired, worker, employeesWithDesk(wired));
    expect(served).toBeGreaterThan(bare);
  });

  it('plan a line from each PC to every rack in reach, one cable for the PC, and none once it is drawn', () => {
    const s = game([room('off', 'office', 1, 0, 6, pcs(1)), room('lib', 'library', 1, 8, 4, racks(2))]);
    const plan = cablePlan(s);
    expect(plan.needs.filter((x) => x.kind === 'pc')).toHaveLength(2);
    expect(cableDebt(s).count).toBe(1);
    expect(cableDebt(draw(s, [pc(s, 'off'), rack(s, 'lib', 1)])).count).toBe(0);
    expect(cableDebt({ ...s, grace: { servers: s.day + 5 } }).count).toBe(0);
  });

  it('send a PC out of reach to a switch board, and count it as short with no board', () => {
    const s = game([room('off', 'office', 1, 0, 6, pcs(1)), room('lib', 'library', 1, 30, 4, racks(1))]);
    expect(cablePlan(s).far).toEqual([{ unit: pc(s, 'off'), owner: 'servers:1' }]);
    expect(cableDebt(s).short.get('servers:1')).toBe(1);
    expect(cableCheck(s, pc(s, 'off'), rack(s, 'lib'))).toEqual({ ok: false, error: expect.stringMatching(/^This PC is \d+ tiles from this server\. A cable reaches 15\. /) });
    expect(cableCheck(s, pc(s, 'off'), 'mcr:x')).toMatchObject({ ok: false });
  });

  it('draw the PCs over the racks, 15 to each, when every cable is drawn', () => {
    const s = withEveryCable(game([room('off', 'office', 1, 0, 6, pcs(20)), room('lib', 'library', 1, 8, 4, racks(2))]));
    expect(unservedPcs(s).size).toBe(0);
    const first = s.rooms[0]!.furniture.filter((f) => s.wires!.some((w) => w.from === `pc:${f.id}` && w.to === rack(s, 'lib', 0)));
    expect(first).toHaveLength(SERVERS.pcsPerRack);
  });

  it('count a rack drawn to master control for the streaming service, and one that is not only before the rule', () => {
    const lib = room('lib', 'library', 1, 8, 4, racks(2));
    const mcr = room('mcr', 'masterControl', 1, 20, 3, [item('mcrDesk'), item('monitorWall')]);
    let s = game([lib, mcr]);
    expect(streamingRacks(s)).toHaveLength(0);
    expect(streamingCapacity(s)).toBe(0);
    s = draw(s, [rack(s, 'lib'), 'mcr:mcr']);
    expect(streamingRacks(s)).toHaveLength(1);
    expect(channelServers(s)).toBe(1);
    expect(streamingRacks({ ...s, techs: [] })).toHaveLength(2);
  });

  it('plan the feed of the racks to master control, as many as there are channels', () => {
    const s = sensibleBot(createInitialState(1));
    expect(licensedChannels(s).length).toBeGreaterThan(0);
    const lib = room('lib', 'library', 1, 8, 4, racks(2));
    const plus = { ...s, rooms: [...s.rooms, lib], techs: [...s.techs, 'personalComputer' as const] };
    const feeds = cablePlan(plus).needs.filter((x) => x.from.startsWith('server:'));
    expect(feeds).toHaveLength(2);
    expect(feeds.filter((x) => x.kind === 'feed')).toHaveLength(Math.min(licensedChannels(plus).length, 2));
    expect(cableCheck(plus, rack(plus, 'lib'), 'antenna')).toMatchObject({ ok: false });
  });

  it('take a channel off the air when it has no server, the one started last first', () => {
    const base = unlockAll(sensibleBot(createInitialState(1)));
    const channel = licensedChannels(base)[0]!;
    const before = masterControlProblem(base, channel);
    const ready = { ...base, techs: [...base.techs, 'personalComputer' as const] };
    expect(before).toBeNull();
    expect(masterControlProblem(ready, channel)).toBe(SERVER_PROBLEM);
    const lib = room('lib', 'library', 1, 60, 4, racks(1));
    const served = withEveryCable({ ...ready, rooms: [...ready.rooms, lib] });
    expect(masterControlProblem(served, channel)).toBeNull();
    expect(cables(served, () => true).some((c) => c.to === 'mcr' && c.from === 'lib')).toBe(true);
    expect(masterControlProblem({ ...ready, grace: { servers: ready.day + 5 } }, channel)).toBe(before);
  });
});
