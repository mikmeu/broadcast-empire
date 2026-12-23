// The cables (0.16.0) and the roof they run to.

import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useContext, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { CORE, FLOOR, coreFrame, coreOf, coreTurn, partsOf, type Building } from '../../config/office';
import { wallPieces } from '../buildingPieces';
import { BuildingKit } from './BuildingKit';
import { doorTiles, findRoom, isTvStudio, roomName } from '../../sim/office';
import { cableChain, isDrawn, studioConnected, type Cable, type ChainLink, type ChainPoint } from '../../sim/control';
import { channelOffAirReason } from '../../sim/broadcast';
import type { GameState, RentedRoom } from '../../sim/state';
import { ownsTech } from '../../sim/tech';
import { cableSpot } from '../cableSpots';
import type { CableDraw } from './props';
import { HELICOPTER_ROTOR_AT, HELICOPTER_TAIL_AT, ROOF_ASSETS, type Part } from '../assets';
import { execHelicopterHoursOf, helicopterHoursOf } from '../day';
import { airConditioningOf, ANTENNA_Z, DISH_Z, flightAt, helipadSpot, hourOfDay, secondHelipadSpot, type HelipadSpot } from '../helipad';
import { siteOfGame } from '../sites';
import { PartMesh } from './Room';
import { Town } from './Town';
import { Shape, World, useRedraw } from './frame';
import { type Materials } from './materials';


/**
 * The shaft the cables run up through (0.16.0): in the corner of the hall by
 * the stairs, on every floor and up onto the roof.
 */
const riserOf = (building: Building) => {
  // The corner of the hall at the front, on the stairs' side.
  const { x, z } = coreFrame(building).point(CORE.hall.x + CORE.w + 0.25, CORE.hall.y + 0.25);
  return { x, z };
};

/**
 * The way a cable runs from the door of its room to the shaft, as points: along
 * the corridor of the wing the room is in, out to the hub just outside the hall
 * (in a building with a courtyard along the west wing as well), and across the
 * hall to the shaft. `n` spreads the cables over the width of the corridor.
 */
function cableRoute(building: Building, room: { x: number; y: number; w: number; h: number }, door: [number, number], n: number): [number, number][] {
  const { point } = coreFrame(building);
  const riser = riserOf(building);
  const off = (n % 3) * 0.14 - 0.14;
  const lane = building.lanes.find((l) => room.x >= l.area.x && room.y >= l.area.y && room.x + room.w <= l.area.x + l.area.w && room.y + room.h <= l.area.y + l.area.h);
  // The hub is just outside the back of the hall, on the line of the entrance.
  const outside = point(CORE.w + 0.5, CORE.entry.y + 0.5 + off);
  if (building.core.faces !== 'w') {
    // Facing north or south, the line of the entrance runs along z: out of the corridor to the hub, then down it to the shaft.
    const to = [outside.x, riser.z] as [number, number];
    if (lane?.along === 'y') return [door, [lane.corridor + 0.5 + off, door[1]], [lane.corridor + 0.5 + off, outside.z], [outside.x, outside.z], to, [riser.x, riser.z]];
    const across = (lane?.corridor ?? FLOOR.corridorY) + 0.5 + off;
    return [door, [door[0], across], [outside.x, across], [outside.x, outside.z], to, [riser.x, riser.z]];
  }
  const hub = outside.x;
  const row = outside.z;
  if (lane?.along === 'y') return [door, [lane.corridor + 0.5 + off, door[1]], [lane.corridor + 0.5 + off, row], [riser.x, row], [riser.x, riser.z]];
  const along = (lane?.corridor ?? FLOOR.corridorY) + 0.5 + off;
  return [door, [door[0], along], [hub, along], [hub, row], [riser.x, row], [riser.x, riser.z]];
}

/** How high the cables run: just above the floor, where they can be seen from the camera. */
const CABLE_Y = 0.1;

/** The color of a cable: live while it carries a channel on the air, cut where it should and can't, idle while nothing goes through it. */
const cableMaterial = (materials: Materials, status: Cable['status']) => (status === 'live' ? materials.good : status === 'cut' ? materials.bad : materials.metalMid);

