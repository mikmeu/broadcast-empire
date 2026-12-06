import { describe, expect, it } from 'vitest';
import { connectStudio, drawCable, releaseRoom, removeCable, sellFurniture, type ActionResult } from './actions';
import { cableChain, cableCheck, cablesToDraw, cables, isDrawn, studioConnected, withEveryCable } from './control';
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
    expect(refused('video:ctl', 'antenna')).toBe('A mixer goes to master control.');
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
