# Frontier Scout Watch-vs-Fetch Decision Module (`#91`)

Standalone, `std`-only Rust decision module under `prototypes/frontier_scout/` addressing [#91](https://github.com/samcorcos/lawn-of-the-ants/issues/91) for the `#81` three-shelter frontier study.

## Grounded Physics & Assumptions (`588f5a2:prototypes/frontier/`)

All constants and timing formulas are derived statically from `#83` at `588f5a2` without executing external draft code:

- **Board & Clamp:** `3600 × 2400` px; `Cmd::Scout((x, y))` clamps to `(8..=3592, 8..=2392)` (`world.rs:154`).
- **Fixed-Point Kinematics:** `SCALE = 128` subpixels/px; scout `id = 0` walks at `SCOUT_STEP_SUBPX = 160 * 128 / 30 = 682` subpx/tick (`~5.328 px/tick`, `world.rs:48–52`). Workers walk at `443..=477` subpx/tick (`460` nominal, `labor.rs:4`).
- **Command Cadence & Spend Timing:** One `Cmd` executes every `60` ticks (`tick % 60 == 0 && tick < 9000`). Because `World::step` runs `issue` before `tick += 1` and `advance`, food delivered on `delivery_tick` becomes spendable at `earliest_spend_slot = delivery_tick.div_ceil(60) * 60`.
- **Dusk Cutoff:** A `360`-tick brood started at `Cmd::Start(site)` requires `earliest_spend_slot + 360 <= 9000` (`earliest_spend_slot <= 8640`). A slot is marked `last_affordable_slot` when spending on `tick` meets `<= 8640` while deferring one `60`-tick slot (`tick + 60`) pushes `earliest_spend_slot > 8640`.
- **Sight Discs:** Half-cell (`150` quarter-px) discs with `HOME_RADIUS_PX = 375`, `SCOUT_RADIUS_PX = 410`, `WORKER_RADIUS_PX = 155` (`vision.rs:4, 51`). Nurses and home-resting `Order::Food` workers have no surface disc (`world.rs:326, 337–340`).
- **Cargo & Upkeep:** `load_cap = 2` (`kind = 0, 2`) or `4` (`kind = 1, 3`); upkeep drains `7` sugar per `900` ticks (`~1` per `128.57` ticks) with starvation after `600` ticks at `0` sugar (`world.rs:248–255, 281`).
- **Pixel Quantization Limit:** `ScoutView` exposes pixel-rounded `scout` and `workers` positions (`±0.5 px`), so predicted round-trip durations can differ by `±1` tick on exact `60`-tick boundaries. `open[i]` (`21`-tick food queue cooldown) and hidden rival harvests are unobservable in `ScoutView`, so stale patches (`tick - patch.last > max_patch_age_exposed`) are rejected when leaving an exposed watch.

## Public-Input Ambiguity Counterexample

`ScoutView.loaded[j]` exposes only a boolean (`true` when worker `j` is returning home with cargo), hiding both the food kind (`Sugar` vs `Protein`) and cargo size (`2` vs `4`). Two physically valid states — one where a returning worker `26` ticks from home carries `2` protein, and one where it carries `2` sugar — share the **exact same `ScoutView`**:

- When well before dusk (`tick = 7980`), holding `Watch` for one `60`-tick slot lets the carrier settle without risking dusk, whereas when `tick = 8340` (`last_affordable_slot = true`, `round_trip = 246`), waiting `60` ticks forfeits the last `8640` brood slot if the unseen cargo was sugar, so `decide_scout` switches to `Fetch`.
- Conversely, when no crossing is exposed and `idle == 0`, the simpler `588f5a2:policy.rs` rule (`need_protein && idle < 2`) chooses the identical `Cmd::Scout(patch.pos)` without timing overhead.

## Exact Verification Commands

```sh
rustfmt --edition 2024 --check prototypes/frontier_scout/*.rs
rustc --edition=2024 --test -D warnings prototypes/frontier_scout/lib.rs -o /tmp/frontier-scout-test && /tmp/frontier-scout-test
clippy-driver --edition=2024 --crate-type rlib -D warnings prototypes/frontier_scout/lib.rs -o /tmp/libfrontier_scout.rlib
clippy-driver --edition=2024 --test -D warnings prototypes/frontier_scout/lib.rs -o /tmp/frontier-scout-clippy
```
