// "Something's come up" (0.26.0, #774): now and then someone asks you to decide something. This is the list of what they can ask: add
// yours to DILEMMAS below. How often they come is DILEMMAS in balance.ts; what an effect does is in sim/dilemmas.ts.
//
// A dilemma needs the person who asks to be there: a member of staff of a job (and a grade), a host (of a fame), or Penny or Uncle Tabby, who
// are always there. Nothing comes when nobody fits. The texts may hold {president}, {vicePresident}, {person} (who asks), {channel} (your
// first channel) and {company}; they are filled in when the dilemma comes. The texts are not recorded, so they may hold names.
//
// Declining is always a third choice that does nothing; a dilemma lists only the two that do something.

import type { Role, Seniority } from '../sim/state';
import type { StoryGenre } from './genres';

/** What a choice does. Money is in days of what the channels earned yesterday, so it fits the size of the company. */
export type DilemmaEffect =
  | { kind: 'money'; days: number }
  | { kind: 'prestige'; amount: number }
  /** Once, for the people it names; morale then drifts back as it always does. `asker` is the person who asks. */
  | { kind: 'morale'; amount: number; who: 'all' | 'hosts' | 'asker' }
  /** The fame of the host who asks, once. */
  | { kind: 'fame'; amount: number }
  /** A factor on what your channels draw, for some days. `news` is the news shows (as a breaking story lifts them). */
  | { kind: 'audience'; scope: 'all' | 'radio' | 'tv' | 'news'; percent: number; days: number }
  /** A breaking story that opens today, as a news desk's would. */
  | { kind: 'story'; major: boolean; genre: StoryGenre; headline: string }
  /** The government falls: a snap election, announced on the 1st and held two months on. Skipped when an election is near already. */
  | { kind: 'snapElection' }
  /** The next licences you buy at the fixed price cost nothing, in regions you choose. */
  | { kind: 'freeLicences'; count: number }
  /** The person who asks leaves, as when you let them go (a host's shows stand empty). */
  | { kind: 'fire' };

export type DilemmaAsker =
  | { who: 'staff'; role: Role; seniority?: Seniority }
  | { who: 'host'; minFame?: number }
  | { who: 'penny' }
  | { who: 'tabby' };

export interface DilemmaChoice {
  /** The button. */
  label: string;
  /** What is said, in the e-mail that follows, when it is chosen. */
  result: string;
  effects: DilemmaEffect[];
}

export interface DilemmaSpec {
  id: string;
  title: string;
  text: string;
  asker: DilemmaAsker;
  /** The first and last year it can come in; none for any year. */
  from?: number;
  to?: number;
  /** The months it can come in, from and to (1–12). */
  months?: [number, number];
  /** Years before it can come again; missing: once per game. */
  again?: number;
  choices: [DilemmaChoice, DilemmaChoice];
  /** What is said, in the log, when you decline. */
  decline: string;
}

