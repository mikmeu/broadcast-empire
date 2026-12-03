import { useMemo } from 'react';
import { channelOffAirReason } from '../../sim/broadcast';
import { cableChain, cableDebt, cablePlan, cables as cablesOf, studioConnected } from '../../sim/control';
import { connectStudio, drawCable, removeCable } from '../../sim/actions';
import { floorsOf } from '../../config/office';
import { buildingOf, controlRoomOf, inOrder, isTvStudio, roomName } from '../../sim/office';
import { isUnlocked } from '../../sim/unlocks';
import type { Channel } from '../../sim/state';
import { play } from '../../audio/player';
import { CableDiagram } from '../CableDiagram';
import { layoutChain } from '../cableLayout';
import { Panel } from '../components';
import { floorLabel } from '../officeView';
import { useGame, useGameStore } from '../store';

const KIND_NAME = { camera: 'Camera', video: 'Video mixer', audio: 'Audio mixer', studio: 'Radio studio', mcr: 'Master control', antenna: 'Antenna', dish: 'Dish' } as const;

/**
 * The cables, drawn by you (0.24.0, #516): a big drawing floor by floor, where you draw a line from each camera to its control room, from there to master control
 * and from there up to the antenna, and the list of what is connected. While this window is open the cables are drawn in the office (0.21.0).
 */
export function CablesScreen() {
  const game = useGame();
  const run = useGameStore((s) => s.run);
  const onAir = (channel: Channel) => channelOffAirReason(game, channel) === null;
  const list = cablesOf(game, onAir);
  const chain = cableChain(game, onAir);
  const layout = layoutChain(
    chain,
    inOrder(game.rooms).map((r) => r.roomId),
    (floor) => (floor === null ? 'Roof' : floorLabel(floor, floorsOf(buildingOf(game)).length, game.floorsUnlocked)),
    (id) => roomName(game, id),
  );
  const toDraw = cableDebt(game).count;
  const needs = useMemo(() => cablePlan(game).needs, [game]);
  const ends = (id: string): ReadonlySet<string> => new Set(needs.filter((n) => n.from === id || n.to === id).map((n) => (n.from === id ? n.to : n.from)));
  const nameOf = (id: string) => {
    const point = chain.points.find((p) => p.id === id);
    if (!point) return id;
    return point.room ? `${KIND_NAME[point.kind]} in ${roomName(game, point.room)}` : KIND_NAME[point.kind];
  };

  // The button of level 13 sits in the box of the studio's mixers, or of the radio studio itself.
  const connect = new Map<string, string>();
  if (isUnlocked(game, 'connectStudio')) {
    for (const owner of new Set(chain.links.filter((l) => l.due && l.owner).map((l) => l.owner!))) {
      const anchor = chain.links.filter((l) => l.owner === owner).map((l) => chain.points.find((p) => p.id === l.from)).find((p) => p?.kind === 'video' || p?.kind === 'studio');
      if (anchor?.room) connect.set(anchor.room, owner);
    }
  }

  const draw = (a: string, b: string): string | null => {
    const check = drawCable(game, a, b);
    if (!check.ok) {
      play('denied');
      return check.error;
    }
    run((s) => drawCable(s, a, b));
    play('confirm');
    return null;
  };

  const end = { mcr: 'master control', antenna: 'antenna', dish: 'dish' } as const;
  const state = { live: 'on the air', idle: 'nothing on it', cut: 'cut off' } as const;
  // Every studio of the building, and what it is connected to.
  const studios = inOrder(game.rooms).filter((r) => (isTvStudio(r.type) && controlRoomOf(game, r.roomId)) || r.type === 'radioStudio' || r.type === 'radioTalkStudio');
  const hasMcr = chain.points.some((p) => p.kind === 'mcr');
  const roof = list.filter((c) => c.to !== 'mcr');
  const antenna = roof.find((c) => c.to === 'antenna');
  const mcrRoom = chain.points.find((p) => p.kind === 'mcr')?.room;

  return (
    <Panel title="Cables" help="headquarters">
      {chain.points.length === 0 ? (
        <p className="small muted">Nothing to connect yet. Build a studio and a master control room, then draw the cables here: from each studio to master control, and from there up to the antenna.</p>
      ) : (
        <>
          <p className={toDraw > 0 ? 'cable-count todo' : 'cable-count'} role="status">
            {toDraw > 0 ? `${toDraw} ${toDraw === 1 ? 'cable' : 'cables'} to draw: what has no cable cannot go out.` : 'Every cable is drawn.'}
          </p>
          <CableDiagram
            layout={layout}
            ends={ends}
            nameOf={nameOf}
            onDraw={draw}
            onRemove={(from, to) => {
              if (run((s) => removeCable(s, from, to))) play('toggle');
            }}
            connect={connect}
            onConnect={(studioId) => {
              if (run((s) => connectStudio(s, studioId))) play('confirm');
            }}
          />
        </>
      )}
      <div className="cable-legend">
        {chain.points.length > 0 && (
          <ul className="small">
            {studios.map((room) => {
              const from = isTvStudio(room.type) ? controlRoomOf(game, room.roomId)!.roomId : room.roomId;
              const cable = list.find((c) => c.from === from && c.to === 'mcr');
              const connected = studioConnected(game, room) && hasMcr;
              return (
                <li key={room.roomId} className={connected && cable ? `cable-${cable.status}` : 'cable-loose'}>
                  {roomName(game, room.roomId)} → master control · {connected && cable ? state[cable.status] : hasMcr ? 'not connected' : 'no master control room yet'}
                </li>
              );
            })}
            {hasMcr && mcrRoom && (
              <li className={antenna ? `cable-${antenna.status}` : 'cable-loose'}>
                {roomName(game, mcrRoom)} → {end.antenna} · {antenna ? state[antenna.status] : 'not connected'}
              </li>
            )}
            {roof
              .filter((c) => c.to === 'dish')
              .map((cable) => (
                <li key="dish" className={`cable-${cable.status}`}>
                  {roomName(game, cable.from)} → {end.dish} · {state[cable.status]}
                </li>
              ))}
          </ul>
        )}
        <span className="small muted">Green: on the air. Red: can’t go out. Grey: nothing on it. Dashed: not connected, so nothing goes out through it.</span>
      </div>
    </Panel>
  );
}
