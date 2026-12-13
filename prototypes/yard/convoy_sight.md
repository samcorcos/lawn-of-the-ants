# Does an early convoy report justify scouting before founding?

**Reject this as the opening lesson.** The existing planner never got four seconds of warning before committing against the playable skirmish rival. A deliberate probe produced earlier reports and still lost all 64 starts. Removing only convoy reports changed no win, loss or draw in 384 paired comparisons. Keep the existing rules and opponent unchanged.

## What happened

The [earlier study](skirmish_sight.md) combined traffic, workers, nest and convoy information. This [experiment](convoy_sight.rs) leaves the other clues in place. Blind removes just the separate opposing convoy marker and its memory. Watch uses the normal [founding planner](planter_ai.rs). Both can still observe worker traffic and learn a planter is occupied. No hidden destination enters a decision.

Each row uses 32 previously studied development maps (60000–60031), both seats, default expedition layout and one player decision per two seconds. The two seats share a map. Live is the [playable skirmish rival](skirmish_ai.rs) acting every half second. Pace slows it to one decision per two seconds. First keeps its half-second cadence but sends a convoy to the nearest legal planter as soon as possible.

| Rival | Scout | Blind dispatches | Reports by dispatch | ≥4 s early | Watch changes orders | Settled Blind → Watch | Wins Blind → Watch |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Live | Normal | 64 | 6 | 0 | 0 | 54 → 54 | 7 → 7 |
| Pace | Normal | 64 | 0 | 0 | 0 | 64 → 64 | 9 → 9 |
| First | Normal | 64 | 8 | 4 | 2 | 36 → 38 | 0 → 0 |
| Live | Probe | 46 | 25 | 17 | 3 | 29 → 30 | 0 → 0 |
| Pace | Probe | 54 | 20 | 20 | 5 | 38 → 41 | 15 → 15 |
| First | Probe | 49 | 27 | 19 | 0 | 39 → 39 | 0 → 0 |

Timing uses the first half-second observation with any remembered report, relative to the Blind dispatch. This is an optimistic cue that may concern a different site. Counts include only dispatched starts in the two warning columns. Changed orders count starts with any divergence. The harness verifies identical commands from both seats through the last common decision and the same finish if orders never diverge.

Probe was added after the normal runs. Until dispatch or second 50, it replaces scout travel with a waypoint 1,900 pixels forward and 175 toward local north. Once there it waits when V1 would send the scout again. Brood and crew orders can still run when V1 chooses them. This can sacrifice discoveries and idle decision slots. Only compare Watch against Blind within each scout path to isolate report value.

## The counterexample

On seed 60020 against First, both seats had a report by second 66. At second 70 Blind sent its convoy and later lost the provisions. Watch raised brood, dispatched to the other site at second 80 and settled there. Both lost. Against Live on that same seed with a probe, only the left seat benefited from switching sites and it also lost. A successful daughter is a poor proxy for victory.

With normal scouting against Live, a blind immediate nearest-site order won 7/64, the same as Watch. Suppressing the first proposed dispatch for four seconds and then reconsidering won 2/64. Always staying home won 1/64. Against Pace, staying home won 42/64 while Watch won 9/64 and drew 48/64. Cadence matters. This is evidence about a narrow planner and reused maps. It cannot establish whether a person would enjoy scouting, or whether reading a rival before a reversible commitment would work better.

## Reproduce

Run from this directory with stable Rust and Clippy.

```sh
mkdir -p target
rustfmt --edition 2024 --config skip_children=true --check convoy_sight.rs
clippy-driver --edition 2024 --cfg skirmish -D warnings -O --test convoy_sight.rs -o target/convoy-tests
target/convoy-tests
clippy-driver --edition 2024 --cfg skirmish -D warnings -O convoy_sight.rs -o target/convoy
target/convoy > target/convoy.csv
```

The 1,344 rows include the three extra normal-path controls. Times are ticks at 30 Hz. Missing times are −1. Site codes 34 and 35 are the two founding orders. Result codes 1–5 mean victory, timeout, starvation, opposing victory and simultaneous finish.
