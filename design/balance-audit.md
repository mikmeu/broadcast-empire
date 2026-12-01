# Balance audit, 0.22.0

Measured on 15 November 2026 at commit `33f8c3e`. A report, not a patch: nothing in the game was changed. Each proposal at the end is meant to become an issue.

## The short version

1. **There is one way to win, and it is over in a year.** On normal in the Capital, every test player that buys all the radio licences in 1970, hires salespeople and researchers lives to 2030. Every one that does not is bankrupt by 1976. Among those that live, the differences are smaller than the difference between two seeds.
2. **Hard cannot be won by any test player.** All of them are bankrupt by February 1971.
3. **A start outside the Capital cannot be won on normal** when the first licence is the home region's. All 36 games end in 1970.
4. **Money stops mattering between 1971 and 1973.** By then a test player has bought everything it knows how to buy. From 1980 it has about €1 to €2.7 million a year left over, for 50 years.
5. **Their own events take that money and give almost nothing back:** €82 to €124 million spent in a game, for €0 to €12 million of extra profit.
6. **The helicopter loses what it costs** (about €17 to €22 million a game). The news van, the weather studio, the call centre, security, the scheduling office and theme weeks make no difference that can be measured. A second station for the same audience makes none either.
7. **Television adds €122 million of revenue and €9 million of profit** over 57 years.
8. **The test players have a fault** that halves their revenue from 2012: they stop selling to sponsors. It distorts every long guard test.
9. **About twenty features are played by no test player,** so nothing guards them: sports rights, loans, training, game shows, selling shows, letting studios, and more.

## How it was measured

- 245 whole games, 1970 to 2030 or to bankruptcy, played by the nine test players in `src/sim/bots.ts`.
- **The sweep (189 games):** nine players × three difficulties × five home regions at seed 42; seeds 7 and 1234 on normal in the Capital; and on normal, the four other regions again with the headquarters there but the first licence in the Capital.
- **One feature off (44 games):** the growth player (seeds 42 and 7) and the streaming player (seed 42) with one thing left out each time.
- **The fault corrected (12 games):** the main cases again with the salespeople fault fixed in a copy of the test players.
- "Earned" is the sum of the monthly results without Uncle Tabby's gifts. "Profit before events" adds back what was spent on events, because the test players spend their spare cash on them.

### What these numbers can and cannot say

- **Two seeds differ by about €10 to €20 million** of profit in the same setup (growth: €97 and €119 million before events). A feature whose effect is smaller than that shows as "no difference that can be measured", not as "worth nothing".
- **Hard, easy and the regions were played on one seed.** The results there are so one-sided (all bankrupt within 14 months) that more seeds are unlikely to change them, but it is one seed.
- **A test player is not a person.** Its first station is built for the Capital's audience, and it uses the same plan elsewhere. It never opens more than three channels. Where a result may be the player's fault and not the game's, it says so.
- For the regions, the copy of the test players buys its first licences in the home region. The real ones always start in the Capital.

## 1. Strategies that always win

Normal, Capital, three seeds. € million over the whole game.

| Test player | Lives to 2030 | Revenue | Earned | Dividends | Channels / licences |
|---|---|---|---|---|---|
| Sensible (one channel) | 0 of 3, bankrupt 1973–74 | 1.3–1.8 | −0.2 to −0.3 | 0 | 1 / 1 |
| Capital (one channel, sponsors) | 0 of 3, bankrupt 1973–76 | 1.7–3.6 | −0.3 to −0.6 | 0 | 1 / 1 |
| No support | 0 of 3, bankrupt 1971 | 0.6–0.7 | −0.4 to −0.5 | 0 | 2 / 8 |
| Growth | 3 of 3 | 236–258 | 8.5–12.7 | 9.8–14.0 | 2 / 8 |
| Network | 3 of 3 | 267–272 | 9.9–17.5 | 10.9–18.6 | 2 / 8 |
| Research | 3 of 3 | 248–261 | 4.1–18.3 | 5.4–19.5 | 2 / 8 |
| TV | 2 of 3 (bankrupt 2026 on seed 42) | 355–404 | 5.7–8.7 | 7.0–11.2 | 3 / 12–13 |
| Streaming | 3 of 3 | 408–426 | 12.1–12.9 | 10.9–12.2 | 3 / 12–13 |

- **Growing radio at once is the only way.** The growth player goes from one licence to eight, and to a second station, between February and July 1970. Its revenue goes from €33,000 a month to €246,000, its costs from €31,000 to €94,000. It is market leader in July 1970. A radio licence costs €5,000 to €20,000 once; each one pays for itself within a month.
- **One channel never lives on normal:** 14 of 14 games bankrupt between 1973 and 1976 (three seeds, and four other headquarters). On easy the sensible player lasts until 1986 and the capital player until 2027. This is known: `bots.oneChannel.long.test.ts` describes it and asks for "a game change, not a smarter bot".
- **Left out, these end the game:** no further licences (bankrupt 1972–73), no revamps (1972–73), no researchers (2011–13), no support staff (1971).
- **Sponsors are most of the profit:** 28 to 37% of revenue. Without salespeople the growth player's profit before events falls by €53 to €66 million, the streaming player's by €74 million.
- **After that, nothing separates the winners.** Network, research, TV and streaming all land within one seed's spread of the growth player.
- **Uncle Tabby pays more than he invests.** His gifts for levels are €560,000 in 1970, €340,000 in 1971 and €200,000 in 1972 for a growing player: €1.1 million in three years against €150,000 at the start, €3.4 million over a game.

