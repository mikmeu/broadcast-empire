// The fifteen production companies (0.25.0, #693): word plays on real ones, as the film studios are. A company makes series,
// cartoons or both, and you sign one of its series for one season at a time, exclusively. Prices and lengths are in
// PRODUCTION (config/balance.ts); the rules in sim/productions.ts.

import type { AudienceId } from './world';

export type CompanyTier = 'big' | 'medium' | 'small';

export type SeriesKind = 'series' | 'cartoons';

export type Flavour = 'drama' | 'comedy' | 'detective' | 'hospital' | 'scifi' | 'family' | 'adventure' | 'slapstick' | 'preschool';

export interface FlavourInfo {
  id: Flavour;
  name: string;
  /** Series or cartoons. */
  kind: SeriesKind;
  /** Times the genre's fit with an audience (1 when missing): a detective series is for seniors more than for teens. */
  fit: Partial<Record<AudienceId, number>>;
}

export const FLAVOURS: readonly FlavourInfo[] = [
  { id: 'drama', name: 'Drama', kind: 'series', fit: { professionals: 1.15, seniors: 1.1, workers: 1.05, teens: 0.9 } },
  { id: 'comedy', name: 'Comedy', kind: 'series', fit: { teens: 1.1, students: 1.2, families: 1.1, seniors: 0.9 } },
  { id: 'detective', name: 'Detective', kind: 'series', fit: { seniors: 1.2, workers: 1.1, professionals: 1.05, teens: 0.9, students: 0.9 } },
  { id: 'hospital', name: 'Hospital', kind: 'series', fit: { families: 1.1, seniors: 1.15, workers: 1.1, students: 0.9 } },
  { id: 'scifi', name: 'Sci-fi', kind: 'series', fit: { teens: 1.2, students: 1.25, professionals: 1.1, seniors: 0.85 } },
  { id: 'family', name: 'Family', kind: 'series', fit: { families: 1.25, seniors: 1.05, professionals: 0.9, students: 0.9 } },
  { id: 'adventure', name: 'Adventure', kind: 'cartoons', fit: { teens: 1.2, students: 1.1, families: 1.05, seniors: 0.9 } },
  { id: 'slapstick', name: 'Slapstick', kind: 'cartoons', fit: { teens: 1.15, families: 1.1, workers: 1.05, professionals: 0.9 } },
  { id: 'preschool', name: 'Preschool', kind: 'cartoons', fit: { families: 1.25, teens: 0.85, students: 0.85 } },
];

export const getFlavour = (id: Flavour): FlavourInfo => {
  const flavour = FLAVOURS.find((f) => f.id === id);
  if (!flavour) throw new Error(`Unknown flavour: ${id}`);
  return flavour;
};

/** A genre's fit with the audiences, bent by a flavour's leanings. */
export function flavourFit(fit: Record<AudienceId, number>, flavour: Flavour): Record<AudienceId, number> {
  const lean = getFlavour(flavour).fit;
  return Object.fromEntries(Object.entries(fit).map(([audience, value]) => [audience, value * (lean[audience as AudienceId] ?? 1)])) as Record<AudienceId, number>;
}

/** What a company is before it has a history: its name, its tier, what it makes. */
export interface CompanyProfile {
  id: string;
  name: string;
  tier: CompanyTier;
  /** What it makes. A company that makes both gives a third of its series as cartoons. */
  kinds: readonly SeriesKind[];
  /** The flavours of its series: those of the right kind go to each series or cartoon. */
  flavours: readonly Flavour[];
  /** The range of quality its series are drawn from (before the lowest quality of the year lifts it). */
  quality: readonly [number, number];
}

/** A production company in the game (0.25.0, #696): companies fail and open, so they live in the saved game. */
export interface ProductionCompany extends CompanyProfile {
  /** Open, up for sale (it signs nothing new) or closed (it stays in the list so the seasons it made keep their maker). */
  status: 'open' | 'forSale' | 'closed';
  /** The day it opened: 0 for the companies of the start. */
  opened: number;
  /** The last day it can be bought, while it is for sale. */
  forSaleUntil?: number;
  /** What it costs while it is for sale. */
  price?: number;
  closedDay?: number;
  /** Who bought it: PLAYER. A company nobody bought just closes. */
  boughtBy?: string;
}

