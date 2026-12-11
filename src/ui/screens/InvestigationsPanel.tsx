import { useState } from 'react';
import { INVESTIGATIONS } from '../../config/balance';
import { publishBlocker } from '../../sim/reportPublishing';
import { dropInvestigation, setInvestigationPublish, setInvestigationShow, startInvestigation } from '../../sim/actions';
import { isNewsGenre } from '../../sim/breakingNews';
import { formatDate } from '../../sim/calendar';
import { inProgress, investigationBlocker, investigationOf } from '../../sim/investigations';
import type { GameState, Id, Investigation } from '../../sim/state';
import { getGenre } from '../../config/genres';
import { Empty, Panel, Tag } from '../components';
import { useGame, useGameStore } from '../store';

const NONE = '';
const PUBLISH_KINDS = ['documentary', 'podcast'] as const;

/** What a report is up to, in a few words. */
function status(game: GameState, inv: Investigation): string {
  if (inProgress(inv)) return `${inv.daysDone} of ${INVESTIGATIONS.days} days`;
  if (inv.airsOn !== undefined) return `Ready: airs ${formatDate(inv.airsOn)}`;
  return `Ready: waits for a show on a schedule since ${formatDate(inv.waitingSince ?? game.day)}`;
}

/**
 * Investigative reports (0.25.0, #703): the ones under way, each with its days and the show it airs on, and a form to start another with a
 * senior journalist, up to two mediors and one of the news shows.
 */
export function InvestigationsPanel() {
  const game = useGame();
  const run = useGameStore((s) => s.run);
  const [lead, setLead] = useState<Id>(NONE);
  const [mediors, setMediors] = useState<Id[]>([]);
  const [showId, setShowId] = useState<Id>(NONE);
  const name = (id: Id) => game.employees.find((e) => e.id === id)?.name ?? 'Someone';
  const seniors = game.employees.filter((e) => e.role === 'journalist' && e.seniority === 'senior' && !investigationOf(game, e.id));
  const free = game.employees.filter((e) => e.role === 'journalist' && e.seniority === 'medior' && !investigationOf(game, e.id));
  const newsShows = game.shows.filter((s) => isNewsGenre(getGenre(s.genre)));
  const blocker = lead === NONE ? 'Pick a senior journalist.' : showId === NONE ? 'Pick a news show.' : investigationBlocker(game, lead, mediors, showId);
  const pick = (index: number, id: Id) => setMediors((m) => {
    const next = [...m];
    next[index] = id;
    return next.filter((x) => x !== NONE).slice(0, INVESTIGATIONS.mediorsMax);
  });
  return (
    <Panel title="Investigations" help="journalists">
      <p className="muted small">
        A senior journalist leads a report with up to {INVESTIGATIONS.mediorsMax} mediors. After {INVESTIGATIONS.days} working days it airs on a news show of yours in place of it for a day, with far more listeners. The mediors work at {Math.round(INVESTIGATIONS.mediorWork * 100)}% on their shows meanwhile, and learn faster in their beat.
      </p>
      {game.investigations.length === 0 ? (
        <Empty>No investigations under way.</Empty>
      ) : (
        <ul className="crew-list">
          {game.investigations.map((inv) => (
            <li key={inv.id}>
              <strong>{inv.topic}</strong> <Tag>{status(game, inv)}</Tag>
              <div className="muted small">
                Led by {name(inv.leadId)}
                {inv.mediorIds.length > 0 && `, with ${inv.mediorIds.map(name).join(' and ')}`}
              </div>
              <label className="small">
                Airs on{' '}
                <select value={inv.showId ?? NONE} disabled={inv.airsOn !== undefined && inv.airsOn <= game.day} onChange={(e) => run((s) => setInvestigationShow(s, inv.id, e.target.value))}>
                  {inv.showId === null && <option value={NONE}>No show</option>}
                  {newsShows.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </label>
              <div className="small">
                Also publish as{' '}
                {PUBLISH_KINDS.map((kind) => {
                  const on = inv.publish?.includes(kind) ?? false;
                  const blocked = publishBlocker(game, kind);
                  return (
                    <label key={kind} title={blocked ?? undefined}>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={inv.airsOn !== undefined && inv.airsOn <= game.day}
                        onChange={() => run((s) => setInvestigationPublish(s, inv.id, on ? (inv.publish ?? []).filter((k) => k !== kind) : [...(inv.publish ?? []), kind]))}
                      />{' '}
                      {kind}{' '}
                    </label>
                  );
                })}
                {(inv.publish ?? []).map((kind) => publishBlocker(game, kind)).filter((b): b is string => b !== null).map((b) => (
                  <div key={b} className="muted small">{b}</div>
                ))}
              </div>
              <button onClick={() => run((s) => dropInvestigation(s, inv.id))}>Drop</button>
            </li>
          ))}
        </ul>
      )}
      <h3>Start a report</h3>
      {seniors.length === 0 || newsShows.length === 0 ? (
        <Empty>You need a senior journalist and a news show.</Empty>
      ) : (
        <div className="stack-sm">
          <label className="small">
            Senior{' '}
            <select value={lead} onChange={(e) => setLead(e.target.value)}>
              <option value={NONE}>Pick…</option>
              {seniors.map((e) => (
                <option key={e.id} value={e.id}>{e.name} · skill {e.skill}</option>
              ))}
            </select>
          </label>
          {Array.from({ length: INVESTIGATIONS.mediorsMax }, (_, i) => (
            <label key={i} className="small">
              Medior {i + 1}{' '}
              <select value={mediors[i] ?? NONE} onChange={(e) => pick(i, e.target.value)}>
                <option value={NONE}>None</option>
                {free.filter((e) => e.id === mediors[i] || !mediors.includes(e.id)).map((e) => (
                  <option key={e.id} value={e.id}>{e.name} · skill {e.skill}</option>
                ))}
              </select>
            </label>
          ))}
          <label className="small">
            News show{' '}
            <select value={showId} onChange={(e) => setShowId(e.target.value)}>
              <option value={NONE}>Pick…</option>
              {newsShows.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
          <div>
            <button className="primary" disabled={blocker !== null} title={blocker ?? undefined} onClick={() => run((s) => startInvestigation(s, lead, mediors, showId))}>
              Start the report
            </button>
          </div>
        </div>
      )}
    </Panel>
  );
}
