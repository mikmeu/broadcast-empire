// "Something's come up" (0.26.0, #774): from company level 11, now and then someone asks the player to decide something (the list is
// config/dilemmas.ts, the numbers DILEMMAS in config/balance.ts). The chance is drawn from a hash of the seed and the day, as the staff's
// thoughts are, so the game's main stream does not move and a seeded game is the same with or without them. A dilemma waits in
// `state.dilemma` until it is answered; the answer is in commands/dilemmas.ts, and what a choice does is `applyEffect` here.

import { DAYS_PER_YEAR, DILEMMAS } from '../config/balance';
import { DILEMMAS_LIST, type DilemmaAsker, type DilemmaChoice, type DilemmaEffect, type DilemmaSpec } from '../config/dilemmas';
import { ELECTIONS } from '../config/events';
import { toCalendarDate } from './calendar';
import { startStory } from './breakingNews';
import { PENNY, TABBY, titleOf } from './inbox';
import { lifeRng } from './life';
import { monthsAfter } from './politics';
import { removeEmployee } from './staff';
import { spend } from './economy';
import { addHeadline, type Employee, type GameState, type Id, type Sender } from './state';

/** The dilemma with this id: one of the game's own, or one of the packs the game plays with (0.26.0, #782). */
export const specOf = (state: GameState, id: string): DilemmaSpec | undefined => DILEMMAS_LIST.find((d) => d.id === id) ?? state.modEvents.dilemmas.find((d) => d.id === id);

/** Fills the placeholders of a dilemma's text: the president, the vice-president, who asks, your first channel and the company. */
export function fillDilemma(text: string, state: GameState, person: string | null): string {
  return text
    .replaceAll('{president}', state.politics.president.name)
    .replaceAll('{vicePresident}', state.politics.vicePresident.name)
    .replaceAll('{person}', person ?? 'Someone')
    .replaceAll('{channel}', state.channels[0]?.name ?? state.companyName)
    .replaceAll('{company}', state.companyName);
}

/** The people who fit what a dilemma asks of whoever brings it. */
function candidatesFor(state: GameState, asker: DilemmaAsker): Employee[] {
  if (asker.who === 'staff') return state.employees.filter((e) => e.role === asker.role && (asker.seniority === undefined || e.seniority === asker.seniority));
  if (asker.who === 'host') return state.employees.filter((e) => e.role === 'host' && e.fame >= (asker.minFame ?? 0));
  return [];
}

/** Whether a dilemma may come today: its years and months, whether it has come before and how long ago, and whether there is someone to ask. */
export function mayCome(state: GameState, spec: DilemmaSpec): boolean {
  const { year, month } = toCalendarDate(state.day);
  if ((spec.from !== undefined && year < spec.from) || (spec.to !== undefined && year > spec.to)) return false;
  if (spec.months && (month < spec.months[0] || month > spec.months[1])) return false;
  const last = [...state.dilemmaLog].reverse().find((a) => a.id === spec.id);
  if (last && (spec.again === undefined || state.day - last.day < spec.again * DAYS_PER_YEAR)) return false;
  if (spec.asker.who === 'penny' || spec.asker.who === 'tabby') return true;
  return candidatesFor(state, spec.asker).length > 0;
}

/** Who brings a dilemma today: a person of the staff chosen by the day's hash, or Penny or Uncle Tabby. */
function askerOf(state: GameState, spec: DilemmaSpec): { sender: Sender; personId: Id | null } {
  if (spec.asker.who === 'penny') return { sender: { ...PENNY }, personId: null };
  if (spec.asker.who === 'tabby') return { sender: { ...TABBY }, personId: null };
  const people = candidatesFor(state, spec.asker);
  const person = people[Math.floor(lifeRng(state, spec.id, 'asker').next() * people.length)]!;
  return { sender: { name: person.name, title: titleOf(state, person), kind: 'staff' }, personId: person.id };
}

/** Puts a dilemma to the player: its words filled in, kept in `state.dilemma` until answered. */
export function bringDilemma(draft: GameState, spec: DilemmaSpec): void {
  const { sender, personId } = askerOf(draft, spec);
  const say = (text: string) => fillDilemma(text, draft, personId ? sender.name : null);
  draft.dilemma = {
    id: spec.id,
    day: draft.day,
    sender,
    personId,
    title: say(spec.title),
    text: say(spec.text),
    choices: [{ label: spec.choices[0].label }, { label: spec.choices[1].label }],
  };
}

/** Daily, once the day has turned: drops lifts that ran out and, now and then, brings a dilemma. */
export function checkDilemmas(draft: GameState): void {
  draft.audienceEffects = draft.audienceEffects.filter((e) => draft.day < e.until);
  if (draft.level < DILEMMAS.fromLevel || draft.dilemma) return;
  const log = draft.dilemmaLog;
  if (log.length > 0 && draft.day - log[log.length - 1]!.day < DILEMMAS.gapDays) return;
  if (log.filter((a) => draft.day - a.day < DAYS_PER_YEAR).length >= DILEMMAS.perYear) return;
  if (lifeRng(draft, 'dilemma', 'roll').next() >= DILEMMAS.chance) return;
  const eligible = [...DILEMMAS_LIST, ...draft.modEvents.dilemmas].filter((spec) => mayCome(draft, spec));
  if (eligible.length === 0) return;
  bringDilemma(draft, eligible[Math.floor(lifeRng(draft, 'dilemma', 'pick').next() * eligible.length)]!);
}

