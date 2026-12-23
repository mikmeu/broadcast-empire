// The way out to the antenna (0.16.0): the control rooms of the TV studios, the
// master control room every channel goes out from, the
// technicians who work their desks, and the cables between them, which the player draws (0.24.0, #516).

import { CONTROL_ROOM, MASTER_CONTROL, SERVERS, SWITCH_BOARD } from '../config/balance';
import { getGenre } from '../config/genres';
import type { RoomType } from '../config/office';
import { RECEPTION, STUDIO_REQUIREMENTS } from '../config/office';
import { onAirIds } from './deals';
import { boardWorks, borrowedDesks, cableDistance, controlRoomOf, findRoom, inGrace, inOrder, inReach, isBroken, isFurnished, isTvStudio, switchBoards, tvControlRooms } from './office';
import { channelServers, pcList, rackList, serversRequired, type Placed } from './servers';
import { ownsTech } from './tech';
import type { Channel, Furniture, GameState, Id, RentedRoom } from './state';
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

/** What a channel is told when it has no server (0.25.0, #634). */
export const SERVER_PROBLEM = 'No server for this channel: put a server rack in a library and draw it to master control in Cables';

/** Why a channel that goes out through the master control room can't, or null if it can (or needs none). */
export function masterControlProblem(state: GameState, channel: Channel): string | null {
  if (!throughMasterControl(state, channel) || inGrace(state, 'masterControl')) return null;
  const mcr = masterControlRoom(state);
  if (!mcr) return 'No master control room: every channel goes out through one';
  if (!crewing(state).posts.has('mcr')) return 'Nobody works the master control room: hire a technician';
  if (!isDrawn(state, `mcr:${mcr.roomId}`, 'antenna')) return ANTENNA_CABLE_PROBLEM;
  // From the PC era each channel needs a server (0.25.0, #634): the channel started last loses its server first.
  if (serversRequired(state) && licensedChannels(state).findIndex((c) => c.id === channel.id) >= channelServers(state)) return SERVER_PROBLEM;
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
  /** The room it starts in: a studio, or for a TV studio its control room; a switch room; or the master control room. */
  from: string;
  /** `board` is a switch board (0.25.0, #631); `security` is a line of the security cameras (#633), and `server` one of the PCs and racks (#634), to the room or the board in `toRoom`. */
  to: CableEnd | 'board' | 'security' | 'server';
  toRoom?: string;
  status: 'live' | 'idle' | 'cut';
}

/** The kinds of room that send a signal: every studio, and the control rooms of the TV studios. */
const SENDING: readonly RoomType[] = ['radioStudio', 'radioTalkStudio'];

/** The master control room the cables go to: the one that serves (see `masterControlRoom`), or else the first there is. */
const cableMcr = (state: GameState): RentedRoom | undefined => masterControlRoom(state) ?? inOrder(state.rooms).find((r) => r.type === 'masterControl');

/** Whether the player has drawn a cable between two points. */
export const isDrawn = (state: GameState, from: string, to: string) => (state.wires ?? []).some((w) => w.from === from && w.to === to);

/** What a point of the cable drawing is. */
export type ChainKind = 'camera' | 'mic' | 'video' | 'audio' | 'studio' | 'board' | 'seccam' | 'security' | 'server' | 'pc' | 'mcr' | 'antenna' | 'dish';

/** A security camera or a dome camera: the pieces that are wired to the security room (0.25.0, #633). */
const isSecurityCamera = (f: Furniture) => f.type === 'securityCamera' || f.type === 'domeCamera';

/** The security room the cameras go to: the first that has all it needs, in the order of the building (0.25.0, #633). */
const cableSecurity = (state: GameState): RentedRoom | undefined => inOrder(state.rooms).find((r) => r.type === 'securityRoom' && isFurnished(r));

/** One point of the cable drawing: a source or a unit, in its room (`room` is null on the roof). */
export interface ChainPoint {
  id: string;
  kind: ChainKind;
  room: string | null;
  floor: number | null;
  /** The unit is not there: the line still ends here, but at nothing. */
  missing: boolean;
  /** A switch board or a server rack that has broken down: it carries nothing until it is repaired (0.25.0, #632, #634). */
  broken?: boolean;
}

