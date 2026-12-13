# Defending a paid shelter

This tuning experiment asks whether a player who already deployed workers can use a fresh sighting to decide where to reinforce. Both sides use existing orders, with one opportunity every 60 ticks. No simulation or desktop rules change.

## Reproduce

From the Frontier directory with the usual pinned layout and roaming sources in `target/`, run

```sh
rustc --edition=2024 -O --cfg skirmish --crate-name frontier --crate-type lib lib.rs -o target/libfrontier.rlib
rustc --edition=2024 -O --test -D warnings split/arrival.rs --extern frontier=target/libfrontier.rlib -o target/arrival-test
target/arrival-test
```

## What the two sides know

- Red opens with a plan targeting North with five workers. Before play, choose which of North or Center receives two workers at tick 240. The other receives four. This opening is precommitted.
- With the response enabled, Red checks its own paid shelters before its first hatch. On the first order slot with at least two workers present and a visible opposing worker within 145 pixels, it switches to a plan targeting that shelter with four workers and the other with two. This replaces its plan once. It can reaffirm an existing assignment. Red checks its preselected priority first.
- Blue uses the provisioned South opening, then assigns a pair to each site at 720, prioritizing South, Center, North. At 1200, if at least three enemy workers are visibly standing on the Center marker, keep two South and assign four North. Otherwise keep two South and assign four Center. The count excludes the scout and hidden nurses. Passing workers away from the exact marker do not count. Zero contacts can also mean no coverage.
- These are automated policies. They handle food, travel, funding and regrouping when a brood hatches. Switching plans resets the scout’s destination and visit history and can change funding priority. A trigger marks a policy change. Issuing the orders can take several slots. The comparison cannot isolate a single redeployment. Both decisions read the world before either side's command is applied. Red sees positions. Blue’s pending orders and command history are hidden. It can react to a worker sent much earlier. No recent human input is required.
- Live uses normal contact reports. NoScout removes contacts seen only by the scout. Blind suppresses all enemy reports. All three retain the same food, terrain, chart history and own worker observations. The masks do not immobilize the scout. Except for the explicit decisions above, the controllers receive Blind views.

## The matched case

On map 12, gap 360, seat 0, unreflected, the two opening variants have identical Blue Blind views at every tick through 1200. The earlier split is visible at 1200, before Red's first reaction at 1560 on the winning paths.

| Visible Center workers at 1200 | North plan | Center plan |
| --- | --- | --- |
| Four | Win at 2700 | Draw at 9000 |
| Two | Draw at 9000 | Win at 2700 |

Each win finishes two broods. Both draws freeze with one brood each. Worker or home coverage suffices in both variants. If Blue issues no orders from 720 onward, Red never triggers the response and Blue loses at dusk in both. That control removes the entire deployment, so it cannot separate the effect of one recent command from earlier movement.

## Across the tuning set

The 768 games cover 32 maps, three spacings, two seats, both reflections and both splits. The same openings are reused across policies. A freeze requires one hatch each at dusk and unchanged clocks over the final 1,800 ticks.

| Red response | Blue decision | Wins / draws / losses | Wins with two hatches | Freezes |
| --- | --- | --- | --- | --- |
| Off | Keep the pairs plan | 719 / 0 / 49 | 456 | 0 |
| On | Keep the pairs plan | 610 / 8 / 150 | 417 | 10 |
| On | Four North at 1200 | 684 / 43 / 41 | 476 | 291 |
| On | Four Center at 1200 | 679 / 72 / 17 | 484 | 284 |
| On | Count at 720, decide at 1200 | 723 / 30 / 15 | 600 | 168 |
| On | Count at 1200 | 747 / 8 / 13 | 683 | 85 |
| On | Count at 1200 without scout reports | 747 / 8 / 13 | 683 | 85 |
| Off | Count at 1200 | 757 / 0 / 11 | 728 | 40 |

Blue's complete Blind histories match through 1200 in 376 of 384 pairs. Of those, 214 require opposite plans to finish two broods within the two tested branches. The count rule finishes both broods in both games of 191 such pairs. Using official wins instead of second hatches, 36 pairs require opposite plans and the cue wins both games in 26.

**The timing is fragile.** Delaying one order slot to 1260 changes the score from 751 to 669.5, counting draws as half. Always choosing Center at 1260 scores 716. The threshold and timing were selected retrospectively on correlated tuning cases. No holdout or human play is represented. The count also helps against the precommitted rival, and removing scout-only reports preserves the aggregate result at 1200. This supports reading local positions. It does not establish that active scouting, reacting to a recent player command or this rival policy is necessary for good play.

## A rival that responds to arrivals

[Defending a paid shelter](arrival.md) cut the blind split from 719 wins to 610. Counting the workers at Center recovered 747 wins at tick 1200. One order later the same cue scored worse than always choosing Center. Workers alone could supply the sighting. Test a broader decision window before using the response in a playable opening.
