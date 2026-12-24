import { describe, expect, it } from 'vitest';
import type { DesktopBridge } from '../persistence/desktop';
import { exportBuiltInEvents, exportEventsFile, importEventsFile, loadEventMods, saveEventMod } from './eventMods';
import { builtInEvents, checkEventsFile, toEventsFile, type EventsFile } from './eventsFile';

type Mods = NonNullable<DesktopBridge['mods']>;

const mine: EventsFile = {
  format: 1,
  id: 'mine',
  name: 'Mine',
  stories: [{ id: 'cake', major: false, light: true, genre: 'culture', headline: 'A giant cake is baked in {place}.' }],
  dilemmas: [],
};

/** A mods folder in memory, with a "file dialog" that picks `picked` and keeps what is exported. */
function fakeMods(picked: { fileName: string; text: string } | null = null) {
  const stored: Record<string, string> = {};
  const exported: { kind: string; name: string; text: string }[] = [];
  const mods = {
    list: async (kind: string) => (kind === 'events' ? Object.keys(stored) : []),
    read: async (_kind: string, id: string) => (id in stored ? { text: stored[id]!, model: false } : null),
    write: async (_kind: string, id: string, text: string) => void (stored[id] = text),
    importFile: async () => picked,
    exportFile: async (kind: string, name: string, text: string) => {
      exported.push({ kind, name, text });
      return true;
    },
  } as unknown as Mods;
  return { mods, stored, exported };
}

describe('event packs in the mods folder (#782)', () => {
  it('finds nothing in a browser', async () => {
    expect(await loadEventMods(undefined)).toEqual({ packs: [], problems: [] });
  });

  it('keeps a pack, loads it, and names the broken ones without throwing', async () => {
    const { mods, stored } = fakeMods();
    await saveEventMod(mine, mods);
    stored.broken = '{';
    stored.moved = toEventsFile(mine);
    stored.empty = toEventsFile({ ...mine, id: 'empty', stories: [] });
    const found = await loadEventMods(mods);
    expect(found.packs.map((p) => p.id)).toEqual(['mine']);
    expect(found.problems).toEqual([
      { id: 'broken', reason: 'The file is not readable text.' },
      { id: 'moved', reason: 'The file says its id is “mine”, but its folder is “moved”.' },
      { id: 'empty', reason: 'The pack has no story and no dilemma.' },
    ]);
  });

  it('imports a file and exports it again as the same file', async () => {
    const text = toEventsFile(mine);
    const imported = await importEventsFile(fakeMods({ fileName: 'mine.events.json', text }).mods);
    expect(imported).toMatchObject({ ok: true, fileName: 'mine.events.json' });
    const { mods, exported } = fakeMods();
    expect(await exportEventsFile((imported as { file: EventsFile }).file, mods)).toBe(true);
    expect(exported).toEqual([{ kind: 'events', name: 'mine.events.json', text }]);
  });

  it('says why a file cannot be imported, and does nothing when the player cancels', async () => {
    expect(await importEventsFile(fakeMods().mods)).toBeNull();
    expect(await importEventsFile(fakeMods({ fileName: 'x.json', text: 'nonsense' }).mods)).toMatchObject({ ok: false });
    expect(await importEventsFile(fakeMods({ fileName: 'x.json', text: '{"format":1}' }).mods)).toMatchObject({ ok: false });
  });

  it('exports the game’s own stories and dilemmas as a pack that can be imported', async () => {
    const { mods, exported } = fakeMods();
    await exportBuiltInEvents(mods);
    expect(exported[0]!.name).toBe('broadcast-empire.events.json');
    expect(JSON.parse(exported[0]!.text)).toEqual(JSON.parse(toEventsFile(builtInEvents())));
    expect(checkEventsFile(JSON.parse(exported[0]!.text)).ok).toBe(true);
  });
});
