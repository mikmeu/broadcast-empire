// The panel of the selected room, with its pieces and who works there.

import { useEffect, useRef, useState } from 'react';
import { CLEANLINESS, FURNITURE_WORTH, GROUP_NAMES, MERCH_GROUPS, MERCH_KINDS } from '../../../config/balance';
import { groupHolds, groupOnShow, ordersBlocker, shelfPieces, storageNextToShop } from '../../../sim/merchandise';
import { furnitureSpec, CONTROL_ROOM_KIT, REMOTE_DESKS, ROOM_TYPE_NAMES, inText, isStudioType, type FurnitureType, type RoomType } from '../../../config/office';
import { NAME_LENGTH } from '../../../sim/newGame';
import { BARE, COMFORT, CONTROL_ROOM, EVENT_NEEDS, LIVE_ROOM, SERVERS, WEATHER } from '../../../config/balance';
import { fedRacks, pcList, rackList, serversRequired, unservedPcs } from '../../../sim/servers';
import { reviewOf } from '../../../sim/eventReview';
import { ReviewLine } from '../../EventNeeds';
import { studioServed, weatherRate, weatherStudioOf } from '../../../sim/weather';
import { liveRoomOf, liveStudioServed } from '../../../sim/liveRoom';
import { assignDesk, buyOut, clearShelf, placeItem, letStudio, joinRooms, releaseRoom, renameRoom, rotateFurniture, seatGroup, sellFurniture, setRoomDepartment, setRoomHost, setRoomType, storeFurniture, upgradeCost, upgradeEquipment } from '../../../sim/actions';
import { joinPlan } from '../../../sim/rooms';
import { buyOutCost, letBlocker, letFee, letOf, tenantFor } from '../../../sim/deals';
import { isUnlocked } from '../../../sim/unlocks';
import { crewing, crewPosts, masterControlRoom, needsMasterControl, studioOnBrokenBoard, throughMasterControl } from '../../../sim/control';
import { adjacentRooms, borrowedDesks, controlRoomOf, countOf, isTvStudio, tvControlRooms, deskOf, deskHolders, employeesWithDesk, isFurnished, isWorkplace, ownDesk, ownerOf, roomDepartments, workplacesIn, worksIn, findRoom, isBroken, monthlyRent, needsDesk, requirements as checklist, roomLayout, roomName, studioKit, wearsOut } from '../../../sim/office';
import { DEPARTMENT_NAMES } from '../../../sim/staff';
import type { Department, Furniture, GameState, Id, RentedRoom } from '../../../sim/state';
import { formatDate, toCalendarDate } from '../../../sim/calendar';
import { equipmentLevel, outdatedItems, resaleValue, saleBlocker, worthAt } from '../../../sim/tech';
import { bareCost, bareness, canteenSeats, hasToilets, roomComfort, workplaces } from '../../../sim/upkeep';
import { meetingSeats } from '../../../sim/morale';
import { Avatar } from '../../Avatar';
import { Meter, Panel, Tag } from '../../components';
import { Icon, type IconName } from '../../Icon';
import { confirmThen } from '../../ConfirmDialog';
import { formatMoney, formatPercent } from '../../format';
import { play } from '../../../audio/player';
import { placeSound } from '../../../audio/sounds';
import { useOfficeView } from '../../officeView';
import { RoomKinds } from '../../RoomKinds';
import { useGame, useGameStore } from '../../store';
import { ROLE_TITLES, jobOf } from './people';
import { either } from './shared';
import { visitsToday } from '../../../sim/conduct';
import { WorkshopCourses, callsText, engineeringText, hotMealsText, meetingsToday, postText, schedulingText, securityText, studioWatch } from './summaries';

/** A room's name, with a pencil to give it another. */
function RoomName({ roomId, name }: { roomId: string; name: string }) {
  const run = useGameStore((s) => s.run);
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) {
    return (
      <span className="room-name">
        {name}{' '}
        <button className="icon-button" data-guide="rename-room" onClick={() => setDraft(name)} aria-label="Give the room another name" title="Give the room another name">
          <Icon name="edit" size={12} />
        </button>
      </span>
    );
  }
  return (
    <form
      className="room-name"
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.trim() === name || run((s) => renameRoom(s, roomId, draft))) setDraft(null);
      }}
    >
      <input autoFocus value={draft} maxLength={NAME_LENGTH} aria-label="Name of the room" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setDraft(null))} />
      <button className="primary" type="submit">Save</button>
    </form>
  );
}

/** Who works at a desk, in its small window, with the way to give it to someone. */
function WorksHere({ game, item }: { game: GameState; item: Furniture }) {
  const { seat } = useOfficeView.getState();
  const sitter = game.employees.find((e) => e.id === deskHolders(game).get(item.id));
  const owner = ownerOf(game, item.id);
  return (
    <div className="small works-here">
      <span>
        {sitter ? <strong>{sitter.name}</strong> : owner ? <strong>{owner.name}</strong> : 'Nobody'} {sitter ? 'works here' : owner ? 'has this place' : 'works here'}
        <span className="muted"> · {owner ? (owner === sitter ? 'their own place' : 'their own, but they sit elsewhere while it is broken') : sitter ? 'for now' : 'free'}</span>
      </span>
      <button onClick={() => seat(item.id)} title="Choose in the room’s panel who gets this place">{owner ? 'Change' : 'Give to…'}</button>
    </div>
  );
}

/**
 * The small window of a piece of furniture that was picked in the office: what
 * it is, what it still brings, and what can be done with it. The office keeps
 * it beside the piece.
 */