/**
 * A line the building needs (0.24.0, #516). `owner` is the studio it belongs to (null for the lines of the roof: master
 * control to the antenna and the dish). A `camera` line counts towards the cameras the studio needs (a `mic` line towards its ceiling microphones, #625), an `extra` line is
 * the camera of its weather studio, and a `dish` line stops nothing if it is missing. A `board` line (0.25.0, #631) goes
 * from a mixer or radio studio out of master control's reach to a switch board in reach: any one of them serves, so the
 * unit counts one cable. An `old` line is a direct line to master control that a game from before the boards keeps while
 * its grace lasts. A `pc` line (0.25.0, #634) goes from a PC straight to a server rack in reach (any one serves, like a
 * `board` line), a `feed` line from a rack to master control: the first `min(channels, racks)` are needed, as many as
 * there are channels, and the debt counts how many are short, not which.
 */
export interface CableNeed {
  from: string;
  to: string;
  owner: string | null;
  kind: 'line' | 'camera' | 'mic' | 'extra' | 'dish' | 'board' | 'old' | 'pc' | 'feed';
}

/** A mixer or radio studio that master control and every switch board are too far from (or on another floor): its studio is short one cable. */
export interface FarUnit {
  unit: string;
  owner: string;
}

/**
 * The points of the cable drawing and the lines they need (0.22.0, #371; drawn by hand since 0.24.0, #516): a camera
 * to the video mixer of its control room, the video mixer and the audio mixer to the master control desk, and that to
 * the antenna and the dish. A radio studio is one point with its mixing desk (or goes through the audio mixer it
 * borrows next door). A weather studio's camera goes to the video mixer of the TV news studio it serves. Without a
 * master control room the mixers have nothing to be drawn to yet. One function decides which lines are allowed: the
 * drawing, the commands, the button, the test players and the migration all go by it.
 */
