// The living office (prompt.md sections 5.4 and 7): rooms get dirty, equipment
// wears out, the lighting or heating fails, and all of it shows in staff morale.
// Support staff are assigned automatically: every day each of them goes to the
// room or item in the worst state.

import { privateRoomOf, unmetDemands } from './demands';
import { BARE, CLEANLINESS, COMFORT, COOKS, DEMANDS, GRADES, ISSUES, MORALE, POST, ROBBERY, SECURITY, SPONSOR_TERMS, SUPPORT, TOGETHER, WEAR } from '../config/balance';
import { furnitureSpec, furnitureTypes, STAFF_PER_TABLE, isStudioType, type FurnitureType } from '../config/office';
import { apartPeople } from './seating';
import { boredom } from './boredom';
import { gradesShort } from './grades';
import { floorBoostAmount, roomBoostAmount } from './boosts';
import { unsafePenalty } from './conduct';
import { airings } from './deals';
import { SUPPORT_ROLES, findRoom, inGrace, isBroken, isFurnished, missingFurniture, wearsOut, type Desks } from './office';
import { Rng } from './rng';
import { ownsTech } from './tech';
import { addMessage, type ClerkTask, type Employee, type Furniture, type GameState, type Id, type RentedRoom, type Role } from './state';
import { partyLift } from './party';
import { meetingFactor, meetingLift, notWorking } from './teams';
import { crewPosts, crewing, pruneWires, wiredCameras } from './control';

// --- Factors in the quality and output formulas ---

/** How dirty a room is, from 0 (clean enough) to 1 (filthy). */
const dirtiness = (room: RentedRoom) => 1 - Math.min(1, room.cleanliness / CLEANLINESS.cleanEnough);

/** CleanlinessFactor: 1 in a clean room, down to CLEANLINESS.minFactor in a filthy one. */
export const cleanlinessFactor = (room: RentedRoom | undefined) => (room ? 1 - (1 - CLEANLINESS.minFactor) * dirtiness(room) : 1);

/** MoraleFactor: MORALE.minFactor at morale 0, 1 at neutral morale, MORALE.maxFactor at 100. */
export function moraleFactor(morale: number): number {
  const { neutral, minFactor, maxFactor } = MORALE;
  if (morale <= neutral) return minFactor + ((1 - minFactor) * Math.max(0, morale)) / neutral;
  return 1 + ((maxFactor - 1) * (Math.min(100, morale) - neutral)) / (100 - neutral);
}

/** How much of their normal work a desk worker gets done: their office's cleanliness × their morale, and less on the day of their team's meeting. */
export function workFactor(state: GameState, employee: Employee, desked: Desks): number {
  const desk = desked.get(employee.id);
  return cleanlinessFactor(desk && findRoom(state, desk.roomId)) * moraleFactor(employee.morale) * meetingFactor(state, employee);
}

// --- Canteen ---

/** Staff a canteen can serve; a dirty canteen serves fewer. Needs a coffee machine. */
export function canteenSeats(room: RentedRoom): number {
  if (room.type !== 'canteen' || !isFurnished(room)) return 0;
  return room.furniture.filter((f) => f.type === 'canteenTable').length * STAFF_PER_TABLE * (1 - dirtiness(room));
}

/** Share of the staff the canteens serve (0–1). */
export function canteenCoverage(state: GameState): number {
  if (state.employees.length === 0) return 0;
  return Math.min(1, state.rooms.reduce((sum, r) => sum + canteenSeats(r), 0) / state.employees.length);
}

/** How the canteen stands: none, one that still lacks something, one too dirty to eat in, or one that serves a share of the staff. */
export type CanteenStatus =
  | { kind: 'none' }
  | { kind: 'incomplete'; roomId: string; missing: [FurnitureType, number][] }
  | { kind: 'filthy'; roomId: string }
  | { kind: 'open'; coverage: number };

export function canteenStatus(state: GameState): CanteenStatus {
  const canteens = state.rooms.filter((r) => r.type === 'canteen');
  if (canteens.some((r) => canteenSeats(r) > 0)) return { kind: 'open', coverage: canteenCoverage(state) };
  const filthy = canteens.find(isFurnished);
  if (filthy) return { kind: 'filthy', roomId: filthy.roomId };
  const [first] = canteens;
  return first ? { kind: 'incomplete', roomId: first.roomId, missing: missingFurniture(state, first) } : { kind: 'none' };
}

// --- Hot meals and the post (0.15.0) ---

