import { describe, expect, it } from 'vitest';
import { DAYS_PER_YEAR, DILEMMAS } from '../config/balance';
import { DILEMMAS_LIST } from '../config/dilemmas';
import { getGenre } from '../config/genres';
import { answerDilemma, buyLicense, createChannel } from './actions';
import { unlockAll } from './unlocks';
import { toDay } from './calendar';
import { applyEffect, bringDilemma, checkDilemmas, effectLine, mayCome, moneyAmount, specOf } from './dilemmas';
import { eventAppeal, eventContext } from './events';
import { modEventsOf } from '../mods/eventsFile';
import { createInitialState } from './newGame';
import { governmentFalls, monthsAfter, snapElection } from './politics';
import { fromSaveFile, SAVE_VERSION, toSaveFile } from './save';
import { PLAYER, type Employee, type GameState } from './state';
import { advance } from './tick';

const station = (level = 11): GameState => {
  const s = structuredClone(createInitialState(1));
  s.level = level;
  return s;
};

const byId = (id: string) => specOf(station(), id);

const person = (s: GameState, id: string, role: Employee['role'], extra: Partial<Employee> = {}): Employee => {
  const e = { ...structuredClone(s.employees[0]!), id, name: `Name ${id}`, role, ...extra };
  s.employees.push(e);
  return e;
};

/** The days of the first year or more in which a dilemma comes, answering each at once with `choice`. */
function playThrough(start: GameState, years: number, choice: 0 | 1 | 'decline' = 'decline'): { id: string; day: number }[] {
  let s = start;
  const came: { id: string; day: number }[] = [];
  for (let i = 0; i < years * DAYS_PER_YEAR; i++) {
    const draft = structuredClone(s);
    draft.day += 1;
    checkDilemmas(draft);
    s = draft;
    if (s.dilemma) {
      came.push({ id: s.dilemma.id, day: s.day });
      const result = answerDilemma(s, choice);
      if (result.ok) s = result.state;
    }
  }
  return came;
}