export function cablePlan(state: GameState): { points: ChainPoint[]; needs: CableNeed[]; far: FarUnit[] } {
  const rooms: ChainPoint[] = [];
  const needs: CableNeed[] = [];
  const far: FarUnit[] = [];
  const mcr = cableMcr(state);
  const mcrId = mcr ? `mcr:${mcr.roomId}` : null;
  const controls = tvControlRooms(state);
  const borrowed = borrowedDesks(state);
  const pairs = weatherPairs(state);
  const boards = switchBoards(state);
  const grace = inGrace(state, 'switchBoards');
  /** The switch boards a unit has a line to. */
  const used = new Set<string>();
  const point = (id: string, kind: ChainKind, room: RentedRoom | undefined, missing = false) => {
    rooms.push({ id, kind, room: room?.roomId ?? null, floor: room?.floor ?? null, missing });
    return id;
  };
  /**
   * The lines a mixer or radio studio needs to get to master control (0.25.0, #631): straight to it when it is within
   * reach, and otherwise to a switch board within reach, nearest first, with the line of the board on to master control.
   * While a game from before the boards has its grace, a line straight to master control is allowed from anywhere.
   */
  const nearBoards = (from: RentedRoom, piece: Furniture | undefined) =>
    boards
      .map((board) => ({ board, distance: cableDistance(from, piece, board) }))
      .filter((b): b is { board: RentedRoom; distance: number } => b.distance !== null && b.distance <= SWITCH_BOARD.reach)
      .sort((a, b) => a.distance - b.distance);
  const route = (unit: string, from: RentedRoom, piece: Furniture | undefined, owner: string) => {
    if (!mcr || !mcrId) return;
    if (inReach(from, piece, mcr)) {
      needs.push({ from: unit, to: mcrId, owner, kind: 'line' });
      return;
    }
    const near = nearBoards(from, piece);
    for (const { board } of near) {
      needs.push({ from: unit, to: `board:${board.roomId}`, owner, kind: 'board' });
      if (isDrawn(state, unit, `board:${board.roomId}`)) used.add(board.roomId);
    }
    if (grace) needs.push({ from: unit, to: mcrId, owner, kind: near.some(({ board }) => isDrawn(state, unit, `board:${board.roomId}`)) ? 'old' : 'line' });
    else if (near.length === 0) far.push({ unit, owner });
  };
  for (const room of inOrder(state.rooms)) {
    if (isTvStudio(room.type)) {
      const control = controls.get(room.roomId);
      if (!control) continue;
      const has = (type: string) => control.furniture.some((f) => f.type === type);
      const video = point(`video:${control.roomId}`, 'video', control, !has('controlDesk'));
      const audio = point(`audio:${control.roomId}`, 'audio', control, !has('audioMixer'));
      route(video, control, control.furniture.find((f) => f.type === 'controlDesk'), room.roomId);
      route(audio, control, control.furniture.find((f) => f.type === 'audioMixer'), room.roomId);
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
        route(audio, state.rooms.find((r) => r.roomId === lent.roomId) ?? room, lent.item, room.roomId);
      } else {
        route(studio, room, room.furniture.find((f) => f.type === 'mixingDesk'), room.roomId);
      }
    }
  }
  // The security cameras (0.25.0, #633): straight to the monitors of the security room within reach, else to a switch board in reach.
  const security = cableSecurity(state);
  const securityId = security ? `security:${security.roomId}` : null;
  /** The switch boards a camera has a line to. */
  const usedByCameras = new Set<string>();
  const cameraPoints: ChainPoint[] = [];
  if (security && securityId) {
    for (const room of inOrder(state.rooms)) {
      for (const camera of room.furniture.filter(isSecurityCamera)) {
        const unit = `seccam:${camera.id}`;
        cameraPoints.push({ id: unit, kind: 'seccam', room: room.roomId, floor: room.floor, missing: false });
        if (inReach(room, camera, security)) {
          needs.push({ from: unit, to: securityId, owner: 'security', kind: 'line' });
          continue;
        }
        const near = nearBoards(room, camera);
        for (const { board } of near) {
          needs.push({ from: unit, to: `board:${board.roomId}`, owner: 'security', kind: 'board' });
          if (isDrawn(state, unit, `board:${board.roomId}`)) usedByCameras.add(board.roomId);
        }
        if (near.length === 0) far.push({ unit, owner: 'security' });
      }
    }
  }
  // The servers (0.25.0, #634): a PC goes straight to a rack within reach, else to a switch board in reach, which takes a line on to a rack.
  const racks = ownsTech(state, 'personalComputer') ? rackList(state) : [];
  const pcs = racks.length > 0 ? pcList(state) : [];
  const serverPoints: ChainPoint[] = racks.map(({ room, item }) => ({ id: `server:${item.id}`, kind: 'server', room: room.roomId, floor: room.floor, missing: false, ...(isBroken(item) ? { broken: true } : {}) }));
  const usedByPcs = new Set<string>();
  for (const { room, item } of pcs) {
    const unit = `pc:${item.id}`;
    const owner = `servers:${room.floor}`;
    serverPoints.push({ id: unit, kind: 'pc', room: room.roomId, floor: room.floor, missing: false });
    const direct = racks
      .map((rack) => ({ rack, distance: cableDistance(room, item, rack.room) }))
      .filter((r): r is { rack: Placed; distance: number } => r.distance !== null && r.distance <= SWITCH_BOARD.reach)
      .sort((a, b) => a.distance - b.distance);
    if (direct.length > 0) {
      for (const { rack } of direct) needs.push({ from: unit, to: `server:${rack.item.id}`, owner, kind: 'pc' });
      continue;
    }
    const near = nearBoards(room, item);
    for (const { board } of near) {
      needs.push({ from: unit, to: `board:${board.roomId}`, owner, kind: 'board' });
      if (isDrawn(state, unit, `board:${board.roomId}`)) usedByPcs.add(board.roomId);
    }
    if (near.length === 0) far.push({ unit, owner });
  }
  const serverHub = pcs.length > 0;
  const securityHub = security && securityId && cameraPoints.length > 0 ? { room: security, id: securityId } : null;
  if (rooms.length === 0 && !mcr && !securityHub && racks.length === 0) return { points: [], needs: [], far: [] };
  const points: ChainPoint[] = [];
  if (mcr && mcrId) points.push({ id: mcrId, kind: 'mcr', room: mcr.roomId, floor: mcr.floor, missing: !mcr.furniture.some((f) => f.type === 'mcrDesk') });
  points.push({ id: 'antenna', kind: 'antenna', room: null, floor: null, missing: false });
  if (securityHub) points.push({ id: securityHub.id, kind: 'security', room: securityHub.room.roomId, floor: securityHub.room.floor, missing: !securityHub.room.furniture.some((f) => f.type === 'securityMonitors') });
  if (mcrId || securityHub || serverHub) {
    // Each board takes one line on to master control, one on to the security room and one on to a server, from any floor; each is due once a mixer, a camera or a PC is drawn to the board.
    for (const board of boards) {
      points.push({ id: `board:${board.roomId}`, kind: 'board', room: board.roomId, floor: board.floor, missing: false, ...(boardWorks(board) ? {} : { broken: true }) });
      if (mcrId) needs.push({ from: `board:${board.roomId}`, to: mcrId, owner: null, kind: used.has(board.roomId) ? 'line' : 'extra' });
      if (securityHub) needs.push({ from: `board:${board.roomId}`, to: securityHub.id, owner: 'security', kind: usedByCameras.has(board.roomId) ? 'line' : 'extra' });
      if (serverHub) racks.forEach(({ item }, i) => needs.push({ from: `board:${board.roomId}`, to: `server:${item.id}`, owner: `servers:${board.floor}`, kind: i === 0 && usedByPcs.has(board.roomId) ? 'line' : 'extra' }));
    }
  }
  // Each rack takes one line to master control, which carries a channel and the streaming service: as many as there are channels are needed.
  if (mcrId) {
    const channels = Math.min(licensedChannels(state).length * SERVERS.channelsPerRack, racks.length);
    racks.forEach(({ room, item }, i) => needs.push({ from: `server:${item.id}`, to: mcrId, owner: `servers:${room.floor}`, kind: i < channels ? 'feed' : 'extra' }));
  }
  if (mcrId) {
    needs.push({ from: mcrId, to: 'antenna', owner: null, kind: 'line' });
    if (ownsTech(state, 'satelliteUplink')) {
      points.push({ id: 'dish', kind: 'dish', room: null, floor: null, missing: false });
      needs.push({ from: mcrId, to: 'dish', owner: null, kind: 'dish' });
    }
  }
  return { points: [...points, ...rooms, ...cameraPoints, ...serverPoints], needs, far };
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
export function cableDebt(state: GameState, plan: { needs: readonly CableNeed[]; far: readonly FarUnit[] } = cablePlan(state)): { due: Set<string>; count: number; short: Map<string, number> } {
  const { needs, far } = plan;
  const due = new Set<string>();
  /** The cameras and microphones still to wire, by studio (0.25.0, #630: the tabs of the Cables window count them). */
  const short = new Map<string, number>();
  let count = 0;
  const wired = new Map<string, number>();
  const wiredMics = new Map<string, number>();
  // A mixer or radio studio out of master control's reach counts one cable until a line to a switch board in reach is drawn; the nearest board is marked (0.25.0, #631).
  const boardLines = new Map<string, CableNeed[]>();
  // A PC (#634) is the same: one cable to any of the racks or boards in reach, a rack in reach first.
  for (const need of needs) if (need.kind === 'board' || need.kind === 'pc') boardLines.set(need.from, [...(boardLines.get(need.from) ?? []), need]);
  // The cameras wait for their own grace (#633), the PCs and the racks for theirs (#634), the mixers and radio studios for the switch boards' (#631).
  const isServers = (owner: string | null) => owner?.startsWith('servers:') ?? false;
  const waiting = (owner: string | null) => inGrace(state, owner === 'security' ? 'securityCameras' : isServers(owner) ? 'servers' : 'switchBoards');
  for (const lines of boardLines.values()) {
    if (waiting(lines[0]!.owner) || lines.some((n) => isDrawn(state, n.from, n.to))) continue;
    due.add(`${lines[0]!.from}>${lines[0]!.to}`);
    count += 1;
  }
  for (const unit of far) {
    if (waiting(unit.owner)) continue;
    count += 1;
    short.set(unit.owner, (short.get(unit.owner) ?? 0) + 1);
  }
  for (const need of needs) {
    const drawn = isDrawn(state, need.from, need.to);
    if (need.kind === 'line' && !drawn && (need.owner === 'security' || isServers(need.owner)) && waiting(need.owner)) continue;
    if (need.kind === 'line' && !drawn) {
      due.add(`${need.from}>${need.to}`);
      count += 1;
    } else if (need.kind === 'camera' && drawn) {
      wired.set(need.owner!, (wired.get(need.owner!) ?? 0) + 1);
    } else if (need.kind === 'mic' && drawn) {
      wiredMics.set(need.owner!, (wiredMics.get(need.owner!) ?? 0) + 1);
    }
  }
  // The channels still without a line from a rack to master control (#634): how many are short, not which rack.
  const feeds = needs.filter((n) => n.kind === 'feed' || (n.kind === 'extra' && n.from.startsWith('server:')));
  const feedsNeeded = feeds.filter((n) => n.kind === 'feed').length;
  const feedsShort = Math.max(0, feedsNeeded - feeds.filter((n) => isDrawn(state, n.from, n.to)).length);
  if (feedsShort > 0 && !inGrace(state, 'servers')) {
    count += feedsShort;
    short.set('mcr', feedsShort);
    for (const n of feeds.filter((f) => f.kind === 'feed' && !isDrawn(state, f.from, f.to)).slice(0, feedsShort)) due.add(`${n.from}>${n.to}`);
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
export const studioConnected = (state: GameState, room: RentedRoom): boolean => connected(state, room, false);

/** Whether the studio would be connected if its switch boards worked: it is off the air only because a board is broken (0.25.0, #632). */
export const studioOnBrokenBoard = (state: GameState, room: RentedRoom): boolean => !connected(state, room, false) && connected(state, room, true);

function connected(state: GameState, room: RentedRoom, ignoreBroken: boolean): boolean {
  const mcr = cableMcr(state);
  if (!mcr) return true;
  const mcrId = `mcr:${mcr.roomId}`;
  /** Whether a unit gets to master control: straight, when it is within reach (or its game is in grace), or through a switch board in reach that works and whose line goes on to master control (0.25.0, #631, #632). */
  const routed = (unit: string, from: RentedRoom, piece: Furniture | undefined) => {
    if (isDrawn(state, unit, mcrId) && (inReach(from, piece, mcr) || inGrace(state, 'switchBoards'))) return true;
    return switchBoards(state).some((board) => (ignoreBroken || boardWorks(board)) && inReach(from, piece, board) && isDrawn(state, unit, `board:${board.roomId}`) && isDrawn(state, `board:${board.roomId}`, mcrId));
  };
  if (isTvStudio(room.type)) {
    const control = controlRoomOf(state, room.roomId);
    if (!control) return true;
    if (!routed(`video:${control.roomId}`, control, control.furniture.find((f) => f.type === 'controlDesk')) || !routed(`audio:${control.roomId}`, control, control.furniture.find((f) => f.type === 'audioMixer'))) return false;
    const cameras = room.furniture.filter((f) => f.type === 'camera' && isDrawn(state, `camera:${f.id}`, `video:${control.roomId}`)).length;
    const mics = room.furniture.filter((f) => f.type === 'ceilingMic' && isDrawn(state, `mic:${f.id}`, `audio:${control.roomId}`)).length;
    return cameras >= toWire(state, room, 'camera') && mics >= toWire(state, room, 'ceilingMic');
  }
  if (!room.type || !SENDING.includes(room.type)) return true;
  const lent = borrowedDesks(state).get(room.roomId);
  if (!lent) return routed(`studio:${room.roomId}`, room, room.furniture.find((f) => f.type === 'mixingDesk'));
  return isDrawn(state, `studio:${room.roomId}`, `audio:${lent.item.id}`) && routed(`audio:${lent.item.id}`, state.rooms.find((r) => r.roomId === lent.roomId) ?? room, lent.item);
}

/**
 * The security cameras whose line reaches the security room (0.25.0, #633): drawn straight to it from within reach, or
 * to a switch board in reach that works and has its line to the security room drawn. A broken board blinds the cameras behind it.
 */
export function wiredCameras(state: GameState): Furniture[] {
  const security = cableSecurity(state);
  if (!security) return [];
  const securityId = `security:${security.roomId}`;
  const wired: Furniture[] = [];
  for (const room of inOrder(state.rooms)) {
    for (const camera of room.furniture.filter(isSecurityCamera)) {
      const unit = `seccam:${camera.id}`;
      const direct = isDrawn(state, unit, securityId) && inReach(room, camera, security);
      const through = switchBoards(state).some((board) => boardWorks(board) && inReach(room, camera, board) && isDrawn(state, unit, `board:${board.roomId}`) && isDrawn(state, `board:${board.roomId}`, securityId));
      if (direct || through) wired.push(camera);
    }
  }
  return wired;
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
  /** Why a mixer or radio studio can't go to master control or to a switch board (0.25.0, #631). */
  const farReason = (unit: ChainPoint, hub: ChainPoint): string => {
    const reach = SWITCH_BOARD.reach;
    const name = { pc: 'PC', seccam: 'camera', studio: 'studio' }[unit.kind as 'pc' | 'seccam' | 'studio'] ?? 'mixer';
    const hubName = { board: 'this switch board', mcr: 'master control', security: 'the security room', server: 'this server' }[hub.kind as 'board' | 'mcr' | 'security' | 'server'] ?? 'this end';
    const unitRoom = state.rooms.find((r) => r.roomId === unit.room);
    const hubRoom = state.rooms.find((r) => r.roomId === hub.room);
    const pieceId = unit.id.slice(unit.id.indexOf(':') + 1);
    const piece = unitRoom?.furniture.find((f) => (unit.kind === 'pc' || unit.kind === 'seccam' ? f.id === pieceId : unit.kind === 'video' ? f.type === 'controlDesk' : unit.kind === 'audio' ? f.type === 'audioMixer' : f.type === 'mixingDesk'));
    const distance = unitRoom && hubRoom ? cableDistance(unitRoom, piece, hubRoom) : null;
    const boards = needs.filter((n) => n.from === unit.id && n.kind === 'board');
    if (hub.kind === 'board' && unit.kind === 'pc' && needs.some((n) => n.from === unit.id && n.kind === 'pc')) return 'A server is in reach of this PC: it goes straight there.';
    if (hub.kind === 'board' && unit.kind === 'seccam' && needs.some((n) => n.from === unit.id && n.to.startsWith('security:') && n.kind === 'line')) return 'The security room is in reach of this camera: it goes straight there.';
    if (hub.kind === 'board' && unit.kind !== 'pc' && unit.kind !== 'seccam' && needs.some((n) => n.from === unit.id && n.to.startsWith('mcr:') && n.kind === 'line')) return 'Master control is in reach of this mixer: it goes straight there.';
    if (distance === null) return `This ${name} is on another floor than ${hubName}. A cable only runs along one floor.`;
    const far = `This ${name} is ${Math.round(distance)} tiles from ${hubName}. A cable reaches ${reach}.`;
    if (hub.kind === 'board') return boards.length > 0 ? `${far} Use a switch board closer to it.` : `${far} Build a switch board within ${reach} tiles of it.`;
    if (switchBoards(state).length === 0) return `${far} Build a switch board within ${reach} tiles of it.`;
    return boards.length > 0 ? `${far} Use one of the switch boards in reach.` : `${far} No switch board is within ${reach} tiles of it: build one closer.`;
  };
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
      if (target.kind === 'board' || target.kind === 'mcr') return { ok: false, error: farReason(source, target) };
      return { ok: false, error: source.kind === 'audio' && target.kind === 'studio' ? 'A radio studio goes to the audio mixer it borrows.' : 'A mixer goes to master control, or to a switch board.' };
    case 'studio':
      if (!needs.some((n) => n.from === source.id && n.to.startsWith('audio:')) && (target.kind === 'board' || target.kind === 'mcr')) return { ok: false, error: farReason(source, target) };
      return { ok: false, error: needs.some((n) => n.from === source.id && n.to.startsWith('audio:')) ? 'This studio goes through the audio mixer it borrows next door.' : 'A radio studio goes to master control, or to a switch board.' };
    case 'seccam':
      if (target.kind === 'board' || target.kind === 'security') return { ok: false, error: farReason(source, target) };
      return { ok: false, error: 'A security camera goes to the security room, or to a switch board.' };
    case 'security':
      return { ok: false, error: 'The security room takes the lines of the cameras and the switch boards.' };
    case 'pc':
      if (target.kind === 'board' || target.kind === 'server') return { ok: false, error: farReason(source, target) };
      return { ok: false, error: 'A PC goes to a server, or to a switch board.' };
    case 'server':
      return { ok: false, error: 'A server takes one channel: draw it to master control.' };
    case 'board':
      return { ok: false, error: 'A switch board takes one line on to master control, one to the security room and one to a server.' };
    case 'mcr':
      return { ok: false, error: target.kind === 'dish' ? 'The dish comes with the satellite uplink.' : 'Master control goes up to the antenna.' };
    default:
      return { ok: false, error: 'Cables go from the equipment up to master control and the antenna: start from a camera, mixer or PC.' };
  }
}

/**
 * The lines to draw to connect everything (or one studio): every line of the plan, but a mixer or radio studio gets one
 * line to a switch board, the nearest, and that board one line on to master control (0.25.0, #631). The direct lines a
 * game in grace may keep are not drawn again.
 */
function linesToDraw(state: GameState, studioId?: string): CableNeed[] {
  const { needs } = cablePlan(state);
  const grace = inGrace(state, 'switchBoards');
  const lines: CableNeed[] = [];
  /** The boards the mixers go through, and those the cameras go through (#633): each has its own line on. */
  const boards = new Set<string>();
  const cameraBoards = new Set<string>();
  const served = new Set(needs.filter((n) => n.kind === 'board' && isDrawn(state, n.from, n.to)).map((n) => n.from));
  for (const need of needs) {
    if (studioId !== undefined && need.owner !== studioId) continue;
    if (need.kind === 'old' || need.kind === 'pc' || need.from.startsWith('board:') || (need.owner?.startsWith('servers:') && need.kind === 'board')) continue;
    if (need.kind === 'board') {
      const through = need.owner === 'security' ? cameraBoards : boards;
      if (isDrawn(state, need.from, need.to)) through.add(need.to);
      if (served.has(need.from) || (grace && need.owner !== 'security')) continue;
      served.add(need.from);
      through.add(need.to);
    }
    if (!isDrawn(state, need.from, need.to)) lines.push(need);
  }
  for (const need of needs) {
    if (!need.from.startsWith('board:') || need.to.startsWith('server:') || isDrawn(state, need.from, need.to)) continue;
    if (need.to.startsWith('security:') ? cameraBoards.has(need.from) : boards.has(need.from)) lines.push(need);
  }
  return [...lines, ...serverLines(state, needs, studioId)];
}

/**
 * The lines that connect the PCs (0.25.0, #634): each PC without a line goes to the first rack in reach that has a place
 * left, else through a switch board whose line goes to a rack with a place left. A PC with no place left on any rack
 * stays without a line: the company needs another rack.
 */
function serverLines(state: GameState, needs: readonly CableNeed[], studioId?: string): CableNeed[] {
  const lines: CableNeed[] = [];
  const have = (from: string, to: string) => isDrawn(state, from, to) || lines.some((l) => l.from === from && l.to === to);
  const racks = rackList(state);
  const working = racks.filter((r) => !isBroken(r.item));
  const order = (working.length > 0 ? working : racks).map((r) => `server:${r.item.id}`);
  const load = new Map<string, number>();
  const take = (rack: string) => load.set(rack, (load.get(rack) ?? 0) + 1);
  const room = (rack: string) => (load.get(rack) ?? 0) < SERVERS.pcsPerRack;
  const units = [...new Set(needs.filter((n) => n.kind === 'pc' || (n.kind === 'board' && n.owner?.startsWith('servers:'))).map((n) => n.from))];
  const boardRack = (board: string) => needs.find((n) => n.from === board && n.to.startsWith('server:') && isDrawn(state, n.from, n.to) && order.includes(n.to))?.to;
  // What the PCs that are wired take already.
  for (const unit of units) {
    for (const n of needs.filter((x) => x.from === unit && isDrawn(state, x.from, x.to))) {
      const rack = n.kind === 'pc' ? n.to : boardRack(n.to);
      if (rack) take(rack);
      if (rack || n.kind === 'pc') break;
    }
  }
  for (const unit of units) {
    const mine = needs.filter((n) => n.from === unit);
    if (mine.some((n) => isDrawn(state, n.from, n.to)) || (studioId !== undefined && mine[0]!.owner !== studioId)) continue;
    const direct = mine.find((n) => n.kind === 'pc' && order.includes(n.to) && room(n.to));
    if (direct) {
      lines.push(direct);
      take(direct.to);
      continue;
    }
    for (const via of mine.filter((n) => n.kind === 'board')) {
      const rack = boardRack(via.to) ?? order.find((r) => room(r));
      if (!rack || !room(rack)) continue;
      lines.push(via);
      if (!have(via.to, rack)) lines.push({ from: via.to, to: rack, owner: needs.find((n) => n.from === via.to && n.to === rack)?.owner ?? null, kind: 'line' });
      take(rack);
      break;
    }
  }
  return lines;
}

/** Draws every line a studio needs, up to master control, and returns how many it drew (0.24.0, #516). */
export function wireStudio(state: GameState, studioId: string): number {
  const lines = linesToDraw(state, studioId);
  for (const need of lines) state.wires.push({ from: need.from, to: need.to });
  return lines.length;
}

/** Draws every line the building needs: for the test players, the fixtures and the migration of older games. */
export function wireAll(state: GameState): void {
  state.wires ??= [];
  for (const need of linesToDraw(state)) state.wires.push({ from: need.from, to: need.to });
}

/** The company with every line drawn, for the test players and the fixtures: the same state if nothing is left to draw. */
export function withEveryCable(state: GameState): GameState {
  const missing = linesToDraw(state);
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
 * The cables of the security cameras that are wired all the way (0.25.0, #633): from the room a camera hangs in to the security room, or to the
 * switch board it goes through, and from the board to the security room. They carry nothing a channel needs, so they are `idle`.
 */
function securityCables(state: GameState): Cable[] {
  const security = cableSecurity(state);
  if (!security) return [];
  const out: Cable[] = [];
  const add = (cable: Cable) => {
    if (cable.from !== security.roomId && !out.some((c) => c.from === cable.from && c.to === cable.to && c.toRoom === cable.toRoom)) out.push(cable);
  };
  const wired = new Set(wiredCameras(state).map((f) => f.id));
  const boards = switchBoards(state).filter(boardWorks);
  for (const room of inOrder(state.rooms)) {
    for (const camera of room.furniture.filter((f) => wired.has(f.id))) {
      const unit = `seccam:${camera.id}`;
      const board = boards.find((b) => inReach(room, camera, b) && isDrawn(state, unit, `board:${b.roomId}`) && isDrawn(state, `board:${b.roomId}`, `security:${security.roomId}`));
      if (board && !(isDrawn(state, unit, `security:${security.roomId}`) && inReach(room, camera, security))) {
        add({ from: room.roomId, to: 'security', toRoom: board.roomId, status: 'idle' });
        add({ from: board.roomId, to: 'security', toRoom: security.roomId, status: 'idle' });
      } else add({ from: room.roomId, to: 'security', toRoom: security.roomId, status: 'idle' });
    }
  }
  return out;
}

/**
 * The cables of the servers that are drawn (0.25.0, #634): from the library of a rack that works to master control, and from the room of a
 * PC to the rack it is wired to, or to the switch board it goes through and from the board to a rack. They are `idle`: nothing a channel needs rides on them.
 */
function serverCables(state: GameState): Cable[] {
  const out: Cable[] = [];
  const add = (cable: Cable) => {
    if (cable.from !== cable.toRoom && !out.some((c) => c.from === cable.from && c.to === cable.to && c.toRoom === cable.toRoom)) out.push(cable);
  };
  const racks = rackList(state).filter((r) => !isBroken(r.item));
  const mcr = cableMcr(state);
  if (mcr) for (const { room, item } of racks) if (isDrawn(state, `server:${item.id}`, `mcr:${mcr.roomId}`)) add({ from: room.roomId, to: 'mcr', status: 'idle' });
  const boards = switchBoards(state).filter(boardWorks);
  for (const { room, item } of pcList(state)) {
    const unit = `pc:${item.id}`;
    const direct = racks.find((r) => isDrawn(state, unit, `server:${r.item.id}`) && inReach(room, item, r.room));
    if (direct) {
      add({ from: room.roomId, to: 'server', toRoom: direct.room.roomId, status: 'idle' });
      continue;
    }
    for (const board of boards.filter((b) => inReach(room, item, b) && isDrawn(state, unit, `board:${b.roomId}`))) {
      const rack = racks.find((r) => isDrawn(state, `board:${board.roomId}`, `server:${r.item.id}`));
      if (!rack) continue;
      add({ from: room.roomId, to: 'server', toRoom: board.roomId, status: 'idle' });
      add({ from: board.roomId, to: 'server', toRoom: rack.room.roomId, status: 'idle' });
      break;
    }
  }
  return out;
}

/**
 * The cables the building has that are drawn all the way (0.16.0, by hand since 0.24.0): from every studio (for a TV
 * studio, from its control room) to the master control room, and from there to the antenna, and to the dish once the
 * satellite uplink is researched. A studio whose lines are not all drawn has no cable here, so the office shows what is
 * really connected. `onAir` says which channels go out, by id; the studios that make a show for one of them carry it.
 */
export function cables(state: GameState, onAir: (channel: Channel) => boolean): Cable[] {
  const mcr = cableMcr(state);
  const out: Cable[] = [...securityCables(state), ...serverCables(state)];
  if (!mcr) return out;
  const status = statusOfStudios(state, onAir);
  const controls = tvControlRooms(state);
  for (const room of inOrder(state.rooms)) {
    const tv = isTvStudio(room.type);
    if (!tv && !(room.type && SENDING.includes(room.type))) continue;
    const from = tv ? controls.get(room.roomId)?.roomId : room.roomId;
    if (!from || !studioConnected(state, room)) continue;
    // A studio out of master control's reach has its cable run to the switch board it is drawn to, and the board has one on to master control (0.25.0, #631).
    const lent = borrowedDesks(state).get(room.roomId);
    const units = tv ? [`video:${from}`, `audio:${from}`] : lent ? [`audio:${lent.item.id}`] : [`studio:${room.roomId}`];
    const boards = switchBoards(state).filter(boardWorks);
    const wire = (state.wires ?? []).find((w) => units.includes(w.from) && boards.some((b) => `board:${b.roomId}` === w.to) && isDrawn(state, w.to, `mcr:${mcr.roomId}`));
    const board = wire ? boards.find((b) => `board:${b.roomId}` === wire.to) : undefined;
    if (board && !isDrawn(state, units[0]!, `mcr:${mcr.roomId}`)) {
      out.push({ from, to: 'board', toRoom: board.roomId, status: status(room.roomId) });
      if (!out.some((c) => c.from === board.roomId && c.to === 'mcr')) out.push({ from: board.roomId, to: 'mcr', status: status(room.roomId) });
    } else out.push({ from, to: 'mcr', status: status(room.roomId) });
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
  const plan = cablePlan(state);
  const { points, needs } = plan;
  if (points.length === 0) return { points, links: [] };
  const status = statusOfStudios(state, onAir);
  const { due } = cableDebt(state, plan);
  const links = needs.map((n): ChainLink => ({
    from: n.from,
    to: n.to,
    status: status(n.owner),
    owner: n.owner,
    drawn: isDrawn(state, n.from, n.to),
    due: due.has(`${n.from}>${n.to}`),
    optional: n.kind === 'extra' || n.kind === 'dish' || n.kind === 'old',
  }));
  return { points, links };
}
