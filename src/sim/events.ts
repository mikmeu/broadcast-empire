// History (prompt.md section 11): World Cups and Olympics with auctioned TV
// rights, election campaigns and recessions. Sport and recessions fall in fixed
// years (config/events.ts), so they follow from the date; elections follow from
// the politics in the state (politics.ts), because the government can fall. The
// state also holds the rights auctions, who won them, and the headlines.

import { ADS, AUCTION, BREAKING, EVENTS, START_YEAR } from '../config/balance';
import { RECESSIONS, SPORTS_EVENTS, type SportsEventKind } from '../config/events';
import { hasSwappableSegments, type Genre, type StoryGenre } from '../config/genres';
import { TECHS } from '../config/tech';
import { COUNTRY } from '../config/world';
import { AD_LAW_DAY, AD_LAW_NEWS_DAY } from './adMinutes';
import { formatDate, toCalendarDate, toDay } from './calendar';
import { spend } from './economy';
import { campaignStart, governmentFalls, holdElection } from './politics';
import { chargeRival, growthLimit, pushed } from './rivalMoney';
import type { Rng } from './rng';
import { isNewsGenre, leadStory, runBreakingNews, startStory, storyLift, storyReaches } from './breakingNews';
import { SPORTS_DRAMAS } from '../config/breakingNews';
import { PLAYER, addHeadline, addMessage, newId, type AudienceEffect, type BreakingStory, type GameState, type Id, type Rival, type Show } from './state';

const formatEuro = (n: number) => `€${Math.round(n).toLocaleString('en-IE')}`;

// --- The calendar ---

export interface SportsEvent {
  /** e.g. "worldCup-1974" */
  id: string;
  kind: SportsEventKind;
  /** e.g. "World Cup 1974" */
  name: string;
  startDay: number;
  /** First day after the event. */
  endDay: number;
}

/** The World Cup or Olympics held in a year, if any. */
export function sportsEventIn(year: number): SportsEvent | null {
  for (const kind of Object.keys(SPORTS_EVENTS) as SportsEventKind[]) {
    const spec = SPORTS_EVENTS[kind];
    if (year < spec.firstYear || (year - spec.firstYear) % spec.every !== 0) continue;
    const startDay = toDay(year, spec.month, spec.dayOfMonth);
    return { id: `${kind}-${year}`, kind, name: `${spec.name} ${year}`, startDay, endDay: startDay + spec.days };
  }
  return null;
}

/** The sports event going on today, if any. */
export function sportsEventOn(day: number): SportsEvent | null {
  const event = sportsEventIn(toCalendarDate(day).year);
  return event && day >= event.startDay && day < event.endDay ? event : null;
}

/** The next sports event that hasn't finished yet. */
export function nextSportsEvent(day: number): SportsEvent {
  for (let year = toCalendarDate(day).year; ; year++) {
    const event = sportsEventIn(year);
    if (event && event.endDay > day) return event;
  }
}

/** True during an election campaign: the month before polling day. */
export function electionOn(state: GameState): boolean {
  return state.day >= campaignStart(state.politics) && state.day < state.politics.nextElection;
}

export const recessionIn = (year: number) => RECESSIONS.find((r) => r.year === year);

/** Multiplies every ad rate: lower during a recession. */
export const adRateFactor = (day: number) => (recessionIn(toCalendarDate(day).year) ? EVENTS.recessionAdRate : 1);

// --- Effects on appeal ---

export const eventRightsHolder = (state: GameState, event: SportsEvent) => state.eventRights.find((r) => r.eventId === event.id)?.holderId;

/** The sports event on today whose TV rights the player holds, if any. */
export function playerEvent(state: GameState): SportsEvent | null {
  const event = sportsEventOn(state.day);
  return event && eventRightsHolder(state, event) === PLAYER ? event : null;
}

/** What is going on today, worked out once per broadcast day. */
export interface EventContext {
  election: boolean;
  sports: SportsEvent | null;
  /** Who may show the sports event on TV. */
  holderId: Id | undefined;
  /** The breaking story that counts today (0.20.0): news shows draw more while it runs. */
  breaking: BreakingStory | null;
  /** The day it is for (0.25.0, #620): a story lifts the news shows of a channel only from the day it ran it. */
  day: number;
  /** The lifts and drops a dilemma put on the player's channels that run today (0.26.0, #774). Missing: none. */
  lifts?: AudienceEffect[];
}

