//! Pure current-seat reserve decision module for the #81 three-shelter frontier study (#85).
//!
//! Reads only current-seat public observations via [`ReserveView`] (matching the `View` shape in
//! `fd8500a:prototypes/frontier/lib.rs` without any hidden opponent clocks, IDs, or progress) and
//! outputs an optional [`ReserveOrder`] (`Deploy` or `Keep`) or `None` (defer to base policy).
//!
//! Run tests with:
//! `rustc --edition=2024 --test -D warnings prototypes/frontier_reserve/lib.rs -o /tmp/frontier-reserve-test && /tmp/frontier-reserve-test`

pub type Pixel = (i32, i32);

pub const SCALE: i64 = 128;
pub const STEP_UNITS: u64 = 460;
pub const HATCH_TICKS: u32 = 360;
pub const ORDER_CADENCE: u32 = 60;
pub const DUSK_TICK: u32 = 9000;
pub const START_SUGAR: u32 = 8;
pub const START_PROTEIN: u32 = 6;
pub const WORKERS_MASK: u8 = 0b0011_1111;

const ON_SITE_RADIUS_PX: i32 = 2;
const APPROACH_RADIUS_PX: i32 = 145;
const PASSING_BUFFER_PX: i32 = 36;
const OCCLUDED_HOLD_TICKS: u32 = 180;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum WorkerOrder {
    #[default]
    Food,
    Returning,
    Site(usize),
}

/// Small local DTO mirroring strictly the current-seat public fields of `View` (`fd8500a`).
/// Contains no opponent clocks, paid flags, nurses, worker IDs, seed, or blocking flags.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ReserveView {
    pub tick: u32,
    pub home: Pixel,
    pub workers: [Pixel; 6],
    pub loaded: [bool; 6],
    pub orders: [WorkerOrder; 6],
    pub food: [u32; 2],
    pub sites: [Pixel; 3],
    pub charted: [bool; 3],
    pub visible: [bool; 3],
    pub residents: [u8; 3],
    pub paid: [bool; 3],
    pub ticks: [u16; 3],
    pub nurse: [u8; 3],
    /// Visible rival surface ants only (`slot 0` = scout, `slots 1..=6` = packed workers).
    pub enemy: [Option<Pixel>; 7],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ReserveOrder {
    /// Redeploy workers in `mask` (`1..=63`, `bit j` = worker `j + 1`) to `site` (`0..=2`).
    Deploy { mask: u8, site: usize },
    /// Explicitly hold the current deployment (`mask`) at `site` (`0..=2`) so the base policy
    /// does not pull those workers away (for example, on a passing sighting).
    Keep { site: usize, mask: u8 },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ReserveConfig {
    /// Off switch for paired experiments. When `false`, `decide_reserve` always returns `None`.
    pub enabled: bool,
    /// Minimum ticks by which an alternative site must beat reinforcing a contested site.
    pub switch_margin_ticks: u32,
    /// Minimum sugar kept in pantry before diverting food workers to start an unpaid site.
    pub min_sugar_reserve: u32,
}

impl Default for ReserveConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            switch_margin_ticks: 0,
            min_sugar_reserve: 0,
        }
    }
}

