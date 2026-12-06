// The way out to the antenna (0.16.0): the control rooms of the TV studios, the
// master control room every channel goes out from, the
// technicians who work their desks, and the cables between them, which the player draws (0.24.0, #516).

import { CONTROL_ROOM, MASTER_CONTROL } from '../config/balance';
import { getGenre } from '../config/genres';
import type { RoomType } from '../config/office';
import { RECEPTION, STUDIO_REQUIREMENTS } from '../config/office';
import { onAirIds } from './deals';
import { borrowedDesks, controlRoomOf, findRoom, inGrace, inOrder, isFurnished, isTvStudio, tvControlRooms } from './office';
import { ownsTech } from './tech';
import type { Channel, GameState, Id, RentedRoom } from './state';
import { notWorking } from './teams';
import { weatherPairs } from './weather';

// --- The master control room ---

/** The player's channels that have a license, in the order they were started. */
export const licensedChannels = (state: GameState): Channel[] => state.channels.filter((c) => state.licenses.some((l) => l.channelId === c.id));

/** Whether the company has a channel on a license, which goes out through a master control room. */
export const needsMasterControl = (state: GameState) => licensedChannels(state).length > 0;

/** Whether a channel is one that goes out through the master control room: every channel with a license. */
export const throughMasterControl = (state: GameState, channel: Channel): boolean => licensedChannels(state).some((c) => c.id === channel.id);

/** The master control room that has all it needs, the first in the order of the building; one serves every channel. Every channel goes out through it. */
export const masterControlRoom = (state: GameState): RentedRoom | undefined => inOrder(state.rooms).find((r) => r.type === 'masterControl' && isFurnished(r));

// --- The technicians at the desks ---

/** A desk a technician has to work: the master control desk, or the control room of a TV studio that has shows on the schedule. */
export interface CrewPost {
  /** `mcr`, or the id of the TV studio. */
  key: 'mcr' | string;
  /** The room the desks are in. */
  roomId: string;
}

/** The ids of the studios that have a show on the schedule of one of the player's channels. */
function studiosInUse(state: GameState): Set<string> {
  const scheduled = onAirIds(state);
  return new Set(state.shows.filter((s) => scheduled.has(s.id) && s.studioId && getGenre(s.genre).kind === 'produced').map((s) => s.studioId!));
}

/** Whether a control room has the control desk and the audio mixer. */
const hasControlKit = (room: RentedRoom) => room.furniture.some((f) => f.type === 'controlDesk') && room.furniture.some((f) => f.type === 'audioMixer');

/**
 * The desks that need a technician today, the most needed first: the master
 * control desk while a channel goes out through it, then the control
 * rooms of the TV studios that have shows on the schedule, in the order of the building.
 */
export function crewPosts(state: GameState): CrewPost[] {
  const posts: CrewPost[] = [];
  const mcr = masterControlRoom(state);
  if (mcr && needsMasterControl(state)) posts.push({ key: 'mcr', roomId: mcr.roomId });
  const inUse = studiosInUse(state);
  for (const [studioId, control] of tvControlRooms(state)) {
    if (inUse.has(studioId) && hasControlKit(control)) posts.push({ key: studioId, roomId: control.roomId });
  }
  return posts;
}

/** The technicians at work today, the longest hired first: those on strike are not. */
const technicians = (state: GameState) => state.employees.filter((e) => e.role === 'technician' && !notWorking(state, e)).sort((a, b) => a.hiredOn - b.hiredOn || a.id.localeCompare(b.id));

/** Shares of a technician's day each post takes, by its key. */
const shareOf = (post: CrewPost) => (post.key === 'mcr' ? MASTER_CONTROL.crew : CONTROL_ROOM.crew);

/**
 * Who works which desk today, by the key of the post, and how much of the
 * technicians' day that takes, from 0 (none) to 1 (all of it). Each
 * technician takes posts in turn until their day is full; a post nobody can
 * take is left without anyone, and the rest of their day goes to repairs.
 */