export function eventContext(state: GameState): EventContext {
  const sports = sportsEventOn(state.day);
  const lifts = state.audienceEffects.filter((e) => state.day < e.until);
  return { election: electionOn(state), sports, holderId: sports ? eventRightsHolder(state, sports) : undefined, breaking: leadStory(state), day: state.day, ...(lifts.length > 0 && { lifts }) };
}

/** Whether a dilemma's lift reaches a show of this genre. */
const liftReaches = (scope: AudienceEffect['scope'], genre: Genre) => scope === 'all' || scope === genre.medium || (scope === 'news' && isNewsGenre(genre));

/**
 * Appeal multiplier from today's events for a show of this genre: news during
 * an election campaign; sports during a World Cup or Olympics, on radio for
 * everyone and on TV only for the holder of the event's rights.
 * A news or talk show with segments (0.25.0, #717) gains from an election only with a politics segment, and from a sports event
 * only with a sports segment (the full lift, and on TV only with the rights too).
 */
export function eventAppeal(context: EventContext, genre: Genre, ownerId: Id, segments?: Show['segments']): number {
  let multiplier = 1;
  const swappable = segments !== undefined && hasSwappableSegments(genre.id);
  const covers = (story: StoryGenre) => !swappable || (segments ?? []).some((s) => s.genre === story);
  const hasRights = genre.medium === 'radio' || context.holderId === ownerId;
  if (context.election && (isNewsGenre(genre) || swappable) && covers('politics')) multiplier *= EVENTS.electionNewsAppeal;
  if (context.breaking && isNewsGenre(genre) && storyReaches(context.breaking, ownerId, context.day)) multiplier *= storyLift(context.breaking);
  if (context.sports && hasRights && (genre.group === 'Sports' || (swappable && covers('sports')))) multiplier *= EVENTS.sportsAppeal;
  if (ownerId === PLAYER) for (const lift of context.lifts ?? []) if (liftReaches(lift.scope, genre)) multiplier *= lift.factor;
  return multiplier;
}

// --- Rights auctions ---

export function rightsReserve(kind: SportsEventKind, year: number): number {
  return Math.round((EVENTS.reserve[kind] * (1 + EVENTS.reserveGrowth) ** (year - START_YEAR)) / 1000) * 1000;
}

const tvRivals = (state: GameState): Rival[] => state.rivals.filter((r) => r.channels.some((c) => c.medium === 'tv'));

function openAuction(draft: GameState, event: SportsEvent): void {
  const reserve = rightsReserve(event.kind, toCalendarDate(event.startDay).year);
  const endsOn = draft.day + AUCTION.days;
  draft.rightsAuctions.push({ id: newId(draft, 'ra'), eventId: event.id, name: event.name, reserve, endsOn, interested: tvRivals(draft).length, bid: null });
  addHeadline(draft, `The TV rights to the ${event.name} go to auction.`);
  const how = draft.channels.some((c) => c.medium === 'tv')
    ? 'bid on the Content screen.'
    : 'only a TV channel can bid. On radio, sports shows draw the bigger crowd without any rights.';
  addMessage(draft, 'info', `The TV rights to the ${event.name} are up for auction until ${formatDate(endsOn)}. Reserve ${formatEuro(reserve)}; ${how}`, undefined, undefined, 'channel', undefined, true);
}