/** What one cook, clerk, recruiter (0.17.0) or lawyer (0.19.0) at their place gets done in a day, against one of skill 50 in a clean room in good spirits. */
export const helperRate = (state: GameState, employee: Employee, desked: Desks) => (SUPPORT.skillBase + employee.skill / 100) * workFactor(state, employee, desked);

/** Hot meals the cooks at a stove make in a day. */
export function hotMeals(state: GameState, desked: Desks): number {
  return state.employees.filter((e) => e.role === 'cook' && desked.has(e.id)).reduce((sum, e) => sum + COOKS.mealsEach * helperRate(state, e, desked), 0);
}

/** Share of the staff who get a hot meal (0–1): no more than the canteens serve at all. */
export function hotMealCoverage(state: GameState, desked: Desks): number {
  if (state.employees.length === 0) return 0;
  return Math.min(canteenCoverage(state), hotMeals(state, desked) / state.employees.length);
}

/** What a clerk works on: missing or null is everything (0.25.0, #611). */
export const taskOf = (e: Pick<Employee, 'clerkTask'>): 'everything' | ClerkTask => e.clerkTask ?? 'everything';

/** Persons' worth of a day's time of the clerks at a sorting case, by what they work on: letters, packages and everything (the driver sorts nothing). */
export function clerkTime(state: GameState, desked: Desks): { letters: number; packages: number; everything: number } {
  const time = { letters: 0, packages: 0, everything: 0 };
  for (const e of state.employees) {
    if (e.role !== 'clerk' || !desked.has(e.id)) continue;
    const task = taskOf(e);
    if (task !== 'driver') time[task] += POST.staffEach * helperRate(state, e, desked);
  }
  return time;
}

/** Staff whose post the clerks at a sorting case sort in a day: those on letters or everything (#611). */
export function postSorted(state: GameState, desked: Desks): number {
  const time = clerkTime(state, desked);
  return time.letters + time.everything;
}

/** Share of the staff whose post is sorted (0–1). */
export function postCoverage(state: GameState, desked: Desks): number {
  return state.employees.length === 0 ? 0 : Math.min(1, postSorted(state, desked) / state.employees.length);
}

// --- Fans and guards (0.18.0) ---

/** The hosts famous enough for fans to come after them, the most famous first. */
export function targets(state: GameState): Employee[] {
  return state.employees.filter((e) => e.role === 'host' && e.fame >= SECURITY.minFame).sort((a, b) => b.fame - a.fame || a.hiredOn - b.hiredOn);
}

/** How many hosts the guards at their security desks look after (× SUPPORT). */
export function guardCapacity(state: GameState, desked: Desks): number {
  return Math.floor(state.employees.filter((e) => e.role === 'guard' && desked.has(e.id)).reduce((sum, e) => sum + SECURITY.hostsEach * helperRate(state, e, desked), 0));
}

/**
 * How many hosts the cameras keep safe (0.25.0, #627): the guards at their desks watch `camerasEach` cameras each, the
 * dome cameras first. A wall camera keeps one host safe, a dome camera `domeHosts`. Cameras count in any room. While
 * the camera rule waits in a game from before it (`grace.securityCameras`), no camera is needed.
 */
export function camerasCover(state: GameState, desked: Desks): number {
  if (inGrace(state, 'securityCameras')) return Infinity;
  return watchedCameras(state, desked).reduce((sum, f) => sum + (f.type === 'domeCamera' ? SECURITY.domeHosts : 1), 0);
}

/**
 * The cameras the guards actually watch (0.25.0, #609): the wired ones, the domes first and then the wall cameras, as
 * many as the guards' `camerasEach` and the walls of monitors allow. `camerasCover` counts the hosts they keep safe;
 * a studio with one of them in it has its thieves caught.
 */
export function watchedCameras(state: GameState, desked: Desks): Furniture[] {
  const guarded = Math.floor(state.employees.filter((e) => e.role === 'guard' && desked.has(e.id)).reduce((sum, e) => sum + SECURITY.camerasEach * helperRate(state, e, desked), 0));
  const pieces = wiredCameras(state);
  const ordered = [...pieces.filter((f) => f.type === 'domeCamera'), ...pieces.filter((f) => f.type === 'securityCamera')];
  return ordered.slice(0, Math.min(guarded, shownCameras(state)));
}