export const DILEMMAS_LIST: readonly DilemmaSpec[] = [
  {
    id: 'affair',
    title: '{president} tangled in an affair',
    text: 'While looking into another story, {person} has found out that President {president} is having an affair with Vice-President {vicePresident}. Nobody else has it yet. What do you do with it?',
    asker: { who: 'staff', role: 'journalist', seniority: 'senior' },
    choices: [
      {
        label: 'Run the story',
        result: 'You ran it. The government is shaken and the country is glued to the news.',
        effects: [
          { kind: 'story', major: true, genre: 'politics', headline: 'President {president} is having an affair with Vice-President {vicePresident}, says {company}.' },
          { kind: 'audience', scope: 'news', percent: 25, days: 30 },
          { kind: 'snapElection' },
        ],
      },
      {
        label: 'Blackmail the president',
        result: 'The president knows what you know. The authority will look kindly on your next licences.',
        effects: [{ kind: 'freeLicences', count: 3 }],
      },
    ],
    decline: 'You told {person} to drop it. The story went nowhere.',
  },
  {
    id: 'nightOut',
    title: 'A host’s night out',
    text: 'The papers have photos of {person} leaving a club at four in the morning, in a state. The channel’s phone has not stopped ringing.',
    asker: { who: 'host', minFame: 60 },
    again: 5,
    choices: [
      {
        label: 'Stand by them',
        result: 'You said it was a private matter. Your hosts like that. The public, a little less.',
        effects: [
          { kind: 'morale', amount: 10, who: 'hosts' },
          { kind: 'fame', amount: -10 },
        ],
      },
      {
        label: 'Let them go',
        result: 'You let {person} go. The papers call it a clean break.',
        effects: [
          { kind: 'fire' },
          { kind: 'prestige', amount: 5 },
        ],
      },
    ],
    decline: 'You said nothing. The story was gone in a week.',
  },
  {
    id: 'telethon',
    title: 'The telethon',
    text: 'The children’s hospital is holding a telethon and would like {channel} to carry it. It will cost an evening of ads, or a cheque. Either way, people will notice who gave.',
    asker: { who: 'penny' },
    again: 4,
    choices: [
      {
        label: 'Give it an evening',
        result: 'You gave the hospital an evening. The ads went elsewhere, and the country remembers who carried it.',
        effects: [
          { kind: 'money', days: -0.5 },
          { kind: 'prestige', amount: 15 },
        ],
      },
      {
        label: 'Send a cheque',
        result: 'You sent a cheque. A kind note came back.',
        effects: [
          { kind: 'money', days: -2 },
          { kind: 'prestige', amount: 5 },
        ],
      },
    ],
    decline: 'You said not this time. Penny made a note of it.',
  },
  {
    id: 'frontPage',
    title: 'A front page for you',
    text: 'My paper has a front page free on Saturday, and I could put you on it. A good picture of {company} in the shops and on the doormats. I would ask a little for the page.',
    asker: { who: 'tabby' },
    again: 6,
    choices: [
      {
        label: 'Pay for it',
        result: 'The page ran on Saturday. Everyone is talking about your channels.',
        effects: [
          { kind: 'money', days: -3 },
          { kind: 'audience', scope: 'all', percent: 10, days: 14 },
        ],
      },
      {
        label: 'Ask for an interview instead',
        result: 'Tabby ran an interview with you on page five. It is small, but it reads well.',
        effects: [{ kind: 'prestige', amount: 5 }],
      },
    ],
    decline: 'You said you were busy. Tabby said he understood, and sulked a little.',
  },
  {
    id: 'heatwave',
    title: 'The heatwave',
    text: '{person} says the studios are unbearable. It is 38 degrees outside and the air conditioning has given up. People are fainting at their desks.',
    asker: { who: 'staff', role: 'production' },
    months: [6, 8],
    again: 3,
    choices: [
      {
        label: 'Buy fans for everyone',
        result: 'The fans came the same afternoon. It is still hot, but bearable.',
        effects: [{ kind: 'money', days: -1 }],
      },
      {
        label: 'Send everyone home early',
        result: 'Everyone went home at noon, and the schedule shows it. They will remember it kindly.',
        effects: [
          { kind: 'morale', amount: 10, who: 'all' },
          { kind: 'audience', scope: 'all', percent: -5, days: 3 },
        ],
      },
    ],
    decline: 'You said to drink water and carry on.',
  },
  {
    id: 'rivalScripts',
    title: 'A rival’s scripts',
    text: '{person} has been sent an envelope with a rival’s plans for the season, the shows, the dates and the guests. Nobody knows who sent it.',
    asker: { who: 'staff', role: 'production' },
    again: 8,
    choices: [
      {
        label: 'Use them',
        result: 'You planned around the rival’s season. It works, and if it comes out, it will not look good.',
        effects: [
          { kind: 'audience', scope: 'all', percent: 10, days: 14 },
          { kind: 'prestige', amount: -10 },
        ],
      },
      {
        label: 'Hand them back',
        result: 'You sent the envelope back unopened. The rival heard about it, and so did the trade.',
        effects: [{ kind: 'prestige', amount: 10 }],
      },
    ],
    decline: 'You told {person} to shred them.',
  },
];