export function PieceWindow({ game, room, item }: { game: GameState; room: RentedRoom; item: Furniture }) {
  const run = useGameStore((s) => s.run);
  const { selectFurniture, move } = useOfficeView.getState();
  const el = useRef<HTMLDivElement>(null);
  // Opened from the room's panel with the keyboard: the keys go on in this window.
  useEffect(() => {
    if (document.activeElement?.closest('.office-side')) el.current?.focus({ preventScroll: true });
  }, []);
  const spec = furnitureSpec(item.type);
  const pieces = room.furniture;
  const at = pieces.indexOf(item);
  const step = (by: number) => selectFurniture(pieces[(at + by + pieces.length) % pieces.length]!.id);
  const age = game.day - item.boughtOn;
  const fresh = age <= FURNITURE_WORTH.graceDays;

  return (
    <div ref={el} className="piece-window" role="dialog" aria-label={spec.name} tabIndex={-1}>
      <div className="piece-title">
        <strong>
          {spec.name}
          {spec.line && ` · tier ${item.tier}`}
        </strong>
        {pieces.length > 1 && (
          <span className="piece-steps">
            <button onClick={() => step(-1)} aria-label="The piece before this one" title="The piece before this one">‹</button>
            <span className="muted small">{at + 1}/{pieces.length}</span>
            <button onClick={() => step(1)} aria-label="The next piece" title="The next piece">›</button>
          </span>
        )}
      </div>
      {wearsOut(item.type) && (
        <div className="small">
          Condition <Meter value={item.condition / 100} tone="green" label={`Condition ${Math.round(item.condition)}%`} /> {Math.round(item.condition)}%{' '}
          {isBroken(item) && <Tag tone="danger">Broken</Tag>}
        </div>
      )}
      {isWorkplace(room, item) && <WorksHere game={game} item={item} />}
      <p className="muted small">
        {fresh
          ? `New: it gives its whole price back until ${formatDate(item.boughtOn + FURNITURE_WORTH.graceDays)}.`
          : `Second-hand: worth ${formatPercent(worthAt(age))} of its price${wearsOut(item.type) && item.condition < 100 ? ', less its wear' : ''}.`}
      </p>
      <div className="row">
        <button
          data-sound="none"
          aria-label={`Sell it for ${formatMoney(resaleValue(item, game.day))}`}
          title="Sell it"
          onClick={() => {
            if (!run((s) => sellFurniture(s, room.roomId, item.id))) return;
            play('sell');
            selectFurniture(null);
          }}
        >
          <Icon name="sell" size={14} /> {formatMoney(resaleValue(item, game.day))}
        </button>
        <button className="icon-only" data-sound="none" onClick={() => run((s) => rotateFurniture(s, room.roomId, item.id)) && play('turn')} aria-label="Turn it a quarter" title="Turn it a quarter (R)"><Icon name="turn" size={16} /></button>
        <button className="icon-only" onClick={() => move({ roomId: room.roomId, furnitureId: item.id, turn: item.turn })} aria-label="Move it" title="Move it: pick it up and put it down somewhere else, on this floor or another"><Icon name="move" size={16} /></button>
        <button
          className="icon-only"
          data-sound="none"
          aria-label="Store it"
          title="Store it (I): put it away for free, to place in any room that takes it later"
          onClick={() => {
            if (!run((s) => storeFurniture(s, room.roomId, item.id))) return;
            play(placeSound(item.type));
            selectFurniture(null);
          }}
        >
          <Icon name="store" size={16} />
        </button>
        <button className="link" onClick={() => selectFurniture(null)} title="Close (Esc)">Cancel</button>
      </div>
    </div>
  );
}

/**
 * The workplaces of an office or a management office: how many are taken, who
 * works at each, and whose own place it is. A place is given to someone from
 * the list that opens under it; the places that are nobody's can go to a
 * whole job at once, so that a department gets the room to itself.
 */
