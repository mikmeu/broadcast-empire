// The live room (0.25.0, #614): a small room with a microphone stand, a keyboard, a guitar and an audio mixer, wall to
// wall with a radio studio. The music shows made in the studio next door are then more appealing, the more so with a
// good audio engineer on the station, and while one is on a band plays in the room (see `visitors` in office/layout.ts).
// Pairing is built as the weather studio's is (sim/weather.ts). The numbers are in LIVE_ROOM in config/balance.ts. This
// file imports no broadcasting code; broadcast.ts and the screens call into it.

import { LIVE_ROOM } from '../config/balance';
import { getGenre } from '../config/genres';
import { inOrder, isFurnished, sharesWall } from './office';
import type { GameState, RentedRoom, Show } from './state';

/** The live room of each radio studio, by the studio's room id: live rooms go in the order of the building, and each serves one radio studio next door that has none yet. A live room that is not furnished serves nothing. */
export function livePairs(state: GameState): Map<string, RentedRoom> {
  const paired = new Map<string, RentedRoom>();
  for (const room of inOrder(state.rooms.filter((r) => r.type === 'liveRoom' && isFurnished(r)))) {
    const studio = inOrder(state.rooms.filter((r) => r.type === 'radioStudio')).find((r) => !paired.has(r.roomId) && sharesWall(r, room));
    if (studio) paired.set(studio.roomId, room);
  }
  return paired;
}

/** The live room of a radio studio, if it has one next door. */
export const liveRoomOf = (state: GameState, studioId: string) => livePairs(state).get(studioId);

/** The studio a live room serves, if any. */
export function liveStudioServed(state: GameState, liveId: string): RentedRoom | undefined {
  for (const [studioId, room] of livePairs(state)) if (room.roomId === liveId) return state.rooms.find((r) => r.roomId === studioId);
  return undefined;
}

/** Whether a show is one a live room helps: a music show of the studio, not a bought title. */
export const isLiveShow = (show: Pick<Show, 'genre'>) => getGenre(show.genre).group === 'Music';

/** How well the audio engineer plays up the band: their skill (0 with none at a desk) as a rate, at most LIVE_ROOM.maxCrew. */
export const liveRate = (engineerSkill: number) => Math.max(0, Math.min(LIVE_ROOM.maxCrew, engineerSkill / 100));

/** The lift of a show: only a music show made in a studio with a live room, not a bought title. 1 for anything else. */
export function liveAppeal(show: Pick<Show, 'genre' | 'studioId'>, engineerSkill: number, bought: boolean, pairs: ReadonlyMap<string, RentedRoom>): number {
  if (bought || !show.studioId || !isLiveShow(show) || !pairs.has(show.studioId)) return 1;
  return 1 + (LIVE_ROOM.lift - 1) * liveRate(engineerSkill);
}