describe('Something’s come up (0.26.0, #774)', () => {
  describe('when they come', () => {
    it('never before company level 11', () => {
      expect(playThrough(station(10), 10)).toEqual([]);
    });

    it('come from level 11, in about two a year, never closer than the gap or more than two in a year', () => {
      // With nobody on the staff only Penny and Uncle Tabby ask, and each returns only after years: the list, not the chance, limits them here.
      const s = station();
      for (const [i, role] of (['journalist', 'production', 'host'] as const).entries()) person(s, `x${i}`, role, { seniority: 'senior', fame: 90 });
      const came = playThrough(s, 12);
      expect(came.length).toBeGreaterThan(12);
      for (let i = 1; i < came.length; i++) expect(came[i]!.day - came[i - 1]!.day).toBeGreaterThanOrEqual(DILEMMAS.gapDays);
      for (const one of came) expect(came.filter((c) => c.day >= one.day && c.day < one.day + DAYS_PER_YEAR).length).toBeLessThanOrEqual(DILEMMAS.perYear);
    });

    it('wait for an answer: none comes while one waits', () => {
      const s = station();
      s.dilemma = null;
      let draft = s;
      for (let i = 0; i < 1500 && !draft.dilemma; i++) {
        draft = structuredClone(draft);
        draft.day += 1;
        checkDilemmas(draft);
      }
      expect(draft.dilemma).not.toBeNull();
      const first = draft.dilemma!;
      for (let i = 0; i < 1000; i++) {
        draft = structuredClone(draft);
        draft.day += 1;
        checkDilemmas(draft);
      }
      expect(draft.dilemma).toEqual(first);
    });

    it('draw nothing from the main stream, and come the same for the same seed', () => {
      const s = station();
      const before = s.rngState;
      for (let i = 0; i < 400; i++) {
        s.day += 1;
        checkDilemmas(s);
        s.dilemma = null;
      }
      expect(s.rngState).toBe(before);
      expect(playThrough(station(), 3)).toEqual(playThrough(station(), 3));
    });
  });

  describe('who asks, and years', () => {
    const affair = byId('affair')!;

    it('a dilemma that needs a senior journalist waits for one', () => {
      const s = station();
      expect(mayCome(s, affair)).toBe(false);
      person(s, 'j1', 'journalist', { seniority: 'medior' });
      expect(mayCome(s, affair)).toBe(false);
      person(s, 'j2', 'journalist', { seniority: 'senior' });
      expect(mayCome(s, affair)).toBe(true);
    });

    it('the host who asks must have the fame', () => {
      const s = station();
      const night = byId('nightOut')!;
      person(s, 'h1', 'host', { fame: 30 });
      expect(mayCome(s, night)).toBe(false);
      person(s, 'h2', 'host', { fame: 70 });
      expect(mayCome(s, night)).toBe(true);
      bringDilemma(s, night);
      expect(s.dilemma!.personId).toBe('h2');
      expect(s.dilemma!.sender.kind).toBe('staff');
    });

    it('a dilemma of the summer comes in the summer only', () => {
      const s = station();
      person(s, 'p1', 'production');
      const heat = byId('heatwave')!;
      s.day = toDay(1980, 1, 10);
      expect(mayCome(s, heat)).toBe(false);
      s.day = toDay(1980, 7, 10);
      expect(mayCome(s, heat)).toBe(true);
    });

    it('Penny and Uncle Tabby ask without anyone of the staff', () => {
      const s = station();
      bringDilemma(s, byId('telethon')!);
      expect(s.dilemma!.sender.kind).toBe('penny');
      expect(s.dilemma!.personId).toBeNull();
      bringDilemma(s, byId('frontPage')!);
      expect(s.dilemma!.sender.kind).toBe('tabby');
    });

    it('the words are filled in with the names of the day', () => {
      const s = station();
      person(s, 'j2', 'journalist', { seniority: 'senior' });
      bringDilemma(s, affair);
      expect(s.dilemma!.title).toBe(`${s.politics.president.name} tangled in an affair`);
      expect(s.dilemma!.text).toContain(s.politics.vicePresident.name);
      expect(s.dilemma!.text).toContain('Name j2');
      expect(`${s.dilemma!.title}${s.dilemma!.text}`).not.toMatch(/[{}]/);
    });

    it('one that comes once does not come again; one that returns waits its years', () => {
      const s = station();
      person(s, 'j2', 'journalist', { seniority: 'senior' });
      s.dilemmaLog.push({ id: 'affair', day: s.day, choice: 'decline' }, { id: 'telethon', day: s.day, choice: 'decline' });
      s.day += 40 * DAYS_PER_YEAR;
      expect(mayCome(s, byId('affair')!)).toBe(false);
      expect(mayCome(s, byId('telethon')!)).toBe(true);
      s.day -= 38 * DAYS_PER_YEAR;
      expect(mayCome(s, byId('telethon')!)).toBe(false);
    });

    it('every dilemma in the list has its own id and words that fill in', () => {
      expect(new Set(DILEMMAS_LIST.map((d) => d.id)).size).toBe(DILEMMAS_LIST.length);
      const s = station();
      for (const spec of DILEMMAS_LIST) {
        if (spec.asker.who === 'staff') person(s, `p-${spec.id}`, spec.asker.role, { seniority: spec.asker.seniority });
        if (spec.asker.who === 'host') person(s, `p-${spec.id}`, 'host', { fame: 90 });
        bringDilemma(s, spec);
        expect(s.dilemma!.text).not.toMatch(/[{}]/);
      }
    });

    it('the list holds 25 to 30 events, at least 40% of them repeatable (#776)', () => {
      expect(DILEMMAS_LIST.length).toBeGreaterThanOrEqual(25);
      expect(DILEMMAS_LIST.length).toBeLessThanOrEqual(30);
      expect(DILEMMAS_LIST.filter((d) => d.again !== undefined).length / DILEMMAS_LIST.length).toBeGreaterThanOrEqual(0.4);
    });

    it('months and years run from low to high, within the game (#776)', () => {
      for (const d of DILEMMAS_LIST) {
        if (d.months) {
          expect(d.months[0], d.id).toBeGreaterThanOrEqual(1);
          expect(d.months[1], d.id).toBeLessThanOrEqual(12);
          expect(d.months[0], d.id).toBeLessThanOrEqual(d.months[1]);
        }
        for (const y of [d.from, d.to]) if (y !== undefined) expect(y, d.id).toBeGreaterThanOrEqual(1970);
        for (const y of [d.from, d.to]) if (y !== undefined) expect(y, d.id).toBeLessThanOrEqual(2030);
        if (d.from !== undefined && d.to !== undefined) expect(d.from, d.id).toBeLessThanOrEqual(d.to);
      }
    });

    it('the headline of a story fills in with nothing left over (#776)', () => {
      const s = station();
      for (const d of DILEMMAS_LIST) {
        for (const c of d.choices) {
          for (const e of c.effects) {
            if (e.kind !== 'story') continue;
            const filled = e.headline
              .replace('{president}', s.politics.president.name)
              .replace('{vicePresident}', s.politics.vicePresident.name)
              .replace('{company}', 'Co');
            expect(filled, d.id).not.toMatch(/[{}]/);
          }
        }
      }
    });
  });

  describe('answering', () => {
    const asked = (id: string, extra: (s: GameState) => void = () => {}): GameState => {
      const s = station();
      extra(s);
      bringDilemma(s, specOf(s, id)!);
      return s;
    };

    it('declining does nothing but log the answer', () => {
      const s = asked('telethon');
      const before = { money: s.money, prestige: s.prestige };
      const result = answerDilemma(s, 'decline');
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.state.money).toBe(before.money);
      expect(result.state.prestige).toBe(before.prestige);
      expect(result.state.dilemma).toBeNull();
      expect(result.state.dilemmaLog).toEqual([{ id: 'telethon', day: s.day, choice: 'decline' }]);
    });

    it('there is nothing to answer when nothing waits', () => {
      expect(answerDilemma(station(), 0).ok).toBe(false);
    });

    it('money and prestige', () => {
      const s = asked('telethon');
      s.money = 1_000_000;
      const cost = moneyAmount(s, -2);
      const result = answerDilemma(s, 1);
      expect(result.ok && result.state.money).toBe(1_000_000 + cost);
      expect(result.ok && result.state.prestige).toBe(s.prestige + 5);
      expect(cost).toBeLessThan(0);
    });

    it('a choice you cannot pay for is refused', () => {
      const s = asked('frontPage');
      s.money = 0;
      expect(answerDilemma(s, 0).ok).toBe(false);
      expect(answerDilemma(s, 1).ok).toBe(true);
    });

    it('morale for everyone, and for the hosts', () => {
      const s = asked('heatwave', (x) => person(x, 'p1', 'production', { morale: 50 }));
      for (const e of s.employees) e.morale = 50;
      const result = answerDilemma(s, 1);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.state.employees.every((e) => e.morale === 60)).toBe(true);
    });

    it('stand by a host: their fame drops and the hosts’ morale rises', () => {
      const s = asked('nightOut', (x) => {
        person(x, 'h1', 'host', { fame: 80, morale: 50 });
        person(x, 'h2', 'host', { fame: 20, morale: 50 });
      });
      const asker = s.dilemma!.personId!;
      const result = answerDilemma(s, 0);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.state.employees.find((e) => e.id === asker)!.fame).toBe(70);
      expect(result.state.employees.find((e) => e.id === 'h2')!.morale).toBe(60);
    });

    it('let a host go: they leave and the company gains prestige', () => {
      const s = asked('nightOut', (x) => person(x, 'h1', 'host', { fame: 80 }));
      const result = answerDilemma(s, 1);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.state.employees.some((e) => e.id === 'h1')).toBe(false);
      expect(result.state.prestige).toBe(s.prestige + 5);
    });

    it('a lift on the audience runs its days and no longer, on the player’s channels only', () => {
      const s = asked('frontPage');
      s.money = 1_000_000;
      const result = answerDilemma(s, 0);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const on = result.state;
      const top40 = getGenre('top40');
      expect(eventAppeal(eventContext(on), top40, PLAYER)).toBeCloseTo(1.1);
      expect(eventAppeal(eventContext(on), top40, 'r1')).toBe(1);
      const later = { ...on, day: on.day + 14 };
      expect(eventAppeal(eventContext(later), top40, PLAYER)).toBe(1);
    });

    it('a lift on the news touches the news shows only; a drop on radio, radio only', () => {
      const s = station();
      applyEffect(s, { kind: 'audience', scope: 'news', percent: 25, days: 30 }, null, null);
      applyEffect(s, { kind: 'audience', scope: 'radio', percent: -5, days: 3 }, null, null);
      const context = eventContext(s);
      expect(eventAppeal(context, getGenre('news'), PLAYER)).toBeCloseTo(1.25 * 0.95);
      expect(eventAppeal(context, getGenre('tvNews'), PLAYER)).toBeCloseTo(1.25);
      expect(eventAppeal(context, getGenre('top40'), PLAYER)).toBeCloseTo(0.95);
    });

    it('run the story: a major politics story, a lift on the news and a snap election', () => {
      const s = asked('affair', (x) => person(x, 'j2', 'journalist', { seniority: 'senior' }));
      s.day = toDay(1980, 1, 5);
      s.politics.nextElection = toDay(1983, 6, 1);
      s.politics.snap = false;
      const result = answerDilemma(s, 0);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const next = result.state;
      expect(next.breakingNews.stories.at(-1)).toMatchObject({ major: true, genre: 'politics' });
      expect(next.breakingNews.stories.at(-1)!.headline).toContain(s.politics.vicePresident.name);
      expect(next.audienceEffects).toHaveLength(1);
      expect(next.politics.snap).toBe(true);
      expect(governmentFalls(next.politics)).toBe(toDay(1980, 2, 1));
      expect(next.politics.nextElection).toBe(toDay(1980, 4, 1));
      // The calendar announces the fall on the 1st, as for any snap election.
      const fallen = advance(next, toDay(1980, 2, 2) - next.day);
      expect(snapElection(fallen.politics, fallen.day)).toBe(toDay(1980, 4, 1));
      expect(fallen.headlines.some((h) => h.text.includes('falls'))).toBe(true);
    });

    it('no snap election when an election is near, or one is on its way already', () => {
      const s = station();
      s.day = toDay(1980, 1, 5);
      s.politics.nextElection = toDay(1980, 4, 1);
      s.politics.snap = false;
      applyEffect(s, { kind: 'snapElection' }, null, null);
      expect(s.politics.snap).toBe(false);
      expect(s.politics.nextElection).toBe(toDay(1980, 4, 1));
      expect(effectLine(s, { kind: 'snapElection' })).toContain('no snap election');
      s.politics.nextElection = toDay(1983, 6, 1);
      s.politics.snap = true;
      applyEffect(s, { kind: 'snapElection' }, null, null);
      expect(s.politics.nextElection).toBe(toDay(1983, 6, 1));
      expect(monthsAfter(s.day, 1)).toBe(toDay(1980, 2, 1));
    });

    it('blackmail: the next three licences at the fixed price cost nothing', () => {
      const s = asked('affair', (x) => person(x, 'j2', 'journalist', { seniority: 'senior' }));
      const result = answerDilemma(s, 1);
      expect(result.ok && result.state.freeLicences).toBe(3);
    });

    it('a free licence is bought for nothing and used up', () => {
      const s = station();
      s.money = 5_000_000;
      s.floorsUnlocked = 2;
      const made = createChannel(unlockAll(s), { name: 'Sister', logo: { shape: 'circle', color: '#6631d2', initials: 'SIS' }, medium: 'radio' });
      expect(made.ok).toBe(true);
      if (!made.ok) return;
      const free = { ...made.state, freeLicences: 1 };
      const paid = buyLicense(made.state, made.id!, 'north');
      const gift = buyLicense(free, made.id!, 'north');
      expect(paid.ok && gift.ok).toBe(true);
      if (!paid.ok || !gift.ok) return;
      expect(paid.state.money).toBeLessThan(made.state.money);
      expect(gift.state.money).toBe(made.state.money);
      expect(gift.state.freeLicences).toBe(0);
      expect(gift.state.licenses.find((l) => l.channelId === made.id)!.price).toBeGreaterThan(0);
    });
  });

  describe('event packs (#782)', () => {
    const pack = modEventsOf([
      {
        format: 1,
        id: 'extra',
        name: 'Extra',
        stories: [],
        dilemmas: [
          {
            id: 'gift',
            title: 'A gift for {company}',
            text: 'Penny has a tip.',
            asker: { who: 'penny' },
            choices: [
              { label: 'Take it', result: 'You took it.', effects: [{ kind: 'prestige', amount: 7 }] },
              { label: 'Leave it', result: 'You left it.', effects: [] },
            ],
            decline: 'Not now.',
          },
        ],
      },
    ]);

    it('a dilemma of a pack is found by its id, and the same id is not the game’s own', () => {
      const s = station();
      s.modEvents = pack;
      expect(specOf(s, 'mod:extra:gift')!.title).toBe('A gift for {company}');
      expect(specOf(station(), 'mod:extra:gift')).toBeUndefined();
      expect(DILEMMAS_LIST.some((d) => d.id.startsWith('mod:'))).toBe(false);
    });

    it('can come, and answered it does what its effects say', () => {
      const s = station();
      s.modEvents = pack;
      const came = new Set<string>();
      for (let year = 0; year < 40 && !came.has('mod:extra:gift'); year++) {
        const draft = structuredClone(s);
        draft.day += year * 400;
        for (let i = 0; i < 300; i++) {
          draft.day += 1;
          draft.dilemma = null;
          draft.dilemmaLog = [];
          checkDilemmas(draft);
          const waiting = draft.dilemma as GameState['dilemma'];
          if (waiting) came.add(waiting.id);
        }
      }
      expect(came.has('mod:extra:gift')).toBe(true);
      bringDilemma(s, specOf(s, 'mod:extra:gift')!);
      const result = answerDilemma(s, 0);
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.state.prestige).toBe(s.prestige + 7);
    });

    it('with no packs, the same dilemmas come on the same days', () => {
      const plain = playThrough(station(), 4);
      const empty = station();
      empty.modEvents = modEventsOf([]);
      expect(playThrough(empty, 4)).toEqual(plain);
    });

    it('a pending dilemma of a pack still works after the pack is gone from the game’s list of packs', () => {
      const s = station();
      s.modEvents = pack;
      bringDilemma(s, specOf(s, 'mod:extra:gift')!);
      const loaded = fromSaveFile(toSaveFile(s, 1)).state;
      const result = answerDilemma(loaded, 0);
      expect(result.ok).toBe(true);
    });
  });

  describe('the save', () => {
    it('a game that waits for an answer loads asking the same question', () => {
      const s = station();
      bringDilemma(s, byId('telethon')!);
      s.audienceEffects.push({ scope: 'all', factor: 1.1, until: s.day + 5 });
      s.freeLicences = 2;
      const loaded = fromSaveFile(toSaveFile(s, 1));
      expect(loaded.version).toBe(SAVE_VERSION);
      expect(loaded.state.dilemma).toEqual(s.dilemma);
      expect(loaded.state.audienceEffects).toEqual(s.audienceEffects);
      expect(loaded.state.freeLicences).toBe(2);
    });
  });
});