### Difficulty

| | Easy | Normal | Hard |
|---|---|---|---|
| One station, 1970: listeners | 219,000 | 183,000 | 56,000 |
| One station, 1970: revenue / running costs | €656k / €316k | €546k / €419k | €296k / €411k |
| Growing players that reach 2030 | 5 of 5 | 14 of 15 | 0 of 5 |
| Earned by them, € million | 40–76 | 4–18 | — |

- **Hard:** the rivals' quality goes from 0.7 to 0.8 and the first station loses 70% of its listeners. Costs are only 5% higher; it is the rivals that decide it. No player gets as far as a second licence.
- **Easy** is four to six times as profitable as normal for the same play.

### Regions

Normal, seed 42, first licence in the home region:

| Home | People in 1970 | Result, all nine players |
|---|---|---|
| Coaxia (Capital) | 2.5 million | five reach 2030 |
| Transponder Valley | 1.8 million | bankrupt November 1970 |
| Skywave Beach | 1.2 million | bankrupt October 1970 |
| Aerial Fields | 0.8 million | bankrupt October 1970 |
| Amplify Hills | 0.5 million | bankrupt September–October 1970 |

- In Transponder Valley the first station earns about €15,000 a month against €30,000 of costs. It has 72% of the Capital's people and 43% of its revenue; the station's shows are chosen for the Capital's audience, which is part of it.
- **On easy** the growing players live in Transponder Valley (earned €43–67 million, as in the Capital) and Skywave Beach (€16–45 million). In Aerial Fields and Amplify Hills the one-channel players are bankrupt in 1971–72; the growing players could not be measured, because their second station finds no free licence at home and the test player stops.
- **With the headquarters elsewhere and the first licence in the Capital,** every region plays like the Capital (growth earned €8–19 million, TV €17–19 million). The building and the missing home reputation do not matter; the size of the first market does.

## 2. Features nobody profits from

Profit before events over the whole game, normal, Capital, against the same game with the feature. A plus means the company is better off **without** it.

| Left out | Growth, seed 42 | Growth, seed 7 | Streaming, seed 42 | Reading |
|---|---|---|---|---|
| Helicopter | +22.5 | +16.8 | +32.9 | Loses money |
| Own events | −11.6 | +0.9 | −12.2 | €82–124 million spent, about nothing back |
| Second station (same audience) | −2.0 | +13.2 | | No profit |
| News van | −0.3 | −0.1 | | Pays for itself exactly |
| Scheduling office | +0.4 | +0.2 | | No difference |
| Weather studio | −1.0 | +6.6 | | No difference that can be measured |
| Call centre | −2.7 | +4.0 | | No difference that can be measured |
| Security | −7.6 | +6.4 | | No difference that can be measured |
| Theme weeks | +1.3 | −3.9 | | No difference that can be measured |
| Lawyer | −3.9 | −4.0 | | Pays a little |
| Marketing | −6.6 | −12.9 | −9.1 | Pays: €7 million spent |
| Gift shop | −20.1 | −2.5 | | Pays: €8 million net of stock |
| Canteen | −21.4 | −4.5 | | Pays |
| Sponsors | −66.3 | −52.9 | −74.1 | Most of the profit |

The helicopter, events, second station and gift shop rows are from the games with the fault corrected; the others from the games with it (both sides of each comparison have it).

- **Helicopter.** Bought between 1972 and 1976, it flies for €365,000 a year: €15 to €21 million a game. Without it the company keeps that and more.
- **Own events.** The test players stage the biggest event they can pay for out of the cash above the dividend reserve. With events the growth player's revenue is €295 million, without €281 million; the events cost €107 million.
- **Second station.** A second music station adds €35 to €53 million of revenue and €37 million of wages. The network player's talk station for other audiences does a little better (earned €10–18 million against €9–13 million).
- **Television.** With the fault corrected, on seed 42: growth €119 million before events, TV €128 million, streaming €139 million. TV brings €122 million more revenue and costs €30 million in titles, €21 million in episodes, €17 million more in licence fees and €16 million more in wages. Its channel starts with 429,000 viewers in 1973 and falls to about 250,000 while the biggest rival grows from 529,000 to 800,000.
- **Streaming** is the best late feature: €30 million of subscriptions for €4 million of costs, from 2012.

### Played by no test player

No test player ever uses these, so no guard test would notice if one of them broke the economy:

