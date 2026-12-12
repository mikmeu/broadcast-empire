// Breaking news (0.20.0, #21): the stories the world can break. All are made up and none names a real person or
// country. A story with a year range is the news of its time and is told once per game; one without can come again,
// in another place. Serious stories are told plainly; light ones may be funny. A major story is bigger news than a minor
// one (see BREAKING in balance.ts). The headline may hold {place} (a neighbouring country), {kingdom} (a neighbour
// that has a king or queen), {landmark} and {name} (a famous person with a made-up name; see sim/breakingNews.ts).

import type { StoryGenre } from './genres';

export interface StorySpec {
  id: string;
  /** The first and last year it can break in; none for a story that fits any time. */
  from?: number;
  to?: number;
  major: boolean;
  /** Light stories may be funny; serious ones never are. */
  light: boolean;
  /** What the story is about (0.25.0, #620): journalists of its beat break it sooner. */
  genre: StoryGenre;
  headline: string;
}

/** The countries the west and south of Etheria border on (not in lore.md, which is Mike's). */
export const NEIGHBOURS: readonly string[] = ['Valvenia', 'Ohmark', 'Tuneland', 'Baudia'];

/** The neighbours that are monarchies, for a royal wedding. */
export const KINGDOMS: readonly string[] = ['the Kingdom of Valvenia', 'the Grand Duchy of Ohmark'];

/** The landmarks of the regions (lore.md), for a fire. */
export const LANDMARKS: readonly string[] = ['Reality Square', 'Nipkow Central Station', 'Transponder Technical University', 'the Mer Doché Hotel', 'the statue of the happy man in the Aeia fields'];

const s = (id: string, years: [number, number] | null, size: 'major' | 'minor', tone: 'serious' | 'light', genre: StoryGenre, headline: string): StorySpec => ({
  id,
  ...(years && { from: years[0], to: years[1] }),
  major: size === 'major',
  light: tone === 'light',
  genre,
  headline,
});

