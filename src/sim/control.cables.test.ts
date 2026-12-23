import { describe, expect, it } from 'vitest';
import { connectStudio, drawCable, releaseRoom, removeCable, sellFurniture, type ActionResult } from './actions';
import { cableChain, cableCheck, cableDebt, cablePlan, cablesToDraw, cables, isDrawn, pruneWires, studioConnected, studioOnBrokenBoard, wiredCameras, withEveryCable } from './control';
import { createInitialState } from './newGame';
import type { Furniture, GameState, RentedRoom } from './state';
import type { FurnitureType, RoomType } from '../config/office';
import { layoutChain } from '../ui/cableLayout';

let n = 0;
const item = (type: FurnitureType): Furniture => ({ id: `f${++n}`, type, x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });

/** A room at a place in the building, with its furniture, as the sim keeps it. */
function room(id: string, type: RoomType, floor: number, x: number, y: number, w: number, h: number, kit: FurnitureType[]): RentedRoom {
  return { roomId: id, name: id, type, floor, x, y, w, h, door: { x, z: y }, furniture: kit.map(item), cleanliness: 100, issue: null };
}

const tvKit: FurnitureType[] = ['camera', 'camera', 'studioLights', 'studioLights', 'newsDesk'];
const controlKit: FurnitureType[] = ['controlDesk', 'audioMixer'];
const mcrKit: FurnitureType[] = ['mcrDesk', 'monitorWall'];

function game(rooms: RentedRoom[], extra: Partial<GameState> = {}): GameState {
  return { ...structuredClone(createInitialState(1)), rooms, ...extra };
}
const onAir = () => true;
const wiredAll = withEveryCable;
const ok = (r: ActionResult): GameState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const ids = (c: ReturnType<typeof cableChain>) => c.links.map((l) => `${l.from}>${l.to}`);

describe('the chain of the cables (#371)', () => {
  const tv = () => [room('tv', 'tvNewsStudio', 1, 0, 0, 5, 5, tvKit), room('ctl', 'controlRoom', 1, 5, 0, 3, 5, controlKit), room('mcr', 'masterControl', 1, 8, 0, 3, 5, mcrKit)];

  it('a TV studio: each camera to the video mixer, both mixers to master control, then the antenna', () => {
    const s = game(tv());
    const chain = cableChain(s, onAir);
    const cams = s.rooms[0]!.furniture.filter((f) => f.type === 'camera').map((f) => `camera:${f.id}>video:ctl`);
    expect(ids(chain)).toEqual(['video:ctl>mcr:mcr', 'audio:ctl>mcr:mcr', ...cams, 'mcr:mcr>antenna']);
    expect(chain.points.some((p) => p.kind === 'dish')).toBe(false);
  });

  it('the dish comes with the uplink', () => {
    const chain = cableChain(game(tv(), { techs: ['satelliteUplink'] as GameState['techs'] }), onAir);
    expect(ids(chain)).toContain('mcr:mcr>dish');
  });

  it('without a master control room the mixers have nothing to be drawn to', () => {
    const s = game(tv().slice(0, 2));
    const chain = cableChain(s, onAir);
    expect(ids(chain).every((id) => id.startsWith('camera:'))).toBe(true);
    expect(chain.points.map((p) => p.kind)).toContain('antenna');
    expect(cables(wiredAll(s), onAir)).toEqual([]);
  });

  it('a missing unit is a marked point', () => {
    const rooms = tv();
    rooms[1]!.furniture = [];
    const chain = cableChain(game(rooms), onAir);
    expect(chain.points.filter((p) => p.missing).map((p) => p.kind)).toEqual(['video', 'audio']);
  });

  it('a radio studio is one point, or goes through the mixer it borrows', () => {
    const own = game([room('r', 'radioStudio', 1, 0, 0, 3, 3, ['mixingDesk', 'onAirLight']), room('mcr', 'masterControl', 1, 8, 0, 3, 5, mcrKit)]);
    expect(ids(cableChain(own, onAir))[0]).toBe('studio:r>mcr:mcr');
    const lent = game([room('r', 'radioStudio', 1, 0, 0, 3, 3, ['onAirLight']), room('ctl', 'controlRoom', 1, 3, 0, 3, 3, ['audioMixer']), room('mcr', 'masterControl', 1, 8, 0, 3, 5, mcrKit)]);
    const chain = cableChain(lent, onAir);
    const mixer = lent.rooms[1]!.furniture[0]!.id;
    expect(ids(chain).slice(0, 2)).toEqual([`studio:r>audio:${mixer}`, `audio:${mixer}>mcr:mcr`]);
  });

  it('a weather studio sends its camera to the video mixer of the news studio it serves', () => {
    const weather = room('w', 'weatherStudio', 1, 0, 5, 3, 5, ['greenScreen', 'weatherDesk', 'camera', 'studioLights']);
    const s = game([...tv(), weather]);
    const camera = weather.furniture.find((f) => f.type === 'camera')!.id;
    expect(ids(cableChain(s, onAir))).toContain(`camera:${camera}>video:ctl`);
  });

  it('every line has the colour of the cable of its room', () => {
    const s = wiredAll(game(tv()));
    const list = cables(s, onAir);
    const chain = cableChain(s, onAir);
    const control = list.find((c) => c.from === 'ctl')!.status;
    const master = list.find((c) => c.from === 'mcr')!.status;
    for (const link of chain.links) expect(link.status).toBe(link.from.startsWith('mcr:') ? master : control);
  });

  it('nothing is drawn with no cables', () => {
    expect(cableChain(game([]), onAir)).toEqual({ points: [], links: [] });
  });
});

