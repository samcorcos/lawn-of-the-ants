# Does seeing a rival change a winning order?

The focused opening won more than the fixed controls on these tuning maps. Hiding every enemy report left its overall score unchanged. At the first report that distinguished the two rivals, **a single continuation worked as well as choosing separately for each opponent in every matched pair**. This suggests testing the opening as an opponent before attributing its strength to scouting.

## Reproduce

From the frontier directory, use the pinned generator files prepared by the regular build. The opt-in tests accept no map input and assert that every map is in 0–31. They leave the ordinary runner and its output format unchanged.

```sh
sh build.sh
rustc --edition=2024 -D warnings -O --cfg skirmish --cfg frontier_signals --test lib.rs -o target/signals
target/signals policy::signals --nocapture
```

For the short counterexample alone run `target/signals one_order_beats_the_menu --nocapture`.

## Opening comparison

Against the existing Mobile and Parked opponents, each spacing covers 32 tuning maps, two seats and both reflections. A win earns two points, a draw one. The table reports scores out of 512 per spacing. Fixed uses the original tuning winners, `500-012-early` at 360 and 560 and `222-102-fed` at 760. Focus keeps Mobile's survey, food policy and worker selection. It lets workers forage until the far flank is charted, commits five, and can divert once before payment against five reported workers. After payment it keeps two or three at the first shelter and sends the rest onward. Pressure at center can draw the sixth worker once provisioned.

| Spacing | Fixed | Focus live | Focus without scout reports | Focus blind |
| --- | ---: | ---: | ---: | ---: |
| 360 | 431 | 432 | 432 | 472 |
| 560 | 340 | 496 | 496 | 480 |
| 760 | 392 | 512 | 512 | 488 |
| Overall | 75.72% | 93.75% | 93.75% | 93.75% |

The fixed control froze 12 times, Focus live zero, counting both reflections across 768 matches. A freeze means one hatch each and all clocks unchanged for the final 1,800 ticks through dusk. Wider spacing helped the live policy relative to blind. Losses at the narrow spacing canceled those gains.

## First differing report

Run the same blind opening against each rival on the same map, spacing, seat and reflection. Check the entire blind view and the focal orders every 60 ticks. Stop if non-contact observations differ or either game ends. When the live enemy reports first differ, clone each match and try staying with the opening or switching to any of the 30 immediate fixed plans. Keep controller memory and continue without enemy reports. A common win against both ends the search early because it attains the maximum.

| Prefix | Matched pairs | Stay | Best shared plan per pair | Best plan for each rival |
| --- | ---: | ---: | ---: | ---: |
| Fixed | 384 / 384 | 1163 | 1466 | 1466 |
| Focus | 382 / 384 | 1432 | 1528 | 1528 |

The first **differing** report may follow earlier identical sightings. Two Focus pairs had no qualifying decision. The maxima use outcomes in hindsight. Each pair can have a different best plan, so this gives no single strategy a player could follow. The same maps were used to explore openings. Seats and reflections share maps and these results measure neither human play nor performance on new maps.

## A misleading late reversal

On map 23, spacing 760, seat 1, unmirrored, follow the fixed opening to tick 1260. At every two-second decision so far the observations without scout reports match. At this decision the scout sees the rival scout at (1800, 880) against Mobile or (1800, 1200) against Parked. This comparison applies at command times only.

Switching to `500-102-early` wins only against Mobile. Switching to `330-102-early` wins only against Parked. Staying or choosing any one of all 60 fixed plans wins at most one match. Yet a single direct order wins **both** at tick 2318. Send workers 1, 2, 5 and 6 south with `Deploy(51, 2)` instead of waiting, then resume the same blind policy. The apparent need to identify the rival depended on the restricted menu of plans.
