//! Pure current-seat reserve decision module for the #81 three-shelter frontier study (#85).
//!
//! Reads only current-seat public observations via [`ReserveView`] (matching the `View` shape in
//! `fd8500a:prototypes/frontier/lib.rs` without any hidden opponent clocks, IDs, or progress) and
//! outputs an optional [`ReserveOrder`] (`(mask, site)`) or `None` (stay / no intervention).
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
pub struct ReserveOrder {
    /// Non-zero 6-bit mask (`1..=63`) for workers 1..=6 (`bit j` = worker `j + 1`).
    pub mask: u8,
    /// Target shelter index (`0 = North`, `1 = Center`, `2 = South`).
    pub site: usize,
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
    NoIntervention,
    ReinforceContested,
    SwitchToAlternative,
}

/// Diagnostic breakdown keeping observed own state strictly distinct from estimated finish times.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PlanEstimate {
    pub site: usize,
    /// Observed own progress (`view.ticks[site]`), never guessed enemy progress.
    pub own_ticks: u16,
    /// Observed own payment status (`view.paid[site]`).
    pub own_paid: bool,
    /// Observed on-site/approaching enemy worker count (`0` when passing or clear).
    pub observed_enemy_guards: u8,
    /// Estimated total workers needed at `site` (`observed_enemy_guards + 2`, min `2`).
    pub target_workers: u8,
    /// Additional worker bitmask chosen for redeployment.
    pub mask: u8,
    /// Estimated tick when `target_workers` arrive (including loaded return home if loaded).
    pub est_arrival_tick: u32,
    /// Earliest tick `Cmd::Start(site)` can be funded (`view.tick` if already paid).
    pub est_funded_tick: u32,
    /// Estimated tick `site` reaches `360` active ticks assuming current visible opposition.
    pub est_finish_tick: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ReserveAnalysis {
    pub kind: DecisionKind,
    pub order: Option<ReserveOrder>,
    pub contested_site: Option<usize>,
    pub reinforce_plan: Option<PlanEstimate>,
    pub alternative_plan: Option<PlanEstimate>,
}

#[inline]
pub fn pixel_distance(a: Pixel, b: Pixel) -> i32 {
    let dx = i64::from(b.0 - a.0);
    let dy = i64::from(b.1 - a.1);
    ((dx * dx + dy * dy) as u64).isqrt() as i32
}

/// Exact integer travel ticks between two pixel positions at `460/128` pixels per tick.
///
/// Matches `Labor::advance` step size (`STEP = 460`, `SCALE = 128`): returns `0` when `from == to`,
/// otherwise `ceil(sqrt((dx * 128)^2 + (dy * 128)^2) / 460)`.
pub fn leg_ticks(from: Pixel, to: Pixel) -> u32 {
    if from == to {
        return 0;
    }
    let dx = i64::from(to.0 - from.0) * SCALE;
    let dy = i64::from(to.1 - from.1) * SCALE;
    let d2 = (dx * dx + dy * dy) as u64;
    let ceil_units = (d2 - 1).isqrt() + 1;
    ceil_units.div_ceil(STEP_UNITS) as u32
}

/// Exact estimated arrival ticks for worker `worker_idx` (`0..6`) to reach `site` (`0..3`).
///
/// Loaded workers (`view.loaded[worker_idx] == true`) must first return to `view.home` to deposit
/// before walking from `view.home` to `view.sites[site]`.
pub fn worker_eta_ticks(view: &ReserveView, worker_idx: usize, site: usize) -> u32 {
    assert!(worker_idx < 6 && site < 3);
    if view.loaded[worker_idx] {
        leg_ticks(view.workers[worker_idx], view.home) + leg_ticks(view.home, view.sites[site])
    } else if (view.residents[site] & (1_u8 << worker_idx)) != 0
        || view.workers[worker_idx] == view.sites[site]
    {
        0
    } else {
        leg_ticks(view.workers[worker_idx], view.sites[site])
    }
}

