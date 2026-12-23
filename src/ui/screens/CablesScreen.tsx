import { useRef, useState } from 'react';
import { channelOffAirReason } from '../../sim/broadcast';
import { cableChain, cableDebt, cables as cablesOf, licensedChannels, studioConnected, studioOnBrokenBoard, wiredCameras } from '../../sim/control';
import { shownCameras } from '../../sim/upkeep';
import { channelServers, pcList, unservedPcs } from '../../sim/servers';
import { connectStudio, removeCable } from '../../sim/actions';
import { floorsOf } from '../../config/office';
import { buildingOf, controlRoomOf, inOrder, isTvStudio, roomName } from '../../sim/office';
import { isUnlocked } from '../../sim/unlocks';
import type { Channel } from '../../sim/state';
import { play } from '../../audio/player';
import { CableDiagram } from '../CableDiagram';
import { layoutChain } from '../cableLayout';
import { cableTabs } from '../cableTabs';
import { GroupedTabs, Panel } from '../components';
import { floorLabel } from '../officeView';
import { useGame, useGameStore } from '../store';
import { useCableDraw } from '../useCableDraw';

const KIND_NAME = { camera: 'Camera', mic: 'Microphone', video: 'Video mixer', audio: 'Audio mixer', studio: 'Radio studio', board: 'Switch board', seccam: 'Security camera', security: 'Camera monitors', server: 'Server', pc: 'PC', mcr: 'Master control', antenna: 'Antenna', dish: 'Dish' } as const;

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
  const debt = cableDebt(game);
  const toDraw = debt.count;
  const floors = floorsOf(buildingOf(game)).length;
  const groups = cableTabs(chain, debt.short, (id) => (id.startsWith('servers:') ? floorLabel(Number(id.slice('servers:'.length)), floors, game.floorsUnlocked) : roomName(game, id)));
  const allTabs = groups.flatMap((g) => g.tabs);
  // The tab opens on the first one with a cable to draw, and stays where you put it while the window is open.
  const first = useRef<string | null>(null);
  if (first.current === null && allTabs.length > 0) first.current = (allTabs.find((t) => t.count > 0) ?? allTabs[0]!).id;
  const [picked, setPicked] = useState<string | null>(null);
  const open = allTabs.find((t) => t.id === picked) ?? allTabs.find((t) => t.id === first.current) ?? allTabs[0];
  const openGroup = groups.find((g) => g.tabs.includes(open!));
  const layout = layoutChain(
    open ?? { points: [], links: [] },
    inOrder(game.rooms).map((r) => r.roomId),
    (floor) => (floor === null ? 'Roof' : floorLabel(floor, floorsOf(buildingOf(game)).length, game.floorsUnlocked)),
    (id) => roomName(game, id),
  );
  const { draw, ends, why } = useCableDraw();
  const nameOf = (id: string) => {
    const point = chain.points.find((p) => p.id === id);
    if (!point) return id;
    return point.room ? `${KIND_NAME[point.kind]} in ${roomName(game, point.room)}` : KIND_NAME[point.kind];
  };

  // The button of level 13 sits in the box of the studio's mixers, or of the radio studio itself.
  const connect = new Map<string, string>();
  if (isUnlocked(game, 'connectStudio')) {
    for (const owner of new Set(chain.links.filter((l) => l.due && l.owner).map((l) => l.owner!))) {
      const anchor = chain.links.filter((l) => l.owner === owner).map((l) => chain.points.find((p) => p.id === l.from)).find((p) => p?.kind === 'video' || p?.kind === 'studio' || p?.kind === 'pc');
      if (anchor?.room) connect.set(anchor.room, owner);
    }
  }

  const end = { mcr: 'master control', antenna: 'antenna', dish: 'dish' } as const;
  const state = { live: 'on the air', idle: 'nothing on it', cut: 'cut off' } as const;
  // Every studio of the building, and what it is connected to.
  const studios = inOrder(game.rooms).filter((r) => (isTvStudio(r.type) && controlRoomOf(game, r.roomId)) || r.type === 'radioStudio' || r.type === 'radioTalkStudio');
  const hasMcr = chain.points.some((p) => p.kind === 'mcr');
  const roof = list.filter((c) => c.to === 'antenna' || c.to === 'dish');
  const antenna = roof.find((c) => c.to === 'antenna');
  const mcrRoom = chain.points.find((p) => p.kind === 'mcr')?.room;
  const wired = wiredCameras(game);
  const hung = chain.points.filter((p) => p.kind === 'seccam').length;
  const shown = shownCameras(game);
  const pcs = pcList(game).length;
  const served = pcs - unservedPcs(game).size;
  const channels = licensedChannels(game).length;
  const fed = Math.min(channels, channelServers(game));

  return (
    <Panel title="Cables" help="headquarters">
      {chain.points.length === 0 ? (
        <p className="small muted">Nothing to connect yet. Build a studio and a master control room, then draw the cables here: from each studio to master control, and from there up to the antenna.</p>
      ) : (
        <>
          <p className={toDraw > 0 ? 'cable-count todo' : 'cable-count'} role="status">
            {toDraw > 0 ? `${toDraw} ${toDraw === 1 ? 'cable' : 'cables'} to draw: what has no cable cannot go out.` : 'Every cable is drawn.'}
          </p>
          <div className="cable-tabs">
            <GroupedTabs
              groups={groups}
              group={openGroup?.id ?? null}
              tab={open?.id ?? ''}
              onGroup={(id) => setPicked(groups.find((g) => g.id === id)?.tabs[0]?.id ?? null)}
              onTab={setPicked}
              groupLabel="Cables"
              tabLabel="Studios"
              groupGuide="cables-group"
              tabGuide="cables-tab"
            />
          </div>
          <CableDiagram
            key={open?.id}
            layout={layout}
            ends={ends}
            why={why}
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
            {studios.filter((room) => openGroup?.id === 'mcr' || openGroup?.id === undefined || open?.id === room.roomId).map((room) => {
              const from = isTvStudio(room.type) ? controlRoomOf(game, room.roomId)!.roomId : room.roomId;
              const cable = list.find((c) => c.from === from && (c.to === 'mcr' || c.to === 'board'));
              const connected = studioConnected(game, room) && hasMcr;
              return (
                <li key={room.roomId} className={connected && cable ? `cable-${cable.status}` : 'cable-loose'}>
                  {roomName(game, room.roomId)} → {cable?.to === 'board' ? `${roomName(game, cable.toRoom!)} → ` : ''}master control · {connected && cable ? state[cable.status] : hasMcr && studioOnBrokenBoard(game, room) ? 'Switch board broken: a technician will repair it.' : hasMcr ? 'not connected' : 'no master control room yet'}
                </li>
              );
            })}
            {openGroup?.id === 'security' && (
              <li className={wired.length > 0 ? 'cable-idle' : 'cable-loose'}>
                {wired.length} of {hung} {hung === 1 ? 'camera' : 'cameras'} wired to the security room · the monitors show {shown}
              </li>
            )}
            {openGroup?.id === 'servers' && (
              <li className={served === pcs && fed === channels ? 'cable-idle' : 'cable-loose'}>
                {served} of {pcs} {pcs === 1 ? 'PC' : 'PCs'} on a server · {fed} of {channels} {channels === 1 ? 'channel has' : 'channels have'} one
              </li>
            )}
            {hasMcr && mcrRoom && (openGroup?.id === 'distribution' || openGroup === undefined) && (
              <li className={antenna ? `cable-${antenna.status}` : 'cable-loose'}>
                {roomName(game, mcrRoom)} → {end.antenna} · {antenna ? state[antenna.status] : 'not connected'}
              </li>
            )}
            {(openGroup?.id === 'distribution' || openGroup === undefined) && roof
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
