import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { installUiSounds } from '../audio/player';
import { BANKRUPTCY_MONTHS } from '../config/balance';
import { isTextField, speedForKey } from './keys';
import { CheatConsole } from './CheatConsole';
import { CONFETTI } from './confetti';
import { DilemmaPopup } from './DilemmaPopup';
import { desktop } from '../persistence/desktop';
import { Guide } from './Guide';
import { HomeScreen } from './HomeScreen';
import { ConfirmDialog } from './ConfirmDialog';
import { TooltipLayer } from './TooltipLayer';
import { Icon, type IconName } from './Icon';
import { BroadcastScreen } from './screens/BroadcastScreen';
import { useOnAir, type BroadcastSection } from './onAir';
import { CablesScreen } from './screens/CablesScreen';
import { CatalogScreen } from './screens/CatalogScreen';
import { FinanceScreen } from './screens/FinanceScreen';
import { GarageScreen } from './screens/GarageScreen';
import { InboxScreen } from './screens/InboxScreen';
import { Newspaper } from './Newspaper';
import { useInbox } from './inbox';
import { useShowForm } from './showFormView';
import { ShowFormScreen } from './screens/ShowForm';
import { auctionsToBid, licenseToBuy } from '../sim/auctions';
import { cablesToDraw } from '../sim/control';
import { firstParagraph, unreadCount } from '../sim/inbox';
import { LicensesScreen } from './screens/LicensesScreen';
import { OfficeOverview, OfficeStage } from './screens/OfficeScreen';
import { EventsScreen } from './screens/EventsScreen';
import { MarketingScreen } from './screens/MarketingScreen';
import { NewCampaignScreen } from './screens/NewCampaignScreen';
import { PlanEventScreen } from './screens/PlanEventScreen';
import { MilestonesScreen } from './screens/MilestonesScreen';
import { ResearchScreen } from './screens/ResearchScreen';
import { SalesScreen } from './screens/SalesScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StaffScreen } from './screens/StaffScreen';
import { WikiScreen } from './screens/WikiScreen';
import { useWiki } from './wiki';
import { useOfficeView } from './officeView';
import { getMilestone } from '../config/milestones';
import { UNLOCKS, type Feature } from '../config/unlocks';
import type { GameState } from '../sim/state';
import { findRoom, roomLayout } from '../sim/office';
import { levelPay, opensText } from '../sim/levels';
import { isUnlocked, lockedReason } from '../sim/unlocks';
import { vanBlocker } from '../sim/newsVans';
import { formatMoney } from './format';
import { useGameStore } from './store';
import { StatusBar } from './StatusBar';
import { useGameLoop } from './useGameLoop';
import { Window, type WindowPlace, type WindowSize } from './Window';

// The awards night has a 3D stage of its own, which is only loaded when a night is held.
const AwardShow = lazy(() => import('./AwardShow').then((m) => ({ default: m.AwardShow })));

const NOTICE_MS = 4000;
/** How long a pop-up about a window stays up when nobody touches it. */
const ALERT_MS = 12000;

/** What a window's screen is given: a way to close its own window, and to open another, with the other's name. */
export interface ScreenProps {
  onClose: () => void;
  onGo: (to: Destination) => void;
  labelOf: (to: Destination) => string;
}

