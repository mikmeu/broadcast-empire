import { useEffect, useState } from 'react';
import { MAX_MESSAGES, MAX_NOTICES, MAX_TODOS, TODO_LENGTH } from '../../config/balance';
import { addTodo, clearDoneTodos, readAllMessages, readMessage, removeTodo, setMailGroup, setTodoDone, unreadMessage } from '../../sim/actions';
import { formatDate } from '../../sim/calendar';
import { MAIL_GROUPS, addressOf, letterOf, priorityOf, subjectOf, unreadCount, yourAddress, type Priority } from '../../sim/inbox';
import type { GameState, Message, Todo } from '../../sim/state';
import type { ScreenProps } from '../App';
import { SenderAvatar } from '../Avatar';
import { HelpLink } from '../HelpLink';
import { Empty } from '../components';
import { useInbox, type InboxFilter } from '../inbox';
import { useGame, useGameStore } from '../store';

const FILTERS: { id: InboxFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'high', label: 'High' },
];

const PRIORITY_NAMES: Record<Priority, string> = { high: 'High priority', medium: 'Medium priority', low: 'Low priority' };

const shows = (filter: InboxFilter) => (m: Message) => (filter === 'unread' ? !m.read : filter === 'high' ? priorityOf(m) === 'high' : true);

/** The mark beside an e-mail that matters: red for high, amber for medium; low has none. */
function PriorityMark({ message }: { message: Message }) {
  const priority = priorityOf(message);
  if (priority === 'low') return null;
  return <span className={`priority ${priority}`} role="img" aria-label={PRIORITY_NAMES[priority]} title={PRIORITY_NAMES[priority]} />;
}

/**
 * The inbox (0.17.0): every message of the simulation as an e-mail to you, the
 * CEO, from whoever in the company it is about. The list is on the left and the
 * e-mail on the right; on a narrow screen, one or the other.
 */
