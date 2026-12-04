// Milestones (prompt.md section 2): there is no win condition, so these mark
// progress. What it takes to reach each one is checked in sim/milestones.ts;
// the thresholds are in MILESTONES in balance.ts.

export type MilestoneId =
  | 'onAir'
  | 'firstMonth'
  | 'firstProfit'
  | 'firstSponsor'
  | 'regionNumberOne'
  | 'radioLeader'
  | 'everyRegion'
  | 'twoRegions'
  | 'nationwide'
  | 'bigAudience'
  | 'tvLicense'
  | 'firstTv'
  | 'tvLeader'
  | 'fullNetwork'
  | 'householdName'
  | 'headhunter'
  | 'firstEvent'
  | 'prestigious'
  | 'awardWinner'
  | 'happyOffice'
  | 'aheadOfItsTime'
  | 'fullTechTree'
  | 'eventBroadcaster'
  | 'firstDividend'
  | 'dividendsSmall'
  | 'dividendsMedium'
  | 'dividendsLarge'
  | 'year1980'
  | 'year1990'
  | 'year2000'
  | 'year2010'
  | 'year2020'
  | 'year2030'
  // Added in 0.24.0 (#520)
  | 'tvMillion'
  | 'audience2m'
  | 'audience3m'
  | 'transmitterTier3'
  | 'trafficHelicopter'
  | 'firstCampaign'
  | 'outdoorCampaign'
  | 'viralCampaign'
  | 'popUpCampaign'
  | 'guerrillaCampaign'
  | 'everyMedium'
  | 'themeWeek'
  | 'events5'
  | 'events10'
  | 'events25'
  | 'perfectReview'
  | 'merch1k'
  | 'merch5k'
  | 'merch25k'
  | 'merch150k'
  | 'merch500k'
  | 'merch2m'
  | 'firstMedior'
  | 'firstSenior'
  | 'fiveMediors'
  | 'fiveSeniors'
  | 'staff25'
  | 'staff50'
  | 'allManagers'
  | 'longContract'
  | 'allLongContracts'
  | 'morale70'
  | 'morale80'
  | 'psychologist'
  | 'lawsuit1'
  | 'lawsuit5'
  | 'lawsuit25'
  | 'suedRival'
  | 'value5m'
  | 'value10m'
  | 'value25m'
  | 'value50m'
  | 'value100m';

/** The tabs of the Milestones window; the awards have a tab of their own. */
export type MilestoneCategory = 'audience' | 'money' | 'people' | 'events' | 'years';

export const MILESTONE_CATEGORIES: readonly { id: MilestoneCategory; name: string }[] = [
  { id: 'audience', name: 'Audience' },
  { id: 'money', name: 'Money' },
  { id: 'people', name: 'People' },
  { id: 'events', name: 'Events & marketing' },
  { id: 'years', name: 'Through the years' },
];

export interface Milestone {
  id: MilestoneId;
  category: MilestoneCategory;
  name: string;
  /** What the player has to do, shown before and after it is reached. */
  description: string;
  /** Uncle Tabby's thanks in the e-mail for it, in the first person. */
  thanks: string;
  /** The company XP it gives (0.20.0). Money comes from the levels the XP adds up to: see config/levels.ts. */
  xp: number;
}

