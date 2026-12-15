// Lawsuits (0.19.0): a talk show, a talk radio show or the news can be sued for libel, a reality show for an
// injury. A case is heard 60 days after it is filed; until then the company can settle. Lawyers at a desk
// make a loss less likely and a settlement cheaper; a psychologist makes an injury case less likely (0.22.0). See LEGAL in balance.ts.
// The source of a case is a field of its own, so that music copyright and the regulator's fines can add theirs.

import { HOST_CONTRACTS, JOURNALISTS, LEGAL, PSYCHOLOGY, START_YEAR } from '../config/balance';
import { unsafeHost } from './conduct';
import { breakFine, showsLeft } from './hostContracts';
import { lifeRng } from './life';
import { chargeRival } from './rivalMoney';
import { lawsuitSource } from '../config/genres';
import type { RegionId } from '../config/world';
import { formatDate, toCalendarDate } from './calendar';
import { spend } from './economy';
import { channelRegions } from './broadcast';
import type { From } from './inbox';
import type { Desks } from './office';
import { Rng } from './rng';
import { helperRate } from './upkeep';
import { addMessage, newId, type ContractClaim, type Employee, type GameState, type Id, type Lawsuit, type LawsuitSource, type Rival, type Show } from './state';

const formatEuro = (n: number) => `€${Math.round(n).toLocaleString('en-IE')}`;

/** How a source reads in an e-mail. */
export const SOURCE_NAMES: Record<LawsuitSource, string> = { libel: 'libel', injury: 'an injury', contract: 'breach of contract' };

/** The lawyers at a desk, the most productive first; no more than LEGAL.lawyers of them count. */
function workingLawyers(state: GameState, desked: Desks): Employee[] {
  return state.employees
    .filter((e) => e.role === 'lawyer' && desked.has(e.id))
    .sort((a, b) => helperRate(state, b, desked) - helperRate(state, a, desked))
    .slice(0, LEGAL.lawyers);
}

/** Whether a lawyer is at a desk today. */
export const hasLawyer = (state: GameState, desked: Desks) => state.employees.some((e) => e.role === 'lawyer' && desked.has(e.id));

/** What the lawyers at a desk take off a chance of losing today: LEGAL.lawyerCut for each (a weak or unhappy one cuts less). */
export const lawyerCut = (state: GameState, desked: Desks) => workingLawyers(state, desked).reduce((sum, e) => sum + LEGAL.lawyerCut * helperRate(state, e, desked), 0);

/** The chance of losing a case in court today: LEGAL.loss, less what the lawyers cut. */
export function lossChance(state: GameState, desked: Desks): number {
  return Math.max(LEGAL.minLoss, LEGAL.loss - lawyerCut(state, desked));
}

/** What it costs to settle a case today: LEGAL.settle.alone of the claim, LEGAL.settle.lawyer with a lawyer at a desk. */
export function settlement(state: GameState, desked: Desks, lawsuit: Lawsuit): number {
  return Math.round(lawsuit.claim * (hasLawyer(state, desked) ? LEGAL.settle.lawyer : LEGAL.settle.alone));
}

/** What a lost case costs: the claim and the legal costs on top. */
export const lostCost = (lawsuit: Lawsuit) => Math.round(lawsuit.claim * (1 + LEGAL.costs));
/** What a won case costs: the legal costs. */
export const wonCost = (lawsuit: Lawsuit) => Math.round(lawsuit.claim * LEGAL.costs);

/** The claim for a show's channel in a year: for every region it reaches, in 1970 money, rising a year at a time. */
export function claimFor(source: Exclude<LawsuitSource, 'contract'>,regions: number, year: number): number {
  return Math.round((LEGAL.perRegion[source] * Math.max(1, regions) * (1 + LEGAL.growth) ** (year - START_YEAR)) / 1000) * 1000;
}

/** What the best psychologist at a desk takes off the chance of an injury case: PSYCHOLOGY.injuryCut (less for a weak or unhappy one). Only one counts. */
export function psychologistCut(state: GameState, desked: Desks): number {
  const rates = state.employees.filter((e) => e.role === 'psychologist' && desked.has(e.id)).map((e) => helperRate(state, e, desked));
  return PSYCHOLOGY.injuryCut * Math.max(0, ...rates);
}

/**
 * The chance a show is sued in a month: its source's chance, times its tone. 0 for a genre that can't be sued.
 * With the state and the desks: less for an injury with a psychologist at a desk (0.22.0), and more for the show of a host who is unsafe to work with.
 */
