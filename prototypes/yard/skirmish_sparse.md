# How long can a planter race run unattended?

**A player can stop issuing orders after one minute and still beat V1 on the opening layout.** The shortest winning script found here uses 19 commands and only five scout destinations. It wins after 95.87 seconds on the left of seed 7. The experimental rival beats the same inputs at 97.10 seconds. The existing expansion replay still beats both rivals and needs no input in the last 35.8 seconds against the candidate.

## Replay the 19 orders

Times are elapsed game seconds. Coordinates are destinations on the starting map. Add one worker to the nearest known stocked patch of the named kind, measuring from the daughter nest once it opens. Use the last stock report even if the patch has gone dark. The script reads no opposing ants or orders.

| Seconds | Orders in sequence |
| --- | --- |
| 0, 1, 2, 3 | Walk to (700, 700), add clover, add fly, add fly |
| 4, 5, 6 | Walk to (1800, 640), add fly twice |
| 12, 15, 16, 17 | Walk to (1760, 2100), found north, add caterpillar, fetch caterpillar at (1738, 1733) |
| 26, 28, 43, 45 | Add plum, brood, add plum, brood |
| 47, 54, 58, 60 | Walk to (600, 200), add fly, brood, add plum |

Both rivals faced the same player commands. At 54.5 and 75 seconds the candidate sent its scout to contested patches in place of the worker orders V1 proposed in those states. The player's final sugar fell from 70 to 62. Protein stayed at 16 with three broods. Moving one order a second earlier or later produced 16 variants with no collisions or skipped orders. Ten still beat V1. None beat the candidate. This script was tuned on seed 7. It is an upper bound on inputs.

## Can the player ignore scouting or brood?

| Player | Seed 7 against V1 | Seed 7 against candidate | Held-out W/D/L vs V1 | Held-out W/D/L vs candidate |
| --- | --- | --- | --- | --- |
| One clover worker, never scout | Loss | Loss | 0/0/64 | 0/0/64 |
| Fixed script without brood | Loss | Loss | 0/0/64 | 0/0/64 |
| V1 with brood unavailable | Loss | Loss | 0/0/64 | 0/0/64 |
| Fixed script, scout only through second 12 | Loss | Loss | 0/0/64 | 0/0/64 |
| Fixed 19 commands | Win | Loss | 0/0/64 | 0/0/64 |
| [Expansion replay](planter_test.cjs), brood when eligible after founding | Win in 86.27 s | Win in 96.80 s | 0/0/64 | 0/0/64 |
| Adaptive V1 | Loss | Loss | 6/52/6 | 18/28/18 |
| V1 without sightings of rival ants or convoys | Loss | Loss | 10/37/17 | 20/19/25 |
| Same, one order per two seconds | Loss | Loss | 2/0/62 | 6/0/58 |
| Same slower pace, at most four scout orders | Loss | Loss | 0/0/64 | 0/0/64 |

The normal goal needs three broods. Omitting brood left 98 sugar and 36 protein against V1 on the opening map, enough food to win but no family. The clover worker never exposed protein. Rival starvation can award a win without meeting the goal. No opponent starved in these runs. Other tactics remain possible.

**The scripts depend heavily on that first layout.** Across seeds 14400–14431, the fixed script skipped unavailable orders in 62 of 64 races against each rival. The expansion script skipped orders in 60 of 64. Count skips as missed opportunities, with no retargeting or retries. Losing after moving resources says little about the value of reading a rival. The final three controls were added after seeing those failures on the same sample. They keep the visible stock reports, remembered terrain and legal planter actions, hiding only the opposing ants, nest and convoy reports. In the last row, after four scout orders the scheduler treats the scout as busy and can spend those turns on the colony instead.

Ignoring the rival directly still produced some victories, but the slower pilot needed a median of 17 scout orders. Against the candidate, that pilot won three races from each seat. With only four scouting orders it lost every race. The full-speed version won more outright than unmodified V1 but also lost more often as fewer games ended in a draw. The scripts leave a real risk that frequent crew changes matter more than reading competitors. These automated races do not measure human attention or enjoyment.

## Reproduce

Run from this directory. The [native study](skirmish_sparse.rs) uses `World::expedition` with the opening seat on seed 7 and both seats on 32 other seeds held out from script tuning. Rotate waypoints and planter choice with the seat. Each opponent gets its filtered observation every half second. The 64 races per cell share 32 maps. Adaptive V1 is a software benchmark. Wins exclude simultaneous finishes.

```sh
mkdir -p target/skirmish
rustc --edition=2024 --cfg skirmish -O skirmish_sparse.rs -o target/skirmish/sparse
target/skirmish/sparse
```
