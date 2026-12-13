# Turn one local race into an opponent regression case

Use **Save replay** after a finished campaign mission 4 or 5. From this directory, send one exported JSON record through standard input.

```sh
node replay_case.cjs < race.json
node replay_case.cjs --home < race.json
node --test replay_case.test.cjs
```

The first command verifies the original run. The second repeats the recorded orders against a rival that stays at home. The last runs only scripted fixtures. None of them scans download folders, opens browser storage, uploads a file or saves a recording.

## Setup

Use Node 20 or later and a trusted Yard V1 build. The reference revisions are [campaign 8d69948](https://github.com/samcorcos/lawn-of-the-ants/tree/8d69948/campaign) and [Yard 44fba3b](https://github.com/samcorcos/lawn-of-the-ants/tree/44fba3b/prototypes/yard). By default the scripts come from `../../campaign` and the module from `target/yard.wasm`. For separate checkouts set `CAMPAIGN_DIR` to the trusted campaign directory and `YARD_WASM` to the trusted compiled module. These locations supply executable code. The recording cannot select them.

Build the module with `python3 build.py` in this directory if needed. The comparison and tests also need stable Rust supporting edition 2024 and the installed `wasm32-unknown-unknown` target. The comparison compiles the adjacent Rust sources and an extra entry point in memory. There are no Node package dependencies.

## What the report establishes

- The campaign's own `Reel.decode` validates the schema, checksums, starting conditions and tick bounds. Input is limited to 200,000 ASCII bytes. `ReplayMap.scan` steps a fresh engine through the finish. `Reel.verify` compares the result, scorecard and signature over the complete final player observation. Any failure returns a nonzero exit with no partial result or raw input. A bare command tape, save journal or earlier mission is unsupported.
- The report contains a result, stocks, brood count, daughter deliveries, command timing and up to 15 events selected by the campaign review logic. A movement and a crew action can share a tick. Counts describe submitted orders, including automatic or ineffectual ones. A tick is 1/30 of a simulation second. An order on tick 480 can first appear in state 481. Pausing and real-world reaction times are absent. `ticksSinceOrder` and `ticksToNextOrder` are distances to neighboring inputs, not claims about causation.
- The file format uses public, non-cryptographic checks. A matching finish cannot prove identity or detect every possible change, particularly an altered input with no observable effect. Keep the original file local. The report omits commands, coordinates and raw snapshots, but still reveals how a race unfolded.

## Interpreting Home

The Rust adapter first has to reproduce the original finish with the regular opponent. It then runs the [Home comparison](adapt.rs) with just the rival's two planter dispatch permissions masked in its own filtered view. Its normal decision cadence, the player's founding ability, resource costs and world rules remain intact. Mission 4 has no expansion and serves as a negative control.

Recorded orders run at the original ticks even when the situation changes. The trial stops at the first alternate finish or the recorded cutoff. `unfinished` means the alternate race was still live then. `unusedCommandTicks` counts later recorded inputs that could not run after an earlier finish. `firstVisibleDifference` is the first tick with different bytes in the player's filtered observation. A null value means identical observations throughout the comparison. No hidden rival state enters this measurement.

This is an open-loop comparison. A person could have changed orders after seeing the rival. One recording cannot establish opponent strength.

## Scripted checks

| Fixture | Frozen V1 | Same commands against Home |
|---|---|---|
| Mission 4, one scout move | Rival wins at tick 2365 | Identical throughout |
| Mission 5, [scripted rescue](https://github.com/samcorcos/lawn-of-the-ants/blob/8d69948/campaign/rescue.cjs) | Win at tick 3056, 71 sugar, 92 food delivered through the daughter | Still active at 3056, 63 sugar, 84 delivered. First visible difference at 1315 |

The original practice loss also reproduces the daughter opening at tick 919, empty sugar stores at 1800 and starvation at 2399. Other checks cover a silent run, malformed or oversized input, resealed changes to orders, results, totals and signatures, and incorrect ending ticks. These are scripted examples only. No player recording was used.
