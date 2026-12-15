// A room with its walls and furniture, and the models they are drawn from.

import { Html, useGLTF } from '@react-three/drei';
import { Suspense, useContext, useMemo, type ReactNode } from 'react';
import * as THREE from 'three';
import { CLEANLINESS } from '../../config/balance';
import { furnitureSpec, ROOM_TYPE_NAMES, innerPieces, largestPart, partsOf, wallsOf, type RoomLayout, type RoomType } from '../../config/office';
import { footprint, isBroken, isFurnished } from '../../sim/office';
import type { Furniture, Id, RentedRoom, Role, Show } from '../../sim/state';
import { furnitureAsset, keepsColours, MATERIAL_TONES, MODELS, modelScale, modelUrl, type ModelId, type Part, type Tone } from '../assets';
import { inUseOrFree } from '../../mods/partsTree';
import { partsAt } from '../layout';
import { Shape, ViewTurn, WALL, usePointerCursor } from './frame';
import { isOneColour, type Materials, type Surface } from './materials';

/** Letter on the tag of a support staff member at work in a room. */
export const STAFF_MARK: Partial<Record<Role, string>> = { cleaner: 'C', technician: 'T', maintenance: 'M' };

export function Room({ layout, room, selected, selectedFurnitureId, interactive, faded, liftedId, note, onAir, inUse, materials, onSelect, onSelectFurniture }: {
  layout: RoomLayout;
  room: RentedRoom | undefined;
  selected: boolean;
  selectedFurnitureId: Id | null;
  interactive: boolean;
  /** The room is being given another shape: its walls and its label are left out while the new ones are drawn. */
  faded?: boolean;
  /** The piece that was picked up to be moved: it is left out where it stood. */
  liftedId?: Id;
  /** A line under the room's name: how many of its workplaces are taken. */
  note?: string;
  /** The shows going out from this room right now, or being shot in it (0.25.0, #591). */
  onAir: { show: Show; shooting: boolean }[];
  /** The places of each piece in the room with someone at them (see `spotsInUse`). */
  inUse?: ReadonlyMap<Id, ReadonlySet<number>>;
  materials: Materials;
  onSelect: () => void;
  onSelectFurniture: (id: Id) => void;
}) {
  const { x, y: z } = layout;
  // The label goes over the largest part, so it can't land in the corner a joined room lacks.
  const labelPart = largestPart(layout);
  const surface: Surface = room?.type ?? 'unassigned';
  const dirt = room ? 1 - Math.min(1, room.cleanliness / CLEANLINESS.cleanEnough) : 0;
  // A room is called after its kind; one from an older game has a letter, and says its kind under it.
  const named = Boolean(room?.type && layout.name.startsWith(ROOM_TYPE_NAMES[room.type as RoomType]));
  const label = layout.fixed
    ? room && !isFurnished(room) ? 'Needs a desk' : null
    : !room?.type ? 'Choose a kind' : named ? null : ROOM_TYPE_NAMES[room.type as RoomType];
  const pointer = usePointerCursor(interactive);

  return (
    <group>
      {/* The floor, one piece for each part of the room: a joined room is not its box. */}
      {partsOf(layout).map((part, n) => (
        <mesh
          key={n}
          position={[part.x + part.w / 2, 0.01, part.y + part.h / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={materials[surface]}
          receiveShadow
          onClick={interactive ? (e) => (e.stopPropagation(), onSelect()) : undefined}
          {...pointer}
        >
          <planeGeometry args={[part.w, part.h]} />
        </mesh>
      ))}
      {/* Dirt builds up as a film over the room. */}
      {dirt > 0 && partsOf(layout).map((part, n) => (
        <mesh key={n} position={[part.x + part.w / 2, 0.02, part.y + part.h / 2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[part.w, part.h]} />
          <meshBasicMaterial color={materials.dirt.color} transparent opacity={dirt * 0.45} depthWrite={false} />
        </mesh>
      ))}
      {!layout.fixed && !faded && <Walls layout={layout} materials={materials} selected={selected} />}

      {room?.furniture.filter((item) => item.id !== liftedId).map((item) => (
        <Suspense key={item.id} fallback={null}>
          <FurnitureModel
            item={item}
            origin={[x + item.x, z + item.y]}
            selected={item.id === selectedFurnitureId}
            live={onAir.length > 0}
            inUse={inUse?.get(item.id)}
            materials={materials}
            onSelect={interactive ? () => (onSelect(), onSelectFurniture(item.id)) : undefined}
          />
        </Suspense>
      ))}

      <Html position={[labelPart.x + labelPart.w / 2, selected ? 1.1 : 0.9, labelPart.y + 0.1]} center className={selected ? 'o3-label selected' : 'o3-label'} zIndexRange={[6, 0]} style={faded ? { display: 'none' } : undefined}>
        {/* The name can be clicked like the room, and it is what Penny's ring goes around when she asks for the room. */}
        <div className={interactive ? 'o3-label-body pickable' : 'o3-label-body'} data-guide={`room-${layout.id}`} onClick={interactive ? onSelect : undefined}>
          <strong>{layout.name}</strong>
          {label && <span>{label}</span>}
          {note && <span>{note}</span>}
          {onAir.length > 0 && <span className="o3-on-air">{onAir.every((x) => x.shooting) ? 'Recording' : 'On air'} · {onAir.map((x) => x.show.name).join(', ')}</span>}
          {room?.issue && <span className="o3-issue" title={`The ${room.issue.kind} has failed`}>! {room.issue.kind} failed</span>}
        </div>
      </Html>
    </group>
  );
}

/**
 * The walls of a room, cut low so the rooms stay visible, with a gap where its
 * door is. A wall that is an outer wall of the building is left to the
 * building, which draws those (see `OuterWalls`).
 */
function Walls({ layout, materials, selected }: { layout: RoomLayout; materials: Materials; selected: boolean }) {
  const building = useContext(Shape);
  const material = selected ? materials.select : materials.wall;
  const height = selected ? WALL.low + 0.08 : WALL.low;
  return (
    <group>
      {wallsOf(layout).flatMap((wall) => innerPieces(building, wall)).map(([x1, z1, x2, z2], n) => (
        <mesh key={n} position={[(x1 + x2) / 2, height / 2, (z1 + z2) / 2]} material={material} castShadow receiveShadow>
          <boxGeometry args={[x2 - x1 + WALL.thick, height, z2 - z1 + WALL.thick]} />
        </mesh>
      ))}
    </group>
  );
}

const NOBODY: ReadonlySet<number> = new Set();

/** A set of materials made see-through, one for each set that is given: pieces near the camera and under the ceiling are drawn so (0.25.0, #623). */
const seeThroughOf = new WeakMap<Materials, Materials>();
function seeThrough(materials: Materials): Materials {
  let made = seeThroughOf.get(materials);
  if (!made) {
    made = Object.fromEntries(Object.entries(materials).map(([key, material]) => [key, Object.assign(material.clone(), { transparent: true, opacity: 0.3, depthWrite: false })])) as Materials;
    seeThroughOf.set(materials, made);
  }
  return made;
}

export function FurnitureModel({ item, origin, selected, live, materials, onSelect, inUse = NOBODY, children }: {
  item: Furniture;
  /** The places of the piece with someone at them (see `spotsInUse`): parts tied to another place are not drawn. Left out, nobody is there (the catalog, the ghost). */
  inUse?: ReadonlySet<number>;
  /** Drawn in the same place as the parts, with the same turn (the furniture editor lights a part with it). */
  children?: ReactNode;
  origin: [x: number, z: number];
  selected: boolean;
  /** Whether a show is going out from the room: on-air lights and camera lamps are lit. */
  live: boolean;
  materials: Materials;
  onSelect?: () => void;
}) {
  const spec = furnitureSpec(item.type);
  const size = footprint(item.type, item.turn);
  const broken = isBroken(item);
  const pointer = usePointerCursor(Boolean(onSelect));
  // Off the air, everything that glows red is dark.
  // Pieces on a wall (0.25.0, #623): a strip of full-height wall behind them, as wide as the piece, since room walls are low.
  // On the walls nearest the camera, and under the ceiling, a piece is drawn see-through so it hides nobody.
  const viewTurn = useContext(ViewTurn);
  const mount = spec.mount ?? 'floor';
  const edge = ((item.turn % 4) + 4) % 4;
  const facing = mount === 'wall' && (edge === 2 ? viewTurn === 0 || viewTurn === 3 : edge === 0 ? viewTurn === 1 || viewTurn === 2 : edge === 3 ? viewTurn <= 1 : viewTurn >= 2);
  const fade = (facing || mount === 'ceiling') && !isOneColour(materials);
  const shown = useMemo(() => {
    const base = fade ? seeThrough(materials) : materials;
    return live ? base : { ...base, onAir: base.metalDark };
  }, [fade, live, materials]);
  const alongX = edge % 2 === 0;
  return (
    <group
      position={[origin[0], mount === 'ceiling' ? WALL.high - 0.5 : 0, origin[1]]}
      onClick={onSelect ? (e) => (e.stopPropagation(), onSelect()) : undefined}
      {...pointer}
    >
      {mount === 'wall' && !facing && (
        <mesh
          position={[edge === 3 ? size.w : edge === 1 ? 0 : size.w / 2, WALL.high / 2, edge === 2 ? size.h : edge === 0 ? 0 : size.h / 2]}
          material={materials.backWall}
          receiveShadow
        >
          <boxGeometry args={alongX ? [size.w, WALL.high, WALL.thick - 0.02] : [WALL.thick - 0.02, WALL.high, size.h]} />
        </mesh>
      )}
      {/* The parts are laid out unturned, then turned as a whole about the middle of the tiles they cover. */}
      <group position={[size.w / 2, 0, size.h / 2]} rotation={[0, ((item.turn + (furnitureAsset(item.type).angle ?? 0)) * Math.PI) / 2, 0]}>
        <group position={[-spec.w / 2, 0, -spec.h / 2]}>
          {partsAt(item.type, item.tier).map((part, i) => (
            <PartMesh key={i} part={part} materials={shown} inUse={inUse} />
          ))}
          {children}
        </group>
      </group>
      {selected && (
        <mesh position={[size.w / 2, 0.035, size.h / 2]} rotation={[-Math.PI / 2, 0, 0]} material={materials.select}>
          <planeGeometry args={[size.w - 0.06, size.h - 0.06]} />
        </mesh>
      )}
      {broken && (
        <group position={[size.w / 2, 1.7, size.h / 2]} rotation={[0, Math.PI / 4, 0]}>
          {[1, -1].map((side) => (
            <mesh key={side} rotation={[0, 0, (side * Math.PI) / 4]} material={materials.bad}>
              <boxGeometry args={[0.7, 0.14, 0.14]} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}

/**
 * `path` is for the furniture editor only: when given, each part carries its place in the part tree in `userData.path`
 * (a group hands `[...path, i]` to its children), so a click can be traced back to its row. The game never sets it.
 */
export function PartMesh({ part, materials, path, inUse }: { part: Part; materials: Materials; path?: number[]; inUse?: ReadonlySet<number> }) {
  const [x, y, z] = part.at;
  const turn: [number, number, number] = [0, ((part.turn ?? 0) * Math.PI) / 2, 0];
  const tag = path ? { userData: { path } } : {};
  // A part tied to a place stays in the scene and is only not drawn while nobody is there: a model that is loaded for the first time
  // in the middle of a game would hold the whole piece back. A group hides everything in it. With no `inUse` the ticks are not looked at.
  const visible = inUseOrFree(part, inUse);
  if ('model' in part) {
    return (
      <group position={[x, y, z]} rotation={turn} scale={part.size ?? 1} visible={visible} {...tag}>
        <Model id={part.model} tones={part.tones} materials={materials} />
      </group>
    );
  }
  if ('glb' in part) {
    return (
      <group position={[x, y, z]} rotation={turn} scale={part.size ?? 1} visible={visible}>
        <OwnModel url={part.glb} />
      </group>
    );
  }
  const lean: [number, number, number] = [THREE.MathUtils.degToRad(part.tilt ?? 0), 0, THREE.MathUtils.degToRad(part.roll ?? 0)];
  if ('parts' in part) {
    return (
      <group position={[x, y, z]} rotation={turn} visible={visible}>
        <group rotation={lean}>
          {part.parts.map((child, i) => (
            <PartMesh key={i} part={child} materials={materials} path={path && [...path, i]} inUse={inUse} />
          ))}
        </group>
      </group>
    );
  }
  // A shape leans about its own middle, then turns where it stands.
  const height = 'box' in part ? part.box[1] : part.cylinder[1];
  return (
    <group position={[x, y + height / 2, z]} rotation={turn} visible={visible} {...tag}>
      <mesh rotation={lean} material={materials[part.tone]} castShadow receiveShadow>
        {'box' in part ? (
          <boxGeometry args={part.box} />
        ) : (
          <cylinderGeometry args={[part.cylinder[2] ?? part.cylinder[0], part.cylinder[0], part.cylinder[1], 14]} />
        )}
      </mesh>
    </group>
  );
}

/** A piece's own model from the mods folder, in its own colors, centred on its footprint and standing on the floor; its units are tiles. */
function OwnModel({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const object = useMemo(() => {
    const copy = scene.clone(true);
    copy.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
    const box = new THREE.Box3().setFromObject(copy);
    const center = box.getCenter(new THREE.Vector3());
    copy.position.set(-center.x, -box.min.y, -center.z);
    return copy;
  }, [scene]);
  return <primitive object={object} />;
}

/** The own-colour material of a source material: its colour map, lit and flat-shaded like the theme's materials. One for each, kept. */
const ownMaterials = new WeakMap<THREE.Material, THREE.Material>();
function ownMaterial(source: THREE.Material): THREE.Material {
  let made = ownMaterials.get(source);
  if (!made) {
    const { map } = source as THREE.MeshStandardMaterial;
    made = new THREE.MeshLambertMaterial({ map, flatShading: true });
    ownMaterials.set(source, made);
  }
  return made;
}

/** A model from the registry, tinted with the theme's colors and centred on its footprint, standing on the floor. */
function Model({ id, tones, materials }: { id: ModelId; tones?: Record<string, Tone>; materials: Materials }) {
  const { scene } = useGLTF(modelUrl(MODELS[id]));
  const object = useMemo(() => {
    const copy = scene.clone(true);
    // The models of the Food and Mini Shop kits keep their colour map, in a flat-shaded material like the rest. Where the
    // materials are all one (the placing ghost, the editor's light and its click copy) they are replaced like any other.
    const own = keepsColours(id) && !isOneColour(materials);
    copy.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      // A tone given for the material ("Recolour a material" in the editor) still wins, and then covers the whole model.
      const tint = (m: THREE.Material) => (own && !tones?.[m.name] ? ownMaterial(m) : materials[tones?.[m.name] ?? MATERIAL_TONES[m.name] ?? 'white']);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tint) : tint(mesh.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
    const box = new THREE.Box3().setFromObject(copy);
    const center = box.getCenter(new THREE.Vector3());
    copy.position.set(-center.x, -box.min.y, -center.z);
    return copy;
  }, [scene, materials, tones, id]);
  return (
    <group scale={modelScale(id)}>
      <primitive object={object} />
    </group>
  );
}