// --- Effects ---

/** What the player's channels earned yesterday, or the least a day counts for. */
const dayIncome = (state: GameState) =>
  Math.max(
    DILEMMAS.minDay,
    (state.lastDay?.channels ?? []).filter((c) => c.isPlayer).reduce((sum, c) => sum + c.slots.reduce((s, slot) => s + slot.revenue, 0), 0),
  );

/** The euros a money effect comes to today, whole hundreds. */
export const moneyAmount = (state: GameState, days: number) => Math.round((dayIncome(state) * days) / 100) * 100;

/** Whether a government may fall by a dilemma today: not when one is on its way, or a regular election is within the notice. */
export const mayFall = (state: GameState) => !state.politics.snap && state.politics.nextElection > monthsAfter(state.day, ELECTIONS.noticeMonths + 2);

/** What an effect says it does, in a short line for the button, as it stands today. */
export function effectLine(state: GameState, effect: DilemmaEffect): string {
  const sign = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
  switch (effect.kind) {
    case 'money': {
      const amount = moneyAmount(state, effect.days);
      return `${amount < 0 ? 'Costs' : 'Brings'} €${Math.abs(amount).toLocaleString('en-IE')}`;
    }
    case 'prestige':
      return `${sign(effect.amount)} prestige`;
    case 'morale':
      return `${sign(effect.amount)} morale for ${effect.who === 'all' ? 'everyone' : effect.who === 'hosts' ? 'your hosts' : 'them'}`;
    case 'fame':
      return `${sign(effect.amount)} fame for them`;
    case 'audience': {
      const what = effect.scope === 'all' ? 'Audiences' : effect.scope === 'news' ? 'News audiences' : effect.scope === 'radio' ? 'Radio audiences' : 'TV audiences';
      return `${what} ${sign(effect.percent)}% for ${effect.days} days`;
    }
    case 'story':
      return 'A big story breaks';
    case 'snapElection':
      return mayFall(state) ? 'The government falls and there is a snap election' : 'An election is near already: no snap election';
    case 'freeLicences':
      return `${effect.count} licences at the fixed price cost nothing`;
    case 'fire':
      return 'They leave (a host’s shows stand empty)';
  }
}

/** Why a choice can't be made, or null: the money has to be there. */
export function choiceBlocker(state: GameState, choice: DilemmaChoice): string | null {
  const cost = choice.effects.reduce((sum, e) => sum + (e.kind === 'money' ? Math.min(0, moneyAmount(state, e.days)) : 0), 0);
  return state.money + cost < 0 ? `You can’t pay €${Math.abs(cost).toLocaleString('en-IE')} just now.` : null;
}

/** Does one effect to a draft state. `personId` is the person who asked. */
export function applyEffect(draft: GameState, effect: DilemmaEffect, personId: Id | null, name: string | null): void {
  switch (effect.kind) {
    case 'money': {
      const amount = moneyAmount(draft, effect.days);
      if (amount < 0) spend(draft, -amount, 'events');
      else draft.money += amount;
      return;
    }
    case 'prestige':
      draft.prestige = Math.max(0, draft.prestige + effect.amount);
      return;
    case 'morale':
      for (const e of draft.employees) {
        if (effect.who === 'hosts' ? e.role !== 'host' : effect.who === 'asker' ? e.id !== personId : false) continue;
        e.morale = Math.max(0, Math.min(100, e.morale + effect.amount));
      }
      return;
    case 'fame': {
      const host = draft.employees.find((e) => e.id === personId);
      if (host) host.fame = Math.max(0, Math.min(100, host.fame + effect.amount));
      return;
    }
    case 'audience':
      draft.audienceEffects.push({ scope: effect.scope, factor: 1 + effect.percent / 100, until: draft.day + effect.days });
      return;
    case 'story':
      startStory(draft, { id: 'dilemma', major: effect.major, light: false, genre: effect.genre, headline: fillDilemma(effect.headline, draft, name) });
      return;
    case 'snapElection': {
      if (!mayFall(draft)) return;
      // The government falls on the 1st of next month, as the news announces it (events.ts), and polling day is two months on.
      const p = draft.politics;
      p.snap = true;
      p.nextElection = monthsAfter(draft.day, 1 + ELECTIONS.noticeMonths);
      return;
    }
    case 'freeLicences':
      draft.freeLicences += effect.count;
      return;
    case 'fire':
      if (personId) {
        addHeadline(draft, `${name ?? 'Someone'} leaves ${draft.companyName}.`);
        removeEmployee(draft, personId);
      }
      return;
  }
}
