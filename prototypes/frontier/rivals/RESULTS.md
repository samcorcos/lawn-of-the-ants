# Can a scouting cue change which fixed opening wins?

**One narrow yes. No reliable advantage across maps.** At close spacing, counting five versus six opposing workers can change an otherwise losing deployment into a win. The opposite-direction rushes themselves rarely force this choice. In every test where a single blind response necessarily loses at least once, the winning responses had to diverge before live observations could distinguish the two rival plans, or other blind observations were already different.

## Tuning-only scope

Run `sh run.sh` here. It prepares the pinned geometry, compiles the existing frontier simulator and policy unchanged, and writes CSV data and text summaries in `target/`. There are no holdout data or human trials. The 384 settings are the product of seeds 0–31, both seats, both mirror states, and spacings 360, 560 and 760. These are correlated variations on 32 maps. Blocking is on. Both players use the ordinary economics and discovery planner, with enemy reports masked. One command is possible every 60 ticks.

The first sweep froze six opponents before seeing results, both directions of early five and six sweeps plus both center-first provisioned 2+2+2 orders. The second added four provisioned 3+3 openings, the first sweep's high-scoring replies and their reflections. This second sweep is deliberately in-sample. Against each rival every one of the 60 fixed plans was scored (win 1, draw ½, loss 0), giving 230,400 unique games. Each rival pair was then compared under the same setting. A common winning response for a particular setting is an oracle upper bound. The best single fixed plan below is chosen once across all settings for that rival pair.

| Opposing plans | Settings with a common winning plan /384 | Best common fixed | W/D/L over 768 games | Score |
|---|---:|---|---|---:|
| Five early, opposite directions | 384 | 600-012-early | 625/26/117 | 83.07% |
| Six early, opposite directions | 350 | 220-021-fed | 700/28/40 | 92.97% |
| Center-first funded 2+2+2, opposite second sites | 384 | 222-012-early | 676/92/0 | 94.01% |
| Five vs six early, both north | 288 | 220-201-fed | 546/84/138 | 76.56% |
| Five vs six early, both south | 288 | 220-021-fed | 541/89/138 | 76.24% |
| 3+3 funded, north or south then center | 374 | 330-012-early | 482/239/47 | 78.32% |

## Counterfactual timing

For pairs where each rival could be beaten separately but no single plan beat both, replay every pairing of winning replies. Compare the two focal observation histories only while commands are identical, including the observation before issuing the first different command. Compare live enemy positions with worker identities stripped, home/worker-only contacts, worker counts within 145 px of each site by the planner's distance rule, and the entire blind view. A usable sight cue must precede any difference in the blind history through the choice. This is a necessary condition for attributing the difference to the scout. A hindsight pair does not define a deployable policy by itself. A late cue, an earlier economic cue, or absence of a cue before the branch does not rule out a different plan outside this fixed family.

| Pair × setting outcomes | First six rivals | Expanded ten, inclusive |
|---|---:|---:|
| Shared win | 5,131 | 16,116 |
| One or both cannot be beaten | 50 | 90 |
| Disjoint wins, blind win + draw possible | 569 | 1,035 |
| Disjoint wins, best safe blind return two draws | 0 | 23 |
| Disjoint wins, no way to avoid a loss | 10 | 16 |
| Total | 5,760 | 17,280 |

The first six had 35,156 winning reply pairs across 579 disjoint settings. Live reports differed in time with blind histories identical in 171 settings, including none of the 10 forced-loss cases. Only 32 had a worker count cue at least 120 ticks before the branch without a matching home/worker cue by the branch. All were at d=360 and allowed a win + draw alternative.

In the expanded sweep, 69,538 reply pairs across 1,074 disjoint settings gave 387 settings with a timely live difference, 58 with a full command's lead and 32 with the stricter scout-only count criterion. None of the 16 forced-loss cases had even a timely raw difference with equal blind histories. Nine of 23 draw/draw cases had a distinguishing raw contact on the exact tick the orders diverged. None had a command's lead or a distinguishable guard count.

## Reproducible branch and negative controls

Seed 5, left seat, no mirror, d=360. Against early five or six north, first contact at tick 420 gives no distinction. Positions differ at 480. At 540 the scout sees five versus six near the north site. Ordinary orders agree until tick 1080. With five, send six south (`600-210-fed`). With six, send three north (`330-021-fed`). Each wins exactly its intended matchup and loses the other. Of all 60 plans, three win against five and draw against six. None wins both.

`branch.rs` runs these two policies side by side until their first command disagreement. Use the six-south plan if the maximum visible count at north through two command windows ago was exactly five, otherwise the three-north plan. The south pair runs a preselected reflection. The branch knows the tested direction in advance, never the rival size. The live replay wins both on the example. Removing scout sight or all enemy reports makes it lose to five. The comparison verifies every selected result against the corresponding pure-plan result.

| Direction | Live | No scout | Blind | Best fixed blind | Seeds better/equal/worse than best fixed |
|---|---:|---:|---:|---:|---:|
| North | 76.11% | 74.80% | 75.26% | 76.56% | 11/9/12 |
| South | 76.37% | 74.09% | 74.54% | 76.24% | 12/10/10 |

The size-based switch was chosen after examining witnesses. It ties or narrowly beats the best fixed at 360 and trails at 560 and 760. It is a reproducible example of information changing a decision, with inadequate evidence for adoption. Preserve this as a tuning diagnostic only. It does not validate human enjoyment, the separate Mobile vs Parked comparison, or release readiness.
