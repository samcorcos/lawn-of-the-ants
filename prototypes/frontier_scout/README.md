# Frontier Scout Watch-vs-Fetch Decision Module (`#91`)

Standalone, `std`-only Rust decision module under `prototypes/frontier_scout/` addressing [#91](https://github.com/samcorcos/lawn-of-the-ants/issues/91) for the `#81` three-shelter frontier study.

## Grounded Physics & Assumptions (`588f5a2:prototypes/frontier/`)

All constants and timing formulas are derived statically from `#83` at `588f5a2` and `92a26dd:prototypes/yard/roaming.rs` without executing external draft code:

- **Board & Clamp:** `3600 × 2400` px; `Cmd::Scout((x, y))` clamps to `(8..=3592, 8..=2392)` (`world.rs:154`).
- **Fixed-Point Kinematics:** `SCALE = 128` subpixels/px; scout `id = 0` walks at `SCOUT_STEP_SUBPX = 160 * 128 / 30 = 682` subpx/tick (`~5.328 px/tick`, `world.rs:48–52`). Loaded workers returning home walk at `worker_step_subpx(j) = (104 + ((j + 1) % 5) * 2) * 128 / 30` (`443..=477` subpx/tick by worker ID `1..=6`, `world.rs:48–52`). Unloaded `Order::Site` deployment walks at `WORKER_NOMINAL_STEP_SUBPX = 460` with ceiling distance (`labor.rs:4, 190–204`).
- **Command Cadence & Spend Timing:** One `Cmd` executes every `60` ticks (`tick % 60 == 0 && tick < 9000`). Because `World::step` runs `issue` before `tick += 1` and `advance`, food delivered on `delivery_tick` becomes spendable at `earliest_spend_slot = delivery_tick.div_ceil(60) * 60`. Accordingly, a returning carrier with `eta <= 60` (`ORDER_CADENCE`) settles on or before the next order slot and is spendable there.
- **Outbound Watch Cancellation vs Loaded Return Guard:** `ScoutDecision::to_cmd` emits `LegalCmd::Wait` for `Watch` only when `!view.scout_busy` and the scout is already on station; if `view.scout_busy && !view.scout_returning`, it emits `LegalCmd::Scout(w.pos)` to cancel an incompatible outbound route, while `view.scout_returning || view.scout_loaded` always preserves `LegalCmd::Wait`.
- **Dusk Cutoff vs True Affordability:** `dusk_travel_feasible` checks the pure travel/hatch bound (`earliest_spend_slot + 360 <= 9000`). True `affordable_at_slot` additionally requires `projected_sugar_at_slot >= 8` (after exact `(7 * t_end / 900) - (7 * t_start / 900)` upkeep drains, `world.rs:248–251`), `projected_protein_at_slot >= 6`, and at least one unpaid shelter (`!paid[site]`) with `>= 2` eligible `Order::Site` workers arrived by `earliest_spend_slot` (`nursery.rs:358–373`). `last_affordable_slot` fires only when `affordable_at_slot` holds now and fails one `60`-tick slot later. `FetchRank` preserves `SugarSurvival` as tier `0`, then ranks brood-funding trips (`affordable_at_slot`) ahead of raw `earliest_spend_slot` so a faster 2-protein trip cannot beat or suppress a slower 4-protein trip that guarantees reaching `6` protein before the deadline.
- **Sight Discs:** Half-cell (`150` quarter-px) discs with `HOME_RADIUS_PX = 375`, `SCOUT_RADIUS_PX = 410`, `WORKER_RADIUS_PX = 155` (`vision.rs:4, 51`). Nurses and home-resting `Order::Food` workers have no surface disc (`world.rs:326, 337–340`).
- **Pixel Quantization Limit:** `ScoutView` exposes pixel-rounded `scout` and `workers` positions (`±0.5 px`), so predicted round-trip durations can differ by `±1` tick on exact `60`-tick boundaries. `open[i]` (`21`-tick food queue cooldown) and hidden rival harvests are unobservable in `ScoutView`, so stale patches (`tick - patch.last > max_patch_age_exposed`) are rejected when leaving an exposed watch.

## Public-Input Cargo-Bit Ambiguity Illustration

`ScoutView.loaded[j]` exposes only a boolean (`true` when worker `j` is returning home with cargo), hiding both the food kind (`Sugar` vs `Protein`) and cargo size (`2` vs `4`). `lib.rs` illustrates this cargo-bit blindness in a modeled `PhysicalHistory` pair running over the equal duration `7644..=7980` (`336` ticks) with exact `7*t/900` sugar upkeep, `90`-tick clover regeneration, persistent patch entries (`NW_CLOVER` `(880, 690)`, `FRONT_CENTER_CAT` `(1660, 1200)`, and `NW_FLY_EAST` `(1226, 690)`), and bidirectional patch visibility (`p.last == tick <=> active_seat_sees(v, p.pos)`):

- **History A:** Worker 6 dispatches at `7840`, harvests `2` sugar at `NW_CLOVER` (`t = 7920`, `10 -> 14` via 4 regens `- 2 -> 12`, fly stays `8`), and walks `60` ticks West to `(668, 690)` at `tick = 7980`.
- **History B:** Worker 6 dispatches at `7644`, harvests `2` protein at `NW_FLY_EAST` (`t = 7822`, clover stays `12`, fly `10 -> 8`), and walks `158` ticks West to the same pixel `(668, 690)` at `tick = 7980`.

Both modeled runs project the identical `ScoutView` at `tick = 7980` (`assert_eq!(view_sugar, view_protein)`) yet yield `[16, 4]` vs `[14, 6]` pantry totals after delivery at `8000`. Because `PhysicalHistory` omits full `World::new(seed)` `Cmd` dispatch queues and rival state, this is strictly a cargo-bit illustration; full `World` history equivalence remains unproven. Conversely, when no crossing is exposed and `idle == 0`, the simpler `588f5a2:policy.rs` rule (`need_protein && idle < 2`) chooses the identical `Cmd::Scout(patch.pos)` without timing overhead.

## Exact Verification Commands

```sh
(
  set -euo pipefail
  TMPD="$(mktemp -d)"
  trap 'rm -rf "$TMPD"' EXIT
  rustfmt --edition 2024 --check prototypes/frontier_scout/*.rs
  rustc --edition=2024 --test -D warnings prototypes/frontier_scout/lib.rs -o "$TMPD/frontier-scout-test"
  "$TMPD/frontier-scout-test"
  clippy-driver --edition=2024 --crate-type rlib -D warnings prototypes/frontier_scout/lib.rs -o "$TMPD/libfrontier_scout.rlib"
  clippy-driver --edition=2024 --test -D warnings prototypes/frontier_scout/lib.rs -o "$TMPD/frontier-scout-clippy"
)
```
