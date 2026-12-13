# Should a scout always start in the middle?

**Use a separate draw for skirmish opening variety.** An early glimpse from the middle still gives a strong clue, but failing to see red at eight seconds now tells you almost nothing about the home row. Neither the size of the scoring gain nor the reduction in draws is convincing. This experiment measures scripted openings. Finding the entrance still needs a tactical purpose.

## Frozen mixed opening · seeds 97000–97511

[Match setup](first_sweep.rs) chooses either the regular route toward the nearest planter or a wide search of the outer frontier. It draws once with equal probability from a separate salted integer stream, independent of player actions, clover, occupancy and slot order. Both seats in a mirror match use the same style. The rival gets one bit and its own view. It never receives the seed. A numbered yard is repeatable, so someone who knows the yard can learn the opening. Yard 8 always uses the regular route.

Each map had a reference mirror, a wide mirror and a mixed mirror. Two further races per contender swapped the contender and reference between seats. Six short searches sent a scout to the center against each policy from each seat. In total this block contains 3,584 full games and 3,072 searches.

| Opening | Wins / losses / draws against reference | Score | Simultaneous finishes on opposite rows | Same row |
| --- | --- | --- | --- | --- |
| Reference | Both seats use reference | 50% | 79 / 265 | 1 / 247 |
| Always wide | 554 / 470 / 0 | 54.10% | 53 / 265 | 0 / 247 |
| Mixed | 478 / 446 / 100 | 51.56% | 76 / 265 | 0 / 247 |

The mixed rival drew wide on 246 of 512 yards. Left scored 234 wins, 228 losses and 50 draws, right 244 wins, 218 losses and 50 draws. The standard error of the mean score over 512 paired seat averages was 1.41 percentage points for mixed and 2.05 for always wide. Mixed broke 22 opposite-row mirror draws and introduced 19 new ones. There is little evidence of improvement on that measure. A fixed wide route scored higher but made the first sighting predictable again.

### What the central scout sees

Follow the [eight-second probe](roaming_study.md) to the decision and score which flank it would choose. Then **keep the scout at center** through 24 seconds to separate the delay in seeing red from the search path after turning. Sightings use the player's filtered observation each tick. For the first visible rival at eight seconds, choose the row nearest that rival. If none is visible, guess the scout’s own row.

| Rival | First contact at 6.77 s | At 7.37 s | At 10.80 s | Correct row at 8 s |
| --- | --- | --- | --- | --- |
| Reference | 494 | 530 | 0 | 1,024 / 1,024 |
| Always wide | 0 | 0 | 1,024 | 494 / 1,024 |
| Mixed | 258 | 274 | 492 | 768 / 1,024 |

The blind own-row guess got 494 right. All 532 positive reports against mixed indicated the correct flank. Among the 492 without a report at eight seconds, 236 guesses were right and 256 were wrong. This gives a scout a reason to wait 2.8 seconds longer for contact or return to its food earlier. The study does not establish that waiting helps win.

## Earlier controls · seeds 96000–96511

| Opening | Score against reference | Simultaneous finishes on opposite rows | Contacts at eight seconds |
| --- | --- | --- | --- |
| Reference | 50% | 67 / 241 | 1,024 / 1,024 |
| Near | 44.19% | 20 / 241 | 0 / 1,024 |
| Wide | 55.57% | 48 / 241 | 0 / 1,024 |
| Clover | 50.59% | 50 / 241 | 0 / 1,024 |
| Pivot | 49.66% | 81 / 241 | 454 / 1,024 |
| Direction | 52.25% | 55 / 241 | 524 / 1,024 |

Pivot also had one opposite-row mirror timeout. The direction test gave a useful spread of contact times, but **the player's clover predicted red's route on all 512 maps**. The layout reflects its food across both axes. That is why the subsequent style draw is separate from the food layout.

## Protocol

The [existing study](roaming_study.md) found 84 simultaneous wins on 258 diagonal starts and exactly two first-contact times in mirror matches. The [new harness](roaming_opening.rs) repeats the comparison on the same map for all policies. Each rival issues at most one order every 15 ticks from its own filtered view. Only the observer compares home rows. Opening waypoints below are for a northwest start, reflected east and south as needed.

- **Current** goes to (1800, 900).
- **Near** and **wide** go to (1450, 400) and (1550, 220) respectively.
- **Clover** chooses wide with at least 14 visible clover sugar, otherwise near. This tests whether a larger opening supply buys a longer search.
- **Pivot** starts wide. During the first four seconds, if a fly comes into view on the approach, it turns toward (1800, 900), spending that order on the turn.
- **Direction** goes wide only when the visible clover lies farther from the middle row than home. Otherwise it keeps the current opening.

Each policy resumes the same skirmish planner after its opening. No changed food, vision or victory rules. The waypoints came from exploratory coordinate sweeps on seeds 82000–82047 and 82100–82227. A preliminary sweep aborted some coordinates on timeout. All reported comparisons include timeouts. Seeds 83000–83511 informed the pivot test, then 84000–84511 informed the direction test. Direction was specified before running the 96000 block. The 50:50 mix and its salt were fixed before running 97000.


## Reproduce

From this directory, with current stable Rust, run

```sh
mkdir -p target
rustc --edition=2024 --cfg skirmish --test -O roaming_opening.rs -o target/opening-tests
target/opening-tests
rustc --edition=2024 --cfg skirmish -O roaming_opening.rs -o target/opening
target/opening 96000 > target/opening-controls.csv
target/opening 97000 > target/opening-mixed.csv
```

Each row records one run. For `versus` the seat is the contender, for `mirror` it is left, and for `probe` it is the central scout. In probe rows, policy names the opposing rival. `result_left` uses the engine's codes (1 win, 2 timeout, 4 loss, 5 simultaneous win). `double_score` is 2 for a seat win, 1 for a timeout or simultaneous finish and 0 for a loss. Both fields are zero for a probe. Average both seat scores per seed before calculating standard errors. `sight`, `other_sight` and `end` are ticks at 30 Hz, zero for missing contact. `flank` scores the report at eight seconds with 1 for correct, −1 for incorrect and 0 for no contact. Count an own-row fallback as correct when `flank` and `opposite` are both zero.
