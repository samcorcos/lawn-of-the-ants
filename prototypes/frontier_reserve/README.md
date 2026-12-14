# Frontier Reserve Decision Module (`prototypes/frontier_reserve`)

Standalone pure-Rust reserve decision module for [issue #85](https://github.com/samcorcos/lawn-of-the-ants/issues/85), designed against `master` (`bc78ab3`) and static inspection of the isolated three-shelter frontier study (`#83` at `fd8500a`).

## Scope & Design

- **Pure current-seat decision function:** `decide_reserve(&ReserveView, &mut ReserveState, &ReserveConfig) -> Option<ReserveOrder>` returns:
  - `Some(ReserveOrder::Deploy { mask, site })`: redeploy workers in 6-bit `mask` (worker IDs `1..=6`) to shelter `site` (`0..=2`).
  - `Some(ReserveOrder::Keep { site, mask })`: explicitly hold the current deployment (`mask`) on `site` (e.g., when an already-deployed unblocked alternative beats reinforcement or a replacement is already walking) so the base policy does not pull those workers away on a passing sighting.
  - `None`: defer to the base policy (scouting, food gathering, `Cmd::Start`, or when no reserve intervention is needed or viable before dusk).
- **Zero omniscient access:** `ReserveView` mirrors only the current-seat public fields of `fd8500a`'s `View`. It excludes opponent clocks, `paid` flags, nurses, worker IDs, seed, and `blocking` flags. `enemy[0]` (rival scout) is ignored for shelter guard majority, and `PlanEstimate` separates observed own progress (`own_ticks`, `own_paid`), current guard observations (`observed_enemy_guards`), remembered guards (`remembered_enemy_guards`), and estimated finish ticks (`est_finish_tick`).
- **Present-resident blocking, extra-worker cover & helper protection:** Current majority blocking counts actually present `residents` (`residents[i].count_ones() - 1 <= effective_guards[i]`), not merely `orders`, so a site with a third worker still carrying food home or walking is properly classified as blocked/tied. `evaluate_target` compares all feasible extra-worker subsets (including `mask == 0` and extra workers even when `assigned[target] >= target_workers`) so a slow or loaded assigned carrier does not stall a faster cover. When diverting workers from an unblocked active site, both total assigned workers and currently present residents are protected so the only present helper is never pulled while a replacement is still walking.
- **Multi-blocked-site evaluation & deterministic tie-breaking:** All blocked sites are evaluated so a lower-progress blocked site can still be reinforced when the highest-progress blocked site cannot finish before dusk. Within a target, feasible subsets break ties deterministically by `(est_finish_tick, pulled_count, max_source_tier, sum_source_tier, est_arrival_tick, est_funded_tick, eta_sum, lowest_worker_ids)`, preferring `Food`/`Returning`/finished (`ticks >= 360`) workers over pulling from active or contested sites on equal finish ticks. Across sites, `plan_sort_key` breaks ties by `(est_finish_tick, !own_paid, pulled_count, u16::MAX - own_ticks, home_distance, site)`.
- **Exact arrival kinematics (`world.rs` / `labor.rs`):**
  - Unloaded / site-bound legs (`Labor::advance`) use `460/128` px/tick (`leg_ticks`).
  - Loaded workers (`loaded[j] == true`) return to `home` at their worker-specific laden speed (`laden_step_units(j) = ((104 + ((j + 1) % 5) * 2) * 128) / 30`, i.e., `443..=477` subpixels/tick, so worker `5` / `idx 4` takes `209` ticks on a `720 px` home leg vs `201` at `460`), then deploy from `home` to `site` at `460/128`.
- **Exact `World::step` arrival & 60-tick cadence, 360 active ticks, nurse exclusion & dusk (`9000`):**
  - Unpaid targets require `[8, 6]` pantry funds and schedule `Cmd::Start(site)` at `max(arrival_second, tick + 60).next_multiple_of(60)` (since deploying consumes the current 60-tick slot).
  - In `World::step`, movement resolves before `Nursery::resolve` in the same tick: if `arrival_majority > est_funded_tick`, the arrival tick itself counts as the first active tick (`est_finish_tick = arrival_majority + remaining - 1`); otherwise the first active tick after funding is `est_funded_tick + 1` (`est_finish_tick = est_funded_tick + remaining`).
  - Guard majority requires `effective_enemy_guards + 2` workers (1 nurse excluded + `effective_enemy_guards + 1` helpers). Active nurses (`view.nurse`) are never pulled from viable sites, and unblocked active sites keep their minimum required garrison.
  - Any target whose estimated funding tick reaches `9000` or whose arrival/finish tick exceeds `9000` is rejected as already late.
- **Passing-worker filtering & masked-view memory:** `enemy[1..]` sightings outside `2 px` of a shelter marker do not trigger reserves when outside `36 px`, when our own clock advanced across the full interval, or when a tracked sighting moved away. Prior confirmed on-site incursions (`held_incursion`) are NOT cleared merely because `view.visible[site]` is `true` (since `visible` is unmasked economic sight while `Mask::NoScout` / `Mask::Blind` mask `view.enemy`); instead, remembered guards persist up to `180` ticks until cleared by unblocked own-clock progress and are reported separately in `remembered_guards` / `remembered_enemy_guards`.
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

When `decide_reserve(&to_reserve_view(v), &mut state, &config)` returns:
- `Some(ReserveOrder::Deploy { mask, site })` -> return `Cmd::Deploy(mask, site)`.
- `Some(ReserveOrder::Keep { site, mask: _ })` -> if `!v.paid[site]` and `v.residents[site].count_ones() >= 2` and `v.food[0] >= 8 && v.food[1] >= 6`, return `Cmd::Start(site)`; otherwise keep `site`'s current deployment undisturbed (do not redeploy or pull its workers away on a passing sighting).
- `None` -> defer to the base policy.

## Known Failure Cases & Remaining Approximations

1. **Unobserved incoming enemy parties / hidden clocks:** Because `ReserveView` forbids hidden enemy destinations and clocks, an alternative site with `0` currently visible enemies can still be contested by an unseen enemy party in fog or arriving one tick later, and a contested site's enemy progress is never observed or guessed.
2. **Subpixel `Pos` quantization & diagonal truncation (`world.rs` / `labor.rs`):** `View` exposes rounded `Pixel` coordinates (`128` subpixels/px) rather than exact internal `Pos`, so a worker mid-walk can differ by up to `±0.5 px` (`±1` tick on a leg boundary). In addition, `Ant::walk` uses floored `dist` and truncates `(goal - pos) * step / len` per tick on diagonal legs, whereas `leg_ticks_with_step` uses exact integer Euclidean ceiling distance at `Pixel` granularity. A loaded worker already rounded to `home` pixel (`workers[j] == home` while still `<= 0.5 px` away) also uses `1` delivery tick in `Ant::walk` vs `0` in `leg_ticks_with_step`.
3. **Masked-view amnesia on never-seen blind stalls:** Under `Mask::Blind` from the start of a contest (zero enemy contacts ever observed), remembered guards remain `0` because `ReserveView` does not invent phantom enemy counts from a single stalled interval alone.
4. **Food/upkeep delegation:** `decide_reserve` delegates food routing and scouting to the base policy; callers with critical sugar upkeep risk should pass a non-zero `min_sugar_reserve` or check upkeep before applying a diversion.
5. **No live-game claim:** Unit fixtures verify deterministic decision math and boundary conditions only; paired live tuning/holdout results require integration into the headless simulator (`#81` / `#83`).

## Running Tests

```sh
rustfmt --edition 2024 --check prototypes/frontier_reserve/*.rs
rustc --edition=2024 --test -D warnings prototypes/frontier_reserve/lib.rs -o /tmp/frontier-reserve-test && /tmp/frontier-reserve-test
clippy-driver --edition=2024 --test -D warnings prototypes/frontier_reserve/lib.rs -o /tmp/frontier-reserve-clippy
```
