// Planning and holding the player's own events (0.24.0, #535), as theme weeks are in themeWeekBooking.ts: the player pays when the event is
// planned, and the rewards come on its day, when the channel, the hall and the host are looked at again. The rules are in ownEvents.ts.

import { OWN_EVENTS, OWN_EVENT_LIMITS } from '../config/balance';
import { formatDate, toCalendarDate } from './calendar';
import { channelRegions } from './broadcast';
import { spend } from './economy';
import { shops } from './merchandise';
import { freshWork } from './boredom';
import { freeMarketers } from './marketing';
import type { Desks } from './office';
import { TEAM_PLACES, broadcastStopper, emptyPlaces, eventHostFor, eventStopper, eventTeam, isOutside, teamDue, teamShare } from './ownEvents';
import { GRADE_NAMES, rewardShare, reviewGrade, reviewOf, reviewText, shortLine } from './eventReview';
import { isUnlocked } from './unlocks';
import { addHeadline, addMessage, type GameState, type Id, type OwnEvent } from './state';

/** Puts the team of a planned event together from the free marketers with a desk, for the places that are empty (#568). Says who joined. */
export function staffEvent(draft: GameState, event: OwnEvent, desked: Desks): void {
  if (!event.team || emptyPlaces(event).length === 0) return;
  // A stand-in is not someone chosen for another event whose last weeks start by this one's day (#793).
  const { team } = eventTeam(freeMarketers(draft, desked, undefined, event.day), event.team);
  const joined = TEAM_PLACES.filter((p) => !event.team![p] && team[p]);
  if (joined.length === 0) return;
  event.team = team;
  const people = joined.map((p) => draft.employees.find((e) => e.id === team[p])!);
  freshWork(draft, people.map((e) => e.id));
  addMessage(draft, 'info', `${joined.map((p, i) => `${people[i]!.name} (${p})`).join(', ')} ${joined.length === 1 ? 'joins' : 'join'} the team of “${event.name}”. They run no campaign or account until ${formatDate(event.day)}.`, undefined, undefined, 'marketing');
}

/** Daily, before the campaigns: events in their last weeks get their team, and a stand-in for whoever left (#568). `day` is the day that begins. */
export function staffEvents(draft: GameState, desked: Desks, day: number = draft.day): void {
  for (const event of draft.ownEvents) {
    if (event.status !== 'planned' || !teamDue(event, day)) continue;
    // The people you chose start on the event on the first day of its last weeks (#793); the others are told when they join.
    if (event.day - day === OWN_EVENT_LIMITS.teamDays) freshWork(draft, Object.values(event.team!).filter((id): id is Id => !!id));
    staffEvent(draft, event, desked);
  }
}

/** Gives back what was paid for an event, whole, and takes it off the list of the planned. A mail says why. */
export function callOffEvent(draft: GameState, event: OwnEvent, reason: string): void {
  spend(draft, -event.cost.total, 'events');
  event.status = 'calledOff';
  event.result = reason;
  addMessage(draft, 'warning', `“${event.name}” on ${formatDate(event.day)} is called off: ${reason} What you paid, €${event.cost.total.toLocaleString('en-IE')}, is back in the bank.`, undefined, undefined, 'marketing');
}

/** Takes a second channel off a planned event, as it is closed: the event stays, and the fee comes back. */
export function dropBroadcast(draft: GameState, event: OwnEvent, reason: string): void {
  spend(draft, -event.cost.broadcast, 'events');
  addMessage(draft, 'warning', `“${event.name}” on ${formatDate(event.day)} will not be broadcast on ${event.broadcastName}: ${reason} The fee, €${event.cost.broadcast.toLocaleString('en-IE')}, is back in the bank.`, undefined, undefined, 'marketing');
  event.cost = { ...event.cost, total: event.cost.total - event.cost.broadcast, broadcast: 0 };
  event.broadcastOn = null;
}

