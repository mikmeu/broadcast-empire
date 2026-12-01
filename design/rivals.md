# Rivals that react

*A design, not built yet. All seven sections are written.*

Read against the code of 12 November 2026 (`33f8c3e`, save version 83).

**Decided (12 November 2026):**
- EPB lives on public money: its income does not follow its ratings, so it cannot be starved, and it is not for sale.
- A rival may lose a region by being poor, but never its last one.
- Parts 1 and 2 are built first. Whether the rivals are big enough is looked at once the Competition panel shows their size, money and rivalry.

## 1. The idea

Today a rival is a schedule. It swaps its weakest show every season, takes a radio license now and then, and makes a random offer to a random host. Nothing you do changes what it does, so from the mid game on the only thing left to beat is your own costs.

In this design a rival **watches you once you matter to it**, and answers in ways you can see coming:

- It **counter-programmes** your biggest show, and says so a month before the season starts.
- It **goes after the host who hurts it most**, not a random one.
- It **bids harder** for what you both want, as far as its money goes.

Three things keep this fair:

- **A rival has money, and every answer costs it some.** Its money comes from its own listeners. Take its listeners and it can afford less: fewer offers, lower bids, and in the end it cannot pay to renew a license. A rival you have beaten gets weaker, not stronger. That is also what makes it something you can buy (Takeovers, #3).
- **A rival ignores you until you lead a market.** Nothing here starts before you have been market leader in radio or TV for the first time, which is the point where the game runs out of opposition today. After that, how closely a rival watches you follows from how big you are where you meet it. A small company is left alone, and so is everyone in the first years.
- **Nothing is hidden and almost nothing is random.** Who a rival aims at is worked out, not drawn. Every move is announced with its reason, and each one has an answer.

## 2. What a rival gains

Three things are saved on a rival. Everything else is worked out from what is already there.

```ts
export interface Rival {
  id: Id;
  name: string;
  personality: Personality;
  channels: RivalChannel[];
  /** What it can spend on answering you, on auctions and on renewals. Never below 0. */
  money: number;
  /** How closely it watches you, 0 to 1. Under RIVALRY.watch it plays exactly as it did before. */
  rivalry: number;
  /** The change it has announced for next season, or the budget that runs this season. One at a time. */
  move?: RivalMove | null;
}

export interface RivalMove {
  kind: 'move' | 'copy' | 'spend';
  /** Its own channel and slot. */
  channelId: Id;
  slot: number;
  /** What it is aimed at, kept as text so the news reads the same after you change your schedule. */
  against: { channelId: Id; show: string };
  /** 'move': the slot its show comes from. 'copy': the genre it will make. */
  from?: number;
  genre?: GenreId;
  /** The season start it begins on. 'spend' runs until `until`, the next season start. */
  on: number;
  until?: number;
}
```

That is two numbers and one small object for each of four rivals, so the daily copy of the state does not notice it.

### Money

- **In:** every day a rival keeps `RIVALRY.margin` of the ad money its channels earned. That figure is already there: `simulateDay` works out every rival slot's `revenue` at the plain rate and throws it away. The rest of its income is taken to be its running costs, which the game does not play out. So a rival never goes bankrupt by accident. It only gets poor.
- **EPB is paid by the public:** instead of a share of its ad money it gets `RIVALRY.grant` a day for each person in the regions it broadcasts in, whatever its ratings. Take its listeners and it stays as rich as it was. The three commercial rivals are the ones you can wear down.
- **A ceiling:** it keeps at most `RIVALRY.chestMonths` of that income. What comes in above it is gone (paid out to its owners, as your dividend is). This bounds how hard a rich rival can ever hit back.
- **Out:** a license it wins or renews, the TV rights to an event, a signing fee for a host of yours, and the two counter-moves that cost money (section 3). A rival that cannot pay does not do the thing.
- **At the start** of a game each rival has about a year of what it keeps (`RIVALRY.startMoney`, a figure per personality).
- **Its backers pay for a launch.** The first license a rival wins in a medium (its TV launch) is not paid from its chest and not capped by it. Otherwise the small rivals, which earn very little (below), would never get to TV, and they do today.

### Value

`rivalValue(state, rival)` is worked out, never saved. It mirrors `companyValue` (`economy.ts`), so your company and theirs are measured alike:

> its money + its licenses at today's list price (`licensePrice`) + `LOAN.revenueMonths` of its ad revenue (from the last weekly report, which already lists rival channels)

### Staff

A rival's hosts are already in the save: the `hostName` and `hostFame` of each of its shows. `poachTargets` (`poaching.ts`) already turns one into a person you can hire, with a skill read off the show's quality and a salary from `salaryFor`. So staff needs no new state, only one function, `rivalHosts(rival)`, that lists them, and one rule so that they last:

- **A star stays.** Today a host vanishes when their show is replaced at a season start. From now on a host with `hostFame` of `RIVALRY.starFame` or more presents the new show in that slot. `generateRivalShow` still draws a name and a fame, in the same order, and the star's are written over them, so the main stream does not move.

### Rivalry: how closely it watches you

Worked out on the first of each month. No dice.

- **The gate.** Every rivalry is 0 before `RIVALRY.fromYear`, and it stays 0 until you have the milestone *Radio market leader* or *TV market leader* (`radioLeader`, `tvLeader`, already in the save). Only the media you have led count below. A company that has never led a market plays today's game, draw for draw.
- **Pressure** is your size where you meet: `yours / (yours + theirs)`, counting listeners per slot in the last weekly report, in the regions and medium where a channel of yours and a channel of the rival's both broadcast. 0 is "you are not there", 0.5 is "as big as they are".
- **Target** = pressure × `RIVALRY.lean` × the personality's `temper` × the difficulty's `heat`, less `RIVALRY.dealCool` for each show it buys from you, kept between 0 and 1.
- Each month the rivalry moves `RIVALRY.drift` of the way to the target.
- **A grudge** is added at once when you sign one of its hosts (`grudge.host`), take one of its licenses in a renewal round (`grudge.license`), or win an auction it bid in (`grudge.auction`). It fades through the same drift.

The number is shown to you as one of three words:

| Rivalry | It | What it does |
|---|---|---|
| under `watch` (0.3) | **ignores you** | Exactly what it does today. |
| `watch` to `fight` | **watches you** | Free answers: moves a show against you, aims its offers. |
| `fight` (0.6) and up | **fights you** | Answers that cost it money: copies you, spends on a show, bids high. Buys no shows from you. |

**Why the gate, and not size alone.** Measured on today's game (seed 42, normal, the first of each December, listeners per slot where both broadcast):

| | Against EPB | Against the cheap rival | Against the news rival | Against the youth rival |
|---|---|---|---|---|
| Network test player, 1970 to 1975 | 0.55 to 0.65 | 0.76 to 0.86 | 0.71 to 0.81 | 0.70 to 0.80 |
| One-station test player, 1970 to 1972 | 0.25 to 0.46 | 0.58 | 0.36 | 0.41 to 0.57 |

A one-station company is nearly as big as a rival *in its own region*, so pressure alone would set the rivals on the very players that have no slack (section 4). It never becomes market leader, though, and the strong players do so in their first year. The gate tells them apart, with a milestone you can see.

### Numbers (`RIVALRY` in `balance.ts`, first guesses)

| Name | Guess | Is |
|---|---|---|
| `fromYear` | easy 1975, normal 1973, hard 1972 | No rivalry before this year: every rival stays at 0. |
| `margin` | 0.2 | Share of its ad money a rival keeps. |
| `grant` | set so that EPB gets what a `margin` of 0.2 gives it in 1970, about €1.5M a year | EPB's income for each person in its regions, a day. |
| `chestMonths` | 24 | It keeps at most this many months of that income. |
| `startMoney` | highbrow 1,500,000; news 120,000; cheap 60,000; youth 30,000 | Its money on day one: about a year of what it keeps. |
| `starFame` | 60 | A host this famous stays when their show is replaced. |
| `lean` | 1.2 | Pressure to rivalry: as big as they are (0.5) gives 0.6, a fight. |
| `temper` | cheap 1.2, youth 1.1, news 1.0, highbrow 0.8 | How easily each personality is roused. |
| `heat` | easy 0.7, normal 1, hard 1.3 | The same, by difficulty. |
| `drift` | 0.15 a month | How fast rivalry follows its target. |
| `dealCool` | 0.1 a show | A rival that buys your shows is a customer. |
| `grudge` | host 0.15, license 0.25, auction 0.1 | Added at once. |
| `watch`, `fight` | 0.3, 0.6 | The two thresholds. |

**What the rivals earn today** (measured, seed 42, normal, ad money a week):

| | 1970 | Later |
|---|---|---|
| EPB (two radio stations and TV, five regions) | €142,000 to €163,000 | €80,000 to €105,000 by 1974, against the network test player |
| Cheap | €2,300 to €5,900 | €53,000 to €75,000 from 1972, with TV and four or five regions |
| News | €5,700 to €11,500 | €22,000 to €27,000 by 1974 |
| Youth | €1,700 to €3,000 | €4,500 to €15,000 |

So with a `margin` of 0.2 EPB keeps about €1.5M a year, and the youth rival about €30,000 to €50,000. A radio license lists at €5,000 to €20,000 and a TV license at €40,000 to €160,000. Two things follow. EPB is in another league from the other three. And a rival's ad money falls as you grow (EPB's by a third here): the loop this design rests on is there already for the commercial rivals, and EPB is kept out of it on purpose. And the three commercial rivals are small, which matters for what this feature can do (section 4).

