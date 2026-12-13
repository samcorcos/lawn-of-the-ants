# Recheck a trail or keep exploring?

**Leave this decision with the player.** On 128 fresh maps in both seats, sending a scout back turned 18 losses into wins and 15 wins into losses. Two draws changed too, one in each direction. Most outcomes stayed the same. The choice has consequences, but the player still needs a way to judge them.

## Two replays worth watching

At tick 915 (30.5 seconds) both left-seat scouts face the same next exploration order, `(1350,1870,0)`. Their last sighting of a caterpillar is almost 18 seconds old. Both reversals also occurred from the opposite seat.

| Map | Last sighting | If you keep exploring | If you turn back |
|---|---|---|---|
| 115 | 24 protein at (1954,1026) | Lose at tick 2039 with 36 sugar. First fresh report shows zero protein at tick 1920. | `(1741,1156,0)` reveals four protein at tick 1125. Win at tick 1966 with 41 sugar. |
| 144 | 20 protein at (1879,1043) | Win at tick 2369 with 40 sugar. | `(1669,1177,0)` confirms all 20 at tick 1110. Lose at tick 2442 with 38 sugar. |

These are illustrative cases selected after the run. Age alone gives very little guidance here. Look for a visible rival procession and compare the stale count with what workers are already bringing home. Ask a player to predict whether the rival can empty the patch before the next arrival. That cue still needs a separate test.

## What changed

The two copies run the same map, seat, opponent, allocation policy and half-second decision cadence. The test controller uses the Center waypoints from [balance.rs](balance.rs) relative to home. It takes a waypoint when the scout is idle unless the production policy orders brood. All other orders use [rival.rs](rival.rs). The opposing colony uses that unmodified policy throughout. Each controller gets only its own filtered observation.

At the first eligible move to unexplored ground, one copy substitutes a single scouting destination for that waypoint. Both advance the same waypoint counter. The replacement takes the scout within about 250 pixels of the nearest previously seen finite patch that was still stocked, is out of view, and was last seen at least 15 seconds ago. Its location must be at least 420 pixels from the scout and 450 from the exploration destination. Both orders avoid the 72-pixel collection radius of every known patch. The runner asserts the same proposed orders for both colonies up to and including that decision. Afterward both copies use the same policy, which can react differently to the changed situation.

## Results

Each row covers 128 seeds in both seats, 256 paired decisions and 512 games. A seat swap checks symmetry. Count the two views of each map together when reasoning about uncertainty. Every pair reached a decision and every recheck got a fresh report. Earlier includes cases where continued exploration never refreshed the report. Lower compares the first refreshed count after turning back with the original sighting.

| Seeds | Minimum age | Exploration wins | Recheck wins | Loss → win | Win → loss | Earlier | Lower |
|---|---:|---:|---:|---:|---:|---:|---:|
| 0–127 | 5 s | 186 | 192 | 20 | 14 | 203 | 0 |
| 0–127 | 10 s | 186 | 192 | 21 | 16 | 224 | 18 |
| 0–127 | 15 s | 186 | 207 | 31 | 10 | 232 | 20 |
| 128–255 | 15 s | 210 | 214 | 18 | 15 | 234 | 27 |

We tried three thresholds on the first maps and kept 15 seconds for the second set. Its apparent advantage shrank there. On those fresh maps, left-seat wins moved from 104 to 107, right-seat wins from 106 to 107. Draws explain differences between net wins and the two reversal columns.

The five-second run is a warning. No first refreshed count fell, yet outcomes changed. A detour alters timing, other discoveries and what the rival sees. Workers can also refresh a patch independently. This experiment measures the effect of the scouting order as a whole. It cannot isolate how much a new stock count helped or establish human enjoyment. It does not exercise the browser's standing orders or introduce an aphid mechanic.

## Reproduce

Run from this directory with Rust 1.98.1 or a compatible stable toolchain.

```sh
rustc --edition 2024 -O --test revisit.rs -o /tmp/yard-revisit-tests
/tmp/yard-revisit-tests
rustc --edition 2024 -O revisit.rs -o /tmp/yard-revisit
for age in 5 10 15; do /tmp/yard-revisit 128 0 summary "$age"; done
/tmp/yard-revisit 128 128 summary 15
/tmp/yard-revisit 1 115 trace
/tmp/yard-revisit 1 144 trace
```

Arguments are seed count, first seed, output mode and minimum age in seconds. The default age is 15. Summary rows give exploration outcomes and columns give recheck outcomes (1 win, 2 timeout, 3 starvation, 4 rival win, 5 draw). Detail adds both orders, the first refreshed report sampled every 15 ticks, final tick and stores in sugar, protein, brood order. Trace adds both seats' commands for each copy. Omitted ticks have no orders. Each second is 30 ticks.