/** A straight stretch of cable between two points on a floor, as a thin bar. */
function CableRun({ from, to, y = CABLE_Y, thick = 0.1, material, onClick }: { from: [number, number]; to: [number, number]; y?: number; thick?: number; material: THREE.Material; onClick?: () => void }) {
  const [x1, z1] = from;
  const [x2, z2] = to;
  const length = Math.hypot(x2 - x1, z2 - z1);
  if (length < 1e-6) return null;
  return (
    <mesh
      position={[(x1 + x2) / 2, y, (z1 + z2) / 2]}
      rotation={[0, -Math.atan2(z2 - z1, x2 - x1), 0]}
      material={material}
      onClick={onClick && ((e) => (e.stopPropagation(), onClick()))}
    >
      <boxGeometry args={[length + thick, thick, thick]} />
    </mesh>
  );
}

/** The cable states that go up the shaft from a floor or come down to it, worst first: what the shaft is colored by. */
const worst = (statuses: Cable['status'][]): Cable['status'] | null => (statuses.includes('cut') ? 'cut' : statuses.includes('live') ? 'live' : statuses.length > 0 ? 'idle' : null);

/**
 * The cables on a floor (0.16.0): from the door of every studio (for a TV
 * studio, of its control room) and of the master control room along the
 * corridor to the shaft by the stairs, which takes them to the master control
 * room and up to the roof. Each is colored by what it carries, and the room it
 * starts in is marked on the floor in the same color.
 */