export function crewing(state: GameState): { posts: Map<string, Id>; used: number } {
  const crew = technicians(state);
  const posts = new Map<string, Id>();
  if (crew.length === 0) return { posts, used: 0 };
  let n = 0;
  let left = 1;
  let used = 0;
  for (const post of crewPosts(state)) {
    const share = shareOf(post);
    if (left < share - 1e-9) {
      n += 1;
      left = 1;
    }
    if (n >= crew.length) break;
    posts.set(post.key, crew[n]!.id);
    left -= share;
    used += share;
  }
  return { posts, used: used / crew.length };
}

/** Whether a technician works the control room of a TV studio today. */
export const isManned = (state: GameState, studioId: string) => crewing(state).posts.has(studioId);

/** What a channel is told when master control has no cable to the antenna (0.24.0, #516). */
export const ANTENNA_CABLE_PROBLEM = 'Master control isn’t connected to the antenna: draw the cable in Cables';

/** Why a channel that goes out through the master control room can't, or null if it can (or needs none). */
export function masterControlProblem(state: GameState, channel: Channel): string | null {
  if (!throughMasterControl(state, channel) || inGrace(state, 'masterControl')) return null;
  const mcr = masterControlRoom(state);
  if (!mcr) return 'No master control room: every channel goes out through one';
  if (!crewing(state).posts.has('mcr')) return 'Nobody works the master control room: hire a technician';
  if (!isDrawn(state, `mcr:${mcr.roomId}`, 'antenna')) return ANTENNA_CABLE_PROBLEM;
  return null;
}

// --- The company itself ---

/** What the company still lacks before anything can go on the air (0.16.0): a CEO's office with its desk, and a reception desk. */
export function headquartersMissing(state: GameState): ('ceoOffice' | 'receptionDesk')[] {
  const missing: ('ceoOffice' | 'receptionDesk')[] = [];
  if (!state.rooms.some((r) => r.type === 'ceoOffice' && isFurnished(r))) missing.push('ceoOffice');
  if (!findRoom(state, RECEPTION.id)?.furniture.some((f) => f.type === 'receptionDesk')) missing.push('receptionDesk');
  return missing;
}

/** Why the company as a whole can't broadcast, or null if it can. */
export function headquartersProblem(state: GameState): string | null {
  if (inGrace(state, 'headquarters')) return null;
  const missing = headquartersMissing(state);
  if (missing.length === 2) return 'No CEO’s office and no reception desk';
  if (missing[0] === 'ceoOffice') return 'No CEO’s office with its desk';
  if (missing[0] === 'receptionDesk') return 'No reception desk';
  return null;
}

// --- The cables ---

/** Where a cable goes: the master control room, or the roof. */
export type CableEnd = 'mcr' | 'antenna' | 'dish';

/**
 * One cable of the building that the player has drawn all the way. `live` while what goes through it is on the air,
 * `idle` while nothing does, and `cut` where it should carry a channel that can't go out because of what is missing at
 * the other end.
 */
export interface Cable {
  /** The room it starts in: a studio, or for a TV studio its control room; or the master control room. */
  from: string;
  to: CableEnd;
  status: 'live' | 'idle' | 'cut';
}

/** The kinds of room that send a signal: every studio, and the control rooms of the TV studios. */
const SENDING: readonly RoomType[] = ['radioStudio', 'radioTalkStudio'];

/** The master control room the cables go to: the one that serves (see `masterControlRoom`), or else the first there is. */
const cableMcr = (state: GameState): RentedRoom | undefined => masterControlRoom(state) ?? inOrder(state.rooms).find((r) => r.type === 'masterControl');

/** Whether the player has drawn a cable between two points. */
export const isDrawn = (state: GameState, from: string, to: string) => (state.wires ?? []).some((w) => w.from === from && w.to === to);

/** What a point of the cable drawing is. */
export type ChainKind = 'camera' | 'mic' | 'video' | 'audio' | 'studio' | 'mcr' | 'antenna' | 'dish';

/** One point of the cable drawing: a source or a unit, in its room (`room` is null on the roof). */
export interface ChainPoint {
  id: string;
  kind: ChainKind;
  room: string | null;
  floor: number | null;
  /** The unit is not there: the line still ends here, but at nothing. */
  missing: boolean;
}

