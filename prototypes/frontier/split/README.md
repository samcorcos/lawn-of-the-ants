# Split defense on Frontier tuning maps

Reading the split at first contact can help a player choose where to send four workers. An opponent that always splits this way is vulnerable to a simpler plan. Two workers per shelter won 719 of 768 games without enemy reports. Only 456 wins reached two hatches. The other 263 came at dusk. Keep the opening as a teaching exercise until scouting proves more useful against stronger opponents.

From `prototypes/frontier`, run the following with Python 3.11 or later and stable Rust.

```sh
sh build.sh
rustc --edition=2024 -O -D warnings split/study.rs --extern frontier=target/libfrontier.rlib -o target/split-study
target/split-study > target/split.csv
python3 split/report.py < target/split.csv
```

The simulator and controllers run natively in Rust. Python 3.11+ only aggregates
the CSV. There is no input for extra maps. This is descriptive tuning evidence
across 32 maps × 3 spacings × 2 seats × 2 reflections × 2 rival plans. The
paired starts share map, spacing, seat and reflection. They are correlated.

Both sides use their actual practice openings, with absolute North, Center,
South labels through reflection. At tick 240 the rival switches to 2 North
and 4 Center or vice versa (plans 6 and 7). These are orders, not guarantees
about arrivals. Every tick through 720 inclusive the two complete blinded
Views must match. The player's sole choice at 720 uses the latest report per
marker at 540, 600, 660 and 720. A report is a visible marker or a sighting
within 145 pixels, counting visible workers only. Pick the lower count, North
on ties. If only North has a report and shows at least three, choose Center.
Otherwise default to North when one report is absent. Presence caps counts at
one. NoScout and Blind filter contacts, preserving food, survey and movement.

No further rival sightings are used. Each branch is simulated once, then the
report selects the matching continuation. The 67 blind alternatives are

- Three exact practice scripts, with illegal commands skipped and no follow-up.
  North/Center send four to that site and two South. Both splits 3+3 Center and
  North. Map 5, 360, left, unreflected is checked against the known outcomes.
- All 60 fixed plans started afresh at tick 720.
- Four more early plans assigning 4+2. The auto comparison sends four to the
  chosen side, two South. Both and equal in the controller comparison send
  4+2 and 3+3 respectively to the chosen side then the other of North/Center.

Freeze is the Frontier 1–1 no clock movement in the last 1,800 steps, even if
the final tiebreak awards a win. Score counts a draw as half. Best is one
fixed plan across the indicated block, selected after observing the results.
Any single plan is hindsight per pair. Neither is an exhaustive search.

## Which wins feel decisive?

Count a win with two successful broods separately (`hatchW`). A win on the five-minute deadline can still feel like a long standstill. The 1–1 freeze test misses a player leading 1–0 for a whole minute or both sides making tiny amounts of progress.

| Response at tick 720 | Wins | Draws | Wins with two hatches | Frozen finishes |
| --- | ---: | ---: | ---: | ---: |
| Two at each, South first | 719 | 0 | 456 | 0 |
| Three Center then three North | 713 | 14 | 610 | 139 |
| Three each, use the lighter defense first | 710 | 12 | 626 | 127 |
| Four toward the lighter defense, two South | 486 | 28 | 463 | 191 |

Only the first two responses ignore all rival sightings. Counting the workers can improve the number of decisive wins without raising the overall score. Measure both in the next opponent test.

## What survived the comparison

Across the 768 starts, with a 4+2 controller paying and reallocating for
itself, counting scored 65.10% (486 wins, 28 draws, 191 freezes). NoScout
scored 59.90%, blind 58.46%, presence 59.24%. But swapping the blind default
to Center scored 65.17%. At 360 alone counts scored 69.53% vs 55.86% for
always Center. The count strategy exploited 42 of 100 strict opposite 4+2
wins there and zero of 69 at the wider spacings. Timing matters. The exact
practice script skipped a command on 556 of 768 live starts.

Sending three workers to Center then three to North scored highest among blind plans. Its 713 wins and 14 draws scored 93.75%, with 139 freezes. An even split across all three, South then Center then North,
won more games outright (719), drew none and froze none. The report names this plan `222-210-early`.
The 67 plans included a blind way to win both matchups on 372 of 384 pairs.
Only two remaining pairs fell to the live 4+2 rule, both orientations of
the same map 27 position at 360. A post-hoc test then beat both pairs with
one blind policy, using only one's own first hatch for the final regroup.

```sh
rustc --edition=2024 --test -O -D warnings split/counter.rs --extern frontier=target/libfrontier.rlib -o target/split-counter
target/split-counter --nocapture
```

Those wins finish at ticks 2260 and 2020. They use orders 15 Center at 720,
49 North at 780, pay Center at 1200, pay North at 1260, then transfer the
finished crew to the remaining marker. Numeric groups are worker bitmasks.
Use the compact split as a teaching drill. Test rival reactions to even
coverage before claiming that winning requires scouting. Compare both blind
baselines and player response time in the next iteration.

The six-second memory and the broader comparison followed an exploratory
snapshot-only pilot on these same maps. No generalization claim is supported.

## Counter to even coverage

On map 5, keep one red worker gathering and send the other five in a 3+2 split instead. Submit this change at tick 240 regardless of the player's orders. Both variations beat the even split. The same five orders beat both variants in turn. Send workers 1 and 3 south at tick 720, the rest to Center at 780, pay South at 1020 and Center at 1260, then send the first two to Center at 1380. The wins at ticks 1734 and 1776 both reached two broods. A different precommitted rival can punish a specific opening without making scouting essential.

```sh
rustc --edition=2024 --test -O -D warnings split/forager.rs --extern frontier=target/libfrontier.rlib -o target/forager
target/forager
```

## A rival that responds to arrivals

[Defending a paid shelter](arrival.md) cut the blind split from 719 wins to 610. Counting the workers at Center recovered 747 wins at tick 1200. One order later the same cue scored worse than always choosing Center. Workers alone could supply the sighting. Test a broader decision window before using the response in a playable opening.
