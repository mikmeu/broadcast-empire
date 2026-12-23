import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChainKind } from '../sim/control';
import { useGameStore } from './store';
import type { DiagramLayout, DiagramLine, DiagramPoint } from './cableLayout';

const COLOUR = { live: 'var(--good)', cut: 'var(--negative)', idle: 'var(--text-muted)' } as const;

/** The little picture of a point: a camera, a microphone, a mixer with sliders, a mast, a dish. */
function Symbol({ kind, x, y }: { kind: ChainKind; x: number; y: number }) {
  const line = { stroke: 'var(--text)', strokeWidth: 1.5, fill: 'none' };
  switch (kind) {
    case 'security':
      return (
        <g transform={`translate(${x} ${y})`} {...line}>
          <rect x={0} y={1} width={17} height={13} />
          <path d="M8.5 1 V14 M0 7.5 H17" />
          <path d="M3 4 H5.5 M11 4 H13.5 M3 11 H5.5 M11 11 H13.5" strokeWidth={2} />
        </g>
      );
    case 'server':
      return (
        <g transform={`translate(${x} ${y})`} {...line}>
          <rect x={2} y={0} width={13} height={14} />
          <path d="M2 4.5 H15 M2 9 H15" />
          <path d="M4.5 2.3 H7 M4.5 6.8 H7 M4.5 11.3 H7" strokeWidth={2} />
        </g>
      );
    case 'pc':
      return (
        <g transform={`translate(${x} ${y})`} {...line}>
          <rect x={1} y={1} width={15} height={10} />
          <path d="M8.5 11 V14 M4.5 14 H12.5" />
        </g>
      );
    case 'seccam':
      return (
        <g transform={`translate(${x} ${y})`} {...line}>
          <path d="M1 2 H5 M3 2 V5" />
          <path d="M3 5 L14 3 L16 9 L5 11 Z" />
        </g>
      );
    case 'camera':
      return (
        <g transform={`translate(${x} ${y})`} {...line}>
          <rect x={0} y={3} width={12} height={9} />
          <path d="M12 6 L17 3 L17 12 L12 9 Z" />
        </g>
      );
    case 'mic':
      return (
        <g transform={`translate(${x} ${y})`} {...line}>
          <path d="M8.5 0 V4" />
          <rect x={5} y={4} width={7} height={8} rx={3.5} />
          <path d="M5 8 H12 M8.5 12 V15" />
        </g>
      );
    case 'video':
    case 'audio':
    case 'mcr':
      return (
        <g transform={`translate(${x} ${y})`} {...line}>
          <rect x={0} y={1} width={17} height={13} />
          <path d="M4 3 V12 M8.5 3 V12 M13 3 V12" />
          <path d="M2.5 6 H5.5 M7 9 H10 M11.5 5 H14.5" strokeWidth={2.5} />
        </g>
      );
    case 'board':
      return (
        <g transform={`translate(${x} ${y})`} {...line}>
          <rect x={1} y={1} width={15} height={13} />
          <path d="M1 5 H16 M1 9 H16" />
          <path d="M4 3 H5 M7 3 H8 M4 7 H5 M7 7 H8 M4 11 H5 M7 11 H8 M11 3 H13 M11 7 H13 M11 11 H13" strokeWidth={2} />
        </g>
      );
    case 'studio':
      return (
        <g transform={`translate(${x} ${y})`} {...line}>
          <rect x={5} y={1} width={7} height={9} rx={3.5} />
          <path d="M2 7 Q2 14 8.5 14 Q15 14 15 7 M8.5 14 V16" />
        </g>
      );
    case 'antenna':
      return (
        <g transform={`translate(${x} ${y})`} {...line}>
          <path d="M8.5 15 V4 M4 15 H13 M4 8 Q2 5 4 2 M13 8 Q15 5 13 2" />
          <circle cx={8.5} cy={3} r={1.5} />
        </g>
      );
    case 'dish':
      return (
        <g transform={`translate(${x} ${y})`} {...line}>
          <path d="M2 4 Q4 14 14 13 Z" />
          <path d="M8 9 L13 3 M6 15 H12" />
        </g>
      );
  }
}

