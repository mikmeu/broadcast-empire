// A TV station and produced TV shows for the tests of broadcasting and recording: a rich company with a TV channel in the Capital.

import { getGenre, type GenreId } from '../config/genres';
import type { RoomType } from '../config/office';
import { buyLicense, createChannel, createShow, hire, scheduleShow, setChannelManager, setRoomType, type ActionResult } from './actions';
import { addMissingEquipment, autoPlaceFurniture, rentRoom, setUpMasterControl, setUpPostRoom } from './fixtures';
import { sensibleBot } from './bots';
import { createInitialState } from './newGame';
import { unlockAll } from './unlocks';
import { isManager } from './office';
import type { GameState, Person } from './state';

export function ok(result: ActionResult): GameState & { lastId?: string } {
  if (!result.ok) throw new Error(result.error);
  return Object.assign(result.state, { lastId: result.id });
}
const logo = { shape: 'square' as const, color: '#000', initials: 'TV' };

/** Hires a made-up person and gives them a desk in office L (floor 2). */
export function hireWithDesk(state: GameState, person: Partial<Person> & Pick<Person, 'role'>): GameState & { lastId?: string } {
  let s = structuredClone(state);
  const id = `p-tv-${s.nextId++}`;
  s.candidates.push({ id, name: 'Test Person', skill: 80, salary: 2_000, specialties: [], fame: 0, department: null, ...person });
  s = ok(hire(s, id));
  if (!s.rooms.some((r) => r.roomId === 'L')) s = ok(setRoomType(ok(rentRoom(s, 'L')), 'L', 'office'));
  // A manager's desk goes in the management office the station already has.
  if (isManager(person.role)) s = ok(autoPlaceFurniture(s, s.rooms.find((r) => r.type === 'managementOffice')!.roomId, 'managerDesk'));
  else if (person.role !== 'host') s = ok(autoPlaceFurniture(s, 'L', 'workstation'));
  return Object.assign(s, { lastId: id });
}

/** The sensible bot's radio station plus a rich company with a TV channel in the Capital and a library. */
export function tvStation(): GameState & { tvId: string } {
  let s: GameState & { lastId?: string } = structuredClone(unlockAll(sensibleBot(createInitialState(1))));
  s.money = 5_000_000;
  s.floorsUnlocked = 2;
  s = ok(createChannel(s, { name: 'Test TV', logo, medium: 'tv' }));
  const tvId = s.lastId!;
  s = ok(buyLicense(s, tvId, 'capital'));
  s = hireWithDesk(s, { role: 'channelManager' });
  s = ok(setChannelManager(s, tvId, s.lastId!));
  // The titles come by post (0.17.0).
  s = ok(addMissingEquipment(ok(setRoomType(ok(setUpPostRoom(ok(rentRoom(s, 'K')))), 'K', 'library')), 'K'));
  // A second channel goes out through a master control room (0.16.0).
  s = ok(setUpMasterControl(s));
  return Object.assign(s, { tvId });
}

/** A produced TV show with a studio, host and full staff, scheduled in a slot (none for `null`). */
export function producedTvShow(
  state: GameState & { tvId: string },
  genre: GenreId,
  room: string,
  type: RoomType,
  staff: number,
  slot: number | null,
): GameState & { tvId: string; lastId?: string } {
  let s = ok(addMissingEquipment(ok(setRoomType(ok(rentRoom(state, room)), room, type)), room));
  s = hireWithDesk(s, { role: 'host', specialties: [genre] });
  const hostId = s.lastId!;
  const staffIds: string[] = [];
  for (let i = 0; i < staff; i++) {
    // News, sports and talk shows are crewed by journalists (#700), a medior of the show's beat.
    const beat = getGenre(genre).beat;
    s = hireWithDesk(s, beat ? { role: 'journalist', seniority: 'medior', beat } : { role: 'production' });
    staffIds.push(s.lastId!);
  }
  s = ok(createShow(s, { name: 'Produced', genre, hostId, staffIds, studioId: room }));
  const showId = s.lastId!;
  if (slot !== null) s = ok(scheduleShow(s, state.tvId, slot, showId));
  return Object.assign(s, { tvId: state.tvId, lastId: showId });
}