describe('the layout of the drawing (#371)', () => {
  const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  function building(floors: number, studios: number) {
    const rooms: RentedRoom[] = [room('mcr', 'masterControl', 1, 40, 0, 3, 5, mcrKit)];
    for (let f = 1; f <= floors; f++) {
      for (let k = 0; k < studios; k++) {
        rooms.push(room(`tv${f}-${k}`, 'tvNewsStudio', f, k * 10, 10, 5, 5, tvKit), room(`ctl${f}-${k}`, 'controlRoom', f, k * 10 + 5, 10, 3, 5, controlKit));
      }
    }
    const s = game(rooms);
    const layout = layoutChain(cableChain(s, onAir), rooms.map((r) => r.roomId), (f) => (f === null ? 'Roof' : `Floor ${f}`), (id) => id);
    return { s, layout };
  }

  for (const [floors, studios] of [[1, 1], [5, 4]] as const) {
    it(`nothing overlaps on ${floors} floor(s) with ${studios} studio(s) each`, () => {
      const { layout } = building(floors, studios);
      for (const group of [layout.bands, layout.rooms, layout.points]) {
        for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) expect(overlap(group[i]!, group[j]!), `${i} ${j}`).toBe(false);
      }
      for (const p of layout.points) {
        const inside = layout.rooms.filter((r) => p.x >= r.x && p.x + p.w <= r.x + r.w && p.y >= r.y && p.y + p.h <= r.y + r.h);
        expect(inside).toHaveLength(1);
        expect(layout.bands.some((b) => p.y >= b.y && p.y + p.h <= b.y + b.h)).toBe(true);
      }
      for (const line of layout.lines) for (const [x, y] of line.path) expect(x >= 0 && x <= layout.width && y >= 0 && y <= layout.height).toBe(true);
      for (const line of layout.lines) {
        line.path.slice(1).forEach(([x, y], i) => expect(x === line.path[i]![0] || y === line.path[i]![1]).toBe(true));
      }
    });
  }

  it('the roof is on top and the floors go down', () => {
    const { layout } = building(3, 1);
    expect(layout.bands.map((b) => b.label)).toEqual(['Roof', 'Floor 3', 'Floor 2', 'Floor 1']);
  });
});

