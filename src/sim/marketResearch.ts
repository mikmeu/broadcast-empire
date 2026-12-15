// Market research (0.25.0, #666). Each researcher works on research points (the default) or on market research. Market research needs a head of R&D
// at work (see automatingManager): without one, everybody makes points. What the researchers do in a week sets how much the weekly report tells
// about the ratings, level by level (MARKET_RESEARCH.levels). Nothing here draws a random number.

import { MARKET_RESEARCH } from '../config/balance';
import { automatingManager, automationWaiting } from './automation';
import { slotFactors } from './broadcast';
import { departmentPower } from './staff';
import type { GenreId } from '../config/genres';
import type { Desks } from './office';
import type { DayResult, Employee, GameState, Id, SlotDetail, SlotResult, WeeklyReport } from './state';

/** Whether a researcher is set to market research. A missing task counts as points. */
export const onMarket = (e: Employee) => e.role === 'researcher' && e.researchTask === 'market';

/** Why market research cannot be done today (no head of R&D at work, with the reason), or null when it can. */
export const marketResearchBlocker = (state: GameState, desked?: Desks): string | null => automationWaiting(state, 'research', desked);

/** Research points a day: everyone's, except the researchers on market research while a head of R&D is at work. */
export function pointsPower(state: GameState, desked: Desks): number {
  const head = automatingManager(state, 'research', desked) !== undefined;
  return departmentPower(state, 'researcher', desked, (e) => !head || !onMarket(e));
}

/** Market research a day: the researchers set to it, while a head of R&D is at work. */
export function marketResearchPower(state: GameState, desked: Desks): number {
  if (!automatingManager(state, 'research', desked)) return 0;
  return departmentPower(state, 'researcher', desked, onMarket);
}

/** How many researchers do market research today. */
export const onMarketCount = (state: GameState, desked: Desks): number => (automatingManager(state, 'research', desked) ? state.employees.filter((e) => onMarket(e) && desked.has(e.id)).length : 0);

/** The level of a week's market research, 0 to MARKET_RESEARCH.levels.length. */
export const researchLevel = (done: number): number => MARKET_RESEARCH.levels.filter((from) => done >= from).length;

const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places;

/** The genre of what aired in a slot: a show's, a library title's, or what a rival's schedule holds there. */
function genreOf(state: GameState, channelId: Id, slot: number, result: SlotResult | undefined): GenreId | undefined {
  if (result?.titleId) return state.library.find((t) => t.id === result.titleId)?.genre;
  if (result?.showId) return state.shows.find((s) => s.id === result.showId)?.genre;
  return state.rivals.flatMap((r) => r.channels).find((c) => c.id === channelId)?.schedule[slot]?.genre;
}

/**
 * Adds what market research found out to a weekly report, as far as `done` (the week's market research) goes. Every channel gets it, rivals' too,
 * except the reasons, which are known for your own channels only. The report says its level; with none done it stays as it is.
 */
export function addMarketDetail(state: GameState, report: WeeklyReport, days: readonly DayResult[], done: number): void {
  const level = researchLevel(done);
  if (level === 0) return;
  report.research = level;
  const previous = state.weeklyReports[state.weeklyReports.length - 1];
  for (const channel of report.channels) {
    const history = days.map((d) => d.channels.find((c) => c.channelId === channel.channelId));
    const latest = history[history.length - 1];
    const before = previous?.channels.find((c) => c.channelId === channel.channelId);
    const why = level >= 3 && channel.isPlayer ? slotFactors(state, channel.channelId) : [];
    channel.slots.forEach((slot, si) => {
      const aired = history.flatMap((c) => (c?.slots[si] ? [c.slots[si]!] : []));
      const audiences: SlotDetail['audiences'] = {};
      for (const s of aired) for (const [id, n] of Object.entries(s.audiences ?? {})) audiences[id as keyof typeof audiences] = (audiences[id as keyof typeof audiences] ?? 0) + n;
      for (const id of Object.keys(audiences) as (keyof typeof audiences)[]) audiences[id] = Math.round(audiences[id]! / days.length);
      const detail: SlotDetail = { quality: round(aired.reduce((sum, s) => sum + s.quality, 0) / days.length, 3), audiences };
      if (level >= 2) {
        const genre = genreOf(state, channel.channelId, si, latest?.slots[si]);
        if (genre) detail.genre = genre;
      }
      const factors = why[si];
      if (factors) {
        detail.why = {
          fit: round(factors.fit),
          freshness: round(factors.freshness),
          reputation: round(factors.reputation),
          promotion: round(factors.promotion),
          rival: factors.rival ? { channel: factors.rival.channel, program: factors.rival.program } : null,
        };
      }
      if (level >= 4) {
        const last = before?.slots[si]?.listeners;
        detail.forecast = Math.max(0, Math.round(last === undefined ? slot.listeners : slot.listeners + MARKET_RESEARCH.trend * (slot.listeners - last)));
      }
      slot.detail = detail;
    });
  }
}