/** The windows that open above the office. Those with a `Screen` show it; the broadcasting window has its own sections. */
const WINDOWS = {
  office: { label: 'Office', icon: 'construction-helmet', Screen: OfficeOverview, narrow: true },
  inbox: { label: 'Inbox', icon: 'mail', Screen: InboxScreen },
  catalog: { label: 'Catalog', icon: 'catalog', Screen: CatalogScreen, narrow: true, folds: true },
  cables: { label: 'Cables', icon: 'cables', Screen: CablesScreen, folds: true },
  staff: { label: 'Staff', icon: 'people', Screen: StaffScreen },
  broadcast: { label: 'On air', icon: 'channel' },
  garage: { label: 'Garage', icon: 'garage', Screen: GarageScreen },
  licenses: { label: 'Licenses', icon: 'policy', Screen: LicensesScreen },
  sales: { label: 'Sales', icon: 'contract', Screen: SalesScreen },
  marketing: { label: 'Marketing', icon: 'marketing', Screen: MarketingScreen },
  events: { label: 'Events', icon: 'events', Screen: EventsScreen },
  research: { label: 'Research', icon: 'research', Screen: ResearchScreen },
  finance: { label: 'Finance', icon: 'finance', Screen: FinanceScreen },
  milestones: { label: 'Milestones', icon: 'milestones', Screen: MilestonesScreen, narrow: true },
  wiki: { label: 'Wiki', icon: 'wiki', Screen: WikiScreen },
  settings: { label: 'Settings', icon: 'settings', Screen: SettingsScreen, narrow: true },
  showForm: { label: 'Show', icon: 'channel', Screen: ShowFormScreen },
  newCampaign: { label: 'New campaign', icon: 'marketing', Screen: NewCampaignScreen, narrow: true },
  planEvent: { label: 'Plan an event', icon: 'events', Screen: PlanEventScreen, narrow: true },
} satisfies Record<string, { label: string; icon: IconName; Screen?: (props: ScreenProps) => ReactNode; narrow?: boolean; folds?: boolean }>;
export type WindowId = keyof typeof WINDOWS;

/** Where a line of the tutorial sends the player: a window, and for the broadcasting window one of its sections. */
export type Destination = WindowId | `broadcast:${BroadcastSection}` | 'floor';

/** The windows a new company cannot open yet, and what has to be open first. */
const LOCKS: Partial<Record<WindowId, Feature>> = { sales: 'sales', marketing: 'marketing', newCampaign: 'marketing', events: 'events', planEvent: 'events', research: 'research' };

/** Why a window is not open to the company yet, or null. Most follow a feature; the Garage opens with the research of the news van, or with the level of the helicopter. */
function lockOf(id: WindowId, game: GameState): string | null {
  if (id === 'garage') return isUnlocked(game, 'helicopter') || isUnlocked(game, 'merchandise') ? null : vanBlocker(game);
  const feature = LOCKS[id];
  return feature && !isUnlocked(game, feature) ? lockedReason(feature) : null;
}

/** Settings opens from the cog in the top right corner, Catalog, Milestones, Office and Wiki from small buttons in the bottom bar, the Show window from the schedule and Staffing; the rest from the menu beside the office. */
const MENU = (Object.keys(WINDOWS) as WindowId[]).filter((id) => id !== 'settings' && id !== 'office' && id !== 'wiki' && id !== 'catalog' && id !== 'milestones' && id !== 'showForm' && id !== 'newCampaign' && id !== 'planEvent');

/** Which windows are open (back to front), where each one was last left and how big it was made; none of it is saved. */
function useWindows() {
  const [open, setOpen] = useState<WindowId[]>([]);
  const [places, setPlaces] = useState<Partial<Record<WindowId, WindowPlace>>>({});
  /** Windows made bigger or smaller by their edges; the others are as big as their class. */
  const [sizes, setSizes] = useState<Partial<Record<WindowId, WindowSize>>>({});
  /** Windows folded up to their title bar. */
  const [folded, setFolded] = useState<WindowId[]>([]);

  const show = (id: WindowId) => {
    setOpen((list) => [...list.filter((w) => w !== id), id]);
    // A window that opens for the first time steps down and to the right of the last one.
    setPlaces((all) => (all[id] ? all : { ...all, [id]: { x: 104 + (Object.keys(all).length % 5) * 28, y: 12 + (Object.keys(all).length % 5) * 28 } }));
  };
  const close = (id: WindowId) => setOpen((list) => list.filter((w) => w !== id));
  /** Clears the view: every window goes, so that the office and the buttons above it are in reach. */
  const closeAll = () => setOpen([]);
  /** The menu button of a window: open it, bring it to the front, or close it when it is in front already. */
  const toggle = (id: WindowId) => (open[open.length - 1] === id ? close(id) : show(id));
  const move = (id: WindowId, place: WindowPlace) => setPlaces((all) => ({ ...all, [id]: place }));
  /** Without a size the window goes back to the size of its class. */
  const resize = (id: WindowId, size: WindowSize | undefined) =>
    setSizes((all) => {
      const next = { ...all };
      if (size) next[id] = size;
      else delete next[id];
      return next;
    });
  const fold = (id: WindowId, yes: boolean) => setFolded((list) => (yes ? [...list.filter((w) => w !== id), id] : list.filter((w) => w !== id)));

  return { open, places, sizes, folded, show, close, closeAll, toggle, move, resize, fold };
}