describe('cables you draw yourself (#516)', () => {
  const tv = () => [room('tv', 'tvNewsStudio', 1, 0, 0, 5, 5, tvKit), room('ctl', 'controlRoom', 1, 5, 0, 3, 5, controlKit), room('mcr', 'masterControl', 1, 8, 0, 3, 5, mcrKit)];
  const camerasOf = (s: GameState) => s.rooms[0]!.furniture.filter((f) => f.type === 'camera').map((f) => `camera:${f.id}`);

  it('nothing is connected until it is drawn', () => {
    const s = game(tv());
    expect(cables(s, onAir)).toEqual([]);
    expect(studioConnected(s, s.rooms[0]!)).toBe(false);
    // Two mixers, two cameras and the antenna.
    expect(cablesToDraw(s)).toBe(5);
    expect(cableChain(s, onAir).links.every((l) => !l.drawn && l.due)).toBe(true);
  });

  it('a TV studio is connected with both mixers and the cameras it needs; an extra camera is optional', () => {
    let s = game(tv());
    s.rooms[0]!.furniture.push(item('camera'));
    const [a, b, extra] = camerasOf(s);
    for (const [from, to] of [['video:ctl', 'mcr:mcr'], ['audio:ctl', 'mcr:mcr'], [a!, 'video:ctl']] as const) s = ok(drawCable(s, from, to));
    expect(studioConnected(s, s.rooms[0]!)).toBe(false);
    s = ok(drawCable(s, 'video:ctl', b!));
    expect(studioConnected(s, s.rooms[0]!)).toBe(true);
    expect(cables(s, onAir).map((c) => `${c.from}>${c.to}`)).toEqual(['ctl>mcr']);
    // The extra camera is not due, and the antenna cable is still to draw.
    expect(cablesToDraw(s)).toBe(1);
    expect(cableChain(s, onAir).links.find((l) => l.from === extra)).toMatchObject({ drawn: false, due: false });
    s = ok(drawCable(s, 'mcr:mcr', 'antenna'));
    expect(cables(s, onAir).map((c) => `${c.from}>${c.to}`)).toEqual(['ctl>mcr', 'mcr>antenna']);
    expect(cablesToDraw(s)).toBe(0);
  });

  it('a radio studio goes to master control, or through the mixer it borrows', () => {
    const own = game([room('r', 'radioStudio', 1, 0, 0, 3, 3, ['mixingDesk', 'onAirLight']), room('mcr', 'masterControl', 1, 8, 0, 3, 5, mcrKit)]);
    expect(studioConnected(own, own.rooms[0]!)).toBe(false);
    expect(studioConnected(ok(drawCable(own, 'mcr:mcr', 'studio:r')), own.rooms[0]!)).toBe(true);
    const lent = game([room('r', 'radioStudio', 1, 0, 0, 3, 3, ['onAirLight']), room('ctl', 'controlRoom', 1, 3, 0, 3, 3, ['audioMixer']), room('mcr', 'masterControl', 1, 8, 0, 3, 5, mcrKit)]);
    const mixer = `audio:${lent.rooms[1]!.furniture[0]!.id}`;
    const half = ok(drawCable(lent, 'studio:r', mixer));
    expect(studioConnected(half, half.rooms[0]!)).toBe(false);
    expect(studioConnected(ok(drawCable(half, mixer, 'mcr:mcr')), half.rooms[0]!)).toBe(true);
  });

  it('draws a line from either end, and refuses a wrong one with a reason', () => {
    const s = game(tv());
    const [cam] = camerasOf(s);
    expect(isDrawn(ok(drawCable(s, 'video:ctl', cam!)), cam!, 'video:ctl')).toBe(true);
    const refused = (a: string, b: string) => {
      const r = drawCable(s, a, b);
      return r.ok ? null : r.error;
    };
    expect(refused(cam!, 'mcr:mcr')).toBe('A camera goes to the video mixer of its control room.');
    expect(refused('video:ctl', 'antenna')).toBe('A mixer goes to master control, or to a switch board.');
    expect(refused('mcr:mcr', 'dish')).toBe('That is not there any more.');
    expect(refused('antenna', 'mcr:mcr')).toBeNull();
    expect(refused('camera:nothing', 'video:ctl')).toBe('That is not there any more.');
    const again = ok(drawCable(s, cam!, 'video:ctl'));
    expect(drawCable(again, cam!, 'video:ctl')).toMatchObject({ ok: false });
  });

  it('a camera belongs to the control room next door', () => {
    const second = [room('tv2', 'tvNewsStudio', 1, 0, 6, 5, 5, tvKit), room('ctl2', 'controlRoom', 1, 5, 6, 3, 5, controlKit)];
    const s = game([...tv(), ...second]);
    const camera = s.rooms[3]!.furniture.find((f) => f.type === 'camera')!;
    expect(cableCheck(s, `camera:${camera.id}`, 'video:ctl')).toEqual({ ok: false, error: 'This camera belongs to the control room next door.' });
  });

  it('removes a drawn cable', () => {
    const s = ok(drawCable(game(tv()), 'video:ctl', 'mcr:mcr'));
    expect(isDrawn(ok(removeCable(s, 'mcr:mcr', 'video:ctl')), 'video:ctl', 'mcr:mcr')).toBe(false);
    expect(removeCable(game(tv()), 'video:ctl', 'mcr:mcr')).toMatchObject({ ok: false });
  });

  it('a cable goes with what it ran to: a sold camera, a camera moved away, a released room', () => {
    let s = wiredAll(game(tv()));
    const [cam, other] = s.rooms[0]!.furniture.filter((f) => f.type === 'camera');
    s = ok(sellFurniture(s, 'tv', cam!.id));
    expect(isDrawn(s, `camera:${cam!.id}`, 'video:ctl')).toBe(false);
    expect(isDrawn(s, `camera:${other!.id}`, 'video:ctl')).toBe(true);
    const bare = game([room('r', 'radioStudio', 1, 0, 0, 3, 3, []), room('mcr', 'masterControl', 1, 8, 0, 3, 5, mcrKit)]);
    bare.wires = [{ from: 'studio:r', to: 'mcr:mcr' }];
    expect(ok(releaseRoom(bare, 'r')).wires).toEqual([]);
  });

  describe('the button that connects a studio', () => {
    const rooms = () => [...tv(), room('r', 'radioStudio', 1, 0, 6, 3, 3, ['mixingDesk', 'onAirLight'])];

    it('is refused before level 13', () => {
      expect(connectStudio(game(rooms()), 'r')).toMatchObject({ ok: false });
    });

    it('draws the lines of one studio up to master control and no further', () => {
      const s = ok(connectStudio(game(rooms(), { unlocked: ['connectStudio'] }), 'tv'));
      expect(studioConnected(s, s.rooms[0]!)).toBe(true);
      expect(studioConnected(s, s.rooms[3]!)).toBe(false);
      expect(isDrawn(s, 'mcr:mcr', 'antenna')).toBe(false);
      expect(s.wires).toHaveLength(4);
      expect(connectStudio(s, 'tv')).toMatchObject({ ok: false });
    });

    it('says what is missing', () => {
      const noMcr = game([...tv().slice(0, 2)], { unlocked: ['connectStudio'] });
      const r = connectStudio(noMcr, 'tv');
      expect(r).toMatchObject({ ok: false, error: 'Build a master control room first: the cables go to it.' });
      const noControl = game([tv()[0]!, tv()[2]!], { unlocked: ['connectStudio'] });
      expect(connectStudio(noControl, 'tv')).toMatchObject({ ok: false, error: 'This studio has no control room next door yet.' });
    });
  });
});

