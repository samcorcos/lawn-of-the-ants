# Pot-Bend First-Contact Control (`prototypes/pot_first_contact`)

Standalone deterministic 30 Hz pure-Rust control experiment for Test 3 of [`docs/research/first-encounter.md`](../../docs/research/first-encounter.md) and Candidate S1 of [#96](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7683288773) (issue [#101](https://github.com/samcorcos/lawn-of-the-ants/issues/101)).

## Question & Setup

Hold tick $T_0 = 203$ identical inside fog (`SIGHT_PX = 235`) at first sighting around a circular terracotta pot (`R = 300 px`, `POT_CLEAR_PX = 315 px`, 12-vertex tangent ring): six haulers work a shared finite `SouthRich` patch (`14` stock) when a single loaded enemy forager (`carrying = true`) crosses near the south bend (`(94, -342)` for Blue / `(-94, -342)` for Red).

- **Field A (`ExposedForager`)**: Rival sends Worker 0 to `SouthRich`; its other 5 workers harvest `NorthPatch` (`(0, 430)`, `10` stock).
- **Field B (`ReinforcementsNearby`)**: Identical to Field A inside the player's fog through $T_0 = 203$; 4 rival reinforcements approach `SouthRich` behind the south-east bend (`90`-tick wave stagger), while Rival Worker 5 harvests `NorthPatch`.

Key model properties:

- **Roster & sight difference vs `#98`**: This control uses `6` haulers + `1` dedicated watch-post scout (`DedicatedScout`, or `6` haulers total in `HaulerScout`) and `SIGHT_PX = 235`, which differ from `#98` (The Long Trail, which starts with 9 ants and uses a different map and sight radius). All player ants start at the nest entrance (`(-850, 0)` for Blue, `(850, 0)` for Red).
- **`NorthPatch` & `BackupTarget` toggle**: `NorthPatch` already exists in both fields and already feeds the rival. The `BackupTarget` toggle (`OwnBackupOnly` vs `NorthThenOwnBackup`) changes only which fallback patches the **player** is allowed to target (`OwnBackup` behind the pot vs `NorthPatch` then `OwnBackup`).
- **Watch post & two-rival cue (no `MoveScout`)**: In `DedicatedScout`, the scout holds `BLUE_WATCH_POS = (-200, -365)` (`(200, -365)` for Red), which already covers `SouthRich (0, -385)` within `SIGHT_PX = 235`. `ScoutThenAct` does not move the scout (`MoveScout` removed); it waits for the two-rival cue (`visible_enemies.len() >= 2`), waits `reaction_delay` ticks (`30`, `45`, or `60`), and redirects haulers' next trip to the allowed fallback while laden workers finish their current return trip.
- **Zero hidden state**: Player controllers see only `PlayerView`. When a rival worker discovers an empty patch on site, rival fallback uses only locally observed patch-depletion memory (`rival_empty_known`), independent of unseen `NorthPatch` stock.
- **Exact seat symmetry**: Both `Seat::Blue` and `Seat::Red` match bit-for-bit (`B=R`) across all fields, modes, target toggles, policies, and delays, including `first_sight_tick`, `cue_tick`, `order_tick`, `finish_tick`, and `wasted_trips`.

## Observed Results

Notation below: `t` = finish tick, `c` = cue tick (`-` when no policy cue fired), `o` = first order tick, `w` = wasted empty trips, `B=R` = Blue and Red outcomes match bit-for-bit.

### 1. Player restricted to `OwnBackupOnly` (`DedicatedScout | OwnBackupOnly`)

At `delay = 30` ticks (`1.00 s`), `45` ticks (`1.50 s`), and `60` ticks (`2.00 s`):

| Policy | Delay | Field A (Exposed) | Field B (Reinf) | Pair | Seats |
|---|---:|---:|---:|---|---|
| `AlwaysHold` | 30/45/60 | WIN `t=1134 c=- o=816 w=0` | LOSS `t=1522 c=- o=811 w=0` | FAIL | B=R |
| `FixedEscort(2,6s)` | 30 | LOSS `t=1250 c=203 o=233 w=0` | LOSS `t=1522 c=203 o=233 w=0` | FAIL | B=R |
| `FixedEscort(2,6s)` | 45 | LOSS `t=1250 c=203 o=248 w=0` | LOSS `t=1522 c=203 o=248 w=0` | FAIL | B=R |
| `FixedEscort(2,6s)` | 60 | WIN `t=1134 c=203 o=263 w=0` | LOSS `t=1522 c=203 o=263 w=0` | FAIL | B=R |
| `PermanentBlob(3)` | 30/45/60 | LOSS `t=1250 c=203 o=233/248/263 w=0` | LOSS `t=1522 c=203 o=233/248/263 w=0` | FAIL | B=R |
| `BlindSplit(3+3)` | 30/45/60 | LOSS `t=1250 c=0 o=0 w=0` | WIN `t=1371 c=0 o=0 w=0` | FAIL | B=R |
| `AutoLocalReaction` | 30 | LOSS `t=1250 c=203 o=233 w=0` | LOSS `t=1224 c=203 o=233 w=0` | FAIL | B=R |
| `AutoLocalReaction` | 45 | LOSS `t=1250 c=203 o=248 w=0` | LOSS `t=1224 c=203 o=248 w=0` | FAIL | B=R |
| `AutoLocalReaction` | 60 | LOSS `t=1250 c=203 o=263 w=0` | WIN `t=1255 c=203 o=263 w=0` | FAIL | B=R |
| `BlindRush` | 30/45/60 | LOSS `t=1250 c=203 o=203 w=0` | LOSS `t=1224 c=203 o=203 w=0` | FAIL | B=R |
| `TimedSwitch(150)` | 30/45/60 | LOSS `t=1250 c=150 o=150 w=0` | LOSS `t=1224 c=150 o=150 w=0` | FAIL | B=R |
| `TimedSwitch(300)` | 30/45/60 | LOSS `t=1250 c=300 o=300 w=0` | WIN `t=1255 c=300 o=300 w=0` | FAIL | B=R |
| `TimedSwitch(450)` | 30/45/60 | LOSS `t=1250 c=450 o=450 w=0` | WIN `t=1255 c=450 o=450 w=0` | FAIL | B=R |
| `TimedSwitch(580)` | 30/45/60 | LOSS `t=1250 c=580 o=580 w=0` | WIN `t=1267 c=580 o=580 w=0` | FAIL | B=R |
| `TimedSwitch(750)` | 30/45/60 | LOSS `t=1250 c=750 o=750 w=0` | WIN `t=1481 c=750 o=750 w=0` | FAIL | B=R |
| `TimedSwitch(900)` | 30/45/60 | WIN `t=1134 c=- o=816 w=0` | LOSS `t=1522 c=- o=811 w=0` | FAIL | B=R |
| `ScoutThenAct` | 30 | WIN `t=1134 c=- o=816 w=0` | WIN `t=1255 c=330 o=360 w=0` | **PASS** | B=R |
| `ScoutThenAct` | 45 | WIN `t=1134 c=- o=816 w=0` | WIN `t=1255 c=330 o=375 w=0` | **PASS** | B=R |
| `ScoutThenAct` | 60 | WIN `t=1134 c=- o=816 w=0` | WIN `t=1255 c=330 o=390 w=0` | **PASS** | B=R |

### 2. Boundary / negative controls (`HaulerScout` and `NorthThenOwnBackup`)

- **`HaulerScout` (no dedicated scout at the watch post; ties `AlwaysHold`)**: Without a scout holding `BLUE_WATCH_POS`, `ScoutThenAct` never observes the two-rival cue (`c=-`) at `delay=30, 45, 60` and behaves identically to `AlwaysHold`:
  - Under `OwnBackupOnly`: `WIN t=1134 c=- o=816 w=0` (Field A) and `LOSS t=1522 c=- o=811 w=0` (Field B) -> **FAIL** (`B=R`).
  - Under `NorthThenOwnBackup`: `WIN t=1134 c=- o=816 w=0` (Field A) and `WIN t=1424 c=- o=811 w=0` (Field B) -> **PASS** (`B=R`), tying `AlwaysHold`.
- **`DedicatedScout | NorthThenOwnBackup` (player also allowed to harvest `NorthPatch`)**: When `NorthPatch` (`10` stock) is an allowed player target, `AlwaysHold` (`WIN t=1134` A, `WIN t=1424` B) and `TimedSwitch(300, 450, 580, 900)` also pass at all delays (`30, 45, 60`). At `delay = 60` (`o=263`, after Wave-1 pickup), `FixedEscort(2,6s)` (`WIN t=1134` A, `WIN t=1424` B) and `AutoLocalReaction` (`WIN t=1366` A, `WIN t=1148` B) pass as well. `ScoutThenAct` passes at all three delays (`WIN t=1134 c=- o=816` A, `WIN t=1148 c=330 o=360/375/390` B).

## Limitations & Exclusions

- Zero combat, zero unit losses, and no human enjoyment or mouse/WASD ergonomics validation.
- Single two-wave race horizon (`TARGET_FOOD = 12`) with one scripted rival behavior (`Field A` vs `Field B`), not a full dynamic match or campaign rule change.
- Standalone study only; does not modify `crates/`.

## Running

```sh
rustfmt --edition 2024 --check prototypes/pot_first_contact/*.rs
clippy-driver --edition 2024 --test -D warnings prototypes/pot_first_contact/study.rs -o /tmp/pot_first_contact_clippy_test && rm -f /tmp/pot_first_contact_clippy_test
rustc --edition=2024 --test -D warnings prototypes/pot_first_contact/study.rs -o /tmp/pot_first_contact_test && /tmp/pot_first_contact_test
rustc --edition=2024 -O -D warnings prototypes/pot_first_contact/study.rs -o /tmp/pot_first_contact_study && /tmp/pot_first_contact_study
```