## 3. What a rival does

Every answer follows the same four rules:

- **One beat.** A rival decides on the first of a month, never on a day in between.
- **Chosen, not drawn.** Who it aims at follows from the ratings, so the same game always gives the same answer and the news can say why.
- **Announced.** You hear of it before it bites, with the reason and what you can do.
- **Paid for.** If it costs money, it comes out of the rival's chest.

### 3.1 Counter-programming

**When.** On 1 February, May, August and November, a month before each season start, every rival that watches you plans one move. It carries it out on the season start, right after `refreshRivalShows`. One move a rival a season, and no two rivals aim at the same slot of yours in one season: the one with the higher rivalry goes first and the other takes your next slot down.

**Against what.** Your channel of the same medium that shares the most regions with it, and on that channel the slot with the most listeners in the last weekly report. Slots compete by number (morning against morning), so the answer goes in the same slot of the rival's channel that shares the most regions with yours. It skips a slot in which it airs a show it bought from you, and a slot where it already out-draws you.

**What it does.** One of three, by its personality and by whether it watches or fights:

| Move | What happens | Costs it | Needs |
|---|---|---|---|
| **Move** | It swaps the best show of that channel into the slot. The show that was there takes the slot the other left. | Nothing | Watches |
| **Copy** | It replaces the show in the slot with a new one in the genre of yours, a little worse than its usual (`copyQuality`). The genre stays there in later seasons. | `copyDays` of the channel's ad money | Fights; a genre on its list that it has in that year |
| **Spend** | The show in the slot gets a bigger budget: `spendLift` more appeal for the season. It lapses at the next season start unless the rival still fights you and pays again. | `spendDays` of the channel's ad money | Fights |

