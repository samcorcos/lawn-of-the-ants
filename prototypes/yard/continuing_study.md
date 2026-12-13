# Can a second objective change how you play the same yard?

**Rework #31 before making it playable.** Three routes won 1,020 of 1,022 decisive races. In 667 wins the winner finished less than 30 seconds after its first milestone, before its single-route alternative could legally qualify. Worse, two colonies can legally gather all the protein too early and leave each other unable to win on deliveries. This experiment changes no playable mission.

## Rules under test

Keep the same 30 Hz yard, including its fog, ants, trips in progress, standing orders, daughter nests and depleted food. Stop at 360 seconds. Each colony independently records M1 on reaching 40 sugar, 8 protein and two completed broods. The rival can see that crossing tick. Only the acting colony sees its own progress. To win, start and finish a new brood after M1, return at least six additional protein since M1 and simultaneously satisfy either route condition in the trailing 1,800 ticks. Count deliveries strictly after the colony's M1, including loads already traveling at that time.

- **A** requires 20 units from one non-clover patch on at least four distinct return ticks spanning at least 30 seconds.
- **B** requires six units each from at least three different patches. Clover counts.

The study retains starvation and simultaneous finishes. It raises the brood cap to four in a private build so the flat control can finish. The network scripts order two broods before M1 and one after.

## Paired comparison

Each row covers 64 seeds (3300–3363), all four mirrored food layouts and both seat assignments. Each colony can issue one command every 15 or 60 ticks. The slower rate is a script at two-second intervals. No humans participated. Seat swaps and layouts from a seed are correlated.

Both controllers start from the existing planter rival. C scouts the center. F substitutes a six-waypoint flank sweep for unexplored destinations. In the two-branch race C tries to conserve one rich patch when a substitute is known. After M1 it limits early harvesting there to extend the return span. F aims for three patches. Both try to secure fresh protein. If C sees no plausible A it routes like F. In the single-branch runs both scripts target the remaining branch, retaining their different scout paths. In A-only, fallback trips can still gather food but cannot finish B. Scripts use filtered observations and their own progress. The omniscient lock audit runs separately.

| Seconds per command | Objective | C wins | F wins | Simultaneous | Timeout | Median end (s) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 0.5 | Stop at M1 | 239 | 271 | 2 | 0 | 66.0 |
| 0.5 | Flat 110 sugar, 18 protein, four broods | 106 | 98 | 0 | 308 | 360.0 |
| 0.5 | A or B | 140 | 372 | 0 | 0 | 94.4 |
| 0.5 | A only | 191 | 233 | 2 | 86 | 131.7 |
| 0.5 | B only | 227 | 281 | 4 | 0 | 91.6 |
| 2 | Stop at M1 | 299 | 213 | 0 | 0 | 75.8 |
| 2 | Flat | 86 | 57 | 0 | 369 | 360.0 |
| 2 | A or B | 218 | 292 | 2 | 0 | 107.6 |
| 2 | A only | 211 | 195 | 2 | 104 | 148.0 |
| 2 | B only | 282 | 230 | 0 | 0 | 105.4 |

## Removal tests

- **One branch exceeds 75%.** At 0.5 seconds B won 128 of 128 decisive races on each layout. At two seconds it won 126/126 on the original, 128/128 on each single shift and 126/128 with both foods shifted. A's two wins were seat swaps of the same seed, 3342. Both went to the flank script. Removing A still flipped 157 and 164 outright winners respectively because C stopped trying to conserve a patch. Removing B left both colonies permanently unable to finish A in all 86 and 104 timeouts. Even crediting each colony all unpicked stock, its cargo and all unexpired deliveries, no eligible source could supply 20 units. The median mutual lock occurred at 161.1 and 177.3 seconds.
- **Commands do change.** On each A-or-B decision frame, also ask the same scout policy for its Stop command before its own M1 or its flat command after. Count differing command tuples including waits. Pre-M1 divergence was 25,399/148,166 (17.1%) and 4,242/44,105 (9.6%), above the 5% cut. Post-M1 divergence was 40,512/46,878 (86.4%) and 7,695/12,031 (64.0%). These are same-state policy differences. We explicitly taught one script to conserve a patch, so divergence alone says little about player incentives. The flat control is itself resource constrained. Both sides became protein locked in 86 and 118 runs.
- **M1 leaders exceed 85%.** Where both crossings were observed at least ten seconds apart, the leader won 166/185 (89.7%) and 157/183 (85.8%). Exclude 52 and 55 games with only one crossing. Reversals were possible. On seed 3303, original layout, two-second commands, C crossed at tick 2041, F at 2521. Both delivered six fresh protein by tick 3123. F then had three qualifying routes to C's two and won despite starting 16 seconds behind.
- **Legal mutual lock.** Neither side starved or hit the protein bound in the ordinary A-or-B sample, including 48 races on 76-protein maps and 160 on maps with 96 finite sugar. A separate adversarial test on seed 3309, original layout, two-second cadence defers both sides' first brood for 200 seconds and prioritizes banking protein. At tick 2709 each side could obtain at most four more protein, even counting all unpicked protein and its own cargo. Both still needed six after M1. Both crossed M1 at tick 6781, delivered zero additional protein and timed out at tick 10800. This blocks objective completion even though starvation could still end a race. The regression test passes when it reproduces that failure.

**Next question.** Can reserving food for a new brood pay off against an opponent racing to empty the best patch? Test spending saved protein instead of requiring fresh protein and compare alternatives with similar earliest finish times. Preserve the banking counterexample. The current evidence rejects these thresholds, and leaves the value of continuity and human enjoyment open.

## Reproduce

From `prototypes/yard` with Rust 2024 and Clippy, copy the include dependencies, remove the module doc line and change only the private brood cap. The study replaces the original terminal result after each tick. Its tests cover the fourth brood gate, post-M1 timing, distinct return ticks, window expiry, hidden opponent progress and the legal protein lock.

```sh
mkdir -p target/continuing
cp founding.rs mix.rs parity.rs target/continuing/
sed '1d;s/self.broods < GOAL\[2\]/self.broods < 4/' engine.rs >target/continuing/engine.rs
rustfmt --edition 2024 --check continuing_study.rs
clippy-driver --edition 2024 -O --test -D warnings continuing_study.rs -o target/continuing/tests
target/continuing/tests --test-threads 3
clippy-driver --edition 2024 -O -D warnings continuing_study.rs -o target/continuing/race
target/continuing/race >target/continuing/data.csv
```

The run uses three threads. Compare sorted rows for determinism. In the CSV, `center` is C's seat and `pace` is ticks per decision. Suffixes `c` and `f` identify the two scripts. Outcome codes are 1 win, 2 timeout, 3 starvation, 4 loss and 5 simultaneous finish. Prefixes `m`, `l` and `a` give the first ticks of M1, protein lock and A-only source lock, with zero for never. `cap` and `need` are the upper supply and minimum required protein at first lock. `b` is the final qualifying branch bitmask (A=1, B=2), `p` fresh protein and `r` sites with six units in the final window. Sum `pre` and `post` over A-or-B rows and divide by summed `npre` and `npost` for command divergence.
