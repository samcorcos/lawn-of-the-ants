# Should the colony leave home?

**Keep the escort cost in the playable experiment.** With three escorts, consolidating at home and founding early each won about 60% against the other two approaches. With no escorts, founding early won 77%. Waiting until the second brood won only 30% with escorts, though on some maps it was the only winning choice. The next test is whether a player can spot those maps before committing.

## Test

The [design review](https://github.com/samcorcos/lawn-of-the-ants/issues/22) asks whether expansion can reverse a sensible decision, whether any single plan wins over 75% overall and whether a simpler relay would do. The [native experiment](planter_study.rs) plays the same race to 70 sugar, 12 protein and three broods within 300 seconds in each condition.

- **Home** disables both founding commands for that seat. Home against Home removes the choice for both players. The two rulesets must then produce identical orders and measured results.
- **Early** commits on the first legal opportunity. **Late** does the same after two completed broods. Both choose the site with the most potential distance saved, weighted by the last observed stocks. Neither retries a failed expedition.
- **Relay** keeps the same provisions and travel speed. Removing the escorts also removes assembly delays and the initial workforce at the new hub. This comparison tests the bundle of labor effects.

One pilot scouts the center first, the other sweeps a flank. They share a food allocator and issue at most one command every two seconds from their own filtered view. A pilot must spend a decision to move its scout, adjust a crew, raise brood or dispatch. No player fallback, production rival or map seed enters their decisions. Across 64 maps (512–575), swap both circuits between seats and run all nine plan pairings with and without escorts. This yields 2,304 games, each reported from both seats. The independent map count is 64.

On development seeds 320–351 the original short scout circuits and small clover crews left 136 of 576 planter games without a winner. Extending both circuits and keeping enough workers to harvest regrowth brought that to two in the revised simulation. The pilots were then fixed for the new 64 maps. These scripted tests cover specific tactics. They cannot establish human comprehension or competitive AI.

## Results on new maps

Each policy had 512 starts against a different plan per ruleset, 256 on each side. Exclude same-plan matchups from the dominance test to avoid pulling the rate toward 50%. The two opposing rows count the two seats of the same game.

| Plan | Wins with escorts | Left / right wins | Wins without escorts | Dispatches with escorts | Sites secured | Mean food via secured hub |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 309 (60.4%) | 154 / 155 | 247 (48.2%) | 0 | 0 | — |
| Early | 305 (59.6%) | 151 / 154 | 395 (77.1%) | 512 | 508 | 73.2 |
| Late | 153 (29.9%) | 75 / 78 | 124 (24.2%) | 512 | 418 | 29.1 |

No plan with escorts cleared 75% overall or within any of the three horizontal planter offsets pooled over opposing plans. Some narrower matchups were lopsided. Against Late on the flank, Early on the direct circuit won 102 of 128 games (79.7%). Late lost 90 site races and four more games ended before it could settle or be turned back. Across all 1,152 games per rule, the planter race timed out once and the relay twice. No colony starved.

### What changes when founding is removed?

Hold the opponent at Home and compare the same map, seat and opening. In 256 comparisons Early changed 31 losses into wins and 44 wins into losses. Late gained 18 and lost 58. Both alternatives changed a subsequent ordinary order in every comparison, excluding the dispatch step itself. Early traded a 5.1 percentage point deficit against Home with escorts for a 19.1 point advantage without them. The approximate standard errors were 3.7 and 4.2 points respectively, using the sample deviation of the 64 per-map mean win differences divided by eight.

Against Home there were 28 cases where only Home won, 25 where only Early won and 12 where only Late won. In these three right-seat flank examples every expedition succeeded. The results show why a successful march alone cannot be the victory condition.

| Map | Only winning plan | Final sugar for Home / Early / Late | Food delivered through Early / Late hub |
| --- | --- | --- | --- |
| 521 | Home | 70 / 59 / 63 | 64 / 40 |
| 518 | Early | 46 / 70 / 48 | 96 / 24 |
| 512 | Late | 69 / 63 / 71 | 64 / 48 |

These examples are now regression cases. Keep future validation maps separate. Before adopting the rules, test whether new players can see the likely payoff, recognize an opposing caravan and find both nests. In particular, ask whether waiting for a larger workforce ever feels worth the lost harvest time.

## Reproduce

Run from this directory with stable Rust. The default arguments are the 64-map sample above.

```sh
mkdir -p target
rustc --edition=2024 -O --test planter_study.rs -o target/planter-tests
target/planter-tests
rustc --edition=2024 -O planter_study.rs -o target/planter-study
target/planter-study 512 64 > target/planter.csv
awk -F, 'NR>1 && $5!=$6 {k=$2" "$5; n[k]++; w[k]+=($7==1)} END {for(k in n) print k,w[k],n[k]}' target/planter.csv | sort
```

Rows use 30 ticks per second. Result codes are 1 win, 2 timeout, 3 starvation, 4 opponent win, 5 draw. An absent dispatch or changed ordinary order is −1. A missing settlement time is zero. Deliveries count food units. The changed tick compares each pilot's orders with its Home against Home control while both runs are active.