/**
 * A line the building needs (0.24.0, #516). `owner` is the studio it belongs to (null for the lines of the roof: master
 * control to the antenna and the dish). A `camera` line counts towards the cameras the studio needs (a `mic` line towards its ceiling microphones, #625), an `extra` line is
 * the camera of its weather studio, and a `dish` line stops nothing if it is missing.
 */
export interface CableNeed {
  from: string;
  to: string;
  owner: string | null;
  kind: 'line' | 'camera' | 'mic' | 'extra' | 'dish';
}

/**
 * The points of the cable drawing and the lines they need (0.22.0, #371; drawn by hand since 0.24.0, #516): a camera
 * to the video mixer of its control room, the video mixer and the audio mixer to the master control desk, and that to
 * the antenna and the dish. A radio studio is one point with its mixing desk (or goes through the audio mixer it
 * borrows next door). A weather studio's camera goes to the video mixer of the TV news studio it serves. Without a
 * master control room the mixers have nothing to be drawn to yet. One function decides which lines are allowed: the
 * drawing, the commands, the button, the test players and the migration all go by it.
 */
export function cablePlan(state: GameState): { points: ChainPoint[]; needs: CableNeed[] } {
  const rooms: ChainPoint[] = [];
  const needs: CableNeed[] = [];
  const mcr = cableMcr(state);
  const mcrId = mcr ? `mcr:${mcr.roomId}` : null;
  const controls = tvControlRooms(state);
  const borrowed = borrowedDesks(state);
  const pairs = weatherPairs(state);
  const point = (id: string, kind: ChainKind, room: RentedRoom | undefined, missing = false) => {
    rooms.push({ id, kind, room: room?.roomId ?? null, floor: room?.floor ?? null, missing });
    return id;
  };
  for (const room of inOrder(state.rooms)) {
    if (isTvStudio(room.type)) {
      const control = controls.get(room.roomId);
      if (!control) continue;
      const has = (type: string) => control.furniture.some((f) => f.type === type);
      const video = point(`video:${control.roomId}`, 'video', control, !has('controlDesk'));
      const audio = point(`audio:${control.roomId}`, 'audio', control, !has('audioMixer'));
      if (mcrId) needs.push({ from: video, to: mcrId, owner: room.roomId, kind: 'line' }, { from: audio, to: mcrId, owner: room.roomId, kind: 'line' });
      for (const camera of room.furniture.filter((f) => f.type === 'camera')) {
        needs.push({ from: point(`camera:${camera.id}`, 'camera', room), to: video, owner: room.roomId, kind: 'camera' });
      }
      for (const mic of room.furniture.filter((f) => f.type === 'ceilingMic')) {
        needs.push({ from: point(`mic:${mic.id}`, 'mic', room), to: audio, owner: room.roomId, kind: 'mic' });
      }
      const weather = pairs.get(room.roomId);
      if (weather) {
        for (const camera of weather.furniture.filter((f) => f.type === 'camera')) {
          needs.push({ from: point(`camera:${camera.id}`, 'camera', weather), to: video, owner: room.roomId, kind: 'extra' });
        }
      }
    } else if (room.type && SENDING.includes(room.type)) {
      const lent = borrowed.get(room.roomId);
      const studio = point(`studio:${room.roomId}`, 'studio', room, !lent && !room.furniture.some((f) => f.type === 'mixingDesk'));
      if (lent) {
        const audio = point(`audio:${lent.item.id}`, 'audio', state.rooms.find((r) => r.roomId === lent.roomId));
        needs.push({ from: studio, to: audio, owner: room.roomId, kind: 'line' });
        if (mcrId) needs.push({ from: audio, to: mcrId, owner: room.roomId, kind: 'line' });
      } else if (mcrId) {
        needs.push({ from: studio, to: mcrId, owner: room.roomId, kind: 'line' });
      }
    }
  }
  if (rooms.length === 0 && !mcr) return { points: [], needs: [] };
  const points: ChainPoint[] = [];
  if (mcr && mcrId) points.push({ id: mcrId, kind: 'mcr', room: mcr.roomId, floor: mcr.floor, missing: !mcr.furniture.some((f) => f.type === 'mcrDesk') });
  points.push({ id: 'antenna', kind: 'antenna', room: null, floor: null, missing: false });
  if (mcrId) {
    needs.push({ from: mcrId, to: 'antenna', owner: null, kind: 'line' });
    if (ownsTech(state, 'satelliteUplink')) {
      points.push({ id: 'dish', kind: 'dish', room: null, floor: null, missing: false });
      needs.push({ from: mcrId, to: 'dish', owner: null, kind: 'dish' });
    }
  }
  return { points: [...points, ...rooms], needs };
}

