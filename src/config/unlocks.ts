// What a new company cannot do yet, and the company level that opens each
// thing (Phase 12e, levels 0.20.0). A game starts with the office, the staff
// who make radio, one channel's worth of broadcasting and the books; the rest
// comes one level at a time. The levels are in config/levels.ts.

import type { MilestoneId } from './milestones';

export const FEATURES = ['regions', 'sales', 'marketing', 'research', 'events', 'content', 'sportsRights', 'merchandise', 'showSales', 'themeWeeks', 'secondTvLicense', 'brainstorms', 'weather', 'helicopter', 'takeovers', 'transmitters', 'wholeTakeover', 'thirdTvChannel', 'marketingManager', 'salesManager', 'hrManager', 'facilityManager', 'psychologistRoom', 'connectStudio'] as const;
export type Feature = (typeof FEATURES)[number];

/** A window of the game, or one of the sections of the broadcasting window: where news about something is to be found. */
export type WindowRef = 'finance' | 'sales' | 'marketing' | 'events' | 'research' | 'licenses' | 'staff' | 'milestones' | 'garage' | 'broadcast:content' | 'broadcast:channels' | 'broadcast:staffing' | 'broadcast:streaming' | 'cables';

export interface Unlock {
  /** The company level that opens it. */
  level: number;
  /** A milestone that opens it earlier. */
  milestone?: MilestoneId;
  name: string;
  /** Whether the name is a plural, for the sentences it stands in. */
  plural?: boolean;
  /** What it is, for the lock and for the message when it opens. */
  opens: string;
  /** Where it is found once it is open. */
  window: WindowRef;
}

/** In the order a company usually opens them. */
export const UNLOCKS: Record<Feature, Unlock> = {
  regions: { level: 1, name: 'More regions', plural: true, opens: 'licenses in other regions, and the auctions of new licenses', window: 'licenses' },
  sales: { level: 1, name: 'Sales', opens: 'sales staff and sponsor offers', window: 'sales' },
  marketing: { level: 2, name: 'Marketing', opens: 'marketing staff and campaigns', window: 'marketing' },
  research: { level: 3, name: 'Research', opens: 'researchers and the tech tree', window: 'research' },
  content: { level: 4, milestone: 'tvLicense', name: 'The content market', opens: 'bought titles for television', window: 'broadcast:content' },
  events: { level: 5, name: 'Events of your own', plural: true, opens: 'planning concerts, galas and other events, and the prestige they earn', window: 'events' },
  sportsRights: { level: 5, name: 'Sports rights', plural: true, opens: 'bidding for sports rights and the rights to big events', window: 'broadcast:content' },
  brainstorms: { level: 6, name: 'Brainstorms', plural: true, opens: 'a consultant-led brainstorm, once a month, that makes every show of a channel fresh', window: 'broadcast:channels' },
  merchandise: { level: 9, name: 'Merchandise', opens: 'a gift shop, with stock of your own shows', window: 'sales' },
  weather: { level: 9, name: 'The weather studio', opens: 'a green screen studio and a meteorologist, who make the news next door draw more', window: 'staff' },
  helicopter: { level: 10, name: 'The traffic helicopter', opens: 'a traffic helicopter that flies over the town at rush hour', window: 'garage' },
  takeovers: { level: 11, name: 'Takeovers', plural: true, opens: 'buying a rival channel’s licence in one region', window: 'broadcast:channels' },
  transmitters: { level: 11, name: 'Transmitters', plural: true, opens: 'a stronger transmitter for each licence, and a mast in your home town', window: 'licenses' },
  wholeTakeover: { level: 13, name: 'Whole takeovers', plural: true, opens: 'buying a rival outright, with its channels and hosts', window: 'broadcast:channels' },
  showSales: { level: 7, name: 'Selling shows', plural: true, opens: 'selling a show to a rival channel, and renting out a studio', window: 'sales' },
  secondTvLicense: { level: 7, name: 'A second TV channel', opens: 'more TV licenses, and a second TV channel', window: 'licenses' },
  thirdTvChannel: { level: 12, name: 'A third TV channel', opens: 'a third TV channel, for the TV licenses the authority issues late', window: 'licenses' },
  themeWeeks: { level: 8, name: 'Theme weeks', plural: true, opens: 'booking a theme week on a radio channel', window: 'marketing' },
  // The managers who take work off your hands (0.24.0, #511): see sim/automation.ts.
  marketingManager: { level: 4, name: 'Marketing managers', plural: true, opens: 'a head of Marketing, who proposes campaigns', window: 'marketing' },
  salesManager: { level: 6, name: 'Sales managers', plural: true, opens: 'a head of Sales, who signs sponsors and buys merchandise again by themselves', window: 'sales' },
  hrManager: { level: 9, name: 'HR managers', plural: true, opens: 'a head of HR, who takes on temps by themselves', window: 'staff' },
  // The head of Facilities (0.25.0, #600): the Office window's desks, upkeep and recommendations, and a monthly mail about the office.
  facilityManager: { level: 5, name: 'Facilities managers', plural: true, opens: 'a head of Facilities, who tells you what the office needs', window: 'staff' },
  // The psychologist and the room of their own, with a couch, where the bored come to talk (0.25.0, #613).
  psychologistRoom: { level: 6, name: 'The psychologist’s room', opens: 'a psychologist, who works in a room of their own with a couch: they coach a host, and see someone bored each day', window: 'staff' },
  // The button in the Cables window that draws the cables of one studio (0.24.0, #516).
  connectStudio: { level: 13, name: 'Connecting a studio', opens: 'a button in the Cables window that draws every cable of a studio for you', window: 'cables' },
};