/** How many cameras the walls of monitors show (0.25.0, #633): `camerasPerWall` for each, in every security room. */
export const shownCameras = (state: GameState): number => state.rooms.filter((r) => r.type === 'securityRoom').reduce((n, r) => n + r.furniture.filter((f) => f.type === 'securityMonitors').length, 0) * SECURITY.camerasPerWall;

/** The hosts a guard looks after: as many targets as the guards and their cameras cover, the most famous first. */
export function guardedHosts(state: GameState, desked: Desks): Set<Id> {
  return new Set(targets(state).slice(0, Math.min(guardCapacity(state, desked), camerasCover(state, desked))).map((e) => e.id));
}

/** What stops the cameras from covering a host, in a few words (#633): cameras hung but not wired, a wall of monitors too few, or the guards' four each. */
function cameraAdvice(state: GameState): string {
  const hung = state.rooms.flatMap((r) => r.furniture).filter((f) => f.type === 'securityCamera' || f.type === 'domeCamera').length;
  const wired = wiredCameras(state).length;
  if (hung > wired) return 'wire the cameras to the security room in Cables.';
  if (wired > shownCameras(state)) return `a wall of monitors shows ${SECURITY.camerasPerWall}.`;
  return `a guard watches up to ${SECURITY.camerasEach}.`;
}

/** Mixed into the state of the game's chance to start the stream of the fans who get in. */
const SECURITY_STREAM = 0x5eed_0018;

/**
 * Daily: a fan gets past the door to each target nobody guards, with chance
 * `incidentChance`. The host is shaken, and it is in the news. The chance comes
 * from a stream of its own, so the rest of a seeded game goes as it did.
 */
export function runFans(draft: GameState, main: Rng, desked: Desks): void {
  const guarded = guardedHosts(draft, desked);
  const exposed = targets(draft).filter((e) => !guarded.has(e.id));
  if (exposed.length === 0) return;
  const side = new Rng((main.state ^ SECURITY_STREAM) >>> 0);
  // A guard sat at a desk but no camera was on the host: say so (0.25.0, #627).
  const uncovered = guardCapacity(draft, desked) > camerasCover(draft, desked);
  for (const host of exposed) {
    // A host with a dressing room of their own is harder to reach (0.25.0, #672); the same draw, a lower threshold.
    if (side.next() >= SECURITY.incidentChance * (privateRoomOf(draft, host.id) ? DEMANDS.privateRoomCut : 1)) continue;
    host.morale = Math.max(0, host.morale - SECURITY.incidentMorale);
    const why = uncovered ? `No camera was on ${host.name}: ${cameraAdvice(draft)}` : 'A guard at a security desk would have kept the fans out.';
    addMessage(draft, 'warning', `A fan got into the studio and cornered ${host.name}. ${host.name} is shaken. ${why}`, undefined, 'staff');
  }
}

// --- Robberies (0.25.0, #609) ---

/** Mixed into the state of the game's chance to start the stream of the thieves in the audience. */
const ROBBERY_STREAM = 0x5eed_0609;

const euros = (n: number) => `€${Math.round(n).toLocaleString('en-IE')}`;

/**
 * Daily: in each studio with audience seating that has a show, a visitor with bad habits comes with chance
 * `ROBBERY.perBlock` for each block of seating. If a camera a guard watches is in the studio, the thief is caught and
 * nothing is lost. Otherwise the dearest stealable piece is gone, and the insurer pays `ROBBERY.insured` of its price.
 * The chance comes from a stream of its own, so a game without seating or stealable pieces goes as it did.
 */
export function runRobberies(draft: GameState, main: Rng, desked: Desks): void {
  if (inGrace(draft, 'securityCameras')) return;
  const studios = draft.rooms.filter((r) => r.furniture.some((f) => f.type === 'audienceSeating') && r.furniture.some((f) => furnitureSpec(f.type).stealable) && draft.shows.some((s) => s.studioId === r.roomId));
  if (studios.length === 0) return;
  const side = new Rng((main.state ^ ROBBERY_STREAM) >>> 0);
  const watched = new Set(watchedCameras(draft, desked).map((f) => f.id));
  for (const room of studios) {
    const blocks = room.furniture.filter((f) => f.type === 'audienceSeating').length;
    if (side.next() >= ROBBERY.perBlock * blocks) continue;
    const loot = room.furniture.filter((f) => furnitureSpec(f.type).stealable).sort((a, b) => furnitureSpec(b.type).cost - furnitureSpec(a.type).cost)[0];
    if (!loot) continue;
    const spec = furnitureSpec(loot.type);
    const piece = spec.name.toLowerCase();
    if (room.furniture.some((f) => watched.has(f.id))) {
      addMessage(draft, 'good', `The guard on the cameras caught a visitor in ${room.name} taking the ${piece}. Nothing was lost.`, undefined, 'staff');
      continue;
    }
    room.furniture = room.furniture.filter((f) => f !== loot);
    pruneWires(draft);
    const paid = Math.round(spec.cost * ROBBERY.insured);
    draft.money += paid;
    draft.ledger.insurance += paid;
    addMessage(draft, 'warning', `A visitor in the audience walked off with the ${piece} in ${room.name}. SafeSure Insurance pays ${euros(paid)} of its ${euros(spec.cost)}. A camera a guard watches would have caught them${room.furniture.some((f) => f.type === 'securityCamera' || f.type === 'domeCamera') ? `: ${cameraAdvice(draft)}` : '.'}`, undefined, 'staff');
  }
}

