# Does reacting to sightings help when order opportunities are equal?

**The current player-side planner gains no wins from contact reports at either pace on these maps.** At two seconds between decisions the reports changed its orders on 20 of 64 starts. No win, draw or loss changed. At half a second it changed course on 58 starts. Five losses became simultaneous finishes, five wins became losses and one win became a simultaneous finish. Frequent orders appear to matter more to this planner than its interpretation of red traffic. Human enjoyment and human performance remain untested.

| Time per decision | Player's reports | Wins / draws / losses | Median orders | Median scout orders |
|---|---|---|---:|---:|
| 0.5 s | Masked | 21 / 14 / 29 | 170.5 | 19 |
| 0.5 s | Observed | 15 / 20 / 29 | 172 | 19 |
| 0.5 s | First changed order only | 18 / 16 / 30 | 171 | 19 |
| 2 s | Masked | 7 / 0 / 57 | 55 | 16 |
| 2 s | Observed | 7 / 0 / 57 | 56 | 16 |
| 2 s | First changed order only | 7 / 0 / 57 | 56 | 16 |

## What changed the decision?

The [earlier study](skirmish_sparse.md) lacked a two-second comparison with reports enabled. This [paired study](skirmish_sight.rs) plays both seats on the same 32 standard expedition maps, developer seeds 60000 through 60031. The seats share maps. Leave reserved evaluation and human seeds untouched. Each player-side decision runs the same [V1 planner](rival.rs) with either the real local observation or a copy that removes opposing surface ants, traffic counts, nest and convoy reports. Both retain terrain, stock reports, legal actions and any competition visible indirectly through resource changes. The [playable rival](skirmish_ai.rs) observes its own side every 15 ticks in every trial. Orders count non-wait commands issued. Cadence fixes the spacing between decisions. The number of orders can vary.

The program checks that both sides propose identical baseline orders until the first player decision affected by a report. It reruns that first change alone, then continues on masked observations of the resulting world. Trials with no changed decision must finish identically and reuse the masked result. At the first difference, restoring patch traffic counts alone reproduced every changed order. Restricting the restored counts to visible, stocked sites with our workers away on that route reproduced 46 of 58 at half a second and 18 of 20 at two seconds. Those are the patch conditions for the [double chevron](skirmish_contact.js). The camera, rounded positions and clipping can still prevent a mark from being drawn. Passing ants and loaded returners can also contribute to traffic.

Two examples selected after the run, both left seat at half-second cadence:

- Seed 60021 at tick 285. Switching the assignment from action 10 to 14 changed a loss to a draw even when only the first changed order was allowed.
- Seed 60012 at tick 1470. Switching the recall from action 29 to 31 changed a win to a loss even with only that one substitution. Restoring traffic at sites meeting the double-chevron conditions alone left the original decision intact.

The [direction and cargo comparison](skirmish_intent.md) tested whether filtering likely passersby could beat both controls. Keep the existing planner until an alternative earns a change.

## Reproduce

Run in this directory. The CSV contains one paired row per seed, seat and cadence. Times are game ticks at 30 Hz. A first tick of −1 means identical commands. Results 1, 2, 3, 4 and 5 denote victory, timeout, starvation, opponent victory and simultaneous victory respectively.

```sh
mkdir -p target/skirmish
rustc --edition=2024 --cfg skirmish -O --test skirmish_sight.rs -o target/skirmish/check-sight
target/skirmish/check-sight sight_tests
rustc --edition=2024 --cfg skirmish -O skirmish_sight.rs -o target/skirmish/sight
target/skirmish/sight > target/skirmish/sight.csv
python3 - <<'PY'
import csv
from collections import Counter
from statistics import median

with open("target/skirmish/sight.csv") as file:
    rows = [dict((k, int(v)) for k, v in row.items()) for row in csv.DictReader(file)]
for pace in (15, 60):
    trials = [r for r in rows if r["cadence"] == pace]
    changed = [r for r in trials if r["first_tick"] >= 0]
    print(pace, len(changed), sum(r["traffic_sufficient"] for r in changed),
          sum(r["marked_sufficient"] for r in changed))
    for mode in ("masked", "observed", "once"):
        print(mode, Counter(r[mode+"_result"] for r in trials),
              median(r[mode+"_orders"] for r in trials),
              median(r[mode+"_scout"] for r in trials))
    print(Counter((r["masked_result"], r["observed_result"]) for r in trials))
PY
```
