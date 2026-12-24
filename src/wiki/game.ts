import { TITLES_FOR_FULL_FRESHNESS } from '../sim/insight';
import { CONTROLS_FROM } from '../ui/staffList';
// The wiki's articles about how the game works. Figures come from the game's
// own data (config/ and sim/), so an article can't fall behind a change to the
// balance.

import {
  AUCTION,
  AWARDS,
  BREAKING,
  DILEMMAS,
  SHOW_SALES,
  STUDIO_LETS,
  ADS,
  BAILOUT,
  BANKRUPTCY_MONTHS,
  BRAINSTORM,
  CANDIDATE_POOL,
  BOOSTS,
  MODS,
  CLEANLINESS,
  BARE,
  TOGETHER,
  COMFORT,
  CONTENT,
  FILM_STUDIOS,
  CONTROL_ROOM,
  DECOR,
  GRACE,
  MASTER_CONTROL,
  OFF_AIR_WARNING,
  CPM,
  DIVIDEND,
  EPISODE_COST,
  RECORDED,
  EXTRA_PRODUCER,
  EVENTS,
  FAME_APPEAL,
  FAME_HALF_LISTENERS,
  FLOOR_LEVEL,
  AUTOMATION,
  MARKET_RESEARCH,
  SALES_ADVICE,
  COMPANY_XP,
  FRESHNESS_DECAY,
  FRESHNESS_MIN,
  FURNITURE_WORTH,
  HOME_REGION,
  ISSUES,
  LOAN,
  MANAGER,
  CAMPAIGN_MEDIA,
  CAMPAIGN_MEDIUM_IDS,
  MARKETING,
  SOCIAL,
  PROMOS,
  JINGLES,
  COMMERCIALS,
  ENGINEER_TASKS,
  SHOW_JINGLES,
  TV_JINGLES,
  MAX_PLAYER_CHANNELS,
  MAX_SHOWS_PER_HOST,
  MAX_SHOWS_PER_PERSON,
  MORALE,
  MS_PER_DAY,
  OFF_SPECIALTY_SKILL,
  EVENT_BROADCAST,
  EVENT_COSTS,
  EVENT_KINDS,
  EVENT_NEEDS,
  OWN_EVENTS,
  OWN_EVENT_LIMITS,
  type OwnEventKind,
  THEME_WEEKS,
  THEME_WEEK_LIMITS,
  HOST_CONTRACTS,
  PARTY,
  POACH,
  PRESTIGE,
  PRODUCTION,
  RADIO_LICENSE_SLOTS,
  REGIONAL_AUDIENCES,
  RENEWAL,
  REGULATOR,
  RENT_PER_TILE,
  BUILD_COST_PER_TILE,
  RESEARCH,
  REVAMP_COST,
  FORMAT,
  RECORDS,
  BUSY,
  DELIVERY,
  DELIVERY_VAN,
  MERCH,
  MERCH_ERAS,
  MERCH_KINDS,
  MIXTAPE_ERAS,
  SEASON,
  SHIRT_FAME,
  ORDERS,
  ROYALTIES,
  RIVAL_DIFFICULTY,
  DIFFICULTIES,
  DIFFICULTY_COSTS,
  MILESTONES,
  RIVAL_ERA,
  RIVAL_EXPANSION_FROM_YEAR,
  RIVALRY,
  TAKEOVER,
  WHOLE_TAKEOVER,
  SALARY,
  BRANDS,
  SPONSOR_TERMS,
  RELATIONS,
  SALES,
  SEVERANCE_MONTHS,
  SPECIALIZATION,
  SPEAKERS,
  STUDIO_AUDIENCE,
  SPEEDS,
  SPORTS_RIGHTS,
  STARTING_MONEY,
  TIERS,
  TV_HOST_CANDIDATES,
  WRITER_CANDIDATES,
  WRITERS,
  EDITOR_CANDIDATES,
  EDITORS,
  ENGINEERS,
  ENGINEER_CANDIDATES,
  SCHEDULER_CANDIDATES,
  SCHEDULERS,
  COOKS,
  COOK_CANDIDATES,
  CLERK_CANDIDATES,
  CALL_AGENT_CANDIDATES,
  REPORTER_CANDIDATES,
  JOURNALIST_CANDIDATES,
  INVESTIGATIONS,
  JOURNALISTS,
  METEOROLOGIST_CANDIDATES,
  PSYCHOLOGIST_CANDIDATES,
  PSYCHOLOGY,
  WEATHER,
  SEGMENTS,
  LIVE_ROOM,
  NEWS_VAN,
  EXEC_HELICOPTER,
  HELICOPTER,
  LICENSE_BASE_POPULATION,
  TRANSMITTER,
  CALLS,
  VOTES,
  MAIL,
  GUARD_CANDIDATES,
  ROBBERY,
  SECURITY,
  SWITCH_BOARD,
  SERVERS,
  TALENT_MANAGER_CANDIDATES,
  WORKSHOP,
  RECRUITER_CANDIDATES,
  LAWYER_CANDIDATES,
  LEGAL,
  GRADES,
  BOREDOM,
  DEMANDS,
  BOREOUT,
  LIFE,
  RECRUITING,
  POST,
  REQUESTS,
  MEETINGS,
  STRIKES,
  DRESSING,
  TALENT,
  TV_LICENSE_YEARS,
  TRAINING,
  EXECUTIVE_COURSE,
  WEAR,
  XP,
  STREAMING,
  MAX_MESSAGES,
  MAX_TODOS,
  JURY_SIZE,
  JURY_FAME_WEIGHT,
  LICENSE_RAMP,
  LICENSE_RISE,
  SISTER_REPUTATION,
} from '../config/balance';
import { countryPopulation } from '../sim/world';
import { formatPrice } from '../sim/streaming';
import { ELECTIONS, RECESSIONS, SPORTS_EVENTS } from '../config/events';
import { ACTS, BEAT_NAMES, FORMATS, GENRES, STORY_GENRES, crewWord, getGenre, segmentsOf, type Beat, type Genre } from '../config/genres';
import { audiencesPreferring } from '../ui/segmentRows';
import { SENIORITY_NAMES } from '../sim/grades';
import { STEPS } from '../config/guide';
import { FILM_STUDIO_LIST } from '../config/filmStudios';
import { FLAVOURS, PRODUCTION_COMPANIES } from '../config/productionCompanies';
import { MILESTONE_CATEGORIES, MILESTONE_LIST } from '../config/milestones';
import { EVENT_SIZE, HALL_SEATING, VENUES } from '../config/venues';
import { furnitureTypes, furnitureSpec, BUILDINGS, FURNITURE, JOIN_MIN_WALL, ROOM_MIN_LONG, ROOM_MIN_SHORT, roomMin, ROOM_TYPE_NAMES, ROOM_TYPE_NOTES, SEATS_PER_MEETING_TABLE, STAFF_PER_TABLE, STUDIO_REQUIREMENTS, TITLES_PER_RACK, TITLES_PER_SHELF, type FurnitureType, type RoomType } from '../config/office';
import { PERSONALITIES } from '../config/rivals';
import { DECADES, TECHS, getTech } from '../config/tech';
import { decadeCost } from '../sim/tech';
import { AUDIENCES, OFFICE_DAY, REGIONS, SLOTS, SLOT_HOURS, SLOT_NAMES, TUNED_IN, type Medium } from '../config/world';
import { formatHour, formatHours, toCalendarDate, toDay } from '../sim/calendar';
import { DAY } from '../office/day';
import { licenseMonthly, licensePrice, LIST_PRICES } from '../sim/licenses';
import { jingleDays } from '../sim/jingles';
import { taskDays } from '../sim/engineers';
import { regularElection, snapElection } from '../sim/politics';
import type { GameState } from '../sim/state';
import { cents, count, euro, list, percent, type ArticleId, type ArticleText, type Block } from './types';
import { getMilestone } from '../config/milestones';
import { xpForLevel } from '../config/levels';
import { levelPay, opensText } from '../sim/levels';
import { FEATURES, UNLOCKS, type Feature } from '../config/unlocks';

/** The level that opens something, and the milestone that opens it sooner, if there is one. */
const opensWith = (feature: Feature) => `level ${UNLOCKS[feature].level}${UNLOCKS[feature].milestone ? ` or the milestone “${getMilestone(UNLOCKS[feature].milestone!).name}”` : ''}`;
/** A line for the article on something a new company has to open first. */
const lockLine = (feature: Feature) => `A new company cannot do this from the first day: it opens at ${opensWith(feature)} ([[levels]]).`;

const secondsPerDay = MS_PER_DAY / 1000;
const fit = (value: number) => (value >= 1 ? 'High' : value >= 0.6 ? 'Medium' : 'Low');
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** One row per genre of a medium: what it is, where it is made and who likes it. */
const genreRows = (medium: Medium) =>
  GENRES.filter((g) => g.medium === medium).map((g: Genre) => [
    g.name,
    g.group,
    g.kind === 'licensed' ? 'Bought (library)' : ROOM_TYPE_NAMES[g.studio],
    g.kind === 'licensed' ? '–' : `${g.requiredStaff} ${crewWord(g)}${g.requiredStaff === 1 ? '' : 's'}${g.beat ? ` (${g.beat})` : ''}`,
    String(g.unlockYear),
    ...AUDIENCES.map((a) => fit(g.fit[a.id])),
  ]);
const genreHead = ['Genre', 'Group', 'Made in', 'Crew', 'From', ...AUDIENCES.map((a) => a.name)];

/** The TV studios, whose control desk and audio mixer stand in a control room of their own (0.16.0). */
const TV_KIT_ROOMS = Object.fromEntries((Object.keys(STUDIO_REQUIREMENTS) as RoomType[]).filter((t) => STUDIO_REQUIREMENTS[t]?.audioMixer).map((t) => [t, true]));

/** What a room's checklist asks for, in words. */
const checklist = (type: RoomType) =>
  Object.entries(STUDIO_REQUIREMENTS[type as keyof typeof STUDIO_REQUIREMENTS] ?? {})
    .map(([piece, n]) => `${n} × ${lower(furnitureSpec(piece as FurnitureType).name)}`)
    .join(', ') || 'Nothing';

const tunedRows = (medium: Medium) => AUDIENCES.map((a) => [a.name, ...TUNED_IN[medium][a.id].map((share) => percent(share))]);
const slotHead = ['Audience', ...SLOTS.map((slot) => SLOT_NAMES[slot])];

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** e.g. "1 June 1975". */
const longDate = (day: number) => {
  const { year, month, dayOfMonth } = toCalendarDate(day);
  return `${dayOfMonth} ${MONTH_NAMES[month - 1]} ${year}`;
};

/** Who is in office in the game that is open, who was before, and when the country votes next. */
function electionsAsOf(game: GameState | null): Block[] {
  if (!game) return [`Every game has presidents of its own. It starts with one in their first term, elected in ${ELECTIONS.startElected}.`];
  const p = game.politics;
  const snap = snapElection(p, game.day);
  const term = p.president.terms === 1 ? 'first' : p.president.terms === 2 ? 'second' : `${p.president.terms}th`;
  return [
    {
      list: [
        `**President:** ${p.president.name}, in their ${term} term`,
        `**Vice-president:** ${p.vicePresident.name}`,
        snap !== null ? `**Snap election:** ${longDate(snap)}` : `**Next election:** ${longDate(regularElection(p))}`,
      ],
    },
    {
      table: {
        head: ['Year', 'President', 'Vice-president', 'Election'],
        rows: [...p.history].reverse().map((e) => [String(toCalendarDate(e.day).year), e.president, e.vicePresident, e.snap ? 'Snap' : 'Regular']),
      },
    },
  ];
}

