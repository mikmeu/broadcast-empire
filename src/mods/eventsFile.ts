// The file an event pack is kept in (0.26.0, #782): `<id>.events.json`, or `piece.json` in `mods/events/<id>/`. A pack holds breaking stories and
// "Something's come up" dilemmas, in the shapes of config/breakingNews.ts and config/dilemmas.ts. `checkEventsFile` reads one and refuses a bad file
// with the reason in plain words; `toEventsFile` writes one, the same text every time.
//
// {
//   "format": 1, "id": "my-pack", "name": "My pack",
//   "stories": [{ "id", "from"?, "to"?, "major", "light", "genre", "headline" }],
//   "dilemmas": [{ "id", "title", "text", "asker", "from"?, "to"?, "months"?, "again"?, "choices": [two], "decline" }]
// }
//
// A pack adds to what the game has and never replaces it. A game plays with its own copy of its packs (`GameState.modEvents`): the entries get
// the id `mod:<pack>:<id>`, so a pack can never take the place of one of the game's own. The limits are `MODS.events` in config/balance.ts.

import { MODS, START_YEAR } from '../config/balance';
import { BREAKING_STORIES, type StorySpec } from '../config/breakingNews';
import { DILEMMAS_LIST, type DilemmaAsker, type DilemmaChoice, type DilemmaEffect, type DilemmaSpec } from '../config/dilemmas';
import { STORY_GENRES, type StoryGenre } from '../config/genres';
import type { Role, Seniority } from '../sim/state';

/** The version of the file this game writes and reads. */
export const EVENTS_FORMAT = 1;

export interface EventsFile {
  format: typeof EVENTS_FORMAT;
  id: string;
  name: string;
  stories: StorySpec[];
  dilemmas: DilemmaSpec[];
}

/** The packs a game plays with (kept in the save): the entries of all of them, with ids of the form `mod:<pack>:<id>`. */
export interface ModEvents {
  packs: { id: string; name: string }[];
  stories: StorySpec[];
  dilemmas: DilemmaSpec[];
}

export const NO_MOD_EVENTS = (): ModEvents => ({ packs: [], stories: [], dilemmas: [] });

export type EventsCheck = { ok: true; file: EventsFile } | { ok: false; reason: string };

/** The last year the game runs to. */
const LAST_YEAR = 2030;
const PACK_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ENTRY_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const MODDED_ID = /^mod:[a-z0-9][a-z0-9-]{0,63}:[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

const STORY_PLACEHOLDERS = ['{place}', '{kingdom}', '{landmark}', '{name}'];
const DILEMMA_PLACEHOLDERS = ['{president}', '{vicePresident}', '{person}', '{channel}', '{company}'];

const ROLES: Record<Role, true> = {
  host: true, production: true, channelManager: true, sales: true, marketing: true, researcher: true, manager: true, cleaner: true, technician: true,
  maintenance: true, writer: true, editor: true, engineer: true, scheduler: true, cook: true, clerk: true, talentManager: true, guard: true,
  recruiter: true, lawyer: true, callAgent: true, reporter: true, journalist: true, meteorologist: true, psychologist: true,
};
const SENIORITIES: readonly Seniority[] = ['junior', 'medior', 'senior'];
const MOST_EFFECTS = 4;

class Refusal extends Error {}
const refuse = (reason: string): never => {
  throw new Refusal(reason);
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const quote = (text: string) => `“${text.length > 40 ? `${text.slice(0, 40)}…` : text}”`;

function objectAt(v: unknown, where: string): Obj {
  return isObj(v) ? v : refuse(`${where} must be an object.`);
}
function text(v: unknown, where: string, max: number): string {
  if (typeof v !== 'string' || v.trim() === '') return refuse(`${where} must be some text.`);
  if (v.length > max) return refuse(`${where} is longer than ${max} characters.`);
  return v;
}
function bool(v: unknown, where: string): boolean {
  return typeof v === 'boolean' ? v : refuse(`${where} must be true or false.`);
}
function whole(v: unknown, where: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) return refuse(`${where} must be a whole number from ${min} to ${max}.`);
  return v;
}
function within(v: unknown, where: string, limit: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v === 0) return refuse(`${where} must be a number that is not 0.`);
  if (Math.abs(v) > limit) return refuse(`${where} may not be more than ${limit} or less than −${limit}.`);
  return v;
}
function oneOf<T extends string>(v: unknown, where: string, options: readonly T[]): T {
  return typeof v === 'string' && (options as readonly string[]).includes(v) ? (v as T) : refuse(`${where} is ${typeof v === 'string' ? quote(v) : 'missing'}: it must be one of ${options.join(', ')}.`);
}

