# Can placement make the red opening worth reading?

**Keep the playable map unchanged.** Moving the clover between the nests and the plum out to the edge produced more changes of winning strategy, from 2 to 5 in 180 matched starts. Those five cases were sensitive to precise travel and pickup timing. None held up when decision intervals doubled. No rule, price, visibility or campaign layout changed.

## Why a different opening seldom calls for a different plan

The [earlier study](layout_study.md) found only three changes of winning strategy in 440 paired starts on two test layouts. Here a reversal requires a winning reply to *each* rival opening, with no single reply winning against both. A paired start fixes the map, seed, seat, mission and starting bonus. Each compares three replies against both red openings.

| Placement and input interval | Neither opening beatable | Only one beatable | Same reply works for both | Must change reply | Left / right wins |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original, 1 s, held-out timing cases | 60 | 64 | 54 | 2 | 142 / 147 |
| New, 1 s, same cases | 45 | 50 | 80 | 5 | 175 / 175 |
| Original, 2 s, all timing cases | 146 | 74 | 0 | 0 | 55 / 55 |
| New, 2 s, all timing cases | 147 | 69 | 2 | 2 | 39 / 40 |

“Beatable” means at least one of the tested scripts won outright. The first two rows have 180 paired starts and 540 games per seat. The last two have 220 paired starts and 660 games per seat. These are different samples. Compare maps within a row pair.

Moving the food mainly increased the number of starts where the **same** reply wins either way. At two seconds between inputs, none of the scripts could beat *either* opening in 147 of 220 starts on the candidate. The opening then mostly predicts difficulty. Players need a viable response before they can make a meaningful choice. Only the first red order changes in this test. After that the normal AI can switch back to its preferred route.

## The counterexample

In Nightfall with the pantry bonus, seed 3 on the left and seed 14 on the right, only the brood rush beat a clover opener. Only fast sugar beat the plum opener. Moving the shared sources 16 pixels closer together on each side and both insects 16 pixels farther out removed both reversals at the same timings. The Rush with the pantry bonus on seeds 5 and 16 lost its two reversals after an eight-pixel shift. The paired seeds have identical weather and opposite pickup priority. Across six small symmetric rearrangements, none of 120 paired starts required switching replies. Each rearrangement used just one weather case, both pickup priorities and both seats.

The apparently even 175 / 175 also hides differences. In 37 of 90 held-out seed and mission combinations, swapping seats changed at least one winning set. All five reversals occurred on only one seat for their specific seed. The two-second reversals on the candidate were a different timing pair, seeds 1 and 12. The map has no reliable, seat-independent cue yet.

## Method

The native [test](reversal.rs) reuses the same Split, Pack and Near decisions as the prior active-steering comparison. Near keeps ten sugar in reserve. Each script gets its own observation with the seed masked. The opening scout move is visible on the game board. Only the evaluator checks its direction at one second. The player first acts at that point and then every one or two seconds. The rival keeps its mission cadence. Comparing separate scripts measures opportunities to react. It does not show that a human or the AI actually recognized them.

Nine left-right symmetric candidates crossed three clover/plum distances with three mirrored insect placements. On seeds 0, 1, 2 and 7 the best two each produced one reversal out of 40. The smaller sum of absolute seat gaps across policy and opening pairs broke the tie. The selected coordinates were clover (600, 334), plum (600, 688), insects (258, 235) and (942, 235). The 18 remaining seeds were withheld from selection, although the 22 seeds repeat 11 weather schedules with alternating pickup priority. The six offset tests used fresh geometries. These deterministic cases are not independent player observations.

The next comparison should hold both openings long enough for the rival's workers to arrive and queue. Check whether switching wins on both pickup priorities at two-second intervals. Keep the first-order-only rival as a control.

## Reproduction

From this folder run the following. The filter skips the earlier study and unrelated tests included from the balance harness.

```sh
mkdir -p target
rustc --edition=2024 --test -O reversal.rs -o target/reversal
target/reversal reversal_ --nocapture --test-threads=1
```

There are 7,920 matches across 2,160 pilot games, 1,080 held-out candidate games, 1,320 original map controls, 2,640 slower games and 720 offset games. Each mask adds 1 for brood rush, 2 for fast sugar and 4 for reserve flank. The two masks correspond to the clover and plum openings respectively.
