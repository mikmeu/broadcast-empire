

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { FLOOR_LEVEL } from '../../config/balance';
import { floorStepForKey, isTextField } from '../keys';
import { furnitureSpec, mountOf, ROOM_TYPE_NAMES, floorsOf, inText, type FurnitureType, type RoomType } from '../../config/office';
import { moveFurniture, placeFurniture, placeStored, rotateFurniture, storeFurniture } from '../../sim/actions';
import { buildingOf, countOf, findFreeSpot, findRoom, floorPlan, nextWallTurn, placementError, requirements as checklist, roomsTaking } from '../../sim/office';
import type { GameState } from '../../sim/state';
import { CEO_ID, beatAt } from '../../office/layout';
import { Panel, Tag } from '../components';
import { play } from '../../audio/player';
import { placeSound } from '../../audio/sounds';
import { floorLabel, stepFloor, useOfficeView } from '../officeView';
import { useGame, useGameStore } from '../store';
import { clock } from '../useGameLoop';
import { useCableDraw } from '../useCableDraw';
import { BuildPanel, withRect } from './office/BuildPanel';
import { BuildTray } from './office/BuildTray';
import { buildDrawing } from './office/buildDrawing';
import { drawingStatus, redraw, stepBack } from './office/drawingStatus';
import { formatMoney } from '../format';
import { PieceWindow, RoomPanel } from './office/RoomPanel';
import { CeoPanel, PersonPanel } from './office/people';
import { nextStored, selectedKind, storedLike } from './office/trayContents';
import { either, worldHours, worldTime } from './office/shared';
import { AdviceList, DeskSummary, UpkeepSummary } from './office/summaries';
import { roomAdvice } from '../../sim/roomAdvice';
import { automationWaiting } from '../../sim/automation';

// The 3D view brings a large library with it, so it is only loaded when shown.
const Office3D = lazy(() => import('../../office/Office3D').then((m) => ({ default: m.Office3D })));

const systemReducesMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Where the office is in its day, in beats (see ROUTINE in layout.ts): read
 * from the game's clock a few times a second, as it moves on within a day.
 */
function useBeat(day: number): number {
  const [beat, setBeat] = useState(() => beatAt(day, clock.dayProgress));
  useEffect(() => {
    const update = () => setBeat(beatAt(day, clock.dayProgress));
    update();
    const timer = setInterval(update, 100);
    return () => clearInterval(timer);
  }, [day]);
  return beat;
}

/**
 * The office in 3D, filling the middle of the screen. The floors are stepped
 * with the arrows in the bar at the top left (or Page Up and Page Down) and a room by clicking it (or from the list in
 * the Office window); whatever is selected shows its panel on the right.
 * `onCatalog` opens the furniture catalog; `cables` is whether the Cables window is open, which draws them. The Room, Furnishing
 * and Inventory buttons at the bottom left fold their trays out of the bottom bar.
 */