/// Counts visible enemy surface workers (ignoring `enemy[0]`, the rival scout) that represent a
/// genuine local contest at `site` rather than a passing forager.
fn classify_enemy_guards(view: &ReserveView, state: &mut ReserveState) -> [u8; 3] {
    let mut guards = [0_u8; 3];
    let elapsed = state
        .prev_tick
        .and_then(|pt| (view.tick > pt).then_some(view.tick - pt));

    for (site, guard) in guards.iter_mut().enumerate() {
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
            *guard = on_site;
            state.held_incursion[site] = (on_site, view.tick);
        } else if view.visible[site] {
            // Live sight confirms the shelter marker itself has zero opposing guards.
            state.held_incursion[site] = (0, 0);
            if !own_clock_unblocked && !moving_away && close_approach > 0 {
                // Only treat an enemy within immediate stepping range (<= 36 px) when closing
                // or stationary right beside the shelter, never a distant passing worker.
                *guard = close_approach;
            }
        } else {
            // Shelter is in fog: do not react to distant passing workers; retain only a brief
            // memory of a prior confirmed on-site incursion while occluded.
            if !own_clock_unblocked && !moving_away && close_approach > 0 {
                *guard = close_approach;
            } else {
                let (held_count, held_tick) = state.held_incursion[site];
                if held_count > 0 && view.tick <= held_tick + OCCLUDED_HOLD_TICKS {
                    *guard = held_count;
                } else {
                    state.held_incursion[site] = (0, 0);
                }
            }
        }

        state.last_nearby_min_dist[site] = min_nearby;
    }

    state.prev_tick = Some(view.tick);
    state.prev_ticks = view.ticks;
    guards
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

