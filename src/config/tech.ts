// The R&D tech tree (prompt.md section 11). Each tech has a historical year:
// rivals adopt it then, and the player can research it up to
// RESEARCH.maxYearsEarly years before, at a higher price.

import type { GenreId } from './genres';

export type TechId =
  | 'gameShowFormat'
  | 'talentShowFormat'
  | 'talkShowFormat'
  | 'sitcomFormat'
  | 'kidsFormat'
  | 'multitrack'
  | 'phoneIns'
  | 'videotapeEditing'
  | 'newsGathering'
  | 'computerPlaylists'
  | 'fmStereo'
  | 'soapOperaFormat'
  | 'electricTypewriter'
  | 'videotapeLibrary'
  | 'satelliteUplink'
  | 'musicVideoFormat'
  | 'personalComputer'
  | 'cableDistribution'
  | 'teleshoppingFormat'
  | 'premiumLines'
  | 'digitalRadioStudio'
  | 'digitalEditing'
  | 'internet'
  | 'domeCameras'
  | 'digitalLibrary'
  | 'realityFormat'
  | 'flatScreens'
  | 'hdBroadcasting'
  | 'socialMedia'
  | 'visualRadio'
  | 'streaming'
  | 'podcasting'
  | 'cloudProduction'
  | 'solidStateTransmitters'
  | 'singleFrequency'
  | 'digitalTerrestrial';

/** What equipment a tier applies to. */
export type TechLine = 'radio' | 'tv' | 'office';

export interface TechEffects {
  /** New equipment of this line is bought at this tier. */
  tier?: { line: TechLine; tier: number };
  /** Multiplies licensed titles' quality. */
  licensedQuality?: number;
  /** Multiplies content-market title prices. */
  contentPrice?: number;
  /** Multiplies sports-rights prices. */
  sportsPrice?: number;
  /** Multiplies the player's TV viewers. */
  tvReach?: number;
  /** Multiplies production skill. */
  productionSkill?: number;
  /** Multiplies marketing campaign strength. */
  marketing?: number;
  /** Extra sponsor offers each week. */
  extraOffers?: number;
  /** Multiplies how fast host fame grows. */
  fameGrowth?: number;
  /** Multiplies ad revenue from licensed titles. */
  licensedRevenue?: number;
  /** A genre the player can produce or buy once researched. */
  unlocks?: GenreId;
  /** A job the player can hire once researched. */
  hires?: 'engineer' | 'editor' | 'scheduler' | 'callAgent';
  /** The news van can be bought once researched. */
  van?: true;
  /** Licences can take a transmitter up to this tier (0.23.0, #478). */
  transmitter?: 1 | 2 | 3;
}

/** The columns of the Research screen: new genres, better equipment and multipliers, and new work, rooms or services. */
export type TechCategory = 'genres' | 'upgrades' | 'jobs';

export const TECH_CATEGORIES: readonly { id: TechCategory; name: string }[] = [
  { id: 'genres', name: 'Genres' },
  { id: 'upgrades', name: 'Upgrades' },
  { id: 'jobs', name: 'Jobs' },
];

/** The rows of the Research screen. */
export const DECADES: readonly number[] = [1970, 1980, 1990, 2000, 2010, 2020];

export interface Tech {
  id: TechId;
  name: string;
  year: number;
  category: TechCategory;
  /** Research points at (or after) the historical year. */
  cost: number;
  description: string;
  effects: TechEffects;
}