export function CableLayer({ game, floor, materials, draw }: { game: GameState; floor: number; materials: Materials; draw?: CableDraw }) {
  const chain = useMemo(() => cableChain(game, (channel) => channelOffAirReason(game, channel) === null), [game]);
  /** The drawn cable that was clicked: it has a Remove button. */
  const [cut, setCut] = useState<string | null>(null);
  const spots =useMemo(() => new Map(chain.points.map((p) => [p.id, cableSpot(game, p.id)])), [game, chain]);
  const building = useContext(Shape);
  const riser = riserOf(building);
  const drawn = chain.links.filter((l) => l.drawn);
  const isUp = (l: ChainLink) => l.to.startsWith('mcr:') || l.to === 'antenna' || l.to === 'dish';
  const mcr = chain.points.find((p) => p.kind === 'mcr');
  const mcrRoom = mcr?.room ? findRoom(game, mcr.room) : undefined;
  const roomOf = (id: string) => {
    const point = chain.points.find((p) => p.id === id);
    return point?.room ? findRoom(game, point.room) : undefined;
  };
  const doorOf = (room: RentedRoom | undefined): [number, number] | null => {
    const outside = room ? doorTiles(room, room.door)?.outside[0] : undefined;
    return outside ? [outside[0] + 0.5, outside[1] + 0.5] : null;
  };
  /** From a piece to the door of its room: along the way that goes through the wall the door is in. */
  const toDoor = (at: { x: number; z: number }, room: RentedRoom, door: [number, number]): [number, number][] => {
    const sideways = door[1] < room.y || door[1] > room.y + room.h;
    return [[at.x, at.z], sideways ? [door[0], at.z] : [at.x, door[1]], door];
  };
  const shaft = worst(drawn.filter(isUp).map((l) => l.status));
  // What the rooms that send are marked with on the floor, and what master control carries.
  const marked = new Map<string, Cable['status']>();
  const mcrStatus = worst(drawn.filter((l) => l.to === mcr?.id || l.from === mcr?.id).map((l) => l.status));
  const lines = drawn.filter((l) => !l.to.startsWith('mcr:') && l.to !== 'antenna' && l.to !== 'dish');
  const ups = drawn.filter((l) => l.to.startsWith('mcr:'));
  const upHere = ups.filter((l) => spots.get(l.from)?.floor === floor);
  for (const l of ups) {
    const room = roomOf(l.from);
    if (room && room.floor === floor) marked.set(room.roomId, worst([l.status, marked.get(room.roomId) ?? l.status])!);
  }
  const mcrOnFloor = mcrRoom?.floor === floor && mcrStatus !== null;
  const mcrDoor = doorOf(mcrRoom);
  const mcrSpot = mcr ? spots.get(mcr.id) : null;
  if (mcrOnFloor && mcrRoom && mcrStatus) marked.set(mcrRoom.roomId, mcrStatus);
  // The loose ends: a line that is needed and not drawn ends in a plug.
  const loose = [...new Set(chain.links.filter((l) => l.due).map((l) => l.from))].flatMap((id) => {
    const spot = spots.get(id);
    return spot && spot.floor === floor ? [{ id, spot }] : [];
  });
  // A studio that is not connected has a coil of cable at its door.
  const coils = game.rooms.flatMap((room) => {
    if (room.floor !== floor || !mcr) return [];
    const studio = isTvStudio(room.type) || room.type === 'radioStudio' || room.type === 'radioTalkStudio';
    const open = studio ? !studioConnected(game, room) : room.roomId === mcr.room && !isDrawn(game, mcr.id, 'antenna');
    const door = doorOf(room);
    return open && door ? [{ room, door, studio }] : [];
  });
  const plugs = draw ? chain.points.flatMap((p) => (spots.get(p.id)?.floor === floor ? [{ id: p.id, spot: spots.get(p.id)!, label: pointLabel(game, p) }] : [])) : [];
  return (
    <group>
      {lines.map((l) => {
        const a = spots.get(l.from);
        const b = spots.get(l.to);
        if (!a || !b || a.floor !== floor || b.floor !== floor) return null;
        const route: [number, number][] = [[a.x, a.z], [b.x, a.z], [b.x, b.z]];
        return (
          <group key={`${l.from}>${l.to}`}>
            {route.slice(1).map((to, k) => (
              <CableRun key={k} from={route[k]!} to={to} y={0.14} thick={cut === key(l) ? 0.18 : 0.1} material={cableMaterial(materials, l.status)} onClick={draw && (() => setCut(key(l)))} />
            ))}
            {draw && cut === key(l) && <RemoveButton at={route[1]!} link={l} draw={draw} done={() => setCut(null)} />}
          </group>
        );
      })}
      {upHere.map((l, i) => {
        const room = roomOf(l.from)!;
        const door = doorOf(room);
        const a = spots.get(l.from)!;
        if (!door) return null;
        const material = cableMaterial(materials, l.status);
        const route = [...toDoor(a, room, door), ...cableRoute(building, room, door, i).slice(1)];
        return (
          <group key={`${l.from}>${l.to}`}>
            {route.slice(1).map((to, k) => (
              <CableRun key={k} from={route[k]!} to={to} thick={cut === key(l) ? 0.18 : 0.1} material={material} onClick={draw && (() => setCut(key(l)))} />
            ))}
            {draw && cut === key(l) && <RemoveButton at={route[1]!} link={l} draw={draw} done={() => setCut(null)} />}
          </group>
        );
      })}
      {mcrOnFloor && mcrRoom && mcrDoor && mcrSpot && mcrStatus && (
        <group>
          {(() => {
            const route = [...cableRoute(building, mcrRoom, mcrDoor, 0).reverse(), ...toDoor(mcrSpot, mcrRoom, mcrDoor).reverse().slice(1)];
            return route.slice(1).map((to, k) => <CableRun key={k} from={route[k]!} to={to} material={cableMaterial(materials, mcrStatus)} thick={0.16} />);
          })()}
        </group>
      )}
      {[...marked].map(([id, status]) => {
        const room = findRoom(game, id);
        if (!room) return null;
        const material = cableMaterial(materials, status);
        return (
          <group key={`mark-${id}`}>
            {partsOf(room).map((part, n) => (
              <mesh key={n} position={[part.x + part.w / 2, 0.03, part.y + part.h / 2]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[part.w - 0.3, part.h - 0.3]} />
                <meshBasicMaterial color={material.color} transparent opacity={0.22} depthWrite={false} />
              </mesh>
            ))}
          </group>
        );
      })}
      {shaft && (
        <mesh position={[riser.x, 1.5, riser.z]} material={cableMaterial(materials, shaft)}>
          <boxGeometry args={[0.24, 3, 0.24]} />
        </mesh>
      )}
      {loose.map(({ id, spot }) => (
        <LooseEnd key={`loose-${id}`} at={[spot.x, spot.z]} materials={materials} />
      ))}
      {coils.map(({ room, door, studio }) => (
        <group key={`coil-${room.roomId}`}>
          <LooseCoil at={door} materials={materials} />
          {studio && draw?.onConnect && (
            <Html position={[door[0], 0.6, door[1]]} center zIndexRange={[6, 0]}>
              <div className="o3-plug-wrap" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
                <button type="button" className="o3-connect" data-sound="none" onClick={() => draw.onConnect?.(room.roomId)}>
                  Connect this studio
                </button>
              </div>
            </Html>
          )}
        </group>
      ))}
      {draw && plugs.map((p) => <PlugButton key={p.id} id={p.id} at={[p.spot.x, p.spot.z]} label={p.label} draw={draw} />)}
    </group>
  );
}