/** In the order they are listed on the Milestones screen. */
export const MILESTONE_LIST: readonly Milestone[] = [
  { id: 'onAir', category: 'audience', name: 'On the air', description: 'Broadcast your first day.', thanks: 'You are on the air. I told your aunt you would be, and she did not believe me. Thank you for proving me right.', xp: 5 },
  { id: 'firstMonth', category: 'years', name: 'One month on the air', description: 'Keep broadcasting for a month.', thanks: 'A month already, and still going. Most people give up before the first invoice. Thank you for sticking with it.', xp: 10 },
  { id: 'firstProfit', category: 'money', name: 'First profitable month', description: 'End a month with more coming in than the company costs to run.', thanks: 'A month in the black. I framed the figures, and your aunt has seen them. Thank you for making an old man proud.', xp: 15 },
  { id: 'firstSponsor', category: 'money', name: 'A word from our sponsor', description: 'Sign your first sponsor contract.', thanks: 'Someone is paying you to be heard. That is how this business starts. Thank you, and mind the small print.', xp: 10 },
  { id: 'regionNumberOne', category: 'audience', name: '#1 radio channel in a region', description: 'Have the most-listened radio channel in any region.', thanks: 'The best-loved channel in a region, and it is yours. The whole family has been listening. Thank you.', xp: 25 },
  { id: 'radioLeader', category: 'audience', name: 'Radio market leader', description: 'Have more radio listeners than any rival company.', thanks: 'No rival has more listeners than you. I had to sit down when I read it. Thank you for the best news of my year.', xp: 50 },
  { id: 'everyRegion', category: 'audience', name: 'Market leader in all regions', description: 'Be the biggest radio company in every region at once.', thanks: 'Every region listens to you first. I never dared hope for it. Thank you, truly.', xp: 250 },
  { id: 'twoRegions', category: 'audience', name: 'On the air in two regions', description: 'Broadcast in a second region.', thanks: 'A second region, and the signal reaches further than my garden shed. Thank you for thinking bigger.', xp: 25 },
  { id: 'nationwide', category: 'audience', name: 'All of Etheria', description: 'Have one channel on the air in all five regions.', thanks: 'All of Etheria can hear you. I drove around the country with the radio on to check. Thank you.', xp: 150 },
  { id: 'bigAudience', category: 'audience', name: 'A million listeners', description: 'Reach a million radio listeners.', thanks: 'A million people are listening. I have counted the zeros twice. Thank you for making them listen.', xp: 75 },
  { id: 'tvLicense', category: 'audience', name: 'A television license', description: 'Buy your first TV license.', thanks: 'A television license in your name. In my day we only dreamed of pictures. Thank you for taking the plunge.', xp: 50 },
  { id: 'firstTv', category: 'audience', name: 'First TV channel', description: 'Put a TV channel on the air.', thanks: 'Your first picture is on the screen, and I watched it twice. Thank you for a proud evening.', xp: 50 },
  { id: 'tvLeader', category: 'audience', name: 'TV market leader', description: 'Have more TV viewers than any rival company.', thanks: 'More viewers than any rival, and I saw it with my own eyes. Thank you.', xp: 150 },
  { id: 'fullNetwork', category: 'audience', name: 'Full network', description: 'Run as many channels as you are allowed, all on the air.', thanks: 'Every channel you are allowed, all on the air. That is a network, not a hobby. Thank you for the honour.', xp: 250 },
  { id: 'householdName', category: 'people', name: 'A household name', description: 'Have a host everybody knows.', thanks: 'Your host is a name everybody knows. Even the milkman talked about them this morning. Thank you.', xp: 25 },
  { id: 'headhunter', category: 'people', name: 'Headhunter', description: 'Sign a host away from a rival.', thanks: 'You took a host from a rival. Bold, and a little cheeky, and I loved it. Thank you.', xp: 10 },
  { id: 'firstEvent', category: 'events', name: 'The show must go on', description: 'Stage a concert, gala or other event of your own.', thanks: 'Your own show, with an audience and everything. I bought a ticket anyway. Thank you for a lovely night.', xp: 15 },
  { id: 'prestigious', category: 'events', name: 'Talk of the town', description: 'Earn 100 prestige from your events and awards.', thanks: 'People are talking about you in town. I did not even have to start the rumour. Thank you.', xp: 50 },
  { id: 'awardWinner', category: 'events', name: 'And the winner is…', description: 'Win a radio or TV award.', thanks: 'You won an award! It is on my mantelpiece in my mind. Thank you for making me so proud.', xp: 50 },
  { id: 'happyOffice', category: 'people', name: 'A great place to work', description: 'Keep a sizeable staff in high spirits.', thanks: 'A happy office is worth more than a full one. I can tell that you look after your people. Thank you.', xp: 25 },
  { id: 'aheadOfItsTime', category: 'years', name: 'Ahead of its time', description: 'Research a technology before its year.', thanks: 'You researched it before its time. The world will catch up with you. Thank you for leading the way.', xp: 25 },
  { id: 'fullTechTree', category: 'years', name: 'Nothing left to invent', description: 'Research every technology.', thanks: 'Nothing left to invent, you say. I would not have believed it of a man who still uses a pencil. Thank you.', xp: 250 },
  { id: 'eventBroadcaster', category: 'events', name: 'The whole country is watching', description: 'Hold the TV rights when a World Cup or the Olympics begins.', thanks: 'The whole country is watching your channel. Mind the cameras, I am waving. Thank you.', xp: 100 },
  { id: 'firstDividend', category: 'money', name: 'First dividend', description: 'Pay the owners their first dividend.', thanks: 'Your first dividend has reached the family. Thank you. Your aunt has already planned a holiday.', xp: 25 },
  { id: 'dividendsSmall', category: 'money', name: 'A good investment', description: 'Pay the owners €1 million in dividends.', thanks: 'A million to the owners. The family is grateful, and so am I. Thank you for a good investment.', xp: 50 },
  { id: 'dividendsMedium', category: 'money', name: 'Money machine', description: 'Pay the owners €10 million in dividends.', thanks: 'Ten million paid out. You are a money machine, and I mean it kindly. Thank you.', xp: 100 },
  { id: 'dividendsLarge', category: 'money', name: 'Broadcast empire', description: 'Pay the owners €100 million in dividends.', thanks: 'A hundred million. A broadcast empire, as I always said. Thank you from all of us.', xp: 200 },
  { id: 'year1980', category: 'years', name: 'Ten years on the air', description: 'Still be broadcasting on 1 January 1980.', thanks: 'Ten years on the air. Many have come and gone, and you are still here. Thank you.', xp: 100 },
  { id: 'year1990', category: 'years', name: 'Twenty years on the air', description: 'Still be broadcasting on 1 January 1990.', thanks: 'Twenty years on the air. I have grown old listening, and I would not change a day. Thank you.', xp: 150 },
  { id: 'year2000', category: 'years', name: 'Into the new millennium', description: 'Still be broadcasting on 1 January 2000.', thanks: 'A new millennium, and you are still on the air. Thank you for carrying us through.', xp: 200 },
  { id: 'year2010', category: 'years', name: 'Forty years on the air', description: 'Still be broadcasting on 1 January 2010.', thanks: 'Forty years on the air. I am too old to keep count, so thank you for keeping it for me.', xp: 250 },
  { id: 'year2020', category: 'years', name: 'Half a century', description: 'Still be broadcasting on 1 January 2020.', thanks: 'Half a century of broadcasting. I raise my teacup to you. Thank you.', xp: 250 },
  { id: 'year2030', category: 'years', name: 'Sixty years of broadcasting', description: 'Still be broadcasting on 1 January 2030.', thanks: 'Sixty years of broadcasting. I could not be prouder, and I have run out of ways to say it. Thank you.', xp: 250 },
  // Added in 0.24.0 (#520). The first of a series gives little, the last a lot.
  { id: 'tvMillion', category: 'audience', name: 'A million viewers', description: 'Reach a million TV viewers.', thanks: 'A million people in front of the screen. I tried to count them and fell asleep at four hundred thousand. Thank you.', xp: 75 },
  { id: 'audience2m', category: 'audience', name: 'Two million in all', description: 'Reach two million listeners and viewers together.', thanks: 'Two million listeners and viewers. That is more than the whole town where I was born, twice over. Thank you.', xp: 100 },
  { id: 'audience3m', category: 'audience', name: 'Three million in all', description: 'Reach three million listeners and viewers together.', thanks: 'Three million. I rang your aunt at once, and she said she had always known. Thank you.', xp: 150 },
  { id: 'transmitterTier3', category: 'audience', name: 'The strongest signal', description: 'Build a transmitter of the third step.', thanks: 'The strongest transmitter there is. They can hear you from the next valley, and I am told the cows are listening too. Thank you.', xp: 50 },
  { id: 'trafficHelicopter', category: 'audience', name: 'Eye in the sky', description: 'Buy a traffic helicopter.', thanks: 'A helicopter with our name on it. I asked for a ride, and was told to wait for the weather. Thank you.', xp: 25 },
  { id: 'firstCampaign', category: 'events', name: 'Spread the word', description: 'Start your first marketing campaign.', thanks: 'Your first campaign is out. I saw the advert and told the whole bus. Thank you.', xp: 10 },
  { id: 'outdoorCampaign', category: 'events', name: 'Out on the street', description: 'Run a campaign on billboards or bus shelters.', thanks: 'Your face on a billboard, or near enough. People stopped to read it, and I stopped with them. Thank you.', xp: 15 },
  { id: 'viralCampaign', category: 'events', name: 'Gone viral', description: 'Run a viral campaign.', thanks: 'Something of yours is going round the Internet. I have no idea how, and I am delighted. Thank you.', xp: 25 },
  { id: 'popUpCampaign', category: 'events', name: 'Pop-up store', description: 'Run a campaign with a pop-up store.', thanks: 'A shop that appears in the street and sells your things. Magic, I call it. Thank you.', xp: 25 },
  { id: 'guerrillaCampaign', category: 'events', name: 'Guerrilla marketing', description: 'Run a guerrilla campaign.', thanks: 'Your people were out in the streets before breakfast and nobody knows how. Thank you, and mind the police.', xp: 25 },
  { id: 'everyMedium', category: 'events', name: 'Every medium', description: 'Run a campaign in every medium at least once.', thanks: 'Every kind of campaign there is, and you have tried them all. Even I could not escape your adverts. Thank you.', xp: 100 },
  { id: 'themeWeek', category: 'events', name: 'A week to remember', description: 'Book a theme week on a radio channel.', thanks: 'A whole week of one theme. Your aunt listened every day and now knows more about it than I do. Thank you.', xp: 10 },
  { id: 'events5', category: 'events', name: 'Five events', description: 'Hold five events of your own.', thanks: 'Five events, and the doorman knows me by name now. Thank you for the free tickets.', xp: 25 },
  { id: 'events10', category: 'events', name: 'Ten events', description: 'Hold ten events of your own.', thanks: 'Ten events. I have worn out a good pair of shoes at your parties. Thank you.', xp: 50 },
  { id: 'events25', category: 'events', name: 'Twenty-five events', description: 'Hold 25 events of your own.', thanks: 'Twenty-five events. You are the talk of the town, and the caterers send you Christmas cards. Thank you.', xp: 100 },
  { id: 'perfectReview', category: 'events', name: 'A perfect review', description: 'Hold an event in your own hall that gets the best review, with all the bars, food stalls and toilets its audience needs.', thanks: 'Not one complaint, not even about the toilets. I cut the review out and put it in my wallet. Thank you.', xp: 50 },
  { id: 'merch1k', category: 'money', name: 'A thousand sold', description: 'Sell 1,000 items of merchandise.', thanks: 'A thousand mugs, tapes and shirts have gone home with someone. Mine is on the shelf. Thank you.', xp: 10 },
  { id: 'merch5k', category: 'money', name: 'Five thousand sold', description: 'Sell 5,000 items of merchandise.', thanks: 'Five thousand items sold. There is a little of you in five thousand homes. Thank you.', xp: 20 },
  { id: 'merch25k', category: 'money', name: 'Twenty-five thousand sold', description: 'Sell 25,000 items of merchandise.', thanks: 'Twenty-five thousand, and the post room has not had a quiet day since. Thank you.', xp: 40 },
  { id: 'merch150k', category: 'money', name: 'A hundred and fifty thousand sold', description: 'Sell 150,000 items of merchandise.', thanks: 'A hundred and fifty thousand items. If they were stacked, I would need a ladder. Thank you.', xp: 75 },
  { id: 'merch500k', category: 'money', name: 'Half a million sold', description: 'Sell 500,000 items of merchandise.', thanks: 'Half a million items out of your shop. People wear your name on their chests. Thank you.', xp: 125 },
  { id: 'merch2m', category: 'money', name: 'Two million sold', description: 'Sell two million items of merchandise.', thanks: 'Two million items. The gift shop alone could run a small country. Thank you.', xp: 200 },
  { id: 'firstMedior', category: 'people', name: 'A step up', description: 'Promote someone to medior, or hire one.', thanks: 'One of your people has grown into a medior. A good boss grows people. Thank you.', xp: 10 },
  { id: 'firstSenior', category: 'people', name: 'A senior member of staff', description: 'Promote someone to senior, or hire one.', thanks: 'A real senior, with the grey hairs to match. Thank you for keeping them.', xp: 20 },
  { id: 'fiveMediors', category: 'people', name: 'Five mediors', description: 'Have five mediors on your staff.', thanks: 'Five mediors, the backbone of any company. Thank you for the good work.', xp: 25 },
  { id: 'fiveSeniors', category: 'people', name: 'Five seniors', description: 'Have five seniors on your staff.', thanks: 'Five seniors. When they talk in the canteen, I listen. Thank you.', xp: 50 },
  { id: 'staff25', category: 'people', name: 'A seasoned crew', description: 'Have 25 mediors or seniors on your staff.', thanks: 'Twenty-five people who know what they are doing. I can hardly tell them apart from the owners. Thank you.', xp: 75 },
  { id: 'staff50', category: 'people', name: 'A company of experts', description: 'Have 50 mediors or seniors on your staff.', thanks: 'Fifty people with years behind them. That is a company, and it is a good one. Thank you.', xp: 150 },
  { id: 'allManagers', category: 'people', name: 'The full management', description: 'Have had a head of each department: production, sales, marketing, research and HR.', thanks: 'A head for every department. I have never had so many people to blame. Thank you.', xp: 75 },
  { id: 'longContract', category: 'people', name: 'In it for the long run', description: 'Sign a host to the longest contract: 500 shows.', thanks: 'A host signed for a year and a half. They must like you. Thank you.', xp: 15 },
  { id: 'allLongContracts', category: 'people', name: 'Everyone stays', description: 'Have at least three hosts, all on the longest contract.', thanks: 'Every host of yours is signed for the long run. The rivals can whistle. Thank you.', xp: 50 },
  { id: 'morale70', category: 'people', name: 'Good spirits', description: 'Keep ten or more staff at an average morale of 70.', thanks: 'People whistle in your corridors. I heard it myself. Thank you.', xp: 25 },
  { id: 'morale80', category: 'people', name: 'High spirits', description: 'Keep 20 or more staff at an average morale of 80.', thanks: 'Twenty people and an average of eighty. The canteen smells of cake. Thank you.', xp: 50 },
  { id: 'psychologist', category: 'people', name: 'Someone to talk to', description: 'Have your psychologist coach a host.', thanks: 'Your psychologist has helped a host. Even I feel a bit better for it. Thank you.', xp: 15 },
  { id: 'lawsuit1', category: 'money', name: 'Settled out of court', description: 'Settle your first lawsuit.', thanks: 'A case settled and no judge needed. Cheaper than a trial, and quieter. Thank you.', xp: 15 },
  { id: 'lawsuit5', category: 'money', name: 'Five cases settled', description: 'Settle five lawsuits.', thanks: 'Five cases settled. The lawyers know the way to your office by heart. Thank you.', xp: 30 },
  { id: 'lawsuit25', category: 'money', name: 'Twenty-five cases settled', description: 'Settle 25 lawsuits.', thanks: 'Twenty-five settlements. You could open a law firm. Thank you, and mind the bill.', xp: 75 },
  { id: 'suedRival', category: 'money', name: 'See you in court', description: 'Sue a rival company for the first time.', thanks: 'You took a rival to court. Bold, and I am glad it was not me. Thank you.', xp: 25 },
  { id: 'value5m', category: 'money', name: 'Worth five million', description: 'Have a company worth €5 million.', thanks: 'The company is worth five million. I had it valued twice, in case I was dreaming. Thank you.', xp: 50 },
  { id: 'value10m', category: 'money', name: 'Worth ten million', description: 'Have a company worth €10 million.', thanks: 'Ten million. The bank manager now stands up when I walk in. Thank you.', xp: 75 },
  { id: 'value25m', category: 'money', name: 'Worth twenty-five million', description: 'Have a company worth €25 million.', thanks: 'Twenty-five million. I have stopped telling people, because they stop talking to me. Thank you.', xp: 125 },
  { id: 'value50m', category: 'money', name: 'Worth fifty million', description: 'Have a company worth €50 million.', thanks: 'Fifty million. Your aunt wants to know if she can have a bigger chair. Thank you.', xp: 175 },
  { id: 'value100m', category: 'money', name: 'Worth a hundred million', description: 'Have a company worth €100 million.', thanks: 'A hundred million. I need a lie-down, and then I will thank you properly. Thank you.', xp: 250 },
];

export function getMilestone(id: MilestoneId): Milestone {
  const milestone = MILESTONE_LIST.find((m) => m.id === id);
  if (!milestone) throw new Error(`Unknown milestone ${id}`);
  return milestone;
}