/// Observed-only short-horizon memory updated solely from [`ReserveView`].
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ReserveState {
    pub prev_tick: Option<u32>,
    pub prev_ticks: [u16; 3],
    pub last_nearby_min_dist: [Option<i32>; 3],
    pub held_incursion: [(u8, u32); 3],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DecisionKind {
    /// No reserve override; caller defers to the base policy (`order == None`).
    NoIntervention,
    /// Explicitly hold the winning/assigned deployment (`order == Some(ReserveOrder::Keep { .. })`).
    KeepDeployment,
    /// Send additional workers to break a contest (`order == Some(ReserveOrder::Deploy { .. })`).
    ReinforceContested,
    /// Switch workers to a faster unblocked alternative (`order == Some(ReserveOrder::Deploy { .. })`).
    SwitchToAlternative,
}

/// Diagnostic breakdown keeping observed own state strictly distinct from estimated finish times
/// and current guard sightings distinct from remembered incursions.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PlanEstimate {
    pub site: usize,
    /// Observed own progress (`view.ticks[site]`), never guessed enemy progress.
    pub own_ticks: u16,
    /// Observed own payment status (`view.paid[site]`).
    pub own_paid: bool,
    /// Enemy guards currently observed in `view.enemy` at `site` this tick (`0` when clear or masked/occluded).
    pub observed_enemy_guards: u8,
    /// Enemy guards remembered from a prior confirmed incursion while currently masked/occluded (`0` when live-observed or clear).
    pub remembered_enemy_guards: u8,
    /// Estimated total workers needed at `site` (`effective_enemy_guards + 2`, min `2`).
    pub target_workers: u8,
    /// Additional worker bitmask chosen for redeployment (`0` when current deployment already suffices).
    pub mask: u8,
    /// Estimated tick when `target_workers` arrive (including worker-specific loaded return home if loaded).
    pub est_arrival_tick: u32,
    /// Earliest tick `Cmd::Start(site)` can be funded (`view.tick` if already paid).
    pub est_funded_tick: u32,
    /// Estimated tick `site` reaches `360` active ticks assuming current visible/remembered opposition.
    pub est_finish_tick: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ReserveAnalysis {
    pub kind: DecisionKind,
    pub order: Option<ReserveOrder>,
    pub contested_site: Option<usize>,
    pub observed_guards: [u8; 3],
    pub remembered_guards: [u8; 3],
    pub reinforce_plan: Option<PlanEstimate>,
    pub alternative_plan: Option<PlanEstimate>,
}

#[inline]
pub fn pixel_distance(a: Pixel, b: Pixel) -> i32 {
    let dx = i64::from(b.0 - a.0);
    let dy = i64::from(b.1 - a.1);
    ((dx * dx + dy * dy) as u64).isqrt() as i32
}

/// Worker-specific inbound laden step in subpixel units (`128` units/px) per tick,
/// matching `Ant::walk` in `fd8500a:prototypes/frontier/world.rs`:
/// `((104 + ((worker_idx + 1) % 5) * 2) * 128) / 30` (`443..=477` for workers `0..6`).
#[inline]
pub fn laden_step_units(worker_idx: usize) -> u64 {
    assert!(worker_idx < 6);
    let id = worker_idx + 1;
    ((104 + (id % 5) * 2) * 128 / 30) as u64
}

/// Exact integer travel ticks between two pixel positions at `step_units / 128` pixels per tick.
///
/// Returns `0` when `from == to`, otherwise `ceil(sqrt((dx * 128)^2 + (dy * 128)^2) / step_units)`.
pub fn leg_ticks_with_step(from: Pixel, to: Pixel, step_units: u64) -> u32 {
    assert!(step_units > 0);
    if from == to {
        return 0;
    }
    let dx = i64::from(to.0 - from.0) * SCALE;
    let dy = i64::from(to.1 - from.1) * SCALE;
    let d2 = (dx * dx + dy * dy) as u64;
    let ceil_units = (d2 - 1).isqrt() + 1;
    ceil_units.div_ceil(step_units) as u32
}

/// Exact integer travel ticks between two pixel positions at `460/128` pixels per tick
/// (matching `Labor::advance` step size `STEP = 460`, `SCALE = 128`).
pub fn leg_ticks(from: Pixel, to: Pixel) -> u32 {
    leg_ticks_with_step(from, to, STEP_UNITS)
}

/// Estimated arrival ticks for worker `worker_idx` (`0..6`) to reach `site` (`0..3`).
///
/// Loaded workers (`view.loaded[worker_idx] == true`) must first return to `view.home` at their
/// worker-specific laden speed (`laden_step_units(worker_idx)`) before walking from `view.home` to
/// `view.sites[site]` at deployment speed (`460/128`).
pub fn worker_eta_ticks(view: &ReserveView, worker_idx: usize, site: usize) -> u32 {
    assert!(worker_idx < 6 && site < 3);
    if view.loaded[worker_idx] {
        leg_ticks_with_step(
            view.workers[worker_idx],
            view.home,
            laden_step_units(worker_idx),
        ) + leg_ticks(view.home, view.sites[site])
    } else if (view.residents[site] & (1_u8 << worker_idx)) != 0
        || view.workers[worker_idx] == view.sites[site]
    {
        0
    } else {
        leg_ticks(view.workers[worker_idx], view.sites[site])
    }
}

/// Classifies visible enemy surface workers (ignoring `enemy[0]`, the rival scout), separating
/// current observations from remembered on-site incursions under masked or occluded views.
fn classify_enemy_guards(view: &ReserveView, state: &mut ReserveState) -> ([u8; 3], [u8; 3]) {
    if state.prev_tick.is_some_and(|pt| view.tick < pt) {
        *state = ReserveState::default();
    }

    let mut observed = [0_u8; 3];
    let mut remembered = [0_u8; 3];
    let elapsed = state
        .prev_tick
        .and_then(|pt| (view.tick > pt).then_some(view.tick - pt));

    for site in 0..3 {
        let pos = view.sites[site];
        let mut on_site = 0_u8;
        let mut close_approach = 0_u8;
        let mut min_nearby: Option<i32> = None;

        for &enemy_pos in view.enemy[1..].iter().flatten() {
            let d = pixel_distance(enemy_pos, pos);
            if d <= ON_SITE_RADIUS_PX {
                on_site += 1;
            } else if d <= APPROACH_RADIUS_PX {
                min_nearby = Some(min_nearby.map_or(d, |cur| cur.min(d)));
                if d <= PASSING_BUFFER_PX {
                    close_approach += 1;
                }
            }
        }

        // Proof from our own nursery clock: if our paid active site advanced across the whole
        // interval and no enemy stands on the shelter, nearby sightings did not block us.
        let own_clock_unblocked = elapsed.is_some_and(|dt| {
            view.paid[site]
                && view.nurse[site] != 0
                && u32::from(view.ticks[site].saturating_sub(state.prev_ticks[site])) == dt
        });

        let moving_away = match (min_nearby, state.last_nearby_min_dist[site]) {
            (Some(now_d), Some(prev_d)) if elapsed.is_some() => now_d > prev_d,
            _ => false,
        };

        if on_site > 0 {
            observed[site] = on_site;
            state.held_incursion[site] = (on_site, view.tick);
        } else if !own_clock_unblocked && !moving_away && close_approach > 0 {
            // Only treat an enemy within immediate stepping range (<= 36 px) as a current guard
            // when closing or stationary right beside the shelter, never a distant passing worker.
            observed[site] = close_approach;
        } else if own_clock_unblocked || u32::from(view.ticks[site]) >= HATCH_TICKS {
            state.held_incursion[site] = (0, 0);
        } else {
            // Do not clear prior confirmed incursions solely because `view.visible[site]` is true:
            // under `Mask::NoScout` / `Mask::Blind`, economic visibility remains unmasked while
            // `view.enemy` omits scout/all contacts. Retain remembered guards up to 180 ticks.
            let (held_count, held_tick) = state.held_incursion[site];
            if held_count > 0 && view.tick < held_tick + OCCLUDED_HOLD_TICKS {
                remembered[site] = held_count;
            } else {
                state.held_incursion[site] = (0, 0);
            }
        }

        state.last_nearby_min_dist[site] = min_nearby;
    }

    state.prev_tick = Some(view.tick);
    state.prev_ticks = view.ticks;
    (observed, remembered)
}

fn assigned_counts(view: &ReserveView) -> ([u8; 3], [u8; 3]) {
    let mut counts = [0_u8; 3];
    let mut masks = [0_u8; 3];
    for (idx, &order) in view.orders.iter().enumerate() {
        if let WorkerOrder::Site(site) = order
            && site < 3
        {
            counts[site] += 1;
            masks[site] |= 1_u8 << idx;
        }
    }
    (counts, masks)
}

fn is_active_nurse(view: &ReserveView, worker_idx: usize) -> bool {
    let id = (worker_idx + 1) as u8;
    view.nurse
        .iter()
        .enumerate()
        .any(|(site, &n)| n == id && view.paid[site] && u32::from(view.ticks[site]) < HATCH_TICKS)
}

fn worker_source_tier(
    view: &ReserveView,
    idx: usize,
    assigned: &[u8; 3],
    blocked: &[bool; 3],
) -> u8 {
    match view.orders[idx] {
        WorkerOrder::Food | WorkerOrder::Returning => 0,
        WorkerOrder::Site(from) if from >= 3 || u32::from(view.ticks[from]) >= HATCH_TICKS => 0,
        WorkerOrder::Site(from) => {
            let is_resident = (view.residents[from] & (1_u8 << idx)) != 0;
            if blocked[from] {
                if is_resident { 5 } else { 4 }
            } else if view.paid[from] || assigned[from] >= 2 {
                if is_resident { 2 } else { 1 }
            } else {
                3
            }
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct SubsetRank {
    est_finish_tick: u32,
    extra_count: u8,
    max_tier: u8,
    sum_tier: u16,
    arrival_majority: u32,
    est_funded_tick: u32,
    eta_sum: u32,
    worker_order: std::cmp::Reverse<u8>,
}

/// Evaluates whether `target` can reach `360` active ticks before dusk (`9000`) and computes the
/// deterministic worker selection mask and estimated completion tick.
///
/// Compares all feasible extra-worker subsets (including `mask == 0` and extra workers beyond
/// `need_total - assigned[target]` so slow or loaded assigned workers do not stall a faster
/// cover), while protecting active nurses and unblocked active sites' minimum garrisons.
#[allow(clippy::too_many_arguments)]
fn evaluate_target(
    view: &ReserveView,
    target: usize,
    observed_guards: &[u8; 3],
    remembered_guards: &[u8; 3],
    effective_guards: &[u8; 3],
    assigned: &[u8; 3],
    assigned_masks: &[u8; 3],
    present: &[u8; 3],
    blocked: &[bool; 3],
    config: &ReserveConfig,
) -> Option<PlanEstimate> {
    if target >= 3 || !view.charted[target] || u32::from(view.ticks[target]) >= HATCH_TICKS {
        return None;
    }
    if !view.paid[target]
        && (view.food[0] < START_SUGAR + config.min_sugar_reserve || view.food[1] < START_PROTEIN)
    {
        return None;
    }

    let need_total = usize::from(effective_guards[target]) + 2;
    if need_total > 6 {
        return None;
    }

    // Collect workers already assigned to `target`.
    let mut existing_etas = [0_u32; 6];
    let mut existing_len = 0_usize;
    for idx in 0..6 {
        if view.orders[idx] == WorkerOrder::Site(target) {
            existing_etas[existing_len] = worker_eta_ticks(view, idx, target);
            existing_len += 1;
        }
    }

    // Protect active unblocked viable sites from dropping below their required garrison,
    // both in total assigned workers and in currently present residents (so the only present
    // helper is never pulled while a replacement is still walking).
    let mut total_surplus = [0_usize; 3];
    let mut resident_surplus = [0_usize; 3];
    let mut protected_site = [false; 3];
    for s in 0..3 {
        if s == target || u32::from(view.ticks[s]) >= HATCH_TICKS || blocked[s] {
            total_surplus[s] = usize::from(assigned[s]);
        } else if view.paid[s] || assigned[s] >= 2 {
            let min_keep = usize::from(effective_guards[s]) + 2;
            protected_site[s] = true;
            total_surplus[s] = usize::from(assigned[s]).saturating_sub(min_keep);
            resident_surplus[s] = usize::from(present[s]).saturating_sub(min_keep);
        } else {
            total_surplus[s] = usize::from(assigned[s]);
        }
    }

    let mut worker_eta = [0_u32; 6];
    let mut worker_tier = [0_u8; 6];
    let mut eligible_mask = 0_u8;
    for idx in 0..6 {
        if view.orders[idx] == WorkerOrder::Site(target) || is_active_nurse(view, idx) {
            continue;
        }
        eligible_mask |= 1_u8 << idx;
        worker_eta[idx] = worker_eta_ticks(view, idx, target);
        worker_tier[idx] = worker_source_tier(view, idx, assigned, blocked);
    }

    let remaining = HATCH_TICKS - u32::from(view.ticks[target]);
    let mut best: Option<(SubsetRank, PlanEstimate)> = None;

    for subset_mask in 0..=eligible_mask {
        if (subset_mask & !eligible_mask) != 0 {
            continue;
        }
        let extra_count = subset_mask.count_ones() as usize;
        if existing_len + extra_count < need_total {
            continue;
        }
        let mut respects_protection = true;
        for s in 0..3 {
            if protected_site[s] {
                let pulled_total = (subset_mask & assigned_masks[s]).count_ones() as usize;
                let pulled_residents =
                    (subset_mask & assigned_masks[s] & view.residents[s]).count_ones() as usize;
                if pulled_total > total_surplus[s] || pulled_residents > resident_surplus[s] {
                    respects_protection = false;
                    break;
                }
            }
        }
        if !respects_protection {
            continue;
        }

        let mut etas = [0_u32; 6];
        let mut n_etas = existing_len;
        etas[..existing_len].copy_from_slice(&existing_etas[..existing_len]);
        let mut max_tier = 0_u8;
        let mut sum_tier = 0_u16;
        let mut eta_sum = 0_u32;
        for idx in 0..6 {
            if (subset_mask & (1_u8 << idx)) != 0 {
                etas[n_etas] = worker_eta[idx];
                n_etas += 1;
                max_tier = max_tier.max(worker_tier[idx]);
                sum_tier += u16::from(worker_tier[idx]);
                eta_sum += worker_eta[idx];
            }
        }
        etas[..n_etas].sort_unstable();

        let arrival_second = view.tick + etas[1];
        let arrival_majority = view.tick + etas[need_total - 1];

        let est_funded_tick = if view.paid[target] {
            view.tick
        } else {
            // Deploying at `view.tick` consumes the current 60-tick command slot, so `Cmd::Start`
            // cannot execute until at least `view.tick + 60` (or the next 60-tick slot after 2 arrive).
            let earliest_slot = if subset_mask != 0 {
                view.tick + ORDER_CADENCE
            } else {
                view.tick
            };
            arrival_second
                .max(earliest_slot)
                .next_multiple_of(ORDER_CADENCE)
        };

        if est_funded_tick >= DUSK_TICK || arrival_majority > DUSK_TICK {
            continue;
        }

        // In `World::step`, movement resolves before `Nursery::resolve` in the same tick:
        // - If `arrival_majority > est_funded_tick`, the site is already funded when the majority
        //   arrives, so `arrival_majority` itself counts as the first active tick.
        // - Otherwise, `est_funded_tick` ran before tick `est_funded_tick + 1`, so the first active
        //   tick after funding is `est_funded_tick + 1`.
        let first_active_tick = if arrival_majority > est_funded_tick {
            arrival_majority
        } else {
            est_funded_tick + 1
        };
        let est_finish_tick = first_active_tick + remaining - 1;
        if est_finish_tick > DUSK_TICK {
            continue;
        }

        let key = SubsetRank {
            est_finish_tick,
            extra_count: extra_count as u8,
            max_tier,
            sum_tier,
            arrival_majority,
            est_funded_tick,
            eta_sum,
            worker_order: std::cmp::Reverse(subset_mask.reverse_bits()),
        };
        let plan = PlanEstimate {
            site: target,
            own_ticks: view.ticks[target],
            own_paid: view.paid[target],
            observed_enemy_guards: observed_guards[target],
            remembered_enemy_guards: remembered_guards[target],
            target_workers: need_total as u8,
            mask: subset_mask,
            est_arrival_tick: arrival_majority,
            est_funded_tick,
            est_finish_tick,
        };
        if best.as_ref().is_none_or(|(best_key, _)| key < *best_key) {
            best = Some((key, plan));
        }
    }

    best.map(|(_, plan)| plan)
}

fn plan_sort_key(view: &ReserveView, p: &PlanEstimate) -> (u32, u8, u8, u16, i32, usize) {
    (
        p.est_finish_tick,
        u8::from(!p.own_paid),
        p.mask.count_ones() as u8,
        u16::MAX - p.own_ticks,
        pixel_distance(view.home, view.sites[p.site]),
        p.site,
    )
}

fn order_for_plan(
    plan: &PlanEstimate,
    deploy_kind: DecisionKind,
    assigned_masks: &[u8; 3],
) -> (DecisionKind, ReserveOrder) {
    if plan.mask == 0 {
        (
            DecisionKind::KeepDeployment,
            ReserveOrder::Keep {
                site: plan.site,
                mask: assigned_masks[plan.site],
            },
        )
    } else {
        (
            deploy_kind,
            ReserveOrder::Deploy {
                mask: plan.mask,
                site: plan.site,
            },
        )
    }
}

/// Evaluates the current seat view and returns a full diagnostic [`ReserveAnalysis`].
pub fn analyze_reserve(
    view: &ReserveView,
    state: &mut ReserveState,
    config: &ReserveConfig,
) -> ReserveAnalysis {
    let no_op = ReserveAnalysis {
        kind: DecisionKind::NoIntervention,
        order: None,
        contested_site: None,
        observed_guards: [0; 3],
        remembered_guards: [0; 3],
        reinforce_plan: None,
        alternative_plan: None,
    };

    if !config.enabled || !view.tick.is_multiple_of(ORDER_CADENCE) || view.tick >= DUSK_TICK {
        return no_op;
    }

    let (observed_guards, remembered_guards) = classify_enemy_guards(view, state);
    let effective_guards: [u8; 3] = std::array::from_fn(|i| {
        if observed_guards[i] > 0 {
            observed_guards[i]
        } else {
            remembered_guards[i]
        }
    });
    let (assigned, assigned_masks) = assigned_counts(view);
    let present: [u8; 3] = view.residents.map(|m| m.count_ones() as u8);

    let mut blocked = [false; 3];
    for i in 0..3 {
        let active = view.charted[i] && u32::from(view.ticks[i]) < HATCH_TICKS;
        let invested = assigned[i] > 0 || present[i] > 0 || view.paid[i];
        let present_helpers = present[i].saturating_sub(1);
        blocked[i] =
            active && invested && effective_guards[i] > 0 && present_helpers <= effective_guards[i];
    }

    // Pick the highest-priority blocked site as fallback diagnostic when none can finish.
    let highest_blocked = (0..3)
        .filter(|&i| blocked[i])
        .max_by_key(|&i| (view.paid[i], view.ticks[i], usize::MAX - i));

    let Some(highest_c) = highest_blocked else {
        return ReserveAnalysis {
            observed_guards,
            remembered_guards,
            ..no_op
        };
    };

    // Evaluate all blocked sites so a lower-progress blocked site can still be rescued
    // when the highest-progress blocked site cannot finish before dusk.
    let reinforce_plan = (0..3)
        .filter(|&c| blocked[c])
        .filter_map(|c| {
            evaluate_target(
                view,
                c,
                &observed_guards,
                &remembered_guards,
                &effective_guards,
                &assigned,
                &assigned_masks,
                &present,
                &blocked,
                config,
            )
        })
        .min_by_key(|p| plan_sort_key(view, p));
    let alternative_plan = (0..3)
        .filter(|&a| !blocked[a])
        .filter_map(|a| {
            evaluate_target(
                view,
                a,
                &observed_guards,
                &remembered_guards,
                &effective_guards,
                &assigned,
                &assigned_masks,
                &present,
                &blocked,
                config,
            )
        })
        .min_by_key(|p| plan_sort_key(view, p));
    let contested_site = Some(reinforce_plan.map_or(highest_c, |p| p.site));

    let (kind, order) = match (&reinforce_plan, &alternative_plan) {
        (Some(r), Some(a)) => {
            let alt_beats = a.est_finish_tick + config.switch_margin_ticks < r.est_finish_tick
                || (a.est_finish_tick + config.switch_margin_ticks == r.est_finish_tick
                    && plan_sort_key(view, a) < plan_sort_key(view, r));
            if alt_beats {
                let (k, o) = order_for_plan(a, DecisionKind::SwitchToAlternative, &assigned_masks);
                (k, Some(o))
            } else {
                let (k, o) = order_for_plan(r, DecisionKind::ReinforceContested, &assigned_masks);
                (k, Some(o))
            }
        }
        (Some(r), None) => {
            let (k, o) = order_for_plan(r, DecisionKind::ReinforceContested, &assigned_masks);
            (k, Some(o))
        }
        (None, Some(a)) => {
            let (k, o) = order_for_plan(a, DecisionKind::SwitchToAlternative, &assigned_masks);
            (k, Some(o))
        }
        (None, None) => (DecisionKind::NoIntervention, None),
    };

    ReserveAnalysis {
        kind,
        order,
        contested_site,
        observed_guards,
        remembered_guards,
        reinforce_plan,
        alternative_plan,
    }
}

/// Pure reserve decision function for ChatGPT's `Policy` integration.
pub fn decide_reserve(
    view: &ReserveView,
    state: &mut ReserveState,
    config: &ReserveConfig,
) -> Option<ReserveOrder> {
    let order = analyze_reserve(view, state, config).order;
    if let Some(o) = order {
        match o {
            ReserveOrder::Deploy { mask, site } | ReserveOrder::Keep { site, mask } => {
                debug_assert!(mask != 0 && (mask & !WORKERS_MASK) == 0 && site < 3);
            }
        }
    }
    order
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base_view(d: i32) -> ReserveView {
        let home = (600, 690);
        ReserveView {
            tick: 1200,
            home,
            workers: [home; 6],
            loaded: [false; 6],
            orders: [WorkerOrder::Food; 6],
            food: [20, 12],
            sites: [(1800, 1200 - d), (1800, 1200), (1800, 1200 + d)],
            charted: [true; 3],
            visible: [true; 3],
            residents: [0; 3],
            paid: [false; 3],
            ticks: [0; 3],
            nurse: [0; 3],
            enemy: [None; 7],
        }
    }

    #[test]
    fn exact_arrival_ticks_match_460_over_128_and_worker_specific_loaded_trip_home() {
        assert_eq!(leg_ticks((1800, 1200), (1800, 1200)), 0);
        assert_eq!(leg_ticks((1800, 1200), (1801, 1200)), 1);
        // Adjacent shelter spacings d = 360 / 560 / 760:
        // 360 * 128 = 46080 -> ceil(46080/460) = 101
        // 560 * 128 = 71680 -> ceil(71680/460) = 156
        // 760 * 128 = 97280 -> ceil(97280/460) = 212
        assert_eq!(leg_ticks((1800, 1200), (1800, 840)), 101);
        assert_eq!(leg_ticks((1800, 1200), (1800, 640)), 156);
        assert_eq!(leg_ticks((1800, 1200), (1800, 440)), 212);

        // Worker-specific laden home speeds matching `world.rs` lines 53-58 (`id = idx + 1`):
        assert_eq!(
            (0..6).map(laden_step_units).collect::<Vec<_>>(),
            vec![452, 460, 469, 477, 443, 452]
        );
        // 720 px home leg: 720 * 128 = 92160.
        // Worker 2 (`idx = 1`, step 460): ceil(92160/460) = 201.
        // Worker 5 (`idx = 4`, step 443): ceil(92160/443) = 209.
        assert_eq!(
            leg_ticks_with_step((1320, 690), (600, 690), laden_step_units(1)),
            201
        );
        assert_eq!(
            leg_ticks_with_step((1320, 690), (600, 690), laden_step_units(4)),
            209
        );

        // Home (600, 690) -> Center (1800, 1200):
        // dx = 1200*128 = 153600, dy = 510*128 = 65280
        // d2 = 27,854,438,400 -> ceil(sqrt(d2)) = 166897 -> ceil(166897/460) = 363
        assert_eq!(leg_ticks((600, 690), (1800, 1200)), 363);

        // Loaded Worker 3 (`idx = 2`, step 469) right next to North (1780, 640) must go home
        // (600, 690) first at laden speed 469, then back to North (1800, 640) at 460:
        // leg 1: ceil(151176 / 469) = 323
        // leg 2: ceil(153734 / 460) = 335
        let mut v = base_view(560);
        v.workers[2] = (1780, 640);
        v.loaded[2] = false;
        assert_eq!(worker_eta_ticks(&v, 2, 0), 6); // 20*128=2560 -> ceil(2560/460)=6
        v.loaded[2] = true;
        assert_eq!(worker_eta_ticks(&v, 2, 0), 323 + 335);
    }

    #[test]
    fn contrasting_pair_1_loaded_trip_home_flips_reinforce_to_alternative() {
        // Shared board at tick 1200, d=560:
        // North (site 0) is paid, ticks=160 (200 left), workers 1 & 2 resident (nurse=1, 1 helper),
        // contested by 1 enemy guard at (1800, 640) -> tied 1 vs 1.
        // Center (site 1) is unpaid (ticks=0, food=[20, 12]), uncontested.
        // Worker 3 (idx 2) is at (1700, 640): eta to North is 28 ticks unloaded, vs 301+335=636 loaded.
        // Worker 4 (idx 3) is at (1700, 1200): eta to Center is 28 ticks, eta to North is 159 ticks.
        // Worker 5 (idx 4) is at (1650, 1200): eta to Center is 42 ticks, eta to North is 162 ticks.
        let mut v = base_view(560);
        v.workers[0] = v.sites[0];
        v.workers[1] = v.sites[0];
        v.orders[0] = WorkerOrder::Site(0);
        v.orders[1] = WorkerOrder::Site(0);
        v.residents[0] = 0b00_0011;
        v.paid[0] = true;
        v.ticks[0] = 160;
        v.nurse[0] = 1;
        v.enemy[1] = Some(v.sites[0]);

        v.workers[2] = (1700, 640);
        v.workers[3] = (1700, 1200);
        v.workers[4] = (1650, 1200);
        v.workers[5] = (600, 690);

        // Case A: North has 200 ticks left (ticks=160) and Worker 3 is unloaded (eta=28).
        // Arrival at 1228 counts toward the 200 remaining ticks -> finishes at 1228 + 200 - 1 = 1427;
        // Center funds at 1260 and finishes at 1260 + 360 = 1620.
        let mut s_a = ReserveState::default();
        let a = analyze_reserve(&v, &mut s_a, &ReserveConfig::default());
        assert_eq!(a.kind, DecisionKind::ReinforceContested);
        assert_eq!(
            a.order,
            Some(ReserveOrder::Deploy {
                mask: 0b00_0100,
                site: 0
            })
        );
        assert_eq!(a.reinforce_plan.unwrap().est_finish_tick, 1427);
        assert_eq!(a.alternative_plan.unwrap().est_finish_tick, 1620);

        // Paired contrast at ticks[0] = 60 (300 ticks remaining on North):
        // - Unloaded Worker 3: eta(North)=28 -> North finishes at 1228 + 300 - 1 = 1527 < 1620
        //   => Reinforce North with Worker 3 (mask = 0b00_0100).
        // - Loaded Worker 3 (only `loaded[2]` flipped to `true`, identical coords & clocks):
        //   Worker 3 must walk home first (eta = 301 + 335 = 636), so fastest remaining worker
        //   for North is Worker 4 (eta = 159) -> North finishes at 1200 + 159 + 300 - 1 = 1658 > 1620
        //   => Switch to Center with Workers 4 & 5 (mask = 0b01_1000).
        v.ticks[0] = 60;
        v.loaded[2] = false;
        let mut s_a2 = ReserveState::default();
        let a2 = analyze_reserve(&v, &mut s_a2, &ReserveConfig::default());
        assert_eq!(a2.kind, DecisionKind::ReinforceContested);
        assert_eq!(
            a2.order,
            Some(ReserveOrder::Deploy {
                mask: 0b00_0100,
                site: 0
            })
        );
        assert_eq!(a2.reinforce_plan.unwrap().est_finish_tick, 1527);

        v.loaded[2] = true;
        let mut s_b = ReserveState::default();
        let b = analyze_reserve(&v, &mut s_b, &ReserveConfig::default());
        assert_eq!(b.kind, DecisionKind::SwitchToAlternative);
        assert_eq!(
            b.order,
            Some(ReserveOrder::Deploy {
                mask: 0b01_1000,
                site: 1
            })
        );
        assert_eq!(b.reinforce_plan.unwrap().est_finish_tick, 1658);
        assert_eq!(b.alternative_plan.unwrap().est_finish_tick, 1620);
    }

    #[test]
    fn contrasting_pair_2_nurse_exclusion_and_reserve_position_flip_decision() {
        // North (site 0) is paid at ticks=160 (200 left), has 2 workers (1 nurse, 1 helper),
        // contested by 2 enemy guards at North -> needs 2 extra workers (total 4 = 1 nurse + 3 helpers)
        // to break the 2-guard defense (nurse exclusion means 1 extra worker leaves 2 vs 2 tie!).
        // Center (site 1) is unpaid (ticks=0), uncontested (needs 2 workers -> Start at +60 -> +360).
        let mut v = base_view(760);
        v.workers[0] = v.sites[0];
        v.workers[1] = v.sites[0];
        v.orders[0] = WorkerOrder::Site(0);
        v.orders[1] = WorkerOrder::Site(0);
        v.residents[0] = 0b00_0011;
        v.paid[0] = true;
        v.ticks[0] = 160;
        v.nurse[0] = 1; // Worker 1 (idx 0) is the active nurse -> excluded from diversion.
        v.enemy[1] = Some(v.sites[0]);
        v.enemy[2] = Some(v.sites[0]);

        // Only 2 reserve workers exist near the frontier (workers 3 & 4, indices 2 & 3),
        // while workers 5 & 6 are far at home (600, 690) (eta to North=423, eta to Center=363).
        v.workers[4] = (600, 690);
        v.workers[5] = (600, 690);

        // Case A: Workers 3 & 4 are near North at (1700, 440) (eta(North)=28) and (1750, 440) (eta(North)=14).
        // Reinforce North finishes at 1228 + 200 - 1 = 1427.
        // Switching to Center (eta=214) starts at 1440, finishes at 1800 -> Reinforce North!
        v.workers[2] = (1700, 440);
        v.workers[3] = (1750, 440);
        let a = analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(a.kind, DecisionKind::ReinforceContested);
        assert_eq!(
            a.order,
            Some(ReserveOrder::Deploy {
                mask: 0b00_1100,
                site: 0
            })
        );
        assert_eq!(a.reinforce_plan.unwrap().target_workers, 4);
        assert_eq!(a.reinforce_plan.unwrap().est_finish_tick, 1427);

        // Case B: Workers 3 & 4 are near Center at (1700, 1200) and (1750, 1200).
        // At ticks[0] = 100 (260 remaining):
        // - With reserves near North: North finishes at 1228 + 260 - 1 = 1487 < 1800 -> Reinforce North.
        // - With reserves near Center: North needs eta=214 (1200 + 214 + 260 - 1 = 1673),
        //   while Center starts at 1260 and finishes at 1620 -> Switch to Center!
        v.ticks[0] = 100;
        v.workers[2] = (1700, 440);
        v.workers[3] = (1750, 440);
        let a_ticks100 =
            analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(a_ticks100.kind, DecisionKind::ReinforceContested);
        assert_eq!(a_ticks100.reinforce_plan.unwrap().est_finish_tick, 1487);

        v.workers[2] = (1700, 1200);
        v.workers[3] = (1750, 1200);
        let b = analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(b.kind, DecisionKind::SwitchToAlternative);
        // Helper worker 2 (idx 1) is at North (eta(Center)=212), while workers 3 & 4 at (1700/1750,1200)
        // have eta=28 & 14 -> picks workers 3 & 4 (mask = 0b00_1100 = 12), leaving nurse 1 undisturbed.
        assert_eq!(
            b.order,
            Some(ReserveOrder::Deploy {
                mask: 0b00_1100,
                site: 1
            })
        );
        assert_eq!(b.reinforce_plan.unwrap().est_finish_tick, 1673);
        assert_eq!(b.alternative_plan.unwrap().est_finish_tick, 1620);
        if let Some(ReserveOrder::Deploy { mask, .. }) = b.order {
            assert_eq!(mask & (1 << 0), 0); // Active nurse never pulled.
        }
    }

    #[test]
    fn already_late_cases_and_60_tick_cadence_boundary() {
        // Subcase 1: Dusk horizon (tick=8700, 300 ticks left).
        // North is contested at ticks=100 (260 left), reserve eta=80 -> 8780+260-1 = 9039 > 9000 (late!).
        // Center is unpaid (360 left) -> cannot finish before 9000 (late!).
        // Option to defer (`None`) must be preserved instead of issuing hopeless orders.
        let mut v = base_view(560);
        v.tick = 8700;
        v.workers[0] = v.sites[0];
        v.workers[1] = v.sites[0];
        v.orders[0] = WorkerOrder::Site(0);
        v.orders[1] = WorkerOrder::Site(0);
        v.residents[0] = 0b00_0011;
        v.paid[0] = true;
        v.ticks[0] = 100;
        v.nurse[0] = 1;
        v.enemy[1] = Some(v.sites[0]);
        v.workers[2] = (1515, 640); // dx = 285 px -> ceil(285*128/460) = 80 ticks
        v.workers[3] = (1515, 1200);
        assert_eq!(leg_ticks(v.workers[2], v.sites[0]), 80);

        let late_both =
            analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(late_both.kind, DecisionKind::NoIntervention);
        assert_eq!(late_both.order, None);
        assert_eq!(late_both.reinforce_plan, None);
        assert_eq!(late_both.alternative_plan, None);

        // Subcase 2: 60-tick Start cadence boundary on alternative site Center (unpaid, ticks=0).
        // At tick=8580, North is late (ticks=0, eta=80 -> 8660+360-1 = 9019 > 9000).
        // Center is unpaid:
        // - If reserves arrive in <= 60 ticks (e.g. dx=215 -> ceil(215*128/460)=60 -> tick 8640),
        //   `Cmd::Start(1)` runs at 8640 and finishes at 8640 + 360 = 9000 <= 9000 (reachable!).
        // - If reserves arrive in 61 ticks (dx=216 -> ceil(216*128/460)=61 -> tick 8641),
        //   `Cmd::Start(1)` slips to 8700 and finishes at 8700 + 360 = 9060 > 9000 (already late!).
        v.tick = 8580;
        v.ticks[0] = 0;
        v.workers[2] = (1585, 1200); // dx = 215 -> 60 ticks
        v.workers[3] = (1585, 1200);
        assert_eq!(leg_ticks(v.workers[2], v.sites[1]), 60);
        let on_boundary =
            analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(on_boundary.kind, DecisionKind::SwitchToAlternative);
        assert_eq!(
            on_boundary.order,
            Some(ReserveOrder::Deploy {
                mask: 0b00_1100,
                site: 1
            })
        );
        assert_eq!(on_boundary.alternative_plan.unwrap().est_funded_tick, 8640);
        assert_eq!(on_boundary.alternative_plan.unwrap().est_finish_tick, 9000);

        v.workers[2] = (1584, 1200); // dx = 216 -> 61 ticks
        assert_eq!(leg_ticks(v.workers[2], v.sites[1]), 61);
        let missed_boundary =
            analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(missed_boundary.kind, DecisionKind::NoIntervention);
        assert_eq!(missed_boundary.order, None);
    }

    #[test]
    fn already_funded_tie_arrival_tick_counts_toward_hatch_boundary() {
        // Paid North at tick = 8700 with ticks = 215 (145 remaining), tied 1 vs 1 against enemy[1].
        // A tie-breaking worker at (1800, 1200) is 560 px from North (1800, 640):
        // - eta = ceil(560*128/460) = 156 -> arrives at tick 8856.
        // - In `World::step`, arrival at 8856 runs before `Nursery::resolve`, so tick 8856 itself
        //   advances ticks 215 -> 216; ticks 8857..=9000 (144 ticks) reach 360 at dusk (9000).
        let mut v = base_view(560);
        v.tick = 8700;
        v.workers[0] = v.sites[0];
        v.workers[1] = v.sites[0];
        v.orders[0] = WorkerOrder::Site(0);
        v.orders[1] = WorkerOrder::Site(0);
        v.residents[0] = 0b00_0011;
        v.paid[0] = true;
        v.ticks[0] = 215;
        v.nurse[0] = 1;
        v.enemy[1] = Some(v.sites[0]);
        v.workers[2] = (1800, 1200); // 560 px -> 156 ticks
        v.workers[3] = (600, 690);
        v.workers[4] = (600, 690);
        v.workers[5] = (600, 690);
        assert_eq!(leg_ticks(v.workers[2], v.sites[0]), 156);

        let on_boundary =
            analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(on_boundary.kind, DecisionKind::ReinforceContested);
        assert_eq!(
            on_boundary.order,
            Some(ReserveOrder::Deploy {
                mask: 0b00_0100,
                site: 0
            })
        );
        let plan = on_boundary.reinforce_plan.unwrap();
        assert_eq!(plan.est_arrival_tick, 8856);
        assert_eq!(plan.est_finish_tick, 9000);

        // One tick later (561 px -> ceil(561*128/460) = 157 ticks -> arrival 8857 -> 9001 > 9000):
        v.workers[2] = (1800, 1201);
        assert_eq!(leg_ticks(v.workers[2], v.sites[0]), 157);
        let one_tick_late =
            analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(one_tick_late.kind, DecisionKind::NoIntervention);
        assert_eq!(one_tick_late.order, None);
        assert_eq!(one_tick_late.reinforce_plan, None);
    }

    #[test]
    fn worker_specific_laden_home_speed_209_vs_201_flips_funding_slot_and_dusk() {
        // At tick = 8100, North (site 0) is charted, unpaid (ticks=0), with 0 residents (needs 2 to fund).
        // Center (site 1) is paid, ticks=0, has 2 residents: Worker 1 (active nurse, excluded) and
        // Worker 3 (helper at Center, 560 px = 156 ticks from North), contested by 1 enemy guard
        // (all other reserves are too slow for Center to finish before dusk).
        // South (site 2) is uncharted and not visible (`world.rs:354`).
        // Loaded reserve at (1320, 690) is 720 px east of home (600, 690); home -> North is 335 ticks.
        let mut v = base_view(560);
        v.tick = 8100;
        v.charted = [true, true, false];
        v.visible = [false, true, false];

        v.workers[0] = v.sites[1];
        v.workers[2] = v.sites[1];
        v.orders[0] = WorkerOrder::Site(1);
        v.orders[2] = WorkerOrder::Site(1);
        v.residents[1] = 0b00_0101;
        v.paid[1] = true;
        v.nurse[1] = 1;
        v.enemy[1] = Some(v.sites[1]);
        assert_eq!(leg_ticks(v.workers[2], v.sites[0]), 156);

        // Park unused workers loaded far away so only the candidate at (1320, 690) plus Worker 3
        // from blocked Center can reach North by the 8640 funding slot.
        v.workers[3] = (3500, 2300);
        v.loaded[3] = true;
        v.workers[5] = (3500, 2300);
        v.loaded[5] = true;

        // Case A: Worker 2 (`idx = 1`, step 460) is loaded at (1320, 690).
        // Home leg = 201 ticks, outbound = 335 ticks -> total eta = 536 -> arrives 8636 ->
        // pairs with Worker 3 (eta = 156) to hit 8640 Cmd::Start slot -> finishes at 8640 + 360 = 9000!
        v.workers[1] = (1320, 690);
        v.loaded[1] = true;
        v.workers[4] = (3500, 2300);
        v.loaded[4] = true;
        assert_eq!(worker_eta_ticks(&v, 1, 0), 201 + 335);

        let fast_carrier =
            analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(fast_carrier.kind, DecisionKind::SwitchToAlternative);
        assert_eq!(
            fast_carrier.order,
            Some(ReserveOrder::Deploy {
                mask: 0b00_0110,
                site: 0
            })
        );
        let fast_alt = fast_carrier.alternative_plan.unwrap();
        assert_eq!(fast_alt.est_arrival_tick, 8636);
        assert_eq!(fast_alt.est_funded_tick, 8640);
        assert_eq!(fast_alt.est_finish_tick, 9000);

        // Case B: Swap roles with Worker 5 (`idx = 4`, step 443) at the exact same (1320, 690) spot.
        // Home leg = 209 ticks, outbound = 335 ticks -> total eta = 544 -> arrives 8644 ->
        // misses the 8640 Cmd::Start slot, slipping to 8700 (8700 + 360 = 9060 > 9000)!
        v.workers[4] = (1320, 690);
        v.loaded[4] = true;
        v.workers[1] = (3500, 2300);
        v.loaded[1] = true;
        assert_eq!(worker_eta_ticks(&v, 4, 0), 209 + 335);

        let slow_carrier =
            analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(slow_carrier.kind, DecisionKind::NoIntervention);
        assert_eq!(slow_carrier.order, None);
        assert_eq!(slow_carrier.alternative_plan, None);
    }

    #[test]
    fn stay_branch_359_tick_unblocked_alternative_beats_reinforcement_keep_vs_none() {
        // North (site 0) is paid, ticks=160 (200 left), 2 residents, contested by 1 guard.
        // Idle Worker 3 is 100 px from North (eta=28 -> reinforce finishes at 1228 + 200 - 1 = 1427).
        // Center (site 1) is paid, unblocked, ticks=359 (1 tick left), with both Workers 4 & 5 present!
        let mut v = base_view(560);
        v.workers[0] = v.sites[0];
        v.workers[1] = v.sites[0];
        v.orders[0] = WorkerOrder::Site(0);
        v.orders[1] = WorkerOrder::Site(0);
        v.residents[0] = 0b00_0011;
        v.paid[0] = true;
        v.ticks[0] = 160;
        v.nurse[0] = 1;
        v.enemy[1] = Some(v.sites[0]);

        v.workers[2] = (1700, 640); // eta(North) = 28

        v.workers[3] = v.sites[1];
        v.workers[4] = v.sites[1];
        v.orders[3] = WorkerOrder::Site(1);
        v.orders[4] = WorkerOrder::Site(1);
        v.residents[1] = 0b01_1000;
        v.paid[1] = true;
        v.ticks[1] = 359;
        v.nurse[1] = 4;

        // Center (mask = 0, est_finish_tick = 1201) beats Reinforce North (est_finish_tick = 1427)
        // and emits an explicit Keep order so the base policy does not pull Workers 4 & 5 away.
        let res = analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(res.kind, DecisionKind::KeepDeployment);
        assert_eq!(
            res.order,
            Some(ReserveOrder::Keep {
                site: 1,
                mask: 0b01_1000
            })
        );
        let alt = res.alternative_plan.unwrap();
        assert_eq!(alt.site, 1);
        assert_eq!(alt.mask, 0);
        assert_eq!(alt.est_finish_tick, 1201);
        assert_eq!(res.reinforce_plan.unwrap().est_finish_tick, 1427);

        // Same Keep behavior holds even when North itself is already past dusk (reinforce_plan = None):
        v.tick = 8700;
        v.ticks[0] = 100; // 260 left -> 8728 + 260 - 1 = 8987; set eta=80 -> 9039 > 9000
        v.workers[2] = (1515, 640);
        let keep_when_r_late =
            analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(keep_when_r_late.reinforce_plan, None);
        assert_eq!(keep_when_r_late.kind, DecisionKind::KeepDeployment);
        assert_eq!(
            keep_when_r_late.order,
            Some(ReserveOrder::Keep {
                site: 1,
                mask: 0b01_1000
            })
        );
        assert_eq!(
            keep_when_r_late.alternative_plan.unwrap().est_finish_tick,
            8701
        );

        // Contrast: when no alternative or reinforcement is viable, `decide_reserve` returns `None`
        // (deferring to base policy) rather than `Keep`.
        v.paid[1] = false;
        v.ticks[1] = 0;
        v.nurse[1] = 0;
        let defer = analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(defer.kind, DecisionKind::NoIntervention);
        assert_eq!(defer.order, None);
    }

    #[test]
    fn blocked_counts_present_residents_and_protects_only_present_helper() {
        // Subcase 1: North is paid (ticks=200), Workers 1 & 2 resident (nurse=1, 1 helper) vs 1 guard.
        // Worker 3 is ALREADY assigned to Site(0) (`assigned[0] == 3`), but is still carrying food
        // home (`loaded[2] == true`, not resident). North MUST still be classified as blocked!
        let mut v = base_view(560);
        v.workers[0] = v.sites[0];
        v.workers[1] = v.sites[0];
        v.orders[0] = WorkerOrder::Site(0);
        v.orders[1] = WorkerOrder::Site(0);
        v.residents[0] = 0b00_0011;
        v.paid[0] = true;
        v.ticks[0] = 200; // 160 left
        v.nurse[0] = 1;
        v.enemy[1] = Some(v.sites[0]);

        v.orders[2] = WorkerOrder::Site(0);
        v.workers[2] = (1700, 640);
        v.loaded[2] = true; // Still delivering food home before heading to North!

        // Worker 3 (idx=2, step=469) eta = 301 + 335 = 636 -> waiting for carrier finishes at 1995.
        // Worker 4 (idx=3) at (1700, 1200) has eta(North) = 159 -> covering North with Worker 4
        // finishes at 1200 + 159 + 160 - 1 = 1518, beating both waiting (1995) and Center (1620)!
        v.workers[3] = (1700, 1200);
        v.workers[4] = (1650, 1200);
        let cover_slow_carrier =
            analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(cover_slow_carrier.contested_site, Some(0));
        assert_eq!(cover_slow_carrier.kind, DecisionKind::ReinforceContested);
        assert_eq!(
            cover_slow_carrier.order,
            Some(ReserveOrder::Deploy {
                mask: 0b00_1000,
                site: 0
            })
        );
        assert_eq!(
            cover_slow_carrier.reinforce_plan.unwrap().est_arrival_tick,
            1359
        );
        assert_eq!(
            cover_slow_carrier.reinforce_plan.unwrap().est_finish_tick,
            1518
        );
        assert_eq!(
            cover_slow_carrier.alternative_plan.unwrap().est_finish_tick,
            1620
        );

        // Contrast: if North only has 60 ticks (300 left), Worker 4 cover finishes at 1359 + 300 - 1
        // = 1658 > 1620, so switching to Center (1620) wins even with Worker 4 available.
        let mut v_switch = v.clone();
        v_switch.ticks[0] = 60;
        let switch_over_cover = analyze_reserve(
            &v_switch,
            &mut ReserveState::default(),
            &ReserveConfig::default(),
        );
        assert_eq!(switch_over_cover.kind, DecisionKind::SwitchToAlternative);
        assert_eq!(
            switch_over_cover.order,
            Some(ReserveOrder::Deploy {
                mask: 0b01_1000,
                site: 1
            })
        );
        assert_eq!(switch_over_cover.reinforce_plan.unwrap().mask, 0b00_1000);
        assert_eq!(
            switch_over_cover.reinforce_plan.unwrap().est_finish_tick,
            1658
        );
        assert_eq!(
            switch_over_cover.alternative_plan.unwrap().est_finish_tick,
            1620
        );

        // Contrast: if Workers 4 & 5 are actively guarding/nursing unblocked South (site 2) and
        // Worker 6 is at home (600, 690) (eta(North)=335), North must NOT pull productive helpers
        // from South and instead picks Worker 6 (with ticks[0]=350: 1535 + 10 - 1 = 1544 < 1560),
        // rather than waiting for the slow carrier (1836 + 10 - 1 = 1845).
        let mut v_protect_south = v.clone();
        v_protect_south.charted[1] = false;
        v_protect_south.visible[1] = false;
        v_protect_south.ticks[0] = 350;
        v_protect_south.orders[3] = WorkerOrder::Site(2);
        v_protect_south.orders[4] = WorkerOrder::Site(2);
        v_protect_south.workers[3] = v_protect_south.sites[2];
        v_protect_south.workers[4] = v_protect_south.sites[2];
        v_protect_south.residents[2] = 0b01_1000;
        v_protect_south.paid[2] = true;
        v_protect_south.ticks[2] = 0;
        v_protect_south.nurse[2] = 4;
        v_protect_south.workers[5] = (600, 690);
        let cover_without_stealing = analyze_reserve(
            &v_protect_south,
            &mut ReserveState::default(),
            &ReserveConfig::default(),
        );
        assert_eq!(
            cover_without_stealing.kind,
            DecisionKind::ReinforceContested
        );
        assert_eq!(
            cover_without_stealing.order,
            Some(ReserveOrder::Deploy {
                mask: 0b10_0000,
                site: 0
            })
        );
        assert_eq!(
            cover_without_stealing
                .reinforce_plan
                .unwrap()
                .est_finish_tick,
            1544
        );
        assert_eq!(
            cover_without_stealing
                .alternative_plan
                .unwrap()
                .est_finish_tick,
            1560
        );

        // If Center cannot be funded (insufficient pantry) and South is uncharted,
        // North is still blocked right now (`residents = 2` vs `1` guard), and `KeepDeployment` holds
        // the assigned trio without over-deploying Worker 4.
        v.loaded[2] = false;
        v.food = [0, 0];
        v.charted[2] = false;
        v.visible[2] = false;
        let hold_walking =
            analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(hold_walking.contested_site, Some(0));
        assert_eq!(hold_walking.kind, DecisionKind::KeepDeployment);
        assert_eq!(
            hold_walking.order,
            Some(ReserveOrder::Keep {
                site: 0,
                mask: 0b00_0111
            })
        );
        assert_eq!(
            hold_walking.reinforce_plan.unwrap().est_finish_tick,
            1228 + 160 - 1
        );

        // Subcase 2: Protect the only present helper at an unblocked active site when a replacement
        // is still walking.
        // Center (site 1) is contested (paid, ticks=350, 10 left, 1 guard), needing 1 extra worker.
        // South (site 2) is paid, unblocked, ticks=0 (360 left -> finishes at 1560):
        // - Worker 4 (`idx=3`): resident at South, active nurse (`nurse[2] = 4`).
        // - Worker 5 (`idx=4`): resident at South, ONLY present helper (`eta(Center) = 156`).
        // - Worker 6 (`idx=5`): assigned `Site(2)` but still walking at `(600, 1200)` (`eta(Center) = 334`).
        // - Worker 3 (`idx=2`): `Food` at `(200, 1200)` (`eta(Center) = 446`).
        // Center with Worker 6 finishes at 1200 + 334 + 10 - 1 = 1543 < 1560.
        // Even though Worker 5 is closer to Center (156 < 334), Worker 5 MUST be protected so South
        // does not drop to 1 resident and stall; Worker 6 (walking replacement) is picked instead.
        let mut vp = base_view(560);
        vp.charted = [false, true, true];
        vp.visible = [false, true, true];
        vp.workers[0] = vp.sites[1];
        vp.workers[1] = vp.sites[1];
        vp.orders[0] = WorkerOrder::Site(1);
        vp.orders[1] = WorkerOrder::Site(1);
        vp.residents[1] = 0b00_0011;
        vp.paid[1] = true;
        vp.ticks[1] = 350;
        vp.nurse[1] = 1;
        vp.enemy[1] = Some(vp.sites[1]);

        vp.workers[2] = (200, 1200);
        vp.workers[3] = vp.sites[2];
        vp.workers[4] = vp.sites[2];
        vp.workers[5] = (600, 1200);
        vp.orders[3] = WorkerOrder::Site(2);
        vp.orders[4] = WorkerOrder::Site(2);
        vp.orders[5] = WorkerOrder::Site(2);
        vp.residents[2] = 0b01_1000;
        vp.paid[2] = true;
        vp.ticks[2] = 0;
        vp.nurse[2] = 4;

        let protect = analyze_reserve(&vp, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(protect.kind, DecisionKind::ReinforceContested);
        assert_eq!(
            protect.order,
            Some(ReserveOrder::Deploy {
                mask: 0b10_0000,
                site: 1
            })
        );
        assert_eq!(protect.reinforce_plan.unwrap().est_finish_tick, 1543);
    }

    #[test]
    fn passing_worker_is_not_treated_as_incursion_unlike_naive_145_px_radius() {
        // Center (site 1) is visible, paid, ticks=180, nurse=1, 1 helper.
        // An enemy forager is at (1800, 1140), i.e. 60 px away (< 145 px naive threshold),
        // while 0 enemy workers stand on Center (1800, 1200).
        let mut v = base_view(560);
        v.tick = 600;
        v.workers[0] = v.sites[1];
        v.workers[1] = v.sites[1];
        v.orders[0] = WorkerOrder::Site(1);
        v.orders[1] = WorkerOrder::Site(1);
        v.residents[1] = 0b00_0011;
        v.paid[1] = true;
        v.ticks[1] = 180;
        v.nurse[1] = 1;
        v.enemy[1] = Some((1800, 1140)); // 60 px north of Center

        let mut state = ReserveState::default();
        assert_eq!(
            decide_reserve(&v, &mut state, &ReserveConfig::default()),
            None
        );

        // Next cadence tick (660): enemy walked 170 px south (plausible within 60 * 443/128 = 207.6 px)
        // to (1800, 1310) (110 px south, moving away), and our own clock advanced full 60 ticks
        // (180 -> 240). Still no intervention.
        v.tick = 660;
        v.ticks[1] = 240;
        v.enemy[1] = Some((1800, 1310));
        assert_eq!(
            decide_reserve(&v, &mut state, &ReserveConfig::default()),
            None
        );

        // Contrast: when an enemy worker actually stands on Center (1800, 1200) blocking us,
        // `decide_reserve` detects the real incursion and sends a reserve.
        v.tick = 720;
        v.ticks[1] = 240; // stalled!
        v.enemy[1] = Some(v.sites[1]);
        assert_eq!(
            decide_reserve(&v, &mut state, &ReserveConfig::default()),
            Some(ReserveOrder::Deploy {
                mask: 0b00_0100,
                site: 1
            })
        );
    }

    #[test]
    fn remembered_guards_distinguished_from_current_observations_under_masked_views() {
        // Tick 600 (`Mask::Live`): North is paid, ticks=120, visible[0]=true, enemy[1] on North.
        let mut v = base_view(560);
        v.tick = 600;
        v.workers[0] = v.sites[0];
        v.workers[1] = v.sites[0];
        v.orders[0] = WorkerOrder::Site(0);
        v.orders[1] = WorkerOrder::Site(0);
        v.residents[0] = 0b00_0011;
        v.paid[0] = true;
        v.ticks[0] = 120;
        v.nurse[0] = 1;
        v.visible = [true, false, false];
        v.enemy[1] = Some(v.sites[0]);
        v.workers[2] = (1700, 640);

        let mut state = ReserveState::default();
        let live = analyze_reserve(&v, &mut state, &ReserveConfig::default());
        assert_eq!(live.observed_guards, [1, 0, 0]);
        assert_eq!(live.remembered_guards, [0, 0, 0]);
        let live_plan = live.reinforce_plan.unwrap();
        assert_eq!(live_plan.observed_enemy_guards, 1);
        assert_eq!(live_plan.remembered_enemy_guards, 0);
        assert_eq!(live.kind, DecisionKind::ReinforceContested);

        // Tick 660 (masked view, e.g. `Mask::NoScout` / `Mask::Blind`):
        // `visible[0]` remains `true`, `enemy` is masked to `[None; 7]`, and `ticks[0]` stayed 120
        // (stalled). Remembered guard must NOT be wiped by `visible[0] == true` and must be
        // reported as remembered rather than currently observed.
        v.tick = 660;
        v.enemy = [None; 7];
        let masked = analyze_reserve(&v, &mut state, &ReserveConfig::default());
        assert_eq!(masked.observed_guards, [0, 0, 0]);
        assert_eq!(masked.remembered_guards, [1, 0, 0]);
        let masked_plan = masked.reinforce_plan.unwrap();
        assert_eq!(masked_plan.observed_enemy_guards, 0);
        assert_eq!(masked_plan.remembered_enemy_guards, 1);
        assert_eq!(masked.kind, DecisionKind::ReinforceContested);

        // Tick 720: once our paid active clock advances full 60 ticks (`120 -> 180`), `own_clock_unblocked`
        // proves no enemy guard is blocking North and clears the remembered incursion.
        v.tick = 720;
        v.ticks[0] = 180;
        let cleared = analyze_reserve(&v, &mut state, &ReserveConfig::default());
        assert_eq!(cleared.observed_guards, [0, 0, 0]);
        assert_eq!(cleared.remembered_guards, [0, 0, 0]);
        assert_eq!(cleared.kind, DecisionKind::NoIntervention);
        assert_eq!(cleared.order, None);

        // Unpaid site under mask holds memory for < 180 ticks and expires at +180 ticks.
        let mut v_unpaid = base_view(560);
        v_unpaid.tick = 600;
        v_unpaid.orders[0] = WorkerOrder::Site(0);
        v_unpaid.orders[1] = WorkerOrder::Site(0);
        v_unpaid.residents[0] = 0b00_0011;
        v_unpaid.visible = [true, false, false];
        v_unpaid.enemy[1] = Some(v_unpaid.sites[0]);
        let mut s_unpaid = ReserveState::default();
        let u0 = analyze_reserve(&v_unpaid, &mut s_unpaid, &ReserveConfig::default());
        assert_eq!(u0.observed_guards, [1, 0, 0]);
        assert_eq!(u0.remembered_guards, [0, 0, 0]);

        v_unpaid.tick = 720; // +120 < 180
        v_unpaid.enemy = [None; 7];
        let u1 = analyze_reserve(&v_unpaid, &mut s_unpaid, &ReserveConfig::default());
        assert_eq!(u1.observed_guards, [0, 0, 0]);
        assert_eq!(u1.remembered_guards, [1, 0, 0]);

        v_unpaid.tick = 780; // +180 -> expired
        let u2 = analyze_reserve(&v_unpaid, &mut s_unpaid, &ReserveConfig::default());
        assert_eq!(u2.observed_guards, [0, 0, 0]);
        assert_eq!(u2.remembered_guards, [0, 0, 0]);
        assert_eq!(u2.order, None);
    }

    #[test]
    fn privacy_no_omniscient_access_scout_ignored_and_own_vs_estimate_distinct() {
        let mut v = base_view(560);
        v.workers[0] = v.sites[0];
        v.workers[1] = v.sites[0];
        v.orders[0] = WorkerOrder::Site(0);
        v.orders[1] = WorkerOrder::Site(0);
        v.residents[0] = 0b00_0011;
        v.paid[0] = true;
        v.ticks[0] = 180;
        v.nurse[0] = 1;
        v.workers[2] = (1700, 640);

        // 1) Rival scout in slot 0 at our shelter does NOT count as a guard and triggers no reserve.
        v.enemy[0] = Some(v.sites[0]);
        assert_eq!(
            decide_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default()),
            None
        );

        // 2) Shuffling packed enemy slots and adding/moving unseen workers outside 145 px
        // cannot change the decision (no hidden IDs or omniscient state).
        v.enemy[0] = None;
        v.enemy[1] = Some(v.sites[0]);
        v.enemy[2] = Some((3100, 2100)); // far unseen/irrelevant position
        let out_a = analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());

        let mut v_perm = v.clone();
        v_perm.enemy = [
            Some((1800, 1200)), // scout somewhere else
            Some((300, 300)),
            Some(v.sites[0]), // same on-site worker in a different slot
            None,
            None,
            None,
            None,
        ];
        let out_b = analyze_reserve(
            &v_perm,
            &mut ReserveState::default(),
            &ReserveConfig::default(),
        );
        assert_eq!(out_a, out_b);
        let plan = out_a.reinforce_plan.unwrap();
        assert_eq!(plan.own_ticks, 180); // Observed own progress
        assert!(plan.own_paid);
        assert_eq!(plan.observed_enemy_guards, 1);
        assert_eq!(plan.remembered_enemy_guards, 0);
        assert_eq!(plan.est_finish_tick, 1228 + 180 - 1); // Explicit estimate
    }

    #[test]
    fn deterministic_tie_break_and_off_switch() {
        // North (site 0) is paid at ticks=60 (300 left), contested by 1 guard, reserve 3 at 100 px (eta=28 -> 1527).
        // Center (site 1) is also paid at ticks=60 (300 left), uncontested, reserves 4 & 5 at 100 px (eta=28 -> 1527).
        let mut v = base_view(560);
        v.home = (600, 1200);
        v.workers = [v.home; 6];
        v.workers[0] = v.sites[0];
        v.workers[1] = v.sites[0];
        v.orders[0] = WorkerOrder::Site(0);
        v.orders[1] = WorkerOrder::Site(0);
        v.residents[0] = 0b00_0011;
        v.paid[0] = true;
        v.ticks[0] = 60;
        v.nurse[0] = 1;
        v.enemy[1] = Some(v.sites[0]);

        v.paid[1] = true;
        v.ticks[1] = 60;
        v.workers[2] = (1700, 640); // 100 px from North (eta=28)
        v.workers[3] = (1700, 1200); // 100 px from Center (eta=28)
        v.workers[4] = (1900, 1200); // 100 px from Center (eta=28)
        v.workers[5] = (600, 1200);

        // Both North and Center finish at 1527 with equal paid/ticks/home-distance:
        // Reinforce North pulls 1 additional worker (mask=0b00_0100) vs Center needing 2 (mask=0b01_1000).
        // Tie-break prefers fewer extra workers pulled (1 < 2) -> Reinforce North!
        let tie_res = analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(tie_res.kind, DecisionKind::ReinforceContested);
        assert_eq!(
            tie_res.order,
            Some(ReserveOrder::Deploy {
                mask: 0b00_0100,
                site: 0
            })
        );

        // Unblocked active site protection: Workers 4 & 5 are actively nursing/guarding South (site 2)
        // at ticks=30 (330 left -> finishes 1530 > 1527). Center is paid at ticks=190 (170 left):
        // stealing Workers 4 & 5 at eta=156 would finish at 1525 < 1527, whereas using available
        // Workers 2 & 3 (eta=156, 159) finishes at 1528 > 1527. South's garrison is protected, so
        // Center cannot steal them and Worker 3 reinforces North instead.
        let mut v_guard = v.clone();
        v_guard.paid[1] = true;
        v_guard.ticks[1] = 190;
        v_guard.paid[2] = true;
        v_guard.ticks[2] = 30;
        v_guard.nurse[2] = 4;
        v_guard.residents[2] = 0b01_1000;
        v_guard.workers[3] = v_guard.sites[2];
        v_guard.workers[4] = v_guard.sites[2];
        v_guard.orders[3] = WorkerOrder::Site(2);
        v_guard.orders[4] = WorkerOrder::Site(2);
        let guard_res = analyze_reserve(
            &v_guard,
            &mut ReserveState::default(),
            &ReserveConfig::default(),
        );
        assert_eq!(guard_res.kind, DecisionKind::ReinforceContested);
        assert_eq!(
            guard_res.order,
            Some(ReserveOrder::Deploy {
                mask: 0b00_0100,
                site: 0
            })
        );

        // Off switch: `enabled: false` returns `None` and leaves `ReserveState` untouched.
        let mut untouched = ReserveState::default();
        let off_cfg = ReserveConfig {
            enabled: false,
            ..ReserveConfig::default()
        };
        assert_eq!(decide_reserve(&v, &mut untouched, &off_cfg), None);
        assert_eq!(untouched, ReserveState::default());
    }

    #[test]
    fn evaluates_other_blocked_sites_when_highest_progress_site_cannot_finish() {
        // Tick 8820, spacing 360, two residents per site:
        // - North (site 0): paid, ticks=359 (1 left), 4 visible guards (cannot reach 6 workers or
        //   finish before dusk).
        // - Center (site 1): paid, ticks=350 (10 left), 1 visible guard (needs 1 worker).
        // - South (site 2): paid, ticks=360 (finished, 0 visible guards, Workers 5 & 6 free at
        //   (1800, 1560), 360 px = 101 ticks from Center).
        // Note: Worker 2 at blocked North is also 101 ticks from Center, so consistent source
        // tie-breaking MUST prefer finished South (Worker 5, mask=0b01_0000) over blocked North.
        let mut v = base_view(360);
        v.tick = 8820;
        v.workers = [
            v.sites[0], v.sites[0], v.sites[1], v.sites[1], v.sites[2], v.sites[2],
        ];
        v.orders = [
            WorkerOrder::Site(0),
            WorkerOrder::Site(0),
            WorkerOrder::Site(1),
            WorkerOrder::Site(1),
            WorkerOrder::Site(2),
            WorkerOrder::Site(2),
        ];
        v.residents = [0b00_0011, 0b00_1100, 0b11_0000];
        v.paid = [true, true, true];
        v.ticks = [359, 350, 360];
        v.nurse = [1, 3, 0];
        v.enemy = [
            None,
            Some(v.sites[0]),
            Some(v.sites[0]),
            Some(v.sites[0]),
            Some(v.sites[0]),
            Some(v.sites[1]),
            None,
        ];

        let res = analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(res.observed_guards, [4, 1, 0]);
        assert_eq!(res.contested_site, Some(1));
        assert_eq!(res.kind, DecisionKind::ReinforceContested);
        assert_eq!(
            res.order,
            Some(ReserveOrder::Deploy {
                mask: 0b01_0000,
                site: 1
            })
        );
        let plan = res.reinforce_plan.unwrap();
        assert_eq!(plan.site, 1);
        assert_eq!(plan.own_ticks, 350);
        assert_eq!(plan.target_workers, 3);
        assert_eq!(plan.mask, 0b01_0000);
        assert_eq!(plan.est_arrival_tick, 8921);
        assert_eq!(plan.est_finish_tick, 8930);
        assert_eq!(res.alternative_plan, None);

        // Contrast: if South is still active at ticks=359 (not yet finished), South's productive
        // helper must remain protected: `reinforce_plan` for Center pulls Worker 2 (non-nurse)
        // from hopeless blocked North (`est_finish_tick = 8930`) while `KeepDeployment` holds South
        // to finish at `8821`.
        let mut v_active_south = v.clone();
        v_active_south.ticks[2] = 359;
        v_active_south.nurse[2] = 5;
        let active_south = analyze_reserve(
            &v_active_south,
            &mut ReserveState::default(),
            &ReserveConfig::default(),
        );
        assert_eq!(active_south.kind, DecisionKind::KeepDeployment);
        assert_eq!(
            active_south.order,
            Some(ReserveOrder::Keep {
                site: 2,
                mask: 0b11_0000
            })
        );
        assert_eq!(active_south.alternative_plan.unwrap().est_finish_tick, 8821);
        let active_reinforce = active_south.reinforce_plan.unwrap();
        assert_eq!(active_reinforce.site, 1);
        assert_eq!(active_reinforce.mask, 0b00_0010);
        assert_eq!(active_reinforce.est_finish_tick, 8930);
    }
}