| Personality | Watches you | Fights you |
|---|---|---|
| **Cheap entertainment** | Move | Copy: "their answer to" your hit, in any entertainment or music genre. Never spends. |
| **Youth and music** | Move, only against a show that draws teens or young adults | Copy in music and young genres; otherwise Spend |
| **News-focused** | Move, only against news or talk | Spend on its own news or talk in that slot. It leaves your entertainment alone. |
| **Public broadcaster (EPB)** | Move | Spend: a prestige production. Never copies. |

So the cheap rival is the pest that imitates you, the youth station wants your young audience, the news station only cares who owns the news, and EPB is slow to rouse but is the one with the money to spend when it is.

**How it works inside.**
- *Move* swaps two entries of `channel.schedule`. No dice.
- *Copy* calls `generateRivalShow` with a stream of its own, `lifeRng(draft, channel.id, 'copy')`, so the main stream does not move. The channel's specialisation bonus (`specializationOf`) changes with its genres by itself: a rival that copies too widely loses its bonus, which is the price of imitation.
- *Spend* is a factor on `bonus` in `rivalChannels` (`broadcast.ts`), next to `themeWeekAppeal`, read from `rival.move`. It does not touch `quality`, so the rival's reputation does not ride on it.
- `refreshRivalShows` keeps its draws as they are. It only leaves the slot of a planned move alone when it looks for the weakest show.