describe('ceiling microphones on the cables (#625)', () => {
  const kit: FurnitureType[] = [...tvKit, 'ceilingMic'];
  const tv = () => [room('tv', 'tvNewsStudio', 1, 0, 0, 5, 5, kit), room('ctl', 'controlRoom', 1, 5, 0, 3, 5, controlKit), room('mcr', 'masterControl', 1, 8, 0, 3, 5, mcrKit)];
  const micOf = (s: GameState) => `mic:${s.rooms[0]!.furniture.find((f) => f.type === 'ceilingMic')!.id}`;

  it('a microphone has a line to the audio mixer of its control room, and counts among the cables to draw', () => {
    const s = game(tv());
    const mic = micOf(s);
    expect(cableChain(s, onAir).links.map((l) => `${l.from}>${l.to}`)).toContain(`${mic}>audio:ctl`);
    expect(cableChain(s, onAir).points.find((p) => p.id === mic)).toMatchObject({ kind: 'mic', room: 'tv' });
    // Two mixers, two cameras, a microphone and the antenna.
    expect(cablesToDraw(s)).toBe(6);
    expect(cablesToDraw(wiredAll(s))).toBe(0);
  });

  it('a studio is not connected until its microphone is', () => {
    let s = game(tv());
    const mic = micOf(s);
    const cameras = s.rooms[0]!.furniture.filter((f) => f.type === 'camera').map((f) => `camera:${f.id}`);
    for (const [from, to] of [['video:ctl', 'mcr:mcr'], ['audio:ctl', 'mcr:mcr'], [cameras[0]!, 'video:ctl'], [cameras[1]!, 'video:ctl']] as const) s = ok(drawCable(s, from, to));
    expect(studioConnected(s, s.rooms[0]!)).toBe(false);
    s = ok(drawCable(s, 'audio:ctl', mic));
    expect(isDrawn(s, mic, 'audio:ctl')).toBe(true);
    expect(studioConnected(s, s.rooms[0]!)).toBe(true);
  });

  it('refuses a microphone drawn to the wrong end, with a reason', () => {
    const s = game(tv());
    expect(cableCheck(s, micOf(s), 'mcr:mcr')).toEqual({ ok: false, error: 'A microphone goes to the audio mixer of its control room.' });
    expect(cableCheck(s, micOf(s), 'video:ctl')).toMatchObject({ ok: false });
    expect(cableCheck(s, 'audio:ctl', micOf(s))).toMatchObject({ ok: true, from: micOf(s), to: 'audio:ctl' });
  });

  it('a microphone stops nothing while a game from before is given time for it', () => {
    const s = game(tv(), { grace: { ceilingMics: 100 }, day: 10 });
    expect(cablesToDraw(s)).toBe(5);
    let wired = s;
    for (const [from, to] of [['video:ctl', 'mcr:mcr'], ['audio:ctl', 'mcr:mcr']] as const) wired = ok(drawCable(wired, from, to));
    for (const f of wired.rooms[0]!.furniture.filter((x) => x.type === 'camera')) wired = ok(drawCable(wired, `camera:${f.id}`, 'video:ctl'));
    expect(studioConnected(wired, wired.rooms[0]!)).toBe(true);
    expect(studioConnected({ ...wired, day: 200 }, wired.rooms[0]!)).toBe(false);
  });
});