- sports rights and their auctions;
- loans;
- training, the talent programme, coaching and promotions;
- hiring hosts away from rivals;
- brainstorms;
- social accounts;
- selling shows to rivals, letting studios, buying out;
- flex workers and backup hosts;
- the tone of a show, and the ad minutes dial;
- breaking news;
- teleshopping, game shows and reality TV (so no votes), talk shows, documentaries, sports;
- a psychologist;
- a fourth to sixth channel, and a second TV channel.

Nine ledger lines were zero in all 245 games: teleshopping fees, votes, show sales, studio lets, sports rights, training, severance, and loans taken and repaid.

## 3. Where money stops mattering

- **The last new thing** a radio player buys is its eighth licence, in July 1970. A TV player launches between 1971 and 1973. After that come only things that open by level: the helicopter (1972–76) and the news van (1974–81).
- **From then on it has nothing to spend on.** With events switched off, the growth player's result is €0.5 million in 1975, €1.6 million in 1980 and €2.0 to €2.7 million a year from 1990 to 2005. Its cash stands at €4 to €8 million, two to four times its yearly running costs.
- **The dividend takes it.** Uncle Tabby takes 30% of the cash above a year of running costs: €1.6 to €2.4 million a year from 1985, €86 to €97 million over the game. The player never has to choose between two things it wants.
- **With events on,** the same money goes to events and the cash stays at the reserve. Either way the last hard decision about money is made in 1970.
- The test players stop at two or three channels of six. Whether channels four to six would use the money is not measured; the second station's result suggests they would not pay.

## 4. A fault in the test players

When a test player's two salespeople on deals retire or die (2009 and 2011 in the growth game), it hires nobody in their place: the gift shop's salespeople on the till and on orders still count as "sales". Sponsor income goes from €1.7 million in 2011 to nothing from 2012.

With that corrected in a copy:

| | As they are | Corrected |
|---|---|---|
| Growth, seed 42: revenue 2012–2029 | about €55 million | €93 million |
| Growth, seed 42: profit before events, whole game | €86 million | €119 million |
| TV, seed 42 | bankrupt November 2026 | reaches 2030 |

Every long guard test that plays past 2011 has this in it.

## Proposed changes

Each is one issue. Where a number is suggested it is a starting point to measure, not a result.

| # | Change | Why (measured) |
|---|---|---|
| 1 | **Test players: hire for deals when nobody is on deals.** Then look again at the guards that were relaxed for the years after 2011. | Section 4. Do this first: it changes the baseline of everything else. |
| 2 | **Hard: make it winnable.** Try the rivals at 0.75 instead of 0.8, and add a guard that a growing player lives five years on hard. | 0 of 7 players survive February 1971. |
| 3 | **Starts outside the Capital: make the first station viable,** or say on the start screen that these are harder. Options to measure: a smaller first station for a smaller region, wages or rent that follow the region, a higher home reputation. | 36 of 36 games bankrupt in 1970 on normal. |
| 4 | **Test players that start at home,** with shows for the home audience, and a guard per region. | Today no test covers any start but the Capital. |
| 5 | **Radio licences: slow the first year down.** Options: a higher price, a price that rises with each licence held, or listeners that build up more slowly in a new region. | Eight licences in six months; each pays for itself within a month. |
| 6 | **One channel on normal: decide what it should be.** Either it can live modestly, or Penny says plainly that one channel is not enough. | 14 of 14 bankrupt 1973–76. Known, and still open. |
| 7 | **Uncle Tabby's gifts: smaller for the first levels.** | €1.1 million in three years against €150,000 at the start. |
| 8 | **Something to spend on after 1973.** The game needs late purchases that pay, or choices between them. This is the largest design question in the audit and wants Mike's direction before a plan. | Sections 3 and 2: about €1–2.7 million a year with no use for 50 years. |
| 9 | **Own events: give them a return, or name them as prestige.** | €82–124 million for €0–12 million. |
| 10 | **Helicopter: make it pay or make it cheaper.** Try flights at €500, or a larger lift than 8%. | Loses €17–33 million a game. |
| 11 | **A second station for the same audience: look at why it does not pay.** | −€2 to +€13 million when left out. |
| 12 | **Television: look at its costs and its ratings over time.** | €122 million of revenue, €9 million of profit; viewers fall from 429,000 to 250,000. Part of this may be the test player, which runs one TV channel on five shows. |
| 13 | **News van, weather studio, call centre, security, scheduling office, theme weeks: measure each on ten seeds,** then tune the ones that still show nothing. | No difference that two seeds can show. |
| 14 | **A test player for the unplayed features,** a few at a time: loans, sports rights, training, game shows and votes, show sales, studio lets. | About twenty features without a guard. |
| 15 | **`npm run simulate`: a home region, and a sweep that writes one file per game.** | This audit needed a separate script for both; the next one should not. |

Suggested order: 1, then 2 and 3 (two of the three difficulties and four of the five regions cannot be won by the test players), then 5 to 7 together (they are all the first year), then 8 with Mike.
