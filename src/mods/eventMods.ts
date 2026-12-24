// The event packs in the mods folder (0.26.0, #782): `events/<id>/piece.json`, in the format of eventsFile.ts. The new-game form picks which a game
// plays with; Settings lists, imports, exports and removes them. Built as mapMods.ts is.

import { desktop, type DesktopBridge } from '../persistence/desktop';
import { builtInEvents, checkEventsFile, toEventsFile, type EventsFile } from './eventsFile';

type Mods = NonNullable<DesktopBridge['mods']>;

/** A pack in the folder that could not be used, and why. */
export interface EventsProblem {
  id: string;
  reason: string;
}

const readable = (error: unknown): string => (error instanceof SyntaxError ? 'The file is not readable text.' : error instanceof Error ? error.message : String(error));

/** Reads, checks and returns every pack in the folder. A broken one is reported, never thrown. */
export async function loadEventMods(mods: Mods | undefined = desktop?.mods): Promise<{ packs: EventsFile[]; problems: EventsProblem[] }> {
  const packs: EventsFile[] = [];
  const problems: EventsProblem[] = [];
  if (!mods) return { packs, problems };
  for (const id of await mods.list('events').catch(() => [] as string[])) {
    try {
      const stored = await mods.read('events', id);
      if (!stored) throw new Error('The pack is gone.');
      const checked = checkEventsFile(JSON.parse(stored.text));
      if (!checked.ok) throw new Error(checked.reason);
      if (checked.file.id !== id) throw new Error(`The file says its id is “${checked.file.id}”, but its folder is “${id}”.`);
      packs.push(checked.file);
    } catch (error) {
      problems.push({ id, reason: readable(error) });
    }
  }
  return { packs, problems };
}

/** Keeps a pack in the folder. */
export async function saveEventMod(file: EventsFile, mods: Mods | undefined = desktop?.mods): Promise<void> {
  if (!mods) throw new Error('Mods need the desktop app.');
  await mods.write('events', file.id, toEventsFile(file));
}

/** Asks for a file with the system's dialog and checks it; null when the player cancels. */
export async function importEventsFile(mods: Mods | undefined = desktop?.mods): Promise<({ ok: true; file: EventsFile; fileName: string } | { ok: false; reason: string; fileName: string }) | null> {
  const picked = await mods?.importFile('events');
  if (!picked) return null;
  if ('error' in picked) return { ok: false, reason: picked.error, fileName: picked.fileName };
  try {
    const checked = checkEventsFile(JSON.parse(picked.text));
    return checked.ok ? { ok: true, file: checked.file, fileName: picked.fileName } : { ok: false, reason: checked.reason, fileName: picked.fileName };
  } catch {
    return { ok: false, reason: 'The file is not an event pack: it cannot be read as text with a pack in it.', fileName: picked.fileName };
  }
}

/** Asks where to put the file of a pack; false when the player cancels. */
export async function exportEventsFile(file: EventsFile, mods: Mods | undefined = desktop?.mods, name = `${file.id}.events.json`): Promise<boolean> {
  return (await mods?.exportFile('events', name, toEventsFile(file))) ?? false;
}

/** Writes the game's own stories and dilemmas as a pack, to start one of your own from. */
export const exportBuiltInEvents = (mods: Mods | undefined = desktop?.mods): Promise<boolean> => exportEventsFile(builtInEvents(), mods);