export const BREAKING_STORIES: readonly StorySpec[] = [
  // The 1970s
  s('antiWarProtest', [1970, 1975], 'minor', 'serious', 'politics', 'Thousands march against the war overseas: students and flower-wearers fill the squares.'),
  s('secretTapes', [1972, 1979], 'major', 'serious', 'politics', 'Secret tapes from the minister’s office are leaked: a political scandal reaches the top.'),
  s('firstSerialKiller', [1973, 1979], 'major', 'serious', 'crime', 'Police hunt a killer who has struck in three counties: people lock their doors at night.'),
  // The 1980s
  s('spaceShuttle', [1981, 1989], 'major', 'light', 'culture', 'A space plane lifts off and lands again: the first shuttle flight is a success.'),
  s('gameConsole', [1980, 1989], 'minor', 'light', 'entertainment', 'Pac-Muncher, a yellow circle that eats dots, sells out in every shop: the arcades are full.'),
  s('musicVideos', [1981, 1989], 'minor', 'light', 'entertainment', 'A channel plays nothing but music videos, all day long: parents are not sure.'),
  s('twistyCube', [1980, 1989], 'minor', 'light', 'entertainment', 'The Twisty Cube has the whole country twisting: millions are stuck on a toy with six colours.'),
  // The 1990s
  s('internetDebut', [1991, 1999], 'major', 'light', 'economy', 'The internet comes to the living room: a letter can now cross the world in a second.'),
  s('unionCollapse', [1990, 1993], 'major', 'serious', 'politics', 'The great eastern union breaks up: new countries appear on the map overnight.'),
  s('emissionsTreaty', [1992, 1999], 'minor', 'serious', 'politics', 'Nations sign a treaty to cut emissions: the first deal to slow the warming of the world.'),
  // The 2000s
  s('millenniumBug', [1999, 2000], 'major', 'light', 'economy', 'Will the clocks stop at midnight? The millennium bug has banks and airports checking their computers.'),
  s('spaceStation', [2000, 2002], 'minor', 'light', 'culture', 'The first crew moves into the space station: the home with the best view in the world.'),
  s('terrorAttack', [2001, 2009], 'major', 'serious', 'crime', 'Terrorist attacks shock the world: the news is on every screen and every radio.'),
  s('iPip', [2001, 2007], 'minor', 'light', 'entertainment', 'The iPip, a pocket player that holds a thousand songs, goes on sale: queues round the block.'),
  s('socialMedia', [2004, 2009], 'minor', 'light', 'culture', 'A new website lets friends share their lives online: social media has arrived.'),
  s('streamingFirst', [2005, 2009], 'minor', 'light', 'entertainment', 'Films and series on demand, over the internet: streaming is here.'),
  s('financialCrisis', [2007, 2009], 'major', 'serious', 'economy', 'Banks fail one after another: a financial crisis spreads around the world.'),
  s('medicalBreakthrough', [2000, 2009], 'major', 'serious', 'culture', 'Doctors announce a breakthrough: a new treatment holds back a deadly virus.'),
  s('plutoDemoted', [2006, 2006], 'minor', 'light', 'culture', 'Pluto is no longer a planet: astronomers vote it out, and schoolbooks must be redrawn.'),
  // The 2010s
  s('firstSmartphone', [2010, 2015], 'major', 'light', 'economy', 'A phone with no buttons and a touch screen goes on sale: the smartphone is here.'),
  s('hottestRecord', [2010, 2019], 'minor', 'serious', 'culture', 'The hottest and driest summer on record: rivers run low and farmers pray for rain.'),
  s('climateTeen', [2018, 2019], 'minor', 'serious', 'politics', 'A teenager’s school strike for the climate spreads to cities across the world.'),
  s('caveRescue', [2010, 2019], 'major', 'serious', 'crime', 'Twelve children and their coach are rescued from a flooded cave: the world held its breath.'),
  // The 2020s
  s('pandemic', [2020, 2029], 'major', 'serious', 'politics', 'A new virus spreads around the world: borders close, schools shut and people stay home.'),
  s('aiFounded', [2020, 2029], 'minor', 'light', 'economy', 'A machine that writes like a person: artificial intelligence goes to work.'),
  // At any time
  s('actorDies', null, 'major', 'serious', 'entertainment', 'The film world mourns {name}, the actor a whole generation grew up watching, who has died.'),
  s('singerDies', null, 'major', 'serious', 'entertainment', '{name}, the singer whose songs everyone knows, has died: radio stations play nothing else.'),
  s('spaceDiscovery', null, 'minor', 'light', 'culture', 'Astronomers find a new planet circling a star close to home: nobody has packed yet.'),
  s('independence', null, 'minor', 'serious', 'politics', 'A region of {place} declares its independence: there is dancing in the capital.'),
  s('assassinationAttempt', null, 'major', 'serious', 'crime', 'An attempt on the life of a leader in {place} has failed: the country is shaken.'),
  s('outbreak', null, 'minor', 'serious', 'crime', 'An outbreak of fever in {place}: doctors tell people to wash their hands.'),
  s('earthquake', null, 'major', 'serious', 'crime', 'An earthquake in {place} brings buildings down: rescuers search the ruins.'),
  s('tornado', null, 'minor', 'serious', 'crime', 'A tornado cuts through the fields of the east: roofs fly and barns are gone.'),
  s('volcano', null, 'major', 'serious', 'crime', 'A volcano in {place} erupts: ash closes the airports.'),
  s('royalWedding', null, 'minor', 'light', 'entertainment', 'A royal wedding in {kingdom}: crowds line the streets for the bride and groom.'),
  s('landmarkFire', null, 'major', 'serious', 'crime', '{landmark} is on fire: firefighters fight the flames through the night.'),
  s('mineCollapse', null, 'major', 'serious', 'crime', 'A mine in the Amplify Hills has collapsed: rescuers dig for the miners.'),
  s('floods', null, 'minor', 'serious', 'crime', 'Heavy rain floods the coast: the roads are shut and the bay is brown.'),
  s('snowInJuly', null, 'minor', 'light', 'culture', 'Snow in the Meucci Desert: camels are said to be furious.'),
  s('eclipse', null, 'minor', 'light', 'culture', 'The sun goes dark at noon: an eclipse crosses the country, and the birds go to bed.'),
  s('comet', null, 'minor', 'light', 'culture', 'A comet lights up the night sky: if you see it, you will not see it again for a lifetime.'),
  s('cowMayor', null, 'minor', 'light', 'politics', 'A village elects a cow as mayor: the cow has not yet made a statement.'),
  s('giantPumpkin', null, 'minor', 'light', 'culture', 'A farmer in the Aerial Fields grows the largest pumpkin on record: it is bigger than his car.'),
  s('catOnMast', null, 'minor', 'light', 'entertainment', 'A cat has been stuck on a transmitter mast for three days: the whole country is watching.'),
  s('treasureInLake', null, 'minor', 'light', 'culture', 'Divers find a chest of old coins in Byte Lake: the lake says it was never told.'),
  s('lostPainting', null, 'minor', 'light', 'culture', 'A lost painting is found in an attic: the family used it to cover a hole in the wall.'),
  s('footballTransfer', null, 'minor', 'light', 'sports', 'A famous striker moves to a rival club for a record sum: the fans are split, and so is his shirt.'),
  s('worldRecord', null, 'minor', 'light', 'sports', 'A baker in Newcast bakes the longest loaf in the world: it needed three ovens and a train.'),
  s('strikeBakers', null, 'minor', 'serious', 'economy', 'The bakers go on strike: there is no bread in the shops of the capital this morning.'),
  s('newSpecies', null, 'minor', 'light', 'culture', 'A new kind of frog is found in Buch Wildlife Park: it is the size of a coin and very loud.'),
  s('storm', null, 'major', 'serious', 'crime', 'A great storm sweeps the north coast: ferries are stopped and trees are down.'),
  s('oldestWoman', null, 'minor', 'light', 'entertainment', 'The oldest person in Etheria turns 110: her secret is a daily spoonful of Aeia.'),
  s('bridgeOpens', null, 'minor', 'light', 'economy', 'The longest bridge in the country opens: the first car across was the mayor’s, and it broke down.'),
  s('trainStuck', null, 'minor', 'serious', 'crime', 'A train is stuck in the snow near the Amplify Hills: a thousand passengers wait for help.'),
  s('bankRobbery', null, 'minor', 'serious', 'crime', 'Armed robbers hit a bank in the city: the police have closed the centre.'),
  s('lostPenguin', null, 'minor', 'light', 'entertainment', 'A penguin is found on the beach at Skywave: nobody knows where it came from, or why it is wearing a scarf.'),
];

/** The breaking stories that go with the elections and the sports events of the calendar (sim/events.ts). */
export const ELECTION_STORIES = {
  fall: 'The government of {president} falls: a snap election is called.',
  pollingDay: 'Polling day: the country votes, and the first count is in.',
};

/** One drama in each World Cup and Olympics. */
export const SPORTS_DRAMAS = {
  worldCup: 'A goal in the last minute decides a World Cup match: the whole country is on its feet.',
  olympics: 'A world record falls at the Olympics: the stadium is on its feet.',
} as const;
