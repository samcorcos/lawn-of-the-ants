# What we know

## Competitive grass · experimental rules 1

[Native sweep](../crates/grass/findings.md) covers 7,128 matches on one map. Early mirrored tests showed seat bias. Matching travel distances and centering the plum produced 98 wins per seat and two draws over the 198 mirror cases. The opening preference flips when the plum dries early. At least one script finishes each selectable start. These scripts are development fixtures. Real human difficulty remains open.

[Browser campaign](../crates/grass/campaign.cjs) exercises a clean start, all three wins, saved unlocks and two [paired standing-order tests](../crates/grass/foraging.md). These are controlled inputs in Chromium. Do not infer a human win rate.

## Route experiment · rules 1

Run `cargo run --release -p lawn-sim -- 250000 1`, then repeat with 4 threads. Seeds 0 through 249999 select a start from 15 through 60 and duration from 0 through 80 ticks. Many seeds describe the same interruption. These are repeated timing cases, not 250,000 distinct maps.

Twelve workers leave at up to three per tick. A six-tick shortcut can fail at its midpoint. A ten-tick detour always pays. Food is unlimited. Each successful shortcut return adds one quarter of the initial scent. Below half the initial scent, only periodic probes of up to two workers try the shortcut every 15 ticks when workers are available. Half-lives approximate 6 and 24 ticks. Reactive orders force a detour for 12 ticks after seeing an empty return and renew on further failures. A tick sees the previous completed tick's observations. Count deliveries before tick 120.

| Memory | Controller | Total food | Mean |
|---|---|---:|---:|
| Short | Passive | 40,431,304 | 161.73 |
| Long | Passive | 37,381,602 | 149.53 |
| Short | Reactive | 42,919,843 | 171.68 |
| Long | Reactive | 43,539,117 | 174.16 |

On an Apple M3 Max, release build with Rust 1.98.1, five warmed repetitions of one million trials each gave median rates of 2.10 million trials/s on one thread and 8.27 million on four. Identical totals. These are very short aggregated route calculations. No claims about individual ant throughput, full matches, statistical significance, GPU speed or opponent quality.

**Design risk.** The preferred memory reverses with the controller, but both reactive means exceed passive ones. If diverting on every failure becomes a reflex, automate it. Try intermittent blockages, false alarms, pressure on the alternative path and short-lived prizes before adding manual controls. Check paired differences by closure length, including ties. Preserve a case where waiting is valuable.

## Research trail

[Contemporary coverage](https://www.amigareviews.leveluphost.com/simant.htm) and [retrospective accounts](https://www.mobygames.com/game/1809/simant/reviews/) motivate direct control, collective response and household humor. [Player accounts of repeated rushes](https://www.reddit.com/r/nostalgia/comments/1uh1ebz/simant_1991/) suggest a specific exploit to test. These are anecdotes. [Decision design](https://gamedesignconcepts.wordpress.com/2009/07/20/level-7-decision-making-and-flow-theory/) and [counter cycles](https://gamebalanceconcepts.wordpress.com/2010/09/01/level-9-intransitive-mechanics/) inform the removal test. [Spore retrospective](https://www.axios.com/2022/11/01/will-wright-spore-video-games) motivates shared rules across scales. See [design](design.md) for species evidence.

## When should the colony wait for a second failure? · rules 1

Run `cargo run --release -p lawn-sim --example diversion`. Compare the existing reactive pilot with one that ignores the first group returning empty. The next empty group triggers the usual diversion unless a successful shortcut return cleared the warning. Quiet ticks and detour deliveries do not resolve the uncertainty. A group means a tick with empty returns, regardless of worker count.

Each pair starts as identical colonies. Both see their own previous returns. Neither sees the closure schedule. Enumerate every start from tick 15 through 60 directly, avoiding seed sampling. Cross seven durations with both memories for 644 pairs. The zero-duration controls repeat an uninterrupted route. These correlated timing cases are not independent games.

With long memory, start at tick 40 and count food by tick 120. The replay test pins these results.

| Closure ticks | Immediate | Confirmed | Better choice |
|---:|---:|---:|---|
| 0 | 228 | 228 | Tie |
| 1 | 213 | 225 | Wait |
| 12 | 201 | 198 | Divert immediately |
| 30 | 180 | 183 | Wait |

With long memory and a one-tick closure, confirmation won 32 times and tied 14. The immediate response won all 46 twelve-tick cases. Confirmation won all 46 thirty-tick cases. Short memory at 30 ticks produced 23 confirmation wins, 5 ties and 18 losses. Timing can reverse the comparison even at fixed duration.

This is a counterexample to always diverting after one alarm. It is a scripted proxy, with no opponent or human evidence. The fixed horizon, return batches and countdown may explain advantages. Test varying the scoring horizon and replay an actual player's orders before changing the default. A hidden closure length alone gives the player no basis for choosing. Test whether a visible cue such as the sweep of a sprinkler helps people predict when to wait.
