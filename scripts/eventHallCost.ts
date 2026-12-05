// Measures what an event playing out in the hall costs the office per beat (#537): the time `peopleOnFloor` takes for one beat of a hall of 4 and
// of 8 blocks of seating, with and without an event, seated, in a break and with everyone leaving.
// Usage: npx tsx scripts/eventHallCost.ts
//
// It measures the work of the beat in Node, not the drawing: the people on a floor are the same list the 3D office draws, so frame time follows
// from this and the number of figures drawn (see scripts/frameRate.ts for the frame time itself, in a browser).

import { DAY_BEATS, beatOfHour, peopleAt, peopleOnFloor } from '../src/office/layout';
import { buildRoom, type ActionResult } from '../src/sim/actions';
import { toCalendarDate, toDay } from '../src/sim/calendar';
import { sensibleBot } from '../src/sim/bots';
import { addMissingEquipment, autoPlaceFurniture, ownEventFixture, stockHall } from '../src/sim/fixtures';
import { createInitialState } from '../src/sim/newGame';
import { eventHosts } from '../src/sim/ownEvents';
import { proposeRoom } from '../src/sim/rooms';
import type { GameState } from '../src/sim/state';
import { tick } from '../src/sim/tick';
import { unlockAll } from '../src/sim/unlocks';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function hall(blocks: number, withEvent: boolean): { s: GameState; id: string } {
  let s = createInitialState(1);
  for (let day = 0; day < 30; day++) s = tick(sensibleBot(s));
  s = unlockAll({ ...s, money: 50_000_000 });
  const built = buildRoom(s, { ...proposeRoom(s, 1, 'eventHall')!, type: 'eventHall' });
  if (!built.ok) throw new Error(built.error);
  s = ok(addMissingEquipment(built.state, built.id!));
  // A bigger hall than the building would let you rent, so that eight blocks fit: only the size of the crowd is measured.
  if (blocks > 4) s = { ...s, rooms: s.rooms.map((r) => (r.roomId === built.id ? { ...r, w: 24, h: 12 } : r)) };
  for (let n = 2; n < blocks; n++) s = ok(autoPlaceFurniture(s, built.id!, 'audienceSeating'));
  // What the audience needs (#538): the bars and stalls with their queues and servers, and toilets to go to.
  s = stockHall(s, built.id!, { bars: Math.ceil(blocks / 2), stalls: Math.ceil(blocks / 3), toilets: blocks > 4 ? 0 : blocks });
  const channel = s.channels[0]!;
  const { year, month } = toCalendarDate(s.day);
  const day = toDay(year, month, 1);
  const events = withEvent ? [ownEventFixture({ day, status: 'planned', channelId: channel.id, venue: built.id!, hostId: eventHosts(s, channel)[0]?.id ?? null })] : [];
  return { s: { ...s, day, ownEvents: events }, id: built.id! };
}

const moments: [string, number][] = [['seated', 15], ['in a break', 13.25], ['leaving', 20.75]];
const time = (s: GameState, hour: number, repeat = 20): number => {
  // A beat is worked out once per state: a fresh copy of the state each time, so nothing is cached, and the beat before it as well.
  const beat = beatOfHour(hour) + 100 * DAY_BEATS;
  const start = performance.now();
  for (let i = 0; i < repeat; i++) {
    const copy = { ...s };
    peopleOnFloor(copy, 1, beat);
  }
  return (performance.now() - start) / repeat;
};

console.log('blocks  moment      people  without (ms)  with event (ms)');
for (const blocks of [4, 8]) {
  const plain = hall(blocks, false);
  const played = hall(blocks, true);
  for (const [name, hour] of moments) {
    const people = peopleAt(played.s, beatOfHour(hour) + 100 * DAY_BEATS).size;
    console.log(`${String(blocks).padEnd(7)} ${name.padEnd(11)} ${String(people).padEnd(7)} ${time(plain.s, hour).toFixed(2).padStart(12)}  ${time(played.s, hour).toFixed(2).padStart(15)}`);
  }
}