const STARTING_PROFILES: readonly CompanyProfile[] = [
  { id: 'netflicks', name: 'Netflicks', tier: 'big', kinds: ['series'], flavours: ['drama', 'scifi', 'detective', 'comedy'], quality: [0.6, 0.95] },
  { id: 'dizzy', name: 'Dizzy', tier: 'big', kinds: ['series', 'cartoons'], flavours: ['family', 'comedy', 'adventure', 'slapstick', 'preschool'], quality: [0.6, 0.95] },
  { id: 'bbsee', name: 'BBSee', tier: 'big', kinds: ['series'], flavours: ['drama', 'detective', 'comedy', 'hospital'], quality: [0.6, 0.9] },
  { id: 'hullo', name: 'Hullo', tier: 'medium', kinds: ['series'], flavours: ['comedy', 'drama', 'scifi'], quality: [0.5, 0.8] },
  { id: 'showtimer', name: 'Showtimer', tier: 'medium', kinds: ['series'], flavours: ['drama', 'hospital', 'detective'], quality: [0.5, 0.8] },
  { id: 'cartoonNetwerk', name: 'Cartoon Netwerk', tier: 'medium', kinds: ['cartoons'], flavours: ['adventure', 'slapstick', 'preschool'], quality: [0.5, 0.8] },
  { id: 'nickelodeum', name: 'Nickelodeum', tier: 'medium', kinds: ['series', 'cartoons'], flavours: ['family', 'comedy', 'slapstick', 'preschool'], quality: [0.45, 0.8] },
  { id: 'foxTrot', name: 'Fox-trot', tier: 'medium', kinds: ['series'], flavours: ['comedy', 'drama', 'hospital'], quality: [0.45, 0.75] },
  { id: 'skyHi', name: 'Sky Hi', tier: 'medium', kinds: ['series'], flavours: ['scifi', 'detective', 'drama'], quality: [0.5, 0.8] },
  { id: 'acornTelly', name: 'Acorn Telly', tier: 'small', kinds: ['series'], flavours: ['detective', 'drama'], quality: [0.4, 0.65] },
  { id: 'ghibbly', name: 'Studio Ghibbly', tier: 'small', kinds: ['cartoons'], flavours: ['adventure', 'preschool'], quality: [0.45, 0.7] },
  { id: 'crunchyRolls', name: 'Crunchy Rolls', tier: 'small', kinds: ['cartoons'], flavours: ['adventure', 'slapstick'], quality: [0.4, 0.65] },
  { id: 'pixelar', name: 'Pixelar', tier: 'small', kinds: ['cartoons'], flavours: ['adventure', 'preschool', 'slapstick'], quality: [0.4, 0.65] },
  { id: 'channel5ive', name: 'Channel 5ive', tier: 'small', kinds: ['series'], flavours: ['hospital', 'comedy', 'family'], quality: [0.35, 0.6] },
  { id: 'sundanceKidd', name: 'Sundance Kidd', tier: 'small', kinds: ['series'], flavours: ['drama', 'scifi'], quality: [0.4, 0.65] },
];

/** The companies of a new game, all open. */
export const PRODUCTION_COMPANIES: readonly ProductionCompany[] = STARTING_PROFILES.map((c) => ({ ...c, status: 'open' as const, opened: 0 }));

/** The names a newcomer takes, with what it makes. A name can come back once the company that had it has closed. */
export const NEWCOMER_NAMES: readonly Pick<CompanyProfile, 'name' | 'kinds' | 'flavours'>[] = [
  { name: 'Hulu-Hoop', kinds: ['series'], flavours: ['comedy', 'family'] },
  { name: 'Apple Tree Plus', kinds: ['series'], flavours: ['drama', 'scifi'] },
  { name: 'Amazin Studios', kinds: ['series', 'cartoons'], flavours: ['scifi', 'adventure', 'comedy'] },
  { name: 'Paramount Hill', kinds: ['series'], flavours: ['drama', 'hospital'] },
  { name: 'Lionsgate Keepers', kinds: ['series'], flavours: ['detective', 'drama'] },
  { name: 'Warmer Brothers', kinds: ['series', 'cartoons'], flavours: ['comedy', 'slapstick', 'family'] },
  { name: 'Hallmarked', kinds: ['series'], flavours: ['family', 'drama'] },
  { name: 'Granada Telly', kinds: ['series'], flavours: ['drama', 'detective'] },
  { name: 'Endemolish', kinds: ['series'], flavours: ['comedy', 'hospital'] },
  { name: 'Aardvark Animations', kinds: ['cartoons'], flavours: ['adventure', 'slapstick'] },
  { name: 'Hanna-Barbecue', kinds: ['cartoons'], flavours: ['slapstick', 'adventure'] },
  { name: 'Toon Boom Bap', kinds: ['cartoons'], flavours: ['preschool', 'slapstick'] },
  { name: 'Mr Bean Counters', kinds: ['series'], flavours: ['comedy'] },
  { name: 'Fremantle Fun', kinds: ['series'], flavours: ['family', 'comedy', 'hospital'] },
  { name: 'Lucasfilm Nights', kinds: ['series'], flavours: ['scifi', 'drama'] },
  { name: 'Bad Robot Vacuum', kinds: ['series'], flavours: ['scifi', 'detective'] },
  { name: 'Sesame Seedlings', kinds: ['cartoons'], flavours: ['preschool'] },
  { name: 'Wallace & Grommet Co.', kinds: ['cartoons'], flavours: ['adventure', 'preschool'] },
  { name: 'Mediaset Go', kinds: ['series', 'cartoons'], flavours: ['drama', 'comedy', 'slapstick'] },
  { name: 'Canal Plus Minus', kinds: ['series'], flavours: ['detective', 'comedy'] },
];

/** The range of quality a newcomer's series are drawn from, by tier. */
export const NEWCOMER_QUALITY: Record<'medium' | 'small', readonly [number, number]> = { medium: [0.45, 0.8], small: [0.35, 0.65] };

/** A company of the game by id; companies that have closed stay in the list. */
export const getCompany = (state: { companies: readonly ProductionCompany[] }, id: string): ProductionCompany => {
  const company = state.companies.find((c) => c.id === id);
  if (!company) throw new Error(`Unknown production company: ${id}`);
  return company;
};

/** The companies that make shows today: those open and those up for sale. */
export const openCompanies = (state: { companies: readonly ProductionCompany[] }): ProductionCompany[] => state.companies.filter((c) => c.status !== 'closed');