export function App() {
  const game = useGameStore((s) => s.game);
  const ready = useGameStore((s) => s.ready);
  const atHome = useGameStore((s) => s.atHome);
  const notice = useGameStore((s) => s.notice);
  const reduceMotion = useGameStore((s) => s.settings.reduceMotion);
  const windows = useWindows();
  const placing = useOfficeView((s) => s.placing !== null || s.moving?.roomId === null);

  // A help icon or the tutorial asked for an article: the wiki comes to the front.
  const asked = useWiki((s) => s.asked);
  useEffect(() => {
    if (asked > 0) windows.show('wiki');
  }, [asked]);

  // A toast asked for its e-mail: the inbox comes to the front.
  const mailAsked = useInbox((s) => s.asked);
  useEffect(() => {
    if (mailAsked > 0) windows.show('inbox');
  }, [mailAsked]);

  // The schedule or Staffing asked for the form of a show: the Show window comes to the front.
  const formAsked = useShowForm((s) => s.asked);
  useEffect(() => {
    if (formAsked > 0) windows.show('showForm');
  }, [formAsked]);

  // The catalog folds up while a piece from it is being placed, so the office is in view, and comes back after.
  useEffect(() => windows.fold('catalog', placing), [placing]);

  useEffect(() => {
    void useGameStore.getState().boot();
    // In the desktop app, closing the window saves the game in play first.
    desktop?.onClosing(() => {
      const { settings, autosave } = useGameStore.getState();
      void (settings.autosave ? autosave() : Promise.resolve()).finally(() => desktop?.close());
    });
  }, []);

  // The build buttons touch the sidebar: its real width (the buttons' size and its border) goes to the stage as --dock-width (#794).
  const stageRef = useRef<HTMLElement>(null);
  const dockRef = useRef<HTMLElement>(null);
  const dockShown = Boolean(game) && ready;
  useEffect(() => {
    const dock = dockRef.current;
    const stage = stageRef.current;
    if (!dock || !stage || typeof ResizeObserver === 'undefined') return;
    const measure = () => stage.style.setProperty('--dock-width', `${dock.offsetWidth}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(dock);
    return () => observer.disconnect();
  }, [dockShown]);

  useGameLoop();
  useKeyboardShortcuts();
  // Every button, tab and list on the page gets its sound from here.
  useEffect(() => installUiSounds(), []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => useGameStore.setState({ notice: undefined }), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // A window that is open has been seen: the dot on its menu icon goes.
  const attention = useGameStore((s) => s.attention);
  useEffect(() => windows.open.forEach((id) => useGameStore.getState().attend(id)), [windows.open, attention]);

  if (!ready) return <div className="loading">Tuning in…</div>;

  // News from the simulation is an e-mail too: its toast opens it in the inbox.
  const mail = notice?.messageId;
  // A notice (#783) opens in the Notices folder.
  const showMail = () => mail !== undefined && useInbox.getState().show(mail, game?.messages.find((m) => m.id === mail)?.notice === true);
  const toast = notice && (
    <div
      key={notice.text}
      className={`notice ${notice.kind}${mail !== undefined || notice.todo ? ' mail' : ''}`}
      role="status"
      aria-live="polite"
      onClick={mail !== undefined ? showMail : notice.todo ? () => useInbox.getState().showTodo() : undefined}
    >
      {notice.text}
      {mail !== undefined && (
        <button type="button" className="notice-open" onClick={(e) => (e.stopPropagation(), showMail())}>
          Read
        </button>
      )}
    </div>
  );
  const home = (atHome || !game) && <HomeScreen />;
  if (!game) {
    return (
      <div className="app">
        {home}
        {toast}
        <ConfirmDialog />
        <TooltipLayer />
      </div>
    );
  }

  const go = (to: Destination) => {
    // The office itself: what is in front of it is put away.
    if (to === 'floor') return windows.closeAll();
    const [id, part] = to.split(':') as [WindowId, BroadcastSection | undefined];
    const why = lockOf(id, game);
    if (why) return useGameStore.getState().notify(why);
    if (part) useOnAir.getState().show(part);
    windows.show(id);
    windows.fold(id, false);
  };

  return (
    <div className={reduceMotion ? 'app reduce-motion' : 'app'}>
      {/* The game stays in place under the home screen, paused and out of reach, so coming back is instant. */}
      <div className="game" inert={atHome}>
        <main className="stage" ref={stageRef}>
          <OfficeStage cables={windows.open.includes('cables')} onCatalog={() => (windows.show('catalog'), windows.fold('catalog', false))} />
          <nav className="dock" aria-label="Windows" ref={dockRef}>
            {MENU.map((id) => (
              <DockButton key={id} id={id} game={game} open={windows.open.includes(id)} news={attention.some((about) => windowOf(about) === id)} onToggle={() => windows.toggle(id)} />
            ))}
          </nav>
          <button
            className={windows.open.includes('settings') ? 'tab settings-button active' : 'tab settings-button'}
            onClick={() => windows.toggle('settings')}
            aria-pressed={windows.open.includes('settings')}
            aria-label="Settings"
            title="Settings: save, load, new game and options"
          >
            <Icon name="settings" size={44} />
          </button>
          {game.negativeMonths > 0 && !game.bankrupt && <RedInkBanner left={BANKRUPTCY_MONTHS - game.negativeMonths} />}
          {windows.open.map((id, order) => {
            const { label, Screen, narrow, folds } = WINDOWS[id] as { label: string; Screen?: (props: ScreenProps) => ReactNode; narrow?: boolean; folds?: boolean };
            const folded = windows.folded.includes(id);
            return (
              <Window
                key={id}
                title={label}
                className={narrow ? 'narrow' : undefined}
                place={windows.places[id]}
                size={windows.sizes[id]}
                order={order}
                minimized={folded}
                onMinimize={folds ? () => windows.fold(id, !folded) : undefined}
                onMove={(place) => windows.move(id, place)}
                onResize={(size) => windows.resize(id, size)}
                onFocus={() => windows.open[windows.open.length - 1] !== id && windows.show(id)}
                onClose={() => windows.close(id)}
              >
                {Screen ? <Screen onClose={() => windows.close(id)} onGo={go} labelOf={labelOf} /> : <BroadcastScreen onGo={go} />}
              </Window>
            );
          })}
          <Alerts onGo={go} />
          <Newspaper />
          <Guide game={game} onGo={go} />
          <MilestonePopup onGo={go} />
          <DilemmaPopup />
          <Suspense fallback={null}>
            <AwardShow />
          </Suspense>
          <CheatConsole />
        </main>
        <StatusBar game={game} open={windows.open} onToggle={(id) => (id === 'catalog' && catalogAtRoom(game), windows.toggle(id))} onGo={go} />
        {game.bankrupt && !atHome && <BankruptOverlay />}
      </div>
      {home}
      {toast}
      <ConfirmDialog />
      <TooltipLayer />
    </div>
  );
}

/** The catalog opens at the kind of room that is selected in the office, if one is. */
function catalogAtRoom(game: GameState) {
  const { roomId, openCatalog } = useOfficeView.getState();
  // A room of the building itself (the reception) is only written into the game once something stands in it.
  const type = roomId ? (findRoom(game, roomId)?.type ?? roomLayout(game, roomId)?.fixed) : null;
  if (type) openCatalog(type);
}

/** The window a piece of news is about: news about a section of the broadcasting window is about that window. */
const windowOf = (about: string) => about.split(':')[0] as WindowId;

/** What the menu calls the window a destination is in. */
const labelOf = (to: Destination) => (to === 'floor' ? 'Office' : WINDOWS[windowOf(to)].label);

/** A window's button in the menu. One that is not open to the company yet is dimmed, with a lock, and says what opens it. */
function DockButton({ id, game, open, news, onToggle }: { id: WindowId; game: GameState; open: boolean; news: boolean; onToggle: () => void }) {
  const { label, icon } = WINDOWS[id];
  const why = lockOf(id, game);
  if (why) {
    return (
      <button data-guide={`dock-${id}`} className="tab locked" aria-disabled="true" title={why} data-sound="denied" onClick={() => useGameStore.getState().notify(why)}>
        <Icon name={icon} size={28} />
        <span>{label}</span>
        <span className="lock" role="img" aria-label={`Locked: ${why}`}>
          <Icon name="locked" size={14} />
        </span>
      </button>
    );
  }
  // The inbox counts what is unread, where the other windows have a dot.
  const unread = id === 'inbox' ? unreadCount(game) : 0;
  // The cables still to draw (0.24.0, #516).
  const toDraw = id === 'cables' ? cablesToDraw(game) : 0;
  // A yellow dot while an auction waits for your bid, or a region has a free license you could buy (0.26.0, #787). Red news shows when it doesn't.
  const waiting = id === 'licenses' && (auctionsToBid(game) > 0 || licenseToBuy(game));
  return (
    <button data-guide={`dock-${id}`} className={open ? 'tab active' : 'tab'} aria-pressed={open} onClick={onToggle}>
      <Icon name={icon} size={28} />
      <span>{label}</span>
      {waiting ? <span className="dot waiting" role="img" aria-label="A license is waiting for you" /> : news && <span className="dot" role="img" aria-label="Something new" />}
      {unread > 0 && (
        <span className="count" role="img" aria-label={`${unread} unread`}>
          {unread > 99 ? '99+' : unread}
        </span>
      )}
      {toDraw > 0 && (
        <span className="count" role="img" aria-label={`${toDraw} ${toDraw === 1 ? 'cable' : 'cables'} to draw`}>
          {toDraw > 99 ? '99+' : toDraw}
        </span>
      )}
    </button>
  );
}

/**
 * News about a window, one pop-up each: what happened, a button that opens
 * the window, and one that puts the pop-up away. Left alone it goes by itself.
 */
function Alerts({ onGo }: { onGo: (to: Destination) => void }) {
  const alerts = useGameStore((s) => s.alerts);
  const dismiss = useGameStore((s) => s.dismissAlert);
  const oldest = alerts[0]?.id;
  useEffect(() => {
    if (oldest === undefined) return;
    const timer = setTimeout(() => dismiss(oldest), ALERT_MS);
    return () => clearTimeout(timer);
  }, [oldest, dismiss]);

  if (alerts.length === 0) return null;
  return (
    <div className="alerts" role="status" aria-live="polite">
      {alerts.map((alert) => {
        const { label, icon } = WINDOWS[windowOf(alert.about!)];
        return (
          <div key={alert.id} className="alert">
            <Icon name={icon} size={28} />
            <span className="alert-text">{firstParagraph(alert.text)}</span>
            <button
              className="primary"
              onClick={() => {
                onGo(alert.about!);
                dismiss(alert.id);
              }}
            >
              Open {label}
            </button>
            <button className="window-button" onClick={() => dismiss(alert.id)} aria-label="Dismiss" title="Dismiss">
              <Icon name="close-button" size={18} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/**
 * A milestone, in a pop-up of its own over a paused game, with confetti, and
 * what it has opened with a button to go there. With "reduce motion" on it
 * comes without the confetti.
 */
function MilestonePopup({ onGo }: { onGo: (to: Destination) => void }) {
  const celebration = useGameStore((s) => s.celebration);
  const reduceMotion = useGameStore((s) => s.settings.reduceMotion);
  const close = useGameStore((s) => s.closeCelebration);
  const game = useGameStore((s) => s.game);
  // The awards night comes first; a milestone it reached has its pop-up once the night is closed.
  const ceremony = useGameStore((s) => s.ceremony);
  const shown = celebration !== undefined && !ceremony;
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (shown) first.current?.focus();
  }, [shown]);
  if (!celebration || ceremony) return null;

  const { milestones, levels, opened, resume } = celebration;
  return (
    <div className="overlay celebration" role="dialog" aria-modal="true" aria-labelledby="milestone-title" onKeyDown={(e) => e.key === 'Escape' && close()}>
      {!reduceMotion && (
        <div className="confetti" aria-hidden="true">
          {CONFETTI.map((style, i) => <i key={i} style={style} />)}
        </div>
      )}
      <div className="overlay-card milestone-card">
        <Icon name="milestones" size={56} />
        <h2 id="milestone-title">{milestones.length === 0 ? 'Level reached' : milestones.length === 1 ? 'Milestone reached' : 'Milestones reached'}</h2>
        <ul className="milestone-list">
          {milestones.map((id) => (
            <li key={id}>
              <strong>{getMilestone(id).name}</strong>
              <span className="muted">{getMilestone(id).description}</span>
              <span className="milestone-reward">+{getMilestone(id).xp} XP</span>
            </li>
          ))}
          {levels.map((level) => (
            <li key={`level-${level}`}>
              <strong>Level {level}</strong>
              <span className="muted">Your company has grown a level.</span>
              {game && <span className="milestone-reward">Uncle Tabby sends {formatMoney(levelPay(game, level))}{opensText(level) && `; opens ${opensText(level)}`}</span>}
            </li>
          ))}
        </ul>
        {opened.length > 0 && (
          <>
            <h3>Now open</h3>
            <ul className="milestone-list">
              {opened.map((feature) => {
                const unlock = UNLOCKS[feature];
                return (
                  <li key={feature}>
                    <strong>{unlock.name}</strong>
                    <span className="muted">{unlock.opens[0]!.toUpperCase() + unlock.opens.slice(1)}.</span>
                    <button
                      onClick={() => {
                        close();
                        onGo(unlock.window);
                      }}
                    >
                      Open {WINDOWS[windowOf(unlock.window)].label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <div className="row">
          <button ref={first} className="primary" onClick={close}>{resume ? 'Continue' : 'Close'}</button>
          {resume && <span className="muted small">The game waits until then.</span>}
        </div>
      </div>
    </div>
  );
}

function RedInkBanner({ left }: { left: number }) {
  return (
    <div className="banner danger" role="alert">
      You’re in the red. Get back above €0 by the end of the month: {left} month-end{left === 1 ? '' : 's'} left before
      bankruptcy.
    </div>
  );
}

function BankruptOverlay() {
  const game = useGameStore((s) => s.game);
  const { newGame, loadLatest, openHome } = useGameStore.getState();
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="bankrupt-title">
      <div className="overlay-card">
        <h2 id="bankrupt-title">Bankrupt</h2>
        <p>Three month-ends in the red, and the bank has pulled the plug. The transmitters go quiet.</p>
        <div className="row">
          {/* The same names in the same region; the main menu has the form for anything else. */}
          {game && <button className="primary" onClick={() => newGame(game)}>Start again</button>}
          <button onClick={() => void loadLatest()}>Load last save</button>
          <button onClick={openHome}>Main menu</button>
        </div>
      </div>
    </div>
  );
}

/** In the game: Space toggles pause, 1–3 pick a speed, and Ctrl+S (Cmd+S on a Mac) saves. */
function useKeyboardShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { game, atHome, celebration, ceremony, togglePause, setSpeed, quickSave } = useGameStore.getState();
      // The welcome is a conversation, and a milestone or the awards night a pop-up: the game waits until it is over.
      if (!game || atHome || celebration || ceremony || game.dilemma || game.guide.stage === 'welcome' || game.guide.stage === 'offer') return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void quickSave();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || isTextField(target)) return;
      const speed = speedForKey(e.code);
      if (speed !== undefined) {
        e.preventDefault(); // a drop-down list does not jump to an option
        setSpeed(speed);
        return;
      }
      // On a checkbox, slider or list, Space keeps its usual meaning.
      if (e.code === 'Space' && !(target && ['INPUT', 'SELECT'].includes(target.tagName))) {
        e.preventDefault();
        togglePause();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