**How you see it coming.** A headline in the trade press and an e-mail from Penny on the day it is planned, a month ahead, with the Schedule window as its button:

> Radio Zenit is moving its best show, “Morning Glory”, to the evening from 1 March, against your “Night Line” on Coaxia FM. You have a month.

The Schedule screen, which already shows the two biggest rivals under each slot, shows the planned change under that slot ("from 1 March: …"). The Competition panel shows the move for as long as it is planned or running.

**How you answer it.**
- Move your show. The plan is fixed once announced and does not follow you, so it lands on whatever you put there.
- Make the show stronger before the day: a revamp or rewrite, a campaign, a theme week on radio.
- Sign the host of the show it is moving in (the Staff screen already lists rival hosts).
- Sell that rival a show: each one cools it by `dealCool`, and a rival that only watches you makes no costly move.
- Take its listeners elsewhere. A poorer rival cannot pay for Copy or Spend.

**A link to watch:** a sponsor contract has a least number of listeners (`minListeners`) and a penalty. A counter-move can push a sponsored show under it. That is the point of the month's notice, and Penny's e-mail names the sponsor when the show has one.

| Name | Guess | Is |
|---|---|---|
| `copyQuality` | 0.95 | A copied show against the rival's usual quality. |
| `copyDays` | 10 | Days of the channel's ad money a copy costs. |
| `spendDays` | 30 | The same for a season's budget. |
| `spendLift` | 1.15 | Appeal of the show it spends on, capped as rival quality is (`RIVAL_QUALITY_CAP`). |
| `copies` | per personality, a list of genre groups | What each may copy. |

### 3.2 Poaching on purpose

Today (`rivalPoachAttempt`): each month a 12% chance, less with prestige; a random famous host; a random rival of that medium; a random premium. That stays as it is for as long as every rival ignores you.

**When a rival watches you:**
- **Who offers:** the rival with the highest rivalry that has a channel of the host's medium and the money for the signing fee.
- **To whom:** the host of your show that takes the most listeners in the regions you share with that rival, if they are famous enough (`POACH.minFame`). The youth rival goes for your most famous host instead, whatever they present.
- **How often:** `POACH.monthlyChance` × (1 + rivalry × `poachPush`), still cut by your prestige. At most twice today's rate, still one offer at a time.
- **How much:** inside today's range (`POACH.premium`), placed by personality: cheap and EPB at the bottom, news in the middle, youth at the top.
- **What it costs them:** `signingMonths` of the salary it offers, paid when the host gives notice. A rival that cannot pay makes no offer. EPB makes offers only when it fights you.

**How you see it and answer it.** The e-mail and the rumour headline are there already; the e-mail now says why:

> Radio Zenit has offered Anna Feldbrook €4,200 a month: “Night Line” beats their “Evening Report” every night. Match it on the Staff screen within 14 days, or they leave.

You match it as now, and prestige still protects you. One thing is new so that a doubled chance does not turn into nagging: **a host whose offer you matched is left alone for `restDays`** (an optional `courtedOn` on the employee; nothing to migrate).

**Inside.** The roll and the three draws after it stay on the main stream in today's order; when a rival watches you, the picks are then replaced by the chosen ones. The stream only moves in a game where a rival watches you and the higher chance lets a roll through.

