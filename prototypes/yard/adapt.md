# Should the rival expand when it can see only one rich food source?

**Looking for both kinds of food more than halved the number of expeditions. A player can punish that caution by claiming an unusually rich sugar route first.** Against the existing planter rival, the candidate won 222 of 512 races, lost 132 and drew 158. Keep this as an experiment. A rigid requirement for nearby protein made the candidate weaker on the standard layout.

## Decision under test

A new daughter nest consumes 10 sugar, 4 protein and the travel time of three workers. The current planter rival, called V1 here, estimates the time saved per future trip. It can overestimate how much is left for it to collect. Before considering each planter, estimate the harvest that would be substantially closer to it.

1. Count only discovered patches at most half as far from the planter as from home. Use the current or last observed stock.
2. Subtract one load for each of our workers already on the trip and each opposing ant seen near that patch. Discount old reports linearly to zero over 45 seconds. This is deliberately conservative. A worker may already have collected the load and a passing ant may have no interest in it.
3. Sugar requires an estimated 20 sugar. Mixed requires 20 sugar and 8 protein. These are twice the expedition provisions. Hide the order from the decision function if that site falls short. V1 still decides whether to go, where to send the crew and what to do otherwise. A site can qualify later as scouts learn more.

The planner receives only the acting seat's observation. No seed, layout label or opposing store enters a decision. Both colonies have one command every 15 ticks. The game and its playable rival stay unchanged.

## Selection and test

Four opponents use the same scouting circuit, worker allocation and brood policy. Home never dispatches. Early takes the first legal opportunity. Late waits for two completed broods. Early and Late choose the eligible site with the largest estimated harvest. V1 is the current unmodified rival. These are controlled variations of one player, so a high draw count is expected.

Score one point for a win, half for a simultaneous finish or mutual timeout, and zero for a loss. On tuning seeds 960–967 each candidate played 256 races over four layouts, four opponents and both seats. V1 scored 142, Sugar 158 and Mixed 173. Only Mixed and V1 continued to the final comparison.

On fresh seeds 1024–1087, each policy played 2,048 races. V1 scored 56.6% of available points and Mixed scored 65.2%. The paired gain averaged **8.6 percentage points**, with a standard error of 2.1 points across 64 seed means. The two sides and different layouts from one seed are correlated. Mixed gained on 36 seeds, tied on 14 and lost ground on 14. In individual pairings, 133 outright losses became wins and 59 wins became outright losses. Dispatches fell from 1,948 to 876, with 45 and 26 failed attempts respectively.

Each row below covers 512 races per policy. The last two numbers are draws and timeouts. Neither policy starved.

| Opponent | V1 wins / losses / draws / timeouts | Mixed wins / losses / draws / timeouts | V1 points | Mixed points |
| --- | --- | --- | ---: | ---: |
| V1 | 49 / 49 / 412 / 2 | 222 / 132 / 158 / 0 | 256 | 301 |
| Home | 226 / 264 / 22 / 0 | 143 / 105 / 264 / 0 | 237 | 275 |
| Early | 79 / 81 / 350 / 2 | 236 / 132 / 142 / 2 | 255 | 308 |
| Late | 410 / 99 / 1 / 2 | 452 / 60 / 0 / 0 | 411.5 | 452 |

| [Food layout](mix_study.md) | V1 points / 512 | Mixed points / 512 | V1 dispatches | Mixed dispatches |
| --- | ---: | ---: | ---: | ---: |
| Standard | 337 | 312 | 512 | 356 |
| Plum outside | 284.5 | 327 | 492 | 150 |
| Insect outside | 289 | 340 | 480 | 262 |
| Both outside | 249 | 357 | 464 | 108 |

## Counterexamples players can exploit

- On standard seed 1048, V1 would launch after 27.5 seconds. It sees an estimated 64 sugar and zero qualifying protein at its preferred site. Mixed stays home for the entire match. Early sends workers and delivers 64 food through its new nest. Mixed loses from either seat. V1 draws both. Across standard maps Mixed won 21 against Early, lost 43 and drew 64.
- On seed 1025 with both prizes outside, V1 would launch after 31.5 seconds for a site offering zero estimated sugar and 19 protein. Staying home turns both draws against Early into wins. Mixed won 93 of the 128 games in this matchup and lost 25.
- Home can force frequent stalemates when Mixed copies it. Against Home, Mixed scored more points but won **83 fewer** games. A win-only objective or different distribution of maps and opponents can change the recommendation.

Test whether a colony with enough protein already in transit can safely override the protein requirement. Seek a rival that exploits the sugar route without returning to excessive expansion on the edges. Check separate scouting circuits and slower orders before drawing conclusions about human difficulty.

## Reproduce

Run from this directory. The tuning and final batches total 4,864 matches. The final comparison uses the selected Mixed policy. Replaying the alternative Sugar on the same seeds would make those seeds part of tuning.

```sh
mkdir -p target
rustc --edition 2024 -O --test adapt.rs -o target/adapt-tests
target/adapt-tests
rustc --edition 2024 -O adapt.rs -o target/adapt
target/adapt tune > target/tune.csv
target/adapt mixed > target/mixed.csv
```

Pair rows by seed, variant, seat and opponent. Result codes are 1 for a win, 2 for timeout, 3 for starvation, 4 for an opposing win and 5 for a draw. The offered time and food columns record the first site V1 would choose on that policy's run. They describe estimates for one candidate. The observed pantry and all-site harvest can differ.