const key = (l: ChainLink) => `${l.from}>${l.to}`;

/** The button over a cable that was clicked in the office: it takes the cable away. */
function RemoveButton({ at, link, draw, done }: { at: [number, number]; link: ChainLink; draw: CableDraw; done: () => void }) {
  return (
    <Html position={[at[0], 0.7, at[1]]} center zIndexRange={[6, 0]}>
      <div className="o3-plug-wrap" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="o3-connect"
          data-sound="none"
          onClick={() => {
            draw.onRemove(link.from, link.to);
            done();
          }}
          onKeyDown={(e) => e.key === 'Escape' && done()}
        >
          Remove cable
        </button>
      </div>
    </Html>
  );
}

/** What a point is called, for the label of its plug: the unit, and the room it is in. */
function pointLabel(game: GameState, point: ChainPoint): string {
  const kind = { camera: 'Camera', mic: 'Microphone', video: 'Video mixer', audio: 'Audio mixer', studio: 'Radio studio', board: 'Switch board', seccam: 'Security camera', security: 'Camera monitors', server: 'Server', pc: 'PC', mcr: 'Master control', antenna: 'Antenna', dish: 'Dish' }[point.kind];
  return point.room ? `${kind} in ${roomName(game, point.room)}` : kind;
}

/** The round plug above a piece, that you click to start a cable, and again to end it: it lights up where the cable may go, and dims where it may not. */
function PlugButton({ id, at, label, draw, y = 1.5 }: { id: string; at: [number, number]; label: string; draw: CableDraw; y?: number }) {
  const picked = draw.picked === id;
  const role = picked ? 'picked' : draw.allowed ? (draw.allowed.has(id) ? 'ok' : 'dim') : '';
  const note = draw.message?.at === id ? draw.message.text : null;
  return (
    <Html position={[at[0], y, at[1]]} center zIndexRange={[6, 0]}>
      <div className="o3-plug-wrap" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
        <button type="button" className={`o3-plug ${role}`} data-sound="none" aria-label={label} aria-pressed={picked} title={role === 'dim' ? (draw.whyNot?.(id) ?? label) : label} onClick={() => draw.onPlug(id)} />
        {note && (
          <span className="o3-plug-note" role="status">
            {note}
          </span>
        )}
      </div>
    </Html>
  );
}

/** A cable that stops short, with a yellow plug at its end. */
function LooseEnd({ at, materials }: { at: [number, number]; materials: Materials }) {
  const end: [number, number] = [at[0] + 0.55, at[1] + 0.2];
  return (
    <group>
      <CableRun from={at} to={end} y={0.14} thick={0.07} material={materials.metalMid} />
      <mesh position={[end[0] + 0.1, 0.14, end[1]]} material={materials.warn}>
        <boxGeometry args={[0.2, 0.14, 0.14]} />
      </mesh>
    </group>
  );
}

