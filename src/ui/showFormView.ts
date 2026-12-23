// What the Show window shows (0.25.0, #736): the show form, for a new show of a
// sort or for a show that is there. Kept apart from the window so that the
// schedule and Staffing can open it, as a toast opens the inbox.

import { create } from 'zustand';
import type { Id } from '../sim/state';
import type { SortId } from './screens/ShowForm';

/** A new show of a sort, or a show that is changed; both on a channel's schedule. */
export type ShowFormRequest =
  | { sort: SortId; channelId: Id; showId?: undefined; from?: undefined }
  | { showId: Id; channelId: Id; sort?: undefined; from?: 'staffing' };

interface ShowFormView {
  /** What the form is open for, or null when the window has nothing to show. */
  request: ShowFormRequest | null;
  /** A show that was just made, for the schedule to press, once; or null. */
  created: Id | null;
  /** Goes up every time something asks for the form; the app shows the window when it does. */
  asked: number;

  /** Asks for the form of a new show of a sort. */
  newShow(sort: SortId, channelId: Id): void;
  /** Asks for the form of a show that is there. From Staffing, saving leaves On air where it is (#788). */
  edit(showId: Id, channelId: Id, from?: 'staffing'): void;
  /** The form is finished: it closes, and keeps the show it made, if any. */
  done(created?: Id): void;
  /** Hands the show that was just made to the schedule, once. */
  take(): Id | null;
}

export const useShowForm = create<ShowFormView>()((set, get) => ({
  request: null,
  created: null,
  asked: 0,

  newShow: (sort, channelId) => set((s) => ({ request: { sort, channelId }, asked: s.asked + 1 })),
  edit: (showId, channelId, from) =>
    set((s) => ({ request: from ? { showId, channelId, from } : { showId, channelId }, asked: s.asked + 1 })),
  done: (created) => set({ request: null, created: created ?? null }),
  take: () => {
    const { created } = get();
    if (created !== null) set({ created: null });
    return created;
  },
}));