| Name | Guess | Is |
|---|---|---|
| `poachPush` | 1 | Extra chance of an offer at full rivalry. |
| `signingMonths` | 3 | Months of the offered salary the rival pays to sign. |
| `restDays` | 180 | A host you kept is not courted again for this long. |

### 3.3 Bidding against you

**License auctions** (`closeAuctions`). Today every rival that lacks the region bids the reserve × (1 + a drawn aggression). New:
- A rival that watches you, when you have a channel of that medium, adds `bidPush` × rivalry to its aggression. The draw itself is unchanged.
- **No bid above its money,** and the winner pays from its chest.
- The auction on the Licenses screen names the rivals that want it, with how each regards you and how full its chest is (short of money, comfortable, flush) instead of only a count. Sealed bids stay sealed, but you can judge how high to go, and a rival you have squeezed is one you can outbid.

**TV rights to events** (`events.ts`): the same two rules, no bid above its money and the winner pays. Nothing else changes.

**Renewal rounds** (`closeRenewal`):
- *Your license:* a challenger's bid is capped by its money. A rival that fights you draws from the top half of `RENEWAL.challengeYears`.
- *Its license:* it pays the reserve from its chest. Its defence against your bid is capped by its money. **If it cannot pay the reserve, it gives the license up** and the license goes to an open auction ("EPB Radio 2 leaves the Highlands"). It never gives up its last region of a medium this way: a rival always stays on the air somewhere until Takeovers says otherwise.
- **Radio expansion** (`expandRivals`) costs the list price and does not happen when the rival cannot pay. The roll is still made.

This is the quiet half of the design: you can now wear a rival down and take its regions one renewal at a time, with rules that are all there already.

| Name | Guess | Is |
|---|---|---|
| `bidPush` | 0.3 | Added to a rival's aggression at full rivalry. |

**Hosts in the hiring pool** (optional, last). A famous candidate (`POACH.minFame` or more) may have a second offer from a rival that fights you: the card says who and until when (the 15th), the candidate asks `secondOffer` (1.15) times the salary, and if you do not hire them by then they sign with the rival and present its weakest show, as a poached host does. The pool is replaced on the first of the month anyway, so you lose half a month at most. It is a duel because you can win it by paying.

**Films and sponsors: not in this design.**
- *Films.* The market is yours alone, and a rival's "film" is a made-up show, not a title. A rival that buys a film off your market gives you nothing to do but buy sooner. That is a tax, not a duel. If you want a fight over films, the better form is one big title a season sold by sealed bid, built on the event-rights auction. That is a feature of its own.
- *Sponsors.* A rival that signs away an offer you were weighing is the same kind of tax, and offers expire already. Counter-programming reaches your sponsors anyway, through the least listeners a contract asks for.

### 3.4 What rivals already do, and what becomes of it

| Today | Becomes |
|---|---|
| Swaps its weakest show each season | Stays, with the same draws. It leaves a planned move's slot alone, and a star stays (section 2). |
| Expands radio at 5% a month | Stays; now costs the list price. |
| Bids in license and rights auctions | Stays; capped by its money, paid from it, pushed by rivalry. |
| Challenges your renewals, defends its own | Stays; both capped by its money. It can now lose a license by being poor. |
| Random offer to a famous host | Stays while it ignores you; aimed, and paid for, when it watches you. |
| You sign its hosts | Stays; adds a grudge. |
| Buys your shows (`deals.ts`) | Stays; each sale cools it. A rival that fights you buys nothing new; a deal that runs is kept to its end. |
| Theme weeks on rival radio | Stay as they are: fixed by a hash of the seed, not aimed at you. |
| Research in its historical year, new equipment each year, `RIVAL_ERA`, `RIVAL_DIFFICULTY` | Stay. The difficulty also sets `heat` and `fromYear`. |
| Never sued, never breaks the authority's rules | Stays. |
| Other brands of a sponsor's group | Nothing to do with the rival companies; stays. |
| EPB+ and Nimbus | Stay fixed in config. Reacting streaming services would be a later design. |
| Awards for rival shows and hosts | Stay; the fame they give now lasts, because a star stays. |

