# Does delegating depleted trails make slower play competitive?

**Keep the clover fallback optional. The timing problem remains.** On 128 fresh maps, letting Sweep issue one command every two seconds instead of every half second cost 126 wins in 256 games. Giving the slower script a standing fallback added eight net wins. For Ring the corresponding counts were 109 and two. With the fallback available at both speeds, the gap was still 120 wins for Sweep and 112 for Ring.

## What changed

This [issue 17](https://github.com/samcorcos/lawn-of-the-ants/issues/17) experiment holds the Yard v1 world, opponent and [original policies](findings.md) fixed. Sweep crosses the middle early and gives plum extra weight. Ring circles home first. Within each policy, only the manual command interval (15 or 60 ticks) and the existing fallback switch vary. A single decision opportunity covers scouting, changing one assignment or starting brood. The production rival keeps its usual half-second interval. All controllers use their own filtered observations.

The native harness mirrors the browser's discovery list and order queue. Set the starting clover as the standing destination before play. Starting a transfer requires a known empty finite trail with assignments, food last observed at the destination and no pending manual action. Recall one worker from the first eligible trail in discovery order, then try the assignment next tick before queued manual actions. Allow another recall after one second. Scout movement can occur simultaneously. Clover never triggers withdrawal. Automatic recruitment remains enabled in every run.

We paired seeds 128–255, disjoint from the original 0–127 study, in both seats for 2,048 games. All 1,024 runs without fallback matched the corresponding Sweep, Pace, Ring or Slow rows from `balance.rs` on outcome, reported time, commands, discoveries, stores and completed broods.

## Results

Wins are out of 128 per seat. Sweep drew once per two-second condition. All other games were decisive. The last four columns are means per match. Route orders count manual additions and recalls. Transfers count automatic assignments to clover. Empty time sums worker-seconds assigned to known depleted finite sources, including workers still completing earlier trips. It measures outdated assignments, which can overstate lost labor.

| Policy | Interval | Fallback | Left wins | Right wins | Route orders | Transfers | Empty time | Sites found |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| Sweep | 0.5 s | Off | 86 | 89 | 67.59 | 0 | 1.89 | 9.21 |
| Sweep | 0.5 s | On | 87 | 90 | 66.88 | 1.34 | 0.42 | 9.21 |
| Sweep | 2 s | Off | 24 | 25 | 30.72 | 0 | 22.61 | 9.21 |
| Sweep | 2 s | On | 28 | 29 | 30.39 | 2.39 | 1.63 | 9.21 |
| Ring | 0.5 s | Off | 58 | 58 | 87.39 | 0 | 3.32 | 8.07 |
| Ring | 0.5 s | On | 60 | 61 | 86.94 | 1.79 | 0.92 | 8.06 |
| Ring | 2 s | Off | 3 | 4 | 30.84 | 0 | 52.22 | 7.95 |
| Ring | 2 s | On | 4 | 5 | 30.24 | 4.43 | 5.60 | 7.96 |

Slower input without fallback reduced wins by 49.22 percentage points for Sweep and 42.58 for Ring. Standard errors were 4.67 and 4.37 points, using the mean paired win change across both seats on each map as one observation. At two seconds, fallback gained 13 wins and lost five for Sweep (+3.12 points, SE 2.27) and gained three and lost one for Ring (+0.78 points, SE 0.96). Those small effects remain uncertain. The large reduction in empty assignments saved less than one manual route order per game on average.

## Two cases to replay

Use Sweep, the left seat and two-second input. The tests pin both reversals.

- On seed 143, the colony lost with 38 sugar. Four automatic transfers let it finish with 41 sugar at 78.83 seconds. It found 11 sites in both runs.
- On seed 227, the colony won with 41 sugar. Six automatic transfers cut empty assignment time from 40.63 to 8.27 worker-seconds, yet the colony lost with 36 sugar and 26 protein. A faster redirect can still leave the wrong mix of stores.

These scripts are timing probes. People can pause, issue bursts or choose a different destination. The experiment cannot isolate whether delayed scout moves, route edits or brood commands cost the most wins. Next, keep scouting and brood timing fixed while varying only assignment delay. Ask players to point out which orders they would have issued sooner.

## Reproduce

Run single-threaded from this directory. Arguments are first seed, seed count (1–512) and optional `csv`. CSV side 0 is left. Results 1, 4 and 5 mean win, rival win and draw.

```sh
rustc --edition 2024 -O cadence.rs -o /tmp/yard-cadence
/tmp/yard-cadence 128 128
/tmp/yard-cadence 143 1 csv
/tmp/yard-cadence 227 1 csv
rustc --edition 2024 -O --test cadence.rs -o /tmp/yard-cadence-tests
/tmp/yard-cadence-tests --test-threads=1
```