export function suedChance(show: Pick<Show, 'genre' | 'tone'> & { hostId?: Id | null; staffIds?: readonly Id[] }, state?: GameState, desked?: Desks): number {
  const source = lawsuitSource(show.genre);
  if (!source) return 0;
  let chance = LEGAL.chance[source] * LEGAL.tone[show.tone];
  if (state) {
    if (source === 'injury' && desked) chance *= Math.max(0, 1 - psychologistCut(state, desked));
    // Reality TV has no host, so this is for the talk and news shows of the host who is unsafe to work with.
    const unsafe = unsafeHost(state);
    if (unsafe && show.hostId === unsafe.id) chance *= PSYCHOLOGY.suedFactor;
    // A junior journalist on a talk show runs entertainment stories that can end in libel (0.25.0, #700).
    if (show.genre === 'talk' || show.genre === 'talkShow') {
      const junior = state.employees.some((e) => e.role === 'journalist' && e.seniority === 'junior' && show.staffIds?.includes(e.id));
      if (junior) chance *= JOURNALISTS.juniorLibel;
    }
  }
  return chance;
}

/** The player's channel a show is on the air in, or nothing if it is not scheduled. */
const channelOf = (state: GameState, show: Show) => state.channels.find((c) => c.schedule.includes(show.id));

/** A 32-bit seed from a string (FNV-1a). */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Who writes about a case: a lawyer once there is one, otherwise the manager of the channel. */
const fromLegal = (channelId: Id | null): From => ({ desk: 'legal', channelId: channelId ?? '' });

/**
 * On the 1st of the month: each show on the air that can be sued is, with its chance. One case per show at a time.
 * From a stream of chance of its own for every show and day, so nothing else in the game moves.
 */
export function fileLawsuits(draft: GameState, desked?: Desks): void {
  const { year } = toCalendarDate(draft.day);
  for (const show of draft.shows) {
    const source = lawsuitSource(show.genre);
    const channel = channelOf(draft, show);
    if (!source || !channel || draft.offAir[show.id] || draft.lawsuits.some((l) => l.showId === show.id)) continue;
    if (new Rng(seedOf(`${draft.seed}:${show.id}@${draft.day}`)).next() >= suedChance(show, draft, desked)) continue;
    const claim = claimFor(source, channelRegions(draft, channel.id).length, year);
    const lawsuit: Lawsuit = { id: newId(draft, 'ls'), showId: show.id, showName: show.name, source, claim, filedOn: draft.day, courtOn: draft.day + LEGAL.courtDays, channelId: channel.id };
    draft.lawsuits.push(lawsuit);
    addMessage(
      draft,
      'danger',
      `“${show.name}” is being sued for ${SOURCE_NAMES[source]}: they claim ${formatEuro(claim)}. The case is heard on ${formatDate(lawsuit.courtOn)}. Settle before then, or go to court and take the chance. Settling and the lawsuits are on the Finance screen.`,
      undefined,
      'finance',
      fromLegal(channel.id),
    );
  }
}

/** The chance of winning a case you brought: the other side of `lossChance`. */
export const winChance = (state: GameState, desked: Desks) => 1 - lossChance(state, desked);

/** Opens a case against the company over a host's contract (0.24.0, #552): a host it fired within the contract sues for the same again. */
export function fileContractCase(draft: GameState, hostName: string, claim: number): void {
  const lawsuit: Lawsuit = { id: newId(draft, 'ls'), showId: null, showName: hostName, source: 'contract', claim, filedOn: draft.day, courtOn: draft.day + LEGAL.courtDays, channelId: null };
  draft.lawsuits.push(lawsuit);
  addMessage(
    draft,
    'danger',
    `${hostName} is suing you for breach of contract: they claim ${formatEuro(claim)}. The case is heard on ${formatDate(lawsuit.courtOn)}. Settle before then, or go to court and take the chance. Settling and the lawsuits are on the Finance screen.`,
    undefined,
    'finance',
    fromLegal(null),
  );
}

/** A host you fired within their contract may sue you for what is left of it: the claim is the fine again, to €1,000. Drawn from the host's own stream. */
export function maybeSued(draft: GameState, host: Employee): void {
  const left = showsLeft(draft, host) ?? 0;
  if (left < HOST_CONTRACTS.noticeDays) return;
  const claim = Math.round(breakFine(host, draft.day) / 1000) * 1000;
  if (claim <= 0 || lifeRng(draft, host.id, 'sues').next() >= LEGAL.contract.sueChance) return;
  fileContractCase(draft, host.name, claim);
}