describe('switch boards (#631)', () => {
  // Master control at the west end; the studio's control room 40 tiles east, its mixers at x 41. A 1 × 2 switch room's middle is 0.5 across and 1 down.
  const base = () => [room('tv', 'tvNewsStudio', 1, 43, 0, 5, 5, tvKit), room('ctl', 'controlRoom', 1, 40, 0, 3, 5, controlKit), room('mcr', 'masterControl', 1, 0, 0, 3, 5, mcrKit)];
  const board = (id: string, x: number, floor = 1, y = 0) => room(id, 'switchRoom', floor, x, y, 1, 2, ['switchBoard']);
  const cameras = (s: GameState) => s.rooms[0]!.furniture.filter((f) => f.type === 'camera').map((f) => `camera:${f.id}`);

  it('a mixer within 15 tiles of a board may be wired to it, one at 16 may not', () => {
    const at15 = game([...base(), board('sw', 26)]);
    expect(cableCheck(at15, 'video:ctl', 'board:sw')).toEqual({ ok: true, from: 'video:ctl', to: 'board:sw' });
    const at16 = game([...base(), board('sw', 25)]);
    expect(cableCheck(at16, 'video:ctl', 'board:sw')).toEqual({ ok: false, error: expect.stringMatching(/^This mixer is \d+ tiles from this switch board\. A cable reaches 15\. Build a switch board within 15 tiles of it\.$/) });
  });

  it('a board takes the cables of its own floor only', () => {
    const s = game([...base(), board('sw', 41, 2)]);
    expect(cableCheck(s, 'video:ctl', 'board:sw')).toEqual({ ok: false, error: 'This mixer is on another floor than this switch board. A cable only runs along one floor.' });
    // The board goes up to master control from any floor.
    expect(cablePlan(game([...base(), board('sw', 41, 2)])).needs.map((n) => `${n.from}>${n.to}`)).toContain('board:sw>mcr:mcr');
  });

  it('a mixer in reach of master control goes straight there and needs no board', () => {
    const near = [room('tv', 'tvNewsStudio', 1, 8, 5, 5, 5, tvKit), room('ctl', 'controlRoom', 1, 5, 5, 3, 5, controlKit), room('mcr', 'masterControl', 1, 0, 0, 3, 5, mcrKit), board('sw', 4, 1, 12)];
    const s = game(near);
    expect(cableCheck(s, 'video:ctl', 'mcr:mcr')).toMatchObject({ ok: true });
    expect(cableCheck(s, 'video:ctl', 'board:sw')).toEqual({ ok: false, error: 'Master control is in reach of this mixer: it goes straight there.' });
    expect(cablesToDraw(s)).toBe(5);
  });

  it('a mixer out of reach of master control is refused it, and told to use a board', () => {
    const s = game(base());
    expect(cableCheck(s, 'video:ctl', 'mcr:mcr')).toEqual({ ok: false, error: expect.stringMatching(/^This mixer is \d+ tiles from master control\. A cable reaches 15\. Build a switch board within 15 tiles of it\.$/) });
  });

  it('says which end is on another floor, and when a board is built but out of reach (#784)', () => {
    const upstairs = game([room('tv', 'tvNewsStudio', 2, 43, 0, 5, 5, tvKit), room('ctl', 'controlRoom', 2, 40, 0, 3, 5, controlKit), room('mcr', 'masterControl', 1, 0, 0, 3, 5, mcrKit)]);
    expect(cableCheck(upstairs, 'video:ctl', 'mcr:mcr')).toEqual({ ok: false, error: 'This mixer is on another floor than master control. A cable only runs along one floor.' });
    const far = game([...base(), board('sw', 100)]);
    expect(cableCheck(far, 'video:ctl', 'mcr:mcr')).toEqual({ ok: false, error: expect.stringMatching(/tiles from master control\. A cable reaches 15\. No switch board is within 15 tiles of it: build one closer\.$/) });
  });

  it('with no board in reach each mixer counts one cable and its studio is short', () => {
    const s = game(base());
    const debt = cableDebt(s);
    // Two cameras, the two mixers that have nowhere to go, and the antenna.
    expect(debt.count).toBe(5);
    expect(debt.short.get('tv')).toBe(4);
    expect(cablePlan(s).far.map((f) => f.unit)).toEqual(['video:ctl', 'audio:ctl']);
  });

  it('a mixer with two boards in reach counts one cable, whichever it uses, and only the nearest is due', () => {
    let s = game([...base(), board('far', 28), board('near', 36)]);
    expect(cablePlan(s).needs.filter((n) => n.from === 'video:ctl').map((n) => n.to)).toEqual(['board:near', 'board:far']);
    const before = cableDebt(s);
    expect(before.due.has('video:ctl>board:near')).toBe(true);
    expect(before.due.has('video:ctl>board:far')).toBe(false);
    expect(before.count).toBe(5);
    s = ok(drawCable(s, 'video:ctl', 'board:far'));
    // The far board serves it now: the board's line on is due, the near line is not.
    const after = cableDebt(s);
    expect(after.due.has('video:ctl>board:near')).toBe(false);
    expect(after.due.has('board:far>mcr:mcr')).toBe(true);
    expect(after.count).toBe(5);
  });

  it('a studio is connected through a board whose line goes on to master control', () => {
    let s = wiredAll(game([...base(), board('sw', 36)]));
    expect(studioConnected(s, s.rooms[0]!)).toBe(true);
    expect(isDrawn(s, 'video:ctl', 'board:sw')).toBe(true);
    expect(isDrawn(s, 'video:ctl', 'mcr:mcr')).toBe(false);
    expect(cablesToDraw(wiredAll(s))).toBe(0);
    s = ok(removeCable(s, 'board:sw', 'mcr:mcr'));
    expect(studioConnected(s, s.rooms[0]!)).toBe(false);
    // The cable of the office runs to the board, and from the board to master control.
    const wired = wiredAll(game([...base(), board('sw', 36)]));
    expect(cables(wired, onAir).filter((c) => c.to !== 'antenna').map((c) => `${c.from}>${c.to}${c.toRoom ? `:${c.toRoom}` : ''}`)).toEqual(['ctl>board:sw', 'sw>mcr']);
  });

  it('draws the line of a board to master control once a mixer goes to it, and not before', () => {
    let s = game([...base(), board('sw', 36)]);
    expect(cableDebt(s).due.has('board:sw>mcr:mcr')).toBe(false);
    s = ok(drawCable(s, 'video:ctl', 'board:sw'));
    expect(cableDebt(s).due.has('board:sw>mcr:mcr')).toBe(true);
  });

  it('the button of one studio draws its board line and the line of the board on', () => {
    const s = ok(connectStudio(game([...base(), board('far', 28), board('sw', 36)], { unlocked: ['connectStudio'] }), 'tv'));
    // Two mixers to the nearest board, the two cameras, and the line of the board on to master control.
    expect(s.wires).toHaveLength(5);
    expect(isDrawn(s, 'video:ctl', 'board:sw')).toBe(true);
    expect(isDrawn(s, 'video:ctl', 'board:far')).toBe(false);
    expect(isDrawn(s, 'board:sw', 'mcr:mcr')).toBe(true);
    expect(studioConnected(s, s.rooms[0]!)).toBe(true);
  });

  it('a board that is sold takes its lines with it', () => {
    let s = wiredAll(game([...base(), board('sw', 36)]));
    const piece = s.rooms.find((r) => r.roomId === 'sw')!.furniture[0]!;
    s = ok(sellFurniture(s, 'sw', piece.id));
    expect(s.wires.some((w) => w.from.startsWith('board:') || w.to.startsWith('board:'))).toBe(false);
    expect(studioConnected(s, s.rooms[0]!)).toBe(false);
  });

  it('a radio studio out of reach goes to a board too, and the ones that borrow a mixer through it', () => {
    const own = game([room('r', 'radioStudio', 1, 40, 0, 3, 3, ['mixingDesk', 'onAirLight']), room('mcr', 'masterControl', 1, 0, 0, 3, 5, mcrKit), board('sw', 36)]);
    expect(cablePlan(own).needs.map((n) => `${n.from}>${n.to}`)).toContain('studio:r>board:sw');
    expect(studioConnected(wiredAll(own), own.rooms[0]!)).toBe(true);
    const lent = game([room('r', 'radioStudio', 1, 40, 0, 3, 3, ['onAirLight']), room('ctl', 'controlRoom', 1, 43, 0, 3, 3, ['audioMixer']), room('mcr', 'masterControl', 1, 0, 0, 3, 5, mcrKit), board('sw', 36)]);
    const mixer = lent.rooms[1]!.furniture[0]!.id;
    expect(cablePlan(lent).needs.map((n) => `${n.from}>${n.to}`)).toEqual(expect.arrayContaining([`studio:r>audio:${mixer}`, `audio:${mixer}>board:sw`]));
    expect(studioConnected(wiredAll(lent), lent.rooms[0]!)).toBe(true);
  });

  it('a game from before keeps its direct lines while its grace lasts, and loses them after', () => {
    const rooms = base();
    let s = game(rooms, { grace: { switchBoards: 100 }, day: 10 });
    expect(cablePlan(s).far).toEqual([]);
    for (const [from, to] of [['video:ctl', 'mcr:mcr'], ['audio:ctl', 'mcr:mcr']] as const) s = ok(drawCable(s, from, to));
    for (const camera of cameras(s)) s = ok(drawCable(s, camera, 'video:ctl'));
    expect(studioConnected(s, s.rooms[0]!)).toBe(true);
    expect(cableDebt(s).count).toBe(1);
    // The grace is over: the direct lines no longer count, and the studio is short of a board.
    const later = { ...s, day: 200 };
    expect(studioConnected(later, later.rooms[0]!)).toBe(false);
    expect(cableDebt(later).short.get('tv')).toBe(2);
    pruneWires(later);
    expect(isDrawn(later, 'video:ctl', 'mcr:mcr')).toBe(false);
    expect(isDrawn(later, cameras(later)[0]!, 'video:ctl')).toBe(true);
  });

  it('while its grace lasts a game may wire a mixer to a board already, and the direct line stops being due', () => {
    let s = game([...base(), board('sw', 36)], { grace: { switchBoards: 100 }, day: 10 });
    expect(cableDebt(s).due.has('video:ctl>mcr:mcr')).toBe(true);
    s = ok(drawCable(s, 'video:ctl', 'board:sw'));
    expect(cableDebt(s).due.has('video:ctl>mcr:mcr')).toBe(false);
  });
});