export const TECHS: readonly Tech[] = [
  { id: 'gameShowFormat', name: 'Game shows', year: 1971, category: 'genres', cost: 250, description: 'The game show decor: the set a game show is made on.', effects: {} },
  { id: 'talkShowFormat', name: 'Talk shows', year: 1971, category: 'genres', cost: 250, description: 'Unlocks talk shows: the talk show set and the genre.', effects: { unlocks: 'talkShow' } },
  { id: 'fmStereo', name: 'FM stereo', year: 1972, category: 'upgrades', cost: 300, description: 'Radio studio equipment tier 2: a mixing desk with room for two guests.', effects: { tier: { line: 'radio', tier: 2 } } },
  { id: 'sitcomFormat', name: 'Sitcoms', year: 1972, category: 'genres', cost: 250, description: 'Unlocks sitcoms: the sitcom decor and the genre.', effects: { unlocks: 'sitcom' } },
  { id: 'multitrack', name: 'Multitrack recording', year: 1972, category: 'jobs', cost: 300, description: 'Audio engineers, and the audio room and desk they work at.', effects: { hires: 'engineer' } },
  { id: 'soapOperaFormat', name: 'Soap operas', year: 1973, category: 'genres', cost: 250, description: 'The soap opera decor: the set a soap opera is made on.', effects: {} },
  { id: 'kidsFormat', name: 'Kids’ TV', year: 1973, category: 'genres', cost: 250, description: 'Unlocks kids’ shows: the kids’ show decor and the genre.', effects: { unlocks: 'kids' } },
  { id: 'phoneIns', name: 'Phone-in lines', year: 1974, category: 'jobs', cost: 300, description: 'Call agents, in a call centre: listeners phone in to the radio talk shows.', effects: { hires: 'callAgent' } },
  { id: 'electricTypewriter', name: 'Electric typewriter', year: 1975, category: 'upgrades', cost: 300, description: 'Workstations tier 2: +10% office output.', effects: { tier: { line: 'office', tier: 2 } } },
  { id: 'videotapeEditing', name: 'Videotape editing', year: 1976, category: 'jobs', cost: 400, description: 'Video editors, and the editing room and desk they work at.', effects: { hires: 'editor' } },
  { id: 'newsGathering', name: 'Electronic news gathering', year: 1976, category: 'jobs', cost: 400, description: 'The news van: a reporter and a camera on the street.', effects: { van: true } },
  { id: 'videotapeLibrary', name: 'Videotape library', year: 1977, category: 'upgrades', cost: 400, description: 'Licensed titles +10% quality and 10% cheaper.', effects: { licensedQuality: 1.1, contentPrice: 0.9 } },
  { id: 'satelliteUplink', name: 'Satellite uplink', year: 1979, category: 'upgrades', cost: 600, description: 'TV studio equipment tier 2; sports rights 25% cheaper.', effects: { tier: { line: 'tv', tier: 2 }, sportsPrice: 0.75 } },
  { id: 'musicVideoFormat', name: 'Music video format', year: 1981, category: 'genres', cost: 400, description: 'Unlocks music videos on the content market.', effects: { unlocks: 'musicVideos' } },
  { id: 'computerPlaylists', name: 'Computer playlists', year: 1981, category: 'jobs', cost: 400, description: 'Music schedulers, and the music scheduling office and desk they work at.', effects: { hires: 'scheduler' } },
  { id: 'personalComputer', name: 'Personal computer', year: 1982, category: 'jobs', cost: 800, description: 'Workstations tier 3: +25% office output. Server racks for the library. Every channel then needs a server, and every 15 PCs share one.', effects: { tier: { line: 'office', tier: 3 } } },
  { id: 'cableDistribution', name: 'Cable distribution', year: 1984, category: 'upgrades', cost: 800, description: 'Your TV channels reach 15% more viewers.', effects: { tvReach: 1.15 } },
  { id: 'solidStateTransmitters', name: 'Solid-state transmitters', year: 1985, category: 'upgrades', cost: 800, description: 'Transmitters tier 1: each licence can reach more of its region.', effects: { transmitter: 1 } },
  { id: 'teleshoppingFormat', name: 'Teleshopping format', year: 1988, category: 'genres', cost: 500, description: 'Unlocks teleshopping on the content market.', effects: { unlocks: 'teleshopping' } },
  { id: 'premiumLines', name: 'Premium-rate lines', year: 1989, category: 'jobs', cost: 600, description: 'Viewers can pay to vote on game shows, talent shows and reality TV, taken by call agents in a call centre.', effects: {} },
  { id: 'digitalRadioStudio', name: 'Digital radio studio', year: 1990, category: 'upgrades', cost: 1000, description: 'Radio studio equipment tier 3.', effects: { tier: { line: 'radio', tier: 3 } } },
  { id: 'digitalEditing', name: 'Digital editing', year: 1993, category: 'upgrades', cost: 1200, description: '+15% production skill on every show.', effects: { productionSkill: 1.15 } },
  { id: 'internet', name: 'Internet', year: 1995, category: 'upgrades', cost: 1500, description: 'Marketing +20%, one extra sponsor offer a week.', effects: { marketing: 1.2, extraOffers: 1 } },
  { id: 'singleFrequency', name: 'Single-frequency networks', year: 1995, category: 'upgrades', cost: 1500, description: 'Transmitters tier 2.', effects: { transmitter: 2 } },
  { id: 'domeCameras', name: 'Dome cameras', year: 1997, category: 'upgrades', cost: 1200, description: 'A dome camera for the security room’s ceiling: it keeps two famous hosts safe, where a wall camera keeps one.', effects: {} },
  { id: 'digitalLibrary', name: 'Digital library', year: 1998, category: 'upgrades', cost: 1200, description: 'Licensed titles another +10% quality and 20% cheaper.', effects: { licensedQuality: 1.1, contentPrice: 0.8 } },
  { id: 'realityFormat', name: 'Reality format', year: 2000, category: 'genres', cost: 1000, description: 'Unlocks reality TV shows.', effects: { unlocks: 'reality' } },
  { id: 'talentShowFormat', name: 'Talent shows', year: 2001, category: 'genres', cost: 1000, description: 'Unlocks talent shows: the jury table and the genre.', effects: { unlocks: 'talentShow' } },
  { id: 'digitalTerrestrial', name: 'Digital terrestrial', year: 2003, category: 'upgrades', cost: 2000, description: 'Transmitters tier 3.', effects: { transmitter: 3 } },
  { id: 'flatScreens', name: 'Flat screens', year: 2004, category: 'upgrades', cost: 1500, description: 'A flat screen TV for the wall: more morale in offices, management offices, CEO’s offices and canteens.', effects: {} },
  { id: 'hdBroadcasting', name: 'HD broadcasting', year: 2005, category: 'upgrades', cost: 2000, description: 'TV studio equipment tier 3.', effects: { tier: { line: 'tv', tier: 3 } } },
  { id: 'socialMedia', name: 'Social media', year: 2008, category: 'jobs', cost: 2000, description: 'Marketing +30%; host fame grows twice as fast; your channels can open social media accounts, in Marketing.', effects: { marketing: 1.3, fameGrowth: 2 } },
  { id: 'visualRadio', name: 'Visual radio', year: 2010, category: 'upgrades', cost: 2000, description: 'Radio studio equipment tier 4: a studio that is filmed as well as heard.', effects: { tier: { line: 'radio', tier: 4 } } },
  { id: 'streaming', name: 'Streaming', year: 2012, category: 'jobs', cost: 2000, description: 'Opens a streaming service. +10% revenue from licensed titles.', effects: { licensedRevenue: 1.1 } },
  { id: 'podcasting', name: 'Podcasting', year: 2015, category: 'genres', cost: 1000, description: 'Unlocks podcast-style talk on radio.', effects: { unlocks: 'podcastTalk' } },
  { id: 'cloudProduction', name: 'Laptops and cloud', year: 2020, category: 'upgrades', cost: 2500, description: 'Workstations tier 4: +35% office output. Server racks tier 2.', effects: { tier: { line: 'office', tier: 4 } } },
];

export function getTech(id: TechId): Tech {
  const tech = TECHS.find((t) => t.id === id);
  if (!tech) throw new Error(`Unknown tech ${id}`);
  return tech;
}

/** The tech that lets the player hire someone in a job, if one does. */
export const techFor = (role: string) => TECHS.find((t) => t.effects.hires === role);

/** The tech that unlocks a genre, if any. */
export const unlockingTech = (genre: GenreId) => TECHS.find((t) => t.effects.unlocks === genre);
