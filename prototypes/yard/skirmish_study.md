# When should the rival personally contest a patch?

**Try the diversion in a playtest. Keep the regular rival as a control.** In 1,536 matched races it turned 51 losses into wins and 39 wins into losses. Most of the scoring gain came from breaking draws against a copy of the regular rival. We have no evidence yet that a human can read the decision in time.

## Two cases to show a player

On the standard layout against Flank, pause at tick 1665 (55.5 seconds). Both plums have 32 sugar. In both cases one diversion returns four extra sugar from that patch. Ask what the scout gives up and whether the opponent could spot the change. These comparisons held in both seats. Coordinates here use the right seat for the reacting rival.

| Seed | At the decision | Regular rival → reacting rival |
| --- | --- | --- |
| 8065 | Two opponents by the plum at (1779, 1034). The scout replaces a wait. The left seat sees the plum but the approaching scout is still hidden. | Loss → win. Eight sugar from that patch becomes twelve. |
| 8072 | One opponent by the plum at (1876, 1013). The scout replaces a worker assignment. The left seat sees both scout and plum. | Win → loss. Four sugar becomes eight. |

For a visible challenge that pays, try 8088 against Home at tick 2295 (76.5 seconds). The left seat has four workers traveling on the plum route at (1214, 2144) and can see the right scout. Contesting yields four sugar instead of zero and flips the loss into a win. These examples were selected after the study. The changed order also affects scouting, labor and later responses. The comparisons cannot establish that any particular load caused the win.

## What changed

After committing a caravan, the [candidate](skirmish_ai.rs) can interrupt an ordinary command to lead a first trip to a nearby finite patch. It requires live sight of the patch and a rival within 150 pixels of it. Both pilots act once per 15 ticks using their own filtered observation. The harness checks identical proposed orders through the first divergence. A third run allows just that first diversion, then restores V1. When no orders differ, it verifies the same finish and reuses the result.

Replayed after removing underground nurses from surface observations on both sides. This changes the earlier 52 reversals in favor and 40 against to 51 and 39. The replay reuses the evaluation maps.

Each row covers seeds 8064–8127, all four [layouts](mix_study.md) and both seats. These maps were held out from policy selection. V1 is the unchanged rival. Home scouts near home first and never founds. Flank sweeps the outer pockets and claims the nearest eligible planter at its first opportunity. Both use six scripted scouting waypoints and V1's worker and brood logic.

| Opponent | Races with a diversion | V1 wins / losses / draws | Full wins / losses / draws | Loss → win | Win → loss |
| --- | ---: | --- | --- | ---: | ---: |
| V1 | 316 | 40 / 40 / 432 | 199 / 148 / 165 | 11 | 6 |
| Home | 273 | 245 / 265 / 2 | 252 / 260 / 0 | 22 | 15 |
| Flank | 279 | 266 / 246 / 0 | 266 / 246 / 0 | 18 | 18 |

A win earns one point, a simultaneous finish or timeout half. Four V1 mirror timeouts are included in draws. V1 earned 768 points, the first diversion alone 798 and the full policy 799.5. The full gain averaged 2.05 percentage points (paired SE 1.22 across 64 seed means). The plum-outside layout lost 5.5 points in 384 races. Only 22 outcomes changed between one diversion and the full policy.

At the first change the opposing seat saw the scout and target together in 432 of 868 races, including 263 with workers on that route. This is one instant, not a measure of how much warning the player gets. The opposing observation is checked after both commands are chosen. Never expose an unseen order to explain the AI.

## Reproduce

Run from the yard directory. Optional arguments are first seed and count. Each CSV row pairs the same seed, map, seat and opponent. Times are ticks at 30 Hz. Results 1–5 mean win, timeout, starvation, opposing win and simultaneous finish. A fork of −1 means no change. Food columns count final deliveries from the first contested patch only.

```sh
mkdir -p target/skirmish
rustc --edition=2024 --cfg skirmish -O --test skirmish_study.rs -o target/skirmish/tests
target/skirmish/tests
rustc --edition=2024 --cfg skirmish -O skirmish_study.rs -o target/skirmish/run
target/skirmish/run > target/skirmish/held.csv
target/skirmish/run 8065 8 > target/skirmish/examples.csv
```