export const GAME_ARTICLES = {
  // --- Getting started ---

  'broadcast-empire': {
    title: 'Broadcast Empire',
    category: 'start',
    summary: 'What the game is about, and where to start reading.',
    facts: [
      ['Starts', '1 January 1970'],
      ['Starting money', `${euro(STARTING_MONEY.easy)}, ${euro(STARTING_MONEY.normal)} or ${euro(STARTING_MONEY.hard)} (easy, normal, hard)`],
      ['Country', 'Etheria'],
      ['Last milestone', '2030'],
    ],
    sections: [
      {
        body: [
          '**Broadcast Empire** is a game about building a broadcasting company in [[etheria]], from one radio station in 1970 into a network of radio and television channels. You build rooms, hire people, make shows, put them on a schedule and sell the audience to advertisers.',
          'There is no way to win. The last milestone is for still being on the air in 2030, and the game goes on after it. The company keeps two scores: the [[dividends]] it has paid to its owners, and the [[prestige]] it has earned. [[milestones]] mark the way. The one way to lose is to go [[loans|bankrupt]].',
        ],
      },
      {
        heading: 'Where to start',
        body: [
          { list: ['[[first-weeks]] walks through a start that works.', '[[the-screen]] explains what is where.', '[[ratings]] explains why people listen, which is most of the game.', '[[a-good-first-year]] has advice for after the first month.'] },
        ],
      },
      {
        heading: 'This wiki',
        body: [
          'Every window in the game has small question marks that open the article about what you are looking at. Words in purple lead to other articles. The figures in the articles are the game’s own, so they are right for the version you are playing.',
          { tip: 'The articles under “How to do well” give advice. The rest only describes how things work.' },
        ],
      },
    ],
    seeAlso: ['first-weeks', 'the-screen', 'etheria'],
  },

  'first-weeks': {
    title: 'Your first weeks',
    category: 'start',
    summary: 'A start that pays its own way from the first month: the one Penny Cash teaches.',
    sections: [
      {
        body: [
          'A new company has ' + euro(STARTING_MONEY.normal) + ' on normal (more on easy, less on hard) and nothing else. This is the start [[penny-cash]] walks a new player through. It is not the only one that works, but it is tested: with it, a company has a month that pays its own way by March, and most have one in January; on hard, a start outside Coaxia with a weak hiring pool can take longer.',
        ],
      },
      {
        heading: 'The steps',
        body: [
          { steps: STEPS.filter((s) => s.how).map((s) => `**${s.title}.** ${s.how!.join(' ')}`) },
        ],
      },
      {
        heading: 'Why it works',
        body: [
          {
            list: [
              '**A full day.** An empty slot plays a rerun that almost nobody listens to. Five shows on five slots earn five times a day. See [[schedule]].',
              '**Coaxia first.** It has the most people by far, and many of them are young. One license elsewhere does not pay for a full team. See [[coaxia]] and [[licenses]].',
              '**Music.** Top 40 and rock suit teens and students, and take one producer each. They play records, and records stand in a library: build a post room and a library, and buy each collection once. See [[genres]] and [[content-market]].',
              '**Skill.** A show’s quality is its host, its producers and its studio together, and listeners go to the better show much more than in proportion. See [[ratings]].',
              '**Five hosts and three producers.** A host presents one show a day; a producer works on ' + MAX_SHOWS_PER_PERSON + ' shows at most. See [[staff]].',
              '**Sales, then marketing.** The first month that pays its own way opens Sales, and the first sponsor opens Marketing ([[milestones]]). One salesperson and one marketer are enough to begin with: a sponsor on the best show, and a small campaign for the channel. See [[sponsors]] and [[marketing]].',
            ],
          },
          { tip: 'January closes far down, because the furniture and the license are paid for once. Judge it by its running result: the income less what the company costs to run.' },
        ],
      },
    ],
    seeAlso: ['a-good-first-year', 'office', 'shows', 'schedule'],
  },

  time: {
    title: 'Time',
    category: 'start',
    summary: 'Days, weeks, months and years, and what happens on which day.',
    facts: [
      ['One day', `${secondsPerDay} seconds at normal speed`],
      ['Speeds', SPEEDS.filter((s) => s > 0).map((s) => `${s}×`).join(', ')],
      ['Pause', 'Space'],
      ['Speed keys', '1, 2, 3'],
    ],
    sections: [
      {
        body: [
          `The game runs in days. At normal speed a day takes ${secondsPerDay} seconds; the buttons in the bar at the bottom pause the game or run it at ${list(SPEEDS.filter((s) => s > 0).map((s) => `${s}×`))}. Everything can be done while the game is paused.`,
          'Every day your [[schedule]] is broadcast once, and the advertising money for that day comes in.',
        ],
      },
      {
        heading: 'The clock',
        body: [
          `Beside the date is a clock. It shows the time at the [[office]], where a month of the calendar passes as one day: ${formatHour(OFFICE_DAY.from)} on the first of the month, ${formatHour(OFFICE_DAY.to)} as the last day ends. What you see in the office and in the street follows that clock; pause the game and everyone stands still.`,
          'The clock is only for looking at. Your shows are broadcast every day of the calendar, whatever the time on it.',
          'The screen follows it too, with the color scheme set to the time of day ([[saving]]): it turns dark when the sun goes down on the office clock and light again when it comes up. In winter the sun sets on it in the afternoon, which is the second half of the month, and in December it rises after eight; in summer the office day ends before dark. A new game opens in the light of a January morning.',
          `Your people live by it, though ([[staff]]): most are in from ${formatHour(DAY.office.from)} to ${formatHour(DAY.office.to)}, a bus stands at the stop in front of the office at a quarter to every hour, and around midday the canteen fills up.`,
          {
            table: {
              head: ['Slot', 'On the clock'],
              rows: SLOTS.map((slot) => [SLOT_NAMES[slot], formatHours(SLOT_HOURS[slot])]),
            },
          },
        ],
      },
      {
        heading: 'What happens when',
        body: [
          {
            table: {
              head: ['When', 'What'],
              rows: [
                ['Every day', 'Shows air and earn. Rooms get dirtier, equipment wears, people gain experience, research points come in.'],
                ['Every Monday', 'The weekly [[ratings]] come in. Sales staff bring new [[sponsors|sponsor offers]].'],
                ['The 1st of the month', 'Salaries, rent and license fees for the past month are paid, and the monthly report is filed ([[money]]). New candidates arrive in the hiring pool, and new titles on the [[content-market]]. With autosave on, the game saves itself.'],
                ['1 January', 'The owners take their [[dividends|dividend]]; a pop-up tells you what was taken.'],
                ['Now and then', 'A [[history|World Cup, an election or a recession]]; a license [[auctions|auction]]; a rival’s offer to one of your [[poaching|hosts]].'],
              ],
            },
          },
        ],
      },
    ],
    seeAlso: ['the-screen', 'money', 'history'],
  },

  'the-screen': {
    title: 'The screen',
    category: 'start',
    summary: 'The office, the menu, the windows and the bar at the bottom.',
    sections: [
      {
        body: [
          'The [[office]] is always in view. Everything else opens as a window on top of it, from the menu on the left. Windows can be dragged by their title bar and closed with their button or with Escape. Drag a window’s right or bottom edge, or its bottom right corner, to make it bigger or smaller, so that several fit side by side; double-click the corner for its normal size.',
          'Some news is about one window: new [[sponsors|sponsor offers]], a [[marketing]] campaign that has ended. A pop-up at the top says so, with a button that opens the window, and the window’s icon in the menu carries a red dot until you open it.',
          'News that needs you is an e-mail from your staff, and the rest a notice, both kept in the [[inbox]], so you can read what you missed.',
        ],
      },
      {
        heading: 'The menu',
        body: [
          {
            table: {
              head: ['Button', 'What is there'],
              rows: [
                ['Inbox', 'E-mails from your staff for what needs you, and notices for the rest ([[inbox]]). The number on it is the e-mails you have not read.'],
                ['Staff', 'Seven tabs: HR (flex workers, who is away), Hosts, Content, Management, Business and Support, each with those you employ and the pool to hire from, and Teams (with its sub-tabs Teams and Morale). Under Hosts are also the rival [[hosts]] you could sign and the back-ups.'],
                ['On air', '[[channels]], [[shows]], the [[schedule]], bought [[content-market|content]], the [[ratings]], and who makes which [[shows|show]].'],
                ['Garage', 'The company’s vehicles: the [[news-van|news vans]], the traffic [[helicopter]], the executive helicopter, and your own delivery van. It opens with the research of the news van, at level 10 for the helicopter, or with merchandise (level 9).'],
                ['Licenses', 'The map of [[etheria]]: who broadcasts where, and which [[licenses]] are free.'],
                ['Sales', '[[sponsors|Sponsor]] offers and contracts.'],
                ['Marketing', '[[marketing|Campaigns]] and [[prestige|events of your own]].'],
                ['Research', 'The [[research|technology tree]].'],
                ['Finance', 'The month ahead, this month so far, the monthly reports, [[loans]] and [[dividends]].'],
              ],
            },
          },
          'The cog at the top right opens the Settings ([[saving]]), and the credits of the game.',
        ],
      },
      {
        heading: 'The bar at the bottom',
        body: [
          'From left to right: the date, the speed buttons ([[time]]), and the company’s figures: money, this month’s result so far, listeners (and viewers, once you have television), research points, [[reputation]], [[prestige]] and your rank among the broadcasters. At the right end are four small buttons: Catalog, with every kind of room there is, what it is for and what it needs, and the furniture that goes in each ([[furniture]]); Milestones, with what the company has reached ([[milestones]]); Office, with whether everyone has a desk, whether cleaning, repairs and [[morale]] are in order, and every room of the building; and Wiki, which is this.',
          'When something happens, a small newspaper, The Media Times, comes up in the bottom right corner with the headline. It goes by itself after a few seconds, or when you click it. Every piece of news is kept in the [[inbox]], as an e-mail or a notice.',
        ],
      },
      {
        heading: 'The office view',
        body: [
          { list: ['The three buttons at the bottom left of the office fold a tray up from the bottom bar. “Room” lists the kinds of room by group and starts drawing one on the floor; “Furnishing” lists the pieces for the room you have selected, those it requires and the improvements, and puts one on the pointer; “Inventory” lists the pieces you have put away, to place again or sell. Escape puts the tray away.', 'Click a room, build one, or pick one in the Office window, and the Furnishing tray opens by itself (not on a narrow screen), with “Required” open and “Improvements” folded shut at first; after that it stays as you left it. Closing the room’s panel closes it. When you stop placing, the tray you had out comes back by itself.', 'Click a room, or its name, to furnish it; the Office window lists every room as well, which is the way with the keyboard. The pencil beside a room’s name in its panel gives it a name of your own.', 'The two arrow buttons at the top left, with the name of the floor in view, go one floor up or down, up to the roof. Page Up and Page Down do the same (Fn with the up or down arrow on a Mac without those keys).', 'Click a person to see who they are and what they are doing.','“Cables”, in the menu, opens a window where you draw the cables of the building: from every studio to the [[headquarters|master control room]] and up to the antenna. The cables you have drawn show in the office while the window is open, from piece to piece, green while they carry a channel on the air, red where one can’t go out. A cable still to draw ends in a loose yellow plug, and you can draw there too: click a plug over the equipment, then the plug it goes to.', 'Q and E turn the view, + and − zoom, W A S D move it, and 0 puts it back; the buttons at the top right, beside the settings cog, do the same. The view can also be dragged, with the mouse or a finger; two fingers zoom.', 'While placing furniture, R turns the piece and Escape stops. With a piece selected, R turns it and I stores it.'] },
        ],
      },
      {
        heading: 'Keys',
        body: [
          { table: { head: ['Key', 'Does'], rows: [['Space', 'Pause and continue'], ['1, 2, 3', 'Normal, fast, fastest'], ['Ctrl+S (⌘S on a Mac)', 'Save'], ['Escape', 'Close the window in front']] } },
        ],
      },
    ],
    seeAlso: ['time', 'office', 'saving', 'inbox'],
  },

  inbox: {
    title: 'Inbox',
    category: 'start',
    summary: 'The news, as an e-mail from the person it concerns.',
    facts: [
      ['Kept', `The last ${count(MAX_MESSAGES)}`],
      ['Your address', 'firstname.lastname@your-company.eth'],
      ['To-do list', `Up to ${MAX_TODOS} lines`],
    ],
    sections: [
      {
        body: [
          'You get an e-mail only when something needs you: trouble, a warning, or news that asks for a decision, such as new sponsor offers or research points to spend. The Inbox, in the menu under the Office, keeps them. Click a toast to open its e-mail.',
          'The rest is a notice. It still comes as a toast or a pop-up, but it goes into the Notices folder of the Inbox, already read, and adds nothing to the number on the Inbox in the menu. A notice is something that happened, such as a report, research that is done, a promotion, or what you just did yourself.',
          'The number on the Inbox in the menu is how many e-mails you have not read. An e-mail is read once you open it; “Mark as unread” on an open e-mail puts it back, so you can find it again later. “Mark all as read” does them all.',
        ],
      },
      {
        heading: 'Notices',
        body: [
          'The “Notices” button at the top of the Inbox switches to the folder of notices, newest first. It has no unread state; click one to read it on the right. A toast of a notice opens it there. The last 100 notices are kept, apart from the last 300 e-mails, so notices never push an e-mail out.',
        ],
      },
      {
        heading: 'Who writes',
        body: [
          'The person in the company the news is about, as they are on the day it is sent: their name, their portrait and an address at the company, made from the company’s name.',
          {
            table: {
              head: ['News', 'From'],
              rows: [
                ['[[ratings|Ratings]], a show that lost its audience, a channel off the air, [[licenses]] and [[auctions]]', 'The [[channels|channel manager]]: of that channel, or the one who has been there longest'],
                ['[[sponsors|Sales]], [[marketing]], [[research]]', 'The head of that department, or else someone who works in it'],
                ['The library and bought [[content-market|content]]', 'The head of Production ([[managers]]), or else a channel manager'],
                ['Your people: [[morale]], strikes, [[poaching|rival offers]], courses','A [[staff|recruiter]]'],
                ['Dirt, breakdowns and failures ([[upkeep]])', 'A cleaner, a technician or the maintenance staff'],
                ['[[milestones|Milestones]], the [[dividends|dividend]], being in the red and [[loans|bankruptcy]]','[[tabby-loid|Uncle Tabby]], tabby@loid-enterprises.eth'],
                ['[[history|Sports events, elections and recessions]], rivals, and anything nobody is hired for yet', '[[penny-cash|Penny Cash]], penny@loid-enterprises.eth'],
              ],
            },
          },
        ],
      },
      {
        heading: 'Which news',
        body: [
          '“Which news” in the Inbox lists thirteen groups, each with a tick: sales offers, sales reports, HR employee updates (illness, leave, retirement and death), breaking news, milestones, audience reports, minutes, the monthly report, the channel managers’ advice, research, upkeep, events in the country and rivals. Untick a group and you hear nothing of it: no e-mail, no notice, no toast. The choice belongs to your company and is saved with it.',
          'Trouble, a red e-mail, always comes through. E-mails already in the inbox stay, and switching a group on again does not bring back what was not sent. The game itself plays the same either way, but you hear less: without audience reports, nobody warns you when a show loses listeners; without the monthly report, nobody tells you who reached a new level; without milestones you lose Uncle Tabby’s thanks, though the pop-up stays; without sales offers the dot on Sales still shows when offers wait.',
        ],
      },
      {
        heading: 'To do',
        body: [
          '“To do” in the Inbox is your own to-do list, for what you still want to do next time. Write a line and press Add (or Enter), tick it off when it is done, or delete it. “Clear ticked” removes every line that is ticked off. The list holds up to 50 lines of 120 letters each. It is saved with your company, so it goes with an exported save.',
          'When you load a game that has open lines, a toast tells you how many are waiting and the Inbox opens on the list. The game itself never reads the list.',
        ],
      },
      {
        heading: 'Priority',
        body: [
          {
            list: [
              '**High** (red): trouble, and milestones.',
              '**Medium** (amber): warnings, news about one window, something starting in the country, and good news.',
              '**Low**: the rest of the e-mails, such as a weekly rating in which a show lost listeners. Low news has no toast: it only lands in the inbox.',
            ],
          },
          'The High filter shows only the e-mails that matter most; Unread, those you have not opened.',
          'Every e-mail opens with “Dear” and your name and ends with the sender’s name. The weekly ratings come in one e-mail: the averages, a line for each channel and a paragraph for each show that lost listeners, and then it is a warning. For a milestone, Uncle Tabby writes to thank you himself, and news of research comes from one of your researchers.',
        ],
      },
    ],
    seeAlso: ['the-screen', 'tabby-loid', 'penny-cash'],
  },

  saving: {
    title: 'Saving and settings',
    category: 'start',
    summary: 'Saves, the autosave, the difficulty and the options.',
    sections: [
      {
        body: [
          'A game is saved in one of **ten slots**, under a name you type. Save in the Settings window (or Ctrl+S) writes to the game’s own slot; a game that has none goes to the first empty slot. The main menu can save in any slot, load a game or start a new one. A full slot is only replaced when you choose it and say yes. The game waits while you are in the main menu.',
          'To keep two games side by side, save each in a slot of its own, say slot 1 and slot 2. Starting a new game overwrites nothing.',
          'With **autosave** on, the game also saves itself at the start of every month, in a slot of its own that your saves don’t overwrite. There is one autosave for all your games: it holds the one you played last. A game loaded from the autosave gets a slot the first time you save it. Saves from before the slots moved into them; any that did not fit are listed as older saves, and can be loaded and deleted.',
        ],
      },
      {
        heading: 'Difficulty',
        body: [
          'The difficulty is chosen when a game starts and stays with it. It sets the money a company starts with, what things cost, how good the shows of your [[rivals]] are, and what Uncle Tabby sends for a [[levels|level]]. **Costs** are rent, salaries, license prices and fees, and what titles and sports rights cost on the [[content-market]]; the prices elsewhere in this wiki are those of normal and of a headquarters in Coaxia: rent and salaries are lower in a smaller region, in line with its people (never below a fifth), and license prices follow the people of the region they are for.',
          {
            table: {
              head: ['Difficulty', 'Starting money', 'Costs', 'Rival show quality', 'For a level', 'In short'],
              rows: DIFFICULTIES.map((d) => [
                d[0]!.toUpperCase() + d.slice(1),
                euro(STARTING_MONEY[d]),
                percent(DIFFICULTY_COSTS[d]),
                percent(RIVAL_DIFFICULTY[d]),
                percent(MILESTONES.rewardScale[d]),
                { easy: 'One good channel is enough to live on.', normal: 'One channel in one region doesn’t last: grow in the first years.', hard: 'A company that doesn’t grow goes under.' }[d],
              ]),
            },
          },
        ],
      },
      {
        heading: 'Options',
        body: [
          { list: ['**Color scheme:** by the time of day, light or dark. By the time of day, the default, it is light while the sun is up on the office clock and dark before sunrise and after sunset; the sun sets early in winter and not at all in midsummer, when the office day ends before dark. That clock runs through one working day in a month ([[time]]), so in winter the screen turns dark in the second half of the month.', '**Sound volume:** the clicks, furniture being put down, and a short jingle for news and milestones.', '**Office volume:** the sounds of the rooms (typing, phones, the studio audience, the canteen, repairs) and of the town and its train. They get louder where the view looks and the closer you zoom in.','**Reduce motion:** stops the newspaper sliding in and people walking.', '**Penny Cash:** send the [[penny-cash|tutorial]] away or call it back.', '**Check for a new version** (in the desktop app): when the game starts it asks the game’s releases on GitHub whether there is a newer version, and the main menu then says so, with what changed and where to download it. Nothing about you or your games is sent.'] },
        ],
      },
    ],
    seeAlso: ['the-screen', 'rivals'],
  },

  // --- Office and staff ---

  office: {
    title: 'The office',
    category: 'company',
    summary: 'Rooms, floors and rent.',
    facts: [
      ['Building a room', `${euro(BUILD_COST_PER_TILE)} per tile, once`],
      ['Rent', `${euro(RENT_PER_TILE)} per tile a month, on normal`],
      ['Second floor', `at company level ${FLOOR_LEVEL[2]}`],
      ['Third floor', `at company level ${FLOOR_LEVEL[3]}`],
      ['Fourth floor', `at company level ${FLOOR_LEVEL[4]}`],
      ['Fifth floor', `at company level ${FLOOR_LEVEL[5]}, in town`],
      ['Sixth floor', `at company level ${FLOOR_LEVEL[6]}, in town`],
      ['In the countryside', `${BUILDINGS.fields.floors} longer floors instead of ${BUILDINGS.standard.floors}: in Aerial Fields a U round the parking lot, in Amplify Hills a long wing with a wing at each end reaching north round the lake`],
    ],
    sections: [
      {
        body: [
          `Your company has floors in an office building, and builds its own rooms on them. “Room” at the bottom left of the office starts one: choose what kind of room it is, and its outline appears on the floor in the next free place, at the usual size for its kind, with a door. To have it elsewhere or another size, drag a rectangle of your own and click one of its walls for the door; “Propose a place” goes back to the game’s proposal. What still stands in the way of building is said above the Build button. Once a kind is chosen the kinds fold away and a card shows its size, the smallest size, the cost and the rent; its cross (or Esc) goes back to the kinds, and Esc once more stops. A checkmark and a cross appear above the outline: the checkmark builds the room, the cross clears the outline so you can draw it again. Whatever floor you leave open is corridor, which costs nothing.`,
          `Building a room costs ${euro(BUILD_COST_PER_TILE)} a tile, once. From then on its rent is ${euro(RENT_PER_TILE)} a month for every tile on normal ([[saving|difficulty]]), paid day by day.`,
          `A room is a rectangle of at least ${ROOM_MIN_SHORT} by ${ROOM_MIN_LONG} tiles (a switch room may be as small as ${roomMin('switchRoom').short} by ${roomMin('switchRoom').long}). Rooms may stand wall to wall but not through each other, and a door has to open onto the corridor. Every room has to stay within reach of the stairs and the lifts: the game refuses a room that would close another one off.`,
          'The **kind** of a room decides what [[furniture]] goes in it. It can be changed as long as the room is empty. A room can also be given another shape or another door, as long as its furniture still fits: floor it gains is paid for like new, floor it gives up brings nothing back. An empty room can be taken away again.',
          `Two rooms of the same kind that stand wall to wall can be **joined** (since 0.19.0): open the panel of one and, on its Configure tab, press the name of the other under “Join with…”. They need at least ${JOIN_MIN_WALL} tiles of wall in common. The wall between them comes down and they are one room, an L or a T if they were not the same size. It costs nothing, and the rent stays what the two cost. The room you joined into keeps its name and door; the other door is closed up. A joined room can’t be drawn again, and not joined to a third: to change it, take it away and build again.`,
        ],
      },
      {
        heading: 'Kinds of room',
        body: [
          {
            table: {
              head: ['Room', 'What it is for', 'Needs, before it can be used'],
              rows: (Object.keys(ROOM_TYPE_NAMES) as RoomType[]).map((type) => [
                ROOM_TYPE_NAMES[type],
                ROOM_TYPE_NOTES[type],
                type === 'office' ? 'A workstation per member of the office staff' : type === 'writersRoom' ? 'A story board, and a writer’s place per writer' : type in TV_KIT_ROOMS ? `${checklist(type)}; the control desk and the audio mixer in its control room next door` : checklist(type),
              ]),
            },
          },
          'A room’s panel shows its checklist on the Checklist tab: what is there and what is still missing. Pieces are placed from the Furnishing tray, not from the panel: pick one and then the spot in the room yourself.',
        ],
      },
      {
        heading: 'The building',
        body: [
          'At the head of every floor, beside the entrance, are the stairs and the lifts (in most towns the entrance is on the west side; in Transponder Valley, Aerial Fields and Amplify Hills it faces south, in Skywave Beach north). On the ground floor the hall between them is the **reception**, which comes with the building and costs no rent; behind the stairs and the lifts are the rooms where technicians and cleaners wait for work. The floors above have only a hallway there.',
          `The second floor opens at company [[levels|level]] ${FLOOR_LEVEL[2]}, the third at level ${FLOOR_LEVEL[3]}, the fourth at ${FLOOR_LEVEL[4]}, the fifth at ${FLOOR_LEVEL[5]} and the sixth at ${FLOOR_LEVEL[6]}. A floor that is not open yet can be looked at, with a note of when it opens, but nothing can be built on it.`,
          'Above the top floor is the **roof**, one floor up from the top floor, reached with the arrow buttons or Page Up. The antenna the company broadcasts from stands there, and a satellite dish beside it once the satellite uplink is [[research|researched]]. They come with the building; nothing on the roof is bought or built. The cables you draw come up to them through a shaft by the stairs ([[headquarters]]).',
          'The **parking lot** is part of the building’s grounds, which you see in the town of the office view (in Coax City it is the courtyard of the U, with a green and a fountain between its two strips of bays): staff and hosts park their cars there, and a zone marked “Vans” is kept for the vans of the company ([[news-van]]). It levels up with the building: each floor that opens adds bays, to the cars and to the van zone, until the whole lot is open. A bay you give to a manager has a name board at its head, and nobody else parks there ([[managers]]).',
          `Not every building is the same. In [[coaxia]] it has ${BUILDINGS.courtyard.floors} floors, each a U of 37 by 37 tiles around a courtyard: three times the size of a floor in another town. The stairs, the lifts and the reception are in the middle of the west wing, with the entrance on the west face, and the parking lot is in the courtyard, where nothing can be built. Cars drive in from the street on the east side, and their drivers walk across the green to a door on the courtyard side. Rooms are proposed in the north wing first, then the south wing, then the west wing. In [[transponder-valley]] it has ${BUILDINGS.valley.floors} floors of 37 by 21 tiles, all of the block of the drawing: the stairs, the lifts and the reception are in its south-east corner with the entrance on the street to the south, where the bus stops. The parking lot is behind the building, to the north, so the cars' drivers walk round its east corner to the door. In [[aerial-fields]] it has ${BUILDINGS.fields.floors} floors, each a U about 100 tiles wide: two long wings with the stairs, the lifts and the reception between them, and two shorter wings reaching south round the parking lot. The entrance faces south, into the U, and the parking lot is between the legs, so the cars' drivers have only a short walk to the door; the bus stops on the road beyond. The first ${BUILDINGS.fields.plan.length} rooms are in the north half of the east wing, and the rooms you add are proposed along the wings, then down the two legs. In the other towns it has ${BUILDINGS.standard.floors} floors with ${BUILDINGS.standard.plan.length} rooms each. A company that starts in [[amplify-hills]] gets a longer building of ${BUILDINGS.long.floors} floors with ${BUILDINGS.long.plan.length} rooms each: more room on every floor from the first day, and no fifth or sixth floor.`,
        ],
      },
    ],
    seeAlso: ['furniture', 'studios', 'upkeep', 'morale'],
  },

  headquarters: {
    title: 'Headquarters and master control',
    category: 'company',
    summary: 'What a company needs before it goes on the air, and the way its channels go out to the antenna.',
    facts: [
      [FURNITURE.ceoDesk.name, euro(FURNITURE.ceoDesk.cost)],
      [FURNITURE.receptionDesk.name, euro(FURNITURE.receptionDesk.cost)],
      [FURNITURE.mcrDesk.name, euro(FURNITURE.mcrDesk.cost)],
      [FURNITURE.monitorWall.name, euro(FURNITURE.monitorWall.cost)],
      ['A technician at master control', `${percent(MASTER_CONTROL.crew)} of their day`],
    ],
    sections: [
      {
        body: [
          `Nothing goes on the air until the company has a **${ROOM_TYPE_NAMES.ceoOffice}** with your desk in it, and a **${lower(FURNITURE.receptionDesk.name)}** in the reception, the hall that comes with the building on the ground floor (since 0.16.0). They are the first steps of [[penny-cash|Penny’s]] first weeks, after a look around. A CEO’s office can be small: rent goes by the tile.`,
          `A game from before 0.16.0 that lacked either got ${GRACE.days} days to put them in, and the news said until when.`,
        ],
      },
      {
        heading: 'The master control room',
        body: [
          `Every channel goes out through a **${lower(ROOM_TYPE_NAMES.masterControl)}**: a room with a ${lower(FURNITURE.mcrDesk.name)} and a ${lower(FURNITURE.monitorWall.name)}, where a technician sees every channel out. One room serves all your channels, and a narrow one is enough. Its desk takes ${percent(MASTER_CONTROL.crew)} of a technician’s day, before anything else they do ([[upkeep]]). Penny has it built after the studio and points out the Cables view, and the technician hired after the cleaner.`,
          'Without a master control room that has both pieces, or without a technician to work it, every channel is off the air, and its panel says why.',
          `A game from before 0.16.0 that was on the air got ${GRACE.days} days to build one.`,
        ],
      },
      {
        heading: 'Cables',
        body: [
          'Cables are yours to draw (since 0.24.0). A cable you have not drawn carries nothing. A TV studio needs a line from each of its cameras to the video mixer of its control room, one from each ceiling microphone to the audio mixer there, and from the video mixer and the audio mixer to the master control room. A radio studio needs one line to the master control room, or two when it borrows the audio mixer of a control room next door. And the master control room needs one to the antenna, up a shaft by the stairs. The dish comes with the satellite uplink ([[research]]); its cable is yours to draw as well, but nothing stops without it.',
          '“Cables”, in the menu, opens a drawing board with the cables floor by floor, from the cameras to the antenna. Drag from one point to another, or click one and then the other: the points a line can go to light up. A line that does not belong is refused, with the reason. Click a line to select it, then press Remove (or Delete) to take it away. A point that still needs a line has a yellow mark, and the Cables button in the menu shows how many cables are left to draw. The drawing is split into tabs: Studios, with one tab for each studio, then MCR and Distribution, and each tab says how many cables are left to draw in it. Plus, minus and Fit change the size, and dragging the background moves the drawing. Below the drawing, a list says where each studio goes. A cable is green while it carries a channel on the air, red where it should carry one that can’t go out, and grey while nothing goes through it.',
          'While Cables is open, the office shows every line you have drawn, from piece to piece, up the shaft to the roof. A line that still has to be drawn ends in a loose cable with a yellow plug, and a studio that is not connected has a loose cable coiled at its door. A round plug floats over each piece: click one, then the one the cable goes to. The plugs it can go to light up; Escape lets go. The plug you picked stays picked when you change floors, so you can pick master control and go up to the roof to click the antenna. Click a drawn cable in the office and press Remove to take it away.',
          `A **${lower(ROOM_TYPE_NAMES.switchRoom)}** (since 0.25.0) is a small room, ${roomMin('switchRoom').short} tile by ${roomMin('switchRoom').long}, with a ${lower(FURNITURE.switchBoard.name)} (${euro(FURNITURE.switchBoard.cost)}). Master control takes the lines of every mixer and radio studio within ${SWITCH_BOARD.reach} tiles of it on its own floor. One that is further away, or on another floor, goes to a switch board within ${SWITCH_BOARD.reach} tiles on its own floor instead, and the board has one line on to master control, from any floor. A mixer or radio studio takes one line to a board; the board you pick is yours, and a board that is sold takes its lines with it. The cameras and ceiling microphones stay on their mixers. A studio with no switch board in reach gets a warning from Penny. A switch board wears like other equipment. A broken one carries nothing, and the studios wired through it are off the air until a technician repairs it. Technicians see to a worn board first. A mixer drawn to two boards in reach keeps going when one breaks. A game from before 0.25.0 keeps its direct lines for ${GRACE.days} days. A security camera within ${SWITCH_BOARD.reach} tiles of a board can be wired to it too, and the board has one line on to the security room, next to the one to master control; a broken board blinds the cameras behind it.`,
          `**Servers** (since 0.25.0). Once Personal computer is [[research|researched]], and after ${GRACE.days} days to get ready, every licensed channel needs a **${lower(FURNITURE.serverRack.name)}** in a [[content-market|library]], with a line from the rack to master control in Cables: a rack carries ${SERVERS.channelsPerRack} channel, and a channel with no server is off the air (the one started last loses its rack first). A rack also serves up to ${SERVERS.pcsPerRack} PCs, the workstations and writer’s places of tier 3 or more. A PC is drawn straight to a rack within ${SWITCH_BOARD.reach} tiles on its own floor, or to a switch board in reach, which has a line on to a rack. A PC with no server works like an electric typewriter (tier ${SERVERS.unservedTier}). A rack wears like other equipment, and a broken one carries nothing; technicians see to a worn rack first. Racks serve the [[streaming]] service only when they are drawn to master control too.`,
          'A studio that is not connected to master control makes nothing that can go out, and a master control room with no cable to the antenna takes every channel off the air. The schedule and the channel say why. New equipment starts unconnected, also a camera that replaces one you sold. Drawing and removing a cable is free and takes no time. From level 13 a “Connect this studio” button in the drawing draws every cable of one studio up to master control; the line from master control to the antenna stays yours. A game from before 0.24.0 loads with every cable drawn.',
        ],
      },
      {
        heading: 'Off the air for a week',
        body: [
          `A channel that has been off the air for ${OFF_AIR_WARNING.days} days in a row gets a warning in the news, saying why: no manager, no license, no master control room. So does a show on the schedule of a channel on the air that has not gone out for as long, because it has no host, no studio, or its team is on strike. It is said once, until it goes out again.`,
        ],
      },
    ],
    seeAlso: ['office', 'studios', 'channels', 'upkeep'],
  },

  furniture: {
    title: 'Furniture and equipment',
    category: 'company',
    summary: 'What can be placed, what it costs and how it ages.',
    facts: [
      ['Sold in its first week', 'Its whole price back'],
      ['Sold later', `${percent(FURNITURE_WORTH.used)} of its price, falling to ${percent(FURNITURE_WORTH.floor)} over ${FURNITURE_WORTH.years} years, less wear`],
      ['Moving and turning', 'Free'],
      ['Storing', 'Free; stored pieces don’t wear'],
      ['Each newer version', `+${percent(TIERS.costPerTier)} of the first price`],
    ],
    sections: [
      {
        body: [
          'Furniture is bought from **Catalog** in the bar at the bottom, which groups the kinds of room into offices, studios, production and morale, with the furniture that goes in each, or from the list in a room’s panel. With a room selected, it opens at its kind. A piece is placed on the tiles of a room of the right kind: point at a free spot and click, or take it there with the arrow keys and press Enter. R turns it. Select a placed piece and press I to put it in storage. The floor in front of a door stays clear: nothing can be placed there, and a door can’t be moved to where something stands.',
          'Some pieces hang on a wall or from the ceiling (0.25.0). They take no floor and block nobody: you can walk and sit under them. A piece on a wall hangs on the inside of a wall, never where a door is: point near the wall you want and it hangs on the one nearest the pointer. R moves it to the next wall of its tile. Two pieces can’t hang in the same place on a wall, and a wall that comes down, or is moved, needs its pieces moved or stored first.',
          'Click a piece in the office and a small window opens beside it, to **sell** it, **turn** it, **move** it, **store** it or leave it be. Moving, turning and storing cost nothing, and a piece can be moved to any room that takes its kind, on any floor: pick it up, change floor from the bar above the office, and put it down. A stored piece is out of the office, in no room and on no floor, and keeps its version and its wear. It is kept in the **Inventory** (the third button at the bottom left of the office), where it can be placed in any room that takes it, or sold. If you have several of one kind stored (same piece, same version), the next one is on the pointer as soon as you put one down, so you can place them one after another; Escape or Done stops. It doesn’t wear while it is stored, but it still gets older, and counts towards the worth of your company. A room can be given up or changed once its furniture is sold or stored.',
          `A piece is worth less as it gets older. Sold within ${FURNITURE_WORTH.graceDays} days of buying, it gives its whole price back, so a piece bought by mistake costs nothing. After that it is second-hand: it brings ${percent(FURNITURE_WORTH.used)} of its price, and that falls evenly to ${percent(FURNITURE_WORTH.floor)} over ${FURNITURE_WORTH.years} years. What is worn brings less still. Furniture counts towards the worth of your company for what it would sell for.`,
          'Some pieces come in newer versions (tiers) that [[research]] unlocks. The catalog lists those with a lock until then. New pieces are always bought at the best version you have researched; a room’s panel can upgrade what stands there, on its Checklist tab.',
        ],
      },
      {
        heading: 'The pieces',
        body: [
          {
            table: {
              head: ['Piece', 'Goes in', 'Tiles', 'Price', 'Wears out'],
              rows: furnitureTypes()
                .filter((type) => !type.startsWith('mod:') && !furnitureSpec(type).retired)
                .map((type) => {
                  const spec = furnitureSpec(type);
                  const tiles = spec.mount === 'wall' ? `On the wall, ${spec.w} wide` : spec.mount === 'ceiling' ? `Ceiling, ${spec.w} × ${spec.h}` : `${spec.w} × ${spec.h}`;
                  return [spec.name, spec.rooms.length > 6 ? 'Every room' : spec.rooms.map((r) => ROOM_TYPE_NAMES[r]).join(', '), tiles, euro(spec.cost), spec.durable ? 'No' : 'Yes'];
                }),
            },
          },
        ],
      },
      {
        heading: 'Wear',
        body: [
          `Workstations, studio equipment and switch boards lose ${WEAR.perDay} points of condition a day, out of 100. At 0 a piece is broken: nobody can work at a broken workstation, and one broken piece in a studio halves the studio ([[studios]]). A technician repairs the most worn piece each day ([[upkeep]]).`,
          'Shelves, tables, plants and the like never break.',
        ],
      },
      {
        heading: 'Comfort',
        body: [
          `Plants (a ${FURNITURE.planter.name.toLowerCase()}, a ${FURNITURE.rubberPlant.name.toLowerCase()}, a ${FURNITURE.cactus.name.toLowerCase()}), couches, TV screens, radios, filing cabinets and dressers make a room nicer. Each adds ${COMFORT.perPiece} to the [[morale]] of the people who work there; an aquarium counts as ${FURNITURE.aquarium.comfort} of them. The best ${COMFORT.maxPieces} pieces of a room count.`,
          `From ${BARE.from} staff a workroom should have ${BARE.comfort} comfort points and a bin (an aquarium covers both points). Each one missing costs the people there ${BARE.perMissing} [[morale]], and they say so. Once a head of Facilities is at work ([[managers]]), the Recommendations in the Office window list what each room lacks, with the price and who it helps, and a piece for a job where those people sit, such as a sales chart or a production calendar.`,
          `Paintings hang on the wall of a workroom or the reception and give the people who work there ${DECOR.printSmall}, ${DECOR.oilPainting} or ${DECOR.oldMaster} [[morale]] points (a ${FURNITURE.printSmall.name.toLowerCase()}, a ${FURNITURE.watercolour.name.toLowerCase()} or a ${FURNITURE.concertPoster.name.toLowerCase()} for the first; an ${FURNITURE.oilPainting.name.toLowerCase()} or an ${FURNITURE.oilLandscape.name.toLowerCase()} for the second; an ${FURNITURE.oldMaster.name.toLowerCase()}). Paintings add up, on top of the comfort pieces, but they are not comfort pieces: a bare room still wants its plants.`,
          `Once Flat screens is researched ([[research]]), a ${FURNITURE.flatScreen.name.toLowerCase()} can hang on the wall of an office, a management office, the CEO’s office or a canteen. It gives the people who work there ${DECOR.flatScreen} [[morale]] points, or everyone the canteen serves. One screen counts in a room, on top of the paintings.`,
        ],
      },
      {
        heading: 'Pieces that help',
        body: [
          'Some small pieces do more than look nice (0.16.0). One of each counts in a room, except paintings, which all count:',
          {
            table: {
              head: ['Piece', 'Where', 'What it does'],
              rows: [
                [FURNITURE.calendar.name, 'An office, on the wall', `The production staff who work there get ${percent(DECOR.calendar)} more done`],
                [FURNITURE.printSmall.name, 'An office or reception, on the wall', `The people who work there get ${DECOR.printSmall} morale point; paintings add up`],
                [FURNITURE.watercolour.name, 'An office or reception, on the wall', `The people who work there get ${DECOR.printSmall} morale point; paintings add up`],
                [FURNITURE.concertPoster.name, 'An office or reception, on the wall', `The people who work there get ${DECOR.printSmall} morale point; paintings add up`],
                [FURNITURE.oilPainting.name, 'An office or reception, on the wall', `The people who work there get ${DECOR.oilPainting} morale points; from level ${FURNITURE.oilPainting.level}`],
                [FURNITURE.oilLandscape.name, 'An office or reception, on the wall', `The people who work there get ${DECOR.oilPainting} morale points; from level ${FURNITURE.oilLandscape.level}`],
                [FURNITURE.oldMaster.name, 'An office or reception, on the wall, two tiles wide', `The people who work there get ${DECOR.oldMaster} morale points; from level ${FURNITURE.oldMaster.level}`],
                [FURNITURE.flatScreen.name, 'An office, management office, CEO’s office or canteen, on the wall', `The people who work there, or eat there, get ${DECOR.flatScreen} morale points; one counts; needs the Flat screens research`],
                [FURNITURE.salesChart.name, 'An office',`The sales staff who work there work ${percent(DECOR.salesChart)} better`],
                [FURNITURE.campaignBoard.name, 'An office, on the wall', `The marketing staff who work there work ${percent(DECOR.campaignBoard)} better`],
                [FURNITURE.researchBoard.name, 'An office, on the wall', `The researchers who work there get ${percent(DECOR.researchBoard)} more done`],
                [FURNITURE.printer.name, 'An office', `Every marketing campaign costs ${percent(DECOR.printer)} less; one printer is enough`],
                [FURNITURE.bin.name, 'Any room', `The room gets dirty ${percent(DECOR.bin)} more slowly`],
                [FURNITURE.dishwasher.name, 'A canteen', `The canteen gets dirty ${percent(DECOR.dishwasher)} more slowly`],
                [FURNITURE.flipChart.name, 'A meeting room', `A meeting there lifts morale ${percent(DECOR.flipChart)} more`],
                [FURNITURE.recordingBooth.name, 'An audio room', `The radio shows of its audio engineer’s station are ${percent(DECOR.recordingBooth)} better: jingles`],
                [FURNITURE.recordShelves.name, 'A radio studio', `The Top 40, rock and classical shows made there are ${percent(DECOR.recordShelves)} better; one set counts`],
              ],
            },
          },
        ],
      },
      {
        heading: 'What a piece can do',
        body: [
          'A piece made for the game (0.21.0) can do any of these. Only the strongest boost of a kind counts in a room, so ten of one piece do no more than one; for a boost that reaches the floor, it is the strongest on the floor. A piece costs at least the lowest price shown for what it gives, and less of a boost costs less.',
          {
            table: {
              head: ['Kind', 'What it does', 'The most', 'Lowest price at the most'],
              rows: [
                ['Skill', 'The staff of one role who work in the room get more done', percent(BOOSTS.skill.max), euro(BOOSTS.skill.minCost)],
                ['Campaign cost', 'Every marketing campaign costs less', percent(BOOSTS.campaignCost.max), euro(BOOSTS.campaignCost.minCost)],
                ['Dirt, any room', 'The room gets dirty more slowly', percent(BOOSTS.dirt.max), euro(BOOSTS.dirt.minCost)],
                ['Dirt, one kind of room', 'The same, in a room of the kind named', percent(BOOSTS.dirtRoom.max), euro(BOOSTS.dirtRoom.minCost)],
                ['Meeting morale', 'A meeting in the room lifts morale more', percent(BOOSTS.meetingMorale.max), euro(BOOSTS.meetingMorale.minCost)],
                ['Recorded', 'The radio shows of the audio engineer beside it are better', percent(BOOSTS.recorded.max), euro(BOOSTS.recorded.minCost)],
                ['Quality of genres', `The shows of up to ${BOOSTS.genreQuality.genres} genres made in the studio are better`, percent(BOOSTS.genreQuality.max), euro(BOOSTS.genreQuality.minCost)],
                ['Morale, room', 'Morale points for the people who work in the room', `${BOOSTS.moraleRoom.max} points`, euro(BOOSTS.moraleRoom.minCost)],
                ['Morale, floor', 'Morale points for everyone who works on the floor', `${BOOSTS.moraleFloor.max} point`, euro(BOOSTS.moraleFloor.minCost)],
                ['Wear', 'Every piece in the room wears out more slowly', percent(BOOSTS.wear.max), euro(BOOSTS.wear.minCost)],
                ['Audience', 'Counts as one more block of studio audience, up to the two blocks that seating gives', percent(BOOSTS.audience.max), euro(BOOSTS.audience.minCost)],
              ],
            },
          },
        ],
      },
    ],
    seeAlso: ['mods', 'office', 'studios', 'research', 'upkeep'],
  },

  mods: {
    title: 'Making furniture',
    category: 'company',
    summary: 'Make pieces of furniture of your own, in the desktop app, and play with them.',
    facts: [
      ['Where', 'The desktop app only'],
      ['Most tiles', `${MODS.maxTiles} × ${MODS.maxTiles}`],
      ['Price', `${euro(MODS.price.min)} to ${euro(MODS.price.max)}`],
      ['Own model', `A GLB file of at most ${MODS.modelBytes / 1_000_000} MB and ${count(MODS.triangles)} triangles`],
    ],
    sections: [
      {
        body: [
          'In the desktop app you can make pieces of furniture of your own, or change the game’s, and put them in your office. The browser version has no mods. Open **Furniture editor** on the main menu.',
          `In the editor you set the size of the piece in tiles (at most ${MODS.maxTiles} by ${MODS.maxTiles}), what it is made of, where people sit, stand or work, the rooms it can stand in, its name, its price (from ${euro(MODS.price.min)} to ${euro(MODS.price.max)}) and what it does for the office. It is made of boxes and cylinders, of the models that come with the game, or of a model of your own: a GLB file with everything inside it, no compression, at most ${MODS.modelBytes / 1_000_000} MB and ${count(MODS.triangles)} triangles. A piece has at most ${MODS.parts} parts and ${MODS.spots} places for people. The part you pick in the form or click in the picture is lit in the picture, even behind other parts. A part can be set to show only while someone is at one of the places for people, like a plate at a seat or the light of a screen; the picture shows it when you show a person at each place. The editor says what is wrong with a piece before it lets you save it.`,
          'A piece you save goes in your **mods folder**: **Settings** shows where it is, and lists the pieces in it, with a button to remove each. A piece in the folder is in the catalog of every new game, marked **Mod**, and in the room panel and the Inventory. **Export** makes a file of one piece, to give to someone else; **Import** opens a file that someone gave you. A file that is no good is refused, with the reason.',
        ],
      },
      {
        heading: 'What a piece can do',
        body: [
          'A piece can have up to 4 boosts, from the list under [[furniture]]. Each kind has a most it may give, and a lowest price for it, so a strong piece costs money. Only the strongest of a kind counts in a room. A piece you make is just furniture: it never takes the place of a desk for a role, or of a piece a studio needs.',
        ],
      },
      {
        heading: 'Games and mods',
        body: [
          'A game keeps a copy of the numbers and parts of every mod piece it uses, in its save. If you change a piece in the editor, the games that already have it keep the old one, so what is placed still fits; new games use the new one. If the mod is deleted, the game still loads, and the piece still works and can be sold. A piece with a model of its own is drawn as a plain box then, as the model is not kept in the save, unless the model is still in your mods folder.',
          'A save that has a mod piece with no copy and no mod, or a copy that is not good, is refused, with the name of the piece.',
        ],
      },
      {
        heading: 'Event packs',
        body: [
          `An event pack is one file with **breaking stories**, **dilemmas** ([[dilemmas]]) or both, written by a player. There is no editor: you write the file as JSON, best by starting from the game’s own. In **Settings**, **Export the game’s events** saves the game’s stories and dilemmas as a pack (\`broadcast-empire.events.json\`). Change them, give the pack an id and a name of your own, and **Import an event pack** puts it in your mods folder (\`mods/events/<id>/\`). A file that is no good is refused, with the reason.`,
          'A pack looks like this: `format` (1), `id` (lower-case letters, digits and -), `name`, and the lists `stories` and `dilemmas`. A story has an `id`, `major`, `light`, a `genre` (economy, politics, sports, culture, entertainment, crime or investigative), a `headline`, and the years it can break in (`from` and `to`, both or neither). A dilemma has an `id`, a `title`, a `text`, who `asks` (a staff job and grade, a host with a `minFame`, `penny` or `tabby`), optional `from`, `to`, `months` (like [6, 8]) and `again` (years before it can come back), two `choices` (each with a `label`, a `result` and a list of `effects`) and a `decline` text.',
          'A headline can hold {place}, {kingdom}, {landmark} and {name}, once each. A dilemma’s texts can hold {president}, {vicePresident}, {person} (who asks), {channel} and {company}; a button’s label holds none.',
          `The effects are the ones the game’s own dilemmas have: money (in days of income), prestige, morale (for everyone, your hosts or the person who asks), fame, an audience lift or drop for some days, a story, a snap election, free licences and a person leaving. A pack may not go further than money of ${MODS.events.money} days, prestige of ${MODS.events.prestige}, morale of ${MODS.events.morale}, fame of ${MODS.events.fame}, an audience change of ${MODS.events.audiencePercent}% for ${MODS.events.audienceDays} days, ${MODS.events.freeLicences} licenses at no cost, 4 effects to a choice, ${MODS.events.stories} stories and ${MODS.events.dilemmas} dilemmas to a pack, and ${MODS.events.bytes / 1000} kB.`,
          'A pack only adds: it never takes away or changes a story or dilemma of the game’s own. You choose the packs when you start a new game, in the form under the headquarters. The game keeps its own copy of the packs it started with, so changing or removing a pack later changes nothing in a game that is running, and a dilemma that waits for your answer still works. To use a new pack, start a new game.',
        ],
      },
    ],
    seeAlso: ['furniture', 'saving', 'dilemmas', 'breaking-news'],
  },

  studios: {
    title: 'Studios',
    category: 'company',
    summary: 'Where shows are made, and what makes a studio good.',
    sections: [
      {
        body: [
          'A produced show is made in a studio of the kind its genre asks for ([[genres]]). A studio makes one show per time slot, so two shows in the same slot on different channels need two studios. A show made in advance ([[television]]) is shot in the slots where its studio is free: the free slots are what keep its can full.',
          'A studio can be used once everything on its checklist stands in it ([[office]]).',
        ],
      },
      {
        heading: 'Studio level',
        body: [
          'A studio’s level is one of the three things that make a show’s quality ([[ratings]]). It compares the version of the studio’s equipment with what your [[rivals]] use that year: equipment that is behind lowers it, equipment ahead of its time raises it a little.',
          {
            list: [
              `One broken piece of equipment brings the studio to ${percent(WEAR.brokenStudioLevel)} of its level.`,
              `A radio studio that has an audio mixer in a **control room** next door, in place of a mixing desk of its own, works ${percent(CONTROL_ROOM.studioLevel - 1)} better.`,
              `A TV studio whose control room nobody works goes out at ${percent(CONTROL_ROOM.unmanned)} of its level.`,
              'A dirty studio makes worse shows ([[upkeep]]).',
            ],
          },
        ],
      },
      {
        heading: 'Radio',
        body: [
          'A **radio studio** needs a mixing desk and an on-air light. A **radio talk studio** also needs a talk table for the guests, unless its mixing desk is of the second version or newer, which seats them itself. The mixing desk is for presenters who run their own desk: a studio can have a control room next door with an audio mixer instead, and it works a little better for it.',
          `${FURNITURE.recordShelves.name} (${euro(FURNITURE.recordShelves.cost)}) can stand in a radio studio besides: with the records at hand, the Top 40, rock and classical shows made there are ${percent(DECOR.recordShelves)} better. These are the shows that pay music royalties ([[money]]).`,
        ],
      },
      {
        heading: 'Television',
        body: [
          'Every TV studio needs cameras, lights (on stands, or from the ceiling from company level 8), a **ceiling microphone**, a **control room** of its own and one more piece, which says what is made there:',
          {
            list: [
              'the **talk show studio** around the talk show set;',
              'the **game show studio** around the game show decor, where two contestants play while the show is on;',
              'the **soap opera studio** around the soap opera decor, a pub, where a cast plays the soap while it is on;',
              'the **sitcom studio** around the sitcom decor, a coffee house, where a cast plays the sitcom while it is on;',
              'the **kids’ studio** around the kids’ show decor, a playroom;',
              'the **reality studio** around the reality decor, a house, with a **confession booth** beside it; its cast lives there while the show is on, and one of them is in the booth;',
              'the **news studio**, for the news and for sports, around a news desk.',
            ],
          },
          `The **control room** of a TV studio stands wall to wall with it, and belongs to that studio alone: it holds the ${lower(FURNITURE.controlDesk.name)} (${euro(FURNITURE.controlDesk.cost)}) and the ${lower(FURNITURE.audioMixer.name)} (${euro(FURNITURE.audioMixer.cost)}), which stand nowhere else, and a technician works them while the studio has shows on the schedule. A control room takes ${percent(CONTROL_ROOM.crew)} of a technician’s day, after the master control room ([[headquarters]]), and that time does not go to repairs ([[upkeep]]); a studio whose control room nobody works goes out at ${percent(CONTROL_ROOM.unmanned)} of its level. Build a control room with a TV studio on its floor and the game proposes the place beside it.`,
          `Each of those pieces stands in its own studio and nowhere else. The game show decor, the soap opera decor and the reality decor have to be [[research|researched]] first; until then their studios cannot be built. Audience seating fills with people while a show is on, or while a recorded show is shot, and makes a sitcom, a kids’ show or a game show ${percent(STUDIO_AUDIENCE.perBlock)} better for each block, up to ${STUDIO_AUDIENCE.maxBlocks}. A **speaker** (${euro(FURNITURE.speaker.cost)}) hangs on the wall and covers ${SPEAKERS.blocksEach} blocks of seating: a block that no speaker covers counts for ${percent(SPEAKERS.unheard)} of a block. See [[television]].`,
          `A **ceiling microphone** (${euro(FURNITURE.ceilingMic.cost)}) hangs over the set, one in most studios and two in a soap, a sitcom, reality TV and the event hall, and is cabled to the audio mixer in the studio’s control room. It wears out like the lights. A **ceiling spotlight** (${euro(FURNITURE.ceilingSpot.cost)}) counts as studio lights and takes no floor, so a studio can have stands and spotlights together; it opens at company level ${FURNITURE.ceilingSpot.level}. A game from before 0.25.0 gets ${GRACE.days} days to fit its microphones.`,
          `Two more rooms help the TV shows without making them. In an **editing room** the [[writers|video editors]] work, each at an editing desk. A **dressing room** with a make-up table and a clothes rail gets ${DRESSING.hostsPerTable} hosts of TV shows ready for every make-up table, the most famous first, and a host who is made up makes their show ${percent(DRESSING.bonus)} better. A dressing room can be set for one host in its panel: it makes up only them, its tables are not shared, and fans find a host with a room of their own ${percent(1 - DEMANDS.privateRoomCut)} harder to reach ([[hosts]]).`,
          'Until 0.14.0 sitcoms, kids’ shows and reality TV were made in a **production studio** without a set. In a game from before, that studio became the studio of the kind of show most made there, with its decor for free where it fit. Until 0.16.0 the control desk stood in the TV studio itself; a game from before got time to build each TV studio its control room, and a control desk can be moved there.',
        ],
      },
    ],
    seeAlso: ['furniture', 'shows', 'genres', 'television', 'headquarters'],
  },

  staff: {
    title: 'Staff',
    category: 'company',
    summary: 'Hiring, skill, salaries, experience and desks.',
    facts: [
      ['New candidates', 'The 1st of every month'],
      ['Shows per host', `${MAX_SHOWS_PER_HOST}: one slot a day (two for a back-up while the host they cover is ill)`],
      ['Shows per producer', `${MAX_SHOWS_PER_PERSON} at most`],
      ['Firing costs', `${SEVERANCE_MONTHS} month of salary, and a fine for a host within their contract`],
    ],
    sections: [
      {
        body: [
          'People are hired from the **hiring pool**, in the Staff window: pick a group (Hosts, Content, Management, Business or Support), then Hiring (for hosts, Host market). The same groups hold the list of your people, under Employed. The pool is new on the 1st of every month; whoever you don’t hire is gone. Each candidate has a **skill** from 1 to 100, and a salary that goes with it. The salaries below are those of normal; the [[saving|difficulty]] makes them lower or higher.',
          `Once more than ${CONTROLS_FROM} people work for you, the Staff window can sort everyone by skill, morale, shows, salary or the day they were hired, and hosts by fame (since 0.17.0). You can find someone by name, and show only those who need attention whose morale is under ${STRIKES.below}, or who are ill or on leave. The count on each tab is of those who match. Whoever is away today is listed in full on the HR tab, whatever the size of the company, with who stands in for them; a name takes you to that person’s row (since 0.23.1, moved in 0.25.0). Course, Coach, Promote and Fire are small icon buttons: hold the pointer over one to read what it does and what it costs.`,
        ],
      },
      {
        heading: 'Roles',
        body: [
          {
            table: {
              head: ['Role', 'What they do', 'Salary a month', 'In the pool'],
              rows: [
                ['Host', 'Presents shows ([[hosts]]).', `${euro(SALARY.host.min)}–${euro(SALARY.host.max)}`, `${CANDIDATE_POOL.host} best at radio genres, ${TV_HOST_CANDIDATES} at TV genres`],
                ['Production', 'Makes shows. Each genre needs a number of them ([[genres]]).', `${euro(SALARY.production.min)}–${euro(SALARY.production.max)}`, String(CANDIDATE_POOL.production)],
                ['Journalist', 'Makes news, sports and talk shows, in the place of production staff ([[journalists]]).', `${euro(SALARY.journalist.min)}–${euro(SALARY.journalist.max)}`, String(JOURNALIST_CANDIDATES)],
                ['Writer', 'Writes sitcoms, reality TV, soaps, kids’ shows and radio drama ([[writers]]).', `${euro(SALARY.writer.min)}–${euro(SALARY.writer.max)}`, String(WRITER_CANDIDATES)],
                ['Video editor', 'Edits produced TV shows ([[writers]]).', `${euro(SALARY.editor.min)}–${euro(SALARY.editor.max)}`, String(EDITOR_CANDIDATES)],
                ['Audio engineer', 'Keeps radio shows fresh for longer and makes promos and moods for their station ([[writers]]).', `${euro(SALARY.engineer.min)}–${euro(SALARY.engineer.max)}`, String(ENGINEER_CANDIDATES)],
                ['Music scheduler', 'Makes the music shows of a radio station that specialises in music more appealing ([[writers]]).', `${euro(SALARY.scheduler.min)}–${euro(SALARY.scheduler.max)}`, String(SCHEDULER_CANDIDATES)],
                ['Channel manager', 'Every channel needs one to broadcast ([[managers]]).', `${euro(SALARY.channelManager.min)}–${euro(SALARY.channelManager.max)}`, String(CANDIDATE_POOL.channelManager)],
                ['Department manager', 'Makes a department better ([[managers]]).', `${euro(SALARY.manager.min)}–${euro(SALARY.manager.max)}`, String(CANDIDATE_POOL.manager)],
                ['Sales', 'Brings in [[sponsors|sponsor offers]].', `${euro(SALARY.sales.min)}–${euro(SALARY.sales.max)}`, String(CANDIDATE_POOL.sales)],
                ['Marketing', 'Runs one [[marketing|campaign or social media account]] at a time.', `${euro(SALARY.marketing.min)}–${euro(SALARY.marketing.max)}`, String(CANDIDATE_POOL.marketing)],
                ['R&D', 'Earns [[research]] points.', `${euro(SALARY.researcher.min)}–${euro(SALARY.researcher.max)}`, String(CANDIDATE_POOL.researcher)],
                ['Cleaner', 'Cleans the dirtiest room ([[upkeep]]).', `${euro(SALARY.cleaner.min)}–${euro(SALARY.cleaner.max)}`, String(CANDIDATE_POOL.cleaner)],
                ['Technician', 'Repairs worn equipment ([[upkeep]]).', `${euro(SALARY.technician.min)}–${euro(SALARY.technician.max)}`, String(CANDIDATE_POOL.technician)],
                ['Maintenance', 'Fixes the lighting and the heating ([[upkeep]]).', `${euro(SALARY.maintenance.min)}–${euro(SALARY.maintenance.max)}`, String(CANDIDATE_POOL.maintenance)],
                ['Cook', 'Cooks hot meals in the canteen ([[morale]]).', `${euro(SALARY.cook.min)}–${euro(SALARY.cook.max)}`, String(COOK_CANDIDATES)],
                ['Post room clerk', 'Sorts the post ([[morale]]) and, with the time left, the hit list’s requests ([[call-centre]]) and the goods of the gift shop ([[money]]). Each clerk has a task: everything, letters, packages, or driving your own delivery van.', `${euro(SALARY.clerk.min)}–${euro(SALARY.clerk.max)}`, String(CLERK_CANDIDATES)],
                ['Guard', 'Keeps the fans away from the famous hosts ([[hosts]]), on the cameras.', `${euro(SALARY.guard.min)}–${euro(SALARY.guard.max)}`, String(GUARD_CANDIDATES)],
                ['Talent manager', 'Gives courses in the workshop and runs the talent programme (below).', `${euro(SALARY.talentManager.min)}–${euro(SALARY.talentManager.max)}`, String(TALENT_MANAGER_CANDIDATES)],
                ['Recruiter', 'Brings better people into the pool, and finds a host in the place of one who leaves.', `${euro(SALARY.recruiter.min)}–${euro(SALARY.recruiter.max)}`, String(RECRUITER_CANDIDATES)],
                ['Lawyer', 'Lowers the chance of losing a [[lawsuits|lawsuit]] and what it costs to settle one.', `${euro(SALARY.lawyer.min)}–${euro(SALARY.lawyer.max)}`, String(LAWYER_CANDIDATES)],
                ['Psychologist', 'Makes a reality show less likely to be sued for an injury, and coaches a host who is unsafe to work with ([[lawsuits]]).', `${euro(SALARY.psychologist.min)}–${euro(SALARY.psychologist.max)}`, String(PSYCHOLOGIST_CANDIDATES)],
                ['Call agent', 'Answers the phone in the call centre: call-ins, hit list requests, paid votes and mail orders ([[call-centre]]).', `${euro(SALARY.callAgent.min)}–${euro(SALARY.callAgent.max)}`, String(CALL_AGENT_CANDIDATES)],
                ['Reporter', 'Crews a news van, so that the news shows of its shift draw more ([[news-van]]).', `${euro(SALARY.reporter.min)}–${euro(SALARY.reporter.max)}`, String(REPORTER_CANDIDATES)],
                ['Meteorologist', 'Presents the weather at a weather desk, so that the news made in the studio next door draws more ([[weather-studio]]).', `${euro(SALARY.meteorologist.min)}–${euro(SALARY.meteorologist.max)}`, String(METEOROLOGIST_CANDIDATES)],
              ],
            },
          },
        ],
      },
      {
        heading: 'Desks',
        body: [
          'Production, sales, marketing and research staff, journalists, recruiters, lawyers and reporters each need a **workstation** in an office. A producer or journalist without one leaves their show short ([[shows]]): Staffing, in On air, shows who is where and who has room for another show. Managers need a **manager’s desk** in a management office instead ([[managers]]), writers a **writer’s place** in a writers’ room with a story board, video editors an **editing desk** in an editing room and audio engineers an **audio desk** in an audio room ([[writers]]). A music scheduler needs a **scheduling desk** in a music scheduling office. A cook needs a **stove** in a canteen that has all it needs, and a post room clerk a **sorting case** in a post room ([[morale]]). A call agent needs a **call desk** in a call centre ([[call-centre]]). A talent manager needs a **trainer’s desk** in a workshop that has all it needs. A meteorologist needs a **weather desk** in a weather studio ([[weather-studio]]). A psychologist needs a **psychologist’s chair** in a psychologist’s room, which also needs a couch. Hosts, cleaners, technicians and maintenance staff need no desk. Someone without a working desk does nothing at all, and still gets paid. Newer workstations get more work out of the same person: ' + list(TIERS.officeOutput.slice(1).map((o, i) => `+${percent(o - 1)} at version ${i + 2}`)) + '.',
        ],
      },
      {
        heading: 'Who sits where',
        body: [
          'The panel of an office, a management office, a writers’ room, an editing room, an audio room, a music scheduling office, a post room or a workshop, and of a canteen with a stove, lists its **workplaces**: how many are taken, and who works at each desk. The same count stands under the room’s name in the office.',
          'As long as you decide nothing, people take whatever desk is free. The newest desks go first: to production, then to the others in the order they were hired; channel managers come before department managers. They may be moved when someone is hired or leaves.',
          'You can give someone a place of their **own**: press “Give to…” beside a workplace and pick who gets it. From then on that desk is theirs. With the buttons under the list, every place of a room that is nobody’s own goes to one job at once, such as Marketing. That is how a department gets an office to itself, with its manager at a desk in a management office next door. An office or a management office can also be set **for** one department, under the “Workplaces” heading: only that department works there, and they take its desks before anywhere else. Anyone else who had a place of their own there loses it.',
          `From ${TOGETHER.from} staff a team should sit together: someone at a workstation with fewer than ${TOGETHER.mates} of their team in the room (all of them, in a smaller team) loses ${TOGETHER.penalty} [[morale]]. When a team is split, “Seat teams together” in the Office window gives everyone without a place of their own a workstation, each team in as few offices as it can, the largest first. Places you gave yourself stay. People you hire later take what is left, and may sit apart until you press it again.`,
          'Where someone works matters: the version of their desk, the cleanliness of the room, its comfort pieces and the toilets on its floor are those of the room they sit in ([[morale]], [[upkeep]]). If someone’s own desk breaks, they take a free one until it is repaired. A desk that is sold is nobody’s any more; one that is moved stays whose it was.',
        ],
      },
      {
        heading: 'Experience',
        body: [
          `People earn ${XP.perDay} experience point for each day they work. Going from level 1 to 2 takes ${XP.perLevel} points, and each level after that takes ${XP.perLevel} more than the one before. A level adds ${XP.skillGain.min} to ${XP.skillGain.max} skill, and a raise of at least ${percent(XP.raisePerLevel)}: people who stay get better and dearer. A new level has no e-mail of its own: the monthly report says who reached one and how much it added to the wages.`,
        ],
      },
      {
        heading: 'A course',
        body: [
          `Hosts, writers, video editors and the people in production, sales, marketing and research can be sent on a course, with the Course button beside them in the Staff window. It takes ${TRAINING.days} days and costs ${TRAINING.salaryMonths} months of their salary. They come back ${TRAINING.skillGain.min} to ${TRAINING.skillGain.max} skill points better, and are paid for what they have become.`,
          `Managers have a course of their own, the executive course, with the same button. It takes ${EXECUTIVE_COURSE.days} days and costs ${EXECUTIVE_COURSE.salaryMonths} month of their salary, and nobody stands in: while a department head is away, what they switch on in the Staff window waits. They come back ${EXECUTIVE_COURSE.skillGain} skill points better. Each manager goes once a year, only under skill ${EXECUTIVE_COURSE.maxSkill}, and one at a time.`,
          {
            list: [
              `A stand-in does their work while they are away, at ${percent(TRAINING.standIn)} of their skill. Shows go on; they are a little weaker for a month.`,
              'A course outside is arranged by the head of the department, who needs a desk: the manager of Production, Sales, Marketing or Research ([[managers]]). A host is sent by a channel manager, a writer or an editor by the manager of Production. One at a time for each kind of job.',
              'Whoever is away earns no experience at work in that time.',
            ],
          },
        ],
      },
      {
        heading: 'The workshop',
        body: [
          `In a **workshop** courses are given in the house. It needs a trainer’s desk (${euro(FURNITURE.trainerDesk.cost)}), ${STUDIO_REQUIREMENTS.workshop!.trainingSeat} training seats (${euro(FURNITURE.trainingSeat.cost)} each) and a whiteboard on wheels (${euro(FURNITURE.whiteboard.cost)}), and a **talent manager** at the trainer’s desk. Then the talent manager arranges every course, not the head of the department, and it costs ${WORKSHOP.salaryMonths} month of salary instead of ${TRAINING.salaryMonths}: the stand-in, without a course fee.`,
          {
            list: [
              'One person sits a course on each training seat, from any job: two producers can go at once. More seats, more at once.',
              'When every seat is taken, a course outside can still be arranged, at the price outside.',
              'Whoever is on a course when the workshop is given up, or its talent manager leaves, finishes it.',
              'The panel of the workshop lists who is on a course there, and until when.',
            ],
          },
        ],
      },
      {
        heading: 'The talent programme',
        body: [
          `A host of skill ${TALENT.maxSkill} or less can go into the talent programme, with the button beside them in the Staff window. It takes a year and costs ${TALENT.salaryMonths} months of their salary, and they present nothing meanwhile: no stand-in, so they have to be off every show first. They come back ${TALENT.skillGain.min} to ${TALENT.skillGain.max} skill points better, ready to present, and are paid for what they have become. The talent manager of a workshop arranges it, one host at a time; it takes no training seat.`,
          { tip: 'A cheap way to a good host: a year of a weak host’s salary and a few months more, against what a skilled host from the pool asks every month.' },
        ],
      },
      {
        heading: 'Recruiters',
        body: [
          `A recruiter works at a workstation in an office and looks for people for you. Each month, a recruiter of average skill in good spirits brings ${RECRUITING.extraEach} more candidates into the pool: hosts first, then people for the other jobs you have. They are better than most, as each is the better of two that were found. A weaker or unhappy recruiter brings fewer; no more than ${RECRUITING.max} recruiters count. A better candidate also asks a higher salary.`,
          `When a host signs with a rival and works out their notice ([[poaching]]), a recruiter finds someone in their place on day ${RECRUITING.replaceDays} of it: a host best at the same genres, within ${RECRUITING.skillSpread} points of their skill. They wait in the hiring pool, past the 1st of the month, until you hire them or the host has gone.`,
          'Recruiters belong to the support staff ([[morale]]).',
        ],
      },
      {
        heading: 'Lawyers',
        body: [
          `A lawyer works at a workstation in an office and defends your shows when they are sued. Each one at a desk takes ${LEGAL.lawyerCut * 100} points off the chance of losing a case, and makes settling cheaper; no more than ${LEGAL.lawyers} lawyers count ([[lawsuits]]). They belong to the support staff too.`,
        ],
      },
      {
        heading: 'Psychologists',
        body: [
          `A psychologist works in a psychologist’s room of their own, in an armchair beside a couch: one to a room, from level ${UNLOCKS.psychologistRoom.level}. With one at work, a reality show is sued for an injury ${percent(PSYCHOLOGY.injuryCut)} less often; only the best one counts, and a weaker or unhappy one helps less ([[lawsuits]]). A psychologist can also coach a host who is unsafe to work with (see below). They belong to the support staff too.`,
        ],
      },
      {
        heading: 'A host who is unsafe to work with',
        body: [
          `About once in ${PSYCHOLOGY.everyYears} years, one of your hosts becomes unsafe to work with, and the people around them feel it. Only one is unsafe at a time. The hosts and the production team lose ${PSYCHOLOGY.moralePenalty} morale ([[morale]]), and the talk and news shows that host presents are sued ${PSYCHOLOGY.suedFactor} times as often. The Staff window marks them, and you hear by e-mail.`,
          `You can **fire** them: as it is for cause, there is no severance. Or a psychologist at a desk can **coach** them for ${PSYCHOLOGY.coachDays} days. They stay on the air, and the morale loss is halved meanwhile; if the psychologist leaves, the coaching stops. A host who has been coached does not turn again. If you do nothing for ${PSYCHOLOGY.reportDays} days, the press hears of it, once, and the channels they are on lose ${LEGAL.reputation} reputation.`,
        ],
      },
      {
        heading: 'Leave, sickness and retirement',
        body: [
          `Everyone has an age, shown in the Staff window, and gets a year older as the calendar goes by. People come in young, ${LIFE.startAges.min} to ${LIFE.startAges.max}; after the first ${LIFE.youngYears} years the pool has older people too, up to ${LIFE.laterMaxAge}, most of them still young. Managers come in older, at ${LIFE.minAge.manager} or more. A game from before 0.20.0 starts again at ${LIFE.startAges.min} to ${LIFE.startAges.max} on the day you load it.`,
          {
            list: [
              `**Parental leave.** Between ${LIFE.leave.from} and ${LIFE.leave.to}, people have ${LIFE.leave.children} children on average. A woman tells you ${LIFE.leave.womanNotice} days ahead and is away ${LIFE.leave.womanDays / 7} weeks; a man tells you ${LIFE.leave.manNotice} days ahead and is away ${LIFE.leave.manDays / 7} weeks. You do not pay them while they are away: the government does.`,
              `**Sickness.** About once a year at neutral morale ([[morale]]), twice as often when it is under ${STRIKES.below}, up to ${BOREOUT.sick} times as often when bored of the same work for long (see Boredom below), and more often from ${LIFE.sick.olderFrom}. Most spells last ${LIFE.sick.days.min} to ${LIFE.sick.days.max} days, a few ${LIFE.sick.longDays.min} to ${LIFE.sick.longDays.max}. They are paid in full. ${Math.round(LIFE.sick.robust * 100)}% of people never fall ill at all. When a host, producer or channel manager falls ill, a pop-up tells you, with a button to the Staff window, unless a flex worker covers them at once. With a head of HR at work, that is the one thing you still hear at once, and only when nobody covers them: the rest of the illness news comes in the HR report on the 1st (see below).`,
              `**Retirement.** At ${LIFE.retireAt} people retire. You hear ${LIFE.retireNotice} days ahead, and there is no severance.`,
              `**Death.** Rare, and more likely with age. A famous host makes the news.`,
            ],
          },
          `While someone is away, nobody does their work: a show whose host is away goes out in reruns, and an away producer, editor or engineer is missed like one on strike ([[morale]]). You have two ways out. **Hire a temp** with the button beside them in the Staff window: a temp does ${percent(TRAINING.standIn)} of the skill of the one they stand in for, at their desk, and the agency charges ${percent(LIFE.temp.agency)} of their salary while they are there. A temp host brings no fame. The temp goes when the person is back. Or **hire someone else** for good, and give them the work: the only way when someone retires or dies. Or **take on a flex worker** on the HR tab of the Staff window, ${euro(LIFE.flex.salary)} a month whether anyone is away or not: they stand in by themselves, at the same ${percent(TRAINING.standIn)} of the skill, for channel managers first, then production, then whoever is paid most. They take over from an agency temp too, and the agency stops charging you. A flex worker does not stand in for a host, and you can have as many as you like. You can also choose for them. Under "Stands in for", or with "Put … on it" in the list of those who are away on the HR tab, you pick whom a flex worker stands in for today; whoever they stood in for loses them, and when that person is back the game places them again. Under "Covers by themselves" you pick who they stand in for from now on: anyone but a host, only channel managers, or only the production team. From level ${UNLOCKS.hrManager.level} a **head of HR** can take on the temps for you ([[managers]]): switch on "Hire temps by themselves" in the Staff window, and everyone who is away with nobody in their place gets an agency temp at the usual price, apart from a host whose back-up stands in and anyone whose temp you sent away. With a head of HR at work, the news of illness (and why: low morale, boredom or age), parental leave, who stands in for whom and who came back is not sent one by one: one **HR report** comes on the 1st, with a pop-up. Deaths, retirements and a host, producer or channel manager nobody covers still come at once.`,
          `**A back-up host.** Every host can have a back-up, chosen in the Back-ups grid under Hosts (a yellow dot on the tab says some host on the air has none; the host’s row shows who it is): a row for each host, a cell for each other host with their skill in the row host’s genre, and ⚠ where they are on the air at the same time. When the host falls ill, the back-up presents their shows as well as their own, at their own skill and fame, for the first ${LIFE.backup.maxDays} days of the spell. It is the one time a host does two shows in a day. The back-up gets tired of it: ${LIFE.backup.morale} morale for each day. It does not work when the back-up is away, on a course or in the talent programme, when they are on the air in the same slot, or for parental leave. A temp you hire comes first. One back-up covers one host a day: the one who fell ill first.`,
        ],
      },
      {
        heading: 'Grades',
        body: [
          `Production, journalists, sales and marketing staff have three grades: **junior** under skill ${GRADES.three.medior}, **medior** from ${GRADES.three.medior}, **senior** from ${GRADES.three.senior}. Writers, editors, engineers, reporters, meteorologists, schedulers, researchers, lawyers and call agents have two: junior, and senior from skill ${GRADES.two.senior}. Hosts, managers and support staff have none.`,
          `Each grade is paid more than the going rate for the skill: medior ${percent(GRADES.raise.three.medior - 1)} more and senior ${percent(GRADES.raise.three.senior - 1)} more for the first three jobs, senior ${percent(GRADES.raise.two.senior - 1)} more for the others. New people in the hiring pool come at the grade their skill asks for, and the pool shows it.`,
          `When someone's skill grows past their grade, they want a promotion: they lose ${GRADES.ambition} [[morale]] for each grade they are short, and say so. The Staff window shows a "Promote" button; it asks you first, shows the new pay and moves them up one grade at a time. There is no way back down. A head of HR can promote for you ([[managers]]): switch on "Promote staff by themselves" in the Staff window.`,
          `The grade also decides the work. In sales the till and the storage room suit anyone, deals ask for a medior, brands and airtime for a senior. Someone a grade short for their job works at ${percent(GRADES.work.shortFactor)} for each, so a junior on brands works at ${percent(GRADES.work.shortFactor ** 2)}. The medium of a campaign asks for a grade: a junior can lead a newspaper ad, online ads or a conference, a medior billboards, bus shelters or virals, a senior a pop-up store or guerrilla marketing ([[marketing]]). And on each channel, the show in the slot with the most people tuned in loses ${percent(GRADES.work.bestSlot)} of its quality when none of its producers is senior: the show's page says so. Shows you buy and reruns are left alone.`,
        ],
      },
      {
        heading: 'Boredom',
        body: [
          `Producers, writers, editors, audio engineers, salespeople and marketers get bored of doing the same work. ${BOREDOM.after / 365} to ${(BOREDOM.after + BOREDOM.spread) / 365} years after it began (it differs for each person) they start to lose [[morale]], growing to ${BOREDOM.max} points over a year. They say so, and the Staff window tags them "Bored" with the day their work began, shows a boredom meter on their row, and lists everyone bored on the Morale tab under Teams.`,
          `New work starts the count again: a new person on a show (or a new genre for everyone on it), a different station for an engineer, a different sales job or a new brand, a new campaign or social media account for a marketer, and a promotion to a higher grade. A revamp of a show does not count.`,
          `A TV screen, a flat screen or a radio bought for a canteen less than ${BOREDOM.reliefDays} days ago takes ${percent(BOREDOM.relief)} off boredom, as far as the canteen serves the staff. Only the newest one counts.`,
          `**The psychologist.** A psychologist who is not coaching a host sees one bored person a day, the most bored first. That person is ${percent(PSYCHOLOGY.visitRelief)} less bored for ${PSYCHOLOGY.visitDays} days, and is not seen again before they are over. It adds to the canteen’s relief. A visit costs no work, and does not take back a notice. The Staff window tags who was seen.`,
          `**Bore-out.** Boredom makes people ill: up to ${BOREOUT.sick} times as often at full boredom, on top of low morale. And someone who has been bored for ${BOREOUT.after} days while their morale is under ${BOREOUT.below} may hand in a ${BOREOUT.noticeDays}-day notice (about ${BOREOUT.perYear} chances a year). The Staff window tags them with the day they leave. New work or a promotion, including one to head of a department, takes the notice back. A raise does not. If you do nothing, they leave and their work needs someone new.`,
        ],
      },
      {
        heading: 'How well people work',
        body: [
          'Skill is not the whole story. People work worse in a dirty room and better with good [[morale]], and a department [[managers|manager]] adds to the skill of their team.',
        ],
      },
      {
        heading: 'The working day',
        body: [
          `What you see in the office follows the clock beside the date ([[time]]). It changes nothing in what people do for the company: it is there to look at.`,
          {
            list: [
              `**Office and support staff, managers and you** are in from ${formatHour(DAY.office.from)} to ${formatHour(DAY.office.to)}.`,
              `**Hosts** come by car or by taxi shortly before their first show and leave shortly after their last. A host with no show on the air stays at home.`,
              `**Production staff** work eight hours around the shows they make: early if they make the morning show, into the evening if they make a late one.`,
              `Whoever is needed for the first show is in before the day begins.`,
            ],
          },
          `People come on foot, by bus, by car or by taxi, differently from day to day. The bus stands at the stop in front of the office at a quarter to every hour; a taxi stops at the entrance. Those who drive park in the **parking lot** of the office (in Coax City, its courtyard) and walk to the entrance, and drive off again in the evening. The lot has a bay for as many cars as it has open: it grows with the building, and whoever finds it full takes a taxi. Part of it is marked for vans: your [[news-van]] stands there when it is not out. They walk in through the entrance, and those who work upstairs take the lift. Inside they find their own way: through the doors, and around the furniture where it leaves them room. Furniture that blocks a door stops nobody, but they have to squeeze past it.`,
          `Between ${formatHour(DAY.lunch.from)} and ${formatHour(DAY.lunch.to)} everyone but the hosts looks for a free seat in a canteen, each at a moment of their own; those who work late eat again around dinner time. The audience of a show comes by bus before it begins and goes home after ([[studios]]).`,
          'Click someone in the office to see where they are; the Staff window lists everyone, also those who are not in.',
        ],
      },
    ],
    seeAlso: ['hosts', 'writers', 'managers', 'morale', 'upkeep'],
  },

  hosts: {
    title: 'Hosts',
    category: 'company',
    summary: 'Skill, specialties and fame.',
    facts: [
      ['Outside their genres', `${percent(OFF_SPECIALTY_SKILL)} of their skill`],
      ['Fame adds', `up to +${percent(FAME_APPEAL)} appeal`],
    ],
    sections: [
      {
        body: [
          `A host presents a show. Hosts have a **skill**, one or two **genres they are best at**, and **fame**. In their own genres their skill counts in full; in any other genre it counts for ${percent(OFF_SPECIALTY_SKILL)}. The list of hosts in a show’s form marks the right ones with a star.`,
          'The [[schedule]] lists your hosts, their skill and their genres beside the slots, and each genre in the show form names the best free host for it.',
          `Any host can present any show that has a host: a sitcom, a soap and reality TV have none, their [[writers]] make them. Of the hosts in the hiring pool each month, ${CANDIDATE_POOL.host} are best at radio genres and ${TV_HOST_CANDIDATES} at TV genres; on the other side of that line they are outside their genres like anyone else.`,
        ],
      },
      {
        heading: 'Fame',
        body: [
          `Fame runs from 0 to 100 and makes every show of that host more appealing, by up to ${percent(FAME_APPEAL)} at fame 100 ([[ratings]]). It follows the audience of the host’s best show: with ${count(FAME_HALF_LISTENERS)} listeners it heads for 50, with three times as many for 75. It rises slowly and fades more slowly still when the audience shrinks.`,
          'Fame also makes a host dearer, and it makes [[rivals]] want them ([[poaching]]). An [[prestige|event of your own]] gives your best-known host a push, and so does a nomination for one of the [[awards]], a win the most.',
        ],
      },
      {
        heading: 'Security',
        body: [
          `A host of fame ${SECURITY.minFame} or more, with about ${count(FAME_HALF_LISTENERS)} listeners at their best, has fans at the door, and not all of them are friendly. A famous host nobody guards is on edge: their morale aims ${SECURITY.penalty} points lower ([[morale]]), which weakens their shows. And each day there is a ${percent(SECURITY.incidentChance)} chance that a fan gets in and shakes them, which takes ${SECURITY.incidentMorale} points off their morale at once. The news says who.`,
          `A **security room** has a **security desk** (${euro(FURNITURE.securityDesk.cost)}) for a guard, with a bank of small monitors. A guard of average skill looks after ${SECURITY.hostsEach} hosts, the most famous first, and a guarded host has neither the penalty nor the fans. A host who is not famous enough needs no guard.`,
          `A guard also needs **cameras**. A ${FURNITURE.securityCamera.name.toLowerCase()} (${euro(FURNITURE.securityCamera.cost)}) hangs on a wall, in any room of the building, and keeps one famous host safe. A guard watches up to ${SECURITY.camerasEach} cameras, so extra cameras do nothing. Once Dome cameras is researched ([[research]]), a ${FURNITURE.domeCamera.name.toLowerCase()} (${euro(FURNITURE.domeCamera.cost)}) hangs from the ceiling and keeps ${SECURITY.domeHosts} hosts safe; a guard watches the domes first. A guard with no camera guards nobody. A camera counts only when it is **wired** in Cables: straight to the security room if that is within ${SWITCH_BOARD.reach} tiles on the same floor, or through a switch board ([[headquarters]]). The cameras are watched on the monitors of the security desk, so the room needs nothing more. A game from before cameras got ${GRACE.days} days to hang and wire them.`,
          `**Thieves.** A studio with audience seating draws visitors, and some have bad habits. Each day, in a studio that has a show, a thief takes the dearest small piece in the studio (a ${FURNITURE.camera.name.toLowerCase()}, studio lights) with a chance of ${percent(ROBBERY.perBlock)} for each block of seating. If a camera that a guard watches hangs in that studio, the thief is caught and nothing is lost. If not, the piece is gone, and SafeSure Insurance pays ${percent(ROBBERY.insured)} of its price: there is no policy to buy. A studio that lost its TV camera cannot make its show until you buy another. The room panel says whether a studio is watched.`,
        ],
      },
      {
        heading: 'What hosts want',
        body: [
          `A host, of radio or TV, with fame above ${DEMANDS.host.room} wants a **dressing room of their own**. Above ${DEMANDS.host.size} they want it bigger or better: ${DEMANDS.host.tiles} tiles or more, or ${euro(DEMANDS.host.worth)} of extra pieces in it (paintings, a flat screen, a dresser, a couch; the make-up tables, clothes rails and cameras do not count). Above ${DEMANDS.host.toilet} they want **toilets** that share a wall with it. Only a dressing room that has all it needs counts, and only the toilets that are furnished.`,
          `In the dressing room’s panel, "For" sets it for one host. Their room makes up only them, if they present a TV show, and a host has one room of their own. Fans corner them ${percent(1 - DEMANDS.privateRoomCut)} less often. A room goes back to everyone when its host leaves. Every demand not met works as it does for [[managers]]: morale, rivals’ offers and renewal.`,
        ],
      },
    ],
    seeAlso: ['host-contracts', 'staff', 'shows', 'poaching', 'ratings', 'awards'],
  },

  'host-contracts': {
    title: 'Host contracts',
    category: 'company',
    summary: 'A host is signed for 90, 180, 365 or 500 shows. Renew the contract, or let it run out.',
    facts: [
      ['Lengths', HOST_CONTRACTS.lengths.map((n) => `${n} shows`).join(', ')],
      ['Asks for new terms', `${HOST_CONTRACTS.noticeDays} days before the end`],
    ],
    sections: [
      {
        body: [
          `Every host you sign is held to a contract of ${HOST_CONTRACTS.lengths.slice(0, -1).join(', ')} or ${HOST_CONTRACTS.lengths[HOST_CONTRACTS.lengths.length - 1]} shows. A show goes out once a day, so the contract is counted in days: ${HOST_CONTRACTS.defaultShows} shows is about a year. Pick the length beside the Hire button in the Staff window; when you pick none, it is ${HOST_CONTRACTS.defaultShows}. The Staff window shows how many shows each host has left.`,
          `A longer contract costs more a month, a shorter one less, against the price of a year: ${HOST_CONTRACTS.lengths
            .filter((n) => HOST_CONTRACTS.lengthPay[n] !== 1)
            .map((n) => `${n} shows ${HOST_CONTRACTS.lengthPay[n]! > 1 ? '+' : '−'}${percent(Math.abs(HOST_CONTRACTS.lengthPay[n]! - 1))}`)
            .join(', ')}.`,
        ],
      },
      {
        heading: 'Renewing',
        body: [
          `${HOST_CONTRACTS.noticeDays} days before the end, the host asks for new terms, and you get a mail. Most ask for more: the going rate for their skill and fame, or what they earn now if that is higher, plus up to ${percent(HOST_CONTRACTS.maxRaise)}. One in four asks for no more than they have. The Contracts panel in the Staff window shows the pay asked and lets you renew for any of the lengths, or let the contract run out. The new contract starts where the old one ends.`,
          'A host you let go, or one you left unanswered, stays until the last day and then leaves. It costs nothing, but their shows are without a host. Nothing is held against you: no fine, and no morale lost.',
        ],
      },
      {
        heading: 'Breaking a contract',
        body: [
          `Fire a host before the contract ends and you pay a fine, ${percent(HOST_CONTRACTS.breakShare)} of their pay for the shows left, at most ${HOST_CONTRACTS.breakMaxMonths} months of pay, and a month of severance on top. A host who is unsafe to work with goes for cause, and costs nothing.`,
          `With ${HOST_CONTRACTS.noticeDays} shows or more left, one host in five holds you to the contract instead. You pay them until the last day, and they present nothing: they come off their shows, cannot be a back-up or go on a course, and cannot be fired. Then they leave, and nothing is asked for.`,
          'A host who leaves for a rival before the end pays you the same kind of fine, for the shows left on the day they go. It comes in as “Contract fines received” in the Finance window, apart from your revenue.',
          'A fired host may also sue you for the same again, and a rival that lures a host away can be sued by you: see [[lawsuits]].',
        ],
      },
      {
        heading: 'The HR manager',
        body: [
          'Once the level for an HR manager is open ([[managers]]), a switch in the Staff window lets him renew the contracts of the hosts who present a show, at the pay they ask and the length they had. He leaves a host who presents nothing for you to decide.',
        ],
      },
    ],
    seeAlso: ['hosts', 'staff', 'managers', 'poaching'],
  },

  writers: {
    title: 'Writers, editors and engineers',
    category: 'company',
    summary: 'Who writes the sitcoms, the soaps and the reality TV, who edits the TV shows, and who looks after the sound of the radio shows.',
    facts: [
      ['Shows per writer', `${WRITERS.showsEach} at most`],
      ['Shows per editor', `${EDITORS.showsEach} at most`],
      ['Stations per audio engineer', '1'],
      ['Stations per music scheduler', String(SCHEDULERS.channelsEach)],
      ['In the pool', `${WRITER_CANDIDATES} writers, ${EDITOR_CANDIDATES} editors, ${ENGINEER_CANDIDATES} audio engineers and ${SCHEDULER_CANDIDATES} music schedulers a month`],
      ['On a show writers help', `up to +${percent(WRITERS.bonus)}`],
      ['Editing', `up to +${percent(EDITORS.bonus)}`],
      ['Engineering', `up to ${percent(ENGINEERS.slower)} slower wear`],
      ['Promos and moods', `a day’s task; up to +${percent(PROMOS.maxPromotion)} appeal on the station`],
      ['Scheduling', `up to +${percent(SCHEDULERS.bonus)} appeal on a music station’s music shows`],
    ],
    sections: [
      {
        body: [
          'A **writer** writes shows. Writers work in a **writers’ room**: it needs a story board, and a **writer’s place** at the table for each of them. Places put side by side make one long table. A writer without a place in a writers’ room with its story board writes nothing, and still gets paid ([[staff]]). Like a workstation, a newer place gets more written.',
          'Writers are picked in a show’s form, as many as you like up to what the show can use; each writes for at most ' + `${WRITERS.showsEach}` + ' shows.',
          'For a show made in advance ([[television]]), more writers write scripts faster, so its can of episodes lasts longer.',
        ],
      },
      {
        heading: 'Shows without a host',
        body: [
          'A **sitcom**, a **soap opera** and **reality TV** have no host. A cast plays them, people the company does not employ, and their writers make them: the writers’ work counts in a show’s quality where a host’s skill would ([[ratings]]). Such a show needs writers before it goes on the air:',
          { table: { head: ['Genre', 'Writers it needs'], rows: GENRES.filter((g) => g.writers?.lead).map((g) => [g.name, String(g.writers!.needed)]) } },
          'Fewer writers than that count for less, as producers do. Nobody on such a show has fame, so it has none of the lift a famous host gives ([[hosts]]).',
        ],
      },
      {
        heading: 'Formats',
        body: [
          `A sitcom, a soap opera and reality TV have a **format**: five acts, Exposition, Rising action, Climax, Falling action and Resolution, each with four options of its own genre. You pick them when you make the show. After that you **rewrite** acts on the show’s card instead of revamping it: each act you change brings back ${percent(FORMAT.perAct)} of [[freshness]], from half of that with no writer at all to all of it with the best writing there is. A show can be rewritten once every ${FORMAT.cooldownDays} days, at no cost, and a new show has to wait for its first rewrite.`,
          `Each genre has one **signature** option, marked in the form, which draws ${percent(FORMAT.signature - 1)} more of the audience for as long as the show has it. It never wears off, but a signature act that stays is an act that does not change.`,
          {
            table: {
              head: ['Genre', ...ACTS.map((a) => a.name)],
              rows: GENRES.filter((g) => FORMATS[g.id]).map((g) => [g.name, ...ACTS.map((a) => FORMATS[g.id]![a.id].options.map((o) => (FORMATS[g.id]![a.id].signature === o.id ? `**${o.name}**` : o.name)).join(', '))]),
            },
          },
          'The signature options are in bold. A show that was made before formats started has its genre’s first options.',
        ],
      },
      {
        heading: 'Shows they help',
        body: [
          `A kids’ show and a radio drama keep their host, and go on the air without writers. Writers make them better, by up to ${percent(WRITERS.bonus)} with the best writing there is:`,
          { table: { head: ['Genre', 'Writers it can use'], rows: GENRES.filter((g) => g.writers && !g.writers.lead).map((g) => [g.name, String(g.writers!.needed)]) } },
        ],
      },
      {
        heading: 'Video editors',
        body: [
          `A **video editor** cuts a produced TV show. Editors work in an **editing room**, one to a room, at an editing desk, which comes in the versions of the TV equipment ([[research]]): a newer one gets more done. A show has one editor at most, chosen in its form, and an editor edits ${EDITORS.showsEach} shows. A show goes on the air without one; a good editor makes it up to ${percent(EDITORS.bonus)} better.`,
          `You can hire video editors, and build an editing room, once you have researched **${getTech('videotapeEditing').name}** (${getTech('videotapeEditing').year}).`,
        ],
      },
      {
        heading: 'Audio engineers',
        body: [
          `An **audio engineer** looks after the sound of the radio station you put them on, so that listeners tire of its shows more slowly: a produced show an engineer looks after loses up to ${percent(ENGINEERS.slower)} less of its [[freshness]] each day it airs, by how good the engineer is. Engineers work in an **audio room**, one to a room, at an audio desk, which comes in the versions of the radio equipment: a newer one gets more done. With a **recording booth** (${euro(FURNITURE.recordingBooth.cost)}) beside the desk, the engineer records jingles as well, and the shows they look after are ${percent(DECOR.recordingBooth)} better.`,
          `You can hire audio engineers, and build an audio room, once you have researched **${getTech('multitrack').name}** (${getTech('multitrack').year}).`,
          `You put an engineer on a radio station, in its channel screen, as you do a channel manager (since 0.24.0). Every produced show on that station gets the engineer’s work. One engineer works for one station, and a station has one engineer; an engineer on no station does nothing. A show on two stations gets the better of the two engineers. Moving an engineer costs nothing and counts at once. Closing a station frees its engineer. The audio room’s panel says how many of your radio stations have a working engineer.`,
          `A **live room** beside a radio studio (since 0.25.0) makes the music shows made there more appealing, the more so the better the engineer of the station is ([[live-room]]).`,
          `An engineer has **tasks** (since 0.25.0). A task takes ${ENGINEER_TASKS.days.promos} day at skill ${ENGINEER_TASKS.baseSkill}, half as long at skill 100 and twice as long at skill ${ENGINEER_TASKS.slowestSkill} or less, never under one day. With no task an engineer makes **promos and moods** for their station, a day’s work that builds up a value for the station, towards the engineer’s skill, over a few weeks. The value makes the station more appealing, up to ${percent(PROMOS.maxPromotion)}, for every audience alike ([[marketing]]). It fades, ${percent(PROMOS.fadeRate)} a day, when the station has no engineer at work, because they are away, on strike, without a desk or on another station. The engineer’s bump to freshness goes on during a task.`,
          `A **jingle pack** is a task for a whole station (since 0.25.0): press “Make a jingle pack” under the audio engineer in the channel screen. It takes ${jingleDays(100)} working days at skill 100 and ${jingleDays(ENGINEER_TASKS.baseSkill)} at skill ${ENGINEER_TASKS.baseSkill}, up to ${jingleDays(ENGINEER_TASKS.slowestSkill)} at skill ${ENGINEER_TASKS.slowestSkill} or less, and costs no money. Only days the engineer sits at their audio desk count. If they are taken off the station, leave or the station closes, the work is lost. A finished pack makes every programme on the station, bought titles too, ${percent(JINGLES.lift)} fresher, fading in a straight line to nothing over ${JINGLES.fade} days ([[freshness]]). A new pack can be made ${JINGLES.every} days after the last one was finished.`,
          `A **TV jingle** is a task for one TV show you make (since 0.25.0): press “Make a jingle” on the show’s card and choose any audio engineer at an audio desk, with or without a radio station. It takes ${taskDays('tvJingle', 100)} working days at skill 100 and ${taskDays('tvJingle', ENGINEER_TASKS.baseSkill)} at skill ${ENGINEER_TASKS.baseSkill}, up to ${taskDays('tvJingle', ENGINEER_TASKS.slowestSkill)} at skill ${ENGINEER_TASKS.slowestSkill} or less, and costs no money. A finished jingle makes the show ${percent(TV_JINGLES.lift)} fresher, fading in a straight line to nothing over ${TV_JINGLES.fade / 365} years, and a new one can be made when those years are over. Bought titles and shows sold to a rival get none. If the show is cancelled or sold, the engineer leaves or the TV channel closes, the work is lost. An engineer on a station has no time for promos and moods meanwhile.`,
          `A **commercial** is a task for a sponsor (since 0.25.0). Sometimes a sponsor that a salesperson on brands is working on asks for one. A **switch** under the audio engineer in the channel screen has them take every request by themselves; with it off, press “Make it” on the sponsor in the Sales screen. The most skilled free engineer on a station, at their audio desk, makes it: ${taskDays('commercial', 100)} working days at skill 100, ${taskDays('commercial', ENGINEER_TASKS.baseSkill)} at skill ${ENGINEER_TASKS.baseSkill}, up to ${taskDays('commercial', ENGINEER_TASKS.slowestSkill)} at skill ${ENGINEER_TASKS.slowestSkill} or less, and it costs no money. When it is done the sponsor’s relationship gains ${COMMERCIALS.points} points ([[sponsors]]). A request nobody takes lapses after ${COMMERCIALS.waitDays} days, and a sponsor asks again no sooner than ${COMMERCIALS.every} days after a commercial.`,
        ],
      },
      {
        heading: 'Music schedulers',
        body: [
          `A **music scheduler** plans the playlists of a radio station that specialises in music ([[channels]]): its music shows are up to ${percent(SCHEDULERS.bonus)} more appealing, by how good the scheduler is, on top of the specialization bonus. The other shows on the station get nothing, and neither does a talk station or a TV channel. Schedulers work in a **music scheduling office**, one to a room, at a scheduling desk, which comes in the versions of the radio equipment.`,
          `Nobody picks the station: each scheduler looks after ${SCHEDULERS.channelsEach} music station, the best schedulers taking the stations with the most listeners. A scheduler with no music station to look after does nothing, and still gets paid. The room’s panel says how many of your music stations are looked after.`,
          `You can hire music schedulers, and build a music scheduling office, once you have researched **${getTech('computerPlaylists').name}** (${getTech('computerPlaylists').year}).`,
        ],
      },
    ],
    seeAlso: ['staff', 'studios', 'shows', 'genres'],
  },

  journalists: {
    title: 'Journalists',
    category: 'company',
    summary: 'Who makes the news, sports and talk shows, in the place of production staff: three grades, and a beat each.',
    facts: [
      ['Shows per junior', `${JOURNALISTS.showsEach.junior} at most`],
      ['Shows per medior or senior', `${JOURNALISTS.showsEach.medior} at most`],
      ['A junior works at', `${percent(JOURNALISTS.fit.junior)} on every beat`],
      ['A medior or senior works at', `${percent(JOURNALISTS.fit.inBeat)} on their beat, ${percent(JOURNALISTS.fit.offBeat)} on another`],
      ['Libel on a talk show with a junior', `${JOURNALISTS.juniorLibel} times as likely`],
      ['A junior’s full fit after', `${JOURNALISTS.experience.fullDays} days on the beat`],
      ['Investigation', `${INVESTIGATIONS.days} days`],
      ['Report draws', `×${INVESTIGATIONS.appeal}`],
      ['In the pool', `${JOURNALIST_CANDIDATES} a month`],
      ['Salary a month', `${euro(SALARY.journalist.min)}–${euro(SALARY.journalist.max)}`],
    ],
    sections: [
      {
        body: [
          'A **journalist** makes the news, sports and talk shows (since 0.25.0). On those shows they take the place of production staff: only a journalist can be picked for them in the show’s form, and production staff cannot ([[shows]]). Like production staff they work at a workstation in an office ([[staff]]), and count as part of the production team.',
          'A **reporter** is a different job: a reporter crews a news van ([[news-van]]) and does not work on shows.',
        ],
      },
      {
        heading: 'Grades',
        body: [
          `A journalist has a grade by skill, as production staff do: **${SENIORITY_NAMES.junior.toLowerCase()}** under skill ${GRADES.three.medior}, **${SENIORITY_NAMES.medior.toLowerCase()}** from ${GRADES.three.medior}, **${SENIORITY_NAMES.senior.toLowerCase()}** from ${GRADES.three.senior} ([[staff]]).`,
          `A junior works at ${percent(JOURNALISTS.fit.junior)} of their skill on every beat, and on ${JOURNALISTS.showsEach.junior} shows at most. A medior or senior works in full on the beat they are good at and at ${percent(JOURNALISTS.fit.offBeat)} on another, and on ${JOURNALISTS.showsEach.medior} shows at most. The show’s form says how well each journalist fits it. On a news, sports or talk show the fit is counted for each **segment** a journalist is on, by the beat of its story genre, and averaged over their segments ([[segments]]).`,
          `A show’s production counts each journalist by their fit, so a skilled medior on the wrong beat can be worse than a junior ([[ratings]]). A junior on a talk show also makes a libel case ${JOURNALISTS.juniorLibel} times as likely ([[lawsuits]]).`,
        ],
      },
      {
        heading: 'Beats',
        body: [
          'Each journalist has a **beat**: news, sport or entertainment. Each news, sports and talk genre belongs to one:',
          {
            table: {
              head: ['Beat', 'Genres'],
              rows: (Object.keys(BEAT_NAMES) as Beat[]).map((b) => [BEAT_NAMES[b], GENRES.filter((g) => g.beat === b).map((g) => g.name).join(', ')]),
            },
          },
          `These genres need as many journalists as production staff before, and journalists beyond that make the show a little better, up to ${EXTRA_PRODUCER.max} more, as producers do ([[genres]]).`,
        ],
      },
      {
        heading: 'Experience and mentoring',
        body: [
          `A journalist counts the days they work on a beat: each day a show of that beat is on the air with them on it, at a workstation and not away, is one day. Two news shows are still one news day. The days stay when they leave a show.`,
          `A junior’s fit grows with their days on the beat of the show, from ${percent(JOURNALISTS.fit.junior)} towards ${percent(JOURNALISTS.experience.juniorMax)}, which they reach after ${JOURNALISTS.experience.fullDays} days. A fully grown junior still works below a medior on that medior’s own beat.`,
          `When a medior or senior of the show’s beat works on the same show, a junior’s days count ${JOURNALISTS.experience.mentorFactor} times. Mediors and seniors count days too.`,
          'A junior who is promoted to medior takes the beat they have the most days on, if that is more than on their own. A tie keeps the beat they have.',
        ],
      },
      {
        heading: 'Investigative reports',
        body: [
          `A senior journalist can lead an **investigation**, in the Staffing window, under Broadcast. Pick the senior, up to ${INVESTIGATIONS.mediorsMax} mediors of any beat, and one of your news shows. The report is done after ${INVESTIGATIONS.days} days the senior works: at a workstation, not away and not on a course. Nobody else can join, and nobody can be on two reports at once.`,
          `While it runs, a medior works at ${percent(INVESTIGATIONS.mediorWork)} of their skill on their own shows. Each day they work on it counts as a day on their own beat and as ${INVESTIGATIONS.mediorXp + 1} days of experience, so they grow in skill, and in time are promoted. When it is done they are free again.`,
          `The report is as good as the senior’s skill, and ${percent(INVESTIGATIONS.mediorLift)} better for each medior. It airs on the next day, on the show you picked, in every slot where it is on the air: it takes the place of the show for that day, with a quality of its own and full freshness. It draws ${INVESTIGATIONS.appeal} times the audience the slot would have, more than a major breaking story ([[breaking-news]]), and adds ${INVESTIGATIONS.hype} to the show’s hype, which the show’s merchandise sells on. A show airs one report a day: a second report ready for the same show airs on its next free day. You can change the show until it airs. If the show is on no schedule, the report waits ${INVESTIGATIONS.waitDays} days, and is then dropped. It is dropped too when the senior leaves; a medior who leaves is only off it.`,
          `Once a report has aired, it can also go out as a **documentary**, a **podcast** or both: tick them on the report in the Staffing window before it airs. A documentary is priced as a custom show from a small production company ([[content-market]]): half of its ${INVESTIGATIONS.publish.episodes} airings up front, the rest as it airs. It joins your library, so your TV channels can air it and your streaming service offers it. It needs a library with room and the money. A podcast needs the research Podcasting. It is free with an audio engineer at an audio desk; otherwise it costs a fee. It stays in the streaming catalogue for ${INVESTIGATIONS.publish.keepMonths} months, and is stale after ${INVESTIGATIONS.publish.freshMonths}. If one cannot go out, Penny tells you why and you pay nothing for it.`,
          'Journalists also build a breaking story for you, in the race against your rivals: one who knows the story’s subject does it faster, and an investigation they are on is paused meanwhile ([[breaking-news]]).',
          { tip: 'A report costs nothing but the half strength of the mediors. Put it on a show that airs in a slot with a big audience.' },
        ],
      },
    ],
    seeAlso: ['staff', 'genres', 'shows', 'lawsuits', 'news-van'],
  },

  managers: {
    title: 'Managers',
    category: 'company',
    summary: 'Channel managers and department managers.',
    sections: [
      {
        heading: 'Channel managers',
        body: [
          'Every channel needs a channel manager, or it does not broadcast. One manager runs one channel. A skilled channel manager makes the channel’s [[reputation]] grow faster, and fills empty slots on the [[schedule]] with reruns.',
          'On the 1st of each month every channel manager writes to you about their own channel, as a low-priority e-mail with no toast. It names the shows that have gone stale, the hosts who are not on a genre they are best at, the shows short of producers and a jingle pack that can be made. It ends with last month’s average listeners or viewers against the month before, and what is left of the contracts of the channel’s hosts. A channel without a manager sends nothing. Every manager sees everything, whatever their skill. You can switch these e-mails off under “Which news” in the [[inbox]].',
          `While a head of Sales is at work, the everyday sales news no longer comes one e-mail at a time (since 0.25.0). On the 1st of each month he writes one sales report: last month’s sponsor income, gift shop sales against the stock bought, show sales and studio lets, each against the month before; the ${SALES_ADVICE.bestSellers} best-selling items; what he bought and signed, better terms with a sponsor, contracts that ended well, free airtime given and deals that ended. He then says where the sales team is held back (people with no desk, sponsors nobody works on, ad minutes nobody bought, people who cannot pack orders, no free show left for a sponsor) and what to change in the shop (prices too high or low, goods on no shelf, goods sold out or not selling, stuck deliveries). What you must answer or act on, such as new offers, penalties and make-goods, still comes at once. You can switch the report off with “Sales reports” under “Which news” in the [[inbox]].`,
        ],
      },
      {
        heading: 'Department managers',
        body: [
          `There can be one manager each for Production, Sales, Marketing and R&D. A manager adds up to ${percent(MANAGER.maxBonus)} to the skill of up to ${MANAGER.teamSize} people in their department; how much depends on the manager’s own skill. With a bigger department, the ${MANAGER.teamSize} best are helped.`,
          'You can also make someone from the department its head (since 0.17.0), with the button by their name on the Staff window: writers, video editors and audio engineers count as Production. They leave their shows, their campaign and their desk, and are paid at least a manager’s salary for their skill. There is no way back down; firing is the way out, as for any manager.',
          `Any manager can go on the executive course (see [[staff|a course]]): ${EXECUTIVE_COURSE.days} days away, once a year. A head who is away does not take work over meanwhile.`,
        ],
      },
      {
        heading: 'Managers who take work over',
        body: [
          `Some of the work you do by hand a manager can do for you (since 0.24.0). Their level has to be open to hire them: Marketing managers at level ${UNLOCKS.marketingManager.level}, Sales managers at level ${UNLOCKS.salesManager.level}, and a new kind, the head of **HR**, at level ${UNLOCKS.hrManager.level}. They have no team to help: HR has none at all, so no meetings and no boost. And they work for you only with a desk, at work (a stand-in’s skill counts if they are away), and with a skill above ${AUTOMATION.skillAbove}.`,
          `**Sales:** for each item of the gift shop you can say “buy again when under so many units”, and how many boxes ([[money|gift shop]]). What is in the house and on its way together is counted, so nothing is ordered twice while a van is coming. The boxes cost what they cost you, and come by the same van. Nothing is bought if it would leave less than ${AUTOMATION.reserveDays} days of running costs in the bank. A switch in the Sales window also has them sign sponsor offers by themselves ([[sponsors]]): the best rate first, each on the show with the most listeners that can take it, if it had the minimum yesterday. Exclusive offers and offers with strings are signed too. Strings cost the show appeal and its host morale, so read the mail they send each day.`,
          'What the Sales manager bought and signed is kept for his sales report on the 1st of the month ([[inbox]]).',
          `**Marketing:** a campaign no longer starts again: the same medium for the same target works less well for two years ([[marketing]]). A campaign that was running before 0.24.0 ran on as a small newspaper ad and ends with its time. A switch in the Marketing window has the manager propose campaigns, which you accept or decline there: nothing starts or is paid until you accept, and a proposal lapses after ${AUTOMATION.proposalDays} days. Each day he picks the channel or show with the most listeners and the least promotion left (one whose promotion is still above ${AUTOMATION.promotedBelow * 100}% is left alone, and so is one with a campaign running). For it he takes the medium that should bring the most listeners for the money, the full price of all the regions it broadcasts in, up to the most a day you set with the dial beside the switch, and a run of ${AUTOMATION.campaignWeeks} weeks, the peak week, so it ends before it wears out. The marketer who leads is the lowest grade who may lead that medium, and free juniors help. He proposes nothing that would leave less than ${AUTOMATION.reserveDays} days of running costs in the bank for the whole run: he lowers the budget first. He sends one mail a day of what he proposed. If you decline a proposal, that channel or show gets no new one for ${AUTOMATION.declineDays / 7} weeks.`,
          '**HR:** a switch in the Staff window takes on an agency temp, at the agency’s price, for everyone who is away with nobody in their place ([[staff]]). Not for someone whose temp you sent away, nor for a host whose back-up stands in.',
          `**Channel managers** (since 0.25.0): a switch in the Licenses window and one in the Content window let a channel manager do two jobs, from a skill above ${AUTOMATION.skillAbove}, with a desk and at work as above. Both are off until you switch them on. **Licenses:** in a [[licenses|renewal round]] with a rival interested, the manager of that channel bids the most that no rival can beat, which is well above the reserve, so the license is kept for certain. He bids only if that leaves ${AUTOMATION.reserveDays} days of running costs in the bank; otherwise the reserve stands. With no rival interested he does nothing, since the reserve is paid anyway. **Contracts and seasons:** on the day a [[film-studios|film studio contract]] ends, your TV channel manager with the most skill signs it again, with the same studio, titles and months; a studio a rival took first is not signed, and he says so. The next season of a [[production-companies|series]] is signed too, if its last season drew at least ${percent(PRODUCTION.popularity.reference)} of the audience. Neither is signed if it would leave less than the reserve. He never places an order for a new season or a custom show. Each thing he does comes in a mail from the channel.`,
          'A switch keeps its setting while its manager is missing. The window says why the work waits.',
        ],
      },
      {
        heading: 'The facilities manager',
        body: [
          `A head of **Facilities** opens at level ${UNLOCKS.facilityManager.level} (since 0.25.0). He has no switch and no team: he tells you what the office needs. While he is at work, with a desk in a management office and a skill above ${AUTOMATION.skillAbove}, the Office window shows its desks, the upkeep, the Recommendations and the Bare and Dreadful tags on rooms ([[office]]). Without him it holds one line that says why.`,
          'On the 1st of each month he mails you up to three recommendations, the upkeep the staff cannot keep up with, the canteen and anyone without a desk, or that the office is in good order. The Upkeep group in the inbox settings mutes it. Nobody can be made head of Facilities from the staff: you hire him from the pool.',
        ],
      },
      {
        heading: 'Rivals want them too',
        body: [
          `A channel manager or the head of a department with a skill above ${POACH.managerSkill} can get an offer from a rival, as a host does ([[poaching]]): you match it or let them go. A channel manager who leaves takes the channel off the air until you have a new one. Talent managers are left alone.`,
        ],
      },
      {
        heading: 'What they want',
        body: [
          `A channel manager or head of a department with a skill above ${DEMANDS.office.above} wants a management office of ${DEMANDS.office.tiles} tiles or more, with pieces in it worth ${euro(DEMANDS.office.worth)} at the shop price: an aquarium, a dresser or a painting, not counting their desk. Above ${DEMANDS.floor.above} the office must also be on the highest floor you have rented. Above ${DEMANDS.parking.above} they also want a parking space of their own: give one from their row in the Staff window, for the rent of ${DEMANDS.parking.tiles} tiles a month (${euro(DEMANDS.parking.tiles * RENT_PER_TILE)} on normal in the capital). Their car then parks there every day ([[headquarters]]). Above ${DEMANDS.helicopter.above} they also want a company helicopter: the [[helicopter|executive helicopter]] meets it, the traffic helicopter does not.`,
          `The Staff window lists what each wants and ticks what they have. Every demand not met costs them ${DEMANDS.moralePerUnmet} morale, and makes a rival’s offer ${percent(DEMANDS.poachPerUnmet)} more likely each (the one who wants most counts, and the others are likelier to be picked). A manager with no office of their own has every demand unmet. Renting a higher floor puts the floor demand out of reach until their office moves up.`,
        ],
      },
      {
        heading: 'The management office',
        body: [
          `Managers do not work at a workstation. Every manager, of a channel or of a department, needs a **${lower(FURNITURE.managerDesk.name)}** in a **management office** of their own: one desk to a room (since 0.16.0), which you build and set up like any other ([[office]]). A desk costs ${euro(FURNITURE.managerDesk.cost)} and does not wear out; a small room is enough, as rent goes by the tile.`,
          'A channel whose manager has no desk is off the air, and a department manager without one helps nobody. The Staff window marks a manager who has no desk, and the Office window counts the desks against the managers.',
          `You are in the office yourself, as the CEO: the character you made when the game started, with a star over its head. Your own **${ROOM_TYPE_NAMES.ceoOffice}**, a kind of room of which a company has one, with a **${lower(FURNITURE.ceoDesk.name)}** in it (${euro(FURNITURE.ceoDesk.cost)}), is where you work, and nothing goes on the air without it ([[headquarters]]). Your name and your character can be changed in Settings ([[saving]]).`,
          { tip: 'Build the management office before you hire the manager, and one more for every manager after that. In a game from before 0.16.0 the desks beyond the first in a management office were bought back at their full price.' },
        ],
      },
    ],
    seeAlso: ['staff', 'channels', 'reputation'],
  },

  upkeep: {
    title: 'Cleaning, repairs and maintenance',
    category: 'company',
    summary: 'What the support staff do, and what happens without them.',
    sections: [
      {
        body: [
          'Cleaners, technicians and maintenance staff need no desk and no orders. Each day each of them goes to the room or the piece that needs them most. The Office window shows whether they keep up.',
        ],
      },
      {
        heading: 'Cleaning',
        body: [
          `Rooms get dirtier with use: an office by the people at its desks, a studio by the shows made in it, a canteen by the people it feeds. Above ${CLEANLINESS.cleanEnough}% a room is clean enough. Below that, the people in it work worse and feel worse; in a filthy room work and show quality drop to ${percent(CLEANLINESS.minFactor)}.`,
          `A cleaner of average skill restores ${CLEANLINESS.cleanerPerDay} points a day in the dirtiest room. A bin in a room makes it get dirty ${percent(DECOR.bin)} more slowly, and a dishwasher in a canteen ${percent(DECOR.dishwasher)} more slowly ([[furniture]]).`,
        ],
      },
      {
        heading: 'Repairs',
        body: [
          `Equipment wears ([[furniture]]). A technician of average skill repairs ${WEAR.technicianPerDay} points a day on the most worn piece. After the personal computer is [[research|researched]], technicians are called IT technicians; the work is the same.`,
          `Technicians also work desks (0.16.0): the master control desk while a channel goes out through it, for ${percent(MASTER_CONTROL.crew)} of a technician’s day, and the control room of every TV studio with shows on the schedule, for ${percent(CONTROL_ROOM.crew)} each ([[headquarters]], [[studios]]). They take those first, the longest hired first, and repair with what is left of their day. A control room nobody can work makes its studio’s shows weaker; a master control room nobody works keeps every channel off the air.`,
        ],
      },
      {
        heading: 'The building',
        body: [
          `Now and then the lighting or the heating fails in a room: a chance of ${(ISSUES.dailyChancePerRoom * 100).toFixed(1)}% per room per day. Until it is fixed, the [[morale]] of the people in that room suffers. It takes one maintenance worker about ${ISSUES.work} days.`,
        ],
      },
    ],
    seeAlso: ['morale', 'furniture', 'staff'],
  },

  morale: {
    title: 'Morale',
    category: 'company',
    summary: 'What makes people happy at work, and what it is worth.',
    facts: [
      ['Without anything', String(MORALE.neutral)],
      ['A canteen for all', `+${MORALE.canteenBonus}`],
      ['Hot meals for all', `+${COOKS.morale}`],
      ['A meeting', `+${MEETINGS.morale} for ${MEETINGS.lasts} days`],
      ['Post for all', `+${POST.morale}`],
      ['A strike', `after ${STRIKES.warnAfter + STRIKES.strikeAfter} days under ${STRIKES.below}`],
      ['Work at morale 100', `+${percent(MORALE.maxFactor - 1)}`],
      ['Work at morale 0', `−${percent(1 - MORALE.minFactor)}`],
    ],
    sections: [
      {
        body: [
          `Everyone has a morale from 0 to 100. It drifts a little each day toward what their workplace deserves. At ${MORALE.neutral} it changes nothing; above that people work better, up to ${percent(MORALE.maxFactor - 1)} more at 100, and below it worse, down to ${percent(1 - MORALE.minFactor)} less at 0. For hosts and producers, that goes straight into the quality of their shows. Unhappy people also fall ill more often ([[staff|sickness]]).`,
        ],
      },
      {
        heading: 'What moves it',
        body: [
          {
            table: {
              head: ['What', 'Effect'],
              rows: [
                ['A clean office, no canteen', `${MORALE.neutral}`],
                ['A canteen that serves everyone', `+${MORALE.canteenBonus}; less if it serves only part of the staff`],
                ['Hot meals from its cooks', `+${COOKS.morale} for everyone who gets one`],
                ['Their team’s meeting', `+${MEETINGS.morale} for ${MEETINGS.lasts} days, less when people have to stand`],
                ['The yearly office party', `+${PARTY.canteen.morale} for ${PARTY.lasts} days after a party in the canteen (${euro(PARTY.canteen.perGuest)} a head), +${PARTY.hall.morale} after one in the event hall (${euro(PARTY.hall.perGuest)} a head), less when the room is too small for the staff. It also halves boredom for ${PARTY.boredDays} days. Once a calendar year, and you throw it yourself, on the Morale tab under Teams in the Staff window`],
                ['A manager’s or host’s demand not met', `−${DEMANDS.moralePerUnmet} for each ([[managers]], [[hosts]])`],
                ['The post, sorted', `+${POST.morale} for everyone whose post is sorted`],
                ['Comfort pieces in the room, or in the canteen', `+${COMFORT.perPiece} each (an aquarium ${FURNITURE.aquarium.comfort}), the best ${COMFORT.maxPieces} of a room`],
                ['Complete toilets on the floor', `+${COMFORT.toilets}`],
                ['A dirty room', `up to −${MORALE.dirtPenalty}`],
                ['A bare workroom, from ' + `${BARE.from} staff`, `−${BARE.perMissing} for each of ${BARE.comfort} comfort points and a bin it lacks, up to −${BARE.perMissing * (BARE.comfort + 1)}; the worst of someone’s rooms counts`],
                ['A team scattered over offices, from ' + `${TOGETHER.from} staff`, `−${TOGETHER.penalty} for someone at a workstation with fewer than ${TOGETHER.mates} of their team in the room (all of them, in a smaller team)`],
                ['Lighting or heating out of order', `−${MORALE.issuePenalty}`],
                ['A host who is unsafe to work with (hosts and production team; half while coached)', `−${PSYCHOLOGY.moralePenalty}`],
                ['The same work for years (boredom)', `up to −${BOREDOM.max}; a new TV screen, flat screen or radio in the canteen takes ${percent(BOREDOM.relief)} off for ${BOREDOM.reliefDays} days`],
                ['A manager’s demand not met ([[managers]])', `−${DEMANDS.moralePerUnmet} for each`],
              ],
            },
          },
          'Morale tops out at 100. A canteen and its comfort alone no longer get people there (since 0.15.0): the cook, the meetings and the post do the rest. The Teams tab of the Staff window shows each team’s morale and its meetings; its Morale tab has the office party, what lifts everyone’s morale, what people say and who is bored.',
        ],
      },
      {
        heading: 'What is on their mind',
        body: [
          'Click someone in the office to hear what is on their mind: up to three short thoughts, the problems you can fix first (no desk, no show, a dirty room, a fault, fans at the door), then offers and leaving, then the good things. The first one shows on their card in the Staff window as well, and the morale there says what it is made of. The Morale tab under Teams adds up what people say. Thoughts only tell you how things stand today; they change nothing.',
        ],
      },
      {
        heading: 'The canteen',
        body: [
          `A canteen is a room with at least a table, a coffee machine, a fridge and a counter. Nobody needs a chair of their own: people do not all eat at once, so a table with four chairs serves ${STAFF_PER_TABLE} people over the day. A growing staff needs more tables, and a dirty canteen serves fewer.`,
          `With a **stove** (${euro(FURNITURE.stove.cost)}) and a **cook** at it there are hot meals as well. A cook of average skill cooks for ${COOKS.mealsEach} people a day; more skill, a clean canteen and good spirits make it more. Everyone who gets a hot meal gains ${COOKS.morale} morale, and nobody gets one the canteen has no seat for. Each cook needs a stove of their own.`,
        ],
      },
      {
        heading: 'Meetings',
        body: [
          `In a **meeting room** with a meeting table (${euro(FURNITURE.meetingTable.cost)}, ${SEATS_PER_MEETING_TABLE} seats), a manager can call their team together: the manager of Production for the production staff, writers, video editors and audio engineers; the manager of Sales, Marketing or R&D for theirs. Hosts and support staff have no meetings. The button is on the Teams tab of the Staff window, and so is a choice of room for each team: if it is taken that day, they get the largest free one. The team sits at the table from ${MEETINGS.from}:00 to ${MEETINGS.to}:00 on the day, and anyone without a seat stands: each of them costs ${MEETINGS.standing} morale (shared over the team, down to nothing) and a share of the day's work.`,
          `A **channel manager** at a desk calls the meetings of the production team of their channel: everyone in production who works on its shows, and the audio engineer you put on it. Someone on the shows of two such channels meets with the one where most of their shows air. They no longer sit in the meeting of Production, which is for those who are left; a channel manager needs no manager of Production for theirs. Each channel has its own row on the Teams tab, with its own Meeting button and “Every month”.`,
          `A meeting lifts the team’s morale by ${MEETINGS.morale} for ${MEETINGS.lasts} days, in full when everyone has a seat, and for less when the team is bigger than the room; a flip chart in the room makes it ${percent(DECOR.flipChart)} more. It costs a day: while the team sits there, it gets only ${percent(MEETINGS.workOnTheDay)} of its work done. A team meets once every ${MEETINGS.every} days at most, and a meeting room holds one meeting a day. On the day of a meeting you see the team at the table from ${MEETINGS.from}:00 to ${MEETINGS.to}:00. Tick “Every month” and the team meets by itself whenever it may and a room is free.`,
          `After each meeting the leader e-mails you the **minutes**: where the team met, who came, a point of business from their work, and the date of the next meeting. They are a notice, so they land in the Notices folder of the [[inbox]] without a toast. Untick “Minutes” beside “Every month” to stop them for a team, or switch off the group “Minutes” under “Which news” in the [[inbox]] to stop them for all.`,
        ],
      },
      {
        heading: 'The post',
        body: [
          `Letters come in every day: for the staff, from listeners, and fan mail for the hosts. In a **post room** a clerk at a sorting case (${euro(FURNITURE.sortingCase.cost)}) sorts them: a clerk of average skill sorts the post of ${POST.staffEach} people. Everyone whose post is sorted gains ${POST.morale} morale, and while a clerk is at work the fan mail reaches the [[hosts]], whose fame grows ${POST.fameGrowth} times as fast. The clerks also sort the goods of the gift shop, with the time the letters leave over: the boxes the delivery van brings, and the parcels of orders ([[money]]).`,
          'The bought titles come by post too: a [[content-market|library]] can’t be built, and no titles bought, without a post room with its sorting case, until a library has a server rack. A post room with its sorting case is enough to build a library, but the titles of a [[film-studios|studio contract]] come in boxes that need a clerk to sort them into it (with a server rack they arrive at once).',
        ],
      },
      {
        heading: 'Strikes',
        body: [
          `The staff are in teams: the hosts; production (with the writers, the video editors and the audio engineers); sales; marketing; R&D; and the support staff (cleaners, technicians, maintenance, cooks and clerks). Managers belong to none. A team whose average morale stays under ${STRIKES.below} for ${STRIKES.warnAfter} days **threatens to strike**, and says on which day. If its morale is still under ${STRIKES.below} then, ${STRIKES.strikeAfter} days later, it walks out for ${STRIKES.days} days. Morale back at ${STRIKES.recover} or more calls it off.`,
          `On strike, a team does nothing: hosts present nothing and their shows go to reruns, production makes no shows, sales and marketing stop, R&D earns no points, and the support staff neither clean nor repair. Strikers stay at home. A bonus of ${percent(STRIKES.bonusMonths)} of a month’s salary each ends a strike at once. However it ends, the team comes back ${STRIKES.moraleAfter} points happier, for having been heard; if nothing changes, it will not last.`,
          { tip: 'A strike starts with what made the morale low: a dirty office, broken lighting or heating, no canteen. Put that right first; a meeting buys a month.' },
        ],
      },
    ],
    seeAlso: ['upkeep', 'office', 'staff', 'managers'],
  },

  // --- On the air ---

  channels: {
    title: 'Channels',
    category: 'air',
    summary: 'What a channel is and what it needs.',
    facts: [
      ['Most channels', String(MAX_PLAYER_CHANNELS)],
      ['Needs', 'A channel manager, a license and a master control room'],
      ['Warning', `After ${OFF_AIR_WARNING.days} days off the air`],
    ],
    sections: [
      {
        body: [
          `A channel is a radio station or a TV station. It has a name, a logo, a [[managers|channel manager]], a [[schedule]] of five slots, and a [[licenses|license]] for each region it broadcasts in. You can have up to ${MAX_PLAYER_CHANNELS}.`,
          'A channel is **off the air** while it has no manager or no license, while the company has no CEO’s office or no reception desk, and while there is no master control room with a technician at its desk ([[headquarters]]). The channel’s row in the list says which, and so does its page. Open a channel from the list: its Settings tab is where its manager is chosen, from the channel managers you have hired (one runs one channel), and its Licences tab is where you buy licenses. Its Staffing tab shows who makes the shows on its schedule, and its Ratings tab its week, its trend and its slots; the figures of the whole company stay under Staffing and Ratings in the menu.',
          `A channel that has been off the air for ${OFF_AIR_WARNING.days} days in a row gets a warning in the news, with the reason; so does a show on the schedule that has not gone out for as long. It is said once, until it goes out again.`,
          'With radio and TV channels both, the list can be narrowed to one kind. Each channel’s row and page have a “Schedule” button that opens its [[schedule]], where its [[shows]] are made and put in a slot.',
          'The same schedule goes out in every region the channel has a license for. That is what makes a second region cheap: the shows and the people are paid for already.',
        ],
      },
      {
        heading: 'Specialization',
        body: [
          `When ${SPECIALIZATION.minSlots} or more of the five slots hold shows from the same group (Music, News & Talk, Entertainment, Fiction, Sports or Factual), the channel is known for it, and those shows are ${percent(SPECIALIZATION.bonus - 1)} more appealing. A radio station that specialises in music can also have a music scheduler, who adds up to ${percent(SCHEDULERS.bonus)} to its music shows ([[writers]]).`,
        ],
      },
    ],
    seeAlso: ['licenses', 'schedule', 'reputation', 'managers', 'headquarters', 'ad-minutes'],
  },

  'ad-minutes': {
    title: 'Ad minutes',
    category: 'air',
    summary: 'How long a channel’s ad breaks are: more money now, fewer listeners later.',
    facts: [
      ['The dial', `${ADS.min} to ${ADS.max} minutes an hour, a channel at a time`],
      ['A new channel', `${ADS.neutral} minutes`],
      ['The limit', `${ADS.limit} minutes, ${ADS.lawLimit} from 1 January ${ADS.lawYear}`],
      ['Over the limit', `${percent(ADS.complaint)} a day of a complaint, for each minute over`],
    ],
    sections: [
      {
        body: [
          `Every hour a channel sells some minutes of ads, in spots of ${ADS.adMinutes * 60} seconds. You choose how many, channel by channel, on its page in the Channels window: from ${ADS.min} minutes (${ADS.min / ADS.adMinutes} ads) to ${ADS.max} minutes (${ADS.max / ADS.adMinutes} ads), a spot at a time. A new channel runs ${ADS.neutral} minutes, which earns what the game always has.`,
          `**More minutes, more ad money, if they sell.** The ad money of every show on the channel goes up in proportion to the minutes that sell: ${ADS.max} minutes earn ${percent(ADS.max / ADS.neutral - 1)} more than ${ADS.neutral}, and ${ADS.min} earn ${percent(1 - ADS.min / ADS.neutral)} less (see “What sells”). A [[sponsors|sponsor]]’s extra and music royalties ([[money]]) follow, because they are a share of it. Teleshopping fees, merchandise and shows sold to a rival do not change.`,
          `**Listeners mind.** Each minute above ${ADS.neutral} makes every show on the channel ${percent(ADS.appeal)} less appealing at once ([[ratings]]), and each minute below makes it ${percent(ADS.appeal)} more. Slowly, too, the channel’s [[reputation]] works towards a level ${percent(ADS.reputation)} lower for each minute above ${ADS.neutral} and ${percent(ADS.reputation)} higher for each below. It moves about 1% of the way a day, so a long break pays quickly and then costs.`,
          'A [[sponsors|sponsor]] asks for a number of listeners. A channel that loses listeners to long breaks can miss it and pay the penalty.',
        ],
      },
      {
        heading: 'What sells',
        body: [
          `Advertisers do not buy every minute you offer. In each slot they want ${ADS.demand.floor} minutes an hour at the least, and more for a big audience and a good name: all ${ADS.demand.full} when the slot draws ${ADS.demand.fullAt.radio.toLocaleString('en-GB')} radio listeners (${ADS.demand.fullAt.tv.toLocaleString('en-GB')} TV viewers) and the channel’s [[reputation]] is as good as it gets. A poor name takes up to ${percent(ADS.demand.reputationShare)} of what the audience would have added.`,
          'You earn from the smaller of your dial and what advertisers want. Minutes above that go unsold: listeners still hear the break, and it still counts against appeal and reputation, but nobody pays for it. So when demand is low, a shorter break costs no money. Long breaks pay only when advertisers want them.',
          `A [[sponsors|sponsor]] buys all the breaks of its show, so a show with a sponsor is always sold out. A salesperson on **airtime** (set on the Team tab of the Sales window, [[sponsors]]) finds buyers for more: up to ${ADS.sellers.minutes} more minutes of demand at a grade of 100, on each of the ${ADS.sellers.channelsEach} channels they look after, the ones with the most listeners first. Rivals sell all they run.`,
          'The Channels window says how many minutes advertisers bought yesterday, and Penny notices when a fifth of them go unsold for a week.',
        ],
      },
      {
        heading: 'The law',
        body: [
          `From the start the limit is ${ADS.limit} minutes an hour. Parliament shortens it to ${ADS.lawLimit} on 1 January ${ADS.lawYear} (a change to the law of 1970, [[broadcasting-act]]); the news and a message from the [[broadcasting-authority]] come a month before, and the first of January brings a warning naming any channel still over. There is no later change.`,
          `A channel over the limit is not caught at once. Each day, viewers complain with a ${percent(ADS.complaint)} chance for each minute over, so one minute over is a complaint every hundred days or so, and two minutes over twice as often. The complaint is decided and fined as any other ([[broadcasting-authority]]), and a fine is on the license’s record when it comes to the renewal.`,
          'Your rivals run their breaks within the limit and the dial does not change them.',
        ],
      },
    ],
    seeAlso: ['channels', 'money', 'reputation', 'broadcasting-authority', 'broadcasting-act'],
  },

  licenses: {
    title: 'Licenses',
    category: 'air',
    summary: 'The permit to broadcast in a region: prices, numbers and terms.',
    facts: [
      ['A license runs', `${RENEWAL.termYears} years`],
      ['After giving one up', `no new one there for ${RENEWAL.barYears} years`],
    ],
    sections: [
      {
        body: [
          'The Licenses window shows the map of Etheria for radio or TV. A region is dark purple where you are live, light purple where licenses are free, and striped where it is not open to you yet. A yellow dot on Licenses in the menu means an auction waits for your bid, or a region has a free license one of your channels could buy. The Competition panel with the rivals is in the same window.',
          `A new company buys its first license in the region it likes. Licenses in other regions, and the auctions of new ones, open with the milestone ${opensWith('regions')} ([[milestones]]).`,
          'To broadcast in a region, a channel needs a license for it: one for radio, another for TV. A license costs a price once and a fee every month. Both follow the number of people in the region, so they rise as it grows. The table has the prices of 1970 on normal; the [[saving|difficulty]] makes them lower or higher.',
          {
            table: {
              head: ['Region', 'People in 1970', 'Radio license', 'Radio fee a month', 'TV license', 'TV fee a month'],
              rows: REGIONS.map((r) => [r.name, count(r.population1970), euro(licensePrice('radio', r.id, LIST_PRICES)), euro(licenseMonthly('radio', r.id, LIST_PRICES)), euro(licensePrice('tv', r.id, LIST_PRICES)), euro(licenseMonthly('tv', r.id, LIST_PRICES))]),
            },
          },
        ],
      },
      {
        heading: 'Each radio license costs more than the last',
        body: [
          `The table is the price of a first license. For every radio license your company already holds, the next one costs the list price plus ${LICENSE_RISE.price} times the list price more, and the fee of every radio license you hold goes up ${Math.round(LICENSE_RISE.monthly * 100)}% for each one after the first, up to ${Math.round((LICENSE_RISE.maxMonthly - 1) * 100)}%. A license you win at an [[auctions|auction]] is dearer in the same way; a renewal is not. TV is not affected.`,
          `A new radio license also needs time to bring its listeners: in a region new to you, a channel reaches ${Math.round(LICENSE_RAMP.start * 100)}% of the people at first, and all of them after ${LICENSE_RAMP.days} days. Growing is still the way to win, but it takes years, not months.`,
        ],
      },
      {
        heading: 'How many there are',
        body: [
          `A region has ${RADIO_LICENSE_SLOTS.base} radio licenses, plus one for every ${count(RADIO_LICENSE_SLOTS.peoplePerSlot)} people. Your [[rivals]] hold some of them from the start.`,
          'TV licenses are few. The broadcasting authority issues them one at a time, in fixed years; the public broadcaster [[epb]] holds the first in every region.',
          { table: { head: ['Region', 'TV licenses issued in'], rows: REGIONS.map((r) => [r.name, TV_LICENSE_YEARS[r.id].join(', ')]) } },
          'Every region gets a second TV license in 1971 or 1972; the license screens say when the next one comes.',
          'A license that is still free can be bought at the list price. One that is issued later is [[auctions|auctioned]].',
          'A [[dilemmas|dilemma]] can give you licenses at no cost. The Licenses window says how many are left. You still pay the monthly fee, and they don’t work at an auction or a takeover.',
          'The last TV licenses come late: the Capital’s in 1987 and 1996, the North’s in 1990, the Heartland’s in 1993 and the Coast’s in 1999. A third TV channel opens at level 12 to use them (see [[levels]]). No company runs more than three TV channels.',
        ],
      },
      {
        heading: 'Terms',
        body: [
          `A license runs for ${RENEWAL.termYears} years and then goes into a renewal round, where rivals can bid for it ([[auctions]]). A license you give up is not refunded, and you cannot get another for that medium in that region for ${RENEWAL.barYears} years.`,
          `From level ${UNLOCKS.takeovers.level} a rival’s license can also be bought outright, one region at a time, and from level ${UNLOCKS.wholeTakeover.level} a whole rival with all its licenses ([[rivals]]).`,
          `From level ${UNLOCKS.transmitters.level} each license can also take a stronger transmitter, which reaches more of its region ([[transmitters]]).`,
        ],
      },
    ],
    seeAlso: ['auctions', 'broadcasting-authority', 'channels', 'etheria', 'reputation', 'transmitters'],
  },

  'broadcasting-authority': {
    title: 'The broadcasting authority',
    category: 'air',
    summary: 'The rules your channels keep, the complaints and fines when they don’t, and what a record does at the renewal.',
    facts: [
      ['Decides a complaint', `${REGULATOR.decideDays} days after it comes in`],
      ['A fine', `${euro(REGULATOR.fine.min)} or ${REGULATOR.fine.adDays} days of the channel’s ad income`],
      ['A repeat', 'double, within a year'],
    ],
    sections: [
      {
        body: [
          'The authority that issued your licenses ([[broadcasting-act|the law of 1970]]) also writes the rules for what may be aired. Viewers complain to it, and it decides. Your rivals keep the rules; you are the one it watches. Everything is on the Licenses screen.',
        ],
      },
      {
        heading: 'The rules',
        body: [
          {
            list: [
              `**Films for adults** air only in the late-night slot. About ${percent(REGULATOR.adultShare)} of the films from the [[film-studios]] are for adults, and are marked **18**. Your library puts one in the earlier slots only when it has nothing else of that genre, and the [[schedule]] warns you. Radio has nothing for adults.`,
              `**Teleshopping**: at most ${REGULATOR.teleshoppingSlots} slot a day on a channel.`,
              `**Ad breaks**: at most ${ADS.limit} minutes an hour, and ${ADS.lawLimit} from 1 January ${ADS.lawYear} ([[ad-minutes]]).`,
            ],
          },
        ],
      },
      {
        heading: 'Complaints and fines',
        body: [
          `Break one of the first two and viewers complain the same day. Run ad breaks over the limit and there is a ${percent(ADS.complaint)} chance a day of a complaint for each minute over, so it is a matter of time. A channel has one open complaint per rule. The authority decides it ${REGULATOR.decideDays} days later, and upholds ${percent(REGULATOR.upheld)} of them. If it does, you pay the fine: ${euro(REGULATOR.fine.min)}, or ${REGULATOR.fine.adDays} days of what the channel earns in advertising, whichever is more, and double for the same rule within a year. The fine is its own line in the Finance report, and the difficulty changes it as it does your other costs.`,
          `A lawyer at a desk takes ${LEGAL.lawyerCut * 100} points off the chance of a complaint being upheld ([[lawsuits]]), down to ${percent(LEGAL.minLoss)}.`,
          `Another rule comes with the paid phone votes of game shows, talent shows and reality TV: viewers who paid to vote and were not counted may complain, on a day when more than ${percent(VOTES.overload)} of the votes go unanswered ([[call-centre]]).`,
        ],
      },
      {
        heading: 'The record',
        body: [
          `Every license has a record for its term. At the renewal round ([[auctions]]) your advantage as holder, ${percent(RENEWAL.holderAdvantage)}, goes down by ${percent(REGULATOR.upheldCut)} for each upheld complaint. It never goes below nothing. A license that is renewed starts a clean record.`,
        ],
      },
    ],
    seeAlso: ['licenses', 'auctions', 'lawsuits', 'broadcasting-act'],
  },

  'call-centre': {
    title: 'The call centre',
    category: 'company',
    summary: 'Call agents answer the phone: listeners ringing in to talk radio, viewers paying to vote, and orders for your merchandise.',
    facts: [
      ['A call agent answers', `about ${CALLS.each} calls a day`],
      ['A call desk costs', euro(FURNITURE.callDesk.cost)],
      ['Call agents from', `${getTech('phoneIns').year}, with ${getTech('phoneIns').name}`],
      ['Phone votes from', `${getTech('premiumLines').year}, with ${getTech('premiumLines').name}`],
    ],
    sections: [
      {
        body: [
          `A **call centre** is a room with **call desks** (${euro(FURNITURE.callDesk.cost)}), one for each **call agent** you hire ([[staff]]). A call agent of average skill answers about ${CALLS.each} calls a day; a weaker or unhappy one answers fewer ([[morale]]). They belong to the support staff. The room’s panel on the Office screen shows yesterday’s calls.`,
          'The agents answer the calls in turn: first the call-ins, then the hit list’s requests, then the votes, and with whatever time is left, the mail orders. A call centre that is short loses votes first, never call-ins.',
        ],
      },
      {
        heading: 'Hit list requests',
        body: [
          `Each ${getGenre('hitList').name.toLowerCase()} on the air brings ${REQUESTS.perShow} requests a day for the tracks listeners want to hear. The agents answer them after the call-ins. The clerks of a post room answer the rest by letter, with the time the staff’s post leaves over: ${REQUESTS.perStaff} requests for each person’s worth of it, so a clerk takes about as many as an agent. The goods of the gift shop come after them ([[money]]). A hit list whose requests are all answered is ${percent(REQUESTS.bonus - 1)} more appealing, and its fans grow ${REQUESTS.fans} times as fast, in proportion to the share answered. Without any agent or clerk at their desks the show can’t be made ([[genres]]).`,
        ],
      },
      {
        heading: 'Call-ins',
        body: [
          `Listeners phone in to the radio shows of ${list(CALLS.callInGenres.map((id) => getGenre(id).name))}: ${CALLS.callIn} calls a day for each such show on the air. These calls are free, but you need agents to answer them, and so you need to have researched **${getTech('phoneIns').name}** (${getTech('phoneIns').year}). A show whose calls are answered is up to ${percent(CALLS.callInBonus - 1)} more appealing, in proportion to the share of its calls the agents take ([[ratings]]).`,
        ],
      },
      {
        heading: 'Phone votes',
        body: [
          `Once you have researched **${getTech('premiumLines').name}** (${getTech('premiumLines').year}) viewers of ${list(VOTES.genres.map((id) => getGenre(id).name))} can pay to vote: ${+(VOTES.share * 100).toFixed(2)}% of the viewers of each such show ring in, and each vote pays ${cents(VOTES.price)}. Only the votes your agents answer pay, and the money counts as revenue, as a line of its own in Finance ([[money]]). Votes need a call centre: without agents at their desks there are none.`,
          `**The scandal.** On a day when more than ${percent(VOTES.overload)} of the votes go unanswered, viewers who paid and were not counted may complain: there is a ${percent(VOTES.scandalChance)} chance of it each such day. It goes to the [[broadcasting-authority]] like any complaint, with a fine and a mark on the license’s record.`,
        ],
      },
      {
        heading: 'Mail orders',
        body: [
          `Agents who have no call-ins or votes left take orders for your shows’ merchandise ([[money]]). For every ${CALLS.each} calls of spare time, the people packing orders in the storage room next to the gift shop can handle ${percent(MAIL.lift)} more orders, up to ${percent(MAIL.max)}. It only matters once the gift shop takes orders, and a salesperson is on orders. The parcels they pack go through the post room and out on the afternoon van ([[money]]).`,
          { tip: 'Start with a few agents and watch the Calls line of the room: if votes go unanswered, hire more before the authority hears of it.' },
        ],
      },
    ],
    seeAlso: ['staff', 'broadcasting-authority', 'research', 'shows'],
  },

  auctions: {
    title: 'Auctions and renewals',
    category: 'air',
    summary: 'How new licenses are sold, and how you keep the ones you have.',
    sections: [
      {
        heading: 'A new license',
        body: [
          `When a new license is issued in a region, it is auctioned for ${AUCTION.days} days. Everyone bids once, without seeing the other bids; the highest bid wins and is paid at once. The lowest bid allowed is the list price. The auction names the rivals that want the license and can pay the reserve, not what they bid. A rival pays what it bids from its own money and cannot bid more than it has to spare, and a rival that watches you bids up to ${Math.round(RIVALRY.bidPush * 100)}% harder as its rivalry rises.`,
          'Auctions are in the Licenses window.',
        ],
      },
      {
        heading: 'A renewal round',
        body: [
          `A license runs ${RENEWAL.termYears} years. You are warned a year before it ends, and for the last ${RENEWAL.auctionDays} days it is auctioned again. The lowest bid is what the license earns in advertising in about ${Math.round(RENEWAL.reserveYears * 12)} months, and never less than the list price.`,
          `As the holder you have an advantage: your bid counts for ${percent(RENEWAL.holderAdvantage)} more than it is. If you don’t bid, or a rival outbids you, the license and the region are gone, and you cannot buy a license for that medium there for ${RENEWAL.barYears} years.`,
          'The same goes for your rivals: when one of their licenses comes up, you can bid for it.',
          'A channel manager can defend your licenses for you (since 0.25.0): see [[managers]]. His bid is the most that no rival can beat, so it costs more than the reserve.',
        ],
      },
      {
        heading: 'Event rights',
        body: ['The TV rights to a World Cup or the Olympics are auctioned the same way; see [[sports-rights]].'],
      },
    ],
    seeAlso: ['licenses', 'broadcasting-authority', 'rivals', 'sports-rights'],
  },

  shows: {
    title: 'Shows',
    category: 'air',
    summary: 'Making a show, and what makes it good.',
    sections: [
      {
        body: [
          'There are two kinds of program. A **produced show** is made by your own people: it has a genre, a host, production staff and a studio. A **library program** airs titles you bought on the [[content-market]]; it needs none of those, only a library. Library programs are for television.',
          `A host presents one show, which is one slot a day: a full day of produced shows takes a host for every slot. Someone in production can work on ${MAX_SHOWS_PER_PERSON} shows at most.`,
        ],
      },
      {
        heading: 'Where shows are made',
        body: [
          'Shows are made on the [[schedule]] of a channel: in On air, press “Schedule” on the channel’s row or page. A radio channel’s schedule has a button for a radio show and one for a radio talk show; a TV channel’s for a produced TV show and one for a program from the library. A new show starts in no slot. The form opens in a window of its own, which you can move and make bigger.',
          'Press a show, on the schedule or beside it, to see it in full: its quality, what it is made of and its sponsor. That is where it is changed, revamped or, for a show its writers make, rewritten, or, for a news or talk show, swapped ([[freshness]]), and cancelled.',
        ],
      },
      {
        heading: 'Who makes what',
        body: [
          `**Staffing**, in On air, has every show in one place. A grid shows which show each studio makes in every slot, and on which channel. Under it is a card for each produced show: its host, with their skill and the genres they are best at, its producers, writers and editor, and a tag that says whether it has enough people. Beside it are the people who could take on another show. Its Change button opens the show on its channel’s schedule. Each channel’s page has a Staffing tab with the cards of the shows on its schedule.`,
          `A show is **short** when fewer of its producers are at a desk than its genre needs; its production drops in proportion. A producer without a workstation does not count. The schedule tags a show that is short, the Staffing tab gets a dot, and you get a message the day a show on the air falls short. A producer beyond the ${EXTRA_PRODUCER.max} extras who still help adds nothing, and is better on another show. A news, sports or talk show says "journalists" where the others say "producers".`,
        ],
      },
      {
        heading: 'Quality',
        body: [
          'A produced show’s quality comes from three things. They multiply, so one weak one pulls the whole show down.',
          {
            table: {
              head: ['Part', 'Weight', 'What it is'],
              rows: [
                ['The host', '40%', 'Their skill, in full for a genre they are best at ([[hosts]]).'],
                ['Production', '30%', `The average skill of the best producers or journalists on the show, as many as the genre needs, a journalist counted by their fit ([[journalists]]). With fewer than that it drops in proportion; every one beyond that adds ${percent(EXTRA_PRODUCER.bonus)}, for up to ${EXTRA_PRODUCER.max} of them.`],
                ['The studio', '30%', 'How its equipment compares with the times ([[studios]]).'],
              ],
            },
          },
          'A dirty studio and low [[morale]] lower the result; good morale raises it. The show’s form shows the quality to expect before you create it.',
          'A talk show, the news and reality TV can be sued, and have a tone: careful, normal or bold. A bold show draws more people and is sued more often ([[lawsuits]]).',
        ],
      },
      {
        heading: 'From quality to listeners',
        body: ['Quality is the start. How many people a show draws also depends on who is listening at that hour, what the genre means to them, how fresh the show is, the host’s fame and the channel’s name. That is in [[ratings]].'],
      },
    ],
    seeAlso: ['genres', 'schedule', 'ratings', 'freshness'],
  },

  genres: {
    title: 'Genres',
    category: 'air',
    summary: 'Every kind of show, where it is made and who likes it.',
    sections: [
      {
        body: [
          'A show’s genre decides which studio it needs, how many producers (journalists, for news, sports and talk: [[journalists]]), and how much each [[audiences|audience]] cares for it: **High** counts in full, **Medium** for 60% and **Low** for 25%. “From” is the year the genre exists; some also need [[research]] before you can make them.',
        ],
      },
      {
        heading: 'Radio',
        body: [
          { table: { head: genreHead, rows: genreRows('radio') } },
          `${getGenre('hitList').name} plays the charts, so it needs the Top 40 records, and a channel can air only one. Listeners send in ${REQUESTS.perShow} requests a day, by phone to the call centre or by letter to the post room: the more are answered, the more appealing the show is, up to ${percent(REQUESTS.bonus - 1)}, and the faster its fans grow ([[call-centre]]). With no call agent and no clerk at their desks it can’t be made, and a rerun airs. Its show sells mixtapes in the gift shop ([[furniture]]).`,
        ],
      },
      {
        heading: 'Television',
        body: [
          { table: { head: genreHead, rows: genreRows('tv') } },
          `${getGenre('tvSports').name} shows the games while you hold sports broadcast rights, and only talks about sport without them ([[sports-rights]]). ${getGenre('teleshopping').name} draws few viewers but pays a fee for every airing instead of advertising.`,
        ],
      },
    ],
    seeAlso: ['shows', 'audiences', 'schedule', 'television'],
  },

  schedule: {
    title: 'The schedule',
    category: 'air',
    summary: 'Five slots a day, and who is tuned in when.',
    sections: [
      {
        body: [
          `A channel’s day has five slots: ${list(SLOTS.map((slot) => lower(SLOT_NAMES[slot])))}. The schedule repeats every day. A show fills one slot on one channel.`,
          'Each channel has a schedule of its own: in On air, press “Schedule” on the channel’s row or page. Above the slots are the shows of its medium that are in no slot yet, and those on your other channels. To put a show in a slot, drag it there, or press the show and then the slot. A show dragged onto a slot that is taken changes places with the show that was there; one dragged back to the row above goes off the air.',
          'On television the shows come from three sources, and the row above the slots has a tab for each. **Live** is every show broadcast live from a studio: news, sport, talk and the like. **In-house** is every show your own staff write and record in advance: kids’ shows, soaps, sitcoms and reality. **External** is every program of titles you have bought, have on a studio contract or a season deal ([[film-studios]], [[production-companies]]), or have ordered ([[content-market]]). Under External each library program also tells where its titles came from. The tabs only sort the row of waiting shows; the slots stay as they are.',
          'The morning show can only air in the morning slot, so a channel has at most one a day.',
          'An empty slot is filled by the channel manager with a **rerun**, which hardly anyone tunes in for. A show that can’t air, because its studio is not ready or it has no host, becomes a rerun too; its slot names the problem.',
          'A studio and a host can’t be in two places at once: two shows in the same slot on different channels need different studios and different hosts.',
        ],
      },
      {
        heading: 'Who is tuned in',
        body: [
          'The share of each audience that has the radio on:',
          { table: { head: slotHead, rows: tunedRows('radio') } },
          'And the television:',
          { table: { head: slotHead, rows: tunedRows('tv') } },
          { tip: 'Radio is a morning medium and television an evening one. Put your best show where the most people are, and the show for an audience where that audience is. Each slot on the schedule names who is tuned in, and with a show pressed, how well it suits the slot ([[market-leader]]).' },
        ],
      },
    ],
    seeAlso: ['shows', 'audiences', 'genres', 'ratings'],
  },

  'market-leader': {
    title: 'Becoming the biggest',
    category: 'air',
    summary: 'What wins listeners and viewers, slot by slot, channel by channel and region by region.',
    sections: [
      {
        body: [
          'The biggest company in radio, or in television, is the one with the most listeners or viewers over all regions together: more than any rival company. Being it is a milestone, and the Ratings page says who is ([[ratings]]).',
          'There is no single way there, but the game rewards a few things above all.',
        ],
      },
      {
        heading: 'Win the audience in each slot',
        body: [
          'Every slot has its own crowd ([[schedule]]): on the radio, the morning belongs to workers, professionals, families and seniors, and late at night to students and teens; on television more than half of everyone watches in the evening. A show is chosen by how much the people tuned in like its genre ([[genres]]), so the same show draws more in one slot than in another.',
          'People divide over the shows by appeal **squared** ([[ratings]]). Being the clear first choice of the audiences in a slot pays far more than being a fair second choice for everyone.',
          { tip: 'On the schedule, each slot says who is tuned in. Press a show and every slot says how well it suits it: good, fair or poor. An empty slot names the genres that would suit it best.' },
        ],
      },
      {
        heading: 'Specialize, or not',
        body: [
          `${SPECIALIZATION.minSlots} slots of one kind of genre (music, fiction, news and talk…) make those shows ${percent(SPECIALIZATION.bonus - 1)} more appealing ([[channels]]). That can be worth a slot that suits its crowd a little less, and Penny's first schedule is built that way. A channel can also follow its crowds slot by slot instead: both work, and the schedule says what each choice gives.`,
        ],
      },
      {
        heading: 'More channels, for other people',
        body: [
          `A company can run up to ${MAX_PLAYER_CHANNELS} channels. Your own channels share the audience between them exactly as rivals do: a second music station takes listeners from the first. A second channel grows the company when it is aimed at the audiences the first one leaves to others, such as news and talk for professionals and seniors beside music for the young.`,
        ],
      },
      {
        heading: 'More regions',
        body: ['Listeners and viewers are counted over every region a channel broadcasts in, so every license adds people ([[licenses]]). Each region has its own three audiences ([[audiences]]); a channel suits some regions better than others.'],
      },
      {
        heading: 'Keeping what you have',
        body: [
          {
            list: [
              '**Freshness:** a show goes stale a little every day; a revamp makes it new, a rewrite of its format does for a show its writers make, and a swap of segments for a news or talk show ([[freshness]]). Bought titles go stale with every airing and need rest between airings ([[content-market]]).',
              '**Reputation:** a channel’s reputation moves towards the average quality of all five slots, so reruns and weak shows pull every slot down ([[reputation]]).',
              '**Rivals:** every quarter each rival channel replaces its weakest show, rivals get better every year, and they move into new regions ([[rivals]]).',
              '**Marketing** lifts a show or a channel while it runs, and fades after ([[marketing]]).',
            ],
          },
          'A show’s card on the schedule shows each of these as a figure, with arrows against a week ago, and the strongest rival in its slot. When a show loses much of its audience in a week, the news says why.',
        ],
      },
      {
        heading: 'And the money',
        body: ['Audiences are not worth the same to advertisers: professionals the most, students the least ([[audiences]]). The biggest audience is not always the richest one, and a sponsor pays more for the audience it wants ([[sponsors]]).'],
      },
    ],
    seeAlso: ['schedule', 'ratings', 'audiences', 'channels', 'rivals'],
  },

  audiences: {
    title: 'Audiences',
    category: 'air',
    summary: 'The six groups of people, how many there are and what they are worth.',
    sections: [
      {
        body: [
          'The people of [[etheria]] come in six groups. They like different [[genres]], listen at different hours ([[schedule]]), and are worth different amounts to advertisers.',
          {
            table: {
              head: ['Audience', 'Share in 1970', 'Share in 2030', 'Worth to advertisers'],
              rows: AUDIENCES.map((a) => [a.name, percent(a.share), percent(a.share2030), `× ${a.sponsorValue}`]),
            },
          },
          'The shares shift evenly over the years: the country gets older and better educated.',
        ],
      },
      {
        heading: 'By region',
        body: [
          `Each region has three audiences that are its own. They are twice as common there as in a region where they aren’t: ${REGIONAL_AUDIENCES.main} times their national share against ${REGIONAL_AUDIENCES.other} times.`,
          { table: { head: ['Region', 'Its audiences'], rows: REGIONS.map((r) => [r.name, r.mainAudiences.map((id) => AUDIENCES.find((a) => a.id === id)!.name).join(', ')]) } },
        ],
      },
      {
        heading: 'Who a show draws',
        body: [
          'A show’s card in the schedule has a section, “Who it draws”: the share of each audience in what it drew yesterday, next to the share of that audience among everyone tuned in, with a star on the audiences its genre is made for. The verdict says whether it draws its own audience, a mix, or mostly others. The top of the schedule gives the same for the whole channel.',
          'A show can draw people other than its own audience when they are the ones tuned in: a show for seniors in a slot where few seniors listen still gets whoever is there.',
        ],
      },
    ],
    seeAlso: ['genres', 'schedule', 'etheria', 'money'],
  },

  ratings: {
    title: 'Ratings',
    category: 'air',
    summary: 'Why people choose one show over another.',
    sections: [
      {
        body: [
          'Every slot of every day, in every region, the people who are tuned in choose between the shows on the air: yours, your rivals’, and switching off. Each show has an **appeal** for each audience, and the audience divides itself by appeal.',
        ],
      },
      {
        heading: 'Appeal',
        body: [
          'A show’s appeal for an audience is these multiplied together:',
          {
            table: {
              head: ['What', 'Range', 'More in'],
              rows: [
                ['Quality', '0 to 1 and a little over', '[[shows]]'],
                ['How much the audience likes the genre', '25%, 60% or 100%', '[[genres]]'],
                ['Freshness', `${percent(FRESHNESS_MIN)} to 100%`, '[[freshness]]'],
                ['The host’s fame', `up to +${percent(FAME_APPEAL)}`, '[[hosts]]'],
                ['The channel’s reputation in the region', '50% to 150%', '[[reputation]]'],
                ['A marketing campaign', `up to +${percent(MARKETING.maxPromotion)}`, '[[marketing]]'],
                ['A social media account', `up to +${percent(SOCIAL.maxPromotion)}, under the same cap as campaigns`, '[[marketing]]'],
                ['Promos and moods on a radio station', `up to +${percent(PROMOS.maxPromotion)} for every audience, under the same cap`, '[[writers]]'],
                ['The channel’s specialization', `+${percent(SPECIALIZATION.bonus - 1)}`, '[[channels]]'],
                ['A big event', `+${percent(EVENTS.electionNewsAppeal - 1)} or +${percent(EVENTS.sportsAppeal - 1)}`, '[[history]]'],
                ['Breaking news (news shows that ran the story)', `+${percent(BREAKING.minorLift - 1)} or +${percent(BREAKING.majorLift - 1)}`, '[[breaking-news]]'],
              ],
            },
          },
        ],
      },
      {
        heading: 'Market research',
        body: [
          `Researchers set to market research (on the Staff screen, with a head of R&D at work) add a Market research panel to the Ratings window. It covers the week just ended, for every channel and slot, rivals’ too, and goes as far as the week’s research reaches: quality and audiences first, then genres, then why your own slots draw what they draw, then a forecast for next week. The levels need ${MARKET_RESEARCH.levels.join(', ')} points of market research in a week. Without any, the window shows only the listeners and shares above. See [[research]].`,
        ],
      },
      {
        heading: 'Share',
        body: [
          'The audience is not divided in proportion to appeal but to appeal **squared**. A show twice as appealing as another gets four times the audience. Being a little better than the competition is worth a lot; being a little worse costs a lot.',
          'Switching off counts as a show too, with a fixed, modest appeal. So even without any rival in the slot, a weak show loses most people to something else.',
        ],
      },
      {
        heading: 'The weekly report',
        body: [
          'Every Monday the ratings of the past week come in. The Ratings page of the On air window has your listeners per show and per audience, your share against your rivals’, and how both have moved. Each channel’s page has a Ratings tab with its own week.',
          'Why a show draws what it draws is on its card in the schedule: its quality, how well it suits who is tuned in, its freshness, the channel’s reputation, the host’s fame, marketing and bonuses, each with an arrow against a week ago, and the strongest rival in its slot. A show that loses much of its audience in a week gets a line in the news with the main reason. See [[market-leader]].',
        ],
      },
    ],
    seeAlso: ['shows', 'reputation', 'freshness', 'rivals', 'schedule'],
  },

  reputation: {
    title: 'Reputation',
    category: 'air',
    summary: 'A channel’s name in a region.',
    sections: [
      {
        body: [
          'A channel has a reputation in every region it broadcasts in, from 0 to 100. It multiplies the appeal of everything on the channel there: at 0 a show has half its appeal, at 50 all of it, at 100 one and a half times ([[ratings]]).',
          'Reputation moves slowly, a little each day, toward what the channel earns there: good shows with a good share raise it, weak ones lower it. A skilled [[managers|channel manager]] makes it move faster. Long ad breaks lower what it moves toward, and short ones raise it ([[ad-minutes]]).',
        ],
      },
      {
        heading: 'Starting out',
        body: [
          `A channel starts in a new region with no reputation, except in the region of your headquarters, where it starts at ${Math.round(HOME_REGION.startReputation * 100)}. That is why a new region earns little at first and more every month. A new channel in a region where another of your channels is known starts with ${Math.round(SISTER_REPUTATION * 100)}% of that channel’s reputation there, if that is more. Your rivals’ channels start higher.`,
          'An [[prestige|event of your own]] lifts a channel’s reputation at once, in every region it is in. The lift fades again unless the shows hold it up.',
          'The figure in the bar at the bottom is the average over all your channels and regions.',
        ],
      },
    ],
    seeAlso: ['ratings', 'channels', 'prestige', 'managers'],
  },

  freshness: {
    title: 'Freshness',
    category: 'air',
    summary: 'Shows wear out; a revamp, a rewrite of the format or a swap of segments makes them new.',
    facts: [
      ['A show loses', `${(FRESHNESS_DECAY * 100).toFixed(2)}% a day on air`],
      ['After a year on air', percent(Math.max(FRESHNESS_MIN, 1 - 365 * FRESHNESS_DECAY))],
      ['Lowest', percent(FRESHNESS_MIN)],
      ['A revamp', euro(REVAMP_COST)],
      ['A rewrite of one act', `+${percent(FORMAT.perAct)} at most, every ${FORMAT.cooldownDays} days, free`],
      ['A swap of all segments', `+${percent(SEGMENTS.swapFull)} at most, every ${SEGMENTS.cooldownDays} days, free`],
      ['A brainstorm, per channel', `${euro(BRAINSTORM.consultant)} and ${euro(BRAINSTORM.perShow)} a show, up to ${BRAINSTORM.maxDays} days, once a month`],
    ],
    sections: [
      {
        body: [
          `A new show is 100% fresh. Every day it airs it loses ${(FRESHNESS_DECAY * 100).toFixed(2)}%: after two months it is at ${percent(1 - 60 * FRESHNESS_DECAY)}, and after a year just under half. The lowest is ${percent(FRESHNESS_MIN)}, which it reaches in ${Math.round((1 - FRESHNESS_MIN) / FRESHNESS_DECAY)} days. Freshness multiplies a show’s appeal ([[ratings]]), so an old show draws up to ${percent(1 - FRESHNESS_MIN)} less than it did.`,
          `A **revamp** makes a show fully fresh again for ${euro(REVAMP_COST)}: press the show on its channel’s schedule. Changing a show’s genre does the same. A sitcom, a soap opera and reality TV, which their writers make, cannot be revamped: they are **rewritten** instead, by changing the acts of their format ([[writers]]), which brings back ${percent(FORMAT.perAct)} for each act changed at most, once every ${FORMAT.cooldownDays} days, and costs nothing. A news show and a talk show cannot be revamped either: their **segments** are swapped instead ([[segments]]).`,
          `From level ${UNLOCKS.brainstorms.level}, a **brainstorm** makes every show of yours on a channel fresh at once: a consultant leads it in a meeting room, for ${euro(BRAINSTORM.consultant)} and ${euro(BRAINSTORM.perShow)} for each show that has lost some freshness. From three stale shows up that costs less than separate revamps. Press “Brainstorm” on the channel’s schedule and pay at once. It runs a day for each show it covers, up to ${BRAINSTORM.maxDays} days: from ${BRAINSTORM.from}:00 to ${BRAINSTORM.to}:00 the channel’s production team meets the consultant at the table of a meeting room, and you can watch them go in and out. Each day it takes a meeting room, like a meeting ([[morale]]), so monthly meetings may find every room taken, and the team gets ${percent(MEETINGS.workOnTheDay)} of its work done. The shows are fresh when it is over, not before, and a show that has left the channel by then is not. A channel can have one every ${BRAINSTORM.every} days. Bought titles, news shows and talk shows are left out: those swap segments.`,
          `A radio show an **audio engineer** looks after wears more slowly: up to ${percent(ENGINEERS.slower)} less a day, by how good the engineer is ([[writers]]). Once a year the engineer can make a **jingle pack** for their station: for ${JINGLES.fade} days every programme on it airs up to ${percent(JINGLES.lift)} fresher, whatever its own freshness, and the lift fades day by day. A show you sold to a rival does not get it. A TV show you make can have a **jingle** too: up to ${percent(TV_JINGLES.lift)} fresher, fading over ${TV_JINGLES.fade / 365} years.`,
          `The engineer can also make **show jingles** for one radio show on their station, in ${taskDays('showJingles', 50) === 1 ? 'a day' : `${taskDays('showJingles', 50)} days`} of work and for nothing: for ${SHOW_JINGLES.fade} days that show airs up to ${percent(SHOW_JINGLES.lift)} fresher, or ${percent(SHOW_JINGLES.musicLift)} on a station that specialises in music, fading day by day. It stacks with the jingle pack, never above full freshness. A show can have new jingles every ${SHOW_JINGLES.every} days. Bought titles are left out.`,
        ],
      },
      {
        heading: 'Bought titles',
        body: [
          `Titles from the [[content-market]] wear differently: each airing takes ${percent(1 - CONTENT.freshnessPerAiring)} off a title’s freshness, and every day it stays off the air gives ${percent(CONTENT.freshnessRecovery)} back. A library program rotates through its titles, so a bigger library keeps them fresher.`,
        ],
      },
    ],
    seeAlso: ['ratings', 'shows', 'content-market', 'segments'],
  },

  segments: {
    title: 'Segments',
    category: 'air',
    summary: 'What a news, sports or talk show is about: a story genre for each part of it, and the journalists on it.',
    facts: [
      ['A news show has', `${segmentsOf('news')!.count} segments`],
      ['A talk show has', `${segmentsOf('talk')!.count} segments`],
      ['A sports show has', `${segmentsOf('sportsCommentary')!.count} segment, always sports`],
      ['A segment in the genre an audience prefers', `+${percent(SEGMENTS.preferred)} for that audience, for every segment of the show`],
      ['A segment in a genre everyone likes', `+${percent(SEGMENTS.everyone)} for every audience, for every segment of the show`],
      ['A swap of all segments', `+${percent(SEGMENTS.swapFull)} freshness at most, every ${SEGMENTS.cooldownDays} days, free`],
      ['An investigative segment needs', `a ${SEGMENTS.investigativeNeeds} or a senior journalist`],
      ['An election campaign lifts', `a news or talk show with a politics segment ×${EVENTS.electionNewsAppeal}`],
      ['A sports event lifts', `a news or talk show with a sports segment ×${EVENTS.sportsAppeal}`],
    ],
    sections: [
      {
        body: [
          `A news show, a sports show and a talk show are made of **segments** (since 0.25.0). Each segment has a **story genre** and one or more [[journalists]] on it. A news show has ${segmentsOf('news')!.count} segments, a talk show ${segmentsOf('talk')!.count}, and a sports show one, which is always sports. A new show starts on its genre’s usual segments: politics, economy, crime and investigative for the news; entertainment and culture for a talk show.`,
          'Pick the story genre and the journalists of each segment in the show’s form. A journalist can be on more than one segment, but a show’s load for them counts once. A segment with nobody on it shows on the Staffing screen.',
        ],
      },
      {
        heading: 'Story genres',
        body: [
          'Each story genre belongs to a beat ([[journalists]]), and every audience prefers one. Crime, entertainment and investigative stories interest everyone.',
          {
            table: {
              head: ['Story genre', 'Beat', 'Who likes it'],
              rows: STORY_GENRES.map((g) => [g.name, BEAT_NAMES[g.beat], g.everyone ? 'Everyone' : audiencesPreferring(g.id).join(', ')]),
            },
          },
          `Each audience likes a show more the more of its segments are in the genre it prefers, up to ${percent(SEGMENTS.preferred)} more, and every audience likes it more the more of its segments are in a genre everyone likes, up to ${percent(SEGMENTS.everyone)} more. A show on its usual segments draws as it always has ([[audiences]]).`,
          `A journalist works a segment in full on the beat of its story genre, and as their fit says on any other ([[journalists]]). An **investigative** segment needs a medior or a senior journalist on it.`,
        ],
      },
      {
        heading: 'Events',
        body: [
          `During an election campaign a news or talk show draws ${percent(EVENTS.electionNewsAppeal - 1)} more, but only with a politics segment. During a World Cup or the Olympics a news or talk show with a sports segment draws ${percent(EVENTS.sportsAppeal - 1)} more; on TV that needs the rights to the event too ([[sports-rights]]). Swap the segment in when it begins, and back when it is over ([[history]]).`,
        ],
      },
      {
        heading: 'Weather and traffic',
        body: [
          'A news show can have the **weather** and the **traffic** on top of its segments. The weather appears once you have a weather studio next to the show’s studio, and the traffic once you own the helicopter. Each has a switch, on unless you turn it off; the lift they give works as it always has ([[weather-studio]], [[helicopter]]), and the traffic counts only in the rush-hour slots.',
        ],
      },
      {
        heading: 'Swapping',
        body: [
          `A news or talk show cannot be revamped. To freshen it, **swap** its segments: press the show, change the story genre of one or more segments, or drag them into another order (each keeps its journalists), and press Swap. It costs nothing. Each segment you change brings back its share of ${percent(SEGMENTS.swapFull)}, more with skilled journalists on it, and you can swap once every ${SEGMENTS.cooldownDays} days. The story genres of a show change only through a swap, not in the show’s form, which changes who is on the segments. The card only names the journalists on each segment: to change them, press Edit. A sports show has nothing to swap, and keeps its revamp ([[freshness]]).`,
        ],
      },
    ],
    seeAlso: ['journalists', 'freshness', 'history'],
  },

  television: {
    title: 'Television',
    category: 'air',
    summary: 'What changes when you add pictures.',
    sections: [
      {
        body: [
          'Television works like radio, with bigger numbers. A TV license costs eight times a radio license ([[licenses]]), a TV studio a multiple of a radio studio, and most TV shows take more producers. Advertisers pay ' + cents(CPM.tv) + ' for a thousand viewers against ' + cents(CPM.radio) + ' for a thousand listeners, and far more people watch in the evening than ever listen at once.',
          `The hiring pool has ${TV_HOST_CANDIDATES} hosts a month whose best genres are TV genres ([[hosts]]).`,
        ],
      },
      {
        heading: 'The small way in',
        body: [
          'A TV channel does not need a studio. It needs a channel manager of its own, a license, a post room with a sorting case ([[morale|the post]]), a library with shelves ([[content-market]]), and titles to show: a program of **series** signed from the [[production-companies]] in the evening, with reruns in the other slots. [[penny-cash]] offers to walk you through this once the company has paid its way for a few months and can pay for it, or whenever you ask her in the Settings, and it is tested to work: after a few months such a channel pays for its series, its license fee and its manager.',
          { tip: 'Films cost about twice as much an evening as series, and a channel this small does not earn them back. Documentaries are cheap: a second program for the afternoon once the first one pays. At lunch so few people watch that nothing bought pays: series there cost about three times what they bring in.' },
        ],
      },
      {
        heading: 'Getting a license',
        body: ['There are few TV licenses, and in most regions none is free for years ([[licenses]]). In [[coaxia]] one is for sale from the first day. Later ones are [[auctions|auctioned]].'],
      },
      {
        heading: 'Produced shows',
        body: [
          'A produced TV show costs money every time a new episode airs, for sets, costumes and crew. A kids’ show, a soap, a sitcom and reality TV are made in advance (see below): the cost is paid when a new episode airs, and its own rerun is free.',
          { table: { head: ['Genre', 'Per new episode'], rows: Object.entries(EPISODE_COST).map(([id, cost]) => [getGenre(id as Genre['id']).name, euro(cost)]) } },
          'Each needs its studio and what stands in it ([[studios]]). The decor for game shows, soap operas and reality TV has to be [[research|researched]] first. A sitcom and reality TV have no host: their [[writers]] make them.',
        ],
      },
      {
        heading: 'Made in advance',
        body: [
          'A kids’ show, a soap, a sitcom and reality TV are not made on the day they air. Their writers turn in scripts, the show’s producers shoot them in the free slots of its studio, and finished episodes wait in the **can** until they air.',
          {
            list: [
              `**Writing.** A show gets about ${Math.round(RECORDED.perDay * 7)} scripts a week from as many writers as its genre needs at skill 50. More writers, or better ones, write faster; a writer’s time is split over the writer’s shows. Up to ${RECORDED.maxScripts} scripts wait to be shot. A show its writers do not lead, like a kids’ show, still gets ${percent(RECORDED.unwritten)} of that pace with no writer at work: its host and producers write it.`,
              `**Shooting.** Each day its producers shoot one script in every slot where its studio is free, at most ${RECORDED.perDayMax} a day. A live show, a studio let out, or the show’s own people being busy on a live show in that slot stops the shoot there.`,
              'The quality of an episode is fixed on the day it is shot: its cast, crew, studio and conditions that day.',
              `**The can** holds up to ${RECORDED.maxCanned} episodes, about a season. Every airing of a new episode takes one, on your channels and on a rival’s that bought the show. Each new episode aired counts towards the show’s season of ${SEASON.episodes} (see [[money]]); a rerun does not.`,
              `**Empty.** With none left, the show airs its own rerun at ${percent(RECORDED.rerun)} of the last new episode’s quality, and it costs nothing. You are told when a can has a week left and when it runs dry.`,
              'A strike, or a host who is ill, stops the shooting, not the airing: the can carries the show over.',
              'In the office, the cast, the host, the producers and the audience come in for the shoots, not for the airing.',
            ],
          },
          { tip: 'Watch the pace on the show’s card: the writers’ scripts a week against the airings a week. When the writers are slower, the can runs down; more writers, or a studio with free slots, keeps it full.' },
          'The talent show stays live: it is made as it airs.',
        ],
      },
      {
        heading: 'Bought programs',
        body: ['Movies, series and documentaries are bought, not made: series and cartoons from the [[production-companies]], movies and documentaries from the [[film-studios]]. They need a library, no host and no studio, which makes them the cheap way to fill a TV day.'],
      },
    ],
    seeAlso: ['licenses', 'studios', 'content-market', 'sports-rights', 'streaming', 'genres'],
  },

  'content-market': {
    title: 'The content market',
    category: 'air',
    summary: 'Buying titles, and the library that holds them. Series and cartoons come from the production companies, movies and documentaries from the film studios.',
    sections: [
      {
        body: [
          lockLine('content'),
          `Since 0.25.0 movies and documentaries no longer come on the market: they come from the [[film-studios]], on contract, and series and cartoons from the [[production-companies]], a season at a time. Titles of them bought before keep their airings until they are used up. On the 1st of every month new titles of the other genres come on the market, on the Content page of the On air window. What you don’t buy goes to other broadcasters. A title has a genre, a quality, and a number of **airings**: how often it can be shown before it is used up. As the years go by, better titles come on the market: the weakest new title improves from the 1970s on, and by 2020 none is below ${percent(CONTENT.era.maxMin)} quality. The price does not rise with it.`,
          {
            table: {
              head: ['Genre', 'New a month', 'Airings', 'Price per airing, for the best'],
              rows: (Object.keys(CONTENT.titlesPerMonth) as Genre['id'][]).filter((id) => !CONTENT.studioGenres.includes(id) && !CONTENT.seasonGenres.includes(id)).map((id) => [
                getGenre(id).name,
                String(CONTENT.titlesPerMonth[id]),
                `${CONTENT.airings[id]![0]}–${CONTENT.airings[id]![1]}`,
                id === 'teleshopping' ? `pays you ${euro(CONTENT.teleshopping.feePerAiring.min)}–${euro(CONTENT.teleshopping.feePerAiring.max)}` : euro(CONTENT.pricePerAiring[id]!),
              ]),
            },
          },
          'Better titles cost much more than their quality in proportion. Music videos and teleshopping exist only after they are [[research|researched]].',
          'Nothing is paid when you buy a title. Each airing is paid on the day it airs: the title’s price, spread over its airings. So a title costs only for the days it is on, and one thrown out of the library costs nothing more. The Finance window counts the airings among the running costs ([[money]]). Prices are those of normal; the [[saving|difficulty]] makes them lower or higher.',
        ],
      },
      {
        heading: 'The library',
        body: [
          `Titles are kept in a **library**: a room with shelving. Each set of shelves holds ${TITLES_PER_SHELF} titles. After the personal computer, a server rack holds ${TITLES_PER_RACK[0]}, and later ${TITLES_PER_RACK[1]}. Server racks also carry a [[streaming]] service, and the titles in the library are on it. A rack also carries one channel and up to ${SERVERS.pcsPerRack} PCs, once it is drawn to master control ([[headquarters]]).`,
          `**Records** (since 0.18.0) stand on the same shelves. A radio show of Top 40, rock or classical plays records, and without that genre’s collection in the library it has nothing to play: the slot becomes a rerun. A collection is bought once on the Content screen, under Records, for ${euro(RECORDS.price.top40 ?? 0)} to ${euro(RECORDS.price.classical ?? 0)} on normal, and it never runs out. It takes ${RECORDS.libraryUnits} places, a set of shelves’ worth, so a library with no room left must have more shelving first. There is no starter collection: the first station needs its library too. A game from before 0.18.0 keeps the records its stations were playing.`,
          'The titles come by post. Until one of your libraries has a server rack, a library can’t be built and no title bought without a **post room** with a sorting case in it ([[morale]]); it needs no clerk for this. A post room that is emptied or closed stops counting, and the library you have goes on airing what it holds. A game from before 0.17.0 that had a library and no post room got time to build one.',
        ],
      },
      {
        heading: 'On the air',
        body: [
          'To show them, make a show of a bought genre (Movies, say) and put it on the schedule. Each day it airs the title of that genre in your library that is best that day: quality and freshness together. With no title left, the slot becomes a rerun. Titles lose [[freshness]] with every airing and recover while they rest.',
          `A title loses ${percent(1 - CONTENT.freshnessPerAiring)} of its freshness each time it airs and gains ${percent(CONTENT.freshnessRecovery)} back each day it rests. A programme that airs every day with only a few titles soon shows them stale: with ${TITLES_FOR_FULL_FRESHNESS} or more taking turns, each comes back fresh. A programme's card on the schedule lists its titles with their freshness and says how many days they last; the news warns a week before they run out, and again when they have.`,
        ],
      },
    ],
    seeAlso: ['film-studios', 'production-companies', 'television', 'freshness', 'genres', 'research'],
  },

  'production-companies': {
    title: 'Production companies',
    category: 'air',
    summary: 'Series and cartoons, signed one season at a time from about fifteen companies that come and go (since 0.25.0).',
    sections: [
      {
        body: [
          lockLine('content'),
          `Series and cartoons come from a **production company**, not from the [[content-market]]. The Series tab of the Content page of the On air window has a card for each company, with its series. There are fifteen at the start. You sign one series for one **season**: it brings ${PRODUCTION.episodesPerSeason} new episodes, and the title leaves the library after ${PRODUCTION.seasonMonths} months. A company that makes a kind you can’t air yet can’t be signed.`,
          'The companies at the start:',
          {
            table: {
              head: ['Company', 'Size', 'Makes', 'Series', 'Price per airing'],
              rows: PRODUCTION_COMPANIES.map((c) => [
                c.name,
                c.tier === 'big' ? 'Big' : c.tier === 'medium' ? 'Medium' : 'Small',
                c.kinds.join(' and '),
                String(PRODUCTION.seriesPerCompany[c.tier]),
                c.kinds.length === 1 && c.kinds[0] === 'cartoons' ? euro(PRODUCTION.pricePerEpisode[c.tier] * PRODUCTION.cartoons) : euro(PRODUCTION.pricePerEpisode[c.tier]),
              ]),
            },
          },
          `The prices are those of normal, for a first season of a series that drew an ordinary audience; the [[saving|difficulty]] and technology move them. A cartoon costs ${percent(PRODUCTION.cartoons)} of a series. Companies that make both give about a third of their series as cartoons.`,
          'One season in a slot airs reruns for two months, and a rerun loses [[freshness]] each day. Two seasons in a slot let the new episodes of one cover the reruns of the other: the title that airs is the fresher one, and the second season costs only its fee up front, because an airing costs the same either way.',
          'You can sign the next season of a series only once the running one has ended: until then its card says so and has no Sign button. After that Sign is greyed out, with the reason under it, when the series is stopped (order its next season instead), the company is for sale or going under, there is no room in the library or the post room, the company is in the red, the series has had its 10th season, or it was made for someone else.',
          'A channel manager can sign the next season of a series for you when one ends, if its last season drew well and you switch it on (see [[managers]]).',
        ],
      },
      {
        heading: 'Stopped series and orders',
        body: [
          `A company stops a series when its season draws under ${percent(PRODUCTION.order.stopBelow)} of the audience, and about ${percent(PRODUCTION.order.startStopped)} of the series are stopped at the start. You can’t sign a stopped series, but you can **order** its next season at ${PRODUCTION.order.seasonMarkup}× the price. A season that does well enough brings the series back.`,
          `You can also **order a show** from a company: you pick the kind, the flavour and ${PRODUCTION.order.episodes.join(', ')} episodes, and the company names it and sets its quality. It costs ${PRODUCTION.order.customMarkup}× the tier price for each airing. ${percent(PRODUCTION.order.upfrontShare)} of the whole is paid when you order it. A season takes ${PRODUCTION.order.seasonDays} days to make, a custom show ${PRODUCTION.order.showDays}. It then comes as a normal season, by the morning van and the post room. An order takes a place in the library while it is made. You can cancel it, but the money paid up front is not refunded. Only you can sign the later seasons of a show you ordered.`,
        ],
      },
      {
        heading: 'Companies come and go',
        body: [
          `Once a month a company can start going under: about one a year in all. A small one is twice as likely to, and twice as likely again when half of its series are stopped. Nothing fails in the first ${PRODUCTION.turnover.graceMonths} months of a game, and there is always a maker of series and a maker of cartoons. A new company opens now and then, small or medium, with a few series at their first season, and there are never fewer than ${PRODUCTION.turnover.minOpen} open. The news and your mail say what happens.`,
          `A company going under is **for sale** for ${PRODUCTION.turnover.forSaleDays} days, and signs nothing new: no season, no order. Seasons you already hold run to their end. If nobody buys it, it closes, and the orders you had with it are cancelled and the money paid up front comes back. Only you can buy a company.`,
          `Buying one costs ${percent(PRODUCTION.turnover.buyShare)} of what its seasons cost new: about €15,000 for a small company and about €100,000 for a big one, on normal. Its whole **library** comes into yours at once: a title for each season its series have made, with ${PRODUCTION.episodesPerSeason} airings each and no cost per airing. They are reruns, and they leave when their airings run out. The library needs room for all of them, or the company can’t be bought. A bought company is gone: it makes no more seasons.`,
        ],
      },
      {
        heading: 'Flavours',
        body: [
          'Each series has a flavour, and a flavour has its audiences: a detective series is for seniors more than for teens ([[audiences]]).',
          {
            table: {
              head: ['Flavour', 'Kind', 'Leans to'],
              rows: FLAVOURS.map((f) => [
                f.name,
                f.kind,
                AUDIENCES.filter((a) => (f.fit[a.id] ?? 1) > 1).map((a) => a.name).join(', '),
              ]),
            },
          },
        ],
      },
      {
        heading: 'A season',
        body: [
          `A season brings ${PRODUCTION.episodesPerSeason} new episodes, one for each airing, kept fresh. When they are used up the title airs reruns, and loses [[freshness]] as any title does, until the season ends. You can sign the next season of a series only once the one before it has ended. ${PRODUCTION.warnDays} days before the end an e-mail says so, and what the next season would cost.`,
        ],
      },
      {
        heading: 'The price',
        body: [
          `The price of an airing is the company’s size, times the **popularity** of the series, times a little more for each later season (${percent(PRODUCTION.perSeason)}). Popularity is the average share of the audience that the last season’s airings drew. Against a reference of ${percent(PRODUCTION.popularity.reference)}, it moves the price between ${percent(PRODUCTION.popularity.floor)} and ${percent(PRODUCTION.popularity.cap)}. So a hit costs more, and a series nobody watched costs less. A season that never aired draws half of what it had.`,
        ],
      },
      {
        heading: 'Ten seasons',
        body: [
          `A series has at most ${PRODUCTION.maxSeasons} seasons. Up to season ${PRODUCTION.peakSeasons} it is at its best; after that its appeal falls by ${percent(PRODUCTION.falloff)} each season, and the card says “Past its best”.`,
        ],
      },
      {
        heading: 'Paying and ending early',
        body: [
          `${percent(PRODUCTION.upfrontShare)} of the season, counted as every episode airing once, is paid when you sign. The rest is paid by the airing, on the days the title is on the air. The company must not be in the red to sign. You can end a season early: it costs ${percent(PRODUCTION.endShare)} of what is left of it, its title leaves the library, and the season counts as made.`,
        ],
      },
      {
        heading: 'Exclusive',
        body: ['A series has one season at a time, and its title comes to your library with the signing, so the library needs the room first. The episodes come by van and post room like the titles of a [[film-studios|film studio]].'],
      },
    ],
    seeAlso: ['content-market', 'film-studios', 'television', 'freshness'],
  },

  'film-studios': {
    title: 'Film studios',
    category: 'air',
    summary: 'Exclusive contracts for movies and documentaries, with nine studios (since 0.25.0).',
    sections: [
      {
        body: [
          lockLine('content'),
          'Movies and documentaries come from a **film studio**, not from the [[content-market]]. The Films tab of the Content page of the On air window has a card for each of the nine. Sign one and its titles come to your library, in boxes on the next morning’s van; a clerk in the post room sorts them in, about 40 a day with a full day free, and until they have, they take their places in the library already. A van carries up to 200 titles. With a server rack in a library they arrive at once. The contract runs from the day you sign it, and when it ends the titles leave. A studio that makes a genre you can’t air yet can’t be signed. (A film studio is not a [[studios|studio]], the room where shows are made.)',
          {
            table: {
              head: ['Studio', 'Size', 'Makes', 'Titles', 'Price per airing'],
              rows: FILM_STUDIO_LIST.map((s) => [
                s.name,
                s.tier === 'big' ? 'Big' : s.tier === 'medium' ? 'Medium' : 'Small',
                s.genres.map((g) => (g === 'movies' ? 'films' : 'documentaries')).join(' and '),
                `${FILM_STUDIOS.titles.min[s.tier]}–${s.catalogue}`,
                euro(FILM_STUDIOS.pricePerAiring[s.tier] * (s.priceFactor ?? 1)),
              ]),
            },
          },
          'The prices are those of normal, for the fewest titles; the [[saving|difficulty]] and technology move them. A bigger studio has more titles and better ones, and costs more.',
          'A channel manager can sign a contract again on the day it ends, if you switch it on (see [[managers]]).',
        ],
      },
      {
        heading: 'The deal',
        body: [
          `A contract has three dials. **Titles:** how many the studio puts in your library, in tens. **Length:** ${list(FILM_STUDIOS.months.map(String))} months. **Price:** the studio proposes it, and you can’t haggle. More titles make each airing cheaper: ${percent(FILM_STUDIOS.discount.perStep)} off for every ${FILM_STUDIOS.discount.step} titles above ${FILM_STUDIOS.discount.from}, up to ${percent(FILM_STUDIOS.discount.max)} off.`,
          'The number of titles is also how long they stay fresh. A programme that airs a title a day wears each one down, and comes back to it only after all the others: with too few titles it airs them stale ([[freshness]]). The form shows how fresh the titles stay at one airing a day.',
        ],
      },
      {
        heading: 'Paying',
        body: [
          `${percent(FILM_STUDIOS.upfrontShare)} of the contract, counted as every title airing once, is paid when you sign. The rest is paid by the airing, on the days a title is on the air, at the price of the contract, as with any bought title ([[content-market]]). The company must not be in the red to sign.`,
          `You can end a contract early. It costs ${percent(FILM_STUDIOS.endShare)} of what is left of it, and its titles leave the library at once. The card says the price before you confirm.`,
        ],
      },
      {
        heading: 'Exclusive',
        body: [
          `A studio has one contract at a time: while someone holds it, nobody else can sign it. Its titles come in with the signing, and take their places on your shelves, so the library needs the room first. When the contract ends its titles leave, and the slot they filled shows reruns. ${FILM_STUDIOS.warnDays} days before the end an e-mail says so. Once it has ended you can sign the studio again, or another.`,
          `Rival TV channels that air films or documentaries hold a studio too, a year at a time. The studio’s card says who holds it and until when, and you can sign it once the contract ends. When a rival signs one of the big studios, it makes the paper.`,
        ],
      },
    ],
    seeAlso: ['content-market', 'television', 'freshness', 'rivals'],
  },

  'sports-rights': {
    title: 'Sports rights',
    category: 'air',
    summary: 'The rights to show sports, and the rights to the big events.',
    sections: [
      {
        heading: 'Broadcast rights',
        body: [
          `A TV sports show can be made without any rights: it then talks about sport, and is ${percent(1 - SPORTS_RIGHTS.talkOnly)} less appealing than it would be otherwise. With sports broadcast rights it shows the games. ${SPORTS_RIGHTS.offersPerMonth} offers come on the [[content-market]] each month, for ${list(SPORTS_RIGHTS.months.map(String))} months. You find them on the Content page of the On air window, which opens with your first TV license. Each has a prestige: better rights make your sports shows more appealing, and cost much more. Radio sports commentary needs no rights.`,
        ],
      },
      {
        heading: 'Event rights',
        body: [
          `During a World Cup or the Olympics ([[history]]), sports shows are ${percent(EVENTS.sportsAppeal - 1)} more appealing: on radio for everyone, on TV only for the broadcaster that holds the rights to the event. Those are auctioned ${EVENTS.auctionLeadDays} days before it starts, with one sealed bid each, like a license ([[auctions]]). You place the bid on the same Content page, and only a company with a TV channel can. The lowest bid was ${euro(EVENTS.reserve.worldCup)} for a World Cup and ${euro(EVENTS.reserve.olympics)} for the Olympics in 1970, and rises every year.`,
          'Rivals bid for the rights from their own money, and a rival that watches you bids harder. A rival that wins pays what it bid.',
          'A rival that wins shows the event live in the evening, and takes the crowd. The holder’s TV sports shows show the event while it is on, with or without other rights.',
        ],
      },
    ],
    seeAlso: ['television', 'auctions', 'history'],
  },

  streaming: {
    title: 'Streaming',
    category: 'air',
    summary: 'Your shows on demand, for a monthly price (since 0.18.0).',
    facts: [
      ['Opens with', 'The research Streaming'],
      ['Price', `${formatPrice(STREAMING.price.min)} to ${formatPrice(STREAMING.price.max)} a month`],
      ['A server rack serves', `${count(STREAMING.subscribersPerRack[0]!)} subscribers, ${count(STREAMING.subscribersPerRack[1]!)} at tier 2`],
    ],
    sections: [
      {
        body: [
          `From ${STREAMING.market.from.year} people start to pay for watching when they like. Once Streaming is [[research|researched]], the Streaming page of the On air window opens a service of your own: your shows and the titles in your library on demand, for a monthly price you set. It needs at least ${STREAMING.minRacks} server racks in a library ([[content-market]]), and at least ${STREAMING.minCatalogue} shows on the air or titles to offer.`,
        ],
      },
      {
        heading: 'What it offers',
        body: [
          'Every TV show of yours that went out the day before, at the quality it went out at, and every title in your library except teleshopping. A programme of bought titles counts by its titles. Radio shows join once Podcasting is researched.',
        ],
      },
      {
        heading: 'Subscribers',
        body: [
          `Few people pay for streaming at first: about ${count(Math.round((countryPopulation(toDay(STREAMING.market.from.year, 1, 1)) * STREAMING.market.from.share) / 1000) * 1000)} in ${STREAMING.market.from.year}, about ${count(Math.round((countryPopulation(toDay(STREAMING.market.to.year, 1, 1)) * STREAMING.market.to.share) / 1000) * 1000)} by ${STREAMING.market.to.year}. They share themselves among the services that are open, and the one that is worth most to them for its price gets most of them. What a service is worth is made of four things:`,
          {
            list: [
              `**How many** shows and titles it has. Up to ${STREAMING.fullCatalogue} they count in full; beyond that each one counts for ${percent(STREAMING.beyond)} as much.`,
              '**How good** they are, on average.',
              `**How fresh** they are, on average ([[freshness]]).`,
              `**The price.** The fair price is ${formatPrice(STREAMING.fairPrice.base)} a month in ${STREAMING.fairPrice.fromYear} and ${formatPrice(STREAMING.fairPrice.perYear)} more each year after. Every euro above it takes ${percent(STREAMING.dearer)} off what the service is worth; every euro below it adds ${percent(STREAMING.cheaper)}.`,
            ],
          },
          'Podcasts made from your investigative reports count in the catalogue too, with their own quality and freshness ([[journalists]]).',
          `Subscribers don’t come or go at once: each day they move ${percent(STREAMING.drift)} of the way toward what the service is worth. The Streaming page shows each part as a meter, and where the subscribers are heading.`,
          { tip: 'Above the fair price you lose more subscribers than the extra euros bring in. A bigger and fresher catalogue is the way to grow.' },
        ],
      },
      {
        heading: 'Server racks',
        body: [
          `Each server rack in a library serves ${count(STREAMING.subscribersPerRack[0]!)} subscribers, and ${count(STREAMING.subscribersPerRack[1]!)} once it is tier 2 (Laptops and cloud). A rack holds its titles as well. When more people want the service than the racks can serve, the news says so: put more racks in.`,
        ],
      },
      {
        heading: 'Other services',
        body: [
          {
            table: {
              head: ['Service', 'Opens'],
              rows: STREAMING.rivals.map((r) => [r.name, String(r.opens)]),
            },
          },
          `[[epb]] opens EPB+ in ${STREAMING.rivals[0]!.opens}. Nimbus, the streaming giant from abroad, comes in ${STREAMING.rivals[1]!.opens} and grows stronger every year. The other [[rivals]] have no service.`,
        ],
      },
      {
        heading: 'What it costs and earns',
        body: [
          `Subscribers pay a day’s share of the monthly price every day, as part of the revenue. A subscriber costs ${formatPrice(STREAMING.costPerSubscriber)} a month to serve, and each title on the service costs the price of one airing a month, without using one up. Both are running costs in the Finance window ([[money]]).`,
          `People who watch your shows on demand watch less of them on the air: your own TV channels lose ${(STREAMING.takesFromTv / 10).toFixed(1)}% of their viewers for every one in a thousand people who subscribe. Rivals’ channels lose nothing. A service that is closed loses its subscribers; opened again, it starts without any.`,
        ],
      },
    ],
    seeAlso: ['television', 'content-market', 'research', 'money'],
  },

  'news-van': {
    title: 'The news van',
    category: 'air',
    summary: 'A van and a reporter go out on a shift, and the news on the air then draws more (since 0.20.0).',
    facts: [
      ['A van costs', euro(NEWS_VAN.price)],
      ['A trip costs', `${euro(NEWS_VAN.trip)} on each day the van goes out`],
      ['Lift', `${percent(NEWS_VAN.lift - 1)} (${percent(NEWS_VAN.uplinkLift - 1)} with ${getTech('satelliteUplink').name})`],
    ],
    sections: [
      {
        body: [
          `Buy a **news van** in the Garage, for ${euro(NEWS_VAN.price)}, and send it out on a shift: the **day shift** (the morning, lunch and afternoon slots) or the **evening shift** (the evening and late night). A shift has one van. It stands in the van zone of the parking lot when it is not out ([[headquarters]]).`,
          `A van goes out only with a **reporter** ([[staff]]) at a workstation to crew it: reporters are matched to the vans that have a shift, in the order the vans were bought. Without one, it stays in the lot. ${REPORTER_CANDIDATES} reporters join the hiring pool each month.`,
          `You can buy a van once you have researched **${getTech('newsGathering').name}** (${getTech('newsGathering').year}).`,
        ],
      },
      {
        heading: 'What it lifts',
        body: [
          `Every radio and TV news show on the air in its shift is ${percent(NEWS_VAN.lift - 1)} more appealing (${percent(NEWS_VAN.uplinkLift - 1)} once you have researched **${getTech('satelliteUplink').name}**: the dish on the roof sends live), less for a weak or unhappy reporter and a little more for a very good one. It stacks with the lifts of elections and theme weeks ([[ratings]]), and with the lifts of a [[weather-studio]] next to the studio the show is made in and of the [[helicopter]] in the rush hours.`,
          'Sports shows gain only on a day with a sports event on (on TV, only if you hold its rights), or in an election campaign ([[history]], [[sports-rights]]). The rest of the year a van has nothing to report for them.',
        ],
      },
      {
        heading: 'What it costs',
        body: [
          `Each trip costs ${euro(NEWS_VAN.trip)}, paid on every day the van goes out: a day with a news show on the air in its shift, or a sports show on a big day. It has a line of its own in Finance ([[money]]). A van sells for what it is worth, as furniture does, less as it ages.`,
          { tip: 'A shift gets one trip a day, so a second van on the same shift adds nothing: put each van on its own shift. A second van needs a second reporter. Look at the shows of each shift in the Garage before you buy one.' },
        ],
      },
    ],
    seeAlso: ['staff', 'ratings', 'headquarters', 'money'],
  },

  'weather-studio': {
    title: 'The weather studio',
    category: 'air',
    summary: 'A green screen room next to a news studio, and a meteorologist: the news made next door draws more (since 0.22.0).',
    facts: [
      ['Opens at', 'level 9'],
      ['Lift', `${percent(WEATHER.lift - 1)} for a meteorologist of average skill`],
      ['Green screen', euro(FURNITURE.greenScreen.cost)],
      ['Weather desk', euro(FURNITURE.weatherDesk.cost)],
    ],
    sections: [
      {
        body: [
          `A **weather studio** is a room of its own with a **green screen** (${euro(FURNITURE.greenScreen.cost)}), a **weather desk** (${euro(FURNITURE.weatherDesk.cost)}), a camera and a set of studio lights. It opens at level 9, with the **meteorologist** who works at the weather desk ([[staff]]). One desk makes one meteorologist: ${METEOROLOGIST_CANDIDATES} join the hiring pool each month.`,
          'It is no TV studio: it needs no control room, and no show is made in it. It works through the studio next to it.',
        ],
      },
      {
        heading: 'Where it goes',
        body: [
          'Build it **wall to wall** with a TV news studio or a radio talk studio, as a control room is built beside a TV studio ([[television]]). The game proposes the place beside a studio that has no weather studio yet. One weather studio serves one studio; a TV news studio comes before a radio talk studio if both are next door. A weather studio that is not furnished serves nothing.',
        ],
      },
      {
        heading: 'What it lifts',
        body: [
          `Every news show made in the studio it serves is ${percent(WEATHER.lift - 1)} more appealing with a meteorologist at the desk: the TV news and the radio news. A weaker or unhappy meteorologist gives less, and a very good one a little more (at most ${percent((WEATHER.lift - 1) * WEATHER.maxCrew)}). With nobody at the desk there is no lift.`,
          'Sports shows gain nothing, and neither does a talk show made in the same radio talk studio. The lift stacks with that of the [[news-van]], the [[helicopter]], breaking news and elections ([[ratings]]).',
          { tip: 'The Office window shows which studio a weather studio serves, and which weather studio a news studio has.' },
        ],
      },
    ],
    seeAlso: ['news-van', 'staff', 'television', 'ratings'],
  },

  'live-room': {
    title: 'The live room',
    category: 'air',
    summary: 'A room with a microphone stand, a keyboard, a guitar and an audio mixer next to a radio studio: the music shows made there draw more, and a band plays while they are on (since 0.25.0).',
    facts: [
      ['Opens with', `${getTech('multitrack').name} (${getTech('multitrack').year})`],
      ['Lift', `${percent(LIVE_ROOM.lift - 1)} for an audio engineer of average skill`],
      ['Microphone stand', euro(FURNITURE.micStand.cost)],
      ['Keyboard', euro(FURNITURE.keyboard.cost)],
      ['Guitar', euro(FURNITURE.guitar.cost)],
      ['Audio mixer', euro(FURNITURE.audioMixer.cost)],
    ],
    sections: [
      {
        body: [
          `A **live room** is a room of its own with a **microphone stand** (${euro(FURNITURE.micStand.cost)}), a **keyboard** (${euro(FURNITURE.keyboard.cost)}), a **guitar** (${euro(FURNITURE.guitar.cost)}) and an **audio mixer** (${euro(FURNITURE.audioMixer.cost)}). It opens with **${getTech('multitrack').name}**, the research that brings the audio engineers ([[staff]]).`,
          'It needs no control room, no staff of its own and no cables, and no show is made in it. It works through the radio studio next to it.',
        ],
      },
      {
        heading: 'Where it goes',
        body: [
          'Build it **wall to wall** with a radio studio. The game proposes the place beside a studio that has no live room yet. One live room serves one studio, and a live room that is not furnished serves nothing.',
        ],
      },
      {
        heading: 'What it lifts',
        body: [
          `Every music show made in the studio it serves (Top 40, hit list, rock and classical) is ${percent(LIVE_ROOM.lift - 1)} more appealing with an audio engineer of average skill on the station, and a very good one gives a little more (at most ${percent((LIVE_ROOM.lift - 1) * LIVE_ROOM.maxCrew)}). With no audio engineer at a desk there is no lift.`,
          'Talk shows and titles you have bought gain nothing. The lift stacks with that of a music scheduler and of a station that specialises in music ([[genres]]).',
          `While such a show is on, a band of ${LIVE_ROOM.members} plays in the room, for you to look at.`,
          { tip: 'The Office window shows which radio studio a live room serves, and the Channels window what it adds to a station.' },
        ],
      },
    ],
    seeAlso: ['staff', 'genres', 'ratings'],
  },

  helicopter: {
    title: 'The traffic helicopter',
    category: 'air',
    summary: 'A helicopter from the pad on your roof flies over the town at rush hour, and the news on the air then draws more (since 0.22.0).',
    facts: [
      ['Opens at', 'level 10'],
      ['A helicopter costs', euro(HELICOPTER.price)],
      ['A flight costs', `${euro(HELICOPTER.flight)} on each day it flies`],
      ['Lift', percent(HELICOPTER.lift - 1)],
      ['An executive helicopter costs', euro(EXEC_HELICOPTER.price)],
      ['An executive flight costs', `${euro(EXEC_HELICOPTER.flight)} on each day it flies`],
    ],
    sections: [
      {
        body: [
          `Every roof has a **helipad**, a painted H with a ring of lamps, from the start. At level 10 you can buy a **traffic helicopter** for it in the Garage, on the News vans tab, for ${euro(HELICOPTER.price)} ([[news-van]]). It needs no crew and no desk, and you can have one.`,
          'It stands on the pad, and on a day it flies it circles over the town in the morning and in the evening, where you can see it from the roof.',
        ],
      },
      {
        heading: 'What it lifts',
        body: [
          `On a day when one of your own radio or TV news shows is on the air in the **morning** or the **evening** slot, the helicopter flies, and those news shows are ${percent(HELICOPTER.lift - 1)} more appealing. There is no skill or morale in it: nobody crews it.`,
          'It never lifts sports shows, talk shows or titles you have bought, and the lunch, afternoon and late night slots gain nothing. It stacks with the lifts of the [[news-van]], the [[weather-studio]], breaking news and elections ([[ratings]]).',
        ],
      },
      {
        heading: 'What it costs',
        body: [
          `A flight costs ${euro(HELICOPTER.flight)}, paid once on each day it flies, whether news is on in one rush slot or both. A day without news in the rush hours costs nothing. It has a line of its own in Finance ([[money]]). The helicopter sells for what it is worth, as a van does, less as it ages.`,
          { tip: 'At that price it pays back only if the news in the rush hours draws a lot of listeners. Look at the shows in the morning and evening slots before you buy.' },
        ],
      },
      {
        heading: 'The executive helicopter',
        body: [
          `A channel manager or head of a department with a skill above ${DEMANDS.helicopter.above} wants a company helicopter, and the traffic helicopter does not count. Buy an **executive helicopter** in the Garage for ${euro(EXEC_HELICOPTER.price)}, from the same level. It is a dark machine on a second pad on the roof, and you can have one.`,
          `It flies at lunch on each day you employ someone who wants it, and the day costs ${euro(EXEC_HELICOPTER.flight)}, on the same line in Finance as the traffic helicopter. With nobody wanting it, it stays on the pad and costs nothing. It does nothing for the shows. A manager whose demand is met is less likely to leave ([[managers]]).`,
        ],
      },
    ],
    seeAlso: ['news-van', 'weather-studio', 'ratings', 'money', 'managers'],
  },

  transmitters: {
    title: 'Transmitters',
    category: 'air',
    summary: 'A stronger transmitter on a license reaches more of its region, and the channel is a little more appealing there (since 0.23.0).',
    facts: [
      ['Opens at', `level ${UNLOCKS.transmitters.level}`],
      ['Steps', '3 for each license'],
      ['Reach', `+${percent(TRANSMITTER.reach[1]!)}, +${percent(TRANSMITTER.reach[2]!)}, +${percent(TRANSMITTER.reach[3]!)} of the region`],
      ['Running cost', 'none'],
    ],
    sections: [
      {
        body: [
          lockLine('transmitters'),
          'Every license can take a stronger transmitter, in three steps. Each step is bought on the Licenses screen, next to the license, and needs a technology first ([[research]]). A step reaches more of the people in that region, on top of what the license already reaches ([[licenses]]), and makes the channel a little more appealing there: it draws a bigger share of the audience against the channels it competes with. The effect is in that region only, for that license.',
        ],
      },
      {
        heading: 'The steps',
        body: [
          {
            table: {
              head: ['Step', 'Technology', 'Reach', 'Appeal', 'Radio price', 'TV price'],
              rows: [1, 2, 3].map((tier) => {
                const tech = TECHS.find((t) => t.effects.transmitter === tier)!;
                return [`Tier ${tier}`, `${tech.name} (${tech.year})`, `+${percent(TRANSMITTER.reach[tier]!)}`, `+${percent(TRANSMITTER.appeal[tier]! - 1)}`, euro(TRANSMITTER.price.radio[tier - 1]!), euro(TRANSMITTER.price.tv[tier - 1]!)];
              }),
            },
          },
          `The prices are for a region of ${count(LICENSE_BASE_POPULATION)} people, in the year of the technology. A region with more people costs more and one with fewer costs less, down to ${percent(TRANSMITTER.minShare)} of the price. Each year after the technology comes out, a step is ${percent(TRANSMITTER.ageing.perYear)} cheaper, down to ${percent(TRANSMITTER.ageing.floor)} of the price. The difficulty changes it as it does your other costs. You take the steps in order.`,
        ],
      },
      {
        heading: 'The mast',
        body: [
          'Your best transmitter among the licenses in your home region stands in the home town as a mast, and it looks different at each step: a lattice mast, a taller guyed mast with dishes, and a tall tower with panels and lights. Before the first step nothing stands there. Every town has a place for it, and in the map editor the **Mast** tool puts it down: a map has one or none.',
        ],
      },
      {
        heading: 'What to know',
        body: [
          'A transmitter has no running cost, and it does not add to what the company is worth. When a license is lost at a renewal or given up, its transmitter goes with it, and nothing is paid back. A license you buy, win or take over ([[rivals]]) starts without one. A renewed license keeps its transmitter.',
          { tip: 'A step pays back in years, not months, and more the bigger the region and the more its channel earns there. Put the first ones where your channels are strongest.' },
        ],
      },
    ],
    seeAlso: ['licenses', 'research', 'rivals', 'ratings'],
  },

  'breaking-news': {
    title: 'Breaking news',
    category: 'air',
    summary: 'On a few days a year a story breaks, and you race your rivals to it: put journalists on it, then break it on every channel (since 0.20.0, a race since 0.25.0).',
    facts: [
      ['How often', `About five stories a year, at least ${BREAKING.gapDays} days apart`],
      ['The race', `${BREAKING.raceDays.major} days for a major story, ${BREAKING.raceDays.minor} for a minor one`],
      ['You can break it from', percent(BREAKING.breakAt)],
      ['News shows that run it', `+${percent(BREAKING.minorLift - 1)} (minor) or +${percent(BREAKING.majorLift - 1)} (major), for ${BREAKING.minorDays} or ${BREAKING.majorDays} days`],
      ['A bulletin keeps', `${percent(BREAKING.adsKept)} of the slot’s ads`],
    ],
    sections: [
      {
        body: [
          'Now and then the world gives the news something to say: a scandal, an earthquake, a new gadget, a cow elected mayor. The stories follow the times (the secret tapes are the 1970s, the first smartphone the 2010s) and some can happen at any time. Serious ones are told plainly; light ones may make you smile. A story of its time comes once per game. The government falling, polling day and a drama in the World Cup or Olympics break as stories too ([[history]]).',
          `A story stays open for ${BREAKING.raceDays.major} days if it is big and ${BREAKING.raceDays.minor} if it is small. The paper, The Media Times, puts it on the front page under a red label, and Penny (or your reporter, if you have one) writes to you about it. Every story has a genre (politics, crime, sports and so on).`,
        ],
      },
      {
        heading: 'The race',
        body: [
          `Your rivals that have a news show each run the story on a day of their own, from the second day on; the stronger ones sooner. You get there with journalists: pick them in the strip at the top of the Channels window. Each adds up to ${percent(BREAKING.progressPerDay)} of the story a day at skill 100, and ${BREAKING.inGenreFit} times that when their beat matches the story’s genre (a medior or senior only; see [[journalists]]). A journalist on a story works at ${percent(BREAKING.storyWork)} of their skill on their own shows, and an investigation they lead or join is paused until the story is over.`,
          `The strip shows how far the story is, the day you reach ${percent(BREAKING.breakAt)} with the journalists you have picked (a forecast at today’s pace), and each rival with the day it ran the story or will run it. Each journalist shows what they add a day.`,
        ],
      },
      {
        heading: 'Breaking it',
        body: [
          `From ${percent(BREAKING.breakAt)} the Break button works, once per story, in the slot on the office clock or one you pick. Every channel of yours goes out with it at once. A channel with a news show in that slot carries the story there and keeps all its ads. On any other channel a bulletin gives way to the show in the slot: it keeps ${percent(BREAKING.adsKept)} of that slot’s ads, and its sponsor counts the day as missed ([[sponsors]]). The bulletin is read by a host who has no show in that slot, from a studio with nothing in it (a TV studio first; a radio studio only if no TV studio is free, and then for radio channels only).`,
          `How much it draws grows from ${percent(BREAKING.at80)} of its full strength at ${percent(BREAKING.breakAt)} to full strength when the story is whole, and shrinks for every rival that has run it already. If every rival has run it, nobody tunes in for yours: no extra viewers and no reputation. A full big story is ${percent(BREAKING.breakInLift.major - 1)} (small story ${percent(BREAKING.breakInLift.minor - 1)}) more appealing, a little more with a crewed van in its shift ([[news-van]]), and the channels’ reputation rises.`,
          `News shows draw more only on a channel that has run the story: yours from the day you break it, a rival’s from the day it runs it. A news show in a shift with a crewed van gets ${percent(BREAKING.vanLift - 1)} more on top. It stacks with an election campaign ([[ratings]]).`,
          `Under the Break button, a switch breaks the story for you: tick “Break it by itself”, pick a percentage (${percent(BREAKING.breakAt)} to 100%) and a slot. The day after your journalists reach that percentage, the story goes out in that slot, or in the nearest slot that can carry it, exactly as if you had pressed Break. It leaves a story every rival has run already. The switch stays on for the stories after, and it is in the strip only while a story is open.`,
          { tip: 'Two journalists who know the subject get a story to 80% in about two working days. If a rival is about to run it, break at 80% rather than waiting for a full story.' },
        ],
      },
    ],
    seeAlso: ['news-van', 'history', 'ratings', 'sponsors', 'journalists'],
  },

  'theme-weeks': {
    title: 'Theme weeks',
    category: 'air',
    summary: 'A week of hit lists, games or specials on a radio channel (since 0.20.0).',
    facts: [
      ['Opens with', 'The start of the game'],
      ['Per channel', `${THEME_WEEK_LIMITS.perYear} a calendar year, radio only`],
      ['Booked', `from next Monday, up to ${THEME_WEEK_LIMITS.monthsAhead} months ahead`],
    ],
    sections: [
      {
        body: [
          `A radio channel can book a theme week in the Year planner page of the On air window. For seven days, Monday to Sunday, the shows the week names draw more listeners; when it is over the channel’s [[reputation]] is up a little in every region it broadcasts in, and fades again over the months after. Each radio channel gets ${THEME_WEEK_LIMITS.perYear} theme weeks in a calendar year, and a week can’t overlap another of the same channel.`,
          {
            table: {
              head: ['Kind', 'Listeners', 'Which shows', 'Cost per region', 'Reputation'],
              rows: Object.values(THEME_WEEKS).map((w) => [w.name, `×${w.lift}`, w.shows, euro(w.costPerRegion), `+${Math.round(w.reputation * 100)}`]),
            },
          },
          'A hit list show (the genre) is a music show like any other: it gets the lift of the hit list week, and nothing more.',
          'The cost is paid when you book. A week that has not started yet can be cancelled for the full price back. The costs are the same on every difficulty.',
        ],
      },
      {
        heading: 'Event specials',
        body: [
          'An event special can only be booked for a week in which something is on: an election campaign for News & Talk shows, a World Cup or the Olympics for Sports shows ([[history]]). Its lift comes on top of the event’s own, so a sports special in a World Cup on a sports channel is the biggest jump a single week can have.',
        ],
      },
      {
        heading: 'The rivals',
        body: [
          `Every radio channel of the [[rivals]] runs ${THEME_WEEK_LIMITS.perYear} theme weeks a year too: a hit list on a music channel, a listener game on the others, or an election special in a campaign. They take listeners from yours that week. Penny e-mails you ${THEME_WEEK_LIMITS.noticeDays} days before one starts, and the planner shows the ones that are announced.`,
        ],
      },
      {
        heading: 'The Year planner',
        body: [
          'The planner shows the next 52 weeks of each radio channel by month, with the election campaign, the World Cup and the Olympics, and the awards month ([[awards]]) marked, your booked weeks and the rivals’ announced ones. Press a week to choose the kind of week, see what it costs and what it should bring, and book it.',
        ],
      },
    ],
    seeAlso: ['prestige', 'reputation', 'history', 'rivals', 'marketing', 'breaking-news'],
  },

  // --- Money ---

  money: {
    title: 'Money',
    category: 'money',
    summary: 'Where it comes from, where it goes, and when.',
    picture: { file: 'gift-shop.webp', caption: 'The gift shop on the ground floor: a till, shelves of tapes, clothes and gifts, shoppers at them, and the storage room next door.' },
    facts: [
      ['Radio advertising', `${cents(CPM.radio)} per 1,000 listeners`],
      ['TV advertising', `${cents(CPM.tv)} per 1,000 viewers`],
      ['Bills are paid', 'Every day'],
    ],
    sections: [
      {
        heading: 'Coming in',
        body: [
          `Every show earns advertising money every day it airs: ${cents(CPM.radio)} for each thousand radio listeners, ${cents(CPM.tv)} for each thousand TV viewers, times what that [[audiences|audience]] is worth to advertisers. A [[sponsors|sponsor]] on a show raises the rate. The minutes of ads a channel sells an hour are yours to choose, and the money goes up and down with them, as far as advertisers want to buy them: a small audience or a poor name leaves some minutes unsold ([[ad-minutes]]). In a [[history|recession]] advertisers pay ${percent(1 - EVENTS.recessionAdRate)} less.`,
          'Once you run a [[streaming]] service, its subscribers pay their monthly price a day at a time; the Finance window counts it in the revenue, on a line of its own, and what the service costs among the running costs.',
          'Uncle Tabby sends money when the company reaches a [[milestones|milestone]].',
        ],
      },
      {
        heading: 'Going out',
        body: [
          {
            list: [
              '**Every day:** a day’s share of the month’s salaries, rent and license fees, the episode costs of TV shows, each airing of a bought title ([[content-market]]), music royalties, and marketing campaigns. What the Money in the bar at the bottom says is what you have.',
              '**Every month, on the 1st:** the installment on a [[loans|loan]].',
              '**At once, when you buy:** furniture, licenses, sports rights, a revamp, a signing fee.',
            ],
          },
        ],
      },
      {
        heading: 'Merchandise',
        body: [
          `From level ${UNLOCKS.merchandise.level} your own shows sell goods, and you need a **gift shop** to sell them ([[furniture]]): a room on the ground floor with a till and shopping baskets, and a piece for each kind of goods. What a show sells depends on its genre. You make an **item**, give it a name, and buy it in **boxes** of ${MERCH.box} units, as many boxes at a time as you like, up front, on the Merchandise tab in Sales. A title you bought sells nothing, because the rights are not yours, and news sells nothing of its own.`,
          {
            list: [
              '**Top 40, hit list, rock and classical:** mixtapes, and CDs from 1988. They open once an audio engineer works at an audio desk; if the engineer leaves you cannot buy more, and what you have still sells.',
              `**Soap operas, sitcoms, reality and talent shows:** season tapes, box sets, clothing (${euro(MERCH_KINDS.clothing.pay)}, sells for ${euro(MERCH_KINDS.clothing.price)}) and posters (${euro(MERCH_KINDS.poster.pay)}, sells for ${euro(MERCH_KINDS.poster.price)}).`,
              `**Kids’ shows:** season tapes, box sets and toys (${euro(MERCH_KINDS.toy.pay)}, sells for ${euro(MERCH_KINDS.toy.price)}). **Radio drama:** season tapes and box sets, on cassette.`,
              `**Game shows:** a board game (${euro(MERCH_KINDS.boardGame.pay)}, sells for ${euro(MERCH_KINDS.boardGame.price)}).`,
              `**Every channel:** a mug with its logo (${euro(MERCH_KINDS.mug.pay)}, sells for ${euro(MERCH_KINDS.mug.price)}), which sells on the channel’s reputation. A morning show sells nothing but the mug.`,
              `**Every host:** a T-shirt with their face (${euro(MERCH_KINDS.shirt.pay)}, sells for ${euro(MERCH_KINDS.shirt.price)}), once their fame reaches ${SHIRT_FAME}. It sells on their fame, news hosts too.`,
            ],
          },
          `**Seasons.** A show has a season for every ${SEASON.episodes} new episodes. A recorded show counts the new episodes it airs, not its reruns, and a live show counts each day on the air. A season tape opens when its season is out, and a box set when four seasons are: 1–4, 5–8 and so on, for ${MERCH.boxSetPrice} times the price of a season tape and about a third of the demand. The newest season of a show sells best and each older one half as much, so old seasons add choice but no extra income.`,
          `**What sells.** Each piece in the shop holds a fixed number of units of its group: tapes (a tape shelf ${FURNITURE.tapeShelf.holds!.units}), clothes (a clothing table ${FURNITURE.clothingTable.holds!.units}, a clothing rack ${FURNITURE.clothingRack.holds!.units}), posters (a poster stand ${FURNITURE.posterStand.holds!.units}), toys and games (a toy and game shelf ${FURNITURE.toyShelf.holds!.units}) and mugs (a mug shelf ${FURNITURE.mugShelf.holds!.units}). A stack of boxes in storage keeps ${FURNITURE.boxStack.holds!.units}. The goods on the pieces are on show; the rest of the stock waits in the boxes of a **storage room** next door. At the most ${percent(MERCH.turnover)} of what is on show of an item sells in a day, so more goods on show sell more. What a show sells follows its **fans** and its **hype**, not just its listeners: a cult show with devoted fans outsells a big morning show nobody cares about. The listeners count as a square root: ten times the listeners is about three times the buyers. A kids show is the most devoted (${MERCH.devotion.kids}), a sitcom, a soap and rock follow (${MERCH.devotion.sitcom}), and news the least (${MERCH.devotion.news}). Kids shows sell toys best.`,
          `**Shelves.** You pick the piece an item stands on, on the Merchandise tab or in the room’s panel: a piece holds one item, and an item can stand on several pieces of its group (a toy does not go on a tape shelf). The goods on its own pieces are on show; the rest wait in storage. An item on no shelf sells nothing at the till, but still sells by order. When the till cannot ring up everything, every item sells the same share of what it could. A piece put away forgets its item; moving or turning it does not.`,
          `**Prices.** Each item sells for a fair price of its era unless you set one, in steps of ${euro(MERCH.price.step)}, up to ${MERCH.price.maxTimes} times the fair price. At the fair price all the demand is there. It falls in a straight line the further the price is from it, and at ${percent(MERCH.price.spread)} above or below nobody buys. The tab tells you when a price is too dear or too cheap, and a button goes back to the fair price. With normal demand the fair price earns the most. When the shelf, the till or the packers hold sales back, a higher price earns more.`,
          `**Buying again.** From level ${UNLOCKS.salesManager.level}, with a head of Sales at work ([[managers]]), each item can say “buy again when under so many units”, and how many boxes. The units in the house and on their way count together, so no order is placed twice while a van is coming. The boxes cost the same and come by the same van. Nothing is bought if it would leave less than ${AUTOMATION.reserveDays} days of running costs in the bank. New items buy nothing until you switch it on, then at under ${AUTOMATION.restockUnder} units, ${AUTOMATION.restockBoxes} box. What was bought comes in his sales report on the 1st of the month.`,
          `**Hype** is how much a show is the talk of the day. A new show starts at ${percent(MERCH.hype.start)}; it fades every day (${percent(MERCH.hype.fade)} on the air, ${percent(MERCH.hype.fadeOffAir)} off it), and grows while the show is better than its fans expect, with an award (${percent(MERCH.hype.award.nomination)} for a nomination, ${percent(MERCH.hype.award.win)} for a win, [[awards]]) and a running marketing campaign. The **fans** build the longer the show is on the air and fade slowly when it is off. Stock is a risk: buy for a show whose hype is fading and you are left with boxes. When a show is cancelled, a channel closed or a host leaves, the goods left clear at ${percent(MERCH.clearance)} of what they cost.`,
          `**Tapes by era.** TV shows have no tapes before 1978. Then VHS is dear and rare (${euro(MERCH_ERAS[1]!.tv!.price)}), gets cheaper and sells more through the eighties and nineties (${euro(MERCH_ERAS[3]!.tv!.price)} in ${MERCH_ERAS[3]!.from}), DVDs take over in ${MERCH_ERAS[4]!.from} and fade again after ${MERCH_ERAS[5]!.from}. Mixtapes are cassettes, and CDs (${euro(MIXTAPE_ERAS[3]!.price)}) from ${MIXTAPE_ERAS[3]!.from}, which sell less after ${MIXTAPE_ERAS[4]!.from} and hardly at all from ${MIXTAPE_ERAS[5]!.from}. You pay half of what a tape sells for.`,
          `**The till and orders.** A salesperson on the **till** sells ${MERCH.tillUnits} units a day at a grade of 100, less at a lower grade (the grade is skill and morale together, as on the Team tab). One person to a till. A salesperson on **orders** packs the orders at a hand truck in a storage room that shares a wall with the gift shop: ${ORDERS.bands.map((b) => `${b.perWeek} a week from a grade of ${b.from}${b.refund > 0 ? ` (${percent(b.refund)} refunded)` : ' (no refunds)'}`).join(', ')}. Orders open with Phone-in lines and a post room, and with the Internet and a working server rack they double. About ${percent(MERCH.walkIn)} of the demand walks in and the rest orders; each block of audience seating in the show’s studio adds ${percent(MERCH.seatingWalkIn)} walking in, up to ${percent(MERCH.maxSeating * MERCH.seatingWalkIn)}.`,
          `**Deliveries.** Boxes you buy come on the **delivery van** the next day: a morning van and an afternoon van every day, each with up to ${DELIVERY.vanBoxes} boxes (${DELIVERY.vanBoxes * MERCH.box} units); the rest waits for the next van. In the **post room** the clerks sort the goods into storage with the time their letters leave over: the staff’s post comes first, and each person’s worth of spare time sorts ${DELIVERY.unitsPerPerson} units. A clerk of average skill with no letters to sort sorts ${DELIVERY.unitsPerPerson * POST.staffEach} units a day. Without a clerk at a sorting case nothing is sorted, and goods wait at the post room’s door. What the morning van brings is sorted that day, what the afternoon van brings the next. Goods on their way count against the room in storage, so it cannot overfill, and an item with goods on their way cannot be deleted. The **Deliveries** view of the Merchandise tab shows the flow, where it is stuck, and how many packers and clerks a number of units a week needs. The tab’s dot shows when goods wait in the post room for more than ${DELIVERY.stuckDays} days.`,
          `**Tasks and your own van.** Each post room clerk has a task: **Everything** (the default: the letters first, then the goods and the hit lists’ requests with the time left), **Letters** (only the staff’s post and the requests, never goods), **Packages** (only the goods in and the parcels out) or **Drive the van**. The hired courier comes at ${DELIVERY.morning}:00 and ${DELIVERY.afternoon}:00 and charges ${euro(DELIVERY_VAN.courierRun)} for each trip that carries something. In the Garage you can buy your own **delivery van** for ${euro(DELIVERY_VAN.price)} and set the hours of up to ${DELIVERY_VAN.maxRuns} trips a day, at ${euro(DELIVERY_VAN.run)} a trip. A clerk on Drive the van, at a sorting case, drives it all day and sorts nothing; you can have one driver at most. In the town you see the driver walk to the door when the van comes and back out to it before it leaves; between visits they are out on the road, not in the office. A trip before ${DELIVERY_VAN.noon}:00 brings goods that are sorted the same day; a trip from ${DELIVERY_VAN.noon}:00 on also takes the sorted parcels out, and its goods wait until the next day. With no van or no driver at work the courier comes.`,
          `**Orders out.** The packers make **parcels** of the orders, and the post room sorts them before it sorts any goods coming in. The afternoon van takes the sorted parcels away, and the money for them comes then, at the price of the day they were packed, less the refunds. A parcel pile holds ${DELIVERY.pile} units; when it is full the packers stop. If a show is cancelled, its parcels still go out and pay. The van is seen in the town at ${DELIVERY.morning}:00 and ${DELIVERY.afternoon}:00 on the office clock, which shows a whole month as one day: so it is seen twice a month, while the game brings two vans every day.`,
          `**Busy spells.** From Black Friday (the day after the fourth Thursday of November) to Christmas Day, both included, fans want ${BUSY.christmas} times as much from the gift shop, at the till and by order. On the day of an event in your own event hall and the day after, the walk-ins want ${BUSY.event} times as much; orders by post do not change. An event in an outside venue does not count, nor does a talent show or a hall let out. The two do not add up: the higher counts. A mail comes ${BUSY.warnDays} days before Black Friday, because boxes take a day or more to arrive. The shelves, the tills and the packers still set the limit, so a small shop gains little: it is worth having more goods on show, someone at the till and someone on orders.`,
          `Games from before the gift shop keep the old daily share of a slot’s earnings for ${MERCH.graceDays} days, to give you time to build one.`,
        ],
      },
      {
        heading: 'Music royalties',
        body: [
          `A radio show that plays records pays for the music: ${percent(ROYALTIES.share)} of what it earns each day, sponsor money included, goes to the people who made the records. The shows that pay are ${ROYALTIES.genres.map((id) => getGenre(id as Genre['id']).name).join(', ')}. The morning show is mostly talk and pays nothing, and neither do talk radio and TV. Because it is a share, a music show never loses money by it: a show that earns ${euro(1_000)} a day pays ${euro(1_000 * ROYALTIES.share)}. Record shelves in the studio make these shows ${percent(DECOR.recordShelves)} better ([[furniture]]). The share is that of normal; the [[saving|difficulty]] makes it lower or higher.`,
        ],
      },
      {
        heading: 'The monthly report',
        body: [
          'A show that is sued costs money too: lost cases and settlements are the **lawsuits and legal costs** line of the report ([[lawsuits]]).',
          'On the 1st the report of the past month is filed in the Finance window. It first sets the income against the **running costs**: salaries, rent, license fees, the episode costs of TV shows, the airings of bought titles, music royalties and the installment on a loan. What is left is the running profit or loss, and that says whether the company pays its own way. Under it stands what was bought and spent besides, and what the month comes to after that. A month with big purchases closes in the red even when the company runs at a profit. The e-mail of the report also says who reached a new level that month, and how much that added to the wages.',
          '**The month ahead**, in the same window, makes the same sum for the company as it stands today: yesterday’s income every day, against what the staff, the rooms, the licenses, the schedule (its episodes, its bought titles and its music royalties) and the loan cost per month. Marketing campaigns are paid every day while they run, but they are not a running cost: they stand under it, with what the month comes to after them. A company can run at a profit and still lose money while its campaigns cost more than that profit.',
          `A company that ends ${BANKRUPTCY_MONTHS} months in a row with less than nothing in the bank is bankrupt ([[loans]]).`,
        ],
      },
    ],
    seeAlso: ['sponsors', 'loans', 'dividends', 'time'],
  },

  sponsors: {
    title: 'Sponsors',
    category: 'money',
    summary: 'A higher advertising rate on one show, with a condition.',
    sections: [
      {
        body: [
          lockLine('sales'),
          `A sponsor pays more for the advertising on one show than ordinary advertisers do: ${percent(RELATIONS.firstBonus)} more to begin with. In return the show has to keep its audience: if its average daily listeners over the whole contract fall below the agreed minimum, you pay a penalty of ${SALES.penaltyWeeks} weeks of what the contract would have paid at that minimum. A sponsor pays no sum of its own: what it adds is on top of the ads of that show, and the Finance window and the Sales window show how much.`,
          'Offers come from your **sales staff on deals**, every Monday. More and better salespeople on deals bring more offers; those on brands or airtime bring none. Without anyone on deals there are none, and none come for radio or for TV while every show there has a sponsor already. Each salesperson has a job, set on the Team tab of the Sales window: deals, brands, airtime (they find buyers for the ad minutes that go unsold, [[ad-minutes]]), or from level 9 the till of the gift shop or the orders in its storage room ([[money]]).',
        ],
      },
      {
        heading: 'Getting to know a sponsor',
        body: [
          `Salespeople on **brands** look after the sponsors that have a contract with you, and the company gets to know each of them better: a relationship has ${RELATIONS.levels} levels. A sponsor pays ${percent(RELATIONS.firstBonus)} over the normal ad rate at level 1 and ${percent(RELATIONS.bonusPerLevel)} more with every level, up to ${percent(RELATIONS.firstBonus + RELATIONS.bonusPerLevel * (RELATIONS.levels - 1))} at level ${RELATIONS.levels}. A new level counts at once, on the contracts that run as well.`,
          `A sponsor you work on sometimes asks for a **commercial**. An audio engineer makes it in about a week and the relationship gains ${COMMERCIALS.points} points ([[writers]]).`,
          {
            list: [
              `The better the salesperson, the faster it goes. Their grade (skill, times how well they work today) also says how many brands they can handle: ${BRANDS.base} under ${BRANDS.bands[0]!.from}, ${BRANDS.bands[0]!.brands} from ${BRANDS.bands[0]!.from}, ${BRANDS.bands[1]!.brands} from ${BRANDS.bands[1]!.from}. Their work is shared among their brands.`,
              'A brand with nobody working on it earns no points. A free person on brands takes one by themselves; to move one by hand, click a sponsor’s logo on the Team tab of the Sales window. A brand at the highest level needs nobody, so its logo is greyed out there. The Team tab offers a job as an icon: the till appears once the gift shop is open, and orders once phone lines are researched.',
              'A person whose grade falls under what they need keeps their brands, but the last ones pause until the grade is back.',
              `A sponsor you know comes back: about half of all offers are from one you have worked with, at the rate of its level.`,
              `A contract that ends in a penalty costs ${RELATIONS.lostOnPenalty} level with that sponsor.`,
            ],
          },
        ],
      },
      {
        heading: 'An offer',
        body: [
          {
            list: [
              'It is for radio or for TV.',
              `It runs ${SALES.durationWeeks.min} to ${SALES.durationWeeks.max} weeks.`,
              `It waits ${SALES.offerLifetimeDays} days for an answer; at most ${SALES.maxOpenOffers} are open at a time.`,
              `Half of them prefer one audience, and pay ${percent(SALES.preferredAudienceBonus - 1)} more again for that audience.`,
              'A show can have one sponsor at a time.',
            ],
          },
          { tip: 'The minimum is set against the shows you have today. Give a contract to a show that clears it with room to spare, and not to one that is going stale.' },
        ],
      },
      {
        heading: 'When a contract falls short',
        body: [
          `A contract that runs out under its minimum is not charged at once. You have ${SPONSOR_TERMS.makegood.decideDays} days to choose, on the Contracts tab of the Sales window:`,
          {
            list: [
              '**A refund:** you pay the penalty, and the sponsor drops a level. This is what happens if you choose nothing.',
              `**Free airtime:** nothing is paid and no level is lost, but the show earns no ad money, and no fee, for a number of days it airs: the days the contract ran, times the share it fell short, at most ${SPONSOR_TERMS.makegood.maxAirtimeDays}.`,
            ],
          },
          'Days off the air, and days a bulletin takes over, do not count towards the free airtime. While a show owes a choice or airtime it can not take a new sponsor or be sold. Cancel a contract, or cancel the show, and the penalty is charged at once.',
        ],
      },
      {
        heading: 'Exclusive deals and rival brands',
        body: [
          `About ${percent(SPONSOR_TERMS.exclusive.chance)} of offers are **exclusive**: they pay ${percent(SPONSOR_TERMS.exclusive.pay - 1)} more, and no rival brand can have a show on the same channel while the contract runs. Brands are in groups (see [[brands]]); the brands of one group are rivals. The same brand on two shows is no rival. The Sales window says why a show is left out of an offer, and a rival can not be moved onto the channel by the schedule either.`,
        ],
      },
      {
        heading: 'Strings',
        body: [
          `About ${percent(SPONSOR_TERMS.strings.chance)} of offers come with **strings**. They pay more, and cost the show some appeal and its host some morale:`,
          {
            table: {
              head: ['Strings', 'Pays', 'Appeal', 'Host morale'],
              rows: [
                ['A mention in every segment', `+${percent(SPONSOR_TERMS.strings.kinds.mention.pay - 1)}`, `−${percent(SPONSOR_TERMS.strings.kinds.mention.appeal)}`, `−${SPONSOR_TERMS.strings.kinds.mention.morale}`],
                ['A jingle', `+${percent(SPONSOR_TERMS.strings.kinds.jingle.pay - 1)}`, `−${percent(SPONSOR_TERMS.strings.kinds.jingle.appeal)}`, `−${SPONSOR_TERMS.strings.kinds.jingle.morale}`],
                ['A say over the show’s tone', `+${percent(SPONSOR_TERMS.strings.kinds.tone.pay - 1)}`, `−${percent(SPONSOR_TERMS.strings.kinds.tone.appeal)}`, `−${SPONSOR_TERMS.strings.kinds.tone.morale}`],
              ],
            },
          },
          'Family-friendly brands will not sponsor an edgy show: rock, talk, radio talk, the talk show and reality TV.',
        ],
      },
      {
        heading: 'Short and long contracts',
        body: [
          {
            list: [
              `**Up to ${SPONSOR_TERMS.length.shortWeeks} weeks** pays ${percent(1 - SPONSOR_TERMS.length.shortPay)} less. If the show takes off you can **renegotiate** once, after ${SPONSOR_TERMS.renegotiate.minDays} days and while at least ${SPONSOR_TERMS.renegotiate.minDaysLeft} are left, when its average since signing is ${percent(SPONSOR_TERMS.renegotiate.rise - 1)} above its listeners on the day you signed. The discount then becomes ${percent(SPONSOR_TERMS.length.longPay - 1)} extra, and the minimum goes up to ${percent(SPONSOR_TERMS.renegotiate.newMinimum)} of that average, with the average counted afresh.`,
              `**${SPONSOR_TERMS.length.longWeeks} weeks and up** pays ${percent(SPONSOR_TERMS.length.longPay - 1)} more, but it is **locked**: the rate does not rise with the level of the brand, and the extra money is only paid on listeners up to ${SPONSOR_TERMS.length.premiumCap} times the minimum. A show that does much better earns the plain ad rate on the rest.`,
              'In between, a contract is as it always was.',
            ],
          },
          { tip: 'All the terms multiply. The best deal pays more than two and a half times the ad rate, and asks the most of the show and its host.' },
        ],
      },
    ],
    seeAlso: ['money', 'staff', 'freshness', 'brands'],
  },

  deals: {
    title: 'Selling shows and letting out studios',
    category: 'money',
    summary: 'Use a show or a studio you have no slot for: a share of the ads, or rent.',
    sections: [
      {
        body: [
          lockLine('sales'),
          `A show you make but have no slot for can be **sold to a rival channel** of its medium. It airs in the slot they give it, their weakest, for ${SHOW_SALES.months} months, and you get ${percent(SHOW_SALES.share)} of the ad money the slot earns, every day. It is a share, not a price, so it can never earn more than the slot itself, and it falls when the show gets worse.`,
          'A sold show is made as ever: the host walks to the studio, the crew works, and the show gets staler and its host more famous just as on your own channel. When it cannot be made (no host, a strike, a missing studio) the buyer airs a rerun, and you earn nothing that day.',
        ],
      },
      {
        heading: 'A studio let out',
        body: [
          `A studio no show is made in can be **let to a tenant** for ${STUDIO_LETS.months} months: ${STUDIO_LETS.rentTimes.radio} times its rent a month for a radio studio, ${STUDIO_LETS.rentTimes.tv} times for a TV studio. You can let ${STUDIO_LETS.max} studios at a time. The tenant is someone from the time: a jingle maker, an advertising agency, and from 2005 a podcaster.`,
        ],
      },
      {
        heading: 'The rules',
        body: [
          {
            list: [
              'Both need someone in Sales at a desk.',
              'A sold show can not be on your own channels and can not have a sponsor. A show you sell is the buyer’s programme: lawsuits, the regulator and the awards leave it alone.',
              'While a studio is let you can not give it to a show, change its type, take it away or sell or move its furniture.',
              `Ending a deal early costs a buy-out: the money still to come, plus ${percent(SHOW_SALES.buyOut - 1)}. The Deals tab of the Sales window shows both kinds with their price.`,
              'A strong show sold to the market leader makes that rival stronger, and it competes with your own channels in that slot.',
              'A rival that fights you buys none of your shows. A sale already running carries on until it ends.',
            ],
          },
          { tip: 'Sell a show that is good but has no slot left, to a rival you are not fighting in that medium, and let a studio that is only costing you rent.' },
        ],
      },
    ],
    seeAlso: ['sponsors', 'shows', 'studios', 'rivals'],
  },

  marketing: {
    title: 'Marketing',
    category: 'money',
    summary: 'Campaigns that make a channel or a show more appealing.',
    sections: [
      {
        body: [
          lockLine('marketing'),
          'A campaign promotes one channel or one show in the regions you choose. While it runs, what it promotes becomes more appealing there ([[ratings]]); afterwards the effect fades over a few weeks. Promotion is kept per region.',
          `You put a campaign together with "New campaign" on the Running tab of the Marketing window: a **name**, a **target**, a **medium**, the **regions** (only where the target broadcasts), a **team** of one to ${MARKETING.teamSize} marketers, a **daily budget** (${euro(MARKETING.dailyBudget.min)} to ${euro(MARKETING.dailyBudget.max)}, paid day by day) and a **runtime** of ${MARKETING.runtime.min} to ${MARKETING.runtime.max} weeks. Each marketer needs a desk and is in one campaign, one account or one [[prestige|event]] team at a time: the team of a planned event is busy in its last ${OWN_EVENT_LIMITS.teamDays / 7} weeks. A marketer you chose for an event takes no campaign or account that runs into those weeks, and the Marketing manager does not propose one.`,
          'Before you start, the window shows the **forecast**: the extra listeners it should bring in a slot, on average over its run, from low to high. What it really brings is drawn once, when it starts, and lies within that margin. When it ends, the news says what it brought and what was expected. Nothing starts again by itself, and a campaign cannot be extended: run something new.',
        ],
      },
      {
        heading: 'Media',
        body: [
          'The medium decides what a campaign costs, how many people it reaches, who it speaks to and how sure it is. It also decides the grade the team needs: its best marketer must be at least that grade ([[staff]]).',
          {
            table: {
              head: ['Medium', 'Grade', 'Cost', 'Reach', 'Margin', 'Speaks to'],
              rows: CAMPAIGN_MEDIUM_IDS.map((id) => {
                const m = CAMPAIGN_MEDIA[id];
                return [m.name + (m.needs === 'internet' ? ' (Internet)' : m.needs === 'merchandise' ? ' (merchandise in storage)' : ''), m.grade, `×${m.cost}`, percent(m.reach), `±${percent(m.spread)}`, m.leans.length >= 6 ? 'everyone' : m.leans.join(', ')];
              }),
            },
          },
        ],
      },
      {
        heading: 'How strong',
        body: [
          `A campaign adds up to ${percent(MARKETING.maxPromotion)} to appeal at most. Its strength is the medium's reach, times what the budget buys (it grows with the square root: a region costs ${euro(MARKETING.regionCost)} a day at full strength, times the medium's cost, so more regions need more money), times the team: the best marketer's skill, and ${percent(MARKETING.helperRate)} of each other's, up to ${percent(MARKETING.teamCap)}. A better marketer gets more out of the same budget.`,
          `It is strongest until week ${MARKETING.peakWeek}. After that people get used to it, and it loses ${percent(MARKETING.wearOut)} a week, down to ${percent(MARKETING.wornFloor)}. And if the same target saw the same medium in the last ${MARKETING.seenBefore.days / 365} years, it works at ${percent(MARKETING.seenBefore.factor)} on the day the last one ended, back to full in a straight line over those years.`,
          'Online ads and virals need the Internet ([[research]]); a pop-up store needs merchandise of the show (for a channel, of one of your shows) in storage.',
        ],
      },
      {
        heading: 'Social media',
        body: [
          'Once you have researched Social media ([[research]]), each channel can open an account on the Social media tab of the Marketing window. A marketer runs it, and a marketer does either one campaign or one account.',
          `An account costs ${euro(SOCIAL.weeklyCost)} a week, paid day by day. It builds a following slowly, over months, as far as the marketer’s skill allows, and the following makes the channel more appealing: up to ${percent(SOCIAL.maxPromotion)} at a full following, most among teens and students (${list(Object.entries(SOCIAL.reach).map(([audience, reach]) => `${audience} ${percent(reach)}`))}). Without a marketer the following fades, slowly; closing the account loses it.`,
          `An account and a campaign add up, but never beyond the ${percent(MARKETING.maxPromotion)} that a campaign alone can reach. A campaign is a quick boost you pay for while it runs; an account is slow, cheap and lasting.`,
          `A radio station’s audio engineer adds a third source (since 0.25.0): their promos and moods, up to ${percent(PROMOS.maxPromotion)} for every audience alike, under the same cap ([[writers]]). They cost nothing beyond the engineer’s salary. They count in what the Marketing manager thinks a station needs, so he proposes a little less for a station that has them.`,
        ],
      },
      { heading: 'A manager who proposes campaigns', body: ['From level ' + UNLOCKS.marketingManager.level + ' a head of Marketing can propose campaigns: switch on "Propose campaigns" on the Proposed tab of the Marketing window, set the most he may spend a day on one, and accept or decline what he proposes. Nothing starts until you accept ([[managers]]).'] },
      { heading: 'Events', body: ['Concerts, galas and other events have a window of their own, Events; see [[prestige]].'] },
    ],
    seeAlso: ['ratings', 'prestige', 'audiences', 'research', 'managers'],
  },

  loans: {
    title: 'Loans and bankruptcy',
    category: 'money',
    summary: 'Borrowing from the bank, and what happens when the money runs out.',
    facts: [
      ['Interest', `${percent(LOAN.monthlyRate)} a month`],
      ['Most', `${percent(LOAN.maxShare)} of the company’s value`],
      ['Bankrupt after', `${BANKRUPTCY_MONTHS} month-ends in the red`],
    ],
    sections: [
      {
        heading: 'Loans',
        body: [
          `The bank lends up to ${percent(LOAN.maxShare)} of what the company is worth ([[dividends]]), from ${euro(LOAN.minAmount)}, over ${list(LOAN.terms.map(String))} months, at ${percent(LOAN.monthlyRate)} interest a month. You pay a fixed amount on the 1st of every month. There is one loan at a time, and it can be paid off early without a fee.`,
          'A company that is worth very little gets no loan at all. Borrow while things go well.',
        ],
      },
      {
        heading: 'In the red',
        body: [
          `The money can go below zero. If it is still below zero when a month ends, the bank counts. At the ${BANKRUPTCY_MONTHS === 3 ? 'third' : `${BANKRUPTCY_MONTHS}th`} month-end in a row, the company is bankrupt and the game is over. One month-end above zero and the count starts again.`,
          `**Once, your uncle steps in.** The first time the bank would close the company down, [[tabby-loid|Tabby Loid]] pays in ${euro(BAILOUT.amount)} and the bank starts counting again. It is a gift, not income, and he does not do it twice.`,
          { list: ['Fill every slot on the [[schedule]].', 'Let go of people who are on no show and rooms nobody uses.', 'Sell furniture you don’t need: it still brings a good part of its price.', 'Take a loan, if the bank still lends.'] },
        ],
      },
    ],
    seeAlso: ['money', 'dividends', 'ways-to-lose-money'],
  },

  lawsuits: {
    title: 'Lawsuits and lawyers',
    category: 'money',
    summary: 'Why your shows get sued, what a lost case costs, and how lawyers help.',
    facts: [
      ['Sued for', 'Libel (talk, news), an injury (reality TV) or breach of a host contract'],
      ['Heard', `${LEGAL.courtDays} days after it is filed`],
      ['Settle for', `${percent(LEGAL.settle.alone)} of the claim, ${percent(LEGAL.settle.lawyer)} with a lawyer`],
    ],
    sections: [
      {
        heading: 'Who gets sued',
        body: [
          `On the 1st of each month, every show on the air that can be sued risks a case. A talk show, a talk radio show and the news can be sued for **libel**: ${LEGAL.chance.libel * 100}% a month. A reality show can be sued for an **injury**: ${LEGAL.chance.injury * 100}% a month. No other genre is sued. A junior journalist on a talk show makes libel ${JOURNALISTS.juniorLibel} times as likely ([[journalists]]). A show has one case at a time, and a show you cancel keeps its open cases.`,
          `How bold a show is changes this. Each of these shows is **careful**, **normal** or **bold**, which you choose when you make it or at any time on the [[schedule]]. A bold show is sued ${LEGAL.tone.bold} times as often, and draws ${percent(LEGAL.appeal.bold - 1)} more of the audience; a careful one is sued half as often, and draws ${percent(1 - LEGAL.appeal.careful)} less.`,
        ],
      },
      {
        heading: 'The case',
        body: [
          `The claim is ${euro(LEGAL.perRegion.libel)} for every region the channel reaches for libel, and ${euro(LEGAL.perRegion.injury)} for an injury, in 1970 money, and it rises ${percent(LEGAL.growth)} a year. The e-mail names the show, the claim and the day of the hearing; the case is on the Finance screen.`,
          `Until the hearing you can **settle**: you pay ${percent(LEGAL.settle.alone)} of the claim, or ${percent(LEGAL.settle.lawyer)} if a lawyer works at a desk, and it is over. Or you go to court and take the chance. Without a lawyer you lose ${percent(LEGAL.loss)} of cases. If you lose, you pay the claim and ${percent(LEGAL.costs)} more in legal costs, and the channel’s reputation falls by ${LEGAL.reputation}. If you win, you pay only the ${percent(LEGAL.costs)}.`,
        ],
      },
      {
        heading: 'Contract cases',
        body: [
          `A host you fire before their contract ends may sue you: ${percent(LEGAL.contract.sueChance)} do, when ${HOST_CONTRACTS.noticeDays} shows or more are left and they do not hold you to it ([[host-contracts]]). They claim the same again as the fine, so a lost case comes to the full pay for the shows left, and ${percent(LEGAL.costs)} in costs. You can settle or go to court, as with any case. It costs the channel no reputation.`,
          `When a rival lures a host away within their contract ([[poaching]]), you can sue it for ${LEGAL.contract.claimDays} days, with a lawyer at a desk. The claim is the fine the host paid you. The case is heard ${LEGAL.courtDays} days later, and you win ${percent(1 - LEGAL.loss + LEGAL.lawyerCut)} of them with one lawyer, ${percent(1 - LEGAL.loss + 2 * LEGAL.lawyerCut)} with two (for lawyers who are at their best). The rival pays from its own money, never more than it has, and it is booked as “Contract fines received”. Lose and you pay ${percent(LEGAL.costs)} of the claim in costs. You cannot settle a case you brought, and one against a rival that has been taken over is dropped.`,
          `A rival can sue you too, when you sign one of its hosts within their contract ([[poaching]]): ${percent(LEGAL.contract.rivalSueChance)} do. It claims half the host’s new pay for the shows left, at most ${HOST_CONTRACTS.breakMaxMonths} months of pay. You can settle or go to court. If it wins, or you settle, the rival gets the money. It costs the channel no reputation.`,
        ],
      },
      {
        heading: 'Lawyers',
        body: [
          `A lawyer works at a workstation in an office ([[staff]]). Each one at a desk takes ${LEGAL.lawyerCut * 100} points off the chance of losing, down to ${percent(LEGAL.minLoss)}, and no more than ${LEGAL.lawyers} lawyers count. A weaker or unhappy lawyer helps less ([[morale]]). Lawyers belong to the support staff.`,
          { tip: 'A show that is bold and sued often is worth a lawyer. One that is careful may never need one.' },
        ],
      },
      {
        heading: 'Psychologists',
        body: [
          `A psychologist in their room takes ${percent(PSYCHOLOGY.injuryCut)} off the chance that a reality show is sued for an injury, less for a weaker or unhappy one; only the best one counts. A psychologist does not stop libel. See [[staff]] for the host who is unsafe to work with.`,
        ],
      },
    ],
    seeAlso: ['shows', 'staff', 'money', 'host-contracts', 'poaching'],
  },

  dividends: {
    title: 'Dividends and company value',
    category: 'money',
    summary: 'The owners’ share, which is the score, and what the company is worth.',
    facts: [
      ['Paid on', '1 January'],
      ['Share', `${percent(DIVIDEND.payout)} of the cash above the reserve`],
      ['Reserve', `${DIVIDEND.reserveMonths} months of running costs`],
    ],
    sections: [
      {
        heading: 'Dividends',
        body: [
          `Every 1 January the owners, which is to say [[tabby-loid|your uncle]], take ${percent(DIVIDEND.payout)} of the cash the company holds above a reserve of ${DIVIDEND.reserveMonths} months of running costs: salaries, rent and license fees. A company with less than that reserve pays nothing. It is reckoned on 1 January, after December’s bills, and a pop-up tells you what was taken (or why nothing was).`,
          'Everything paid out over the years is the company’s **score**. It is also money that is gone: what you put back into the company before the year ends stays in it.',
        ],
      },
      {
        heading: 'Company value',
        body: [
          `The company is worth its money, its furniture at what it would sell for, its licenses at what was paid for them, and ${LOAN.revenueMonths} months of its average revenue, less what it owes the bank. The value decides how much the bank lends ([[loans]]) and when the next floor of the [[office]] opens.`,
        ],
      },
    ],
    seeAlso: ['money', 'prestige', 'milestones', 'loans'],
  },

  prestige: {
    title: 'Events and prestige',
    category: 'money',
    summary: 'Events of your own, which kinds each channel can hold, and what the prestige they earn is good for.',
    sections: [
      {
        body: [
          lockLine('events'),
          'A channel can hold an event of its own, planned in the Events window: you name it, pick the channel, kind, venue, host and a date, and pay then. An event lifts the channel’s [[reputation]] in every region it broadcasts in and makes the [[hosts|host]] you pick more famous. Both fade again over the following months. What stays is **prestige**, the company’s second score.',
          {
            table: {
              head: ['Event', 'Rent per region', 'Catering per region', 'Reputation', 'Host fame', 'Prestige per region', 'Smallest venue'],
              rows: (Object.keys(OWN_EVENTS) as OwnEventKind[]).map((kind) => {
                const e = OWN_EVENTS[kind];
                const rent = Math.round(e.costPerRegion * EVENT_COSTS.rentShare);
                return [e.name, euro(rent), euro(e.costPerRegion - rent), `+${Math.round(e.reputation * 100)}`, `+${e.fame}`, String(e.prestigePerRegion), EVENT_SIZE[kind]];
              }),
            },
          },
          `A channel can hold ${OWN_EVENT_LIMITS.perYear} events in a calendar year, planned ${OWN_EVENT_LIMITS.noticeDays} days to ${OWN_EVENT_LIMITS.monthsAhead} months ahead, one a day. You pay when you plan it and cancel for the whole price back until the day before. The rewards come on the day. If the channel has gone off the air by then, or the hall is not ready, let out or without a technician, the event is called off and refunded, and you are told a week before what would stop it. If the host cannot come, it goes ahead without one and the fee is back. Your own hall holds one event a month. The rent, the catering and the prestige count once for each region the channel is in. On top comes the **host’s fee**, one month of their salary, paid once. Without a host on the channel there is no fee and nobody gains fame.`,
          `An event also needs a marketing team: a senior, a medior and a junior [[marketing|marketer]] with a desk (a senior can fill a lower place). You need them on the staff to plan it, and you can pick them yourself when you plan it, and any place left on "Pick for me" is filled ${OWN_EVENT_LIMITS.teamDays / 7} weeks before the day: for each place the lowest grade that fits, and the most skilled of it. Those you pick take no campaign or social media account that runs into the last ${OWN_EVENT_LIMITS.teamDays / 7} weeks, and the [[managers|Marketing manager]] does not propose them for one; they can run a campaign that ends before. Until the day they run no campaign or account. To change the team, cancel the event and plan it again. If one leaves, a free marketer of the grade takes the place at once; if nobody can, the event is called off and refunded, and you are told a week before. A more skilled team brings more: from ${percent(OWN_EVENT_LIMITS.teamShare.low)} of the rewards at skill 0 to ${percent(OWN_EVENT_LIMITS.teamShare.high)} at skill 100, by the average of the three. An event planned before this rule needs no team.`,
          'Events cost more than they earn back in profit. They are for prestige and the score, and for a short lift in reputation and host fame. Prestige makes rivals poach your hosts less, and hosts ask for less.',
          `Prestige also comes with the radio and TV [[awards]]: ${AWARDS.prestige.nomination} for each nomination, and ${AWARDS.prestige.win} more for each win.`,
        ],
      },
      {
        heading: 'Bars, food stalls, toilets and speakers in your own hall',
        body: [
          `An audience wants something to drink and eat, and somewhere to go. For an event in your own hall you need one **bar** for every ${EVENT_NEEDS.seatsPerBar} seats, one **food stall** for every ${EVENT_NEEDS.seatsPerStall} and one working **toilet** for every ${EVENT_NEEDS.seatsPerToilet} and one **speaker** on the wall for every ${SPEAKERS.blocksEach} blocks of seating, rounded up. Bars, stalls and speakers stand in the hall (they are sold for the event hall only, and are not on its checklist). The toilets are those of the complete toilet rooms on the hall’s floor ([[morale]]): a broken toilet does not count, and the hall’s staff share them without counting against you. A hall of 20 seats needs 1 bar, 1 stall, 2 toilets and 1 speaker; 30 seats, 2, 1, 3 and 2; 40 seats, 2, 2, 4 and 2. Events held before 0.25.0 were reviewed on three needs, and keep their reviews.`,
          `The Media Times reviews the event on the day. A good review means nothing was short; a mixed one that at least half of what was needed was there; a poor one less. With nothing at all, the event brings ${Math.round(EVENT_NEEDS.floor * 100)}% of its reputation, host fame and prestige; with everything, all of it, and in between a share. Prestige is rounded, and an event that would have brought any brings at least 1. There is nothing extra for more than you need, and bars and stalls earn no money.`,
          'The Events window shows what the hall has, the review to expect and what the rewards would be now, before you book; the hall’s room panel shows the same. It is read on the day itself, so you can still add a bar after booking. A week before, a mail tells you what is short. A shortage never calls an event off. Events outside are not reviewed.',
        ],
      },
      {
        heading: 'Which events a channel can hold',
        body: [
          'What a channel specialises in ([[channels]]: three of its five slots in one group of genres) decides which events it can hold. The specialisation counts when you plan: if the schedule changes later, an event that is planned still goes ahead.',
          {
            table: {
              head: ['Channel', 'Events'],
              rows: [
                ...(Object.entries(EVENT_KINDS.specialization) as [string, OwnEventKind[]][]).map(([group, kinds]) => [`${group}, radio or TV`, kinds.map((k) => OWN_EVENTS[k].name).join(', ')]),
                ['TV with no specialisation', EVENT_KINDS.none.tv.map((k) => OWN_EVENTS[k].name).join(', ')],
                ['Radio with no specialisation', EVENT_KINDS.none.radio.map((k) => OWN_EVENTS[k].name).join(', ')],
              ],
            },
          },
          'The award show is your own, and has nothing to do with the radio and TV [[awards]].',
          'A **political debate** can be planned only in the election campaign, the month before polling day, and not on polling day itself ([[history]]). You can plan for the campaign you know of: a snap election counts once the news has announced it, and not before. If a snap election moves polling day, the debate is called off and refunded, and you are told a week before if you knew by then.',
        ],
      },
      {
        heading: 'Broadcast on a second channel',
        body: [
          `An event of a **Music** channel can be broadcast on another TV channel of yours, and an event of a **News & Talk** channel on a channel of the other medium, radio or TV. The second channel charges ${euro(EVENT_BROADCAST.feePerRegion)} for each region it broadcasts in, on top of the cost of the event. On the day its **evening** slot draws ${EVENT_BROADCAST.lift} times the appeal, if a real show is on there: a rerun or an empty slot is not lifted.`,
          'The second channel gets nothing else: no reputation, fame or prestige, and it keeps both of its own events a year. A channel carries one event a day, and can’t carry one on a day it holds one of its own. If the second channel is closed or off the air on the day, the event goes ahead without it and the fee is back; you are told a week before.',
        ],
      },
      {
        heading: 'Venues and your own hall',
        body: [
          `An event is held at a venue, and you pick the host who fronts it from among the hosts with a show on the channel. There are three made-up venues in the country, which charge rent: **${VENUES.small.name}** (small), **${VENUES.medium.name}** (medium) and **${VENUES.large.name}** (large). A venue takes its own kind of event and every smaller one: a small one a concert or a Q&A, a medium one a gala, a symposium, a ceremony, a political debate or an award show, a large one a charity event.`,
          `Or hold it at home. An **event hall** is a room of its own, from the level that opens events, with a **stage** (${euro(FURNITURE.stage.cost)}), two TV cameras, two sets of studio lights, blocks of audience seating and a control room next door, like a TV studio ([[television]]). Its size is its seating: ${HALL_SEATING.small} blocks make it small, ${HALL_SEATING.medium} medium and ${HALL_SEATING.large} or more large. At home there is no rent, and the catering is ${percent(EVENT_COSTS.homeCatering)} of what it is outside. A **technician** must be on the staff to run the control room.`,
          'An event held at home plays out in your hall for the whole office day, and the office day is the month of its date: you see it from the first day of that month to the last, even if the date is the 25th. The audience comes on three buses in the morning, sits through three acts and goes home in the evening. In the two breaks about half of them get up for a while, to a toilet nobody is using or to a free place in the hall. The host is on the stage and a technician at the control desk during the acts. It is there to look at: the rewards come on the date, and the picture changes none of the figures (what the hall has for its audience does, see below). In a break the audience queues at your bars and food stalls, at most three at a piece, and one person serves behind each. A hall holds one event a month, and a hall that is let out can’t hold one.',
        ],
      },
      {
        heading: 'Talent shows',
        body: [
          `Once **Talent shows** are [[research|researched]] (2001), a **talent show** can be made on the stage of an event hall, next to a **jury table** (${euro(FURNITURE.juryTable.cost)}). A hall without one has no set for it, and the show does not air. Its host presents it from the stage, and **${JURY_SIZE} of your own hosts** sit on its jury, each a host with no show of their own: a juror presents nothing else, and a host with a show cannot join a jury.`,
          `The jury lends its fame. The show draws on its host’s fame plus ${percent(JURY_FAME_WEIGHT)} of each juror’s, never more than 100, and the jurors grow famous as the show airs, as its host does. A juror who is away, ill or on strike adds nothing that day. Their skill does not count, only their fame. A show with fewer than ${JURY_SIZE} jurors does not air. A host who is best at game shows counts in full as a talent show’s host; nobody is hired as a talent show specialist.`,
          'Viewers pay to vote on a talent show, as on a game show and reality TV ([[call-centre]]), and blocks of audience seating make it better. Rivals never make one.',
        ],
      },
      {
        heading: 'What prestige does',
        body: [
          'Hosts would rather work for a company people talk about. With prestige:',
          {
            list: [
              `[[rivals]] court your hosts less often ([[poaching]]): up to ${percent(PRESTIGE.poachCut)} less;`,
              `hosts in the hiring pool ask less: up to ${percent(PRESTIGE.hostDiscount)} below the going rate ([[staff]]). What they ask is set when the pool is drawn, so it shows in the next pool.`,
            ],
          },
          `Both grow with prestige and are at their full size from ${PRESTIGE.full} prestige; at half of that, they are half as large. Prestige never fades, and it is the company’s second score beside the [[dividends]].`,
        ],
      },
    ],
    seeAlso: ['reputation', 'hosts', 'dividends', 'marketing', 'poaching', 'awards', 'theme-weeks'],
  },

  milestones: {
    title: 'Milestones',
    category: 'money',
    summary: 'The marks along the way.',
    sections: [
      {
        body: [
          'The game has no finish line, so milestones mark how far the company has come. Each is reached once, with a jingle; the Milestones window lists them with the day, in a tab for each kind. In each tab the milestones still to reach come first and the ones reached after them, newest first. The radio and TV awards have a tab of their own.',
          'Each milestone gives the company **XP** (since 0.20.0), and the XP adds up to company [[levels]]. Uncle Tabby pays for the levels, not for the milestones.',
          'Some count what the company has now (the grades of the staff, the morale, what the company is worth). Others count everything it has ever done: the units of merchandise sold, the lawsuits settled, the events held, the kinds of campaign run and the departments that have had a head. A game from before 0.24.0 starts counting those on the day it loads.',
        ],
      },
      ...MILESTONE_CATEGORIES.map((category) => ({
        heading: category.name,
        body: [{ table: { head: ['Milestone', 'For', 'XP'], rows: MILESTONE_LIST.filter((m) => m.category === category.id).map((m) => [m.name, m.description, `${m.xp}`]) } }],
      })),
    ],
    seeAlso: ['levels', 'dividends', 'prestige', 'broadcast-empire'],
  },

  levels: {
    title: 'Company levels',
    category: 'money',
    summary: 'XP, levels, and what each level opens.',
    facts: [
      ['Month in the black', `${COMPANY_XP.blackMonth} XP`],
      ['An award won', `${COMPANY_XP.award} XP`],
      ['Dividends', `1 XP for every ${euro(COMPANY_XP.perDividend)} paid`],
      ['Uncle Tabby pays', `${euro(COMPANY_XP.levelPay)} times the level, on normal`],
    ],
    sections: [
      {
        body: [
          'The company has XP, and the XP adds up to a **level**. The status bar shows the level with a thin bar for the XP to the next one, and the Milestones window shows the next three levels and what they open.',
          `XP comes from every [[milestones|milestone]] (each gives its own), from every month that ends in the black after the first profitable one (${COMPANY_XP.blackMonth} XP), from every award the company wins (${COMPANY_XP.award} XP) and from the [[dividends]] (1 XP for every ${euro(COMPANY_XP.perDividend)} paid out).`,
          `Reaching a level brings a gift from Uncle Tabby: ${euro(COMPANY_XP.levelPay)} times the level on normal and on hard, and ${percent(MILESTONES.rewardScale.easy)} of that on easy ([[saving|difficulty]]). It is in the Finance window as a gift, apart from what the company earns.`,
          `There is no last level. The first ten need ${COMPANY_XP.totals.join(', ')} XP in all; after level 10 each step is ${percent(COMPANY_XP.growth - 1)} bigger than the one before, and every level is paid.`,
        ],
      },
      {
        heading: 'What a level opens',
        body: [
          'A new company starts with what it takes to make radio: the office, hosts, production staff and the people who keep the building going, one channel’s worth of shows and schedule, one license, and the books. The rest opens with the levels. Until then its window in the menu is dimmed, with a lock; pressing it says what opens it.',
          { table: { head: ['Opens', 'What it is', 'At'], rows: FEATURES.map((feature) => [`**${UNLOCKS[feature].name}**`, UNLOCKS[feature].opens, opensWith(feature)]) } },
          { table: { head: ['Level', 'XP in all', 'Uncle Tabby sends', 'Opens'], rows: Array.from({ length: 12 }, (_, i) => i + 1).map((level) => [`${level}`, `${xpForLevel(level)}`, euro(levelPay({ difficulty: 'normal' }, level)), opensText(level) || '–']) } },
          'A second channel, the first TV license and television itself, signing a rival’s host and borrowing are open from the first day. A company that holds one TV license needs level 7 for another, whichever region it is in: level 7 for a second TV channel, level 12 for a third, and never a fourth. A company that already runs more keeps them. The floors of the office open with the levels too ([[office]]). So do a few pieces of furniture: the couch is for sale from level 6, the dresser with certificates from level 10 and the aquarium from level 13. Pieces already in the office stay.',
        ],
      },
    ],
    seeAlso: ['milestones', 'dividends', 'office', 'awards', 'dilemmas'],
  },

  dilemmas: {
    title: 'Something’s come up',
    category: 'money',
    summary: 'Now and then someone asks you to decide something.',
    facts: [
      ['From', `Company level ${DILEMMAS.fromLevel}`],
      ['How often', `At most ${DILEMMAS.perYear} a year, at least ${DILEMMAS.gapDays} days apart`],
      ['If you decline', 'Nothing happens'],
    ],
    sections: [
      {
        body: [
          `From company level ${DILEMMAS.fromLevel} ([[levels]]), now and then a pop-up says “Something’s come up”. Someone asks you to decide: a journalist who has found a story, a host in the papers, a meteorologist with a storm, a lawyer with an offer, a guard with a stolen van, Penny or Uncle Tabby. The game waits, as it does for a milestone, until you answer.`,
          'You can pick one of two choices, or say “Not now”. Under each choice a line says what it does: money, [[prestige]], morale, a host’s fame, a lift or a drop in your audiences for some days, a big story, a snap election, licenses at no cost, or a person leaving. “Not now” does nothing at all, so you never have to answer.',
          'A dilemma comes only when the person who would bring it works for you. Some come once per game, others again after some years. What you chose is kept in the game, so you can read it in your e-mail afterwards.',
          'In the desktop app you can add dilemmas of your own, and breaking stories, in an event pack: see [[mods]].',
          { tip: 'Money in a choice is counted in days of what your channels earned yesterday, so the price grows with the company. You can’t pick a choice you can’t pay for.' },
        ],
      },
    ],
    seeAlso: ['levels', 'prestige', 'breaking-news'],
  },

  // --- A changing world ---

  research: {
    title: 'Research',
    category: 'world',
    summary: 'Technology: what it brings and when.',
    facts: [
      ['Early by at most', `${RESEARCH.maxYearsEarly} years`],
      ['Each year early', `+${percent(RESEARCH.earlyCostPerYear)} cost`],
      ['Next decade, to research early', `${count(RESEARCH.decadeCost)} points, doubling`],
    ],
    sections: [
      {
        body: [
          lockLine('research'),
          'The game runs from 1970 to 2030 and beyond, and technology changes with it. Each technology has a year. In that year your [[rivals]] get it for nothing. You have to **research** it, with research points.',
          'Research points come from R&D staff: each day, every researcher with a desk earns their skill divided by 100. A department [[managers|manager]] and good [[morale]] raise that.',
          `Each researcher has a task on the Staff screen: **research points** (the default) or **market research**. Market research needs a head of R&D who is at work and has a skill above ${AUTOMATION.skillAbove}; without one, everybody makes points. It makes no points. The more of it your researchers do in a week, the more the Ratings window tells you about the week: level 1 the quality and audiences of every channel, rivals’ too, level 2 their genres, level 3 why your own slots draw what they draw, level 4 a forecast for next week. It takes ${MARKET_RESEARCH.levels.join(', ')} of a researcher’s days’ work a week to reach each level (a researcher of skill 50 does 3.5 a week). See [[ratings]].`,
          `A technology can be researched up to ${RESEARCH.maxYearsEarly} years before its year, for ${percent(RESEARCH.earlyCostPerYear)} more per year early. From its year on it costs the listed amount.`,
          `The Research window is a grid: a row for each decade, and a column each for genres, upgrades and jobs (new work, rooms or services). To research a technology of a decade that has not begun, open that decade first: ${DECADES.slice(1).map((d) => `the ${d}s cost ${count(decadeCost(d))} points`).join(', ')}. Decades open in order, from ${RESEARCH.maxYearsEarly} years before they start. Once the calendar is in a decade it is open, and nothing is paid. Your rivals pay none of this; the row of the current decade is marked as theirs.`,
        ],
      },
      {
        heading: 'Why bother',
        body: [
          'Studio equipment is judged against what rivals use that year ([[studios]]). When they move to a newer version and you don’t, your shows get worse without anything in your building changing. Researching and upgrading keeps you level; being early puts you ahead.',
          'Other technologies open genres, make bought titles better or cheaper, or get more work out of every desk. Streaming opens a service of your own ([[streaming]]), and three steps of stronger transmitters open for every license ([[transmitters]]).',
        ],
      },
      {
        heading: 'The technologies',
        body: [{ table: { head: ['Year', 'Technology', 'Points', 'What it brings'], rows: TECHS.map((t) => [String(t.year), t.name, count(t.cost), t.description]) } }],
      },
    ],
    seeAlso: ['studios', 'furniture', 'rivals', 'staff', 'transmitters'],
  },

  rivals: {
    title: 'Rivals',
    category: 'world',
    summary: 'The other broadcasters of Etheria.',
    sections: [
      {
        body: [
          'Four other broadcasters are on the air. They have channels, schedules and shows with famous hosts, and they compete with you for the same listeners in every slot ([[ratings]]). They have no office you can see.',
          {
            table: {
              head: ['Kind', 'Airs', 'Starts in'],
              rows: Object.values(PERSONALITIES).map((p) => [
                p.company ? `${p.label} (${p.company})` : p.label,
                list([...new Set(p.channels.flatMap((c) => c.schedule))].slice(0, 4).map((g) => lower(getGenre(g).name))),
                p.regions.length === REGIONS.length ? 'Every region' : list(p.regions.map((id) => REGIONS.find((r) => r.id === id)!.name)),
              ]),
            },
          },
          'One of them is always [[epb]], the public broadcaster. The others get their names anew every game.',
        ],
      },
      {
        heading: 'How good they are',
        body: [
          `Rival shows get better with the years, by about ${(RIVAL_ERA.perYear * 100).toFixed(1)}% a year, as they adopt each new technology in its year ([[research]]). The difficulty of the game scales all of it ([[saving]]).`,
          'Now and then a rival replaces a weak show with a new one.',
        ],
      },
      {
        heading: 'What they do',
        body: [
          {
            list: [
              `From ${RIVAL_EXPANSION_FROM_YEAR} on they buy licenses in new regions, but only where enough are left that you are not locked out.`,
              'They start TV channels over the years, and bid in [[auctions]] for licenses and event rights.',
              'They make offers to your famous hosts ([[poaching]]); one that watches you aims at the host who hurts it most.',
              'They bid for your licenses when those come up for renewal.',
              'Their shows and hosts are in the running for the [[awards]].',
              'A rival that watches you moves its best show against yours, a month after it says so. One that fights you may copy your show or spend on its own instead.',
            ],
          },
        ],
      },
      {
        heading: 'How they see you',
        body: [
          `The Competition panel (in Licenses) says how each rival regards you: it ignores you, watches you, or fights you. It follows your share of the listeners where you meet it: under ${Math.round(RIVALRY.watchShare * 100)}% it ignores you, and at ${Math.round(RIVALRY.fightShare * 100)}% or more it fights you. It moves slowly, a little each month, and it falls back more slowly than it rises.`,
          `A rival ignores you in the first years, whatever your share: not before ${RIVALRY.fromYear.easy} on easy, ${RIVALRY.fromYear.normal} on normal and ${RIVALRY.fromYear.hard} on hard, and not until you lead a market for the first time. Until then the panel says so. Penny sends an e-mail when a rival starts to watch you, and when it starts to fight you.`,
          `A rival that watches you picks the show of yours that draws most where you meet it. On the 1st of February, May, August and November it plans to move its own best show into that slot, and says so at once: a headline, an e-mail from Penny, and a note on that slot on your Schedule screen. The swap happens a month later, at the start of the season. A rival makes one move a season, and two rivals never take the same slot. You can move your show, or make it stronger before then.`,
          `[[epb]] does it too, but with a public duty: it moves only ${list((PERSONALITIES.highbrow.counters ?? []).map((id) => getGenre(id).name.toLowerCase()))}.`,
          `A rival that fights you has two more answers, and they cost it money. It can **copy** you: a new show in your genre, in your slot, which it pays ${euro(RIVALRY.copyCost)} for in 1970 money. Or it can **spend** on its own show in that slot for a season, ${euro(RIVALRY.spendCost)} a season, which makes the show ${percent(RIVALRY.spendLift - 1)} better, up to the best a rival's show can be. Each says so a month ahead, like a move. A rival tries its answers in the order of its kind and takes the first that works: a news company spends and then moves, a cheap entertainment company copies and then moves, a youth company copies, then spends, then moves. [[epb]] never copies, and spends only on a show of its public duty. A rival that only watches you just moves. Both prices rise with the years, a rival pays only if it keeps half its start money, and it only copies a show you make yourself.`,
          'A spend lasts a season, so a rival that spends answers every other season. A rival that fights you also buys none of your shows ([[deals]]).',
        ],
      },
      {
        heading: 'Money and value',
        body: [
          `Each rival has money, and the panel puts it in three words: short of money (under ${RIVALRY.shortBelow} times what it started with), comfortable, and flush (${RIVALRY.flushFrom} times or more). A rival earns it from the ads on its own channels, so a rival that loses listeners earns less. It stops growing at ${RIVALRY.ceilingTimesStart} times its start money. [[epb]] lives on public money: its income does not follow its ratings.`,
          'The panel also shows what a rival is worth: its money, its licenses and a few months of its revenue. [[epb]] is not for sale.',
          'A rival pays for its licenses, its sports rights and the radio regions it expands into out of that money. A rival that cannot pay to renew a license gives it up, but never a channel’s last region; the license can then be bought at the list price. [[epb]] is always renewed.',
        ],
      },
      {
        heading: 'Buying a rival’s licence',
        body: [
          `From level ${UNLOCKS.takeovers.level} (${UNLOCKS.takeovers.name}) you can buy a rival channel’s licence in one region. Each region in the Competition panel has a Buy link with its price. The price is the licence’s list price plus ${TAKEOVER.revenueMonths} months of what the channel earns in that region, times ${TAKEOVER.worth} (a licence earns far more in your hands than the rival’s figures show), times a premium: ${TAKEOVER.premium.base} at least, up to ${TAKEOVER.premium.base + TAKEOVER.premium.rivalry + TAKEOVER.premium.purse} for a rival that fights you and is flush. The more a rival minds you and the more money it has, the more it asks. The rival is paid the price, so it has more to spend on you afterwards.`,
          `The licence goes to one of your channels of the same medium, with its renewal date. The channel starts there with ${percent(TAKEOVER.reputation)} of the rival’s reputation in that region, if that is more than it would start with, and reaches ${percent(TAKEOVER.listeners)} of the people at first (a new radio licence starts at ${percent(LICENSE_RAMP.start)}; [[licenses]]). A radio licence still makes the next one dearer and raises your radio fees. The company’s value counts the list price, not the premium.`,
          '[[epb]] is not for sale, and a channel’s last region is not for sale on its own. A licence that is up for renewal is not for sale until the round is over. A TV licence, or a rival’s TV channel, counts against the same limit as any other TV licence: a second TV channel needs level 7 and a third level 12. A region you were barred from stays closed.',
        ],
      },
      {
        heading: 'Buying a whole rival',
        body: [
          `From level ${UNLOCKS.wholeTakeover.level} (${UNLOCKS.wholeTakeover.name}) you can buy a private rival outright: the Competition panel shows a Buy outright link beside its name. The price is its money plus what each of its regions is worth (worked out as for a single licence above), times the same premium plus ${WHOLE_TAKEOVER.extraPremium}. That is more than its regions would cost one at a time. Its money comes to you.`,
          `You choose which of its channels to keep. A kept channel becomes one of yours, with its licences (the renewal dates stay), its reputation and its shows; you can run up to ${MAX_PLAYER_CHANNELS} channels in all. A channel you close gives its licences back, free for anyone to buy. The shows of a kept channel come with their hosts but with no studio or crew: give them some before they air properly. Your radio fees rise with every radio licence you take on, so the card shows what a kept channel earns and what it costs a year.`,
          'Every host of the rival joins your staff, with their fame, at the going rate for their skill. There is no signing fee and no waiting period. The rival leaves the game, with a headline and a letter from Uncle Tabby. Its offers, the shows you sold to it and its sports rights are settled the same day.',
          '[[epb]] is not for sale. A rival with a licence in a renewal round cannot be bought until the round is over.',
        ],
      },
    ],
    seeAlso: ['epb', 'ratings', 'poaching', 'auctions', 'awards', 'licenses'],
  },

  poaching: {
    title: 'Poaching hosts and managers',
    category: 'world',
    summary: 'Rivals want your famous hosts and your best managers, and you can take their hosts.',
    sections: [
      {
        heading: 'They come for yours',
        body: [
          `Once a host’s fame is ${POACH.minFame} or more, a rival may make them an offer: a salary well above what they earn. You have ${POACH.answerDays} days to match it, in the Staff window. Matching means paying that salary from then on. If you don’t, or let them go, the host signs with the rival and works out ${POACH.noticeDays} days of notice: they present their shows as before, which gives you that long to hire someone in their place; a recruiter finds you one ([[staff]]). Then they leave, their shows are without a host, and the rival’s show gets better.`,
          `Rivals try less often with a company that has [[prestige]]: up to ${percent(PRESTIGE.poachCut)} less, from ${PRESTIGE.full} prestige.`,
        ],
      },
      {
        heading: 'When a rival watches you',
        body: [
          `A rival that watches you ([[rivals]]) goes after the host who hurts it most: the one whose shows take the most of its listeners where you meet it. It offers the top of the usual premium and pays the host a signing fee of ${POACH.rivalFeeMonths} months of that salary out of its own money, so a rival that is short of money makes no such offer. It tries up to twice as often, the more closely it watches you. You match the salary only; the fee is the rival’s cost.`,
          `A host whose offer you matched is left alone by every rival for ${POACH.restDays} days. And a rival host with fame ${POACH.starFame} or more stays on the air when the rival replaces their show at the start of a season.`,
          `A rival that fights you also goes after the best-known host in your hiring pool (fame ${POACH.poolFame} or more), once a month at most. The host stays in the pool, asking ${POACH.poolRaise} times their salary, and signs with the rival on the ${POACH.poolDay}th if you haven’t hired them. The pool shows who has an offer. Hire them first and you pay the higher salary, and the rival gets nothing.`,
        ],
      },
      {
        heading: 'They come for your managers',
        body: [
          `Once a month a rival may also make an offer to a channel manager or the head of a department whose skill is above ${POACH.managerSkill} (since 0.24.0). The offer, the ${POACH.answerDays} days to match it, the ${POACH.noticeDays} days of notice and the ${POACH.restDays} days of rest after you matched are as for a host, and so is the chance, which prestige cuts. One offer is open at a time, for a host or a manager. When they go, the rival gains no show from it. A channel manager’s channels are off the air until you hire another; the mail names them. Talent managers are left alone.`,
        ],
      },
      {
        heading: 'You go for theirs',
        body: [
          `The Rival hosts tab under Hosts in the Staff window lists the most famous hosts on rival channels. Signing one costs ${POACH.signingMonths} months of their salary at once, and the salary itself is ${percent(POACH.salaryPremium - 1)} above the going rate. The show they leave gets worse. You can sign one host every ${POACH.cooldownDays} days.`,
          { tip: 'A famous host is worth it on a show with a big audience, where fame multiplies a lot of listeners. On a late-night show it is money burned.' },
        ],
      },
      {
        heading: 'Contracts at rivals',
        body: [
          `Every rival host has a contract of their own, and the list shows how many shows are left on it and the day it ends. The rival renews it again and again. You can **sign now** for the full fee: the host joins at once, but if ${HOST_CONTRACTS.noticeDays} shows or more are left, the rival sues you in ${percent(LEGAL.contract.rivalSueChance)} of cases ([[lawsuits]]). Or you can **wait**: you pay ${percent(POACH.waitFeeShare)} of the signing fee at once, the pay is fixed that day, and the host joins you the day their contract ends, with no claim. An agreement cannot be called off, and it counts as a signing for the ${POACH.cooldownDays} days between them.`,
          'A host you agreed to sign keeps presenting for the rival until then. The agreement holds through a change of season, and when you take the rival over the host comes with the rest, at the pay you agreed.',
        ],
      },
    ],
    seeAlso: ['hosts', 'rivals', 'staff', 'awards'],
  },

  awards: {
    title: 'Media Times Awards',
    category: 'world',
    summary: 'Every few years the newspaper hands out its awards for the best shows and hosts.',
    facts: [
      ['Held', `every ${AWARDS.everyYears} years from ${AWARDS.firstYear}`],
      ['Nominations', `1 ${MONTH_NAMES[AWARDS.nominationMonth - 1]}`],
      ['The night', `1 ${MONTH_NAMES[AWARDS.nightMonth - 1]}`],
    ],
    sections: [
      {
        body: [
          `Every ${AWARDS.everyYears} years, from ${AWARDS.firstYear}, the radio and TV business of Etheria hands out four awards: best radio show, best TV show, best radio host and best TV host. The nominations come out on 1 ${MONTH_NAMES[AWARDS.nominationMonth - 1]}, ${AWARDS.nominees} for each award, and the winners are named on 1 ${MONTH_NAMES[AWARDS.nightMonth - 1]}. Your shows are in the running with those of the [[rivals]]. The Milestones window lists the nominees and every night so far.`,
        ],
      },
      {
        heading: 'The night',
        body: [
          'On 1 November of an awards year the game pauses and the night is shown on a stage. Lotta Glitter and Sonny Sparkle present it: they name each award, read out the nominees and open the envelope. Press “Go on” to move faster, or “Skip to the results” for the list of winners. The result is the same either way, and it is always in the Milestones window.',
          'To go straight to the list of winners every time, turn off “Watch the awards night” under Settings.',
        ],
      },
      {
        heading: 'Who is nominated',
        body: [
          {
            list: [
              'Only shows a station makes itself: licensed films, series and the like are not in the running ([[content-market]]).',
              `A show is judged by its audience over the weeks of the ratings on file, weeks it was not on counting as none, and by its quality: with the same audience, a perfect show scores ${(AWARDS.qualityBase + 1) / AWARDS.qualityBase} times as much as a poor one.`,
              'A host is judged by their best show, and by their fame ([[hosts]]). A show its writers lead has no host: it is in the running for the show award only.',
            ],
          },
          `On the night the jury has its own taste: each nominee’s score goes up or down by up to ${percent(AWARDS.luck)}. The best one usually wins, not always.`,
        ],
      },
      {
        heading: 'What it brings',
        body: [
          {
            table: {
              head: ['', 'Prestige', 'Host fame'],
              rows: [
                ['Nomination', `+${AWARDS.prestige.nomination}`, `+${AWARDS.fame.nomination}`],
                ['Win', `+${AWARDS.prestige.win} more`, `+${AWARDS.fame.win} more`],
              ],
            },
          },
          `A win also lifts the channel’s [[reputation]] by ${Math.round(AWARDS.reputation * 100)} in every region it is in, and the [[morale]] of whoever made the show by ${AWARDS.morale}. One of the milestones is for a first win ([[milestones]]); the [[prestige]] counts toward another.`,
        ],
      },
      {
        heading: 'A winner wants more',
        body: [
          `A host who wins is more famous, and fame makes a host dearer. If the going rate at their new fame is more than they earn, they ask for it in the Staff window. Pay it, or say no: then they stay on their salary, and their morale drops by ${AWARDS.refusedMorale}. A request left for ${AWARDS.answerDays} days counts as a no.`,
          'A rival’s host who wins gains the same fame, and is the more dangerous for it in the slot against yours. Signing them gets dearer too ([[poaching]]).',
        ],
      },
    ],
    seeAlso: ['prestige', 'hosts', 'rivals', 'milestones'],
  },

  history: {
    title: 'World events',
    category: 'world',
    summary: 'World Cups, Olympics, elections and recessions.',
    sections: [
      {
        body: ['Some things happen to the whole country. Sport comes in fixed years, elections every few years and recessions when they come. The Media Times reports them, and the jingle for news plays when one begins.'],
      },
      {
        heading: 'Sport',
        body: [
          `The **World Cup** is held every ${SPORTS_EVENTS.worldCup.every} years from ${SPORTS_EVENTS.worldCup.firstYear}, for ${SPORTS_EVENTS.worldCup.days} days in June and July. The **Olympics** are every ${SPORTS_EVENTS.olympics.every} years from ${SPORTS_EVENTS.olympics.firstYear}, for ${SPORTS_EVENTS.olympics.days} days from late July. While one is on, sports shows are ${percent(EVENTS.sportsAppeal - 1)} more appealing: on radio for everyone, on TV for whoever holds the rights ([[sports-rights]]).`,
        ],
      },
      {
        heading: 'Elections',
        body: [
          `There is a general election every ${ELECTIONS.every} years, the first on 1 ${MONTH_NAMES[ELECTIONS.month - 1]} ${ELECTIONS.firstYear}. It elects a president and a vice-president together. The campaign fills the month before polling day, and during it news shows are ${percent(EVENTS.electionNewsAppeal - 1)} more appealing.`,
          `A president serves ${ELECTIONS.terms} terms at most; after that the vice-president often runs in their place. Now and then the government falls before its term is over: the Media Times reports a **snap election** ${ELECTIONS.noticeMonths} months before polling day, and the ${ELECTIONS.every} years count from it.`,
          { asOf: (_day, game) => electionsAsOf(game) },
        ],
      },
      {
        heading: 'Recessions',
        body: [
          `In a recession advertisers pay ${percent(1 - EVENTS.recessionAdRate)} less for the whole year. Your costs stay the same. Nobody can say years ahead when the next one comes, but the economists see it a month before: the Media Times says so on the first of December.`,
          {
            asOf: (day) => {
              const year = day === null ? null : toCalendarDate(day).year;
              const past = RECESSIONS.filter((r) => year !== null && r.year <= year);
              return past.length > 0
                ? [{ table: { head: ['Year', 'Known as'], rows: past.map((r) => [String(r.year), r.name]) } }]
                : [`There has been no recession since ${toCalendarDate(0).year}.`];
            },
          },
          { tip: 'Keep some cash aside: a recession year is a bad one to be short of it in.' },
        ],
      },
    ],
    seeAlso: ['sports-rights', 'ratings', 'money', 'time', 'theme-weeks'],
  },
} satisfies Partial<Record<ArticleId, ArticleText>>;