### 3.5 Every roll and its stream

| Roll | Stream |
|---|---|
| Rivalry, who is aimed at, which move | None: worked out. |
| The name, quality and host of a copied show | `lifeRng(draft, channel.id, 'copy')` |
| Whether an offer is made, and its premium | Main stream, the draws of today in today's order. |
| A rival's bid at an auction or a renewal | Main stream, as today; pushed and capped afterwards. |
| A second offer in the hiring pool | `lifeRng(draft, candidate.id, 'second')` |

A game in which every rival ignores you never leaves today's path.

## 4. The test players

### Where they stand today

Measured with `npm run simulate`, normal difficulty, before anything is built:

| Test player | Against the top rival (EPB) | Cash | Says |
|---|---|---|---|
| network, seed 42, to 1994 | 682,000 against 424,000 in December 1970; market leader from that month | €1.3M, then €2M to €4M | Rich and ahead from the first year. |
| tv, seed 42, to 1994 | 652,000 against 459,000; market leader from December 1970 | €1.3M, then €2M to €4.3M | The same. |
| growth, seed 42, to 1975 | 515,000 to 668,000 against about 440,000 | €1.3M to €2.1M | The same. |
| capital, seed 42 | 97,000 against 721,000 by 1972 | €77,000 and falling | Small and thin. |
| sensible, seeds 1, 2, 3 and 42 | 85,000 against 680,000 by 1972; never market leader | Bankrupt on day 1,369 to 2,069 | As `simulate` starts it, it does not last today. |

Three things follow.

- **The thin players have no slack at all.** Any design that touches them breaks them, and size alone does not protect them: where they broadcast they are nearly as big as the rivals (section 2). The gate does. They never become market leader, so their rivalry is 0 for good and their games stay on today's path, draw for draw.
- **The strong players will be watched from the first month the feature is on,** and fought by the three commercial rivals. That is right, they are the market leader, but it means the long tests that play them will move. They have €2M to €4M in the bank, so the danger to them is lost listeners, not bankruptcy.
- **The three commercial rivals are small.** Against the network test player in 1975 the news rival has 135,000 listeners where they meet, the cheap rival 80,000 and the youth rival 76,000, to the player's 310,000 to 560,000. Fifteen per cent more appeal on one slot of a station that size takes little from a leader. Only EPB, and the cheap rival once it has TV, are big enough for their answers to be felt. So this design makes the rivals *smarter*, and gives a beaten one a way down; it does not make them *bigger*. Whether they should be is question 10.

### What keeps them safe

1. **`fromYear`.** Before 1973 on normal (1972 on hard, 1975 on easy) every rivalry is 0. The first years, the tutorial start on hard (`guide.test.ts`), `bots.firstYears.test.ts` and every fixture built from early play are untouched.
2. **The gate.** No rivalry before the player's first market-leader milestone. The thin players never get one, on any difficulty or seed measured (the sensible player on seeds 1, 2, 3 and 42 and the capital player on seed 42: "market leader: never"). Part 1 should check the rest of the thin set-ups the tests use.
3. **The main stream.** No new draw is made on it. In a game where every rival ignores the player, nothing differs from today but the new fields, with two exceptions that are named in the table below and measured on the thin players first: a star stays, and money at auctions. Part 1 has a test that says so: a thin bot's game, compared without those fields, before and after.
4. **Bounds.** One move a rival a season, never two rivals on one slot. `spendLift` is capped by `RIVAL_QUALITY_CAP`. The chest has a ceiling. An offer is still one at a time, and at most twice as often.
5. **The bots already answer half of it.** `keepHosts` matches every offer to a host and out-bids every challenger at a renewal. They will not dodge a counter-move, so they take it at full strength: what the long tests measure is the worst case, a player who does nothing.

### What each mechanic should do to them

These are expectations. Each part is measured before and after on network, tv, growth and stream, seeds 1 to 3, normal and hard, to 2030 (the `balance-measurement` skill).

