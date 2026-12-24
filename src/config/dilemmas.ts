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
  // Once per game
  {
    id: 'colourTv',
    title: 'Colour is coming',
    text: '{person} says the first colour sets are in the shops. {channel} could go over to colour early, with new cameras and lights. A rival has asked to rent the studio for theirs.',
    asker: { who: 'staff', role: 'engineer' },
    from: 1970,
    to: 1978,
    choices: [
      {
        label: 'Go to colour early',
        result: 'The new cameras came in. The first colour night drew people to the shop windows.',
        effects: [
          { kind: 'money', days: -5 },
          { kind: 'audience', scope: 'tv', percent: 10, days: 60 },
        ],
      },
      {
        label: 'Rent the studio out',
        result: 'The rival paid well for the studio. The trade says you are standing still.',
        effects: [
          { kind: 'money', days: 2 },
          { kind: 'prestige', amount: -5 },
        ],
      },
    ],
    decline: 'You said black and white was good enough. {person} shrugged.',
  },
  {
    id: 'pirateRadio',
    title: 'Pirates on the air',
    text: '{person} has found a pirate station on a boat off the coast. It plays what people want, all night, and the authority is asking who knows about it.',
    asker: { who: 'staff', role: 'reporter' },
    from: 1970,
    to: 1985,
    choices: [
      {
        label: 'Report the pirates',
        result: 'The authority sent a boat. It was on the radio all week, and you were thanked.',
        effects: [
          { kind: 'prestige', amount: 5 },
          { kind: 'audience', scope: 'radio', percent: 5, days: 60 },
        ],
      },
      {
        label: 'Buy their DJ’s tapes',
        result: 'The tapes were good. Listeners tune in, and the authority has heard where from.',
        effects: [
          { kind: 'money', days: -1 },
          { kind: 'audience', scope: 'radio', percent: 10, days: 30 },
          { kind: 'prestige', amount: -5 },
        ],
      },
    ],
    decline: 'You told {person} it was not your business.',
  },
  {
    id: 'homeVideo',
    title: 'Shows on tape',
    text: '{person} says a company wants to put your best shows on video tape and sell them in the shops. People would watch them at home, whenever they like.',
    asker: { who: 'staff', role: 'talentManager' },
    from: 1978,
    to: 1986,
    choices: [
      {
        label: 'Sell them on tape',
        result: 'The tapes sold well. Some people now skip the broadcast.',
        effects: [
          { kind: 'money', days: 4 },
          { kind: 'audience', scope: 'tv', percent: -5, days: 30 },
        ],
      },
      {
        label: 'Keep them for reruns',
        result: 'You kept your shows for the screen. The trade respects it.',
        effects: [{ kind: 'prestige', amount: 5 }],
      },
    ],
    decline: 'You said tapes would never catch on.',
  },
  {
    id: 'satellite',
    title: 'A place on the satellite',
    text: '{person} has a way to carry {channel} over a satellite, to every region at once. The dish and the rent are not cheap, and the authority does not mind.',
    asker: { who: 'staff', role: 'engineer' },
    from: 1985,
    to: 1995,
    choices: [
      {
        label: 'Rent space',
        result: 'The dish is up. The authority has agreed to look kindly on two regions.',
        effects: [
          { kind: 'money', days: -4 },
          { kind: 'freeLicences', count: 2 },
        ],
      },
      {
        label: 'Stay on the ground',
        result: 'You stayed with your masts. People call it reliable.',
        effects: [{ kind: 'prestige', amount: 5 }],
      },
    ],
    decline: 'You said the masts would do.',
  },
  {
    id: 'dotCom',
    title: 'Everybody wants a website',
    text: '{person} says the dot-com companies are throwing money around. You could build {company} a website of its own, or sell them ad space on air.',
    asker: { who: 'staff', role: 'sales' },
    from: 1997,
    to: 2001,
    choices: [
      {
        label: 'Build a website',
        result: 'The website is up. It is the talk of the trade.',
        effects: [
          { kind: 'money', days: -5 },
          { kind: 'prestige', amount: 10 },
        ],
      },
      {
        label: 'Sell ads to them',
        result: 'The dot-coms paid up front. Some of them may not be around next year.',
        effects: [
          { kind: 'money', days: 3 },
          { kind: 'prestige', amount: -5 },
        ],
      },
    ],
    decline: 'You said the internet was a fad.',
  },
  {
    id: 'millennium',
    title: 'The millennium bug',
    text: '{person} says the computers may stop at midnight on the last night of the year. Replacing them all is a lot of work, and nobody knows if it will matter.',
    asker: { who: 'staff', role: 'technician' },
    from: 1999,
    to: 1999,
    months: [9, 12],
    choices: [
      {
        label: 'Replace every computer',
        result: 'Every computer is new. Midnight came and went, and nobody noticed.',
        effects: [
          { kind: 'money', days: -4 },
          { kind: 'prestige', amount: 5 },
        ],
      },
      {
        label: 'Hope for the best',
        result: 'You hoped. Some things stopped for a week, and the schedule shows it.',
        effects: [{ kind: 'audience', scope: 'all', percent: -10, days: 7 }],
      },
    ],
    decline: 'You said it was a fuss over nothing.',
  },
  {
    id: 'phoneVote',
    title: 'Vote by phone',
    text: '{person} wants viewers to vote by phone on the big show. The phone company offers premium-rate lines, and you would keep a share of every call.',
    asker: { who: 'staff', role: 'marketing' },
    from: 1998,
    to: 2010,
    choices: [
      {
        label: 'Premium-rate lines',
        result: 'The calls came in by the thousand. Some papers ask who pays for them.',
        effects: [
          { kind: 'money', days: 3 },
          { kind: 'prestige', amount: -5 },
        ],
      },
      {
        label: 'A free vote',
        result: 'The vote was free, and everybody took part. The lines were busy all night.',
        effects: [{ kind: 'audience', scope: 'all', percent: 8, days: 14 }],
      },
    ],
    decline: 'You said people can decide without a phone.',
  },
  {
    id: 'presidentInterview',
    title: 'An interview with {president}',
    text: '{person} has been offered an interview with President {president}. The office wants to see the questions first, and says there is no other way.',
    asker: { who: 'staff', role: 'journalist', seniority: 'senior' },
    choices: [
      {
        label: 'Accept the questions',
        result: 'The interview ran. Everyone watched, and everyone noticed how soft it was.',
        effects: [
          { kind: 'audience', scope: 'news', percent: 15, days: 14 },
          { kind: 'prestige', amount: -10 },
        ],
      },
      {
        label: 'Refuse, on air',
        result: 'You told the country why there was no interview. The president’s office was not pleased.',
        effects: [
          { kind: 'story', major: false, genre: 'politics', headline: '{company} refuses President {president}’s approved questions.' },
          { kind: 'prestige', amount: 10 },
        ],
      },
    ],
    decline: 'You told {person} to keep asking for a free interview.',
  },
  {
    id: 'vicePresidentDeal',
    title: '{vicePresident} makes an offer',
    text: '{person} says Vice-President {vicePresident} has offered your next licences on the quiet, if your news is kind to the government for a while. It is not in writing.',
    asker: { who: 'staff', role: 'lawyer' },
    choices: [
      {
        label: 'Take the offer',
        result: 'The papers were signed on a golf course. The authority will look kindly on your next licences.',
        effects: [
          { kind: 'freeLicences', count: 2 },
          { kind: 'prestige', amount: -15 },
        ],
      },
      {
        label: 'Expose it',
        result: 'You told the country about the offer. The government is shaken.',
        effects: [
          { kind: 'story', major: true, genre: 'politics', headline: 'Vice-President {vicePresident} offered {company} licences for a kind word, the channel says.' },
          { kind: 'snapElection' },
        ],
      },
    ],
    decline: 'You told {person} to say you would think about it, and then to forget it.',
  },
  {
    id: 'founderPortrait',
    title: 'The founder’s portrait',
    text: 'The lobby wall of {company} is bare, and I think it wants a portrait of the founder. Or we could spend the money on the staff, and let them have a party.',
    asker: { who: 'penny' },
    choices: [
      {
        label: 'Commission a portrait',
        result: 'The portrait hangs in the lobby. Visitors stop and look at it.',
        effects: [
          { kind: 'money', days: -2 },
          { kind: 'prestige', amount: 5 },
        ],
      },
      {
        label: 'Throw a party',
        result: 'The party went on until midnight. Nobody wanted to go home.',
        effects: [
          { kind: 'money', days: -1 },
          { kind: 'morale', amount: 5, who: 'all' },
        ],
      },
    ],
    decline: 'You said the wall was fine as it was. Penny did not argue.',
  },
  {
    id: 'tabbyNephew',
    title: 'My nephew',
    text: 'My sister’s boy has a lovely voice, and he has been told so by everyone but you. Could {company} find something for him? Anything. A show, perhaps.',
    asker: { who: 'tabby' },
    choices: [
      {
        label: 'Give him a show',
        result: 'The nephew has a show now. Tabby is delighted, and the hosts are not.',
        effects: [
          { kind: 'money', days: 2 },
          { kind: 'prestige', amount: -5 },
        ],
      },
      {
        label: 'A job behind the scenes',
        result: 'The nephew carries cables. The staff think he is a spy for Tabby.',
        effects: [{ kind: 'morale', amount: -5, who: 'all' }],
      },
    ],
    decline: 'You said there was no room just now. Tabby said family was family.',
  },
  {
    id: 'documentaryOffer',
    title: 'A documentary',
    text: '{person} has an idea for a serious documentary, the kind that wins awards. It would cost a great deal and run on very few evenings. A studio would buy the idea.',
    asker: { who: 'staff', role: 'production', seniority: 'senior' },
    choices: [
      {
        label: 'Fund it',
        result: 'The documentary was shot over a year. It did not draw many, but the awards will.',
        effects: [
          { kind: 'money', days: -4 },
          { kind: 'prestige', amount: 15 },
        ],
      },
      {
        label: 'Sell the idea',
        result: 'The studio paid for the idea. It will be somebody else’s award.',
        effects: [{ kind: 'money', days: 2 }],
      },
    ],
    decline: 'You said not now. {person} put the idea in a drawer.',
  },
  {
    id: 'stolenVan',
    title: 'A van is gone',
    text: '{person} says one of the vans of {company} has been taken in the night, with a camera inside. A man on the phone says he can get it back, for a fee.',
    asker: { who: 'staff', role: 'guard' },
    choices: [
      {
        label: 'Report it',
        result: 'The police found the van. It was in the news that night.',
        effects: [
          { kind: 'story', major: false, genre: 'crime', headline: 'A van of {company} was stolen in the night, and found by the police.' },
          { kind: 'prestige', amount: 5 },
        ],
      },
      {
        label: 'Pay quietly',
        result: 'You paid, and the van was back by morning. Nobody asked how.',
        effects: [{ kind: 'money', days: -1 }],
      },
    ],
    decline: 'You said the insurance could deal with it.',
  },
  // Back after some years
  {
    id: 'strikeThreat',
    title: 'A strike is in the air',
    text: '{person} says the technicians are talking about a strike. They want a raise, and they mean it. The meeting is tomorrow.',
    asker: { who: 'staff', role: 'technician', seniority: 'senior' },
    again: 5,
    choices: [
      {
        label: 'Pay the rise',
        result: 'You paid the rise. The word went round the company, and people are smiling.',
        effects: [
          { kind: 'money', days: -2 },
          { kind: 'morale', amount: 10, who: 'all' },
        ],
      },
      {
        label: 'Refuse',
        result: 'You said no. The meeting was short, and the mood in the halls is bad.',
        effects: [{ kind: 'morale', amount: -10, who: 'all' }],
      },
    ],
    decline: 'You told {person} to see what tomorrow brings.',
  },
  {
    id: 'rivalOffer',
    title: 'A rival wants {person}',
    text: '{person} has an offer from a rival channel, for much more money. They would like to stay, but they have said they cannot say no for ever.',
    asker: { who: 'host', minFame: 50 },
    again: 4,
    choices: [
      {
        label: 'Match the offer',
        result: '{person} stayed, and told everyone how much you value them.',
        effects: [
          { kind: 'money', days: -3 },
          { kind: 'morale', amount: 15, who: 'asker' },
        ],
      },
      {
        label: 'Let them go',
        result: '{person} signed with the rival the same day.',
        effects: [{ kind: 'fire' }],
      },
    ],
    decline: 'You said you would think about it. {person} said they would too.',
  },
  {
    id: 'charityRun',
    title: 'The charity run',
    text: '{person} says the town is holding a charity run on Sunday. It needs a sponsor, or someone to cover it on air. The mayor will be in front.',
    asker: { who: 'staff', role: 'marketing' },
    again: 4,
    choices: [
      {
        label: 'Sponsor it',
        result: 'The whole company ran in your colours. It rained, and nobody minded.',
        effects: [
          { kind: 'money', days: -1 },
          { kind: 'prestige', amount: 5 },
          { kind: 'morale', amount: 5, who: 'all' },
        ],
      },
      {
        label: 'Cover it on air',
        result: 'The run was on air all morning. The people at home liked it, but not all.',
        effects: [
          { kind: 'prestige', amount: 10 },
          { kind: 'audience', scope: 'all', percent: -3, days: 3 },
        ],
      },
    ],
    decline: 'You said the company was busy that Sunday.',
  },
  {
    id: 'winterStorm',
    title: 'The winter storm',
    text: '{person} says a storm is coming off the sea tonight, the worst in years. The roads will close by evening. Some people are already asking to go home.',
    asker: { who: 'staff', role: 'meteorologist' },
    months: [1, 2],
    again: 3,
    choices: [
      {
        label: 'Stay on air all night',
        result: 'You stayed on air with the storm. The country watched, and the staff are worn out.',
        effects: [
          { kind: 'audience', scope: 'news', percent: 15, days: 7 },
          { kind: 'morale', amount: -5, who: 'all' },
        ],
      },
      {
        label: 'Send everyone home',
        result: 'Everyone was home before dark. Those who watched remember a quiet night.',
        effects: [
          { kind: 'morale', amount: 5, who: 'all' },
          { kind: 'audience', scope: 'all', percent: -5, days: 2 },
        ],
      },
    ],
    decline: 'You said the storm would blow over.',
  },
  {
    id: 'leakedSalaries',
    title: 'The pay list is out',
    text: '{person} found the list of everyone’s pay on the copier, and by lunch the whole building had read it. Some of the lowest paid are very quiet.',
    asker: { who: 'staff', role: 'clerk' },
    again: 6,
    choices: [
      {
        label: 'Raise the lowest pay',
        result: 'You raised the lowest pay. The quiet ones are not quiet any more.',
        effects: [
          { kind: 'money', days: -2 },
          { kind: 'morale', amount: 10, who: 'all' },
        ],
      },
      {
        label: 'Find who leaked it',
        result: 'You asked everyone, one at a time. Nobody owned up, and nobody is smiling.',
        effects: [{ kind: 'morale', amount: -5, who: 'all' }],
      },
    ],
    decline: 'You said pay was private, and the list should go in the shredder.',
  },
  {
    id: 'sponsorScandal',
    title: 'The sponsor’s trouble',
    text: '{person} says our biggest sponsor is in the papers for a scandal. The money is good, and the contract has years to run. People are watching what we do.',
    asker: { who: 'staff', role: 'sales', seniority: 'senior' },
    again: 7,
    choices: [
      {
        label: 'Drop the sponsor',
        result: 'You dropped them. The trade noticed that, and so did the accountants.',
        effects: [
          { kind: 'money', days: -2 },
          { kind: 'prestige', amount: 10 },
        ],
      },
      {
        label: 'Keep the money',
        result: 'You kept the contract. The money came in, and the sponsor’s name is still on your shows.',
        effects: [
          { kind: 'money', days: 1 },
          { kind: 'prestige', amount: -10 },
        ],
      },
    ],
    decline: 'You said the contract was a matter for the lawyers.',
  },
  {
    id: 'guestWalksOut',
    title: 'A guest walks out',
    text: 'On the live show of {person}, a guest stood up in the middle of an answer and walked out. The clip is everywhere. It is either a scandal or a gift.',
    asker: { who: 'host', minFame: 40 },
    again: 4,
    choices: [
      {
        label: 'Replay it all week',
        result: 'You ran the clip all week. People tuned in to see it again, and some papers disapprove.',
        effects: [
          { kind: 'audience', scope: 'all', percent: 8, days: 7 },
          { kind: 'prestige', amount: -5 },
        ],
      },
      {
        label: 'Apologise',
        result: 'You apologised on air. It went well, but {person} looked a little small.',
        effects: [
          { kind: 'prestige', amount: 5 },
          { kind: 'fame', amount: -5 },
        ],
      },
    ],
    decline: 'You said it happens, and the clip faded.',
  },
  {
    id: 'yearEndBonus',
    title: 'The year-end bonus',
    text: 'It is December, and the staff of {company} are asking in the corridors whether there will be a bonus this year. I thought you should hear it from me.',
    asker: { who: 'penny' },
    months: [12, 12],
    again: 3,
    choices: [
      {
        label: 'A bonus',
        result: 'The envelopes went round on the last day. There was a lot of cheering.',
        effects: [
          { kind: 'money', days: -3 },
          { kind: 'morale', amount: 15, who: 'all' },
        ],
      },
      {
        label: 'A party',
        result: 'You threw a party for the whole company. The cake was good.',
        effects: [
          { kind: 'money', days: -1 },
          { kind: 'morale', amount: 5, who: 'all' },
        ],
      },
    ],
    decline: 'You said the year was what it was. Penny said she understood.',
  },
  {
    id: 'burnout',
    title: 'Too much work',
    text: '{person} says several people are close to breaking. They are not sleeping, and the mistakes are showing. They need something, soon.',
    asker: { who: 'staff', role: 'psychologist' },
    again: 5,
    choices: [
      {
        label: 'A week off',
        result: 'The worst hit stayed home for a week. The rest of the company noticed, and smiled.',
        effects: [
          { kind: 'morale', amount: 10, who: 'all' },
          { kind: 'audience', scope: 'all', percent: -5, days: 7 },
        ],
      },
      {
        label: 'A quiet room',
        result: 'A room with a sofa and no phone is open to everyone. It is busy all day.',
        effects: [
          { kind: 'money', days: -1 },
          { kind: 'morale', amount: 5, who: 'all' },
        ],
      },
    ],
    decline: 'You said everyone was tired, and {person} should rest too.',
  },
];
