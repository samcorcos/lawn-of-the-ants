# Should a passing ant count as competition for food?

**Keep this experiment out of the live planner.** At one decision every two seconds, filtering traffic changed orders on ten starts and changed zero outcomes. At half-second decisions, the direction filter won five more races than unfiltered traffic, but lost five previous draws and still fell one win short of hiding contact reports entirely. Simply discounting loaded ants gave the same aggregate results as hiding reports. None of these comparisons shows players can read a useful opportunity.

| Player reports | Half-second wins / draws / losses | Starts with a changed order | Two-second wins / draws / losses | Starts with a changed order |
|---|---|---:|---|---:|
| Observed · original V1 | 15 / 20 / 29 | 0 | 7 / 0 / 57 | 0 |
| Masked · no direct contact reports | 21 / 14 / 29 | 58 | 7 / 0 / 57 | 20 |
| Empty · discount loaded ants | 21 / 14 / 29 | 37 | 7 / 0 / 57 | 8 |
| Heading · also discount likely passersby | 20 / 14 / 30 | 49 | 7 / 0 / 57 | 10 |
| Once · take the first order changed by Heading, then resume Observed | 19 / 17 / 28 | 49 | 7 / 0 / 57 | 10 |

## What the comparison isolates

The [native harness](skirmish_intent.rs) uses the same 32 development seeds 60000–60031, both seats, default expedition layout and contact mask as the [sight study](skirmish_sight.md). Each row covers 64 starts per pace. Seats share maps. All five runs use the [playable opponent](skirmish_ai.rs) with its ordinary local observations every 15 ticks. Only the input to the player-side [V1 planner](rival.rs) changes. It can issue one order every 15 or 60 ticks at 30 Hz. Both players' baseline orders must agree through the first divergent decision. Once checks the same first change and then allows both players to respond to the resulting world. Neither filter changes rules, game state or what the rival sees.

- The unfiltered traffic count includes visible surface ants within 150 pixels of each known site. Masked removes rival ants, nest, convoy reports and patch pressure, retaining terrain, stock and legal orders.
- Empty subtracts visible loaded ants from the traffic count. Heading additionally subtracts empty ants whose forward ray misses the 24-pixel pickup zone. Both filters operate on a copy of the player's current report. They use displayed positions, cargo and facing, with one pixel of slack for position rounding at both radii. A worker inside the pickup zone may be waiting. A worker outside it might turn. The test reads no routes or hidden stock.
- The filters were fixed before this comparison. The developer maps were previously seen. No challenge holdouts or human maps were used.

At half-second pace, Heading changed four losses to wins and one draw to a win against Observed. Five draws became losses. Against Masked it matched 63 outcomes and changed a single win to a loss. In the left seat of seed 60012 both filters made the same initial recall as Masked at tick 1470, changing action 31 to 29, yet only Masked won. In seed 60021 at tick 285, Heading changed assignment 14 to 10 and turned a draw into a loss. In seed 60027 at tick 2055, switching assignment 16 to 15 turned a loss into a win. In both latter cases substituting only the first change reproduced the outcome. These examples were selected after the run.

Before changing how the game presents a threat, test whether a player at an ordinary order pace can use the warning to protect a specific delivery. A visible worker's heading alone cannot justify redirecting a crew.

## Reproduce

Use this directory with Rust and Python 3. The CSV records both commands at the first change relative to Observed. A first tick of −1 means no change. Result codes are 1 for a win, 2 for a timeout, 3 for starvation, 4 for a rival win and 5 for a simultaneous finish. The script checks both controls against the earlier study, including end tick, order and scout counts.

```sh
mkdir -p target/intent
rustc --edition=2024 --cfg skirmish -D warnings -O --test skirmish_intent.rs -o target/intent/check
target/intent/check intent_tests
rustc --edition=2024 --cfg skirmish -O skirmish_sight.rs -o target/intent/sight
rustc --edition=2024 --cfg skirmish -O skirmish_intent.rs -o target/intent/run
target/intent/sight > target/intent/sight.csv
target/intent/run > target/intent/results.csv
python3 - <<'PY'
import csv
from collections import Counter
from statistics import median

def read(name):
    with open("target/intent/" + name + ".csv") as file:
        return [{k: (v if k == "mode" else int(v)) for k, v in row.items()}
                for row in csv.DictReader(file)]

def key(row):
    return row["seed"], row["seat"], row["cadence"]

controls = {key(r): r for r in read("sight")}
trials = {(key(r), r["mode"]): r for r in read("results")}
assert len(controls) == 128 and len(trials) == 640
for k, before in controls.items():
    for mode in ("Masked", "Observed"):
        for field in ("result", "end", "orders", "scout"):
            assert before[mode.lower()+"_"+field] == trials[k, mode][field]
for pace in (15, 60):
    keys = [k for k in controls if k[2] == pace]
    for mode in ("Observed", "Masked", "Empty", "Heading", "Once"):
        rows = [trials[k, mode] for k in keys]
        print(pace, mode, Counter(r["result"] for r in rows),
              median(r["orders"] for r in rows), sum(r["first_tick"] >= 0 for r in rows))
    for ref in ("Observed", "Masked", "Empty"):
        print(ref, "to Heading",
              Counter((trials[k,ref]["result"], trials[k,"Heading"]["result"]) for k in keys))
PY
```