function closeAuctions(draft: GameState, rng: Rng): void {
  for (const auction of draft.rightsAuctions.filter((a) => a.endsOn <= draft.day)) {
    draft.rightsAuctions = draft.rightsAuctions.filter((a) => a !== auction);
    const what = `TV rights to the ${auction.name}`;
    const { min, max } = EVENTS.aggression;
    const topRival = tvRivals(draft)
      .filter(() => rng.next() < EVENTS.rivalInterest)
      .map((rival) => {
        const aggression = min + rng.next() * (max - min);
        // Rivalry pushes the bid up and its money caps it (#414); a bid under the reserve is dropped.
        const wanted = Math.round((auction.reserve * (1 + pushed(rival, aggression))) / 1000) * 1000;
        return { rival, amount: Math.min(wanted, Math.floor(growthLimit(rival) / 1000) * 1000) };
      })
      .filter((b) => b.amount >= auction.reserve)
      .sort((a, b) => b.amount - a.amount)[0];

    let playerBid = auction.bid ?? 0;
    if (playerBid > draft.money) {
      addMessage(draft, 'danger', `Your bid for the ${what} was void: you couldn’t pay ${formatEuro(playerBid)}.`, undefined, undefined, 'channel');
      playerBid = 0;
    }

    if (playerBid > 0 && playerBid > (topRival?.amount ?? 0)) {
      spend(draft, playerBid, 'content');
      draft.eventRights.push({ eventId: auction.eventId, holderId: PLAYER });
      const runnerUp = topRival ? ` The highest rival bid was ${formatEuro(topRival.amount)}.` : ' No rival bid.';
      addHeadline(draft, `The ${auction.name} will be shown on your channels.`);
      addMessage(draft, 'good', `You won the ${what} for ${formatEuro(playerBid)}.${runnerUp} Schedule a TV sports show to make the most of it.`, undefined, undefined, 'channel', undefined, true);
    } else if (topRival) {
      draft.eventRights.push({ eventId: auction.eventId, holderId: topRival.rival.id });
      chargeRival(topRival.rival, topRival.amount);
      const yours = playerBid > 0 ? ` Your bid was ${formatEuro(playerBid)}.` : '';
      addHeadline(draft, `${topRival.rival.name} wins the TV rights to the ${auction.name}.`);
      addMessage(draft, playerBid > 0 ? 'warning' : 'info', `${topRival.rival.name} won the ${what} with ${formatEuro(topRival.amount)}.${yours}`, undefined, undefined, 'channel');
    } else {
      addHeadline(draft, `Nobody bids for the TV rights to the ${auction.name}.`);
    }
  }
}

// --- Elections ---

/**
 * Polling day, the fall of a government, the start of a campaign: all on the
 * 1st of a month, unless the `year` cheat moved polling day off it.
 */
function runElections(draft: GameState): void {
  const p = draft.politics;
  if (draft.day >= p.nextElection) {
    const outcome = holdElection(draft);
    const { president, vicePresident } = p;
    const vp = `with ${vicePresident.name} as vice-president`;
    const text =
      outcome === 'reelected'
        ? `Election day: ${president.name} wins a ${ordinal(president.terms)} term, ${vp}.`
        : outcome === 'vicePresident'
          ? `Election day: vice-president ${president.name} wins and becomes president, ${vp}.`
          : `Election day: ${president.name} wins, ${vp}.`;
    addHeadline(draft, text, true);
    startStory(draft, { id: 'polling', major: false, light: false, genre: 'politics', headline: text }, { headline: false });
  }
  if (draft.day === governmentFalls(p)) {
    const on = formatDate(p.nextElection);
    const text = `The government of ${p.president.name} falls: a snap election is called for ${on.slice(4)}.`;
    addHeadline(draft, text, true);
    startStory(draft, { id: 'snap', major: true, light: false, genre: 'politics', headline: text }, { headline: false, message: false });
    addMessage(draft, 'info', `The government has fallen: there is a snap election on ${on}. News shows draw bigger audiences in the month before it.`, 'event', undefined, undefined, 'events');
  }
  if (draft.day === campaignStart(p)) {
    addHeadline(draft, `The election campaign is under way: ${COUNTRY} is glued to the news.`);
    addMessage(draft, 'info', 'An election campaign has begun: news shows draw bigger audiences this month.', 'event', undefined, undefined, 'events');
  }
}

// --- The ad law of 1972 (0.21.0, #358) ---

/**
 * The limit on ad minutes falls on a date, so nothing is saved for it (see `adLimit` in sim/adMinutes.ts): a month
 * before, the news and a message from the authority; on the day, a warning that names the channels still over it.
 */
