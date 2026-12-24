import { describe, expect, it } from 'vitest';
import { MODS } from '../config/balance';
import { BREAKING_STORIES } from '../config/breakingNews';
import { DILEMMAS_LIST } from '../config/dilemmas';
import { builtInEvents, checkEventsFile, checkModEvents, modEventsOf, toEventsFile, type EventsFile } from './eventsFile';

const dilemma = {
  id: 'tip',
  title: '{president} has a tip',
  text: '{person} says {channel} of {company} should know about {vicePresident}.',
  asker: { who: 'staff', role: 'journalist', seniority: 'senior' },
  months: [6, 8],
  again: 3,
  choices: [
    { label: 'Run it', result: 'You ran it.', effects: [{ kind: 'prestige', amount: 5 }, { kind: 'audience', scope: 'news', percent: 10, days: 14 }] },
    { label: 'Hold it', result: 'You held it.', effects: [{ kind: 'money', days: -1 }, { kind: 'freeLicences', count: 2 }] },
  ],
  decline: 'You dropped it.',
};
const story = { id: 'cake', from: 1980, to: 1989, major: false, light: true, genre: 'culture', headline: '{name} bakes a cake in {place}.' };
const pack = (extra: Record<string, unknown> = {}): unknown => ({ format: 1, id: 'my-pack', name: 'My pack', stories: [story], dilemmas: [dilemma], ...extra });
const refusal = (value: unknown): string => {
  const checked = checkEventsFile(value);
  return checked.ok ? '' : checked.reason;
};
const withDilemma = (change: Record<string, unknown>) => pack({ dilemmas: [{ ...dilemma, ...change }] });
const withEffect = (effect: unknown) => withDilemma({ choices: [{ ...dilemma.choices[0], effects: [effect] }, dilemma.choices[1]] });

