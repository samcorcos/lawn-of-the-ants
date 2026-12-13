# Frontier Reserve Decision Module (`prototypes/frontier_reserve`)

Standalone pure-Rust reserve decision module for [issue #85](https://github.com/samcorcos/lawn-of-the-ants/issues/85), designed against `master` (`bc78ab3`) and static inspection of the isolated three-shelter frontier study (`#83` at `fd8500a`).

## Scope & Design

- **Pure current-seat decision function:** `decide_reserve(&ReserveView, &mut ReserveState, &ReserveConfig) -> Option<ReserveOrder>` returns either `Some(ReserveOrder { mask, site })` (6-bit worker mask for IDs `1..=6` and shelter index `0..=2`) or `None` (no intervention, preserving the option to stay and leaving scouting, food gathering, and `Cmd::Start` payment to the base policy).
- **Zero omniscient access:** `ReserveView` mirrors only the current-seat public fields of `fd8500a`'s `View`. It excludes opponent clocks, `paid` flags, nurses, worker IDs, seed, and `blocking` flags. `enemy[0]` (rival scout) is ignored for shelter guard majority, and `PlanEstimate` separates observed own progress (`own_ticks`, `own_paid`) from estimated finish ticks (`est_finish_tick`).
- **Exact arrival kinematics (`460/128` px/tick):** `leg_ticks` computes `ceil(sqrt((dx * 128)^2 + (dy * 128)^2) / 460)` in integer arithmetic. `worker_eta_ticks` adds the inbound return leg to `home` plus the outbound leg from `home` to `site` whenever `loaded[j]` is `true`.
- **60-tick cadence, 360 active ticks, nurse exclusion & dusk (`9000`):**
  - Unpaid targets require `[8, 6]` pantry funds and schedule `Cmd::Start(site)` at `max(arrival_second, tick + 60).next_multiple_of(60)` (since deploying consumes the current 60-tick slot).
  - Guard majority requires `observed_enemy_guards + 2` workers (1 nurse excluded + `observed_enemy_guards + 1` helpers). Active nurses (`view.nurse`) are never pulled from viable sites, and unblocked active sites keep their minimum required garrison.
  - Any target whose estimated arrival or finish tick exceeds `9000` is rejected as already late.
- **Passing-worker filtering:** `enemy[1..]` sightings outside `2 px` of a shelter marker do not trigger reserves when `view.visible[site]` shows zero on-site guards (outside the immediate `36 px` stepping threshold), when our own clock advanced across the interval, or when a tracked sighting moved away.
- **Off switch:** Setting `ReserveConfig { enabled: false, .. }` returns `None` immediately without mutating `ReserveState`.

## Adapter for `fd8500a:prototypes/frontier/policy.rs`

`ReserveView` uses only local types so ChatGPT can adapt `View` without editing `prototypes/frontier_reserve/lib.rs`:

```rust
fn to_reserve_view(v: &crate::View) -> frontier_reserve::ReserveView {
    frontier_reserve::ReserveView {
        tick: v.tick,
        home: v.home,
        workers: v.workers,
        loaded: v.loaded,
        orders: v.orders.map(|o| match o {
            crate::Order::Food => frontier_reserve::WorkerOrder::Food,
            crate::Order::Returning => frontier_reserve::WorkerOrder::Returning,
            crate::Order::Site(i) => frontier_reserve::WorkerOrder::Site(i),
        }),
        food: v.food,
        sites: v.sites,
        charted: v.charted,
        visible: v.visible,
        residents: v.residents,
        paid: v.paid,
        ticks: v.ticks,
        nurse: v.nurse,
        enemy: v.enemy,
    }
}
```

## Known Failure Cases & Limits

1. **Unobserved incoming enemy parties / hidden clocks:** Because `ReserveView` forbids hidden enemy destinations and clocks, an alternative site with `0` currently visible enemies can still be contested by an unseen enemy party in fog or arriving one tick later, and a contested site's enemy progress is never observed or guessed.
2. **Food/upkeep delegation:** `decide_reserve` delegates food routing and scouting to the base policy; callers with critical sugar upkeep risk should pass a non-zero `min_sugar_reserve` or check upkeep before applying a diversion.
3. **Loaded-leg speed variance:** `worker_eta_ticks` uses the uniform `460/128` px/tick rate on both legs (`pos -> home -> site`), whereas `fd8500a:world.rs` moves loaded food carriers at `443..477/128` px/tick by worker ID `1..=6` on the inbound leg (`±3.7%`).
4. **No live-game claim:** Unit fixtures verify deterministic decision math and boundary conditions only; paired live tuning/holdout results require integration into the headless simulator (`#81` / `#83`).

## Running Tests

```sh
rustfmt --edition 2024 --check prototypes/frontier_reserve/lib.rs
rustc --edition=2024 --test -D warnings prototypes/frontier_reserve/lib.rs -o /tmp/frontier-reserve-test && /tmp/frontier-reserve-test
clippy-driver --edition=2024 --test -D warnings prototypes/frontier_reserve/lib.rs -o /tmp/frontier-reserve-clippy
```