/** Refuses a placeholder the game does not fill in, or one that is used twice by a story (the game fills in the first). */
function placeholders(value: string, allowed: readonly string[], where: string, once: boolean): void {
  const found = value.match(/\{[^}]*\}/g) ?? [];
  for (const p of found) if (!allowed.includes(p)) refuse(`${where} has ${p}: the game fills in only ${allowed.join(' ')}${allowed === DILEMMA_PLACEHOLDERS ? ' here' : ''}.`);
  if (once && new Set(found).size !== found.length) refuse(`${where} uses a placeholder twice: the game fills in only the first.`);
}

function years(o: Obj, where: string): { from?: number; to?: number } {
  if (o.from === undefined && o.to === undefined) return {};
  if (o.from === undefined || o.to === undefined) return refuse(`${where} has "from" without "to", or the other way round: give both or neither.`);
  const from = whole(o.from, `${where}: "from"`, START_YEAR, LAST_YEAR);
  const to = whole(o.to, `${where}: "to"`, START_YEAR, LAST_YEAR);
  if (from > to) refuse(`${where}: "from" is after "to".`);
  return { from, to };
}

function checkStory(value: unknown, index: number, idPattern: RegExp): StorySpec {
  const o = objectAt(value, `Story ${index + 1}`);
  const id = typeof o.id === 'string' && idPattern.test(o.id) ? o.id : refuse(`Story ${index + 1} has an id that is missing or not safe (letters, digits, - and _).`);
  const where = `Story “${id}”`;
  const headline = text(o.headline, `${where}: "headline"`, MODS.events.title);
  placeholders(headline, STORY_PLACEHOLDERS, where, true);
  return {
    id,
    ...years(o, where),
    major: bool(o.major, `${where}: "major"`),
    light: bool(o.light, `${where}: "light"`),
    genre: oneOf<StoryGenre>(o.genre, `${where}: "genre"`, STORY_GENRES.map((g) => g.id)),
    headline,
  };
}

function checkAsker(value: unknown, where: string): DilemmaAsker {
  const o = objectAt(value, `${where}: "asker"`);
  switch (oneOf(o.who, `${where}: "asker.who"`, ['staff', 'host', 'penny', 'tabby'] as const)) {
    case 'staff':
      return {
        who: 'staff',
        role: oneOf(o.role, `${where}: "asker.role"`, Object.keys(ROLES) as Role[]),
        ...(o.seniority !== undefined && { seniority: oneOf(o.seniority, `${where}: "asker.seniority"`, SENIORITIES) }),
      };
    case 'host':
      return { who: 'host', ...(o.minFame !== undefined && { minFame: whole(o.minFame, `${where}: "asker.minFame"`, 0, 100) }) };
    case 'penny':
      return { who: 'penny' };
    case 'tabby':
      return { who: 'tabby' };
  }
}

