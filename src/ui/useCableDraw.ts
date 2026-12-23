import { useCallback, useEffect, useMemo, useState } from 'react';
import { play } from '../audio/player';
import { connectStudio, drawCable, removeCable } from '../sim/actions';
import type { CableDraw } from '../office/scene/props';
import { cableCheck, cablePlan } from '../sim/control';
import { isUnlocked } from '../sim/unlocks';
import { useGame, useGameStore } from './store';

/**
 * Drawing a cable, for the Cables window and the office alike (#548): the same check, the same sounds and the same picked point.
 * `draw` comes back with why a line was refused, or null once it is drawn.
 */
export function useCableDraw() {
  const game = useGame();
  const run = useGameStore((s) => s.run);
  const picked = useGameStore((s) => s.cablePick);
  const setPick = useGameStore((s) => s.setCablePick);
  const needs = useMemo(() => cablePlan(game).needs, [game]);
  const ends = useCallback((id: string): ReadonlySet<string> => new Set(needs.filter((n) => n.from === id || n.to === id).map((n) => (n.from === id ? n.to : n.from))), [needs]);
  const [message, setMessage] = useState<CableDraw['message']>(null);

  /** Why a line from `a` cannot go to `b` (for the tooltip of a dimmed point), or null when it can. */
  const why = (a: string, b: string): string | null => {
    if (a === b) return null;
    const check = cableCheck(game, a, b);
    return check.ok ? null : check.error;
  };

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

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 8000);
    return () => clearTimeout(timer);
  }, [message]);

  const draft: CableDraw = {
    picked,
    allowed: picked ? ends(picked) : null,
    message,
    whyNot: (id) => (picked ? why(picked, id) : null),
    onPlug: (id) => {
      setMessage(null);
      if (!picked) setPick(id);
      else if (picked === id) setPick(null);
      else {
        const why = draw(picked, id);
        if (why) setMessage({ at: id, text: why });
        setPick(null);
      }
    },
    onRemove: (from, to) => {
      if (run((s) => removeCable(s, from, to))) play('toggle');
    },
    onConnect: isUnlocked(game, 'connectStudio')
      ? (studioId) => {
          if (run((s) => connectStudio(s, studioId))) play('confirm');
        }
      : undefined,
  };
  return { draw, ends, why, draft };
}