/** Opens a case against the company by a rival whose host it signed within their contract (0.24.0, #553). If the rival wins, or you settle, it gets the money. */
export function fileRivalCase(draft: GameState, rival: Pick<Rival, 'id' | 'name'>, hostName: string, claim: number): void {
  const lawsuit: Lawsuit = { id: newId(draft, 'ls'), showId: null, showName: hostName, source: 'contract', rivalId: rival.id, claim, filedOn: draft.day, courtOn: draft.day + LEGAL.courtDays, channelId: null };
  draft.lawsuits.push(lawsuit);
  addMessage(
    draft,
    'danger',
    `${rival.name} is suing you over ${hostName}, who was still under contract: they claim ${formatEuro(claim)}. The case is heard on ${formatDate(lawsuit.courtOn)}. Settle before then, or go to court and take the chance. Settling and the lawsuits are on the Finance screen.`,
    undefined,
    'finance',
    fromLegal(null),
  );
}

/** Who brought a contract case against you: the host (a fired one) or the rival (one signed within their contract). */
const claimant = (draft: GameState, lawsuit: Lawsuit) => (lawsuit.rivalId ? (draft.rivals.find((r) => r.id === lawsuit.rivalId)?.name ?? 'The rival') : lawsuit.showName);

/** A claim on the rival a host left for, open for LEGAL.contract.claimDays (0.24.0, #552). */
export function openClaim(draft: GameState, hostName: string, rivalId: Id, claim: number): ContractClaim | null {
  if (claim <= 0) return null;
  const open: ContractClaim = { id: newId(draft, 'cc'), hostName, rivalId, claim, until: draft.day + LEGAL.contract.claimDays };
  draft.contractClaims.push(open);
  return open;
}

/** Why a claim cannot be sued now, or null. */
export function sueBlocker(state: GameState, desked: Desks, claimId: Id): string | null {
  const open = state.contractClaims.find((c) => c.id === claimId);
  if (!open) return 'That claim is not open any more.';
  if (!state.rivals.some((r) => r.id === open.rivalId)) return 'That rival is gone.';
  if (!hasLawyer(state, desked)) return 'You need a lawyer at a desk to sue.';
  return null;
}

/** Sues the rival over a claim: the claim becomes a case, heard LEGAL.courtDays from now. It costs nothing until it is heard. */
export function sueRival(draft: GameState, claimId: Id, desked: Desks): { error: string } | void {
  const blocked = sueBlocker(draft, desked, claimId);
  if (blocked) return { error: blocked };
  const open = draft.contractClaims.find((c) => c.id === claimId)!;
  const rival = draft.rivals.find((r) => r.id === open.rivalId)!;
  const lawsuit: Lawsuit = { id: newId(draft, 'ls'), showId: null, showName: open.hostName, source: 'contract', side: 'by', rivalId: rival.id, claim: open.claim, filedOn: draft.day, courtOn: draft.day + LEGAL.courtDays, channelId: null };
  draft.lawsuits.push(lawsuit);
  draft.record.suedRival = true;
  draft.contractClaims = draft.contractClaims.filter((c) => c.id !== claimId);
  addMessage(draft, 'info', `We are suing ${rival.name} over ${open.hostName}: we claim ${formatEuro(open.claim)}. The case is heard on ${formatDate(lawsuit.courtOn)}.`, undefined, 'finance', fromLegal(null));
}

/** Hears a case you brought against a rival: won, the rival pays the claim from its own money, never more than it has; lost, you pay the costs. */
function hearCaseByUs(draft: GameState, lawsuit: Lawsuit, win: boolean): void {
  const rival = draft.rivals.find((r) => r.id === lawsuit.rivalId);
  if (!rival) return; // taken over by the court day: the case is dropped and costs nothing
  if (win) {
    const paid = Math.min(lawsuit.claim, rival.money);
    chargeRival(rival, lawsuit.claim);
    draft.money += paid;
    draft.ledger.contractFines += paid;
    addMessage(draft, 'good', `We won the case against ${rival.name} over ${lawsuit.showName}. They pay us ${formatEuro(paid)}${paid < lawsuit.claim ? `, all they have of the ${formatEuro(lawsuit.claim)} claimed` : ''}.`, undefined, 'finance', fromLegal(null));
  } else {
    spend(draft, wonCost(lawsuit), 'legal');
    addMessage(draft, 'danger', `We lost the case against ${rival.name} over ${lawsuit.showName}. The costs were ${formatEuro(lawsuit.claim * LEGAL.costs)}.`, undefined, 'finance', fromLegal(null));
  }
}