// --- Morale ---

/** The rooms someone works in: their office, or for hosts the studios of their shows. */
export function workplaces(state: GameState, employee: Employee, desked: Desks): RentedRoom[] {
  const ids =
    employee.role === 'host'
      ? state.shows.filter((s) => s.hostId === employee.id).map((s) => s.studioId)
      : [desked.get(employee.id)?.roomId];
  return [...new Set(ids)].map((id) => (id ? findRoom(state, id) : undefined)).filter((r): r is RentedRoom => r !== undefined);
}

/** What a piece adds to the comfort of its room, in pieces: 1 for most, more for an aquarium (0.16.0), 0 for one that is no comfort. */
export const comfortOf = (type: FurnitureType) => {
  const comfort = furnitureSpec(type).comfort;
  return comfort === true ? 1 : comfort || 0;
};

/** Morale points from the comfort pieces in a room: the best of them, up to the number that count. */
export function roomComfort(room: RentedRoom): number {
  const pieces = room.furniture.map((f) => comfortOf(f.type)).filter((c) => c > 0).sort((a, b) => b - a);
  return pieces.slice(0, COMFORT.maxPieces).reduce((sum, c) => sum + c, 0) * COMFORT.perPiece;
}

/** Whether a piece is a bin: a boost against dirt in any kind of room (0.16.0). Mod pieces count. */
export const isBin = (type: FurnitureType) => (furnitureSpec(type).boosts ?? []).some((b) => b.kind === 'dirt' && b.roomType === undefined);

/** Whether a piece that is for sale could stand in this kind of room and does what `match` asks. */
const couldStand = (room: RentedRoom, match: (type: FurnitureType) => boolean) =>
  room.type !== null && furnitureTypes().some((t) => !furnitureSpec(t).retired && furnitureSpec(t).rooms.includes(room.type!) && match(t));

/**
 * What a room lacks of what a workroom should have (0.24.0, #515): comfort points up to `BARE.comfort`, and a bin.
 * Only what may stand in that kind of room is asked for.
 */
export function bareness(room: RentedRoom): { comfort: number; bin: boolean } {
  const missing = Math.max(0, BARE.comfort - roomComfort(room) / COMFORT.perPiece);
  const noBin = roomBoostAmount(room, 'dirt', (b) => b.roomType === undefined) === 0;
  return { comfort: missing > 0 && couldStand(room, (t) => comfortOf(t) > 0) ? missing : 0, bin: noBin && couldStand(room, isBin) };
}

/** Morale points a room costs the people who work in it for what it lacks: `BARE.perMissing` for each comfort point and the bin. */
export function bareCost(room: RentedRoom): number {
  const lacks = bareness(room);
  return BARE.perMissing * (lacks.comfort + (lacks.bin ? 1 : 0));
}

/**
 * Morale points everyone gets from the nicest canteen, as far as the canteens have a seat for them: its comfort
 * pieces and its morale boosts on the wall, such as a flat screen (#626).
 */
export function canteenComfort(state: GameState): number {
  const best = Math.max(0, ...state.rooms.filter((r) => canteenSeats(r) > 0).map((r) => roomComfort(r) + roomMoraleBoost(r)));
  return best * canteenCoverage(state);
}

/** Whether a floor has toilets with everything on their checklist. */
export const hasToilets = (state: GameState, floor: number) => state.rooms.some((r) => r.type === 'toilets' && isFurnished(r) && r.floor === floor);

/**
 * The morale boosts of a room's own pieces (#624): the strongest floor piece counts, and every piece on the wall
 * adds its points, so paintings stack. Flat screens (#626) count once per room, and on top of the paintings.
 */