function checkEffect(value: unknown, where: string): DilemmaEffect {
  const o = objectAt(value, `${where}: an effect`);
  const limit = MODS.events;
  switch (oneOf(o.kind, `${where}: an effect's "kind"`, ['money', 'prestige', 'morale', 'fame', 'audience', 'story', 'snapElection', 'freeLicences', 'fire'] as const)) {
    case 'money':
      return { kind: 'money', days: within(o.days, `${where}: money "days"`, limit.money) };
    case 'prestige':
      return { kind: 'prestige', amount: within(o.amount, `${where}: prestige "amount"`, limit.prestige) };
    case 'morale':
      return { kind: 'morale', amount: within(o.amount, `${where}: morale "amount"`, limit.morale), who: oneOf(o.who, `${where}: morale "who"`, ['all', 'hosts', 'asker'] as const) };
    case 'fame':
      return { kind: 'fame', amount: within(o.amount, `${where}: fame "amount"`, limit.fame) };
    case 'audience':
      return {
        kind: 'audience',
        scope: oneOf(o.scope, `${where}: audience "scope"`, ['all', 'radio', 'tv', 'news'] as const),
        percent: within(o.percent, `${where}: audience "percent"`, limit.audiencePercent),
        days: whole(o.days, `${where}: audience "days"`, 1, limit.audienceDays),
      };
    case 'story': {
      const headline = text(o.headline, `${where}: a story's "headline"`, limit.title);
      placeholders(headline, DILEMMA_PLACEHOLDERS, `${where}: a story's headline`, false);
      return { kind: 'story', major: bool(o.major, `${where}: a story's "major"`), genre: oneOf<StoryGenre>(o.genre, `${where}: a story's "genre"`, STORY_GENRES.map((g) => g.id)), headline };
    }
    case 'snapElection':
      return { kind: 'snapElection' };
    case 'freeLicences':
      return { kind: 'freeLicences', count: whole(o.count, `${where}: free licences "count"`, 1, limit.freeLicences) };
    case 'fire':
      return { kind: 'fire' };
  }
}

function checkChoice(value: unknown, where: string): DilemmaChoice {
  const o = objectAt(value, where);
  const label = text(o.label, `${where}: "label"`, MODS.events.title);
  if (label.includes('{')) refuse(`${where}: a button's "label" may not hold a placeholder: the game does not fill it in.`);
  const result = text(o.result, `${where}: "result"`, MODS.events.text);
  placeholders(result, DILEMMA_PLACEHOLDERS, `${where}: "result"`, false);
  if (!Array.isArray(o.effects) || o.effects.length > MOST_EFFECTS) refuse(`${where}: "effects" must be a list of at most ${MOST_EFFECTS}.`);
  return { label, result, effects: (o.effects as unknown[]).map((effect) => checkEffect(effect, where)) };
}

function checkDilemma(value: unknown, index: number, idPattern: RegExp): DilemmaSpec {
  const o = objectAt(value, `Dilemma ${index + 1}`);
  const id = typeof o.id === 'string' && idPattern.test(o.id) ? o.id : refuse(`Dilemma ${index + 1} has an id that is missing or not safe (letters, digits, - and _).`);
  const where = `Dilemma “${id}”`;
  const title = text(o.title, `${where}: "title"`, MODS.events.title);
  placeholders(title, DILEMMA_PLACEHOLDERS, `${where}: "title"`, false);
  const body = text(o.text, `${where}: "text"`, MODS.events.text);
  placeholders(body, DILEMMA_PLACEHOLDERS, `${where}: "text"`, false);
  const decline = text(o.decline, `${where}: "decline"`, MODS.events.text);
  placeholders(decline, DILEMMA_PLACEHOLDERS, `${where}: "decline"`, false);
  let months: [number, number] | undefined;
  if (o.months !== undefined) {
    if (!Array.isArray(o.months) || o.months.length !== 2) refuse(`${where}: "months" must be two months, like [6, 8].`);
    const [a, b] = (o.months as unknown[]).map((m) => whole(m, `${where}: "months"`, 1, 12)) as [number, number];
    if (a > b) refuse(`${where}: "months" must run from the earlier month to the later.`);
    months = [a, b];
  }
  if (!Array.isArray(o.choices) || o.choices.length !== 2) refuse(`${where}: "choices" must be exactly two.`);
  const choices = (o.choices as unknown[]).map((c, i) => checkChoice(c, `${where}, choice ${i + 1}`)) as [DilemmaChoice, DilemmaChoice];
  return {
    id,
    title,
    text: body,
    asker: checkAsker(o.asker, where),
    ...years(o, where),
    ...(months && { months }),
    ...(o.again !== undefined && { again: whole(o.again, `${where}: "again"`, 1, 50) }),
    choices,
    decline,
  };
}