export function OfficeStage({ onCatalog, cables }: { onCatalog: () => void; cables: boolean }) {
  const game = useGame();
  const run = useGameStore((s) => s.run);
  const { roomId, furnitureId, personId, placing, placingTurn, moving, cursor, drawing, tray } = useOfficeView();
  // The floor in view is one this building has, or its roof: another game may have been on a higher one.
  const floors = floorsOf(buildingOf(game));
  const roof = floors.length + 1;
  const floor = Math.min(useOfficeView((s) => s.floor), roof);
  const { setFloor, selectRoom, selectFurniture, selectPerson, place, turnPlacing, move, point, openCatalog, draw, openTray, openRoom } = useOfficeView.getState();
  const reduceMotion = useGameStore((s) => s.settings.reduceMotion) || systemReducesMotion();
  /** Nothing moves or is drawn again while the home screen, or the awards night with its own scene, covers the office. */
  const covered = useGameStore((s) => s.atHome || s.ceremony !== undefined);
  const beat = useBeat(game.day);
  const pace = useGameStore((s) => s.speed);
  // Drawing cables here while the Cables window is open (#548): the picked plug is the store's, so the window shares it, and Escape cancels it.
  const { draft: cableDraw } = useCableDraw();
  const setCablePick = useGameStore((s) => s.setCablePick);
  const picking = cables && cableDraw.picked !== null;
  useEffect(() => {
    if (!cables) setCablePick(null);
  }, [cables, setCablePick]);
  useEffect(() => {
    if (!picking) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !isTextField(e.target as HTMLElement | null) && setCablePick(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picking, setCablePick]);

  /** Turns what is on the pointer; a piece for a wall goes to the next wall of its tile that it can hang on (0.25.0, #623). Set below, where the room is known. */
  const turnIt = useRef<() => void>(() => {});
  // Escape cancels what is going on: placing, moving or drawing, or else the selected piece. R turns what is
  // being placed or moved, or else the selected piece. I stores the selected piece (not while placing, moving or drawing).
  useEffect(() => {
    if (!placing && !moving && !furnitureId && !drawing && !tray) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (isTextField(target)) return;
      if (e.key === 'Escape' && tray) return openTray(null);
      if (e.key === 'Escape') {
        // A new room with a kind steps back to the kinds; from there, or for anything else, Escape stops.
        if (placing || moving || drawing) (place(null), move(null), draw((drawing && stepBack(drawing)) ?? null));
        else selectFurniture(null);
      }
      if ((e.key === 'i' || e.key === 'I') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const type = roomId && furnitureId ? findRoom(game, roomId)?.furniture.find((f) => f.id === furnitureId)?.type : undefined;
        if (!placing && !moving && !drawing && roomId && furnitureId && type && run((s) => storeFurniture(s, roomId, furnitureId))) {
          play(placeSound(type));
          selectFurniture(null);
        }
        return;
      }
      if (e.key !== 'r' && e.key !== 'R') return;
      if (placing || moving) (turnIt.current(), play('turn'));
      else if (roomId && furnitureId && run((s) => rotateFurniture(s, roomId, furnitureId))) play('turn');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game, placing, moving, furnitureId, roomId, drawing, tray, openTray, run, place, move, turnPlacing, draw, selectFurniture]);

  /** A floor that is not open yet: it can be looked at, not built on. */
  const shut = floor !== roof && floor > game.floorsUnlocked;
  /** The step buttons and keys go to a floor the same way; a locked floor or the roof stops drawing, placing and moving. */
  const goTo = (to: number) => {
    if (to === roof || to > game.floorsUnlocked) (draw(null), place(null), move(null));
    setFloor(to);
  };

  // Page Up and Page Down do what the two floor buttons do. They wait while the game waits or a window or control has focus.
  const keyFloor = useRef({ floor, floors: floors.length, goTo });
  keyFloor.current = { floor, floors: floors.length, goTo };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const step = floorStepForKey(e.key);
      if (step === undefined || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const { game: g, atHome, celebration, ceremony } = useGameStore.getState();
      if (!g || g.bankrupt || atHome || celebration || ceremony || g.guide.stage === 'welcome' || g.guide.stage === 'offer') return;
      const target = e.target as HTMLElement | null;
      if (isTextField(target) || (target && (['INPUT', 'SELECT'].includes(target.tagName) || target.closest?.('.window')))) return;
      const now = keyFloor.current;
      const to = stepFloor(now.floor, step, now.floors);
      if (to === now.floor) return;
      e.preventDefault();
      now.goTo(to);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const status = drawing ? drawingStatus(game, floor, drawing) : null;
  const room = roomId ? findRoom(game, roomId) : undefined;
  const person = personId ? game.employees.find((e) => e.id === personId) : undefined;
  /** The piece that was picked up to be moved, and what is on the pointer: that piece, or a new one. */
  const lifted = moving ? (moving.roomId ? findRoom(game, moving.roomId)?.furniture : game.storage)?.find((f) => f.id === moving.furnitureId) : undefined;
  const carried = placing ?? lifted?.type ?? null;
  /** A piece from storage: more of its kind stored are placed one after another (#794). */
  const fromStorage = Boolean(lifted && moving && moving.roomId === null);
  const moreStored = lifted && fromStorage ? storedLike(game.storage, lifted).filter((f) => f.id !== lifted.id).length : 0;
  /** The rooms on this floor that take it. */
  const takers = carried ? roomsTaking(game, floor, carried) : [];
  /** Why it can't go where it is now, if it can't. */
  const under = cursor ? takers.find((r) => r.roomId === cursor.roomId) : undefined;
  const blocked = carried && cursor && under ? placementError(game, under, carried, cursor.x, cursor.y, placingTurn, lifted?.id) : null;
  turnIt.current = () => {
    const next = carried && cursor && under && mountOf(carried) === 'wall' ? nextWallTurn(game, under, carried, cursor.x, cursor.y, placingTurn, lifted?.id) : undefined;
    if (next !== undefined && cursor) point({ ...cursor, turn: next });
    else turnPlacing();
  };

  // What is on the pointer starts somewhere, so that the arrow keys and Enter can take it from there. A piece that
  // is moved starts where it stands. A new one starts over a free spot: in the selected room if that takes it,
  // and otherwise in the first room on this floor that has a place for it.
  const seed = (type: FurnitureType) => {
    // Only on the floor it stands on; a piece from storage or another floor starts over a free spot.
    const home = moving?.roomId ? findRoom(game, moving.roomId) : undefined;
    if (moving && lifted && home && home.floor === floor && (!roomId || roomId === moving.roomId)) return point({ roomId: home.roomId, x: lifted.x, y: lifted.y });
    const rooms = roomsTaking(game, floor, type);
    for (const candidate of [...rooms.filter((r) => r.roomId === roomId), ...rooms]) {
      const spot = findFreeSpot(game, candidate, type);
      // Only a piece on a wall has a turn of its own to start with: the edge that is free.
      if (spot) return point({ roomId: candidate.roomId, x: spot.x, y: spot.y, ...(mountOf(type) === 'wall' && { turn: spot.turn }) });
    }
    point(null);
  };
  const seeded = useRef('');
  useEffect(() => {
    const key = carried ? `${carried}/${moving?.furnitureId ?? ''}/${roomId ?? ''}/${floor}` : '';
    if (key === seeded.current) return;
    seeded.current = key;
    if (carried) seed(carried);
  });
  // A piece that is gone can't be moved.
  useEffect(() => {
    if (moving && !lifted) move(null);
  }, [moving, lifted, move]);

  /** The selected piece and the room it stands in. */
  const picked = room && furnitureId ? room.furniture.find((f) => f.id === furnitureId) : undefined;
  const showCatalog = (tab?: RoomType | null) => {
    if (tab) openCatalog(tab);
    onCatalog();
  };

  return (
    <div className="office-stage">
      <Suspense fallback={<div className="office3d loading-3d">Opening the office…</div>}>
        <Office3D
          game={game}
          floor={floor}
          selectedRoomId={roomId}
          selectedFurnitureId={furnitureId}
          selectedPersonId={personId}
          placing={placing}
          placingTurn={placingTurn}
          moving={moving}
          cursor={cursor}
          onPoint={point}
          pieceWindow={room && picked && !drawing ? <PieceWindow game={game} room={room} item={picked} /> : undefined}
          still={reduceMotion || covered}
          beat={beat}
          now={worldTime}
          hours={worldHours}
          pace={pace}
          onSelectRoom={(id) => openRoom(id, selectedKind(game, id))}
          onSelectFurniture={selectFurniture}
          onSelectPerson={selectPerson}
          onPlace={(id, x, y, byKey, snapped) => {
            // A piece that hangs on a wall goes on the edge the pointer snapped to.
            const turn = snapped ?? placingTurn;
            if (moving && lifted) {
              const { roomId: from, furnitureId: piece } = moving;
              if (!run((s) => (from ? moveFurniture(s, from, piece, { roomId: id, x, y, turn }) : placeStored(s, piece, id, x, y, turn)))) return;
              play(placeSound(lifted.type));
              if (id !== roomId) selectRoom(id);
              // A stored piece with more of its kind stored: the next one goes on the pointer at once (#794), until none is left or a checklist line is full.
              const now = useGameStore.getState().game ?? game;
              const next = from === null ? nextStored(now.storage, lifted) : null;
              const was = findRoom(game, id);
              const placedIn = findRoom(now, id);
              const line = was && placedIn ? checklist(placedIn).find(([type]) => type === lifted.type) : undefined;
              const full = Boolean(was && placedIn && line && countOf(was.furniture, line[0]) < line[1] && countOf(placedIn.furniture, line[0]) >= line[1]);
              if (next && !full) move({ roomId: null, furnitureId: next.id, turn });
              else move(null);
              return;
            }
            const before = findRoom(game, id);
            if (!placing || !run((s) => placeFurniture(s, id, placing, x, y, turn))) return;
            play(placeSound(placing));
            // The room it went into shows its panel, with what the room still needs.
            if (id !== roomId) selectRoom(id);
            // The piece that completes a line of the room's checklist is the last one: placing stops by itself.
            const after = findRoom(useGameStore.getState().game ?? game, id);
            const line = before && after ? checklist(after).find(([type]) => type === placing) : undefined;
            if (before && after && line && countOf(before.furniture, line[0]) < line[1] && countOf(after.furniture, line[0]) >= line[1]) place(null);
            // With the keys the next one starts over the next free spot; the pointer is where it is.
            if (byKey) seeded.current = '';
          }}
          drawing={drawing}
          drawCheck={status ? { why: status.why, title: status.why ?? (status.room ? 'Rebuild it' + (status.cost > 0 ? ' for ' + formatMoney(status.cost) : '') : 'Build it for ' + formatMoney(status.cost)) } : undefined}
          onDrawBuild={drawing ? () => buildDrawing(floor, drawing) : undefined}
          onDrawExit={drawing ? () => draw(redraw(drawing)) : undefined}
          onDrawRect={(rect) => drawing && draw(withRect(game, floor, drawing, rect))}
          onDrawDoor={(door) => drawing && draw({ ...drawing, door })}
          cables={cables}
          cableDraw={cables ? cableDraw : undefined}
        />
      </Suspense>

      <div className="office-bar">
        <div className="floor-steps">
          <button aria-label="One floor up" title="One floor up (Page Up)" aria-keyshortcuts="PageUp" disabled={floor === roof} onClick={() => goTo(stepFloor(floor, 1, floors.length))}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 10l5-5 5 5" />
            </svg>
          </button>
          <button aria-label="One floor down" title="One floor down (Page Down)" aria-keyshortcuts="PageDown" disabled={floor === 1} onClick={() => goTo(stepFloor(floor, -1, floors.length))}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6l5 5 5-5" />
            </svg>
          </button>
          <span className="floor-label" role="status" title={shut ? `Opens at company level ${FLOOR_LEVEL[floor] ?? 0}` : undefined}>
            {floorLabel(floor, floors.length, game.floorsUnlocked)}
          </span>
        </div>
      </div>

      <BuildTray game={game} floor={floor} closed={shut ? "This floor isn't open yet" : floor === roof ? 'Nothing is built on the roof' : null} onCatalog={(tab) => showCatalog(tab)} />

      {shut && (
        <div className="floor-notice" role="status">
          {FLOOR_LEVEL[floor] !== undefined
            ? `Floor ${floor} opens at company level ${FLOOR_LEVEL[floor]}. You are at level ${game.level}. Nothing can be built here yet.`
            : "This floor isn't open yet."}
        </div>
      )}

      {carried && (
        <div className="placing-banner" role="status">
          <span>
            <strong>
              {lifted ? 'Moving' : 'Placing'}: {furnitureSpec(carried).name}
              {fromStorage && moreStored > 0 && ` · ${moreStored} more stored`}
            </strong>
            <span className="small">
              {blocked
                ? blocked
                : takers.length > 0
                  ? mountOf(carried) === 'wall'
                    ? 'Point at a wall and click: it hangs on the wall nearest the pointer. Turn it to move it to the next wall of its tile.'
                    : mountOf(carried) === 'ceiling'
                      ? 'Point at a free spot and click. It hangs from the ceiling, above whatever stands there.'
                      : 'Point at a free spot and click, or use the arrow keys and Enter. The shape shows how it will stand.'
                  : `No room on this floor takes it. It goes in a ${either(furnitureSpec(carried).rooms.map((t) => inText(ROOM_TYPE_NAMES[t])))}.`}
            </span>
          </span>
          <button data-sound="turn" onClick={() => turnIt.current()} title={mountOf(carried) === 'wall' ? 'Hang it on the next wall of the tile' : 'Turn it a quarter'}>
            <kbd>R</kbd> Turn
          </button>
          <button onClick={() => (place(null), move(null))} title={fromStorage ? 'Stop placing, and keep the rest stored' : lifted ? 'Leave it where it stood' : 'Stop placing'}>
            <kbd>Esc</kbd> {lifted && !fromStorage ? 'Cancel' : 'Done'}
          </button>
        </div>
      )}

      {(person || personId === CEO_ID || roomId || drawing) && (
        <div className="office-side">
          {drawing && <BuildPanel game={game} floor={floor} drawing={drawing} />}
          {person && <PersonPanel game={game} person={person} beat={beat} onClose={() => selectPerson(null)} />}
          {personId === CEO_ID && <CeoPanel game={game} beat={beat} onClose={() => selectPerson(null)} />}
          {roomId && !drawing && (
            <RoomPanel
              key={roomId}
              roomId={roomId}
              room={room}
              onSelectFurniture={selectFurniture}
              onClose={() => selectRoom(null)}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** The office as a whole: whether everyone has a desk, and whether the support staff keep up. */
export function OfficeOverview() {
  const game = useGame();
  const { setFloor, openRoom, draw } = useOfficeView();
  // The desks, the upkeep and the recommendations come from the head of Facilities (0.25.0, #600): until he works, one line says what is missing.
  const waiting = automationWaiting(game, 'facilities');
  return (
    <div className="stack">
      {waiting ? (
        <Panel title="Desks and upkeep" help="upkeep">
          <p className="muted small">Your head of Facilities tells you about desks, upkeep and what the rooms need. {waiting}</p>
        </Panel>
      ) : (
        <>
          <Panel title="Desks and upkeep" help="upkeep">
            <DeskSummary game={game} />
            <UpkeepSummary game={game} />
          </Panel>
          <Panel title="Recommendations" help="office">
            <AdviceList game={game} onOpen={(id, type) => (draw(null), setFloor(findRoom(game, id)?.floor ?? 1), openRoom(id, type))} />
          </Panel>
        </>
      )}
      <RoomList game={game} advised={!waiting} />
    </div>
  );
}

/** Every room of the building, by floor: another way to a room than clicking it in the office, and the one for the keyboard. */
function RoomList({ game, advised }: { game: GameState; advised: boolean }) {
  const { roomId, setFloor, selectRoom, openRoom, draw } = useOfficeView();
  const rooms = floorPlan(game);
  // The Bare and Dreadful tags are the head of Facilities's advice too.
  const tags = advised ? roomAdvice(game).tags : new Map<string, 'Bare' | 'Dreadful'>();
  const floors = floorsOf(buildingOf(game)).filter((f) => rooms.some((r) => r.floor === f));
  return (
    <Panel title="Rooms" help="office">
      <p className="muted small">Click a room in the office, or pick it here, to see its panel and furnish it. “Room” at the bottom left draws a new one.</p>
      {floors.map((f) => (
        <section key={f} className="room-list">
          {floors.length > 1 && <h3>Floor {f}</h3>}
          <ul>
            {rooms
              .filter((r) => r.floor === f)
              .sort((a, b) => Number(Boolean(a.fixed)) - Number(Boolean(b.fixed)) || a.name.localeCompare(b.name, undefined, { numeric: true }))
              .map((r) => {
                const type = findRoom(game, r.id)?.type ?? r.fixed;
                return (
                  <li key={r.id}>
                    <button className={r.id === roomId ? 'active' : undefined} aria-pressed={r.id === roomId} onClick={() => (draw(null), setFloor(f), r.id === roomId ? selectRoom(null) : openRoom(r.id, type ?? null))}>
                      <strong>{r.name}</strong>
                      <span className="muted small">{type ? ROOM_TYPE_NAMES[type] : 'Kind not chosen yet'}</span>
                      {tags.has(r.id) && <Tag tone={tags.get(r.id) === 'Dreadful' ? 'danger' : 'warning'}>{tags.get(r.id)}</Tag>}
                    </button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </Panel>
  );
}