describe('a switch board that breaks down (#632)', () => {
  const base = () => [room('tv', 'tvNewsStudio', 1, 43, 0, 5, 5, tvKit), room('ctl', 'controlRoom', 1, 40, 0, 3, 5, controlKit), room('mcr', 'masterControl', 1, 0, 0, 3, 5, mcrKit)];
  const board = (id: string, x: number) => room(id, 'switchRoom', 1, x, 0, 1, 2, ['switchBoard']);
  const breakBoard = (s: GameState, id: string) => {
    s.rooms.find((r) => r.roomId === id)!.furniture[0]!.condition = 0;
  };

  it('a broken board takes its studios off the air, and the board repaired brings them back', () => {
    const s = wiredAll(game([...base(), board('sw', 36)]));
    expect(studioConnected(s, s.rooms[0]!)).toBe(true);
    breakBoard(s, 'sw');
    expect(studioConnected(s, s.rooms[0]!)).toBe(false);
    expect(studioOnBrokenBoard(s, s.rooms[0]!)).toBe(true);
    expect(cables(s, onAir).filter((c) => c.to !== 'antenna')).toEqual([]);
    s.rooms.find((r) => r.roomId === 'sw')!.furniture[0]!.condition = 100;
    expect(studioConnected(s, s.rooms[0]!)).toBe(true);
    expect(studioOnBrokenBoard(s, s.rooms[0]!)).toBe(false);
  });

  it('a mixer drawn to a second board in reach keeps the studio on', () => {
    const s = wiredAll(game([...base(), board('far', 28), board('near', 36)]));
    s.wires!.push({ from: 'video:ctl', to: 'board:far' }, { from: 'audio:ctl', to: 'board:far' }, { from: 'board:far', to: 'mcr:mcr' });
    breakBoard(s, 'near');
    expect(studioConnected(s, s.rooms[0]!)).toBe(true);
    expect(studioOnBrokenBoard(s, s.rooms[0]!)).toBe(false);
    expect(cables(s, onAir).some((c) => c.toRoom === 'far')).toBe(true);
  });

  it('keeps the lines drawn to a broken board, and the count of cables to draw', () => {
    const s = wiredAll(game([...base(), board('sw', 36)]));
    const before = cableDebt(s).count;
    const wires = s.wires!.length;
    breakBoard(s, 'sw');
    pruneWires(s);
    expect(s.wires!.length).toBe(wires);
    expect(cableDebt(s).count).toBe(before);
    expect(cablePlan(s).far).toEqual([]);
    expect(cablePlan(s).points.find((p) => p.id === 'board:sw')!.broken).toBe(true);
  });

  it('is not on a broken board when the studio is simply not wired', () => {
    const s = game([...base(), board('sw', 36)]);
    breakBoard(s, 'sw');
    expect(studioOnBrokenBoard(s, s.rooms[0]!)).toBe(false);
  });
});