function entries<T>(list: unknown, what: string, most: number, check: (value: unknown, index: number) => T): T[] {
  if (list === undefined) return [];
  if (!Array.isArray(list)) return refuse(`"${what}" must be a list.`);
  if (list.length > most) refuse(`There are more than ${most} ${what}.`);
  const made = list.map(check);
  const ids = (made as { id: string }[]).map((e) => e.id);
  const twice = ids.find((id, i) => ids.indexOf(id) !== i);
  if (twice !== undefined) refuse(`Two of the ${what} have the id “${twice}”.`);
  return made;
}

/** Reads a parsed file as an event pack, or says why it is refused. */
export function checkEventsFile(value: unknown): EventsCheck {
  try {
    const o = objectAt(value, 'The file');
    if (JSON.stringify(value).length > MODS.events.bytes) refuse(`The pack is bigger than ${MODS.events.bytes / 1000} kB.`);
    if (o.format !== EVENTS_FORMAT) refuse(`The file is of format ${String(o.format)}; this game reads format ${EVENTS_FORMAT}.`);
    const id = typeof o.id === 'string' && PACK_ID.test(o.id) ? o.id : refuse('The pack’s "id" must be lower-case letters, digits and - (not longer than 64).');
    const stories = entries(o.stories, 'stories', MODS.events.stories, (s, i) => checkStory(s, i, ENTRY_ID));
    const dilemmas = entries(o.dilemmas, 'dilemmas', MODS.events.dilemmas, (d, i) => checkDilemma(d, i, ENTRY_ID));
    if (stories.length === 0 && dilemmas.length === 0) refuse('The pack has no story and no dilemma.');
    return { ok: true, file: { format: EVENTS_FORMAT, id, name: text(o.name, 'The pack’s "name"', 60), stories, dilemmas } };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, reason: error.message };
    throw error;
  }
}

/** The text of a pack: the same every time. */
export const toEventsFile = (file: EventsFile): string =>
  `${JSON.stringify({ format: EVENTS_FORMAT, id: file.id, name: file.name, stories: file.stories, dilemmas: file.dilemmas }, null, 2)}\n`;

/** The game's own stories and dilemmas as a pack: what "Export the game's events" writes, to start a pack of your own from. */
export const builtInEvents = (): EventsFile => ({
  format: EVENTS_FORMAT,
  id: 'broadcast-empire',
  name: 'Broadcast Empire',
  stories: structuredClone([...BREAKING_STORIES]),
  dilemmas: structuredClone([...DILEMMAS_LIST]),
});

/** The packs a new game plays with, as that game keeps them: the entries with ids of the form `mod:<pack>:<id>`. */
export function modEventsOf(files: readonly EventsFile[]): ModEvents {
  const events = NO_MOD_EVENTS();
  for (const file of files) {
    events.packs.push({ id: file.id, name: file.name });
    for (const s of file.stories) events.stories.push({ ...structuredClone(s), id: `mod:${file.id}:${s.id}` });
    for (const d of file.dilemmas) events.dilemmas.push({ ...structuredClone(d), id: `mod:${file.id}:${d.id}` });
  }
  return events;
}

/** Checks the copy a save holds with the same rules, as mod furniture is: returns it, or says why it is refused. */
export function checkModEvents(value: unknown): { ok: true; events: ModEvents } | { ok: false; reason: string } {
  try {
    const o = objectAt(value, 'The copy of the event packs');
    if (!Array.isArray(o.packs) || !Array.isArray(o.stories) || !Array.isArray(o.dilemmas)) refuse('The copy of the event packs is not made of lists.');
    const packs = (o.packs as unknown[]).map((p) => {
      const pack = objectAt(p, 'A pack');
      return { id: typeof pack.id === 'string' && PACK_ID.test(pack.id) ? pack.id : refuse('A pack has an id that is not safe.'), name: text(pack.name, 'A pack’s "name"', 60) };
    });
    const stories = entries(o.stories, 'stories', MODS.events.stories * Math.max(1, packs.length), (s, i) => checkStory(s, i, MODDED_ID));
    const dilemmas = entries(o.dilemmas, 'dilemmas', MODS.events.dilemmas * Math.max(1, packs.length), (d, i) => checkDilemma(d, i, MODDED_ID));
    return { ok: true, events: { packs, stories, dilemmas } };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, reason: error.message };
    throw error;
  }
}