/// Evaluates whether `target` can reach `360` active ticks before dusk (`9000`) and computes the
/// deterministic worker selection mask and estimated completion tick.
fn evaluate_target(
    view: &ReserveView,
    target: usize,
    enemy_guards: &[u8; 3],
    assigned: &[u8; 3],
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

    let need_total = usize::from(enemy_guards[target]) + 2;
    if need_total > 6 {
        return None;
    }

    // Collect workers already assigned to `target`.
    let mut etas = Vec::with_capacity(6);
    for (idx, &order) in view.orders.iter().enumerate() {
        if order == WorkerOrder::Site(target) {
            etas.push(worker_eta_ticks(view, idx, target));
        }
    }

    let need_extra = need_total.saturating_sub(etas.len());
    let mut mask = 0_u8;

    if need_extra > 0 {
        // Protect active unblocked viable sites from dropping below their required guard count.
        let mut surplus_from_site = [0_usize; 3];
        for s in 0..3 {
            if s == target || u32::from(view.ticks[s]) >= HATCH_TICKS || blocked[s] {
                surplus_from_site[s] = usize::from(assigned[s]);
            } else if view.paid[s] || assigned[s] >= 2 {
                let min_keep = usize::from(enemy_guards[s]) + 2;
                surplus_from_site[s] = usize::from(assigned[s]).saturating_sub(min_keep);
            } else {
                surplus_from_site[s] = usize::from(assigned[s]);
            }
        }

        let mut candidates = Vec::with_capacity(6);
        for idx in 0..6 {
            if view.orders[idx] == WorkerOrder::Site(target) || is_active_nurse(view, idx) {
                continue;
            }
            candidates.push((worker_eta_ticks(view, idx, target), idx));
        }
        // Deterministic ordering: shortest arrival time first, then lowest worker index.
        candidates.sort_unstable();

        let mut picked = 0_usize;
        for (eta, idx) in candidates {
            if let WorkerOrder::Site(from) = view.orders[idx]
                && from < 3
            {
                if surplus_from_site[from] == 0 {
                    continue;
                }
                surplus_from_site[from] -= 1;
            }
            mask |= 1_u8 << idx;
            etas.push(eta);
            picked += 1;
            if picked == need_extra {
                break;
            }
        }
        if picked < need_extra {
            return None;
        }
    }

    etas.sort_unstable();
    let arrival_second = view.tick + etas[1];
    let arrival_majority = view.tick + etas[need_total - 1];

    let est_funded_tick = if view.paid[target] {
        view.tick
    } else {
        // Deploying at `view.tick` consumes the current 60-tick command slot, so `Cmd::Start`
        // cannot execute until at least `view.tick + 60` (or the next 60-tick slot after 2 arrive).
        let earliest_slot = if mask != 0 {
            view.tick + ORDER_CADENCE
        } else {
            view.tick
        };
        arrival_second
            .max(earliest_slot)
            .next_multiple_of(ORDER_CADENCE)
    };

    if est_funded_tick >= DUSK_TICK || arrival_majority >= DUSK_TICK {
        return None;
    }

    let remaining = HATCH_TICKS - u32::from(view.ticks[target]);
    let est_finish_tick = arrival_majority.max(est_funded_tick) + remaining;
    if est_finish_tick > DUSK_TICK {
        return None;
    }

    Some(PlanEstimate {
        site: target,
        own_ticks: view.ticks[target],
        own_paid: view.paid[target],
        observed_enemy_guards: enemy_guards[target],
        target_workers: need_total as u8,
        mask,
        est_arrival_tick: arrival_majority,
        est_funded_tick,
        est_finish_tick,
    })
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
        reinforce_plan: None,
        alternative_plan: None,
    };

    if !config.enabled || !view.tick.is_multiple_of(ORDER_CADENCE) || view.tick >= DUSK_TICK {
        return no_op;
    }

    let enemy_guards = classify_enemy_guards(view, state);
    let (assigned, _masks) = assigned_counts(view);

    let mut blocked = [false; 3];
    for i in 0..3 {
        let active = view.charted[i] && u32::from(view.ticks[i]) < HATCH_TICKS;
        let invested = assigned[i] > 0 || view.paid[i];
        let helpers = assigned[i].saturating_sub(1);
        blocked[i] = active && invested && enemy_guards[i] > 0 && helpers <= enemy_guards[i];
    }

    // Pick the highest-priority blocked site deterministically (highest own progress first).
    let contested_site = (0..3)
        .filter(|&i| blocked[i])
        .max_by_key(|&i| (view.paid[i], view.ticks[i], usize::MAX - i));

    let Some(c) = contested_site else {
        return no_op;
    };

    let reinforce_plan = evaluate_target(view, c, &enemy_guards, &assigned, &blocked, config);
    let alternative_plan = (0..3)
        .filter(|&a| a != c && !blocked[a])
        .filter_map(|a| evaluate_target(view, a, &enemy_guards, &assigned, &blocked, config))
        .filter(|p| p.mask != 0)
        .min_by_key(|p| plan_sort_key(view, p));

    match (reinforce_plan, alternative_plan) {
        (Some(ref r), Some(ref a)) => {
            let alt_beats = a.est_finish_tick + config.switch_margin_ticks < r.est_finish_tick
                || (a.est_finish_tick + config.switch_margin_ticks == r.est_finish_tick
                    && plan_sort_key(view, a) < plan_sort_key(view, r));
            if alt_beats {
                if a.mask == 0 {
                    ReserveAnalysis {
                        kind: DecisionKind::NoIntervention,
                        order: None,
                        contested_site: Some(c),
                        reinforce_plan,
                        alternative_plan,
                    }
                } else {
                    ReserveAnalysis {
                        kind: DecisionKind::SwitchToAlternative,
                        order: Some(ReserveOrder {
                            mask: a.mask,
                            site: a.site,
                        }),
                        contested_site: Some(c),
                        reinforce_plan,
                        alternative_plan,
                    }
                }
            } else if r.mask == 0 {
                ReserveAnalysis {
                    kind: DecisionKind::NoIntervention,
                    order: None,
                    contested_site: Some(c),
                    reinforce_plan,
                    alternative_plan,
                }
            } else {
                ReserveAnalysis {
                    kind: DecisionKind::ReinforceContested,
                    order: Some(ReserveOrder {
                        mask: r.mask,
                        site: r.site,
                    }),
                    contested_site: Some(c),
                    reinforce_plan,
                    alternative_plan,
                }
            }
        }
        (Some(ref r), None) => {
            if r.mask == 0 {
                ReserveAnalysis {
                    kind: DecisionKind::NoIntervention,
                    order: None,
                    contested_site: Some(c),
                    reinforce_plan,
                    alternative_plan: None,
                }
            } else {
                ReserveAnalysis {
                    kind: DecisionKind::ReinforceContested,
                    order: Some(ReserveOrder {
                        mask: r.mask,
                        site: r.site,
                    }),
                    contested_site: Some(c),
                    reinforce_plan,
                    alternative_plan: None,
                }
            }
        }
        (None, Some(ref a)) => {
            if a.mask == 0 {
                ReserveAnalysis {
                    kind: DecisionKind::NoIntervention,
                    order: None,
                    contested_site: Some(c),
                    reinforce_plan: None,
                    alternative_plan,
                }
            } else {
                ReserveAnalysis {
                    kind: DecisionKind::SwitchToAlternative,
                    order: Some(ReserveOrder {
                        mask: a.mask,
                        site: a.site,
                    }),
                    contested_site: Some(c),
                    reinforce_plan: None,
                    alternative_plan,
                }
            }
        }
        (None, None) => ReserveAnalysis {
            kind: DecisionKind::NoIntervention,
            order: None,
            contested_site: Some(c),
            reinforce_plan: None,
            alternative_plan: None,
        },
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
        debug_assert!(o.mask != 0 && (o.mask & !WORKERS_MASK) == 0 && o.site < 3);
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
    fn exact_arrival_ticks_match_460_over_128_and_loaded_trip_home() {
        assert_eq!(leg_ticks((1800, 1200), (1800, 1200)), 0);
        assert_eq!(leg_ticks((1800, 1200), (1801, 1200)), 1);
        // Adjacent shelter spacings d = 360 / 560 / 760:
        // 360 * 128 = 46080 -> ceil(46080/460) = 101
        // 560 * 128 = 71680 -> ceil(71680/460) = 156
        // 760 * 128 = 97280 -> ceil(97280/460) = 212
        assert_eq!(leg_ticks((1800, 1200), (1800, 840)), 101);
        assert_eq!(leg_ticks((1800, 1200), (1800, 640)), 156);
        assert_eq!(leg_ticks((1800, 1200), (1800, 440)), 212);

        // Home (600, 690) -> Center (1800, 1200):
        // dx = 1200*128 = 153600, dy = 510*128 = 65280
        // d2 = 27,854,438,400 -> ceil(sqrt(d2)) = 166897 -> ceil(166897/460) = 363
        assert_eq!(leg_ticks((600, 690), (1800, 1200)), 363);

        // Loaded worker right next to North (1780, 640) must go home (600, 690) first,
        // then back to North (1800, 640):
        // leg 1: dx=-1180*128=-151040, dy=50*128=6400 -> d2=22,854,041,600 -> ceil=151176 -> 329
        // leg 2: dx=1200*128=153600, dy=-50*128=-6400 -> d2=23,633,920,000 -> ceil=153734 -> 335
        let mut v = base_view(560);
        v.workers[2] = (1780, 640);
        v.loaded[2] = false;
        assert_eq!(worker_eta_ticks(&v, 2, 0), 6); // 20*128=2560 -> ceil(2560/460)=6
        v.loaded[2] = true;
        assert_eq!(worker_eta_ticks(&v, 2, 0), 329 + 335);
    }

    #[test]
    fn contrasting_pair_1_loaded_trip_home_flips_reinforce_to_alternative() {
        // Shared board at tick 1200, d=560:
        // North (site 0) is paid, ticks=160 (200 left), workers 1 & 2 resident (nurse=1, 1 helper),
        // contested by 1 enemy guard at (1800, 640) -> tied 1 vs 1.
        // Center (site 1) is unpaid (ticks=0, food=[20, 12]), uncontested.
        // Worker 3 (idx 2) is at (1700, 640): eta to North is 28 ticks unloaded, vs 307+335=642 loaded.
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
        // Reinforce North finishes at 1200 + 28 + 200 = 1428; Center finishes at 1260 + 360 = 1620.
        let mut s_a = ReserveState::default();
        let a = analyze_reserve(&v, &mut s_a, &ReserveConfig::default());
        assert_eq!(a.kind, DecisionKind::ReinforceContested);
        assert_eq!(
            a.order,
            Some(ReserveOrder {
                mask: 0b00_0100,
                site: 0
            })
        );
        assert_eq!(a.reinforce_plan.unwrap().est_finish_tick, 1428);
        assert_eq!(a.alternative_plan.unwrap().est_finish_tick, 1620);

        // Paired contrast at ticks[0] = 60 (300 ticks remaining on North):
        // - Unloaded Worker 3: eta(North)=28 -> North finishes at 1200 + 28 + 300 = 1528 < 1620
        //   => Reinforce North with Worker 3 (mask = 0b00_0100).
        // - Loaded Worker 3 (only `loaded[2]` flipped to `true`, identical coords & clocks):
        //   Worker 3 must walk home first (eta = 307 + 335 = 642), so fastest remaining worker
        //   for North is Worker 4 (eta = 159) -> North finishes at 1200 + 159 + 300 = 1659 > 1620
        //   => Switch to Center with Workers 4 & 5 (mask = 0b01_1000).
        v.ticks[0] = 60;
        v.loaded[2] = false;
        let mut s_a2 = ReserveState::default();
        let a2 = analyze_reserve(&v, &mut s_a2, &ReserveConfig::default());
        assert_eq!(a2.kind, DecisionKind::ReinforceContested);
        assert_eq!(
            a2.order,
            Some(ReserveOrder {
                mask: 0b00_0100,
                site: 0
            })
        );
        assert_eq!(a2.reinforce_plan.unwrap().est_finish_tick, 1528);

        v.loaded[2] = true;
        let mut s_b = ReserveState::default();
        let b = analyze_reserve(&v, &mut s_b, &ReserveConfig::default());
        assert_eq!(b.kind, DecisionKind::SwitchToAlternative);
        assert_eq!(
            b.order,
            Some(ReserveOrder {
                mask: 0b01_1000,
                site: 1
            })
        );
        assert_eq!(b.reinforce_plan.unwrap().est_finish_tick, 1659);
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
        // Reinforce North finishes at 1200 + 28 + 200 = 1428.
        // Switching to Center (eta=214) starts at 1440, finishes at 1800 -> Reinforce North!
        v.workers[2] = (1700, 440);
        v.workers[3] = (1750, 440);
        let a = analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(a.kind, DecisionKind::ReinforceContested);
        assert_eq!(
            a.order,
            Some(ReserveOrder {
                mask: 0b00_1100,
                site: 0
            })
        );
        assert_eq!(a.reinforce_plan.unwrap().target_workers, 4);
        assert_eq!(a.reinforce_plan.unwrap().est_finish_tick, 1428);

        // Case B: Workers 3 & 4 are near Center at (1700, 1200) and (1750, 1200).
        // At ticks[0] = 100 (260 remaining):
        // - With reserves near North: North finishes at 1200 + 28 + 260 = 1488 < 1800 -> Reinforce North.
        // - With reserves near Center: North needs eta=214 (1200 + 214 + 260 = 1674),
        //   while Center starts at 1260 and finishes at 1620 -> Switch to Center!
        v.ticks[0] = 100;
        v.workers[2] = (1700, 440);
        v.workers[3] = (1750, 440);
        let a_ticks100 =
            analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(a_ticks100.kind, DecisionKind::ReinforceContested);
        assert_eq!(a_ticks100.reinforce_plan.unwrap().est_finish_tick, 1488);

        v.workers[2] = (1700, 1200);
        v.workers[3] = (1750, 1200);
        let b = analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(b.kind, DecisionKind::SwitchToAlternative);
        // Helper worker 2 (idx 1) is at North (eta(Center)=212), while workers 3 & 4 at (1700/1750,1200)
        // have eta=28 & 14 -> picks workers 3 & 4 (mask = 0b00_1100 = 12), leaving nurse 1 undisturbed.
        assert_eq!(
            b.order,
            Some(ReserveOrder {
                mask: 0b00_1100,
                site: 1
            })
        );
        assert_eq!(b.reinforce_plan.unwrap().est_finish_tick, 1674);
        assert_eq!(b.alternative_plan.unwrap().est_finish_tick, 1620);
        assert_eq!(b.order.unwrap().mask & (1 << 0), 0); // Active nurse never pulled.
    }

    #[test]
    fn already_late_cases_and_60_tick_cadence_boundary() {
        // Subcase 1: Dusk horizon (tick=8700, 300 ticks left).
        // North is contested at ticks=100 (260 left), reserve eta=80 -> 8700+80+260 = 9040 > 9000 (late!).
        // Center is unpaid (360 left) -> cannot finish before 9000 (late!).
        // Option to stay (`None`) must be preserved instead of issuing hopeless orders.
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
        // At tick=8580, North is late (ticks=0, eta=80 -> 8660+360 = 9020 > 9000).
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
            Some(ReserveOrder {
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
    fn passing_worker_is_not_treated_as_incursion_unlike_naive_145_px_radius() {
        // Center (site 1) is visible, paid, ticks=180, nurse=1, 1 helper.
        // An enemy forager is at (1800, 1090), i.e. 110 px away (< 145 px naive threshold),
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
        v.enemy[1] = Some((1800, 1090)); // 110 px north of Center

        let mut state = ReserveState::default();
        assert_eq!(
            decide_reserve(&v, &mut state, &ReserveConfig::default()),
            None
        );

        // Next cadence tick (660): enemy walked past to (1800, 1320) (120 px south, moving away),
        // and our own clock advanced full 60 ticks (180 -> 240). Still no intervention.
        v.tick = 660;
        v.ticks[1] = 240;
        v.enemy[1] = Some((1800, 1320));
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
            Some(ReserveOrder {
                mask: 0b00_0100,
                site: 1
            })
        );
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
        assert_eq!(plan.est_finish_tick, 1200 + 28 + 180); // Explicit estimate
    }

    #[test]
    fn deterministic_tie_break_and_off_switch() {
        // North (site 0) is paid at ticks=60 (300 left), contested by 1 guard, reserve 3 at 100 px (eta=28 -> 1528).
        // Center (site 1) is also paid at ticks=60 (300 left), uncontested, reserves 4 & 5 at 100 px (eta=28 -> 1528).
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

        // Both North and Center finish at 1528 with equal paid/ticks/home-distance:
        // Reinforce North pulls 1 additional worker (mask=0b00_0100) vs Center needing 2 (mask=0b01_1000).
        // Tie-break prefers fewer extra workers pulled (1 < 2) -> Reinforce North!
        let tie_res = analyze_reserve(&v, &mut ReserveState::default(), &ReserveConfig::default());
        assert_eq!(tie_res.kind, DecisionKind::ReinforceContested);
        assert_eq!(
            tie_res.order,
            Some(ReserveOrder {
                mask: 0b00_0100,
                site: 0
            })
        );

        // Unblocked active site protection: if Workers 4 & 5 are actively nursing/guarding South (site 2),
        // they cannot be pulled to Center even while South runs in parallel; the spare Worker 3
        // still reinforces North instead of idling.
        let mut v_guard = v.clone();
        v_guard.paid[1] = false;
        v_guard.ticks[1] = 0;
        v_guard.paid[2] = true;
        v_guard.ticks[2] = 120;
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
        assert_eq!(
            guard_res.order,
            Some(ReserveOrder {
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
}
