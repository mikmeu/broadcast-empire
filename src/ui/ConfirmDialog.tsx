// "Are you sure?" in the game's style (0.26.0, #785): in place of the system's window.confirm, which breaks the look of the game.
// Ask with `confirmThen({ title, text, confirm, danger }, () => run(...))`: the question shows over the game, and the answer
// runs only on the confirm button. Escape and Cancel say no; a click on the dark outside the card does nothing. It does not pause
// the game, so whoever asks checks again when the answer comes (the commands do). One <ConfirmDialog /> is mounted in App.

import { useEffect, useRef } from 'react';
import { create } from 'zustand';

export interface ConfirmOptions {
  /** The question, as a heading: "Fire Sam?" */
  title: string;
  /** What it costs or does, in a line or two. */
  text?: string;
  /** The words on the confirm button; "Yes" by default. */
  confirm?: string;
  /** A red confirm button, for what cannot be undone or costs money. */
  danger?: boolean;
}

interface ConfirmState {
  asked: (ConfirmOptions & { resolve: (yes: boolean) => void }) | null;
  /** Shows the question; resolves to whether the player said yes. A question asked while another is open says no to the first. */
  ask(options: ConfirmOptions): Promise<boolean>;
  answer(yes: boolean): void;
}

export const useConfirm = create<ConfirmState>()((setState, getState) => ({
  asked: null,
  ask: (options) =>
    new Promise<boolean>((resolve) => {
      getState().asked?.resolve(false);
      setState({ asked: { ...options, resolve } });
    }),
  answer: (yes) => {
    const { asked } = getState();
    setState({ asked: null });
    asked?.resolve(yes);
  },
}));

/** Asks, and runs `then` if the player says yes. */
export function confirmThen(options: ConfirmOptions, then: () => void): void {
  void useConfirm.getState().ask(options).then((yes) => yes && then());
}

export function ConfirmDialog() {
  const asked = useConfirm((s) => s.asked);
  const answer = useConfirm((s) => s.answer);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!asked) return;
    cancel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      answer(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [asked, answer]);
  if (!asked) return null;
  return (
    <div className="overlay confirm-overlay" role="dialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby={asked.text ? 'confirm-text' : undefined}>
      <div className="overlay-card confirm-card">
        <h2 id="confirm-title">{asked.title}</h2>
        {asked.text && <p id="confirm-text">{asked.text}</p>}
        <div className="confirm-buttons">
          <button ref={cancel} onClick={() => answer(false)}>
            Cancel
          </button>
          <button className={asked.danger ? 'solid danger' : 'primary'} onClick={() => answer(true)}>
            {asked.confirm ?? 'Yes'}
          </button>
        </div>
      </div>
    </div>
  );
}