type Role = 'origin' | 'ok' | 'dim' | 'rest';

function PointBox({ p, role, picked, reason }: { p: DiagramPoint; role: Role; picked: boolean; reason?: string | null }) {
  const note = p.missing ? 'missing' : p.broken ? 'broken' : p.loose ? 'to draw' : '';
  return (
    <g
      className={`cable-point ${role}${p.loose ? ' loose' : ''}`}
      data-point={p.id}
      role="button"
      tabIndex={0}
      aria-label={`${p.label}${p.missing ? ', missing' : ''}${p.broken ? ', broken' : ''}${p.loose ? ', needs a cable' : ''}`}
      aria-pressed={picked}
      style={{ touchAction: 'none' }}
    >
      {reason && <title>{reason}</title>}
      <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={5} fill="var(--surface)" stroke={p.broken ? 'var(--red-deep)' : role === 'ok' ? 'var(--good)' : 'var(--border)'} strokeWidth={p.broken || role === 'ok' || role === 'origin' ? 3 : 1.5} strokeDasharray={p.missing ? '4 3' : undefined} />
      <Symbol kind={p.kind} x={p.x + p.w / 2 - 8.5} y={p.y + 5} />
      <text x={p.x + p.w / 2} y={p.y + 38} textAnchor="middle" fontSize={13} fill={p.missing ? 'var(--text-muted)' : 'var(--text)'}>
        {p.label}
      </text>
      {note && (
        <text x={p.x + p.w / 2} y={p.y + 51} textAnchor="middle" fontSize={11} fill={p.loose && !p.missing ? 'var(--warning-text)' : 'var(--text-muted)'}>
          {note}
        </text>
      )}
      {p.loose && (
        <g aria-hidden="true">
          <circle cx={p.x + p.w - 9} cy={p.y + 9} r={7} fill="var(--highlight)" stroke="var(--highlight-deep)" />
          <text x={p.x + p.w - 9} y={p.y + 13} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--on-bright)">
            !
          </text>
        </g>
      )}
    </g>
  );
}

export interface CableDiagramProps {
  layout: DiagramLayout;
  /** Where a line from this point may go, by id: the points that light up while it is dragged. */
  ends: (id: string) => ReadonlySet<string>;
  /** Why a line from the first point cannot go to the second: the tooltip of a dimmed point. */
  why?: (a: string, b: string) => string | null;
  /** Draws a line between two points, either way round. Comes back with why not, or null once it is drawn. */
  onDraw: (a: string, b: string) => string | null;
  onRemove: (from: string, to: string) => void;
  /** The studio a room box has a "Connect this studio" button for (from the level it opens), by the id of the box. */
  connect?: ReadonlyMap<string, string>;
  onConnect?: (studioId: string) => void;
  /** Says what the drawing is doing, for the line under the toolbar. */
  nameOf: (id: string) => string;
}

const ZOOMS = [0.5, 0.65, 0.8, 1, 1.25, 1.5, 2];

/**
 * The cables drawn floor by floor, from the sources up to the antenna and the dish (0.22.0), and drawn by you since 0.24.0
 * (#516): drag from a point to another, or click one and then the other; click a line to select it, and Delete takes it
 * away. The points that may take the line light up while it is dragged. Plus, minus and fit change the size; dragging the
 * background moves the drawing.
 */