/**
 * How many of a piece a TV studio has to have wired: the number its kind asks for, or all it has if there are fewer. The
 * ceiling microphones wait while a game from before them is given time to fit them (0.25.0, #625).
 */
function toWire(state: GameState, room: RentedRoom, type: 'camera' | 'ceilingMic'): number {
  if (type === 'ceilingMic' && inGrace(state, 'ceilingMics')) return 0;
  const have = room.furniture.filter((f) => f.type === type).length;
  return Math.min(have, (room.type ? STUDIO_REQUIREMENTS[room.type]?.[type] : undefined) ?? 0);
}

/**
 * The lines still to draw (0.24.0, #516): the lines missing that stop something, as keys `from>to`, and how many cables
 * that is. A camera counts only while its studio has fewer cameras wired than it needs; the weather studio's camera and
 * the dish never count.
 */
export function cableDebt(state: GameState, needs: readonly CableNeed[] = cablePlan(state).needs): { due: Set<string>; count: number; short: Map<string, number> } {
  const due = new Set<string>();
  /** The cameras and microphones still to wire, by studio (0.25.0, #630: the tabs of the Cables window count them). */
  const short = new Map<string, number>();
  let count = 0;
  const wired = new Map<string, number>();
  const wiredMics = new Map<string, number>();
  for (const need of needs) {
    const drawn = isDrawn(state, need.from, need.to);
    if (need.kind === 'line' && !drawn) {
      due.add(`${need.from}>${need.to}`);
      count += 1;
    } else if (need.kind === 'camera' && drawn) {
      wired.set(need.owner!, (wired.get(need.owner!) ?? 0) + 1);
    } else if (need.kind === 'mic' && drawn) {
      wiredMics.set(need.owner!, (wiredMics.get(need.owner!) ?? 0) + 1);
    }
  }
  for (const room of state.rooms) {
    if (!isTvStudio(room.type)) continue;
    for (const [kind, type, drawnCount] of [['camera', 'camera', wired], ['mic', 'ceilingMic', wiredMics]] as const) {
      const missing = toWire(state, room, type) - (drawnCount.get(room.roomId) ?? 0);
      if (missing <= 0) continue;
      count += missing;
      short.set(room.roomId, (short.get(room.roomId) ?? 0) + missing);
      for (const need of needs) if (need.kind === kind && need.owner === room.roomId && !isDrawn(state, need.from, need.to)) due.add(`${need.from}>${need.to}`);
    }
  }
  return { due, count, short };
}

/** How many cables the player still has to draw. */
export const cablesToDraw = (state: GameState): number => cableDebt(state).count;

/** Whether the lines a studio needs to reach master control are drawn (a game with no master control room has nothing to draw to). */
export function studioConnected(state: GameState, room: RentedRoom): boolean {
  const mcr = cableMcr(state);
  if (!mcr) return true;
  const mcrId = `mcr:${mcr.roomId}`;
  if (isTvStudio(room.type)) {
    const control = controlRoomOf(state, room.roomId);
    if (!control) return true;
    if (!isDrawn(state, `video:${control.roomId}`, mcrId) || !isDrawn(state, `audio:${control.roomId}`, mcrId)) return false;
    const cameras = room.furniture.filter((f) => f.type === 'camera' && isDrawn(state, `camera:${f.id}`, `video:${control.roomId}`)).length;
    const mics = room.furniture.filter((f) => f.type === 'ceilingMic' && isDrawn(state, `mic:${f.id}`, `audio:${control.roomId}`)).length;
    return cameras >= toWire(state, room, 'camera') && mics >= toWire(state, room, 'ceilingMic');
  }
  if (!room.type || !SENDING.includes(room.type)) return true;
  const lent = borrowedDesks(state).get(room.roomId);
  if (!lent) return isDrawn(state, `studio:${room.roomId}`, mcrId);
  return isDrawn(state, `studio:${room.roomId}`, `audio:${lent.item.id}`) && isDrawn(state, `audio:${lent.item.id}`, mcrId);
}