/** Daily: every case whose court day has come is heard. Lost, the company pays the claim and the costs, and the channel loses reputation (not for a contract case). Claims on rivals past their last day lapse. */
export function hearLawsuits(draft: GameState, desked: Desks): void {
  draft.contractClaims = draft.contractClaims.filter((c) => c.until >= draft.day);
  const due = draft.lawsuits.filter((l) => l.courtOn <= draft.day);
  if (due.length === 0) return;
  for (const lawsuit of due) {
    const draw = new Rng(seedOf(`${draft.seed}:${lawsuit.id}@${draft.day}`)).next();
    if (lawsuit.side === 'by') {
      hearCaseByUs(draft, lawsuit, draw >= lossChance(draft, desked));
      continue;
    }
    const lost = draw < lossChance(draft, desked);
    if (lawsuit.source === 'contract') {
      const rival = lawsuit.rivalId ? draft.rivals.find((r) => r.id === lawsuit.rivalId) : undefined;
      if (lawsuit.rivalId && !rival) continue; // taken over by the court day: the case is dropped and costs nothing
      const who = claimant(draft, lawsuit);
      if (lost) {
        spend(draft, lostCost(lawsuit), 'legal');
        if (rival) rival.money += lawsuit.claim;
        addMessage(draft, 'danger', `We lost the case brought by ${who}. The court gave the ${formatEuro(lawsuit.claim)} claim and ${formatEuro(lawsuit.claim * LEGAL.costs)} in costs against us.`, undefined, 'finance', fromLegal(null));
      } else {
        spend(draft, wonCost(lawsuit), 'legal');
        addMessage(draft, 'good', `We won the case brought by ${who}. The claim was thrown out; the costs were ${formatEuro(lawsuit.claim * LEGAL.costs)}.`, undefined, 'finance', fromLegal(null));
      }
    } else if (lost) {
      spend(draft, lostCost(lawsuit), 'legal');
      const channel = draft.channels.find((c) => c.id === lawsuit.channelId);
      if (channel) {
        for (const [regionId, reputation] of Object.entries(channel.reputation) as [RegionId, number][]) channel.reputation[regionId] = Math.max(0, reputation - LEGAL.reputation);
      }
      addMessage(
        draft,
        'danger',
        `We lost the case against “${lawsuit.showName}”. The court gave the ${formatEuro(lawsuit.claim)} claim and ${formatEuro(lawsuit.claim * LEGAL.costs)} in costs against us, and the channel's name has suffered.`,
        undefined,
        'finance',
        fromLegal(lawsuit.channelId),
      );
    } else {
      spend(draft, wonCost(lawsuit), 'legal');
      addMessage(draft, 'good', `We won the case against “${lawsuit.showName}”. The claim was thrown out; the costs were ${formatEuro(lawsuit.claim * LEGAL.costs)}.`, undefined, 'finance', fromLegal(lawsuit.channelId));
    }
  }
  draft.lawsuits = draft.lawsuits.filter((l) => l.courtOn > draft.day);
}

/** Settles a case: the company pays the settlement and it is over. Returns an error if there is no such case or no money. */
export function settleLawsuit(draft: GameState, lawsuitId: Id, desked: Desks): { error: string } | void {
  const lawsuit = draft.lawsuits.find((l) => l.id === lawsuitId);
  if (!lawsuit) return { error: 'That case is not open any more.' };
  if (lawsuit.side === 'by') return { error: 'You brought this case: it goes to court.' };
  const price = settlement(draft, desked, lawsuit);
  if (draft.money < price) return { error: `Not enough money (${formatEuro(price)} needed).` };
  spend(draft, price, 'legal');
  const rival = lawsuit.rivalId ? draft.rivals.find((r) => r.id === lawsuit.rivalId) : undefined;
  if (rival) rival.money += price;
  draft.lawsuits = draft.lawsuits.filter((l) => l.id !== lawsuitId);
  draft.record.lawsuitsSettled += 1;
  addMessage(draft, 'info', `The case against ${lawsuit.source === 'contract' ? lawsuit.showName : `“${lawsuit.showName}”`} is settled for ${formatEuro(price)}.`, undefined, 'finance', fromLegal(lawsuit.channelId));
}
