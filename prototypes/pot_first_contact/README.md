# Pot-Bend First-Contact Control (`prototypes/pot_first_contact`)

Standalone deterministic 30 Hz pure-Rust control experiment for Test 3 of [`docs/research/first-encounter.md`](../../docs/research/first-encounter.md) and Candidate S1 of [#96](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7683288773) (issue [#101](https://github.com/samcorcos/lawn-of-the-ants/issues/101)).

## Question

Hold tick $T_0$ identical inside fog (`SIGHT_PX = 235`) at first sighting around a circular terracotta pot (`R = 300 px`, `POT_CLEAR_PX = 315 px`, 12-vertex tangent ring): six haulers work a shared finite `SouthRich` patch (`14` stock) when one exposed enemy forager crosses near the south bend.

- **Field A (`ExposedForager`)**: Rival has only that lone forager on `SouthRich`; its other 5 workers harvest `NorthPatch`.
- **Field B (`ReinforcementsNearby`)**: Identical to Field A inside Blue's fog through $T_0$; 4 rival reinforcements approach `SouthRich` behind the south-east bend (`90`-tick wave stagger).

Zero combat, zero hidden state (`Controller` sees only `PlayerView`), target `12` stored food, exact integer subpixel kinematics (`SCALE = 128`), and exact seat-swapped mirroring (`Seat::Blue` vs `Seat::Red`).

## Observed Results

### 1. Two-patch S1 control (`DedicatedScout | OwnBackupOnly`)

Matches `#98` (`6` haulers + `1` dedicated non-hauling scout), with `OwnBackup` (`BlueBackup` / `RedBackup`) as the slower fallback behind the pot:

| Policy | Field A (Exposed) | Field B (Reinf) | Pair |
|---|---:|---:|---|
| `AlwaysHold` | WIN `t=1134` | LOSS `t=1522` | FAIL |
| `FixedEscort(2,6s)` | LOSS `t=1250` | LOSS `t=1522` | FAIL |
| `PermanentBlob(3)` | LOSS `t=1250` | LOSS `t=1522` | FAIL |
| `BlindSplit(3+3)` | LOSS `t=1250` | WIN `t=1371` | FAIL |
| `AutoLocalReaction` | LOSS `t=1250` | LOSS `t=1224` | FAIL |
| `BlindRush` | LOSS `t=1250` | LOSS `t=1224` | FAIL |
| `TimedSwitch(150)` | LOSS `t=1250` | LOSS `t=1224` | FAIL |
| `TimedSwitch(300..580)` | LOSS `t=1250` | WIN `t=1255..1267` | FAIL |
| `TimedSwitch(750)` | LOSS `t=1250` | WIN `t=1481` | FAIL |
| `TimedSwitch(900)` | WIN `t=1134` | LOSS `t=1522` | FAIL |
| `ScoutThenAct` (`1.0s`, `1.5s`, `2.0s` delay) | WIN `t=1134` | WIN `t=1255` | **PASS** |

### 2. Boundary / negative controls (`HaulerScout` and 3-patch `NorthThenOwnBackup`)

- **`HaulerScout | OwnBackupOnly` (probing costs 1 hauler)**: `ScoutThenAct(1s)` pulls Worker 0 off `SouthRich` before Wave-1 pickup (`5 + 6 = 11 < 12`), forcing a 3rd wave and **losing Field B (`LOSS t=1522`)**. Zero-combat S1 separation therefore depends on either a dedicated non-hauling scout (as in `#98`) or wave slack so probing does not drop below a delivery-wave threshold.
- **`DedicatedScout | NorthThenOwnBackup` (uncontested medium 3rd patch)**: `AlwaysHold` (`WIN t=1134` A, `WIN t=1424` B) and `TimedSwitch(300..580, 900)` also pass the pair because the fast `NorthPatch` (`10` stock) rescues late diversion.

## Limitations & Exclusions

- Zero combat, zero unit losses, and no human enjoyment or mouse/WASD ergonomics validation.
- Single two-wave race horizon (`TARGET_FOOD = 12`) with one scripted rival behavior (`Field A` vs `Field B`), not a full dynamic match or campaign rule change.
- Standalone study only; does not modify `crates/`, `prototypes/long_trail/`, or `prototypes/long_trail_probe/`.

## Running

```sh
rustfmt --edition 2024 --check prototypes/pot_first_contact/*.rs
clippy-driver --edition 2024 --test -D warnings prototypes/pot_first_contact/study.rs -o target/pot_first_contact/clippy_test
rustc --edition=2024 --test -D warnings prototypes/pot_first_contact/study.rs -o target/pot_first_contact/test && ./target/pot_first_contact/test
rustc --edition=2024 -O -D warnings prototypes/pot_first_contact/study.rs -o target/pot_first_contact/study && ./target/pot_first_contact/study
```