/**
 * Whether a line may be drawn, and which way round it goes (0.24.0, #516): you may drag it from either end. A line that
 * is not allowed comes back with a short reason.
 */
export function cableCheck(state: GameState, a: string, b: string): { ok: true; from: string; to: string } | { ok: false; error: string } {
  const { points, needs } = cablePlan(state);
  const first = points.find((p) => p.id === a);
  const second = points.find((p) => p.id === b);
  if (!first || !second) return { ok: false, error: 'That is not there any more.' };
  if (a === b) return { ok: false, error: 'A cable needs two ends.' };
  const match = needs.find((n) => (n.from === a && n.to === b) || (n.from === b && n.to === a));
  if (match) return { ok: true, from: match.from, to: match.to };
  // Why not: look at the end the line would start from.
  const [source, target] = (['antenna', 'dish'] as ChainKind[]).includes(first.kind) ? [second, first] : [first, second];
  switch (source.kind) {
    case 'camera':
      return { ok: false, error: target.kind === 'video' ? 'This camera belongs to the control room next door.' : 'A camera goes to the video mixer of its control room.' };
    case 'mic':
      return { ok: false, error: 'A microphone goes to the audio mixer of its control room.' };
    case 'video':
    case 'audio':
      if (!points.some((p) => p.kind === 'mcr')) return { ok: false, error: 'Build a master control room first: the mixers go to it.' };
      return { ok: false, error: source.kind === 'audio' && target.kind === 'studio' ? 'A radio studio goes to the audio mixer it borrows.' : 'A mixer goes to master control.' };
    case 'studio':
      return { ok: false, error: needs.some((n) => n.from === source.id && n.to.startsWith('audio:')) ? 'This studio goes through the audio mixer it borrows next door.' : 'A radio studio goes to master control.' };
    case 'mcr':
      return { ok: false, error: target.kind === 'dish' ? 'The dish comes with the satellite uplink.' : 'Master control goes up to the antenna.' };
    default:
      return { ok: false, error: 'Cables go from the equipment up to the antenna.' };
  }
}

/** Draws every line a studio needs, up to master control, and returns how many it drew (0.24.0, #516). */
export function wireStudio(state: GameState, studioId: string): number {
  let drawn = 0;
  for (const need of cablePlan(state).needs) {
    if (need.owner !== studioId || isDrawn(state, need.from, need.to)) continue;
    state.wires.push({ from: need.from, to: need.to });
    drawn += 1;
  }
  return drawn;
}

/** Draws every line the building needs: for the test players, the fixtures and the migration of older games. */
export function wireAll(state: GameState): void {
  state.wires ??= [];
  for (const need of cablePlan(state).needs) if (!isDrawn(state, need.from, need.to)) state.wires.push({ from: need.from, to: need.to });
}

/** The company with every line drawn, for the test players and the fixtures: the same state if nothing is left to draw. */
export function withEveryCable(state: GameState): GameState {
  const missing = cablePlan(state).needs.filter((n) => !isDrawn(state, n.from, n.to));
  return missing.length === 0 ? state : { ...state, wires: [...(state.wires ?? []), ...missing.map((n) => ({ from: n.from, to: n.to }))] };
}

