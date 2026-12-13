# Does a standing crew make time to scout?

**Keep Manual as the default and test Bulk before adopting Hold.** Hold reduced the number of edits at both decision speeds. Its win advantage for a slow pilot disappeared when its automatic adjustments were also slow. An early commitment can leave escorts too far from home to reach the planter first.

## Matched comparison

The [review of standing orders](https://github.com/samcorcos/lawn-of-the-ants/issues/28) flagged a timing problem in the [earlier study](crew.md). This [test](crew_study.cjs) runs the actual [client scheduler](crew.js) against the Rust expedition compiled to WebAssembly. The left seat uses the normal browser exports. A test adapter for the other seat runs the same rival against that seat's pilot. The rival always issues at most one command per half second from its filtered view.

Use 48 seeds, 820–867, held out from the prior experiments, each in both seats and eight conditions. We reran this sample after fixing Hold to wait for pending first deliveries before releasing a recall. Only the corrected run is counted. Of these maps 12 use the original distribution, 14 move the big plum to the edge, 12 move the large insect and 10 move both. The player policy cannot read the seed or [layout variant](mix_study.md). It tries to found at the first opportunity, does not retry, and prioritizes two central scout moves before balancing searches along the edges with route edits. It assigns workers by supply, distance, congestion and brood needs. At most one player decision can occur per interval. A target selection or release counts as one edit. Direct worker adjustments use free workers and avoid forcing another trail to lose one.

The default helper may make one adjustment every 0.5 s. To isolate its speed we also limit it to one every 2 s for the slower pilot. Manual has no helper. A scout move can coincide with an adjustment. Brood and expedition commands take precedence. The global fallback stays off.

## Results

All 768 games ended decisively. Each row has 96 starts, including 72 on edge-rich layouts. The last four columns are means per game. The food column counts known patches at 60 seconds.

| Mode | Player interval | Helper interval | Wins left + right | Edge wins | Route edits | Automatic adjustments | Scout commands | Food patches |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Manual | 2 s | — | 2 + 2 | 4 | 44.14 | 0 | 7.93 | 8.32 |
| Bulk | 2 s | 0.5 s | 4 + 4 | 8 | 40.42 | 66.71 | 8.98 | 9.17 |
| Hold | 2 s | 0.5 s | 6 + 7 | 9 | 37.44 | 87.98 | 9.52 | 9.42 |
| Bulk | 2 s | 2 s | 3 + 3 | 4 | 42.73 | 45.64 | 7.94 | 8.42 |
| Hold | 2 s | 2 s | 3 + 3 | 4 | 35.84 | 50.00 | 9.76 | 9.36 |
| Manual | 0.5 s | — | 18 + 17 | 28 | 107.32 | 0 | 13.50 | 12.06 |
| Bulk | 0.5 s | 0.5 s | 19 + 17 | 29 | 101.00 | 107.14 | 13.56 | 12.06 |
| Hold | 0.5 s | 0.5 s | 12 + 11 | 19 | 68.65 | 110.54 | 14.51 | 12.20 |

At two seconds with the default helper, switching from Bulk to Hold turned seven losses into wins and two wins into losses. The change was +5.2 percentage points with an approximate standard error of 4.3 points. With both intervals at two seconds it was 0.0 ± 4.2 points. With both at half a second it was −13.5 ± 5.5 points. These errors use the 48 map-level means of the two paired seat differences. The smaller changes are uncertain.

At two seconds with the default helper, Hold saved 3.0 edits versus Bulk but issued 21 more automatic adjustments. Mean time walking the scout toward ground waypoints rose from 57.05 to 57.64 seconds. Some scout commands go to known food instead. Neither movement time nor edits measure a person's attention, menu clicks or enjoyment. This pilot always sends a caravan. Its low win rate warrants comparison with a player who chooses when to stay home.

## The cost of waiting for escorts

On seed 867 with two-second decisions and the default helper, the pilot made 45 route edits with Bulk and 46–47 with Hold. In both seats each dispatch was accepted on tick 541. Bulk started marching on tick 626, secured the planter on tick 1085, moved 90 food through the daughter and won with 71 sugar. Hold started marching on tick 1124 and lost the site on tick 1583. It finished with 28 sugar on the left and 21 on the right. Crew reservations were respected. The workers needed to get home before they could leave.

In the left seat, Hold added workers on six stale reports and made 16 protein additions. Bulk made three and nine respectively. The two categories can overlap. The game attributed about 204 worker-seconds to Hold assignments on protein or stale reports versus 93 for Bulk. These count assigned slots over time. They do not establish which individual order caused the loss.

Before adoption, check whether players can recognize that assembly delay, release an expensive commitment and explain why the race reversed. Compare actual time issuing orders, discovery and voluntary retries. Remove Hold if Bulk handles the workload without the extra risk, or if players cannot recognize and correct a costly plan.

## Reproduction

Run with Node and Rust's `wasm32-unknown-unknown` target installed. The trace command replays just one seed with phase transitions and assignment summaries on standard error. It adds no fresh evidence.

```sh
mkdir -p target
node crew_study.cjs 820 48 > target/crew-study.csv
CREW_TRACE=1 node crew_study.cjs 867 1 > target/crew-867.csv
awk -F, 'NR>1 {k=$4" "$5" "$6; n[k]++; w[k]+=($7==1); e[k]+=$9} END {for(k in n) print k,w[k],n[k],e[k]/n[k]}' target/crew-study.csv | sort
```

Intervals and durations in the CSV are ticks at 30 Hz. Seat 0 is left. The helper interval is zero for Manual. Result 1 is a win and 4 a rival win. Releases are included in edits. `tag_ticks` is the sum of time on all tracked assignment slots. The trace uses discovery numbers rather than hidden site identifiers.
