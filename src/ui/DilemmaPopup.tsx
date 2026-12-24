// "Something's come up" (0.26.0, #774): a dilemma in a pop-up of its own over a paused game. Someone asks; the player picks one of two
// choices, each with what it does in a muted line, or declines, which does nothing. It waits behind the awards night and a milestone.

import { useEffect, useRef } from 'react';
import { specOf, choiceBlocker, effectLine } from '../sim/dilemmas';
import { SenderAvatar } from './Avatar';
import { useGameStore } from './store';

export function DilemmaPopup() {
  const game = useGameStore((s) => s.game);
  const celebration = useGameStore((s) => s.celebration);
  const ceremony = useGameStore((s) => s.ceremony);
  const resume = useGameStore((s) => s.dilemmaResume);
  const answer = useGameStore((s) => s.answerDilemma);
  const pending = game?.dilemma ?? null;
  const shown = pending !== null && !celebration && !ceremony;
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (shown) first.current?.focus();
  }, [shown]);
  if (!game || !pending || !shown) return null;

  const spec = specOf(game, pending.id);
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="dilemma-title">
      <div className="overlay-card dilemma-card">
        <h2 id="dilemma-title">Something’s come up</h2>
        <div className="dilemma-asker">
          <SenderAvatar sender={pending.sender} size={56} />
          <div>
            <strong>{pending.sender.name}</strong>
            <div className="muted small">{pending.sender.title}</div>
          </div>
        </div>
        <h3>{pending.title}</h3>
        <p>{pending.text}</p>
        <div className="dilemma-choices">
          {pending.choices.map((choice, i) => {
            const chosen = spec?.choices[i as 0 | 1];
            const blocker = chosen ? choiceBlocker(game, chosen) : null;
            return (
              <div key={choice.label} className="dilemma-choice">
                <button ref={i === 0 ? first : undefined} className="primary" disabled={blocker !== null} title={blocker ?? undefined} onClick={() => answer(i as 0 | 1)}>
                  {choice.label}
                </button>
                <span className="muted small">{blocker ?? chosen?.effects.map((effect) => effectLine(game, effect)).join('; ')}</span>
              </div>
            );
          })}
          <div className="dilemma-choice">
            <button onClick={() => answer('decline')}>Not now</button>
            <span className="muted small">Nothing happens.</span>
          </div>
        </div>
        {resume && <span className="muted small">The game waits until then.</span>}
      </div>
    </div>
  );
}