function roomMoraleBoost(room: RentedRoom): number {
  const isRoom = (b: { reach: string }) => b.reach === 'room';
  let wall = 0;
  let floor = 0;
  let screen = 0;
  for (const item of room.furniture) {
    const spec = furnitureSpec(item.type);
    for (const b of spec.boosts ?? []) {
      if (b.kind !== 'morale' || !isRoom(b)) continue;
      if (item.type === 'flatScreen') screen = Math.max(screen, b.amount);
      else if (spec.mount === 'wall') wall += b.amount;
      else floor = Math.max(floor, b.amount);
    }
  }
  return floor + wall + screen;
}

/**
 * Morale points for what makes someone's own rooms nicer: comfort pieces there, and toilets on the same floor.
 * The morale boosts of mod pieces (0.21.0) come on top: the strongest one for a room, and the strongest for a floor.
 */
export function comfort(state: GameState, employee: Employee, desked: Desks): number {
  const rooms = workplaces(state, employee, desked);
  const pieces = Math.max(0, ...rooms.map(roomComfort));
  const toilets = rooms.some((r) => hasToilets(state, r.floor)) ? COMFORT.toilets : 0;
  const inRoom = Math.max(0, ...rooms.map(roomMoraleBoost));
  const onFloor = Math.max(0, ...rooms.map((r) => floorBoostAmount(state, r.floor, 'morale', (b) => b.reach === 'floor')));
  return pieces + toilets + inRoom + onFloor;
}

/** What a piece in the room wears per day: less with a wear boost there (0.21.0). */
export const wearPerDay = (room: RentedRoom) => WEAR.perDay * (1 - roomBoostAmount(room, 'wear'));

/**
 * What the company does for everyone's morale, the same for all (0.15.0): the
 * canteen, hot meals from its cooks and the letters of the post room. The
 * comfort of the canteen and someone's own rooms, and their team's meeting,
 * come on top of it (see `moraleTarget`).
 */
export function sharedMorale(state: GameState, desked: Desks): { canteen: number; meals: number; post: number } {
  return { canteen: MORALE.canteenBonus * canteenCoverage(state), meals: COOKS.morale * hotMealCoverage(state, desked), post: POST.morale * postCoverage(state, desked) };
}

/** What makes up someone's morale target (0.20.0): each part in morale points, the lost ones as positive numbers. */
export interface MoraleParts {
  canteen: number;
  meals: number;
  post: number;
  meeting: number;
  /** The yearly office party, for everyone (0.25.0, #615). */
  party: number;
  /** Comfort pieces and toilets in their own rooms. */
  comfort: number;
  /** The comfort of the nicest canteen. */
  canteenComfort: number;
  /** Lost to the dirt in their workplace. */
  dirt: number;
  /** Lost to a bare workplace (0.24.0, #515): no comfort and no bin. The worst of their rooms. */
  bare: number;
  /** Lost for sitting away from their team (0.24.0, #515). */
  apart: number;
  /** Lost to a fault (lighting or heating) in their workplace. */
  issue: number;
  /** Lost to fans, for a famous host nobody guards. */
  fans: number;
  /** Lost to a sponsor's say over the show (0.21.0, #361): the most of the strings on the host's shows. */
  strings: number;
  /** Lost to a host who is unsafe to work with (0.22.0, #259): the hosts and the production team, half while the host is coached. */
  unsafe: number;
  /** Lost to a grade short of what their skill wants (0.24.0, #558): GRADES.ambition for each grade. */
  ambition: number;
  /** Lost to doing the same work for years (0.24.0, #560): up to BOREDOM.max, less with a new TV or radio in the canteen. */
  bored: number;
  /** Lost to demands not met (0.25.0, #671): DEMANDS.moralePerUnmet for each. */
  demands: number;
}