| Mechanic | Thin players | Strong players |
|---|---|---|
| Money, value, rivalry (part 1) | Nothing | Nothing: nothing reads them yet. |
| A star stays | Rival hosts keep their fame, so rivals are a little stronger for everyone. One of the two things here that reach the thin players: measure it first, and raise `starFame` if `bots.oneChannel` moves. | A little. |
| Move | Nothing | Fewer listeners in one slot for each rival that watches. Expect a few per cent of revenue. |
| Copy, Spend | Nothing | More of the same, for as long as the rival can pay. |
| Aimed poaching | Nothing | The bots match every offer, so it costs them salary: up to twice as many raises for their best hosts. |
| Money at auctions and renewals | The one mechanic that is not behind the gate: a rival's money caps its bids whoever the player is. The small rivals keep only €600 to €2,400 a week in the early years, so a cap could cost them auctions they win today and change who a thin player meets. Its backers pay for a launch (section 2); beyond that, hold the caps back until `fromYear` and measure the thin players before and after. | Rivals bid higher against them, then lower as they get poor. `bots.tvTo2030` asks that a quarter of profit goes to events and renewals: this pushes the right way. |

**If a guard breaks:** turn the numbers first (`lean`, `fight`, `spendLift`), since the feature is meant to press the leader, not sink them. Relax a guard only where the test's own claim has changed, with the reason in the test. `bots.cashRadio` and `bots.tvTo2030` ("never sits on more than three years of revenue") should get easier to meet, not harder.

**Not proposed:** teaching the bots to dodge. A bot that answers well would hide what the feature costs a player who doesn't.

## 5. Takeovers (#3)

This design gives #3 what it was waiting for: a rival has **money**, a **value** (`rivalValue`), and **staff** (`rivalHosts`). It also gives the reason to buy: a rival you have worn down is poor, cheap and still holds licenses and hosts you want.

What #3 can then be, in outline:

- **Buying a region.** An offer for one license of a rival channel, outside its renewal round. A price of some years of what the license earns (`licenseValue`, as renewals use), more from a rival that fights you, less from one that is short of money. The handover is the code that already runs when you win its renewal (`closeRenewal`): the rival channel leaves the region, your channel gets the license.
- **Buying it outright.** `rivalValue` times a premium. You get its money, its licenses, and its hosts as employees (what `poachTargets` does for one, for all). The rival leaves `state.rivals`; everything that reads the list already copes with any number.
- **When it will sell.** Not while it is flush. Penny tells you when a rival is short of money and has lost a license: "they would listen to an offer."
- **The authority.** A takeover that gives you more than a set share of a medium's listeners is refused, which `lore.md` already has regulators doing.
- **Still to design in #3:** what becomes of its channels and shows (the simplest: they close, and you get licenses, hosts and cash), and whether a rival may make an offer for *you*. EPB is not for sale.

Nothing in parts 1 to 6 has to be redone for it.

## 6. Parts

In build order. Only part 1 changes the save version.