/** The pieces of the gift shop that hold goods (0.24.0, #522), numbered as in the Merchandise tab: what stands on each, and a menu to change it. */
function ShopShelves({ game, room, onShow }: { game: GameState; room: RentedRoom; onShow: (furnitureId: Id) => void }) {
  const run = useGameStore((s) => s.run);
  const pieces = shelfPieces(game).filter((p) => p.room.roomId === room.roomId);
  if (pieces.length === 0) return null;
  return (
    <div className="workplaces">
      <h3>Shelves</h3>
      <ol>
        {pieces.map((p) => {
          const item = game.merch.items.find((i) => i.id === p.piece.goods);
          const choices = game.merch.items.filter((i) => MERCH_KINDS[i.kind].group === p.group);
          return (
            <li key={p.piece.id}>
              <div className="workplace">
                <button className="place-number" onClick={() => onShow(p.piece.id)} title="Show this piece in the office" aria-label={`${p.label}: show it in the office`}>{p.number}</button>
                <span className="place-who">
                  <strong>{p.label}</strong> <span className="muted small">· {item ? item.name : 'empty'}</span>
                </span>
                <select value={p.piece.goods ?? ''} aria-label={`What stands on ${p.label}`} onChange={(e) => run((s) => (e.target.value ? placeItem(s, e.target.value, p.piece.id) : clearShelf(s, p.piece.id)))}>
                  <option value="">Empty</option>
                  {choices.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                </select>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Who a dressing room is for (0.25.0, #672): everyone, or one host, who is made up here alone and is harder for fans to reach. */
function DressingFor({ game, room }: { game: GameState; room: RentedRoom }) {
  const run = useGameStore((s) => s.run);
  const hosts = game.employees.filter((e) => e.role === 'host').sort((a, b) => b.fame - a.fame || a.name.localeCompare(b.name));
  const owner = hosts.find((h) => h.id === room.hostId);
  return (
    <div className="workplaces">
      <h3>For</h3>
      <select value={owner?.id ?? ''} aria-label="Who this dressing room is for" onChange={(e) => run((s) => setRoomHost(s, room.roomId, e.target.value || null))}>
        <option value="">Everyone</option>
        {hosts.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
      </select>
      <p className="muted small">
        {owner ? `Only ${owner.name} is made up here, and fans find a host with a room of their own harder to reach.` : 'Hosts of TV shows are made up here, the most famous first. Set it for one host and they get it to themselves.'}
      </p>
    </div>
  );
}

/** Who an office or a management office is for (0.26.0, #796): everyone, or one department, which sits there first and is the only one that works there. */
function DepartmentFor({ room }: { room: RentedRoom }) {
  const run = useGameStore((s) => s.run);
  const departments = roomDepartments(room);
  if (departments.length === 0) return null;
  const only = room.onlyDepartment;
  return (
    <div className="workplaces">
      <label>
        <span className="muted small">For </span>
        <select value={only ?? ''} aria-label="Which department this room is for" onChange={(e) => run((s) => setRoomDepartment(s, room.roomId, (e.target.value || null) as Department | null))}>
          <option value="">Everyone</option>
          {departments.map((d) => <option key={d} value={d}>{DEPARTMENT_NAMES[d]}</option>)}
        </select>
      </label>
      <p className="muted small">{only ? `Only ${DEPARTMENT_NAMES[only]} works here, and they sit here before anywhere else.` : 'Set it for one department and only they work here.'}</p>
    </div>
  );
}

function Workplaces({ game, room, onShow }: { game: GameState; room: RentedRoom; onShow: (furnitureId: Id) => void }) {
  const run = useGameStore((s) => s.run);
  const seating = useOfficeView((s) => s.seating);
  const { seat } = useOfficeView.getState();
  const places = workplacesIn(room);
  const holders = deskHolders(game);
  const words = WORKPLACE_WORDS[room.type!] ?? WORKPLACE_WORDS.office!;
  const piece = words.piece;
  const taken = places.filter((item) => holders.has(item.id)).length;
  /** Everyone who works at this kind of desk, by job and then by name. */
  const people = game.employees.filter((e) => needsDesk(e.role) && deskOf(e) === piece && worksIn(room, e)).sort((a, b) => jobOf(a).localeCompare(jobOf(b)) || a.name.localeCompare(b.name));
  const open = places.some((item) => !ownerOf(game, item.id));
  /** The jobs that have people without a place of their own, with how many. */
  const jobs = [...new Set(people.map((e) => e.role))].map((role) => ({ role, waiting: people.filter((e) => e.role === role && !ownDesk(game, e)).length })).filter((job) => job.waiting > 0);
  // The place whose list is open is brought into view, with the list under it.
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (seating) row.current?.scrollIntoView({ block: 'nearest' });
  }, [seating]);

  return (
    <div className="workplaces">
      <h3>
        Workplaces <span className="muted small">{places.length === 0 ? 'none yet' : `${taken} of ${places.length} taken`}</span>
      </h3>
      <DepartmentFor room={room} />
      {places.length === 0 ? (
        <p className="muted small">Every {furnitureSpec(piece).name.toLowerCase()} in this room is a workplace for one {words.one}.</p>
      ) : (
        <ol>
          {places.map((item, n) => {
            const sitter = game.employees.find((e) => e.id === holders.get(item.id));
            const owner = ownerOf(game, item.id);
            return (
              <li key={item.id} ref={seating === item.id ? row : undefined}>
                <div className="workplace">
                  <button className="place-number" onClick={() => onShow(item.id)} title="Show this desk in the office" aria-label={`Workplace ${n + 1}: show it in the office`}>{n + 1}</button>
                  <span className="place-who">
                    {sitter ? <strong>{sitter.name}</strong> : owner ? <strong>{owner.name}</strong> : <span className="muted">Free</span>}
                    {(sitter ?? owner) && <span className="muted small"> · {jobOf((sitter ?? owner)!)}</span>}
                    <span className="muted small place-note">
                      {isBroken(item) ? (owner ? 'Their own place, but it is broken' : 'Broken') : owner && owner === sitter ? 'Their own place' : null}
                    </span>
                  </span>
                  <button className={seating === item.id ? 'active' : undefined} aria-expanded={seating === item.id} onClick={() => seat(seating === item.id ? null : item.id)}>
                    {owner ? 'Change' : 'Give to…'}
                  </button>
                </div>
                {seating === item.id && (
                  <div className="seat-picker" role="group" aria-label={`Who gets workplace ${n + 1}`}>
                    {people.length === 0 && <p className="muted small">You have no {words.many} yet.</p>}
                    {people.map((e) => {
                      const own = ownDesk(game, e);
                      const has = employeesWithDesk(game).get(e.id);
                      return (
                        <button key={e.id} className={owner === e ? 'active' : undefined} aria-pressed={owner === e} onClick={() => run((s) => assignDesk(s, e.id, item.id)) && seat(null)}>
                          <Avatar name={e.name} size={28} />
                          <span>
                            <strong>{e.name}</strong>
                            <span className="muted small"> · {jobOf(e)}</span>
                            <span className="muted small place-note">{own ? (own.item.id === item.id ? 'This is their own place' : `Own place in ${own.room.name}`) : has ? `Now in ${roomName(game, has.roomId)}` : 'Has no desk at all'}</span>
                          </span>
                        </button>
                      );
                    })}
                    {owner && (
                      <button onClick={() => run((s) => assignDesk(s, owner.id, null)) && seat(null)}>
                        <span>
                          <strong>Nobody</strong>
                          <span className="muted small place-note">Whoever needs a desk takes it</span>
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {open && jobs.length > 0 && (
        <div className="seat-groups">
          <span className="muted small">Give the places that are nobody’s own to:</span>
          {jobs.map(({ role, waiting }) => (
            <button key={role} onClick={() => run((s) => seatGroup(s, room.roomId, role))} title={`${waiting} without a place of their own`}>
              {ROLE_TITLES[role]} ({waiting})
            </button>
          ))}
        </div>
      )}
      {places.length > 0 && <p className="muted small">Whoever has no place of their own takes a desk that is free, the newest first, and may be moved when others come or go. A room’s comfort and cleanliness count for whoever works in it.</p>}
    </div>
  );
}

/** The rooms that have workplaces, with the piece that is one and who works there. */
const WORKPLACE_WORDS: Partial<Record<RoomType, { piece: FurnitureType; one: string; many: string }>> = {
  office: { piece: 'workstation', one: 'member of the office staff', many: 'office staff' },
  managementOffice: { piece: 'managerDesk', one: 'manager', many: 'managers' },
  writersRoom: { piece: 'writingDesk', one: 'writer', many: 'writers' },
  editingRoom: { piece: 'editingDesk', one: 'video editor', many: 'video editors' },
  audioRoom: { piece: 'audioDesk', one: 'audio engineer', many: 'audio engineers' },
  musicSchedulingOffice: { piece: 'schedulingDesk', one: 'music scheduler', many: 'music schedulers' },
  canteen: { piece: 'stove', one: 'cook', many: 'cooks' },
  postRoom: { piece: 'sortingCase', one: 'clerk', many: 'post room clerks' },
  callCentre: { piece: 'callDesk', one: 'call agent', many: 'call agents' },
  workshop: { piece: 'trainerDesk', one: 'talent manager', many: 'talent managers' },
  securityRoom: { piece: 'securityDesk', one: 'guard', many: 'guards' },
  psychologistRoom: { piece: 'psychologistChair', one: 'psychologist', many: 'psychologists' },
  weatherStudio: { piece: 'weatherDesk', one: 'meteorologist', many: 'meteorologists' },
  giftShop: { piece: 'till', one: 'salesperson on the till', many: 'salespeople on the till' },
  storageRoom: { piece: 'handTruck', one: 'salesperson on orders', many: 'salespeople on orders' },
};

type RoomTab = 'info' | 'workplaces' | 'checklist' | 'configure';

const ROOM_TABS: { id: RoomTab; label: string; icon: IconName }[] = [
  { id: 'info', label: 'Info', icon: 'info' },
  { id: 'workplaces', label: 'Workplaces', icon: 'people' },
  { id: 'checklist', label: 'Checklist', icon: 'check' },
  { id: 'configure', label: 'Configure', icon: 'settings' },
];

export function RoomPanel({ roomId, room, onSelectFurniture, onClose }: {
  roomId: string;
  room: RentedRoom | undefined;
  /** Opens the small window of a piece, for those who can't click it in the office. */
  onSelectFurniture: (id: Id) => void;
  onClose: () => void;
}) {
  const run = useGameStore((s) => s.run);
  const game = useGame();
  // The tab is not saved. The panel is mounted afresh for each room, so every room opens on Info; one with no kind yet opens on Configure, where its kind is chosen (0.26.0, #795).
  const [tab, setTab] = useState<RoomTab>(() => (room && !room.type && !roomLayout(game, roomId)?.fixed ? 'configure' : 'info'));
  const seating = useOfficeView((s) => s.seating);
  // "Give to…" in a desk's small window opens its list of people, which is on the Workplaces tab.
  useEffect(() => {
    if (seating) setTab('workplaces');
  }, [seating]);
  const layout = roomLayout(game, roomId);
  // A room that is gone, in a game that was loaded while its panel stood open: nothing to show.
  if (!layout) return null;
  const rent = monthlyRent(layout, game);
  const close = (
    <button className="icon-button" onClick={onClose} aria-label="Close" title="Close">
      <Icon name="close-button" size={20} />
    </button>
  );

  if (!room) return null;

  /** The room's own furniture, and the desk it uses in a control room next door. */
  const kit = studioKit(game, room);
  const desks = borrowedDesks(game);
  const lent = desks.get(roomId);
  const nextDoor = adjacentRooms(game, roomId).map((r) => r.name);
  /** The rooms next door, and why each can't be joined to this one, if it can't. */
  const joinable = adjacentRooms(game, roomId).map((other) => {
    const plan = joinPlan(game, roomId, other.id);
    return { other, why: 'error' in plan ? plan.error : null };
  });
  const requirements = checklist(room);
  /** What the checklist still asks for. */
  const missing = requirements.filter(([type, count]) => countOf(kit, type) < count);
  const comfort = roomComfort(room);
  /** What a bare room lacks, if people work here and the company is big enough for it to count (0.24.0, #515). */
  const bare = bareness(room);
  const lackingCost = bareCost(room);
  const desked = lackingCost > 0 ? employeesWithDesk(game) : null;
  const lacking =
    desked && game.employees.length >= BARE.from && game.employees.some((e) => workplaces(game, e, desked).some((r) => r.roomId === roomId))
      ? {
          ...bare,
          cost: lackingCost,
          what: [bare.comfort > 0 && `${bare.comfort === 1 ? 'one comfort point' : `${bare.comfort} comfort points`} (a plant)`, bare.bin && 'a bin'].filter(Boolean).join(' and '),
        }
      : null;
  /** A TV studio's own control room (0.16.0), and whether a piece is one that stands there. */
  const control = isTvStudio(room.type) ? controlRoomOf(game, roomId) : undefined;
  const tvKit = (type: FurnitureType) => isTvStudio(room.type) && CONTROL_ROOM_KIT.includes(type);
  const crew = crewing(game);
  const outdated = outdatedItems(game, room);
  const level = equipmentLevel(game, room, toCalendarDate(game.day).year);
  const tiered = kit.some((f) => furnitureSpec(f.type).line);
  /** The tabs the room has: one that has nothing for a tab doesn't show it, and one with only Info shows no row. */
  const hasWorkplaces = (!!room.type && !!WORKPLACE_WORDS[room.type] && (room.type !== 'canteen' || room.furniture.some((f) => f.type === 'stove'))) || room.type === 'giftShop' || room.type === 'dressingRoom';
  const present: Record<RoomTab, boolean> = { info: true, workplaces: hasWorkplaces, checklist: requirements.length > 0 || outdated.length > 0, configure: !layout.fixed };
  const tabs = ROOM_TABS.filter((t) => present[t.id]);
  const shown: RoomTab = present[tab] ? tab : 'info';
  const info = shown === 'info';
  /** Something on the checklist is missing, or there is equipment to upgrade. */
  const checklistOpen = missing.length > 0 || outdated.length > 0;

  return (
    <Panel title={layout.name} className="room-panel" help={room.type && isStudioType(room.type) ? 'studios' : room.type === 'canteen' || room.type === 'meetingRoom' || room.type === 'postRoom' ? 'morale' : room.type === 'callCentre' ? 'call-centre' : room.type === 'audioRoom' || room.type === 'musicSchedulingOffice' ? 'writers' : room.type === 'library' ? 'content-market' : room.type === 'managementOffice' ? 'managers' : room.type === 'workshop' || room.type === 'psychologistRoom' ? 'staff' : 'office'} actions={close}>
      {tabs.length > 1 && (
        <div className="segmented room-tabs" role="tablist" aria-label="Room window">
          {tabs.map((t) => (
            <button key={t.id} role="tab" data-guide={`room-tab-${t.id}`} aria-selected={t.id === shown} className={t.id === shown ? 'active' : undefined} aria-label={t.label} title={t.label} onClick={() => setTab(t.id)}>
              <Icon name={t.icon} size={18} />
              {t.id === 'checklist' && checklistOpen && <span className="dot" role="img" aria-label="Something is missing or can be upgraded" />}
            </button>
          ))}
        </div>
      )}

      {info && <dl className="facts">
        <dt>Rent</dt>
        <dd>{layout.fixed ? 'Comes with the building' : `${formatMoney(rent)} / month`}</dd>
        {!layout.fixed && (
          <>
            <dt>Name</dt>
            <dd><RoomName key={`${roomId}:${room.name}`} roomId={roomId} name={room.name} /></dd>
          </>
        )}
        <dt>Kind</dt>
        <dd>{room.type ? ROOM_TYPE_NAMES[room.type] : 'Not chosen yet'}</dd>
        <dt>Size</dt>
        <dd>{layout.w} × {layout.h} tiles</dd>
        <dt>Cleanliness</dt>
        <dd>
          <Meter value={room.cleanliness / 100} tone="green" label={`Cleanliness ${Math.round(room.cleanliness)}%`} /> {Math.round(room.cleanliness)}%
          {room.cleanliness < CLEANLINESS.cleanEnough && <span className="muted small"> · work and morale suffer</span>}
        </dd>
        {room.type === 'canteen' && (
          <>
            <dt>Seats</dt>
            <dd>{Math.floor(canteenSeats(room))} for {game.employees.length} staff</dd>
            <dt>Hot meals</dt>
            <dd>{hotMealsText(game)}</dd>
          </>
        )}
        {room.type === 'meetingRoom' && (
          <>
            <dt>Seats</dt>
            <dd>{meetingSeats(room)}</dd>
            <dt>Today</dt>
            <dd>{meetingsToday(game)}</dd>
          </>
        )}
        {room.type === 'postRoom' && (
          <>
            <dt>Post</dt>
            <dd>{postText(game)}</dd>
          </>
        )}
        {room.type === 'giftShop' && (
          <>
            <dt>Goods</dt>
            <dd>{MERCH_GROUPS.map((group) => `${GROUP_NAMES[group]}: ${Math.round(groupOnShow(game, group))} on show of ${groupHolds(game, group)}`).join(' · ')}</dd>
          </>
        )}
        {room.type === 'storageRoom' && (
          <>
            <dt>Orders</dt>
            <dd>{ordersBlocker(game) ?? (storageNextToShop(game, room.roomId) ? 'Packed here, for the gift shop next door' : 'Not next to a gift shop: orders stop. Build it wall to wall with the shop.')}</dd>
          </>
        )}
        {room.type === 'callCentre' && (
          <>
            <dt>Calls</dt>
            <dd>{callsText(game)}</dd>
          </>
        )}
        {room.type === 'securityRoom' && (
          <>
            <dt>Guarded</dt>
            <dd>{securityText(game)}</dd>
          </>
        )}
        {studioWatch(game, room) && (
          <>
            <dt>Thieves</dt>
            <dd>{studioWatch(game, room)}</dd>
          </>
        )}
        {room.type === 'workshop' && (
          <>
            <dt>Courses</dt>
            <dd><WorkshopCourses game={game} room={room} /></dd>
          </>
        )}
        {room.type === 'audioRoom' && (
          <>
            <dt>Looks after</dt>
            <dd>{engineeringText(game)}</dd>
          </>
        )}
        {room.type === 'musicSchedulingOffice' && (
          <>
            <dt>Looks after</dt>
            <dd>{schedulingText(game)}</dd>
          </>
        )}
        {room.type === 'psychologistRoom' && (
          <>
            <dt>Sees today</dt>
            <dd>{visitsToday(game, employeesWithDesk(game)).map((v) => v.visitor.name).join(', ') || 'Nobody'}</dd>
          </>
        )}
      </dl>}

      {shown === 'configure' && room.furniture.length === 0 && !layout.fixed && (
        <details className="change-kind" open={!room.type}>
          <summary>{room.type ? 'Make it another kind of room' : 'Choose what kind of room it is'}</summary>
          <RoomKinds value={room.type} onChange={(type) => run((s) => setRoomType(s, roomId, type))} />
        </details>
      )}

      {info && room.issue && (
        <p>
          <Tag tone="warning">The {room.issue.kind} has failed</Tag>{' '}
          <span className="muted small">Morale here suffers until maintenance staff fix it.</span>
        </p>
      )}

      {shown === 'workplaces' && room.type && WORKPLACE_WORDS[room.type] && (room.type !== 'canteen' || room.furniture.some((f) => f.type === 'stove')) && <Workplaces game={game} room={room} onShow={onSelectFurniture} />}
      {shown === 'workplaces' && room.type === 'giftShop' && <ShopShelves game={game} room={room} onShow={onSelectFurniture} />}
      {shown === 'workplaces' && room.type === 'dressingRoom' && <DressingFor game={game} room={room} />}
      {info && room.type === 'ceoOffice' && (
        <p className="muted small">
          {room.furniture.some((f) => f.type === 'ceoDesk') ? `This is your own office, ${game.playerName}: you work at the desk here.` : 'This is your own office. With a CEO’s desk in it, you work here instead of standing in the hall.'}
        </p>
      )}

      {shown === 'checklist' && requirements.length > 0 && (
        <div className="requirements">
          <h3>{room.type && isStudioType(room.type) ? 'Studio checklist' : 'Checklist'}</h3>
          <ul>
            {requirements.map(([type, count]) => {
              const have = countOf(kit, type);
              return (
                <li key={type} className={have >= count ? 'done' : undefined}>
                  <span className="check" aria-hidden="true">{have >= count && <Icon name="check" size={9} />}</span>
                  <span>
                    {furnitureSpec(type).name} {have}/{count}
                    {have < count && saleBlocker(game, type) && <span className="muted small"> · {saleBlocker(game, type)}</span>}
                    {lent && lent.item.type === REMOTE_DESKS[type] && <span className="muted small"> · an audio mixer in {roomName(game, lent.roomId)} next door</span>}
                    {tvKit(type) && <span className="muted small"> · {control ? `in ${control.name} next door` : 'in a control room next door'}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
          {missing.length === 0 && <Tag tone="good">{room.type === 'eventHall' ? (game.techs.includes('talentShowFormat') ? 'Ready for events and talent shows' : 'Ready for events') : room.type && isStudioType(room.type) ? 'Ready to broadcast' : 'Ready to use'}</Tag>}
          {room.type === 'eventHall' && (
            <div>
              <h3>For its audience</h3>
              <p className="muted small">Not on the checklist, but the review of an event here depends on it: one bar for every {EVENT_NEEDS.seatsPerBar} seats, one food stall for every {EVENT_NEEDS.seatsPerStall} and one working toilet on this floor for every {EVENT_NEEDS.seatsPerToilet}.</p>
              <ReviewLine review={reviewOf(game, room)} expect={false} />
            </div>
          )}
          {room.type === 'radioTalkStudio' && !requirements.some(([type]) => type === 'talkTable') && (
            <p className="muted small">The mixing desk here seats the guests, so this studio needs no talk table.</p>
          )}
          {room.type === 'toilets' && (
            <p className="muted small">People on this floor come here instead of going down the stairs, and those who work on this floor are a little happier ({hasToilets(game, layout.floor) ? `+${COMFORT.toilets} morale` : `+${COMFORT.toilets} morale once complete`}).</p>
          )}
          {isTvStudio(room.type) && !control && (
            <p className="muted small">
              A TV studio has a control room of its own, wall to wall with it, for its control desk and its audio mixer: build one and choose “Control room”; the game proposes the place beside the studio.
              {nextDoor.length > 0 ? ` Next door now: ${either(nextDoor)}.` : ''}
            </p>
          )}
          {control && crewPosts(game).some((p) => p.key === roomId) && (
            <p className="muted small">
              {crew.posts.has(roomId)
                ? `${game.employees.find((e) => e.id === crew.posts.get(roomId))?.name ?? 'A technician'} works its control room while its shows are on.`
                : `Nobody works its control room: its shows go out at ${Math.round(CONTROL_ROOM.unmanned * 100)}% of the studio’s level. A technician works two control rooms, after the master control room.`}
            </p>
          )}
          {missing.some(([type]) => REMOTE_DESKS[type]) && (
            <p className="muted small">
              The {furnitureSpec(missing.find(([type]) => REMOTE_DESKS[type])![0]).name.toLowerCase()} can also be an {furnitureSpec(REMOTE_DESKS[missing.find(([type]) => REMOTE_DESKS[type])![0]]!).name.toLowerCase()} in a control room next door
              {nextDoor.length > 0 ? ` (${either(nextDoor)})` : ': a room built wall to wall with this one'}.
            </p>
          )}
          {lent && <p className="muted small">With an audio mixer in a control room, this studio works {Math.round((CONTROL_ROOM.studioLevel - 1) * 100)}% better.</p>}
          {kit.some(isBroken) && room.type && isStudioType(room.type) && (
            <p><Tag tone="danger">Broken equipment halves this studio’s level</Tag></p>
          )}
          {tiered && room.type !== 'office' && (
            <p className="muted small">
              Equipment level {Math.round(level * 100)}%
              {level < 1 ? ': older than what rivals use now, which lowers show quality.' : level > 1 ? ': ahead of its time.' : '.'}
            </p>
          )}
        </div>
      )}

      {info && room.type && isStudioType(room.type) && requirements.length > 0 && isUnlocked(game, 'sales') && <LetStudio game={game} room={room} />}
      {info && room.type === 'switchRoom' && room.furniture.some(isBroken) && (() => {
        const off = game.rooms.filter((r) => studioOnBrokenBoard(game, r)).map((r) => roomName(game, r.roomId));
        return <p><Tag tone="danger">{off.length > 0 ? `Broken: ${either(off)} ${off.length === 1 ? 'is' : 'are'} off the air until a technician repairs it` : 'Broken: it carries nothing until a technician repairs it'}</Tag></p>;
      })()}
      {info && (room.type === 'office' || room.type === 'writersRoom') && serversRequired(game) && (() => {
        const mine = pcList(game).filter((p) => p.room.roomId === roomId);
        const bare = mine.filter((p) => unservedPcs(game).has(p.item.id)).length;
        return bare > 0 ? <p><Tag tone="danger">{bare} of {mine.length} {mine.length === 1 ? 'PC has' : 'PCs have'} no server: they work like electric typewriters</Tag></p> : null;
      })()}
      {info && room.type === 'library' && room.furniture.some((f) => f.type === 'serverRack') && (() => {
        const racks = rackList(game).filter((r) => r.room.roomId === roomId);
        const fed = fedRacks(game).filter((r) => r.room.roomId === roomId).length;
        const pcs = pcList(game).length;
        return <p className="small">{racks.length} {racks.length === 1 ? 'server rack' : 'server racks'}, {fed} drawn to master control: each carries one channel and up to {SERVERS.pcsPerRack} PCs. {pcs - unservedPcs(game).size} of {pcs} PCs have a server.</p>;
      })()}
      {info && room.type === 'controlRoom' && (
        <div className="requirements">
          <h3>Serves</h3>
          {(() => {
            const studio = [...tvControlRooms(game)].find(([, c]) => c.roomId === roomId)?.[0];
            if (!studio) return null;
            const kit = CONTROL_ROOM_KIT.map((type) => `${furnitureSpec(type).name.toLowerCase()} ${countOf(room.furniture, type) > 0 ? '✓' : 'missing'}`).join(', ');
            return (
              <p className="small">
                The control room of {roomName(game, studio)}: {kit}.{' '}
                {crew.posts.has(studio) ? `${game.employees.find((e) => e.id === crew.posts.get(studio))?.name ?? 'A technician'} works it.` : crewPosts(game).some((p) => p.key === studio) ? 'Nobody works it: hire a technician.' : 'A technician works it once the studio has a show on the schedule.'}
              </p>
            );
          })()}
          {room.furniture.length === 0 ? (
            <p className="muted small">
              Beside a TV studio, place a control desk and an audio mixer here. Beside a radio studio, an audio mixer alone: a radio studio next door that has no mixing desk of its own uses it, and works{' '}
              {Math.round((CONTROL_ROOM.studioLevel - 1) * 100)}% better for it.
            </p>
          ) : (
            <ul>
              {room.furniture.filter((desk) => desk.type === 'audioMixer' && ![...tvControlRooms(game).values()].some((c) => c.roomId === roomId)).map((desk) => {
                const studio = [...desks].find(([, d]) => d.item.id === desk.id)?.[0];
                const type = studio ? findRoom(game, studio)?.type : undefined;
                return (
                  <li key={desk.id} className={studio ? 'done' : undefined}>
                    <span className="check" aria-hidden="true">{studio && <Icon name="check" size={9} />}</span>
                    {furnitureSpec(desk.type).name}: {studio ? `${roomName(game, studio)}${type ? ` (${inText(ROOM_TYPE_NAMES[type])})` : ''}` : 'no studio next door needs it'}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="muted small">{nextDoor.length > 0 ? `Next door: ${nextDoor.join(' and ')}.` : 'No room stands wall to wall with this one yet.'} Each desk serves one studio.</p>
        </div>
      )}

      {info && room.type === 'weatherStudio' && (
        <div className="requirements">
          <h3>Serves</h3>
          {(() => {
            const studio = studioServed(game, roomId);
            if (!studio) return <p className="muted small">Needs a TV news studio or a radio talk studio next door{isFurnished(room) ? '' : ', and everything on its checklist'}.{nextDoor.length > 0 ? ` Next door now: ${nextDoor.join(' and ')}.` : ''}</p>;
            const rate = weatherRate(game, employeesWithDesk(game), roomId);
            return <p className="small">The weather studio of {studio.name}: its news shows draw {rate > 0 ? `${Math.round((WEATHER.lift - 1) * rate * 100)}% more` : `more once a meteorologist works at the weather desk (${Math.round((WEATHER.lift - 1) * 100)}% for an average one)`}.</p>;
          })()}
        </div>
      )}
      {info && weatherStudioOf(game, roomId) && (
        <p className="muted small">{weatherStudioOf(game, roomId)!.name} next door is its weather studio: its news shows draw more with a meteorologist at work there.</p>
      )}

      {info && room.type === 'liveRoom' && (
        <div className="requirements">
          <h3>Serves</h3>
          {(() => {
            const studio = liveStudioServed(game, roomId);
            if (!studio) return <p className="muted small">Build it wall to wall with a radio studio{isFurnished(room) ? '' : ', and fill everything on its checklist'}.{nextDoor.length > 0 ? ` Next door now: ${nextDoor.join(' and ')}.` : ''}</p>;
            const station = game.channels.find((c) => c.schedule.some((id) => game.shows.find((s) => s.id === id)?.studioId === studio.roomId));
            const working = !!station?.engineerId && employeesWithDesk(game).has(station.engineerId);
            return <p className="small">The live room of {studio.name}: its music shows draw more while the band plays, up to {Math.round((LIVE_ROOM.lift - 1) * 100)}% for an average audio engineer{working ? '.' : ', once the station has one at work.'}</p>;
          })()}
        </div>
      )}
      {info && liveRoomOf(game, roomId) && (
        <p className="muted small">{liveRoomOf(game, roomId)!.name} next door is its live room: its music shows draw more, the more so with a good audio engineer on the station.</p>
      )}

      {info && room.type === 'masterControl' && (
        <div className="requirements">
          <h3>Sends out</h3>
          {(() => {
            const through = game.channels.filter((c) => throughMasterControl(game, c));
            const working = masterControlRoom(game)?.roomId === roomId;
            if (!needsMasterControl(game)) return <p className="muted small">Every channel goes out through here, once it has a license.</p>;
            return (
              <p className="small">
                {working ? `${through.map((c) => c.name).join(', ')}.` : 'Nothing yet: it needs everything on its checklist.'}{' '}
                {working && (crew.posts.has('mcr') ? `${game.employees.find((e) => e.id === crew.posts.get('mcr'))?.name ?? 'A technician'} works its desk.` : 'Nobody works its desk: hire a technician, or those channels stay off the air.')}
              </p>
            );
          })()}
        </div>
      )}

      {shown === 'checklist' && outdated.length > 0 && (
        <div className="row">
          <button className="primary" data-sound="none" onClick={() => run((s) => upgradeEquipment(s, roomId)) && play(placeSound(outdated[0]!.type))}>
            Upgrade {outdated.length} item{outdated.length === 1 ? '' : 's'} · {formatMoney(upgradeCost(game, roomId))}
          </button>
          <span className="muted small">Old equipment is sold at half price.</span>
        </div>
      )}

      {info && room.furniture.some((f) => furnitureSpec(f.type).comfort) && (
        <p className="muted small">
          Comfort +{comfort} morale{room.type === 'canteen' ? ' for everyone the canteen has a seat for' : room.type === 'reception' ? ': none, nobody works here' : ' for the people who work here'}
          {room.type !== 'reception' && ` (${COMFORT.maxPieces} pieces count at most).`}
        </p>
      )}

      {info && lacking && (
        <p className="small">
          <Tag tone={lacking.comfort >= BARE.comfort && lacking.bin ? 'danger' : 'warning'}>{lacking.comfort >= BARE.comfort && lacking.bin ? 'Dreadful' : 'Bare'}</Tag> It lacks {lacking.what}: −{lacking.cost} morale for the people who work here.
        </p>
      )}

      {shown === 'configure' && joinable.length > 0 && (
        <div className="furniture-shop">
          <h3>Join with…</h3>
          <p className="muted small">The wall between the two comes down and they are one room, with this room’s name and door. It costs nothing.</p>
          <div className="seat-groups">
            {joinable.map(({ other, why }) => (
              <button key={other.id} data-guide={`join-${other.id}`} disabled={why !== null} title={why ?? `Join ${other.name} to this room`} onClick={() => run((s) => joinRooms(s, roomId, other.id))}>
                {other.name}
              </button>
            ))}
          </div>
          {joinable.map(({ other, why }) => why && <p key={other.id} className="muted small">{other.name}: {why}</p>)}
        </div>
      )}

      {shown === 'configure' && (
        <div className="row">
          <button
            data-guide="reshape-room"
            disabled={Boolean(room.parts)}
            onClick={() => useOfficeView.getState().draw({ roomId, kind: room.type, rect: { x: room.x, y: room.y, w: room.w, h: room.h }, door: room.door })}
            title={room.parts ? 'A joined room can’t be redrawn: take it away and build again' : 'Make it larger or smaller, or move its door'}
          >
            Change its shape or door
          </button>
          <button
            className="link danger"
            onClick={() => run((s) => releaseRoom(s, roomId)) && onClose()}
            disabled={room.furniture.length > 0}
            title={room.furniture.length > 0 ? 'Sell or store the furniture first' : 'Its walls go and the floor is corridor again; what it cost to build does not come back'}
          >
            Take this room away
          </button>
        </div>
      )}
    </Panel>
  );
}

/** Letting an unused studio to a tenant for a year, or the letting that runs (0.20.0, #148). */
function LetStudio({ game, room }: { game: GameState; room: RentedRoom }) {
  const run = useGameStore((s) => s.run);
  const deal = letOf(game, room.roomId);
  if (deal) {
    const cost = buyOutCost(game, deal);
    return (
      <p className="small">
        Let to {deal.tenant} until {formatDate(deal.endDay)}, {formatMoney(deal.monthly)} a month.{' '}
        <button type="button" className="link danger" onClick={() => confirmThen({ title: 'Buy the tenant out now?', text: `It costs ${formatMoney(cost)}.`, confirm: 'Buy out', danger: true }, () => run((s) => buyOut(s, deal.id)))}>
          Buy out {formatMoney(cost)}
        </button>
      </p>
    );
  }
  const blocker = letBlocker(game, room);
  return (
    <p className="small">
      <button type="button" disabled={blocker !== null} title={blocker ?? 'Needs someone in Sales at a desk'} onClick={() => run((s) => letStudio(s, room.roomId))}>
        Let out this studio
      </button>{' '}
      <span className="muted">{blocker ?? `${tenantFor(game, room)}, ${formatMoney(letFee(game, room))} a month for a year`}</span>
    </p>
  );
}