/** The parts of an employee's morale target. `shared` is `sharedMorale`, `guarded` is `guardedHosts` and `apart` is `apartPeople`, worked out once for everyone. */
export function moraleParts(
  state: GameState,
  employee: Employee,
  desked: Desks,
  shared = sharedMorale(state, desked),
  guarded = guardedHosts(state, desked),
  apart: ReadonlySet<Id> = apartPeople(state, desked),
): MoraleParts {
  const rooms = workplaces(state, employee, desked);
  return {
    canteen: shared.canteen,
    meals: shared.meals,
    post: shared.post,
    meeting: meetingLift(state, employee),
    party: partyLift(state),
    comfort: comfort(state, employee, desked),
    canteenComfort: canteenComfort(state),
    dirt: MORALE.dirtPenalty * Math.max(0, ...rooms.map(dirtiness)),
    bare: state.employees.length >= BARE.from ? Math.max(0, ...rooms.map(bareCost)) : 0,
    apart: apart.has(employee.id) ? TOGETHER.penalty : 0,
    issue: rooms.some((r) => r.issue) ? MORALE.issuePenalty : 0,
    fans: employee.role === 'host' && employee.fame >= SECURITY.minFame && !guarded.has(employee.id) ? SECURITY.penalty : 0,
    strings: employee.role === 'host' ? Math.max(0, ...state.contracts.filter((c) => c.strings && state.shows.some((s) => s.id === c.showId && s.hostId === employee.id)).map((c) => SPONSOR_TERMS.strings.kinds[c.strings!].morale)) : 0,
    unsafe: unsafePenalty(state, employee),
    ambition: GRADES.ambition * gradesShort(employee),
    bored: boredom(state, employee),
    demands: DEMANDS.moralePerUnmet * unmetDemands(state, employee),
  };
}

/** The level an employee's morale drifts toward: the neutral level and the parts of `moraleParts`, kept between 0 and 100. */
export function moraleTarget(
  state: GameState,
  employee: Employee,
  desked: Desks,
  shared = sharedMorale(state, desked),
  guarded = guardedHosts(state, desked),
  apart: ReadonlySet<Id> = apartPeople(state, desked),
): number {
  const p = moraleParts(state, employee, desked, shared, guarded, apart);
  const target = MORALE.neutral + p.canteen + p.meals + p.post + p.meeting + p.party + (p.comfort + p.canteenComfort) - p.dirt - p.bare - p.apart - p.issue - p.fans - p.strings - p.unsafe - p.ambition - p.bored - p.demands;
  return Math.max(0, Math.min(100, target));
}

export const averageMorale = (state: GameState) =>
  state.employees.length > 0 ? state.employees.reduce((sum, e) => sum + e.morale, 0) / state.employees.length : MORALE.neutral;

// --- Workload ---

/** What a bin, and in a canteen a dishwasher, leave of the dirt a room gets (0.16.0): 1 without either. */
export function dirtFactor(room: RentedRoom): number {
  // A boost for any room (the bin) and one for this kind of room (the dishwasher) both count; of each only the strongest.
  const anywhere = roomBoostAmount(room, 'dirt', (b) => b.roomType === undefined);
  const here = room.type ? roomBoostAmount(room, 'dirt', (b) => b.roomType === room.type) : 0;
  return (1 - anywhere) * (1 - here);
}

/** Cleanliness points a room loses per day. */
export function dirtPerDay(state: GameState, room: RentedRoom, desked: Desks): number {
  return rawDirt(state, room, desked) * dirtFactor(room);
}

function rawDirt(state: GameState, room: RentedRoom, desked: Desks): number {
  if (!room.type) return 0;
  if (room.type === 'office' || room.type === 'managementOffice') return CLEANLINESS.perWorker * [...desked.values()].filter((d) => d.roomId === room.roomId).length;
  if (room.type === 'canteen') return CLEANLINESS.perDiner * Math.min(state.employees.length, canteenSeats(room));
  if (!isStudioType(room.type)) return 0;
  return CLEANLINESS.perShow * airings(state).filter((a) => state.shows.find((s) => s.id === a.showId)?.studioId === room.roomId).length;
}

/** Every item that wears out, with its room. */
function wearingItems(state: GameState): { room: RentedRoom; item: Furniture }[] {
  return state.rooms.flatMap((room) => room.furniture.filter((f) => wearsOut(f.type)).map((item) => ({ room, item })));
}

/** Daily work of one support staff member, in multiples of the listed amount. */
const workRate = (employee: Employee) => (SUPPORT.skillBase + employee.skill / 100) * moraleFactor(employee.morale);

/** The support staff of a kind at work today: those on strike are not (0.15.0). */
const staffIn = (state: GameState, role: Role) => state.employees.filter((e) => e.role === role && !notWorking(state, e));
const capacity = (state: GameState, role: Role, perDay: number) => staffIn(state, role).reduce((sum, e) => sum + workRate(e) * perDay, 0);

/** The share of their day the technicians have left for repairs, after the desks they work (0.16.0). */
const repairShare = (state: GameState) => 1 - crewing(state).used;