/** Takes away the lines to what is gone or no longer goes there: a piece sold, a room changed or released, a control room paired another way. */
export function pruneWires(state: GameState): void {
  if (!state.wires || state.wires.length === 0) return;
  const allowed = new Set(cablePlan(state).needs.map((n) => `${n.from}>${n.to}`));
  const seen = new Set<string>();
  state.wires = state.wires.filter((w) => {
    const key = `${w.from}>${w.to}`;
    if (!allowed.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** What every sending room carries, by the id of the studio (null: the roof, where all of it goes). */
function statusOfStudios(state: GameState, onAir: (channel: Channel) => boolean): (owner: string | null) => Cable['status'] {
  const channelOf = new Map<Id, Channel[]>();
  for (const channel of state.channels) {
    for (const id of channel.schedule) if (id) channelOf.set(id, [...(channelOf.get(id) ?? []), channel]);
  }
  const statusOf = (channels: Channel[]): Cable['status'] => (channels.length === 0 ? 'idle' : channels.some(onAir) ? 'live' : 'cut');
  const fed = (studioId: string) => [...new Set(state.shows.filter((s) => s.studioId === studioId).flatMap((s) => channelOf.get(s.id) ?? []))];
  return (owner) => statusOf(owner === null ? state.channels.filter((c) => c.schedule.some(Boolean)) : fed(owner));
}

/**
 * The cables the building has that are drawn all the way (0.16.0, by hand since 0.24.0): from every studio (for a TV
 * studio, from its control room) to the master control room, and from there to the antenna, and to the dish once the
 * satellite uplink is researched. A studio whose lines are not all drawn has no cable here, so the office shows what is
 * really connected. `onAir` says which channels go out, by id; the studios that make a show for one of them carry it.
 */
export function cables(state: GameState, onAir: (channel: Channel) => boolean): Cable[] {
  const mcr = cableMcr(state);
  if (!mcr) return [];
  const status = statusOfStudios(state, onAir);
  const controls = tvControlRooms(state);
  const out: Cable[] = [];
  for (const room of inOrder(state.rooms)) {
    const tv = isTvStudio(room.type);
    if (!tv && !(room.type && SENDING.includes(room.type))) continue;
    const from = tv ? controls.get(room.roomId)?.roomId : room.roomId;
    if (!from || !studioConnected(state, room)) continue;
    out.push({ from, to: 'mcr', status: status(room.roomId) });
  }
  if (isDrawn(state, `mcr:${mcr.roomId}`, 'antenna')) out.push({ from: mcr.roomId, to: 'antenna', status: status(null) });
  if (ownsTech(state, 'satelliteUplink') && isDrawn(state, `mcr:${mcr.roomId}`, 'dish')) out.push({ from: mcr.roomId, to: 'dish', status: status(null) });
  return out;
}

// --- The chain of the cables (0.22.0, #371) ---

/** One line of the drawing, from a source towards the antenna, in the colour of the room's cable. */
export interface ChainLink {
  from: string;
  to: string;
  status: Cable['status'];
  /** The studio the line belongs to (null: master control to the roof). */
  owner: string | null;
  /** The player has drawn it. */
  drawn: boolean;
  /** It is not drawn and it stops something: the drawing marks both ends. */
  due: boolean;
  /** Nothing stops without it: an extra camera, the camera of a weather studio, or the dish. */
  optional: boolean;
}

/**
 * The cables as a chain, for the drawing in the Cables window: the points, and every line they need, drawn or not. A
 * line takes the colour of the cable of its room in `cables()`, so the drawing and the list never disagree.
 */
export function cableChain(state: GameState, onAir: (channel: Channel) => boolean): { points: ChainPoint[]; links: ChainLink[] } {
  const { points, needs } = cablePlan(state);
  if (points.length === 0) return { points, links: [] };
  const status = statusOfStudios(state, onAir);
  const { due } = cableDebt(state, needs);
  const links = needs.map((n): ChainLink => ({
    from: n.from,
    to: n.to,
    status: status(n.owner),
    owner: n.owner,
    drawn: isDrawn(state, n.from, n.to),
    due: due.has(`${n.from}>${n.to}`),
    optional: n.kind === 'extra' || n.kind === 'dish',
  }));
  return { points, links };
}