export function CableDiagram({ layout, ends, why, onDraw, onRemove, connect, onConnect, nameOf }: CableDiagramProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState(1);
  // The picked point is kept in the store: a pick made in the office is finished here, and the other way round (#548).
  const pick = useGameStore((s) => s.cablePick);
  const setPick = useGameStore((s) => s.setCablePick);
  const [drag, setDrag] = useState<{ from: string; moved: boolean } | null>(null);
  const [pointer, setPointer] = useState<[number, number] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const origin = drag?.moved ? drag.from : pick;
  const allowed = origin ? ends(origin) : null;
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const start = useRef<[number, number]>([0, 0]);

  const fit = () => {
    const width = wrap.current?.clientWidth ?? 0;
    setZoom(width > 0 ? Math.max(0.5, Math.min(1, Math.floor((width / layout.width) * 20) / 20)) : 1);
  };
  useLayoutEffect(fit, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toSvg = (clientX: number, clientY: number): [number, number] => {
    const rect = svg.current!.getBoundingClientRect();
    return [(clientX - rect.left) / zoom, (clientY - rect.top) / zoom];
  };

  const attempt = (a: string, b: string) => {
    const why = onDraw(a, b);
    setMessage(why ?? `Drawn: ${nameOf(a)} to ${nameOf(b)}.`);
    setPick(null);
    setDrag(null);
    setPointer(null);
    if (!why) setSelected(null);
  };

  const click = (id: string) => {
    if (pick && pick !== id) attempt(pick, id);
    else if (pick === id) setPick(null);
    else (setPick(id), setMessage(`${nameOf(id)}: now pick where the cable goes. Escape cancels.`));
  };

  // While a drag is on, the window follows the pointer, so the line can be let go anywhere.
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      setPointer(toSvg(e.clientX, e.clientY));
      if (!d.moved && Math.hypot(e.clientX - start.current[0], e.clientY - start.current[1]) > 5) setDrag({ ...d, moved: true });
    };
    const up = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      if (!d.moved) {
        setDrag(null);
        click(d.from);
        return;
      }
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-point]')?.getAttribute('data-point');
      if (target && target !== d.from) attempt(d.from, target);
      else (setDrag(null), setPointer(null), setMessage(null));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const remove = (line: DiagramLine) => {
    onRemove(line.from, line.to);
    setSelected(null);
    setMessage(`Removed: ${nameOf(line.from)} to ${nameOf(line.to)}.`);
  };
  const selectedLine = layout.lines.find((l) => l.key === selected && l.drawn);

  // Dragging the background moves the drawing (a mouse; a finger scrolls it by itself).
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const backgroundDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || (e.target as Element).closest('[data-point],[data-line],[role=button],button')) return;
    pan.current = { x: e.clientX, y: e.clientY, left: wrap.current!.scrollLeft, top: wrap.current!.scrollTop };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setPick(null);
    setSelected(null);
    setMessage(null);
  };
  const backgroundMove = (e: React.PointerEvent) => {
    if (pan.current) {
      wrap.current!.scrollLeft = pan.current.left - (e.clientX - pan.current.x);
      wrap.current!.scrollTop = pan.current.top - (e.clientY - pan.current.y);
    } else if (pick && svg.current) setPointer(toSvg(e.clientX, e.clientY));
  };
  const backgroundUp = () => {
    pan.current = null;
  };

  const centre = (id: string): [number, number] | null => {
    const p = layout.points.find((q) => q.id === id);
    return p ? [p.x + p.w / 2, p.y + p.h / 2] : null;
  };
  const from = origin ? centre(origin) : null;

  const step = (dir: 1 | -1) => setZoom((z) => ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.findIndex((v) => v >= z - 1e-6) + dir))]!);

  return (
    <div className="cable-board" onKeyDown={(e) => e.key === 'Escape' && (setPick(null), setDrag(null), setPointer(null), setSelected(null), setMessage(null))}>
      <div className="cable-toolbar">
        <button type="button" data-sound="none" onClick={() => step(-1)} aria-label="Zoom out" title="Zoom out">−</button>
        <button type="button" data-sound="none" onClick={() => step(1)} aria-label="Zoom in" title="Zoom in">+</button>
        <button type="button" data-sound="none" onClick={fit}>Fit</button>
        <button type="button" data-sound="toggle" disabled={!selectedLine} onClick={() => selectedLine && remove(selectedLine)}>
          Remove cable
        </button>
        <span className="small muted cable-hint">Drag from one point to another, or click one and then the other. Click a line to select it.</span>
      </div>
      <div className="small cable-message" role="status" aria-live="polite">
        {message ?? ' '}
      </div>
      <div
        className="cable-diagram"
        ref={wrap}
        onPointerDown={backgroundDown}
        onPointerMove={backgroundMove}
        onPointerUp={backgroundUp}
        onPointerCancel={backgroundUp}
      >
        <svg
          ref={svg}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          width={layout.width * zoom}
          height={layout.height * zoom}
          role="group"
          aria-label="Where the cables go, floor by floor. Draw a cable from one point to another."
        >
          {layout.bands.map((b) => (
            <g key={b.floor ?? 'roof'}>
              <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={5} fill="var(--surface-sunk)" stroke="var(--border)" />
              <text x={b.x + 8} y={b.y + 16} fontSize={13} fontWeight={700} fill="var(--text-muted)">
                {b.label}
              </text>
            </g>
          ))}
          {layout.rooms.map((r) => (
            <g key={r.id}>
              <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={4} fill="none" stroke="var(--border)" strokeWidth={1} />
              <text x={r.x + 6} y={r.y + 14} fontSize={12} fill="var(--text-muted)">
                {r.name}
              </text>
              {connect?.has(r.id) && (
                <g
                  className="cable-connect"
                  role="button"
                  tabIndex={0}
                  aria-label={`Connect ${r.name}`}
                  onClick={() => onConnect?.(connect.get(r.id)!)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onConnect?.(connect.get(r.id)!))}
                >
                  <rect x={r.x + r.w - 118} y={r.y + 2} width={112} height={17} rx={4} fill="var(--accent)" />
                  <text x={r.x + r.w - 62} y={r.y + 14} textAnchor="middle" fontSize={11} fill="var(--accent-text)">
                    Connect this studio
                  </text>
                </g>
              )}
            </g>
          ))}
          {layout.lines
            .filter((l) => l.drawn)
            .map((l) => {
              const points = l.path.map(([x, y]) => `${x},${y}`).join(' ');
              return (
                <g
                  key={l.key}
                  data-line={l.key}
                  role="button"
                  tabIndex={0}
                  aria-label={`Cable from ${nameOf(l.from)} to ${nameOf(l.to)}${selected === l.key ? ', selected' : ''}`}
                  aria-pressed={selected === l.key}
                  className={selected === l.key ? 'cable-line selected' : 'cable-line'}
                  onClick={() => (setSelected(selected === l.key ? null : l.key), setPick(null))}
                  onKeyDown={(e) => {
                    if (e.key === 'Delete' || e.key === 'Backspace') (e.preventDefault(), remove(l));
                    else if (e.key === 'Enter' || e.key === ' ') (e.preventDefault(), setSelected(selected === l.key ? null : l.key));
                  }}
                >
                  <polyline points={points} fill="none" stroke="transparent" strokeWidth={14} strokeLinejoin="round" />
                  <polyline points={points} fill="none" stroke={COLOUR[l.status]} strokeWidth={selected === l.key ? 5 : 3} strokeLinejoin="round" />
                </g>
              );
            })}
          {from && pointer && <line x1={from[0]} y1={from[1]} x2={pointer[0]} y2={pointer[1]} stroke="var(--accent)" strokeWidth={3} strokeDasharray="6 4" pointerEvents="none" />}
          {layout.points.map((p) => (
            <g
              key={p.id}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                start.current = [e.clientX, e.clientY];
                setPointer(toSvg(e.clientX, e.clientY));
                setDrag({ from: p.id, moved: false });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') (e.preventDefault(), click(p.id));
              }}
            >
              <PointBox p={p} picked={pick === p.id} role={origin === p.id ? 'origin' : allowed ? (allowed.has(p.id) ? 'ok' : 'dim') : 'rest'} reason={origin && allowed && origin !== p.id && !allowed.has(p.id) ? why?.(origin, p.id) : null} />
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