/** The loose cable of a studio that is not connected: a coil on the floor at its door, with a yellow plug. */
function LooseCoil({ at, materials }: { at: [number, number]; materials: Materials }) {
  return (
    <group position={[at[0], 0.08, at[1]]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={materials.metalMid}>
        <torusGeometry args={[0.24, 0.05, 6, 20]} />
      </mesh>
      <mesh position={[0.32, 0, 0.1]} material={materials.warn}>
        <boxGeometry args={[0.2, 0.14, 0.14]} />
      </mesh>
    </group>
  );
}

/**
 * The cables on the roof (0.16.0): up the shaft beside the stairs and across to the antenna, and to the dish once there is one. A line that is not
 * drawn ends in a loose cable with a yellow plug (#548).
 */
function RoofCables({ game, materials, antenna, dish, draw }: { game: GameState; materials: Materials; antenna: [number, number]; dish: [number, number]; draw?: CableDraw }) {
  const chain = useMemo(() => cableChain(game, (channel) => channelOffAirReason(game, channel) === null), [game]);
  const RISER = riserOf(useContext(Shape));
  const [cut, setCut] = useState<string | null>(null);
  const ends =[['antenna', antenna], ['dish', dish]] as const;
  return (
    <group>
      {ends.map(([end, [x, z]]) => {
        const point = chain.points.find((p) => p.id === end);
        if (!point) return null;
        const link = chain.links.find((l) => l.to === end && l.drawn);
        const material = link ? cableMaterial(materials, link.status) : null;
        return (
          <group key={end}>
            {link && material && (
              <>
                <mesh position={[RISER.x, 0.4, RISER.z]} material={material}>
                  <boxGeometry args={[0.24, 0.8, 0.24]} />
                </mesh>
                {([[[RISER.x, RISER.z], [RISER.x, z + 0.9]], [[RISER.x, z + 0.9], [x, z + 0.9]], [[x, z + 0.9], [x, z]]] as [number, number][][]).map(([a, b], k) => (
                  <CableRun key={k} from={a!} to={b!} y={0.18} thick={cut === end ? 0.18 : 0.1} material={material} onClick={draw && (() => setCut(end))} />
                ))}
                {draw && cut === end && <RemoveButton at={[x, z + 0.9]} link={link} draw={draw} done={() => setCut(null)} />}
              </>
            )}
            {!link && <LooseEnd at={[x, z + 0.9]} materials={materials} />}
            {draw && <PlugButton id={end} at={[x, z]} label={pointLabel(game, point)} draw={draw} y={2.4} />}
          </group>
        );
      })}
    </group>
  );
}

/**
 * The traffic helicopter (0.22.0, #395): on the pad, and over the town in the hours of its flights (`helicopterHoursOf`), where
 * it climbs from the pad, circles twice and comes down again. The rotors turn while it is off the pad. With motion reduced
 * (`still`) it stays on the pad. It only reads the game and the clock of the world.
 */
function Helicopter({ game, still, materials, pad, executive = false }: { game: GameState; still: boolean; materials: Materials; pad: HelipadSpot; executive?: boolean }) {
  const building = useContext(Shape);
  const { hours } = useContext(World);
  const body = useRef<THREE.Group>(null);
  const rotor = useRef<THREE.Group>(null);
  const tail = useRef<THREE.Group>(null);
  const windows = useMemo(() => (executive ? execHelicopterHoursOf(game) : helicopterHoursOf(game)), [game, executive]);
  // The executive helicopter (0.25.0, #674) is its own model, on the second pad, in the lunch hours.
  const bodyParts = executive ? ROOF_ASSETS.executiveHelicopter : ROOF_ASSETS.helicopter;
  useFrame((_, delta) => {
    const node = body.current;
    if (!node) return;
    const at = still ? flightAt(building, pad, [], 0) : flightAt(building, pad, windows, hourOfDay(hours()));
    node.position.set(at.x, at.y, at.z);
    node.rotation.y = at.yaw;
    if (at.airborne && rotor.current && tail.current) {
      rotor.current.rotation.y += delta * 28;
      tail.current.rotation.x += delta * 34;
    }
  });
  return (
    <group ref={body} position={[pad.x, 0, pad.z]}>
      {bodyParts.map((part, i) => (
        <PartMesh key={i} part={part} materials={materials} />
      ))}
      <group ref={rotor} position={HELICOPTER_ROTOR_AT}>
        {ROOF_ASSETS.helicopterRotor.map((part, i) => (
          <PartMesh key={i} part={part} materials={materials} />
        ))}
      </group>
      <group ref={tail} position={HELICOPTER_TAIL_AT}>
        {ROOF_ASSETS.helicopterTail.map((part, i) => (
          <PartMesh key={i} part={part} materials={materials} />
        ))}
      </group>
    </group>
  );
}

/** The slab of a roof: a trim edge and a top, one for each wing of the building. */
export function RoofSlab({ building, materials }: { building: Building; materials: Materials }) {
  return (
    <>
      {building.wings.map((wing, n) => (
        <group key={n}>
          <mesh position={[wing.x + wing.w / 2, -0.2, wing.y + wing.h / 2]} material={materials.trim} receiveShadow>
            <boxGeometry args={[wing.w + 0.6, 0.4, wing.h + 0.6]} />
          </mesh>
          <mesh position={[wing.x + wing.w / 2, 0.02, wing.y + wing.h / 2]} material={materials.facade} receiveShadow>
            <boxGeometry args={[wing.w, 0.1, wing.h]} />
          </mesh>
        </group>
      ))}
    </>
  );
}

/**
 * The roof of the office (0.15.0), above its top floor: a flat roof with a low
 * wall around it, the housings of the stairs and the lifts, and the antenna the
 * company broadcasts from. Once the satellite uplink is researched a dish stands
 * beside it. It is there to look at: nothing on it is bought or placed.
 */
export function Roof({ game, still, materials, cables, cableDraw }: { game: GameState; still: boolean; materials: Materials; cables?: boolean; cableDraw?: CableDraw }) {
  const building = useContext(Shape);
  const { stairs, lifts } = coreOf(building);
  const { point } = coreFrame(building);
  /** The door onto the roof is in the side of the stairs' housing that faces the hall. */
  const roofDoor = point(1.5, CORE.stairs.h + 0.01);
  const label = point(1.2, CORE.entry.y + 0.5);
  useRedraw([game.techs, materials, cables, cableDraw?.picked, cableDraw?.message]);
  const pad = useMemo(() => helipadSpot(building), [building]);
  const second = useMemo(() => (game.executiveHelicopter ? secondHelipadSpot(building) : null), [building, game.executiveHelicopter]);
  // The Building Kit's plain wall (#305), a low edge all the way round.
  const edge = useMemo(() => wallPieces(building, { plain: true, shut: true }), [building]);
  const edgeTones = useMemo(() => ({ facade: materials.trim, trim: materials.trim, glass: materials.glass }), [materials]);
  const parts = (key: string, list: Part[], at: [number, number]) => (
    <group key={key} position={[at[0], 0, at[1]]}>
      {list.map((part, i) => (
        <PartMesh key={i} part={part} materials={materials} />
      ))}
    </group>
  );
  return (
    <group>
      <Town floor={building.floors + 1} seed={game.seed} site={siteOfGame(game)} game={game} still={still} materials={materials} />
      <RoofSlab building={building} materials={materials} />
      {/* The low wall around it, and round the courtyard. */}
      <BuildingKit pieces={edge} y={0} high={0.5} tones={edgeTones} shadow />
      {/* The housings over the stairs and the lifts, with a door onto the roof and the machinery of the lifts. */}
      {[stairs, lifts].map((core, n) => (
        <mesh key={n} position={[core.x + core.w / 2, 0.8, core.y + core.h / 2]} material={materials.facade} castShadow receiveShadow>
          <boxGeometry args={[core.w, 1.6, core.h]} />
        </mesh>
      ))}
      <mesh position={[roofDoor.x, 0.55, roofDoor.z]} rotation={[0, coreTurn(building).angle, 0]} material={materials.metalDark}>
        <boxGeometry args={[0.8, 1.1, 0.04]} />
      </mesh>
      {/* Units of the air conditioning, here and there. */}
      {airConditioningOf(building).map(([x, z]) => (
        <group key={`ac${x}`} position={[x, 0, z]}>
          <mesh position={[0, 0.45, 0]} material={materials.metalMid} castShadow>
            <boxGeometry args={[1.6, 0.8, 1.1]} />
          </mesh>
          <mesh position={[0, 0.86, 0]} material={materials.metalDark}>
            <cylinderGeometry args={[0.38, 0.38, 0.04, 16]} />
          </mesh>
        </group>
      ))}
      {/* The helipad every roof has (0.22.0, #395), and the traffic helicopter on it or over the town. */}
      {pad && parts('helipad', ROOF_ASSETS.helipad, [pad.x, pad.z])}
      {pad && game.helicopter && <Helicopter game={game} still={still} materials={materials} pad={pad} />}
      {/* The second pad, drawn once the company owns an executive helicopter (0.25.0, #674), smaller if the roof is tight. */}
      {second && (
        <group position={[second.x, 0, second.z]} scale={second.size / 4}>
          {ROOF_ASSETS.helipad.map((part, i) => (
            <PartMesh key={i} part={part} materials={materials} />
          ))}
        </group>
      )}
      {second && <Helicopter game={game} still={still} materials={materials} pad={second} executive />}
      {parts('antenna', ROOF_ASSETS.antenna, [building.w - 4, ANTENNA_Z])}
      {ownsTech(game, 'satelliteUplink') && parts('dish', ROOF_ASSETS.dish, [building.w - 10, DISH_Z])}
      {cables && <RoofCables game={game} materials={materials} antenna={[building.w - 4, ANTENNA_Z]} dish={[building.w - 10, DISH_Z]} draw={cableDraw} />}
      <Html position={[label.x, 0.05, label.z]} center className="o3-corridor" zIndexRange={[4, 0]}>
        {game.companyName.toUpperCase()} · ROOF
      </Html>
    </group>
  );
}