describe('the file of an event pack (0.26.0, #782)', () => {
  it('reads a good pack and writes it back the same', () => {
    const checked = checkEventsFile(pack());
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const text = toEventsFile(checked.file);
    expect(toEventsFile((checkEventsFile(JSON.parse(text)) as { file: EventsFile }).file)).toBe(text);
    expect(checked.file.stories[0]!.id).toBe('cake');
  });

  it('holds the game’s own stories and dilemmas: they pass as a pack, the template for your own', () => {
    const built = builtInEvents();
    expect(built.stories).toHaveLength(BREAKING_STORIES.length);
    expect(built.dilemmas).toHaveLength(DILEMMAS_LIST.length);
    const checked = checkEventsFile(JSON.parse(toEventsFile(built)));
    expect(checked.ok ? '' : checked.reason).toBe('');
  });

  it('refuses what is not a pack, and a pack with nothing in it', () => {
    expect(refusal('text')).toMatch(/object/);
    expect(refusal(pack({ format: 2 }))).toMatch(/format 2/);
    expect(refusal(pack({ stories: [], dilemmas: [] }))).toMatch(/no story and no dilemma/);
    expect(refusal(pack({ id: '../x' }))).toMatch(/"id"/);
    expect(refusal(pack({ name: '' }))).toMatch(/"name"/);
  });

  it('refuses an unsafe id or an id that appears twice', () => {
    expect(refusal(pack({ stories: [{ ...story, id: 'a b' }] }))).toMatch(/not safe/);
    expect(refusal(pack({ stories: [story, story] }))).toMatch(/Two of the stories have the id “cake”/);
    expect(refusal(pack({ dilemmas: [dilemma, dilemma] }))).toMatch(/Two of the dilemmas have the id “tip”/);
  });

  it('refuses an unknown genre, job, grade, effect or scope', () => {
    expect(refusal(pack({ stories: [{ ...story, genre: 'gossip' }] }))).toMatch(/genre/);
    expect(refusal(withDilemma({ asker: { who: 'staff', role: 'pirate' } }))).toMatch(/asker.role/);
    expect(refusal(withDilemma({ asker: { who: 'staff', role: 'host', seniority: 'chief' } }))).toMatch(/seniority/);
    expect(refusal(withDilemma({ asker: { who: 'king' } }))).toMatch(/asker.who/);
    expect(refusal(withEffect({ kind: 'explode' }))).toMatch(/"kind"/);
    expect(refusal(withEffect({ kind: 'audience', scope: 'moon', percent: 5, days: 5 }))).toMatch(/scope/);
  });

  it('refuses a placeholder the game does not fill in, and says which', () => {
    expect(refusal(pack({ stories: [{ ...story, headline: 'News from {president}.' }] }))).toMatch(/\{president\}/);
    expect(refusal(withDilemma({ text: 'Dear {place}.' }))).toMatch(/\{place\}/);
    expect(refusal(withDilemma({ choices: [{ ...dilemma.choices[0], label: 'Run {person}' }, dilemma.choices[1]] }))).toMatch(/label/);
    expect(refusal(pack({ stories: [{ ...story, headline: '{place} and {place}.' }] }))).toMatch(/twice/);
  });

  it('refuses years and months that cannot be', () => {
    expect(refusal(pack({ stories: [{ ...story, from: 1960 }] }))).toMatch(/"from"/);
    expect(refusal(pack({ stories: [{ ...story, to: 2031 }] }))).toMatch(/"to"/);
    expect(refusal(pack({ stories: [{ ...story, from: 1985, to: 1982 }] }))).toMatch(/after/);
    expect(refusal(pack({ stories: [{ ...story, to: undefined }] }))).toMatch(/both or neither/);
    expect(refusal(withDilemma({ months: [0, 3] }))).toMatch(/months/);
    expect(refusal(withDilemma({ months: [9, 3] }))).toMatch(/earlier/);
    expect(refusal(withDilemma({ months: [13, 14] }))).toMatch(/months/);
  });

  it('refuses numbers over the limits, and takes those on them', () => {
    const limit = MODS.events;
    expect(refusal(withEffect({ kind: 'money', days: limit.money + 1 }))).toMatch(/money/);
    expect(refusal(withEffect({ kind: 'prestige', amount: -limit.prestige - 1 }))).toMatch(/prestige/);
    expect(refusal(withEffect({ kind: 'morale', amount: limit.morale + 1, who: 'all' }))).toMatch(/morale/);
    expect(refusal(withEffect({ kind: 'fame', amount: limit.fame + 1 }))).toMatch(/fame/);
    expect(refusal(withEffect({ kind: 'audience', scope: 'all', percent: limit.audiencePercent + 1, days: 5 }))).toMatch(/percent/);
    expect(refusal(withEffect({ kind: 'audience', scope: 'all', percent: 5, days: limit.audienceDays + 1 }))).toMatch(/days/);
    expect(refusal(withEffect({ kind: 'freeLicences', count: limit.freeLicences + 1 }))).toMatch(/count/);
    expect(refusal(withEffect({ kind: 'money', days: limit.money }))).toBe('');
    expect(refusal(withEffect({ kind: 'freeLicences', count: limit.freeLicences }))).toBe('');
    expect(refusal(pack({ stories: [{ ...story, headline: 'x'.repeat(limit.title + 1) }] }))).toMatch(/longer/);
    expect(refusal(withDilemma({ text: 'x'.repeat(limit.text + 1) }))).toMatch(/longer/);
    expect(refusal(pack({ stories: Array.from({ length: limit.stories + 1 }, (_, i) => ({ ...story, id: `s${i}` })) }))).toMatch(/more than/);
    expect(refusal(pack({ dilemmas: Array.from({ length: limit.dilemmas + 1 }, (_, i) => ({ ...dilemma, id: `d${i}` })) }))).toMatch(/more than/);
  });

  it('refuses a dilemma that has not two choices', () => {
    expect(refusal(withDilemma({ choices: [dilemma.choices[0]] }))).toMatch(/exactly two/);
  });

  it('gives the entries of a game’s copy the id mod:<pack>:<id>, and that copy passes the checker again', () => {
    const file = (checkEventsFile(pack()) as { file: EventsFile }).file;
    const events = modEventsOf([file]);
    expect(events.packs).toEqual([{ id: 'my-pack', name: 'My pack' }]);
    expect(events.stories[0]!.id).toBe('mod:my-pack:cake');
    expect(events.dilemmas[0]!.id).toBe('mod:my-pack:tip');
    expect(file.stories[0]!.id).toBe('cake');
    const again = checkModEvents(JSON.parse(JSON.stringify(events)));
    expect(again.ok).toBe(true);
    expect(checkModEvents({ packs: [], stories: [{ ...story, id: 'cake' }], dilemmas: [] }).ok).toBe(false);
    expect(checkModEvents(null).ok).toBe(false);
  });
});
