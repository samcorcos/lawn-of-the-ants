# How long can the colony play itself?

**First light can win unattended for its final 19.9 of 37.9 seconds.** It takes only two scouting choices. Both remaining tasks are predictable. Press **+ Clover** four times in two batches and **Raise brood** once. The entire plan can be written before the race. It never reads a rival move.

| Elapsed game seconds | 0 | 3 | 5 | 6 | 16 | 17 | 18 | 37.9 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| First light | Clover | Fly | + Clover | + Clover | Brood | + Clover | + Clover | Win |

## Bounds on player commands

Use a fresh race in the [campaign host](https://github.com/samcorcos/lawn-of-the-ants/blob/d80dd15/campaign/host.js), with the player on the left. Choosing a chapter, bonus or Begin occurs before the simulation runs and counts as **zero** gameplay commands. The first scout order starts both colonies. Count each scout, worker adjustment, brood request or fallback selection once, regardless of pointer or keyboard. Count automated transfers separately.

| Race | Seed | Lower bound with site buttons | Winning script | Automated transfers | Last order | Win | Unattended finish |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| First light | 4 | 3 | 7 | 0 | 18 s | 37.90 s | 19.90 s |
| The rush, pantry | 9 | 3 | 7 | 3 | 33 s | 46.17 s | 13.17 s |
| The rush, workers | 9 | 3 | 10 | 6 | 33 s | 45.43 s | 12.43 s |
| Nightfall, pantry | 14 | 3 | 23 | 0 | 78 s | 150 s | 72 s |
| Nightfall, workers | 14 | 3 | 41 | 0 | 129.5 s | 150 s | 20.5 s |

Winning scripts are upper bounds. Removing any single command after the opener while keeping all other timings fixed produced no further legal winning replay. In both Rush scripts, removing the clover fallback prevented the win. Nightfall with pantry uses the existing campaign test sequence. Workers uses a shortened Lean trace. Some inputs are half a second apart. These are native simulation trials, with client queuing and fallback logic reproduced locally. Human timing and other builds remain untested.

## Checks

* No one- or two-command win across **233,720 checks**, including delayed starts. Try each of four food buttons, then every legal second food, worker or brood command at each 30 Hz tick. An order queued during a return takes effect at the first idle tick, already tested. With a single discovered site, fallback has no other assigned source to move from. Check actual terminal wins, including starvation of the rival. Extra delayed starts are probes with time already running. Freehand waypoints, other meadows and resumed colonies fall outside this bound.
* No wins in **1,200** more runs with one sugar and one insect order in either sequence, second order at seconds 3–12, and brood requests whenever affordable on an available whole second. Try no fallback, fallback to the first site or fallback to the second as it opens. **329** runs made at least one automated transfer.
* Preserve the useful automation. Test whether a visible rival commitment changes the best use of the colony before second 18. A strong test would beat a fixed winning script in one rival opening while keeping it viable in another, with a readable counter in time. Requiring extra clicks alone would leave this problem intact.

## Reproduce

From this folder with a current Rust compiler, run the following. Omit `--all-ticks` to skip the slower timing sweep.

```sh
mkdir -p target
rustc --edition=2024 -O sparse.rs -o target/sparse
target/sparse --all-ticks
```

[Source and exact replay commands](sparse.rs) use half-second timestamps for the five winning scripts.