/** The rewards of an event that goes ahead on its day: reputation, the host's fame and prestige. */
function holdEvent(draft: GameState, event: OwnEvent): void {
  // The second channel can't carry it (closed or off the air): it goes on without it, and the fee comes back.
  const dropped = broadcastStopper(draft, event);
  let noSecond = '';
  if (dropped) {
    spend(draft, -event.cost.broadcast, 'events');
    event.cost = { ...event.cost, total: event.cost.total - event.cost.broadcast, broadcast: 0 };
    noSecond = ` It was not broadcast: ${event.broadcastName} ${dropped}. That fee is back in the bank.`;
    event.broadcastOn = null;
  }
  const second = draft.channels.find((c) => c.id === event.broadcastOn);
  const channel = draft.channels.find((c) => c.id === event.channelId)!;
  const spec = OWN_EVENTS[event.kind];
  const now = channelRegions(draft, channel.id);
  const regions = event.regions.filter((r) => now.includes(r));
  // In your own hall the rewards follow the review: what the hall has of bars, food stalls and toilets against its seats (#538). Outside there is none.
  const hall = isOutside(event.venue) ? undefined : draft.rooms.find((r) => r.roomId === event.venue);
  const review = hall ? reviewOf(draft, hall) : null;
  const grade = review ? reviewGrade(review) : null;
  const reviewShare = review ? rewardShare(review.score) : 1;
  // A better team makes a better event (#568): the average skill of the three scales what the review leaves.
  const crew = teamShare(draft, event);
  const share = reviewShare * crew;
  event.review = review;
  for (const regionId of regions) {
    channel.reputation[regionId] = Math.min(OWN_EVENT_LIMITS.maxReputation, (channel.reputation[regionId] ?? 0) + spec.reputation * share);
  }
  const host = eventHostFor(draft, event);
  let noHost = '';
  if (host) {
    host.fame = Math.min(100, host.fame + spec.fame * share);
  } else if (event.hostId !== null) {
    // The host left, is away or lost the show: it goes on without one, and the fee comes back.
    spend(draft, -event.cost.host, 'events');
    event.cost = { ...event.cost, total: event.cost.total - event.cost.host, host: 0 };
    noHost = ' Your host could not come, so it went ahead without one and the host’s fee is back in the bank.';
  }
  const fullPrestige = spec.prestigePerRegion * regions.length;
  const prestige = !review && !event.team ? fullPrestige : fullPrestige <= 0 ? 0 : Math.max(1, Math.round(fullPrestige * share));
  draft.prestige += prestige;
  event.status = 'held';
  draft.record.eventsHeld += 1;
  event.result = `${review ? `${GRADE_NAMES[grade!]}. ` : ''}Reputation up${host ? `, ${host.name} more famous` : ''}, ${prestige} prestige${second ? `. Broadcast on ${second.name}` : ''}${dropped ? `. Not broadcast on ${event.broadcastName}, which ${dropped}` : ''}.`;
  addHeadline(draft, `${channel.name} holds “${event.name}”, a ${spec.name.toLowerCase()} at ${event.venueName}${host ? `, presented by ${host.name}` : ''}${second ? `, broadcast on ${second.name}` : ''}.`);
  const shopBusy = !isOutside(event.venue) && isUnlocked(draft, 'merchandise') && shops(draft).length > 0 ? ' The gift shop is busier today and tomorrow.' : '';
  const verdict = grade === 'good' || !grade ? 'was a success' : grade === 'mixed' ? 'went ahead to a mixed review' : 'got a poor review';
  const press = review ? ` ${reviewText(review)}${grade === 'good' ? '' : ` The rewards came to ${Math.round(reviewShare * 100)}% of the full ones.`}` : '';
  const crewText = event.team ? ` Your team’s skill put the rewards at ${Math.round(crew * 100)}% of the standard.` : '';
  addMessage(draft, grade === 'poor' ? 'warning' : 'good', `“${event.name}” at ${event.venueName} ${verdict}: ${channel.name}’s reputation is up${host ? `, ${host.name} is more famous` : ''}, and you earned ${prestige} prestige.${press}${crewText}${second ? ` ${second.name} broadcast it, and its evening show draws more today.` : ''}${noSecond}${noHost}${shopBusy}`, undefined, undefined, 'marketing');
}

/** Daily, on the new day: holds the events of today (or calls them off), warns a week ahead of what would stop one, and drops the old ones. */
export function runOwnEvents(draft: GameState): void {
  for (const event of draft.ownEvents) {
    if (event.status !== 'planned') continue;
    if (event.day <= draft.day) {
      const stopper = eventStopper(draft, event);
      if (stopper) callOffEvent(draft, event, stopper);
      else holdEvent(draft, event);
    } else if (event.day === draft.day + OWN_EVENT_LIMITS.warnDays) {
      const stopper = eventStopper(draft, event, true);
      // A mail of its own, so that a missing host or a stopper doesn't hide it: what the hall is short of for its audience. A shortage never calls an event off.
      const hall = isOutside(event.venue) ? undefined : draft.rooms.find((r) => r.roomId === event.venue);
      const lacking = hall ? shortLine(reviewOf(draft, hall).needs) : '';
      if (lacking) addMessage(draft, 'warning', `“${event.name}” is a week away (${formatDate(event.day)}), and ${hall!.name} is short of ${lacking} for its audience. The review will be worse, and the event will bring less reputation, fame and prestige. It still goes ahead.`, undefined, undefined, 'marketing');
      const secondStopper = broadcastStopper(draft, event);
      if (stopper) addMessage(draft, 'warning', `“${event.name}” is a week away (${formatDate(event.day)}), but ${stopper.charAt(0).toLowerCase()}${stopper.slice(1)} Put it right in time, or the event is called off and refunded.`, undefined, undefined, 'marketing');
      else if (secondStopper) addMessage(draft, 'warning', `“${event.name}” is a week away (${formatDate(event.day)}), but ${event.broadcastName} ${secondStopper}. Put it right in time, or the event goes ahead without the broadcast and the fee is refunded.`, undefined, undefined, 'marketing');
      else if (event.hostId !== null && !eventHostFor(draft, event)) addMessage(draft, 'warning', `“${event.name}” is a week away (${formatDate(event.day)}), but its host can’t come now. It will go ahead without a host, and the host’s fee is refunded.`, undefined, undefined, 'marketing');
    }
  }
  const oldest = toCalendarDate(draft.day).year - OWN_EVENT_LIMITS.keepYears;
  draft.ownEvents = draft.ownEvents.filter((e) => e.status === 'planned' || toCalendarDate(e.day).year >= oldest);
}