| # | Part | Size | Saves | Touches | Bots move? | Risk |
|---|---|---|---|---|---|---|
| 1 | **Rivals have money, a value and a rivalry.** The three fields, the daily income and its ceiling, the monthly rivalry, `rivalValue`, `rivalHosts`, `RIVALRY` in `balance.ts`. Nothing reads them and nothing shows. | M | Version 83 to 84: `money` (a year of what it keeps, from the last weekly report), `rivalry` 0, `move` null. A rival in an old save starts by ignoring you and warms up over some months, so loading a game sets nothing off. | `state.ts`, `save.ts`, `rivals.ts`, `tick.ts` (`applyBroadcast`), `newGame.ts`, `balance.ts`, `economy.ts` | No, and a test holds it. | Low. |
| 2 | **The Competition panel shows it.** For each rival: how it regards you, with the share of listeners behind it; how full its chest is; its value. An e-mail from Penny when a rival starts to watch or to fight you. The wiki's rivals article. | S to M | Nothing | `ChannelScreen.tsx` (`RivalsPanel`), `rivals.ts`, wiki, inbox | No | Low. It lets you judge `watch` and `fight` in a real game before anything bites. |
| 3 | **Counter-programming: Move.** The plan a month ahead, the headline and e-mail, the planned change on the Schedule screen, the swap on the season start. | M | `move` (already in the save) | `rivals.ts`, `tick.ts`, `ScheduleScreen.tsx`, inbox | Yes: the strong ones. | Medium: the first part that costs listeners. |
| 4 | **Copy and Spend.** The two moves that cost money, the personality table, the factor in `rivalChannels`. A rival that fights you buys no shows. | M | Nothing new | `rivals.ts`, `broadcast.ts`, `generate.ts`, `deals.ts` | Yes | Medium: `spendLift` is the number to tune. |
| 5 | **Poaching on purpose.** Aimed offers, the signing fee, the rest after you match, a star stays. | M | `courtedOn` on an employee (optional) | `poaching.ts`, `rivals.ts`, `thoughts.ts`, `StaffScreen.tsx` | Yes, a little for everyone (a star stays). | Medium: measure the thin players first. |
| 6 | **Money at auctions and renewals.** Bids capped and paid, pushed by rivalry; a rival gives up a license it cannot renew; expansion costs; the Licenses screen names the bidders. | L | Nothing new | `auctions.ts`, `events.ts`, `rivals.ts`, `LicensesScreen.tsx`, `ChannelScreen.tsx` | Yes: network and tv bid and renew. | Highest: `auctions.ts` holds the renewal rules, and a rival leaving a region changes who is there for good. |
| 7 | **A second offer in the hiring pool.** Optional. | S | An optional field on a candidate | `staff.ts`, `StaffScreen.tsx` | No: the bots hire as before unless taught. | Low. |

Parts 1 and 2 can go in one version and be played for a while. Parts 3 to 6 each stand alone after part 1, so they can be spread over versions, and any of them can be dropped. Together they are an XL, which is why they are split.

**Voice.** Penny's e-mails are text. One spoken line is proposed, for the first time a rival fights you; it goes on `TO_RECORD` in part 2. Nothing else needs recording.

## 7. Questions for you

1. ~~Is EPB different?~~ **Decided: yes.** Public money, never starved, not for sale.
2. **How much of a rival's money do you see?** *Recommended:* three words (short of money, comfortable, flush), not the figure. With the figure you would know its highest possible bid to the euro, and a sealed auction would stop being one.
3. **When does it start?** *Recommended:* once you have been market leader in radio or TV for the first time, and never before 1973 on normal, 1972 on hard, 1975 on easy. The milestone is what keeps the feature away from a struggling company; the year keeps the first seasons calm even for a strong one.
4. **Films, sponsors and the hiring pool.** *Recommended:* no bidding for films or sponsors (section 3.3 says why), the hiring pool as an optional last part. If you do want a fight over films, I would design a seasonal film auction as its own issue.
5. ~~May a rival lose a region by being poor?~~ **Decided: yes,** but never its last one. EPB, on public money, will not.
6. **Does selling a rival your shows cool it down?** *Recommended:* yes. It gives you something to do other than fight, with a system that is already there.
7. **The words.** "Ignores you", "watches you", "fights you" in the Competition panel. Yours to change.
8. **One spoken line for Penny,** when a rival first fights you. *Recommended:* yes, one. Or none, and it stays an e-mail.
9. ~~Where it goes.~~ **Decided:** filed as one `big feature` issue with this design; the pipeline splits it into the parts of section 6.
10. **Are the rivals big enough?** Not a question this design answers, but the measurements raise it: by 1975 a strong player has four to six times the listeners of each commercial rival where they meet. Smarter rivals of that size will be felt as events (an offer to your best host, a lost auction, a copied show) more than as lost listeners. **Decided:** build parts 1 and 2 first, play with the Competition panel showing each rival's size, money and rivalry, and then decide whether their strength (`RIVAL_DIFFICULTY`, `RIVAL_ERA`, how fast they expand) wants a balancing issue of its own beside this one.