export interface Workload {
  /** Work that comes up per day, on average. */
  needed: number;
  /** Work the current support staff can do per day. */
  capacity: number;
}

/** What the office needs per day against what the support staff can do (for the UI and the bots). */
export function upkeepLoad(state: GameState, desked: Desks): Record<'cleaning' | 'repairs' | 'maintenance' | 'crew', Workload> {
  return {
    cleaning: {
      needed: state.rooms.reduce((sum, r) => sum + dirtPerDay(state, r, desked), 0),
      capacity: capacity(state, 'cleaner', CLEANLINESS.cleanerPerDay),
    },
    repairs: { needed: wearingItems(state).reduce((sum, { room }) => sum + wearPerDay(room), 0), capacity: capacity(state, 'technician', WEAR.technicianPerDay) * repairShare(state) },
    // The desks technicians work (0.16.0), in technicians: half of one for each control room in use and for the master control room.
    crew: { needed: crewPosts(state).length / 2, capacity: staffIn(state, 'technician').length },
    maintenance: {
      needed: state.rooms.filter((r) => r.type).length * ISSUES.dailyChancePerRoom * ISSUES.work,
      capacity: capacity(state, 'maintenance', 1),
    },
  };
}

/** Technicians look after computers once there are any. */
export const technicianTitle = (state: GameState) => (ownsTech(state, 'personalComputer') ? 'IT technician' : 'Technician');
/** The same in the middle of a sentence: “a technician”, “an IT technician”. */
export const aTechnician = (state: GameState) => (ownsTech(state, 'personalComputer') ? 'an IT technician' : 'a technician');

// --- One day in the office ---

/**
 * Each worker in turn takes the job in the worst state and works down the list
 * until their day is used up. `work` does up to `points` of work on a job and
 * returns how much it used; a job is done when it uses less than it was given.
 */
function assign<T>(
  workers: Employee[],
  perDay: number,
  jobs: T[],
  roomOf: (job: T) => RentedRoom,
  work: (job: T, points: number) => number,
  /** Workers already placed (at a desk) and how many stand in each room (#513). */
  placed: { ids: Set<string>; occupied: Map<string, number> } = { ids: new Set(), occupied: new Map() },
): void {
  // Where workers are shown is spread out: each takes the room on the list, worst
  // first, with the fewest of their role. The work itself keeps its order.
  const rooms = [...new Set(jobs.map((job) => roomOf(job).roomId))];
  const occupied = placed.occupied;
  let next = 0;
  for (const worker of workers) {
    let points = workRate(worker) * perDay;
    if (!placed.ids.has(worker.id)) {
      if (next < jobs.length) {
        let best = rooms[0]!;
        for (const id of rooms) if ((occupied.get(id) ?? 0) < (occupied.get(best) ?? 0)) best = id;
        occupied.set(best, (occupied.get(best) ?? 0) + 1);
        worker.location = best;
      } else worker.location = null;
    }
    while (next < jobs.length && points > 0) {
      const used = work(jobs[next]!, points);
      if (used < points) next += 1;
      points -= used;
    }
  }
}

function clean(draft: GameState): void {
  const dirty = draft.rooms.filter((r) => r.cleanliness < 100).sort((a, b) => a.cleanliness - b.cleanliness);
  assign(staffIn(draft, 'cleaner'), CLEANLINESS.cleanerPerDay, dirty, (room) => room, (room, points) => {
    const used = Math.min(points, 100 - room.cleanliness);
    room.cleanliness += used;
    return used;
  });
}

/** A switch board or a server rack that is nearly gone (0.25.0, #632, #634): a board takes a floor off the air, a rack a channel. */
const isUrgentBoard = (item: Furniture) => (item.type === 'switchBoard' || item.type === 'serverRack') && item.condition <= WEAR.boardFirstBelow;

