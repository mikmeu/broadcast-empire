// What the Inbox window shows (0.17.0, #60): the e-mail that is open and the
// filter on the list. Kept apart from the window so that a toast can open its
// e-mail, as a help icon opens an article of the wiki.

import { create } from 'zustand';

/** Which e-mails the list shows. */
export type InboxFilter = 'all' | 'unread' | 'high';

/** What the right-hand pane shows besides an e-mail: the groups of e-mail you can switch off (#349), or your to-do list (#500). */
export type InboxPane = 'mail' | 'groups' | 'todo';

/** The folders of the inbox (#783): e-mails that need you, and notices, which are only kept. */
export type InboxFolder = 'mail' | 'notices';

interface InboxView {
  /** The e-mail that is open, by its message id, or null for none. */
  open: number | null;
  folder: InboxFolder;
  filter: InboxFilter;
  /** What the right-hand pane shows; 'mail' is the open e-mail, or nothing. */
  pane: InboxPane;
  /** Goes up every time something outside the inbox asks for an e-mail; the app shows the window when it does. */
  asked: number;

  /** Opens an e-mail in the window. */
  read(id: number | null): void;
  /** Opens the inbox at an e-mail, or at a notice in its folder, from anywhere in the game. */
  show(id: number, notice?: boolean): void;
  setFolder(folder: InboxFolder): void;
  /** Opens the inbox at the to-do list, from anywhere in the game (#500). */
  showTodo(): void;
  setFilter(filter: InboxFilter): void;
  /** Opens a pane in the right-hand side, or closes it when it is the one that is open. */
  togglePane(pane: Exclude<InboxPane, 'mail'>): void;
  /** Back from a pane to the e-mail side. */
  closePane(): void;
}

export const useInbox = create<InboxView>()((setState) => ({
  open: null,
  folder: 'mail',
  filter: 'all',
  pane: 'mail',
  asked: 0,

  read: (open) => setState({ open, pane: 'mail' }),
  // The e-mail asked for is shown whatever the filter is.
  show: (open, notice = false) => setState((s) => ({ open, pane: 'mail', filter: 'all', folder: notice ? 'notices' : 'mail', asked: s.asked + 1 })),
  setFolder: (folder) => setState({ folder, open: null, pane: 'mail' }),
  showTodo: () => setState((s) => ({ open: null, pane: 'todo', folder: 'mail', asked: s.asked + 1 })),
  setFilter: (filter) => setState({ filter }),
  togglePane: (pane) => setState((s) => (s.pane === pane ? { pane: 'mail' } : { pane, open: null })),
  closePane: () => setState({ pane: 'mail' }),
}));