describe('security cameras on the cables (#633)', () => {
  // The security room at the west end holds its desk and a wall of monitors; its middle is at (1.5, 2.5).
  const security = () => room('sec', 'securityRoom', 1, 0, 0, 3, 5, ['securityDesk', 'securityMonitors']);
  const hall = (id: string, x: number, floor = 1) => room(id, 'office', floor, x, 0, 3, 3, ['securityCamera']);
  const board = (id: string, x: number, floor = 1) => room(id, 'switchRoom', floor, x, 0, 1, 2, ['switchBoard']);
  const cam = (s: GameState, roomId: string) => `seccam:${s.rooms.find((r) => r.roomId === roomId)!.furniture[0]!.id}`;
  const wiredIn = (s: GameState) => wiredCameras(s).length;

  it('a camera within 15 tiles of the monitors goes straight to the security room', () => {
    const s = game([security(), hall('near', 10)]);
    expect(cableCheck(s, cam(s, 'near'), 'security:sec')).toEqual({ ok: true, from: cam(s, 'near'), to: 'security:sec' });
    expect(wiredIn(s)).toBe(0);
    expect(wiredIn(wiredAll(s))).toBe(1);
  });

  it('a camera out of reach goes through a board, and the board goes on to the security room', () => {
    const s = game([security(), hall('far', 30), board('sw', 22)]);
    expect(cableCheck(s, cam(s, 'far'), 'security:sec')).toEqual({ ok: false, error: expect.stringMatching(/^This camera is \d+ tiles from the security room\. A cable reaches 15\. /) });
    expect(cableCheck(s, cam(s, 'far'), 'board:sw')).toEqual({ ok: true, from: cam(s, 'far'), to: 'board:sw' });
    expect(cableCheck(s, 'board:sw', 'security:sec')).toEqual({ ok: true, from: 'board:sw', to: 'security:sec' });
    // The camera alone is not enough: the board needs its line to the security room.
    const half = structuredClone(s);
    half.wires = [{ from: cam(s, 'far'), to: 'board:sw' }];
    expect(wiredIn(half)).toBe(0);
    expect(wiredIn(wiredAll(s))).toBe(1);
  });

  it('a camera that has a board and the room in reach refuses the board', () => {
    const s = game([security(), hall('near', 10), board('sw', 8)]);
    expect(cableCheck(s, cam(s, 'near'), 'board:sw')).toEqual({ ok: false, error: 'The security room is in reach of this camera: it goes straight there.' });
  });

  it('a broken board blinds the cameras behind it, and the lines stay', () => {
    const s = wiredAll(game([security(), hall('far', 30), board('sw', 22)]));
    expect(wiredIn(s)).toBe(1);
    const wires = s.wires!.length;
    s.rooms.find((r) => r.roomId === 'sw')!.furniture[0]!.condition = 0;
    pruneWires(s);
    expect(wiredIn(s)).toBe(0);
    expect(s.wires!.length).toBe(wires);
  });

  it('a camera on another floor, or too far from every board, is far and counts one cable', () => {
    const upstairs = game([security(), hall('up', 5, 2)]);
    expect(cablePlan(upstairs).far).toEqual([{ unit: cam(upstairs, 'up'), owner: 'security' }]);
    expect(cableDebt(upstairs).count).toBe(1);
    expect(cableDebt(upstairs).short.get('security')).toBe(1);
    expect(cableCheck(upstairs, cam(upstairs, 'up'), 'security:sec')).toMatchObject({ ok: false });
    expect(cableDebt(wiredAll(upstairs)).count).toBe(1);
  });

  it('an unwired camera counts one cable and its line is due, and none once it is wired', () => {
    const s = game([security(), hall('near', 10)]);
    const debt = cableDebt(s);
    expect(debt.count).toBe(1);
    expect(debt.due.has(`${cam(s, 'near')}>security:sec`)).toBe(true);
    expect(cableDebt(wiredAll(s)).count).toBe(0);
  });

  it('a camera through a board is one cable until it is drawn to a board, then the board line to the security room is due', () => {
    const s = game([security(), hall('far', 30), board('sw', 22)]);
    expect(cableDebt(s).count).toBe(1);
    const half = structuredClone(s);
    half.wires = [{ from: cam(s, 'far'), to: 'board:sw' }];
    expect(cableDebt(half).count).toBe(1);
    expect(cableDebt(half).due.has('board:sw>security:sec')).toBe(true);
    expect(cableDebt(wiredAll(s)).count).toBe(0);
  });

  it('waits while the cameras are in grace', () => {
    const s = game([security(), hall('near', 10), hall('up', 5, 2)], { grace: { securityCameras: 50 }, day: 1 });
    expect(cableDebt(s).count).toBe(0);
    expect(cableDebt({ ...s, day: 60 }).count).toBe(2);
  });

  it('has no point for a camera while there is no security room', () => {
    const s = game([hall('near', 10)]);
    expect(cablePlan(s).points.some((p) => p.kind === 'seccam')).toBe(false);
    expect(cableDebt(s).count).toBe(0);
  });

  it('the point of the monitors is missing while the room has none', () => {
    const s = game([room('sec', 'securityRoom', 1, 0, 0, 3, 5, ['securityDesk']), hall('near', 10)]);
    expect(cablePlan(s).points.find((p) => p.id === 'security:sec')!.missing).toBe(true);
    expect(cablePlan(game([security(), hall('near', 10)])).points.find((p) => p.id === 'security:sec')!.missing).toBe(false);
  });

  it('gives the reasons a camera or a board can not go somewhere', () => {
    const s = game([security(), hall('near', 10), board('sw', 8), room('ctl', 'controlRoom', 1, 20, 0, 3, 5, controlKit)]);
    expect(cableCheck(s, cam(s, 'near'), 'antenna')).toEqual({ ok: false, error: 'A security camera goes to the security room, or to a switch board.' });
    expect(cableCheck(s, 'board:sw', 'antenna')).toEqual({ ok: false, error: 'A switch board takes one line on to master control, one to the security room and one to a server.' });
  });

  it('shows the wired cameras as cables in the office', () => {
    const s = wiredAll(game([security(), hall('far', 30), board('sw', 22)]));
    const lines = cables(s, onAir).filter((c) => c.to === 'security');
    expect(lines).toEqual([
      { from: 'far', to: 'security', toRoom: 'sw', status: 'idle' },
      { from: 'sw', to: 'security', toRoom: 'sec', status: 'idle' },
    ]);
  });

  it('keeps the lines to cameras that are still there when one is sold, and takes away the rest', () => {
    const s = wiredAll(game([security(), hall('near', 10)]));
    s.rooms.find((r) => r.roomId === 'near')!.furniture = [];
    pruneWires(s);
    expect(s.wires).toEqual([]);
  });
});