function repair(draft: GameState): void {
  const worn = wearingItems(draft)
    .filter(({ item }) => item.condition < 100)
    // A switch board that is nearly gone goes first (0.25.0, #632): one board can take a floor off the air.
    .sort((a, b) => Number(isUrgentBoard(b.item)) - Number(isUrgentBoard(a.item)) || a.item.condition - b.item.condition);
  const crew = crewing(draft);
  // A technician who works a desk is in its room (0.16.0), placed first and counted there (#513).
  const posts = new Map(crewPosts(draft).map((post) => [post.key, post.roomId]));
  const placed = { ids: new Set<string>(), occupied: new Map<string, number>() };
  for (const [key, id] of crew.posts) {
    const technician = draft.employees.find((e) => e.id === id);
    if (!technician) continue;
    technician.location = posts.get(key) ?? technician.location;
    placed.ids.add(id);
    if (technician.location) placed.occupied.set(technician.location, (placed.occupied.get(technician.location) ?? 0) + 1);
  }
  assign(staffIn(draft, 'technician'), WEAR.technicianPerDay * (1 - crew.used), worn, (job) => job.room, ({ item }, points) => {
    const used = Math.min(points, 100 - item.condition);
    item.condition += used;
    return used;
  }, placed);
}

function maintain(draft: GameState): void {
  const faulty = draft.rooms.filter((r) => r.issue);
  assign(staffIn(draft, 'maintenance'), 1, faulty, (room) => room, (room, points) => {
    if (!room.issue) return 0;
    const used = Math.min(points, room.issue.workLeft);
    room.issue.workLeft -= used;
    if (room.issue.workLeft <= 0) room.issue = null;
    return used;
  });
}

/** Now and then the lighting or heating fails in one of the rooms. */
function breakBuilding(draft: GameState, rng: Rng): void {
  const sound = draft.rooms.filter((r) => r.type && !r.issue);
  if (rng.next() >= sound.length * ISSUES.dailyChancePerRoom) return;
  const room = rng.pick(sound);
  room.issue = { kind: rng.pick(['lighting', 'heating'] as const), workLeft: ISSUES.work };
  if (staffIn(draft, 'maintenance').length > 0) return;
  addMessage(draft, 'warning', `The ${room.issue.kind} has failed in ${room.name}. Morale there suffers until maintenance staff fix it.`, undefined, undefined, 'maintenance', 'upkeep');
}

/**
 * Daily: rooms get dirtier and equipment wears, support staff put right what
 * they can, and everyone's morale drifts toward what their workplace deserves.
 */
export function runUpkeep(draft: GameState, rng: Rng, desked: Desks): void {
  const wasClean = new Set(draft.rooms.filter((r) => r.cleanliness >= CLEANLINESS.warnBelow));
  const worked = wearingItems(draft).filter(({ item }) => !isBroken(item));

  for (const room of draft.rooms) room.cleanliness = Math.max(0, room.cleanliness - dirtPerDay(draft, room, desked));
  for (const { room, item } of worked) item.condition = Math.max(0, item.condition - wearPerDay(room));
  breakBuilding(draft, rng);

  for (const e of draft.employees) if (SUPPORT_ROLES.includes(e.role)) e.location = null;
  clean(draft);
  repair(draft);
  maintain(draft);

  for (const room of draft.rooms) {
    if (wasClean.has(room) && room.cleanliness < CLEANLINESS.warnBelow) {
      const advice = staffIn(draft, 'cleaner').length > 0 ? 'your cleaners can’t keep up' : 'hire a cleaner';
      addMessage(draft, 'warning', `${room.name} is getting dirty. Work and morale there suffer: ${advice}.`, undefined, undefined, 'cleaner', 'upkeep');
    }
    const broken = worked.filter((w) => w.room === room && isBroken(w.item));
    if (broken.length === 0) continue;
    if (room.type === 'switchRoom') {
      addMessage(draft, 'danger', `The switch board in ${room.name} has broken down. The studios wired to it are off the air until ${aTechnician(draft)} repairs it.`, undefined, undefined, 'technician');
      continue;
    }
    if (room.type === 'library' && broken.some((w) => w.item.type === 'serverRack')) {
      addMessage(draft, 'danger', `The server rack in ${room.name} has broken down. The channel it carried is off the air, and the PCs on it work like typewriters, until ${aTechnician(draft)} repairs it.`, undefined, undefined, 'technician');
      continue;
    }
    const what = broken.length === 1 ? 'An item has' : `${broken.length} items have`;
    const effect = room.type === 'office' ? 'Nobody can work at a broken workstation' : 'Shows made here lose quality';
    addMessage(draft, 'danger', `${what} broken down in ${room.name}. ${effect} until ${aTechnician(draft)} repairs it.`, undefined, undefined, 'technician');
  }

  const shared = sharedMorale(draft, desked);
  const guarded = guardedHosts(draft, desked);
  const apart = apartPeople(draft, desked);
  for (const e of draft.employees) e.morale += (moraleTarget(draft, e, desked, shared, guarded, apart) - e.morale) * MORALE.rate;
}
