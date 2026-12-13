# Will the plum still pay for the march?

**Drop the extra arrival forecast.** It rescued one known late expedition, but a simple stock threshold did the same. On 64 fresh seeds the forecast scored three fewer points than that threshold across 2,560 matched races. The difference is too small to tell which plays better. Leave the playable rival unchanged.

## Decision

The rival spends 10 sugar and 4 protein and ties up three workers to establish a daughter nest. [Mixed](adapt.md) wants an estimated 20 sugar and 8 protein substantially closer to the planter. [Cargo](adapt_reserve.md) can waive the local protein requirement when its pantry and returning loads cover the required reserve. It can commit to a small plum harvest late enough that little remains on arrival.

Test **only that waiver**. Leave every site Mixed accepts alone. If Cargo alone approves a site, compare two filters.

- **Arrival** advances the age of the current food reports by the march time, rounded up to whole seconds using integer distance and 82 pixels per second. Apply the same 45-second freshness discount, committed workers and visible competitors as Cargo. Require 20 estimated sugar after the discount. The planner sees the original clock and only the acting seat's observation. It receives no future sighting, rival destination or hidden stock.
- **Thirty** removes that projection. Require 30 estimated sugar now. This approximates the effect of a 15-second march on a fresh report. It can disagree with Arrival when a report is stale or the planter is farther away.

The original rival still selects among allowed sites or issues an alternative order. Both filters can reconsider later. A player can see the same clues in the age of a plum sighting, traffic on the trail and the remaining walk. The estimate measures confidence in the report. It cannot predict exact depletion or the delay while waiting for workers to return.

## Matched races

Both seats had one order every two seconds. Each arm played seeds 5760–5823 on all four [layouts](mix_study.md), both seats, against the same five frozen opponents from the Cargo study. These were V1, Mixed, first legal dispatch, stay at home and a flank-first V1 scout. No tuning on this batch. A win earns one point, simultaneous finishes and mutual timeouts earn half. No colony starved.

| Arm | Wins | Losses | Simultaneous | Timeouts | Dispatches | Turned back | Points |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original (V1) | 614 | 792 | 1,140 | 14 | 2,494 | 146 | 1,191 |
| MixedOnly (Mixed) | 803 | 557 | 1,180 | 20 | 1,574 | 134 | 1,403 |
| Incoming (Cargo) | 841 | 573 | 1,126 | 20 | 1,806 | 118 | 1,414 |
| Thirty | 849 | 541 | 1,150 | 20 | 1,734 | 114 | 1,434 |
| Arrival | 845 | 543 | 1,152 | 20 | 1,726 | 116 | 1,431 |

Pair by seed, layout, seat and opponent. Average the 40 score differences on each seed, then use the sample standard deviation of those 64 means divided by eight as the standard error. In percentage points, Arrival gained 9.38 over V1 (SE 1.69), 1.09 over Mixed (0.83) and 0.66 over Cargo (0.52). Against Thirty the difference was −0.12 (0.16). Only 14 scores differed between the two filters, all by half a point. Neither the forecast nor Thirty has demonstrated a reliable improvement over Cargo.

Arrival changed the initial Cargo choice in 124 races. It converted 14 losses into wins and four wins into losses. All 17 net extra points came from a 20-point gain with both prizes outside offset by a three-point loss with the insect outside. The two other layouts were even. The many shared decisions and draws limit conclusions about stronger opponents. No human participated.

## Replay the failure both ways

- Historical seed 2417, both prizes outside, flank scout. At 78 seconds Cargo saw 24 estimated sugar, six forward protein, 12 protein at home and four coming back. Its caravan turned back and it lost. Arrival projected 14 sugar and stayed home to win. Thirty also stayed home. The four historical seeds are separate from the fresh comparison.
- Fresh seeds 5763 and 5786, insect outside, against V1. Both crews would have delivered 36 food through the new nest. Both forecasts fell to 12 sugar. On 5763 rejecting the 76-second dispatch converted a win into a loss. On 5786 rejecting the 82-second dispatch converted a loss into a win. Both reversals held in both seats. A useful next comparison would measure the delay getting three escorts home against the time left to finish the last brood.

## Reproduce

From this folder with stable Rust and Clippy. Compile the original controls up to their experiment runner and append this runner in memory. The four layout workers print in fixed order. The 29 tests include both reversals, the historical trap and checks on observations and eligibility.

```sh
mkdir -p target/interception
rustfmt --edition 2024 --check interception.rs
sed '/^fn play(/,$d' adapt_reserve.rs | cat - interception.rs | clippy-driver --edition 2024 -D warnings -O --test - -o target/interception/tests
target/interception/tests --test-threads=1
sed '/^fn play(/,$d' adapt_reserve.rs | cat - interception.rs | clippy-driver --edition 2024 -D warnings -O - -o target/interception/race
target/interception/race cases > target/interception/cases.csv
target/interception/race held > target/interception/held.csv
```

There are 800 historical and 12,800 held-out games. Results 1–5 mean victory, timeout, starvation, opposing victory and simultaneous finish. Times are ticks at 30 Hz except `founded`, in seconds. Zero dispatch means no attempt. For the two filters, `fork` records the first changed order relative to Cargo in the same observation. The final five columns give sugar now and on arrival, protein at the site, in storage and carried home at that decision.
