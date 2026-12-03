// What to do about the rooms (0.24.0, #515): the Office window's list of
// recommendations. It reads the state and nothing else: for each room people
// work in, the bin or comfort it lacks (see `bareness`), a piece that helps
// the people who sit there (a skill boost for their job that the room has
// not got yet), and the teams that sit apart (see `apartPeople`).

import { BARE, TOGETHER } from '../config/balance';
import { furnitureSpec, furnitureTypes, type FurnitureType } from '../config/office';
import { roomBoost } from './boosts';
import { employeesWithDesk, findFreeSpot, type Desks } from './office';
import { apartPeople, splitTeams } from './seating';
import { furniturePrice, purchaseTier, saleBlocker } from './tech';
import { TEAMS } from './teams';
import type { Employee, GameState, Id, RentedRoom, TeamId } from './state';
import { bareCost, bareness, comfortOf, isBin, workplaces } from './upkeep';

export interface Advice {
  kind: 'bin' | 'comfort' | 'skill' | 'team';
  /** The room to open: for a split team, the one most of it sits in. */
  roomId: string;
  roomName: string;
  /** What to do, in a sentence. */
  text: string;
  /** What it gives: “+4 morale for 6 people”. */
  gives: string;
  /** The piece to buy, and what it costs (0 for a team). */
  piece: FurnitureType | null;
  /** How many of the piece. */
  count: number;
  price: number;
  /** There is no free spot for the piece in the room. */
  noSpot: boolean;
  /** For sorting: the worst first. */
  weight: number;
}

export interface RoomAdvice {
  rows: Advice[];
  /** What a room is called in the list of rooms: “Dreadful” when it lacks all three, “Bare” when it lacks some. */
  tags: Map<Id, 'Bare' | 'Dreadful'>;
  /** The teams that sit apart. */
  split: { team: TeamId; name: string; rooms: string[] }[];
}

const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
const euro = (n: number) => `€${n.toLocaleString('en-GB')}`;

/** The cheapest piece for sale that may stand in the room and does what `match` asks. A locked or retired piece is never named. */
function cheapest(state: GameState, room: RentedRoom, match: (type: FurnitureType) => boolean): FurnitureType | null {
  const options = furnitureTypes().filter((t) => furnitureSpec(t).rooms.includes(room.type!) && saleBlocker(state, t) === null && match(t));
  return options.sort((a, b) => furniturePrice(a, purchaseTier(state, a)) / Math.max(1, comfortOf(a)) - furniturePrice(b, purchaseTier(state, b)) / Math.max(1, comfortOf(b)))[0] ?? null;
}

/** Everyone by the rooms they work in. */
function staffByRoom(state: GameState, desked: Desks): Map<RentedRoom, Employee[]> {
  const byRoom = new Map<RentedRoom, Employee[]>();
  for (const e of state.employees) for (const room of workplaces(state, e, desked)) byRoom.set(room, [...(byRoom.get(room) ?? []), e]);
  return byRoom;
}

export function roomAdvice(state: GameState, desked: Desks = employeesWithDesk(state)): RoomAdvice {
  const rows: Advice[] = [];
  const tags = new Map<Id, 'Bare' | 'Dreadful'>();
  const bareToo = state.employees.length >= BARE.from;
  for (const [room, staff] of staffByRoom(state, desked)) {
    if (room.type === null) continue;
    const row = (kind: Advice['kind'], piece: FurnitureType, count: number, gain: number, worth: number, helps = staff.length): Advice => {
      const price = count * furniturePrice(piece, purchaseTier(state, piece));
      const what = count > 1 ? `${count} × ${furnitureSpec(piece).name.toLowerCase()}` : furnitureSpec(piece).name.toLowerCase();
      return {
        kind,
        roomId: room.roomId,
        roomName: room.name,
        text: `Put ${count > 1 ? what : `a ${what}`} in ${room.name} (${euro(price)}).`,
        gives: kind === 'skill' ? `${furnitureSpec(piece).note ?? 'Helps'} for ${people(helps)}` : `+${gain} morale for ${people(helps)}`,
        piece,
        count,
        price,
        noSpot: findFreeSpot(state, room, piece) === null,
        weight: worth * helps,
      };
    };

    if (bareToo) {
      const lacks = bareness(room);
      const cost = bareCost(room);
      if (cost > 0) tags.set(room.roomId, lacks.comfort >= BARE.comfort && lacks.bin ? 'Dreadful' : 'Bare');
      const bin = lacks.bin ? cheapest(state, room, isBin) : null;
      if (bin) rows.push(row('bin', bin, 1, BARE.perMissing, BARE.perMissing));
      const plant = lacks.comfort > 0 ? cheapest(state, room, (t) => comfortOf(t) > 0) : null;
      if (plant) {
        const count = Math.ceil(lacks.comfort / comfortOf(plant));
        rows.push(row('comfort', plant, count, BARE.perMissing * Math.min(lacks.comfort, count * comfortOf(plant)), BARE.perMissing * Math.min(lacks.comfort, count * comfortOf(plant))));
      }
    }

    // A piece for the job of someone who sits here, if the room has none for it yet.
    const roles = new Set(staff.filter((e) => e.role !== 'host').map((e) => e.role));
    const done = new Set<FurnitureType>();
    for (const role of roles) {
      if (roomBoost(room, 'skill', (b) => b.role === role)) continue;
      const piece = cheapest(state, room, (t) => (furnitureSpec(t).boosts ?? []).some((b) => b.kind === 'skill' && b.role === role));
      if (!piece || done.has(piece)) continue;
      done.add(piece);
      const boost = furnitureSpec(piece).boosts!.find((b) => b.kind === 'skill' && b.role === role)!;
      rows.push(row('skill', piece, 1, 0, boost.kind === 'skill' ? boost.amount : 0, staff.filter((e) => e.role === role).length));
    }
  }

  const apart = apartPeople(state, desked);
  const split = splitTeams(state, desked).map(({ team, rooms }) => ({
    team,
    name: TEAMS[team].name,
    rooms: rooms.map((r) => state.rooms.find((x) => x.roomId === r.roomId)?.name ?? r.roomId),
    first: rooms[0]!.roomId,
    apart: rooms.flatMap((r) => r.people).filter((p) => apart.has(p.id)).length,
  }));
  for (const t of split) {
    rows.push({
      kind: 'team',
      roomId: t.first,
      roomName: t.rooms[0]!,
      text: `${t.name} sits in ${t.rooms.length} rooms: ${t.rooms.join(', ')}.`,
      gives: `+${TOGETHER.penalty} morale for ${people(t.apart)}`,
      piece: null,
      count: 0,
      price: 0,
      noSpot: false,
      weight: TOGETHER.penalty * t.apart,
    });
  }
  rows.sort((a, b) => b.weight - a.weight || a.roomName.localeCompare(b.roomName));
  return { rows, tags, split: split.map(({ team, name, rooms }) => ({ team, name, rooms })) };
}