export function InboxScreen({ onGo, labelOf }: ScreenProps) {
  const game = useGame();
  const { open, folder, filter, pane, read, setFilter, setFolder, togglePane, closePane } = useInbox();
  const run = useGameStore((s) => s.run);
  const inNotices = folder === 'notices';
  const mail = [...game.messages].reverse().filter((m) => (m.notice === true) === inNotices);
  const listed = inNotices ? mail : mail.filter(shows(filter));
  const noticeCount = game.messages.reduce((n, m) => n + (m.notice ? 1 : 0), 0);
  const message = game.messages.find((m) => m.id === open);
  const unread = unreadCount(game);
  const todosOpen = game.todos.filter((t) => !t.done).length;

  // An e-mail that is open has been read.
  useEffect(() => {
    if (message && !message.read) run((s) => readMessage(s, message.id));
  }, [message?.id, message?.read]);

  return (
    <div className={message || pane !== 'mail' ? 'inbox reading' : 'inbox'}>
      <section className="inbox-list" aria-label="E-mails">
        <div className="inbox-tools">
          <div className="segmented" role="tablist" aria-label="Folder">
            <button role="tab" aria-selected={!inNotices} className={!inNotices ? 'active' : undefined} onClick={() => setFolder('mail')}>
              E-mail
            </button>
            <button role="tab" aria-selected={inNotices} className={inNotices ? 'active' : undefined} onClick={() => setFolder('notices')}>
              Notices
            </button>
          </div>
          {!inNotices && (
            <>
              <div className="segmented" role="tablist" aria-label="Show">
                {FILTERS.map((f) => (
                  <button key={f.id} role="tab" aria-selected={f.id === filter} className={f.id === filter ? 'active' : undefined} onClick={() => setFilter(f.id)}>
                    {f.label}
                    {f.id === 'unread' && unread > 0 ? ` (${unread})` : ''}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => run(readAllMessages)} disabled={unread === 0}>
                Mark all as read
              </button>
            </>
          )}
          <button type="button" className={pane === 'groups' ? 'active' : undefined} aria-pressed={pane === 'groups'} onClick={() => togglePane('groups')}>
            Which news{game.mailOff.length > 0 ? ` (${game.mailOff.length} off)` : ''}
          </button>
          <button type="button" className={pane === 'todo' ? 'active' : undefined} aria-pressed={pane === 'todo'} onClick={() => togglePane('todo')}>
            To do{todosOpen > 0 ? ` (${todosOpen})` : ''}
          </button>
          <HelpLink article="inbox" />
        </div>
        {listed.length === 0 ? (
          <Empty>
            {mail.length === 0
              ? inNotices
                ? 'No notices yet.'
                : 'No e-mail yet. Your staff write when something needs you.'
              : filter === 'unread'
                ? 'Nothing unread.'
                : 'Nothing of high priority.'}
          </Empty>
        ) : (
          <ul className="inbox-mails">
            {listed.map((m) => (
              <li key={m.id}>
                <button type="button" data-sound="tab" className={['inbox-entry', m.read ? '' : 'unread', m.id === open ? 'active' : ''].filter(Boolean).join(' ')} aria-current={m.id === open ? 'true' : undefined} onClick={() => read(m.id)}>
                  <SenderAvatar sender={m.from} size={36} />
                  <span className="inbox-entry-text">
                    <span className="inbox-entry-top">
                      <span className="inbox-from">{m.from.name}</span>
                      <span className="muted small">{formatDate(m.day)}</span>
                    </span>
                    <span className="inbox-subject">
                      <PriorityMark message={m} />
                      {subjectOf(m.text)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="muted small">
          {inNotices ? `The last ${MAX_NOTICES} notices are kept` : `The last ${MAX_MESSAGES} e-mails are kept`}
          {inNotices || noticeCount === 0 ? '.' : `, and ${noticeCount} notice${noticeCount === 1 ? '' : 's'} in the other folder.`}
        </p>
      </section>
      <section className="inbox-mail" aria-label="E-mail">
        {pane === 'groups' ? (
          <MailGroups game={game} onBack={closePane} />
        ) : pane === 'todo' ? (
          <TodoList game={game} onBack={closePane} />
        ) : message ? (
          <Mail game={game} message={message} onBack={() => read(null)} onGo={onGo} labelOf={labelOf} />
        ) : (
          <Empty>{inNotices ? 'Pick a notice on the left to read it.' : 'Pick an e-mail on the left to read it.'}</Empty>
        )}
      </section>
    </div>
  );
}

/** Which groups of e-mail are sent (#349): a tick for each. What is switched off is not sent from then on; trouble always comes. */
function MailGroups({ game, onBack }: { game: GameState; onBack: () => void }) {
  const run = useGameStore((s) => s.run);
  return (
    <article className="inbox-groups">
      <button type="button" className="inbox-back" onClick={onBack}>
        ‹ Back
      </button>
      <h2 className="inbox-title">Which news</h2>
      <p className="muted">Switch a group off and you hear nothing of it: no e-mail, no notice, no toast. Trouble always comes through. What is already here stays.</p>
      <ul>
        {MAIL_GROUPS.map((g) => (
          <li key={g.id}>
            <label>
              <input type="checkbox" checked={!game.mailOff.includes(g.id)} onChange={(e) => run((s) => setMailGroup(s, g.id, e.target.checked))} />
              <span>
                <strong>{g.label}</strong>
                <span className="muted small">{g.description}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </article>
  );
}

/** Your own to-do list (#500): kept with the company, so you know what to pick up next time. The game never reads it. */
function TodoList({ game, onBack }: { game: GameState; onBack: () => void }) {
  const run = useGameStore((s) => s.run);
  const [text, setText] = useState('');
  const add = () => {
    // A line that is refused shows why in a toast and stays in the field.
    if (run((s) => addTodo(s, text))) setText('');
  };
  const open = game.todos.filter((t) => !t.done);
  const done = game.todos.filter((t) => t.done);
  const line = (t: Todo) => (
    <li key={t.id} className={t.done ? 'done' : undefined}>
      <label>
        <input type="checkbox" checked={t.done} onChange={(e) => run((s) => setTodoDone(s, t.id, e.target.checked))} />
        <span>
          <strong>{t.text}</strong>
          <span className="muted small">Written {formatDate(t.day)}</span>
        </span>
      </label>
      <button type="button" aria-label={`Delete “${t.text}”`} title="Delete" onClick={() => run((s) => removeTodo(s, t.id))}>
        ×
      </button>
    </li>
  );
  return (
    <article className="inbox-groups inbox-todo">
      <button type="button" className="inbox-back" onClick={onBack}>
        ‹ Back
      </button>
      <h2 className="inbox-title">To do</h2>
      <p className="muted">Your own list, saved with your company. It is here when you come back.</p>
      <form
        className="inbox-todo-add"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input type="text" value={text} maxLength={TODO_LENGTH} placeholder="What do you want to do next?" aria-label="New line for the to-do list" onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="primary">
          Add
        </button>
      </form>
      {game.todos.length === 0 ? (
        <Empty>Nothing on the list.</Empty>
      ) : (
        <>
          <ul>{open.map(line)}</ul>
          {done.length > 0 && (
            <>
              <h3 className="small muted">Ticked off</h3>
              <ul>{done.map(line)}</ul>
              <button type="button" onClick={() => run(clearDoneTodos)}>
                Clear ticked
              </button>
            </>
          )}
        </>
      )}
      <p className="muted small">Up to {MAX_TODOS} lines.</p>
    </article>
  );
}

function Mail({ game, message, onBack, onGo, labelOf }: { game: GameState; message: Message; onBack: () => void } & Pick<ScreenProps, 'onGo' | 'labelOf'>) {
  const { from, about } = message;
  const priority = priorityOf(message);
  const run = useGameStore((s) => s.run);
  return (
    <article>
      <button type="button" className="inbox-back" onClick={onBack}>
        ‹ Back
      </button>
      {/* Closes the e-mail too: an open e-mail is read at once. */}
      {!message.notice && (
        <button
          type="button"
          onClick={() => {
            run((s) => unreadMessage(s, message.id));
            onBack();
          }}
        >
          Mark as unread
        </button>
      )}
      <h2 className="inbox-title">{subjectOf(message.text)}</h2>
      <div className="inbox-head">
        <SenderAvatar sender={from} size={56} />
        <dl>
          <div>
            <dt>From</dt>
            <dd>
              <strong>{from.name}</strong> <span className="muted">· {from.title}</span>
              <br />
              <span className="inbox-address">{addressOf(from, game.companyName)}</span>
            </dd>
          </div>
          <div>
            <dt>To</dt>
            <dd>
              {game.playerName} <span className="muted">· CEO</span>
              <br />
              <span className="inbox-address">{yourAddress(game)}</span>
            </dd>
          </div>
          <div>
            <dt>Date</dt>
            <dd>
              {formatDate(message.day)}
              {priority !== 'low' && (
                <>
                  {' · '}
                  <PriorityMark message={message} /> {PRIORITY_NAMES[priority]}
                </>
              )}
            </dd>
          </div>
        </dl>
      </div>
      <div className="inbox-body">
        {letterOf(game, message).map((paragraph, i) => (
          <p key={i}>{paragraph}</p>
        ))}
      </div>
      {about && (
        <button type="button" className="primary" onClick={() => onGo(about)}>
          Open {labelOf(about)}
        </button>
      )}
    </article>
  );
}