function runAdLaw(draft: GameState): void {
  if (draft.day === AD_LAW_NEWS_DAY) {
    addHeadline(draft, `Parliament shortens the ad breaks: no more than ${ADS.lawLimit} minutes an hour from the new year.`);
    addMessage(draft, 'info', `Parliament has passed a change to the law of 1970: from ${formatDate(AD_LAW_DAY)} a channel may sell no more than ${ADS.lawLimit} minutes of ads an hour, down from ${ADS.limit}. The authority will fine channels it catches over the limit. The dial is on each channel’s page.`, undefined, 'licenses', 'legal', 'events', true);
  }
  if (draft.day === AD_LAW_DAY) {
    const over = draft.channels.filter((c) => c.adMinutes > ADS.lawLimit);
    if (over.length === 0) return;
    addMessage(draft, 'warning', `The shorter limit on ad breaks is in force: ${ADS.lawLimit} minutes an hour. ${over.map((c) => c.name).join(', ')} still run${over.length === 1 ? 's' : ''} longer. Each day it does, viewers may complain, and a fine goes on the license’s record.`, undefined, 'licenses', 'legal');
  }
}

const ordinal = (n: number) => ['first', 'second', 'third', 'fourth'][n - 1] ?? `${n}th`;

// --- One day of history ---

/** Daily, on the new day: open and close rights auctions and report what is happening in the world. */
export function runEvents(draft: GameState, rng: Rng): void {
  const { day } = draft;
  const { year, month, dayOfMonth } = toCalendarDate(day);
  closeAuctions(draft, rng);

  const next = nextSportsEvent(day);
  if (next.startDay - EVENTS.auctionLeadDays === day) openAuction(draft, next);
  if (next.startDay === day) {
    const holder = eventRightsHolder(draft, next);
    const where = holder === PLAYER ? ' Your channels have the TV rights.' : '';
    addHeadline(draft, `The ${next.name} begins: ${COUNTRY} tunes in to sport.`);
    addMessage(draft, 'info', `The ${next.name} has begun: sports shows draw bigger audiences until ${formatDate(next.endDay - 1)}.${where}`, 'event', undefined, undefined, 'events');
  }
  const ended = sportsEventIn(year);
  if (ended?.endDay === day) {
    addHeadline(draft, `The ${ended.name} is over.`);
    draft.eventRights = draft.eventRights.filter((r) => r.eventId !== ended.id);
  }

  runElections(draft);
  runAdLaw(draft);
  // One drama in each World Cup and Olympics, a week or so in.
  const playing = sportsEventOn(day);
  if (playing && day === playing.startDay + BREAKING.sportsDramaDay) {
    startStory(draft, { id: 'sports', major: false, light: true, genre: 'sports', headline: SPORTS_DRAMAS[playing.kind] });
  }
  runBreakingNews(draft);
  if (dayOfMonth !== 1) return;
  // A recession is not known years ahead (the wiki only lists those that have happened), but the economists see it a month before.
  if (month === 12 && recessionIn(year + 1) && !recessionIn(year)) {
    const cut = Math.round((1 - EVENTS.recessionAdRate) * 100);
    addHeadline(draft, 'Economists warn of a recession next year: advertisers are drawing up smaller budgets.');
    addMessage(draft, 'warning', `Economists expect a recession from January: ad rates would be ${cut}% lower all next year.`, 'event', undefined, undefined, 'events');
  }
  if (month !== 1) return;

  const recession = recessionIn(year);
  if (recession && !recessionIn(year - 1)) {
    const cut = Math.round((1 - EVENTS.recessionAdRate) * 100);
    addHeadline(draft, `${recession.name} hits the economy: advertisers cut their budgets.`);
    addMessage(draft, 'warning', `${recession.name} has begun: ad rates are ${cut}% lower this year.`, 'event', undefined, undefined, 'events');
  }
  if (!recession && recessionIn(year - 1)) {
    addHeadline(draft, 'The economy recovers: advertisers are spending again.');
    addMessage(draft, 'good', 'The recession is over: ad rates are back to normal.', 'event', undefined, undefined, 'events');
  }
  const arrivals = TECHS.filter((t) => t.year === year).map((t) => t.name);
  if (arrivals.length > 0) addHeadline(draft, `New in ${year}: ${arrivals.join(' and ')}. Broadcasters across ${COUNTRY} are adopting it.`);
}
